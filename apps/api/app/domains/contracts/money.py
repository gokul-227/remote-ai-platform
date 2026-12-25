"""Backfill of the exact cents columns (RAP-F-008): idempotent, in batches, run by the worker.

Rows written since migration 110_money_cents already carry cents (dual write in models.py); this fills
the older ones from their floats with the same rounding (`to_cents`). Until a row is filled, reads fall
back to the float, so the task can run at any time and as often as needed.
"""

from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.contracts.models import Contract, ContractMilestone, to_cents

TARGETS: tuple[tuple[Any, Any, Any], ...] = (
    (Contract, Contract.rate_amount, Contract.rate_amount_cents),
    (ContractMilestone, ContractMilestone.amount, ContractMilestone.amount_cents),
)


async def backfill_money_cents(db: AsyncSession, batch: int = 500) -> dict[str, int]:
    """Fill every missing cents value; returns how many rows each table got."""
    filled: dict[str, int] = {}
    for model, source, cents in TARGETS:
        count = 0
        while True:
            rows = (
                await db.execute(
                    select(model.id, source).where(cents.is_(None), source.is_not(None)).limit(batch)
                )
            ).all()
            if not rows:
                break
            for row_id, amount in rows:
                # Core UPDATE: no ORM event, no updated_at bump; the guard keeps it idempotent.
                await db.execute(
                    update(model)
                    .where(model.id == row_id, cents.is_(None))
                    .values({cents.key: to_cents(cast(float, amount))})
                    .execution_options(synchronize_session=False)
                )
            await db.commit()
            count += len(rows)
        filled[model.__tablename__] = count
    return filled
