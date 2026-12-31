# Remote AI Platform — FastAPI Dockerfile
# Multi-stage build for development and production targets

# ─── Runtime base ─────────────────────────────────────────────────────────────
# What the running service needs: curl (health checks). libmagic1 was in the
# original base and is kept unchanged. No compilers: production builds from this.
FROM python:3.11-slim AS runtime-base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libmagic1 \
    && rm -rf /var/lib/apt/lists/*

# ─── Base (build tools) ───────────────────────────────────────────────────────
# Development, test and the production dependency build can compile a package
# that ships no wheel for this platform.
FROM runtime-base AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# ─── Dependencies ─────────────────────────────────────────────────────────────
FROM base AS deps

COPY pyproject.toml ./
RUN python -m pip install --upgrade pip==26.2 setuptools==84.1.0 hatchling && pip install -e ".[dev]"

# ─── Development ──────────────────────────────────────────────────────────────
FROM deps AS development

COPY . .

RUN useradd -m -u 1000 appuser && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

# ─── Test ──────────────────────────────────────────────────────────────────────
FROM deps AS test

COPY . .

RUN useradd -m -u 1000 appuser && chown -R appuser:appuser /app
USER appuser

# Coverage floor: fail the build if critical-path coverage regresses (86% on 2026-09-27).
CMD ["python", "-m", "pytest", "-v", "--cov=app", "--cov-report=term", "--cov-fail-under=80"]

# ─── Production ───────────────────────────────────────────────────────────────
# Intentionally the LAST stage in this file: platforms that build a
# multi-stage Dockerfile without an explicit --target (e.g. Render's
# render.yaml, which has no target-selection field) build whichever stage
# is defined last. docker-compose.yml still targets each stage by name
# explicitly, so local dev/test are unaffected by this ordering.
# Dependencies are installed into a virtualenv with the build tools available,
# then only the virtualenv is copied into the runtime image (no compilers there).
FROM base AS production-deps

RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
COPY pyproject.toml ./
RUN python -m pip install --upgrade pip==26.2 setuptools==84.1.0 hatchling && pip install -e "."

FROM runtime-base AS production

COPY --from=production-deps /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH

# CI supplies the immutable commit used to build this image.
ARG GIT_SHA=unknown
ENV GIT_SHA=${GIT_SHA}
LABEL org.opencontainers.image.revision=${GIT_SHA}

COPY . .

RUN useradd -m -u 1000 appuser \
    && mkdir -p /app/data \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["sh", "start-production.sh"]
