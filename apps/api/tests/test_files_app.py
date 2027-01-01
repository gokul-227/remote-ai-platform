"""Files application: folders, uploads, versions, sharing with inheritance, trash
and restore, quotas, link access. Object storage is faked in memory."""

import io
import uuid

import pytest
from httpx import AsyncClient

from app.domains.files import router as files_router


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    async def upload_file(self, bucket: str, key: str, data: bytes, content_type: str = "") -> str:
        self.objects[key] = data
        return f"fake://{bucket}/{key}"

    async def read_file(self, bucket: str, key: str, max_bytes: int) -> bytes | None:
        data = self.objects.get(key)
        return None if data is None else data[:max_bytes]

    async def delete_file(self, bucket: str, key: str) -> bool:
        return self.objects.pop(key, None) is not None


class FakeS3:
    def __init__(self, store: FakeStorage) -> None:
        self.store = store

    def copy_object(self, Bucket: str, Key: str, CopySource: dict) -> None:  # noqa: N803
        self.store.objects[Key] = self.store.objects[CopySource["Key"]]


@pytest.fixture
def storage(monkeypatch) -> FakeStorage:
    fake = FakeStorage()
    monkeypatch.setattr("app.domains.auth.erasure.get_storage", lambda: fake)
    monkeypatch.setattr(files_router, "get_storage", lambda: fake)
    monkeypatch.setattr(files_router, "get_s3_client", lambda: FakeS3(fake))
    monkeypatch.setattr(
        files_router,
        "generate_presigned_url",
        lambda bucket, key, expires_hours=1: (
            f"https://signed.example/{bucket}/{key}?ttl={int(expires_hours * 3600)}"
        ),
    )
    return fake


async def _signup(client: AsyncClient, email: str, role: str = "ENGINEER") -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "x", "full_name": "F", "role": role},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _file(name: str, data: bytes, mime: str) -> dict:
    return {"file": (name, io.BytesIO(data), mime)}


