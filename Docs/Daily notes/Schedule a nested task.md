---
publish: true
---
*Schedule* on a nested task, or on a plain bullet or time entry under one, sends just that line. It stays its task's.

**From a note that isn't a daily, weekly, monthly or yearly note** (a project, area, task or plain note, or a log), it stays where it is, under its task, as a `[>]` line with the forward date, and the day links back to it. In *Kestrel Fall Catalog*'s `## To Do`:

```
Before:
- [ ] Shoot day on the 24th
	- [ ] Book two store staff to model the jackets

Schedule on "Book two store staff to model the jackets", to 9/23.

After, in Kestrel Fall Catalog:
- [ ] Shoot day on the 24th
	- [>] Book two store staff to model the jackets [[2026-09-23#^b2s7ff|9/23]] ^b2s7ff

9/23:
- [ ] Book two store staff to model the jackets [[Kestrel Fall Catalog#^b2s7ff|⭕]] ^b2s7ff
```

From a task note, a log or a plain note, the day's line gets that note's ⭕ and a ↗ to the line, as any line sent from there does.

**From a day,** it goes by way of its task's note, so it stays tied to its task when the day is past. On 9/17 in the demo:

```
Before, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
	- [ ] Pick a hero image for each category
	- [ ] Write the category blurbs

Schedule on "Pick a hero image for each category", to 9/19.

After, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages|⋯]]
	- [>] Pick a hero image for each category [[2026-09-19#^h3r0im|9/19]] ^h3r0im
	- [ ] Write the category blurbs

The new task note "Homepage build - category pages", in Kestrel Outfitters 2026:
- [>] Pick a hero image for each category [[2026-09-19#^h3r0im|9/19]] ^h3r0im

9/19:
- [ ] Pick a hero image for each category [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages#^h3r0im|↗]] ^h3r0im
```

