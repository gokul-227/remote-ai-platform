# Remote AI Platform inventory

17 December 2026. Production baseline 7d6e8ef0, release candidate 566e805d. The original checkout was 150 commits behind the live product. This review uses the production-based candidate. [Route checklist and discovery evidence](ROUTE_VERIFICATION_MATRIX.md) covers 182 route entries. A navigation reference alone does not establish a successful journey.

## Feature inventory

| Feature | Existing location | Backend status | Frontend status | Issues | Proposed improvement |
|---|---|---|---|---|---|
| Sign-in & onboarding | #onboarding, #settings, #notifysettings, #security, #privacydata, #apps | auth, auth.workos, auth.mfa · 22 mounted | Registered | Mandatory headline and skills in baseline | Verify both auth providers, MFA recovery and no-write skip |
| Professional profiles | #profile, #dash, #engineer, #engineers | engineers, endorsements, analytics.views · 15 mounted | Registered | First 100 only in baseline | Walk all pages, opt in and out, reload and verify privacy |
| Job discovery | #jobs, #jobdetail, #saved, #search, #companies, #company | jobs, jobs.preferences, jobs.saved_searches, saved_jobs, search, seo · 29 mounted | Registered | Journey review open | Test saved filters and expired jobs across pages |
| AI matching | #recs, #ride, #freelancework | matching · 4 mounted | Registered | Journey review open | Measure match relevance against reviewed profiles |
| Organisation hiring | #codash, #cojobs, #postjob, #candidates, #talent, #coprofile | companies, companies.members · 19 mounted | Registered | Journey review open | Create an organisation, invite and remove staff |
| Applications | #applications | applications · 11 mounted | Registered | Journey review open | Apply, reload, withdraw and verify employer state |
| Network & messaging | #network, #invitations, #suggestions, #messenger, #channels, #meetings, #calls, #notifications | network, network.contacts, notifications, meetings, channels · 72 mounted | Registered | Journey review open | Check connection consent, blocks and message persistence |
| Community | #home, #feed, #groups, #group, #events | social, social.admin, groups, events · 54 mounted | Registered | Journey review open | Verify visibility in groups, posts and event links |
| Contracts & payments | #contracts, #contractsign, #earnings, #copayments | contracts, payments, deliverables · 23 mounted | Registered | Journey review open | Test approvals and signed webhook replay in isolation |
| Paid plans & billing | #billing | billing, billing.admin · 36 mounted | Registered | Journey review open | Check entitlement enforcement with provider test mode |
| Projects & delivery | #workspace, #project, #projects, #backlog, #timeline, #taskmarket, #submissions, #worklog, #work, #files, #sharedfile, #docs, #sheets, #slides, #repos, #browser | projects, projects.demos, documents, files, github, browser, browser.library · 125 mounted | Registered | Journey review open | Test shared project roles, file and document revocation |
| Reviews, trust & quality | #reviews, #quality | trust, quality · 12 mounted | Registered | Journey review open | Check moderation history and reviewer privacy |
| AI assistant | #assistant | assistant · 4 mounted | Registered | Journey review open | Exercise provider failure and permission boundaries |
| Platform operations & moderation (staff console app) | #admin | social.admin, admin, admin.moderation, admin.operations, admin.portfolio, admin.staff, admin.backup, admin.incident, admin.inventory, admin.sentry_webhook, analytics, health, tasks, slack · 91 mounted | Registered | Missing account total in baseline | Verify scoped staff access and audit reasons per action |
| Help & legal | #help, #support, #terms, #privacy, #impressum | support · 9 mounted | Registered | Journey review open | Test public email links and private support ticket visibility |

One additional project workspace operation is mounted separately from the grouped catalog. Counts in the API table are authoritative for this checkout.

## Supporting inventories

- [Web](../product-audit/FRONTEND_ROUTE_INVENTORY.md), [staff](../product-audit/ADMIN_ROUTE_INVENTORY.md), [page checklist](../product-audit/PAGE_REDESIGN_PROGRESS.md)
- [Data relationships](../product-audit/DATABASE_RELATIONSHIP_MAP.md), [domains](../product-audit/BACKEND_DOMAIN_MAP.md), [architecture](../product-audit/ARCHITECTURE_MAP.md)
- [Issues](../product-audit/ISSUE_REGISTER.md), [debt](../product-audit/TECHNICAL_DEBT_REGISTER.md), [journey gaps](../transformation/USER_JOURNEY_AUDIT.md), [access review](../transformation/ACCESS_REVIEW.md)

These are prior reviews. Revalidate against the current branch before closure.


## Runtime and operations

The web app combines Next.js public pages with a hash-based member shell. Staff use a separately built static console. The FastAPI application registers CORS, compression, job-change publishing, rate limiting, security headers and request identifiers. Celery executes asynchronous work. PostgreSQL holds relational state. Redis supports caching and background tasks. File storage uses object storage.

### Deployment and CI (10)

- .github/workflows/architecture-sync.yml
- .github/workflows/ci.yml
- .github/workflows/codeql.yml
- .github/workflows/dependency-review.yml
- .github/workflows/deploy-notify.yml
- .github/workflows/deploy-vm.yml
- .github/workflows/enforce-branch-flow.yml
- .github/workflows/postman-sync.yml
- .github/workflows/publish-api-image.yml
- .github/workflows/release.yml

### Worker entry points (6)

- apps/api/app/worker/beat_lock.py
- apps/api/app/worker/celery_app.py
- apps/api/app/worker/monitoring.py
- apps/api/app/worker/ops.py
- apps/api/app/worker/runtime.py
- apps/api/app/worker/tasks.py

### Public and staff templates (43)

- apps/admin/src/app/page.tsx
- apps/web/src/app/[...slug]/page.tsx
- apps/web/src/app/about/page.tsx
- apps/web/src/app/accessibility/page.tsx
- apps/web/src/app/api/version/route.ts
- apps/web/src/app/auth/callback/page.tsx
- apps/web/src/app/community-guidelines/page.tsx
- apps/web/src/app/companies/[id]/page.tsx
- apps/web/src/app/contact/page.tsx
- apps/web/src/app/contacts/callback/page.tsx
- apps/web/src/app/cookies/page.tsx
- apps/web/src/app/copyright/page.tsx
- apps/web/src/app/employer-terms/page.tsx
- apps/web/src/app/guides/[slug]/page.tsx
- apps/web/src/app/guides/page.tsx
- apps/web/src/app/health/version/route.ts
- apps/web/src/app/help/page.tsx
- apps/web/src/app/impressum/page.tsx
- apps/web/src/app/jobs/[id]/page.tsx
- apps/web/src/app/legal/page.tsx
- apps/web/src/app/page.tsx
- apps/web/src/app/people/[id]/page.tsx
- apps/web/src/app/posts/[id]/page.tsx
- apps/web/src/app/pricing/page.tsx
- apps/web/src/app/privacy/page.tsx
- apps/web/src/app/remote-jobs/[topic]/[skill]/page.tsx
- apps/web/src/app/remote-jobs/[topic]/in/[place]/page.tsx
- apps/web/src/app/remote-jobs/[topic]/page.tsx
- apps/web/src/app/remote-jobs/at/[employer]/page.tsx
- apps/web/src/app/remote-jobs/at/page.tsx
- apps/web/src/app/remote-jobs/in/[place]/page.tsx
- apps/web/src/app/remote-jobs/in/page.tsx
- apps/web/src/app/remote-jobs/page.tsx
- apps/web/src/app/remote-work/page.tsx
- apps/web/src/app/security/page.tsx
- apps/web/src/app/sitemap.xml/route.ts
- apps/web/src/app/sitemap/page.tsx
- apps/web/src/app/sitemaps/[kind]/[page]/route.ts
- apps/web/src/app/status/page.tsx
- apps/web/src/app/terms/page.tsx
- apps/web/src/app/trust/page.tsx
- apps/web/src/app/upgrade/page.tsx
- apps/web/src/app/work-from-home-jobs/page.tsx

