# Free-tier limits and costs

Target cost: zero. Every provider runs on a free tier; a card on file is acceptable where a free tier
requires one. Allowances below were read from the providers' pages in November 2026 — re-check before
relying on them. `cost_guard` (every 6 h) posts to `#costs` at 70 % and 90 %.

| Provider | Use | Free allowance (Nov 2026) | Guard in the product |
| --- | --- | --- | --- |
| Oracle Cloud Always Free | VM (A1 arm64), block volume, Object Storage | A1 up to 2 OCPU / 12 GB (halved in 2026); 200 GB block total; 20 GB object storage; 10 TB egress/month. Idle A1 instances can be reclaimed after 7 days below 20 % CPU/network/memory. | `COST_DISK_PATH`, `COST_STORAGE_LIMIT_GB` (20), `COST_DB_LIMIT_MB` |
| Cloudflare | DNS, proxy, TLS at edge | Free plan | none needed |
| Brevo | Transactional email | 300 emails/day | `COST_EMAIL_DAILY_LIMIT`, `COST_EMAIL_MONTHLY_LIMIT` |
| WorkOS AuthKit | Sign-in | 1M MAU free (enterprise SSO is paid; not used) | — |
| AI providers (Groq, Gemini, OpenRouter, Cerebras, Mistral) | LiteLLM chain | Provider free tiers, rate-limited | Per-member `AI_FREE_CALLS_PER_WEEK` (paid beyond it), platform `AI_GLOBAL_DAILY_TOKENS`; see below |
| GitHub | Code, CI, GHCR | Free for public repositories | — |
| Infisical | Secrets | Free plan | — |
| Slack | Alerts | Free workspace (90-day history) | rate limit per channel |
| GlitchTip, Uptime Kuma | Self-hosted on the VM | VM resources only | — |
| UptimeRobot | Off-VM uptime | 50 monitors, 5-minute interval | — |
| PostHog (EU cloud) | Product analytics, server-side forwarding only | 1M events/month | Off without `POSTHOG_KEY`; one visit / screen / returning-day event per session or day ([analytics/EVENTS.md](../analytics/EVENTS.md#volume-and-cost)) |

## AI providers: can the free chain carry the load?

AI is a paid feature: a free member gets `AI_FREE_CALLS_PER_WEEK` (1) AI call per rolling 7 days, Premium
five times that, and AI credit packs pay for more ([billing](billing.md)). Provider free-tier limits for the
models in `AI_FREE_TIER_CHAIN`, as published by the providers (late 2026; they change often, so check each
console before relying on them):

| Chain entry | Free-tier limit (per account, per model) | Daily capacity at ~3k tokens/call |
| --- | --- | --- |
| `groq/openai/gpt-oss-120b` | 30 req/min, 1,000 req/day, 8k tokens/min, 200k tokens/day | ~65 calls |
| `groq/openai/gpt-oss-20b` | 30 req/min, 1,000 req/day, 8k tokens/min, 200k tokens/day | ~65 calls |
| `gemini/gemini-2.0-flash` | 15 req/min, 200 req/day, 1M tokens/min (model being retired; move to `gemini-2.5-flash-lite`) | ~200 calls |
| `cerebras/llama-3.3-70b` | 30 req/min, 14,400 req/day, 60k tokens/min, 1M tokens/day | ~330 calls |
| `openrouter/meta-llama/llama-3.3-70b-instruct:free` | 20 req/min; 50 req/day (1,000/day once $10 of credit was ever bought) | 50 (1,000) calls |
| `mistral/mistral-small-latest` | Free "Experiment" plan: 1 req/s, 500k tokens/min, 1B tokens/month; requests may be used for training | ~11,000 calls (token-bound) |

A provider is skipped when its key is missing. Production (checked 23 Nov 2026, names only): only
`GROQ_API_KEY` is set; **`GEMINI_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY` and `MISTRAL_API_KEY`
are missing**, so the live chain is the two Groq models: about 400k tokens/day, roughly 130 calls/day.
`AI_GLOBAL_DAILY_TOKENS` (300k) stops the platform before that.

**What 100k members need.** At one free call each per week: ~14,300 calls/day (~10/min average, ~50/min at
peak), about 43M tokens/day at ~3k tokens per call (the assistant prompt carries the tool catalogue).
Premium members add five calls a week each. The whole free chain with every key set is about 13,000
calls/day, almost all of it Mistral's Experiment plan (whose terms allow training on requests), so it does
not carry that load on its own. Options, cheapest first:

1. Set the missing keys (all free) and raise `AI_GLOBAL_DAILY_TOKENS` to what the chain can serve
   (~5M without Mistral). Enough for a few thousand weekly-active members.
2. Put a paid low-cost model first in the chain, e.g. Groq Developer tier `groq/openai/gpt-oss-20b`
   (about $0.075 per 1M input and $0.30 per 1M output tokens) or Gemini paid `gemini-2.5-flash-lite`
   ($0.10 / $0.40). 43M tokens/day costs roughly $5 to $8 a day ($150 to $250 a month), and raise
   `AI_GLOBAL_DAILY_TOKENS` to about 50M. Premium and AI pack revenue pays for it.

Both are owner decisions (keys go into Infisical; the chain is the `AI_FREE_TIER_CHAIN` setting).

## Other caps in code

Upload size and per-user storage quota (`FILES_MAX_UPLOAD_MB`, `FILES_USER_QUOTA_MB`), import per-run caps
(`JOB_SYNC_MAX_PER_SOURCE`), job catalogue size budget (`DATABASE_SIZE_BUDGET_MB`, oldest unapplied
imported jobs make room), push per user per hour, contact invites per day, Google Indexing quota.

## Single-VM risk

No failover. Mitigations: nightly off-host backups, documented rebuild path in the
[incident runbook](incident-runbook.md), workloads that keep the VM above the idle-reclaim threshold.
