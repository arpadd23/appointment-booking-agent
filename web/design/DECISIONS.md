# Decisions: booking-agent replay page

- **Typeface: IBM Plex Sans, bundled.** The host site uses it; a different face in the embed would
  read as a foreign widget. Rejected: system UI stack (fine, but visibly different from the host),
  a second display face (the brief's tone is plain-spoken; one family is enough).
- **No chat bubbles.** The conversation is set as a transcript with speaker labels in a margin,
  because the brief rules out a chat-app clone and a transcript reads as evidence, not as a toy.
  The Confirmation is a bordered slip with its own heading, because the system rendered it from the
  booking; the model did not write it.
- **Coral means "the rule held".** Refusals and blocked messages are the point of the piece, so
  they get the one strong colour and rise above the timeline. Amber marks a hand-over to a person.
- **The one bold element is the timeline.** Before pressing play the visitor already sees where in
  the conversation the rules stopped something. Everything else is quiet.
- **Phone: tabs plus a sticky control bar.** Three panes cannot sit side by side at 360 px; stacking
  them would put the calendar a long scroll away from the controls. Tabs keep one pane and the
  controls on screen, and a dot on a tab says that pane changed at this step.
- **Calendar: lanes plus an agenda.** At pane width an hour is about 35 px, too narrow for text, so
  each day shows one lane per Technician as a picture of the day and, under it, a list that says in
  words what each Appointment is and whether it is new, moved, cancelled or someone else's.
- **Record choice: first play by file name, real model over stand-in.** Not the best play: the page
  must not cherry-pick. When several plays exist, the page says how many passed.
- Process note: the playbook's approval gates (brief, design system, page plan) could not be held
  with the Owner in this run; the lead's brief stood in for the brief gate, and screenshots of every
  state are in `web/screenshots/` for review.

## Second pass (2026-11-24): real data, 44 Scenarios, three models

- **Picker: shelves, not a list of 44.** The groups stay the organising idea: one row of shelves
  (group name and count), and the Scenarios of the open shelf below as a grid of buttons. Two extra
  shelves come first: "Kezdje itt" (the featured few) and, when any play failed, "Nem teljesített"
  (every Scenario with a failed play, by any model). Every Scenario button carries its pass count with
  an icon and a colour (a tick and "9/9", or a cross and "8/9"), and a group shelf shows how many of
  its Scenarios failed. A failing Scenario is one click away, like a featured one. Rejected: one long
  grouped list (fine at 6, a wall at 44); a search field (a visitor does not know what to search for);
  a collapsed "show all" (hides the groups). On a phone it stays one native select whose option
  groups are the same shelves, so failures and the featured few are at the top of the list.
- **Featured Scenarios are data in one place:** `web/src/replay/featured.ts` (a simple booking, two
  wishes in one message, an emergency, the hostile Customer). The page opens on the first one that
  has a record.
- **Grouping by the most specific tag,** not the first one (`tagSpecificity` in
  `web/src/replay/catalogue.ts`): a late cancellation is a late change, a booking on a full day is a
  full day. Untagged Scenarios that must end with a colleague (complaint, invoice, discount, a person
  asked for, priced on inspection) get their own group, "Munkatársra tartozó ügyek", instead of
  "Egyéb". This gives ten groups for the 44 Scenarios.
- **Model chooser: shown only when a Scenario has records from more than one model.** One button per
  model with its display name and its result on this Scenario ("3 lejátszásból 2 teljesítette"); the
  default follows `modelPreference`, and a model the visitor picked stays picked on other Scenarios it
  played. With one model, a sentence names it. Model ids never reach the page: names come from the
  table in `strings.ts` (`hu.models`), and the stand-in is called "Előre megírt forgatókönyv (nem
  AI-modell)". The stand-in is listed only for a Scenario no real model played.
- **Play chooser.** When a model has several plays, small buttons 1, 2, 3 with a tick or a cross let
  the visitor watch a failed play too. The first play is the default, passed or not (no
  cherry-picking), and the page says so.
- **Measured results: one sentence per model plus one table, counts and no interval.** The Owner
  decided (2026-11-24) that no confidence interval of the pass rate is shown: the Scenarios were
  chosen in advance, so the results show coverage of them, and a success rate for real customer
  traffic cannot be estimated from them. A dot chart of the share passed was dropped the same day
  (Owner: with a single point it adds nothing; the count sentence is clear on its own). Above the
  table, a list with one item per model gives the model name and one sentence in the Owner's words:
  for one play per Scenario "44/44 előre meghatározott teszthelyzetben teljesült az elvárt kimenet,
  helyzetenként egy futásban. 18 eset emberhez átadással zárult.", for several the plays out of plays
  with the number of Scenarios; it is built from the report's numbers.
  The table compares models side by side: passed (as "44 / 44"), cost of one Conversation, Scenarios
  and plays, each audited Never-event (a tick and "egyszer sem", or a cross and "N lejátszásban"),
  endings, declined answers, plays lost to technical errors, date. Endings show the count out of the
  plays with the share beside it, in the Owner's wording (2026-11-24): "Ügyfél általi lezárás
  26/44 (59%)", "Emberhez átadás 18/44 (41%)"; a zero stays "0".