### Schema history (102)

- apps/api/alembic/versions/001_initial_schema.py
- apps/api/alembic/versions/002_admin_and_logs.py
- apps/api/alembic/versions/003_engineer_profile_fields.py
- apps/api/alembic/versions/004_user_password_hash.py
- apps/api/alembic/versions/005_user_activity_modules.py
- apps/api/alembic/versions/006_projects_notifications.py
- apps/api/alembic/versions/007_marketplace_foundation.py
- apps/api/alembic/versions/008_network_layer.py
- apps/api/alembic/versions/009_project_management.py
- apps/api/alembic/versions/010_task_dependencies.py
- apps/api/alembic/versions/011_task_assignment_offers.py
- apps/api/alembic/versions/012_work_submissions.py
- apps/api/alembic/versions/013_work_ledger.py
- apps/api/alembic/versions/014_payment_abstraction.py
- apps/api/alembic/versions/015_project_reputation.py
- apps/api/alembic/versions/016_moderation_reports.py
- apps/api/alembic/versions/017_ai_usage_logs.py
- apps/api/alembic/versions/018_performance_indexes.py
- apps/api/alembic/versions/019_social_feed.py
- apps/api/alembic/versions/020_contracts.py
- apps/api/alembic/versions/021_trust_reputation.py
- apps/api/alembic/versions/022_groups.py
- apps/api/alembic/versions/023_auth_security_tokens.py
- apps/api/alembic/versions/024_work_lifecycle_consolidation.py
- apps/api/alembic/versions/025_audit_events.py
- apps/api/alembic/versions/026_performance_and_soft_deletes.py
- apps/api/alembic/versions/027_trust_verification_review.py
- apps/api/alembic/versions/028_payment_idempotency_key.py
- apps/api/alembic/versions/029_database_integrity_indexes.py
- apps/api/alembic/versions/030_billing_entitlements.py
- apps/api/alembic/versions/031_analytics_events.py
- apps/api/alembic/versions/032_stripe_webhook_events.py
- apps/api/alembic/versions/033_user_sessions_revoked_at.py
- apps/api/alembic/versions/034_ai_usage_user.py
- apps/api/alembic/versions/035_job_data_quality.py
- apps/api/alembic/versions/036_supabase_only_auth.py
- apps/api/alembic/versions/037_deleted_identities.py
- apps/api/alembic/versions/038_unique_applications.py
- apps/api/alembic/versions/039_job_last_seen.py
- apps/api/alembic/versions/040_user_blocks.py
- apps/api/alembic/versions/041_identity_erasure_state.py
- apps/api/alembic/versions/042_lock_supabase_data_api.py
- apps/api/alembic/versions/043_email_outbox.py
- apps/api/alembic/versions/044_deliverables.py
- apps/api/alembic/versions/045_meetings.py
- apps/api/alembic/versions/046_support_tickets.py
- apps/api/alembic/versions/047_work_items.py
- apps/api/alembic/versions/048_assistant_actions.py
- apps/api/alembic/versions/049_channels.py
- apps/api/alembic/versions/050_reactions_invites_notify.py
- apps/api/alembic/versions/051_sprints_endorse_msgs.py
- apps/api/alembic/versions/052_documents.py
- apps/api/alembic/versions/053_github_connections.py
- apps/api/alembic/versions/054_call_signals.py
- apps/api/alembic/versions/055_announcements.py
- apps/api/alembic/versions/056_background_tasks.py
- apps/api/alembic/versions/057_user_identities.py
- apps/api/alembic/versions/058_organisation_members.py
- apps/api/alembic/versions/059_preferences.py
- apps/api/alembic/versions/060_search_trgm.py
- apps/api/alembic/versions/061_files.py
- apps/api/alembic/versions/063_channel_attachments.py
- apps/api/alembic/versions/064_incidents.py
- apps/api/alembic/versions/065_meeting_admission.py
- apps/api/alembic/versions/066_push_subscriptions.py
- apps/api/alembic/versions/067_staff_roles_and_flags.py
- apps/api/alembic/versions/068_backup_runs.py
- apps/api/alembic/versions/069_deleted_identity_provider.py
- apps/api/alembic/versions/070_jobs_scale_storage.py
- apps/api/alembic/versions/071_web_push_keys.py
- apps/api/alembic/versions/072_news_and_invites.py
- apps/api/alembic/versions/073_contact_invites.py
- apps/api/alembic/versions/074_job_search_filters.py
- apps/api/alembic/versions/075_job_source_boards.py
- apps/api/alembic/versions/075_scale_read_models.py
- apps/api/alembic/versions/076_merge_scale_and_boards.py
- apps/api/alembic/versions/077_board_discovery.py
- apps/api/alembic/versions/078_billing_catalog.py
- apps/api/alembic/versions/079_slack_identities.py
- apps/api/alembic/versions/080_billing_followups.py
- apps/api/alembic/versions/081_feed_v2.py
- apps/api/alembic/versions/081_job_filters_v2.py
- apps/api/alembic/versions/081_monetize_v2.py
- apps/api/alembic/versions/082_merge_jobs_monetize_merge_jobs_filters_and_monetization_v2.py
- apps/api/alembic/versions/083_merge_feed_v2_merge_feed_v2_integration.py
- apps/api/alembic/versions/084_screening_attachments.py
- apps/api/alembic/versions/085_events.py
- apps/api/alembic/versions/086_collaboration_tools.py
- apps/api/alembic/versions/087_planning_tools.py
- apps/api/alembic/versions/088_file_tags.py
- apps/api/alembic/versions/089_company_posts.py
- apps/api/alembic/versions/090_browser_library.py
- apps/api/alembic/versions/091_company_follows.py
- apps/api/alembic/versions/092_post_images.py
- apps/api/alembic/versions/093_doc_share_links.py
- apps/api/alembic/versions/094_content_views.py
- apps/api/alembic/versions/095_user_mfa.py
- apps/api/alembic/versions/096_analytics_mfa_rls.py
- apps/api/alembic/versions/097_profile_images.py
- apps/api/alembic/versions/098_five_plans.py
- apps/api/alembic/versions/099_resume_parse_job.py
- apps/api/alembic/versions/100_four_plans.py

### Browser suites (34)

- tests/e2e/tests/accessibility.spec.ts
- tests/e2e/tests/account-actions.spec.ts
- tests/e2e/tests/auth-workos.spec.ts
- tests/e2e/tests/billing.spec.ts
- tests/e2e/tests/channel-history.spec.ts
- tests/e2e/tests/continuation-ui.spec.ts
- tests/e2e/tests/contract-review.spec.ts
- tests/e2e/tests/document-sharing.spec.ts
- tests/e2e/tests/events.spec.ts
- tests/e2e/tests/feature-visibility.spec.ts
- tests/e2e/tests/feed-discovery.spec.ts
- tests/e2e/tests/figma-smoke.spec.ts
- tests/e2e/tests/files.spec.ts
- tests/e2e/tests/job-filters.spec.ts
- tests/e2e/tests/jobs-layout.spec.ts
- tests/e2e/tests/journeys.spec.ts
- tests/e2e/tests/latest-refinement.spec.ts
- tests/e2e/tests/legal-discovery.spec.ts
- tests/e2e/tests/member-journey.spec.ts
- tests/e2e/tests/navigation.spec.ts
- tests/e2e/tests/office-review.spec.ts
- tests/e2e/tests/operations-console.spec.ts
- tests/e2e/tests/platform.spec.ts
- tests/e2e/tests/privacy.spec.ts
- tests/e2e/tests/public-discovery.spec.ts
- tests/e2e/tests/responsive.spec.ts
- tests/e2e/tests/resume-worker.spec.ts
- tests/e2e/tests/safety.spec.ts
- tests/e2e/tests/seo-ssr.spec.ts
- tests/e2e/tests/staff-console.spec.ts
- tests/e2e/tests/team-audit.spec.ts
- tests/e2e/tests/workspace-navigation.spec.ts
- tests/e2e/tests/zz-audit-crawl.spec.ts
- tests/e2e/tests/zz-showcase.spec.ts

