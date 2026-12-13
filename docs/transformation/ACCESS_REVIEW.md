# Object-level access review (Phase 4)

Started 2026-12-13. Question: can a signed-in member read or change another member's object by
supplying its id? This document records the method, what was read and the result. The repository is
public: a problem found here is fixed and deployed before it is described (D-16).

## Method

1. `tools/transformation/access_scan.py` lists every route under `apps/api/app/domains/*` whose path
   takes an id (273 routes on 2026-12-13), and the checks each one calls: `require_*`, ownership
   helpers, comparisons of an owner column with the caller, and any private helper handed the caller
   (marked `?`, to be read).
2. Every route with no recognised check (59) was read by hand. So were the helpers the other routes
   rely on, domain by domain, starting with the domains that hold private data.
3. For nested objects (a share of a file, a milestone of a contract, a sprint of a task), the review
   checks that the child is tied to the parent the caller was authorised for, not only that the
   caller may see some parent.

## Result (2026-12-13)

No route was found that lets a member reach another member's private object.

| Area | How access is decided | Read |
|---|---|---|
| Files | `_node(db, id, user, role)` resolves the caller's role (owner, share, project, link); shares, versions, comments and reviews are matched to that node. | All routes |
| Documents | `_doc` / `_role`: owner, share, share link, project member or contract party; rank checked per action. | All routes |
| Projects (incl. planning) | `require_project_access` / `require_project_owner`; sprints, dependencies, assignees, releases and sub-items must belong to the same project. | All routes |
| Contracts | Caller must be the client or the worker; client-only actions say so; milestones must belong to the contract. | All routes |
| Network and messages | Connections: sender or receiver, only the receiver responds; conversations: participant, blocks respected; invites: inviter. | All routes |
| Organisations | `_require(company, user, roles)`; invitations only for the invited user; members matched to the company. | All routes |
| Events | Organizer for changes; `_can_see` for reads and RSVPs. | All routes |
| Billing | Jobs, testimonials and campaigns checked against the caller's organisation or account; staff routes need ADMIN. | All routes |
| Staff console | `require_role(ADMIN)` also enforces staff scopes by area (`enforce_staff_scope`); only `super_admin` changes staff roles. | All staff routes |
| Public reads | Post images, profile covers and photos, company pages and branding, employer pages, job availability, trust reviews and verifications: only public or active data; full verification detail only to the person or staff. | All routes |

## AI assistant (2026-12-13)

- Tools (`apps/api/app/domains/assistant/tools.py`) call the same endpoint functions with the
  signed-in member (`current_user=user`), so every check above applies to the assistant too.
- READ and DRAFT tools run at once; every WRITE becomes a pending action the member confirms. A
  confirmation belongs to its member (404 for anyone else), is single use (atomic PENDING → EXECUTING
  update under a row lock) and expires (`CONFIRM_TTL`).
- Writes that reach other people are marked CONSEQUENTIAL; unknown writes default to consequential.
- Deleting data, changing roles or sharing, contract signature/termination, payments, invitations and
  staff operations have no tool, and invented tool names with those verbs are refused.

## Notes and follow-ups

- Featuring, urgent and social boost of a job are owner-only (`_check_subject` compares the job with
  the organisation the caller owns). Recruiters in the team cannot use them. This is a product gap,
  not an access problem; it is left as it is until plans with seats are sold.
- Remaining Phase 4 work: privacy review of the data export and account deletion (`auth/export.py`, `auth/retention.py`).
- Re-run the scan after adding routes: a new route with an empty "checks" column must be read before
  it ships.
