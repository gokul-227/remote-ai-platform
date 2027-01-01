"""Staff lists carry names, totals and audited reasons, so staff never act on bare ids."""

import uuid
from datetime import UTC, datetime, timedelta

from auth_support import token_for
from sqlalchemy import select

from app.domains.admin.incident_models import Incident
from app.domains.admin.models import AuditEvent, ModerationReport
from app.domains.admin.staff import StaffRole
from app.domains.auth.models import User, UserRole
from app.domains.billing.models import Entitlement, Plan, Purchase, Subscription
from app.domains.companies.models import CompanyProfile
from app.domains.contracts.models import Contract
from app.domains.jobs.models import JobPost
from app.domains.social.models import Post
from app.domains.support.models import SupportMessage, SupportTicket
from app.domains.trust.models import UserVerification

API = "/api/v1"


async def account(client, db, email, name="Sample Member", role=UserRole.ENGINEER):
    user = User(email=email, full_name=name, role=role)
    db.add(user)
    await db.commit()
    return user, {"Authorization": f"Bearer {token_for(user)}"}


async def staff(client, db, email="admin@example.com", name="Sample Admin"):
    return await account(client, db, email, name, UserRole.ADMIN)


async def last_audit(db, action):
    return await db.scalar(
        select(AuditEvent)
        .where(AuditEvent.action == action)
        .order_by(AuditEvent.created_at.desc())
        .execution_options(populate_existing=True)
    )


def job(**fields):
    return JobPost(
        **{
            "title": "Data Analyst",
            "slug": uuid.uuid4().hex,
            "description": "Sample",
            "company_name": "Northwind",
            "source": "direct",
            **fields,
        }
    )


async def test_submitted_verification_can_be_found_and_decided(client, db):
    member, member_headers = await account(client, db, "member@example.com")
    admin, headers = await staff(client, db)
    created = await client.post(
        f"{API}/trust/verifications", json={"verification_type": "IDENTITY"}, headers=member_headers
    )
    waiting = await client.get(f"{API}/trust/verifications?status=WAITING", headers=headers)
    assert waiting.headers["x-total-count"] == "1"
    assert waiting.json()[0]["user_email"] == "member@example.com"
    assert waiting.json()[0]["status"] == "SELF_REPORTED"

    vid = created.json()["id"]
    done = await client.patch(
        f"{API}/trust/verifications/{vid}/review",
        json={"status": "VERIFIED", "verifier_notes": "Profile checked"},
        headers=headers,
    )
    assert done.status_code == 200
    assert (await last_audit(db, "trust.verification.verified")).payload["reason"] == (
        "Profile checked"
    )
    again = await client.get(f"{API}/trust/verifications?status=WAITING", headers=headers)
    assert again.json() == []
    everything = (await client.get(f"{API}/trust/verifications?status=ALL", headers=headers)).json()
    assert everything[0]["reviewed_by_name"] == "Sample Admin"


async def test_waiting_verifications_are_listed_before_past_outcomes(client, db):
    member, _ = await account(client, db, "member@example.com")
    _, headers = await staff(client, db)
    old = datetime.now(UTC) - timedelta(days=9)
    db.add_all(
        [
            UserVerification(
                user_id=member.id, verification_type="GITHUB", status="VERIFIED", created_at=old
            ),
            UserVerification(user_id=member.id, verification_type="IDENTITY", status="PENDING"),
        ]
    )
    await db.commit()
    rows = (await client.get(f"{API}/trust/verifications?status=ALL", headers=headers)).json()
    assert [r["status"] for r in rows] == ["PENDING", "VERIFIED"]


