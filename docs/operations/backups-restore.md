# Backups and restore

Code and full option reference: [`ops/backup/README.md`](../../ops/backup/README.md).

## What is backed up

- PostgreSQL `public` schema (one `pg_dump` snapshot) plus the list of extensions.
- Object storage bytes and metadata (resumes, assets, deliverables, files buckets).
- A manifest with checksums, row counts and timestamps. The archive is encrypted with
  `BACKUP_PASSPHRASE` (stored apart from the archives).

Not backed up: identity-provider users and sessions (WorkOS/Supabase), database roles/grants, bucket
policies, provider settings. Recreate those from configuration.

## Nightly backup on the VM

- `systemd` timer `rap-backup.timer` (02:30 UTC, persistent) runs `ops/backup/vm/rap-backup.sh`.
- It dumps the local PostgreSQL 17 container over the internal compose network, then
  `ops/backup/vm/offsite.py` uploads to the private bucket `ARCHIVE_BUCKET` (prefix `ARCHIVE_PREFIX`) at a second
  provider and keeps the newest `ARCHIVE_KEEP`. The newest 3 stay locally in `/var/backups/rap`.
- The bucket is on a free 10 GB plan. An upload that would take it over `ARCHIVE_MAX_GB` (9) is refused and the failed
  run alerts; pruning deletes every version. A lifecycle rule on the whole bucket removes versions hidden by a
  delete after one day.
- Settings in `/opt/rap/backup.env` (root, 600); names in `ops/backup/vm/backup.env.example`.
- Each run reports metadata only to `POST /api/v1/ops/backups/report` (`BACKUP_REPORT_TOKEN`). The staff
  console **Backups** view and Slack `#backups` show it. `check_backups` (08:00 UTC) alerts when no
  successful backup in 26 h or no verified restore in 35 days.

Check on the VM: `systemctl list-timers rap-backup.timer` and `journalctl -u rap-backup.service -n 50`.

## Backup before every migration

Every deploy runs `ops/backup/vm/pre-migrate.sh` before `alembic upgrade head` ([deploy](deploy.md)): a
database-only archive (`BACKUP_DB_ONLY=1`; migrations never change stored files) with the same encryption
and passphrase, uploaded to the same bucket under `pre-migrate/` (`PRE_MIGRATE_PREFIX`), newest
`PRE_MIGRATE_KEEP` kept, the newest 2 locally in `/var/backups/rap/pre-migrate`. A failed backup stops the
deploy before any migration. The nightly prune counts only archives directly under its own prefix, so
pre-migration archives never push nightly ones out. Run it by hand before any manual migration:
`sudo /opt/rap/repo/ops/backup/vm/pre-migrate.sh manual`. To undo a bad migration, restore that archive
(the manifest says `database_only=true`; `restore.sh` then needs no `S3_*` settings and skips the object
checks) by the production restore steps below.

## Restore drill (monthly, and after any schema or provider change)

1. Fetch: `python ops/backup/vm/offsite.py fetch <archive> <dir>`.
2. Create a scratch database (`CREATE DATABASE restore_drill`) and scratch buckets. Never the live ones.
3. Dry run: `DRY_RUN=1 ops/backup/restore.sh` with `TARGET_DATABASE_URL` pointing at the scratch DB. It
   checks the archive, refuses a non-empty target or the source itself, and prints the target identity.
4. Restore: same command with `CONFIRM_TARGET='<printed identity>'`. It verifies checksums, row counts,
   objects and file references; set `RESTORE_TARGET_LABEL` so the report is recorded.
5. Drop the scratch database and buckets.

## Restoring production

Only after an incident decision. Stop writes (stop api/worker/scheduler), restore into an **empty**
database, then re-apply erasures newer than the archive's `created_at` (`deleted_identities` and the admin
activity log list them) before reopening. The restore never drops anything (`pg_restore` without
`--clean`, single transaction). A dump restores only into a server of the same or newer major version.

## Drill history

| Date | Where | Result |
| --- | --- | --- |
| 2026-11-14 | Isolated E2E stack | 93 tables, 16 objects verified; found missing extensions → archives now record them |
| 2026-11-15 | VM, first nightly archive (85 MB) | Restored in 19 s; checksums, rows, objects, references ok; fixed extension creation under `PG_IMAGE` |
