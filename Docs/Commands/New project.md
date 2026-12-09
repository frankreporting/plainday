---
publish: true
---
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
