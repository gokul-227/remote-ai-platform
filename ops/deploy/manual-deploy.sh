#!/usr/bin/env bash
# Manual production deploy without GitHub Actions (used while Actions minutes are
# exhausted). Builds the web, admin and api images locally for linux/arm64 (the VM is aarch64),
# streams them to the VM with `docker save | docker load`, copies the compose/
# deploy files, and runs infra/docker/deploy.sh with SKIP_PULL=1 so the health
# gate and automatic rollback behave exactly as in CI.
#
#   VM_HOST=<vm ip> ops/deploy/manual-deploy.sh            # deploy HEAD (must be pushed to origin/prod)
#
# Public build values come from GitHub repo variables; the browser error DSN from
# Infisical (INFISICAL_PROJECT_ID). Nothing secret is printed.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
: "${VM_HOST:?set VM_HOST}"; : "${INFISICAL_PROJECT_ID:?set INFISICAL_PROJECT_ID}"
KEY="${VM_SSH_KEY_FILE:?set VM_SSH_KEY_FILE}"; TARGET="${VM_USER:?set VM_USER}@$VM_HOST"
REGISTRY=${RAP_REGISTRY:?set RAP_REGISTRY to the production image prefix}
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "working tree has uncommitted changes" >&2; exit 1; }
SHA=$(git rev-parse HEAD)
[ "${ALLOW_UNPUSHED:-0}" = "1" ] || [ "$(git rev-parse origin/prod)" = "$SHA" ] \
  || { echo "HEAD $SHA is not origin/prod; push first" >&2; exit 1; }
# Actions is disabled (D-03), so the local release gate is the only test barrier.
[ "${SKIP_RELEASE_GATE:-0}" = "1" ] || [ -f ".release-gate/$SHA.pass" ] \
  || { echo "no passing release gate for $SHA: run ops/deploy/release-gate.sh" >&2; exit 1; }
BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)
var() { gh variable get "$1" 2>/dev/null || true; }
AUTH_PROVIDER=$(var AUTH_PROVIDER); SITE=$(var PROD_FRONTEND_URL); API=$(var PROD_API_BASE_URL)
secret() { infisical secrets get "$1" --projectId "$INFISICAL_PROJECT_ID" --env prod --path "${INFISICAL_AUTOMATION_PATH:?}" --plain --silent 2>/dev/null || true; }
# sentry.io first (decision 2026-12-06); GlitchTip stays the fallback during the switch-over.
DSN="${WEB_SENTRY_DSN:-$(secret SENTRY_DSN_WEB)}"
ADMIN_DSN="${ADMIN_SENTRY_DSN:-$(secret SENTRY_DSN_ADMIN)}"
SENTRY_RE='^https://[0-9a-f]{32}@o[0-9]+\.ingest(\.[a-z]{2})?\.sentry\.io/[0-9]+$'
[[ "$ADMIN_DSN" =~ $SENTRY_RE ]] || ADMIN_DSN=""
[[ "$DSN" =~ $SENTRY_RE ]] || DSN="$(secret GLITCHTIP_DSN_WEB)"
# A logged-out infisical CLI prints its login prompt on stdout, which once got baked into the
# bundle as the DSN. Accept only a real browser DSN; otherwise read the web project's public
# key from GlitchTip on the VM (the source of truth); otherwise build without error reporting.
DSN_RE='^https://[0-9a-f]{32}@errors\.remoteaiplatform\.com/[0-9]+$'
if [[ "$DSN" =~ $SENTRY_RE ]]; then DSN_RE="$SENTRY_RE"; fi
if ! [[ "$DSN" =~ $DSN_RE ]]; then
  GT_KEY=$(ssh -i "$KEY" -o ConnectTimeout=15 "$TARGET" \
    "sudo docker exec rap-ops-glitchtip-postgres-1 psql -U glitchtip -d glitchtip -At -c \"select replace(k.public_key::text,'-','') from projects_projectkey k join projects_project p on p.id=k.project_id where p.slug='web' order by k.id limit 1\"" 2>/dev/null || true)
  GT_ID=$(ssh -i "$KEY" -o ConnectTimeout=15 "$TARGET" \
    "sudo docker exec rap-ops-glitchtip-postgres-1 psql -U glitchtip -d glitchtip -At -c \"select id from projects_project where slug='web'\"" 2>/dev/null || true)
  DSN="https://$GT_KEY@errors.remoteaiplatform.com/$GT_ID"
  [[ "$DSN" =~ $DSN_RE ]] || { echo "warning: no valid browser DSN; building without error reporting" >&2; DSN=""; }
