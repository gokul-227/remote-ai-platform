"""
Which project reviews count toward the trust score (owner decision OD-1).

A review counts only when the two people were on opposite sides of real work
arranged on the platform for that project:

- a contract between them (either way round) that reached a signed state
  (SIGNED, ACTIVE or COMPLETED) and is linked to the review's project, or
- a hire made through the platform: one of them had an application ACCEPTED
  on a job posted by the organisation that owns the project, and the other
  runs that organisation.

Every other review stays visible, labelled as not linked to a contract, and is
left out of every average, count and score.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.applications.models import JobApplication
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.jobs.models import JobPost as Job
from app.domains.projects.models import Project, ProjectReview

COUNTING_CONTRACT_STATUSES = ("SIGNED", "ACTIVE", "COMPLETED")
NOT_COUNTED_LABEL = (
    "Not linked to a contract on Remote AI Platform, so it doesn't count toward the trust score."
)


async def counting_review_ids(
    db: AsyncSession, reviews: Sequence[ProjectReview]
) -> set[uuid.UUID]:
    """The ids of `reviews` that count toward the trust score."""
    if not reviews:
        return set()
    counting: set[uuid.UUID] = set()
    # A review left on a finished contract counts when it is between that contract's two parties.
    on_contracts = [r for r in reviews if r.contract_id is not None]
    if on_contracts:
        contracts_by_id = {
            c.id: c
            for c in (
                await db.execute(
                    select(Contract).where(
                        Contract.id.in_({r.contract_id for r in on_contracts}),
                        Contract.is_deleted.is_(False),
                        Contract.status.in_(COUNTING_CONTRACT_STATUSES),
                    )
                )
            ).scalars()
        }
        for r in on_contracts:
            c = contracts_by_id.get(r.contract_id) if r.contract_id else None
            if c and {r.reviewer_id, r.reviewee_id} == {c.client_id, c.worker_id}:
                counting.add(r.id)
    reviews = [r for r in reviews if r.project_id is not None]
    if not reviews:
        return counting
    project_ids = {r.project_id for r in reviews}
    projects = {
        p.id: p
        for p in (await db.execute(select(Project).where(Project.id.in_(project_ids)))).scalars()
    }
    linked_contract_ids = {p.contract_id for p in projects.values() if p.contract_id}

    # Signed contracts tied to these projects, from either side of the link.
    contract_link: ColumnElement[bool] = Contract.project_id.in_(project_ids)
    if linked_contract_ids:
        contract_link = or_(contract_link, Contract.id.in_(linked_contract_ids))
    contracts = (
        await db.execute(
            select(Contract).where(
                contract_link,
                Contract.is_deleted.is_(False),
                Contract.status.in_(COUNTING_CONTRACT_STATUSES),
            )
        )
    ).scalars()
    pairs_by_project: dict[uuid.UUID, set[frozenset[uuid.UUID]]] = {}
    for contract in contracts:
        pair = frozenset({contract.client_id, contract.worker_id})
        for project in projects.values():
            if contract.project_id == project.id or project.contract_id == contract.id:
                pairs_by_project.setdefault(project.id, set()).add(pair)

    # Hires through the platform: accepted applications on the owning organisation's jobs.
    company_ids = {p.company_id for p in projects.values()}
    company_owner = {
        c.id: c.user_id
        for c in (
            await db.execute(select(CompanyProfile).where(CompanyProfile.id.in_(company_ids)))
        ).scalars()
    }
    people = {r.reviewer_id for r in reviews} | {r.reviewee_id for r in reviews}
    hired: set[tuple[uuid.UUID | None, uuid.UUID]] = set()  # (company_id, applicant)
    for company_id, applicant in await db.execute(
        select(Job.company_id, JobApplication.user_id)
        .join(Job, Job.id == JobApplication.job_id)
        .where(
            JobApplication.status == "ACCEPTED",
            JobApplication.user_id.in_(people),
            Job.company_id.in_(company_ids),
        )
    ):
        hired.add((company_id, applicant))

    for review in reviews:
        found = projects.get(review.project_id) if review.project_id else None
        if found is None:
            continue
        project = found
        pair = frozenset({review.reviewer_id, review.reviewee_id})
        if pair in pairs_by_project.get(project.id, set()):
            counting.add(review.id)
            continue
        owner = company_owner.get(project.company_id)
        if owner is None:
            continue
        for applicant, other in (
            (review.reviewer_id, review.reviewee_id),
            (review.reviewee_id, review.reviewer_id),
        ):
            if other == owner and (project.company_id, applicant) in hired:
                counting.add(review.id)
                break
    return counting
