---
publish: true
---
Plainday downloads your calendars from their private links and writes their events into daily notes, by itself while Obsidian is open, on the one device you choose to sync them: a computer, a phone or a tablet. No AI, and nothing runs outside Obsidian.

- **Which calendars:** every calendar in *Settings → Plainday → Calendars* that's switched on and has a link on this device (see *Calendars* under *Settings*). A calendar that's off, has no link here, or couldn't be read this time is left out of that run, and its lines are left as they are, never marked canceled.
- **When it syncs:** about 15 seconds after Obsidian opens, every 15 minutes while it's open, and when you come back to Obsidian after more than 5 minutes without a sync. A phone syncs only while Obsidian is in front. *Sync calendars* syncs right away.
- **It stays out of your way:** a scheduled sync shows nothing when it works. It waits until you've stopped typing for a few seconds and have no menu or dialog open, and after 2 minutes of waiting it leaves that sync for the next time.
- **What changed:** *Show calendar sync log* shows this device's last sync and the past week's changes.
- **What the command says:** "Syncing calendars…" while it works, then what changed. The summary names any calendar it couldn't sync and why: its link stopped working on this device, it couldn't be reached, it isn't a calendar any more, or it took too long to read. A link that stopped working shows in the calendar's row too ("Link stopped working on this device"); paste a new one with *Edit*. Each calendar is downloaded in full every time, since no provider says whether it changed.
- **When a scheduled sync fails:** a link that stopped working goes in the error log right away, with a toast. A calendar that can't be reached or read is tried again at the next sync, and goes there once it has gone a day without syncing.
- **What it can't read:** an event in a shape Google Calendar, Apple's Calendar and Outlook don't write (a hand-made calendar file) is skipped by name: the summary counts it, the error log names it with its calendar, and its line is left as it is. Google's and Outlook's links say whether an event is free; iCloud's don't, so iCloud events never get ℹ️.
- **What it's tested with:** Google and iCloud private links, and calendars published from Outlook. Outlook isn't fully tested: an all-day repeating event from an Outlook calendar doesn't sync yet, a published Outlook calendar carries no guests, so an invitation you declined there still shows, and a calendar published from your own Outlook or Microsoft 365 account hasn't been tried. If you sync an Outlook calendar, please [open an issue](https://github.com/frankreporting/plainday/issues) saying what you see.
- **One at a time:** a second *Sync calendars* while one runs says so and does nothing.
- **How far ahead:** *Settings → Plainday → Calendars → Sync range*, 1, 2 or 3 weeks, or 1, 2, 3 or 6 months, 2 months in a new vault. Days beyond the range are left alone: shortening it hides nothing and deletes nothing.
- **Into which notes:** each day's note as the Daily notes plugin names it (its folder and date format), or Notebook Navigator's calendar when that's what keeps the periodic notes (*Settings → Plainday → Folders → Periodic notes*). A note that doesn't exist yet is made.
- **Plainday leaves no file of its own:** the sync writes only daily notes. The links are in each device's secret storage, and what a device remembers is in Obsidian's own storage on that device (below).

**Each event line ends in its event's ID** (`- [<] 9:30am⇥Kestrel standup [[Kestrel Outfitters 2026|⭕]] ^e-q7m2xk`, ⇥ is a tab): `e-` and six letters and digits worked out from the event itself, so the line is found on whatever day it is. The `e-` keeps it apart from a task's ID or a block link of yours. Obsidian shows it faintly at the end of the line, and *TrailingLinks* hides it until the cursor gets there. Leave it where it is: a link written after it is still read, and the ID goes back to the end the next time the sync writes the line. A forwarded line gives up its ID, since the event's line is on the new day.

**Whose part of an event line is whose.** Plainday writes the start, the title and the end time on the first line under it. Everything after the title, after that end time's colon, and on the other lines under it is yours, kept word for word:

> [!info] Sections owned by Plainday
> - [<] ==10:00am	Kestrel standup== bring laptop ℹ️ 🆓 \[\[Kestrel Outfitters 2026\|⭕\]\] \[\[2026-09-20 Kestrel standup\|📝\]\] ^e-q7m2xk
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
- The projects are the ones already in Plainday's settings, which *Paste* carries to another device. There's no place in *Settings → Plainday* to choose one yet.

**What the syncing device remembers,** in Obsidian's storage on that device, not in the vault: which event and calendar each line it has seen is for, so a line whose event is gone can be marked `[-]`; when that event was first missed; the start, title and end time it last wrote on each line; when it first read each event; whether the calendar called each event free at the last sync; the titles of recurring series; when each calendar last synced; and the past week's changes. Losing it is mostly safe: the device leaves every ℹ️ as it is and finds titles by the event's own, and a line whose event was already gone stays `[<]` until you mark it. If a title changed in the calendar meanwhile, words you typed between the title and your first link may go.

**One device syncs.** One device writes the events into your daily notes, and Obsidian Sync brings them to your other devices. *Settings → Plainday → Calendars → Sync calendars using this device* says which. It's on for the device you add your first calendar on and off everywhere else, and it's kept on each device, never in a copy of the settings. On a device where it's off, nothing syncs by itself, and *Sync calendars* says so and changes nothing. To sync from another device, turn it off on the old one and on on the new one. Letting several devices sync is planned.

- **Time zones:** times are written in the syncing device's own time zone. A laptop taken to another time zone writes that zone's times at its next sync, and its home zone's again once it's back.
- **The error log** names the device on each calendar sync line, "Link stopped working · Studio (on Mac)", since links are kept on each device.

**Safety.**

- Notes are changed through Obsidian, each read and written in a single step, so a run can't write over what you're typing, and a note that's already right isn't rewritten. In a note you have open, the cursor stays on your line, and ⌘Z takes back your own last edit, never the sync's.
- An event line with lines of yours below a blank line under it stays where it is when its time changes, so nothing under the gap is left behind under another event.
