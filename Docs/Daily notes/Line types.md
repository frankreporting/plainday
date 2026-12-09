---
publish: true
---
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
