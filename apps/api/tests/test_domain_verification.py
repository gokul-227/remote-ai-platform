"""RAP-F-047: company domain verification by DNS TXT record or an emailed single-use link."""

import re
from datetime import UTC, datetime, timedelta

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from sqlalchemy import select

from app.core.config import settings
from app.domains.companies import domain_verification as dv
from app.domains.companies.models import CompanyDomainCheck
from app.domains.notifications.models import EmailOutbox

URL = "/api/v1/companies/me/verify-domain"


def test_domains_are_normalised_and_shared_ones_refused():
    assert dv.normalise_domain("https://www.Example.com/jobs?x=1") == "example.com"
    assert dv.normalise_domain("careers.example.co.uk") == "careers.example.co.uk"
    assert dv.normalise_domain("bücher.de") == "xn--bcher-kva.de"
    for bad in ("", "localhost", "http://10.0.0.1", "exa mple.com", "-bad.com"):
        assert dv.normalise_domain(bad) is None, bad
    assert dv.is_shared("gmail.com")
    assert dv.is_shared("acme.github.io")
    assert not dv.is_shared("acme.com")


async def _org(client: AsyncClient, token: str, website: str | None = "https://www.acme-example.com") -> dict:
    me = {"Authorization": f"Bearer {token}"}
    res = await client.post("/api/v1/companies/me", headers=me, json={"name": "Acme", "website": website})
    assert res.status_code == 201, res.text
    return me


@pytest.mark.asyncio
async def test_dns_record_verifies_and_shows_the_badge(client: AsyncClient, company_token, monkeypatch):
    me = await _org(client, company_token)
    started = (await client.post(URL, headers=me, json={"method": "dns"})).json()
    pending = started["pending"]
    assert pending["record_name"] == "_rap-verify.acme-example.com"
    assert pending["record_value"].startswith("rap-verify=")
    assert started["verified_domain"] is None

    published: list[str] = []

    async def fake_lookup(name: str) -> list[str]:
        assert name == "_rap-verify.acme-example.com"
        return published

    monkeypatch.setattr(dv, "lookup_txt", fake_lookup)
    missing = await client.post(f"{URL}/check", headers=me)
    assert missing.status_code == 409
    published.extend(["v=spf1 -all", pending["record_value"]])
    done = await client.post(f"{URL}/check", headers=me)
    assert done.status_code == 200, done.text
    assert done.json()["verified_domain"] == "acme-example.com"
    assert done.json()["pending"] is None

    page = (await client.get("/api/v1/companies/me", headers=me)).json()
    assert page["verified_domain"] == "acme-example.com"
    # Moving the website to another domain hides the badge.
    await client.put("/api/v1/companies/me", headers=me, json={"website": "https://other-example.org"})
    assert (await client.get("/api/v1/companies/me", headers=me)).json()["verified_domain"] is None
    assert (await client.get(URL, headers=me)).json()["verified_domain"] is None


