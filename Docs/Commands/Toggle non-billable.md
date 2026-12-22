---
publish: true
---
Adds a 🆓 to the line you're on, so its time isn't billed, or takes it off (see *Billable or 🆓* under *Tasks and time tracking*):

```markdown
- [<] 9:00am	Kestrel standup 🆓 [[Kestrel Outfitters 2026|⭕]]
	- 9:20am
- [x] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]]
	- 9:30am - 11:15am: mobile layout
	- 11:15am - 11:45am: 🆓 redid the nav
- [x] Redo the hero crop I got wrong 🆓 [[Kestrel Outfitters 2026|⭕]]
	- 1:00pm - 1:40pm
```

- **On a time entry,** finished or still running, it marks that entry. At the end of its line, the cursor goes after the 🆓, so you can type a note. Stopping the timer keeps the 🆓.
- **On a task line,** or anything else under it (a note, a nested task), it marks the task line, so all its time that day.
- **On an event line,** or its end time, it marks the event line.
- **From the *Task menu*:** it's among the actions there. On a nested task it reads *Toggle non-billable (applies to parent)*, since it marks the task at the top.
- **Run it again** to take the 🆓 off. One typed on an event's end time (`- 1:30pm: 🆓 quick check-in`) comes off too.
- **Anywhere else,** it changes nothing and says so: "Put the cursor on a task, an event or a time entry". The same goes for a time entry with its format off, such as `- 2:30 - 3:45pm`.
