---
id: 2026092316300000
tags: 
---
# Obsidian PM manual

How the system works: the folders, the notes, the lines in a daily note, and what each command and script does to them. `README.md` covers installing it; this is the reference for using it, and the spec that anyone (or any agent) editing the vault should follow.

**If this manual and the scripts ever disagree, the scripts win**, and this manual should be fixed to match. The scripts are in `Config/Scripts/`, with tests in `Config/Scripts/tests/`.

Examples come from the demo vault, a made-up freelancer's notes from late August to mid-September 2026. Every person, client and amount in them is invented.

## About

The system borrows from PARA and from atomic note-taking. For projects and tasks it takes the keyboard-first speed of Things 3, the markdown scheduling of NotePlan, and two principles from Marcus Olsson's [Projects plugin](https://github.com/marcusolsson/obsidian-projects):

- **Leave no trace:** if you move to another system, everything you need is still in your notes, with nothing to clean up.
- **Keep it native:** use Obsidian's own features wherever possible.

Every task is a markdown checklist line you can reach from the keyboard, and each day gets its own daily note rather than an automatic Today view: tasks don't pile up in one place, and catching up is something you schedule rather than something every morning forces on you.

Every configuration file lives in one `Config` folder; the other top-level folders hold notes.

## Folder structure

```
Archive/                         finished projects, moved here whole
Config/                          the system: templates, scripts, bases, this manual
  Bases/                         Bases views (and the Invoices base, in a vault with no invoice folder)
  Error Log.md                   every Problem in one place (see The error log)
  Scripts/                       Templater, Calendar, tests
  Templates/
Inbox/                           new notes that haven't been filed
Projects/
  Projects.base                  the projects, active and inactive, opened as a file
  Freelance/                     an area: folder + folder note tagged #area
    Freelance.md
    Kestrel Outfitters 2026/     a project: folder + folder note tagged #project
      Kestrel Outfitters 2026.md
      Kestrel Outfitters 2026 timesheet.md   every entry, with its invoice (the time report writes it)
      Draft homepage wireframes.md   a task note (#task)
      ›logs/                     the project's log notes
      Kestrel Fall Catalog/      a sub-project: a project folder inside a project
  Household/                     an area with only task notes
Reference/
  Entities/                      organizations, the clients among them tagged client: a client folder (see Clients)
  Invoices/                      every invoice, with Invoices.base as the folder's note: the invoice folder (see Settings)
  Notes/
  People/                        people, also a client folder
  Planner/
    days/ weeks/ months/ years/  the periodic notes
```

Area and project names are yours. The folders above are the ones a new vault starts with, and the names this manual uses for them: `Projects`, `Inbox` and `Archive`, the client folders (`Clients` in a new vault), the weekly, monthly and yearly notes' folders, the error log note and the invoice folder are settings, in *Settings → Plainday* (see *Settings → Folders*), and the daily notes' folder is the Daily notes plugin's. Every command reads them from there, and **Plainday reads only the notes in these folders**, and the templates and error log its settings name. Keep a note Plainday shouldn't read anywhere else. The templates in `Config/Templates/` still name these folders until notes are made in code, so in a vault that uses them, keep the folders as they are for now (see *Settings → Folders*).

## Naming conventions

| Type | Symbol | Alias | Where | Typed with (US Mac keyboard) |
| --- | --- | --- | --- | --- |
| Project | ⭕ | `⭕.Freelance.Kestrel Outfitters 2026` | a folder inside an area or project | dot notation |
| Area | 🗃️ | `🗃️.Freelance` | a folder inside `Projects` | dot notation |

- Special note types get an alias that starts with their symbol. The Quick Switcher then groups them, and typing the symbol filters to that type.
- The symbols are all on the iOS emoji keyboard, so they're easy to type on a phone too.
- The marks on a line are explained where they're used: ⋯, ↗, ⭕, 🗃️ and 🚩 under *Links at the end of a line*, and 🆓 under *Tasks and time tracking*.

## Note properties

