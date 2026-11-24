"""Document share links (scope, audience, expiry, revoke) and live cursors on the presence heartbeat."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient

from app.domains.companies.models import CompanyProfile, OrganisationMember


async def _user(client: AsyncClient):
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": f"lnk_{uuid.uuid4().hex[:8]}@test.com", "password": "Password123!", "full_name": "Link U", "role": "ENGINEER"},
    )
    b = res.json()
    return b["user"]["id"], {"Authorization": f"Bearer {b['access_token']}"}


async def _doc(client: AsyncClient, h: dict, kind: str = "DOC") -> str:
    return (await client.post("/api/v1/documents", json={"kind": kind, "title": "Linked"}, headers=h)).json()["id"]


def _with(h: dict, token: str) -> dict:
    return {**h, "X-Document-Link": token}


@pytest.mark.asyncio
async def test_link_scopes_are_enforced(client: AsyncClient):
    _, owner = await _user(client)
    _, guest = await _user(client)
    d = await _doc(client, owner)
    url = f"/api/v1/documents/{d}"
    view = (await client.post(f"{url}/links", json={"role": "VIEW"}, headers=owner)).json()
    comment = (await client.post(f"{url}/links", json={"role": "COMMENT"}, headers=owner)).json()
    edit = (await client.post(f"{url}/links", json={"role": "EDIT"}, headers=owner)).json()
    # No token, wrong token: nothing.
    assert (await client.get(url, headers=guest)).status_code == 404
    assert (await client.get(url, headers=_with(guest, "x" * 43))).status_code == 404
    # View link: read only.
    assert (await client.get(url, headers=_with(guest, view["token"]))).json()["my_role"] == "VIEW"
    assert (await client.post(f"{url}/comments", json={"body": "hi"}, headers=_with(guest, view["token"]))).status_code == 403
    assert (await client.put(url, json={"expected_version": 1, "title": "x"}, headers=_with(guest, view["token"]))).status_code == 403
    # Comment link: comments, no edits.
    assert (await client.post(f"{url}/comments", json={"body": "hi"}, headers=_with(guest, comment["token"]))).status_code == 201
    assert (await client.put(url, json={"expected_version": 1, "title": "x"}, headers=_with(guest, comment["token"]))).status_code == 403
    # Edit link: saves, but never owner powers.
    assert (await client.put(url, json={"expected_version": 1, "title": "x"}, headers=_with(guest, edit["token"]))).status_code == 200
    assert (await client.get(f"{url}/links", headers=_with(guest, edit["token"]))).status_code == 403
    assert (await client.post(f"{url}/links", json={"role": "EDIT"}, headers=_with(guest, edit["token"]))).status_code == 403
    assert (await client.delete(url, headers=_with(guest, edit["token"]))).status_code == 403
    # A link for one document opens no other.
    other = await _doc(client, owner)
    assert (await client.get(f"/api/v1/documents/{other}", headers=_with(guest, edit["token"]))).status_code == 404
    # Resolve tells the opener where the link goes; links are not listed for the guest.
    r = (await client.post("/api/v1/documents/links/resolve", json={"token": comment["token"]}, headers=guest)).json()
    assert r == {"document_id": d, "kind": "DOC", "title": "x", "my_role": "COMMENT"}
    assert (await client.get("/api/v1/documents", headers=guest)).json() == []
    # Tokens are shown once and stored hashed.
    listed = (await client.get(f"{url}/links", headers=owner)).json()
    assert len(listed) == 3
    assert all("token" not in x for x in listed)


@pytest.mark.asyncio
async def test_link_revoke_and_expiry(client: AsyncClient):
    _, owner = await _user(client)
    _, guest = await _user(client)
    d = await _doc(client, owner)
    url = f"/api/v1/documents/{d}"
    link = (await client.post(f"{url}/links", json={"role": "VIEW"}, headers=owner)).json()
    assert (await client.get(url, headers=_with(guest, link["token"]))).status_code == 200
    revoked = (await client.delete(f"{url}/links/{link['id']}", headers=owner)).json()
    assert revoked["active"] is False
    assert (await client.get(url, headers=_with(guest, link["token"]))).status_code == 404
    assert (await client.post("/api/v1/documents/links/resolve", json={"token": link["token"]}, headers=guest)).status_code == 404
    assert (await client.delete(f"{url}/links/{uuid.uuid4()}", headers=owner)).status_code == 404
    # Expiry in the past is refused; an expired link stops working.
    past = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    assert (await client.post(f"{url}/links", json={"role": "VIEW", "expires_at": past}, headers=owner)).status_code == 422
    soon = (datetime.now(UTC) + timedelta(seconds=1)).isoformat()
    short = (await client.post(f"{url}/links", json={"role": "VIEW", "expires_at": soon}, headers=owner)).json()
    from app.domains.documents import router as doc_router

    real = doc_router.datetime

    class Later(real):  # type: ignore[misc, valid-type]
        @classmethod
        def now(cls, tz=None):
            return real.now(tz) + timedelta(hours=1)

    doc_router.datetime = Later
    try:
        assert (await client.get(url, headers=_with(guest, short["token"]))).status_code == 404
    finally:
        doc_router.datetime = real
    # Revoking a link on someone else's document is impossible.
    _, stranger = await _user(client)
    assert (await client.delete(f"{url}/links/{short['id']}", headers=stranger)).status_code == 404


@pytest.mark.asyncio
async def test_organisation_only_links(client: AsyncClient, db):
    owner_id, owner = await _user(client)
    member_id, member = await _user(client)
    invited_id, invited = await _user(client)
    _, outsider = await _user(client)
    company = CompanyProfile(user_id=uuid.UUID(owner_id), name="Acme")
    db.add(company)
    await db.flush()
    db.add(OrganisationMember(company_id=company.id, user_id=uuid.UUID(member_id), status="active"))
    db.add(OrganisationMember(company_id=company.id, user_id=uuid.UUID(invited_id), status="invited"))
    await db.commit()
    d = await _doc(client, owner)
    url = f"/api/v1/documents/{d}"
    assert (await client.post(f"{url}/links", json={"role": "EDIT", "audience": "ORG"}, headers=owner)).status_code == 422
    assert (await client.post(f"{url}/links", json={"role": "EDIT", "audience": "ORG", "company_id": str(uuid.uuid4())}, headers=owner)).status_code == 422
    assert (await client.post(f"{url}/links", json={"role": "VIEW", "company_id": str(company.id)}, headers=owner)).status_code == 422
    link = (await client.post(f"{url}/links", json={"role": "EDIT", "audience": "ORG", "company_id": str(company.id)}, headers=owner)).json()
    assert (await client.get(url, headers=_with(member, link["token"]))).json()["my_role"] == "EDIT"
    assert (await client.get(url, headers=_with(invited, link["token"]))).status_code == 404
    assert (await client.get(url, headers=_with(outsider, link["token"]))).status_code == 404
    # Someone who isn't in the organisation can't make an ORG link for it either.
    d2 = await _doc(client, outsider)
    r = await client.post(f"/api/v1/documents/{d2}/links", json={"role": "VIEW", "audience": "ORG", "company_id": str(company.id)}, headers=outsider)
    assert r.status_code == 422


class _FakePipe:
    def __init__(self, store):
        self.s, self.ops = store, []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    def __getattr__(self, name):
        return lambda *a, **k: self.ops.append((name, a))

    async def execute(self):
        out = []
        for name, a in self.ops:
            if name == "zadd":
                self.s.setdefault(a[0], {}).update(a[1])
                out.append(1)
            elif name == "hset":
                self.s.setdefault(a[0], {})[a[1]] = a[2]
                out.append(1)
            elif name == "zremrangebyscore":
                z = self.s.get(a[0], {})
                for k in [k for k, v in z.items() if v <= a[2]]:
                    z.pop(k)
                out.append(0)
            elif name == "zrange":
                out.append([k.encode() for k in self.s.get(a[0], {})])
            elif name == "hgetall":
                out.append({k.encode(): v.encode() for k, v in self.s.get(a[0], {}).items()})
            else:
                out.append(True)
        return out


class _FakeRedis:
    store: dict = {}

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    def pipeline(self, transaction=True):
        return _FakePipe(self.store)


@pytest.mark.asyncio
async def test_presence_carries_cursors_and_rechecks_access(client: AsyncClient, monkeypatch):
    from redis.asyncio import Redis

    _FakeRedis.store = {}
    monkeypatch.setattr(Redis, "from_url", lambda *a, **k: _FakeRedis())
    _, owner = await _user(client)
    _, guest = await _user(client)
    d = await _doc(client, owner, "SHEET")
    url = f"/api/v1/documents/{d}"
    link = (await client.post(f"{url}/links", json={"role": "VIEW"}, headers=owner)).json()
    assert (await client.post(f"{url}/presence", json={"cursor": {"cell": "B4"}}, headers=guest)).status_code == 404
    bad = await client.post(f"{url}/presence", json={"cursor": {"cell": "<script>"}}, headers=owner)
    assert bad.status_code == 422
    await client.post(f"{url}/presence", json={"cursor": {"anchor": 3, "head": 9}}, headers=owner)
    r = (await client.post(f"{url}/presence", json={"cursor": {"cell": "B4", "sheet": "Sheet1"}}, headers=_with(guest, link["token"]))).json()
    by_me = {m["is_me"]: m for m in r["members"]}
    assert by_me[True]["cursor"] == {"cell": "B4", "sheet": "Sheet1"}
    assert by_me[False]["cursor"] == {"anchor": 3, "head": 9}
    # Revoking the link drops the guest from everyone's presence.
    await client.delete(f"{url}/links/{link['id']}", headers=owner)
    r = (await client.post(f"{url}/presence", headers=owner)).json()
    assert [m["is_me"] for m in r["members"]] == [True]
    assert r["members"][0]["cursor"] is None


@pytest.mark.asyncio
async def test_storage_export_stale_edits_and_deletion(client: AsyncClient, db, monkeypatch):
    import hashlib
    import json

    from redis.asyncio import Redis

    # SQLite does not enable FK actions by default; exercise production cascades.
    from sqlalchemy import select, text

    from app.domains.documents.models import DocumentShareLink
    await db.execute(text("PRAGMA foreign_keys=ON"))
    await db.commit()

    _FakeRedis.store = {}
    monkeypatch.setattr(Redis, "from_url", lambda *a, **k: _FakeRedis())
    _, owner = await _user(client)
    _, guest = await _user(client)
    d = await _doc(client, owner)
    url = f"/api/v1/documents/{d}"
    link = (await client.post(f"{url}/links", json={"role": "EDIT"}, headers=owner)).json()
    row = await db.scalar(select(DocumentShareLink).where(DocumentShareLink.id == uuid.UUID(link["id"])))
    assert row.token_hash == hashlib.sha256(link["token"].encode()).hexdigest()
    exported = (await client.get("/api/v1/auth/me/export", headers=owner)).json()
    metadata = exported["data"]["document_share_links"] if "data" in exported else exported["document_share_links"]
    assert metadata[0]["id"] == link["id"]
    assert not {"token", "token_hash", "url"}.intersection(metadata[0])
    assert link["token"] not in json.dumps(exported)
    assert (await client.post("/api/v1/documents/links/resolve", json={"token": link["token"]})).status_code == 401
    h = _with(guest, link["token"])
    await client.post(f"{url}/presence", json={"cursor": {"anchor": 1, "head": 2}}, headers=h)
    assert link["token"] not in json.dumps(_FakeRedis.store)
    assert row.token_hash in json.dumps(_FakeRedis.store)
    assert (await client.put(url, json={"expected_version": 1, "title": "saved"}, headers=h)).status_code == 200
    assert (await client.put(url, json={"expected_version": 1, "title": "stale"}, headers=h)).status_code == 409
    assert (await client.get(url, headers=h)).json()["title"] == "saved"
    assert (await client.request("DELETE", "/api/v1/auth/me", json={"confirm": "DELETE"}, headers=owner)).status_code == 204
    assert (await client.get(url, headers=h)).status_code == 404
    assert (await client.post("/api/v1/documents/links/resolve", json={"token": link["token"]}, headers=guest)).status_code == 404
    await db.commit()
    await db.execute(text("PRAGMA foreign_keys=OFF"))
    await db.commit()


@pytest.mark.asyncio
async def test_membership_revocation_hides_cursor(client: AsyncClient, db, monkeypatch):
    from redis.asyncio import Redis

    _FakeRedis.store = {}
    monkeypatch.setattr(Redis, "from_url", lambda *a, **k: _FakeRedis())
    owner_id, owner = await _user(client)
    member_id, member = await _user(client)
    company = CompanyProfile(user_id=uuid.UUID(owner_id), name="Org")
    db.add(company)
    await db.flush()
    membership = OrganisationMember(company_id=company.id, user_id=uuid.UUID(member_id), status="active")
    db.add(membership)
    await db.commit()
    d = await _doc(client, owner)
    url = f"/api/v1/documents/{d}"
    link = (await client.post(f"{url}/links", json={"role": "VIEW", "audience": "ORG", "company_id": str(company.id)}, headers=owner)).json()
    h = _with(member, link["token"])
    assert (await client.post(f"{url}/presence", json={"cursor": {"anchor": 1, "head": 2}}, headers=h)).status_code == 200
    r = (await client.post(f"{url}/presence", headers=owner)).json()
    assert len(r["members"]) == 2
    membership.status = "invited"
    await db.commit()
    assert (await client.post(f"{url}/presence", headers=h)).status_code == 404
    r = (await client.post(f"{url}/presence", headers=owner)).json()
    assert [m["user_id"] for m in r["members"]] == [owner_id]
    await client.delete(f"{url}/links/{link['id']}", headers=owner)
    assert (await client.post("/api/v1/documents/links/resolve", json={"token": link["token"]}, headers=owner)).status_code == 404


def test_migration_enables_deny_by_default_rls():
    """Verify emitted PostgreSQL DDL; this is not a live RLS role test."""
    import importlib.util
    import io
    from pathlib import Path

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    path = Path(__file__).parents[1] / "alembic/versions/093_doc_share_links.py"
    spec = importlib.util.spec_from_file_location("doc_links_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    sql = io.StringIO()
    context = MigrationContext.configure(dialect_name="postgresql", opts={"as_sql": True, "output_buffer": sql})
    with Operations.context(context):
        module.upgrade()
    emitted = sql.getvalue()
    assert "ALTER TABLE document_share_links ENABLE ROW LEVEL SECURITY" in emitted
    assert "CREATE POLICY" not in emitted
    assert "FOREIGN KEY(document_id) REFERENCES documents (id) ON DELETE CASCADE" in emitted
    assert "UNIQUE (token_hash)" in emitted
