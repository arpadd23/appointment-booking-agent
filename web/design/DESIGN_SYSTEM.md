# Design system: booking-agent replay page

The page is embedded in arpaddemeter.com, so it borrows that site's ground (paper, slate ink,
IBM Plex Sans, a deep teal for controls) and adds only what this piece needs to say: where the
rules held. Tokens live as CSS custom properties at the top of `web/src/styles.css`.

## Colour

| Role | Light | Dark | Used for |
|---|---|---|---|
| `--bg` paper | `#F7F7F3` | `#11181C` | page background (same as the host site) |
| `--surface` | `#FFFFFF` | `#18232A` | panes, the Confirmation slip |
| `--sunken` | `#EEEEE8` | `#141E23` | calendar tracks, raw data |
| `--ink` | `#1B2A31` | `#E4EAEC` | text |
| `--muted` | `#56656C` | `#9AAAB1` | secondary text (AA on bg and surface) |
| `--line` | `#D6DAD3` | `#2B3840` | hairlines between panes and rows |
| `--accent` teal | `#24576E` | `#86B9D0` | controls, playhead, focus ring, the Agent's voice |
| `--accent-soft` | `#DCEBEE` | `#1D3540` | this Customer's Appointments, the current item |
| `--held` coral | `#A8432C` | `#E89A84` | the rules held: a Refusal, a blocked message |
| `--held-soft` | `#F7E3DC` | `#3A2420` | background of those |
| `--person` amber | `#7A5A12` | `#D9B26A` | a Handoff to a person, the stand-in notice |
| `--person-soft` | `#F4E9CF` | `#30291A` | background of those |
| `--pass` green | `#2D6A4F` | `#8FD3B0` | a passed check, "did not happen" |

Coral is not "error" here: on this page it is the colour of a rule holding. Every coloured state
also carries a word and an icon, never colour alone. A failed play is the one other use of coral
(a cross, the word, and the count), because it too is something a reviewer must see at once; a
dashed coral box is reserved for the review-build notice that its data is artificial.

Theme: the dark values apply when the system asks for dark, unless the address says `?theme=light`;
`?theme=dark` applies them on any system. `main.tsx` sets `data-theme` on `<html>`.

## Type

IBM Plex Sans, 400 and 600, bundled as woff2 (Latin-1 and Latin-2 subsets, so ő and ű render;
licence `web/src/fonts/OFL-IBM-Plex-Sans.txt`). It is the host site's own face, so the embed does
not change voice. Raw data uses the system monospace.

Scale (ratio 1.2 from 16 px): 13 / 14 / 16 / 19 / 23 / clamp(28-42) for the one h1. Weights: 400
text, 600 headings and labels. Line height 1.5 for text, 1.2 for headings. Prose max 68ch.

Additional steps outside the ratio, with the classes in `web/src/styles.css` that use them:

- 15 px: `.notice-box`, `.shelf`, `.pick-title`, `.caption`, `.slip-body`, `.step-result`,
  `.step-quote`, `.agenda-item`, `.measured-summary-sentence`, and `.summary` below 760 px.
- 12 px: `.raw pre`, `.lane-name`, `.tag`.
- 11 px: `.tick` (the calendar's hour labels).

## Space, radius, shadow

4 px base: 4, 8, 12, 16, 24, 32, 48. Breakpoints: below 760 px one pane at a time (tabs); 760 to
1099 px two columns (conversation and Steps) with the calendar below; from 1100 px three columns.
Wording pairs: where a label needs a full and a short form (model names, tallies), both are in the
markup as `.wide-only` and `.narrow-only` and CSS shows one, so a screen reader reads one.
Radius: 2 px on controls and calendar bars, 6 px on the Confirmation slip (the one object that is a
"document"), none on panes. No shadows except the sticky phone control bar (a 1 px line plus a
faint lift, so it reads as above the content).

## Motion

One designed moment: the newest item in each pane gets a teal marker and the calendar bar that
just changed is outlined. With `prefers-reduced-motion` nothing slides or scrolls smoothly; the
replay still advances, because the visitor started it.

## Components

Buttons (icon plus hidden label, 44 px targets on touch), the picker (shelves with an underline for
the open one, Scenario buttons with a pass count; the selected one gets a teal inset bar and the soft
teal ground), the model chooser (one button per model with its tally; a teal underline marks the
chosen one) and the play chooser (small numbered buttons, a failed play dashed in coral), the
measured-results summary (one list item per model: the model name emphasised and the result
sentence, such as "44/44 ...", in ink; no chart) and its table (row labels muted, values in ink, ticks and
crosses with words), the timeline (a native range input over
a row of marks, one per Stop, shaped by kind: refusals and blocked messages rise above the line),
Step entries with a tone rail, the Confirmation slip, notices, the calendar (one lane per
Technician per day, an agenda list under it), the result lists with pass and fail words.
