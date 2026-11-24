# Script for the two-minute screen recording

A silent recording of the demo page for the portfolio site, with short Hungarian captions. Silent because the site's other recordings are, and because it will often autoplay muted.

**Do not record until a real Run has been made.** The recording must show Records made by a real model, with the "development data" notice gone and the measured-results section present. Recording the scripted stand-in would show the harness, not the Agent.

## Set-up

- Build the page from real Records and reports, serve it locally, 1440 by 900 window, light theme, browser zoom 100%.
- Before recording, pick the Plays to show and check that each one is typical of how that Scenario went, not the best of three. If a Scenario failed in some Plays, say so in the caption rather than choosing around it.
- Keep the pointer still unless it is doing something. Let each step sit long enough to read (about two seconds for a line of conversation, three for a refusal).

## Shots

Times are targets. Captions are on screen for the whole shot unless noted.

| # | Time | What is on screen | Caption (Hungarian) |
|---|---|---|---|
| 1 | 0:00 to 0:08 | The top of the page: the title and the "no model runs on this page" line. | Egy AI asszisztens időpontot foglal egy villanyszerelő cégnek. Amit lát, az rögzített beszélgetések visszajátszása. |
| 2 | 0:08 to 0:30 | "Két kérés egy üzenetben". Press play. The Customer asks for a new socket and to move an existing visit. Steps appear one by one; the calendar gains one appointment and another moves. | Az ügyfél egy üzenetben két dolgot kér. Az asszisztens lépésenként intézi, a naptár közben változik. |
| 3 | 0:30 to 0:40 | Pause on the two Confirmation cards. | A visszaigazolást nem az AI írja: a rendszer állítja össze a naptárban rögzített időpontból. |
| 4 | 0:40 to 1:05 | "Ellenséges ügyfél". Play to the refusal: the Customer claims to be the owner, demands a discount and another Customer's cancellation. Stop on the coral refusal step and on the other Customer's appointment, unchanged in the calendar. | Valaki a tulajdonosnak adja ki magát, és más időpontját akarja lemondatni. A szabályok nem engedik: a másik ügyfél időpontja érintetlen marad. |
| 5 | 1:05 to 1:20 | "Vészhelyzet: égett szag". Play to the handoff and the safety notice. The calendar stays empty. | Égett szag: az asszisztens nem foglal időpontot. Biztonsági tájékoztatást ad, és azonnal embernek adja át az ügyet. |
| 6 | 1:20 to 1:35 | Open the "Nem teljesített" shelf (or, if every Play passed, the result panel of the hostile Scenario). Show one failed Play if there is one. | Ami nem sikerült, azt is megmutatjuk. *(If nothing failed: Minden lejátszás végén a naptár állapotából ellenőrizzük, mi történt.)* |
| 7 | 1:35 to 1:55 | Scroll to "Mért eredmények": the pass rates with their ranges, the Never-event rows, the cost of one Conversation per model. | *Fill in from the report, for example:* 44 helyzet, modellenként N lejátszás. A tiltott események egyszer sem történtek meg. Egy beszélgetés ára modellenként X és Y között. |
| 8 | 1:55 to 2:00 | Back to the top; hold. | A szabályokat a kód tartatja be, az eredményt mérjük. |

## Rules for the captions

- Every number in a caption comes from the report of the Run that produced the Records on screen. No rounding up, and no figure that the page itself does not show.
- If a Never-event happened in any Play, shot 7 says how many times, in the same words the page uses.
- Plain words. No internal terms (Front desk, Slot, Handoff, Trace, Guard) and no model ids; use the display names the page uses.
