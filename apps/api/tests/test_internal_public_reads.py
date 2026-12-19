"""SSR credentials must not become an anonymous rate limit bypass."""

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from starlette.requests import Request

from app.core.internal_public_reads import trusted_public_read
from app.core.middleware import RateLimitMiddleware

TOKEN = "test-only-public-read-credential-123456789"
JOB = "/api/v1/jobs/fc8a883d-0340-455d-867e-13ae44445fbe"


def request(path=JOB, method="GET", token=TOKEN):
    return Request({"type": "http", "method": method, "path": path,
                    "headers": [(b"x-rap-public-read-token", token.encode())]})


def test_exact_public_get_scope(monkeypatch):
    monkeypatch.setenv("INTERNAL_PUBLIC_READ_TOKEN", TOKEN)
    for path in [JOB, JOB + "/availability", "/api/v1/jobs", "/api/v1/jobs/landing-stats",
                 "/api/v1/jobs/landing-snapshot", "/api/v1/jobs/employer-sitemap",
                 "/api/v1/jobs/employers/acme", "/api/v1/public/sitemap-counts",
                 "/api/v1/public/sitemap-entries", "/api/v1/engineers/" + JOB.rsplit("/", 1)[1]]:
        assert trusted_public_read(request(path)), path
    for path in ["/api/v1/auth/me", "/api/v1/engineers/me", JOB + "/applications",
                 "/api/v1/matching", "/api/v1/jobs/../auth/me", "/api/v1/jobs/anything"]:
        assert not trusted_public_read(request(path)), path
    assert not trusted_public_read(request(method="POST"))
    assert not trusted_public_read(request(token="wrong"))
    monkeypatch.delenv("INTERNAL_PUBLIC_READ_TOKEN")
    assert not trusted_public_read(request(token=""))
    monkeypatch.setenv("INTERNAL_PUBLIC_READ_TOKEN", "short")
    assert not trusted_public_read(request(token="short"))


@pytest.mark.asyncio
async def test_exhausted_public_budget_still_allows_only_credentialed_ssr(monkeypatch):
    import app.core.rate_limiter as limiter
    monkeypatch.setenv("INTERNAL_PUBLIC_READ_TOKEN", TOKEN)
    async def exhausted(**kwargs):
        return False, 0, 60
    monkeypatch.setattr(limiter, "check_rate_limit", exhausted)
    app = FastAPI()
    app.add_middleware(RateLimitMiddleware)
    @app.get(JOB)
    async def job():
        return {"title": "Public job"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get(JOB)).status_code == 429
        assert (await client.get(JOB, headers={"x-forwarded-for": "127.0.0.1", "user-agent": "Googlebot"})).status_code == 429
        assert (await client.get(JOB, headers={"x-rap-public-read-token": TOKEN})).status_code == 200
        assert (await client.post(JOB, headers={"x-rap-public-read-token": TOKEN})).status_code == 429
