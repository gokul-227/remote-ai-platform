"""Launch allowances, independent of payment entitlements and operational quotas."""

from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, TypeAdapter

from app.core.config import settings
from app.domains.auth.models import User

PlanName = Literal["Free", "Plus", "Pro", "Max", "Ultra", "Business"]
LimitKey = Literal[
    "ai_tokens_daily",
    "saved_searches",
    "job_alerts",
    "applications_daily",
    "resume_rewrites_monthly",
    "profile_boosts_monthly",
    "storage_gb",
    "meeting_minutes",
    "meeting_participants",
    "documents",
    "team_seats",
]


class Plan(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    name: PlanName
    monthly_cents: int | None
    limits: dict[LimitKey, int]

    @property
    def yearly_cents(self) -> int | None:
        return None if self.monthly_cents is None else self.monthly_cents * 10


PLANS: dict[str, Plan] = {
    p.name: p
    for p in TypeAdapter(list[Plan]).validate_json(
        Path(__file__).with_name("plans.json").read_bytes()
    )
}


class PlanUser(Protocol):
    @property
    def plan(self) -> PlanName: ...


def plan_limit(user: PlanUser | User, key: LimitKey) -> int | None:
    """None means no additional cap. Unassigned accounts default to Free."""
    if not settings.PLAN_LIMITS_ENFORCED:
        return None
    name = getattr(user, "plan", "Free")
    return PLANS.get(name, PLANS["Free"]).limits[key]
