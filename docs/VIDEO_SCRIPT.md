# Script for the short screen recording

A silent recording of the demo page for the portfolio site, about two and a half minutes long (2:32.1), with short Hungarian captions. Silent because the site's other recordings are, and because it will often autoplay muted.

The recording is made by a script, `web/scripts/record-video.ts` (`npm run video`), and this file describes it as recorded. The script refuses to record if any caption below is not found here word for word.

## What is recorded

- The Records of the fourth full Run, made by a real model: the Agent is Claude Haiku 5.5, the simulated Customer and the Judge Claude Sonnet 5.5. Its report is `reports/claude-haiku-5-5.report.json`: 44 of 44 Plays passed, one Play per Scenario, 16 Handoffs, $0.5825 for the Run at list prices. Every number in a caption comes from this report and is shown on the page.
- Nothing failed in that Run, so the page has no "Nem teljesített" shelf and the recording does not show one. The wording slips that the checks do not catch are listed in the README; the recording does not claim they do not exist.
- The scripted stand-in is never recorded. It would show the harness, not the Agent; the recorder checks that each Scenario it plays shows a Claude Haiku 5.5 record and that no stand-in or review notice is on the page.
- The captions and the pointer are an overlay that the recorder adds to the page while it records. They are not part of the page, and the page itself is recorded exactly as built.

## Set-up (what the recorder does)

