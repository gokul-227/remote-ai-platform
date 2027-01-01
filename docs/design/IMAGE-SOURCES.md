# Image sources

Every picture in the product is drawn for it. There are **no photographs, stock images or
third-party illustrations**, so there is nothing to license or credit.

| What | Where | Source |
| --- | --- | --- |
| Page-head and hero scenes (jobs, people, groups, events, work, files, help, pricing, not found, …) | `apps/web/src/components/Art.tsx` | Original inline SVG, drawn in code for this product |
| Empty-state pictures | same component, chosen by `artForIcon` | Original inline SVG |
| Category colours on chips, tiles and initials | `tools/brand/tokens.json` (`cat-*`) → generated `brand-tokens.css` | Design tokens |
| Logo and app icons | `tools/brand/` | Product's own brand assets |

## Rules for new pictures

- Draw them with the primitives in `Art.tsx`, filled only from `var(--rap-…)` tokens so they follow
  light and dark themes. No hard-coded colours, no `id` attributes (pages may show several scenes).
- No drawings of real people, no real company logos, no invented numbers inside the pictures.
- Pictures are decorative: render them with `aria-hidden`; the heading next to them carries the meaning.
- If a photograph is ever needed, use a CC0 source, keep it small (WebP, under 80 KB) and add a row
  here with the original link and licence.
