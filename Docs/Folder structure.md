---
publish: true
---
```
Archive/                         finished projects, moved here whole
Config/                          the demo's templates and bases
  Bases/                         Bases views (and the Invoices base, in a vault with no invoice folder)
  Templates/
  Error Log.md                   every Problem in one place (see The error log)
Inbox/                           new notes that haven't been filed
Projects/
  🗃️ Freelance/                  an area: folder + folder note tagged #area
    ⭕ Kestrel Outfitters 2026/  a project: folder + folder note tagged #project
      ›logs/                     the project's log notes
      ⭕ Kestrel Fall Catalog/   a sub-project: a project folder inside a project
      Kestrel Outfitters 2026.md
      Kestrel Outfitters 2026 timesheet.md   every entry, with its invoice (the time report writes it)
      Draft homepage wireframes.md   a task note (#task)
    Freelance.md
  🗃️ Household/                  an area with only task notes
  Projects.base                  the projects, active and inactive, opened as a file
Reference/
  Entities/                      organizations, the clients among them tagged client: a client folder (see Clients)
  Invoices/                      every invoice, with Invoices.base as the folder's note: the invoice folder (see Settings)
  Notes/
  People/                        people, also a client folder
  Planner/
    days/ weeks/ months/ years/  the periodic notes
```

Area and project names are yours. The folders above are the ones a new vault starts with, and the names this manual uses for them: `Projects`, `Inbox` and `Archive`, the client folders (`Clients` in a new vault), the weekly, monthly and yearly notes' folders, the error log note and the invoice folder are settings, in *Settings → Plainday* (see *Settings → Folders*), and the daily notes' folder is the Daily notes plugin's. Every command reads them from there, and **Plainday reads only the notes in these folders**, and the templates and error log its settings name. Keep a note Plainday shouldn't read anywhere else.