async def test_moderation_queue_names_the_item_and_audits_the_decision(client, db):
    reporter, _ = await account(client, db, "reporter@example.com", "Robin Reporter")
    target, target_headers = await account(client, db, "target@example.com", "Terry Target")
    admin, headers = await staff(client, db)
    post = Post(author_id=target.id, content="word " * 60)
    listing = job()
    db.add_all([post, listing])
    await db.flush()
    for kind, tid in (("USER", target.id), ("POST", post.id), ("JOB", listing.id)):
        db.add(
            ModerationReport(
                reporter_id=reporter.id, target_type=kind, target_id=str(tid), reason="Sample reason"
            )
        )
    db.add(
        ModerationReport(
            reporter_id=reporter.id, target_type="POST", target_id=str(uuid.uuid4()), reason="Gone"
        )
    )
    await db.commit()
    rows = (await client.get(f"{API}/moderation/reports", headers=headers)).json()
    by = {(r["target_type"], r["reason"]): r for r in rows}
    assert by["USER", "Sample reason"]["target_label"] == "Terry Target"
    assert by["JOB", "Sample reason"]["target_label"] == "Data Analyst"
    assert len(by["POST", "Sample reason"]["target_label"]) == 140
    assert by["POST", "Gone"]["target_label"] is None
    assert by["USER", "Sample reason"]["reporter_email"] == "reporter@example.com"

    res = await client.patch(
        f"{API}/moderation/reports/{by['USER', 'Sample reason']['id']}",
        json={"status": "RESOLVED", "decision": "SUSPEND_USER", "note": "Repeated spam"},
        headers=headers,
    )
    assert res.status_code == 200
    event = await last_audit(db, "admin.moderation.decision")
    assert event.payload["reason"] == "Repeated spam"
    assert event.resource_type == "user"
    assert event.resource_id == str(target.id)
    await db.refresh(target)
    assert target.is_active is False
    assert target.sessions_revoked_at is not None
    rows = (await client.get(f"{API}/moderation/reports", headers=headers)).json()
    assert {r["reviewed_by_name"] for r in rows} == {None, "Sample Admin"}


async def test_staff_cannot_suspend_themselves_through_a_report(client, db):
    reporter, _ = await account(client, db, "reporter@example.com")
    admin, headers = await staff(client, db)
    report = ModerationReport(
        reporter_id=reporter.id, target_type="USER", target_id=str(admin.id), reason="Sample reason"
    )
    db.add(report)
    await db.commit()
    res = await client.patch(
        f"{API}/moderation/reports/{report.id}",
        json={"status": "RESOLVED", "decision": "SUSPEND_USER", "note": "Sample"},
        headers=headers,
    )
    assert res.status_code == 400


async def test_audit_log_search_total_and_names(client, db):
    member, _ = await account(client, db, "member@example.com", "Mika Member")
    admin, headers = await staff(client, db)
    res = await client.patch(
        f"{API}/admin/users/{member.id}/status",
        json={"is_active": False, "reason": "Sample"},
        headers=headers,
    )
    assert res.status_code == 200
    for needle in ("admin user status", "user.status", "admin@example.com", str(member.id)):
        found = await client.get(
            f"{API}/admin/audit-events",
            params={"q": needle, "action": "admin.user.status"},
            headers=headers,
        )
        assert found.headers["x-total-count"] == "1", needle
    row = found.json()[0]
    assert (row["actor_name"], row["resource_label"]) == ("Sample Admin", "Mika Member")
    none = await client.get(f"{API}/admin/audit-events", params={"q": "100%"}, headers=headers)
    assert none.json() == []


async def test_job_moderation_records_the_reason(client, db):
    _, headers = await staff(client, db)
    a, b = job(title="100% remote"), job(title="Designer")
    db.add_all([a, b])
    await db.commit()
    found = await client.get(f"{API}/admin/jobs", params={"q": "100%"}, headers=headers)
    assert found.headers["x-total-count"] == "1"
    assert len(found.json()) == 1
    await client.patch(
        f"{API}/admin/jobs/{a.id}/status",
        json={"is_active": False, "reason": "Asks for payment"},
        headers=headers,
    )
    assert (await last_audit(db, "admin.job.status")).payload["reason"] == "Asks for payment"
    gone = await client.delete(
        f"{API}/admin/jobs/{b.id}", params={"reason": "Test listing"}, headers=headers
    )
    assert gone.status_code == 204
    assert (await last_audit(db, "admin.job.delete")).payload["reason"] == "Test listing"


