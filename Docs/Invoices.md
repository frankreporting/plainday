---
publish: true
---
The **Invoice** command bills a project's time as an invoice note, and moves the invoice along from draft to paid. The note is the invoice: Obsidian's *Export to PDF* prints it laid out like an invoice, and without the system it's still readable as one.

## Making one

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
- **Invoice folder:** where every new invoice goes, like `Invoices` or `Business/Invoices`. You choose it; the field suggests `Invoices`. It can't be inside `Archive`.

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

## Where invoices live

One folder for every invoice is the better choice: invoices are business records, and a project's folder moves when it's archived. The demo keeps its invoices, and the base, in `Reference/Invoices/`.

- **A base leaves out excluded files.** With `Archive` excluded (Settings → Files and links → Excluded files), an archived project's `invoices/` drop out of the *Invoices* base, and the record of what you've invoiced goes incomplete. So choose an invoice folder that's never excluded and never archived, outside `Projects/`.
- **Billing reads invoices in Plainday's folders.** Invoices are found by their `invoice` tag in the invoice folder, `Projects` and `Archive`, and each knows its project from its `parent` link. So nothing is billed twice, numbering continues, *Mark paid* works wherever among them the note sits, and the time report lists an invoice's changes wherever it's filed there. An invoice anywhere else isn't read: its entries look unbilled, and the next invoice could bill them again.
- **Moving your invoices into the folder** by hand, once you've chosen it, breaks nothing.
- **Changing the invoice folder moves them, after asking.** When you leave the field with a new folder, *Move your invoices?* says how many will be moved, from the old folder to the new one. *Move* (Enter) saves the new folder and moves every note tagged `invoice` in the old one, and in its folders, into it, with Obsidian's rename, so links to them follow; one whose place in the new folder is taken stays, and a notice names it. *Cancel* (or Esc) keeps the invoice folder as it was. `Invoices.base` isn't moved: move it yourself if you keep it beside your invoices. With no invoices in the old folder, nothing is asked.
- **Name the folder `Invoices`,** without a number in front, like `Reference/Invoices`. Then the base, `Invoices.base`, has the folder's name, which is what makes a file a folder's note in Notebook Navigator (a base counts). Clicking the folder opens the base. The `Projects` folder and `Projects.base` work the same way.
- **The Invoices base** goes in the same folder (`Invoices.base`, beside the invoices), so it opens as a file: from the Quick Switcher or the file list, with its views, sorting and filters on the keyboard. The demo's is in `Reference/Invoices/`; copy it beside your own invoices. Nothing installs or moves it, so the views, sorting and filters you give it stay yours.

## The note

