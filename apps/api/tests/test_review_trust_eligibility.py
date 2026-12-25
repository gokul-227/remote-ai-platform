"""Only reviews linked to a signed contract or a platform hire count toward the trust score (OD-1)."""

import uuid

import pytest
from auth_support import token_for
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.auth.models import User, UserRole
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.jobs.models import JobPost
from app.domains.projects.models import Project, ProjectMember, ProjectReview


async def _user(db: AsyncSession, name: str) -> User:
    user = User(
        id=uuid.uuid4(),
        auth_subject=str(uuid.uuid4()),
        email=f"{name}-{uuid.uuid4().hex[:6]}@example.com",
        full_name=name.title(),
        role=UserRole.ENGINEER,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


def _h(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for(user)}"}


async def _project(db: AsyncSession, owner: User, *members: User, status: str = "COMPLETED"):
    company = CompanyProfile(user_id=owner.id, name=f"{owner.full_name} Org")
    db.add(company)
    await db.flush()
    project = Project(company_id=company.id, title="Work", description="d", status=status)
    db.add(project)
    await db.flush()
    for member in members:
        db.add(ProjectMember(project_id=project.id, user_id=member.id))
    await db.flush()
    return company, project


def _contract(project: Project, client: User, worker: User, status: str) -> Contract:
    return Contract(
        project_id=project.id,
        client_id=client.id,
        worker_id=worker.id,
        title="c",
        scope_description="s",
        rate_amount=10,
        status=status,
    )


async def _score(client: AsyncClient, user: User) -> dict:
    res = await client.get(f"/api/v1/trust/scores/{user.id}", headers=_h(user))
    assert res.status_code == 200
    return res.json()


@pytest.mark.asyncio
async def test_review_without_contract_is_listed_but_not_scored(client: AsyncClient, db: AsyncSession):
    owner, friend = await _user(db, "owner"), await _user(db, "friend")
    _, project = await _project(db, owner, friend)
    await db.commit()

    res = await client.post(
        f"/api/v1/projects/{project.id}/reviews",
        json={"reviewee_id": str(friend.id), "rating": 5, "comment": "Great"},
        headers=_h(owner),
    )
    assert res.status_code == 201
    assert res.json()["counts_toward_trust"] is False

    score = await _score(client, friend)
    assert score["review_count"] == 0
    assert score["rating_avg"] == 0.0

    rep = (await client.get(f"/api/v1/projects/reputation/{friend.id}", headers=_h(owner))).json()
    assert rep["rating_count"] == 0
    assert rep["average_rating"] is None
    assert rep["trust_score"] is None
    assert [r["counts_toward_trust"] for r in rep["reviews"]] == [False]

    listed = (await client.get(f"/api/v1/trust/reviews/{friend.id}", headers=_h(friend))).json()
    assert [r["counts_toward_trust"] for r in listed] == [False]


@pytest.mark.asyncio
async def test_signed_contract_between_the_two_counts(client: AsyncClient, db: AsyncSession):
    owner, worker = await _user(db, "client"), await _user(db, "worker")
    _, project = await _project(db, owner, worker)
    db.add(_contract(project, owner, worker, "SIGNED"))
    db.add(ProjectReview(project_id=project.id, reviewer_id=owner.id, reviewee_id=worker.id, rating=4, comment="ok"))
    await db.commit()

    score = await _score(client, worker)
    assert score["review_count"] == 1
    assert score["rating_avg"] == 4.0
    listed = (await client.get(f"/api/v1/projects/{project.id}/reviews", headers=_h(owner))).json()
    assert [r["counts_toward_trust"] for r in listed] == [True]


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["DRAFT", "OFFERED", "TERMINATED"])
async def test_unsigned_or_ended_contract_does_not_count(client: AsyncClient, db: AsyncSession, status: str):
    owner, worker = await _user(db, "client"), await _user(db, "worker")
    _, project = await _project(db, owner, worker)
    db.add(_contract(project, owner, worker, status))
    db.add(ProjectReview(project_id=project.id, reviewer_id=owner.id, reviewee_id=worker.id, rating=5, comment="x"))
    await db.commit()
    assert (await _score(client, worker))["review_count"] == 0


@pytest.mark.asyncio
async def test_contract_with_someone_else_does_not_cover_other_pairs(client: AsyncClient, db: AsyncSession):
    """A real contract on the project does not make a third member's reviews count."""
    owner, worker, friend = await _user(db, "client"), await _user(db, "worker"), await _user(db, "friend")
    _, project = await _project(db, owner, worker, friend)
    db.add(_contract(project, owner, worker, "COMPLETED"))
    db.add(ProjectReview(project_id=project.id, reviewer_id=friend.id, reviewee_id=worker.id, rating=5, comment="x"))
    db.add(ProjectReview(project_id=project.id, reviewer_id=owner.id, reviewee_id=friend.id, rating=5, comment="x"))
    await db.commit()
    assert (await _score(client, worker))["review_count"] == 0
    assert (await _score(client, friend))["review_count"] == 0


@pytest.mark.asyncio
async def test_hire_through_the_platform_counts(client: AsyncClient, db: AsyncSession):
    owner, hire = await _user(db, "client"), await _user(db, "hire")
    company, project = await _project(db, owner, hire)
    job = JobPost(company_id=company.id, title="Role", slug="role", description="d", company_name="Org")
    db.add(job)
    await db.flush()
    db.add(JobApplication(user_id=hire.id, job_id=job.id, status="ACCEPTED"))
    db.add(ProjectReview(project_id=project.id, reviewer_id=owner.id, reviewee_id=hire.id, rating=5, comment="x"))
    db.add(ProjectReview(project_id=project.id, reviewer_id=hire.id, reviewee_id=owner.id, rating=3, comment="x"))
    await db.commit()
    assert (await _score(client, hire))["review_count"] == 1
    owner_score = await _score(client, owner)
    assert owner_score["review_count"] == 1
    assert owner_score["rating_avg"] == 3.0


@pytest.mark.asyncio
async def test_only_the_owning_organisation_changes_project_status(client: AsyncClient, db: AsyncSession):
    owner, member = await _user(db, "client"), await _user(db, "member")
    _, project = await _project(db, owner, member, status="ACTIVE")
    await db.commit()

    res = await client.patch(
        f"/api/v1/projects/{project.id}/status", json={"status": "COMPLETED"}, headers=_h(member)
    )
    assert res.status_code == 403
    res = await client.patch(
        f"/api/v1/projects/{project.id}/status", json={"status": "COMPLETED"}, headers=_h(owner)
    )
    assert res.status_code == 200
    assert res.json()["status"] == "COMPLETED"