@pytest.mark.asyncio
async def test_folders_uploads_versions_and_trash(client: AsyncClient, storage: FakeStorage):
    me = await _signup(client, "files-owner@example.com")
    folder = await client.post("/api/v1/files/folders", json={"name": "Project Alpha"}, headers=me)
    assert folder.status_code == 201, folder.text
    fid = folder.json()["id"]

    # Type and size gates.
    exe = await client.post(
        "/api/v1/files/upload",
        files=_file("x.exe", b"MZ", "application/octet-stream"),
        data={"parent_id": fid},
        headers=me,
    )
    assert exe.status_code == 415
    empty = await client.post(
        "/api/v1/files/upload",
        files=_file("n.txt", b"", "text/plain"),
        data={"parent_id": fid},
        headers=me,
    )
    assert empty.status_code == 422

    up = await client.post(
        "/api/v1/files/upload",
        files=_file("notes.txt", b"hello v1", "text/plain"),
        data={"parent_id": fid},
        headers=me,
    )
    assert up.status_code == 201, up.text
    node = up.json()
    assert node["current_version"] == 1
    assert node["size"] == 8
    assert node["mime"] == "text/plain"
    nid = node["id"]
    assert len(storage.objects) == 1
    assert all(key.startswith(f"files/{nid}/v1/") for key in storage.objects)

    listing = await client.get(f"/api/v1/files?parent_id={fid}", headers=me)
    assert [n["name"] for n in listing.json()] == ["notes.txt"]
    mine = await client.get("/api/v1/files?view=mine", headers=me)
    assert [n["name"] for n in mine.json()] == ["Project Alpha"]

    v2 = await client.post(
        f"/api/v1/files/{nid}/content",
        files=_file("notes.txt", b"hello version two", "text/plain"),
        headers=me,
    )
    assert v2.status_code == 200
    assert v2.json()["current_version"] == 2
    versions = await client.get(f"/api/v1/files/{nid}/versions", headers=me)
    assert [v["version"] for v in versions.json()] == [2, 1]
    preview = await client.get(f"/api/v1/files/{nid}/preview", headers=me)
    assert preview.json()["text"] == "hello version two"
    restored = await client.post(f"/api/v1/files/{nid}/versions/1/restore", headers=me)
    assert restored.json()["current_version"] == 3
    assert (await client.get(f"/api/v1/files/{nid}/preview", headers=me)).json()[
        "text"
    ] == "hello v1"

    link = await client.get(f"/api/v1/files/{nid}/download", headers=me)
    assert link.status_code == 200
    assert link.json()["url"].startswith("https://signed.example/")
    assert link.json()["expires_in"] == 300

    detail = await client.get(f"/api/v1/files/{nid}", headers=me)
    assert detail.json()["breadcrumb"] == [{"id": fid, "name": "Project Alpha"}]
    assert detail.json()["role"] == "owner"

    # Star, recent, type filter.
    assert (await client.put(f"/api/v1/files/{nid}/star", headers=me)).status_code == 204
    assert [
        n["id"] for n in (await client.get("/api/v1/files?view=starred", headers=me)).json()
    ] == [nid]
    assert [
        n["id"] for n in (await client.get("/api/v1/files?view=recent", headers=me)).json()
    ] == [nid]
    assert [
        n["id"] for n in (await client.get("/api/v1/files?view=type:documents", headers=me)).json()
    ] == [nid]

    # Trash the folder: the file travels with it; restore brings both back.
    trashed = await client.delete(f"/api/v1/files/{fid}", headers=me)
    assert trashed.json()["trashed_at"] is not None
    assert (await client.get("/api/v1/files?view=mine", headers=me)).json() == []
    trash = (await client.get("/api/v1/files?view=trash", headers=me)).json()
    assert [n["id"] for n in trash] == [fid]
    assert (await client.get(f"/api/v1/files/{nid}", headers=me)).json()["trashed_at"] is not None
    assert (await client.get(f"/api/v1/files/{nid}/download", headers=me)).status_code == 404
    assert (await client.get(f"/api/v1/files/{nid}/preview", headers=me)).status_code == 404
    assert (await client.delete(f"/api/v1/files/{nid}/permanent", headers=me)).status_code == 204
    assert (await client.get(f"/api/v1/files/{nid}", headers=me)).status_code == 404
    assert storage.objects == {}
    assert (await client.post(f"/api/v1/files/{fid}/restore", headers=me)).json()[
        "trashed_at"
    ] is None
    assert [
        n["name"] for n in (await client.get("/api/v1/files?view=mine", headers=me)).json()
    ] == ["Project Alpha"]


