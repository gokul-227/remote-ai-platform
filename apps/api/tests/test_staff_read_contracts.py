"""Response contracts for staff operations reads."""

from datetime import datetime
from uuid import uuid4

import pytest
from fastapi.routing import APIRoute
from pydantic import TypeAdapter, ValidationError

from app.domains.admin.portfolio_router import router


def read_contract(path: str) -> TypeAdapter:
    route = next(
        route
        for route in router.routes
        if isinstance(route, APIRoute)
        and route.path == f"/admin/operations/{path}"
        and "GET" in route.methods
    )
    return TypeAdapter(route.response_model)


def test_summary_preserves_dynamic_groups_and_requires_integer_counts():
    contract = read_contract("summary")
    payload = {
        "measured_at": "2026-01-01T00:00:00Z",
        "projects_by_status": {"REVIEW": 3},
        "open_tasks": 2,
        "overdue_tasks": 1,
        "documents_by_kind": {"DOC": 4},
        "upcoming_meetings": 0,
        "support_active": 0,
        "email_pending": 1,
        "email_dead": 0,
    }
    summary = contract.validate_python(payload)
    assert isinstance(summary.measured_at, datetime)
    assert contract.dump_python(summary, mode="json") == payload
    with pytest.raises(ValidationError):
        contract.validate_python({**payload, "projects_by_status": {"REVIEW": "unknown"}})


@pytest.mark.parametrize("contract_id", [None, str(uuid4())])
def test_project_list_preserves_nullable_link_and_filters_private_fields(contract_id):
    contract = read_contract("projects")
    item = {
        "id": str(uuid4()),
        "title": "Delivery",
        "organisation": "Example",
        "status": "ACTIVE",
        "contract_id": contract_id,
        "task_count": 0,
        "created_at": "2026-01-01T00:00:00Z",
    }
    rows = contract.validate_python([{**item, "description": "Private scope"}])
    assert contract.dump_python(rows, mode="json") == [item]