### Scheduled task registrations (22)

- tasks.tick_schedule
- tasks.dispatch_outbox
- tasks.requeue_stale
- jobs.maintain_catalogue_scheduled
- notifications.flush_email_outbox_scheduled
- news.purge_expired
- auth.backfill_display_names
- tasks.prune_runs
- notifications.send_digests
- files.sweep_trash
- ops.daily_import_summary
- jobs.discover_boards_scheduled
- ops.check_backups
- jobs.send_alerts
- jobs.refresh_catalogue_stats
- jobs.backfill_filters
- billing.retry_referral_credits
- billing.refund_unanswered_messages
- ops.cost_guard
- seo.indexing_sweep
- ops.daily_kpi_digest
- ops.seo_weekly_report

### Configuration inventory

Inspected 261 declared API settings. Values excluded. Fields grouped by source prefix.

ADMIN (2), ADZUNA (5), AI (13), APP (4), ARBEITNOW (2), ATS (4), AUTH (3), BILLING (8), BUNDESAGENTUR (2), CAREERJET (3), COST (8), DATABASE (9), EMAIL (3), FEATURE (5), FILES (4), FRANCE (3), GITHUB (3), GOOGLE (5), JOB (31), JOOBLE (2), MAX (2), MINIO (8), NAV (3), OCI (4), OLLAMA (4), R2 (8), RATE (2), RESUME (3), SENTRY (3), SEO (2), SLACK (21), STORAGE (3), STRIPE (4), SUPABASE (4), TASKS (2), THEMUSE (2), TURN (3), USAJOBS (4), WEB (3), WORKOS (6)

## Database relationships (135 tables)

Mapped SQLAlchemy metadata. Each row lists outbound foreign key targets. Logical relationships without foreign keys require manual review.

| Table | References |
|---|---|
| activity_logs | — |
| ad_clicks | sponsored_campaigns |
| ai_reports | job_posts, projects, users |
| ai_usage_logs | users |
| analytics_events | — |
| announcements | users |
| api_sync_logs | — |
| assistant_actions | users |
| audit_events | — |
| backup_runs | — |
| billing_customers | users |
| billing_invoices | users |
| billing_purchases | plans, users |
| billing_referral_codes | users |
| billing_referrals | users |
| browser_bookmarks | users |
| browser_downloads | file_nodes, users |
| browser_history | users |
| call_signals | meetings, users |
| channel_canvases | channels, documents |
| channel_members | channels, users |
| channel_message_reactions | channel_messages, users |
| channel_messages | channel_messages, channels, users |
| channels | projects, users |
| company_follows | company_profiles, users |
| company_profiles | users |
| company_testimonials | company_profiles |
| connections | users |
| contact_invites | users |
| content_views | users |
| contract_milestones | contracts |
| contracts | projects, users |
| conversations | users |
| credit_usage | users |
| dead_letters | task_runs |
| deleted_identities | — |
| deliverables | contract_milestones, contracts, deliverables, users |
| document_comments | documents, users |
| document_share_links | company_profiles, documents, users |
| document_shares | documents, users |
| document_versions | documents, users |
| documents | contracts, projects, users |
| email_outbox | users |
| engineer_profiles | file_nodes, users |
| entitlements | users |
| event_rsvps | events, users |
| events | groups, users |
| feature_flag_overrides | — |
| feed_topic_follows | users |
| file_activity | file_nodes, users |
| file_node_tags | file_nodes |
| file_nodes | company_profiles, file_nodes, projects, users |
| file_shares | file_nodes, users |
| file_stars | file_nodes, users |
| file_versions | file_nodes, users |
| github_connections | users |
| github_oauth_states | users |
| group_memberships | groups, users |
| group_posts | groups, users |
| groups | users |
| incidents | users |
| invite_suppressions | — |
| job_applications | job_posts, users |
| job_board_candidates | — |
| job_catalogue_stats | — |
| job_employer_stats | — |
| job_import_checkpoints | — |
| job_matches | engineer_profiles, job_posts |
| job_posts | company_profiles |
| job_preferences | users |
| job_skills | job_posts, skills |
| job_source_boards | — |
| job_sources | — |
| meeting_participants | meetings, users |
| meeting_recordings | file_nodes, meetings |
| meetings | channels, contracts, users |
| member_invites | users |
| message_credit_spends | users |
| messages | conversations, users |
| mfa_sessions | users |
| milestones | contract_milestones, projects |
| moderation_reports | users |
| news_blocks | — |
| news_feeds | — |
| news_items | — |
| news_reports | news_items, users |
| notification_digest_items | users |
| notification_preferences | users |
| notifications | users |
| organisation_members | company_profiles, users |
| outbox_events | — |
| payment_transactions | project_tasks, projects, users |
| plans | — |
| post_comments | posts, users |
| post_likes | posts, users |
| posts | company_profiles, file_nodes, users |
| project_activity | projects, users |
| project_members | projects, users |
| project_release_tasks | project_releases, project_tasks |
| project_releases | projects |
| project_reviews | projects, users |
| project_sprints | projects |
| project_tasks | project_sprints, projects, users |
| projects | company_profiles, contracts |
| push_subscriptions | users |
| recommendations | engineer_profiles, job_posts, users |
| saved_job_searches | users |
| saved_jobs | job_posts, users |
| skill_endorsements | users |
| skills | — |
| slack_identities | users |
| slack_link_codes | users |
| sponsored_campaigns | job_posts, users |
| sprint_snapshots | project_sprints |
| staff_roles | users |
| stripe_webhook_events | — |
| subscriptions | plans, users |
| support_messages | support_tickets, users |
| support_tickets | users |
| task_assignment_offers | project_tasks, users |
| task_comments | project_tasks, users |
| task_dependencies | project_tasks |
| task_runs | — |
| task_sub_items | project_tasks |
| task_watchers | project_tasks, users |
| user_blocks | users |
| user_identities | users |
| user_mfa | users |
| user_skills | skills, users |
| user_trust_scores | users |
| user_verifications | users |
| users | file_nodes |
| work_ledger_entries | project_tasks, projects, users, work_submissions |
| work_submissions | project_tasks, users |
| worker_heartbeats | — |

## Mounted API (517 operations)

Dependency classification excludes checks inside handlers.

