# Design system

Phase 2 deliverable, 2026-12-12. The index of the product's design system: where each layer lives,
the rules that bind it, and the gaps still open. It does not repeat token values; those are
generated and documented in `docs/design/enterprise-foundations.md`.

Direction (owner decision D-01): Facebook-style look and feel in the existing blue/white identity;
Profile, Jobs and Freelance follow a LinkedIn *structure*. Calm, dense, professional: no decorative
gradients beyond the brand cover, no glass effects, one accent colour.

## 1. Tokens (single source)

| Layer | Source | Generated into | Check |
|---|---|---|---|
| Colour, type, spacing, radius, shadow, motion, layers, breakpoints | `tools/brand/tokens.json` | `apps/web/src/figma/brand-tokens.css`, `apps/admin/src/app/brand-tokens.css` | `node tools/brand/generate.mjs --check` |

Rules: use semantic roles (`--rap-primary`, `--rap-surface`, `--rap-text`, `--rap-text-2`,
`--rap-border`, `--rap-focus`, `--rap-success-text`, `--rap-warning-text`, `--rap-danger-text`), never
raw hex in components. Dark theme overrides live only under `:root[data-theme="dark"]`. Never
hand-edit generated CSS.

## 2. Global styles

`apps/web/src/figma/styles/foundation.css` (focus ring, control sizing, base element styles) plus
one stylesheet per area (`home-account`, `jobs`, `jobs-linkedin`, `network-messages`,
`network-people`, `work-workspace`). **Every `styles/*.css` must be `@import`ed at the top of
`index.css`, after the brand tokens**; an `@import` placed after rules is ignored.

## 3. Components (`apps/web/src/figma/rap_kit.tsx`, `States.tsx`)

| Need | Use | Notes |
|---|---|---|
| Action | `Btn` (`primary`, `outline` soft-blue, `gray`/`line` neutral, `sm`, `icon`, `full`) | 8px radius, 36px (32px compact). One primary action per view. |
| Container | `Card` | 12px radius. Do not nest cards. |
| Page title | `PageHeader` | Every screen has exactly one `h1` (visible or screen-reader only). |
| Status/label | `Tag` | Text, not colour alone, carries meaning. |
| Sections within a view | `Tabs` | WAI-ARIA tabs: tablist, one tab stop, arrow/Home/End (A-12, `29ecb2a`). Pass `label` when the view has more than one tablist. |
| Modal | `Modal` + `useDialogFocus` | Focus in, Tab trapped, Escape closes, focus returns to the opener. Any overlay that covers the page uses the same hook (see job filters, A-11). |
| Form field | `Field` + `inputCls` | Visible label, never placeholder-only. |
| Loading / error / empty | `LoadingState`, `ErrorState`, `EmptyState` (`States.tsx`) | **The only** set: area-specific variants delegate to it. Errors offer a retry; empty states offer the next useful action. |
| Wide tables | `TableScroll` | Labelled horizontal scroll region on small screens. |
| Inline notice | `Notice` | Dismissible, not a toast. |
| Identity | `Av` (person), `Lg` (organisation) | Initials fallback, deterministic colour. |
| Data | `Bar`, `Spark`, `Bars`, `Stars` | Chart colours come from `--rap-chart-*` tokens. |
| Icons | `Ic` | One icon set; size by the `s` prop. |

### Staff console (`apps/admin/src/console/kit.tsx`)

The console has its own small kit on the same tokens; `apps/admin/src/app/globals.css` is its only
stylesheet and sets the canvas, card and text colours for both themes.

| Need | Use |
|---|---|
| Choose a view of a list | `Chips` (inside `FilterBar` `lead`), not a select |
| Sort rows already loaded | `useSort` and its `th()` (aria-sort; blanks last; server-paged lists sort the page shown) |
| Row actions | `RowMenu` |
| Detail or form beside a list | `Drawer` (bottom sheet on phones) |
| Sensitive change | `ReasonDialog`; `confirmWord` for destructive ones, `field` to edit one value |
| Loading, empty, error | `State`, `NoMatches` |
| Waiting-work counts | `useRailCounts` (only figures the API returns) |

Below 640px, tables show as stacked cards: `useCellLabels` copies each column name onto its cells, so a
table needs a header row and its first column should name the record.

## 4. Patterns

- **Navigation:** seven sections in `rap_shell.tsx` (Home, Network, Messages, Jobs, Work,
  Workspace, Account); the section rail names where the member is; top tabs on phones.
- **Lists with detail:** list and detail side by side on desktop, detail as its own view on phones
  (Jobs, Freelance).
- **Filters:** a modal dialog panel (right drawer on desktop, bottom sheet on phones) with a count on
  the trigger button.
- **Destructive actions:** confirm in a `Modal`, never `window.confirm`; say what will be lost.
- **Copy:** "professional", never "engineer"; no escrow, "personal picks" or unverified numbers
  (`claims.test.ts`); workplace type is always named (remote, hybrid, onsite).

## 5. Accessibility baseline

WCAG 2.2 AA is the target. Automated: axe scans in `tests/e2e/tests/responsive.spec.ts` on
professional and organisation screens; unit tests assert roles and focus for dialogs and tabs.
Every interactive element is a real `button`/`a`/input with a `type`, a visible focus ring
(`--rap-focus`) and a 24px minimum target. A manual assistive-technology review has not been done
yet (BASELINE_REPORT.md).

## 6. Responsive

Breakpoints come from the tokens (phone < 768px, tablet, desktop). Verified sizes in E2E:
phone, tablet and desktop (`responsive.spec.ts`, `job-filters.spec.ts`). Complex tools (boards,
sheets, messages) must stay usable on phones: horizontal scroll inside a labelled region, never a
page-level overflow.

## 7. Open gaps

| Gap | Plan |
|---|---|
| Area stylesheets still carry one-off values that should be tokens | Replace as each page is redesigned |
| Large screen modules (eight over 1,700 lines) mix layout and logic | Split per screen during redesign (A-09) |
| No visual-regression baseline | Screenshot crawl per redesigned route (Phase 9 visual QA) |
