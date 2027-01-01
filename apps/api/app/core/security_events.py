"""Security events: sign-in failures, staff sign-ins and denied staff access (F086).

They are audit rows with an `auth.` action, so the staff console's Security events screen and
`/rap security` list them next to user-administration changes. Each is written in its own
session and committed at once: the request that triggered it usually fails (401/403/400) and
rolls its own transaction back. Repeats are grouped (`dedup_key`) so a script hammering an
endpoint cannot flood the log. Payloads carry categories only, never email addresses or codes.
"""

import uuid
from typing import Any

from fastapi import Request

from app.core.logging import get_logger

logger = get_logger("core.security_events")

SIGN_IN_FAILED = "auth.sign_in_failed"
STAFF_SIGN_IN = "auth.staff_sign_in"
STAFF_ACCESS_DENIED = "auth.staff_access_denied"


async def record_security_event(
    action: str,
    *,
    actor_id: uuid.UUID | None = None,
    actor_role: str | None = None,
    resource_id: str | None = None,
    payload: dict[str, Any] | None = None,
    request: Request | None = None,
    dedup_key: str | None = None,
    dedup_seconds: int = 600,
) -> bool:
    """Record one security event; True when written. Never raises."""
    try:
        from app.core import database
        from app.core.audit import record_audit_event
        from app.services import slack

        if dedup_key and not await slack.claim(f"security-event:{action}:{dedup_key}", dedup_seconds):
            return False
        async with database.AsyncSessionFactory() as db:
            await record_audit_event(
                db,
                action,
                "auth",
                resource_id,
                actor_id,
                actor_role,
                payload or {},
                request,
            )
            await db.commit()
        return True
    except Exception as exc:  # a security log write must never break sign-in or the console
        logger.warning("Security event not recorded", action=action, error=type(exc).__name__)
        return False


def client_key(request: Request | None) -> str:
    """Groups repeats per client address (never stored beyond the audit row's own ip_address)."""
    client = getattr(request, "client", None) if request is not None else None
    return getattr(client, "host", None) or "unknown"