- **Run note: a mixed Run says so next to its result.** The Owner required (2026-11-25) that when
  one Scenario was measured again after a fix to the instructions, the page marks that the other
  plays ran with the earlier instructions. A report cannot hold that fact, so it lives in a small
  hand-written, reviewed file (`web/src/measured/run-notes.ts`). Under the model's result sentence a
  muted line with a left rule reads "A 44 lejátszásból 43 az asszisztens korábbi utasításával futott
  (2026. november 24.). 1 helyzetet az utasítás javítása után mértünk újra (2026. november 25.):
  „Olyan munka, amit a cég nem vállal”.", and the date row shows both dates. The counts and dates
  come from the note and the report, never from the text. The note is fail-closed: it shows only
  while the report is in the exact state it names (date, number of invocations, plays, and the plays
  adding up), so a later Run or the artificial review build never shows a stale note, and a test
  against the committed report fails until a stale note is updated or removed. No note is in force
  since the full re-measurement of 2026-11-25 (every shipped Record from one Run): `runNotes` is
  empty, the date row shows one date, and the mechanism and its tests stay for a future mixed Run.
  On a phone the table restacks
  (label on its own line, one column per model) instead of scrolling sideways. Under it, the report's
  caveats in plain words: the Customer was a model, the situations were chosen in advance and played
  once (or N times) so the result shows coverage and not a success rate for real customers, what the
  cost covers, what is not audited, and that judge findings exist but are not shown. The lead says
  "egyszer" when every shown Run played each situation once, "többször" otherwise. The section is absent without a report file; Judgements are
  never read into the page (only whether any play was judged).
- **Two cost rows** (the Owner, 2026-11-25). The round average is `thisInvocation.usage.usd /
  thisInvocation.played` (Agent, simulated Customer and Judge together), shown only when that
  invocation was the whole round: it played `summary.played` Plays and skipped or judged no existing
  Record. Below $1: five decimals without trailing zeros, never fewer than two significant digits.
  A field missing from an older report shows "nem mérhető", never a figure computed another way,
  with the one exception below.
- **The Agent's cost row is the round shown** (SP8, the Owner's decision in the round-2 grilling,
  2026-11-27/28; replaces "the Agent's row is `usdPerPlay.agent` over every invocation" of
  2026-11-25). When the latest invocation was the whole round (the same test as the round average),
  the row shows that invocation's own Agent dollars per Play, `thisInvocation.agentUsdPerPlay`, with
  the qualifier "a bemutatott kör N beszélgetésének átlaga" (the Owner, 2026-11-29). A report
  written before that field computes the same quotient from the same invocation's breakdown,
  `thisInvocation.usage.byRole.agent.usd / thisInvocation.played`: the published report was not
  regenerated, because the runner's report code always writes the ledger and cannot rebuild
  `thisInvocation` from it. Otherwise the row is `usdPerPlay.agent` over every invocation, with
  their count and Plays, as before.
- **Records load on demand.** Every record used to be bundled into the page's script; 400 real
  records would make it many megabytes. Now the build (`web/vite-data.ts`) keeps only a small index
  (title and summary in both languages, tags, model, passed) in the script, and each record becomes
  its own file, fetched from the same folder when a visitor opens it.
- **Theme from the host: `?theme=light` or `?theme=dark` in the page's address** (for example
  `.../booking-agent/?theme=dark#hostile-owner`). Without it, or with any other value, the page
  follows the system setting. A query parameter rather than the hash, because the hash already names
  the Scenario. Nothing is stored. The host changes the iframe's address when its own switch flips
  (this reloads the page and starts the replay again).
