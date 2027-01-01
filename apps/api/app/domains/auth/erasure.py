"""Account erasure shared by self-service deletion and admin deletion (DATA-01, DATA-04).

Order matters:
1. Collect owned object keys and detach other members' subtrees.
2. Commit the tombstones and account deletion before removing stored objects.
3. The identity-provider users (Supabase, and WorkOS once linked) are erased
   (email, OAuth links, sessions). If that fails
   the tombstone keeps the subject in `pending_subject` and the erasure is
   retried by `retry_pending_erasures` (the daily Celery maintain-catalogue task
   and the admin endpoint) until it succeeds.
"""

from datetime import UTC, datetime

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.core.storage import get_storage
from app.domains.auth import supabase_admin, workos_client
from app.domains.auth.models import DeletedIdentity, User, UserIdentity, identity_hash
from app.domains.engineers.models import EngineerProfile

logger = get_logger("auth.erasure")

# Identity providers whose user this app can erase: module with
# is_configured() and async delete_identity(subject).
ERASERS = {"supabase": supabase_admin, "workos": workos_client}


async def _owned_keys(db: AsyncSession, user: User) -> set[str]:
    """Break cross-owner cascade edges before the user deletion cascades to owned nodes."""
    from app.domains.files.models import FileNode, FileVersion

    owned = select(FileNode.id).where(FileNode.owner_id == user.id)
    await db.execute(
        update(FileNode)
        .where(FileNode.owner_id != user.id, FileNode.parent_id.in_(owned))
        .values(parent_id=None)
        .execution_options(synchronize_session=False)
    )
    versions = select(FileVersion.object_key).where(FileVersion.node_id.in_(owned))
    current = select(FileNode.object_key).where(FileNode.owner_id == user.id)
    return {key for key in await db.scalars(versions.union(current)) if key}


async def _revoke_slack(db: AsyncSession, user_id: object) -> None:
    from app.domains.companies.models import CompanyProfile
    from app.domains.slack_connect import service as slack_connect
    from app.domains.slack_connect.models import SlackConnection

    rows = (
        await db.scalars(
            select(SlackConnection)
            .join(CompanyProfile, CompanyProfile.id == SlackConnection.company_id)
            .where(CompanyProfile.user_id == user_id, SlackConnection.status == "active")
        )
    ).all()
    for conn in rows:
        await slack_connect.disconnect(db, conn)


async def erase_account(db: AsyncSession, user: User) -> None:
    """Delete the account and its data, then the identity-provider user.

    The caller has already checked permissions and records_to_keep. Commits.
    """
    from app.domains.auth.retention import settle_billing_before_deletion
    from app.domains.engineers.service import _resume_object_key

    await settle_billing_before_deletion(db, user.id)

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    objects = [(settings.FILES_BUCKET, key) for key in await _owned_keys(db, user)]
    if profile and profile.resume_url:
        objects.append((settings.MINIO_BUCKET_RESUMES, _resume_object_key(profile.resume_url)))

    user_id = str(user.id)
    # Every identity that can sign in to this account: the Supabase subject and
    # each linked identity (WorkOS, extra issuers). Each gets a tombstone; only
    # providers this app can erase keep a pending subject.
    subjects: list[tuple[str, str]] = []
    if user.auth_subject:
        subjects.append(("supabase", user.auth_subject))
    linked = (await db.scalars(select(UserIdentity).where(UserIdentity.user_id == user.id))).all()
    subjects.extend((row.provider, row.subject) for row in linked)
    tombstones: list[DeletedIdentity] = []
    for provider, subject in subjects:
        erasable = provider in ERASERS
        tombstones.append(
            await db.merge(
                DeletedIdentity(
                    subject_hash=identity_hash(subject, provider),
                    deleted_at=datetime.now(UTC),
                    # Other extra issuers are only blocked locally.
                    pending_subject=subject if erasable else None,
                    provider_erased_at=None,
                    provider_attempts=0,
                    last_error=None,
                    provider=provider,
                )
            )
        )
    for link in linked:
        await db.delete(link)
    # Organisation profiles (and their Slack connection) cascade with the account:
    # revoke each Slack token first, so it stops working at Slack too (RAP-SL-04).
    await _revoke_slack(db, user.id)
    # Product analytics rows have no foreign key (visitors have no user): detach them
    # so only anonymous, allow-listed counts remain after erasure.
    from app.domains.analytics.models import AnalyticsEvent

    await db.execute(
        update(AnalyticsEvent)
        .where(AnalyticsEvent.user_id == user.id)
        .values(user_id=None)
        .execution_options(synchronize_session=False)
    )
    await db.delete(user)
    await db.commit()
    logger.info("Account deleted", user_id=user_id)

    failures = 0
    for bucket, key in objects:
        try:
            if not await get_storage().delete_file(bucket, key):
                failures += 1
        except Exception:  # noqa: BLE001 - a storage outage must not block identity erasure
            failures += 1
            logger.exception("Account storage cleanup raised", bucket=bucket)
    if failures:
        logger.warning("Account storage cleanup incomplete", failed_objects=failures)

    for tombstone in tombstones:
        await erase_provider_identity(db, tombstone)


async def erase_provider_identity(db: AsyncSession, tombstone: DeletedIdentity) -> bool:
    """Try to erase the Supabase user behind a tombstone. Never raises. Commits."""
    subject = tombstone.pending_subject
    if not subject:
        return True
    eraser = ERASERS.get(tombstone.provider or "supabase")
    if eraser is None or not eraser.is_configured():
        # Nothing can erase it here; stays pending and visible to operators.
        return False
    try:
        await eraser.delete_identity(subject)
    except Exception as exc:  # noqa: BLE001 - recorded and retried, never undoes the app erasure
        if not isinstance(exc, (httpx.HTTPError, workos_client.WorkOSError, ValueError)):
            logger.exception("Identity-provider erasure raised an unexpected error")
        tombstone.provider_attempts = (tombstone.provider_attempts or 0) + 1
        tombstone.last_error = type(exc).__name__[:64]
        await db.commit()
        logger.warning(
            "Identity-provider user not erased; will retry",
            subject_hash=tombstone.subject_hash[:12],
            attempts=tombstone.provider_attempts,
            error=tombstone.last_error,
        )
        return False
    tombstone.pending_subject = None
    tombstone.provider_erased_at = datetime.now(UTC)
    tombstone.provider_attempts = (tombstone.provider_attempts or 0) + 1
    tombstone.last_error = None
    await db.commit()
    return True


async def retry_pending_erasures(db: AsyncSession, limit: int = 50) -> dict[str, int]:
    """Retry identity-provider erasures that have not succeeded yet."""
    rows = (
        await db.scalars(
            select(DeletedIdentity)
            .where(DeletedIdentity.pending_subject.is_not(None))
            .order_by(DeletedIdentity.deleted_at)
            .limit(limit)
        )
    ).all()
    erased = 0
    for row in rows:
        if await erase_provider_identity(db, row):
            erased += 1
    remaining = len(rows) - erased
    if remaining:
        logger.warning("Identity erasures still pending", pending=remaining)
    return {"erased": erased, "pending": remaining}
