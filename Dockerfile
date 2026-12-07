# syntax=docker/dockerfile:1.7

FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build


FROM python:3.13-slim AS models

# the browser runs these; they are fetched, checked and quantized once at build time and served by the app
COPY scripts/fetch_models.py /fetch_models.py
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --no-compile onnxruntime==1.32.0 onnx==1.23.2 sympy brotli==1.2.1 \
 && python /fetch_models.py /models


FROM debian:trixie-slim AS pandoc

# the distro build keeps data files outside the sandbox, the official one embeds them
ARG PANDOC_VERSION=3.14
ARG TARGETARCH

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && curl -fsSL -o /tmp/pandoc.tar.gz \
      "https://github.com/jgm/pandoc/releases/download/${PANDOC_VERSION}/pandoc-${PANDOC_VERSION}-linux-${TARGETARCH}.tar.gz" \
 && tar -xzf /tmp/pandoc.tar.gz -C /tmp \
 && install -m 0755 "/tmp/pandoc-${PANDOC_VERSION}/bin/pandoc" /usr/local/bin/pandoc


FROM python:3.13-slim AS app

# space separated tesseract language codes for pdf ocr
ARG OCR_LANGS="eng ita"
# the commit being built, shown by /health; dokploy and most ci systems can pass it as a build argument
ARG GIT_COMMIT=""

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH" \
    USE_STATIC_FFMPEG=false \
    JOBS_DIR=/app/jobs \
    HOME=/home/app

# ffmpeg for media, libreoffice and pandoc for office formats, calibre for ebooks, pango for weasyprint,
# and metric-compatible fonts so word documents keep their layout when rendered to pdf
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ffmpeg \
      libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui \
      calibre \
      tesseract-ocr $(for l in $OCR_LANGS; do printf 'tesseract-ocr-%s ' "$l"; done) \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
      fonts-liberation2 fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu-core fonts-noto-core \
      tini \
 && rm -rf /var/lib/apt/lists/*

COPY --from=pandoc /usr/local/bin/pandoc /usr/local/bin/pandoc

COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project

COPY main.py ./
COPY app ./app
COPY --from=web /web/dist ./frontend/dist
COPY --from=models /models ./frontend/dist/models

RUN useradd --create-home --uid 10001 app && mkdir -p /app/jobs && chown app:app /app/jobs \
 && printf 'GIT_COMMIT=%s\nBUILD_TIME=%s\n' "$GIT_COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > /app/.env
USER app

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

# tini reaps the libreoffice and ffmpeg children that conversions leave behind
ENTRYPOINT ["tini", "--"]
# the app reads x-forwarded-for itself with a fixed hop count; trusting it in uvicorn would let clients spoof their ip
# no access log: request lines carry job tokens and say nothing worth keeping, so the logs hold errors only
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers", "--no-access-log", "--timeout-graceful-shutdown", "20"]
