"""
Staff least privilege on member endpoints (owner decision OD-2).

Staff accounts (role ADMIN) carry console roles in `staff_roles`
(app/domains/admin/staff.py). Only super_admin and ops_admin -- or staff with no
role rows, who are treated as super_admin -- act as global administrators on
member endpoints (projects, documents, jobs, applications, contracts, profiles).
Support, moderator, eng_operator and auditor staff keep their console areas but
get no blanket bypass on members' resources.

`get_current_user` loads the scope once per request (`load_staff_scope`); the
checks below are then synchronous. A user object whose scope was never loaded
gets no bypass (fail closed).
"""

from typing import Any

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User, UserRole

GLOBAL_STAFF_ROLES = frozenset({"super_admin", "ops_admin"})
_SCOPE_ATTR = "_rap_acts_as_admin"


async def load_staff_scope(db: AsyncSession, user: User) -> None:
    """Record on `user` whether this staff account acts as a global administrator."""
    if user.role != UserRole.ADMIN:
        return
    from app.domains.admin.staff import roles_of

    setattr(user, _SCOPE_ATTR, bool(await roles_of(db, user.id) & GLOBAL_STAFF_ROLES))


def acts_as_admin(user: User | None) -> bool:
    """True for staff allowed to act on any member's resources."""
    if user is None or user.role != UserRole.ADMIN:
        return False
    return bool(getattr(user, _SCOPE_ATTR, False))


async def staff_bypass(
    db: AsyncSession,
    user: User | None,
    resource_type: str,
    resource_id: Any,
    request: Request | None = None,
) -> bool:
    """`acts_as_admin`, and when it grants access to a member's content, an audit entry.

    Use it where staff reach something only because they are staff (not as owner
    or member), so every such read leaves a trace in the audit log.
    """
    if not acts_as_admin(user):
        return False
    assert user is not None
    from app.core.audit import record_audit_event

    await record_audit_event(
        db,
        "staff.member_content_access",
        resource_type,
        str(resource_id) if resource_id is not None else None,
        user.id,
        "ADMIN",
        {},
        request,
    )
    return True
