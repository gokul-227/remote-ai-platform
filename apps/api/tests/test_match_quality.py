"""A-10: match quality from members' actions; "Not relevant" feedback; staff-only aggregate."""

import uuid

import pytest
from conftest import TestingSessionLocal
from httpx import AsyncClient
from test_billing_phase1 import hdr, make_job, make_user

from app.domains.applications.models import JobApplication
from app.domains.auth.models import UserRole
from app.domains.engineers.models import EngineerProfile
from app.domains.matching.models import JobMatch
from app.domains.saved_jobs.models import SavedJob

pytestmark = pytest.mark.asyncio


async def _match(profile_id: uuid.UUID, job_id: uuid.UUID, score: float, status: str = "recommended") -> uuid.UUID:
    async with TestingSessionLocal() as db:
        m = JobMatch(
            engineer_id=profile_id, job_id=job_id, overall_score=score, skill_score=score, experience_score=score,
            role_score=score, reasoning="r", matching_skills=[], missing_skills=[], status=status,
        )
        db.add(m)
        await db.commit()
        return m.id


async def test_bands_count_saved_applied_and_dismissed(client: AsyncClient):
    member, employer, staff = await make_user(), await make_user(UserRole.COMPANY), await make_user(UserRole.ADMIN)
    async with TestingSessionLocal() as db:
        profile = EngineerProfile(user_id=member.id, headline="Writer", skills=[])
        db.add(profile)
        await db.commit()
        pid = profile.id
    jobs = [await make_job(employer) for _ in range(4)]
    await _match(pid, jobs[0], 92)
    await _match(pid, jobs[1], 85)
    await _match(pid, jobs[2], 30, status="dismissed")
    m = await _match(pid, jobs[3], 65)
    async with TestingSessionLocal() as db:
        db.add(SavedJob(user_id=member.id, job_id=jobs[0]))
        db.add(JobApplication(user_id=member.id, job_id=jobs[1], status="SUBMITTED"))
        await db.commit()

    r = await client.patch(f"/api/v1/matching/{m}/status", json={"status": "dismissed"}, headers=hdr(member))
    assert r.status_code == 200
    bad = await client.patch(f"/api/v1/matching/{m}/status", json={"status": "anything"}, headers=hdr(member))
    assert bad.status_code == 422

    assert (await client.get("/api/v1/admin/matching/quality", headers=hdr(member))).status_code == 403
    rows = {b["band"]: b for b in (await client.get("/api/v1/admin/matching/quality", headers=hdr(staff))).json()}
    assert rows["80–100"] == {"band": "80–100", "shown": 2, "saved": 1, "applied": 1, "positive": 2, "dismissed": 0}
    assert rows["60–80"]["dismissed"] == 1
    assert rows["0–40"] == {"band": "0–40", "shown": 1, "saved": 0, "applied": 0, "positive": 0, "dismissed": 1}
    assert rows["40–60"]["shown"] == 0
