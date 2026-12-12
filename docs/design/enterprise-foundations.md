# Enterprise foundations

Phase 3 foundations extend the existing blue/white identity. These are shared, opt-in design
variables, not a screen redesign. Existing palette, theme, spacing, radius, shadow, topbar and
safe-area values are preserved. No route, component contract or global selector changes here.

## Source and generation

Edit `tools/brand/tokens.json`, then run from the repository root:

```sh
node tools/brand/generate.mjs --tokens-only
node tools/brand/generate.mjs --check
```

The first command writes only `apps/web/src/figma/brand-tokens.css` and
`apps/admin/src/app/brand-tokens.css`. The second checks their exact generated contents without
writing files; stale or missing output fails. Both work without the raster/font dependencies.
The full generator additionally regenerates brand assets and requires `sharp` and `opentype.js`.
Do not hand-edit generated CSS. The web output also retains its existing Tailwind v4 color,
font-family, radius and shadow mappings. New scales are CSS variables; no new Tailwind utilities
or global typography rules are introduced.

## Color and surfaces

Keep the current brand blue `#0866FF`, white surfaces, Inter UI family, 8px control radius,
12px card radius, and existing theme values. Use semantic `--rap-primary`, `--rap-on-primary`,
`--rap-bg`, `--rap-surface`, `--rap-text`, `--rap-text-2`, `--rap-border`, `--rap-focus`,
`--rap-success-text`, `--rap-warning-text` and `--rap-danger-text` for UI roles. Brand artwork
may use palette primitives such as `--rap-blue` and `--rap-navy`. Dark overrides remain scoped
to `:root[data-theme="dark"]`; these foundation scales are shared across both themes.
Do not assume arbitrary status colors are suitable for body text on every surface.

## Typography

All names below have the `--rap-font-` prefix. Sizes use rem to respect the root font size;
pixel equivalents assume the browser default of 16px, not a required root override.

| Suffix | Value | Intended use |
| --- | --- | --- |
| sans | Inter, system-ui, -apple-system, 'Segoe UI', sans-serif | UI family; does not load a font |
| weight-regular / weight-medium / weight-semibold / weight-bold | 400 / 500 / 600 / 700 | Body / labels / headings / selective emphasis |
| size-caption | 0.75rem (12px) | Supplemental metadata |
| size-label | 0.8125rem (13px) | Compact labels |
| size-body-sm | 0.875rem (14px) | Dense tables, secondary body |
| size-body | 0.9375rem (15px) | Default professional-work UI body |
| size-body-lg | 1rem (16px) | Reading and form entry |
| size-heading-sm | 1.125rem (18px) | Card headings |
| size-heading-md | 1.25rem (20px) | Section headings |
| size-heading-lg | clamp(1.375rem, 1.125rem + 1vw, 1.75rem) | Page headings, 22–28px at default root |
| size-display | clamp(1.75rem, 1.25rem + 2vw, 2.5rem) | Occasional introductory heading, 28–40px |
| line-tight / line-heading / line-body / line-relaxed | 1.2 / 1.3 / 1.5 / 1.65 | Unitless line heights |
| tracking-heading / tracking-body | -0.02em / 0em | Heading / body letter spacing |
| numbers | tabular-nums | `font-variant-numeric` for aligned figures |

Use semantic heading elements independently of visual size. Keep labels and metadata readable;
do not truncate essential instructions or errors. The admin stylesheet currently overrides
`--rap-font-sans` with its system stack: declaring these shared tokens does not replace that choice.

## Spacing and responsive layout

`--rap-space-*` remains a 4px rhythm, with a 2px half-step for fine adjustments.
Existing steps retain their values; additions fill gaps without changing current layout.

| Suffix | 0 | 0-5 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 10 | 12 | 14 | 16 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Value (px) | 0 | 2 | 4 | 8 | 12 | 16 | 20 | 24 | 28 | 32 | 40 | 48 | 56 | 64 |

Use `--rap-space-0-5` for the half-step (the name deliberately avoids a decimal escape).
Prefer 8–12px control gaps, 16–24px card padding and 24–40px section separation, adjusted to
content density. The following `--rap-layout-*` variables provide optional layout defaults:

