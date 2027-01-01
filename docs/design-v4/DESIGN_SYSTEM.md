# v4 design system — Remote AI Platform

One source of truth: `tools/brand/tokens.json` → `node tools/brand/generate.mjs --tokens-only` writes
`apps/web/src/figma/brand-tokens.css` and `apps/admin/src/app/brand-tokens.css` (`--rap-*`).
`apps/web/src/figma/styles/v4.css` (imported last in `app/layout.tsx`) adds the v4 semantic names,
caps Tailwind's radius/shadow scale and settles shell dimensions.

## Tokens

| Semantic | Light | Dark | `--rap-*` source |
|---|---|---|---|
| `--bg-app` | #F0F2F5 | #1C1C1D | `bg` |
| `--bg-surface` | #FFFFFF | #252728 | `surface` |
| `--bg-hover` (inside cards) | #F2F2F2 | #3A3B3C | `surface-hover` |
| secondary button / soft divider | #E2E5E9 (hover #D8DADF) | #333334 (hover #3A3B3C) | `surface-3`, `surface-pressed` |
| `--bg-input` | #F0F2F5 | #333334 | `surface-2` |
| `--text-primary` | #080809 | #E2E5E9 | `text` |
| `--text-secondary` | #65686C | #B0B3B8 | `text-2` |
| `--text-disabled` | #BCC0C4 | #6A6D71 | – |
| `--divider` | #CED0D4 | #3A3B3C | `border` |
| `--brand` | #0866FF | #0866FF | `primary` |
| `--brand-hover` | #0055DC | #0055DC | `primary-hover` |
| `--brand-tint` | #EBF5FF | rgba(45,136,255,.2) | `primary-soft` |
| `--brand-text` (accent text) | #0064D1 | #5AA7FF | `primary-text` |
| success / warning / danger | #31A24C / #F7B928 / #E41E3F | same | `success`, `warning`, `danger` |

Values follow the owner decision of 2027-01-01 (Facebook-style look, own logo); `brand-tokens.test.ts`
pins them. Contrast checked: white on #0866FF 4.8:1; #0064D1 on #EBF5FF 5.1:1; #65686C on #F0F2F5 4.99:1;
#5AA7FF on #252728 6.0:1.

Logo: the owner's file `tools/brand/source/Remote-AI-Platform.png` (left half light theme, right half dark
theme). `node tools/brand/generate.mjs` cuts each half out of its flat background without redrawing or
recolouring anything and writes `public/brand/logo-{light,dark}-{40,80,192,512}.{webp,png}`, the favicons,
apple-touch and maskable icons, the e-mail header, the share images and the staff console's copies.
`<Brand>` (`src/components/Brand.tsx`) puts both versions in the page and CSS shows the one for the theme.

Type: system stack (`system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`), body 15/20,
scale 12/13/15/17/20/24/28, weights 400/600/700, tabular numbers in tables, badges and `[data-numeric]`.
Spacing 4px grid. Radii: 6 controls (`--radius-control`, Tailwind `rounded-md`), 8 cards/menus
(`rounded-lg`, `rounded-xl`), 12 dialogs (`rounded-2xl`+). Elevation: `--shadow-card`
`0 1px 2px rgba(0,0,0,.2)`, `--shadow-menu` `0 12px 28px rgba(0,0,0,.2), 0 2px 4px rgba(0,0,0,.1)`.
Motion: 150ms ease-out on hover/menus only; `prefers-reduced-motion` turns animation off.
Focus: 2px brand outline, 2px offset, never removed. Icons: lucide-style set in `src/figma/icons.tsx`
(20px nav, 16px inline).

## Shell (`src/figma/rap_shell.tsx`)
- Top bar 56px (48px under 768px): logo 40px, 240px pill search with grouped suggestions, centre tabs
  (Home, Network, Jobs, Work, Workspace) with 3px brand underline, right round 40px buttons: Create,
  All features, Messages, Notifications (badge), Account menu (profile, settings, help, theme, sign out).
- Left rail: Home shows the LinkedIn-style profile card; every other section starts with the person
  (avatar + name), then the section title and its grouped shortcuts (44px rows, 36px icon, selected =
  tint + brand text), then legal footer.
- Right rail (Home and section pages): real cards only (people you may know, jobs, events, contacts).
- Mobile: bottom tab bar (Home, Network, Jobs, Messages, Notifications, Menu), menu opens full-height.

## Components
Existing kit (`src/figma/rap_kit.tsx`, `States.tsx`, `ui/*` where present): `Btn` (primary, gray, soft,
ghost, danger...), `Card`, `Av` (initials/photo, status dot), `Lg` (logo tile), `Tag`, `Field` inputs,
page states (`EmptyState`, `ErrorState` with retry, skeleton loading), `PageHeader`, dialogs with focus
trap (`useDialogFocus`). Workspace launcher tiles (`rap-apps-launch`) name the app AND what it is
(`WORKSPACE_APPS[].kind`: Issue tracker, File manager, Word processor, Spreadsheets, Presentations,
Private web browser, Repositories, Pull request review).

Patterns settled during the AFTER review:
- Tab rows (`SectionTabs` in `rap_workkit.tsx`): wrap on tablet and up; under 768px one row that scrolls
  sideways, and the selected tab is scrolled into view.
- Filter chips (`rap-quick-filters`): filled 36px pills, `aria-pressed` gives the brand tint.
- Assistant composer: one bordered 48px box holding the input and the send button.
- Two-column member pages (profile, company) split only at 1280px and up; below that they stack.
- Breadcrumbs on public pages: plain secondary text links, the current page in primary text.
- Covers are flat brand tint; no SVG art on covers or summary cards.

## Rules
No gradients, glass, decorative illustrations, rainbow accent borders, floating animations or stat
widgets with invented numbers. Empty states say there is nothing yet and offer the next action.
