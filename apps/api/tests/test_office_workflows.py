"""Review permission boundaries, persistence and stale proposal rejection."""
import pytest
from test_documents import _user


def body(text):
    return {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}]}


@pytest.mark.asyncio
async def test_review_lifecycle_permissions_and_history(client):
    _, owner = await _user(client)
    eid, editor = await _user(client)
    vid, viewer = await _user(client)
    cid, commenter = await _user(client)
    _, outsider = await _user(client)
    d = (await client.post('/api/v1/documents', headers=owner, json={"kind": "DOC", "title": "Review", "content": body('Before')})).json()
    url = f"/api/v1/documents/{d['id']}"
    for uid, role in [(eid, 'EDIT'), (vid, 'VIEW'), (cid, 'COMMENT')]:
        await client.post(url+'/shares', headers=owner, json={"user_id": uid, "role": role})
    proposal = {"expected_version": 1, "content": body('After'), "note": "Wording"}
    for headers, code in [(viewer, 403), (commenter, 403), (outsider, 404)]:
        assert (await client.post(url+'/review', headers=headers, json=proposal)).status_code == code
    result = await client.post(url+'/review', headers=editor, json=proposal)
    assert result.status_code == 200, result.text
    d = result.json()
    assert d['version'] == 2
    assert d['content']['content'] == body('Before')['content']
    review = d['content']['_office_review'][0]
    assert review['author_id'] == eid
    assert (await client.get(url, headers=viewer)).json()['content']['_office_review'][0]['after'] == body('After')
    assert (await client.post(url+'/review', headers=owner, json=proposal)).status_code == 409
    decision_url = url+'/review/'+review['id']
    for headers, code in [(viewer, 403), (commenter, 403), (outsider, 404)]:
        assert (await client.post(decision_url, headers=headers, json={"expected_version": 2, "decision": "accept"})).status_code == code
    d = (await client.post(decision_url, headers=owner, json={"expected_version": 2, "decision": "accept"})).json()
    assert d['version'] == 3
    assert d['content']['content'] == body('After')['content']
    assert d['content']['_office_review'][0]['status'] == 'accepted'
    saved = (await client.put(url, headers=editor, json={"expected_version": 3, "content": {**body('Edited'), '_office_review': []}})).json()
    assert saved['content']['_office_review'][0]['status'] == 'accepted'
    assert (await client.post(decision_url, headers=owner, json={"expected_version": 4, "decision": "reject"})).status_code == 409
    assert (await client.post(url+'/versions/1/restore?expected_version=3', headers=owner)).status_code == 409
    d = (await client.post(url+'/versions/1/restore?expected_version=4', headers=owner)).json()
    assert d['version'] == 5
    assert d['content'] == body('Before')


@pytest.mark.asyncio
async def test_review_changed_base_and_rejection(client):
    _, h = await _user(client)
    d = (await client.post('/api/v1/documents', headers=h, json={"kind": "DOC", "title": "Review", "content": body('Before')})).json()
    url = f"/api/v1/documents/{d['id']}"
    assert (await client.post(url+'/review', headers=h, json={"expected_version": 1, "content": body('Before')})).status_code == 422
    d = (await client.post(url+'/review', headers=h, json={"expected_version": 1, "content": body('After')})).json()
    rid = d['content']['_office_review'][0]['id']
    await client.put(url, headers=h, json={"expected_version": 2, "content": body('Unrelated')})
    assert (await client.post(url+'/review/'+rid, headers=h, json={"expected_version": 3, "decision": "accept"})).status_code == 409
    rejected = (await client.post(url+'/review/'+rid, headers=h, json={"expected_version": 3, "decision": "reject"})).json()
    assert rejected['content']['content'] == body('Unrelated')['content']
    assert rejected['content']['_office_review'][0]['status'] == 'rejected'


@pytest.mark.asyncio
async def test_presence_permissions_and_unavailable(client, monkeypatch):
    from redis.asyncio import Redis
    from redis.exceptions import ConnectionError
    def unavailable(*args, **kwargs):
        raise ConnectionError('offline')
    monkeypatch.setattr(Redis, 'from_url', unavailable)
    _, h = await _user(client)
    _, outsider = await _user(client)
    d = (await client.post('/api/v1/documents', headers=h, json={"kind": "SHEET", "title": "Sheet"})).json()
    url = f"/api/v1/documents/{d['id']}/presence"
    assert (await client.post(url, headers=outsider)).status_code == 404
    r = await client.post(url, headers=h)
    assert r.status_code == 503
    assert 'unavailable' in r.json()['detail']
