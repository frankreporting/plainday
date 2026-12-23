---
publish: true
---
In daily notes, links to other notes go at the **end** of the line, each with a symbol alias:

![The links that end a task line in the demo, as Live Preview shows them above their markdown, with the project, due date, forward date, task note and task ID labeled in both, in the same order; the ID is hidden on screen](../Images/link-order.png)

| Symbol | Points to | Added by | Example |
| --- | --- | --- | --- |
| 📝 | The line's own note: a task's note, or an event's log note | *Add note*, *Schedule*, the calendar sync, *New event log* | `[[Task name\|📝]]` |
| ↗ | The task's line in the note *Schedule* sent the line from: a task note, a log or a plain note (never a project or area note, which the line's ⭕ names). Clicking it opens that note at the line. | *Schedule* | `[[Note#^id\|↗]]` |
| ⭕ | The project the line's time counts toward, where its note is filed | *Add to project*; *Add note*, *Schedule* and *New event log*, for the note's project; *Schedule*, when the source is tagged `#project` | `[[Project\|⭕]]` |
| 🗃️ | The area the line's time counts toward, where its note is filed | The same, for an area; *Schedule*, when the source is tagged `#area` | `[[Area\|🗃️]]` |
| 🚩 | The due date: that day's daily note, by its name | *Due date* | `[[2026-09-30\|🚩 9/30]]` |
| M/D | The forward date: where a sent task is now, with its line; on a day's `[>]` line, where it went from that day | *Schedule* | `[[2026-09-18#^id\|9/18]]` |

```markdown
- [<] 10:00am	Homepage review with Imogen [[Kestrel Outfitters 2026|⭕]] [[2026-09-14 Homepage review with Imogen|📝]]
- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe
- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]
- [x] Reply to Rafe about proof dates [[Pinecrest Library Brochure|⭕]]
- [x] Water the tomato beds [[Household|🗃️]]
- [>] Sign-off call on Friday [[2026-09-18#^k3x9m2|9/18]] ^k3x9m2
```

- **Links are written as Obsidian writes a new one,** by *Settings → Files and links → New link format*. With the default, *Shortest path when possible*, a link names its note (`[[Write brochure copy|📝]]`), or its path when another note has that name (`[[Projects/Freelance/Pinecrest Library Brochure/Write brochure copy|📝]]`). With *Absolute path in vault* or *Relative path to file*, it's the note's full path in the vault. A link to a note not made yet, such as a day ahead, names the note, or its path when another note has that name, as a link you type does. An event line's 📝 to its log, and the calendar sync's links, name their note under any setting.
- **A link to a day, week, month or year names its note as your periodic notes are named,** and is read by that name (*The periodic notes*). In a vault whose daily notes are named `DD-MM-YYYY`, *Due date* writes `[[30-09-2026|🚩 9/30]]`, and the forward date reads `[[17-09-2026#^p7d2qe|9/17]]`. The label is only what's shown: a link whose label shows another day (`[[2026-09-18|🚩 9/19]]`) still counts on 9/18, and the report lists it under Problems. Change your periodic notes' names only together with every link to them: a link with the old name isn't read as a date any more, though *Due date* still replaces an old 🚩.
- **The forward date says where a sent task went.** It's the date at the end of the line, the link `[[2026-09-18#^k3x9m2|9/18]]`, with no symbol: the `[>]` box already says the task went somewhere, and a link to the task's line can't be taken for a 🚩 due date. It names the day, week (`Wk of 10/4`), month (`Oct. 2026`) or year (`2027`) the task was sent to, and the block ID of its line there, so a click lands on the line. A link at the end of a line to a periodic note's line, by the note's name, is read as one when its label is a date as *Schedule* writes it (`9/18`, `Wk of 10/4`, `Oct. 2026`, `2027`); a block link of your own to a day's line, with words for its label (`[[2026-09-15#^abc123|the call]]`), is part of the text and stays put. *Schedule* writes it on every `[>]` line it leaves; the task's open line never has one. A `[>]` line in a note that isn't a periodic note names where the task is now, and follows it when it moves again; it keeps its forward date once it's done (`[x]`) or canceled (`[-]`), when it names the day the task was done (see *Checking off a task*). A `[>]` line on a day (a task worked on there and forwarded) names the day the task went to from that day, so following the dates from the first day walks the days it was worked on (see *What Schedule does to a line*). Weekly, monthly and yearly notes never keep a `[>]` line. A weekly, monthly or yearly note whose name another note shares is linked by its path.
- **Two marks, two notes.** 📝 links the line's own note; ↗ links the note *Schedule* sent the line from, so a subtask sent from a task note says where it came from without that note becoming its own. A line has at most one of each, the 📝 first. A ↗ says nothing about the line: the report and its checks never read it, and it's there for you. Only *Schedule* writes ↗. Example: 9/17's *Send final copy to Rafe* was sent from *Write brochure copy*, so it ends `[[Write brochure copy#^p7d2qe|↗]]`: the line there that carries the same ID, `^p7d2qe`.

