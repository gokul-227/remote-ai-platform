"""Collaboration lifecycle and live permission boundaries through the real API."""
import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.domains.channels.models import Channel
from app.domains.files.models import FileNode, FileShare
from app.domains.network.models import Connection, UserBlock


async def user(client):
    r = await client.post('/api/v1/auth/register', json={
        'email': f'collab_{uuid.uuid4().hex}@test.com', 'password': 'Password123!',
        'full_name': 'Collaborator', 'role': 'ENGINEER',
    })
    assert r.status_code == 200, r.text
    body = r.json()
    return uuid.UUID(body['user']['id']), {'Authorization': f"Bearer {body['access_token']}"}


async def group(client, db):
    a, ah = await user(client)
    b, bh = await user(client)
    _, oh = await user(client)
    db.add(Connection(sender_id=a, receiver_id=b, status='ACCEPTED'))
    await db.commit()
    r = await client.post('/api/v1/channels', headers=ah, json={
        'kind': 'GROUP', 'name': 'same-name', 'member_ids': [str(b)],
    })
    assert r.status_code == 201, r.text
    return a, ah, b, bh, oh, r.json()['id']


def schedule(b, **extra):
    start = datetime(2027, 3, 21, 9, tzinfo=UTC)
    return dict(title='Weekly review', participant_ids=[str(b)], starts_at=start.isoformat(),
                ends_at=(start + timedelta(hours=1)).isoformat(), **extra)


@pytest.mark.asyncio
async def test_series_atomic_timezone_and_scoped_changes(client, db):
    _, ah, b, bh, oh, _ = await group(client, db)
    payload = schedule(b, recurrence={'frequency': 'WEEKLY', 'count': 3, 'timezone': 'Europe/Berlin'})
    r = await client.post('/api/v1/meetings', headers=ah, json=payload)
    assert r.status_code == 201, r.text
    first = r.json()
    rows = (await client.get('/api/v1/meetings', headers=bh)).json()
    assert len(rows) == 3
    assert len({m['series_id'] for m in rows}) == 1
    assert first['series_id'] is not None
    assert datetime.fromisoformat(rows[1]['starts_at']).hour == 8
    assert (await client.post(f"/api/v1/meetings/{first['id']}/cancel?scope=future", headers=bh)).status_code == 403
    assert (await client.get(f"/api/v1/meetings/{first['id']}", headers=oh)).status_code == 404
    new_start = datetime(2027, 3, 28, 10, tzinfo=UTC)
    r = await client.patch(f"/api/v1/meetings/{rows[1]['id']}", headers=ah, json={
        'starts_at': new_start.isoformat(), 'ends_at': (new_start + timedelta(hours=1)).isoformat(), 'scope': 'future',
    })
    assert r.status_code == 200, r.text
    changed = (await client.get('/api/v1/meetings', headers=ah)).json()
    assert datetime.fromisoformat(changed[0]['starts_at']).hour == 9
    assert datetime.fromisoformat(changed[2]['starts_at']).hour == 10
    assert (await client.post(f"/api/v1/meetings/{rows[1]['id']}/cancel?scope=future", headers=ah)).status_code == 200
    changed = (await client.get('/api/v1/meetings', headers=ah)).json()
    assert [m['status'] for m in changed] == ['SCHEDULED', 'CANCELLED', 'CANCELLED']
    bad = schedule(b, recurrence={'frequency': 'DAILY', 'count': 13, 'timezone': 'UTC'})
    assert (await client.post('/api/v1/meetings', headers=ah, json=bad)).status_code == 422
    gap = schedule(b, recurrence={'frequency': 'DAILY', 'count': 2, 'timezone': 'Europe/Berlin'})
    gap['starts_at'] = '2027-03-27T01:30:00Z'
    gap['ends_at'] = '2027-03-27T02:30:00Z'
    assert (await client.post('/api/v1/meetings', headers=ah, json=gap)).status_code == 422
    assert len((await client.get('/api/v1/meetings', headers=ah)).json()) == 3


@pytest.mark.asyncio
async def test_huddle_real_signalling_and_membership_revocation(client, db):
    _, ah, b, bh, oh, cid = await group(client, db)
    url = f'/api/v1/channels/{cid}/huddle'
    assert (await client.post(url, headers=oh)).status_code == 404
    r = await client.post(url, headers=ah)
    assert r.status_code == 200, r.text
    m = r.json()
    assert m['audio_only']
    assert m['channel_id'] == cid
    assert m['phase'] == 'JOINABLE'
    assert (await client.post(url, headers=bh)).json()['id'] == m['id']
    base = f"/api/v1/meetings/{m['id']}"
    assert (await client.get(base + '/join', headers=bh)).status_code == 200
    assert (await client.post(base + '/signals', headers=bh, json={'kind': 'JOIN'})).status_code == 201
    assert len((await client.get(base + '/signals', headers=ah)).json()['signals']) == 1
    await client.delete(f'/api/v1/channels/{cid}/members/{b}', headers=ah)
    assert (await client.get(base + '/join', headers=bh)).status_code == 404
    assert (await client.post(base + '/signals', headers=bh, json={'kind': 'JOIN'})).status_code == 404
    assert (await client.get(base + '/signals', headers=ah)).json()['signals'] == []
    row = await db.get(Channel, uuid.UUID(cid))
    row.archived = True
    await db.commit()
    assert (await client.get(base + '/join', headers=ah)).status_code == 404


