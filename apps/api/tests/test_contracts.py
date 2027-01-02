import pytest
from conftest import engine
from httpx import AsyncClient
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domains.auth.models import User, UserRole
from app.domains.contracts.models import ContractMilestone
from app.domains.notifications.models import Notification


@pytest.mark.asyncio
async def test_create_and_get_contract(client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession):
    # Set company role for test user to create contract
    test_user.role = UserRole.COMPANY
    await db.commit()

    # Create worker user
    worker_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "worker_contract@example.com",
            "password": "Password123!",
            "full_name": "Contract Worker",
            "role": "ENGINEER",
        },
    )
    worker_id = worker_res.json()["user"]["id"]

    # Create contract
    contract_payload = {
        "worker_id": worker_id,
        "title": "Senior Python Development Engagement",
        "scope_description": "Deliver microservices and FastAPI architecture for platform.",
        "rate_type": "HOURLY",
        "rate_amount": 85.0,
        "currency": "USD",
        "terms": "Standard remote engagement terms.",
        "milestones": [
            {"title": "Initial Setup & Architecture", "amount": 1500.0},
            {"title": "Core API Delivery", "amount": 3500.0},
        ],
    }

    res = await client.post("/api/v1/contracts", json=contract_payload, headers=auth_headers)
    assert res.status_code == 201
    contract_data = res.json()
    assert contract_data["title"] == contract_payload["title"]
    assert contract_data["status"] == "OFFERED"
    assert len(contract_data["milestones"]) == 2

    contract_id = contract_data["id"]

    # Get contract details
    get_res = await client.get(f"/api/v1/contracts/{contract_id}", headers=auth_headers)
    assert get_res.status_code == 200
    assert get_res.json()["id"] == contract_id


@pytest.mark.asyncio
async def test_digital_sign_contract(client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession):
    test_user.role = UserRole.COMPANY
    await db.commit()

    worker_res = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "worker_sign@example.com",
            "password": "Password123!",
            "full_name": "Worker Signer",
            "role": "ENGINEER",
        },
    )
    worker_id = worker_res.json()["user"]["id"]
    worker_token = worker_res.json()["access_token"]
    worker_headers = {"Authorization": f"Bearer {worker_token}"}

    # Create contract
    res = await client.post(
        "/api/v1/contracts",
        json={
            "worker_id": worker_id,
            "title": "Contract To Sign",
            "scope_description": "Scope",
            "rate_amount": 5000.0,
        },
        headers=auth_headers,
    )
    contract_id = res.json()["id"]

    # Client signs contract
    client_sign_res = await client.post(f"/api/v1/contracts/{contract_id}/sign", headers=auth_headers)
    assert client_sign_res.status_code == 200
    assert client_sign_res.json()["client_signed_at"] is not None
    assert client_sign_res.json()["status"] == "SIGNED"

    # Worker signs contract -> status becomes ACTIVE
    worker_sign_res = await client.post(f"/api/v1/contracts/{contract_id}/sign", headers=worker_headers)
    assert worker_sign_res.status_code == 200
    assert worker_sign_res.json()["worker_signed_at"] is not None
    assert worker_sign_res.json()["status"] == "ACTIVE"


@pytest.mark.asyncio
async def test_list_my_contracts_query_count_is_not_n_plus_one(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    """Regression test for the N+1 previously in GET /contracts/me.

    Each _enrich_contract() call used to issue a refresh + 2 User gets + a
    milestone SELECT per contract, so listing N contracts cost ~4N queries.
    The fixed handler batch-fetches users and milestones, so the query count
    should stay flat as the number of contracts grows.
    """
    test_user.role = UserRole.COMPANY
    await db.commit()

    contract_count = 6
    for i in range(contract_count):
        worker_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"worker_nplus1_{i}@example.com",
                "password": "Password123!",
                "full_name": f"Worker {i}",
                "role": "ENGINEER",
            },
        )
        worker_id = worker_res.json()["user"]["id"]
        create_res = await client.post(
            "/api/v1/contracts",
            json={
                "worker_id": worker_id,
                "title": f"Contract {i}",
                "scope_description": "Scope",
                "rate_amount": 1000.0,
                "milestones": [
                    {"title": "M1", "amount": 500.0},
                    {"title": "M2", "amount": 500.0},
                ],
            },
            headers=auth_headers,
        )
        assert create_res.status_code == 201

    queries: list[str] = []

    def _count_query(conn, cursor, statement, parameters, context, executemany):
        queries.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", _count_query)
    try:
        res = await client.get("/api/v1/contracts/me", headers=auth_headers)
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", _count_query)

    assert res.status_code == 200
    assert len(res.json()) == contract_count
    # Fixed handler: 1 query for contracts + 1 for users + 1 for milestones
    # (plus a small, fixed overhead for auth/session lookups), regardless of
    # contract_count. A regression back to per-row queries would scale with
    # contract_count (~4 queries per contract).
    assert len(queries) <= 8, (
        f"expected a small, constant number of queries, got {len(queries)} for "
        f"{contract_count} contracts -- looks like an N+1 regression"
    )


