# Data retention

Owner decision of 2026-12-25. The nightly worker job `retention.purge_expired` (04:15 UTC, Celery Beat;
code in `apps/api/app/services/retention/`) deletes records once they pass their retention period.

| Data | Kept for | Where | Setting (days) |
|---|---|---|---|
| Deleted accounts | until the end of the deletion grace period | account erasure (`auth/erasure.py`) | unchanged |
| Safety reports and moderation records | 2 years after they were resolved (open reports are kept) | `moderation_reports`, `news_reports` | `RETENTION_SAFETY_REPORT_DAYS` = 730 |
| Staff audit logs | 3 years | `audit_events` written by staff (actor role `ADMIN`, or `admin.*`, `staff.*`, `background.*`, `feature_flag.*`, `support.*`, `slack.*`, `trust.verification.*`) | `RETENTION_STAFF_AUDIT_DAYS` = 1095 |
| Security and sign-in logs | 1 year | `audit_events` with `LOGOUT_ALL_SESSIONS`, `ROLE_SWITCHED`, `DATA_EXPORTED`, `team.invite_requested` | `RETENTION_SECURITY_LOG_DAYS` = 365 |
| Notifications | 6 months | `notifications` | `RETENTION_NOTIFICATION_DAYS` = 183 |
| Messages | until the member or the account deletes them | not touched by the job | none |

Rules the job keeps:

- It touches only the tables above. Within `audit_events` it deletes only the staff and security
  categories; organisation team history and assistant action records are left alone.
- Deletes run in batches of `RETENTION_BATCH_SIZE` (1000) rows, each in its own transaction, so a run
  holds no long locks. A run can be stopped and started again; a second run finds nothing to delete.
- Setting a period to `0` turns that category off (for example during a legal hold).
- The result (rows deleted per category) is returned by the task and shows in the worker log.

The member-facing statement is in the Privacy Policy ("Data retention", `apps/web/src/figma/legal_content.ts`).
Backups follow their own rotation ([backups and restore](backups-restore.md)).