| Suffix | Value | Use |
| --- | --- | --- |
| content-narrow / content-standard / content-wide | 40rem / 64rem / 80rem | Max widths for forms / work views / broad workspaces |
| reading-width | 65ch | Long-form text measure |
| page-gutter | clamp(1rem, 2vw, 2rem) | Responsive inline page padding |
| card-padding | clamp(1rem, 1.5vw, 1.5rem) | Responsive card padding |
| section-gap | clamp(1.5rem, 3vw, 2.5rem) | Responsive vertical section gap |
| grid-gap | clamp(0.75rem, 1.5vw, 1.5rem) | Responsive grid gap |
| touch-target | 44px | Minimum intended interactive hit area |

`--rap-breakpoint-sm/md/lg/xl/2xl` are 640/768/1024/1280/1536px reference values.
CSS custom properties **cannot** be used in media-query conditions. Use the corresponding
literal in CSS queries (or read the JSON at build time); these are not automatic Tailwind
breakpoint registrations. Existing screens may use different breakpoints and are not migrated.
Choose layout changes based on content fit; do not force three columns or a fixed width on mobile.
Combine max-width with `width: 100%`, `min-width: 0`, border-box sizing and wrapping as appropriate.

## Motion

`--rap-duration-instant/fast/normal/slow` are 0/120/180/240ms. Use fast for control feedback,
normal for a menu, and slow only when a spatial transition helps orientation.
`--rap-ease-standard` is `cubic-bezier(0.2, 0, 0, 1)`, `--rap-ease-enter` is
`cubic-bezier(0, 0, 0, 1)`, and `--rap-ease-exit` is `cubic-bezier(0.4, 0, 1, 1)`.
Animate explicit properties such as opacity or transform; avoid `transition: all`.

The generated `prefers-reduced-motion: reduce` block sets every duration token to `0ms`.
Consumers must use these tokens for that behavior to apply. Existing hardcoded animations,
JavaScript animation durations and motion-library settings still need their own preference
handling. Never depend on an animation completion event for an essential state change.

## Layering

| Token | Value | Role |
| --- | --- | --- |
| --rap-z-base | 0 | Normal content |
| --rap-z-raised | 1 | Local raised content |
| --rap-z-sticky | 20 | Sticky content headers |
| --rap-z-navigation | 30 | Global navigation |
| --rap-z-dropdown | 40 | Navigation menus |
| --rap-z-backdrop | 50 | Modal scrim |
| --rap-z-dialog | 60 | Modal or modal drawer |
| --rap-z-popover | 70 | Popovers above dialogs |
| --rap-z-toast | 80 | Transient feedback |
| --rap-z-tooltip | 90 | Tooltip layer |

These are a shared ordering convention for new consumers, not a migration of every current
z-index. Use portals into a common stacking context for overlays; a high z-index cannot escape
an ancestor stacking context or outrank the browser top layer. Native dialogs/popovers still
need correct focus, dismissal and accessible naming.

## Example adoption

```css
.work-section {
  width: 100%;
  max-width: var(--rap-layout-content-standard);
  min-width: 0;
  box-sizing: border-box;
  margin-inline: auto;
  padding-inline: var(--rap-layout-page-gutter);
  display: grid;
  gap: var(--rap-layout-section-gap);
}
.work-section h1 {
  font-family: var(--rap-font-sans);
  font-size: var(--rap-font-size-heading-lg);
  font-weight: var(--rap-font-weight-semibold);
  line-height: var(--rap-font-line-heading);
  letter-spacing: var(--rap-font-tracking-heading);
}
.work-control {
  transition: background-color var(--rap-duration-fast) var(--rap-ease-standard);
}
```

Adopt in shared primitives and individual screens only within their approved work units.
Check wrapping, text zoom, narrow viewports, keyboard focus, light/dark contrast, stacking and
reduced motion when a consumer changes. Token availability alone does not establish screen
accessibility or completion of the broader Phase 3 component work.
