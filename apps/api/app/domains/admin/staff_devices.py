"""
Staff sign-in from a new device -> #security (event `security.staff_new_device`).

A device is the staff account plus its browser string with version numbers removed,
so browser updates do not count as new devices. Only a SHA-256 of that pair and a
coarse label ("Chrome on macOS") are stored; never the IP address. The first device
an account is ever seen on is recorded quietly (nothing to compare it with), every
later new one is announced once. Never raises into the request.
"""

import hashlib
import re
import uuid

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.domains.admin.slack_policy_models import StaffDevice

logger = get_logger(__name__)

_known: set[tuple[uuid.UUID, str]] = set()  # per process, after a lookup or insert

_BROWSERS = (
    ("Edg/", "Edge"),
    ("Firefox/", "Firefox"),
    ("Chrome/", "Chrome"),
    ("Safari/", "Safari"),
)
_SYSTEMS = (
    ("iPhone", "iOS"),
    ("iPad", "iPadOS"),
    ("Android", "Android"),
    ("Mac OS X", "macOS"),
    ("Windows", "Windows"),
    ("Linux", "Linux"),
)


def label(user_agent: str) -> str:
    browser = next((name for key, name in _BROWSERS if key in user_agent), "Other browser")
    system = next((name for key, name in _SYSTEMS if key in user_agent), "other system")
    return f"{browser} on {system}"


def fingerprint(user_id: uuid.UUID, user_agent: str) -> str:
    stable = re.sub(r"[\d._]+", "", user_agent.strip().lower())[:400]
    return hashlib.sha256(f"{user_id}|{stable}".encode()).hexdigest()


def reset() -> None:
    _known.clear()


async def note(request: Request, user_id: uuid.UUID, db: AsyncSession) -> bool:
    """Record the device; True when it was new for an account that had others."""
    try:
        ua = request.headers.get("user-agent", "")
        fp = fingerprint(user_id, ua)
        if (user_id, fp) in _known:
            return False
        existing = await db.scalar(
            select(StaffDevice.id).where(
                StaffDevice.user_id == user_id, StaffDevice.fingerprint == fp
            )
        )
        if existing is not None:
            _known.add((user_id, fp))
            return False
        others = int(
            await db.scalar(
                select(func.count()).select_from(StaffDevice).where(StaffDevice.user_id == user_id)
            )
            or 0
        )
        async with db.begin_nested():
            db.add(StaffDevice(user_id=user_id, fingerprint=fp, label=label(ua)))
        _known.add((user_id, fp))
        if others == 0:
            return False
        from app.services import slack

        slack.notify(
            "security",
            ":desktop_computer: Staff sign-in from a new device",
            event="security.staff_new_device",
            dedup_key=f"staff-device:{fp[:16]}",
            fields={
                "staff": str(user_id),
                "device": label(ua),
                "known devices": others,
                "if this was not you": "revoke sessions in the staff console now",
                "console": f"{settings.ADMIN_URL.rstrip('/')}/#staff"
                if settings.ADMIN_URL
                else None,
            },
        )
        return True
    except Exception as exc:  # a race with another request, or the table is missing
        logger.warning("staff device check failed", error=type(exc).__name__)
        return False
