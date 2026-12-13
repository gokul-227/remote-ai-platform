# Database audit

13 December 2026 · Phase 3 · Local model inspection

## Scope and evidence

Importing the application registered 135 tables with primary keys, 249 explicit index objects
and 203 foreign key constraints. The deletion rules comprise 165 cascades, 36 set-null rules
and two restrictions. The initial inventory used head `098_five_plans`. Migration 099 subsequently added three nullable résumé fields without new constraints or indexes. These counts describe
the checkout. Migration-only indexes and differences in deployed databases require separate
inspection.

Reproduce from `apps/api` with the project environment activated.

```bash
PYTHONPATH="$PWD" python - <<'PY'
from collections import Counter
from app.main import app
from app.core.database import Base
tables = list(Base.metadata.tables.values())
print(len(tables), sum(len(t.indexes) for t in tables))
print(Counter(f.ondelete for t in tables for f in t.foreign_key_constraints))
print([t.name for t in tables if not t.primary_key.columns])
PY
alembic heads
```

## Query and lifecycle review

- The recommendation query in `domains/matching/repository.py` filters by profile and score,
  excludes dismissals, joins active jobs and breaks score ties by job ID. It uses select-in
  loading for linked rows. Individual index objects on profile, score, status and job exist.
  Before proposing a composite index, compare plans on representative local data for sparse
  and dense profiles and record sort cost, rows scanned, buffers and elapsed time.
- The file hierarchy has indexed owner and parent columns. Versions have an indexed node
  reference. Account erasure detaches another owner's subtree before the database cascades
  through the departing member's nodes. Exercise this again on disposable PostgreSQL with
  real foreign keys enabled. SQLite application tests alone cannot establish production parity.
- A résumé replacement writes the object before committing the new profile reference.
  The private draft is reset in the same transaction. The old object is scheduled for cleanup
  after success. A failed commit can leave an unreferenced upload. A process exit can interrupt
  cleanup. The inventory and owner review remain necessary.
- The API pool in `core/database.py` uses pre-ping and a bounded recycle interval. Size a
  capacity test across all API processes and workers together before changing pool limits.

No schema edits or data operations were required. Before any future migration, verify both
directions in isolation, record affected rows and locking behavior, and document a tested
rollback that protects new writes. See [recovery plan](DISASTER_RECOVERY_PLAN.md).
