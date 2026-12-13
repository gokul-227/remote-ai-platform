# Disaster recovery plan

[Master roadmap](MASTER_ROADMAP.md) item 10 calls for restore evidence. This plan covers a disposable localhost drill. A passing drill establishes recoverability of the tested snapshot only. Any live cutover requires a separate owner-approved release under D-31.

## Select a recovery point

The incident lead records the first suspected bad write or outage in UTC. Select the newest trusted, complete archive from before that point. For a rehearsal use an approved synthetic fixture. Keep the original immutable and work from a staged copy with its matching `.sha256` sidecar. Verify provenance separately because a checksum stored alongside the archive cannot authenticate its origin.

[backup.sh](../../ops/backup/backup.sh) dumps PostgreSQL's public schema, derives counts from the dump and then copies objects. The [VM wrapper](../../ops/backup/vm/rap-backup.sh) handles offsite upload and pruning. A schedule or successful upload alone does not establish a usable recovery point. If the pair is missing or damaged, request another trusted copy or select an earlier point and record the larger gap.

## Restore in isolation

1. Start a clean, disposable environment with outbound traffic blocked except loopback. Keep applications, workers and integrations stopped. Provide encrypted scratch space for the decrypted archive and a second object download. Use Bash, OpenSSL, tar, SHA-256 tools, Python with boto3 and local PostgreSQL clients compatible with the dump. Leave `PG_IMAGE` unset.
2. Provision a fresh local PostgreSQL cluster and empty database with extension support and a dedicated local S3-compatible store. Use empty buckets with exactly the archived names. Independently check both endpoints and the complete bucket list. The script checks visible public tables and bucket emptiness. Its confirmation binds only the database.
3. In a private session supply `BACKUP_FILE`, `BACKUP_PASSPHRASE`, `TARGET_DATABASE_URL`, `S3_ENDPOINT`, local-only `S3_ACCESS_KEY` and `S3_SECRET_KEY`, and comma-separated `S3_BUCKETS`. Never load a live environment file. Leave `SOURCE_DATABASE_URL` unset because the optional identity comparison connects to the source. Leave `BACKUP_REPORT_URL`, `BACKUP_REPORT_TOKEN`, `ALLOW_MISSING_ARCHIVE_SHA`, `RESET_IDENTITIES` and `CONFIRM_TARGET` unset.
4. From the repository root, preflight with `DRY_RUN=1 bash ops/backup/restore.sh`. This decrypts into temporary storage. Require both checksum checks, the expected manifest, empty targets and a server major at least as new as `dump_client_major`. Verify the printed database identity against the independently provisioned target. Stop on any discrepancy.
5. With inputs unchanged, set `CONFIRM_TARGET` privately to that exact identity and export it. Run `DRY_RUN=0 bash ops/backup/restore.sh` once. Keep output private. If any input changes, repeat preflight before writing.

## Acceptance and evidence

Require all of the following before the incident lead accepts the drill.

- Exit zero, no errors or diffs, and explicit `row counts: ok` and `objects: ok` lines. Match table and object totals to the manifest. [restore.sh](../../ops/backup/restore.sh) stops before success reporting if counts or checksums differ. Verification failures may leave an incomplete target. Start again with fresh isolated targets.
- Confirm the restored public tables match the dump counts. Check representative synthetic records and expected schema revision read-only. Counts alone cannot prove field values.
- Confirm object paths and SHA-256 hashes after download. Sample content types and metadata separately. Require `object references: ok` and independently check non-null `engineer_profiles.resume_url` references against restored keys. The script stops on failed reference queries and missing résumé objects. Review other file references separately. See [objects.py](../../ops/backup/objects.py).
- Record UTC start and acceptance times, script revision, snapshot times, aggregate counts, check outcomes, exceptions and reviewer in a restricted drill record. Measure elapsed recovery time including preparation and validation, and estimate potential loss from `dump_started_at` to the incident. Compare with agreed RTO and RPO where available. Publish only redacted results without identifiers, endpoints, raw logs or data.

## Rollback and limits

On failure, stop and quarantine the disposable targets. Preserve sanitized diagnostics and the original archive. The database restore uses one transaction, but extension creation, later checks and object uploads are outside it. Partial state may remain. Discard only the verified drill resources and decrypted scratch data, then retry from preflight on fresh targets. Perform the same cleanup after success. No traffic moves during a drill.

If a separately authorized cutover fails, pause writes and preserve both states. Revert routing only after the incident lead verifies the previous environment is healthy and any divergent writes have been reconciled. Otherwise remain in maintenance mode and escalate to the data owner.

This is snapshot recovery without point-in-time replay. Objects can change between the dump and listing. Auth users and sessions, roles and grants, bucket policies and provider configuration require separate recovery and access checks. Identity reset clears account links and deleted identity records and is excluded from this drill. A successful data restore leaves sign-in, authorization, external integrations and full service recovery time unverified.