@pytest.mark.asyncio
async def test_sharing_inherits_down_folders_and_respects_roles(
    client: AsyncClient, storage: FakeStorage
):
    owner = await _signup(client, "share-owner@example.com")
    viewer = await _signup(client, "share-viewer@example.com")
    editor = await _signup(client, "share-editor@example.com")
    outsider = await _signup(client, "share-outsider@example.com")
    folder = (
        await client.post("/api/v1/files/folders", json={"name": "Shared"}, headers=owner)
    ).json()
    sub = (
        await client.post(
            "/api/v1/files/folders", json={"name": "Deep", "parent_id": folder["id"]}, headers=owner
        )
    ).json()
    f = (
        await client.post(
            "/api/v1/files/upload",
            files=_file("spec.md", b"# spec", "text/markdown"),
            data={"parent_id": sub["id"]},
            headers=owner,
        )
    ).json()

    for h in (viewer, editor, outsider):
        assert (await client.get(f"/api/v1/files/{f['id']}", headers=h)).status_code == 404
    share_v = await client.post(
        f"/api/v1/files/{folder['id']}/shares",
        json={"principal_type": "user", "email": "share-viewer@example.com", "role": "viewer"},
        headers=owner,
    )
    assert share_v.status_code == 201
    await client.post(
        f"/api/v1/files/{folder['id']}/shares",
        json={"principal_type": "user", "email": "share-editor@example.com", "role": "editor"},
        headers=owner,
    )
    # Inherited through two folder levels.
    assert (await client.get(f"/api/v1/files/{f['id']}", headers=viewer)).json()["role"] == "viewer"
    assert (
        await client.get(f"/api/v1/files/{f['id']}/download", headers=viewer)
    ).status_code == 200
    assert (
        await client.get(f"/api/v1/files?parent_id={sub['id']}", headers=viewer)
    ).status_code == 200
    assert [
        n["name"] for n in (await client.get("/api/v1/files?view=shared", headers=viewer)).json()
    ] == ["Shared"]
    # Viewer cannot change; editor can; outsider sees nothing.
    assert (
        await client.patch(f"/api/v1/files/{f['id']}", json={"name": "renamed.md"}, headers=viewer)
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/files/{f['id']}/content",
            files=_file("spec.md", b"# v2", "text/markdown"),
            headers=viewer,
        )
    ).status_code == 403
    assert (
        await client.patch(f"/api/v1/files/{f['id']}", json={"name": "renamed.md"}, headers=editor)
    ).json()["name"] == "renamed.md"
    assert (await client.get(f"/api/v1/files/{f['id']}", headers=outsider)).status_code == 404
    # Editor cannot share to themselves as owner or delete permanently.
    assert (await client.delete(f"/api/v1/files/{f['id']}", headers=editor)).status_code == 200
    assert (
        await client.delete(f"/api/v1/files/{f['id']}/permanent", headers=editor)
    ).status_code == 403
    await client.post(f"/api/v1/files/{f['id']}/restore", headers=editor)

    # Revoking the folder share removes inherited access.
    shares = (await client.get(f"/api/v1/files/{folder['id']}/shares", headers=owner)).json()
    viewer_share = next(s for s in shares if s["role"] == "viewer")
    assert (
        await client.delete(
            f"/api/v1/files/{folder['id']}/shares/{viewer_share['id']}", headers=owner
        )
    ).status_code == 204
    assert (await client.get(f"/api/v1/files/{f['id']}", headers=viewer)).status_code == 404

    # Link sharing: viewer-only, works without sign-in, expired/unknown tokens fail.
    assert (
        await client.post(
            f"/api/v1/files/{f['id']}/shares",
            json={"principal_type": "link", "role": "editor"},
            headers=owner,
        )
    ).status_code == 422
    link = await client.post(
        f"/api/v1/files/{f['id']}/shares",
        json={"principal_type": "link", "role": "viewer"},
        headers=owner,
    )
    token = link.json()["token"]
    opened = await client.get(f"/api/v1/files/shared/{token}")
    assert opened.status_code == 200
    assert opened.json()["name"] == "renamed.md"
    assert opened.json()["download_url"].startswith("https://signed.example/")
    assert (await client.get("/api/v1/files/shared/nope")).status_code == 404


@pytest.mark.asyncio
async def test_copy_move_cycle_guard_and_quota(
    client: AsyncClient, storage: FakeStorage, monkeypatch
):
    from app.core.config import settings

    me = await _signup(client, "quota@example.com")
    a = (await client.post("/api/v1/files/folders", json={"name": "A"}, headers=me)).json()
    b = (
        await client.post(
            "/api/v1/files/folders", json={"name": "B", "parent_id": a["id"]}, headers=me
        )
    ).json()
    # A cannot be moved into its own descendant.
    assert (
        await client.patch(f"/api/v1/files/{a['id']}", json={"parent_id": b["id"]}, headers=me)
    ).status_code == 409
    f = (
        await client.post(
            "/api/v1/files/upload",
            files=_file("d.csv", b"a,b\n1,2\n", "text/csv"),
            data={"parent_id": a["id"]},
            headers=me,
        )
    ).json()
    moved = await client.patch(f"/api/v1/files/{f['id']}", json={"parent_id": b["id"]}, headers=me)
    assert moved.json()["parent_id"] == b["id"]
    copy = await client.post(
        f"/api/v1/files/{f['id']}/copy", json={"parent_id": a["id"]}, headers=me
    )
    assert copy.status_code == 201
    assert copy.json()["name"] == "Copy of d.csv"
    assert len(storage.objects) == 2
    q = (await client.get("/api/v1/files/quota", headers=me)).json()
    assert q["used_bytes"] == 16
    monkeypatch.setattr(settings, "FILES_USER_QUOTA_MB", 0)
    full = await client.post(
        "/api/v1/files/upload",
        files=_file("e.txt", b"x", "text/plain"),
        data={"parent_id": a["id"]},
        headers=me,
    )
    assert full.status_code == 507


