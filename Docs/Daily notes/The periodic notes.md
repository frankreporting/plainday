---
publish: true
---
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
