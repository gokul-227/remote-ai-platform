# Deploy

Production deploys from the `prod` branch only. There is no dev environment; `dev` is a CI-only branch.

## Automatic path

1. Push to `prod` → CI (`ci.yml`) passes → `.github/workflows/deploy-vm.yml` runs.
2. **Build:** web, admin, api and caddy images per architecture on native runners
   (`ubuntu-24.04`, `ubuntu-24.04-arm`), merged into multi-arch manifests tagged `<sha>` and `prod` in GHCR.
3. **Deploy job** (GitHub environment `production`): copies `docker-compose.prod.yml`, `Caddyfile`,
   `deploy.sh` and the postgres config to `/opt/rap/repo/infra/docker/` and the backup scripts to
   `/opt/rap/repo/ops/backup/` on the VM, logs the VM in to GHCR
   with the job token (logged out afterwards) and runs `infra/docker/deploy.sh <sha>`.
4. `deploy-notify.yml` posts start / success / failure to Slack `#deploys`.

A manual `workflow_dispatch` builds any branch but deploys only the tip of `prod` with `deploy` ticked.

## What `deploy.sh` does

1. Saves current image tags to `/opt/rap/state/previous.env`.
2. Rewrites `RAP_IMAGE`, `WEB_IMAGE`, `ADMIN_IMAGE` in `/opt/rap/.env` to `<sha>`; `compose pull`.
3. **Backup before migrating:** `sudo -n /opt/rap/repo/ops/backup/vm/pre-migrate.sh <sha>` takes an
   encrypted database dump (same passphrase and encryption as the nightly backup, database only) and copies
   it to Object Storage under `pre-migrate/` (newest 10 kept). The log shows `pre-migrate backup id:
   pre-migrate/remote-ai-platform-<UTC time>.tar.enc sha256 <checksum>`. If the backup fails, nothing is
   migrated and the deploy rolls back. `PRE_MIGRATE_BACKUP=skip` in `/opt/rap/.env` skips it (emergency
   only; the log prints a warning). Restore one with [backups-restore](backups-restore.md).
4. `compose run --rm --no-deps api alembic upgrade head` (forward only).
5. Reloads Caddy (only when `EDGE_ENABLED=true`), then replaces the API and after it the web server.
   For each one, a spare container of the new image (`rap-spare-api`, `rap-spare-web`) answers under the
   same network name while compose recreates the real one. Caddy holds a request for up to 20 s when a
   connection fails. Worker, scheduler and admin follow. Postgres and Redis are never recreated.
6. **Health gate** (up to ~150 s): `127.0.0.1:3000/api/version` reports `<sha>`, `/` and `/robots.txt`
   return 200, the admin console answers on `127.0.0.1:3002`, API `/health/ready` returns 200.
7. Gate failure → automatic [rollback](rollback.md) to the previous tags; the job fails.


Set RAP_REGISTRY to the approved image prefix in the private deployment environment and on the manual build host. It must match the prefix produced by CI. Verify this before deploying or rolling back.

## GitHub settings used

Require production environment approval and independently verify the host key before configuring VM_SSH_KNOWN_HOSTS. Deployment fails closed without it.

Secret `VM_SSH_KEY`; variables `VM_HOST`, `VM_SSH_KNOWN_HOSTS`, required `VM_SSH_USER`, `VM_EDGE_LIVE`
(enables the through-Cloudflare smoke test), `SLACK_CHANNEL_DEPLOYS`; secret `SLACK_BOT_TOKEN`.

## Changing configuration without a release

1. Change the value in Infisical (prod `INFISICAL_APP_PATH` or `INFISICAL_VM_PATH`).
2. From a workstation logged in to Infisical: `ops/vm/render-env.sh` (re-renders `/opt/rap/.env`,
   keeps the VM's own `POSTGRES_PASSWORD` and image tags; values are never printed).
3. On the VM: `cd /opt/rap/repo/infra/docker && docker compose --env-file /opt/rap/.env -f docker-compose.prod.yml up -d --no-deps api worker scheduler`.

Build-time settings (`NEXT_PUBLIC_*`, e.g. `NEXT_PUBLIC_AUTH_PROVIDER`) need a new image: re-run the deploy.

## Rules

- Migrations must stay backward compatible with the previous release (rollback does not downgrade).
- Never run a bare `docker compose up -d` on the VM: always `--no-deps` with named services, so postgres
  is not recreated.
- Verify a release with `/api/version` and `/health/version`, not by the workflow colour alone.

## Manual deploy (no GitHub Actions)

When GitHub Actions cannot run (for example, the monthly minutes are used up), deploy from a
workstation with Docker, `gh` and the Infisical CLI. The VM is `aarch64`, so build on an arm64 machine
(or with buildx emulation):

```bash
git checkout prod && git pull
VM_HOST=<vm address> INFISICAL_PROJECT_ID=<project id> ops/deploy/manual-deploy.sh
```

It builds the web, admin and api images for `linux/arm64` with the same public build arguments as
`deploy-vm.yml` (GitHub repo variables and the browser error DSN from Infisical), streams them to the VM
with `docker save | docker load`, copies the compose/deploy files and runs
`infra/docker/deploy.sh <sha>` with `SKIP_PULL=1`. The health gate and automatic rollback are the same
as in CI. Run the backend, web and admin test suites locally first: nothing gates a manual deploy.