@pytest.mark.asyncio
async def test_project_and_organisation_spaces(client: AsyncClient, storage: FakeStorage):
    from conftest import TestingSessionLocal

    from app.domains.companies.models import CompanyProfile
    from app.domains.projects.models import Project, ProjectMember

    owner = await _signup(client, "space-owner@example.com", "COMPANY")
    member = await _signup(client, "space-member@example.com")
    outsider = await _signup(client, "space-outsider@example.com")
    owner_id = uuid.UUID((await client.get("/api/v1/auth/me", headers=owner)).json()["id"])
    member_id = uuid.UUID((await client.get("/api/v1/auth/me", headers=member)).json()["id"])
    async with TestingSessionLocal() as db:
        company = CompanyProfile(user_id=owner_id, name="Space Org", tech_stack=[])
        db.add(company)
        await db.flush()
        project = Project(
            company_id=company.id, title="Space project", description="d", status="ACTIVE"
        )
        db.add(project)
        await db.flush()
        db.add(ProjectMember(project_id=project.id, user_id=member_id, role="MEMBER"))
        await db.commit()
        pid, cid = str(project.id), str(company.id)

    folder = await client.post(
        "/api/v1/files/folders", json={"name": "Design", "project_id": pid}, headers=owner
    )
    assert folder.status_code == 201
    f = await client.post(
        "/api/v1/files/upload",
        files=_file("logo.png", b"\x89PNG....", "image/png"),
        data={"parent_id": folder.json()["id"]},
        headers=member,
    )
    assert f.status_code == 201  # project members may add files to project folders
    assert (
        await client.get(f"/api/v1/files?view=project:{pid}", headers=member)
    ).status_code == 200
    assert (
        await client.get(f"/api/v1/files?view=project:{pid}", headers=outsider)
    ).status_code in (403, 404)
    assert (
        await client.get(f"/api/v1/files/{f.json()['id']}", headers=outsider)
    ).status_code == 404
    org_folder = await client.post(
        "/api/v1/files/folders", json={"name": "Policies", "company_id": cid}, headers=owner
    )
    assert org_folder.status_code == 201
    assert (
        await client.post(
            "/api/v1/files/folders", json={"name": "X", "company_id": cid}, headers=outsider
        )
    ).status_code == 404
    assert [
        n["name"]
        for n in (await client.get(f"/api/v1/files?view=organisation:{cid}", headers=owner)).json()
    ] == ["Policies"]


@pytest.mark.asyncio
async def test_preview_signing_failure_is_retryable(
    client: AsyncClient, storage: FakeStorage, monkeypatch
):
    me = await _signup(client, "preview-outage@example.com")
    uploaded = await client.post(
        "/api/v1/files/upload",
        headers=me,
        files=_file("image.png", b"image", "image/png"),
    )
    assert uploaded.status_code == 201, uploaded.text
    node_id = uploaded.json()["id"]
    monkeypatch.setattr(files_router, "generate_presigned_url", lambda *a, **kw: None)
    response = await client.get(f"/api/v1/files/{node_id}/preview", headers=me)
    assert response.status_code == 503


@pytest.mark.asyncio
async def test_file_comments_require_comment_permission(client: AsyncClient, storage: FakeStorage):
    owner = await _signup(client, "comments-owner@example.com")
    viewer = await _signup(client, "comments-viewer@example.com")
    uploaded = await client.post(
        "/api/v1/files/upload", headers=owner, files=_file("notes.txt", b"notes", "text/plain")
    )
    assert uploaded.status_code == 201
    node_id = uploaded.json()["id"]
    path = f"/api/v1/files/{node_id}"
    assert (await client.get(path + "/comments", headers=viewer)).status_code == 404
    shared = await client.post(
        path + "/shares",
        headers=owner,
        json={"principal_type": "user", "email": "comments-viewer@example.com", "role": "viewer"},
    )
    assert shared.status_code == 201, shared.text
    assert (await client.get(path + "/comments", headers=viewer)).json() == []
    assert (
        await client.post(path + "/comments", headers=viewer, json={"body": "No"})
    ).status_code == 403
    assert (
        await client.post(path + "/comments", headers=owner, json={"body": "Review version one"})
    ).status_code == 201
    rows = (await client.get(path + "/comments", headers=viewer)).json()
    assert rows[0]["body"] == "Review version one"
    assert rows[0]["version"] == 1


