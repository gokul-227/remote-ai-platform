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
| `--brand-text` (accent text) | #0064D1 | #62ABFF | `primary-text` |
| success / warning / danger | #31A24C / #F7B928 / #E41E3F | same | `success`, `warning`, `danger` |

Values follow the owner decision of 2027-01-01 (Facebook-style look, own logo); `brand-tokens.test.ts`
pins them. Contrast checked: white on #0866FF 4.8:1; #0064D1 on #EBF5FF 5.1:1; #65686C on #F0F2F5 4.99:1;
#62ABFF on #252728 6.3:1 and on the hover grey #3A3B3C 4.7:1.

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
Motion (`styles/motion-journey.css`, loaded last): one entrance for cards and rows on every screen (10px rise and
fade, 340ms, 40ms apart, at most 160ms late), one for sheets (16px rise; side panels 24px from the side), and one
press (scale 98%) for buttons, tabs, pills and tappable cards. Transform and opacity only, so nothing shifts the
layout; `prefers-reduced-motion` ends every animation at once and turns the press off.
Focus: 2px brand outline, 2px offset, never removed. Icons: lucide-style set in `src/figma/icons.tsx`
(20px nav, 16px inline).

## Shell (`src/figma/rap_shell.tsx`, styles only in `src/figma/styles/fb-shell.css`)
- Five places, Facebook-style (owner decision 2027-01-01): **Home, Jobs, Work, People, Inbox**, plus the
  account menu. Every old route sits in one place (`catalog`; `shell_places.test.tsx` checks none is lost).
- Top bar 56px, white, `0 2px 4px rgba(0,0,0,.1)`: logo 40px, 240px round search pill (focus opens the white
  panel with a back arrow and recent searches), five 112px icon tabs (filled blue icon and 3px underline on
  the current one; tooltip and accessible name on each), right round 40px buttons: Menu (608px popover:
  every place on the left, the one Create list on the right), Messages and Notifications (360px popovers
  with "See all"; red count badge), account photo with chevron (profile card, Settings and privacy, Help
  and support, Plans and pricing, Display light/dark/automatic, Log out).
- Left panel 360px: Home shows the profile column on the grey page with no card (the member, then 52px
  shortcut rows with 36px round icons, then **Your numbers**); other places show a white panel with the
  place title (24 bold), a round settings button, a blue-soft primary action, then grouped rows (44px,
  36px round icon; current row grey with a blue icon circle). 680-1099px: icons only; right column hidden.
- Right column 360px on Home (people, jobs, news, events, contacts); section pages show their related column
  from 1500px.
- Phones (under 680px): top row with logo and round Create, Search and Messages buttons (36px, 44px touch
  area); bottom tabs Home, Jobs, Work, People, Inbox, Menu (current one blue with a bar); popovers become
  bottom sheets with a grab bar; Menu opens the account menu, places and the current place's screens.

- Staff console (`apps/admin`): same tokens and top bar, 320px left menu, tables, grey pill filters. Its colour
  layer lives in `apps/admin/src/app/energy.css` (owner direction of 2027-01-01, replacing the flat rule below
  for the console): hero gradient blue #0866FF → indigo #4F46E5 → cyan #06B6D4, six category colours (soft,
  strong, gradient) per theme, page heads tinted in the section's colour with a small console picture on the
  right (hidden on phones and when screen actions sit in the head), coloured summary tiles and icon tiles,
  theme-coloured empty-state pictures, and a sign-in hero where white text sits on a scrim (4.5:1 at every
  point). Work lists and tables stay calm.
- Public pages signed out (`PublicChrome.tsx` `SiteNav`, styles in `fb-shell.css`): the same 56px white top
  bar with the 40px logo, a 240px job search pill (a plain GET form to `/remote-jobs`), the main section links
  (one row from 1280px, a scrolling second row below; same links for search engines), **Log in** and
  **Create account**. Signed-out pages stay light.
- Sign-in (`rap_auth.tsx`): product name in blue with its sentence and three points on the left; a 396px card
  on the right with the email field and its button first, "or", the other sign-in buttons, then one green
  **Create new account** (#247A18, white text 5.4:1, darker than the usual green so it passes contrast).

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
widgets with invented numbers. Empty states say there is nothing yet and offer the next action: the card is a strong
gradient in the place's colour with white words (AA in light and dark), the place's own drawing large (the right half on
wide cards, on top on phones; never a stock photo) whose parts float gently unless reduced motion is on, two blurred ghost
cards of the filled page behind it, one sentence and one white 52px button. Every screen has its own scene (payments,
deliveries, reviews, work diary, offers, talent pools and invitations each differ). Loading and error cards use the same
gradient card (`styles/states-journey.css`, scenes in `components/Art.tsx`).