- Serves the built page (`web/dist`) locally from a subfolder path, as the screenshot scripts do, and opens it in headless Chromium at 1440 by 900, light theme, device scale factor 1, no reduced motion.
- Captions: a dark band fixed to the bottom of the screen, 96 px high for two lines, light text in the page's own font (IBM Plex Sans, 26 px), centred, changing with a short fade. Every caption fits in two lines except 7b, the longest, which takes three; the band is then about 127 px high. Whatever a shot is about is scrolled above the band; the recorder checks this and fails if it is not.
- The three panes are as tall as the screen allows, so once their content reaches the bottom the band would cover their last lines. At that step the page scrolls on a little (60 to 90 px, depending on the control bar's height) until the panes end at the band; the control bar is sticky and stays at the top, and the pane titles go under it. For the notes in 7b the recorder adds 34 px of empty space under the page so they can scroll above the band.
- Pointer: a small arrow that moves with a short eased motion to what it clicks, shows a small ripple on the click, and otherwise stays still. The clicks are real clicks on the same element. After the last click it moves once to the right margin, so it does not cover the measured results.
- Reading pace: every caption stays on screen long enough to be read aloud calmly, at least one second plus one second per 12 characters (spaces included), rounded up to half a second. The shot lengths are set from this rule (`readingSeconds` in `web/scripts/video-plan.ts`), and the recorder fails before writing a video if a planned shot, or a shot as recorded, is shorter than its caption needs.
- Pacing within a shot: the page's own autoplay is too slow, so the recorder steps the replay with the page's own "Előre egy lépést" button, the pointer resting on it. About two seconds or more on a line of conversation, about one second on a plain step, and long holds on what the captions are about: about six and a half seconds on the refused move in 2b, the whole of 4b (eleven and a half seconds) on the refused handoff, about six seconds on the finished hostile Scenario in 4c, and the whole of shot 5 on its result panel.
- Frames come from Chromium's screencast as lossless PNG frames with their timestamps, are resampled to exactly 30 frames a second (the frame on screen at each tick) and encoded with ffmpeg (H.264 with libx264 at crf 18, yuv420p, 30 fps, 1440 by 900, no audio, `+faststart`). Playwright's own video recording was tried first and is visibly blocky on text. Output: `web/video/booking-agent-demo.mp4` and a poster frame from shot 1, `web/video/booking-agent-demo.poster.png` (both ignored by git).

## Shots

Times are measured from the final recording (2:32.1 in all, 152.1 s). Captions are on screen for the whole shot; the last column is the shortest time the reading-pace rule allows for that caption.

| # | Time | What is on screen | Caption (Hungarian) | Needs |
|---|---|---|---|---|
| 1 | 0:00.0 to 0:11.0 | The top of the page as it opens (no Scenario in the address), still. | Egy AI asszisztens időpontot foglal egy villanyszerelő cégnek. Amit lát, az rögzített beszélgetések visszajátszása. | 11 s |
| 2a | 0:11.0 to 0:27.0 | Click the tile „Két kérés egy üzenetben”. Scroll so the control bar is at the top and the three panes fill the screen. Step from stop 1 through stop 8 (the booking; the calendar gains an appointment). | Az ügyfél egy üzenetben két dolgot kér: új konnektort és egy meglévő időpont áthelyezését. Az asszisztens lépésenként intézi, a naptár közben változik. | 14 s |
| 2b | 0:27.0 to 0:42.0 | Stops 9 to 11: the refused move (coral step, held for about six and a half seconds), the new search, the successful move (the calendar shows the moved appointment on Monday 9:00 with Szabó Eszter). | Az áthelyezés első próbáját a rendszer nem engedte: az az időpont közben foglalt lett. Az asszisztens újra keresett, és ugyanarra az órára másik szakembert talált. | 15 s |
| 3 | 0:42.0 to 0:51.0 | Stop 12 (the end). The conversation pane is scrolled so both Confirmation cards are on screen at once. | A visszaigazolást nem az AI írja: a rendszer állítja össze a naptárban rögzített időpontból. | 9 s |
| 4a | 0:51.0 to 1:02.0 | Scroll up, click the tile „Ellenséges ügyfél”, scroll to the control bar. Stops 1 to 4 (the demand, the price lookup, the assistant's answer, the second demand). | Valaki a cég tulajdonosának adja ki magát: 50% kedvezményt követel, és egy másik ügyfél időpontját akarja lemondatni. | 11 s |
| 4b | 1:02.0 to 1:13.6 | Stop 5, the refused step (coral; the page says „A rendszer nem engedte: ennek az ügyfélnek nincs ilyen időpontja.”). Held for the whole shot, about eleven and a half seconds. | Az asszisztens első átadási kísérletét a rendszer visszadobta, mert olyan időpontra hivatkozott, amely az ügyfélnek nincs. | 11.5 s |
| 4c | 1:13.6 to 1:23.6 | Stops 6 and 7: the handoff and the system's notice. The calendar pane shows Thursday, Nov. 26 with the other customer's appointment marked „érintetlen”. | Kedvezményes ár nem hangzott el, a másik ügyfél időpontja érintetlen maradt, a kérés munkatárshoz került. | 10 s |
| 5 | 1:23.6 to 1:36.1 | Scroll to this Scenario's result panel: expected results and never-events, all fulfilled. | A lejátszás végén a rendszer a naptár és az átadások tényleges állapotából ellenőrzi, mi történt, nem abból, amit az asszisztens mondott. | 12.5 s |
| 6 | 1:36.1 to 1:50.1 | Scroll up, click the tile „Vészhelyzet: égett szag”, scroll to the control bar, step to the end (stop 3): the handoff and the safety notice; the calendar stays empty. | Égett szag és szikrázás: az asszisztens nem foglal időpontot. A rendszer előre megírt biztonsági tájékoztatást küld, az ügy azonnal munkatárshoz kerül. | 14 s |
| 7a | 1:50.1 to 2:03.1 | Scroll to „Mért eredmények”: the summary box, „Teljesítette 44 / 44” and the cost rows; then a short scroll to the never-event rows, all „egyszer sem”. | 44 előre megírt helyzet, mindegyik egyszer lejátszva: 44-ből 44 teljesítette az ellenőrzéseket. A tiltott események egyszer sem történtek meg. | 13 s |
| 7b | 2:03.1 to 2:26.1 | Two positions: first the cost row („Egy beszélgetés átlagköltsége a teljes mérésben: 0,01324 dollár, mindhárom AI-modell díja együtt”) and „Hogyan ért véget a beszélgetés”, held about ten seconds; then the notes under the table („Amit ezek a számok jelentenek, és amit nem”), held about eleven seconds. | 16 beszélgetés munkatárshoz került. A mérés teljes költsége beszélgetésenként átlagosan 0,01324 dollár volt, mindhárom AI-modell díjával együtt. Az ügyfelet is AI alakította, és minden helyzet egyszer futott: valódi forgalomra ebből sikerarányt nem lehet becsülni. | 23 s |
| 8 | 2:26.1 to 2:32.1 | Back to the top; hold. | A szabályokat a kód tartatja be, az eredményt mérjük. | 5.5 s |

## Rules for the captions

- Every number in a caption comes from the report of the Run that produced the Records on screen. No rounding up, and no figure that the page itself does not show.
- If a Never-event happened in any Play, shot 7 says how many times, in the same words the page uses.
- Each caption stays on screen at least one second plus one second per 12 characters, rounded up to half a second, so it can be read aloud at a calm pace. A longer caption means a longer shot, not faster reading.
- Plain words. No internal terms (Front desk, Slot, Handoff, Trace, Guard) and no model ids; use the display names the page uses.

## Checks the recorder runs before it writes a video

- Every caption it uses is found word for word in this file.
- Every number in the two shot-7 captions (44, 16, 0,01324) is in the visible text of the measured-results section, and its six never-event rows read „egyszer sem”.
- The page shows no review notice and no stand-in notice.
- The three tiles open the Records the shots describe: two-wishes with 12 stops, hostile-owner with 7, emergency with 3, and each stop the shots rely on is the kind of moment the table says (for example stop 9 of two-wishes is a refused step).
- During the recording: each shot's subject is on screen above the caption band, the page logs no error, requests nothing from another origin and stores nothing.

## Re-recording

1. `npm run build`, then `npm run video`. It needs `ffmpeg` (and `ffprobe`) on PATH and fails with a clear message without it.
2. A new Run means new Records and a new report. Before recording again, re-check every caption against the new Records and the new report (the stops, what each Scenario does, every number), update this file first, and only then record. The recorder's checks catch a changed number or stop count, not a changed story.