@pytest.mark.asyncio
async def test_huddle_block_and_end(client, db):
    a, ah, b, bh, _, cid = await group(client, db)
    m = (await client.post(f'/api/v1/channels/{cid}/huddle', headers=ah)).json()
    db.add(UserBlock(blocker_id=a, blocked_id=b))
    await db.commit()
    assert (await client.post(f'/api/v1/channels/{cid}/huddle', headers=bh)).status_code == 404
    assert (await client.post(f"/api/v1/meetings/{m['id']}/cancel", headers=ah)).status_code == 200
    new = (await client.post(f'/api/v1/channels/{cid}/huddle', headers=ah)).json()
    assert new['id'] != m['id']


@pytest.mark.asyncio
async def test_canvas_identity_and_document_grant_revocation(client, db):
    _, ah, b, bh, oh, cid = await group(client, db)
    url = f'/api/v1/channels/{cid}/canvas'
    doc = (await client.post('/api/v1/documents', headers=ah, json={'kind': 'DOC', 'title': 'Notes'})).json()
    did = doc['id']
    assert (await client.put(url, headers=oh, json={'document_id': did})).status_code == 404
    assert (await client.put(url, headers=bh, json={'document_id': did})).status_code == 403
    r = await client.put(url, headers=ah, json={'document_id': did})
    assert r.status_code == 200, r.text
    assert (await client.get(url, headers=bh)).json()['document']['id'] == did
    assert (await client.put(f'/api/v1/documents/{did}', headers=bh, json={'expected_version': 1, 'title': 'Shared notes'})).status_code == 200
    other = (await client.post('/api/v1/channels', headers=ah, json={'kind': 'GROUP', 'name': 'same-name'})).json()['id']
    assert (await client.get(f'/api/v1/channels/{other}/canvas', headers=ah)).json()['linked'] is False
    assert (await client.put(f'/api/v1/channels/{other}/canvas', headers=ah, json={'document_id': did})).status_code in {409, 422}
    await client.delete(f'/api/v1/channels/{cid}/members/{b}', headers=ah)
    assert (await client.get(url, headers=bh)).status_code == 404
    assert (await client.get(f'/api/v1/documents/{did}', headers=bh)).status_code == 404
    assert (await client.delete(url, headers=ah)).status_code == 204
    assert (await client.get(f'/api/v1/documents/{did}', headers=ah)).status_code == 200


@pytest.mark.asyncio
async def test_recordings_require_meeting_and_live_file_access(client, db, monkeypatch):
    a, ah, b, bh, oh, _ = await group(client, db)
    m = (await client.post('/api/v1/meetings', headers=ah, json=schedule(b))).json()
    file = FileNode(owner_id=a, kind='file', name='recording.webm', mime='video/webm',
                    size=10, object_key='recordings/test.webm', current_version=1)
    db.add(file)
    await db.commit()
    url = f"/api/v1/meetings/{m['id']}/recordings"
    body = {'file_id': str(file.id), 'title': 'Review recording'}
    assert (await client.post(url, headers=oh, json=body)).status_code == 404
    assert (await client.post(url, headers=bh, json=body)).status_code == 403
    r = await client.post(url, headers=ah, json=body)
    assert r.status_code == 201, r.text
    record = r.json()
    assert record['availability'] == 'FILE_AVAILABLE'
    assert 'url' not in record
    assert (await client.post(url, headers=ah, json=body)).json()['id'] == record['id']
    assert (await client.get('/api/v1/meetings/recordings', headers=bh)).json() == []
    db.add(FileShare(node_id=file.id, principal_type='user', principal_id=b, role='viewer'))
    await db.commit()
    assert len((await client.get('/api/v1/meetings/recordings', headers=bh)).json()) == 1
    from app.domains.files import router as files_router
    monkeypatch.setattr(files_router, 'generate_presigned_url', lambda *a, **kw: 'https://storage.example/authorized')
    download = url + f"/{record['id']}/download"
    assert (await client.get(download, headers=bh)).status_code == 200
    assert (await client.get(download, headers=oh)).status_code == 404
    file.trashed_at = datetime.now(UTC)
    await db.commit()
    assert (await client.get(download, headers=ah)).status_code == 404
    assert (await client.get('/api/v1/meetings/recordings', headers=ah)).json() == []
    assert (await client.delete(url + f"/{record['id']}", headers=bh)).status_code == 403
    assert (await client.delete(url + f"/{record['id']}", headers=ah)).status_code == 204
    assert await db.get(FileNode, file.id) is not None
