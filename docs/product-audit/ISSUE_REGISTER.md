# Issue register (initial, Phase 0)

Severity: S1 critical · S2 high · S3 medium · S4 low. Phase 1 will verify each with a live/local reproduction.

| ID | Sev | Area | Issue | Evidence | Proposed action | Needs approval |
|---|---|---|---|---|---|---|
| ISS-01 | S2 | Calls | WebRTC calls use free STUN only, no TURN: calls fail behind symmetric NAT / corporate networks | `apps/api/app/domains/meetings/router.py:728` (Google STUN only), `rap_collab.tsx:2428` | Offer Jitsi fallback prominently; evaluate free TURN | Infra |
| ISS-02 | S2 | Auth | Dual auth providers (Supabase + WorkOS) during migration; Google OAuth client was deleted | `auth/supabase_auth.py`, `workos_router.py` | Out of redesign scope; track owner action | Yes (auth) |
| ISS-03 | S3 | UX | Native `confirm()/alert()` in 11 places | grep `apps/web/src/figma` | Replace with accessible modal | No |
| ISS-04 | S3 | A11y | 362 buttons, many without explicit `type`; 5 `<img>` without `alt` | grep | Fix during page redesign; axe in E2E | No |
| ISS-05 | S3 | UX | Reviews & Deliverables are tabs of another page with the same heading → disorienting | feature-audit.md | Own headings in Work redesign | No |
| ISS-06 | S3 | UX | Members without org see 404-backed empty states across hiring screens, with network errors in console | feature-audit.md | Gate hiring nav behind clear "set up organisation" CTA | No |
| ISS-07 | S3 | Visual | Inconsistent colours/spacing (1,003 raw slate classes, 5 breakpoints) | EXISTING_DESIGN_SYSTEM.md | Phase 3 tokens | No |
| ISS-08 | S3 | Perf | Large lazy chunks (single module per area of 2–3k lines) | TD-01 | Split per screen | No |
| ISS-09 | S4 | Admin | Hostname in plan (`remoteauplatform`) differs from repo (`remoteaiplatform`) | `apps/admin` deploy docs | Confirm with owner | Owner |
| ISS-10 | S4 | Search | Global search is a single endpoint; no people/groups/docs facets verified | search domain (1 route) | Phase 6 improvement | No |
| ISS-11 | S4 | Tooling | `npm run lint` in apps/web lints untracked `.open-next/` and `.wrangler/` build output → 1,354 false errors locally | BASELINE.md | Add both to ESLint ignores | No |

Security quick scan (no findings needing immediate action): `.env` is gitignored and untracked; CORS from
settings; request query secrets scrubbed before Sentry; rate limiting present in `main.py` and several
routers; `dangerouslySetInnerHTML` used only for JSON-LD (escaped `<`) and the theme boot script. A full
Phase 1 security audit (authz per endpoint, IDOR, upload validation, SSRF in browser/news fetchers) is pending.