@pytest.mark.asyncio
async def test_milestones_keep_the_agreed_order_and_the_copy_reads_well(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    test_user.role = UserRole.COMPANY
    await db.commit()
    worker = (
        await client.post(
            "/api/v1/auth/register",
            json={"email": "order@example.com", "password": "Password123!", "full_name": "Order Worker", "role": "ENGINEER"},
        )
    ).json()
    worker_headers = {"Authorization": f"Bearer {worker['access_token']}"}
    titles = [f"Step {n}" for n in range(1, 9)]
    contract = (
        await client.post(
            "/api/v1/contracts",
            json={
                "worker_id": worker["user"]["id"], "title": "Audit", "scope_description": "Eight steps.",
                "rate_type": "FIXED", "rate_amount": 800, "milestones": [{"title": t, "amount": 100} for t in titles],
            },
            headers=auth_headers,
        )
    ).json()
    # All eight share one creation time, so only the stored position can keep them in order.
    stored = (await db.scalars(select(ContractMilestone).where(ContractMilestone.title.in_(titles)))).all()
    assert sorted((m.position, m.title) for m in stored) == list(enumerate(titles))
    for headers in (auth_headers, worker_headers):
        assert (await client.post(f"/api/v1/contracts/{contract['id']}/sign", headers=headers)).status_code == 200
    listed = (await client.get("/api/v1/contracts/me", headers=auth_headers)).json()
    assert [m["title"] for m in listed[0]["milestones"]] == titles

    notes = (await client.get("/api/v1/notifications", headers=worker_headers)).json()
    rows = notes if isinstance(notes, list) else notes["items"]
    assert any(n["title"] == "New contract offer" and "“Audit”" in n["body"] for n in rows)


@pytest.mark.asyncio
async def test_the_client_hears_once_when_the_professional_signs_first(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    joined = await client.post(
        "/api/v1/auth/register",
        json={"email": "first_signer@example.com", "password": "Password123!", "full_name": "First Signer", "role": "ENGINEER"},
    )
    worker_headers = {"Authorization": f"Bearer {joined.json()['access_token']}"}
    made = await client.post(
        "/api/v1/contracts",
        json={"worker_id": joined.json()["user"]["id"], "title": "Site", "scope_description": "Build", "rate_amount": 100},
        headers=auth_headers,
    )
    for _ in range(2):
        await client.post(f"/api/v1/contracts/{made.json()['id']}/sign", headers=worker_headers)
    titles = (await db.scalars(select(Notification.title).where(Notification.user_id == test_user.id))).all()
    assert titles.count("Your signature is needed") == 1


@pytest.mark.asyncio
async def test_parties_review_each_other_on_a_finished_contract(
    client: AsyncClient, test_user: User, auth_headers: dict[str, str], db: AsyncSession
):
    test_user.role = UserRole.COMPANY
    await db.commit()
    worker = await client.post(
        "/api/v1/auth/register",
        json={"email": "worker_review@example.com", "password": "Password123!", "full_name": "Rae Worker", "role": "ENGINEER"},
    )
    worker_id = worker.json()["user"]["id"]
    worker_headers = {"Authorization": f"Bearer {worker.json()['access_token']}"}
    made = await client.post(
        "/api/v1/contracts",
        headers=auth_headers,
        json={"worker_id": worker_id, "title": "Landing page", "scope_description": "Design and build",
              "rate_type": "FIXED", "rate_amount": 900, "currency": "USD",
              "milestones": [{"title": "Build", "amount": 900}]},
    )
    contract_id = made.json()["id"]
    milestone_id = made.json()["milestones"][0]["id"]

    # Not before the work is finished.
    early = await client.post(f"/api/v1/contracts/{contract_id}/reviews", headers=auth_headers, json={"rating": 5, "comment": "Great"})
    assert early.status_code == 409

    for headers in (auth_headers, worker_headers):
        assert (await client.post(f"/api/v1/contracts/{contract_id}/sign", headers=headers)).status_code == 200
    for headers, state in ((worker_headers, "DELIVERED"), (auth_headers, "APPROVED")):
        moved = await client.patch(f"/api/v1/contracts/{contract_id}/milestones/{milestone_id}/status", headers=headers, json={"status": state})
        assert moved.status_code == 200, moved.text
    assert (await client.post(f"/api/v1/contracts/{contract_id}/complete", headers=auth_headers)).status_code == 200

    by_client = await client.post(f"/api/v1/contracts/{contract_id}/reviews", headers=auth_headers, json={"rating": 5, "comment": "On time"})
    assert by_client.status_code == 201, by_client.text
    assert (by_client.json()["reviewee_id"], by_client.json()["counts_toward_trust"]) == (worker_id, True)
    twice = await client.post(f"/api/v1/contracts/{contract_id}/reviews", headers=auth_headers, json={"rating": 1, "comment": "Again"})
    assert twice.status_code == 409
    by_worker = await client.post(f"/api/v1/contracts/{contract_id}/reviews", headers=worker_headers, json={"rating": 4, "comment": "Clear brief"})
    assert by_worker.status_code == 201
    assert by_worker.json()["reviewee_id"] == str(test_user.id)

    listed = (await client.get(f"/api/v1/contracts/{contract_id}/reviews", headers=worker_headers)).json()
    assert sorted(r["rating"] for r in listed) == [4, 5]
    # The review shows on the worker's reputation and counts toward their score.
    reputation = (await client.get(f"/api/v1/projects/reputation/{worker_id}", headers=auth_headers)).json()
    assert (reputation["average_rating"], reputation["rating_count"]) == (5, 1)
    assert "contract_id" not in reputation["reviews"][0]  # only the person reviewed sees where it came from
    own = (await client.get(f"/api/v1/projects/reputation/{worker_id}", headers=worker_headers)).json()
    assert own["reviews"][0]["contract_id"] == contract_id

    # Someone outside the contract can neither read nor write its reviews.
    outsider = await client.post(
        "/api/v1/auth/register",
        json={"email": "outsider_review@example.com", "password": "Password123!", "full_name": "Out", "role": "ENGINEER"},
    )
    out_headers = {"Authorization": f"Bearer {outsider.json()['access_token']}"}
    assert (await client.get(f"/api/v1/contracts/{contract_id}/reviews", headers=out_headers)).status_code == 404
    assert (await client.post(f"/api/v1/contracts/{contract_id}/reviews", headers=out_headers, json={"rating": 1, "comment": "x"})).status_code == 404