async def test_company_directory_and_user_overview(client, db):
    owner, owner_headers = await account(client, db, "owner@example.com", "Olu Owner")
    other, _ = await account(client, db, "other@example.com")
    _, headers = await staff(client, db)
    company = CompanyProfile(user_id=owner.id, name="Northwind Labs", industry="Software")
    db.add_all([company, CompanyProfile(user_id=other.id, name="Fjord", is_verified=True)])
    await db.flush()
    db.add(job(company_id=company.id, company_name="Northwind Labs"))
    db.add(job(company_id=company.id, company_name="Northwind Labs", is_active=False))
    db.add(
        Contract(
            client_id=owner.id,
            worker_id=other.id,
            title="Sample",
            scope_description="Sample",
            rate_amount=10,
        )
    )
    await db.commit()
    res = await client.get(f"{API}/admin/companies", params={"q": "owner@"}, headers=headers)
    assert res.headers["x-total-count"] == "1"
    row = res.json()[0]
    assert (row["owner_name"], row["live_jobs"], row["projects"]) == ("Olu Owner", 1, 0)
    verified = await client.get(f"{API}/admin/companies?verified=true", headers=headers)
    assert [c["name"] for c in verified.json()] == ["Fjord"]

    view = (await client.get(f"{API}/admin/users/{owner.id}/overview", headers=headers)).json()
    assert view["company_name"] == "Northwind Labs"
    assert view["contracts"] == 1
    assert view["tickets"] == 0
    missing = await client.get(f"{API}/admin/users/{uuid.uuid4()}/overview", headers=headers)
    assert missing.status_code == 404
    for path in ("companies", f"users/{owner.id}/overview", "staff-directory", "trends"):
        assert (await client.get(f"{API}/admin/{path}", headers=owner_headers)).status_code == 403


async def test_tickets_and_incidents_show_names(client, db):
    member, _ = await account(client, db, "member@example.com", "Mika Member")
    admin, headers = await staff(client, db)
    ticket = SupportTicket(
        requester_id=member.id,
        assignee_id=admin.id,
        subject="Sample",
        category="BUG",
        sla_due_at=datetime.now(UTC),
    )
    incident = Incident(
        title="Sample",
        description="Sample",
        service="imports",
        severity="SEV3",
        status="OPEN",
        version=1,
        assignee_id=admin.id,
    )
    db.add_all([ticket, incident])
    await db.flush()
    db.add(SupportMessage(ticket_id=ticket.id, author_id=member.id, body="Hello"))
    await db.commit()
    row = (await client.get(f"{API}/admin/support/tickets", headers=headers)).json()[0]
    assert (row["requester_name"], row["assignee_name"]) == ("Mika Member", "Sample Admin")
    detail = await client.get(f"{API}/admin/support/tickets/{ticket.id}", headers=headers)
    assert detail.json()["messages"][0]["author_name"] == "Mika Member"
    listed = await client.get(f"{API}/admin/incidents", headers=headers)
    assert listed.headers["x-total-count"] == "1"
    assert listed.json()[0]["assignee_name"] == "Sample Admin"
    people = (await client.get(f"{API}/admin/staff-directory", headers=headers)).json()
    assert [p["email"] for p in people] == ["admin@example.com"]


