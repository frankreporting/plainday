---
publish: true
---
| Scheduling from… | The original line | The new line on the target day, week, month or year |
| --- | --- | --- |
| A daily note, task **not** worked on | Removed along with its sub-bullets (it moves) | Same line and sub-bullets, with its ID if it has one |
| A daily note, task worked on (time entries under it) | Stays as `[>]` with its time entries and finished nested tasks, and gets the forward date of where it went (`[[2026-09-19#^k3x9m2\|9/19]]`) and the task's ID last (a new one, or the line's own). Its notes go into its note (see *Its notes go into its note*, below) | `[/]`, same text, ⭕, any ⋯ and ↗, the same ID, with its open nested tasks |
| A weekly, monthly or yearly note | Removed along with its sub-bullets, even if worked on | Same line and sub-bullets, with its ID if it has one |
| Any other note (log, task, project…) | Becomes `[>] text`, the forward date of where it went (`[[2026-09-18#^k3x9m2\|9/18]]`) and the task's ID; its finished nested tasks and notes stay under it | `[ ] text [[Project\|⭕]] [[Source#^k3x9m2\|↗]] ^k3x9m2`: the ⭕ for its own note's project when it has a ⋯ (which comes before the ↗), else the source's project, finished or not, and from a note in no project (the `Inbox`) no ⭕; a ⭕ it had in the source gives way. Or `[[Source#^k3x9m2\|⭕]]` / `[[Source#^k3x9m2\|🗃️]]`, linking its line there, and no ↗, if the source is a project or area. The same ID, with its open nested tasks |

**Each day's `[>]` line names the day the task went to from there.** Worked on 9/18 and 9/19, now on 9/21:

```
9/18:  - [>] Garden club: print and fold the newsletter [[Garden Club Newsletter|⭕]] [[2026-09-19#^n4wslt|9/19]] ^n4wslt
9/19:  - [>] Garden club: print and fold the newsletter [[Garden Club Newsletter|⭕]] [[2026-09-21#^n4wslt|9/21]] ^n4wslt
9/21:  - [/] Garden club: print and fold the newsletter [[Garden Club Newsletter|⭕]] ^n4wslt
```

- **Moved on from 9/21 after work there,** 9/21 keeps a `[>]` line naming the new day, and 9/18's and 9/19's dates stay.
- **Moved on with no work on 9/21,** its line leaves 9/21 whole, so 9/19's date names the new day. A day's date changes only when the day it names loses the task's line.
- **Scheduled back onto 9/19,** that line reopens and its date comes off. A day worked on after that can't be reached by following the dates from 9/18; a search for the task's ID still finds it.
- **A sent line in a note** names where the task is now, not the day after it was sent.

- **On a nested task, Schedule sends just that line:** see *Schedule a nested task*, below. On a plain bullet or a time entry under a task at the left edge, it schedules that task.
- **A notice only when the line leaves the note you're in** (`Moved to 9/19`, or `Moved "Garden club" to 9/19` from a line under it), or when a line reopens or something can't be done. A line that stays, as `[>]`, shows what happened.
- **Its notes go into its note** when a worked-on task's line stays on its day as `[>]`, so they don't trail behind on the days it passed through. In the demo, *Schedule* on 9/18's *Garden club: print and fold the newsletter*, to 9/21:

	```
	9/18, before:
	- [/] Garden club: print and fold the newsletter [[Garden Club Newsletter|⭕]]
		- 4:00pm - 4:45pm
		- The library's copier prints double-sided
		- Ask the plant swap table how many copies they want

	9/18, after:
	- [>] Garden club: print and fold the newsletter [[Garden Club Newsletter|⭕]] [[2026-09-21#^k3x9m2|9/21]] [[Garden club - print and fold the newsletter|⋯]] ^k3x9m2
		- 4:00pm - 4:45pm

	The new note "Garden club - print and fold the newsletter", in the Garden Club Newsletter folder:
	## Notes

	- The library's copier prints double-sided
	- Ask the plant swap table how many copies they want
	```

	- **What counts as a note:** every line directly under the task that isn't a time entry or a nested task, with everything under it. One with time logged under it stays on the day.
	- **Where they go:** to the end of the `## Notes` of the task's own note (its ⋯), as one list with no dates; a note without that heading gets it at the end. A task with no note that was sent from a note (a ↗, or a ⭕ linking its line in a project) gets them under its `[>]` line there. Any other task gets a note made the way *Add note* makes one, asking what it asks, after you pick the date; every line of the task then links it with ⋯. Cancel there and nothing is scheduled.
	- **A note Plainday doesn't write in** (in `Archive`, outside `Projects` and the `Inbox`, a project's own note): the task is forwarded, its notes stay on the day, and a notice says why.
	- **The same** when *Schedule* runs on one of the task's `[>]` lines, for *Reopen today*, and for *Mark done* on an earlier day's `[>]` line. A nested task sent from a day gets its notes under its `[>]` line in its task's note, or in its own note when it has one.
	- A task with no time logged still moves whole, notes and all.
