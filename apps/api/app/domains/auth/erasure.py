"""Account erasure shared by self-service deletion and admin deletion (DATA-01, DATA-04).

Order matters:
1. Resume file and every stored file the member owns (Files, profile photo and cover,
   post images, message attachments) removed from object storage; the database rows
   would cascade away with the user, leaving the objects behind.
2. Tombstone written and the user row deleted in one commit. From here on
   every token for the subject is refused (auth/service.py), including tokens
   minted later by refreshing an old session.
3. The identity-provider users (Supabase, and WorkOS once linked) are erased
   (email, OAuth links, sessions). If that fails
   the tombstone keeps the subject in `pending_subject` and the erasure is
   retried by `retry_pending_erasures` (the daily Celery maintain-catalogue task
   and the admin endpoint) until it succeeds.
"""

from datetime import UTC, datetime

from sqlalchemy import select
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


async def purge_owned_files(db: AsyncSession, user: User) -> int:
    """Remove the member's file nodes and their stored objects (every version). Returns objects removed.

    Starts from the member's top-level nodes (no parent, or a parent someone else owns), so each
    tree is purged once; children inside them go too, exactly as the database cascade would.
    """
    from sqlalchemy.orm import aliased

    from app.domains.files.models import FileNode
    from app.domains.files.router import purge_node

    parent = aliased(FileNode)
    roots = (
        await db.scalars(
            select(FileNode)
            .outerjoin(parent, parent.id == FileNode.parent_id)
            .where(FileNode.owner_id == user.id)
            .where((FileNode.parent_id.is_(None)) | (parent.owner_id != user.id))
        )
    ).all()
    removed = 0
    for root in roots:
        removed += await purge_node(db, root)
    return removed


async def erase_account(db: AsyncSession, user: User) -> None:
    """Delete the account and its data, then the identity-provider user.

    The caller has already checked permissions and records_to_keep. Commits.
    """
    from app.domains.auth.retention import settle_billing_before_deletion
    from app.domains.engineers.service import _resume_object_key

    await settle_billing_before_deletion(db, user.id)

    profile = await db.scalar(select(EngineerProfile).where(EngineerProfile.user_id == user.id))
    if profile and profile.resume_url:
        await get_storage().delete_file(
            settings.MINIO_BUCKET_RESUMES, _resume_object_key(profile.resume_url)
        )
    await purge_owned_files(db, user)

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
    await db.delete(user)
    await db.commit()
    logger.info("Account deleted", user_id=user_id)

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