- **The task's note** is the one its ⋯ links, or one *Add note* makes for it, asking what *Add note* asks. If that stops, or you cancel, nothing moves. Under an event it's the event's log. A note *Schedule* can't add to (outside `Projects` and the `Inbox`, in `Archive`, a project's own note, an invoice or a timesheet) stops it, named in the notice.
- **In the note,** the line goes at the end of its first checklist, or in a log at the end of its `## Follow-ups` (made when it has none). From then on it's a subtask sent from a task note, like any other.
- **On the day, its line stays under its task** as a `[>]` line, with its time and finished nested tasks. Its notes go under its `[>]` line in its task's note, or into its own note when it has one. It gets no ⭕: its project is its task's. When the subtask is ticked where it's open, it stays `[>]`; *Mark done* or *Cancel it* on this line finishes it here instead (see *Checking off a task*).
- **That line is the subtask's line on that day, whatever its box.** It ends in the subtask's ID, and never leaves its task:
	- `[>]`, with the forward date: the subtask went on from here.
	- `[x]` or `[-]`, with no date: it was finished here.
	- `[ ]` or `[/]`, with no date: it's open here, after an untick or because its task came to this day too (below). *Schedule* on it, on its line in the task's note, or on another of its `[>]` lines sends an open line to the day you pick, as one sent from the task's note, and this line is `[>]` again, naming that day.
- **Schedule its task while the subtask is open under it,** and the subtask goes along as any open nested task does, to a day, a week, a month or a year. Its lines in notes, and its `[>]` lines naming the note it left, name where it went.
- **Given another project** (*Add project link* on any of its lines), the subtask leaves its task, on every line: its `[>]` line moves out from under its task, on a day or in a plain note, and on a day gets the ⭕; in a project's, area's or task note or a log it goes to the end of the new project's `## To Do`. Its day line loses its ↗ (see *Add project link*).
- **From a week, a month or a year,** the line comes out, and what doesn't go with it moves into the task's note under its `[>]` line.

**Wherever it stays,** the `[>]` line is one of the subtask's lines: *Schedule* on it moves the subtask's open line. In a note its forward date follows the subtask; on a day it names the day the subtask went to from there, as a task's `[>]` line on a day does. A click on its box asks; *Due date* and *Add note* on the subtask write it too. In a note it's checked off with its subtask, as a sent line at the left edge is.

- **Its open nested tasks go along**, as with any task.
- **Scheduling the task afterwards** from a day forwards it, rather than moving it: its day `[>]` lines keep it on its day, as time does, and its open nested tasks go on.
- **Nested two deep or more,** it goes the same way, by way of the note of the task it's nested under. That's the nested task's own note, made if it has none, with the ⋯ on that nested task only. In a note that isn't a periodic note it stays where it is, as one deep. On 9/17 in the demo:

```
Before, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
	- [ ] Pick a hero image for each category
	- [ ] Write the category blurbs
		- Imogen sent the tone guide
		- [ ] Draft the outerwear blurb

Schedule on "Draft the outerwear blurb", to 9/19.

After, 9/17:
- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]
	- [ ] Pick a hero image for each category
	- [ ] Write the category blurbs [[Write the category blurbs|⋯]]
		- Imogen sent the tone guide
		- [>] Draft the outerwear blurb [[2026-09-19#^d7ob1b|9/19]] ^d7ob1b

The new task note "Write the category blurbs", in Kestrel Outfitters 2026:
- [>] Draft the outerwear blurb [[2026-09-19#^d7ob1b|9/19]] ^d7ob1b

9/19:
- [ ] Draft the outerwear blurb [[Kestrel Outfitters 2026|⭕]] [[Write the category blurbs#^d7ob1b|↗]] ^d7ob1b
```

- **Scheduling a task above it afterwards** forwards the nested task in between, like its task. *Schedule* on *Homepage build: category pages* then leaves *Write the category blurbs* on 9/17 as `[>]`, with its bullet and the `[>]` line still under it, and an open copy of it, with its ⋯, goes on under the task. In a note, a nested task with a sent line under it is forwarded the same way when its task is sent.
- **Under an event nested under a task** (which the rules don't allow), Schedule still moves the whole task.

**A task and its subtask on the same day** are one task there, whichever went first: the subtask's line goes under its task, after what's under it. In *Kestrel Fall Catalog*'s `## To Do`, *Schedule* on *Book two store staff to model the jackets* to 9/18, then on *Shoot day on the 24th* to 9/18:

```
9/18:
- [ ] Shoot day on the 24th [[Kestrel Fall Catalog#^s7d4y1|⭕]] ^s7d4y1
	- [ ] Book two store staff to model the jackets ^b2s7ff

Kestrel Fall Catalog:
- [>] Shoot day on the 24th [[2026-09-18#^s7d4y1|9/18]] ^s7d4y1
	- [>] Book two store staff to model the jackets [[2026-09-18#^b2s7ff|9/18]] ^b2s7ff
```

- **Its line loses its ⭕ and ↗,** which its task's line has, and keeps its ID, 🚩 and ⋯: it's the subtask's line on that day (above).
- **The other way round,** a subtask sent to a day its task is open on goes under it there.
- **A `[>]`, done or canceled line of the subtask already on that day,** under its task or at the left edge, opens again where it is, whichever arrives, rather than a second line beside it.
- **From a day** it's the same: the subtask sent by way of its task's note, then the task to the same day.
- **Time logged under the subtask's line** becomes its task's, since time under a nested task doesn't count: the entries move up to the top of the task's lines, in among the time entries already there, earliest first. Each entry's note starts with the subtask's name, after a 🆓 if it has one, with a note it already had after a colon: `- 2:00pm - 2:30pm: Book two store staff to model the jackets`. A line whose time would then bill otherwise (another ⭕ or 🗃️ than the task's, or 🆓 on one of the two lines only) stays where it is.
- **A finished subtask line** stays where it is.

**In a week, a month or a year** it's the same: the subtask's line under its task is its line there, open or finished, whichever arrived first. A tick on it reaches its other lines, and *Due date* and *Add note* write it. On 9/18 in the demo, after the steps above, *Schedule* on *Shoot day on the 24th*, to the week of 9/13:

```
Week of 9/13:
- [ ] Shoot day on the 24th [[Kestrel Fall Catalog#^s7d4y1|⭕]] ^s7d4y1
	- [ ] Book two store staff to model the jackets ^b2s7ff

Kestrel Fall Catalog:
- [>] Shoot day on the 24th [[2026w38#^s7d4y1|Wk of 9/13]] ^s7d4y1
	- [>] Book two store staff to model the jackets [[2026w38#^b2s7ff|Wk of 9/13]] ^b2s7ff
```

- **The task takes it along,** finished too, since a week, a month or a year keeps no line behind. Its lines elsewhere name where it went; a finished one stays finished.
- ***Schedule* on the subtask's line there** sends it to the date you pick, keeping its ID, with what's under it: at the left edge with its ⭕, or under its task if the task is open there. The week keeps nothing of it, as it keeps nothing of any line that leaves it. *Schedule* on its line in the task's note does the same.
- **A nested line there that was never sent** still goes by way of its task's note (above).
