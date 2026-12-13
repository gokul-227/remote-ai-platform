"""Team activity log entries for work done on an organisation's behalf (owner decision D-21).

Besides seat and membership changes (members_router), owners and admins see who on the team
changed the company page, posted or closed a job, or sent a contract offer. Entries are audit
events (resource_type "organisation_team", resource_id the organisation), so they share the
log's access rules and pagination; nothing is recorded for members without an organisation.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.domains.auth.models import User

COMPANY_UPDATED = "team.company_updated"
JOB_POSTED = "team.job_posted"
JOB_CLOSED = "team.job_closed"
CONTRACT_OFFERED = "team.contract_offered"
# Use of a paid hiring benefit (D-26), e.g. candidate search or viewing applicants.
HIRING_BENEFIT_USED = "team.hiring_benefit_used"
WORK_ACTIONS = (COMPANY_UPDATED, JOB_POSTED, JOB_CLOSED, CONTRACT_OFFERED, HIRING_BENEFIT_USED)


async def record_team_activity(
    db: AsyncSession,
    company_id: uuid.UUID | None,
    actor: User,
    action: str,
    subject: str | None = None,
    subject_id: uuid.UUID | None = None,
) -> None:
    if company_id is None:
        return
    await record_audit_event(
        db,
        action,
        "organisation_team",
        str(company_id),
        actor.id,
        str(actor.role),
        {
            "actor_name": actor.full_name or "Member",
            "subject": (subject or "")[:200] or None,
            "subject_id": str(subject_id) if subject_id else None,
        },
    )
