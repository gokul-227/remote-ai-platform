"""Eligibility for public group pages and their events."""
from sqlalchemy import Select, select

from app.domains.auth.models import User
from app.domains.groups.models import Group


def public_group_ids() -> Select:
    return (
        select(Group.id)
        .join(User, User.id == Group.owner_id)
        .where(Group.is_private.is_(False), User.is_active.is_(True))
    )
