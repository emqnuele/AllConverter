from __future__ import annotations

import asyncio
import contextlib
import logging
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.health import report as health_report
from app.ratelimit import limiter
from app.jobs import runner
from app.routes import jobs_router, translations_router
from app.utils.cleanup import cleanup_loop

logging.basicConfig(level=settings.LOG_LEVEL, format=settings.LOG_FORMAT)
logger = logging.getLogger("allconverter")

# the slim image has no /etc/mime.types, and wasm streaming compilation requires the exact type
for _type, _ext in (("application/wasm", ".wasm"), ("text/javascript", ".mjs"), ("application/manifest+json", ".webmanifest"), ("text/markdown", ".md")):
    mimetypes.add_type(_type, _ext)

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

# the recorder and the pdf scanner need the camera and microphone on this origin; no other page may ask
PERMISSIONS_POLICY = "camera=(self), microphone=(self), geolocation=(), browsing-topics=()"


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


def _origin_allowed(request: Request, origin: str) -> bool:
    configured = {o.strip().rstrip("/") for o in settings.CORS_ORIGINS.split(",") if o.strip()}
    if "*" in configured:
        return True
    own = {settings.PUBLIC_URL.rstrip("/"), f"{request.url.scheme}://{request.headers.get('host', '')}"}
    return origin.rstrip("/") in own | configured


def _from_this_site(request: Request) -> bool:
    """The internal header is easy to copy; these two are set by the browser and a page on another site cannot change them."""
    origin = request.headers.get("origin")
    site = request.headers.get("sec-fetch-site")
    if site == "same-origin":
        return True
    if site is not None:
        # same-site or cross-site: only origins the deployment lists for cors may call
        return origin is not None and _origin_allowed(request, origin)
    # no fetch metadata: an older browser or a script; a browser still names its origin
    return origin is None or _origin_allowed(request, origin)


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
            sent_header = request.headers.get("X-Requested-With", "")
            if not is_download and (sent_header != settings.INTERNAL_HEADER_VALUE or not _from_this_site(request)):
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
        h["Permissions-Policy"] = PERMISSIONS_POLICY
        h["Content-Security-Policy"] = CSP
        # cross-origin isolation lets the AI models run on several threads; everything the page loads is its own
        h["Cross-Origin-Opener-Policy"] = "same-origin"
        h["Cross-Origin-Embedder-Policy"] = "require-corp"
        h["Cross-Origin-Resource-Policy"] = "same-origin"
        if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
            h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    cors_origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type", "X-Requested-With", "X-File-Name", "X-Target", "X-Operation", "X-Job-Options",
            "X-Upload-Length", "X-Upload-Offset",
        ],
        expose_headers=["X-Upload-Offset"],
    )

    prefix = "/api"
    app.include_router(jobs_router, prefix=prefix, tags=["Jobs"])
    app.include_router(translations_router, prefix=prefix)

    @app.api_route("/health", methods=["GET", "HEAD"], include_in_schema=False)
    async def health():
        # a missing engine only disables some routes, so the container stays healthy and says what is missing
        return JSONResponse(await asyncio.to_thread(health_report), headers={"Cache-Control": "no-store"})

    _mount_frontend(app)
    return app


def _cache_control(rel: str) -> str:
    if rel.startswith("assets/") or rel.startswith("models/"):
        # vite fingerprints everything in assets and model files carry a version, so a url never changes meaning
        return "public, max-age=31536000, immutable"
    if rel.endswith(".html"):
        # no-transform stops cloudflare injecting its inline bot script, which the csp blocks; the zone toggle is shared
        return "no-cache, no-transform"
    if rel in {"sw.js", "registerSW.js", "share-target.js", "site.webmanifest"}:
        return "no-cache"
    return "public, max-age=86400"


def _markdown_path(page_path: str) -> str:
    return "/index.md" if page_path in {"", "/"} else page_path.rstrip("/") + ".md"


