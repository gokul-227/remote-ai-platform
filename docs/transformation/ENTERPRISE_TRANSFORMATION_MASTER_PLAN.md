# Enterprise transformation master plan

Updated 2026-12-18. Entry point for the programme. Detail lives in the linked documents.

## Where each deliverable lives

| Brief asks for | Document |
|---|---|
| Feature inventory | [FEATURE_INVENTORY](FEATURE_INVENTORY.md), [complete inventory](../audit/COMPLETE_PRODUCT_INVENTORY.md) |
| Page inventory, UI and UX audit | [PAGE_LEDGER](PAGE_LEDGER.md), [screen review](../audit/SCREEN_REVIEW.md), [route matrix](../audit/ROUTE_VERIFICATION_MATRIX.md) |
| Architecture audit | [MASTER_AUDIT](MASTER_AUDIT.md), [BACKEND_AUDIT](BACKEND_AUDIT.md) |
| API audit | [API_STANDARDS](API_STANDARDS.md), [ACCESS_REVIEW](ACCESS_REVIEW.md) |
| Database audit | [DATABASE_AUDIT](DATABASE_AUDIT.md) |
| Security audit | [security](../security/SECURITY_AUDIT.md), [privacy](../security/PRIVACY_AUDIT.md) |
| Testing strategy and results | [TEST_RESULTS](TEST_RESULTS.md), `ops/deploy/release-gate.sh` |
| Bug tracker | [BUG_TRACKER](BUG_TRACKER.md) |
| Progress | [PHASE_STATUS](PHASE_STATUS.md) |
| Deployment readiness | [DISASTER_RECOVERY_PLAN](DISASTER_RECOVERY_PLAN.md), `docs/operations/` |
| Decision log | [DECISIONS](DECISIONS.md) |

## Measured on 2026-12-18

- 517 API operations (355 member, 92 staff, 52 public, 18 optional sign-in), 135 tables, 102 migration files.
- 563 web tests and 135 staff console tests pass. Lint and type checks pass.
- 32 public addresses at 1440, 1280, 768, 390 and 360 pixels: no horizontal overflow and no broken page.
- 32 foreign keys have no leading index. Measure before adding any: most belong to rarely deleted records.
- Four screen modules exceed 2,200 lines and the main stylesheet has 8,021 lines in layers.

## Order of work

| Step | Work | Done when |
|---|---|---|
| 1 | DONE (`6c77e839`): release the 2026-12-18 fixes | Gate passed, deployed, public error rate checked |
| 2 | Alert on the public 5xx rate and on failed page rendering | A test alert reaches Slack |
| 3 | Redesign foundation (D-38): merge the stylesheet layers into one token set; shell, cards, buttons, forms, tables, dialogs | Both themes, five widths, accessibility checks |
| 4 | Redesign member screens by section: Feed and Home, Profile and Network, Messenger and Channels, Groups and Events, Jobs and Hiring, Freelance, Workspace and editors, Settings | Each page has before and after captures and a passing journey |
| 5 | Redesign public pages and the staff console | Same |
| 6 | Feature verification against the route matrix, including email, calls, files and permissions | Every row has evidence or a stated reason |
| 7 | Load measurement and capacity plan | Figures recorded, no unmeasured claims |
| 8 | Billing review with the owner, then launch readiness | Owner decision |

Meet Date Party and Cloud AI Modernizer follow in that order, each in its own repository with its own plan.
