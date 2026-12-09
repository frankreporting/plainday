---
publish: true
---
A task sent out of a note has two lines: its source line, `[>]` in the note it was sent from, and its open line on a day, or in a weekly, monthly or yearly note. *CheckOff* keeps the two in step, so a tick on either one checks off the task. Nothing moves: a tick says the task is done, not when, so each line is finished where it is. The one exception is a day's `[>]` line: finishing the task there says it ended that day, so it's finished on that day (see *Finishing on an earlier day*, below).

- **Ticking the open line** checks off the source line too. Ticking *Send final copy to Rafe* on 9/17 makes *Write brochure copy*'s line `- [x] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe`: its forward date names the day that shows the task done.
	- An earlier day's `[>]` line (the task was worked on there, then forwarded) stays `[>]`, so only one day ever shows the task done. So does a nested task's day `[>]` line (see *Schedule a nested task*).
	- A task with no source line, one that only moved between days, has nothing else to change: the tick is just a tick.
- **Ticking the source line** ticks the task's open line where it is, with its time and everything nested under it, on a past or future day as on today. The source's forward date names that day. In the demo, *Revisions from Rafe* in *Write brochure copy* was finished this way: its line on 9/16 is done, and the source's forward date names 9/16.
- **Canceling** (`[-]`) either line works the same way.
- **Unticking puts both back.** Unticking the open line sets the source back to `[>]`. Unticking the source line sets it back to `[>]` and opens the done line again where it is: `[/]` when the task has time logged on any of its lines, `[ ]` when it has none.
- **No notice:** changing the task's other line says nothing, since it's what you asked for. A notice appears only when a line moves (*Reopen today*, below) or when a write can't be made.
- **A click on a `[>]` box asks first.** A click turns any mark but a space into `[ ]`, which would leave the task open in two places. So a click on the `[>]` box of a task that's still open on another line asks whether you meant done or canceled, with the box held at `[>]` while it does. ⌘⏎, and Task Status setting *to-do* or *incomplete*, ask the same way. The question says where the task is scheduled, in *Schedule*'s words ("This task is scheduled for Thu 9/17. What would you like to do?", "… for Sep. 2026. …"). On a day's `[>]` line it says what finishing it there does (*Finishing on an earlier day*, below). Its buttons, left to right:
	- **Do nothing** (or Esc): nothing changes.
	- **Cancel it:** cancels the task, as canceling the source line does.
	- **Mark done** (highlighted, so Enter): checks off the task, as ticking the source line does. Clicked on a day's `[>]` line, the task is finished on that day (below).
	- Moving a task stays *Schedule*'s: the question has no button for another day.
- **A finished task:** a click on a `[>]` line of a task that's done or canceled elsewhere asks a smaller question, "This task was completed on Tue 9/15. What would you like to do?" ("… canceled …" for a canceled one), with **Do nothing** (highlighted, since a click there is usually a slip) and **Reopen today**. Reopen today brings the task to today's note, open, as *Schedule* moves a finished task to today: the day it was done keeps a `[>]` line with any time logged there, naming today, its notes go into its note as when *Schedule* forwards it, and a sent line's forward date follows. A notice says where it went ("Reopened on 11/8"). It never reopens on a past day, which later days may have moved on from. In the demo, reopening *Draft homepage wireframes* from 9/14 leaves 9/14 and 9/15 with `[>]` lines and their time, 9/14's naming 9/15 and 9/15's today, and puts the task on today, `[/]`.
- **No question when the meaning is clear:** a `[>]` box set to `[x]` or `[-]` (by Task Status, by typing `x` over the `>`, or by ⌘⏎ over several lines that ticks them all) is Mark done, or a cancel, at once.
- **Several lines at once:** when ⌘⏎ or Task Status changes several selected lines and would open a `[>]` box among them, the other lines change as usual, the `[>]` boxes stay `[>]`, and each of them is asked about in turn. A held line keeps whatever else the edit did to it, such as a pasted line's new wording; only its box stays `[>]`. An edit that both opens a `[>]` box and adds or takes out lines around it can't be held apart, so it goes ahead as Obsidian makes it, with no question.
- **Where it changes only the line:** a line with no task ID (a calendar event), a nested line that isn't a subtask's line in a daily, weekly, monthly or yearly note (see *Schedule a nested task*), a box in a callout, a line outside the Planner, `Projects` and the `Inbox`, a task with no open or done line left (its open line deleted by hand), a `[>]` line of a task already finished elsewhere (an earlier day's, or its source line) set to `[x]` or `[-]`, and Obsidian's *Cycle bullet/checkbox* command. A box in a note embedded in another (`![[…]]`) changes only its line, in either view. In a hover preview or a canvas card, a click changes only its line until you click into it to edit; once you do, a click on a `[>]` box asks as in a tab, but other ticks there may still change only their line, since *CheckOff* reads the note as its tabs show it. The report lists a task left done on one line and open on another.
- **Reading view works the same.** In reading view (⌘E, or the book icon at the top right of a pane), a click on a box, or a tap on the phone, checks off, cancels or unticks both lines, and a click on a `[>]` box asks, with the box held at `[>]`. *CheckOff* stops the click before Obsidian sees it and writes the box itself, so the box changes a moment after the click. A second click before the box has changed does nothing more. A line that changed just before the click (a change from Sync, say) gets nothing written, and a notice says so. The lines above that change only the line do so here too, and so does a box a plugin draws in a code block, such as a query's results.
- **A long press** opens Task Status's menu and gets no question: *CheckOff* leaves a click alone while a dialog is open. What you pick in the menu counts like any other change to the box, in either view. In reading view the menu writes the note itself, so picking *to-do* or *incomplete* on a `[>]` box shows that mark for a moment, then `[>]` again, and the question opens.
- **Only your own edits count:** a click, a key, Task Status's menu, the *Task menu*'s *Complete* and *Cancel*, typing or ⌘Z, in the editor, and a click or Task Status's menu in a tab's reading view. A change that arrives through Obsidian Sync, from disk, from the system's own scripts, or in a second pane on the same note isn't acted on, so a tick is acted on once, on the device and in the pane where you made it. The one exception: Task Status's menu in reading view writes the note itself, so a change of boxes alone that reaches that note while the menu is open, or in the two seconds after it closes (from Sync, a save from another pane on the same note, or the system's own write), is taken for the menu's, and what you pick then changes only its line. On a device where *CheckOff* doesn't run, a tick is just a tick, and it isn't acted on when it syncs to one where it does: the report lists the task, and a tick there puts it right.
- **⌘Z** in the note you ticked, or in the task's other note, takes back the tick and everything *CheckOff* wrote for it, in every note, in one press, and so does ⌘Z after *Mark done*, *Cancel it* or *Reopen today* in the question: see *⌘Z after a command*. ⌘Z and ⇧⌘Z on a `[>]` box never ask, so the undo history can't get stuck there. After Obsidian restarts, a ⌘Z that turns a done box open again is followed like any other edit: the task's other line opens too.
- **Writes check first:** each line is written only while it's as it was read, and a line that changed while the question was open gets nothing written. Reopen today moves the line as *Schedule* does, writing its new place first and taking it out of its old one last, so a failure part-way leaves a disagreement the report lists, never a lost line.