```markdown
Kestrel Outfitters 2026   - [x] Draft homepage wireframes [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|📝]] ^w2h5nf
2026-09-11                - [>] Brochure copy: first draft [[Pinecrest Library Brochure|⭕]] [[2026-09-15#^hzt03c|9/15]] [[Write brochure copy|📝]] ^hzt03c
2026-09-15                - [x] Brochure copy: revisions [[Pinecrest Library Brochure|⭕]] [[Write brochure copy|📝]] ^hzt03c
```

- **Typing them by hand,** with the plugin off: 📝 is the *memo* emoji, on a phone's emoji keyboard and in a Mac's Edit → Emoji & Symbols (⌃⌘Space). ↗ is U+2197, which isn't on a keyboard: Emoji & Symbols finds it by "north east arrow", and a text replacement types it anywhere. In System Settings → Keyboard → Text Replacements, add one (say `;ff` for ↗); with iCloud it reaches an iPhone too, or add it there under Settings → General → Keyboard → Text Replacement. The commands write both for you.
- **To use another mark for a line's own note,** change it in *Settings → Plainday → Marks* (see *Changing the note mark* below).
- **Only the links that end a line count.** A link in the text is part of the title, even a link to a project, and even with a ⭕: `Ask [[Kestrel Outfitters 2026]] about dates` counts toward no project. A block ID after the links (see *A task's ID* below) doesn't count as text, and the scripts keep it last. The links at the end are what *TrailingLinks* draws on the right, and what the time report reads.
- **A line keeps its project next to its note.** A line in a periodic note that links a note also links the project or area the note is filed in: a copy of what the note's folder says, so the line says its project in text, and the project shown on the right is a link you can open. The ⭕ is what counts: a line with a 📝 and no ⭕ is Unassigned, and isn't listed. A line outside a periodic note gets no ⭕: its note's folder says the project. Every command that writes a note link keeps them together, on every line of the task it can find:
	- *Add note* puts the 📝 on every line of the task, and files the note where the line says, or gives the task the note's project. A new log does the same for its line.
	- *Add to project* changes the task's ⭕ on every day, and moves its note along, with the task note or log it's a subtask of.
	- *Move to project* moves a note, and the ⭕ on every line of its tasks and subtasks follows.
	- A note moved by hand (a drag, *Move file to another folder*) leaves its lines' ⭕ behind for now. Where a line and its note disagree, nothing decides: the line's time counts toward neither project until you fix it, and the report lists the line under Problems.
- **A nested task carries only its own 🚩 and 📝:** no ⭕, 🗃️, ↗ or task ID. Its project is its task's, so those would count for nothing, and the report lists them. The one exception is the `[>]` line *Schedule* leaves when it sends a nested task on its own: its forward date and ID (see *Schedule a nested task*).
- **A task's ID threads one task across days:** every line of the task, on every day it was sent to or worked on, ends with the same ID, so a search for it finds the whole history and the time report can check the lines agree. The 📝 is the task's note, when it has one; a forwarded line keeps it, so that note's backlinks show the history too. In the demo, *Draft homepage wireframes* is worked on 9/14 and 9/15, and both lines carry `^w2h5nf`, with a task note as well; 9/14's `[>]` line names 9/15, and so does its line in Kestrel Outfitters 2026's `## To Do`.
- **A task's ID** is a block ID at the very end of the line, such as `^k3x9m2`: six lowercase letters and digits. It marks the line as one of a task's lines.
	- *Schedule* adds it the first time a task is sent out of a note that isn't a periodic note, or forwarded after being worked on, and gives the new line the same one. A task that only moves, from a daily note, a weekly one and so on, gets none. Moving a task again keeps it.
	- *Due date*, *Add to project*, *Move to project* and *Add note* give each line of the task they write the task's ID when it has none, so a line you type with a 📝 to the task's note joins the task the first time one of them writes it. A line tied only by a 📝 to a log or a plain note doesn't, nor one whose 📝 links two notes, nor a second line of the task in a note that holds one, and a task none of whose lines has an ID gets none.
	- A block ID you added yourself (*Copy link to block* makes one, even with capitals and dashes) is the task's ID, and is kept, unless another task's line has it too. Sent from a note for the first time, a line whose ID any line in another note has gets a new one, and *Schedule* says so; a day's line forwarded after being worked on gets a new one when no sent line has its ID and another open line in a periodic note does, or when every other line with it is outside the periodic notes and was never sent. With a sent line carrying the ID, a second open line is a copy of the task (or a sent line a click turned back into `[ ]`): the ID stays, and the checks list the task as open twice.
	- Copying a line copies its ID. If the copy is the same task, leave it; if it's a new task, take the ID off the copy.
	- In Live Preview, *TrailingLinks* hides the ID until the cursor reaches the end of the line; a second End or the arrow keys show it.
- **Order:** the text, the ⭕ or 🗃️, the 🚩 due date, the forward date, the 📝 to the task's own note, the ↗ to the note it was sent from, then the task's ID, which ends the line: the order they show in. On an event line it's the title, ℹ️, 🆓, any ⭕, then the log's 📝, as the calendar sync writes it. Links in another order are still read.

**How they look.** In Live Preview, the *TrailingLinks* startup script draws these links small, at the right of the line's last row, the way Things shows a deadline. Only the display changes; the line stays as it's written.

- **Which links:** only 🚩, forward date, 📝, ↗, ⭕ and 🗃️ links at the end of a task or event line, ahead of the task's ID if it has one. A person, a link in the middle of the text, or an old event whose title is its log link stays where it is.
- **On screen:** the project or area first, then the due date, the forward date, and the notes at the edge, its 📝 and then the ↗, so the last mark names where the task came from.
	- A ⭕ or 🗃️ shows as the project's shortest name, its file name or a plain alias (never a `⭕.Area.Project` one), in faint text.
	- The due date is faint, and turns red once its day has passed. The forward date is faint too, and shows just its date.
	- A task's ID isn't drawn: it's hidden until the cursor reaches the end of the line. Shown on a line with links, it's drawn last, faint, after them at the right edge.
- **Wrapping:** when the links don't fit after the text, the text's last word wraps with them. The other rows keep their full width. In a pane too narrow for the last word and the links on one row, the word stays with the text and the links take a row of their own below it, at the right edge; the next line starts below them. There, ↓ from the last row of text goes into the links first, opening them as → does, and the next ↓ goes on to the next line.
- **Keys and clicks:**
	- A click opens the link, and ⌘-click or a middle click opens it in a new tab.
	- With Page Preview on, ⌘-hover shows the link's note, as on any link.
	- End and ⌘→ stop at the end of the text, ahead of the links and the ID, and a second press goes to the end of the line, after the note links. On a line with an ID, that press goes past it, and the ID shows while the cursor is there: after the links, at the right edge, so ← from there moves back into the links. On a long task that wraps, only the row where the text ends has the extra stop. Shift-End and Shift-⌘→ select the same way. In Source mode, one press goes to the end of the line.
	- Enter at the end of the text acts as at the end of the line, so End, then Enter, starts a new task below, and the links and the ID stay on their line. Anywhere else in the text it splits the line as usual, and the links and the ID go with the new line; in Source mode it does that at the end of the text too. Text typed just after the ID (a click right of the line puts the cursor there) goes in at the end of the line's text, ahead of its links, so they're still read; on a line with no links, just before the ID. Pasted text goes there too, its first line there and the rest after the ID; pasted before the ID, it's left as it is. On a task with no text yet, what's typed gets a space of its own after the checkbox, so the box stays a box. This holds in Source mode too.
	- **Limits:** Shift-Enter at the end of the text, Forward Delete there (it deletes the hidden space) and joining the next line onto an ID line can leave an ID Obsidian no longer reads. A joined line is listed under Problems, as text after its ID. After Shift-Enter or Forward Delete, Problems only shows it for a task sent from a note, whose forward date then points where the task isn't; a task that has only moved between days isn't listed.
	- → from the end of the text opens the first link for editing, and the line reads as its markdown until the cursor leaves the links.
	- *Task menu* opens any of them from anywhere on the line, past the ID too: its 📝, ⭕, 🚩 and ↗, and the task's other days (see *Task menu*).
- **Elsewhere:** source mode and reading view show the links as written.

## Changing the note mark

📝 can be any mark you like: 💬, say. Type it in *Settings → Plainday → Marks → Note*, and press *Change…*:

```markdown
- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]
- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|💬]]
```

- **The lines you have change with it.** *Change…* first lists the notes it will change, with how many lines in each. *Cancel* changes nothing.
- **Plainday then reads only the new mark.**
- **On a device whose settings don't sync,** use *Copy settings* here and *Paste settings* there after each change (see *Backup and another device*). Until then, each device misses the other's marks.
