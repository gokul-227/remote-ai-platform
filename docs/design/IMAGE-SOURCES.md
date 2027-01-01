# Image sources

Page heads and heroes show real photos of remote work (CC0, listed below). Every other picture is drawn for the
product. Photos set a mood behind a title; none is presented as a member's, a company's or an event's own picture. On cards `photoFor` picks one by topic.

| What | Where | Source |
| --- | --- | --- |
| Scenes on cards and guides (jobs, people, groups, events, work, files, help, pricing, not found, …) | `apps/web/src/components/Art.tsx` | Original inline SVG, drawn in code for this product |
| Empty-state pictures | same component, chosen by `artForIcon` | Original inline SVG |
| Category colours on chips, tiles and initials | `tools/brand/tokens.json` (`cat-*`) → generated `brand-tokens.css` | Design tokens |
| Logo and app icons | `tools/brand/` | Product's own brand assets |

## Photos (CC0: free for commercial use, no attribution required)

| File | Source | Licence |
| --- | --- | --- |
| `apps/web/public/photos/skyline-*.avif` | https://stocksnap.io/photo/home-office-YODJNTOBN9 | CC0 |
| `apps/web/public/photos/screen-*.avif` | https://stocksnap.io/photo/home-office-QUU0AQABSN | CC0 |
| `apps/web/public/photos/boardroom-*.avif` | https://stocksnap.io/photo/office-work-FSU5SG0X4U | CC0 |
| `apps/web/public/photos/towers-*.avif` | https://stocksnap.io/photo/architecture-buildings-ABQ2P11LPW | CC0 |
| `apps/web/public/photos/typing-*.avif` | https://stocksnap.io/photo/laptop-typing-YBKJ1G35EX | CC0 |
| `apps/web/public/photos/signing-*.avif` | https://stocksnap.io/photo/professional-business-4VTDQ367MU | CC0 |
| `apps/web/public/photos/desk-*.avif` | https://stocksnap.io/photo/home-desk-OCBS9JTNWW | CC0 |
| `apps/web/public/photos/lamp-*.avif` | https://stocksnap.io/photo/macbook-computer-JPZDGEMDH3 | CC0 |
| `apps/web/public/photos/blinds-*.avif` | https://stocksnap.io/photo/blue-blinds-DB4QVRZJXC | CC0 |
| `apps/web/public/photos/bright-*.avif` | https://stocksnap.io/photo/home-office-D3OTBIDS9X | CC0 |
| `apps/web/public/photos/plant-*.avif` | https://stocksnap.io/photo/office-work-DB8D7GBTJH | CC0 |
| `apps/web/public/photos/prism-*.avif` | https://stocksnap.io/photo/futuristic-modern-3AW1VXWVFT | CC0 |
| `apps/web/public/photos/swirl-*.avif` | https://stocksnap.io/photo/abstract-paint-BO2LNK630N | CC0 |
| `apps/web/public/photos/palette-*.avif` | https://stocksnap.io/photo/paint-supplies-0BDFNIEMFZ | CC0 |
| `apps/web/public/photos/glass-*.avif` | https://stocksnap.io/photo/building-abstract-EVVAHESWOO | CC0 |
| `apps/web/public/photos/supplies-*.avif` | https://stocksnap.io/photo/office-supplies-SN8RTXD2LL | CC0 |
| `apps/web/public/photos/pair-*.avif` | https://stocksnap.io/photo/people-meeting-9TZTCNKFFC | CC0 |
| `apps/web/public/photos/handshake-*.avif` | https://stocksnap.io/photo/work-business-J5LXKNDREC | CC0 |
| `apps/web/public/photos/notes-*.avif` | https://stocksnap.io/photo/sticky-notes-TA1YQZU9QT | CC0 |
| `apps/web/public/photos/watercolour-*.avif` | https://stocksnap.io/photo/watercolours-paint-B8VXWIYJAZ | CC0 |

## Rules for new pictures

- Draw them with the primitives in `Art.tsx`, filled only from `var(--rap-…)` tokens so they follow
  light and dark themes. No hard-coded colours, no `id` attributes (pages may show several scenes).
- No drawings of real people, no real company logos, no invented numbers inside the pictures.
- Pictures are decorative: render them with `aria-hidden`; the heading next to them carries the meaning.
- Photographs: CC0 only, no recognisable faces, AVIF under 80 KB, and a row above with the original link.