| Method | Path | Access | Module |
|---|---|---|---|
| GET | `/api/v1/admin/activity-logs` | admin | admin.router |
| GET | `/api/v1/admin/ai-usage` | admin | admin.router |
| GET | `/api/v1/admin/announcements` | admin | admin.operations_router |
| POST | `/api/v1/admin/announcements` | admin | admin.operations_router |
| PATCH | `/api/v1/admin/announcements/{item_id}` | admin | admin.operations_router |
| GET | `/api/v1/admin/assistant-actions` | admin | admin.operations_router |
| GET | `/api/v1/admin/audit-events` | admin | admin.router |
| GET | `/api/v1/admin/background/dead-letters` | admin | tasks.router |
| POST | `/api/v1/admin/background/dead-letters/{dead_id}/retry` | admin | tasks.router |
| GET | `/api/v1/admin/background/overview` | admin | tasks.router |
| GET | `/api/v1/admin/background/runs` | admin | tasks.router |
| GET | `/api/v1/admin/background/sources` | admin | tasks.router |
| PATCH | `/api/v1/admin/background/sources/{name}` | admin | tasks.router |
| GET | `/api/v1/admin/background/sources/{name}/boards` | admin | tasks.router |
| POST | `/api/v1/admin/background/sources/{name}/boards/validate` | admin | tasks.router |
| PATCH | `/api/v1/admin/background/sources/{name}/boards/{token}` | admin | tasks.router |
| POST | `/api/v1/admin/background/sources/{name}/run` | admin | tasks.router |
| GET | `/api/v1/admin/backups` | admin | admin.backup_router |
| GET | `/api/v1/admin/billing/entitlements` | admin | billing.admin_router |
| POST | `/api/v1/admin/billing/entitlements` | admin | billing.admin_router |
| POST | `/api/v1/admin/billing/entitlements/{entitlement_id}/revoke` | admin | billing.admin_router |
| POST | `/api/v1/admin/billing/messages/refund-sweep` | admin | billing.admin_router |
| GET | `/api/v1/admin/billing/plans` | admin | billing.admin_router |
| PATCH | `/api/v1/admin/billing/plans/{slug}` | admin | billing.admin_router |
| GET | `/api/v1/admin/billing/purchases` | admin | billing.admin_router |
| POST | `/api/v1/admin/billing/purchases/{purchase_id}/fulfilment` | admin | billing.admin_router |
| POST | `/api/v1/admin/billing/purchases/{purchase_id}/refund` | admin | billing.admin_router |
| GET | `/api/v1/admin/billing/revenue` | admin | billing.admin_router |
| GET | `/api/v1/admin/billing/subscriptions` | admin | billing.admin_router |
| GET | `/api/v1/admin/catalogue` | admin | admin.backup_router |
| GET | `/api/v1/admin/contracts` | admin | admin.operations_router |
| GET | `/api/v1/admin/dashboard` | admin | admin.router |
| GET | `/api/v1/admin/deploy/status` | admin | admin.router |
| POST | `/api/v1/admin/erasures/retry` | admin | admin.router |
| GET | `/api/v1/admin/feature-flags` | admin | admin.router |
| GET | `/api/v1/admin/feature-flags/state` | admin | admin.staff_router |
| PUT | `/api/v1/admin/feature-flags/{name}` | admin | admin.staff_router |
| GET | `/api/v1/admin/feed/blocks` | admin | social.admin_router |
| POST | `/api/v1/admin/feed/blocks` | admin | social.admin_router |
| DELETE | `/api/v1/admin/feed/blocks/{block_id}` | admin | social.admin_router |
| GET | `/api/v1/admin/feed/feeds` | admin | social.admin_router |
| PATCH | `/api/v1/admin/feed/feeds/{feed_id}` | admin | social.admin_router |
| GET | `/api/v1/admin/feed/items` | admin | social.admin_router |
| POST | `/api/v1/admin/feed/items/{item_id}/hide` | admin | social.admin_router |
| GET | `/api/v1/admin/feed/items/{item_id}/reports` | admin | social.admin_router |
| POST | `/api/v1/admin/feed/items/{item_id}/unhide` | admin | social.admin_router |
| GET | `/api/v1/admin/feed/stats` | admin | social.admin_router |
| GET | `/api/v1/admin/health/details` | admin | admin.router |
| GET | `/api/v1/admin/incidents` | admin | admin.incident_router |
| POST | `/api/v1/admin/incidents` | admin | admin.incident_router |
| GET | `/api/v1/admin/incidents/{item_id}` | admin | admin.incident_router |
| PATCH | `/api/v1/admin/incidents/{item_id}` | admin | admin.incident_router |
| GET | `/api/v1/admin/incidents/{item_id}/activity` | admin | admin.incident_router |
| POST | `/api/v1/admin/incidents/{item_id}/notes` | admin | admin.incident_router |
| GET | `/api/v1/admin/jobs` | admin | admin.router |
| POST | `/api/v1/admin/jobs/reclean-text` | admin | admin.router |
| DELETE | `/api/v1/admin/jobs/{job_id}` | admin | admin.router |
| PATCH | `/api/v1/admin/jobs/{job_id}/status` | admin | admin.router |
| GET | `/api/v1/admin/kpis` | admin | admin.router |
| GET | `/api/v1/admin/matching/quality` | admin | admin.router |
| GET | `/api/v1/admin/me/permissions` | admin | admin.staff_router |
| GET | `/api/v1/admin/operations/inventory` | admin | admin.inventory_router |
| GET | `/api/v1/admin/operations/projects` | admin | admin.portfolio_router |
| PATCH | `/api/v1/admin/operations/projects/{project_id}/status` | admin | admin.portfolio_router |
| GET | `/api/v1/admin/operations/summary` | admin | admin.portfolio_router |
| GET | `/api/v1/admin/search-status` | admin | admin.operations_router |
| GET | `/api/v1/admin/slack/identities` | admin | slack.router |
| DELETE | `/api/v1/admin/slack/identities/{identity_id}` | admin | slack.router |
| POST | `/api/v1/admin/slack/link-code` | admin | slack.router |
| GET | `/api/v1/admin/staff-roles` | admin | admin.staff_router |
| PUT | `/api/v1/admin/staff-roles/{user_id}` | admin | admin.staff_router |
| GET | `/api/v1/admin/stats` | admin | admin.router |
| GET | `/api/v1/admin/support/tickets` | admin | support.router |
| GET | `/api/v1/admin/support/tickets/{ticket_id}` | admin | support.router |
| PATCH | `/api/v1/admin/support/tickets/{ticket_id}` | admin | support.router |
| POST | `/api/v1/admin/support/tickets/{ticket_id}/messages` | admin | support.router |
| GET | `/api/v1/admin/sync-logs` | admin | admin.router |
| GET | `/api/v1/admin/usage` | admin | admin.operations_router |
| GET | `/api/v1/admin/users` | admin | admin.router |
| DELETE | `/api/v1/admin/users/{user_id}` | admin | admin.router |
| POST | `/api/v1/admin/users/{user_id}/revoke-sessions` | admin | admin.router |
| PATCH | `/api/v1/admin/users/{user_id}/role` | admin | admin.router |
| PATCH | `/api/v1/admin/users/{user_id}/status` | admin | admin.router |
| POST | `/api/v1/analytics/events` | optional | analytics.router |
| GET | `/api/v1/analytics/events/summary` | admin | analytics.router |
| GET | `/api/v1/analytics/me` | member | analytics.views |
| POST | `/api/v1/analytics/views` | optional | analytics.views |
| GET | `/api/v1/announcements/active` | member | admin.operations_router |
| GET | `/api/v1/applications/company` | member | applications.router |
| POST | `/api/v1/applications/jobs/{job_id}` | member | applications.router |
| POST | `/api/v1/applications/jobs/{job_id}/invite/{engineer_id}` | member | applications.router |
| GET | `/api/v1/applications/me` | member | applications.router |
| GET | `/api/v1/applications/me/allowance` | member | applications.router |
| GET | `/api/v1/applications/{application_id}/attachments/{file_id}` | member | applications.router |
| POST | `/api/v1/applications/{application_id}/cancel-invitation` | member | applications.router |
| PATCH | `/api/v1/applications/{application_id}/proposal` | member | applications.router |
| PATCH | `/api/v1/applications/{application_id}/respond` | member | applications.router |
| PATCH | `/api/v1/applications/{application_id}/status` | member | applications.router |
| PATCH | `/api/v1/applications/{application_id}/withdraw` | member | applications.router |
| POST | `/api/v1/assistant/actions/{action_id}/cancel` | member | assistant.router |
| POST | `/api/v1/assistant/actions/{action_id}/confirm` | member | assistant.router |
| POST | `/api/v1/assistant/chat` | member | assistant.router |
| GET | `/api/v1/assistant/tools` | member | assistant.router |
| POST | `/api/v1/auth/logout` | member | auth.router |
| POST | `/api/v1/auth/logout-all` | member | auth.router |
| DELETE | `/api/v1/auth/me` | member | auth.router |
| GET | `/api/v1/auth/me` | member | auth.router |
| PATCH | `/api/v1/auth/me` | member | auth.router |
| GET | `/api/v1/auth/me/ai-usage` | member | auth.router |
| GET | `/api/v1/auth/me/export` | member | auth.router |
| PUT | `/api/v1/auth/me/photo` | member | auth.router |
| POST | `/api/v1/auth/mfa/disable` | member | auth.mfa |
| POST | `/api/v1/auth/mfa/enable` | member | auth.mfa |
| POST | `/api/v1/auth/mfa/setup` | member | auth.mfa |
| GET | `/api/v1/auth/mfa/status` | member | auth.mfa |
| POST | `/api/v1/auth/mfa/verify` | member | auth.mfa |
| PATCH | `/api/v1/auth/role` | member | auth.router |
| GET | `/api/v1/auth/users/{user_id}/photo` | public | auth.router |
| POST | `/api/v1/auth/workos/authorize` | public | auth.workos_router |
| POST | `/api/v1/auth/workos/callback` | public | auth.workos_router |
| GET | `/api/v1/auth/workos/config` | public | auth.workos_router |
| POST | `/api/v1/auth/workos/logout` | public | auth.workos_router |
| POST | `/api/v1/auth/workos/magic-auth/send` | public | auth.workos_router |
| POST | `/api/v1/auth/workos/magic-auth/verify` | public | auth.workos_router |
| POST | `/api/v1/auth/workos/refresh` | public | auth.workos_router |
| POST | `/api/v1/billing/badges` | member | billing.router |
| GET | `/api/v1/billing/branding/me` | member | billing.router |
| PUT | `/api/v1/billing/branding/me` | member | billing.router |
| POST | `/api/v1/billing/branding/me/testimonials` | member | billing.router |
| DELETE | `/api/v1/billing/branding/me/testimonials/{testimonial_id}` | member | billing.router |
| PUT | `/api/v1/billing/branding/me/testimonials/{testimonial_id}` | member | billing.router |
| GET | `/api/v1/billing/branding/{company_id}` | public | billing.router |
| GET | `/api/v1/billing/candidates` | member | billing.router |
| GET | `/api/v1/billing/catalog` | public | billing.router |
| POST | `/api/v1/billing/checkout` | member | billing.router |
| POST | `/api/v1/billing/jobs/{job_id}/feature` | member | billing.router |
| POST | `/api/v1/billing/jobs/{job_id}/social-boost` | member | billing.router |
| POST | `/api/v1/billing/jobs/{job_id}/urgent` | member | billing.router |
| GET | `/api/v1/billing/me` | member | billing.router |
| GET | `/api/v1/billing/messages/quote` | member | billing.router |
| POST | `/api/v1/billing/messages/spend` | member | billing.router |
| GET | `/api/v1/billing/placements/jobs` | public | billing.router |
| GET | `/api/v1/billing/placements/profiles` | public | billing.router |
| POST | `/api/v1/billing/placements/sponsored/{campaign_id}/click` | optional | billing.router |
| POST | `/api/v1/billing/portal` | member | billing.router |
| GET | `/api/v1/billing/referral` | member | billing.router |
| POST | `/api/v1/billing/referral/claim` | member | billing.router |
| GET | `/api/v1/billing/sponsored` | member | billing.router |
| POST | `/api/v1/billing/sponsored` | member | billing.router |
| PATCH | `/api/v1/billing/sponsored/{campaign_id}` | member | billing.router |
| GET | `/api/v1/blocks` | member | network.router |
| POST | `/api/v1/blocks` | member | network.router |
| DELETE | `/api/v1/blocks/{user_id}` | member | network.router |
| GET | `/api/v1/browser/bookmarks` | member | browser.library |
| POST | `/api/v1/browser/bookmarks` | member | browser.library |
| DELETE | `/api/v1/browser/bookmarks/{bookmark_id}` | member | browser.library |
| PATCH | `/api/v1/browser/bookmarks/{bookmark_id}` | member | browser.library |
| GET | `/api/v1/browser/downloads` | member | browser.library |
| POST | `/api/v1/browser/downloads` | member | browser.library |
| DELETE | `/api/v1/browser/downloads/{download_id}` | member | browser.library |
| DELETE | `/api/v1/browser/history` | member | browser.library |
| GET | `/api/v1/browser/history` | member | browser.library |
| POST | `/api/v1/browser/history` | member | browser.library |
| DELETE | `/api/v1/browser/history/{entry_id}` | member | browser.library |
| GET | `/api/v1/browser/view` | public | browser.router |
| POST | `/api/v1/browser/views` | member | browser.router |
| GET | `/api/v1/channels` | member | channels.router |
| POST | `/api/v1/channels` | member | channels.router |
| DELETE | `/api/v1/channels/{channel_id}/canvas` | member | channels.router |
| GET | `/api/v1/channels/{channel_id}/canvas` | member | channels.router |
| PUT | `/api/v1/channels/{channel_id}/canvas` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/huddle` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/members` | member | channels.router |
| DELETE | `/api/v1/channels/{channel_id}/members/{user_id}` | member | channels.router |
| GET | `/api/v1/channels/{channel_id}/messages` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/messages` | member | channels.router |
| DELETE | `/api/v1/channels/{channel_id}/messages/{message_id}` | member | channels.router |
| PATCH | `/api/v1/channels/{channel_id}/messages/{message_id}` | member | channels.router |
| GET | `/api/v1/channels/{channel_id}/messages/{message_id}/attachments/{node_id}/download` | member | channels.router |
| DELETE | `/api/v1/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | member | channels.router |
| PUT | `/api/v1/channels/{channel_id}/messages/{message_id}/reactions/{emoji}` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/mute` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/notifications` | member | channels.router |
| POST | `/api/v1/channels/{channel_id}/read` | member | channels.router |
| GET | `/api/v1/channels/{channel_id}/search` | member | channels.router |
| GET | `/api/v1/channels/{channel_id}/threads` | member | channels.router |
| GET | `/api/v1/companies/following` | member | companies.router |
| GET | `/api/v1/companies/me` | member | companies.router |
| POST | `/api/v1/companies/me` | member | companies.router |
| PUT | `/api/v1/companies/me` | member | companies.router |
| GET | `/api/v1/companies/me/hiring-summary` | member | companies.router |
| GET | `/api/v1/companies/public` | optional | companies.router |
| GET | `/api/v1/companies/{company_id}` | public | companies.router |
| DELETE | `/api/v1/companies/{company_id}/follow` | member | companies.router |
| GET | `/api/v1/companies/{company_id}/follow` | optional | companies.router |
| PUT | `/api/v1/companies/{company_id}/follow` | member | companies.router |
| GET | `/api/v1/connections` | member | network.router |
| POST | `/api/v1/connections` | member | network.router |
| GET | `/api/v1/connections/suggestions` | member | network.router |
| DELETE | `/api/v1/connections/{connection_id}` | member | network.router |
| PATCH | `/api/v1/connections/{connection_id}` | member | network.router |
| POST | `/api/v1/contacts/google/authorize` | member | network.contacts |
| POST | `/api/v1/contacts/google/import` | member | network.contacts |
| GET | `/api/v1/contacts/google/status` | member | network.contacts |
| POST | `/api/v1/contacts/invites` | member | network.contacts |
| GET | `/api/v1/contacts/stop` | public | network.contacts |
| POST | `/api/v1/contacts/stop` | public | network.contacts |
| POST | `/api/v1/contracts` | member | contracts.router |
| GET | `/api/v1/contracts/me` | member | contracts.router |
| GET | `/api/v1/contracts/{contract_id}` | member | contracts.router |
| PATCH | `/api/v1/contracts/{contract_id}` | member | contracts.router |
| POST | `/api/v1/contracts/{contract_id}/complete` | member | contracts.router |
| GET | `/api/v1/contracts/{contract_id}/deliverables` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/deliverables/code` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/deliverables/demo` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/deliverables/document` | member | deliverables.router |
| GET | `/api/v1/contracts/{contract_id}/deliverables/{deliverable_id}/download` | member | deliverables.router |
| GET | `/api/v1/contracts/{contract_id}/deliverables/{deliverable_id}/preview` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/deliverables/{deliverable_id}/review` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/deliverables/{deliverable_id}/withdraw` | member | deliverables.router |
| POST | `/api/v1/contracts/{contract_id}/milestones` | member | contracts.router |
| PATCH | `/api/v1/contracts/{contract_id}/milestones/{milestone_id}/status` | member | contracts.router |
| POST | `/api/v1/contracts/{contract_id}/sign` | member | contracts.router |
| POST | `/api/v1/contracts/{contract_id}/terminate` | member | contracts.router |
| GET | `/api/v1/conversations` | member | network.router |
| POST | `/api/v1/conversations` | member | network.router |
| GET | `/api/v1/conversations/unread-count` | member | network.router |
| GET | `/api/v1/conversations/{conversation_id}/messages` | member | network.router |
| POST | `/api/v1/conversations/{conversation_id}/messages` | member | network.router |
| GET | `/api/v1/conversations/{conversation_id}/messages/{message_id}/attachments/{node_id}/download` | member | network.router |
| GET | `/api/v1/documents` | member | documents.router |
| POST | `/api/v1/documents` | member | documents.router |
| POST | `/api/v1/documents/links/resolve` | member | documents.router |
| DELETE | `/api/v1/documents/{doc_id}` | member | documents.router |
| GET | `/api/v1/documents/{doc_id}` | member | documents.router |
| PUT | `/api/v1/documents/{doc_id}` | member | documents.router |
| GET | `/api/v1/documents/{doc_id}/comments` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/comments` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/comments/{comment_id}/resolve` | member | documents.router |
| GET | `/api/v1/documents/{doc_id}/links` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/links` | member | documents.router |
| DELETE | `/api/v1/documents/{doc_id}/links/{link_id}` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/presence` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/review` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/review/{review_id}` | member | documents.router |
| GET | `/api/v1/documents/{doc_id}/shares` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/shares` | member | documents.router |
| DELETE | `/api/v1/documents/{doc_id}/shares/{user_id}` | member | documents.router |
| GET | `/api/v1/documents/{doc_id}/versions` | member | documents.router |
| POST | `/api/v1/documents/{doc_id}/versions/{version}/restore` | member | documents.router |
| POST | `/api/v1/endorsements` | member | endorsements.router |
| GET | `/api/v1/endorsements/{user_id}` | member | endorsements.router |
| DELETE | `/api/v1/endorsements/{user_id}/{skill}` | member | endorsements.router |
| GET | `/api/v1/engineers` | public | engineers.router |
| GET | `/api/v1/engineers/me` | member | engineers.router |
| POST | `/api/v1/engineers/me` | member | engineers.router |
| PUT | `/api/v1/engineers/me` | member | engineers.router |
| POST | `/api/v1/engineers/me/ai-enhance` | member | engineers.router |
| PUT | `/api/v1/engineers/me/cover` | member | engineers.router |
| POST | `/api/v1/engineers/me/resume` | member | engineers.router |
| GET | `/api/v1/engineers/search` | public | engineers.router |
| GET | `/api/v1/engineers/{profile_id}` | optional | engineers.router |
| GET | `/api/v1/engineers/{profile_id}/cover` | public | engineers.router |
| GET | `/api/v1/events` | optional | events.router |
| POST | `/api/v1/events` | member | events.router |
| GET | `/api/v1/events/{event_id}` | optional | events.router |
| PATCH | `/api/v1/events/{event_id}` | member | events.router |
| PUT | `/api/v1/events/{event_id}/rsvp` | member | events.router |
| GET | `/api/v1/files` | member | files.router |
| POST | `/api/v1/files/folders` | member | files.router |
| GET | `/api/v1/files/quota` | member | files.router |
| GET | `/api/v1/files/shared/{token}` | public | files.router |
| GET | `/api/v1/files/tags` | member | files.router |
| POST | `/api/v1/files/upload` | member | files.router |
| DELETE | `/api/v1/files/{node_id}` | member | files.router |
| GET | `/api/v1/files/{node_id}` | member | files.router |
| PATCH | `/api/v1/files/{node_id}` | member | files.router |
| GET | `/api/v1/files/{node_id}/comments` | member | files.router |
| POST | `/api/v1/files/{node_id}/comments` | member | files.router |
| POST | `/api/v1/files/{node_id}/content` | member | files.router |
| POST | `/api/v1/files/{node_id}/copy` | member | files.router |
| GET | `/api/v1/files/{node_id}/download` | member | files.router |
| DELETE | `/api/v1/files/{node_id}/permanent` | member | files.router |
| GET | `/api/v1/files/{node_id}/preview` | member | files.router |
| POST | `/api/v1/files/{node_id}/restore` | member | files.router |
| GET | `/api/v1/files/{node_id}/reviews` | member | files.router |
| POST | `/api/v1/files/{node_id}/reviews` | member | files.router |
| POST | `/api/v1/files/{node_id}/reviews/{review_id}/decision` | member | files.router |
| GET | `/api/v1/files/{node_id}/shares` | member | files.router |
| POST | `/api/v1/files/{node_id}/shares` | member | files.router |
| DELETE | `/api/v1/files/{node_id}/shares/{share_id}` | member | files.router |
| DELETE | `/api/v1/files/{node_id}/star` | member | files.router |
| PUT | `/api/v1/files/{node_id}/star` | member | files.router |
| PUT | `/api/v1/files/{node_id}/tags` | member | files.router |
| GET | `/api/v1/files/{node_id}/versions` | member | files.router |
| POST | `/api/v1/files/{node_id}/versions/{version}/restore` | member | files.router |
| GET | `/api/v1/github/callback` | public | github.router |
| POST | `/api/v1/github/connect` | member | github.router |
| DELETE | `/api/v1/github/connection` | member | github.router |
| GET | `/api/v1/github/repos` | member | github.router |
| GET | `/api/v1/github/repos/{owner}/{repo}/commits` | member | github.router |
| GET | `/api/v1/github/status` | member | github.router |
| GET | `/api/v1/groups` | member | groups.router |
| POST | `/api/v1/groups` | member | groups.router |
| GET | `/api/v1/groups/me/joined` | member | groups.router |
| DELETE | `/api/v1/groups/{group_id}` | member | groups.router |
| GET | `/api/v1/groups/{group_id}` | member | groups.router |
| PATCH | `/api/v1/groups/{group_id}` | member | groups.router |
| POST | `/api/v1/groups/{group_id}/join` | member | groups.router |
| POST | `/api/v1/groups/{group_id}/leave` | member | groups.router |
| GET | `/api/v1/groups/{group_id}/members` | member | groups.router |
| PATCH | `/api/v1/groups/{group_id}/members/{user_id}/role` | member | groups.router |
| PATCH | `/api/v1/groups/{group_id}/members/{user_id}/status` | member | groups.router |
| GET | `/api/v1/groups/{group_id}/membership` | member | groups.router |
| GET | `/api/v1/groups/{group_id}/membership-requests` | member | groups.router |
| DELETE | `/api/v1/groups/{group_id}/membership-requests/{user_id}` | member | groups.router |
| GET | `/api/v1/groups/{group_id}/posts` | member | groups.router |
| POST | `/api/v1/groups/{group_id}/posts` | member | groups.router |
| DELETE | `/api/v1/groups/{group_id}/posts/{post_id}` | member | groups.router |
| GET | `/api/v1/health` | public | app.core.health |
| GET | `/api/v1/health/dependencies` | admin | app.core.health |
| GET | `/api/v1/health/ingestion` | public | app.core.health |
| GET | `/api/v1/health/live` | public | app.core.health |
| GET | `/api/v1/health/ready` | public | app.core.health |
| GET | `/api/v1/health/version` | public | app.core.health |
| GET | `/api/v1/invites` | member | network.router |
| POST | `/api/v1/invites` | member | network.router |
| POST | `/api/v1/invites/accept/{token}` | member | network.router |
| GET | `/api/v1/invites/resolve/{token}` | public | network.router |
| DELETE | `/api/v1/invites/{invite_id}` | member | network.router |
| GET | `/api/v1/jobs` | optional | jobs.router |
| POST | `/api/v1/jobs` | member | jobs.router |
| GET | `/api/v1/jobs/company` | member | jobs.router |
| GET | `/api/v1/jobs/company/{company_id}` | optional | jobs.router |
| GET | `/api/v1/jobs/employers` | public | jobs.router |
| GET | `/api/v1/jobs/employers/{slug}` | public | jobs.router |
| GET | `/api/v1/jobs/facets` | optional | jobs.router |
| GET | `/api/v1/jobs/landing-count` | public | jobs.router |
| GET | `/api/v1/jobs/landing-stats` | public | jobs.router |
| GET | `/api/v1/jobs/preferences/me` | member | jobs.preferences_router |
| PUT | `/api/v1/jobs/preferences/me` | member | jobs.preferences_router |
| GET | `/api/v1/jobs/preferences/me/summary` | member | jobs.preferences_router |
| GET | `/api/v1/jobs/saved-searches` | member | jobs.saved_searches |
| POST | `/api/v1/jobs/saved-searches` | member | jobs.saved_searches |
| DELETE | `/api/v1/jobs/saved-searches/{search_id}` | member | jobs.saved_searches |
| PATCH | `/api/v1/jobs/saved-searches/{search_id}` | member | jobs.saved_searches |
| GET | `/api/v1/jobs/sitemap-bucket` | public | jobs.router |
| GET | `/api/v1/jobs/sitemap-entries` | public | jobs.router |
| POST | `/api/v1/jobs/sync` | admin | jobs.router |
| GET | `/api/v1/jobs/{job_id}` | optional | jobs.router |
| PATCH | `/api/v1/jobs/{job_id}` | member | jobs.router |
| GET | `/api/v1/jobs/{job_id}/availability` | public | jobs.router |
| GET | `/api/v1/matching/candidates/{job_id}` | member | matching.router |
| GET | `/api/v1/matching/jobs/{job_id}` | member | matching.router |
| GET | `/api/v1/matching/recommendations` | member | matching.router |
| PATCH | `/api/v1/matching/{match_id}/status` | member | matching.router |
| GET | `/api/v1/meetings` | member | meetings.router |
| POST | `/api/v1/meetings` | member | meetings.router |
| GET | `/api/v1/meetings/recordings` | member | meetings.router |
| GET | `/api/v1/meetings/{meeting_id}` | member | meetings.router |
| PATCH | `/api/v1/meetings/{meeting_id}` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/admission` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/admission/{user_id}` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/cancel` | member | meetings.router |
| GET | `/api/v1/meetings/{meeting_id}/join` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/participants` | member | meetings.router |
| DELETE | `/api/v1/meetings/{meeting_id}/participants/{user_id}` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/recordings` | member | meetings.router |
| DELETE | `/api/v1/meetings/{meeting_id}/recordings/{recording_id}` | member | meetings.router |
| GET | `/api/v1/meetings/{meeting_id}/recordings/{recording_id}/download` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/respond` | member | meetings.router |
| PUT | `/api/v1/meetings/{meeting_id}/security` | member | meetings.router |
| GET | `/api/v1/meetings/{meeting_id}/signals` | member | meetings.router |
| POST | `/api/v1/meetings/{meeting_id}/signals` | member | meetings.router |
| GET | `/api/v1/moderation/reports` | admin | admin.moderation_router |
| POST | `/api/v1/moderation/reports` | member | admin.moderation_router |
| PATCH | `/api/v1/moderation/reports/{report_id}` | admin | admin.moderation_router |
| GET | `/api/v1/notifications` | member | notifications.router |
| GET | `/api/v1/notifications/preferences` | member | notifications.router |
| PUT | `/api/v1/notifications/preferences` | member | notifications.router |
| GET | `/api/v1/notifications/push/config` | member | notifications.router |
| DELETE | `/api/v1/notifications/push/subscriptions` | member | notifications.router |
| POST | `/api/v1/notifications/push/subscriptions` | member | notifications.router |
| PATCH | `/api/v1/notifications/read-all` | member | notifications.router |
| GET | `/api/v1/notifications/unread-count` | member | notifications.router |
| PATCH | `/api/v1/notifications/{notification_id}/read` | member | notifications.router |
| POST | `/api/v1/ops/backups/report` | public | admin.backup_router |
| POST | `/api/v1/ops/sentry-webhook` | public | admin.sentry_webhook |
| POST | `/api/v1/ops/uptime-hook` | public | admin.backup_router |
| POST | `/api/v1/organisations/invitations/{member_id}/accept` | member | companies.members_router |
| POST | `/api/v1/organisations/invitations/{member_id}/decline` | member | companies.members_router |
| GET | `/api/v1/organisations/memberships/me` | member | companies.members_router |
| GET | `/api/v1/organisations/{company_id}/audit` | member | companies.members_router |
| GET | `/api/v1/organisations/{company_id}/members` | member | companies.members_router |
| POST | `/api/v1/organisations/{company_id}/members` | member | companies.members_router |
| DELETE | `/api/v1/organisations/{company_id}/members/{member_id}` | member | companies.members_router |
| PATCH | `/api/v1/organisations/{company_id}/members/{member_id}` | member | companies.members_router |
| GET | `/api/v1/organisations/{company_id}/seats` | member | companies.members_router |
| POST | `/api/v1/payments/escrow` | member | payments.router |
| GET | `/api/v1/payments/transactions` | member | payments.router |
| GET | `/api/v1/payments/wallet` | member | payments.router |
| POST | `/api/v1/payments/webhooks/stripe` | public | payments.router |
| POST | `/api/v1/payments/{payment_id}/refund` | member | payments.router |
| POST | `/api/v1/payments/{payment_id}/release` | member | payments.router |
| GET | `/api/v1/projects` | member | projects.router |
| POST | `/api/v1/projects` | member | projects.router |
| PATCH | `/api/v1/projects/ledger/{entry_id}/void` | member | projects.router |
| POST | `/api/v1/projects/milestones` | member | projects.router |
| PATCH | `/api/v1/projects/milestones/{milestone_id}/status` | member | projects.router |
| GET | `/api/v1/projects/my-offers` | member | projects.router |
| GET | `/api/v1/projects/my-tasks` | member | projects.router |
| PATCH | `/api/v1/projects/payments/{payment_id}/refund` | member | projects.router |
| PATCH | `/api/v1/projects/payments/{payment_id}/release` | member | projects.router |
| GET | `/api/v1/projects/reputation/{user_id}` | member | projects.router |
| GET | `/api/v1/projects/sprints/{sprint_id}/burndown` | member | projects.planning |
| POST | `/api/v1/projects/sprints/{sprint_id}/complete` | member | projects.router |
| POST | `/api/v1/projects/sprints/{sprint_id}/start` | member | projects.router |
| POST | `/api/v1/projects/submissions/{submission_id}/ai-review` | member | projects.router |
| PATCH | `/api/v1/projects/submissions/{submission_id}/review` | member | projects.router |
| GET | `/api/v1/projects/task-offers` | member | projects.router |
| PATCH | `/api/v1/projects/task-offers/{offer_id}` | member | projects.router |
| PATCH | `/api/v1/projects/task-offers/{offer_id}/cancel` | member | projects.router |
| POST | `/api/v1/projects/tasks` | member | projects.router |
| PATCH | `/api/v1/projects/tasks/{task_id}` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/comments` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/dependencies` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/ledger` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/offers` | member | projects.router |
| GET | `/api/v1/projects/tasks/{task_id}/sub-items` | member | projects.planning |
| POST | `/api/v1/projects/tasks/{task_id}/sub-items` | member | projects.planning |
| DELETE | `/api/v1/projects/tasks/{task_id}/sub-items/{item_id}` | member | projects.planning |
| PATCH | `/api/v1/projects/tasks/{task_id}/sub-items/{item_id}` | member | projects.planning |
| GET | `/api/v1/projects/tasks/{task_id}/submissions` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/submissions` | member | projects.router |
| DELETE | `/api/v1/projects/tasks/{task_id}/watch` | member | projects.router |
| POST | `/api/v1/projects/tasks/{task_id}/watch` | member | projects.router |
| GET | `/api/v1/projects/{project_id}` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/activity` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/ai-report` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/ai/documentation` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/ai/progress-summary` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/ai/risk-analysis` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/approve-plan` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/demos` | member | projects.demos |
| POST | `/api/v1/projects/{project_id}/demos` | member | projects.demos |
| POST | `/api/v1/projects/{project_id}/demos/{demo_id}/review` | member | projects.demos |
| GET | `/api/v1/projects/{project_id}/demos/{demo_id}/view` | member | projects.demos |
| POST | `/api/v1/projects/{project_id}/demos/{demo_id}/withdraw` | member | projects.demos |
| GET | `/api/v1/projects/{project_id}/ledger` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/milestones` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/payments` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/payments/escrow` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/plan` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/releases` | member | projects.planning |
| POST | `/api/v1/projects/{project_id}/releases` | member | projects.planning |
| PATCH | `/api/v1/projects/{project_id}/releases/{release_id}` | member | projects.planning |
| GET | `/api/v1/projects/{project_id}/reviews` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/reviews` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/sprints` | member | projects.router |
| POST | `/api/v1/projects/{project_id}/sprints` | member | projects.router |
| PATCH | `/api/v1/projects/{project_id}/status` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/tasks` | member | projects.router |
| GET | `/api/v1/projects/{project_id}/workspace` | member | projects.workspace |
| GET | `/api/v1/public/posts/{post_id}` | public | seo.router |
| GET | `/api/v1/public/sitemap-counts` | public | seo.router |
| GET | `/api/v1/public/sitemap-entries` | public | seo.router |
| POST | `/api/v1/quality/batch-evaluate` | member | quality.router |
| GET | `/api/v1/quality/dashboard` | member | quality.router |
| POST | `/api/v1/quality/evaluate` | member | quality.router |
| GET | `/api/v1/quality/health` | public | quality.router |
| POST | `/api/v1/quality/review-code` | member | quality.router |
| GET | `/api/v1/saved-jobs` | member | saved_jobs.router |
| DELETE | `/api/v1/saved-jobs/{job_id}` | member | saved_jobs.router |
| POST | `/api/v1/saved-jobs/{job_id}` | member | saved_jobs.router |
| GET | `/api/v1/search` | optional | search.router |
| POST | `/api/v1/slack/commands` | public | slack.router |
| POST | `/api/v1/slack/interactions` | public | slack.router |
| GET | `/api/v1/social/companies/{company_id}/posts` | optional | social.router |
| POST | `/api/v1/social/companies/{company_id}/posts` | member | social.router |
| GET | `/api/v1/social/external` | public | social.router |
| DELETE | `/api/v1/social/external/{item_id}` | admin | social.router |
| POST | `/api/v1/social/external/{item_id}/report` | member | social.router |
| GET | `/api/v1/social/feed` | member | social.router |
| POST | `/api/v1/social/posts` | member | social.router |
| GET | `/api/v1/social/posts/public` | member | social.router |
| DELETE | `/api/v1/social/posts/{post_id}` | member | social.router |
| GET | `/api/v1/social/posts/{post_id}` | member | social.router |
| PATCH | `/api/v1/social/posts/{post_id}` | member | social.router |
| GET | `/api/v1/social/posts/{post_id}/comments` | member | social.router |
| POST | `/api/v1/social/posts/{post_id}/comments` | member | social.router |
| DELETE | `/api/v1/social/posts/{post_id}/comments/{comment_id}` | member | social.router |
| GET | `/api/v1/social/posts/{post_id}/image` | public | social.router |
| POST | `/api/v1/social/posts/{post_id}/like` | member | social.router |
| DELETE | `/api/v1/social/posts/{post_id}/reaction` | member | social.router |
| PUT | `/api/v1/social/posts/{post_id}/reaction` | member | social.router |
| GET | `/api/v1/social/stream` | optional | social.router |
| GET | `/api/v1/social/stream/public` | public | social.router |
| GET | `/api/v1/social/topics` | member | social.router |
| PUT | `/api/v1/social/topics` | member | social.router |
| GET | `/api/v1/support/tickets` | member | support.router |
| POST | `/api/v1/support/tickets` | member | support.router |
| GET | `/api/v1/support/tickets/{ticket_id}` | member | support.router |
| POST | `/api/v1/support/tickets/{ticket_id}/close` | member | support.router |
| POST | `/api/v1/support/tickets/{ticket_id}/messages` | member | support.router |
| POST | `/api/v1/trust/reviews` | member | trust.router |
| GET | `/api/v1/trust/reviews/{user_id}` | optional | trust.router |
| GET | `/api/v1/trust/scores/{user_id}` | optional | trust.router |
| GET | `/api/v1/trust/verifications` | admin | trust.router |
| POST | `/api/v1/trust/verifications` | member | trust.router |
| GET | `/api/v1/trust/verifications/{user_id}` | optional | trust.router |
| PATCH | `/api/v1/trust/verifications/{verification_id}/review` | admin | trust.router |
| GET | `/health` | public | app.core.health |
| GET | `/health/dependencies` | admin | app.core.health |
| GET | `/health/ingestion` | public | app.core.health |
| GET | `/health/live` | public | app.core.health |
| GET | `/health/ready` | public | app.core.health |
| GET | `/health/version` | public | app.core.health |
