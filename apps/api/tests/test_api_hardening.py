"""
Regression tests for the CORS / security-headers / API-docs-exposure slice
of the app-security audit.

`app.main.app` is a module-level singleton built once at import time under
the test suite's normal (non-production) settings, so a couple of these
tests build a *fresh* app via `create_app()` after monkeypatching
`settings.APP_ENV` to "production" -- this exercises the same environment
branch Render actually runs under without mutating the shared `app` object
other test modules import.
"""

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.main import app, create_app


@pytest.mark.asyncio
async def test_docs_endpoints_are_public_in_development():
    """Ground-rule check: /docs must stay open in local dev (unchanged behavior)."""
    assert settings.is_production is False
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            response = await client.get(path)
            assert response.headers["X-Robots-Tag"] == "noindex, nofollow"
            assert response.status_code == 200, path


@pytest.mark.asyncio
async def test_docs_endpoints_are_disabled_in_production(monkeypatch):
    """
    /docs, /redoc and /openapi.json map the entire API surface -- every route,
    request/response schema, and auth requirement -- for anyone who asks.
    Previously enabled unconditionally regardless of environment; must 404 in
    a production-like config.
    """
    monkeypatch.setattr(settings, "APP_ENV", "production")
    prod_app = create_app()

    transport = ASGITransport(app=prod_app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            response = await client.get(path)
            assert response.status_code == 404, path


@pytest.mark.asyncio
async def test_security_headers_present_on_normal_response():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health/live")
        assert response.status_code == 200
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert "camera=()" in response.headers["Permissions-Policy"]
        assert response.headers["Strict-Transport-Security"] == (
            "max-age=63072000; includeSubDomains; preload"
        )


def test_edge_does_not_repeat_api_security_headers():
    """The API sets HSTS/nosniff itself; the edge must not add a second copy."""
    from pathlib import Path

    caddyfile = Path(__file__).resolve().parents[3] / "infra" / "docker" / "Caddyfile"
    api_block = caddyfile.read_text().split("{$API_HOST:api.remoteaiplatform.com}", 1)[1]
    assert "Strict-Transport-Security" not in api_block
    assert "X-Content-Type-Options" not in api_block


@pytest.mark.asyncio
async def test_cors_rejects_disallowed_origin():
    """
    CORS_ORIGINS is an explicit allowlist (see app.core.config.Settings) --
    a request whose Origin header isn't on that list must not get an
    Access-Control-Allow-Origin back, even for a simple (non-preflight) GET,
    since allow_credentials=True means the browser will only expose the
    response to script if that header echoes the request's own origin.
    """
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/health/live", headers={"Origin": "https://evil-attacker.example"}
        )
        assert response.status_code == 200  # request itself isn't blocked server-side
        assert "access-control-allow-origin" not in {k.lower() for k in response.headers}


@pytest.mark.asyncio
async def test_cors_accepts_allowlisted_origin():
    allowed_origin = settings.CORS_ORIGINS[0]
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health/live", headers={"Origin": allowed_origin})
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == allowed_origin
        assert response.headers["access-control-allow-credentials"] == "true"


def test_production_settings_reject_wildcard_cors(monkeypatch):
    """
    allow_origins=["*"] combined with allow_credentials=True (as configured in
    app.main.create_app) would let any site make credentialed cross-origin
    requests. validate_production_settings() must keep refusing to boot with
    that combination in a production-like environment.
    """
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "CORS_ORIGINS_RAW", "*")
    # Satisfy the other production checks so the CORS one is isolated.
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        "postgresql+asyncpg://user:pass@real-host:5432/db",
    )
    monkeypatch.setattr(settings, "MINIO_SECRET_KEY", "a-real-secret")

    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        settings.validate_production_settings()


@pytest.mark.asyncio
async def test_error_cors_only_for_allowed_origin(monkeypatch):
    monkeypatch.setattr(settings, "CORS_ORIGINS_RAW", "https://app.example")
    test_app = create_app()

    @test_app.get("/broken")
    async def broken():
        raise RuntimeError("private")

    async with AsyncClient(transport=ASGITransport(app=test_app, raise_app_exceptions=False), base_url="http://test") as client:
        for origin in ("https://app.example", "https://other.example"):
            result = await client.get("/broken", headers={"Origin": origin})
            assert result.status_code == 500
            assert "private" not in result.text
            assert result.headers.get("access-control-allow-origin") == (origin if origin in settings.CORS_ORIGINS else None)


def test_edge_excludes_staff_status_and_api_before_upstream_dispatch():
    from pathlib import Path

    config = (Path(__file__).resolve().parents[3] / "infra/docker/Caddyfile").read_text()
    for host in ("ADMIN_HOST", "API_HOST"):
        block = config.split("{$" + host + ":", 1)[1].split("\n}", 1)[0]
        assert 'header >X-Robots-Tag "noindex, nofollow"' in block


def test_error_tracking_host_is_closed_to_search_engines():
    """F005: the error-report host answers robots.txt with Disallow: / and marks every reply noindex."""
    from pathlib import Path

    config = (Path(__file__).resolve().parents[3] / "infra/docker/Caddyfile").read_text()
    block = config.split("{$ERRORS_HOST:", 1)[1].split("\n}\n", 1)[0]
    assert 'header >X-Robots-Tag "noindex, nofollow"' in block
    robots = block.split("handle /robots.txt {", 1)[1].split("\t}", 1)[0]
    assert 'respond "User-agent: *\nDisallow: /\n" 200' in robots
    # robots.txt is answered before the catch-all 404.
    assert block.index("handle /robots.txt") < block.index("respond 404")