fi
args=(--platform linux/arm64
  --build-arg "GIT_SHA=$SHA" --build-arg NEXT_PUBLIC_DEPLOY_ENV=production
  --build-arg "NEXT_PUBLIC_AUTH_PROVIDER=${AUTH_PROVIDER:-workos}"
  --build-arg "NEXT_PUBLIC_SITE_URL=$SITE" --build-arg "NEXT_PUBLIC_API_URL=$API"
  --build-arg "NEXT_PUBLIC_SENTRY_DSN=$DSN" --build-arg "NEXT_PUBLIC_BUILD_SHA=$SHA"
  --build-arg "NEXT_PUBLIC_BUILD_TIME=$BUILD_TIME" --build-arg "NEXT_PUBLIC_DEPLOYMENT_ID=manual-$BUILD_TIME")
build() { # name context dockerfile target
  local build_args=("${args[@]}" -f "$3" -t "$REGISTRY-$1:$SHA")
  if [ -n "$4" ]; then build_args+=(--target "$4"); fi
  echo "== building $1"
  docker build "${build_args[@]}" "$2"
}
build web . apps/web/Dockerfile runner
# The staff console reports to its own Sentry project (empty = no reporting).
args+=(--build-arg "NEXT_PUBLIC_SENTRY_DSN=$ADMIN_DSN")
build admin . apps/admin/Dockerfile ""
build api apps/api apps/api/Dockerfile production
echo "== shipping images to the VM"
docker save "$REGISTRY-web:$SHA" "$REGISTRY-admin:$SHA" "$REGISTRY-api:$SHA" \
  | gzip -1 | ssh -i "$KEY" "$TARGET" 'gunzip | docker load' | tail -4
ssh -i "$KEY" "$TARGET" 'mkdir -p /opt/rap/repo/infra/docker/postgres /opt/rap/repo/ops/backup/vm'
scp -q -i "$KEY" infra/docker/docker-compose.prod.yml infra/docker/Caddyfile infra/docker/deploy.sh "$TARGET:/opt/rap/repo/infra/docker/"
scp -q -i "$KEY" infra/docker/postgres/postgresql.conf infra/docker/postgres/01-extensions.sql "$TARGET:/opt/rap/repo/infra/docker/postgres/"
# deploy.sh takes an encrypted database backup with these before migrating (RAP-F-007).
scp -q -i "$KEY" ops/backup/backup.sh ops/backup/dumpcounts.py ops/backup/objects.py ops/backup/report.py ops/backup/restore.sh "$TARGET:/opt/rap/repo/ops/backup/"
scp -q -i "$KEY" ops/backup/vm/pre-migrate.sh ops/backup/vm/offsite.py ops/backup/vm/rap-backup.sh "$TARGET:/opt/rap/repo/ops/backup/vm/"
echo "== deploying $SHA"
# Run detached on the VM: a dropped SSH session must never stop deploy.sh halfway
# (that once left the app containers created but not started). Then follow its log.
ssh -i "$KEY" "$TARGET" "cd /opt/rap/repo/infra/docker && rm -f /tmp/rap-deploy.rc && \
  setsid nohup bash -c 'SKIP_PULL=1 bash deploy.sh $SHA > /tmp/rap-deploy.log 2>&1; echo \$? > /tmp/rap-deploy.rc' >/dev/null 2>&1 < /dev/null &"
ssh -o ServerAliveInterval=15 -i "$KEY" "$TARGET" \
  'until [ -f /tmp/rap-deploy.rc ]; do sleep 5; done; cat /tmp/rap-deploy.log; exit $(cat /tmp/rap-deploy.rc)'
curl -s -A rap-deploy-smoke/1.0 "$SITE/api/version" | grep -q "$SHA" && echo "live: $SHA"