**Finishing on an earlier day.** *Mark done* or *Cancel it* on a day's `[>]` line says the work ended that day. The task comes back onto that line, as *Schedule* brings a task back to a day, and is finished there. On 9/17 in the demo:

```
Before, 9/17:
- [>] Block party poster: pick the typefaces [[Block Party Poster|⭕]] [[2026-09-19#^t4pf9x|9/19]] ^t4pf9x
	- 8:00pm - 9:00pm

9/19:
- [/] Block party poster: pick the typefaces [[Block Party Poster|⭕]] ^t4pf9x
	- [ ] Try a serif for the headline

A click on 9/17's [>] box, Mark done.

After, 9/17:
- [x] Block party poster: pick the typefaces [[Block Party Poster|⭕]] ^t4pf9x
	- 8:00pm - 9:00pm
	- [ ] Try a serif for the headline

9/19: the line is gone.
```

- **The question** on a day's `[>]` line: "This task is scheduled for Sat 9/19.", then "Marking it canceled or done here will also unschedule it from future dates. What would you like to do?"
- **Time logged on a later day:** the question starts its sentence with "Time is logged on it as late as Mon 9/21.", naming the latest such day, and *Do nothing* is highlighted instead, since that day may be the one to finish it on. Time under a nested line doesn't count.
- **The line you clicked** takes the later line's wording, 🚩, ⭕ and ⋯, as when *Schedule* brings a task back, and keeps its time and its own 🆓 or none, so that day's time bills as it did. Its forward date comes off.
- **The later day** loses its line, and what's nested under it comes under the line you clicked. With time logged there, it keeps a `[>]` line naming the day you clicked, with its time and finished nested tasks, as *Schedule* leaves a day you worked on (its notes go into its note), and only its open nested tasks come. Days in between keep their `[>]` lines and time.
- **Its line in a note** is finished too, its forward date naming the day you clicked.
- **A subtask's `[>]` line under its task** is finished there, under its task, with no date, and keeps its ID: `- [x] Pick a hero image for each category ^h3r0im`. It takes the later line's wording, 🚩 and ⋯, but no ⭕ or ↗. Scheduled again from there, it goes back to `[>]`, and a new open line goes as one sent from its task's note.
- **Reopening it opens it where it is.** Untick the finished line under its task, or its line in the task's note, and the box opens there, under its task; its line in the note is `[>]` again, still naming that day. Nothing moves, and nothing is said: *Schedule* it when you want it on another day. Ticking it again finishes both lines, and done changed to canceled on one changes the other.

	```
	9/17, after the untick:
	- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages|⋯]]
		- [ ] Pick a hero image for each category ^h3r0im

	Homepage build - category pages:
	- [>] Pick a hero image for each category [[2026-09-17#^h3r0im|9/17]] ^h3r0im
	```

- **A click on another of its `[>]` lines** (a later day that kept its time) asks as for any task: while it's open under its task, *Mark done* or *Cancel it* finishes it there, under its task; while it's finished there, *Reopen today* sends an open line to today.
- **The same without asking:** Task Status, or typing `x` or `-` over the `>`, on a day's `[>]` box. In reading view a click asks as in the editor.
- **Only a day's line:** on a `[>]` line in a note, or in a weekly, monthly or yearly note, *Mark done* finishes the task where it's open, as above. No notice either way.
