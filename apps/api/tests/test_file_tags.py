"""Persisted tags are private to node owners, including on shared files."""

import pytest
from test_files_app import _signup


@pytest.mark.asyncio
async def test_private_tags_lifecycle(client):
    owner = await _signup(client, "tags-owner@example.com")
    other = await _signup(client, "tags-other@example.com")
    root = "/api/v1/files"
    node = (await client.post(root + "/folders", headers=owner, json={"name": "Tagged"})).json()
    nid = node["id"]
    await client.post(root + "/folders", headers=owner, json={"name": "A first untagged"})
    tags = [{"name": "Client", "color": "blue"}, {"name": "Urgent", "color": "red"}]
    r = await client.put(f"{root}/{nid}/tags", headers=owner, json={"tags": tags})
    assert r.status_code == 200, r.text
    assert (await client.get(f"{root}/{nid}", headers=owner)).json()["tags"] == tags
    assert (await client.get(root + "/tags", headers=owner)).json() == ["Client", "Urgent"]
    filtered = (await client.get(root, headers=owner, params={"tag": "Client", "limit": 1})).json()
    assert [n["id"] for n in filtered] == [nid]
    for invalid in [
        [{"name": " ", "color": "blue"}],
        [{"name": "A", "color": "#123456"}],
        [{"name": "A", "color": "red"}, {"name": "a", "color": "green"}],
        [{"name": str(i), "color": "blue"} for i in range(21)],
    ]:
        assert (
            await client.put(f"{root}/{nid}/tags", headers=owner, json={"tags": invalid})
        ).status_code == 422
    share = await client.post(
        f"{root}/{nid}/shares",
        headers=owner,
        json={"principal_type": "user", "email": "tags-other@example.com", "role": "editor"},
    )
    assert share.status_code == 201, share.text
    assert (await client.get(f"{root}/{nid}", headers=other)).json()["tags"] == []
    assert (await client.get(root, headers=other, params={"view": "shared"})).json()[0][
        "tags"
    ] == []
    assert (await client.get(root + "/tags", headers=other)).json() == []
    assert (
        await client.get(root, headers=other, params={"view": "shared", "tag": "Client"})
    ).json() == []
    assert (
        await client.put(f"{root}/{nid}/tags", headers=other, json={"tags": []})
    ).status_code == 404
    assert (await client.put(f"{root}/{nid}/tags", json={"tags": []})).status_code in (401, 403)
    link = (
        await client.post(f"{root}/{nid}/shares", headers=owner, json={"principal_type": "link"})
    ).json()
    public = await client.get(f"{root}/shared/{link['token']}")
    assert public.status_code == 200
    assert "Client" not in public.text
    assert "Urgent" not in public.text
    exported = await client.get("/api/v1/auth/me/export", headers=owner)
    assert exported.status_code == 200
    assert {row["name"] for row in exported.json()["file_node_tags"]} == {"Client", "Urgent"}
    other_export = await client.get("/api/v1/auth/me/export", headers=other)
    assert "file_node_tags" not in other_export.json()
    edited = [{"name": " Ready ", "color": "green"}]
    r = await client.put(f"{root}/{nid}/tags", headers=owner, json={"tags": edited})
    assert r.json() == [{"name": "Ready", "color": "green"}]
    assert (await client.get(root + "/tags", headers=owner)).json() == ["Ready"]
    await client.delete(f"{root}/{nid}", headers=owner)
    assert (
        await client.put(f"{root}/{nid}/tags", headers=owner, json={"tags": []})
    ).status_code == 409
    await client.post(f"{root}/{nid}/restore", headers=owner)
    assert (await client.get(f"{root}/{nid}", headers=owner)).json()["tags"] == r.json()
    assert (await client.put(f"{root}/{nid}/tags", headers=owner, json={"tags": []})).json() == []
    assert (await client.get(root + "/tags", headers=owner)).json() == []


@pytest.mark.asyncio
async def test_folder_tag_filter_and_private_node_denial(client):
    owner = await _signup(client, "folder-tags-owner@example.com")
    other = await _signup(client, "folder-tags-other@example.com")
    root = "/api/v1/files"
    folder = (await client.post(root + "/folders", headers=owner, json={"name": "Folder"})).json()
    child = (
        await client.post(
            root + "/folders", headers=owner, json={"name": "Child", "parent_id": folder["id"]}
        )
    ).json()
    path = f"{root}/{child['id']}/tags"
    assert (await client.put(path, headers=other, json={"tags": []})).status_code == 404
    assert (await client.get(f"{root}/{child['id']}", headers=other)).status_code == 404
    tags = [{"name": "Private", "color": "amber"}]
    assert (await client.put(path, headers=owner, json={"tags": tags})).status_code == 200
    for params in [
        {"parent_id": folder["id"], "tag": "Private"},
        {"view": "mine", "tag": "Private"},
    ]:
        rows = (await client.get(root, headers=owner, params=params)).json()
        assert [n["id"] for n in rows] == ([child["id"]] if "parent_id" in params else [])
    # Sharing an ancestor doesn't expose private child tags or grant tag editing.
    assert (
        await client.post(
            f"{root}/{folder['id']}/shares",
            headers=owner,
            json={
                "principal_type": "user",
                "email": "folder-tags-other@example.com",
                "role": "editor",
            },
        )
    ).status_code == 201
    rows = (await client.get(root, headers=other, params={"parent_id": folder["id"]})).json()
    assert rows[0]["tags"] == []
    assert (await client.put(path, headers=other, json={"tags": tags})).status_code == 404
    assert (
        await client.get(root, headers=other, params={"parent_id": folder["id"], "tag": "Private"})
    ).json() == []


async def test_tag_colours_cover_only_my_own_items(client):
    async def member(email):
        r = await client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "secure-pass", "full_name": "Tag User", "role": "ENGINEER"},
        )
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    mine, other = await member("tag-colour-a@example.com"), await member("tag-colour-b@example.com")
    folder = (await client.post("/api/v1/files/folders", headers=mine, json={"name": "Work"})).json()
    put = await client.put(
        f"/api/v1/files/{folder['id']}/tags", headers=mine, json={"tags": [{"name": "Client", "color": "amber"}]}
    )
    assert put.status_code == 200
    assert (await client.get("/api/v1/files/tags/colors", headers=mine)).json() == {"Client": "amber"}
    assert (await client.get("/api/v1/files/tags/colors", headers=other)).json() == {}
