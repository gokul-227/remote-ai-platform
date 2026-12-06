# Existing design system

There is no component library; UI is built from a small kit plus a large global stylesheet.

| Asset | Evidence | Notes |
|---|---|---|
| Tokens | `tools/brand/tokens.json` → generated `apps/web/src/figma/brand-tokens.css` (153 lines, shared with admin) | Blue/white palette (`--rap-primary #0866ff`, `--rap-bg #f0f2f5`), radii 8/12/pill, two shadows, Inter. Light + dark. |
| Theme | `theme.ts`, `theme_boot.ts` (pre-paint script in `app/layout.tsx`) | light/dark/system, tested in `theme.test.ts` |
| Kit | `rap_kit.tsx` (421 lines): `Ic`, `Av`, `Btn`, `Card`, `Tag`, `Notice`, `Tabs`, `Modal` (+`useDialogFocus`), `Field`, `inputCls`, `TableScroll`, `Bar/Bars/Spark/Stars` | Good base; not used uniformly |
| Global CSS | `index.css` 5,897 lines; `v2-page`, `v2-page-head`, `rap-*` shell classes | `css_coverage.test.ts` guards unused classes |
| Shell | `rap_shell.tsx`: top-bar section tabs, left section rail with groups, menu launcher, create menu, assistant dock, mobile drawer | |
| Reference research | `docs/design/reference-ui-spec.md`, `reference-feature-inventory.md` (2026-11-23) | Already measured density/contrast targets — reuse for Phase 3 |
| Admin | `apps/admin/src/console/kit.tsx`, `icons.tsx` | Separate kit; duplicates web primitives |

## Inconsistencies found (counts from source)
- 1,003 `text/bg/border-slate-*` utilities in screens. These are **remapped to tokens** in `index.css` (slate 50–100 surfaces, 200–300 borders, 400–600 secondary text, 700+ text), so theming works; the cost is readability (a `slate-600` and `slate-500` render identically) and no enforced type/spacing scale.
- 38 inline `style={{}}`, 12 hard-coded hex colours in TSX.
- Breakpoints are ad hoc: 560, 639, 760, 900, 1024 px all used in `index.css`.
- Two parallel component kits (web `rap_kit.tsx`, admin `kit.tsx`), though both read the same generated tokens.
- 362 `<button>` elements; many screens hand-roll buttons instead of `Btn`.
