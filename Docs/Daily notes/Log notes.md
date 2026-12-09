---
publish: true
---
Plainday makes them, with no Templater code:

```
---
aliases:
  - 9/17/26 Kestrel standup
tags:
  - log
parent: "[[Kestrel Outfitters 2026|⭕.Freelance.Kestrel Outfitters 2026]]"
date: 2026-09-17
time: 9:00am
endTime: 9:20am
who:
---
```

- **What makes one:** *Add note* on an event line; *New event log*, which asks for a title, uses the day of the daily note you're in (else today), and opens the log with the cursor in its body; a click on an event line's ⋯ link to a log not made yet, which turns the new note into that log (*FinishLinkedLogs*); and CalNav's *Open Log Note*, which asks Plainday for it.
- **Named with the day, then the title:** the day spelled the way the daily notes are named, so `2026-09-17 Kestrel standup` in the demo and `17-09-2026 Kestrel standup` where daily notes are named `DD-MM-YYYY`. Its `date` is always `YYYY-MM-DD`. Logs made before a change of format keep their names. The title is cleaned for a file name the way CalNav does it: `Sync: Q3` becomes `2026-09-14 Sync - Q3`, and characters a file can't be named with are dropped. The event's own title stays as it is.
- **Then the Log template** (*Settings → Plainday → Note templates → Logs*), when it has anything in it: its properties combined with Plainday's, its text below them. On `parent`, `date`, `time`, `endTime` and `who` Plainday's value wins, and Plainday's alias stays first. Properties Plainday's code doesn't read (`id`, `series`, `topic`) are your template's to add, and its `id` goes first.
- **Filed by project:** the log goes into its project or area's `›logs/` subfolder (made if missing), and `parent` is filled. The `›` (U+203A) in front sorts the folder above the project folders in Notebook Navigator, and a folder the system makes gets Navigator's history icon. A folder named `logs`, from before, isn't read: rename it `›logs`. When its event line's `[[Project|⭕]]` or `[[Area|🗃️]]` links name one project or area, that's where it goes, and the link stays: the line and its log say the same. Otherwise it waits in `Inbox`, with no `parent`, and the line as it was: no template asks for a project. File it afterwards with *Add project link* on its line or *Move to project* on the log; either moves it into the project's `›logs/` and sets the line's ⭕, and its `parent` is updated on the move.
- **Every log has a line in its daily note.** Made from a calendar event (*Add note* on its line, which adds the `[[2026-09-17 Kestrel standup|⋯]]` link and makes the log), the log takes `time` and `endTime` from the event line: its start, and the end time on the line under it, or the last time of the entry that replaced it. (`endTime` is text, like `time`; `end` would be a date property.) *New event log* links the event line whose title matches, and takes its times the same way. With no such line it adds a `[<]` line with no time and leaves both properties empty until the calendar sync brings the event; the demo's `2026-09-18 Printer call` is one.
- A name a log already has opens that log instead.
- The event's link keeps working wherever the log is filed, because links go by note name.
- **Action items** are checklist items inside the log. Schedule them from there: the log keeps `[>] … [[date#^id|M/D]] ^id` and the daily note gets the task, with the log's ⭕ and a ↗ back to the log. A task nested under the event on its day is scheduled into the log's `## Follow-ups` first (see *Schedule a nested task*).