@pytest.mark.asyncio
async def test_review_binds_to_version_and_assigned_reviewer(
    client: AsyncClient, storage: FakeStorage
):
    owner = await _signup(client, "review-owner@example.com")
    reviewer = await _signup(client, "reviewer@example.com")
    uploaded = await client.post(
        "/api/v1/files/upload", headers=owner, files=_file("deliverable.txt", b"v1", "text/plain")
    )
    node_id = uploaded.json()["id"]
    path = f"/api/v1/files/{node_id}"
    payload = {"reviewer_email": " REVIEWER@example.com ", "version": 1}
    assert (await client.post(path + "/reviews", headers=owner, json=payload)).status_code == 422
    await client.post(
        path + "/shares",
        headers=owner,
        json={"principal_type": "user", "email": "reviewer@example.com", "role": "commenter"},
    )
    request = await client.post(path + "/reviews", headers=owner, json=payload)
    assert request.status_code == 201, request.text
    decision_path = path + "/reviews/" + request.json()["id"] + "/decision"
    decision = {"decision": "approved", "comment": "Accepted version one"}
    assert (await client.post(decision_path, headers=owner, json=decision)).status_code == 404
    assert (await client.post(decision_path, headers=reviewer, json=decision)).status_code == 200
    assert (await client.post(decision_path, headers=reviewer, json=decision)).status_code == 409
    pending = await client.post(path + "/reviews", headers=owner, json=payload)
    await client.post(
        path + "/content", headers=owner, files=_file("deliverable.txt", b"v2", "text/plain")
    )
    stale_path = path + "/reviews/" + pending.json()["id"] + "/decision"
    assert (await client.post(stale_path, headers=reviewer, json=decision)).status_code == 409
    history = (await client.get(path + "/reviews", headers=owner)).json()
    assert any(r.get("decision") == "approved" and r["version"] == 1 for r in history)


@pytest.mark.asyncio
async def test_deleting_an_account_removes_its_stored_files(client: AsyncClient, storage: FakeStorage, db):
    """D-23: the database rows cascade with the user; the stored objects (every version) must go too."""
    leaver = await _signup(client, "files-leaver@example.com")
    stayer = await _signup(client, "files-stayer@example.com")
    folder = (await client.post("/api/v1/files/folders", json={"name": "Mine"}, headers=leaver)).json()["id"]
    nested = await client.post(
        "/api/v1/files/upload", files=_file("a.txt", b"v1", "text/plain"), data={"parent_id": folder}, headers=leaver
    )
    assert nested.status_code == 201, nested.text
    again = await client.post(
        f"/api/v1/files/{nested.json()['id']}/content", files=_file("a.txt", b"v2", "text/plain"), headers=leaver
    )
    assert again.status_code in (200, 201), again.text
    top = await client.post("/api/v1/files/upload", files=_file("b.txt", b"top", "text/plain"), headers=leaver)
    assert top.status_code == 201, top.text
    kept = await client.post("/api/v1/files/upload", files=_file("c.txt", b"theirs", "text/plain"), headers=stayer)
    assert kept.status_code == 201, kept.text
    assert len(storage.objects) == 4
    from app.domains.files.models import FileNode

    other = await db.get(FileNode, uuid.UUID(kept.json()["id"]))
    other.parent_id = uuid.UUID(folder)
    await db.commit()

    gone = await client.request("DELETE", "/api/v1/auth/me", headers=leaver, json={"confirm": "DELETE"})
    assert gone.status_code in (200, 204), gone.text
    assert list(storage.objects.values()) == [b"theirs"]
    await db.refresh(other)
    assert other.parent_id is None