- Every note has at least `id` and `tags`. The `id` is a 16-digit timestamp in [Moment.js format](https://momentjs.com/docs/#/displaying/format/) `YYYYMMDDHHmmssSS`.
- Daily and monthly notes are the exception: their frontmatter is only an alias (see *The periodic notes*).
- Notes are made by Templater, and `Config/Templates/Get Template.md` picks the template from the title you type; the periodic notes, task notes, event logs, projects, areas and clients are Plainday's (see *The periodic notes*, *Add note*, *Log notes*, *New project* and *New client*). A note made any other way (a script, the CLI) needs its frontmatter written the same way by hand.

## Clients

A client is a note tagged `client` in one of your client folders (*Settings → Plainday → Folders → Clients*). The folders can hold notes that aren't clients, such as your people and organizations: the tag says which are. *New client* makes one. A project's `client` links the note for whoever the work is for, and its `bill_to` the one that pays, when that's someone else. The demo's Kestrel Outfitters 2026 has `client: "[[Kestrel Outfitters]]"`, and its client note holds:

```yaml
tags:
  - client
client_code: KES
address:
  - 40 Trailhead Road
  - Pinecrest, ST 00000
```

- **The note needs nothing in it,** only the tag and the folder. *Invoice* helps with the rest: it asks who a project bills when nothing says, makes a client that's named but isn't a note yet, and offers to tag or move in a note it bills that isn't a client yet (see *Who it bills* under *Invoices → Making one*). Plainday reads no client note outside the client folders.
- **What an invoice reads from it,** all optional:
	- `billing_name`: the name on the invoice, when it isn't the note's name (the demo's Friends of Pinecrest Library);
	- `address`: a list, a line each;
	- `client_code`: the letters after an invoice's number (`1001-KES`). *Invoice* asks for it the first time and saves it here. It isn't named `code`, so Obsidian doesn't suggest values from other notes' `code`.
- **Which note an invoice bills,** the project's or a parent's: see *Invoices → Making one*.
- **The demo's client folders** are `Reference/Entities` and `Reference/People`. Its three organizations are tagged `client`; its two people, contacts at them, aren't. Each folder has its own template: `Config/Templates/Client Organization.md` (`email`, `phone`, `website`) and `Client Person.md` (`email`, `phone`, `role`).

## Areas, projects and task notes

- **🗃️ Areas** are folders inside `Projects`, each with a folder note of the same name tagged `#area` (`Projects/Freelance/Freelance.md`). They group projects, and can hold notes that belong to the area but to no one project, and time logged to the area itself (see *The time report*).
- **⭕ Projects** are folders inside an area, or inside another project (a sub-project), each with a folder note tagged `#project`. They hold every note and task note for that project. A new project starts at the top of `Projects/` (*New project*, *Convert to project*), and *Move to project* puts it in its area. Until then it has no parent to inherit a rate from, so its time shows under Problems as billable with no rate.
	- **A folder and its note share a name.** Rename the note where it is and Plainday renames its folder to match; rename the folder and it renames the note (see *SyncProjectName*). A rename it can't follow, such as one made outside Obsidian, leaves the two apart, and then the folder holds no project or area: the menus leave it out, and the notes in the folder are filed under the project or area above. The time report lists the note under Problems, on its own note and on the one above, until the two names match: "This project note's folder is named Kestrel Fall Catalog, so the menus leave it out and the notes in that folder are filed under Kestrel Outfitters 2026; give the folder and the note the same name". Problems the rename sets off, such as a `parent` that names the renamed note, clear with it.
- A project note's properties are Plainday's, written when it's made: `aliases`, `tags`, `status`, `parent`, `start`, `due`, `who`, `client`, `bill_to`, `project_code`, `rate`, `rate_type`, `max_hours` and `include_subprojects`, then the Project template's (the repository's adds `id`). An area's are its alias and `tags: area`. `status` starts at `To Do`; the others it takes are `Active`, `On Hold`, `Done` and `Canceled`. `client`, `rate` and `rate_type` start empty, to be filled in rather than assumed. `bill_to` starts empty too: it's for a project billed to someone other than its client, such as an agency that subcontracts the work, and *Invoice* bills it instead of `client` (see *Invoices → Making one*). The demo's Pinecrest Library Brochure has both: the library is the client, and its Friends group pays. It's a flat fee, and flat fees aren't invoiced yet, so no demo invoice shows its bill-to. Two properties cap the work: `max_hours`, which a new project gets empty, or `contract_max` (an amount, divided by the rate).
- **Its look in Notebook Navigator:** with Navigator installed, a new project's folder gets a red circle and a new area's a green archive, or the icon and color you've given the `project` or `area` tag in Navigator, if you have. Its note is pinned in the folder when Navigator's *Pin created folder notes* is on, as Navigator does for the folder notes it makes. A folder that already has a look keeps it. Navigator keeps the look in its own settings, or, with its *Use frontmatter metadata* on, in the folder note's `icon` and `color`. Without Navigator neither happens, and the note gets no `icon` or `color`. This happens for every new project or area (*New project*, *New area*, *Convert to project*); give older ones a look in Navigator's folder menu.
- **For invoices** (see *Invoices*): `include_subprojects` (a checkbox, off by default) puts the sub-projects' time on the project's timesheet and invoices; `earned` (a date) says when a flat fee was earned, and *Invoice* sets it. Three optional ones print on its invoices when set: `project_code` (as *Project code*: the client's own code for the work, which a new project gets empty), `requested_by` and `terms`.
	- **`project_code` used to be `client_project_id`.** *Invoice* reads only `project_code` now: to rename them all at once, right-click `client_project_id` in Obsidian's *All properties* view and choose *Rename*. A Project template of yours that still sets `client_project_id` gives new projects both. Sent invoices keep what they printed.
- **A project note's tasks** are every checklist line at its left edge, whatever heading they're under. A task moved into a project goes at the end of the note's `## To Do`, which is made just above `## Time Report` when the note has none, or at the end of a note with no report. A line that's already there stays where it is.
- **Task notes** are notes tagged `#task` that give a task room for notes and subtasks. A subtask at the left edge of the note can have its own day, deadline and note. A nested one can have its own deadline and note, never its own day or project (see *A nested task is part of the task above it*), though *Schedule* can send one to another day on its own (see *Schedule a nested task*). A task note and its subtasks share one project, and so do a log note and its follow-ups: a task that belongs to another project is written there, with the log linked in its text if you like, which ties nothing. The commands keep them together, and a subtask you give another project leaves its note first, a task of its own (see *Add project link*). The task's line in a daily note always links its task note (see *Links at the end of a line*).
- **`parent`:** every note inside a project or area has a `parent` property linking the nearest folder note above it: a task note's parent is its project, and a project's is its area or the project it sits in. Moving notes or folders keeps it current (see *SyncArea*), except on an invoice, whose `parent` is the project it bills. *Move to project* moves a note, a log or a whole project into another project or area.
	- **It's a copy of what the folder says, and decides nothing.** A note's project is its folder's, and so is a project's outer project and the rate it takes from it. Bases views read `parent`, so it's kept. There are two exceptions: an invoice's `parent` says which project it bills, and a project in `Archive` reads its `parent` when no folder says what it sat inside (see *Archived projects*). A `parent` that names another project than the note's folder is listed under Problems.
	- **It used to be called `area`.** A note that still has `area` is read the same way, and moving it into a project or area renames the property to `parent`. To rename them all at once, right-click `area` in Obsidian's *All properties* view and choose *Rename*.
- **Log notes** keep their details as properties: `parent`, `date`, `time`, `endTime`, `who`, `topic`, `series`, and sometimes `absent`, `guest`, `project` or `related`.
- **A finished project or area** has a `status` of `Done` or `Canceled`, in any case. It drops out of the menus that file notes and link projects: *Add project link*'s and *Move to project*'s. `On Hold` isn't finished, so it stays. *Invoice* still offers a finished project, since its time may still need billing. Its time still counts. A task can leave it like any other project, and its lines' ⭕ changes with it, unless that time is on a sent or paid invoice (see *Add project link*).
- **Finished projects** move whole into `Archive`. Exclude `Archive` from search in Obsidian's settings, and old projects drop out of the Quick Switcher and the project lists. Their time stays in every time report, past weeks, months and years included, so your history stays whole (see *Archived projects* under the time report).

## Daily notes

This section is the spec for how daily notes are written, for you and for any agent editing the vault.

### The periodic notes

| | Daily note | Weekly note | Monthly note | Yearly note |
| --- | --- | --- | --- | --- |
| Filename | `YYYY-MM-DD`, or your daily notes' format | `gggg[w]ww`, e.g. `2026w38`, or your pattern's or Navigator's | `YYYY-MM`, or your pattern's or Navigator's | `YYYY`, or your pattern's or Navigator's |
| Folder | `Reference/Planner/days` | `…/weeks` | `…/months` | `…/years` |
| Frontmatter | `aliases: M/D/YY dddd` (`9/16/26 Wednesday`, in the date format: see *Settings → Dates*) | `aliases: Week of M/D/YY` | `aliases:` with one entry, e.g. `September 2026` | none |
| Holds | That day's events, then its tasks | Tasks for the week with no day yet; its time report | Tasks for the month with no day yet; its time report | Tasks for the year with no day yet; its time report |

- Where they go and what they're called follow *Settings → Plainday → Folders → Periodic notes*: Notebook Navigator's calendar patterns (`[days]/YYYY-MM-DD`, `[weeks]/gggg[w]ww`, `[months]/YYYY-MM`, `[years]/YYYY` in the demo) when it's the source, else the Daily notes plugin for a day and Plainday's own patterns for the rest. Attachments stay at the `Planner` root. A note named like a periodic note anywhere else isn't one.
- **Folders by date work.** A folder and a format with folders in it are read as one path, from either source:

| Setting | 11/21/2026's daily note |
| --- | --- |
| Daily notes plugin: folder `Journal`, format `YYYY/MM/YYYY-MM-DD` | `Journal/2026/11/2026-11-21` |
| Daily notes plugin: format `[Journal]/YYYY-MM-DD` | `Journal/2026-11-21` |
| Notebook Navigator's defaults: `YYYY/YYYYMMDD`, no periodic notes folder | `2026/20261121` |

- A note counts only in the folder its own date gives: `Journal/2026-11-21` or `Journal/2026/12/2026-11-21` isn't a daily note above. Plainday makes a new one there, folders and all, where the Daily notes plugin and Navigator's calendar look for it too.
- Navigator with no periodic notes folder of its own puts its patterns under the top of the vault, as it does itself.
- **A note's name gives its whole date by itself.** Plainday reads a periodic note's date from its name alone, so a daily note is named `2026-09-30`, not `09-30` in a `2026` folder, and a weekly note `2026w40`, not `W40`. The settings warn when the names don't, and the date commands stop until they do (see *Folders → Periodic notes*). A link to one on a task line, such as a 🚩 or a forward date, is read the same way, by the name it links (see *Links at the end of a line*).
- **Plainday makes them, and finishes any other new one.** A note made by *Plan*, *Jump to date*, *Schedule*, the calendar sync or the time report goes in its folder with its alias, then gets your template for that kind of note, if it has anything in it. One made another way is finished too (see *FinishPeriodicNotes*): one made blank (a click on a link to a missing day, a date typed as a new note's title, Notebook Navigator's calendar or the Daily notes plugin with no template) at once, filed in its folder and given its template and alias; one whose maker wrote a template into it gets its alias when you leave it. The alias is written from the date, so a vault whose daily notes are named `DD-MM-YYYY` gets `9/21/26 Monday` too. Nothing reads the alias: it's what the quick switcher and link suggestions match when you type a date.
- A daily note has no headings above its list. It opens with one checklist, its **top list**: events first, then tasks. Anything that isn't a task goes under `## Notes` below it.
- The top list is the checklist a note opens with: the first thing after the properties (blank lines aside), starting with a task or an event at the left edge, and ending at the first blank line or heading. A second group can follow under a plain label (`After lunch:`), but Schedule and the calendar sync only ever write into the top list. A checklist under `## Notes`, or one that starts with a plain bullet, isn't it.
- A note with no top list gets one when a task or an event first arrives: right under the properties, above anything written there, with a blank line between. So a day you've only written notes in (the demo's 9/19) takes a scheduled task at the top, not below the notes.
- A weekly, monthly or yearly note keeps its tasks the same way, in a top list right under its properties and above `## Time Report`, the way the demo's `2026w38` and `2026-09` do. A yearly note has no properties, so its top list starts on its first line. *Schedule* puts a task there for `next week`, `next month` or `next year`; schedule it from there to a day when its time comes.

### Line types

| Marker | Meaning |
| --- | --- |
| `- [<]` | **Event**: something on the calendar |
| `- [ ]` | Open task |
| `- [/]` | Started, not finished (keeps the `/` when scheduled) |
| `- [x]` | Done |
| `- [>]` | **Forwarded**: worked on here and continued on another day, or sent out of a non-daily note; also an event the calendar moved after you'd made notes on it |
| `- [-]` | Canceled; also an event canceled or deleted in the calendar |

- `[<]` always means an event, never a task. Events stay `[<]` after they happen; they're never checked off. (The Task Status plugin labels `<` "scheduling"; ignore the label.)
- `[>]` is always a task, with one exception: an event that moved to another day after you'd added notes under it (see *Calendar sync*).
- A tick on either line of a sent task checks off both, and a click on a `[>]` box asks before it changes anything: see *Checking off a task*.
- Other Task Status markers (`[?]` question, `[!]` important, `[I]` idea, `[i]` information, `[b]` bookmark, `["]` quote, `[*]` star…) are annotations with no scheduling meaning.
- **Plainday draws these markers,** in Live Preview and reading view, the same in every theme: a calendar for `[<]`, an arrow for `[>]`, a half-filled box for `[/]`, and a gray box with a white dash for `[-]`, its text struck through. A `[>]` or `[-]` line's text takes the gray your theme gives a done task's. If a snippet of yours colors done tasks itself, set that gray in it as well, such as `body { --checklist-done-color: var(--color-base-40); }`, and these follow. Without that, Obsidian shows every mark but a space as a ticked box. If your theme already draws them, turn *Settings → Plainday → Editor → Draw task markers* off.

### Events

Format: `- [<]`, the start time, **one tab character**, the title. Times are lowercase with no space and no leading zero: `9:00am`, `1:30pm`. An all-day event has `All day` in place of the time, then the same tab. Typed by hand, a space after the time works too: *Add note* and *New event log* read it, and the log gets that start time. The tab is what the calendar sync writes and keeps current.

```markdown
- [<] All day	Farmers market
- [<] 9:00am	Weekly planning
	- 9:30am
- [<] 10:00am	Homepage review with Imogen [[Kestrel Outfitters 2026|⭕]] [[2026-09-14 Homepage review with Imogen|⋯]]
	- 10:00am - 10:45am
- [<] 1:00pm	Call with Rafe Oakes [[Pinecrest Library Brochure|⭕]]
	- 1:30pm: 🆓 quick check-in, not billing it
- [<] 2:00pm	Delivery window for the new monitor ℹ️
	- 4:00pm
- [<] Printer call [[Pinecrest Library Brochure|⭕]] [[2026-09-18 Printer call|⋯]]
```

- **Order:** events sit at the top of the checklist. All-day events come first, then timed events in time order. The calendar sync inserts events in that order; Schedule never moves events.
- **An event with notes** gets a log, linked at the end of its line the way a task links its note: `[[2026-09-14 Homepage review with Imogen|⋯]]`, a log note named with the day and the title, after the ⭕ for the project it's filed in. The title stays plain text. *Add note* on an event line adds the link, with the daily note's day, and makes the log.
- **Older lines** wrap the title in the log link instead (`[[2026-09-14 Homepage review with Imogen|Homepage review with Imogen]]`). Every script still reads them, and the calendar sync writes one the new way whenever it updates the line.
- **A new log writes that link itself.** A log made with *Add note* or *New event log* links the event line whose title matches it (exactly, or else the one line its title is the start of), with a ⋯ at the end, and the line's ⭕ set to the project the log is filed in. A log whose event has no line gets `- [<] Title [[Project|⭕]] [[log|⋯]]` with no time, after the timed events and above the tasks (the printer call above); a missing daily note is created first. When the calendar later brings that event, the sync adopts the timeless line and gives it, and the log, their times.
- **The line under an event** is its end time (`- 9:30am`), and that's the event's time: once the event has ended, the report counts it from start to end, on the project its ⭕ or 🗃️ link names, else *Unassigned*.
- **Ranges under an event** are its time instead (`- 10:00am - 10:45am`), and the end line is then ignored. An interrupted event has two ranges. A range with a label (`- 10:30am - 12:00pm: prep`) is related work.
- **The end line can take a note** after a colon, like a time entry: `- 1:30pm: 🆓 quick check-in, not billing it`. The sync keeps the note when the end time changes, and when the event moves to another day the note goes with it (or stays on the line when it's forwarded). A 🆓 on the event line itself travels with the event, like a ⭕.
- **Multi-day events** appear only on their first day.
- **ℹ️** among the links and marks at the end of an event line marks an event you're free during (Free in Google or Outlook; an iCloud event never gets it from the calendar, since iCloud's links don't say): not your time. The sync writes it on a new line when the calendar shows the event as free, and sets it to match whenever the calendar switches the event between free and busy (see *Calendar sync*). The time report never counts a free event and never checks it for overlaps.
- **Didn't go?** Mark the event `[-]` by hand: the report ignores anything but `[<]`, and the sync keeps the line current whatever its box.
- A busy `[<]` event with no end line under it is listed under Problems once it has started ("has no end time under it, so it isn't counted"). One that ends when it starts counts for nothing, quietly. A timed event that ends on another day gets no end line from the sync, unless it only runs past midnight.

### Tasks and time tracking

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
	- ***Toggle time entry*** run on it, or on any line under the task, acts on the line at the top of the nest.
- **Time goes under the task, never under a nested task:** a nested task has no time or project of its own (see *A nested task is part of the task above it*, above). Note what the time was for after the entry's colon, as the catalog shoot above does. A nested task can link a note in its text, like the shot list. An entry under a nested task doesn't count, and the report lists it as a Problem: move it up under its task, or outdent the nested task into a task of its own. Counting it too would give you a right total and no reason to fix the line.
- Lines nested under a time entry (`- Invoiced under 9/30`) are notes about it, not entries. A single time (`- 9:30am`) is an event's end time, not an entry. An end earlier than a pm start runs past midnight: `- 10:30pm - 1:15am`.
- Ranges under events count the same as ranges under tasks.
- **An ended event counts, and is checked for overlaps.** With the sync's end line under it and no ranges of its own, its start-to-end span is an entry: its hours count (Unassigned when nothing on the line names a project, so busy personal events add to Total and never to Billable), and work logged during a busy event shows under Problems. Free (ℹ️), all-day, `[-]` and `[>]` events never count and never overlap anything, and an event that hasn't ended yet counts for nothing.
- *Toggle time entry* (`⌘T`) types the times for you.

**Where the system works: three folders.** The daily, weekly, monthly and yearly notes (where *Settings → Plainday → Folders → Periodic notes* says they are), and every note in `Projects` and the `Inbox` (as *Settings → Plainday → Folders* names them), are the system's. On a line anywhere else (a person note in `Reference`, a note at the top of the vault), *Schedule*, *Due date*, *Add note* and *Add project link* change nothing and say so: "Plainday only acts on periodic notes or notes in the Projects or Inbox folders. If you think you're seeing this message in error, check your periodic note and folder settings.", or for a note in the archive, "Marlowe Bakery Rebrand is in Archive, where no command works, so nothing changed". A checklist there is a plain checklist, and a task ID on its lines joins no task. The time report also reads `Archive`, for finished projects' time (see *Archived projects*), and the invoice folder. To bring a note in, drag it into `Projects` or the `Inbox`.

**A project outside those folders doesn't count.** A note tagged `#project` or `#area`, a timesheet or an invoice counts only in Plainday's folders: `Projects`, the `Inbox`, `Archive`, the invoice folder and the periodic notes' folders. Drag a project folder anywhere else, and a ⭕ or 🗃️ that links it is listed under Problems on its day, with its time Unassigned: "has a ⭕ linking Garden Club Newsletter, which is outside Projects and Archive, so its time is Unassigned: move the project back into Projects". The error log lists it once, linking the project note, since moving it back fixes every line. An invoice moved out stops counting, so its entries look unbilled and *Invoice* could bill them again; a timesheet moved out isn't updated, and the next report makes a new one beside its project.

**Billable or 🆓.** Time counts as **billable** only when it's someone's to bill: the entry belongs to a project, that project isn't `non-billable`, and there's no 🆓 on it. Everything else goes in the **🆓** column. Billable is what you could invoice; Total is still every hour worked.

- 🆓 right after the colon, before any note, doesn't bill that entry: `- 11:15am - 11:45am: 🆓` or `- 5:30pm - 6:10pm: 🆓 fixing my own mistake`.
- 🆓 on the task or event line itself, as a word of its own anywhere on the line, makes every entry under it 🆓 (a task worked on all day that you won't bill). On an entry, or after an end line's colon, it applies to that one.
- 🆓 on both a line and an entry under it still counts as 🆓, and is listed under Problems, so a stray mark is never decided silently. A 🆓 that isn't a word of its own (`Task🆓`) counts for nothing and is listed too.
- On a billable project, 🆓 is the only thing that frees an hour, so the 🆓 column on a client's row is exactly what you comped them.
- Time with **no project** (errands, exercise, admin) is never billable. It shows as *Unassigned*, and Problems still counts it, so a forgotten project link is visible.
- A project with time on it and **no `rate_type` at all** counts as billable and says so under Problems: billing too much is a mistake you'll notice, invoicing nothing quietly isn't. The demo's Block Party Poster shows this.

### The time report

The **Time report** command writes summaries of the time logged in daily notes. On the desktop it runs by itself when Obsidian starts (*TimeReportOnStartup*); to see fresh numbers after logging time, reload Obsidian or run **Plainday: Time report**. A phone doesn't run it at startup: it gets the updated notes through Sync, so two devices never rewrite the same blocks (the command still works there). It writes to these notes, the one you're on included: an open note is updated through its editor, which keeps its folds.

| Note | What it shows |
| --- | --- |
| Each project or area note with entries | Under `## Time Report`: a first line linking a project's timesheet note (*Timesheet*) beside when it was updated, then **Problems** when there's anything to say, then the note's summary: its hours, Earned and effective rate (see *Summary* below). Then **By Project**, only when time was logged to a sub-project: the note's own row first (blank when it has none), a row per sub-project, and a **Total**. Then **By Week** or **By Month** (see *Weeks or months* below): the note's time with its sub-projects', newest first, and a **Total** that matches By Project's. Then its **Invoices** (see *Invoices*) |
| Each project's timesheet note | **Problems** when there's anything to say, then every entry, billable and 🆓, in one table under each kind's total (see *Timesheets*). The note sits beside the project's note, named after it (`Kestrel Outfitters 2026 timesheet`), and takes the project's new name when the project is renamed (see *SyncProjectName*); on the desktop, it's made when the project first has time. An area gets none unless it's billed by the hour |
| Each weekly and monthly note for a period with entries, or a flat fee earned in it | Under `## Time Report`, each part under its own H3: the period's **Problems** when there's anything to say, then **Earnings**, when anything bills: a row per project that bills, with its Billable hours, Rate and Earned, and an **All** row (see *Earnings in weekly and monthly notes* below). Then **Hours**, a row per project and an **All** row, with a column per day in a weekly note (`Sun 9/13` … `Sat 9/19`, each linking its daily note by the note's name) or per week that overlaps the month in a monthly note (each linking its weekly note; a straddling week counts only that month's days), then the period's total. On the desktop, missing weekly and monthly notes are created first; a phone only refreshes notes that exist |
| Each yearly note | Under `## Time Report`: **Problems** when there's anything to say, then an **Earnings** table with a row per project that earned something by the hour that year, and each flat fee earned that year, in its month; then an **Hours** table (billable + 🆓) with a row per project, non-billable ones and Unassigned too. Each has a column per month linking its monthly note, the year's total and an **All** row |

Weeks, and the weekly, monthly and yearly notes' names, follow your week settings, as *Jump to date* and *Schedule* name them (see *Typing a date*): in the demo, Sunday to Saturday, named `2026w38`. With an ISO week pattern (`GGGG-[W]WW`), weeks run Monday to Sunday, and so do a weekly note's day columns, a monthly note's week columns and a project's *By Week* rows. Day names in the column heads stay English. The demo's `2026w38`, `2026-09` and `2026` notes show each kind.

- **The block:** each report sits between `%% time:start %%` and `%% time:end %%`. A run replaces only that block, and only when the numbers changed; the *Updated* line says when they last did. Text outside the block (an `## Invoices` section, say) and folds stay. `## Time Report` stays at the end of the note, with a blank line above it, and is added back if it goes missing; so tasks can go at the top of weekly, monthly and yearly notes, but nothing goes below the report.
- **Tables come padded,** the way Obsidian's table editor pads them: spaces line up every `|` in a column, and the row under the header is dashes across each column. Obsidian pads a table the first time the cursor enters it and saves the note, so a table written any other way changed on every visit, and the next report run wrote it back. Now entering one changes nothing, and in the Selectable Tables plugin, Enter opens its cells. Every table the system writes is padded this way: the reports', the timesheets' and the invoices'. In Source mode some columns don't line up by eye: Obsidian counts ✅ as one character and ⚠️ or 🆓 as two, and a link by its whole source, so a column under a linked heading is as wide as the link's text. In Live Preview and Reading view the tables look the same as before. The first report run after the update rewrites each block and timesheet once, into this form.
- **The old heading:** reports used to sit under `## Time tracking`. A run renames it `## Time Report` where it sits right above the block (only blank lines between), as it does `## Time report` in any other case, and puts a new block under an old heading rather than add a second one; a note that already has a `## Time Report` of its own elsewhere keeps both as they are. So the first run after updating rewrites every report note once, and Sync carries them to your other devices.
- **At startup** it waits until Obsidian has finished indexing the vault, and writes nothing if it can't find any project notes.
- **No prose:** the reports hold an *Updated* line, a project's summary, the tables and Problems. Entry-by-entry detail is in each project's timesheet note.
- **Links** in the reports name the project or area, `[[Kestrel Outfitters 2026]]`, `[[Household]]`. A table that lists projects lists them first, then a bold **Area** row that heads the areas below it, as *Project* heads the table, then the areas, so an area needs no mark of its own. That row has no numbers, so the rows still add up to **All**.
- **Earnings in weekly and monthly notes:** a row per project that bills, with **Billable** (its billable hours), **Rate** (from `rate` and `rate_type`: `$95/hr`, `$1,200 flat`) and **Earned** (billable hours × an hourly rate, priced a day at a time, as an invoice bills them; at a whole-dollar rate, Earned and the invoices agree to the cent), then **All**. Non-billable projects and Unassigned are in Hours only. A flat fee's row has `–` for its hours, which aren't billed one by one. A flat fee can't be invoiced yet, so its Earned is the fee in the period its note's `earned` date falls in, and N/A otherwise; *Invoice* sets `earned` when you run it on the project. A period with no time but an earned fee still gets its note and its row. With only flat fees not earned in the period there's no All row. A project with billable hours and no rate (one with no `rate_type`, say) has a row with no Rate or Earned. The yearly Earnings table lists the projects that earned something by the hour and the flat fees earned that year, so it leaves out projects with no rate. A sub-project with no `rate` or `rate_type` of its own uses its parent's: the demo's Kestrel Fall Catalog bills at Kestrel Outfitters 2026's rate. `rate_type: non-billable` keeps a project's hours out of Billable as well as Earned.
- **Columns of a project or area note's tables** follow how the note bills:
	- **Billed by the hour, or with no `rate_type`:** Exact, Total, 🆓, Billable, Rate and Earned. Rate is only in By Project, where sub-projects can differ; the rows of By Week or By Month all share the note's rate.
	- **A flat fee:** Exact and Total. Its hours aren't billed one by one, so it has no 🆓, Billable or Earned; the fee is in the summary.
	- **Non-billable** (an area with no `rate` included): Exact and Total.
	- **A By Project table that mixes them** has the full set; a non-billable or flat row leaves its Earned blank, and its Rate says `non-billable` or `$1,200 flat`.
	- **Rounding:** each row's Earned and Invested is priced on its own. At a rate that isn't a whole dollar, rows of the same day can add up to a cent more or less than Total, which is priced as an invoice bills it.
	- **Invested:** a non-billable note with a `rate` adds Rate and **Invested**, its Total hours × that rate, priced the way Earned is: what billing that time would have brought in. It's for time that's an investment, such as an R&D area, and it never counts as Earned, in any table or on an invoice. The rate is the note's own, or its parent's when the parent is non-billable too; a non-billable sub-project of a client project doesn't take the client's rate, and a sub-project that bills never bills at a non-billable parent's rate (it's hourly with no `rate` until it sets one). The demo's Garden Club Newsletter shows it.
- **Summary:** a few lines at the top of a project or area note's report, its sub-projects included, the values lined up with two tabs in Live Preview (Reading view shows a tab as a space):
	- **Hours:** the hours used, and with a cap (`max_hours`, or `contract_max` ÷ the hourly rate) what's left: `20.50 used | 39.50 left`, or `… | 0.50 over` past it. For a project billed by the hour, *used* is its billable hours, as *Invoice*'s cap warning counts them; for a flat fee or a non-billable note, every hour.
	- **Earned:** for a project billed by the hour, its Earned, then what's unpaid when anything is: the Earned of every billable entry not billed on a paid invoice (`$1,947.50 | $1,258.75 unpaid`). Time not invoiced yet, and invoices sent but not paid, are unpaid. A paid invoice counts for what it billed: an entry changed since is unpaid only for the time it gained, and one on two paid invoices is paid once.
	- **Flat fee:** a flat-fee project's fee, `$1,200`, plus the fee of any sub-project that sets one of its own, and the day it was earned once it's set: `$1,200 | earned 9/30/26`.
	- **Eff. rate:** the effective hourly rate, what the work has paid an hour. For a project billed by the hour, Earned over its hours, 🆓 and non-billable sub-projects' included, so it's never above its rate (unless a sub-project bills at a higher one) and falls as 🆓 time goes in; a flat sub-project's time and fee are its own. For a flat fee, the fees (and anything earned by the hour below it) over every hour, so it falls as the hours grow.
	- A non-billable note gets a summary only when it has a cap, and then only Hours. The rate itself isn't shown; with sub-projects, By Project's Rate column has it.
- **Weeks or months:** an area's report goes by month, since its time never ends. A project's goes by week while its entries span 13 weeks or fewer, then by month, by itself, so a year-long project never reaches 52 rows. By month, the months of the year of the latest entry each get a row linking the monthly note (`September 2026`); each earlier year is one row, linking the yearly note. A week's row links the weekly note (`9/13-9/19`).
- **Only past work counts:** an entry that hasn't ended yet (times filled in ahead under a synced event, say) is left out until it has.
- **Rows add up:** in the tables that list projects (weekly, monthly, yearly), each row counts only that project's own entries, so the rows add up to **All**; a parent project gets a row only when time was logged to it directly. A project's own note totals it with its sub-projects: By Project lists them, and By Week or By Month includes their time.
- **Which project an entry belongs to:** the line says where the time goes, or the time is *Unassigned*. The report reads the top-level task or event line the entry sits directly under: its `⭕` or `🗃️` link to a project or area note, e.g. `[[Kestrel Outfitters 2026|⭕]]`, says where the time counts (an archived project's counts like any other). With neither, it's *Unassigned*. Only the links that end a line count (see *Links at the end of a line*): a link in the text is part of the title, even a link to a project.
	- **Nothing else is read to work out a project:** not a ⋯, a ↗ or a log, not `parent`, and not any other line. The system doesn't guess. A line gets its project when it's written or when you assign it: *Schedule* gives a line sent from a note that note's project, *Add note* gives a line with none its note's project, *Move to project* gives a line with none that links the moved note the new project, the calendar sync gives a recurring event's lines the project you put on the series, and *Add project link*, or you by hand, sets it.
	- **When a line disagrees with itself, nothing decides.** That's two project links on the line that name different projects, or a ⭕ that names one project while the line's own note (its ⋯, or the log an older event's title is wrapped in) is filed in another. The time counts toward neither, isn't billed, and is listed under Problems (below).
	- **Outside a daily note** no time counts. Where a command needs a project for a line in a project note or task note, it takes the note's.
- **Areas:** time linked to an area (the demo's *Water the tomato beds* on 9/14, under Household) counts toward the area, as a row of its own under **Area** in the weekly, monthly and yearly reports. It never adds up the projects inside it: an area holds projects and its own time, not a total. An area note gets its own report under `## Time Report`, as a project note does, by month, but no timesheet unless it's billed by the hour (see *Timesheets*). An area's time is 🆓 unless the area note sets a `rate` or `rate_type`, which then work as on a project, except that a `rate` with no `rate_type` is listed under Problems: it makes the area billable by the hour, and a rate meant to value its time wants `rate_type: non-billable` (see *Invested*); an area is never a sub-project, even when filed inside a project's folder, so it never takes a client's rate. Only notes tagged exactly `#area` count, as the project and area menus read them.
- **Archived projects** (in `Archive`) count like any other: their hours, Earned and flat fees stay in the weekly, monthly and yearly reports of the periods they were logged in, their own notes and timesheets stay up to date, and their Problems are listed, so you can leave an explanation in the note. The one exception is an invoice whose Billed entries can't be read: that only matters when the project is invoiced, which an archived project never is, so it isn't listed (see *Invoices*). Only the commands treat them differently: the menus and the Invoice command don't offer them, and no invoice bills their time. Archiving never moves time: a line counts as it would if the project were live. A sub-project's folder can be moved into `Archive` alone, and then no folder says what it was inside, so a project in `Archive` reads its `parent`: it keeps the outer project's rate, and a finished phase still counts toward its live parent's total and hours cap, so archiving it doesn't free contract hours; it stays out of the parent's timesheet and invoices. A live project never reads `parent`, so a live project is never under an archived one. The demo's Marlowe Bakery Rebrand, archived on 8/28, still counts in August's reports, and its note shows its Earned as unpaid, since the demo has no invoice for it.
- **Sub-projects** (a project folder inside another project's folder: only the folder makes one) keep their own hours; only the parent's own note adds them to its total.
- **Rounding:** Billable, 🆓 and Total round each entry **up** to the next 15 minutes (2:01 → 2:15), so any work counts and 15 minutes is the minimum. Exact is unrounded. The step is `ROUND_TO` in `timeReport.js`.
- **Daily notes are only read.**

**Problems** lists what the report couldn't count cleanly: a line that disagrees with itself or its own note, a line whose note waits in the `Inbox`, time and marks on a nested task, a ⭕ outside the periodic notes, a subtask's day in another project than its note, a nested task's note in another project than its task, a task whose deadlines differ, a link to a day whose label shows another day (each below), running clocks, ends before starts, overlapping entries (on any day, even across midnight), list lines that look like time ranges but aren't `- h:mmam - h:mmpm` bullets, 🆓 after other text on an entry or on both a line and an entry under it, busy events with no end line, entries or events of 12 hours or more, unclosed code blocks or comments, entries with no project, and a task whose lines disagree (see below). Problems about a project itself (such as a `rate` that isn't a positive number, an hourly project with no `rate`, no `rate_type`, an area with a `rate` and no `rate_type`, two archived projects each inside the other) are listed on the project's note and its timesheet, and on every weekly, monthly and yearly note whose period has time on that project or on a sub-project of it, so a period's report says why its hours count the way they do.

- **A line that disagrees with itself:** two project links that name different projects (take the wrong one off), or a ⭕ that names another project than the one its own note is filed in, archived or not (a note moved by hand leaves its lines like that): run *Add project link* on the line, which moves the note too, or *Move to project* on the note. Each top-level line of a daily, weekly, monthly or yearly note is checked, with or without time under it. Nothing decides, so the line's time counts toward neither project, and isn't billed, until you fix the line. It's listed on both projects' notes, on the timesheet of each that has one, in *Fix first?* when you invoice either, on an invoice that billed the time before, and once on the line's weekly, monthly and yearly notes, where they have a report. A week with no time in it gets none just for this; its project's notes still list the line.
- **A ⭕ on a line whose own note waits in the `Inbox`:** the time counts toward the ⭕ and bills as usual, so it's not in *Fix first?*. The line is listed until the note is filed, and its timesheet rows are ⚠️: run *Add project link* on the line, or *Move to project* on the note.
- **Time under a nested task** doesn't count, and is listed on its day's reports, on its task's project and in *Fix first?*: move it up under the task, or outdent the nested task. A billed entry that's now under a nested task says so on its invoice. An event nested under a task counts the same way.
- **A ⭕, 🗃️, ↗ or task ID on a nested task** counts for nothing, in any note in the system, and is listed: outdent the line into a task of its own, or take the mark off. Its 🚩 and ⋯ are its own, and a block ID of your own on a nested line is fine. A nested task *Schedule* sent on its own is the exception: on its line under its task, the ID is its subtask's, so it isn't listed, and its forward date is checked as a sent line's (see *Schedule a nested task*). In a daily, weekly, monthly or yearly note that's any nested line ending in a task's ID, whatever its box; in a note, only its `[>]` line.
- **A `parent` that names another project than its note's folder,** in `Projects` or the `Inbox`, is listed on both projects' notes: set `parent` to the note's project, or clear it for a note in the `Inbox`. A note with no `parent` isn't compared, nor is an invoice, a timesheet or anything in `Archive`.
- **A ⭕ or 🗃️ at the end of a task line outside a daily, weekly, monthly or yearly note** says nothing, since the note's folder says its project, and may name the wrong one: take it off, or, when it names another project, move the task there. It's listed on the note's project only, or for a note in no project (one in the `Inbox`, say), in the weekly, monthly and yearly notes under the day its forward date names, or else today, with a word to file the note. Only a task line is read, a checklist line at the left edge: a ⭕ on a plain bullet is text, such as a pointer in a log to another project's note, and so is one inside a line's text. Its line counts no time, so it's not in *Fix first?*.
- **A subtask's day in another project than its task note or log:** a task and everything under it share one project, so a subtask's day line (the line with its ID in a daily, weekly, monthly or yearly note) names the project its task note or log is filed in. A day line that names another, or none while the note is filed in a project, or one while the note waits in the `Inbox`, is listed as a *Project disagreement*, with the line's title, the project it counts toward and its note's. The fix: *Add project link* on the subtask's day line, picking its note's project to keep it with its task, or another to take it out of the note as a task of its own; or *Move to project* on the task note, which moves the whole task. Where neither can, the Problem says to set the line's ⭕ to the note's project by hand: a note filed in a finished project, which isn't in their menus, or a task note or log in `Archive`, where no command works. Its time counts toward the project the line names until you fix it, so it's listed on both projects' notes and timesheets, its entries are ⚠️ on the timesheet of the project the line names, it's in *Fix first?*, and it's on the reports of its line's week, month and year. A nested task *Schedule* sent on its own is a subtask too: its `[>]` line, under its task in the note, is its line there. A task note or log in `Archive` is compared too; a ↗ alone, and the subtask's own line in the note, decide nothing.
- **A nested task's note in another project than its task:** a nested task's note (the one its ⋯ links) is filed in its task's project. One filed in another project, or waiting in the `Inbox`, is listed as a *Project disagreement* on both projects' notes, and on its day's reports when the line is on a day. The fix: *Move to project* on the note, picking its task's project. A note in `Archive` is moved by hand. Nothing is listed while its task has no project. Its task's time counts either way, so it's not in *Fix first?*.
- **A task whose deadlines differ:** two 🚩 on its lines that name different days, or its task note's `due` and a 🚩 on one of its lines. A task's lines are the ones *Due date* writes: those with its ID and those whose ⋯ links its note, done, forwarded and canceled lines included. A subtask keeps its own deadline, so its lines aren't compared with its task note's `due`. So does a nested task: its 🚩 is compared with its own note's `due` and with any other line that links that note, never with its task's. A `due` that isn't a date isn't compared, nor is a log's, a plain note's or a project's own. The Problem names the task's dates but not where each one is, since a new deadline is the fix: run *Due date* on any line of the task to give it one. Each report says it once: the reports of the weeks, months and years its lines with a 🚩 are in, and the task's project. A line in a monthly note is the month's and the year's, not a week's. *Due date* doesn't change a note in `Archive`, so the Problem says to change that one by hand, after *Due date*, or in its place when every line is there. Nor does it change a `due` written another way than *Add note* writes it (with a comment, say): the Problem says so when the report has read that note, and *Due date*'s notice says so either way. Lines in `Archive` make a task of their own, apart from the lines in the system, since *Due date* never reads them. A deadline doesn't change what's billed, so it's not in *Fix first?*.
- **A link to a day whose label shows another day:** a 🚩, a forward date or the date in front of an older sent line whose label shows a month and day (`🚩 9/19`, `9/16`) other than the day the link names (9/18's daily note). Plainday goes by the note the link names, so it counts on that day; the label only looks wrong. For a 🚩, run *Due date* on the line to set the deadline again; for the others, fix the label or the link by hand. A label is read in the date format set now (*Settings → Dates*): one written in another format isn't compared, nor is a label without a month and day, nor a link to a week, a month or a year. It's listed on the line's reports and its project's, not in *Fix first?*.

Only the notes in the system and in `Archive` are checked: a checklist anywhere else is a plain checklist, and is never listed.

**A task whose lines disagree** is found through its ID, across all the notes, top-level lines only: a nested line's ID isn't one of its lines. A nested task *Schedule* sent on its own is the exception: its `[>]` line under its task is its line there, and in a project's or area's To Do it names that project like any other line. In the demo, after sending *Book two store staff to model the jackets* from Kestrel Fall Catalog's To Do, a ⭕ Garden Club Newsletter typed on its day line makes it a task in two projects. Its line under its task in a daily, weekly, monthly or yearly note names no project, so it isn't compared. The report lists the line it's on, and the lines it disagrees with, when a task:

- has lines that count toward **two projects** (or one that counts toward none while another does, unless it has a ⋯), with no line let off: a project change writes every line of the task and refuses to move billed time, so a line with time on a sent or paid invoice, or one in a finished or archived project, is listed like any other. The Problem gives one fix: *Add project link* on one of its lines, picking the task's one project (the project that billed the time, when there is any, since time can always go back to it). When every project its lines name is finished, none is in the menu, so it says to give the lines one project by hand. A line in `Archive` keeps the project of its folder there, and no command changes it: the Problem names its note and says to take the ID off it by hand, since the task went on without it;
- is **open on two lines**: a line copied by hand with its ID (take it off the copy), or a sent line a click turned from `[>]` back into `[ ]` (set it back to `[>]`, or *Schedule* it; the Problem says which);
- is **done and open**, or **done on two days**;
- has a sent `[>]` line in a note that isn't a periodic note with **no forward date**, or a **forward date that points where the task isn't** (the day has no line with that ID, or isn't open there; with the task open on two lines, a forward date naming either is right, since the open twice is listed already), or a `[>]` line on a day whose forward date names a day with **no line of the task** (one written before day lines had dates has none, and isn't listed);
- has **lines in two notes** outside the periodic notes (take the ID off the copy);
- has lines that link **two different notes with ⋯** (take one ⋯ off);
- has its **ID twice in one note**; or
- has **text after its ID**, which Obsidian no longer reads as an ID.

Only a task's ID is checked: a block ID on a line that was never sent is just a link target. A disagreement on a project shows on every project the task names, and only that kind, with a subtask's day in another project (above), marks timesheet entries ⚠️ or appears in Invoice's *Fix first?*. The others show on the day they're on and the task's project. A line that is on no day and counts toward no project (a task kept in an Inbox note, say) shows in the weekly, monthly and yearly notes, with a link to its note, under its week's, month's or year's first day, the day its forward date names, or else today. A Problem on a line in a project's or area's own note says *This project note has a task line (line 27)* (or *This area note*) in that note's report, and names the note in any other. Quoted lines stop at 80 characters. Malformed and running entries are listed but not counted. Code blocks and `%%` / `<!-- -->` comments are skipped. Problems come first in every report, right under the *Updated* line, in a `[!warning]` callout (orange in the default theme), so they aren't missed below a long table. With nothing to say, a report has no Problems callout. The demo has one of each kind on purpose: the 9/16 note has a mistyped entry (`2:30 - 3:45pm`), and Block Party Poster, a volunteer project whose `rate_type` was never filled in, is listed on its own note and on `2026w38`, `2026-09` and `2026`.

A project's own note also lists what's wrong with its invoices (see *Invoices*), and so does its timesheet, but no weekly, monthly or yearly note: a billed entry changed since its invoice was made (`- [[1001-KES]] (paid 9/15): [[2026-09-11|9/11/26]] 1:00pm - 2:30pm was billed, now 1:00pm - 2:45pm`; a draft's line ends `; rebuild it`, since *Rebuild* fixes it), an entry on two invoices, and, unless the project is archived, an invoice whose Billed entries can't be read. The demo's Kestrel Outfitters 2026 shows the first. An invoice with no project is listed too, on each project its rows bill: its `parent` is gone, or links a note that isn't a project, so nothing says whose bill it is. Set its `parent` to the project it bills. Its rows still count as billed, and its project's note lists what changed in them only once it can be read. A billed entry is missing when nothing is at its day and times and no entry of its project or task overlaps them; its line links the daily note: `` - [[1001-KES]] (paid 9/15): 8/27/26 1:00pm - 3:10pm `Kestrel Outfitters proposal: scope and estimate` was billed, but now it's missing from [[2026-08-27|the daily note]]; put it back there to settle it ``. It quotes the task and note the invoice recorded, so you can tell what to put back.

#### The error log

Every Problem the time report finds, and the calendar sync's own (a calendar it couldn't sync, an event it couldn't read, lines it couldn't write), is also listed in one note, the error log (*Settings → Plainday → Folders → Error log note*: `Plainday error log.md` at the top of the vault unless you choose another; the demo's is `Config/Error Log.md`): one line per kind of Problem per note, with a count when a note has more than one, linking the note to start from: a billing Problem links the invoice's project, whose Problems callout names the invoice and links the daily note. The detail is in the reports' Problems callouts (the project's note, its timesheet, the weekly, monthly and yearly notes), or for the calendar sync in its summary. A calendar sync line names a calendar, or an event and its calendar, instead of a note, and the device it's about: `- Link stopped working · Studio (on iPhone)`. An invoice's own problem shows when you run *Invoice* on it, and every missing billed row in *Invoice*'s *Fix first?*. Open it with *View Error Logs*, and open the notes it names beside it. The demo's log:

```
## Time report

Updated 9/16 9:00pm · 3 open

- Billed times changed · [[Kestrel Outfitters 2026]]
- Bad formatting · [[2026-09-16]]
- No rate_type · [[Block Party Poster]]
```

- **Each run rewrites its own section, whole:** the time report its section, the calendar sync its own, except other devices' calendar sync lines, which each device's own run keeps current. A Problem you fix leaves the log the next time that command runs. A section is only written when its list changed, so *Updated* says when it last changed.
- **The order:** billing first, then time entries, then projects' settings, then tasks; within a kind, by note name, so daily notes go by date.
- **A toast** after a run that finds a line the log didn't have, or more of one, names the new lines (the first three) and links the log. Startup's run shows it too. A Problem already in the log doesn't toast again. A line with several new ones says how many: `Bad formatting ×3 (2026-09-16)`.
- **Not listed:** time with no project, which the reports count but errands have on purpose. A Problem about a line, a note's `parent`, or a project note and its folder named differently, is listed once, under the note it's in.
- **Its own to each vault:** only the desktop creates the note, and a phone updates it when it's there. Git ignores it, so the repository never carries one into another vault.

#### Timesheets

- **Where:** each project with time gets a timesheet note beside its note, tagged `timesheet`, with the project as its `parent`. The time report writes it, the whole note, with no heading of its own; don't type in it. It's a note of its own because a long table costs every keystroke typed in the note it's in, even off screen.
- **Not for areas:** an area's time never ends, so its timesheet would only grow; the area note's own report shows its hours. A timesheet made for an area before is left as it was, no longer updated or linked: delete it. An area billed by the hour (a `rate`) keeps its timesheet, since *Invoice* bills it.
- **Which entries:** every entry of the project that has ended; with the project's `include_subprojects` on, its sub-projects' too, in a Project column.
- **One table,** billable and 🆓 time together, under a line with each kind's total: `### Billable time: 20.50 hrs · 🆓 time: 1.75 hrs`. A kind the timesheet has no time of is left out of the line: Kestrel Fall Catalog's reads `### Billable time: 3.50 hrs`, and Garden Club Newsletter's, a non-billable project, `### 🆓 time: 2.50 hrs`. The table has a bold row per day, newest first, then the day's entries in time order. Timesheets used to have two tables, Billable time and 🆓 time; the first report run after the update rewrites each one into this layout.
- **Columns:**
	- an unnamed first column, the status (below);
	- **Date / Time:** on a day's row its date, in bold and linked to its daily note, and on an entry's row its times;
	- **Project,** when it shows a sub-project's entries (`include_subprojects`, above);
	- **Bill** (billable time, named short so the table fits a phone) and **🆓:** an entry's hours, rounded as billed, in its own kind's column, and on a day's row each kind's total, blank when the day has none of it. A kind the timesheet has no time of has no column: Kestrel Fall Catalog's has no 🆓 column, and Garden Club Newsletter's no Bill one;
	- **Task** and **Notes** (the text after the entry's colon), with no 🆓 in them: the status column shows it;
	- **Invoice,** in a project billed by the hour: the invoice that billed the entry.
	- It's about time, so there are no amounts; Earned is on the project's note.
- **An entry's status,** the first that fits:
	- ⚠️ when it changed after it was billed, when a Problem is about it (below), or when it's 🆓 and on an invoice, since it was billed before it was made 🆓. Invoices don't show 🆓 time yet;
	- 🆓 for a 🆓 entry;
	- the status of the invoice that billed it: ✏️ draft, 🕒 sent, ✅ paid, 📄 a status of your own;
	- blank: not invoiced yet. The invoice note has its dates.
- **A day's status,** from its entries', the first that fits:
	- ⚠️ when any entry is ⚠️, 🆓 or not, so a problem always shows on its day;
	- blank while any of its hourly entries isn't on an invoice yet. Hourly entries are the billable time in a project billed by the hour, the only kind an invoice bills, so 🆓 entries and flat-fee time never hold a day back. Flat-fee time is a flat-fee project's, or a flat-fee sub-project's on its parent's timesheet;
	- otherwise the earliest status among its hourly entries: ✏️ draft, 🕒 sent, 📄 a status of your own, then ✅ paid. So a day is ✅ only when every hourly entry is paid;
	- 🆓 for a day with only 🆓 entries, and blank for a day with no hourly entries but some flat-fee time.
	- In the demo's Kestrel Outfitters 2026 timesheet, 9/11 is ⚠️, 8/27 and 8/28 are ✅, and the days not invoiced yet are blank. Every day of Garden Club Newsletter's is 🆓.
- **When the status column shows:** always, in a project billed by the hour at a `rate`. In any other project, only when a row is 🆓 or ⚠️: Pinecrest Library Brochure's timesheet has it for its 🆓 call on 9/17, and Block Party Poster's has none.
- **⚠️** also marks any entry a Problem is about: both entries of an overlap, an entry with 🆓 twice or of 12 hours or more, the entries under a task or event line with a Problem (a 🆓 stuck to its text, say), and the entries of a line whose note waits in the `Inbox`.
- **Rows:** each day is a bold row with its hours, and that day's entries under it. Every other row is shaded, so the rows read apart: your theme's text color mixed into the note's background, 4% in light mode and 12% in dark, so it takes the theme's tint and shows in both. The rows keep their colors under the mouse, and columns that Selectable Tables freezes keep them too. Plainday draws the stripes in notes with `cssclasses: pm-timesheet`, which the time report writes into every timesheet, and in an invoice's *Billed entries*. To pick the shade, set `--pm-table-stripe` in a snippet of your own, such as `body { --pm-table-stripe: var(--background-secondary); }`.
- **Problems** come first in the timesheet, above the table, when there's anything to say, so every ⚠️ says why. The lines are the project note's:
	- **First, its entries' and projects':** the Problems above, for the projects whose time the timesheet shows. Running clocks and malformed lines aren't counted, so they have no row; only their line says so. With `include_subprojects` off, a sub-project's are on its own timesheet, though the parent's note lists them too.
	- **Then its invoices':** `- [[1001-KES]] (paid 9/15): [[2026-09-11|9/11/26]] 1:00pm - 2:30pm was billed, now 1:00pm - 2:45pm`, and billed time that's missing from its daily note.
	- An entry added on top of billed time whose own entry is still there gets a line of its own, after the overlap's: `… 1:00pm - 2:30pm was billed, and 2:00pm - 3:00pm overlaps it`.
	- With nothing to say, there's no Problems callout. In the demo, Kestrel Outfitters 2026's timesheet has an invoice's line, Pinecrest Library Brochure's the mistyped 9/16 entry, and Block Party Poster's its missing `rate_type`.

#### Freezing tables

With the [Better Markdown Tables](https://github.com/frankreporting/selectable-tables) plugin (once Selectable Tables), a long table can keep its first rows and columns in view as you scroll it in Live Preview, like a spreadsheet. The plugin keeps a table's own freeze as a comment in its header row: `%%freeze 2 1%%` keeps 2 rows and 1 column in view. A comment draws as nothing, so you see only the cell's text.

- **A default for every table:** turn on *Freeze tables* in *Settings → Better Markdown Tables*, at 1 row and 1 column as it starts. It freezes every table without a freeze of its own, the time report's, the timesheets' and the invoices' included, and writes nothing into them. Plainday writes no freeze of its own.
- **Your freezes are kept:** freeze or unfreeze a table with the plugin's commands, or type a mark yourself, and that table keeps it through every rewrite. An unfrozen table carries `%%freeze 0 0%%`, so it stays unfrozen.
- **To give a table back to the default,** delete its mark in Source mode.
- **Plainday's old default:** Plainday used to have a default of its own, in *Settings → Plainday → Tables*, which it wrote into its tables with a label: `%%freeze 1 2%% %%default 1 2%%`. The next run takes those out, so those tables follow the plugin's default. A freeze you set keeps its mark, without the `%%custom%%` label Plainday wrote beside it. So before updating Plainday, turn on *Freeze tables* with what it had, or those tables unfreeze. A timesheet's status column counts as a column now, so 1 column keeps only that in view.
- **A table with a cell selected:** the plugin's freeze commands, and its arrow keys, leave a cell selected, and while one is, the plugin turns away any change to that table, the report's and *Invoice*'s included. So a run right after *Unfreeze table* can't update that note. It says so ("the open note didn't take the change") rather than counting the note as written: click outside its tables and run the command again.
- **How a table is known from run to run:** by the heading above it in the block, its numbers aside (a timesheet's carries its totals). A timesheet's table is the same table whichever kinds of time its line names, so it keeps your freeze when its first 🆓 entry comes in. A table whose heading changes is a new table, with no freeze: a project's *By Week* becomes *By Month* once its time spans more than 13 weeks. So does a table that was gone for a run, such as a project's *By Project* while no time was logged to a sub-project. A timesheet that had two tables, from before they became one, keeps a freeze you set on either of them, the Billable table's when both had one.
- **Only the freeze is kept.** Anything else you change in a report's table, its header included, is rewritten as always. A table of yours outside the report's block is never read or touched.
- **Invoices:** *Rebuild* keeps a freeze you set on a draft's table, as it keeps a description you changed. A sent or paid invoice is never rewritten, so it keeps what it has. Billing reads *Billed entries* with a mark in it, and *Export to PDF* prints none.

### Links at the end of a line

In daily notes, links to other notes go at the **end** of the line, each with a symbol alias:

| Symbol | Points to | Added by | Example |
| --- | --- | --- | --- |
| ⋯ | The line's own note: a task's note, or an event's log note | *Add note*, *Schedule*, the calendar sync, *New event log* | `[[Task name\|⋯]]` |
| ↗ | The task's line in the note *Schedule* sent the line from: a task note, a log or a plain note (never a project or area note, which the line's ⭕ names). Clicking it opens that note at the line. | *Schedule* | `[[Note#^id\|↗]]` |
| ⭕ | The project the line's time counts toward, where its note is filed | *Add project link*; *Add note*, *Schedule* and *New event log*, for the note's project; *Schedule*, when the source is tagged `#project` | `[[Project\|⭕]]` |
| 🗃️ | The area the line's time counts toward, where its note is filed | The same, for an area; *Schedule*, when the source is tagged `#area` | `[[Area\|🗃️]]` |
| 🚩 | The due date: that day's daily note, by its name | *Due date* | `[[2026-09-30\|🚩 9/30]]` |
| M/D | The forward date: where a sent task is now, with its line; on a day's `[>]` line, where it went from that day | *Schedule* | `[[2026-09-18#^id\|9/18]]` |

```markdown
- [<] 10:00am	Homepage review with Imogen [[Kestrel Outfitters 2026|⭕]] [[2026-09-14 Homepage review with Imogen|⋯]]
- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe
- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|⋯]]
- [x] Reply to Rafe about proof dates [[Pinecrest Library Brochure|⭕]]
- [x] Water the tomato beds [[Household|🗃️]]
- [>] Sign-off call on Friday [[2026-09-18#^k3x9m2|9/18]] ^k3x9m2
```

- **Links are written as Obsidian writes a new one,** by *Settings → Files and links → New link format*. With the default, *Shortest path when possible*, a link names its note (`[[Write brochure copy|⋯]]`), or its path when another note has that name (`[[Projects/Freelance/Pinecrest Library Brochure/Write brochure copy|⋯]]`). With *Absolute path in vault* or *Relative path to file*, it's the note's full path in the vault. A link to a note not made yet, such as a day ahead, names the note, or its path when another note has that name, as a link you type does. An event line's ⋯ to its log, and the calendar sync's links, name their note under any setting.
- **A link to a day, week, month or year names its note as your periodic notes are named,** and is read by that name (*The periodic notes*). In a vault whose daily notes are named `DD-MM-YYYY`, *Due date* writes `[[30-09-2026|🚩 9/30]]`, and the forward date reads `[[17-09-2026#^p7d2qe|9/17]]`. The label is only what's shown: a link whose label shows another day (`[[2026-09-18|🚩 9/19]]`) still counts on 9/18, and the report lists it under Problems. Change your periodic notes' names only together with every link to them: a link with the old name isn't read as a date any more, though *Due date* still replaces an old 🚩.
- **The forward date says where a sent task went.** It's the date at the end of the line, the link `[[2026-09-18#^k3x9m2|9/18]]`, with no symbol: the `[>]` box already says the task went somewhere, and a link to the task's line can't be taken for a 🚩 due date. It names the day, week (`Wk of 10/4`), month (`Oct. 2026`) or year (`2027`) the task was sent to, and the block ID of its line there, so a click lands on the line. A link at the end of a line to a periodic note's line, by the note's name, is read as one when its label is a date as *Schedule* writes it (`9/18`, `Wk of 10/4`, `Oct. 2026`, `2027`); a block link of your own to a day's line, with words for its label (`[[2026-09-15#^abc123|the call]]`), is part of the text and stays put; one written with a ➡️ before its date (during OBS-185's first tests) is read too, and written without it next time. *Schedule* writes it on every `[>]` line it leaves; the task's open line never has one. A `[>]` line in a note that isn't a periodic note names where the task is now, and follows it when it moves again; it keeps its forward date once it's done (`[x]`) or canceled (`[-]`), when it names the day the task was done (see *Checking off a task*). A `[>]` line on a day (a task worked on there and forwarded) names the day the task went to from that day, so following the dates from the first day walks the days it was worked on (see *What Schedule does to a line*). Weekly, monthly and yearly notes never keep a `[>]` line. A day's `[>]` line written before day lines had dates has none until the backfill below gives it one. A weekly, monthly or yearly note whose name another note shares is linked by its path.
- **Two marks, two notes.** ⋯ links the line's own note; ↗ links the note *Schedule* sent the line from, so a subtask sent from a task note says where it came from without that note becoming its own. A line has at most one of each, the ⋯ first. A ↗ says nothing about the line: the report and its checks never read it, and it's there for you. Only *Schedule* writes ↗. Example: 9/17's *Send final copy to Rafe* was sent from *Write brochure copy*, so it ends `[[Write brochure copy#^p7d2qe|↗]]`: the line there that carries the same ID, `^p7d2qe`.
- **The marks before:** lines used 🗒️ for both (and 🔗 before that). Nothing reads them now, and a typed … (an ellipsis) isn't ⋯. A line left with a ⋯ and no ⭕ is *Unassigned*, so give it its project. A one-time conversion, run once after installing this version, replaces every one at the end of a list line (or an older event line) in the system and in `Archive`: a link back to the note a line was sent from (that note has a line with the line's ID, or, from before IDs, a checklist line with its text) becomes ↗, linking that line by its ID when it was found by ID, and every other one ⋯. A checklist line at the left edge of a periodic note that read its project only through its link back gets that project's ⭕, so its time still counts there. **Until it has run,** the time report, invoices and the calendar sync write nothing and say so, and a new log note isn't recorded in a daily note that still has one, since a 🗒️ would hide the ⭕ before it and isn't read as a log's link. Run it right after installing, with Obsidian closed on your other devices until it's done. **To run it:** take a backup, open the developer console (View → Toggle Developer Tools → Console), and run `await plainday.TaskIds.linkBackPass()` for the dry run. Its `changes` list every line it would change, the ones to check first at the top: a line whose time would count toward another project afterwards (`moves`, with its minutes), a text match, and a link back to a line that was never sent. Then `await plainday.TaskIds.linkBackPass({ write: true })` writes them; its `left` must come back empty and its `old` 0.
- **Lines from before task IDs:** a task's lines written before task IDs, or tied to it only by a ⋯ to its note, have no ID, so *Schedule*, *Checking off a task*, the *Task menu* and the report's checks miss them. A one-time backfill gives them the task's ID, run once from the developer console after installing this version. A task's lines are its top-level lines that share its ID, or a ⋯ to the same task note, and they end up the way *Schedule* and *Checking off a task* leave them, as the demo's lines below show:
	- **Every line gets the task's ID:** the one a line has, or a new one.
	- **Its days go in date order.** The last keeps its box; each earlier one becomes `[>]` with a date naming the next, as a ticked 9/11 does below. A task already tied by its ID only gets the dates its days' `[>]` lines lack.
	- **Its line in a project note, log or other note** becomes `[>]` while the task is open, or done or canceled as its last day is, with that day's date.
	- **An older date** that a line carries from before task IDs, in front of it (a breadcrumb) or a link to a day ending its text with the date as its label (`[[2026-09-21|9/21]]`), comes off when that day holds a later line of the task, and the forward date takes its place. A 🚩 is a deadline, not one of these.
	- **A task note with nothing below its properties** goes to Obsidian's trash once its lines share the ID, the ⋯ taken off them, unless its `due` differs from their 🚩.
	- **Left alone, and listed:** a task with two IDs among its lines, two lines in one note or in notes that start on the same day, no line in a periodic note, lines in two notes outside the periodic notes, or a last line that's `[>]`; lines tied only by a ⋯ to a log or a plain note, which are tasks of their own; lines that link two different notes with ⋯; a day's `[>]` line with no later line of its task; a task with an older date naming no day that holds a later line of it; and a line sent before task IDs, its date in front, with no other line of its task (*Schedule* upgrades one when you run it there). A day's `[>]` line with neither an ID nor a ⋯ is only counted. A task on one line needs no ID. Event lines, nested lines and `Archive` are never written.
	- **To run it:** take a backup, close Obsidian on your other devices, open the developer console (View → Toggle Developer Tools → Console), and run `await plainday.TaskBackfill.run()` for the dry run: `tasks` lists each line it would change (`before` and `after`), `removed` each note it would trash with the other notes that link it, `left` each task it leaves alone and why, and `hours` and `problems` the time that would count elsewhere and the report's new Problems. Then `await plainday.TaskBackfill.run({ write: true })` writes it, refreshing each daily note's folds: first every line's ID, box and date, then, once a task's lines are all written, the ⋯ to a note it trashes. Its `failed` and `missed` name a note it couldn't write and a line that changed meanwhile, and running it again finishes them; its `again`, a second run, must show empty `tasks` and `removed`.

```markdown
Kestrel Outfitters 2026   - [x] Draft homepage wireframes [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|⋯]] ^w2h5nf
2026-09-11                - [>] Brochure copy: first draft [[Pinecrest Library Brochure|⭕]] [[2026-09-15#^hzt03c|9/15]] [[Write brochure copy|⋯]] ^hzt03c
2026-09-15                - [x] Brochure copy: revisions [[Pinecrest Library Brochure|⭕]] [[Write brochure copy|⋯]] ^hzt03c
```

- **Typing them by hand,** with the plugin off: ⋯ is U+22EF and ↗ is U+2197, and neither is on a keyboard. On a Mac, Edit → Emoji & Symbols (⌃⌘Space) finds them by "midline horizontal ellipsis" and "north east arrow". A text replacement types them anywhere: in System Settings → Keyboard → Text Replacements, add one each (say `;nn` for ⋯ and `;ff` for ↗); with iCloud they reach an iPhone too, or add them there under Settings → General → Keyboard → Text Replacement. The commands write both for you.
- **Only the links that end a line count.** A link in the text is part of the title, even a link to a project, and even with a ⭕: `Ask [[Kestrel Outfitters 2026]] about dates` counts toward no project. A block ID after the links (see *A task's ID* below) doesn't count as text, and the scripts keep it last. The links at the end are what *TrailingLinks* draws on the right, and what the time report reads.
- **A line keeps its project next to its note.** A line in a periodic note that links a note also links the project or area the note is filed in: a copy of what the note's folder says, so the line says its project in text, and the project shown on the right is a link you can open. The ⭕ is what counts: a line with a ⋯ and no ⭕ is Unassigned, and isn't listed. A line outside a periodic note gets no ⭕: its note's folder says the project. Every command that writes a note link keeps them together, on every line of the task it can find:
	- *Add note* puts the ⋯ on every line of the task, and files the note where the line says, or gives the task the note's project. A new log does the same for its line.
	- *Add project link* changes the task's ⭕ on every day, and moves its note along, with the task note or log it's a subtask of.
	- *Move to project* moves a note, and the ⭕ on every line of its tasks and subtasks follows.
	- A note moved by hand (a drag, *Move file to another folder*) leaves its lines' ⭕ behind for now. Where a line and its note disagree, nothing decides: the line's time counts toward neither project until you fix it, and the report lists the line under Problems.
- **A nested task carries only its own 🚩 and ⋯:** no ⭕, 🗃️, ↗ or task ID. Its project is its task's, so those would count for nothing, and the report lists them. The one exception is the `[>]` line *Schedule* leaves when it sends a nested task on its own: its forward date and ID (see *Schedule a nested task*).
- **A task's ID threads one task across days:** every line of the task, on every day it was sent to or worked on, ends with the same ID, so a search for it finds the whole history and the time report can check the lines agree. The ⋯ is the task's note, when it has one; a forwarded line keeps it, so that note's backlinks show the history too. In the demo, *Draft homepage wireframes* is worked on 9/14 and 9/15, and both lines carry `^w2h5nf`, with a task note as well; 9/14's `[>]` line names 9/15, and so does its line in Kestrel Outfitters 2026's `## To Do`.
- **A task's ID** is a block ID at the very end of the line, such as `^k3x9m2`: six lowercase letters and digits. It marks the line as one of a task's lines.
	- *Schedule* adds it the first time a task is sent out of a note that isn't a periodic note, or forwarded after being worked on, and gives the new line the same one. A task that only moves, from a daily note, a weekly one and so on, gets none. Moving a task again keeps it.
	- *Due date*, *Add project link*, *Move to project* and *Add note* give each line of the task they write the task's ID when it has none, so a line you type with a ⋯ to the task's note joins the task the first time one of them writes it. A line tied only by a ⋯ to a log or a plain note doesn't, nor one whose ⋯ links two notes, nor a second line of the task in a note that holds one, and a task none of whose lines has an ID gets none.
	- A block ID you added yourself (*Copy link to block* makes one, even with capitals and dashes) is the task's ID, and is kept, unless another task's line has it too. Sent from a note for the first time, a line whose ID any line in another note has gets a new one, and *Schedule* says so; a day's line forwarded after being worked on gets a new one when no sent line has its ID and another open line in a periodic note does, or when every other line with it is outside the periodic notes and was never sent. With a sent line carrying the ID, a second open line is a copy of the task (or a sent line a click turned back into `[ ]`): the ID stays, and the checks list the task as open twice.
	- Copying a line copies its ID. If the copy is the same task, leave it; if it's a new task, take the ID off the copy.
	- In Live Preview, *TrailingLinks* hides the ID until the cursor reaches the end of the line; a second End or the arrow keys show it.
- **Order:** the text, the ⭕ or 🗃️, the 🚩 due date, the forward date, the ⋯ to the task's own note, the ↗ to the note it was sent from, then the task's ID, which ends the line: the order they show in. On an event line it's the title, ℹ️, 🆓, any ⭕, then the log's ⋯, as the calendar sync writes it. Links in another order are still read.
	- **Lines written before this order** have the 🚩 and the forward date ahead of the ⭕ or 🗃️, so they jump when you open them for editing. A one-time sweep puts the links ending every checklist line in the system and in `Archive` in the order above; only those links move, and the ℹ️ and 🆓 stay ahead of them. **To run it:** take a backup, close Obsidian on your other devices, open the developer console (View → Toggle Developer Tools → Console), and run `await plainday.TaskIds.orderPass()` for the dry run: its `changes` list every line it would change, `before` and `after`. Then `await plainday.TaskIds.orderPass({ write: true })` writes them; its `left`, a second run, must come back empty.

![The links that end a task line in the demo, as Live Preview shows them above their markdown, with the project, due date, forward date, task note and task ID labeled in both, in the same order; the ID is hidden on screen](Images/link-order.png)

**How they look.** In Live Preview, the *TrailingLinks* startup script draws these links small, at the right of the line's last row, the way Things shows a deadline. Only the display changes; the line stays as it's written.

- **Which links:** only 🚩, forward date, ⋯, ↗, ⭕ and 🗃️ links at the end of a task or event line, ahead of the task's ID if it has one. A person, a link in the middle of the text, or an old event whose title is its log link stays where it is.
- **On screen:** the project or area first, then the due date, the forward date, and the notes at the edge, its ⋯ and then the ↗, so the last mark names where the task came from.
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
	- *Task menu* opens any of them from anywhere on the line, past the ID too: its ⋯, ⭕, 🚩 and ↗, and the task's other days (see *Task menu*).
- **Elsewhere:** source mode and reading view show the links as written.

### Links at the start of a line: older sent lines

Before task IDs, a sent line had a link to the day (or week, month, year) it was sent to as the **first** thing after the checkbox, a breadcrumb on `[>]` lines in notes that aren't daily notes. The scripts now write that link at the end of the line, as the forward date (see *Links at the end of a line*), and still read the old form.

```markdown
- [>] [[2026-09-18|9/18]] Sign-off call on Friday
- [>] [[2026w41|Wk of 10/4]] Book the photographer
- [>] [[2026-09|Sep. 2026]] Collect member photos for the October issue
- [>] [[2027]] Plan the spring sale
```

- **Schedule rewrites an older line when you schedule it again.** It matches the line to the task's open line on that day, the one line with the same title that links back to this note, and writes both the new way: the text, the forward date, the ID. If that day's line was worked on and forwarded since (it's `[>]` and has an ID), the older line takes that ID instead, with its forward date pointing where the task is now (its open line, or its done line), and the task's open line moves from there. With no single match it's treated as a first send. Moving or forwarding the task from its day leaves the older line as it is.
- **The time report doesn't flag an older line** as a forward-date Problem. It has no ID to check.
- **The calendar sync's forwarded events** keep the date in front until they move to the new form (OBS-183). Schedule won't touch a forwarded event.
- A day's alias is its day and month in the date format (`9/17` in the demo, `17.09.` under `DD.MM.YYYY`; see *Settings → Dates*), with no year; a week's is `Wk of` and its first day the same way (`Wk of 9/20`), a month's its short name and year (`Oct. 2026`), and a year is linked by its name alone.

### What Schedule does to a line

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

### Schedule a nested task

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
- **Time logged under the subtask's line** becomes its task's: the entries move up under the task's line, since time under a nested task doesn't count. A line whose time would then bill otherwise (another ⭕ or 🗃️ than the task's, or 🆓 on one of the two lines only) stays where it is.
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

### Checking off a task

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
- **Where it changes only the line:** a line with no task ID (a `[>]` line from before task IDs, a calendar event), a nested line that isn't a subtask's line in a daily, weekly, monthly or yearly note (see *Schedule a nested task*), a box in a callout, a line outside the Planner, `Projects` and the `Inbox`, a task with no open or done line left (its open line deleted by hand), a `[>]` line of a task already finished elsewhere (an earlier day's, or its source line) set to `[x]` or `[-]`, and Obsidian's *Cycle bullet/checkbox* command. A box in a note embedded in another (`![[…]]`) changes only its line, in either view. In a hover preview or a canvas card, a click changes only its line until you click into it to edit; once you do, a click on a `[>]` box asks as in a tab, but other ticks there may still change only their line, since *CheckOff* reads the note as its tabs show it. The report lists a task left done on one line and open on another.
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

### Log notes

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

- **What makes one:** *Add note* on an event line; *New event log*, which asks for a title, uses the day of the daily note you're in (else today), and opens the log with the cursor in its body; a click on an event line's ⋯ link to a log not made yet, which turns the new note into that log (*FinishLinkedLogs*); and CalNav's *Open Log Note*, which asks Plainday for it. A new note you title `2026-09-16 Kickoff` or `!today Kickoff` is a plain note.
- **Named with the day, then the title:** the day spelled the way the daily notes are named, so `2026-09-17 Kestrel standup` in the demo and `17-09-2026 Kestrel standup` where daily notes are named `DD-MM-YYYY`. Its `date` is always `YYYY-MM-DD`. Logs made before a change of format keep their names. The title is cleaned for a file name the way CalNav does it: `Sync: Q3` becomes `2026-09-14 Sync - Q3`, and characters a file can't be named with are dropped. The event's own title stays as it is.
- **Then the Log template** (*Settings → Plainday → Note templates → Logs*), when it has anything in it: its properties combined with Plainday's, its text below them. On `parent`, `date`, `time`, `endTime` and `who` Plainday's value wins, and Plainday's alias stays first. Properties Plainday's code doesn't read (`id`, `series`, `topic`) are your template's to add, and its `id` goes first, as in every note.
- **Filed by project:** the log goes into its project or area's `›logs/` subfolder (made if missing), and `parent` is filled. The `›` (U+203A) in front sorts the folder above the project folders in Notebook Navigator, and a folder the system makes gets Navigator's history icon. A folder named `logs`, from before, isn't read: rename it `›logs`. When its event line's `[[Project|⭕]]` or `[[Area|🗃️]]` links name one project or area, that's where it goes, and the link stays: the line and its log say the same. Otherwise it waits in `Inbox`, with no `parent`, and the line as it was: no template asks for a project. File it afterwards with *Add project link* on its line or *Move to project* on the log; either moves it into the project's `›logs/` and sets the line's ⭕, and its `parent` is updated on the move.
- **Every log has a line in its daily note.** Made from a calendar event (*Add note* on its line, which adds the `[[2026-09-17 Kestrel standup|⋯]]` link and makes the log), the log takes `time` and `endTime` from the event line: its start, and the end time on the line under it, or the last time of the entry that replaced it. (`endTime` is text, like `time`; `end` would be a date property.) *New event log* links the event line whose title matches, and takes its times the same way. With no such line it adds a `[<]` line with no time and leaves both properties empty until the calendar sync brings the event; the demo's `2026-09-18 Printer call` is one.
- A name a log already has opens that log instead.
- The event's link keeps working wherever the log is filed, because links go by note name.
- **Action items** are checklist items inside the log. Schedule them from there: the log keeps `[>] … [[date#^id|M/D]] ^id` and the daily note gets the task, with the log's ⭕ and a ↗ back to the log. A task nested under the event on its day is scheduled into the log's `## Follow-ups` first (see *Schedule a nested task*).

### Getting around

- **Today's daily note:** Daily notes' *Open today's daily note*, on a hotkey of your choice.
- **Previous and next daily note:** Daily notes' commands, or Notebook Navigator's calendar.
- ***Plan*** ("Plainday: Plan"): opens the next 2–5 days side by side (as tabs on a phone), starting from the day you're on, or from today.
- ***Jump to date*** ("Plainday: Jump to date"): type a date in words and open its daily note, or its weekly or monthly note for `next week` or `last month`.
- ***Task menu*** ("Plainday: Task menu"): from any line of a task, a list of its note, parent, project and area, due date and links, and the days it was worked on, and of the commands that act on the line; pick a link to open it at the task's line, or an action to run it: *Schedule*, *Due date*, *Add note*, *Add project link*, the timer, *Complete* or *Cancel* (see *Task menu*). On a phone or tablet, tap ⋮ beside the line.
- **On a list line:** in Live Preview the cursor rests after the bullet, number or checkbox, never in front of them, so a checkbox stays drawn. ⌘←, Home and a click land at the start of the text, and ← from there goes to the very end of the line above, folded or not. → from the very end of a folded line goes straight to the line below it. Shift-arrows can still select the bullet or checkbox, and Source mode stays raw. End and ⌘→ stop at the end of the text first (see *Links at the end of a line*). The *ListCursor* startup script does this (*Settings → Plainday → Editor* turns it off); the idea comes from the *Stick the cursor to the content* setting in [Outliner](https://github.com/vslinko/obsidian-outliner).

### Calendar sync

*Sync calendars* downloads your calendars from their private links and writes their events into daily notes, on the one device you choose to sync them: a computer, a phone or a tablet. No AI, and nothing runs outside Obsidian.

- **Which calendars:** every calendar in *Settings → Plainday → Calendars* that's switched on and has a link on this device (see *Calendars* under *Settings*). A calendar that's off, has no link here, or couldn't be read this time is left out of that run, and its lines are left as they are, never marked canceled.
- **For now you run it:** events arrive when you run *Plainday: Sync calendars* on that device. Syncing on its own, on a schedule, is coming.
- **What it says:** "Syncing calendars…" while it works, then what changed. The summary names any calendar it couldn't sync and why: its link stopped working on this device, it couldn't be reached, it isn't a calendar any more, or it took too long to read. A link that stopped working shows in the calendar's row too ("Link stopped working on this device"); paste a new one with *Edit*. Each calendar is downloaded in full every time, since no provider says whether it changed.
- **What it can't read:** an event in a shape Google Calendar, Apple's Calendar and Outlook don't write (a hand-made calendar file) is skipped by name: the summary counts it, the error log names it with its calendar, and its line is left as it is. Google's and Outlook's links say whether an event is free; iCloud's don't, so iCloud events never get ℹ️.
- **What it's tested with:** Google and iCloud private links, and calendars published from Outlook. Outlook isn't fully tested: an all-day repeating event from an Outlook calendar doesn't sync yet, a published Outlook calendar carries no guests, so an invitation you declined there still shows, and a calendar published from your own Outlook or Microsoft 365 account hasn't been tried. If you sync an Outlook calendar, please [open an issue](https://github.com/frankreporting/plainday/issues) saying what you see.
- **One at a time:** a second *Sync calendars* while one runs says so and does nothing.
- **How far ahead:** *Settings → Plainday → Calendars → Sync range*, 1, 2 or 3 weeks, or 1, 2, 3 or 6 months, 2 months in a new vault. Days beyond the range are left alone: shortening it hides nothing and deletes nothing.
- **Into which notes:** each day's note as the Daily notes plugin names it (its folder and date format), or Notebook Navigator's calendar when that's what keeps the periodic notes (*Settings → Plainday → Folders → Periodic notes*). A note that doesn't exist yet is made.
- **Plainday leaves no file of its own:** the sync writes only daily notes. The links are in each device's secret storage, and what a device remembers is in Obsidian's own storage on that device (below).

**Each event line ends in its event's ID** (`- [<] 9:30am⇥Kestrel standup [[Kestrel Outfitters 2026|⭕]] ^e-q7m2xk`, ⇥ is a tab): `e-` and six letters and digits worked out from the event itself, so the line is found on whatever day it is. The `e-` keeps it apart from a task's ID or a block link of yours. Obsidian shows it faintly at the end of the line, and *TrailingLinks* hides it until the cursor gets there. Leave it where it is: a link written after it is still read, and the ID goes back to the end the next time the sync writes the line. A forwarded line gives up its ID, since the event's line is on the new day.

**Whose part of an event line is whose.** Plainday writes the start, the title and the end time on the first line under it. Everything after the title, after that end time's colon, and on the other lines under it is yours, kept word for word:

> [!info] Sections owned by Plainday
> - [<] ==10:00am	Kestrel standup== bring laptop ℹ️ 🆓 \[\[Kestrel Outfitters 2026\|⭕\]\] \[\[2026-09-20 Kestrel standup\|⋯\]\] ^e-q7m2xk
> 	- ==10:30am==: bring the draft
> 	- 10:00am - 10:20am

**Your part:** don't edit an event's start or title, or the time on the line under it; write after the title, after that colon, or on the lines below. Edits here survive future syncs.

**Some other things to know:**

- **An event deleted in Obsidian will come back on the next sync.** If you want it to stay gone, switch its calendar off or delete the event in the source calendar.
- **An event canceled or deleted in the calendar is marked `[-]`**. At this point, you can delete it and it won't come back.
- **Moving to another day:** the line moves to that day and keeps its ID. A line with time entries leaves a forward record behind (`- [>] [[2026-09-20|9/20]] 1:00pm⇥Planning call`). If it moves further ahead than the sync range, its line is removed, with what's under it, and comes back once the day is in range; a line with time entries stays where it is.
- **ℹ️, the latest change wins:** a free event's new line gets ℹ️. If you repeatedly change an event back and forth between free and busy time in your calendar, and you've also changed it in Obsidian by manually adding or removing the ℹ️, then the sync will resolve to the most recent change.

**A project for a recurring series.** Plainday's settings hold a project for a repeating event, by the title of its next occurrence. A line of that series gets its `[[Project|⭕]]` when the sync first writes it; take it off or change it, and it stays as you left it. The demo's *Kestrel standup* is the kind of series this is for.

- The sync follows each series by its calendar ID, so a series whose title changes (a birthday with an age in it, a rename) keeps its project under the new title. Series with the same title share a project; if one is renamed, it takes a copy.
- Choosing a series' project in *Settings → Plainday* comes with the schedule, and will update the upcoming lines that still have the old one. Until then the projects are the ones already in Plainday's settings, which *Paste* carries to another device, and lines already written keep what they have.

**What the syncing device remembers,** in Obsidian's storage on that device, not in the vault: which event and calendar each line it has seen is for, so a line whose event is gone can be marked `[-]`; when that event was first missed; the start, title and end time it last wrote on each line; when it first read each event; whether the calendar called each event free at the last sync; and the titles of recurring series. Losing it is mostly safe: the device leaves every ℹ️ as it is and finds titles by the event's own, and a line whose event was already gone stays `[<]` until you mark it. If a title changed in the calendar meanwhile, words you typed between the title and your first link may go.

**One device syncs.** One device writes the events into your daily notes, and Obsidian Sync brings them to your other devices. *Settings → Plainday → Calendars → Sync calendars using this device* says which. It's on for the device you add your first calendar on and off everywhere else, and it's kept on each device, never in a copy of the settings. On a device where it's off, *Sync calendars* says so and changes nothing. To sync from another device, turn it off on the old one and on on the new one. Letting several devices sync is planned.

- **Time zones:** times are written in the syncing device's own time zone. A laptop taken to another time zone writes that zone's times at its next sync, and its home zone's again once it's back.
- **The error log** names the device on each calendar sync line, "Link stopped working · Studio (on Mac)", since links are kept on each device.

**Safety.**

- Notes are changed through Obsidian, each read and written in a single step, so a run can't write over what you're typing, and a note that's already right isn't rewritten.
- An event line with lines of yours below a blank line under it stays where it is when its time changes, so nothing under the gap is left behind under another event.

### Folding

Obsidian saves folds separately on each device, and forgets a note's folds when something outside Obsidian changes it: the calendar sync, or Obsidian Sync bringing edits from another device. Three of the system's scripts keep daily notes folded the way Schedule leaves them: your folds stay, and only what was added gets folded.

- Each device keeps a **snapshot** of the daily notes it has seen: each item with sub-bullets, where it was, and whether it was folded. Snapshots live in Obsidian's local storage on that device, beside its own fold records, so nothing is added to the vault. Snapshots of notes more than a month old are dropped.
- ***RefoldOnOpen*** (startup script, every device including a phone): a daily note whose items are all where the snapshot saw them opens as you left it. One that changed is matched against its snapshot by text: items you'd folded stay folded, items you'd opened stay open, and new items fold. An item that only moved, or whose text changed, counts as new. With no snapshot to go on, a note keeps the folds the device saved for it if they still fit; otherwise it folds everything, which is Schedule's fallback too. Folded is the default. It snapshots notes as you open and leave them, and your open notes as Obsidian quits (desktop only).
- ***SnapshotDailyNotes*** and ***RefoldDailyNotes*** (scripts, not commands) cover notes that are open while something outside Obsidian writes to them: the first runs before the write and the second after. Inside Obsidian, the calendar sync, *Schedule*, *Toggle time entry*, a new log and *RefoldOnOpen* keep folds through *RefoldDailyNotes* directly. A tool outside Obsidian calls them through the command line's `eval`: `obsidian vault=<vault> eval code="plainday.SnapshotDailyNotes.invoke()"`, then `obsidian vault=<vault> eval code="plainday.RefoldDailyNotes.invoke()"`. The Raycast timer extension calls them around its writes. *RefoldDailyNotes* applies an open note's folds again even when they look unchanged, since text added to the last line inside a fold would otherwise show beside the folded item. Run on its own, it keeps the folds you see and folds the events.

### Rules for agents

- Read this section before editing any daily, weekly, monthly or yearly note, and write lines exactly as the scripts would: the tab after an event's time, the symbol aliases, link aliases in the date format (*Settings → Dates*; `M/D/YY` in the demo).
- A line that links a note ends `[[Project|⭕]] [[Note|⋯]]` (or `[[Area|🗃️]]`), with the ⭕ for the project the note is filed in, and any `🚩 M/D` and forward date between them: the ⭕ first and the note link last (*Order*, under *Links at the end of a line*). A line *Schedule* sent from a note also ends `[[Source#^id|↗]]`, after the ⋯: the task's line in that note, by its ID. A subtask's line names the project its task note or log is filed in. Never write 🗒️ or 🔗: nothing reads them. Only the links at the end say where time counts; a link in the text doesn't.
- Put no ⭕, 🗃️, ↗, task ID or time on a nested task. Those go on the line at the top of the nest. A nested task can have its own 🚩, and a ⋯ to a note of its own filed in its task's project. The one nested line that carries marks is the `[>]` line *Schedule* leaves for a nested task it sent (*Schedule a nested task*): leave its forward date and ID as they are. Finished there, it's `[x]` or `[-]` with its ID and no date; unticked, or put under its task when both came to that day, `[ ]` with its ID. Either way it stays its subtask's line on that day: leave its ID, and to reopen or finish it, change its box and its line in the task's note together (`[>]` naming that day while it's open, the same box once it's finished). In a week, a month or a year a subtask's line under its task is the same, `[ ]`, `[x]` or `[-]` with its ID, never `[>]`: its line in the task's note names that week, month or year. No ⭕ or 🗃️ on any line outside a daily, weekly, monthly or yearly note. A ↗ decides nothing: it only says where a line was sent from.
- Keep events at the top: `All day` events first, then timed events in time order. Add tasks after the last item of the top list, the checklist the note opens with. In a note with none, start one right under the properties, then a blank line, as Schedule does.
- Don't check off, forward, move or restyle a `[<]` event, or change its time or title: the calendar sync writes those back. Events are moved in the calendar app, not in Obsidian. The calendar sync is the one exception: it writes each event line's box, time, title and end time from the calendar, moves and forwards event lines, and marks canceled ones `[-]`, as *Calendar sync* describes. Put a note about an event under its line.
- Leave an event line's ID (` ^e-q7m2xk`, last on the line) as it is: it's how the sync finds the line. Don't copy an event line with its ID to another note, and don't give an event line an ID by hand. Write about an event after its title, never inside it.
- Don't add or remove time entries: they're the time log, and they change how Schedule treats a task. (The calendar sync writing and removing the end lines of its own event lines is the exception.)
- Don't edit an invoice's Billed entries, or the body of one that's sent or paid; don't write in a timesheet note (the time report rewrites it). Change billing through the *Invoice* command.
- To move a task to another day, week, month or year, follow *What Schedule does to a line*. Don't invent other forms.
- Don't add `id` or `tags` to daily, weekly, monthly or yearly notes.
- **Keep a line's ID at its very end.** A task's ID (`^k3x9m2`) is the last thing on the line, after every link; never put text after it, which makes Obsidian stop reading it as an ID. Don't change or remove one. A block ID you add to a task line is taken as its ID.
- **A line copied to another note keeps its ID only if it's the same task**; otherwise take the ID off the copy. Two open lines with one ID, or a done and an open one, are listed under Problems.
- To send a task on, use *Schedule* rather than editing the forward date by hand: it keeps every line of the task and its forward date in step.
- **To check off a sent task, check off both its lines,** as *Checking off a task* describes: the open line ticked where it is, and the source line done, its forward date naming that line's day. To finish it on a day it has a `[>]` line on, use *Mark done* on that line rather than editing by hand: it moves the task there. *CheckOff* doesn't act on an edit made from outside Obsidian.
- **Keep a task's deadline the same everywhere:** one 🚩 on each of its lines, with the same date, and the same day as its task note's `due`. Change it with *Due date*, which writes them all; the report lists a task whose deadlines differ.
- **Link a day by its daily note's name,** as the vault names them, and give it a label that shows the same day: `[[2026-09-30|🚩 9/30]]` in the demo. A label that shows another day is listed under Problems.
- When editing daily notes from outside Obsidian while it's open, run `obsidian vault=<vault> eval code="plainday.SnapshotDailyNotes.invoke()"` before and `obsidian vault=<vault> eval code="plainday.RefoldDailyNotes.invoke()"` after, so open notes keep their folds.
- Older daily notes may use an earlier layout (`## Meetings` and `## To Do` headings). Leave them as they are; don't convert them.

## Invoices

The **Invoice** command bills a project's time as an invoice note, and moves the invoice along from draft to paid. The note is the invoice: Obsidian's *Export to PDF* prints it laid out like an invoice, and without the system it's still readable as one.

### Making one

Run *Invoice* on a project note (anywhere else, it asks which project has time to bill, or a flat fee to mark earned).

1. **Bill through:** a date in words, starting at `today` (see *Typing a date*). A month and day without a year is the closer one, this year's or next year's, since you bill work behind you as often as a few days ahead: in October, `9/16` is last month's. The dates *Mark sent* and *Mark paid* ask for work the same way.
2. **What it would bill:** the project's ended, billable time on no invoice yet, through that date, for a project billed by the hour (a `rate`, with `rate_type` `hourly` or empty, its own or its parent's). With `include_subprojects` on, its sub-projects' time too. When there's none, it says so, and when the next unbilled time is: `Nothing unbilled on Kestrel Outfitters 2026 through 9/6. The next unbilled time is on 9/14.` Time held back (below) isn't unbilled time, so the demo's changed 9/11 entry is skipped.
3. **The confirmation** shows:
	- **Fix first?** the Problems in that time (running clocks first), billed entries that changed since their invoice, and every billed entry missing from its daily note on any invoice, whatever project you're invoicing, since nothing says where that time went. One whose project isn't the one you're invoicing names its project (the row's own, so a sub-project's time on its parent's invoice names the sub-project): `Kestrel Outfitters 2026's 1001-KES (paid 9/15): 8/27/26 1:00pm - 3:10pm 'Kestrel Outfitters proposal: scope and estimate' was billed, but now it's missing from the daily note; put it back there to settle it`. A link here closes the confirmation without making the draft, and opens its note;
	- **Held back:** entries it won't bill, and why (below);
	- **Not billed by the hour:** sub-projects left out;
	- **To bill:** the dates, entries, hours and total, and a warning when it takes the project past its `max_hours` or `contract_max`.
   *Create draft* (or *Create anyway* when there's something to fix) writes it; Cancel doesn't. The confirmation's text can be selected and copied, so a missing entry's task and note can go straight back into its daily note.
4. **The draft** goes into the invoice folder (below), named with its number and the code of the note it bills (below): `1001-KES`. A *Before sending* callout at its top, which doesn't print, lists its entries' Problems, its project's billed entries that changed or are missing, what was held back, and a billed note with no address. Another project's missing rows stay in *Fix first?* only: they're about another client's invoice. Its number is one past the highest ever given in the vault, so a number is never used twice, even after its note is deleted.

**A flat fee** can't be invoiced yet. Run on a flat-fee project, *Invoice* asks the day the fee was earned instead, in words like *Bill through*, and sets `earned` on the project's note; the time report then counts the fee in that week's, month's and year's Earnings (see *Earnings in weekly and monthly notes*). Run again, it changes the day. A day still to come is fine, for a fee invoiced ahead: it counts at once, in its period, and the project's summary shows the date, so a year read wrong (`2/1` typed in October is next year's) is easy to spot. On a sub-project that's part of a flat fee set above it, it names that project and writes nothing; on a flat project that invoices its sub-projects' time (`include_subprojects`), it asks which you mean.

It needs your details first, from *Settings → Plainday → Invoices* (see *Settings*): your name or company name, address, terms and note, the invoice folder and the first invoice number. Before the first invoice it needs your name and the invoice folder: without them it says "Add your name and choose an invoice folder in Settings → Plainday → Invoices, then run Invoice again", and makes nothing. *Rebuild* needs only your name, since its draft is already filed. The demo's details are in its own settings, invented.

- **First invoice number:** where numbering starts, from 1 to 999999, 1001 as it comes. A new invoice takes the next number past the highest invoice note in the vault and past the last number given, or this one if that's higher, so set it once to continue the numbers you used before, or to start a new series. Plainday remembers the last number it gave, so a deleted invoice's number isn't given again; typing a first number numbers from it, past the invoices still in the vault.
- **Invoice folder:** where every new invoice goes, like `Invoices` or `Business/Invoices`. You choose it; the field suggests `Invoices`. It can't be inside `Archive`. Invoices already in a project's own `invoices/` folder, where a blank `folder` used to file them, still count.

**Who it bills:** one note, whose details head the invoice under *Bill to* (see *Clients* for what it holds).

- **The bill-to,** when there is one: the note the project's `bill_to` links to, else its nearest parent's. A sub-project billed through its parent's agency needs no `bill_to` of its own, even when it repeats its parent's `client`; one with its own `bill_to` is billed there instead, on its own invoices. Its time on its parent's invoice (`include_subprojects`) is billed to whoever that invoice bills.
- **Else the client:** the note the project's `client` links to, else its nearest parent's.
- **From that note** come the invoice's code, its `client_code` (asked for once, and saved on that note, not on the client's), its `billing_name` (else the note's name) and its `address`. So with a `bill_to`, numbers carry the bill-to's code.
- **Neither, up the chain:** before *Bill through*, *Invoice* asks who it bills: a list of your clients (the notes tagged `client` in your client folders), and, once you type a name that isn't one of them, a last row, *New client: Juniper Press*, which opens *New client*'s box with that name. The one you pick or make goes into the project's `client`, and *Invoice* carries on. Esc makes no invoice.
- **A name that isn't a note yet:** *New client*'s box opens with it (without a link's alias), and says so: "Kestrel Outfitters 2026's bill_to names Juniper Press, which isn't a note yet." A name a note can't have says why instead ("A name can't contain “:”."). Make it, and *Invoice* carries on; a name you change in the box goes into that `client` or `bill_to`, on the note it came from, a parent's included.
- **A note that isn't a client yet:** in a client folder but not tagged `client`, *Invoice* asks "Kestrel Outfitters isn't tagged as a client yet. Tag it?", and *Tag it* adds the tag. Outside the client folders, it asks to move it into one (with a choice of folder when you have more than one) before reading anything from it. *Move* moves it as dragging it in the file list would, so links to it follow, and tags it. A note of its name already in that folder stops it, and a notice names both. Either way, *Cancel* makes no invoice, and changes nothing.
- **Only the billed note must be a client.** With a `bill_to`, the end client the invoice records can be any note, or a name with no note: its link is recorded as written.
- **No address:** the invoice prints none, and the draft's *Before sending* says so: "Kestrel Outfitters has no address. Add one to its note, then run Invoice on this draft to rebuild it." *Rebuild* puts it in, and drops the line.
- ***Rebuild*** offers the tag and the move too, and asks nothing else: a project that has lost its `client`, or names one that isn't a note, stops it with a notice.

### Where invoices live

One folder for every invoice is the better choice: invoices are business records, and a project's folder moves when it's archived. The demo keeps its invoices, and the base, in `Reference/Invoices/`.

- **A base leaves out excluded files.** With `Archive` excluded (Settings → Files and links → Excluded files), an archived project's `invoices/` drop out of the *Invoices* base, and the record of what you've invoiced goes incomplete. So choose an invoice folder that's never excluded and never archived, outside `Projects/`.
- **Billing reads invoices in Plainday's folders.** Invoices are found by their `invoice` tag in the invoice folder, `Projects` and `Archive`, and each knows its project from its `parent` link. So nothing is billed twice, numbering continues, *Mark paid* works wherever among them the note sits, and the time report lists an invoice's changes wherever it's filed there. An invoice anywhere else isn't read: its entries look unbilled, and the next invoice could bill them again.
- **Moving your invoices into the folder** by hand, once you've chosen it, breaks nothing.
- **Changing the invoice folder moves them, after asking.** When you leave the field with a new folder, *Move your invoices?* says how many will be moved, from the old folder to the new one. *Move* (Enter) saves the new folder and moves every note tagged `invoice` in the old one, and in its folders, into it, with Obsidian's rename, so links to them follow; one whose place in the new folder is taken stays, and a notice names it. *Cancel* (or Esc) keeps the invoice folder as it was. `Invoices.base` isn't moved: move it yourself if you keep it beside your invoices. With no invoices in the old folder, nothing is asked.
- **Name the folder `Invoices`,** without a number in front, like `Reference/Invoices`. Then the base, `Invoices.base`, has the folder's name, which is what makes a file a folder's note in Notebook Navigator (a base counts). Clicking the folder opens the base. The `Projects` folder and `Projects.base` work the same way.
- **The Invoices base** goes in the same folder (`Invoices.base`, beside the invoices), so it opens as a file: from the Quick Switcher or the file list, with its views, sorting and filters on the keyboard. The demo's is in `Reference/Invoices/`; copy it beside your own invoices. Nothing installs or moves it, so the views, sorting and filters you give it stay yours.

### The note

- **On the project's note:** the time report lists the project's invoices, and its sub-projects', under **Invoices**: its status in an unnamed first column (✏️ draft, 🕒 sent, ✅ paid, ❌ canceled), then its link, date, period, hours and total, newest first, then a **Total** of all but the canceled ones.
- **Properties:** `parent`, `invoice_status` (draft, sent, paid or canceled), `number`, `client`, `bill_to`, `invoice_date`, `period_start`, `period_end`, `hours`, `total`, `paid`; tagged `invoice`, with `cssclasses: pm-invoice`. The *Invoices* base (`Invoices.base`, beside the invoices) lists every invoice, grouped by status (drafts first, then sent, paid and canceled) and newest first in each: Date, Invoice, Project (the project's name, linked), Status and Total in dollars (`$1,235.00`), with the sum of Total under the rows it shows (filter it to a period to total that period). A **Bill to** column, who each invoice billed, linked, isn't shown by default: switch it on from the view's Properties menu. Obsidian shows only the statuses the view's group order lists, so a status of your own needs adding there, or its invoices don't show. Its Project column reads `parent`, or `area` on an invoice from before the rename; if you've changed your own copy of the base, set its `project` formula to `if(parent, link(parent.asFile().path, parent.asFile().basename), if(area, link(area.asFile().path, area.asFile().basename), ""))`.
	- **`invoice_date` is the day it's sent.** *Mark sent* sets it, and the date the invoice prints, so there's no separate sent date.
	- **`parent` is the project the invoice bills,** set when it's made. *SyncArea* never changes it, so moving the note never changes what it bills.
	- **`client` and `bill_to`:** `client` is the end client, the project's nearest `client` (blank when it has none), and `bill_to` is who was billed: the bill-to, or the client again when there's none, so every invoice says who it billed. *Rebuild* sets both on a draft from the project as it is now, and its Bill to block with them, but never its name: a draft keeps its number and code. To get a new code, delete the draft and run *Invoice* again; it takes the next number. Invoices made before `bill_to` recorded the billed note as `client`, so the base's Bill to column shows their `client`. A copy of the base you've changed doesn't get the column; to add it, give it a `billed` formula, `if(note.bill_to, link(note.bill_to.asFile().path, note.bill_to.asFile().basename), if(note.client, link(note.client.asFile().path, note.client.asFile().basename), ""))`, named Bill to.
	- **`invoice_status` is the invoice's own,** not the `status` projects use. Obsidian suggests a property's values from every note that has it, so one shared property would offer an invoice a project's status, which the Invoice command wouldn't read.
	- **Invoices made before these two** carry `status` and `project` instead. Billing still reads them: an older invoice's `project` decides its project, since its `parent` may have changed with a move. An invoice that says `area` instead of `parent` is read the same way. The *Invoices* base shows their Status blank. *Mark sent*, *Mark paid* and *Cancel* rename `status` to `invoice_status`; on a paid or canceled one, rename it by hand.
- **What prints:** your name and address and the date; under **Bill to**, the billed note's name and address; Project code, Requested by and Terms when set; Total hours and Total due; then **Billable hours**, a line per date (and per rate, when sub-projects bill at different ones), like `9/14 — Homepage review with Imogen, Draft homepage wireframes`, and the payment note. Nothing printed is a link. In a draft, edit a line's description as you like.
- **Billed entries:** a section at the end, which doesn't print: the invoice's own copy of every entry it bills. Like a timesheet, it has a bold row per date with the day's hours, and that day's entries under it: time, project, task, notes, rate and hours. It's what stops an entry being billed twice and what shows when one changes. Don't edit it: an invoice whose Billed entries don't read, or don't add up to its `hours` and `total`, stops the project's invoicing until it's fixed. On an archived project it isn't listed, since that project is never invoiced, but what changed in its rows that read still is; if the project moves back into `Projects`, it's listed again.
	- **Each entry takes its date from the date row above it,** so each date row's hours must add up to its entries. A deleted date row, or an entry dragged under another day, is a Problem, not a quiet change of date.
	- **A date row links its day's daily note by the note's name:** `**[[2026-09-11\|Fri 9/11]]**` in the demo, `**[[11-09-2026\|Fri 9/11]]**` with daily notes named `DD-MM-YYYY`. Its day is the note it links, whatever the label says.
		- **A label that shows another day** (`[[2026-09-12\|Fri 9/11]]`, after a hand edit): its entries count on 9/12, and the invoice is a Problem that says the label shows 9/11. Fix the label or the link.
		- **A link that isn't a day's note,** such as one left from before the daily notes were renamed, doesn't start a day: the row doesn't read.
	- **It's the end of the invoice:** nothing below it prints.
	- **Folded:** *Invoice* folds it when it makes or rebuilds the invoice, and keeps it folded through *Mark sent*, *Mark paid*, *Cancel* and *Check for changes*. Obsidian keeps folds per device, so on another device it opens unfolded.
	- **Invoices made before** keep theirs in a folded `[!pm-billed]` callout, which still reads; *Rebuild* on such a draft writes the section. A note with both counts the rows of each and lists a Problem.
	- **Its tables are padded,** as the reports' are (see *The time report*), so clicking into one doesn't change the invoice. An invoice made before keeps its tables as they were written; Obsidian pads one the first time you click into it, and Billing reads it either way. They can be frozen too: see *Freezing tables*.
	- Moving an invoice note with the *Advanced Rename and Delete Handler* plugin strips the `\` from the `\|` in its table's links. Billing still reads the table.
- Your details and the billed note's are copied in when the invoice is made, so a sent invoice never changes when they do.

### Moving it along

Run *Invoice* on the invoice note for what fits its status:

| Status | Choices |
|---|---|
| draft | **Rebuild from the daily notes** (through its `period_end`, keeping the descriptions you changed, and billing whoever the project bills now) · **Mark sent** |
| sent | **Check for changes** · **Mark paid** · **Cancel invoice** |
| paid | **Check for changes** |

- **Mark sent** asks for the invoice date, the day you send it, starting at today, and sets it on `invoice_date` and where the invoice prints it. On a draft that no longer matches the daily notes, it offers to rebuild it first.
- **Mark paid** asks for the date it was paid, and sets `paid`.
- **Cancel invoice** marks it canceled: its entries are unbilled again, for the next invoice.
- **Check for changes** writes what changed, and entries logged in its period since, into a callout at the top, which doesn't print. The time report lists every invoice's billing changes on the project's note and its timesheet, a draft's ending *rebuild it*. An archived project's invoices are listed there too, but *Check for changes* and *Rebuild* don't run on them.
- **A draft you don't want:** delete its note. Its number isn't given again, so the numbers skip it.
- The timesheets update right away on the desktop; a status typed by hand shows at the next report run.

### What's billed, and what changed

- **One place:** only invoices record billing. An entry is billed when it's in the Billed entries of an invoice that isn't canceled (drafts count), matched by its day, start and end. Nothing is written into daily notes.
- **Held back:** an entry the invoice won't bill, because it:
	- overlaps a billed entry without matching it (a billed entry you extended: split the new time into an entry of its own to bill it);
	- has a billed entry's times on another project;
	- repeats another entry at the same times.
- **Changed since invoiced:** a billed entry whose times changed (an entry of its project or task overlaps them), that's 🆓 now, on another project now, on a line that disagrees with itself, or under a nested task now, or that's missing: nothing is at its day and times, and no entry of its project or task overlaps them. Billing never guesses that an entry on another day, or at other times, is a billed one moved: nothing in the notes says so. The missing entry stays listed, in every Invoice's *Fix first?* and the error log, until you put it back where it was billed; there's no way yet to set one aside. Wording changes are shown but aren't billing changes. Entries logged in an invoice's period after it was made are listed too; they go on the next invoice.

### The PDF

Plainday lays an invoice out like a printed one, in notes with `cssclasses: pm-invoice`, as Invoice writes them. *Export to PDF* on the invoice prints it without the properties, the Billed entries or the check callout, with any link as plain text. Qty, Rate and Amount stay on one line, as wide as their widest value. On an invoice longer than a page, the column names repeat at the top of each page, and no row is split between two. To be paid through a banking app that can't import invoices, attach the PDF to an invoice made there.

## Commands

The system's commands come from the Plainday plugin, and run from the command palette ("Plainday: Add note"), a hotkey, or the command line with the command's id: `obsidian command id=plainday:add-note`. Each id is the command's name in lower case with hyphens (`plainday:due-date`). The hotkeys below are suggestions; set them under Settings → Hotkeys. *Complete* is Obsidian's own checklist toggle (`⌘⏎`).

Each command has its own icon, from the icons Obsidian ships with. It shows when you put the command on a phone's toolbar (Settings → Toolbar), with no other plugin, and Commander takes it for a new button. After an update, a phone's toolbar shows a changed icon from the next time Obsidian starts there.

### Typing a date

*Schedule*, *Due date*, *Jump to date* and *Invoice* ask for a date in words, in English, and Plainday reads them itself. The line under the box shows the date they mean as you type (`Fri 10/2 · in 5 days`), and Enter takes it.

- **Words it can't read:** the line says "Not a date I can read", and Enter does nothing but say so, so a typo like `fridya` never picks today.
- **Words it only partly read:** the line says which (`Thu 10/1 · in 4 days · read as "october"` for `mid october`), and Enter takes that date. A partial reading that comes out as today (`tomorow at 5pm` read as `at 5pm`) counts as unreadable.
- **Weeks start on the day your settings say:** with Notebook Navigator as the periodic notes' source (*Settings → Plainday → Folders → Periodic notes*), its calendar **Locale** (Settings → Notebook Navigator → Calendar), where *System default* means Obsidian's language, or Obsidian's language when its **Periodic notes locale** is set to follow Obsidian. Otherwise Obsidian's language decides, and the weekly, monthly and yearly notes are named `gggg[w]ww`, `YYYY-MM` and `YYYY`. English starts weeks on Sunday. This is the week `next week` means, and the one Notebook Navigator's weekly notes cover.
- **Dates in numbers follow the date format** (*Settings → Dates*): the table shows `M/D/YY`. With the day first (`D/M/YY`, `DD.MM.YYYY`), `2/10` is 2 October, and the line under the box shows `Fri 02.10.`; a date typed with the format's own joiner (`2.10.`, `2-10`) reads the same. Under a format that starts with the year (`YYYY-MM-DD`), dates read the way Obsidian's language writes them: day first in English (UK), German or French.
- **Other languages:** with [Natural Language Dates (Revived)](https://github.com/Amato21/nldates-revived) on, words Plainday can't read go to it, so the languages turned on in its settings work too (`lundi prochain`, `demain`, `nächsten Montag`). English reads the same with it or without it. Weeks and months in other languages work only in part: in *Jump to date*, `la semaine prochaine` opens a day, not the weekly note.

What the words mean, typed on Sunday 9/27/26:

| You type | You get | Why |
|---|---|---|
| `friday` | Fri 10/2 | The coming Friday, or today on a Friday |
| `this friday` | Fri 10/2 | This week's, in weeks that start on Sunday: on a Saturday, yesterday |
| `next friday` | Fri 10/9 | Next week's, so on a Sunday it's 12 days away; `friday` is the one you usually want |
| `last friday` | Fri 9/25 | Last week's: on a Saturday, 8 days back |
| `tomorrow`, `in 3 days`, `in 2 weeks` | Mon 9/28, Wed 9/30, Sun 10/11 | Counted from today |
| `end of month`, `end of october` | Wed 9/30, Sat 10/31 | The month's last day |
| `10/2`, `oct 2` | Fri 10/2 | The next 10/2: a date already past this year is next year's, so give the year (`9/1/26`) for one behind you. *Jump to date* and *Invoice* take the closer one instead: `9/16` is 11 days back, not next year's |
| `next week`, `this week` | Week starting 10/4, Week starting 9/27 | The weekly note, for *Schedule* and *Jump to date*. *Due date* takes a day: the first of next week, by your week setting, or today for this week |
| `week of oct 5` | Week starting 10/4 | The weekly note holding that day. *Due date* takes the first day of that week |
| `next month`, `this month`, `next year` | October 2026, September 2026, 2027 | The monthly or yearly note, for *Schedule* and *Jump to date*. *Due date* takes the first day of it |
| `w41`, `oct`, `2026-10`, `2027` | Week starting 10/4, October 2026, October 2026, 2027 | A week or a month in words, or a note's own name (see *Jump to date*). Without a year, *Schedule* takes the next one (`jan` is January 2027, `w5` week 5 of 2027) and *Jump to date* this year's |

### ⌘Z after a command

After *Schedule*, *Due date*, a tick, or a command that makes or moves notes, one ⌘Z in the note you ran it from, or in any other note it wrote, takes back what it wrote in every note, and ⇧⌘Z writes it all again. In the demo, *Schedule* with `9/18` on 9/17's *Send final copy to Rafe* moves the line to 9/18 and points *Write brochure copy*'s forward date there; one ⌘Z on 9/17 brings the line back, takes it off 9/18, and points the forward date at 9/17 again.

- **What counts:** *Schedule*, *Due date*, *Add note*, *Add project link*, *Move to project*, *Convert to project*, *New event log*, *New project*, *New area* and *New client*, from the palette, a hotkey, the phone's toolbar or the *Task menu*; a tick *CheckOff* follows (a click, ⌘⏎, typing, Task Status's menu, the *Task menu*'s *Complete* and *Cancel*); and *Mark done*, *Cancel it* or *Reopen today* in a `[>]` box's question.
- **Typing after it comes off first,** as ⌘Z always takes back the last thing; the next ⌘Z takes back the command.
- **Lines you changed since stay.** Only the command's own lines go back, so what you typed elsewhere in a note keeps. A note where you changed the command's lines is left as it is, and a notice names it: "Undo left Write brochure copy as it is: changed after Schedule". ⇧⌘Z leaves that note alone too.
- **A note it made** (a new day, week or task note, a log, a project, an area, a client) goes to the trash, and a folder it made goes once it's empty; ⇧⌘Z makes them again, as the command left them, a project's folder with its look in Notebook Navigator. A note you've changed since stays.
- **A note or folder it moved** moves back, with its `parent`; a project or area moved with *Move to project* moves back with its whole folder. After *Move to project*, press ⌘Z in the moved note, where it leaves you. If another note has taken the old place since, nothing changes anywhere, and a notice says why: "Undo left Move to project as it is: Projects/Freelance/Kestrel Outfitters 2026 already has a note named Draft homepage wireframes".
- **In any note it wrote:** with *Write brochure copy* open beside 9/17, ⌘Z there takes it all back too. After a ⌘Z in one note, ⌘Z in another writes it all again, as ⇧⌘Z does, so the notes never disagree.
- **In the note it opened:** *New project*, *New area*, *New client* and *New event log* open the note they made, in your tab. ⌘Z there puts it in the trash, with its folder, takes back the rest (a new log's ⋯ on the day), and shows the note you were on again in that tab, where you left it. ⇧⌘Z there makes it all again and opens it; ⌘Z there goes further back in that note. After *New event log*, ⌘Z back on the day works too.
- **What it survives:** switching tabs, closing and reopening a note, and reloading Plainday. After Obsidian restarts, ⌘Z takes back only the note you're in.

### Schedule (`⌘S`)

- Asks for a date (see *Typing a date*) and moves the line (with its sub-bullets) to the end of that day's top list, the checklist the note opens with, or starts one right under its properties. *What Schedule does to a line* has the whole table.
- **A week, a month or a year** (`next week`, `next month`, `next year`, `w41`, `oct`, `2026-10`) sends the line to that weekly, monthly or yearly note instead, never inside its time report. The note is created from its template if it's missing. A week's preview names its note (`Week starting 10/4 · 2026w41`).
- **On a nested task,** or a plain bullet or time entry under one, it sends just that task (see *Schedule a nested task*). On a plain bullet or time entry under a task at the left edge, it schedules that task.
- **From a day, worked on** (time entries under it): the original stays as `[>]` with its time and finished nested tasks, and a forward date to the day it went to, and the new line goes as `[/]` with its open nested tasks. Both lines end with the task's ID (a block ID the line already has, or a new one): `- [>] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|⋯]] ^w2h5nf`. Notes under it go into the task's note, made if it has none and wasn't sent from a note (*What Schedule does to a line*); with no notes, no task note is made, and one the line already links stays on both lines.
- **A done or canceled task** is reopened: see *What Schedule does to a line*.
- **From any note that isn't a daily, weekly, monthly or yearly note** (a subtask in a task note, a task in a project note or log): the original becomes `[>]`, with the forward date to the day (or the week, month or year: `Wk of 10/4`, `Oct. 2026`, `2027`) and the task's ID last, `- [>] Sign-off call on Friday [[2026-09-18#^k3x9m2|9/18]] ^k3x9m2`. The new line links back to the task's line in the source with ↗ (`[[Source#^k3x9m2|↗]]`), after its own ⋯ if it has one (a ↗ it had already is replaced), and carries the same ID. Its ⭕ or 🗃️ is its own note's project when it has a ⋯ filed in one, else the project or area the source is filed in, finished or not; a ⭕ or 🗃️ it had in the source gives way, since outside a periodic note a line has no project of its own. From a note in no project (the `Inbox`) nothing takes its place, so the new line has none. A ⭕ in the task's text stays: only the links at the end are its project. If the source keeps a ⭕ that now differs from the new line's, the time report lists the task's lines as disagreeing, so you can fix the source. From a note tagged `#project` / `#area` it gets that note's ⭕ / 🗃️, linking its line there (`[[Kestrel Fall Catalog#^k3x9m2|⭕]]`), and no ↗. Example: *Schedule* on *Confirm the product list with Imogen* in *Shot list for catalog*, filed in Kestrel Fall Catalog, writes `- [ ] Confirm the product list with Imogen [[Kestrel Fall Catalog|⭕]] [[Shot list for catalog#^id|↗]]` with the subtask's ID, in the link and at the end. Its open nested tasks go with it, with everything under each, so they're on the day; its finished nested tasks and notes stay under the `[>]` line.
- **Already sent:** Schedule on a `[>]` line moves the task's open line (see *What Schedule does to a line*), and the forward date on every sent line in a note follows. A day's `[>]` line changes only when the day it names loses the task's line.
- **Checking off** a sent task, on its source line or its open line, checks off both, and a click on a `[>]` box asks first: see *Checking off a task*.
- `[/]` tasks keep their marker on the new day.
- **A task's deadline shows on its new day.** When the line has no 🚩 and its ⋯ links a task note with a `due`, the line that arrives gets that day's 🚩, where *Due date* puts it, and so does every other line of the task that has none, past days included: in the demo, *Schedule* on 9/15's *Brochure copy: revisions* puts `🚩 9/22` on its new line, on 9/11's and 9/15's, and on the task's line in Pinecrest Library Brochure, since *Write brochure copy* is due 9/22.
	- A line that has a 🚩 keeps it, and the note's `due` is never changed. Where the two name different days, no line is filled in: the report lists the task, and *Due date* fixes it.
	- A subtask sent from its task's note (a ↗, no ⋯ of its own) gets none: that `due` is its task's.
	- No notice shows.
- Event lines can't be scheduled, nor a line under one: it says "Events must be moved in your calendar app" and changes nothing.
- **⌘Z** in the note you ran it from, or in another note it wrote, takes it all back, in every note: see *⌘Z after a command*.

### Due date (`⇧⌘D`)

Asks for a date (see *Typing a date*) and adds ` [[2026-09-30|🚩 9/30]] ` among the links that end the line: after the ⭕ or 🗃️, before the forward date, ⋯ or ↗, or else at the end. The task's ID stays last: the 🚩 goes in ahead of it. The link names the day's daily note as it's named (`[[30-09-2026|🚩 9/30]]` with `DD-MM-YYYY` daily notes), or by its path when another note has that name.

- **A line that already has a 🚩** gets the new date in its place, so running *Due date* again changes the deadline instead of adding a second one. Any link with a 🚩 and a date for its label is the one it replaces, whichever note it names, so a 🚩 written before the daily notes' names changed is replaced too.
- **Every line of the task gets it:** the lines with the task's ID, and those whose ⋯ links its note, days already worked on and done lines included. Each gets the 🚩 where it would go on the line you're on, an old one replaced. The line you're on changes the moment you pick the date; the others follow a moment later. In the demo, *Due date* with `9/25/26` on 9/15's *Draft homepage wireframes* changes 9/14's and 9/15's lines, which share the ID `^w2h5nf`, and the task's line in Kestrel Outfitters 2026's `## To Do`, which links the note with ⋯.
- **Its task note's `due`** is set to the date too, written as *Add note* writes it (`due: 2026-09-25`). Only that line changes, or it's added at the end of the note's properties when there's none, so its other properties stay exactly as they were. A `due` written in a way *Add note* and Obsidian's property editor don't (as a list, with a comment on its line, with its key in quotes) is left as it is, and a notice says to set it by hand; so are properties Obsidian can't read. Only a task note in the system gets one: not a log, a plain note, or a project's or area's own note. A task note in `Archive` or outside the system keeps its `due`, and a notice says so, since no command works there; the lines in the system that link it with ⋯ still get the 🚩.
- **A subtask keeps its own deadline.** On a task's line, the subtasks in its note and their days aren't touched. On a subtask's day, *Due date* writes that subtask's lines, the day and its `[>]` line in the note, and leaves the task note's `due` alone: in the demo, 9/17's *Send final copy to Rafe* links *Write brochure copy* only with ↗.
- **Nothing else joins a task's lines,** as for *Add project link*: not a ↗ by itself, a link in a line's text, a nested line without that ⋯, or a line in `Archive` or outside the system. A line with no ID and no ⋯ is a task of its own, and only it changes. An event line among a task's lines gets no 🚩.
- **A task whose deadlines differ** (typed by hand, or one written before *Due date* set every line) is listed under the time report's Problems, naming each date: *Due date* on any of its lines fixes it.
- **No notice when it all went through:** the 🚩 on every line and the note's `due` are what you'd expect. A notice shows only for what didn't happen. A line that changed while *Due date* was writing (a synced edit arriving in that moment) keeps its old date, and so does a note it couldn't write; the notice names each, and running *Due date* again finishes. A task note's `due` left as it is says why, as above.
- **⌘Z** in the note you ran it from, or in the task note, takes the new date off every line and the task note's `due`, in one press: see *⌘Z after a command*.
- **On a nested task,** the 🚩 goes on that line: a nested task keeps its own deadline, and its task's is left alone, as its task's deadline leaves the nested task's alone. With a note of its own, that note's `due` is set, and every line that links the note gets the 🚩. On a plain bullet or a time entry, it's the nearest task line above. Under an event, a nested task can have a deadline, though the event can't.
- **The cursor stays where it was,** on the same words, whichever line the 🚩 goes on.
- **An event has no deadline:** on an event line, or a line under one, *Due date* does nothing and says so.
- If the line changes while the date box is open, nothing is written, and a notice says so. While Obsidian is still indexing the vault at startup, *Due date* changes nothing and says to try again in a moment.

### Add note

Links a line to a note of its own, of one of two kinds: a **task note** for a task, or a **log note** for an event (*On an event line* below). A task's note gets its ⋯ on every line of the task: `- [ ] Write brochure copy [[Pinecrest Library Brochure|⭕]] [[Write brochure copy|⋯]]`. The cursor stays where it was, on the same words; with a selection, it goes to the end of the selection.

- **On a nested task,** it makes that task's own note, filed in its task's project (under an event, the event's), with the line's 🚩 as its `due`. The ⋯ goes on the nested line, which gets no ⭕. A note of that name filed in another project asks as for any task, and *Leave it* makes the nested task a task of its own in the note's project.
- **On a plain bullet or a time entry,** it acts on the nearest task line above, named from that line's text, whatever the cursor or selection. Under an event, that's the event, and it links the event's log; an event line in the form used before August 2025 and a canceled event the calendar sync wrote are events too. An event the calendar moved to another day (its `[>]` line, with the new date in front) keeps its log on its line there: *Add note* says so and changes nothing.
- **Every line of the task:** the ⋯ goes on each line that ends in the task's ID, ahead of any ↗. On a line that already has a ⋯, it puts that note's ⋯ on the task's other lines, which take the note's project as a change does, and says what it did: the lines that now link the project, or that there was nothing to add. So does a line whose task already links a note on another of its lines, unless you've selected a name, or that note is in `Archive` (then this line gets a note of its own, below, and a notice says the report will list the task as linking two notes). A note waiting in the `Inbox` is filed where the task's lines say. A line with a ⋯ of its own is left alone.
- **The name** is the selection. With nothing selected, it's the task's text up to its first link, wherever the cursor is on the line, at its end too. A task with no text gets no note, and a notice says so. A line with only a ↗ has no note of its own yet, and gets one: the ↗ is where it was sent from. To point a task at a note of another name, link that note in a nested bullet under the task, like any other note about it.
	- **Cleaned for a file name,** as a log's name is: a colon becomes a dash with a space each side, a slash or `|` becomes a dash, `* " < > ? # ^ [ ]` are dropped, and so are dots at the end. `Fix #12: order form` makes the note *Fix 12 - order form*. The line keeps its text as typed; only its ⋯ names the cleaned note, and a note of the cleaned name is the one it finds and links. A task with nothing left once it's cleaned (`???`) gets no note, and a notice says so.
- **A new note** is made on the spot, with no menu and no notice: the ⋯ on the line shows it's there. You stay in the daily note. Plainday writes its properties, `tags: task`, `parent` and `due`, then runs your Task template if there is one (see *Note templates*). A template's `id` goes first, as in every note. It's made straight in the line's project: in a daily, weekly, monthly or yearly note, the one its ⭕ or 🗃️ says, finished or not, or when it names none, the one the task's other lines agree on, where a line in any other note (a task note, log, plain note or project note) names the project that note is filed in; in any other note, that note's project, so a subtask in a task note gets its note in that project, and from then on it's a task with a note like any other. A line with no project gets a note in `Inbox`, unfiled: the line gets its ⋯ but no ⭕, so its time shows as *Unassigned* until you file the note, with *Add project link* on the line or *Move to project* on the note.
- **The new note's `due`** is the day the line's 🚩 links (*Due date* on 9/16's *Update the invoice template with my new address*, then *Add note*, gives `due: 2026-09-30` for a 🚩 9/30). Without a 🚩, a date in the name (`2026-09-30 Renew car registration`) is the `due`, and comes off the line; with two dates, the last one. With neither, `due` is there, empty, to fill in.
- **A note of that name already there:**
	- in the line's project: it's linked;
	- waiting in `Inbox`: it's filed in the line's project;
	- filed in a project while the line has none: the task takes the note's project;
	- filed in another project than the line's: it asks **A note with this name already exists**, naming the note and its project, since the task will link it. *Move* moves the note to the line's project; *Leave it* leaves the note where it is, and the task takes the note's project, finished or not. For a separate note, press Esc and give the task another name;
	- in `Reference` or anywhere else outside the system, or a project's or area's own note, an invoice or a timesheet: it's linked from this line, and nothing else changes;
	- in `Archive`: it's an old note, so the task gets a fresh note in its project, named with the project so the old days' links keep pointing at the archived one: *Write copy (Kestrel Outfitters 2026)*. With no project, it waits in `Inbox` as *Write copy 2*. The old note is left alone. The task's next line of that name, or a second run after one that stopped short, links the fresh note instead of making another: one named with a project, wherever it's filed, or one with a number while it waits in `Inbox`. An event line is the exception: a log of the same date and title in `Archive` is that event's own, and it's linked, unless a log of that name outside `Archive` is there too, which is taken instead.
- **Linking a note that's there, the line and the note share a deadline,** with no notice. A task note whose `due` is empty takes the day of the line's 🚩. Then every line of the task that has no 🚩 gets the note's `due`, where *Due date* puts it: in the demo, *Add note* on a new line `- [ ] Write brochure copy` gives it `🚩 9/22`. Where the line's 🚩 and the note's `due` name different days, neither changes, and the report lists the task.
- **It refuses** time on a sent or paid invoice that its change would move or leave counting nowhere, as *Add project link* does, and a line that changed while you were asked. Otherwise it refuses only when the line's project already holds a different note of that name.
- **A line left disagreeing with its note** (its ⭕ names one project while its note is filed in another) counts nowhere until you fix it. *Add note* doesn't stop for that: a notice afterwards names the line, and the report lists it under Problems. So does a line that names a project while its note waits in `Inbox` (its ⭕ names an archived project, say); its time still counts. A line of the task other than yours that takes a project is named too. A notice names only lines the command wrote: one that disagreed already, and that it left as it was, is listed by the report as before.
- **Settling on a project is a change like *Add project link*'s,** a new note included: the whole task takes that project, it asks if a note would leave a project, and it stops at time on a sent or paid invoice, before any note is made. On *Leave it*, the notes already in that project stay, and the rest of the task goes there. A subtask that takes another project than its task note's or log's leaves it, as with *Add project link*: its line there goes to that project's `## To Do`, and the question says so.
- It writes no ⭕ on a line outside a daily, weekly, monthly or yearly note. An existing note's `parent` is set from its folder; a new note's is its project or area, written when it's made, or empty in `Inbox`.
- **On an event line** it links a log note instead, at the end of the line after the title, its ℹ️ or 🆓 and any ⭕, putting the daily note's day in front of the name, as the daily notes are named: `- [<] 10:00am⇥Homepage review with Imogen [[Kestrel Outfitters 2026|⭕]] [[2026-09-14 Homepage review with Imogen|⋯]]`. It makes the log right away, the way it makes a task note, without Templater: filed by the line's ⭕ or 🗃️, or else in `Inbox` with no menu, then the Log template if it has anything in it (see *Log notes*). You stay in the daily note, and the ⋯ opens the log. A log of that name already is settled the way a task's note is, above. The name is the selection or, with nothing selected, the title after the time, without its marks, wherever the cursor is on the line. A line that already links a log is left alone, and so is one with no title (a time with nothing after it).
- **⌘Z** in the note you ran it from takes the ⋯ off every line it put one on, and puts a note it made in the trash: see *⌘Z after a command*.

### New event log

Asks for an event's title (the box shows the day: *Today*, *Yesterday*, or a date such as *Sat 11/21/26*) and makes its log on the day of the daily note you're in, or else today, then opens it with the cursor in its body (see *Log notes*). The day's event line of that title gets the ⋯; with none, `- [<] Title [[log|⋯]]` is added after the day's events. A log of that name already there opens instead.

- **⌘Z** in the log, or back in the note you ran it from, takes the ⋯ off the day's line and puts the log in the trash: see *⌘Z after a command*.

### Add project link (`⌥⌘P`)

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

### Move to project (`⌥⌘M`)

Moves the note you're on into a project or area picked from the same menu as *Add project link*, so refiling never means hunting for a folder. It's also *Move to project…* in the file menus (see *MoveToProjectMenu*). To file the note a daily-note line links, use *Add project link* on the line.

- **What it works on:** a task note, a log or a plain note in `Projects` or `Inbox`, and a project or area's own note. On a daily, weekly, monthly or yearly note it says to run *Add project link* on a line. An invoice and a timesheet stay where they are, a note outside the system isn't moved, and a file that isn't a note isn't offered. The file menus leave all of those out.
- **Where it goes:** a log note (tagged `#log`, or in a `›logs/` folder) into the project's `›logs/`, made if missing, so a log left in `Inbox` is filed the way a new log is. A project or area's own note takes its whole folder along, sub-projects and logs included. A note tagged `#project` that isn't its folder's own note moves as a plain note: a project needs a folder of its name, with the note inside. Anything else goes into the project's folder. Obsidian's move updates the links, and *SyncArea* sets `parent`.
- **The note's tasks follow:** each task in the note, and each task or event whose ⋯ links it, gets the new ⭕ on every line in a periodic note, and its line in a project note moves to the new project's `## To Do`, as *Add project link* moves them. It asks and refuses as *Add project link* does. The whole task moves together, as with *Add project link*: each subtask's own note goes too. A subtask's own note moved into another project than its task's takes the subtask out of its task note or log, as *Add project link* does, and the task note or log stays. A nested task's own note does the same for the nested task: it moves out from under its task, which stays, and into its task's own project, it stays nested. A note linked only in the text of the note's lines stays where it is.
- **A note already in the project you pick** moves nothing, and its lines are still written. That's how you put a note right after dragging it in the file explorer: the notice says it was already there, and what changed.
- **Several at once:** while Notebook Navigator has the focus, it moves the notes selected there, one after another, each a change of its own with its own question. *Cancel* on one stops the rest, and the notice says what had moved already; a billed-time refusal skips only that note. A note inside a project that's moving with it goes along with its project.
- **A project or area** moves as its folder. Moving one asks (*Move project?*, *Move area?*) when it's the only thing moving: its own time stays with it, but a project moved inside another project counts toward that project's totals, and takes its rate if it has none of its own (see *The time report*). Its notes keep their project, so their lines are left alone.
- **It refuses, with a notice:** a name already taken where it would go; a project into itself or one of its sub-projects (the menu leaves those out, along with project notes that have no folder to hold anything); and a note named like its folder, in `Projects/`, whose properties Obsidian can't read, such as a value typed half-way (`rate: 100: hourly`). Whether its folder goes with it depends on those properties, so fix them, then run it again. Archived work is finished and usually invoiced, so bring it back by hand. Esc cancels.
- Finished projects still go into `Archive` by hand: the menu only lists projects and areas under `Projects/` that aren't finished.
- **⌘Z** in the moved note, or in another note it wrote, moves it back and puts back every line: see *⌘Z after a command*.

### Toggle time entry (`⌘T`)

- **On or under a task or event in today's daily note:** with no running entry, adds `- 9:01am - ` just above the task's first nested task, or after its sub-bullets if it has none, and an open `[ ]` task becomes `[/]` (it stays `[/]` after the timer stops; events and other markers never change). With a running entry, fills in the end time; a `: 🆓` typed on the running entry stays.
- **On a nested task,** or any line under a task or event, the clock is the task's: it starts under the line at the top of the nest, above its first nested task, and that task is the one marked `[/]`. A clock running under a nested task (typed there by hand) stops from the task too. Under an event, the entry goes under the event, and its own span then stops counting (see *Events*).
- **On an entry's line**, that entry is the one. With several running under the task, a list asks which (`Stop 10:30am: Task name`).
- **Anywhere else** (not on a task, a task in another note, reading view, no note open): a list of running timers in any daily note, today's first, then newest day first (`⏱ Stop 11:00pm: Task name · 9/14`), then today's open tasks and events, top lines only: a nested task's clock is its task's. Picking one starts or stops it in its daily note and says what it did; you stay where you are. `⌘↵` goes to the item's line instead. Timing only happens in today's note because the report dates entries by their daily note: move a task to today with Schedule to time it there. Stopping works anywhere.
- **Nothing to list:** with no note for today, it says where it looked ("No running timers, and no note for today at `Reference/Planner/days/2026-11-24.md`. Check your periodic note settings."); with today's note there and nothing open in it, "No running timers, and nothing open in today's daily note".
- **A stop that would make an entry of 12 hours or more** (a timer from another day, or one forgotten since morning) isn't filled in: the entry's note opens with the cursor after `- 9:00am - `, to type the real end. A timer from yesterday evening stopped after midnight still stops.
- `⌘T` replaces Obsidian's New tab shortcut, and Notebook Navigator's first shortcut if you use it.

### Plan

Asks how many days (2–5) and opens that many consecutive daily notes side by side, from the daily note you're on, or from today. A missing note is made as every periodic note is (see *The periodic notes*).

- **Choosing:** pick a number and press **Plan**, or press `2` to `5` to open that many at once. Enter takes the number shown, and **Cancel** or Escape opens nothing.
- **On a phone,** which can't show notes side by side, the days open as tabs after the one you're on, in order, and you stay where you started.

### Jump to date (`⌘J`)

Asks for a date (see *Typing a date*) and opens its note in the pane you're in; `⌘↵` opens it in a split to the right.

- **A day** opens its daily note. **`this`, `next` or `last` with `week`, `month` or `year`** opens the weekly, monthly or yearly note, named and filed by the week, month and year patterns in *Settings → Plainday → Folders → Periodic notes*, Notebook Navigator's or Plainday's own (blank: `weeks/gggg[w]ww`, `months/YYYY-MM` and `years/YYYY` beside the daily notes).
- **Weeks** start on the day your settings say (see *Typing a date*), so `next week` is always the week after this one's note, counted from today. A week written with its year (`2026-W41`) is the one holding that ISO week's Monday.
- **A week or a month in words:** `week of oct 5` (or of any date: `week of friday`, or `week starting oct 4`) opens the weekly note holding that day, and the preview says when it starts and names it (`Week starting 10/4 · 2026w41`). `w38`, `wk 38` or `week 38` is week 38, counted the way the weekly notes count, and `sep`, `sept`, `september` or `9/2026` is that month. They mean this year unless a year comes before or after: `w1 2027`, `2027 w1`, `Sep 2027`. (*Schedule* takes the next one instead.)
- **A periodic note's own name** opens it too, spelled the way the patterns spell it: `2026w41`, `2026-10`, `2027`.
- **A quarter** (`Q4`, `next quarter`) opens the daily note of its first day: there are no quarterly notes.
- **A month and day without a year** (`9/16`, `sep 16`) is whichever is closer, this year's or next year's, since jumping goes back as often as forward. Schedule and *Due date* take the next one.
- **A note that doesn't exist yet** is made after asking (`Create 9/20/26?`, a day in your date format, a week, month or year by its note's name), as every periodic note is (see *The periodic notes*): in the folder *Settings → Plainday → Folders → Periodic notes* gives it, with its alias, then that kind of note's template if it has anything in it. With the Daily notes plugin and Plainday, that's the Daily notes plugin's template for a day and Plainday's own weekly, monthly or yearly template (else *Weekly Note*, *Monthly Note* or *Yearly Note* in `Templates`); with Notebook Navigator, its own template for that calendar. With Templater on, a template runs through it, and its properties are combined with the alias; without Templater, its `{{title}}`, `{{date}}` and `{{time}}` are filled in, and one holding Templater code isn't used, with a notice. Tick **Don't ask again on this device** to skip the question on this device from then on; *Settings → Plainday → Other → Ask before creating a missing note* turns it back on. If a template moves the note somewhere other than its folder, a notice says so: make the two agree, or Plainday won't find the note next time.
- It replaces the *Natural Language Date* command of the Jump-to-Date plugin, and needs no date plugin. If `⌘J` runs that command, move the hotkey to *Plainday: Jump to date*.

### Task menu (`⌘Y`)

Lists everything the task on the cursor's line connects to, and what you can do to it, under three headings: *Links*, *Actions* and *Days worked*. Enter opens the link you pick in the pane you're in, or runs the action; `⌘↵` opens a link in a split to the right. Typing narrows the list, by name or by kind. Plainday sets no hotkeys: give it `⌘Y` in *Settings → Hotkeys*, and *Open today's daily note* another key, such as `⇧⌘Y`, if it had that one. On a phone or tablet, tap the ⋮ beside the line.

On the open line of a task sent from a log to 9/19, given a due date, worked on there and sent on to 9/21, with the hotkeys suggested in the README:

```
Links
↗ 2026-09-18 Printer call        parent
⭕ Pinecrest Library Brochure     project
🗃️ Freelance                      area
🚩 Fri 9/25                       due
🔗 Rafe Oakes                     link
Actions
⚡ Schedule                       ⌘ S
⚡ Due date                     ⇧ ⌘ D
⚡ Add note
⚡ Add project link             ⌥ ⌘ P
⚡ Complete
⚡ Cancel
Days worked
🗓️ Sat 9/19                       worked
```

- **The order:** where the task is scheduled (the day, week, month or year with its open line; once it's done, the day it was done), then upward from the task: its note (⋯), its parent (the note it was sent from), its project or area and the project's area; then its due date's day and the links in its text. The actions come next, and the days it was worked on (*worked*) last, newest first. The links are read from every line of the task, so the line it was sent from, which has no ⭕, still lists the project. On 9/19's `[>]` line, *Mon 9/21* (scheduled) comes first; on the log's line too, with *Sat 9/19* still last.
- **Marks:** each entry starts with its line's own mark where it has one (↗ ⭕ 🗃️ 🚩 ⋯); otherwise 🗓️ for a day, week, month or year, and 🔗 for any other note. Every action has ⚡.
- **The actions** work on the line their hotkeys would: the task line the cursor is on, or the nearest one above a plain bullet or time entry. Only those that work there are listed, in this order:
	- *Schedule* and *Due date:* a task line. An event moves in your calendar and has no deadline.
	- *Add note:* a task line or an event, but not an event the calendar moved to another day.
	- *Add project link:* a task line or an event, in a day, week, month or year note. Elsewhere, *Move to project* does it.
	- *Start timer* or *Stop timer:* where `⌘T` would start or stop a timer from that line: in today's daily note, or a timer still running on any day.
	- *Complete* and *Cancel:* a task line not already done, or canceled. They set the box to `[x]` or `[-]`, as a click on it does, so the task's other lines follow (see *Checking off a task*). Reopening stays a click on the box.
	- A task nested under an event is a task line. A note outside Plainday's folders gets no actions.
- **Running an action** runs its command as its hotkey does, on the same line: the same questions, date box and notices, and the cursor where it was. An action shows its hotkey on the right, as the command palette does, once you've given it one. Obsidian hides hotkeys on a phone.
- **⋮ on a phone or tablet:** every task and event line in Plainday's notes has a faint ⋮ in the page's right margin, level with its first row, done, forwarded and canceled lines too. A tap on it puts the cursor at the end of the line's text, as a tap there does, and opens the menu for that line, as `⌘Y` does, without bringing up the keyboard first. Plain bullets and time entries have none (their menu is their task's), and neither do lines in a code block or a comment. Live Preview only. The desktop has no ⋮: use `⌘Y` or the command palette there.
- **The headings** show while nothing is typed. Typing ranks every entry by how well it matches, so the groups break up and the headings go. ↑ and ↓ skip them, and `⌘↓` and `⌘↑` jump to the first entry of the next or the previous group; while you type, to the bottom and the top of the list.
- **A task's lines** are those ending in its ID (see *Links at the end of a line*). A line with no ID lists its own links, so older lines that share only a ⋯ don't list each other.
- **Under a task** (a nested task, a plain bullet, a time entry), the line's own links come first, then those of the tasks it's nested under, then the list of the task at the top. A nested task *Schedule* sent on its own lists the day it's scheduled for first. An event lists its own links: its log, its ⭕ and the links in its text.
- **Left out:** the note you're in, and a link to a note that doesn't exist, except a due date's day: that one is made after asking, as *Jump to date* makes a day. With no links and no actions, it says *Nothing to open or run from this line*.
- **Opening:** a note holding one of the task's lines opens through that line's block link, as a click on one does, so the line is highlighted, and the cursor goes to the start of its text, unfolded if a fold hid it. Any other note opens as a click on its link would.
- Opening a link writes nothing. Reading view has no cursor, so it asks for editing view.

### New project

Asks for a name and makes the project: a folder of that name at the top of the Projects folder (*Settings → Plainday → Folders*), with the project's note inside it, named like the folder, then opens the note with the cursor below its properties. *Move to project* files it under an area or another project afterwards.

```
Harbor Mural   →   Projects/Harbor Mural/Harbor Mural.md
                    aliases: ⭕.Harbor Mural, tags: project, status: To Do
```

- **The name is only its name:** a date typed in it stays part of it, and `start` and `due` start empty, to fill in on the note.
- **What it gets:** the properties under *Areas, projects and task notes*, in one write, then the Project template if there is one (see *Note templates*). A template's values fill or replace Plainday's (your own `rate_type` or `status`), and Plainday's alias stays first. A template's `id` goes first, as in every note. A cursor marker the template leaves (`tp.file.cursor`) is where the cursor goes.
- **A name that can't be used** keeps the box open, with a line saying why: another note has the name, anywhere in the vault (the new note would take over that note's links, and the time on them); a folder of that name is already in the Projects folder (it may have a note of its own); it's how daily, weekly, monthly or yearly notes are named (`2026-10-01`), so links to that note would be mixed up; or it holds a character a file or a link can't (`\ / : * ? " < > | # ^ [ ]`). Change it and press Enter; Esc makes nothing.
- **Beside a folder-note plugin:** the note sits where Notebook Navigator and the Folder Notes plugin look for a folder's note by default. When Folder Notes is set to make a note for every new folder, it makes this one first, and Plainday writes its properties into it, keeping what's there. A plugin set to keep folder notes elsewhere doesn't take Plainday's note for the folder's.
- **⌘Z** in the new note puts it and its folder in the trash and shows the note you were on: see *⌘Z after a command*.
- It replaces typing `!project …` as a new note's title.

### New area

The same for an area: `Studio` makes `Projects/Studio/Studio.md`, with `aliases: 🗃️.Studio` and `tags: area`, then the Area template. It replaces typing `!area …` as a title, or clicking a `🗃️.Name` link to an area not made yet.

### New client

Asks for a name, and which client folder when you have more than one (the first is picked), and makes the client's note there, then opens it with the cursor below its properties.

```
Juniper Press, Reference/Entities   →   Reference/Entities/Juniper Press.md
                                          tags: client, billing_name, address, client_code
```

- **What it gets:** `tags: client`, and what an invoice reads from it, empty (see *Clients*), then its client folder's template if there is one, run as *New project* runs the Project template, so a person and an organization can get different properties. No alias.
- **A name that can't be used** keeps the box open with a line saying why, by *New project*'s rules: another note has the name, anywhere in the vault; it's how periodic notes are named; or it holds a character a link can't.
- **⌘Z** in the new note puts it in the trash and shows the note you were on; its client folder stays: see *⌘Z after a command*.

### Convert to project

Turns the selected text into a project, made as *New project* makes one, and puts a link to it in place of the selection. The note isn't opened: you stay where you were. *Move to project* files it under an area or another project afterwards. A selection that can't name a project opens *New project*'s box with the text in it and the reason under it. A name changed there is linked under the words you selected, so the sentence reads as before: `[[Holiday Window Display 2026|Holiday Window Display]]`.

- **⌘Z** puts your words back and the project, with its folder, in the trash: see *⌘Z after a command*.

### Sync calendars

On the device that syncs calendars (*Settings → Plainday → Calendars → Sync calendars using this device*), downloads every calendar that's on and has a link there, and writes their events into daily notes, as far ahead as *Sync range* says. For now it runs when you run it; syncing on a schedule is coming. A calendar it couldn't sync, an event it couldn't read and lines it couldn't write also go in the error log, with a toast when they're new (see *The error log*). With no calendars, it says to add one, and nothing goes over the network. See *Calendar sync*.

### Time report

Refreshes every time report where the numbers changed, in the note you're on too, and each project's timesheet note, then the error log, with a toast when it found new Problems. See *The time report* and *The error log*.

### View error logs

Opens the error log (the note *Settings → Plainday → Folders* names) in the pane you're in: every Problem the time report and the calendar sync found, one line per kind per note (see *The error log*). Before the first time report on the desktop there's none yet, and it says so.

### Invoice

On a project note, makes a draft invoice from its unbilled time through a date you pick. On a flat-fee project, which can't be invoiced yet, it asks when the fee was earned and sets `earned` on its note, so the time report counts it (see *Making one*). On an invoice note, rebuilds it, checks it for changes, or marks it sent, paid or canceled. It never invoices an archived project, rebuilds or checks its invoices, or sets its `earned`: it says the project is archived. See *Invoices*.

### Startup scripts

These run on their own when Obsidian starts, one after the other once the vault's layout is ready, and again whenever Plainday is reloaded:

- ***TaskMarkers*** draws `[<]`, `[>]`, `[/]` and `[-]` with looks of their own, and an orange trophy for `[w]`, the mark goals will use (see *Line types*), on every device. It only sets a class on each window; the drawing is all in Plainday's `styles.css`, so nothing runs as you type. It runs first, so notes open with their markers drawn. *Settings → Plainday → Editor* turns it off and on, at once in every open note; off, Plainday adds nothing, and the theme's own look shows.
- ***NewNoteGuard*** keeps Templater's trigger for new notes off notes that aren't new. Obsidian reports a note as created whenever it appears, including one that arrives through Sync, a move or a restore, and Templater applies `Get Template.md` to any note whose body below its properties is empty: a log note with no notes yet, or a person with only properties. A note you make starts empty, so one that appears with properties and nothing below them is held from Templater for a moment, and it's skipped with no write and no notice. It does the same for a note a template has just made and moved (*Convert to project*), which Templater would otherwise run through the templates a second time, and for one Plainday makes with its properties (a task note, a log, a calendar's new day). On every device, once Obsidian has restarted there after an update.
- ***FinishPeriodicNotes*** finishes every daily, weekly, monthly and yearly note made on this device some other way than by Plainday's commands: by Notebook Navigator's calendar, the Daily notes plugin's *Open today's daily note*, a click on a link to a missing day, or a date typed as a new note's title.
	- **A note made blank** is finished at once: moved into its folder when it was made elsewhere (unless a note of that name is there already), given that kind of note's template, and its alias, through the editor when the note is open, so the cursor lands below the properties.
	- **A note whose maker wrote into it** (its template, or Templater making it) is left alone while it's made, and gets its alias when you leave it, when another note opens. Plainday never runs a template on it, and one still holding Templater code waits until the code has run.
	- **Templater's trigger is kept off** every empty periodic note, so `Get Template.md` never sees one.
	- **A note that arrives through Sync** keeps the creation time it had on the other device, so it isn't finished, and neither is a restored one. Nothing already in a note changes.
- ***FinishLinkedLogs*** turns a note into a event log when you click an event line's ⋯ link to a log that isn't made yet: the new, blank note gets the log's properties and the Log template, and moves into the project's `›logs/` (or `Inbox`) as *Add note* would have filed it. Only a note made blank on this device just now that an event line links; any other note is left as it was made.
- ***SyncArea*** keeps `parent` current when notes move to another folder, one at a time or as a whole folder: it points at the nearest project or area above them, the first folder note (`Folder/Folder.md`) tagged `#project` or `#area`. A moved project's own note points at its new parent. A moved note that still has the older `area` gets `parent` in its place. It says "Updated parent on N notes". It leaves `parent` alone when notes land outside any project or area (`Inbox`, `Reference`), anywhere in `Archive`, on an invoice (its `parent` is the project it bills), or when a folder is only renamed in place (Obsidian updates those links itself), and keeps a template's own pick for a brand-new note. It doesn't change the ⭕ on the lines that link a note moved this way, by a drag or *Move file to another folder*: until those follow too, move notes with *Move to project* to keep their lines current, and the report lists a line whose ⭕ and note disagree under Problems. It runs on every device, and each device handles only its own moves: Obsidian Sync delivers a move made elsewhere as a delete and a new file, so nothing is processed twice.
- ***SyncProjectName*** keeps a project's or area's folder and note named alike, in `Projects` and `Archive`. Rename the note where it is (by its title, in the file explorer or with *Rename file*) and it renames the folder to match; rename the folder and it renames the note. It uses Obsidian's rename, so links follow, and says nothing when it works. The cursor stays where it was: Notebook Navigator, which focuses its own pane when a folder is renamed under it, gives it back.
	- **Its timesheet follows.** Whoever renamed the note (you, Plainday, Notebook Navigator or Folder Notes), its timesheet takes the new name: `Block Party Poster timesheet` becomes `Poster 2026 timesheet`. A note of yours that already has that name is left alone, and the timesheet keeps its own; so does a note that isn't tagged `timesheet`. The time report finds a timesheet by its `parent`, so it's its project's under either name.
	- **Where a plugin already does it, it stands aside:** both ways while Folder Notes' *Sync folder name* is on, and the folder's way while Notebook Navigator's folder notes are on, since Navigator's *Rename folder* renames the note too. A folder renamed in Obsidian's own file explorer then keeps its note's old name, and the time report lists it.
	- **A name that's taken:** a note renamed to the name of a folder beside its own, or a folder renamed to the name of another note in it, goes back to its old name: "A folder named “Poster 2027” is already in Personal, so Block Party Poster keeps its name".
	- **What it can't follow:** a rename made outside Obsidian, or on a device without Plainday (Obsidian Sync brings it as a delete and a new note). The time report lists those under Problems until the names match (see *A folder and its note share a name*).
	- It waits until the first rename's links are updated (nothing written for 0.3 seconds, or 10 seconds at most) before it renames the other.
- ***RefoldOnOpen*** refolds each daily note as it opens, on every device. See *Folding*.
- ***MoveToProjectMenu*** puts *Move to project…* in the file menus: Notebook Navigator's menu for a note, for several selected, and for a project or area's folder; a tab's **⋯** menu; a link's right-click menu (for notes, not the project a ⭕ points at); and the core file explorer's. The item appears only for what *Move to project* moves.
- ***TrailingLinks*** draws the links that end a task or event line small, at the right of the line, on every device, hides a task's ID until the cursor reaches the end of the line, and makes End and ⌘→ stop at the end of the text first (see *Links at the end of a line*). On a phone or tablet it also draws the ⋮ beside each task and event line that opens its *Task menu*. It only looks at the lines on screen, and while you type only at the line you're on and the lines nested under it. It uses Obsidian's own editor code, which Plainday passes in. Its layout is in Plainday's `styles.css`; only each line's measured width is set as you go.
- ***InvoicePrint*** leaves an invoice's *Billed entries* out of *Export to PDF*: as Obsidian lays out the note to print, it marks that section, and Plainday's `styles.css` hides what it marked. Nothing runs as you type.
- ***ListCursor*** keeps the cursor out of a list line's marker (its indent, its bullet or number, and its checkbox) in Live Preview, on every device. A plain cursor that would land there goes to the start of the text, whatever put it there, a write from outside Obsidian included. ← and → count a folded line as one line, so the cursor never lands on a line the fold hides. A selection and two or more cursors are left alone. It reads only the cursor's own line, so a line starting with `- ` in a code block counts as a list line, and `> - ` in a quote doesn't. Like *TrailingLinks*, it uses Obsidian's own editor code. *Settings → Plainday → Editor* turns it off and on, at once in every open note; off, none of it runs.
- ***Undo*** makes one ⌘Z take back what *Schedule*, *Due date*, a tick or a command that makes or moves notes wrote in every note (see *⌘Z after a command*). It marks each of their edits in the notes open in the editor, and its own write-backs there, and a note such a command opened, and keeps what they wrote in every note until Obsidian quits. While you type it only checks whether an edit is one of theirs, or a tick. Like *TrailingLinks*, it uses Obsidian's own editor code.
- ***CheckOff*** keeps a sent task's two lines in step: a tick on either one checks off both, and a click on a `[>]` box asks first (see *Checking off a task*). It acts only on your own edits in the editor, and on your clicks and Task Status's menu in reading view, on the device and in the pane where you make them, and while you type it only checks whether an edit changed a checkbox's mark. Like *TrailingLinks*, it uses Obsidian's own editor code.
- ***TimeReportOnStartup*** refreshes the time reports and the error log on the desktop once the vault is indexed, with a toast when there are new Problems. It needs the *TaskIds* script too (for the task checks); if a script it needs is missing, it waits a few seconds for it and otherwise skips with a console warning. A report already running finishes with the scripts it started with.

## Settings

Plainday's settings are in *Settings → Plainday*, not in a note: Plainday keeps them in its own data file, in the vault's `.obsidian/plugins/plainday/`. On Obsidian 1.13 and later they show up in the settings search. Each change is saved as you make it; a folder, a note and the first invoice number when you leave the field, so a half-typed one is never kept. A value that can't work (a folder outside the vault, an Inbox inside `Projects`, an invoice folder in the archive, a number that isn't one) is refused with a line under the field, and when you leave the field it goes back to the saved value.

### Folders

Where Plainday finds and files notes. Every command reads them from here, and Plainday reads only the notes in them and in the invoice folder (see *Folder structure*). Three folders, the client folders, then *Periodic notes*, which opens a page of its own.

- **Renaming or moving a folder in Obsidian** takes its setting with it, as Obsidian updates links: `Projects`, the `Inbox`, `Archive`, each client folder, the invoice folder, and the folder in a weekly, monthly or yearly pattern, when the folder itself moves or one holding it does. Moving the error log note does the same. The daily notes' folder is the Daily notes plugin's, and Notebook Navigator's patterns are its own, so Plainday leaves them alone.
- **Changing a folder here moves no notes:** to move them, move the folder in Obsidian, which keeps every link, and the setting follows. That holds for every folder here and on the Periodic notes page, so the fields don't each repeat it. The invoice folder is the one exception: changing it moves the invoices, after asking (see *Where invoices live*).

- **Projects:** every project and area, `Projects` as it comes.
- **Inbox:** where Plainday puts a note it makes before the note has a project, `Inbox` as it comes: *Add note* on a line with no ⭕ or 🗃️ makes its task note or log there, and it waits there, still counted, until *Move to project* or *Add project link* files it. It's Plainday's own: notes you make yourself go where Obsidian's *Default location for new notes* says, which Plainday doesn't read or change.
- **Archive:** finished projects, which no command works on, `Archive` as it comes.
- **Clients:** your client folders (see *Clients*), `Clients` as it comes, on a page of their own, as *Periodic notes* is. The page opens with the line "You can have more than one folder (e.g. People and Orgs) and an optional template for each to set unique properties." Then each client folder has two rows: **Folder**, and **Template**, the template *New client* makes its clients with, checked as *Note templates* checks theirs; blank means `Templates/Client.md`. *Add folder* adds a Folder row, and its Template row once the folder is saved; clearing a Folder row takes the folder and its template out, but the last one stays. Folders inside them count too. Each follows the rules below, and can't be inside another client folder or hold one. A client folder that breaks them as Plainday starts (a settings file changed by hand or by Sync) is left out, with a notice saying why; Projects, the Inbox and the archive stay as they are.
- Each of the three is a folder, not the top of the vault, and none is inside another or a client folder, nor holds one, nor holds the daily notes' folder or the weekly, monthly or yearly notes' folders, nor sits inside one: one that breaks this is refused, with a line under the field that says why ("it's inside Projects"). The archive can't hold the invoice folder either. A folder is taken as the vault spells it, folder by folder (`projects/clients` is `Projects/Clients`), and a path that names a note rather than a folder is refused. A folder whose name holds `[`, `]`, `#` or `^` is refused too, since Plainday writes links to the notes it files and those characters break a link. Each field's list offers only what that field would take; leaving the field while the list is open takes the highlighted row only when you chose it — the highlight has moved off the first row, or the row starts with what you typed — so the row Obsidian highlights by itself never replaces what you typed. Messages name the folders as you've set them: with Projects set to `Work` and the Inbox to `Waiting`, *Due date* says a note "isn't in Work or Waiting".
- **Not yet:** CalNav's *Open Log Note* still files a new log in `Inbox`.

#### Periodic notes

One choice decides who owns the daily, weekly, monthly and yearly notes, rather than a rule per note type. *Define periodic notes using*:

- **Plainday + Daily Notes plugin:** the Daily notes plugin keeps the daily notes — their folder, name and template, set there. Here their row says so, with today's note under it. Plainday keeps the weekly, monthly and yearly notes: a pattern each (below), and a template each, which blank leaves as `Templates/Weekly Note.md`, `Templates/Monthly Note.md` or `Templates/Yearly Note.md` (see *Note templates*). A template you named that isn't in the vault says so.
- **A pattern is the folders and the name in one,** from the top of the vault, such as `[Journal]/gggg/gggg[w]ww`, which makes `Journal/2026/2026w48`:
	- **Folder names go in `[brackets]`.** Everything outside them is a date code, so `Journal/gggg[w]ww` without brackets makes folders out of dates.
	- **A folder made of date codes** (`gggg`, `YYYY/MM`) files each note by its own date.
	- **Blank keeps them in a `weeks`, `months` or `years` folder next to the daily notes folder,** named `gggg[w]ww`, `YYYY-MM` and `YYYY`. The empty field shows that as a pattern: `[Reference/Planner/weeks]/gggg[w]ww` in the demo.
	- **The line under the field shows the note it makes now,** as you type: "This week's note: `Journal/2026/2026w48`". The *Daily notes* row shows "Today's note" the same way.
	- **A name that doesn't give the whole date,** such as `[W]ww`, gets a red line (see *The periodic notes*).
	- **Notes under the old pattern stay where they are,** and Plainday no longer finds them. While you change a pattern, a line says how many, naming one, until you move or rename them to match.
	- **Refused:** `#` or `^`, a bracket that doesn't close, and a folder that is Projects, the Inbox, the archive or a client folder, holds one, or sits inside one.
	- **A folder set before patterns** became the pattern for the same place and names: `Reference/Planner/weeks` is now `[Reference/Planner/weeks]/gggg[w]ww`.
- **Notebook Navigator:** its calendar keeps all four, folders and templates alike — its patterns under *Calendar*, and its own template per calendar (`calendarCustomWeekTemplate` and the rest, under a template folder of its own). Plainday reads them from it and asks for nothing: each row says they're set in Notebook Navigator, and shows the note it makes now. Plainday still needs the template, because it makes a missing periodic note itself when *Jump to date*, *Schedule* or the time report reaches one. A template only adds content: the folder and the alias are Plainday's. A pattern with folders by date files each note in the folders its date gives, and no periodic notes folder means the top of the vault (see *The periodic notes*). **Every kind needs a pattern:** a weekly, monthly or yearly pattern left blank means Navigator keeps no notes of that kind, and the date commands stop until it has one (the orange line below). Navigator's own default week, `gggg/[W]ww`, names a week `W49`, without its year, so it stops them too; `gggg/gggg[w]ww` keeps its folders and adds the year. Its daily pattern can't be blank, and its quarterly notes aren't Plainday's.
- **Notes from before folders by date:** until Plainday followed them, it kept the notes of a Navigator pattern with folders by date, or with no periodic notes folder, beside the daily notes. Those stay where they are and no longer count: move each into the folder its date gives.
- **Nothing is chosen until you choose.** Plainday never picks one itself, so installing Notebook Navigator, whose calendar is on as it comes, never moves where Plainday looks for your daily notes. A vault from before this setting has nothing chosen either: choose once.
- **An orange line** under *Periodic notes*, and under *Define periodic notes using* on its page, says what's wrong while nothing is chosen ("Choose who keeps your periodic notes. Until then, Plainday finds none."), or while the one chosen is off: the Daily notes core plugin turned off, or Notebook Navigator not on, or its calendar set to the Daily notes plugin's. With nothing chosen, the page shows only the choice.
- **The line also names each kind of note that isn't set up:** one Notebook Navigator has no pattern for ("Notebook Navigator has no pattern for weekly notes."), and one whose names leave out part of the date, from either source ("Weekly notes are named without their year, which Plainday needs."). It's checked each time, so clearing or changing a pattern later shows it again, and fixing it clears it with no reload. With the Daily notes plugin, a blank field keeps Plainday's own pattern, which works.
- **While the line shows,** *Schedule*, *Due date*, *Add note*, *New event log*, *Add project link*, *Toggle time entry*, *Jump to date*, *Task menu*, *Plan*, *Time report*, *Invoice* and *Sync calendars* change nothing and say what's wrong and where to fix it: "Plainday's periodic notes come from Notebook Navigator, which isn't on. Turn it on, or choose another in Settings → Plainday → Folders → Periodic notes.", or "Notebook Navigator has no pattern for weekly notes. Set the patterns in Settings → Notebook Navigator → Calendar." CalNav's daily, weekly and monthly note shortcuts get the same words as their error. *New project*, *New area*, *New client*, *Convert to project*, *Move to project* and *View error logs* work as before. On its own, Plainday writes no time report as the vault opens and finishes no new periodic note; the report catches up at the next start, or with *Time report*, once it's fixed.
- **A move to Notebook Navigator's calendar** (or away from it) is a change here too: Plainday follows only this choice.
- **Each folder row without a field** says who sets it, then shows the note it makes now, folders by date included: "Set in Notebook Navigator." and under it "This week's note: `Planner/weeks/2026w48`", or "No pattern." in orange when Navigator has none for that kind.
- **A red line under a row** says the notes' names don't give their whole date, such as daily notes named `MM-DD`, or Navigator's default week pattern `gggg/[W]ww`, which names a week `W40`: "Plainday reads a note's date from its name alone, so it needs the year, month, and day, such as `YYYY-MM-DD`." The name is the part after the format's last `/`; the folders before it say where the note goes, not its date. Navigator's pattern is checked as you typed it. Each row shows the note it makes now, so the line doesn't repeat the name. The orange line names that kind too, and the date commands stop until it's fixed.
- Changing the choice moves no notes, and *Jump to date*, *Schedule* and the time report all read whichever one is chosen, the daily notes included.

### Note templates

What each kind of note Plainday makes is made from. The periodic notes' templates are under *Folders → Periodic notes*, beside their folders. The section opens with a line on how they're used:

> Use templates to customize your notes. Plainday adds its own properties in addition to yours. Works with the Templater plugin, or Plainday can fill in {{title}}, {{date}} and {{time}}.

- **No plugin is needed** for a template: without Templater, Plainday fills in those three itself, and the core Templates plugin needn't be on.
- **A blank field** means the template's name in `Templates`, at the top of the vault: `Templates/Task.md`, `Log.md`, `Project.md` and `Area.md` here, `Templates/Client.md` under *Folders → Clients*, and `Templates/Weekly Note.md`, `Monthly Note.md` and `Yearly Note.md` under *Periodic notes*. That holds with or without Templater, whose own template folder Plainday doesn't follow. The field's faint text shows it. A blank field whose template isn't there means no template, and says nothing. The demo names its own nine, in `Config/Templates`, two of them its client folders'.
- **Tasks:** what *Add note* adds to a task note once Plainday has made it, with its `tags: task`, `parent` and `due` — `Config/Templates/Task.md` in the demo, which writes only an `id`. It's optional:
	- **with Templater on,** it runs through Templater, which adds its properties to Plainday's;
	- **with Templater off,** a template with no Templater code goes in with `{{title}}`, `{{date}}` and `{{time}}` filled in, as Obsidian's own Templates plugin fills them; one with Templater code is left out, with a notice;
	- **with none** (blank with no template there, or a note you named that isn't in the vault, which the row says), the note has Plainday's properties only.
- **Logs:** what a new event log gets after Plainday's properties (an agenda, headings) — `Config/Templates/Log.md` in the demo, which is empty. It's optional, and runs the way the Tasks template does: through Templater when it's on, filled in without it, left out when it holds Templater code and Templater is off. A template you named that isn't in the vault says so, and logs are made without one.
- **Projects** and **Areas:** what *New project*, *New area* and *Convert to project* add once Plainday has made the note — `Config/Templates/Project.md` and `Area.md` in the demo, which write only an `id`. They're optional, and run the way the Tasks template does. A template's values fill or replace Plainday's, and Plainday's alias stays first (see *New project*).
- **Clients:** each client folder's template is beside it, under *Folders → Clients*: what *New client* adds once Plainday has made the note. It's optional, and runs the way the Tasks template does.
- **A property Plainday writes itself:** when a template sets one that Plainday's own command writes into that kind of note, a line under it says so: "Your template also sets `date`; Plainday writes its own." Plainday's value wins when the note is made, and a list property (`tags`, `aliases`) is combined with the template's, not replaced. Plainday writes an alias into weekly and monthly notes, a list, so their rows never warn; a task note's row warns about `parent` and `due`, a log's about `parent`, `date`, `time`, `endTime` and `who`. The Projects and Areas rows never warn, nor a client folder's Template: their templates may set any of Plainday's other properties.

A settings file that doesn't read (a write cut off, a sync conflict) is left as it is, with a notice: Plainday uses the defaults until you change a setting or paste your settings again.

### Dates

How Plainday writes a date: in a 🚩, a forward date, a report, a timesheet, an invoice, a Problem, a notice, the date box and an alias. As it comes, it writes dates the way your daily notes are named.

| Where | Daily notes named `YYYY-MM-DD` | `M/D/YY` | `DD.MM.YYYY` |
|---|---|---|---|
| 🚩 and forward dates | `🚩 09-30`, `09-18`, `Wk of 09-20` | `🚩 9/30`, `9/18`, `Wk of 9/20` | `🚩 30.09.`, `18.09.`, `Wk of 20.09.` |
| Reports, timesheets, invoices | `Fri 09-11`, `09-13–09-19` | `Fri 9/11`, `9/13-9/19` | `Fri 11.09.`, `13.09.-19.09.` |
| Problems, aliases, dialogs | `2026-09-11`, `2026-09-20 Sunday` | `9/11/26`, `9/20/26 Sunday` | `11.09.2026`, `20.09.2026 Sunday` |
| Invoice date | `2026-09-12` | `9/12/2026` | `12.09.2026` |
| *Jump to date*, spelled out | `Friday, October 2, 2026` | `Friday, October 2, 2026` | `Friday 2 October 2026` |

- **The daily notes' names:** as *Settings → Plainday → Folders → Periodic notes* reads them, from the Daily notes plugin or Notebook Navigator. A name that isn't the day, month and year as numbers joined by `/`, `.` or `-` (Notebook Navigator's `YYYYMMDD`, say) gives `YYYY-MM-DD`.
- **Use custom display format:** off as it comes. Turned on, it shows **Date format**, whose faint text is your daily notes' format.
- **Date format:** the day (`D` or `DD`), the month (`M` or `MM`) and the year (`YY` or `YYYY`) as numbers, joined by the same `/`, `.` or `-`, with the year first or last: `M/D/YY`, `DD.MM.YYYY`, `YYYY-MM-DD`. A format it can't use, such as one with a month's name, gets a red line, and Plainday keeps the last one that worked. Left empty, the daily notes' names hold.
- **The year** is left out on task lines, in reports, timesheets, invoice lines and notices, with the joiner beside it (`M/D/YY` → `9/30`); a dotted date keeps its last dot (`30.09.`). Aliases, dialogs, Problems and the invoice date keep it. A weekday goes in front (`Thu 17.09.`).
- **The date box reads the format too:** under `D/M/YY` or `DD.MM.YYYY`, `5/10` is 5 October, and so is `5.10.` under `DD.MM.YYYY`. Under a format that starts with the year, it reads the way Obsidian's language writes dates: day first in English (UK), German or French, month first in English.
- **Changing it** changes what Plainday writes from then on. Reports switch on their next run (opening the vault, *Time report* or *Invoice*). Labels already in notes stay as written, and are read in the new format only: one in another format isn't checked, but one that reads as another day is a Problem. After a switch from `M/D/YY` to `D/M/YY`, an old `Fri 9/11` reads as 9 November, and on an invoice that stops *Invoice* on its project until the label is fixed. Renaming your daily notes does the same while the switch is off.
- **Each device keeps its own,** as it does Plainday's other settings, and *Copy* and *Paste* carry it. Set the same on each device, or each writes the reports its own way.
- **A vault that used Plainday before this setting** keeps writing `M/D/YY`: its switch is on with that format. The demo vault saves the same.

### Invoices

- **Your name or company name, Address, Terms, Note:** they head and close each new invoice (see *Making one*). The address takes one line per item. A project's own `terms` wins over yours.
- **Invoice folder:** where new invoices go, with the Invoices base beside them (see *Where invoices live*). You choose it, and the field suggests `Invoices` and the vault's folders: leaving the field (Tab, or a click elsewhere) while the list is open takes the folder it highlights, and with no folder to suggest it keeps what you typed. A folder that isn't there yet says so under the field, and *Invoice* creates it. Changing it moves the invoices in the old one, after asking (see *Where invoices live*), since Plainday reads only the folder set here. It can't be inside the archive (*Folders*), which Plainday already uses: an Invoices base there would list nothing in a vault that excludes it in *Files and links*.
- **First invoice number:** where numbering starts, 1001 as it comes (see *Making one*). *Invoice* goes on from the highest invoice in the vault, and never gives a deleted invoice's number again.

### Editor

**Keep the cursor after a list line's bullet or checkbox:** *ListCursor* (see *Startup scripts*), on as it comes: in Live Preview, the cursor doesn't rest inside a task's or list item's markdown, so it stays rendered. You can still edit the markdown in Source mode, or select it to copy or delete. Off, none of it runs, and the cursor can rest anywhere on a list line. The switch takes effect at once, in every open note.

**Draw task markers:** *TaskMarkers* (see *Startup scripts*), on as it comes: events, forwarded, started and canceled tasks, and goals show with their own icons, the same in every theme (see *Line types*). Turn it off if your theme or a snippet of yours already draws them: off, Plainday adds nothing, and they look as your theme draws them. The switch takes effect at once, in every open note.

### Calendars

The calendars *Sync calendars* downloads, by their private links, and how far ahead it writes (see *Calendar sync*).

- **Add calendar** ("You'll need to copy its private link", the link opening *How to get the links*) asks for the calendar's private link, in a masked field, and downloads it once to check it ("Checking the link…"; a server that doesn't answer is given up after 30 seconds). *Where to find it*, under the field, opens *How to get the links* (see *Private links*). Then it fills in the calendar's name from the feed, an account from the link (Google, iCloud or Outlook, or blank for any other server), and, for a Google link to your own calendar, your email address on it. Change any of them, then *Add calendar*. A link that fails isn't added, and the dialog says why: it isn't a link (it starts with `https://` or `webcal://`; an `http://` link would send it unencrypted), it stopped working (reset or unpublished), it couldn't be reached, it isn't a calendar, or it took too long to read. A link another calendar already has says which one. A link pasted into the name or the account is refused there.
- **The list:** *Calendar list*, under *Sync range*, says how many calendars there are and opens them on a page of their own (on Obsidian before 1.13, which has no such pages, they're listed below instead): calendars under their account, in alphabetical order, each with a switch, *Edit* and *Remove*. One this device has no link for says "Add link on this device"; one whose link stopped working at this device's last sync says "Link stopped working on this device". A calendar with no account is under *No account*. Two calendars named alike in one account show as *Calendar* and *Calendar (2)*, and an account named like one of the panel's sections (*Invoices*, say) as *Invoices calendars*.
- **Edit:** its name, its account, your email address on it, and a new link, checked as *Add calendar* checks one. Left blank, the link stays as it is ("This calendar is already linked. Leave blank or paste a new link to replace it."). For a calendar this device has no link for, the cursor starts in the link field.
- **Email address for this calendar:** the one address you're invited at on that calendar. The sync leaves out an invitation the feed says you declined at that address. For your own Google calendar it's filled in from the link, which names the calendar; for a Google calendar that isn't one person's (a shared, holiday or birthday calendar), and for iCloud and Outlook, it starts blank. Blank means every invitation shows, except on a Google calendar, where the link's own address still counts. A calendar published from Outlook carries no guests, so on an Outlook link nothing is left out as declined, whatever address you set. Whether a real iCloud link says who declined hasn't been checked yet.
- **Remove** takes the calendar out of the list and blanks its link on this device. Another device keeps its own link until you paste there, even when Sync carries the shorter list to it.
- **Sync range:** how far ahead *Sync calendars* writes events into daily notes; see *Calendar sync*.
- **Sync calendars using this device:** on for the one device that writes events into your daily notes (see *One device syncs*). It's on for the device you add your first calendar on, and kept on each device: *Paste* never changes it.
- **Private links:** each calendar's link works like a password: anyone with it can read that calendar until you reset it. Plainday keeps it in this device's secret storage (Obsidian's keychain, under `plainday-calendar-`, a key of this vault's own and the calendar's ID: on a phone, every vault shares one keychain, and the key keeps each vault's links apart), never in a note, in Plainday's settings file, the console or a notice. *How to get the links*, from *Add calendar*'s description and from *Where to find it* in its dialog and *Edit*'s, starts with a note: treat calendar links like a password; if one leaks, reset it at the source and get a new link; to sync a calendar that was shared with you, ask its owner for the link. Then where each provider keeps a calendar's link (Google Calendar's *Integrate calendar → Secret address in iCal format*, iCloud's *Public Calendar*, Outlook's *Publish a calendar → ICS*, a subscribed calendar's own address), and last, that a Google Workspace or Microsoft 365 admin can disable private links. After a reset, *Edit* the calendar and paste the new link, on each device.

### Other

- **Error log note:** where the time report and the calendar sync list their Problems (see *The error log*). Blank, as it comes, is `Plainday error log.md` at the top of the vault, in every vault. The demo names `Config/Error Log.md` here. A note's name without `.md` gets it, and a note already in the vault is taken as the vault spells it, so a name typed in another case doesn't start a second log beside it. A note of yours with `##` sections of its own is refused, since the log would move them below its own.
- **Ask before creating a missing note:** on as it comes: *Jump to date* asks before it makes a note that doesn't exist yet (see *Jump to date*). Ticking *Don't ask again on this device* in that question turns it off. It's kept on each device, never in a copy of the settings: *Paste* never changes it.

### Backup and another device

Plugin settings stay on the device unless Obsidian Sync carries installed community plugins (*Settings → Sync → Installed community plugins*), which it doesn't by default. So another device starts from the defaults. *Copy* and *Paste*, the two links at the top of *Settings → Plainday*, carry them over, and make a backup:

1. **Copy** shows one block of text, already selected, with every setting and each calendar's link this device has. Copy it (⌘C, or Ctrl+C on Windows and Linux; on a phone, *Select All*, then *Copy*), then *Done*. It holds your calendar links, which work like passwords, and your invoice details, so keep it somewhere private; a clipboard manager may keep a copy. Plainday itself never reads or writes the clipboard.
2. **Paste**, on the other device or later on this one: paste the block into the box (between Apple devices, Universal Clipboard carries it), then *Replace*. *Cancel* changes nothing.

*Replace* stays off until the box holds a copy, and text that isn't one says so. It makes this device's settings the copy's, except the last number given, which stays the higher of the two, so a paste never lets a number be given twice. The copy's calendars keep their IDs, and their links go into this device's secret storage; a calendar the copy has without a link keeps the one this device has, and every other calendar link this device keeps is blanked, including those of calendars removed on another device. A copy made before Plainday had calendars leaves this device's calendars and links as they are, and one made before it had folders leaves this device's folders and templates as they are. It's a copy, not a sync: after changing a setting, paste again on your other devices. Until you do, each device uses its own:

- **Folders:** each device files notes in its own folders, so two with different *Folders* split new notes between them, and each one's commands and reports leave out what's in the other's. Paste again after changing a folder.
- **Invoices:** each device files new invoices in its own invoice folder, and one with none chosen asks for it.
- **Numbers:** each device remembers the last number it gave, so a number could repeat only if an invoice is deleted on one device and the next is made on the other before a paste.
- **Calendar links** are never synced, even when Sync carries Plainday's settings: each device keeps its own, and *Paste* is how they get there.

### Vaults from before

Before *Sync calendars* read private links, the Mac read its calendars with a fetcher of its own, `Config/Scripts/Calendar/fetchCalendar.swift`, which `sync-calendar.sh` ran on a schedule, and the sync kept its record in `calendar-sync.json` and its calendars, recurring series and last run in `Config/Calendar Sync.md`. *Sync calendars* now reads the private links instead, and:

- **Event lines with no ID** are taken over on the first run when their start and title are exactly the event's, and given their IDs.
- **Events changed or deleted since the Mac's fetcher last ran** aren't matched: one whose time or title changed gets a new line beside its old one, and one deleted keeps its line as `[<]`. Run *Sync calendars* right after the fetcher's last run to keep that window short, and delete what's left over by hand.
- **The lines you'd deleted** come back at the first sync, since a deleted line no longer hides its event (see *Calendar sync*): mark one `[x]` instead, or decline its event.
- **Lines whose time or title you'd changed by hand** aren't taken over (words after the title are fine), and neither is a line with a block link of yours (`^x7k2p9`): the event gets a new line beside the old one, which you delete by hand. A line you'd marked with another box (`[x]`), with the event's start and title, takes the ID and keeps its box.
- **Lines the sync had marked canceled** (`[-]`) are never taken over: an event that's back in the calendar gets a new line beside its old `[-]` one, which you delete by hand.
- **Calendars you added before this release:** no device syncs them yet. Turn on *Sync calendars using this device* on the one that should.
- **Recurring events' projects** are in Plainday's settings. The Calendar Sync note's `## Recurring events` isn't read.
- **Nothing else is read:** the calendars are the ones you add in *Settings → Plainday → Calendars*, and `calendar-sync.json` and `calendar-events.json` aren't read at all. Delete them, and the note. Delete `fetchCalendar.swift` and `sync-calendar.sh` too, if `Config/Scripts/Calendar/` still has them; a launchd job that ran the script needs taking out (`launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/<its name>.plist`).

The folders as they come are the ones the system always used, so a vault from before needs nothing read: its notes stay where they are. An error log at `Config/Error Log.md` is named in *Error log note* once on each device; left blank, the next Problem starts a new log, `Plainday error log.md`, at the top. A settings file Sync brings from a device on the release before, which has no folders, keeps this device's folders and templates, and is written again with them. A settings file whose Projects, Inbox and Archive don't hold together (edited by hand, or two devices' changes merged) is read with the folders as they come at the start, and with this device's own when Sync brings it, with a notice either way.

## Templates

New notes run `Get Template.md`, which picks a template from the title you type:

| Title | Template | Result |
| --- | --- | --- |
| `!person Jane Doe` / `!entity Acme` | Person / Entity | Contact note in `People` / `Entities` |
| anything else | Empty Note | `id` and `tags` frontmatter |

The periodic notes aren't among them: Plainday makes and finishes those, and keeps the trigger off them (*FinishPeriodicNotes*). Nor are task notes: *Add note* makes them from a task line, with their properties in one write, and keeps the trigger off them too, so a title like `!task Draft the proposal` is a note like any other. Nor are event logs: *Add note* and *New event log* make them (*Log notes*), so a title like `2026-09-16 Kickoff` or `!today Kickoff` is a note like any other too. Nor are projects and areas: *New project*, *New area* and *Convert to project* make them, so `!project Launch plan`, `!area Finance` or a click on `🗃️.Finance` makes a note like any other as well. The four periodic templates are empty, for your own content, the Task, Project and Area templates hold only an `id`, and the two client templates an `id`, `email` and `phone`, with `website` for an organization and `role` for a person. A note that already has properties is never treated as new: *NewNoteGuard* keeps the trigger off it, and if one still reaches `Get Template.md` that way, the template stops before writing anything, with a notice saying the note already has properties, beside Templater's own error notice (the check is `arrivedNote.js`, below, so it works while the scripts reload). A note made on this device that gets its properties before Templater looks, as a base's *New* button does, still gets its template. No template asks for a project or area, or files a note: Plainday does both.

`arrivedNote.js`, the one Templater user script in `Config/Scripts/Templater/`, tells a note that arrived with its properties from a new, empty one (the same rule as *NewNoteGuard*).

## Plugins

**Required:** Plainday, the plugin this repository builds from the class files in `plugin/src/`, installed from the community directory, or through BRAT for beta builds (see the README); and the core Daily notes and Bases plugins.

**Recommended:**

- [Templater](https://github.com/SilentVoid13/Templater): runs the Templater code in your own templates for task notes, logs, projects, areas, clients and periodic notes; without it, a template's `{{title}}`, `{{date}}` and `{{time}}` are filled in. Its trigger on new file creation, with `Config/Templates/Get Template.md` and the script folder `Config/Scripts/Templater`, gives people and entities their templates (see *Templates*).

- [Natural Language Dates (Revived)](https://github.com/Amato21/nldates-revived): reads dates typed in other languages, in the languages turned on in its settings (see *Typing a date*), and suggests dates as you type in a note. Plainday reads English dates itself.
- [Notebook Navigator](https://github.com/johansan/notebook-navigator): a calendar for the periodic notes, and folder notes. The scripts read its patterns when it's chosen in *Settings → Plainday → Folders → Periodic notes*, and new project and area folders get a look in it: a red circle or a green archive, or the look you've given their tag.
- [Task Status](https://github.com/vburzynski/obsidian-task-status): a picker for a task's checkbox (`⇧⌘⏎`, or a long press). Plainday draws the markers itself (see *Line types*).
- [Better Markdown Tables](https://github.com/frankreporting/selectable-tables), once Selectable Tables: arrow keys select and move through a table's cells, and a table can keep its first rows and columns in view as it scrolls. Its *Freeze tables* setting sets a default for every table, the system's included (see *Freezing tables*).

## Working on the system

Changes go through pull requests from a git worktree, and are tested one at a time in a clone of the repository opened as its own vault, with `Config/Scripts/dev-vault.sh`. The tests run with `node --test "Config/Scripts/tests/*.test.mjs"` from the vault root. `CLAUDE.md` has the workflow and the privacy rule, and the README's *Working on Plainday* the build, tests and lint. GitHub Actions (`.github/workflows/ci.yml`) runs them on every pull request, with the checks in `.github/ci/`, each describing its inputs at the top; merging a pull request that raises Plainday's version makes a draft release, which is then published with its notes from Linear (`CLAUDE.md`, *Releases*).

- **A vault that uses this repository's templates takes them from a clone,** outside Obsidian: `node Config/Scripts/update-vault.mjs --vault <folder>`, with Node 20 or later, from a clone kept outside the vault. Your own vault is never a copy of the repository, since the sample notes' paths would collide with your notes.
	- **What it copies:** everything under `Config/` (the templates, the Templater scripts, the bases there and this manual) but the tests and the two scripts for working on the system, plus the README and `CLAUDE.md`. It takes them from the clone's `main` as git has it, not from the clone's folder, which may have a branch checked out, and refuses until `main` is pulled (`git pull --ff-only`). `--dry-run` lists what it would do and writes nothing.
	- **What it never touches:** your notes, your own files in `Config/`, and your Obsidian settings. The demo's two bases outside `Config/`, `Projects/Projects.base` and `Reference/Invoices/Invoices.base`, aren't copied either: put a copy beside your projects and your invoices once.
	- **A file you've edited** is listed and left as it is (to take the repository's version, delete yours and run it again), and nothing is ever removed: a file the repository dropped is listed once and stays as yours. The vault's `Config/Scripts/update-manifest.json` records what was copied, which is how your edits are told apart from an old version, and a run that stops partway picks up from there next time.
	- Plainday itself comes from the community directory, or BRAT for beta builds.
- **Plainday is built from the scripts:** `npm run build`, in a worktree, bundles every class file in `plugin/src/commands/`, `startup/` and `shared/` with the plugin's own code in `plugin/src/` into `main.js`, and `npm test` tests the bundle. A saved script changes nothing in a vault running Plainday until it's built and the plugin reloaded; `dev-vault.sh test` does both for the dev vault. npm never runs in a folder Obsidian opens as a vault.
- **Testing the calendar sync:** the repository holds no real calendar. `node plugin/test/calendarFeeds.mjs serve`, in a worktree, serves invented calendars (Studio, Home, Library and Big) on this computer; add their links in a test vault's settings. `plainday.CalendarSync.forgetCache()` by `eval` makes a device forget what it remembers, so the next run is a first one.
