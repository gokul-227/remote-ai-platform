"""
Contracts domain SQLAlchemy models — Contract, ContractMilestone.
"""

import uuid
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    event,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.money import Money, exact_money


class Contract(Base):
    __tablename__ = "contracts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="SET NULL", use_alter=True),
        nullable=True,
        index=True,
    )
    client_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    worker_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    scope_description: Mapped[str] = mapped_column(Text, nullable=False)
    # FIXED, HOURLY, MONTHLY
    rate_type: Mapped[str] = mapped_column(String(30), default="FIXED", nullable=False)
    rate_amount: Mapped[Decimal] = mapped_column(Money, nullable=False)
    # The same amount exactly, in cents (RAP-F-008, migration 110_money_cents). Written with every
    # rate_amount write (see `to_cents` below); read instead of the float when MONEY_READ_CENTS is on.
    rate_amount_cents: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    # DRAFT, OFFERED, SIGNED, ACTIVE, COMPLETED, TERMINATED, DISPUTED
    status: Mapped[str] = mapped_column(String(30), default="DRAFT", nullable=False, index=True)
    terms: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_signed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    worker_signed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    start_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    end_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ContractMilestone(Base):
    __tablename__ = "contract_milestones"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contract_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("contracts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Money, nullable=False)
    amount_cents: Mapped[int | None] = mapped_column(BigInteger, nullable=True)  # exact copy (RAP-F-008)
    # PENDING, IN_PROGRESS, DELIVERED, APPROVED, PAID
    status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    due_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Milestones agreed together share one created_at, so their order is stored.
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# Agreed order: batches by creation time, then position; rows from before `position` fall back to due date.
MILESTONE_ORDER = (
    ContractMilestone.created_at,
    ContractMilestone.position,
    ContractMilestone.due_date,
    ContractMilestone.id,
)


def to_cents(amount: float | Decimal | None) -> int | None:
    """Whole cents of an amount entered in currency units, rounded half up on its decimal form
    (12.345 -> 1235; 0.1 + 0.2 -> 30), the way the backfill rounds the stored floats."""
    if amount is None:
        return None
    return int((Decimal(repr(float(amount))) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def from_cents(cents: int | None, fallback: float | Decimal) -> float:
    return float(fallback) if cents is None else cents / 100


# Dual write: every ORM insert or update of an amount keeps its cents column equal to it.
@event.listens_for(Contract, "before_insert")
@event.listens_for(Contract, "before_update")
def _contract_cents(_mapper: Any, _conn: Any, target: Contract) -> None:
    target.rate_amount_cents = to_cents(target.rate_amount)


@event.listens_for(ContractMilestone, "before_insert")
@event.listens_for(ContractMilestone, "before_update")
def _milestone_cents(_mapper: Any, _conn: Any, target: ContractMilestone) -> None:
    target.amount_cents = to_cents(target.amount)


exact_money(Contract.rate_amount, ContractMilestone.amount)
