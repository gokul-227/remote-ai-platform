"""Contracts domain Pydantic schemas."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, model_validator

from app.core.config import settings
from app.core.money import MONEY_MAX


class ContractMilestoneCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    amount: float = Field(gt=0, le=MONEY_MAX, allow_inf_nan=False)
    due_date: datetime | None = None


class ContractMilestoneStatusUpdate(BaseModel):
    status: str = Field(pattern="^(PENDING|IN_PROGRESS|DELIVERED|APPROVED|PAID)$")


class ContractMilestoneResponse(BaseModel):
    id: uuid.UUID
    contract_id: uuid.UUID
    title: str
    amount: float
    status: str
    due_date: datetime | None = None
    created_at: datetime

    model_config = {"from_attributes": True}

    @model_validator(mode="before")
    @classmethod
    def _exact_amount(cls, data: Any) -> Any:
        """With MONEY_READ_CENTS, the amount comes from the exact cents column (RAP-F-008)."""
        cents = getattr(data, "amount_cents", None)
        if not settings.MONEY_READ_CENTS or isinstance(data, dict) or cents is None:
            return data
        return {**{name: getattr(data, name, None) for name in cls.model_fields}, "amount": cents / 100}


class ContractCreate(BaseModel):
    project_id: uuid.UUID | None = None
    worker_id: uuid.UUID
    title: str = Field(min_length=1, max_length=255)
    scope_description: str = Field(min_length=1)
    rate_type: str = Field(default="FIXED", pattern="^(FIXED|HOURLY|MONTHLY)$")
    rate_amount: float = Field(gt=0, le=MONEY_MAX, allow_inf_nan=False)
    currency: str = Field(default="USD", max_length=3)
    terms: str | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None
    milestones: list[ContractMilestoneCreate] = Field(default_factory=list)


class ContractUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    scope_description: str | None = None
    rate_type: str | None = Field(default=None, pattern="^(FIXED|HOURLY|MONTHLY)$")
    rate_amount: float | None = Field(default=None, gt=0, le=MONEY_MAX, allow_inf_nan=False)
    terms: str | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None


class UserPartySummary(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    role: str

    model_config = {"from_attributes": True}


class ContractResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID | None = None
    client_id: uuid.UUID
    worker_id: uuid.UUID
    client: UserPartySummary | None = None
    worker: UserPartySummary | None = None
    title: str
    scope_description: str
    rate_type: str
    rate_amount: float
    currency: str
    status: str
    terms: str | None = None
    client_signed_at: datetime | None = None
    worker_signed_at: datetime | None = None
    start_date: datetime | None = None
    end_date: datetime | None = None
    created_at: datetime
    updated_at: datetime
    milestones: list[ContractMilestoneResponse] = Field(default_factory=list)

    model_config = {"from_attributes": True}
