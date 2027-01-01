# Backup and restore

Encrypted backups of the app database (`public` schema) and object storage, and a
restore that verifies itself. Supabase's free plan has no automatic backups, so run
these from a machine or runner **outside** Supabase, Render and Cloudflare, and keep the
archives somewhere else again.

```bash
# Backup (DATABASE URL in libpq form: postgresql://..., not postgresql+asyncpg://)
PG_IMAGE=postgres:17-alpine \            # client = source server's major version
SOURCE_DATABASE_URL=... S3_ENDPOINT=... S3_ACCESS_KEY=... S3_SECRET_KEY=... \
S3_BUCKETS=example-resumes,example-assets \
BACKUP_PASSPHRASE=... OUT_DIR=./backups PYTHON=apps/api/.venv/bin/python \
  ops/backup/backup.sh

# Restore into a SEPARATE, EMPTY database + empty buckets. First a dry run: checks the
# archive, refuses a target that is the source (by server identity) or is not empty,
# and prints the target identity. Nothing is written.
PG_IMAGE=postgres:17-alpine BACKUP_FILE=./backups/example-<time>.tar.enc \
BACKUP_PASSPHRASE=... TARGET_DATABASE_URL=... SOURCE_DATABASE_URL=... S3_ENDPOINT=... \
S3_ACCESS_KEY=... S3_SECRET_KEY=... S3_BUCKETS=... PYTHON=apps/api/.venv/bin/python \
DRY_RUN=1 ops/backup/restore.sh

# Then the restore itself, confirming the identity the dry run printed; it verifies
# checksums, row counts, objects (bytes + content type/metadata) and file references.
... CONFIRM_TARGET='<printed identity>' ops/backup/restore.sh
```

- With `PG_IMAGE`, write `host.docker.internal` instead of `localhost` in database URLs.
- A dump restores only into a PostgreSQL server at least as new as the `pg_dump` that
  made it; `restore.sh` refuses otherwise.
- Sign-in identities live in Supabase Auth, not in this backup. Restoring next to a
  **new** Supabase project changes everyone's identity subject: add `RESET_IDENTITIES=1`
  so each person's next verified sign-in re-attaches their account.
- The passphrase is the only key: store it apart from the archives.
- Consistency: the database is one `pg_dump` snapshot and the expected row counts are
  read from the dump, so they always agree. Objects are listed after the dump: files
  uploaded meanwhile are harmless extras; files deleted meanwhile are reported by the
  restore as dangling references. The manifest records both times.
- Not in the backup: Supabase Auth users/sessions, database grants and roles, storage
  bucket policies and provider settings. Recreate those from configuration.
- Erasure: a backup taken before an account was deleted still contains it. Before
  restoring into production, re-apply deletions made after the backup's `created_at`
  (the `deleted_identities` rows and the admin activity log of the live database list them).
- The restore never drops anything (`pg_restore` without `--clean`, single transaction).
  Object keys from the store are refused if they would write outside the backup folder.

## Run evidence in the staff console

Set `BACKUP_REPORT_URL` (the API base URL) and `BACKUP_REPORT_TOKEN` (the same value as the API's
`BACKUP_REPORT_TOKEN`, kept in Infisical) and both scripts report each successful run to
`POST /api/v1/ops/backups/report`. Only metadata is sent: archive name, SHA-256, size, table and object
counts, and for restores a label from `RESTORE_TARGET_LABEL`. The console's Backups view then shows the
last backup and last verified restore; "ok" needs a backup within 26 hours and a verified restore within
35 days. Reporting is optional and a failed report never fails the run.

## Restore drill (2026-11-14)

A full backup and restore of the isolated E2E stack into a fresh PostgreSQL 16 and MinIO verified
93 tables (row counts equal), 16 objects (checksums equal) and no dangling file references. The drill
found that a public-schema dump does not create extensions, so the search indexes (`pg_trgm`) failed to
restore; backups now record `extensions.txt` and restores create those extensions first. Repeat the drill
after any schema or provider change, and monthly against production backups (the console shows the date).

Restore drill (2026-12-13, isolated E2E stack, schema at the transformation branch head): backup of
136 tables and 34 objects in 2 s; dry run refused nothing and reported an empty target; restore into a fresh
PostgreSQL 17 and MinIO verified in 3 s with row counts (136 tables), object checksums (34) and file
references all ok, extensions `pg_trgm` and `uuid-ossp` created first. The production backup's bucket list
covers resumes, assets, files and deliverables.

## Nightly backups on the production VM

`ops/backup/vm/` holds the VM setup: `rap-backup.sh` (runs `backup.sh` against the local PostgreSQL
container over the `rap-prod_internal` network with `PG_IMAGE=postgres:17 PG_DOCKER_NETWORK=rap-prod_internal`,
then `offsite.py` copies the archive to the private Oracle Object Storage bucket `example-backups` and keeps
the newest 14), `pre-migrate.sh` (the database-only backup `infra/docker/deploy.sh` takes before every
migration: `BACKUP_DB_ONLY=1`, prefix `pre-migrate/`, newest 10 kept), `rap-backup.service` / `rap-backup.timer` (02:30 UTC) and `backup.env.example` (names of
`/opt/rap/backup.env`, root-only). With `PG_IMAGE`, every client call is `docker run -i`, which reads
stdin: never call `pg` inside a `while read` loop without `</dev/null`.

Restore drill (2026-11-15, VM): the first nightly archive (85 MB, 93 tables, 5 objects) fetched from
`example-backups` and restored into a scratch database in 19 s: checksums, row counts (93 tables), objects and
references all ok. It found that `restore.sh` created only the first extension under `PG_IMAGE` (fixed).

## Member data of the last hour

`vm/member-data-backup.sh` runs every hour (`member-data-backup.timer`) and stores a small encrypted
archive under `member-data/` in the same off-site bucket (newest 30 kept, newest 6 on the VM). It holds
all tables of Remote AI Platform without the imported jobs and news, and the whole databases of AI
Software Modernizer and Meet Date Party, and `server-config.tar`: the settings, secrets, timers and firewall a new
server needs. Stored files are only in the nightly backup.

Install or update it on the VM:

```bash
sudo install -d -m 750 /usr/local/lib/member-data
sudo install -m 750 ops/backup/vm/member-data-backup.sh ops/backup/vm/offsite.py /usr/local/lib/member-data/
sudo install -m 644 ops/backup/vm/member-data-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now member-data-backup.timer
```

Check that a fresh snapshot restores: `sudo env TMPDIR=/var/tmp RESTORE_TEST=1 /usr/local/lib/member-data/member-data-backup.sh`
(it restores into a throwaway container and prints the row counts).

To restore, decrypt the archive as `restore.sh` does and load it into an empty database in the order of the
restore test in the script: extensions, `pre-data`, `data`, the two `.copy` files, then `post-data`. The
import tasks fill jobs and news again. `acf.dump`, `mdp.dump` and `dating.dump` are ordinary `pg_restore` archives.
