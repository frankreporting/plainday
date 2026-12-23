---
publish: true
---
Format: `- [<]`, the start time, **one tab character**, the title. Times are lowercase with no space and no leading zero: `9:00am`, `1:30pm`. An all-day event has `All day` in place of the time, then the same tab. Typed by hand, a space after the time works too: *Add note* and *New event log* read it, and the log gets that start time. The tab is what the calendar sync writes and keeps current.

```markdown
- [<] All day	Farmers market
- [<] 9:00am	Weekly planning
	- 9:30am
- [<] 10:00am	Homepage review with Imogen [[Kestrel Outfitters 2026|⭕]] [[2026-09-14 Homepage review with Imogen|📝]]
	- 10:00am - 10:45am
- [<] 11:30am	Kestrel standup 🆓 [[Kestrel Outfitters 2026|⭕]]
	- 11:50am
- [<] 1:00pm	Call with Rafe Oakes [[Pinecrest Library Brochure|⭕]]
	- 1:30pm: 🆓 quick check-in, not billing it
- [<] 2:00pm	Delivery window for the new monitor ℹ️
	- 4:00pm
- [<] Printer call [[Pinecrest Library Brochure|⭕]] [[2026-09-18 Printer call|📝]]
```

- **Order:** events sit at the top of the checklist. All-day events come first, then timed events in time order. The calendar sync inserts events in that order; Schedule never moves events.
- **An event with notes** gets a log, linked at the end of its line the way a task links its note: `[[2026-09-14 Homepage review with Imogen|📝]]`, a log note named with the day and the title, after the ⭕ for the project it's filed in. The title stays plain text. *Add note* on an event line adds the link, with the daily note's day, and makes the log.
- **A new log writes that link itself.** A log made with *Add note* or *New event log* links the event line whose title matches it (exactly, or else the one line its title is the start of), with a 📝 at the end, and the line's ⭕ set to the project the log is filed in. A log whose event has no line gets `- [<] Title [[Project|⭕]] [[log|📝]]` with no time, after the timed events and above the tasks (the printer call above); a missing daily note is created first. When the calendar later brings that event, the sync adopts the timeless line and gives it, and the log, their times.
- **The line under an event** is its end time (`- 9:30am`), and that's the event's time: once the event has ended, the report counts it from start to end, on the project its ⭕ or 🗃️ link names, else *Unassigned*.
- **Ranges under an event** are its time instead (`- 10:00am - 10:45am`), and the end line is then ignored. An interrupted event has two ranges. A range with a label (`- 10:30am - 12:00pm: prep`) is related work.
- **An event you won't bill** has a 🆓 on its line, after the title and any ℹ️, like the Kestrel standup above. *Toggle non-billable* puts it there, from the event line or its end time. It shows when the line is folded, and travels with the event, like a ⭕.
- **The end line can take a note** after a colon, like a time entry, and a 🆓 right after the colon marks the event too: `- 1:30pm: 🆓 quick check-in, not billing it`. The sync keeps the note when the end time changes, and when the event moves to another day the note goes with it (or stays on the line when it's forwarded).
- **Multi-day events** appear only on their first day.
- **ℹ️** among the links and marks at the end of an event line marks an event you're free during (Free in Google or Outlook; an iCloud event never gets it from the calendar, since iCloud's links don't say): not your time. The sync writes it on a new line when the calendar shows the event as free, and sets it to match whenever the calendar switches the event between free and busy (see *Calendar sync*). The time report never counts a free event and never checks it for overlaps.
- **Didn't go?** Mark the event `[-]` by hand: the report ignores anything but `[<]`, and the sync keeps the line current whatever its box.
- A busy `[<]` event with no end line under it is listed under Problems once it has started ("has no end time under it, so it isn't counted"). One that ends when it starts counts for nothing, quietly. A timed event that ends on another day gets no end line from the sync, unless it only runs past midnight.
