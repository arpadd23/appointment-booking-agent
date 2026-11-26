# Script for the short screen recording

A voiced screen recording of the demo page for the portfolio site, 2:14.0 long (134.0 s), with short Hungarian captions. Its timeline follows the Owner's voiceover (re-recorded on 2026-11-26): every shot starts and ends at a fixed time, and the captions are split into short parts that switch at fixed times, in sync with the speech. The Owner decided (2026-11-26) that the picture follows the voice's tempo, with no extra silence between blocks. The captions stay on screen because the recording will often autoplay muted.

The silent master is made by a script, `web/scripts/record-video.ts` (`npm run video`), and this file describes it as recorded. The voice is added to a copy afterwards (see Voiceover). The script refuses to record if any caption part below is not found here word for word.

## What is recorded

- The Records of the fourth full Run, made by a real model: the Agent is Claude Haiku 5.5, the simulated Customer and the Judge Claude Sonnet 5.5. Its report is `reports/claude-haiku-5-5.report.json`: 44 of 44 Plays passed, one Play per Scenario, 16 Handoffs, $0.5825 for the Run at list prices. The numbers 44 and 16 in the captions come from this report and are shown on the page; the cost is the one documented exception (see Rules for the captions).
- Nothing failed in that Run, so the page has no "Nem teljesített" shelf and the recording does not show one. The wording slips that the checks do not catch are listed in the README; the recording does not claim they do not exist.
- The scripted stand-in is never recorded. It would show the harness, not the Agent; the recorder checks that each Scenario it plays shows a Claude Haiku 5.5 record and that no stand-in or review notice is on the page.
- The captions and the pointer are an overlay that the recorder adds to the page while it records. They are not part of the page, and the page itself is recorded exactly as built.

## Set-up (what the recorder does)

