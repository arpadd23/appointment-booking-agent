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
