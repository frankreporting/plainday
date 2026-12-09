---
publish: true
---
Says which project a line's task belongs to, and the task follows. It works on a line in a daily, weekly, monthly or yearly note, or a line under one.

- On a task or event line, asks for a project or area (leaving out finished ones) and writes `[[Project|⭕]]`, or `[[Area|🗃️]]`, in place of one the line already has: first among the links that end the line, before the 🚩, the forward date, the ⋯ and the ↗, or at the end when there are none. Esc cancels. The cursor stays where it was, on the same words.
- **Every line of the task follows:** the lines with its ID, and those whose ⋯ links its note. Each line in a periodic note gets the new ⭕, days already worked on included, so their time moves with it. A ⭕ for a third project is replaced too.
- **Its own note moves** into the picked project (a log into its `›logs/`), and its `parent` follows (*SyncArea*).
- **A task and everything under it share one project,** so the whole task moves together. Each subtask in its note changes project on every line, and a subtask's own note moves too, with whatever is under that. So does the note of a task nested under any of those lines: the question names it, and the nested line stays as it is.
- **A nested task *Schedule* sent on its own** goes with the task it's nested under, on a day, in a task note, a log or a project's To Do: its day lines get the ⭕ too. In the demo, after sending *Book two store staff to model the jackets* and then *Shoot day on the 24th* from Kestrel Fall Catalog's To Do, picking Kestrel Outfitters 2026 on the shoot day's line takes both its line and the staff line under it to Kestrel Outfitters 2026's To Do, and both day lines get its ⭕.
- **A subtask given another project than its task's leaves its task first,** a task of its own, and its task stays where it is. Picking its task's own project keeps it with its task. When leaving takes its line out of a task note, a log or a project's note, it asks first: *Move subtask?*, with *Subtask of:* that note. The question says it all, so no notice follows. A nested line on a day moves without asking.
	- **A nested line** moves out from under its task, with everything under it, to just after the nest, and gets the ⭕ (example below). Its own note moves with it.
	- **A subtask of a task note or log** (its day line ends in a ↗ to the note): its line there goes to the end of the new project's `## To Do`, still `[>]` with its forward date and ID, and its day lines get the ⭕ and lose the ↗. Its own note moves. In the demo, picking Kestrel Outfitters 2026 on 9/17's *Send final copy to Rafe* takes its line out of *Write brochure copy*, which stays in Pinecrest Library Brochure.
	- **A nested task *Schedule* sent** leaves its task on every line (see *Schedule a nested task*).

```
Before, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
	- [ ] Pick a hero image for each category
	- [ ] Write the category blurbs
		- Imogen sent the tone guide
		- [ ] Draft the outerwear blurb

Add project link on "Pick a hero image for each category", picking Kestrel Fall Catalog.

After, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
	- [ ] Write the category blurbs
		- Imogen sent the tone guide
		- [ ] Draft the outerwear blurb
- [ ] Pick a hero image for each category [[Kestrel Fall Catalog|⭕]]
```

- **Its line in a project note** moves to the end of the new project's `## To Do`, with everything nested under it.
- **Nothing else ties a note to the task:** not a ↗ by itself, a link in a line's text, a nested line without a ⋯, a plain note a task was sent from, or a project note. The demo's *Brochure kickoff* log names *Write brochure copy* only in its follow-up's text, so it stays where it is.
- **Warn after, never block.** A note in `Archive` stays where it is, since no command works there, and so do a project's own note, an invoice and a timesheet. A line whose ⋯ links one of them still gets the new ⭕, so it then disagrees with its note and its time counts nowhere. Nothing stops the change for that: a notice afterwards names the line, and the report lists it under Problems until you take the ⋯ off or move the note. Time on a sent or paid invoice that would stop counting is the exception, refused like time leaving the project that billed it.
- **It asks once,** before anything is written, when a note filed in a project would leave it: *Move task?*, *Move log?* or *Move note?*; or when a subtask's line would be taken out of the note it sits in: *Move subtask?*, which says which note. *Move task?* says in a sentence that its subtasks and their notes move too, and names no note. The others highlight the one note to decide about first (*Move 2 notes?* names each, when there are more). It names no days or lines: the system takes care of every one. Moving a task moves its time, so time never makes it ask. When some time would stop counting, because its line will disagree with its note, it says so. That alone doesn't make it ask. *Cancel* writes nothing. Filing a note out of `Inbox` doesn't ask.
- **It refuses billed time:** after you answer and before anything is written, every entry whose time would count toward another project is matched to the invoices, the way *Billing* matches them. If one is on a sent or paid invoice that billed it to another project, nothing changes, and the notice names the invoice: *Nothing changed: this task's time on 9/11 is on 1001-KES (paid 9/15).* Moving time back to the project that billed it is always allowed, and a draft never refuses. That includes time on a line that disagrees with itself: it isn't counted anywhere until the line is fixed, but fixing it would start it counting.
- **If a write fails,** the notice says so; the report lists what's left disagreeing, and running the command again from any line of the task finishes it.
- **Anywhere else it changes nothing,** before the menu, and says what to do instead: in a project note, a task moves from one of its days, or by cutting and pasting its line into the other project's `## To Do` when nothing is attached to it; in a task note, a log or a plain note, run *Move to project* on the note.
- **On a plain bullet or a time entry,** it acts on the task line it's under: a nested task, else the task or event at the top of the nest. An event line in the form days used before August 2025 (`11:00am [[2025-03-04 Team meeting|Team meeting]]`) is an event like any other: it gets its ⭕ after its title, and the log its title links moves.
- On an event line the ⭕ goes after the title and its marks, before the log link, where the calendar sync keeps it through updates and moves.
- **⌘Z** in the note you ran it from, or in another note it wrote, puts back every line and moves a note it moved back: see *⌘Z after a command*.