- **Everything nested under a task is part of it:** a note or a nested task. A task that moves takes all of it along. A worked-on task forwarded from its day goes as `[/]`, since work was done, and takes its open nested tasks (`[ ]` or `[/]`) with everything under each; its time entries and finished nested tasks stay with the `[>]` line on that day, and so does an open nested task with time typed under it. Time is read as the report reads it: an entry, a running clock, or a range the report lists under Problems, not a time in a line's text. Blank lines inside the task don't travel: a move leaves them behind, and a forward from a day, or a send from another note, drops them.
- **A week, a month or a year** (`next week`, `next month`, `next year`, `w41`, `oct`, or a note's own name; see *Typing a date*) sends the line to that weekly, monthly or yearly note instead of a day. From there it's scheduled to a day when its time comes, and it moves whole, nested tasks and all.
- Scheduled lines go to the end of the target's top list, the checklist it opens with (see *The periodic notes*), in a day's note as in a weekly, monthly or yearly one. A note with none gets one right under its properties, above anything written there, with a blank line between: a checklist under `## Notes` or another heading isn't the top list, and stays where it is. A line never goes inside a time report, which always starts with its heading or its `%% time:start %%`. A note that doesn't exist yet is created from its template, a period's the way *Jump to date* creates it, before anything moves: if it can't be made, the line stays where it was.
- **Time entries stay where they were logged.** A worked-on task's entries stay on the original line in its daily note, and count toward the time report on that day; the new line carries none. *Toggle time entry* only times tasks in today's daily note, so schedule the task to a day before timing it.
- A line's 🚩 due date, ⭕, ⋯, ↗ and ID go with it, to a period as to a day.
- **Both lines carry the task's ID.** The ID ties the sent line and the new one together, so a worked-on task needs no task note to be followed: one is made only when it has notes to hold (above). A task note you added yourself stays on both lines.
- **Schedule on a task that was already sent moves the task's open line.** On a `[>]` line (a sent line in any note, or a day's forwarded line), the prompt says "Scheduled for Thu 10/8. Move it to": the task's open line goes to the new day, and its sent lines in notes follow it. A day's `[>]` line follows only when the day it names loses the task's line (see above), so on an earlier day's line the notice says where the task went (`Moved to 9/22`) unless the line now shows it. If the open line is gone, a fresh copy goes. A source clicked back to `[ ]` (it still has its forward date; with *CheckOff* running, a click on its `[>]` box asks first), or ticked done or canceled, and scheduled again goes back to `[>]` and moves the task's open line the same way; it goes back to `[>]` too when the move is refused or the task is already on that day.
- **Scheduling a finished task reopens it,** from any of its lines or a line under one, onto its own day too. A done or canceled line is sent like an open one: `[/]` on the new day when the task has time logged on any of its lines, `[ ]` when it has none, so a task canceled before any work isn't shown as started. Schedule on a sent line whose task is done on a day asks "Done on Thu 9/17. Reopen it on", and that day's line moves the same way. The task's other done or canceled lines become `[>]`, with the forward date where they had one. Picking the day the task is already on says "Already on" (a done or canceled line there reopens instead), and points the task's forward date there if it pointed elsewhere (its open line moved there by hand, say).
- **Onto a day that has one of the task's `[>]`, done or canceled lines,** that line reopens rather than a second line with the same ID being added: `[/]` when the task has time logged on any of its lines, `[ ]` when it has none. It takes everything the line being moved says, since that's the newer word: its wording, its ⭕ or 🗃️, its 🆓, its 🚩 deadline (one taken off stays off), its ⋯ and its ↗. A `[>]` line's forward date comes off, since the task's open line never has one. It keeps that day's time entries, and its own ⋯ when the moving line has none. The moving line's sub-bullets go under it. So if you changed the moving line's project or 🆓 before scheduling it back, that day's time now counts and bills that way, and the notice says where it counts (`Reopened on 9/18; that day's time now counts toward Block Party Poster`). If that time was already on an invoice, the report lists it as a billed entry that changed. Onto a day where the task is open already, nothing moves.
- **A nested task with an ID of its own** (scheduled on its own before nested tasks were part of their task) goes or stays like any other nested task. Its ID travels as text: its own forward dates aren't updated, and if the day it moves to already has a line with that ID, it moves anyway. The report lists the ID as a mark on a nested task, for you to tidy.
- **A task line nested by hand** under another task is part of that task, whatever ID it ends in. Schedule reads only the lines at the top of their nest as a task's lines, on every day: with the task's open line nested away, Schedule on its `[>]` line writes a fresh copy, and the report lists the nested line's ID as a mark on a nested task.
- **Write order:** Schedule writes the destination first and takes the line out of its note last, so a failed write can't lose the task. If the note it goes to can't be made or written, the line stays where it was.
- **A block ID of your own** that another task's line has too isn't this task's: the task gets a fresh ID and a notice says so (see *A task's ID*).
- While Obsidian is still indexing the vault at startup, Schedule says so and does nothing.
- Scheduling a line into the note it's already in changes nothing, and says "Already in this note", unless it's done or canceled: then it reopens there.
- **A `[>]` line with no ID** (a hand edit: Schedule always writes one) is never taken off its day. Schedule gives it an ID and the forward date to where the task went, as a line sent from a note gets, and the new day gets an open copy with the same ID. An open line of the task elsewhere, which nothing links, is left as it is.
- **Events can't be scheduled:** on an event line, or a plain bullet or time entry under one, Schedule changes nothing and shows "Events must be moved in your calendar app" ("This event was canceled in your calendar" for a canceled one). That holds for every form of event: a `[<]` line, a `[>]` or `[-]` line the calendar sync wrote, and an event line in the form days used before August 2025 (`11:00am [[Team Meeting]]`, at the left edge with no checkbox). A task nested under an event is sent through the event's log (see *Schedule a nested task*).
