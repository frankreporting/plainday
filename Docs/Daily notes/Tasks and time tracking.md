---
publish: true
---
```markdown
- [x] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]] [[2026-09-18|🚩 9/18]] [[Draft homepage wireframes|⋯]]
	- 9:15am - 11:15am: mobile layout
	- 11:15am - 11:45am: 🆓 redid the nav after misreading my own notes
- [x] Plan the catalog shoot [[Kestrel Fall Catalog|⭕]]
	- 1:00pm - 1:50pm: call sheet
	- 2:00pm - 3:05pm: shot list
	- [x] [[Shot list for catalog]]
- [x] Redo the hero crop I got wrong 🆓 [[Kestrel Outfitters 2026|⭕]]
	- 10:00am - 10:40am
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
```

- Tasks come after the events, in the order they were added. Schedule adds new arrivals at the end of the top list (see *The periodic notes*).
- **Time entries** are sub-bullets under a task: a range like `- 9:15am - 11:15am`, optionally followed by `: what you did`. An open range (`- 1:50pm - `) is a running clock.
- **A time entry under a task marks it "worked on."** That keeps the task's line on its day when Schedule moves the task (see *What Schedule does to a line*).
- **Only time directly under a top-level task or event counts,** in a daily note: a checklist or event line at the left edge. A time entry anywhere else counts nowhere and isn't listed: under a plain bullet, under a task or event that's under a plain bullet, or with nothing above it. So a time typed in a list of notes is just text. The commands still work on a task under a plain bullet, so the timer can write an entry there that counts nowhere. What does get listed is something that looks like time with its format off, such as a missing `pm`.
- **A nested task is part of the task above it.** A checklist line nested under a task (or under an event, with plain bullets between or not) belongs to it, in every note: its day, its project and its time are its task's. It can have a deadline and a note of its own: `	- [ ] Pick a hero image for each category [[2026-09-25|🚩 9/25]] [[Pick a hero image for each category|⋯]]`.
	- ***Due date* and *Add note* act on the nested task you're on,** and on a plain bullet or a time entry, on the nearest task line above it. Its task's deadline and note are left alone.
	- **Its note is filed in its task's project,** and moves there with its task. The nested line gets no ⭕. Its deadline can be any day, later than its task's too: nothing compares the two.
	- **A day or a project of its own makes it a task of its own:** *Schedule* on it sends just that line to another day (see *Schedule a nested task*), and *Add project link* on it, or *Move to project* on its note, picking another project than its task's, moves it out from under its task (see *Add project link*).
	- ***Toggle time entry*** and ***Toggle non-billable*** run on it, or on any line under the task but a time entry, act on the line at the top of the nest.
- **Time goes under the task, never under a nested task:** a nested task has no time or project of its own (see *A nested task is part of the task above it*, above). Note what the time was for after the entry's colon, as the catalog shoot above does. A nested task can link a note in its text, like the shot list. An entry under a nested task doesn't count, and the report lists it as a Problem: move it up under its task, or outdent the nested task into a task of its own. Counting it too would give you a right total and no reason to fix the line.
- Lines nested under a time entry (`- Invoiced under 9/30`) are notes about it, not entries. A single time (`- 9:30am`) is an event's end time, not an entry. An end earlier than a pm start runs past midnight: `- 10:30pm - 1:15am`.
- Ranges under events count the same as ranges under tasks.
- **An ended event counts, and is checked for overlaps.** With the sync's end line under it and no ranges of its own, its start-to-end span is an entry: its hours count (Unassigned when nothing on the line names a project, so busy personal events add to Total and never to Billable), and work logged during a busy event shows under Problems. Free (ℹ️), all-day, `[-]` and `[>]` events never count and never overlap anything, and an event that hasn't ended yet counts for nothing.
- *Toggle time entry* (`⌘T`) types the times for you.

**Where the system works: three folders.** The daily, weekly, monthly and yearly notes (where *Settings → Plainday → Folders → Periodic notes* says they are), and every note in `Projects` and the `Inbox` (as *Settings → Plainday → Folders* names them), are the system's. On a line anywhere else (a person note in `Reference`, a note at the top of the vault), *Schedule*, *Due date*, *Add note*, *Add project link* and *Toggle non-billable* change nothing and say so: "Plainday only acts on periodic notes or notes in the Projects or Inbox folders. If you think you're seeing this message in error, check your periodic note and folder settings.", or for a note in the archive, "Marlowe Bakery Rebrand is in Archive, where no command works, so nothing changed". A checklist there is a plain checklist, and a task ID on its lines joins no task. The time report also reads `Archive`, for finished projects' time (see *Archived projects*), and the invoice folder. To bring a note in, drag it into `Projects` or the `Inbox`.

**A project outside those folders doesn't count.** A note tagged `#project` or `#area`, a timesheet or an invoice counts only in Plainday's folders: `Projects`, the `Inbox`, `Archive`, the invoice folder and the periodic notes' folders. Drag a project folder anywhere else, and a ⭕ or 🗃️ that links it is listed under Problems on its day, with its time Unassigned: "has a ⭕ linking Garden Club Newsletter, which is outside Projects and Archive, so its time is Unassigned: move the project back into Projects". The error log lists it once, linking the project note, since moving it back fixes every line. An invoice moved out stops counting, so its entries look unbilled and *Invoice* could bill them again; a timesheet moved out isn't updated, and the next report makes a new one beside its project.

**Billable or 🆓.** Time counts as **billable** only when it's someone's to bill: the entry belongs to a project, that project isn't `non-billable`, and there's no 🆓 on it. Everything else goes in the **🆓** column. Billable is what you could invoice; Total is still every hour worked.

- *Toggle non-billable* adds the 🆓 in the right place, or takes it off: on a time entry, that entry's; on the task or event line, or anything else under it, the line's.
- 🆓 right after the colon, before any note, doesn't bill that entry: `- 11:15am - 11:45am: 🆓` or `- 5:30pm - 6:10pm: 🆓 fixing my own mistake`.
- 🆓 on the task or event line itself, as a word of its own anywhere on the line, makes every entry under it 🆓 (a task worked on all day that you won't bill). On an entry, or after an end line's colon, it applies to that one.
- 🆓 on both a line and an entry under it: the line's covers all its time. Take it off, and the entry keeps its own.
- A 🆓 that isn't a word of its own (`Task🆓`) counts for nothing and is listed under Problems.
- On a billable project, 🆓 is the only thing that frees an hour, so the 🆓 column on a client's row is exactly what you comped them.
- Time with **no project** (errands, exercise, admin) is never billable. It shows as *Unassigned*, and Problems still counts it, so a forgotten project link is visible.
- A project with time on it and **no `rate_type` at all** counts as billable and says so under Problems: billing too much is a mistake you'll notice, invoicing nothing quietly isn't. The demo's Block Party Poster shows this.
