# Transformation changelog

Newest first. One line per committed batch on `transformation/end-to-end`.

## 2026-12-12

- `fix(projects)`: reputation endpoint shows project and reviewer ids only to the person reviewed (SEC-01 / A-04); regression assertions in `tests/test_project_management.py`.
- `docs(transformation)`: Phase 0 inventories generated from code (`tools/transformation/route_audit.py`, `feature_inventory.py`) and the first set of transformation documents.
- **Production release** of `origin/prod` `c63dc2a`: security fixes ISS-27–30 and migration 096 now live (P0 A-01 resolved).
- `ops(deploy)`: local release gate enforced by `manual-deploy.sh` (A-02); MinIO health wait fix.
- `fix(web)`: job filter panel is a modal dialog with managed focus, hidden when closed (A-11).
- `feat(web)`: shared `Tabs` follow the WAI-ARIA tabs pattern (A-12).
- `docs(transformation)`: Phase 1 strategy set; BASELINE_REPORT, TEST_RESULTS, DESIGN_SYSTEM.
