"""RAP-F-008: contract rates and milestone amounts are also kept exactly in cents.

Additive: the float columns stay and stay written; every ORM write also writes the cents column, and
responses read the cents only with MONEY_READ_CENTS on (same JSON numbers either way). The backfill
and downgrade on PostgreSQL are in test_postgres_money_cents.py.
"""

import importlib.util
import uuid
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.domains.auth.models import User, UserRole
from app.domains.contracts.models import Contract, ContractMilestone, from_cents, to_cents


@pytest.mark.parametrize(
    ("amount", "cents"),
    [(19.99, 1999), (0.1 + 0.2, 30), (12.345, 1235), (2.675, 268), (85.0, 8500), (1e-05, 0), (None, None)],
)
def test_to_cents_rounds_half_up_on_the_decimal_form(amount, cents):
    assert to_cents(amount) == cents


def test_from_cents_falls_back_to_the_float_until_backfilled():
    assert from_cents(1999, 19.989999) == 19.99
    assert from_cents(None, 19.99) == 19.99


async def _contract(client: AsyncClient, db: AsyncSession, user: User, headers: dict[str, str]) -> str:
    user.role = UserRole.COMPANY
    await db.commit()
    worker = await client.post(
        "/api/v1/auth/register",
        json={"email": f"w{uuid.uuid4().hex[:8]}@example.com", "password": "Password123!", "full_name": "Worker", "role": "ENGINEER"},
    )
    res = await client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "worker_id": worker.json()["user"]["id"],
            "title": "Engagement",
            "scope_description": "Build the API.",
            "rate_type": "FIXED",
            "rate_amount": 1234.56,
            "currency": "EUR",
            "milestones": [{"title": "One", "amount": 0.1 + 0.2}, {"title": "Two", "amount": 19.99}],
        },
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


@pytest.mark.asyncio
async def test_every_write_keeps_the_cents_equal(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    contract_id = await _contract(client, db, test_user, auth_headers)
    contract = await db.get(Contract, uuid.UUID(contract_id))
    assert contract is not None
    assert contract.rate_amount_cents == 123456
    milestones = (await db.scalars(select(ContractMilestone).where(ContractMilestone.contract_id == contract.id))).all()
    assert sorted(m.amount_cents for m in milestones) == [30, 1999]
    contract.rate_amount = 99.995
    await db.commit()
    await db.refresh(contract)
    assert contract.rate_amount_cents == 10000


@pytest.mark.asyncio
async def test_reads_switch_to_cents_only_behind_the_flag(
    client: AsyncClient, test_user: User, auth_headers, db: AsyncSession, monkeypatch
):
    contract_id = await _contract(client, db, test_user, auth_headers)
    off = (await client.get(f"/api/v1/contracts/{contract_id}", headers=auth_headers)).json()
    assert off["rate_amount"] == 1234.56
    # F075: the column itself is exact now, so 0.1 + 0.2 is stored and read as 0.3 either way.
    assert sorted(m["amount"] for m in off["milestones"]) == [0.3, 19.99]
    monkeypatch.setattr(settings, "MONEY_READ_CENTS", True)
    on = (await client.get(f"/api/v1/contracts/{contract_id}", headers=auth_headers)).json()
    assert on["rate_amount"] == 1234.56
    assert sorted(m["amount"] for m in on["milestones"]) == [0.3, 19.99]
    assert {k for k in on if k != "updated_at"} == {k for k in off if k != "updated_at"}  # same shape


@pytest.mark.asyncio
async def test_backfill_fills_older_rows_once(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    from app.domains.contracts.money import backfill_money_cents

    contract_id = uuid.UUID(await _contract(client, db, test_user, auth_headers))
    # A row from before 110_money_cents: no cents yet (Core UPDATE, no dual write).
    await db.execute(update(Contract).where(Contract.id == contract_id).values(rate_amount=12.345, rate_amount_cents=None))
    await db.execute(update(ContractMilestone).values(amount_cents=None))
    await db.commit()
    filled = await backfill_money_cents(db, batch=1)
    assert filled == {"contracts": 1, "contract_milestones": 2}
    db.expire_all()
    assert (await db.get(Contract, contract_id)).rate_amount_cents == 1235
    assert await backfill_money_cents(db) == {"contracts": 0, "contract_milestones": 0}  # idempotent


def test_backfill_runs_daily_on_the_worker():
    from app.worker.celery_app import celery_app

    entry = celery_app.conf.beat_schedule["backfill-money-cents"]
    assert entry["task"] == "contracts.backfill_money_cents"


def test_migration_is_additive():
    path = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "110_money_cents.py"
    spec = importlib.util.spec_from_file_location("m110", path)
    assert spec
    assert spec.loader
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    assert (m.revision, m.down_revision) == ("110_money_cents", "109_launch_plans")
    source = path.read_text()
    assert "drop_column" in source.split("def downgrade")[1]
    assert "drop_column" not in source.split("def downgrade")[0]
    assert "alter_column" not in source
    assert "UPDATE" not in source.upper().split('"""', 2)[2]  # no data rewrite in the migration
