---
publish: true
---
*Schedule*, *Due date*, *Jump to date* and *Invoice* ask for a date in words, in English, and Plainday reads them itself. The line under the box shows the date they mean as you type (`Fri 10/2 · in 5 days`), and Enter takes it.

- **Words it can't read:** the line says "Not a date I can read", and Enter does nothing but say so, so a typo like `fridya` never picks today.
- **Words it only partly read:** the line says which (`Thu 10/1 · in 4 days · read as "october"` for `mid october`), and Enter takes that date. A partial reading that comes out as today (`tomorow at 5pm` read as `at 5pm`) counts as unreadable.
- **Weeks start on the day your settings say:** with Notebook Navigator as the periodic notes' source (*Settings → Plainday → Folders → Periodic notes*), its calendar **Locale** (Settings → Notebook Navigator → Calendar), where *System default* means Obsidian's language, or Obsidian's language when its **Periodic notes locale** is set to follow Obsidian. Otherwise Obsidian's language decides, and the weekly, monthly and yearly notes are named `gggg[w]ww`, `YYYY-MM` and `YYYY`. English starts weeks on Sunday. This is the week `next week` means, and the one Notebook Navigator's weekly notes cover.
- **Dates in numbers follow the date format** (*Settings → Dates*): the table shows `M/D/YY`. With the day first (`D/M/YY`, `DD.MM.YYYY`), `2/10` is 2 October, and the line under the box shows `Fri 02.10.`; a date typed with the format's own joiner (`2.10.`, `2-10`) reads the same. Under a format that starts with the year (`YYYY-MM-DD`), dates read the way Obsidian's language writes them: day first in English (UK), German or French.
- **Other languages:** with [Natural Language Dates (Revived)](https://community.obsidian.md/plugins/nldates-revived) on, words Plainday can't read go to it, so the languages turned on in its settings work too (`lundi prochain`, `demain`, `nächsten Montag`). English reads the same with it or without it. Weeks and months in other languages work only in part: in *Jump to date*, `la semaine prochaine` opens a day, not the weekly note.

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
