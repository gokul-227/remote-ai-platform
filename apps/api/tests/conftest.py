"""
Pytest configuration and async test fixtures.
"""

import asyncio
import uuid
from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.ext.compiler import compiles

from app.core.database import Base, get_db, session_dependency
from app.domains.auth.models import User, UserRole
from app.main import app


@compiles(JSONB, "sqlite")
def compile_jsonb_sqlite(type_, compiler, **kw):
    return "JSON"


@compiles(UUID, "sqlite")
def compile_uuid_sqlite(type_, compiler, **kw):
    return "CHAR(36)"


# Use SQLite in-memory for fast unit testing
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"

engine = create_async_engine(TEST_DATABASE_URL, echo=False)
TestingSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(autouse=True)
async def init_db():
    from app.domains.jobs import list_cache

    list_cache.clear()  # Cached pages never outlive the database they were read from.
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


# Same commit-before-response behaviour as production, on the test database.
override_get_db = session_dependency(TestingSessionLocal)


app.dependency_overrides[get_db] = override_get_db

# Test-only sign-up/sign-in that mint Supabase-style tokens (see auth_support).
from auth_support import FAKE_JWKS_CLIENT, TEST_SUPABASE_URL, test_auth_router  # noqa: E402

app.include_router(test_auth_router)


@pytest.fixture(autouse=True)
def instant_import_retries(monkeypatch):
    """Importer retry/backoff waits take no time in tests."""
    from app.domains.jobs.aggregators import base as aggregator_base

    async def instant(_seconds: float) -> None:
        return None

    monkeypatch.setattr(aggregator_base, "_sleep", instant)


@pytest.fixture(autouse=True)
def supabase_test_keys(monkeypatch):
    """Verify tokens with the test key instead of Supabase's JWKS."""
    from app.core.config import settings
    from app.domains.auth import supabase_auth

    monkeypatch.setattr(settings, "SUPABASE_URL", TEST_SUPABASE_URL)
    monkeypatch.setattr(supabase_auth, "_jwks_client", FAKE_JWKS_CLIENT)


@pytest.fixture(autouse=True)
def independent_sessions_use_test_db(monkeypatch):
    """Code that opens its own session (e.g. AI usage metering, which must not
    share the request's transaction) uses the test database too."""
    from app.core import database

    monkeypatch.setattr(database, "AsyncSessionFactory", TestingSessionLocal)


@pytest.fixture(autouse=True)
def isolate_rate_limiting():
    """
    Isolate rate limiter state between tests.
    Sets high limit for general test suite and clears in-memory sliding windows.
    """
    import app.core.rate_limiter as rl
    from app.core.config import settings
    orig_limit = settings.RATE_LIMIT_MAX_REQUESTS
    settings.RATE_LIMIT_MAX_REQUESTS = 1000
    rl.reset_fallback_state()
    yield
    settings.RATE_LIMIT_MAX_REQUESTS = orig_limit
    rl.reset_fallback_state()


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://testserver"
    ) as ac:
        yield ac

@pytest.fixture
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with TestingSessionLocal() as session:
        yield session

@pytest.fixture
async def test_user(db: AsyncSession) -> User:
    """Create a test user with ENGINEER role."""
    user = User(
        id=uuid.uuid4(),
        auth_subject=str(uuid.uuid4()),
        email="test@example.com",
        full_name="Test User",
        role=UserRole.ENGINEER,
        is_active=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user

@pytest.fixture
async def auth_headers(test_user: User) -> dict[str, str]:
    """Supabase-style bearer headers for the test user."""
    from auth_support import token_for
    return {"Authorization": f"Bearer {token_for(test_user)}"}


@pytest.fixture
async def engineer_token(client: AsyncClient) -> str:
    """Register an engineer and return a valid access token."""
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": f"engineer_{uuid.uuid4().hex[:8]}@test.com",
            "password": "EngineerPass123!",
            "full_name": "Test Engineer",
            "role": "ENGINEER",
        },
    )
    assert resp.status_code == 200, f"Engineer registration failed: {resp.text}"
    return resp.json()["access_token"]


@pytest.fixture
async def company_token(client: AsyncClient) -> str:
    """Register a company user and return a valid access token."""
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": f"company_{uuid.uuid4().hex[:8]}@test.com",
            "password": "CompanyPass123!",
            "full_name": "Test Company",
            "role": "COMPANY",
        },
    )
    assert resp.status_code == 200, f"Company registration failed: {resp.text}"
    return resp.json()["access_token"]


@pytest.fixture
def marketplace_payments_enabled():
    """Money movement is gated off by default; opt in for payment-flow tests."""
    from app.core.config import settings
    orig = settings.MARKETPLACE_PAYMENTS_ENABLED
    settings.MARKETPLACE_PAYMENTS_ENABLED = True
    yield
    settings.MARKETPLACE_PAYMENTS_ENABLED = orig


@pytest.fixture(autouse=True)
def no_github_calls(monkeypatch):
    """Deliverable submissions check commits on GitHub; tests never reach the network."""

    async def _unverified(repo_url: str, sha: str, token: str | None = None) -> str:
        return "UNVERIFIED"

    monkeypatch.setattr("app.domains.deliverables.router.check_commit", _unverified)


@pytest.fixture(autouse=True)
def _no_bundled_boards_or_robots(monkeypatch):
    """Tests name their own boards and never read robots.txt unless they opt in."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "ATS_BUNDLED_LISTS", False)
    monkeypatch.setattr(settings, "JOB_SOURCE_RESPECT_ROBOTS", False)
