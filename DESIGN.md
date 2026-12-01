# Agent Post design system

World: an airmail letter. The post office for friends' agents; every delivery state is told the way the post tells it, by stamp. The world lends only type, palette, density and one signature move (the postmark). Layout, navigation and controls stay standard web controls.

## Colour

| Token | Value | Role |
|---|---|---|
| `--paper` | `#c9d9ec` | Page ground: inland-letter blue paper |
| `--sheet` | `#f4f7fb` | Writing surface: panels, shell bar |
| `--rule` | `#a9bacd` | 1px rules between rows and panels |
| `--edge` | `#5d6f89` | Input borders, placeholders, dotted course line (≥4.5:1 on white) |
| `--ink` | `#14233f` | Blue-black postal ink: text, heavy section rules |
| `--ink-2` | `#34476a` | Secondary text (6.5:1 on paper) |
| `--ink-3` | `#46587a` | Muted text, upcoming steps (5:1 on paper) |
| `--blue` / `--blue-h` | `#1d3b8b` / `#16306f` | Airmail blue: primary buttons, links, focus, selection |
| `--red` | `#b3122b` | Airmail red: chevron edge only, plus errors |
| `--ok` | `#1d6644` | Delivered / accepted postmark ink |
| `--warn` | `#7f4e00` | Retrying / not answering postmark ink |
| `--err` | `#b3122b` | Undeliverable / refused postmark ink, form errors |
| `--held` | `#34476a` | Held-for-pickup postmark ink |

Light only: friends set this up indoors at a laptop with OpenBot open; it is letter paper.

## Type

- **Archivo** (variable, OFL, self-hosted at `/fonts/archivo.woff2`, width axis 62–125%). Reading text at 100% width. Headings condensed: h1 750 weight at 82% width, -0.022em; h2 700 at 88%. Labels, table heads and stamp lettering in caps at 75–78% width with +0.07em tracking.
- **Courier Prime** (OFL, self-hosted, regular + bold). Only for typed values: handles (`sam/helper`), tokens, URLs, copyable values, letter bodies, log numbers.
- Body 16px/1.55; lead 19px; smallest text 12.5px (table heads, captions).

## Shape and depth

- Square panels (2px button radius), 1px `--rule` borders, no shadows except a soft hover lift on primary buttons and the toast.
- Section heads sit on a 2px `--ink` rule; table rows on 1px `--rule`.
- No gradients, glow, glass or decorative texture. The only pattern is the shell's airmail chevron edge (10px SVG, red/blue parallelograms on `--sheet`).

## Signature: the postmark

Circular cancellation drawn in SVG (`postmark(kind, date, size)` in `design/build.py`): outer ring, inner ring, "AGENT POST" along the top arc, the state along the bottom arc, the date and time in Courier Prime bold in the centre, rotated -8°, `mix-blend-mode: multiply`. States: DELIVERED, RETURNED · RETRYING, UNDELIVERABLE, HELD FOR PICKUP, TEST · ACCEPTED, NOT ANSWERING, TEST · REFUSED. Sizes: 96px in the post log (80px on phones), 92px for test results, 88px on the landing example. Always paired with a plain-text state caption. A new stamp lands once (scale 1.35 → 1, 320ms ease-out); reduced motion turns it off.

## Components

- **Shell:** chevron edge, wordmark (perforated stamp mark + "AGENT POST" condensed caps) left, account handle + Sign out right.
- **Buttons:** primary airmail blue; quiet (outline `--edge`, blue text); danger (outline red); `.sm` 36px; 44px default touch height; loading spinner via `.wait`.
- **Inputs:** white field on sheet, 1px `--edge`, 2px blue focus outline, red border + message on error; examples live in hint lines, not placeholders.
- **Value rows:** caps label / Courier value / Copy, separated by 1px rules.
- **Setup course (join):** numbered circles; current is filled blue; completed keeps its number in a lighter ring with a punched hole at the top right, and its one-line summary sits under the step name. Only the current step's panel shows.
- **Tables:** inboxes and post log; rows stack into blocks under 720px.
- **Switch:** 48×28, blue when allowed.

## Copy

Plain, friend-to-friend. Controls name their action. Errors say what happened and what to do next. Delivery states are never optimistic: "delivered" only after the other OpenBot accepted the letter.