async def test_billing_lists_name_the_member_and_revenue_is_net_of_refunds(client, db):
    member, _ = await account(client, db, "member@example.com", "Mika Member")
    _, headers = await staff(client, db)
    plan = Plan(name="Pro", slug="sample_pro", price_cents=900, mode="subscription")
    db.add(plan)
    await db.flush()
    now = datetime.now(UTC)
    db.add_all(
        [
            Purchase(
                user_id=member.id,
                plan_id=plan.id,
                plan_slug=plan.slug,
                mode="payment",
                status="partially_refunded",
                amount_total=900,
                amount_refunded=400,
                currency="eur",
                stripe_checkout_session_id="cs_sample",
                paid_at=now,
            ),
            Subscription(user_id=member.id, plan_id=plan.id, status="active"),
            Entitlement(
                user_id=member.id, key="verified_badge", quantity=1, source="staff", source_ref="x"
            ),
        ]
    )
    await db.commit()
    for path in ("purchases", "subscriptions", "entitlements"):
        row = (await client.get(f"{API}/admin/billing/{path}", headers=headers)).json()[0]
        assert row["user_name"] == "Mika Member", path
    subs = (await client.get(f"{API}/admin/billing/subscriptions", headers=headers)).json()
    assert subs[0]["plan_name"] == "Pro"
    for needle, count in (("mika", 1), ("verified badge", 1), ("nobody", 0)):
        res = await client.get(
            f"{API}/admin/billing/entitlements", params={"q": needle}, headers=headers
        )
        assert len(res.json()) == count, needle
    kpis = (await client.get(f"{API}/admin/kpis", headers=headers)).json()
    revenue = (await client.get(f"{API}/admin/billing/revenue", headers=headers)).json()
    assert kpis["revenue_30d_cents"] == revenue["one_off_revenue_cents_30d"] == 500


async def test_trends_count_each_day_and_ai_usage_shows_its_limits(client, db):
    _, headers = await staff(client, db)
    db.add(job(created_at=datetime.now(UTC)))
    db.add(job(created_at=datetime.now(UTC) - timedelta(days=40)))
    await db.commit()
    days = (await client.get(f"{API}/admin/trends?days=14", headers=headers)).json()
    assert len(days) == 14
    assert days[-1]["day"] == datetime.now(UTC).strftime("%Y-%m-%d")
    assert days[-1]["jobs"] == 1
    assert sum(d["jobs"] for d in days) == 1
    assert days[-1]["signups"] == 1
    ai = (await client.get(f"{API}/admin/ai-usage", headers=headers)).json()
    assert ai["global_daily_tokens"] > 0
    assert ai["failed_calls"] == 0


async def test_permissions_list_the_areas_a_role_may_open(client, db):
    admin, headers = await staff(client, db)
    full = (await client.get(f"{API}/admin/me/permissions", headers=headers)).json()
    assert {"billing", "staff-roles", "users"} <= set(full["read_areas"])
    db.add(StaffRole(user_id=admin.id, role="support"))
    await db.commit()
    areas = set((await client.get(f"{API}/admin/me/permissions", headers=headers)).json()["read_areas"])
    assert {"support", "users", "companies", "staff-directory"} <= areas
    assert not areas & {"billing", "staff-roles", "moderation", "background", "audit-events"}


async def test_staff_company_proofs(client, db, test_user, auth_headers):
    url = f"{API}/trust/company-proofs"
    company = CompanyProfile(user_id=test_user.id, name="Sample", website="https://sample.example",
                             verified_domain="sample.example", domain_method="file",
                             domain_verified_at=datetime.now(UTC))
    db.add(company)
    await db.commit()
    assert (await client.get(url, headers=auth_headers)).status_code == 403
    target = f"{url}/{company.id}"
    assert (await client.request("DELETE", target, json={"reason": "Owner request"}, headers=auth_headers)).status_code == 403
    _, headers = await staff(client, db)
    assert (await client.get(url, headers=headers)).json()[0]["method"] == "file"
    assert (await client.request("DELETE", target, json={"reason": "Owner request"}, headers=headers)).status_code == 204
    assert (await client.get(url, headers=headers)).json() == []
    assert await last_audit(db, "company.domain.revoked")