@pytest.mark.asyncio
async def test_email_link_is_single_use_and_expires(client: AsyncClient, company_token, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://app.example.com")
    me = await _org(client, company_token)
    bad = await client.post(URL, headers=me, json={"method": "email", "email_name": "bad name@x"})
    assert bad.status_code == 422
    started = await client.post(URL, headers=me, json={"method": "email", "email_name": "Admin"})
    assert started.json()["pending"]["email"] == "admin@acme-example.com"
    async with TestingSessionLocal() as db:
        mail = await db.scalar(select(EmailOutbox).where(EmailOutbox.kind == "domain_verification"))
        assert mail.to_address == "admin@acme-example.com"
        token = re.search(r"verify_domain=([\w-]+)", mail.html).group(1)
        check = await db.scalar(select(CompanyDomainCheck))
        assert check.token_hash != token  # only the hash is stored

    confirm = "/api/v1/companies/verify-domain/confirm"
    assert (await client.post(confirm, headers=me, json={"token": "x" * 40})).status_code == 410
    ok = await client.post(confirm, headers=me, json={"token": token})
    assert ok.status_code == 200, ok.text
    assert ok.json()["verified_domain"] == "acme-example.com"
    assert (await client.post(confirm, headers=me, json={"token": token})).status_code == 410  # used

    # An expired link does nothing.
    await client.delete(URL, headers=me)
    await client.post(URL, headers=me, json={"method": "email", "email_name": "hr"})
    async with TestingSessionLocal() as db:
        mails = (await db.scalars(select(EmailOutbox).where(EmailOutbox.kind == "domain_verification"))).all()
        token2 = re.search(r"verify_domain=([\w-]+)", mails[-1].html).group(1)
        for row in (await db.scalars(select(CompanyDomainCheck))).all():
            row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        await db.commit()
    assert (await client.post(confirm, headers=me, json={"token": token2})).status_code == 410
    assert (await client.get(URL, headers=me)).json()["verified_domain"] is None


@pytest.mark.asyncio
async def test_email_method_needs_email_set_up(client: AsyncClient, company_token, monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "none")
    me = await _org(client, company_token)
    assert (await client.get(URL, headers=me)).json()["email_available"] is False
    res = await client.post(URL, headers=me, json={"method": "email", "email_name": "admin"})
    assert res.status_code == 503


@pytest.mark.asyncio
async def test_refuses_without_website_shared_domains_and_non_managers(
    client: AsyncClient, company_token, engineer_token
):
    me = await _org(client, company_token, website=None)
    assert (await client.post(URL, headers=me, json={"method": "dns"})).status_code == 422
    await client.put("/api/v1/companies/me", headers=me, json={"website": "https://acme.github.io"})
    shared = await client.post(URL, headers=me, json={"method": "dns"})
    assert shared.status_code == 422
    assert "shared" in shared.text
    other = {"Authorization": f"Bearer {engineer_token}"}
    assert (await client.post(URL, headers=other, json={"method": "dns"})).status_code == 403


@pytest.mark.asyncio
async def test_attempts_are_limited_per_day(client: AsyncClient, company_token):
    me = await _org(client, company_token)
    for _ in range(dv.MAX_CHECKS_PER_DAY):
        assert (await client.post(URL, headers=me, json={"method": "dns"})).status_code == 200
    assert (await client.post(URL, headers=me, json={"method": "dns"})).status_code == 429


@pytest.mark.asyncio
async def test_outbox_sends_to_the_given_address_only_for_an_active_requester(db, test_user, monkeypatch):
    from app.services.email import outbox

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    sent: list[str] = []

    class Fake:
        async def send_email(self, to, subject, html, idempotency_key=None):
            sent.append(to)
            return type("R", (), {"sent": True, "provider_message_id": "m", "retryable": False, "error": None})()

    monkeypatch.setattr(outbox, "get_email_provider", lambda: Fake())
    await outbox.enqueue_email(db, test_user.id, "k1", "domain_verification", "s", "<p>x</p>", to_address="admin@acme-example.com")
    await outbox.enqueue_email(db, test_user.id, "k2", "job_alert", "s", "<p>x</p>")
    await db.commit()
    await outbox.dispatch_due(db)
    assert sorted(sent) == ["admin@acme-example.com", test_user.email]

    test_user.is_active = False
    await outbox.enqueue_email(db, test_user.id, "k3", "domain_verification", "s", "<p>x</p>", to_address="hr@acme-example.com")
    await db.commit()
    await outbox.dispatch_due(db)
    assert "hr@acme-example.com" not in sent


@pytest.mark.asyncio
async def test_file_proof(client, company_token, monkeypatch):
    import httpx

    from app.domains.social import news

    me = await _org(client, company_token)
    start = await client.post(URL, headers=me, json={"method": "file"})
    pending = start.json()["pending"]
    body = "incorrect"

    async def fetch(url, *, redirects):
        assert not redirects
        assert url == "https://acme-example.com/.well-known/rap-verify.txt"
        return httpx.Response(200, text=body)

    monkeypatch.setattr(news, "_default_fetch", fetch)
    assert (await client.post(URL + "/check", headers=me)).status_code == 409
    body = pending["record_value"]
    assert (await client.post(URL + "/check", headers=me)).json()["domain_method"] == "file"
    assert (await client.post(URL + "/check", headers=me)).status_code == 409


def test_proof_periods_and_disposable_domains():
    def ago(days):
        return datetime.now(UTC) - timedelta(days=days)

    for days, method, ok in ((0, "dns", True), (43, "dns", True), (45, "file", False),
                             (300, "email", True), (300, None, True), (366, "email", False)):
        assert dv.fresh(ago(days), method) is ok, (days, method)
    assert dv.is_shared("mail.mailinator.com")
    assert dv.is_shared("sub.mailnesia.com")
    assert dv.normalise_domain("https://[bad") is None


@pytest.mark.asyncio
async def test_second_proof_offers_join_only(client, company_token, test_user, db, monkeypatch):
    from app.domains.companies.models import CompanyProfile
    from app.domains.notifications.models import Notification

    owner = CompanyProfile(user_id=test_user.id, name="Original", website="https://acme-example.com",
                           verified_domain="acme-example.com", domain_method="dns",
                           domain_verified_at=datetime.now(UTC))
    db.add(owner)
    await db.commit()
    me = await _org(client, company_token)
    start = await client.post(URL, headers=me, json={"method": "dns"})
    assert (await client.post(URL + "/join", headers=me)).status_code == 409

    async def lookup(name):
        return [start.json()["pending"]["record_value"]]

    monkeypatch.setattr(dv, "lookup_txt", lookup)
    result = (await client.post(URL + "/check", headers=me)).json()
    assert result["verified_domain"] is None
    assert result["pending"]["method"] == "join"
    assert (await client.post(URL + "/join", headers=me)).status_code == 200
    assert (await client.post(URL + "/join", headers=me)).status_code == 409
    assert await db.scalar(select(Notification).where(
        Notification.user_id == test_user.id, Notification.kind == "company_join_request"
    ))


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["dns", "file", "email"])
async def test_disposable_refused_before_challenge(client, company_token, method):
    me = await _org(client, company_token, "https://sub.mailnesia.com")
    assert (await client.post(URL, headers=me, json={"method": method})).status_code == 422
    assert (await client.get(URL, headers=me)).json()["pending"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", ["redirect", "timeout", "unavailable", "changed"])
async def test_file_refusals(client, company_token, monkeypatch, failure):
    import httpx

    from app.domains.social import news

    me = await _org(client, company_token)
    started = await client.post(URL, headers=me, json={"method": "file"})
    expected = started.json()["pending"]["record_value"]

    async def fetch(url, *, redirects):
        assert not redirects
        if failure == "timeout":
            raise TimeoutError
        if failure == "unavailable":
            raise httpx.ConnectError("unavailable")
        return httpx.Response(302 if failure == "redirect" else 200, text=expected)

    monkeypatch.setattr(news, "_default_fetch", fetch)
    if failure == "changed":
        await client.put("/api/v1/companies/me", headers=me, json={"website": "https://new.example"})
    assert (await client.post(URL + "/check", headers=me)).status_code == 409
    assert (await client.get(URL, headers=me)).json()["verified_domain"] is None


@pytest.mark.asyncio
async def test_company_attempt_limit_covers_checks_and_confirmations(client, company_token, monkeypatch):
    from unittest.mock import AsyncMock

    me = await _org(client, company_token)
    monkeypatch.setattr(dv, "check_bucket", AsyncMock(return_value=(False, 0, 60)))
    for path, body in (
        (URL, {"method": "dns"}),
        (URL + "/join", {}),
        (URL + "/check", {}),
        ("/api/v1/companies/verify-domain/confirm", {"token": "x" * 30}),
    ):
        assert (await client.post(path, headers=me, json=body)).status_code == 429


@pytest.mark.asyncio
async def test_published_proofs_renew_themselves(client, company_token, db, monkeypatch):
    from app.domains.companies.models import CompanyProfile
    from app.domains.notifications.models import Notification

    me = await _org(client, company_token)
    value = (await client.post(URL, headers=me, json={"method": "dns"})).json()["pending"]["record_value"]
    found = [value]

    async def lookup(name):
        return found

    monkeypatch.setattr(dv, "lookup_txt", lookup)
    assert (await client.post(URL + "/check", headers=me)).status_code == 200
    company = await db.scalar(select(CompanyProfile).where(CompanyProfile.verified_domain == "acme-example.com"))

    async def run(age: int) -> dict[str, int]:
        company.domain_verified_at = datetime.now(UTC) - timedelta(days=age)
        await db.commit()
        return await dv.recheck_domains(db)

    async def told() -> int:
        return len(list(await db.scalars(select(Notification).where(Notification.kind == "company_domain_missing"))))

    assert await run(5) == {"renewed": 0, "missing": 0}
    assert await run(31) == {"renewed": 1, "missing": 0}
    assert dv.badge_domain(company) == "acme-example.com"
    assert datetime.now(UTC) - company.domain_verified_at.replace(tzinfo=UTC) < timedelta(minutes=1)
    found.clear()
    assert await run(31) == {"renewed": 0, "missing": 1}
    assert await told() == 0  # may only be a short outage
    assert dv.badge_domain(company) == "acme-example.com"
    await run(34)
    await run(35)
    assert await told() == 1
    assert await run(45) == {"renewed": 0, "missing": 0}
    assert dv.badge_domain(company) is None
