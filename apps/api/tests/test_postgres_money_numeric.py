"""F075 on PostgreSQL: 128_money_numeric turns the float amounts into NUMERIC(12, 2) rounded to the
cent, keeps every row, reads back as Decimal through the models, sets a lock timeout, and
downgrades to double precision.

Run by ops/deploy/pg-tests.sh (TEST_POSTGRES_URL on a disposable, freshly migrated database).
"""

import os
import subprocess
import sys
import uuid
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.domains.contracts.models import Contract
from app.domains.projects.models import PaymentTransaction

URL = os.environ.get("TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_POSTGRES_URL not set")
API = Path(__file__).resolve().parents[1]
COLUMNS = {
    ("contracts", "rate_amount"),
    ("contract_milestones", "amount"),
    ("projects", "budget"),
    ("milestones", "amount"),
    ("payment_transactions", "amount"),
}


def _alembic(*args: str) -> str:
    assert URL
    env = {**os.environ, "DATABASE_URL": URL}
    done = subprocess.run([sys.executable, "-m", "alembic", *args], cwd=API, env=env, check=True, capture_output=True, text=True)
    return done.stdout + done.stderr


async def _types(engine) -> dict[tuple[str, str], str]:
    async with engine.connect() as conn:
        rows = await conn.execute(text(
            "SELECT table_name, column_name, data_type, numeric_precision, numeric_scale "
            "FROM information_schema.columns WHERE table_schema = 'public'"
        ))
        return {
            (t, c): f"{d}({p},{s})" if d == "numeric" else d
            for t, c, d, p, s in rows if (t, c) in COLUMNS
        }


@pytest.mark.asyncio
async def test_upgrade_rounds_to_the_cent_and_downgrade_restores_floats():
    assert URL
    assert urlsplit(URL).hostname in {"localhost", "127.0.0.1", "::1"}
    engine = create_async_engine(URL)
    try:
        _alembic("downgrade", "128_job_location_search")
        assert set((await _types(engine)).values()) == {"double precision"}
        client, worker, project, contract, payment = (uuid.uuid4() for _ in range(5))
        async with engine.begin() as conn:
            for user in (client, worker):
                await conn.execute(text(
                    "INSERT INTO users (id, email, full_name, role, is_active, auth_subject) "
                    "VALUES (:id, :e, 'Money', 'ENGINEER', true, :s)"
                ), {"id": user, "e": f"n{user.hex[:8]}@example.com", "s": str(user)})
            await conn.execute(text(
                "INSERT INTO contracts (id, client_id, worker_id, title, scope_description, rate_type, "
                "rate_amount, currency, status, is_deleted, created_at, updated_at) VALUES (:id, :c, :w, "
                "'T', 'S', 'FIXED', :amount, 'USD', 'DRAFT', false, now(), now())"
            ), {"id": contract, "c": client, "w": worker, "amount": 0.1 + 0.2})
            await conn.execute(text(
                "INSERT INTO contract_milestones (id, contract_id, title, amount, status, position, "
                "created_at) VALUES (:id, :c, 'M', 12.345, 'PENDING', 0, now())"
            ), {"id": uuid.uuid4(), "c": contract})
            company = (await conn.execute(text(
                "INSERT INTO company_profiles (id, user_id, name, tech_stack, is_verified, created_at, "
                "updated_at) VALUES (:id, :u, 'Co', '[]', false, now(), now()) RETURNING id"
            ), {"id": uuid.uuid4(), "u": client})).scalar_one()
            await conn.execute(text(
                "INSERT INTO projects (id, company_id, title, description, status, budget, technologies, "
                "is_deleted, created_at) VALUES (:id, :c, 'P', 'D', 'ACTIVE', 2.675, '[]', false, now())"
            ), {"id": project, "c": company})
            await conn.execute(text(
                "INSERT INTO payment_transactions (id, project_id, payer_id, payee_id, amount, currency, "
                "status, provider, provider_reference, created_at) VALUES (:id, :p, :c, :w, 19.99, 'USD', "
                "'ESCROWED', 'SANDBOX', 'test', now())"
            ), {"id": payment, "p": project, "c": client, "w": worker})

        _alembic("upgrade", "128_money_numeric")
        assert set((await _types(engine)).values()) == {"numeric(12,2)"}
        async with engine.connect() as conn:
            assert (await conn.execute(text("SELECT rate_amount::text FROM contracts WHERE id = :i"), {"i": contract})).scalar_one() == "0.30"
            assert (await conn.execute(text("SELECT amount::text FROM contract_milestones WHERE contract_id = :i"), {"i": contract})).scalar_one() == "12.35"
            assert (await conn.execute(text("SELECT budget::text FROM projects WHERE id = :i"), {"i": project})).scalar_one() == "2.68"
        async with async_sessionmaker(engine)() as session:
            row = await session.get(Contract, contract)
            assert row is not None
            assert row.rate_amount == Decimal("0.30")
            pay = await session.get(PaymentTransaction, payment)
            assert pay is not None
            assert pay.amount == Decimal("19.99")

        _alembic("downgrade", "128_job_location_search")
        assert set((await _types(engine)).values()) == {"double precision"}
        async with engine.connect() as conn:
            assert (await conn.execute(text("SELECT rate_amount FROM contracts WHERE id = :i"), {"i": contract})).scalar_one() == 0.3
        _alembic("upgrade", "head")
    finally:
        await engine.dispose()


def test_the_migration_sets_a_lock_timeout():
    source = (API / "alembic" / "versions" / "128_money_numeric.py").read_text()
    assert "SET LOCAL lock_timeout" in source
