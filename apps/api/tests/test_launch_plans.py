from types import SimpleNamespace
from typing import get_args

from app.core.config import settings
from app.domains.auth.models import User
from app.domains.payments.plans import PLANS, LimitKey, PlanName, plan_limit


def test_catalogue() -> None:
    assert tuple(PLANS) == get_args(PlanName)
    assert [p.yearly_cents for p in PLANS.values()] == [0, 2990, 6990, 12990, 19990, None]
    for plan in PLANS.values():
        assert set(plan.limits) == set(get_args(LimitKey))
        assert min(plan.limits.values()) >= 0


def test_launch_limits(monkeypatch):
    assert not settings.PLAN_LIMITS_ENFORCED
    member = User()
    assert plan_limit(member, "applications_daily") is None
    monkeypatch.setattr(settings, "PLAN_LIMITS_ENFORCED", True)
    assert plan_limit(member, "applications_daily") == 20
    assert plan_limit(SimpleNamespace(plan="Business"), "team_seats") == 25