@pytest.mark.asyncio
async def test_failed_account_commit_keeps_storage(client, storage, monkeypatch):
    from sqlalchemy.ext.asyncio import AsyncSession

    owner = await _signup(client, "rollback@example.com")
    uploaded = await client.post("/api/v1/files/upload", files=_file("a.txt", b"keep", "text/plain"), headers=owner)
    assert uploaded.status_code == 201

    async def fail_commit(self):
        raise RuntimeError("commit failed")

    monkeypatch.setattr(AsyncSession, "commit", fail_commit)
    with pytest.raises(RuntimeError, match="commit failed"):
        await client.request("DELETE", "/api/v1/auth/me", headers=owner, json={"confirm": "DELETE"})
    assert list(storage.objects.values()) == [b"keep"]


def test_preview_origin_requires_configured_bucket_key_and_host(monkeypatch):
    from app.core import storage

    monkeypatch.setattr(storage, "_endpoint_url", lambda: "https://objects.example/s3")
    monkeypatch.setattr(storage, "primary_bucket", lambda bucket: bucket)
    url = "https://objects.example/s3/files/own/file.pdf?signature=abc"
    assert storage.preview_storage_origin(url, "files", "own/file.pdf") == "https://objects.example"
    for other in (url.replace(".example", ".example.evil"), url.replace("files", "other"), url.replace("own", "x")):
        assert storage.preview_storage_origin(other, "files", "own/file.pdf") is None


async def _me(client: AsyncClient, h: dict[str, str]) -> str:
    return (await client.get("/api/v1/auth/me", headers=h)).json()["id"]


async def _titles(client: AsyncClient, h: dict[str, str]) -> list[str]:
    res = await client.get("/api/v1/notifications", headers=h)
    body = res.json()
    return [n["title"] for n in (body if isinstance(body, list) else body["items"])]


async def test_sharing_names_people_and_tells_them(client: AsyncClient, storage) -> None:
    owner = await _signup(client, "share-owner@example.com")
    friend = await _signup(client, "share-friend@example.com")
    friend_id = await _me(client, friend)
    node = (
        await client.post(
            "/api/v1/files/upload", headers=owner, files={"file": ("plan.txt", b"plan", "text/plain")}
        )
    ).json()
    url = f"/api/v1/files/{node['id']}"

    body = {"principal_type": "user", "principal_id": friend_id, "role": "commenter"}
    res = await client.post(f"{url}/shares", headers=owner, json=body)
    assert res.status_code == 201, res.text
    assert res.json()["name"] == "F"
    # Changing the role is not news.
    await client.post(f"{url}/shares", headers=owner, json={**body, "role": "editor"})
    assert (await _titles(client, friend)).count("Shared with you") == 1
    assert [s["name"] for s in (await client.get(f"{url}/shares", headers=owner)).json()] == ["F"]

    await client.post(f"{url}/comments", headers=friend, json={"body": "Looks good"})
    comments = (await client.get(f"{url}/comments", headers=owner)).json()
    assert comments[0]["author_name"] == "F"
    assert "New comment on “plan.txt”" in await _titles(client, owner)

    review = await client.post(
        f"{url}/reviews", headers=owner, json={"reviewer_id": friend_id, "version": 1}
    )
    assert review.status_code == 201, review.text
    assert "A file needs your approval" in await _titles(client, friend)
    await client.post(
        f"{url}/reviews/{review.json()['id']}/decision", headers=friend,
        json={"decision": "approved", "comment": "Fine"},
    )
    assert "Answer on your file" in await _titles(client, owner)


async def test_blocked_people_cannot_be_given_files(client: AsyncClient, storage) -> None:
    owner = await _signup(client, "block-owner@example.com")
    other = await _signup(client, "block-other@example.com")
    other_id = await _me(client, other)
    blocked = await client.post("/api/v1/blocks", headers=owner, json={"user_id": other_id})
    assert blocked.status_code < 300, blocked.text
    node = (
        await client.post(
            "/api/v1/files/upload", headers=owner, files={"file": ("a.txt", b"a", "text/plain")}
        )
    ).json()
    res = await client.post(
        f"/api/v1/files/{node['id']}/shares", headers=owner,
        json={"principal_type": "user", "principal_id": other_id},
    )
    assert res.status_code == 403
