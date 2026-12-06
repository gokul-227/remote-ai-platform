# Architecture map

```
Browser ──► Cloudflare (DNS/proxy) ──► Oracle VM (docker-compose.prod.yml)
   │                                        ├─ web   (Next.js 16 / React 19: SSR public pages + client app in src/figma)
   │                                        ├─ api   (FastAPI, async SQLAlchemy 2) ──► PostgreSQL 17
   │                                        ├─ worker / beat (Celery; Redis broker; runs recorded in PG `tasks`)
   │                                        └─ admin (static export)
   └─ Auth: Supabase Auth → WorkOS AuthKit (JWKS verify in auth/supabase_auth.py; app roles in `users`)
External: LiteLLM free-tier chain (AI), Brevo (email), Oracle Object Storage (files, backups),
Stripe (billing), GitHub OAuth, Google contacts, Slack (alerts), Jitsi/STUN (calls), job boards (imports).
```

| Layer | Evidence |
|---|---|
| Frontend shell + routing | `apps/web/src/figma/App.tsx`, `rap_shell.tsx`, `live.ts` (`goRoute`, `AUTH_ROUTES`) |
| Data fetching | `useApi` hook (`apps/web/src/figma/useApi*`), `@/lib/auth` |
| Styling | `index.css` (5.9k lines, `v2-*`/`rap-*` classes) + Tailwind utilities + `brand-tokens.css` |
| API composition | `apps/api/app/main.py` (55 `include_router`, CORS, Sentry query scrubbing, rate limiting) |
| Domains | `BACKEND_DOMAIN_MAP.md` |
| Migrations | `apps/api/alembic/versions` 001–093 |
| Workers | `apps/api/app/worker/*` |
| Deploy | `.github/workflows/deploy-vm.yml`, `ops/deploy/manual-deploy.sh`, `ops/vm/render-env.sh` (Infisical) |
| Generated docs | `docs/architecture`, `docs/api` via `make docs-sync` (never hand-edit) |
