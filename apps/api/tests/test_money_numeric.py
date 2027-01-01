"""F075: contract, milestone, project and payment amounts are exact (NUMERIC(12, 2), Decimal in
Python) while responses keep the same JSON numbers. Migration: test_postgres_money_numeric.py."""

import uuid
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import Numeric
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.money import MONEY_MAX, money
from app.domains.auth.models import User
from app.domains.contracts.models import Contract, ContractMilestone
from app.domains.projects.models import Milestone, PaymentTransaction, Project
from test_money_cents import _contract


@pytest.mark.parametrize(
    "column",
    [Contract.rate_amount, ContractMilestone.amount, Project.budget, Milestone.amount, PaymentTransaction.amount],
)
def test_money_columns_are_numeric_to_the_cent(column):
    kind = column.property.columns[0].type
    assert isinstance(kind, Numeric)
    assert (kind.precision, kind.scale, kind.asdecimal) == (12, 2, True)


def test_floats_assigned_to_amounts_become_exact_cents():
    contract = Contract(rate_amount=0.1 + 0.2)
    assert contract.rate_amount == Decimal("0.30")
    payment = PaymentTransaction(amount=19.989999)
    assert payment.amount == Decimal("19.99")
    project = Project(budget=None)
    assert project.budget is None
    assert money(2.675) == Decimal("2.68")


@pytest.mark.asyncio
async def test_amounts_stay_json_numbers(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    contract_id = await _contract(client, db, test_user, auth_headers)
    body = (await client.get(f"/api/v1/contracts/{contract_id}", headers=auth_headers)).json()
    assert body["rate_amount"] == 1234.56
    assert isinstance(body["rate_amount"], float)
    assert all(isinstance(m["amount"], float) for m in body["milestones"])


@pytest.mark.asyncio
async def test_amounts_beyond_the_column_are_refused(client: AsyncClient, test_user: User, auth_headers, db: AsyncSession):
    contract_id = await _contract(client, db, test_user, auth_headers)
    res = await client.patch(
        f"/api/v1/contracts/{contract_id}", headers=auth_headers, json={"rate_amount": MONEY_MAX * 10}
    )
    assert res.status_code == 422
    assert uuid.UUID(contract_id)
