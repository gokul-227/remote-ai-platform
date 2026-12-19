import pytest


def test_production_settings_reject_development_secrets(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "MINIO_SECRET_KEY", "minioadmin_dev_password")
    with pytest.raises(RuntimeError, match="Invalid production configuration"):
        settings.validate_production_settings()


def test_development_settings_allow_local_defaults(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "development")
    settings.validate_production_settings()


def test_render_env_is_treated_as_production_even_if_app_env_is_missing(monkeypatch):
    """Regression test for a real incident: a Render env-var wipe dropped
    APP_ENV, which silently disabled every production safety check because
    is_production depended on APP_ENV alone. Render always sets RENDER=true,
    so that must independently trigger production semantics."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setenv("RENDER", "true")
    assert settings.is_production is True
    with pytest.raises(RuntimeError, match="Invalid production configuration"):
        settings.validate_production_settings()


def test_production_settings_reject_dev_default_database_url(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        "postgresql+asyncpg://remote_ai_platform:remote_ai_platform_dev_password@localhost:5432/remote_ai_platform",
    )
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        settings.validate_production_settings()


def test_production_settings_reject_any_localhost_database_url(monkeypatch):
    """Even a DATABASE_URL with different credentials than the known dev
    default must be rejected in production if it still points at localhost --
    it can never be reachable from a real deployment."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(
        settings,
        "DATABASE_URL",
        "postgresql+asyncpg://someuser:somepassword@localhost:5432/somedb",
    )
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        settings.validate_production_settings()


def test_production_settings_reject_debug_enabled(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "DEBUG", True)
    with pytest.raises(RuntimeError, match="DEBUG"):
        settings.validate_production_settings()


def test_production_settings_reject_localhost_minio_endpoint(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "localhost:9000")
    with pytest.raises(RuntimeError, match="MINIO_ENDPOINT"):
        settings.validate_production_settings()


def test_production_settings_reject_localhost_minio_public_endpoint(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "MINIO_PUBLIC_ENDPOINT", "http://127.0.0.1:9000")
    with pytest.raises(RuntimeError, match="MINIO_PUBLIC_ENDPOINT"):
        settings.validate_production_settings()


def test_production_settings_reject_wildcard_cors(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "CORS_ORIGINS_RAW", "*")
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        settings.validate_production_settings()


def test_migration_revision_ids_fit_alembic_version_column():
    """alembic_version.version_num is VARCHAR(32) on PostgreSQL; a longer
    revision id fails the startup migration (SQLite does not enforce it)."""
    import re
    from pathlib import Path

    versions = Path(__file__).resolve().parents[1] / "alembic" / "versions"
    too_long = [
        rev
        for f in versions.glob("*.py")
        for rev in re.findall(r'^revision = "([^"]+)"', f.read_text(), re.M)
        if len(rev) > 32
    ]
    assert too_long == []


def test_production_alias_rejects_mock_identity_and_example_password(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", " Prod ")
    monkeypatch.setattr(settings, "AUTH_ACCEPT_SUPABASE", True)
    monkeypatch.setattr(settings, "SUPABASE_URL", "http://mock.invalid")
    monkeypatch.setattr(settings, "DATABASE_URL", "postgresql://example:replace_with_database_password@db.invalid/db")
    with pytest.raises(RuntimeError, match="DATABASE_URL.*SUPABASE_URL"):
        settings.validate_production_settings()


@pytest.mark.asyncio
async def test_job_redirect_stays_on_provider_origin():
    import httpx

    from app.domains.jobs.aggregators.robots import check_redirect

    seen = []

    def respond(request):
        seen.append(request.url.host)
        location = {"/": "https://www.feed.invalid/next", "/next": "http://169.254.169.254/latest"}[request.url.path]
        return httpx.Response(302, headers={"Location": location})

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(respond),
        follow_redirects=True,
        event_hooks={"response": [check_redirect]},
    ) as client:
        with pytest.raises(httpx.RequestError, match="Unsafe"):
            await client.get("https://feed.invalid/")
    assert seen == ["feed.invalid", "www.feed.invalid"]
