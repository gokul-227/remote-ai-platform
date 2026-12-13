# Backend implementation report

13 December 2026 · Phase 3 · Work on `transformation/platform-quality`

## Résumé replacement and measurement

Replacing a parsed résumé with an unreadable document or a document whose parser failed
previously left the prior draft attached to the new upload. Both regression cases failed
before the fix. The profile now clears the draft alongside the new storage key. A successful
parse supplies a fresh draft. Existing profile fields and previously merged skills remain.

The parser now sends a stable feature key and prompt version to the existing AI usage recorder.
Measure parser-specific calls going forward. The earlier untagged sample cannot establish
parser latency. With worker parsing enabled the upload returns `processing`. The client polls
the profile and waits for an explicit result, including when an older server omits the status.
The API refreshes and locks the profile after storage I/O. The worker checks the upload token
and deadline again under lock before applying changes. A delayed result cannot revive an
expired parse or replace the draft for a newer upload.

## Validation and rollback

The focused API run passed 58 tests across provider handling, reliability, résumé uploads,
ranking and match relevance. Ruff and mypy passed. See [AI audit](AI_PRODUCT_AUDIT.md)
for the difference between synthetic ranking tests and real recommendation quality.

Migration 099 adds nullable status, token and start time columns. PostgreSQL 17 testing
confirmed upgrade, downgrade to 098 and re-upgrade. For application rollback, stop new
queued uploads, drain outstanding work and revert the application and workers together.
Keep the nullable columns until all readers and writers are compatible. Downgrading removes
the three fields and loses pending job state. Preserve a verified backup before any rollback.
Production rollout remains on hold.