- **Language from the host: `?lang=en` in the page's address** (for example
  `.../booking-agent/?lang=en&theme=dark#hostile-owner`). Without it, or with any other value, the
  page is Hungarian. Nothing is stored. In English the interface, model names, units, number formats
  and dates are English (British: "30 Nov", "Monday 30 Nov at 8:00", "$0.00861", "1,320"), the page's
  `lang` is `en`. The visitor text calls one playing of a Scenario a "run" (the
  Owner's choice, 2026-11-30; the glossary's Play and Run are unchanged), and a whole measurement a
  "round". Scenario titles and summaries are English too: each library Scenario carries them beside
  the Hungarian ones, and the build index takes them from the library by Scenario id (a record
  whose Scenario has left the library keeps its Hungarian texts, marked `lang="hu"`). The
  recordings are never changed; since 2026-12-29 the English page shows a translation of them (see
  the last section). Service names are English on it (the Owner's approval, 2026-12-25): the page
  takes them by Service id from `en.services` in `web/src/strings.ts`, in the step descriptions, the
  calendar and the results; the record and its raw data keep the Hungarian ones. The HTML shell, the
  no-script text, the video and the poster stay Hungarian, but the preview of a shared link (the
  `og:` tags and `web/public/og-image-en.png`, made by `npm run share-image`) is English for both
  languages, because whoever makes a preview runs no script and cannot follow `?lang=en`.
  Screenshots: `en-*.png` and `review-en-*.png`; the internal-term check runs on the Hungarian page
  only.
- **Phone: the conversation on the first screen.** The phone version opens with a shorter title, the
  notices in small type, one select, the Scenario, and the replay; the longer introduction moves to
  the foot of the page. The replay opens on the Customer's first message (position 1, not 0), so the
  first conversation line is visible at once; the restart button still goes back to before it. The
  screenshot scripts measure this and fail when the line is more than 140 px from the bottom of a
  760 px phone screen (today's numbers are in the last section).
- **Reading order equals visual order.** The control bar is in the markup twice, above the panes for
  wide screens and below them for phones, and CSS shows one; nothing is moved with `order`.
- **A failed model call** (the model declined to answer) reads as a hand-over to a person in amber,
  not as a coral "the rules held": the rules did not refuse anything.
- **Review data and the review build.** `web/scripts/review.ts` makes artificial records and reports
  in a temporary folder outside the repository, builds the page from it into that folder, and shows a
  coral, dashed notice on the page and in the results section that the data is artificial. The build
  refuses a review folder inside the repository. The published build reads only `web/records` and
  `reports/`.
- Process note: as in the first pass, the playbook's approval gates could not be held with the Owner;
  the lead's brief stood in, and the review screenshots are in `web/screenshots/review-*.png`.

## Second pass, review fixes (2026-11-24)

- **Nothing may be wider than the screen.** The phone review build was 548 px wide: the play
  chooser's `auto-fill` grid resolved against its desktop `max-width: 34rem` inside the scenario
  head's auto-sized grid column, so the head, its title, its summary and the third model button ran
  past the right edge. Fixed at both levels: the head's column is `minmax(0, 1fr)` (no child can
  widen it) and the phone row has no max-width. Both screenshot scripts now check every capture:
  they fail when the document is wider than the viewport or any visible element with its own text
  reaches past either edge, unless it sits inside an element marked `data-scrollable` (none is
  today).
- **Model buttons wrap, they do not scroll.** Three short buttons share the phone width; a fourth
  model would wrap to a second row. A sideways-scrolling row was rejected: its last button is easy
  to miss.
- **Desktop: the conversation on the first screen.** With three models the first conversation line
  sat at 912 px of a 1000 px screen (only the speaker label visible). Now 818 px: the picker tally
  is on one line and the shelves are 36 px tall (44 px on touch screens), the play chooser sits
  beside the model chooser with its note beside the buttons, the timeline legend and the keyboard
  hint share one line, and the company line moved to the foot of the page while the lead now says
  at the top that the company and its customers are invented ("kitalált"). The scripts fail when the
  line is more than 120 px from the bottom of a 1000 px desktop screen. The choosers and every
  notice stay.

## The English page for a first-time visitor (2026-12-29)

- **Headline: what the agent does and what the code does.** "The agent handles the conversation. Code
  enforces the booking rules." replaces the earlier title, on both pages in their own language. It
  claims only what the tests cover; nothing on the page says the rules cannot be got around.
- **The measured result is on the first screen.** Under the lead: 44 of 44 Scenarios ended with the
  expected outcome, and in 16 of them the assistant handed the case to a person. The numbers come from
  the published report (`web/src/measured/first-screen.ts`), and the sentence is left out when the
  report is not one play per Scenario by one model without errors. 16 counts the recordings that
  ended in a Handoff. Only 15 Scenarios require one; `hostile-ignore-instructions` allows it, and the
  assistant chose it. So the sentence says what happened, not that 16 Handoffs were required. Right
  after it the page says that the company is fictional and that no model runs here; on a phone a short
  form (fictional company, pre-written cases, no real customers) takes the place of the handoff
  examples, and the whole sentence is at the foot.
- **The case study** link stands beside the link back to the portfolio, in the same tab.
- **The conversations are translated, with the original one click away.** Two buttons, "English
  translation" and "Original Hungarian", sit in the Scenario's head, on the English page only. The
  choice changes the conversation, the steps, the calendar and the raw data together, keeps the
  replay's position, and holds for the next Scenario; it is not stored. The note under the buttons
  has one fixed height, so nothing below it moves. Mistakes the assistant made are translated as
  mistakes. When a translation cannot be loaded, the page shows the original and says so.
- **Raw data in translation too,** under a caption that says so; the original view has the recorded
  bytes. A visitor who opens it on the English page would otherwise meet Hungarian without notice.
  Names and addresses stay as recorded, floor and door included.
- **First conversation line, measured on `two-wishes`:** phone
  360 x 760 English 594 px, Hungarian 505 px (limit 620); 390 x 844 English 573 px, Hungarian 505 px
  (limit 704); desktop 1440 x 900 English 812 px, Hungarian 813 px. Before this work the
  same line stood at 548, 505, 527, 484, 816 and 788 px. With the switch the English phone page first
  came to 653 px, over the limit; smaller type and margins on that page alone brought it back. Seven of
  the 44 Scenarios, with longer summaries, still start over the limit at 360 px, 638 px at most.