- **On the project's note:** the time report lists the project's invoices, and its sub-projects', under **Invoices**: its status in an unnamed first column (✏️ draft, 🕒 sent, ✅ paid, ❌ canceled), then its link, date, period, hours and total, newest first, then a **Total** of all but the canceled ones.
- **Properties:** `parent`, `invoice_status` (draft, sent, paid or canceled), `number`, `client`, `bill_to`, `invoice_date`, `period_start`, `period_end`, `hours`, `total`, `paid`; tagged `invoice`, with `cssclasses: pm-invoice`. The *Invoices* base (`Invoices.base`, beside the invoices) lists every invoice, grouped by status (drafts first, then sent, paid and canceled) and newest first in each: Date, Invoice, Project (the project's name, linked), Status and Total in dollars (`$1,235.00`), with the sum of Total under the rows it shows (filter it to a period to total that period). A **Bill to** column, who each invoice billed, linked, isn't shown by default: switch it on from the view's Properties menu. Obsidian shows only the statuses the view's group order lists, so a status of your own needs adding there, or its invoices don't show. Its Project column reads `parent`, or `area` on an invoice from before the rename; if you've changed your own copy of the base, set its `project` formula to `if(parent, link(parent.asFile().path, parent.asFile().basename), if(area, link(area.asFile().path, area.asFile().basename), ""))`.
	- **`invoice_date` is the day it's sent.** *Mark sent* sets it, and the date the invoice prints, so there's no separate sent date.
	- **`parent` is the project the invoice bills,** set when it's made. *SyncArea* never changes it, so moving the note never changes what it bills.
	- **`client` and `bill_to`:** `client` is the end client, the project's nearest `client` (blank when it has none), and `bill_to` is who was billed: the bill-to, or the client again when there's none, so every invoice says who it billed. *Rebuild* sets both on a draft from the project as it is now, and its Bill to block with them, but never its name: a draft keeps its number and code. To get a new code, delete the draft and run *Invoice* again; it takes the next number.
	- **`invoice_status` is the invoice's own,** not the `status` projects use. Obsidian suggests a property's values from every note that has it, so one shared property would offer an invoice a project's status, which the Invoice command wouldn't read.
- **What prints:** your name and address and the date; under **Bill to**, the billed note's name and address; Project code, Requested by and Terms when set; Total hours and Total due; then **Billable hours**, a line per date (and per rate, when sub-projects bill at different ones), like `9/14 — Homepage review with Imogen, Draft homepage wireframes`, and the payment note. Nothing printed is a link. In a draft, edit a line's description as you like.
- **Billed entries:** a section at the end, which doesn't print: the invoice's own copy of every entry it bills. Like a timesheet, it has a bold row per date with the day's hours, and that day's entries under it: time, project, task, notes, rate and hours. It's what stops an entry being billed twice and what shows when one changes. Don't edit it: an invoice whose Billed entries don't read, or don't add up to its `hours` and `total`, stops the project's invoicing until it's fixed. On an archived project it isn't listed, since that project is never invoiced, but what changed in its rows that read still is; if the project moves back into `Projects`, it's listed again.
	- **Each entry takes its date from the date row above it,** so each date row's hours must add up to its entries. A deleted date row, or an entry dragged under another day, is a Problem, not a quiet change of date.
	- **A date row links its day's daily note by the note's name:** `**[[2026-09-11\|Fri 9/11]]**` in the demo, `**[[11-09-2026\|Fri 9/11]]**` with daily notes named `DD-MM-YYYY`. Its day is the note it links, whatever the label says.
		- **A label that shows another day** (`[[2026-09-12\|Fri 9/11]]`, after a hand edit): its entries count on 9/12, and the invoice is a Problem that says the label shows 9/11. Fix the label or the link.
		- **A link that isn't a day's note** doesn't start a day: the row doesn't read.
	- **It's the end of the invoice:** nothing below it prints.
	- **Folded:** *Invoice* folds it when it makes or rebuilds the invoice, and keeps it folded through *Mark sent*, *Mark paid*, *Cancel* and *Check for changes*. Obsidian keeps folds per device, so on another device it opens unfolded.
	- **Its tables are padded,** as the reports' are (see *The time report*), so clicking into one doesn't change the invoice. They can be frozen too: see *Freezing tables*.
	- Moving an invoice note with the *Advanced Rename and Delete Handler* plugin strips the `\` from the `\|` in its table's links. Billing still reads the table.
- Your details and the billed note's are copied in when the invoice is made, so a sent invoice never changes when they do.

## Moving it along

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

## What's billed, and what changed

- **One place:** only invoices record billing. An entry is billed when it's in the Billed entries of an invoice that isn't canceled (drafts count), matched by its day, start and end. Nothing is written into daily notes.
- **Held back:** an entry the invoice won't bill, because it:
	- overlaps a billed entry without matching it (a billed entry you extended: split the new time into an entry of its own to bill it);
	- has a billed entry's times on another project;
	- repeats another entry at the same times.
- **Changed since invoiced:** a billed entry whose times changed (an entry of its project or task overlaps them), that's 🆓 now, on another project now, on a line that disagrees with itself, or under a nested task now, or that's missing: nothing is at its day and times, and no entry of its project or task overlaps them. Billing never guesses that an entry on another day, or at other times, is a billed one moved: nothing in the notes says so. The missing entry stays listed, in every Invoice's *Fix first?* and the error log, until you put it back where it was billed; there's no way yet to set one aside. Wording changes are shown but aren't billing changes. Entries logged in an invoice's period after it was made are listed too; they go on the next invoice.

## The PDF

Plainday lays an invoice out like a printed one, in notes with `cssclasses: pm-invoice`, as Invoice writes them. *Export to PDF* on the invoice prints it without the properties, the Billed entries or the check callout, with any link as plain text. Qty, Rate and Amount stay on one line, as wide as their widest value. On an invoice longer than a page, the column names repeat at the top of each page, and no row is split between two. To be paid through a banking app that can't import invoices, attach the PDF to an invoice made there.