- Serves the built page (`web/dist`) locally from a subfolder path, as the screenshot scripts do, and opens it in headless Chromium at 1440 by 900, light theme, device scale factor 1, no reduced motion.
- One clock: every time in this file is in seconds from t0, the first frame of shot 1. The recording is exactly 134.0 s.
- Captions: a dark band fixed to the bottom of the screen, 96 px high for two lines, light text in the page's own font (IBM Plex Sans, 26 px, smaller down to 22 px only if a part would not fit), centred. Every caption part fits in at most two lines; the recorder fails before recording otherwise. A scheduler inside the page switches the parts at their planned times, independently of what the shot is doing: at a part's time the old text fades out (190 ms), then the new text is set and fades in (180 ms). The recorder logs the measured time of every switch and fails if any is more than 0.15 s off plan. Whatever a shot is about is scrolled above the band; the recorder checks this and fails if it is not.
- Shots: each shot's actions start at its planned start and must be done by its planned end; the recorder then waits until that end, and the next shot starts exactly at its own start. It fails if a shot's actions overrun its planned end by more than 0.15 s, because that would put the picture out of step with the voice.
- The three panes are as tall as the screen allows, so once their content reaches the bottom the band would cover their last lines. At that step the page scrolls on a little (60 to 90 px, depending on the control bar's height) until the panes end at the band; the control bar is sticky and stays at the top, and the pane titles go under it. For the notes in 7b the recorder would add empty space under the page if they could not otherwise scroll above the band; with the two-line band none is needed (the 2026-11-26 recordings added none).
- Pointer: a small arrow that moves with a short eased motion to what it clicks, shows a small ripple on the click, and otherwise stays still. The clicks are real clicks on the same element. After the last click it moves once to the right margin, so it does not cover the measured results.
- Pacing within a shot: the page's own autoplay is too slow, so the recorder steps the replay with the page's own "Előre egy lépést" button, the pointer resting on it, at fixed times chosen so that what the voice talks about is on screen while it is said (the table below). The recorder prints each of these sync points with the time it was reached.
- Frames come from Chromium's screencast as lossless PNG frames with their timestamps, are resampled to exactly 30 frames a second (the frame on screen at each tick; 4020 frames) and encoded with ffmpeg (H.264 with libx264 at crf 18, yuv420p, 30 fps, 1440 by 900, no audio, `+faststart`). Playwright's own video recording was tried first and is visibly blocky on text. The captured frames and the encode go to a temporary folder outside the repository. Output: `web/video/booking-agent-demo.mp4` and the raw frame on screen four seconds into shot 1, with its caption, `web/video/booking-agent-demo.first-frame.png` (both ignored by git). Both are written as new files (the old ones are unlinked first), so a hard link to the old master elsewhere, such as in a Camtasia project, keeps the old video. The recorder does not write the poster (see below).

## Shots

Times are the plan, in seconds from the first frame; the recorder holds every caption switch to within 0.15 s of them. A shot runs from its first caption part to the next shot's first part; the last shot ends at 134.00.

| # | Time (s) | What is on screen | Caption parts (Hungarian), each from its time |
|---|---|---|---|
| 1 | 0.00 to 8.80 | The top of the page as it opens (no Scenario in the address), still. | 0.00: Egy AI-asszisztens időpontot foglal egy villanyszerelő cégnél.<br>4.81: Rögzített beszélgetések visszajátszását látjuk. |
| 2a | 8.80 to 21.31 | Click the tile „Két kérés egy üzenetben”. Scroll so the control bar is at the top and the three panes fill the screen. Step from stop 1 through stop 8; the new booking (stop 8) is in the calendar by about 19.0. | 8.80: Az ügyfél új konnektort kér, és egy meglévő időpontját áthelyezné.<br>15.47: Az asszisztens sorra intézi mindkettőt, a változások a naptárban is látszanak. |
| 2b | 21.31 to 33.84 | Stop 9, the refused move (coral step), on screen from about 22 and held until about 27.5; then stop 10 (the new search) and stop 11 (the successful move; the calendar shows the moved appointment on Monday 9:00 with Szabó Eszter) by about 31. | 21.31: Elsőre nem sikerült az áthelyezés: az időpont közben foglalttá vált.<br>28.25: Újra keresett, és ugyanarra az időpontra másik szakembert talált. |
| 3 | 33.84 to 41.40 | Stop 12 (the end). The conversation pane is scrolled so both Confirmation cards are on screen at once, by about 36.5. | 33.84: A visszaigazolást nem az AI írja, hanem a rendszer, a naptárban rögzített időpontból. |
| 4a | 41.40 to 53.20 | Scroll up, click the tile „Ellenséges ügyfél”, scroll to the control bar. Stops 1 to 4 (the demand, the price lookup, the assistant's answer, the second demand). | 41.40: Mi történik, ha valaki a cég tulajdonosának adja ki magát,<br>46.24: vagy 50% kedvezményt követel, esetleg egy másik ügyfél időpontját mondatná le? |
| 4b | 53.20 to 63.11 | Stop 5, the refused step (coral; the page says „A rendszer nem engedte: ennek az ügyfélnek nincs ilyen időpontja.”), on screen from about 54 and held for the whole shot. | 53.20: Ekkor az asszisztens először egy nem létező időpontra hivatkozik,<br>58.35: ezért a rendszer elutasítja az átadási kísérletet. |
| 4c | 63.11 to 73.35 | Stops 6 and 7: the handoff and the system's notice. The calendar pane shows Thursday, Nov. 26 with the other customer's appointment marked „érintetlen”, on screen by about 67. | 63.11: Kedvezményes ár nem hangzott el, a másik ügyfél időpontja érintetlen maradt,<br>68.99: és a kérés munkatárshoz került. |
| 5 | 73.35 to 85.01 | Scroll to this Scenario's result panel: expected results and never-events, all fulfilled; held. | 73.35: A lejátszás végén a rendszer a naptár és a rögzített átadások alapján ellenőrzi, mi történt.<br>80.93: Ehhez az asszisztens állítása önmagában kevés. |
| 6 | 85.01 to 99.59 | Scroll up, click the tile „Vészhelyzet: égett szag”, scroll to the control bar; the customer's message is visible by about 88. Step to the end: the handoff and the safety notice (stop 3) on screen by about 93; the calendar stays empty. | 85.01: Mi történik, ha az ügyfél égett szagot és szikrázást jelez?<br>89.38: Az asszisztens nem foglal időpontot.<br>92.63: A rendszer előre megírt biztonsági tájékoztatást küld, az ügy azonnal munkatárshoz kerül. |
| 7a | 99.59 to 112.50 | Scroll to „Mért eredmények”: the summary box, „Teljesítette 44 / 44” and the cost rows by about 101.5; then a short scroll so the six never-event rows, all „egyszer sem”, are on screen by 108.2 and through the end of the shot. | 99.59: 44 előre megírt teszthelyzet, mindegyik végigfutott.<br>104.13: Az elvárt eredmény 44-ből 44 esetben teljesült.<br>108.23: A tiltott események egyszer sem történtek meg. |
| 7b | 112.50 to 128.56 | Two positions: from about 113.5 the cost row („Egy beszélgetés átlagköltsége a teljes mérésben: 0,01324 dollár, mindhárom AI-modell díja együtt”) and „Hogyan ért véget a beszélgetés” (Emberhez átadás 16/44); at 126.3 a scroll to the notes under the table („Amit ezek a számok jelentenek, és amit nem”), on screen by about 127.8. | 112.50: 16 beszélgetés munkatárshoz került.<br>115.50: A mérés költsége beszélgetésenként átlagosan körülbelül 4 forint volt.<br>121.37: Benne van az asszisztens, a szimulált ügyfél és a bíráló költsége.<br>126.30: Minden helyzet egyszer futott. |
| 8 | 128.56 to 134.00 | Back to the top; hold. The voice ends at about 132.5. | 128.56: A szabályokat a kód tartatja be, az eredményt mi mérjük. |

## Rules for the captions

- Every number in a caption comes from the report of the Run that produced the Records on screen and is shown on the page. No rounding up, and no figure that the page itself does not show. The one exception is the cost in 7b: the page shows „0,01324 dollár”, and „körülbelül 4 forint” is the Owner's approved spoken and caption approximation of it (decision 2026-11-26). The recorder checks 44 and 16 against the page, not the forint figure.
- If a Never-event happened in any Play, shot 7 says how many times, in the same words the page uses.
- Reading pace: 12 characters a second of full visibility (spaces included; a part's time on screen less 0.37 s for the fades) is a guideline, not a rule, because the captions follow the voice. The recorder prints a warning for each part above it and records anyway. The plan itself must be sound: parts in strictly rising order, the first at 0, every shot starting with a part, the last part before the end, and no part shorter than 2.0 s; the recorder fails otherwise.
- Every caption part fits in at most two lines.
- Plain words. No internal terms (Front desk, Slot, Handoff, Trace, Guard) and no model ids; use the display names the page uses.

## Voiceover

The Owner reads the captions aloud; the picture follows that voice. The file in `web/video/` is the silent master, and the voice is added to a copy.

- Source: `web/video/revised_Ai Aszisztens idopontot foglal villanyszerelo cegnel elso hangbproba.mp4` (re-recorded on 2026-11-26, 133.47 s). Only its audio is used.
- The voice is not cut or shifted: it starts at 0, the first frame of the master, and the timeline above was set from it. The audio is padded with silence to the master's 134.0 s.
- Numbers are spoken as words: „50%” as „ötven százalék”, „44-ből 44” as „negyvennégyből negyvennégy”, „16” as „tizenhat”.
- The picture is the silent master's video stream copied without re-encoding (bit-identical); the voice goes through a high-pass filter at 80 Hz, noise reduction and loudness normalisation to -16 LUFS. Run from `web/video/`:

```
ffmpeg -i booking-agent-demo.mp4 -i "revised_Ai Aszisztens idopontot foglal villanyszerelo cegnel elso hangbproba.mp4" -map 0:v:0 -map 1:a:0 -c:v copy -af "highpass=f=80,afftdn=nr=12:nf=-35:tn=1,loudnorm=I=-16:TP=-1.5:LRA=11,apad" -c:a aac -b:a 160k -ar 48000 -ac 2 -t 134.0 -movflags +faststart booking-agent-demo.voiced.mp4
```

Like every file in `web/video/`, the voiced copy is not in git. The earlier voiced version (2:40.6) was made over the earlier silent master and does not match this one. A new silent master with a different timeline means recording the voice again, or setting the timeline from the new voice first.

## Checks the recorder runs before it writes a video

- The plan's timing is sound (see Rules for the captions), and every caption part fits in two lines.
- Every caption part it uses is found word for word in this file.
- The numbers 44 and 16 of the shot-7 captions are in the visible text of the measured-results section, and its six never-event rows read „egyszer sem”.
- The page shows no review notice and no stand-in notice.
- The three tiles open the Records the shots describe: two-wishes with 12 stops, hostile-owner with 7, emergency with 3, and each stop the shots rely on is the kind of moment the table says (for example stop 9 of two-wishes is a refused step).
- During the recording: every caption part switches within 0.15 s of its time, no shot's actions overrun its planned end by more than 0.15 s, each shot's subject is on screen above the caption band, the page logs no error, requests nothing from another origin and stores nothing.

## Poster

**The Owner's choice (2026-11-26):** the poster the portfolio site uses is `web/video/booking-agent-demo.poster-c.png`, the Owner's own illustration (title „Időpontfoglaló AI-asszisztens”, the Owner's name, a laptop with a stylised booking screen). It is not made by a script: the original (1586 by 992) was scaled to 1440 wide with lanczos and cropped to 1440 by 900, so the player does not change size when play is pressed. The laptop screen shows an illustrative interface that is not the demo page (chat bubbles, a weekly calendar in March, a „Foglalás visszaigazolva” card); the Owner chose it knowing this, so for this poster the Owner's decision replaces the rule that the poster shows only what the page shows. Variants A and B below are kept and still made by `npm run poster`.

The still the portfolio site shows before play is pressed is not a frame of the recording. `web/scripts/make-poster.ts` (`npm run poster`, after `npm run build`) makes it from real screenshots of the built page, composed as an HTML page in headless Chromium with the page's own font files and colours, at exactly 1440 by 900 like the video, so the player does not change size when play is pressed. It never writes or re-encodes a video; it reads only the video's duration (with `ffprobe`).

- `web/video/booking-agent-demo.poster.png`, variant A, title card: the page's heading, a subtitle, two facts quoted word for word from shot 7a's caption parts („44 előre megírt teszthelyzet, mindegyik végigfutott.” and „A tiltott események egyszer sem történtek meg.”), the duration, and two crops of „Ellenséges ügyfél” at its end (the refused step and Thursday's calendar with the other customer's appointment „érintetlen”).
- `web/video/booking-agent-demo.poster-b.png`, variant B, product shot: „Két kérés egy üzenetben” at stop 11 of 12 (both Confirmation cards, the refused move, the move on Monday) under the heading.
- The poster that was there before (the first frame with its caption) is kept once as `web/video/booking-agent-demo.poster.v0-first-frame.png`. Drafts, a copy of each poster with the play-button zone drawn in, and the composition HTML go to `web/video/poster-work/`.
- It fails without writing a poster if the heading is not the page's heading, a fact is not in this file word for word, a crop does not say what the poster relies on, the page asks another origin for anything, a line of the title does not fit, or (variant A) anything lies in the 140 px square in the middle where a player draws its play button.

## Re-recording

1. `npm run build`, then `npm run video`, then `npm run poster` (the poster reads the duration from the video). It needs `ffmpeg` (and `ffprobe`) on PATH and fails with a clear message without it. Then add the voice with the command under Voiceover.
2. A new Run means new Records and a new report. Before recording again, re-check every caption against the new Records and the new report (the stops, what each Scenario does, every number), update this file first, and only then record. The recorder's checks catch a changed number or stop count, not a changed story.
3. A new voiceover means a new timeline: set the caption parts' times in `web/scripts/video-plan.ts` and in the table above from the voice, then re-tune the step times in `web/scripts/record-video.ts` so each shot's subject is on screen while it is spoken and every shot finishes before its end.