def _markdown_headers(rel: str) -> dict[str, str]:
    page = "/" if rel == "index.md" else "/" + rel.removesuffix(".md")
    # the html page is the one to index; the copy points back to it
    return {"X-Robots-Tag": "noindex", "Link": f'<{settings.PUBLIC_URL.rstrip("/")}{page}>; rel="canonical"'}


def _prefers_markdown(accept: str) -> bool:
    """True when the client ranks text/markdown above text/html, by q value and then by order."""
    best: dict[str, tuple[float, int]] = {}
    for index, part in enumerate(accept.split(",")):
        media, *params = (p.strip() for p in part.split(";"))
        q = 1.0
        for param in params:
            key, _, value = param.partition("=")
            if key.strip() == "q":
                try:
                    q = float(value)
                except ValueError:
                    q = 0.0
        if media in {"text/markdown", "text/html"}:
            best[media] = max(best.get(media, (0.0, 0)), (q, -index))
    markdown = best.get("text/markdown")
    return markdown is not None and markdown[0] > 0 and markdown > best.get("text/html", (0.0, -(10**6)))


def _mount_frontend(app: FastAPI) -> None:
    dist = settings.FRONTEND_DIST.resolve()
    if not (dist / "index.html").exists():
        logger.info("frontend build not found, serving the api only")
        return

    def send(request: Request, path: Path, status: int = 200, headers: dict[str, str] | None = None) -> FileResponse:
        rel = path.relative_to(dist).as_posix()
        headers = {"Cache-Control": _cache_control(rel)} | (headers or {})
        media_type = mimetypes.guess_type(path.name)[0]
        if media_type in {"text/markdown", "text/plain"}:
            media_type += "; charset=utf-8"
        accepted = request.headers.get("accept-encoding", "")
        # the build writes .br and .gz siblings; compressing per request would cost cpu on every hit
        def vary_on_encoding() -> None:
            given = [v.strip() for v in headers.get("Vary", "").split(",") if v.strip()]
            headers["Vary"] = ", ".join(dict.fromkeys([*given, "Accept-Encoding"]))

        for encoding, suffix in (("br", ".br"), ("gzip", ".gz")):
            compressed = path.with_name(path.name + suffix)
            if encoding in accepted and compressed.is_file():
                headers["Content-Encoding"] = encoding
                vary_on_encoding()
                return FileResponse(compressed, status_code=status, headers=headers, media_type=media_type)
        if any(path.with_name(path.name + s).is_file() for s in (".br", ".gz")):
            vary_on_encoding()
        return FileResponse(path, status_code=status, headers=headers, media_type=media_type)

    @app.post("/share-target", include_in_schema=False)
    async def share_target():
        # the service worker answers this post in the browser and the files never leave the device; it only reaches
        # the server before the worker is installed, and then the body is not read: the app opens without the files
        return RedirectResponse("/?shared=failed", status_code=303)

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_frontend(request: Request, full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404)
        if full_path.endswith("/") and full_path.strip("/"):
            # one canonical url per page: /pdf, never /pdf/
            return RedirectResponse("/" + full_path.rstrip("/"), status_code=301)
        candidate = (dist / full_path).resolve()
        if not candidate.is_relative_to(dist):
            raise HTTPException(status_code=404)
        if candidate.is_file():
            if candidate.suffix == ".md":
                return send(request, candidate, headers=_markdown_headers(candidate.relative_to(dist).as_posix()))
            return send(request, candidate)
        page = candidate / "index.html"
        if page.is_file():
            page_path = "/" + full_path
            twin = dist / _markdown_path(page_path).lstrip("/")
            if not twin.is_file():
                return send(request, page)
            if _prefers_markdown(request.headers.get("accept", "")):
                return send(request, twin, headers=_markdown_headers(twin.relative_to(dist).as_posix()) | {"Vary": "Accept"})
            # the same address serves markdown to agents that ask for it, so caches must keep the two apart
            return send(request, page, headers={"Vary": "Accept", "Link": f'<{_markdown_path(page_path)}>; rel="alternate"; type="text/markdown"'})
        return send(request, dist / "404.html", 404) if (dist / "404.html").exists() else send(request, dist / "index.html", 404)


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
