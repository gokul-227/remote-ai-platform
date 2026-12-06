# Admin (staff console) route inventory

Source: `apps/admin/src/console/Console.tsx` (static Next.js export, documented host admin.remoteaiplatform.com; dev console dev.admin.remoteaiplatform.com). Screens are keys in the console catalogue; access requires role `ADMIN` enforced by the API (`/api/v1/admin/*`).

**Hostname check:** the plan mentions `admin.remoteauplatform.com`; the repo and deploy config use `admin.remoteaiplatform.com`. Treat the latter as correct unless the owner says otherwise.

| Section | Group | Key | Label |
|---|---|---|---|
| Dashboard | — | `overview` | Operations overview |
| User Management | Users | `users` | User directory |
| User Management | Users | `staff` | Staff & roles |
| User Management | Organisations | `companies` | Company directory |
| User Management | Trust | `verifications` | Identity verification |
| Trust & Safety | Moderation | `reports` | Review queue |
| Trust & Safety | Moderation | `decisions` | Moderation history |
| Trust & Safety | Enforcement | `restricted` | Restricted accounts |
| Marketplace | Jobs | `jobs` | Job listings |
| Marketplace | Jobs | `sources` | Job sources |
| Marketplace | Jobs | `background` | Background processing |
| Marketplace | Freelancing | `contracts` | Contracts |
| Delivery Operations | Delivery | `portfolio` | Project portfolio |
| Delivery Operations | Delivery | `operations` | Platform operations |
| Billing & Revenue | Billing | `revenue` | Revenue |
| Billing & Revenue | Billing | `purchases` | Purchases & refunds |
| Billing & Revenue | Billing | `subscriptions` | Subscriptions |
| Billing & Revenue | Billing | `entitlements` | Entitlements |
| Billing & Revenue | Billing | `prices` | Prices |
| Customer Support | Tickets | `tickets` | Ticket queue |
| Customer Support | Tickets | `mytickets` | My assigned tickets |
| Customer Support | Tickets | `resolved` | Resolved tickets |
| AI & Automation | Usage | `ai` | AI usage & allowances |
| AI & Automation | Usage | `assistant` | Assistant activity |
| Platform Configuration | Settings | `flags` | Feature flags |
| Platform Configuration | Settings | `integrations` | Integrations |
| Platform Configuration | Settings | `announcements` | Announcements |
| Platform Configuration | Health | `status` | System status |
| Platform Configuration | Health | `deploy` | Deploy & containers |
| Platform Configuration | Health | `incidents` | Incidents |
| Platform Configuration | Health | `inventory` | Operations inventory |
| Platform Configuration | Health | `catalogue` | Service catalogue |
| Platform Configuration | Health | `backups` | Backups |
| Platform Configuration | Health | `usage` | Usage & limits |
| Platform Configuration | Health | `google` | Google search |
| Compliance & Audit | Audit | `audit` | Audit log |
| Compliance & Audit | Audit | `security` | Security events |
