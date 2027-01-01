"""RAP-F-008 on PostgreSQL: after 110_money_cents, the worker backfill fills every older row with the
float rounded to the cent like the app does, and the downgrade drops only the new columns.

Run by ops/deploy/pg-tests.sh (TEST_POSTGRES_URL on a disposable, freshly migrated database).
"""

import os
import subprocess
import sys
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.money import money
from app.domains.contracts.models import to_cents
from app.domains.contracts.money import backfill_money_cents

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")
API = Path(__file__).resolve().parents[1]
AMOUNTS = [19.99, 0.1 + 0.2, 12.345, 2.675, 1234.56, 99.995, 0.01, 1e-05]


def _alembic(*args: str) -> None:
    assert URL
    env = {**os.environ, "DATABASE_URL": URL}
    subprocess.run([sys.executable, "-m", "alembic", *args], cwd=API, env=env, check=True, capture_output=True)


async def _columns(engine, table: str) -> set[str]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"), {"t": table}
        )
        return {r[0] for r in rows}


@pytest.mark.asyncio
async def test_backfill_rounding_and_downgrade():
    assert URL
    assert urlsplit(URL).hostname in {"localhost", "127.0.0.1", "::1"}
    engine = create_async_engine(URL)
    try:
        _alembic("downgrade", "109_launch_plans")
        assert "rate_amount_cents" not in await _columns(engine, "contracts")
        user = uuid.uuid4()
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, full_name, role, is_active, auth_subject) "
                    "VALUES (:id, :e, 'Money', 'ENGINEER', true, :s)"
                ),
                {"id": user, "e": f"m{user.hex[:8]}@example.com", "s": str(user)},
            )
            for amount in AMOUNTS:
                contract = uuid.uuid4()
                await conn.execute(
                    text(
                        "INSERT INTO contracts (id, client_id, worker_id, title, scope_description, rate_type, "
                        "rate_amount, currency, status, is_deleted) VALUES (:id, :u, :u, 't', 's', 'FIXED', :a, "
                        "'EUR', 'DRAFT', false)"
                    ),
                    {"id": contract, "u": user, "a": amount},
                )
                await conn.execute(
                    text(
                        "INSERT INTO contract_milestones (id, contract_id, title, amount, status, position) "
                        "VALUES (:id, :c, 'm', :a, 'PENDING', 0)"
                    ),
                    {"id": uuid.uuid4(), "c": contract, "a": amount},
                )
        _alembic("upgrade", "head")
        async with async_sessionmaker(engine)() as db:
            filled = await backfill_money_cents(db, batch=3)
        assert filled == {"contracts": len(AMOUNTS), "contract_milestones": len(AMOUNTS)}
        async with engine.connect() as conn:
            contracts = (await conn.execute(text("SELECT rate_amount, rate_amount_cents FROM contracts"))).all()
            milestones = (await conn.execute(text("SELECT amount, amount_cents FROM contract_milestones"))).all()
        assert len(contracts) == len(milestones) == len(AMOUNTS)
        for amount, cents in [*contracts, *milestones]:
            assert cents == to_cents(amount), (amount, cents)
        assert {c for _a, c in contracts} == {1999, 30, 1235, 268, 123456, 10000, 1, 0}
        _alembic("downgrade", "109_launch_plans")
        assert "rate_amount_cents" not in await _columns(engine, "contracts")
        assert "amount_cents" not in await _columns(engine, "contract_milestones")
        async with engine.connect() as conn:
            kept = sorted(r[0] for r in await conn.execute(text("SELECT rate_amount FROM contracts")))
        # The amounts survive, rounded to the cent by 128_money_numeric on the way up.
        assert kept == sorted(float(money(a)) for a in AMOUNTS)
    finally:
        _alembic("upgrade", "head")
        await engine.dispose()
