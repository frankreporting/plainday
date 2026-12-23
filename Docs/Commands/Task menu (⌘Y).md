---
publish: true
---
Opens a small list of everything the task on the cursor's line connects to, and what you can do to it, under three headings: *Links*, *Actions* and *Days worked*. Enter opens the link you pick in the pane you're in, or runs the action; `⌘↵` opens a link in a split to the right. Typing narrows the list, by name or by kind. The task it acts on is named at the top, and stays there while you type. Plainday sets no hotkeys: give it `⌘Y` in *Settings → Hotkeys*, and *Open today's daily note* another key, such as `⇧⌘Y`, if it had that one. On a phone or tablet, tap the ⋮ beside the line, or put *Task menu* in the toolbar.

On the open line of a task sent from a log to 9/19, given a due date, worked on there and sent on to 9/21, with the hotkeys suggested in the README:

```
Confirm the delivery address with Rafe Oakes

Links
↗  2026-09-18 Printer call
⭕ Pinecrest Library Brochure
🗃️ Freelance
🚩 Fri 9/25
🔗 Rafe Oakes
Actions
⚡ Schedule                       ⌘ S
⚡ Due date                     ⇧ ⌘ D
⚡ Add note
⚡ Add to project               ⌥ ⌘ P
⚡ Toggle non-billable
⚡ Complete
⚡ Cancel
Days worked
⏱️ Sat 9/19
```

- **Where it opens:** just below the line, with its left edge at the cursor, or above the line where there's more room. It doesn't cover the line. With the cursor scrolled out of view, the note scrolls back to it first. On a phone, it opens over the note instead, just above the keyboard, with the task's name at its top. `Esc` or a click outside the list closes it.
- **The order:** where the task is scheduled (the day, week, month or year with its open line; once it's done, the day it was done), then upward from the task: its note (📝), its parent (the note it was sent from), its project or area and the project's area; then its due date's day and the links in its text. The actions come next, and the days it was worked on last, newest first. The links are read from every line of the task, so the line it was sent from, which has no ⭕, still lists the project. On 9/19's `[>]` line, 🗓️ *Mon 9/21* comes first; on the log's line too, with ⏱️ *Sat 9/19* still last.
- **Marks:** each entry starts with a mark that says what it is. Typing its word finds it too, such as *due*.
	- 🗓️ where the task is *scheduled*
	- ✅ where it was *done*
	- ❌ where it was *canceled*
	- 📝 its own *note*, or an event's *log*
	- ↗ its *parent*
	- ⭕ its *project*
	- 🗃️ its *area*
	- 🚩 its *due* date's day
	- 🔗 a *link* in its text, to a day or any other note
	- ⚡ an action
	- ⏱️ a day it was *worked* on
- **The actions** work on the line their hotkeys would: the task line the cursor is on, or the nearest one above a plain bullet or time entry. Only those that work there are listed, in this order:
	- *Schedule* and *Due date:* a task line. An event moves in your calendar and has no deadline.
	- *Add note:* a task line or an event, but not an event the calendar moved to another day.
	- *Add to project:* a task line or an event, in a day, week, month or year note. Elsewhere, *Move to project* does it.
	- *Start timer* or *Stop timer:* where `⌘T` would start or stop a timer from that line: in today's daily note, or a timer still running on any day.
	- *Toggle non-billable:* a time entry, or any line of a task or event. It adds a 🆓 or takes it off.
	- ***(applies to parent)*** after the timer's name or *Toggle non-billable* means it works on the task or event at the top, not on the nested task you're on, since time counts only there.
	- *Complete* and *Cancel:* a task line not already done, or canceled. They set the box to `[x]` or `[-]`, as a click on it does, so the task's other lines follow (see *Checking off a task*). Reopening stays a click on the box.
	- A task nested under an event is a task line. A note outside Plainday's folders gets no actions.
- **Running an action** runs its command as its hotkey does, on the same line: the same questions, date box and notices, and the cursor where it was. An action shows its hotkey on the right, as the command palette does, once you've given it one. Obsidian hides hotkeys on a phone.
- **⋮ on a phone or tablet:** every task and event line in Plainday's notes has a faint ⋮ in the page's right margin, level with its first row, done, forwarded and canceled lines too. A tap on it puts the cursor at the end of the line's text, as a tap there does, and opens the menu for that line, as `⌘Y` does, without bringing up the keyboard first. Plain bullets and time entries have none (their menu is their task's), and neither do lines in a code block or a comment. Live Preview only. The desktop has no ⋮: use `⌘Y` or the command palette there.
- **In the toolbar on a phone or tablet:** run *Configure mobile toolbar* from the command palette and add *Plainday: Task menu* there. Then tap the task's line, then the button.
- **The headings** show while nothing is typed. Typing ranks every entry by how well it matches, so the groups break up and the headings go. ↑ and ↓ skip them, and `⌘↓` and `⌘↑` jump to the first entry of the next or the previous group; while you type, to the bottom and the top of the list.
- **A task's lines** are those ending in its ID (see *Links at the end of a line*). A line with no ID lists its own links.
- **On a plain bullet or a time entry,** the menu is that of the task it's under, with the line's own links first.
- **A nested task lists only its own links,** not its task's. One *Schedule* sent on its own lists the day it's scheduled for, its ↗ and its ⭕ too, and the days it was worked on.
- **An event** lists its log, its ⭕ and the links in its text. A task under it lists only its own.
- **Left out:** the note you're in, and a link to a note that doesn't exist, except a due date's day: that one is made after asking, as *Jump to date* makes a day. With no links and no actions, it says *Nothing to open or run from this line*.
- **Opening:** a note holding one of the task's lines opens through that line's block link, as a click on one does, so the line is highlighted, and the cursor goes to the start of its text, unfolded if a fold hid it. Any other note opens as a click on its link would.
- Opening a link writes nothing. Reading view has no cursor, so it asks for editing view.
