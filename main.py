from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.ratelimit import limiter
from app.jobs import runner
from app.routes import jobs_router
from app.utils.cleanup import cleanup_loop

logging.basicConfig(level=settings.LOG_LEVEL, format=settings.LOG_FORMAT)
logger = logging.getLogger("allconverter")

CSP = "; ".join(
    [
        "default-src 'self'",
        # wasm codecs need wasm-unsafe-eval; no script is ever evaluated from a string
        "script-src 'self' 'wasm-unsafe-eval'",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "connect-src 'self' blob: data:",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
)


class PathScopedGZip:
    """GZip for everything except the job api, whose bodies are large binaries or event streams."""

    def __init__(self, app: ASGIApp) -> None:
        self.inner = app
        self.gzip = GZipMiddleware(app, minimum_size=1024, compresslevel=6)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not scope["path"].startswith("/api/"):
            await self.gzip(scope, receive, send)
        else:
            await self.inner(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings.JOBS_DIR.mkdir(parents=True, exist_ok=True)
    runner.start()
    cleanup_task = asyncio.create_task(
        cleanup_loop(settings.JOBS_DIR, settings.JOB_TTL_HOURS, settings.CLEANUP_INTERVAL_SECONDS)
    )
    if "*" in settings.CORS_ORIGINS:
        logger.warning("CORS_ORIGINS contains '*': every origin may call the api")
    logger.info("allconverter api started with %d conversion workers", settings.worker_count)
    yield
    cleanup_task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await cleanup_task
    runner.stop()


def create_app() -> FastAPI:
    app = FastAPI(
        title="AllConverter API",
        description="File conversion jobs for the formats a browser cannot convert on its own.",
        version="4.0.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )

    # rate limiting (slowapi)
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]

    @app.middleware("http")
    async def require_internal_header(request: Request, call_next):
        if settings.REQUIRE_INTERNAL_HEADER and request.url.path.startswith("/api/"):
            # results and event streams are opened by the browser directly and carry a job token instead
            is_download = request.url.path.startswith("/api/jobs/") and request.method == "GET"
            client_host = (request.client.host if request.client else "") or ""
            is_localhost = client_host in ("127.0.0.1", "::1", "localhost")
            sent_header = request.headers.get("X-Requested-With", "")
            if not is_download and not is_localhost and sent_header != settings.INTERNAL_HEADER_VALUE:
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Forbidden: API is for internal use only"},
                )
        return await call_next(request)


    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        h = response.headers
        h["X-Content-Type-Options"] = "nosniff"
        h["X-Frame-Options"] = "DENY"
        h["Referrer-Policy"] = "strict-origin-when-cross-origin"
        h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), interest-cohort=()"
        h["Content-Security-Policy"] = CSP
        if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
            h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    cors_origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "HEAD", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Requested-With", "X-File-Name", "X-Target", "X-Operation", "X-Job-Options"],
    )

    prefix = "/api"
    app.include_router(jobs_router, prefix=prefix, tags=["Jobs"])

    @app.api_route("/health", methods=["GET", "HEAD"], include_in_schema=False)
    async def health():
        return JSONResponse({"status": "ok"})

    # compression helps the app shell and wasm; job uploads and results are binaries or event streams
    app.add_middleware(PathScopedGZip)
    _mount_frontend(app)
    return app


def _cache_control(rel: str) -> str:
    if rel.startswith("assets/"):
        # vite fingerprints everything in assets, so a url never changes meaning
        return "public, max-age=31536000, immutable"
    if rel.endswith(".html") or rel in {"sw.js", "registerSW.js", "site.webmanifest"}:
        return "no-cache"
    return "public, max-age=86400"


def _mount_frontend(app: FastAPI) -> None:
    dist = settings.FRONTEND_DIST.resolve()
    if not (dist / "index.html").exists():
        logger.info("frontend build not found, serving the api only")
        return

    def send(path: Path, status: int = 200) -> FileResponse:
        rel = path.relative_to(dist).as_posix()
        return FileResponse(path, status_code=status, headers={"Cache-Control": _cache_control(rel)})

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_frontend(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404)
        if full_path.endswith("/") and full_path.strip("/"):
            # one canonical url per page: /pdf, never /pdf/
            return RedirectResponse("/" + full_path.rstrip("/"), status_code=301)
        candidate = (dist / full_path).resolve()
        if not candidate.is_relative_to(dist):
            raise HTTPException(status_code=404)
        if candidate.is_file():
            return send(candidate)
        page = candidate / "index.html"
        if page.is_file():
            return send(page)
        return send(dist / "404.html", 404) if (dist / "404.html").exists() else send(dist / "index.html", 404)


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        reload_excludes=["jobs/*", "frontend/*", ".venv/*"],
    )
