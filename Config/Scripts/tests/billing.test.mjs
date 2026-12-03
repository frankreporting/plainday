// Tests for plugin/src/shared/billing.js. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
// The class is loaded with vm, next to TimeReport, whose parser and
// model it reads. Every project, client, amount and entry here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { compactTable, obsidianPadded } from "./tables.mjs";
import { classScript } from "../../../plugin/classShape.mjs";

const here = new URL(".", import.meta.url);
const load = (file, name) => vm.runInContext(classScript(`${file}`) + `\n;${name}`, vm.createContext({}));
const TimeReport = load("timeReport.js", "TimeReport");
const Billing = load("billing.js", "Billing");
const tr = new TimeReport();
const billing = new Billing();
// Objects made inside the vm context have that context's prototypes; compare as plain data
const plain = (x) => JSON.parse(JSON.stringify(x));

const DAYS = "Reference/Planner/days";
const WEB = "Projects/Work/Harbor Web/Harbor Web.md";                     // hourly $80, sub-projects on
const PHOTO = "Projects/Work/Harbor Web/Harbor Photos/Harbor Photos.md";   // sub-project, its own $100
const FLAT = "Projects/Work/Harbor Web/Harbor Print/Harbor Print.md";      // sub-project, flat fee
const OTHER = "Projects/Work/Dune Books/Dune Books.md";                    // hourly $60
const INV = "Projects/Work/Harbor Web/invoices";
const NOTES_INDEX = [
    { path: WEB, tags: ["project"], props: { rate: 80, rate_type: "hourly", include_subprojects: true, max_hours: 3, client: "[[Harbor Co]]" } },
    { path: PHOTO, tags: ["project"], props: { rate: 100, rate_type: "hourly" } },
    { path: FLAT, tags: ["project"], props: { rate: 500, rate_type: "flat" } },
    { path: OTHER, tags: ["project"], props: { rate: 60, rate_type: "hourly" } },
    { path: "Reference/Entities/Harbor Co.md", tags: [], props: { client_code: "HBR" } },
];
const index = tr.makeIndex(NOTES_INDEX);
const day = (date, text) => ({ date, path: `${DAYS}/${date}.md`, text });
const NOTES = [
    day("2026-09-01", "- [x] Old work [[Dune Books|⭕]]\n\t- 9:00am - 10:00am\n- [x] Site map [[Harbor Web|⭕]]\n\t- 1:00pm - 2:30pm: first pass"),
    day("2026-09-02", "- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am\n\t- 10:00am - 10:20am: 🆓 my typo\n- [x] Shoot [[Harbor Photos|⭕]]\n\t- 1:00pm - 2:00pm\n- [x] Print proof [[Harbor Print|⭕]]\n\t- 3:00pm - 4:00pm\n- [x] Dune pages [[Dune Books|⭕]]\n\t- 4:00pm - 4:30pm"),
    day("2026-09-03", "- [x] Late night fix [[Harbor Web|⭕]]\n\t- 10:30pm - 1:15am\n- [/] Running [[Harbor Web|⭕]]\n\t- 2:00pm - "),
];
const model = tr.build(NOTES, index);
const entry = (m, date, startText, project = WEB) => m.entries.find((e) => e.date === date && tr.formatTime(e.start) === startText && e.project === project);
const name = (p) => tr.basename(p);
const invoiceNote = (number, status, rows, props = {}) => ({
    path: `${INV}/${number}.md`,
    props: { status, number, project: "[[Harbor Web]]", period_start: "2026-09-01", period_end: "2026-09-02", ...props },
    text: ["---", "---", `# Invoice No. ${number}`, "", ...billing.billedLines(rows, tr, name)].join("\n"),
});
const read = (note) => billing.readInvoice(note, tr, index);
const emptyLedger = () => billing.ledger([]);

// ------------------------------------------------------------------ keys and dates

test("key: the daily note's date and the start and end in minutes, past 1440 across midnight", () => {
    assert.equal(billing.key(entry(model, "2026-09-01", "1:00pm")), "2026-09-01 780 870");
    assert.equal(billing.key(entry(model, "2026-09-03", "10:30pm")), "2026-09-03 1350 1515");
});

test("isoDate: a real day as YYYY-MM-DD, else null", () => {
    assert.equal(billing.isoDate("2026-09-02"), "2026-09-02");
    assert.equal(billing.isoDate(" 2026-09-02T09:30 "), "2026-09-02");
    assert.equal(billing.isoDate("2026-02-30"), null);
    assert.equal(billing.isoDate("9/2/26"), null);
    assert.equal(billing.isoDate(""), null);
    assert.equal(billing.isoDate(null), null);
});

test("truthy: a checkbox, or yes/true typed by hand", () => {
    for (const v of [true, "true", "True", "yes"]) assert.equal(billing.truthy(v), true, String(v));
    for (const v of [false, "false", "", null, undefined, "no", 1]) assert.equal(billing.truthy(v), false, String(v));
});

// ------------------------------------------------------------------ the Billed entries table

const ROWS = () => billing.snapshot([entry(model, "2026-09-01", "1:00pm"), entry(model, "2026-09-02", "9:00am"), entry(model, "2026-09-03", "10:30pm")], model, tr);

test("snapshot: each entry as billed, at its project's hourly rate", () => {
    assert.deepEqual(plain(ROWS()), [
        { date: "2026-09-01", start: 780, end: 870, minutes: 90, billed: 90, cents: 8000, project: WEB, task: "Site map", note: "first pass" },
        { date: "2026-09-02", start: 540, end: 590, minutes: 50, billed: 60, cents: 8000, project: WEB, task: "Build pages", note: "" },
        { date: "2026-09-03", start: 1350, end: 1515, minutes: 165, billed: 165, cents: 8000, project: WEB, task: "Late night fix", note: "" },
    ]);
});

test("Billed entries: a section with a row per date, its entries under it, read back the same (OBS-145)", () => {
    const lines = billing.billedLines(ROWS(), tr, name);
    // Padded as Obsidian's table editor pads it (OBS-184), read back from that
    assert.deepEqual(plain(lines.slice(2)), obsidianPadded(plain(lines.slice(2))));
    assert.deepEqual([...plain(lines.slice(0, 2)), ...compactTable(lines.slice(2))], [
        "## Billed entries",
        "",
        "| Date | Time | Project | Task | Notes | Rate | Hours |",
        "| --- | --- | --- | --- | --- | --: | --: |",
        "| **[[2026-09-01\\|Tue 9/1]]** |  |  |  |  |  | **1.50** |",
        "|  | 1:00pm - 2:30pm | [[Harbor Web]] | Site map | first pass | 80.00 | 1.50 |",
        "| **[[2026-09-02\\|Wed 9/2]]** |  |  |  |  |  | **1.00** |",
        "|  | 9:00am - 9:50am | [[Harbor Web]] | Build pages |  | 80.00 | 1.00 |",
        "| **[[2026-09-03\\|Thu 9/3]]** |  |  |  |  |  | **2.75** |",
        "|  | 10:30pm - 1:15am | [[Harbor Web]] | Late night fix |  | 80.00 | 2.75 |",
    ]);
    const back = billing.readBilled(["# x", "", ...lines, "", "after"].join("\n"), tr);
    assert.equal(back.found, true);
    assert.equal(back.head, true);
    assert.equal(back.both, false);
    assert.deepEqual(plain(back.bad), []);
    assert.deepEqual(plain(back.rows), plain(ROWS().map((r) => ({ ...r, project: "Harbor Web" }))));
    // Written in any order, read the same: a day's entries go under its date
    assert.deepEqual(plain(billing.billedLines([...ROWS()].reverse(), tr, name)), plain(lines));
});

test("Billed entries: a table the editor reformatted, with CRLF line endings, reads the same (OBS-145)", () => {
    const text = [
        "## Billed Entries",
        "",
        "|  Date                          |  Time              | Project           | Task           | Notes      | Rate    | Hours     |",
        "| :----------------------------- | :----------------: | ----------------- | -------------- | ---------- | ------: | --------: |",
        "|  **[[2026-09-01\\|Tue 9/1]]**  |                    |                   |                |            |         |  **2.50** |",
        "|                                |  1:00pm - 2:30pm   | [[Harbor Web]]    | Site map       | first pass | 80.00   | 1.50      |",
        "|                                | 1:00pm–2:00pm      | [[Harbor Photos]] | Shoot          | an en dash | $100.00 | 1.00      |",
        "| **[[2026-09-03\\|Thu 9/3]]**   |                    |                   |                |            |         | **2.75**  |",
        "|                                | 10:30pm - 1:15am   | [[Harbor Web]]    | Late night fix |            | 80.00   | 2.75      |",
        "",
        "Text after the table is fine.",
    ].join("\r\n");
    const { rows, bad, head, both } = billing.readBilled(text, tr);
    assert.equal(head, true);
    assert.equal(both, false);
    assert.deepEqual(plain(bad), []);
    assert.deepEqual(plain(rows.map((r) => [r.date, r.start, r.end, r.minutes, r.billed, r.cents, r.project, r.task])), [
        ["2026-09-01", 780, 870, 90, 90, 8000, "Harbor Web", "Site map"],
        ["2026-09-01", 780, 840, 60, 60, 10000, "Harbor Photos", "Shoot"],
        ["2026-09-03", 1350, 1515, 165, 165, 8000, "Harbor Web", "Late night fix"],
    ]);
    assert.equal(billing.hasBilled(text), true);
});

test("Billed entries: a date row with more in it keeps its entries on its date; an empty row is nothing (OBS-145)", () => {
    // Damaged by hand, as a compact table: someone typing in it doesn't keep Obsidian's padding
    const written = billing.billedLines(ROWS(), tr, name);
    const lines = [...written.slice(0, 2), ...compactTable(written.slice(2))];
    const at = lines.findIndex((l) => /Wed 9\/2/.test(l));
    const damaged = [...lines];
    damaged[at] = damaged[at].replace("|  |", "| oops |");
    damaged.splice(at + 2, 0, "|  |  |  |  |  |  |  |");
    const { rows, bad } = billing.readBilled(damaged.join("\n"), tr);
    assert.deepEqual(plain(rows.map((r) => billing.key(r))), plain(ROWS().map((r) => billing.key(r))), "9/2's entry stays on 9/2, not 9/1");
    assert.deepEqual(plain(bad.map((b) => b.text.includes("oops"))), [true]);
    // An empty row alone isn't a Problem
    const enter = [...lines];
    enter.splice(at + 2, 0, "|  |  |  |  |  |  |  |");
    assert.deepEqual(plain(billing.readBilled(enter.join("\n"), tr).bad), []);
});

test("Billed entries: a deleted date row or an entry dragged to another day can't quietly re-date entries (OBS-145)", () => {
    const lines = billing.billedLines(ROWS(), tr, name);
    const at = (pattern) => lines.findIndex((l) => pattern.test(l));
    // The 9/2 date row deleted: its entry falls under 9/1, which no longer adds up
    const deleted = lines.filter((_, i) => i !== at(/Wed 9\/2/));
    const a = billing.readBilled(deleted.join("\n"), tr);
    assert.deepEqual(plain(a.bad.map((b) => b.text.match(/Tue 9\/1/)?.[0])), ["Tue 9/1"]);
    assert.equal(a.rows.length, 3, "its rows still count as billed while it's a Problem");
    // The 9/3 entry dragged under 9/1: 9/1 doesn't add up, and 9/3 has nothing under it
    const dragged = [...lines];
    const [late] = dragged.splice(at(/Late night fix/), 1);
    dragged.splice(at(/Site map/) + 1, 0, late);
    const b = billing.readBilled(dragged.join("\n"), tr);
    assert.deepEqual(plain(b.bad.map((x) => x.text.match(/Tue 9\/1|Thu 9\/3/)?.[0])), ["Tue 9/1", "Thu 9/3"]);
    // Either way, the invoice is a Problem, and invoicing its project waits
    const inv = read({ ...invoiceNote("1001-HBR", "sent", ROWS()), text: ["---", "---", ...deleted].join("\n") });
    assert.match(inv.problem, /Billed entries row that doesn't read/);
});

test("Billed entries: rows that aren't plainly a date row or an entry under one don't read (OBS-145)", () => {
    const text = [
        "## Billed entries",
        "",
        "| Date | Time | Project | Task | Notes | Rate | Hours |",
        "| --- | --- | --- | --- | --- | --: | --: |",
        "|  | 8:00am - 8:30am | [[Harbor Web]] | Orphan | no date row above it | 80.00 | 0.50 |",
        "| **[[2026-09-01\\|Tue 9/1]]** |  |  |  |  |  | **2.50** |",
        "|  | 1:00pm - 2:30pm | [[Harbor Web]] | Site map |  | 80.00 | 1.50 |",
        "| [[2026-09-01\\|Tue 9/1]] | 3:00pm - 4:00pm | [[Harbor Web]] | Own date | an entry gives no date of its own | 80.00 | 1.00 |",
        "| **[[2026-09-02\\|Wed 9/2]]** |  |  | Lost its time |  |  | **1.00** |",
        "|  | 9:00am - 9:61am | [[Harbor Web]] | Bad time |  | 80.00 | 1.00 |",
        "",
        "|  | 10:00am - 10:30am | [[Harbor Web]] | After a gap |  | 80.00 | 0.50 |",
    ].join("\n");
    const { rows, bad } = billing.readBilled(text, tr);
    assert.deepEqual(plain(rows.map((r) => r.task)), ["Site map"]);
    const which = (t) => ["Orphan", "Own date", "Lost its time", "Bad time", "After a gap", "Tue 9/1"].find((w) => t.includes(w)) ?? t;
    // The entry with a date of its own starts a day of its own, so 9/1 above it comes up short
    assert.deepEqual(plain(bad.map((b) => which(b.text))), ["Orphan", "Tue 9/1", "Own date", "Lost its time", "Bad time", "After a gap"]);
    // Column names out of order (Rate and Hours swapped) aren't its column names
    assert.equal(billing.readBilled(text.replace("| Rate | Hours |", "| Hours | Rate |"), tr).head, false);
    // A row wider than the table, or with a blank Project cell, doesn't read
    const lines = billing.billedLines(ROWS().slice(0, 1), tr, name);
    for (const changed of [lines.at(-1) + " 9 |", lines.at(-1).replace("[[Harbor Web]]", "")]) {
        assert.deepEqual(plain(billing.readBilled([...lines.slice(0, -1), changed].join("\n"), tr).bad.map((b) => b.text)), [changed]);
    }
    // A second section: both count, and it says so
    const twice = billing.readBilled([...billing.billedLines(ROWS().slice(0, 1), tr, name), "", ...billing.billedLines(ROWS().slice(1), tr, name)].join("\n"), tr);
    assert.equal(twice.both, true);
    assert.equal(twice.rows.length, 3);
    assert.deepEqual(plain(billing.readBilled("# no table here", tr)), { rows: [], bad: [], labeled: [], found: false, head: false, both: false });
    // The heading with no table under it: found, so the invoice is a Problem rather than unbilled
    assert.deepEqual(plain(billing.readBilled("## Billed entries\n\nGone.", tr)), { rows: [], bad: [], labeled: [], found: true, head: false, both: false });
});

test("Billed entries: the callout of invoices made before OBS-145 still reads, reformatted too; a bad row is set aside", () => {
    const text = [
        "> [!pm-billed]- Billed entries",
        "> |  Date                      |  Start   |  End     | Minutes | Hours | Rate  | Project          | Task      | Note       |",
        "> | :------------------------- | :------: | -------- | ------: | ----: | ----: | ---------------- | --------- | ---------- |",
        ">  |  [[2026-09-01\\|9/1/26]]  |  1:00pm  |  2:30pm  |   90    | 1.50  | 80.00 | [[Harbor Web]]   | Site map  | first pass |",
        "> | [[2026-09-02\\|9/2/26]] | 9:00am | 9:61am | 50 | 1.00 | 80.00 | [[Harbor Web]] | Build pages |  |",
        "> | [[2026-09-02\\|9/2/26]] | 1:00pm | 2:00pm | 60 | 1.00 | $100.00 | [[Harbor Photos]] | Shoot |  |",
        "",
        "> [!note] another callout",
        "> | Date | not ours |",
    ].join("\n");
    const { rows, bad } = billing.readBilled(text, tr);
    assert.deepEqual(plain(rows.map((r) => [r.date, r.start, r.end, r.billed, r.cents, r.project, r.task])), [
        ["2026-09-01", 780, 870, 90, 8000, "Harbor Web", "Site map"],
        ["2026-09-02", 780, 840, 60, 10000, "Harbor Photos", "Shoot"],
    ]);
    assert.equal(bad.length, 1);
    assert.match(bad[0].text, /9:61am/);
    // With the section in the same note, both count, and it says so
    const section = billing.billedLines(ROWS().slice(0, 1), tr, name).join("\n");
    const both = billing.readBilled(`${section}\n\n${text}`, tr);
    assert.equal(both.both, true);
    assert.equal(both.rows.length, 3);
});

// ------------------------------------------------------------------ invoices and the ledger

test("readInvoice: status, project and dates", () => {
    const a = read(invoiceNote("1001-HBR", "Cancelled", ROWS(), { invoice_date: "2026-09-04", paid: "not yet" }));
    assert.equal(a.status, "canceled");
    assert.equal(a.project, WEB);
    assert.equal(a.name, "1001-HBR");
    assert.equal(a.invoiceDate, "2026-09-04");
    assert.equal(a.paid, null);
    assert.equal(a.periodEnd, "2026-09-02");
    assert.equal(a.rows.length, 3);
    // No status reads as a draft; no project link falls back to the project the note is filed in
    const b = read({ path: `${INV}/1002-HBR.md`, props: {}, text: "" });
    assert.equal(b.status, "draft");
    assert.equal(b.project, WEB);
    assert.equal(b.number, "1002-HBR");
});

test("readInvoice: invoice_status, else an older invoice's status; area's project, else project's (OBS-117, OBS-114)", () => {
    const note = (props) => read({ ...invoiceNote("1001-HBR", null, ROWS()), props: { number: "1001-HBR", ...props } });
    assert.equal(note({ invoice_status: "Paid" }).status, "paid");
    assert.equal(note({ status: "sent" }).status, "sent");
    assert.equal(note({ invoice_status: "paid", status: "sent" }).status, "paid");
    assert.equal(note({ invoice_status: null, status: "sent" }).status, "sent");
    assert.equal(note({ invoice_status: " ", status: "sent" }).status, "sent");
    assert.equal(note({ invoice_status: "Cancelled" }).status, "canceled");
    assert.equal(note({}).status, "draft");
    // An older invoice's fixed `project` (its `parent` may have moved since); else the project `parent`
    // links to, as invoices are written now; else the project its folder is in
    assert.equal(note({ parent: "[[Harbor Photos|⭕.Work.Harbor Web.Harbor Photos]]" }).project, PHOTO);
    assert.equal(note({ parent: "[[Harbor Photos]]", project: "[[Dune Books]]" }).project, OTHER);
    assert.equal(note({ parent: "[[Harbor Photos]]", project: "[[Harbor Co]]" }).project, PHOTO);
    assert.equal(note({ parent: "[[Harbor Co]]", project: "[[Dune Books]]" }).project, OTHER);
    assert.equal(note({ parent: ["[[Dune Books]]"] }).project, OTHER);
    assert.equal(note({ parent: "[[Nowhere]]" }).project, WEB);
    // `parent` was `area` before OBS-175: an invoice that still says `area` bills the same project,
    // and with both, `parent` wins
    assert.equal(note({ area: "[[Harbor Photos|⭕.Work.Harbor Web.Harbor Photos]]" }).project, PHOTO);
    assert.equal(note({ area: "[[Harbor Photos]]", parent: "[[Dune Books]]" }).project, OTHER);
    assert.equal(note({ area: "[[Dune Books]]", project: "[[Harbor Photos]]" }).project, PHOTO);
    // The report's rule: an empty `parent` takes `area`'s; one that links nowhere doesn't, so the
    // invoice's folder decides, as it does for the report
    assert.equal(note({ parent: "", area: "[[Dune Books]]" }).project, OTHER);
    assert.equal(note({ parent: [], area: "[[Dune Books]]" }).project, OTHER);
    assert.equal(note({ parent: "[[Nowhere]]", area: "[[Dune Books]]" }).project, WEB);
});

test("readBilled: a row whose link escapes a move stripped still reads (OBS-117)", () => {
    // Advanced Rename and Delete Handler turns [[2026-09-01\\|9/1/26]] into [[2026-09-01|9/1/26]] in every
    // table of a note it moves
    const text = billing.billedLines(ROWS(), tr, name).join("\n");
    const stripped = text.replace(/\\\|/g, "|");
    assert.notEqual(stripped, text);
    assert.deepEqual(plain(billing.readBilled(stripped, tr)), plain(billing.readBilled(text, tr)));
    assert.equal(billing.readBilled(stripped, tr).rows.length, 3);
    // A [[ that never closes is text, and the cells still split
    assert.deepEqual(plain(billing.cells("| a [[b | c |")), ["a [[b", "c"]);
    assert.deepEqual(plain(billing.cells("| [[x|y]] | z \\| w |")), ["[[x|y]]", "z | w"]);
});

test("ledger: drafts count, canceled invoices don't, except leaves one out, twice is caught once", () => {
    const rows = ROWS();
    const draft = read(invoiceNote("1001-HBR", "draft", rows.slice(0, 1)));
    const canceled = read(invoiceNote("1002-HBR", "canceled", rows.slice(1, 2)));
    const sent = read(invoiceNote("1003-HBR", "sent", rows.slice(0, 1)));
    const l = billing.ledger([draft, canceled, sent]);
    assert.equal(l.byKey.get("2026-09-01 780 870").invoice.name, "1001-HBR", "the first invoice keeps the entry");
    assert.equal(l.byKey.has("2026-09-02 540 590"), false, "a canceled invoice bills nothing");
    assert.deepEqual(plain(l.twice.map((t) => [billing.key(t.row), t.invoices.map((i) => i.name)])), [["2026-09-01 780 870", ["1001-HBR", "1003-HBR"]]]);
    const without = billing.ledger([draft, canceled, sent], { except: draft.path });
    assert.equal(without.byKey.get("2026-09-01 780 870").invoice.name, "1003-HBR");
    assert.equal(without.twice.length, 0);
});

test("nextNumber: one past the highest, canceled included; null for the very first", () => {
    assert.equal(billing.nextNumber([]), null);
    assert.equal(billing.nextNumber([{ number: "2117-DUN" }, { number: "1002-HBR" }, { number: "abc" }]), 2118);
});

test("nextNumber: last_number is a floor, so a deleted invoice's number is never used again (OBS-112)", () => {
    const notes = [{ number: "1002-HBR" }, { number: "1003-KES" }];
    // 1004 was made and its note deleted: the mark remembers it
    assert.equal(billing.nextNumber(notes, 1004), 1005);
    // a mark below the notes changes nothing
    assert.equal(billing.nextNumber(notes, 1000), 1004);
    // no invoices yet: the mark says where to start
    assert.equal(billing.nextNumber([], 1033), 1034);
    assert.equal(billing.nextNumber([], 0), 1);
    // no mark, no invoices: the very first
    assert.equal(billing.nextNumber([], null), null);
});

// ------------------------------------------------------------------ where invoices are filed (OBS-112)

test("folderOf: a folder setting as a vault path; blank is none; anything else is an error", () => {
    for (const [raw, want] of [
        ["Reference/Invoices", "Reference/Invoices"],
        ["  /Reference//Invoices/ ", "Reference/Invoices"],
        ["Invoices", "Invoices"],
        ["", ""], ["  ", ""], ["/", ""], [null, ""], [undefined, ""],
    ]) {
        assert.deepEqual(plain(billing.folderOf(raw)), { folder: want, error: null }, String(raw));
    }
    for (const raw of ["../Invoices", "a/../../b", "./Invoices", ".obsidian", "a/.trash", "a/ /b", "C:\\Invoices", "a\\b",
        "a|b", "Business /Invoices", "Business/ Invoices", "a\nb", "a\tb", 2026, ["a"], { a: 1 }, true]) {
        const r = billing.folderOf(raw);
        assert.equal(r.folder, "", String(raw));
        assert.match(r.error, /isn't a folder in the vault/, String(raw));
    }
    // `[ ] # ^` can be in a folder's name but break a link to it, so they're refused by name (OBS-283)
    for (const raw of ["[[Invoices]]", "Invoices#1", "Clients [2026]", "a^b"]) {
        const r = billing.folderOf(raw);
        assert.equal(r.folder, "", raw);
        assert.match(r.error, /holds a character Plainday can't link to, one of \[ \] # \^/, raw);
    }
    // the archive is often excluded, where a base can't list it
    assert.match(billing.folderOf("Archive/Invoices", "Archive").error, /is inside Archive, where invoices don't belong/);
    // a folder named Config is like any other (OBS-295)
    for (const raw of ["Config/Invoices", "config", "Business/Config/Invoices"]) {
        assert.deepEqual(plain(billing.folderOf(raw, "Archive")), { folder: raw, error: null }, raw);
    }
    // the archive as Settings → Plainday → Folders has it (OBS-283), anywhere it is, in any case
    assert.deepEqual(plain(billing.folderOf("Old/Invoices", "Old")), { folder: "", error: "is inside Old, where invoices don't belong (Old/Invoices)", taken: "Old" });
    assert.equal(billing.folderOf("work/old", "Work/Old").taken, "Work/Old");
    assert.equal(billing.folderOf("Archive/Invoices", "Old").error, null, "Archive is only a folder once the archive is elsewhere");
    assert.equal(billing.folderOf("Work/Older", "Work/Old").error, null, "whole folder names");
    // any folder setting reads the same way, without the invoice folder's own rule
    assert.deepEqual(plain(billing.pathOf(" /Archive//Old/ ")), { folder: "Archive/Old", error: null });
    assert.match(billing.pathOf("../x").error, /isn't a folder in the vault/);
});

test("hasBilled: the Billed entries heading with its table, or a line that opens the old callout, not the words anywhere", () => {
    assert.equal(billing.hasBilled("# 1001-HBR\n\n## Billed entries\n\n| Date | Time |\n| --- | --- |"), true);
    assert.equal(billing.hasBilled("# 1001-HBR\r\n\r\n## Billed entries\r\n| Date | Time |"), true);
    assert.equal(billing.hasBilled("## Billed entries\n\nText came between it and its table.\n\n| [[2026-09-01\\|Tue 9/1]] | | |"), true, "still an invoice, a Problem rather than unbilled");
    assert.equal(billing.hasBilled("## Billed entries\n\nA project's own section, with no table: bills nothing, so not an invoice."), false);
    assert.equal(billing.hasBilled("How invoices work: a `## Billed entries` section at the end."), false);
    assert.equal(billing.hasBilled("# 1001-HBR\n\n> [!pm-billed]- Billed entries\n> | Date |"), true);
    assert.equal(billing.hasBilled(">   [!PM-BILLED] Billed"), true);
    assert.equal(billing.hasBilled("How invoices work: the `[!pm-billed]` callout at the end."), false);
    assert.equal(billing.hasBilled(""), false);
});

test("inInvoiceFolder: a folder named invoices in any case, or anywhere under the setting", () => {
    const yes = [
        ["Projects/Work/Harbor Web/invoices/1001-HBR.md", ""],
        ["Projects/Work/Harbor Web/Invoices/1001-HBR.md", ""],
        ["Reference/Invoices/1001-HBR.md", "Reference/Invoices"],
        ["Reference/Invoices/2026/1001-HBR.md", "Reference/Invoices"],
        ["reference/INVOICES/1001-HBR.md", "Reference/Invoices"],
    ];
    const no = [
        ["Projects/Work/Harbor Web/1001-HBR.md", ""],
        ["Projects/Work/invoices-old/1001-HBR.md", ""],
        ["Projects/Work/invoices/old/1001-HBR.md", ""],
        ["Reference/Invoices archive/1001-HBR.md", "Reference/Invoices"],
        ["Reference/Invoices.md", "Reference/Invoices"],
        ["invoices.md", ""],
    ];
    for (const [path, folder] of yes) assert.equal(billing.inInvoiceFolder(path, folder), true, path);
    for (const [path, folder] of no) assert.equal(billing.inInvoiceFolder(path, folder), false, path);
});

// ------------------------------------------------------------------ where an entry stands

test("standing: billed, changed (overlapping a billed row), open", () => {
    const rows = ROWS();
    const ledger = billing.ledger([read(invoiceNote("1001-HBR", "sent", rows))]);
    assert.equal(billing.standing(entry(model, "2026-09-01", "1:00pm"), ledger).kind, "billed");
    const extended = { date: "2026-09-01", start: 780, end: 885 };
    const s = billing.standing(extended, ledger);
    assert.equal(s.kind, "changed");
    assert.equal(s.invoice.name, "1001-HBR");
    assert.equal(s.row.end, 870);
    // Touching isn't overlapping: 2:30pm - 3:00pm right after a billed 1:00pm - 2:30pm is its own work
    assert.equal(billing.standing({ date: "2026-09-01", start: 870, end: 900 }, ledger).kind, "open");
    // Across midnight: a billed 9/3 10:30pm - 1:15am overlaps a 9/4 12:30am - 1:00am entry
    assert.equal(billing.standing({ date: "2026-09-04", start: 30, end: 60 }, ledger).kind, "changed");
    assert.equal(billing.standing({ date: "2026-09-04", start: 75, end: 120 }, ledger).kind, "open");
});

test("scope: sub-projects only when include_subprojects is on", () => {
    assert.deepEqual([...billing.scope(WEB, model, tr, index)].sort(), [WEB, FLAT, PHOTO].sort());
    assert.deepEqual([...billing.scope(PHOTO, model, tr, index)], [PHOTO]);
    for (const value of [false, "false", undefined]) {
        const idx = tr.makeIndex(NOTES_INDEX.map((n) => (n.path === WEB ? { ...n, props: { ...n.props, include_subprojects: value } } : n)));
        assert.deepEqual([...billing.scope(WEB, model, tr, idx)], [WEB], String(value));
    }
    const typed = tr.makeIndex(NOTES_INDEX.map((n) => (n.path === WEB ? { ...n, props: { ...n.props, include_subprojects: "true" } } : n)));
    assert.equal(billing.scope(WEB, model, tr, typed).size, 3);
});

// ------------------------------------------------------------------ what a new invoice bills

const picked = (sel) => plain(sel.entries.map((e) => [e.date, tr.formatTime(e.start), name(e.project)]));

test("select: billable, hourly, ended, in scope, through the date; 🆓 and flat left out", () => {
    const sel = billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: emptyLedger() });
    assert.deepEqual(picked(sel), [["2026-09-01", "1:00pm", "Harbor Web"], ["2026-09-02", "9:00am", "Harbor Web"], ["2026-09-02", "1:00pm", "Harbor Photos"]]);
    assert.deepEqual(plain(sel.notHourly), [FLAT]);
    assert.deepEqual(plain(sel.problems), [], "the running clock is after the date");
    assert.deepEqual(plain(sel.bad), []);
});

test("select: problems in range, running clocks first; the cap when billable time passes it", () => {
    const text = NOTES[0].text.replace("\t- 1:00pm - 2:30pm: first pass", "\t- 1:00pm - 2:30pm: first pass\n\t- 3:00 - 4:00pm");
    const m = tr.build([{ ...NOTES[0], text }, NOTES[1], NOTES[2]], index);
    const sel = billing.select(m, tr, index, { project: WEB, through: "2026-09-03", ledger: emptyLedger() });
    assert.deepEqual(plain(sel.problems.map((p) => [p.date, p.kind])), [["2026-09-03", "open"], ["2026-09-01", "format"]]);
    // max_hours 3 (180 minutes) against 90 + 60 + 60 (Photos) + 60 (Print: flat, but billable, and the cap covers it) + 165
    assert.deepEqual(plain(sel.cap), { used: 435, cap: 180 });
    assert.deepEqual(picked(sel).at(-1), ["2026-09-03", "10:30pm", "Harbor Web"]);
});

test("select: a billed entry is skipped; the same entry extended since is held back, not billed", () => {
    const rows = ROWS().slice(0, 1);
    const ledger = billing.ledger([read(invoiceNote("1001-HBR", "paid", rows))]);
    const sel = billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger });
    assert.ok(!picked(sel).some(([d, t]) => d === "2026-09-01" && t === "1:00pm"));
    const edited = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("2:30pm", "2:45pm") }, NOTES[1], NOTES[2]], index);
    const again = billing.select(edited, tr, index, { project: WEB, through: "2026-09-02", ledger });
    assert.ok(!picked(again).some(([d, t]) => d === "2026-09-01" && t === "1:00pm"), "never billed in full again");
    assert.deepEqual(plain(again.heldBack.map((h) => [h.entry.date, h.entry.end, h.invoice.name, h.row.end])), [["2026-09-01", 885, "1001-HBR", 870]]);
});

test("select: a draft's entries are billed for other invoices; a canceled invoice's aren't", () => {
    const rows = ROWS().slice(0, 2);
    const draft = read(invoiceNote("1001-HBR", "draft", rows));
    assert.equal(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: billing.ledger([draft]) }).entries.length, 1);
    const canceled = read(invoiceNote("1001-HBR", "canceled", rows));
    assert.equal(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: billing.ledger([canceled]) }).entries.length, 3);
    // Rebuilding the draft: its own rows don't count against it
    assert.equal(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: billing.ledger([draft], { except: draft.path }) }).entries.length, 3);
});

test("select: a leftover billed_through, a date or not, changes nothing (OBS-192)", () => {
    for (const value of ["2026-09-01", "soon"]) {
        const idx = tr.makeIndex(NOTES_INDEX.map((n) => (n.path === OTHER ? { ...n, props: { ...n.props, billed_through: value } } : n)));
        const sel = billing.select(tr.build(NOTES, idx), tr, idx, { project: OTHER, through: "2026-09-02", ledger: emptyLedger() });
        assert.deepEqual(picked(sel), [["2026-09-01", "9:00am", "Dune Books"], ["2026-09-02", "4:00pm", "Dune Books"]], value);
        assert.deepEqual(plain(sel.bad), [], value);
        assert.ok(!("before" in sel), value);
    }
});

test("select: two identical lines on one day bill once; the second is held back", () => {
    const twin = day("2026-09-05", "- [x] Same [[Harbor Web|⭕]]\n\t- 9:00am - 10:00am\n- [x] Same [[Harbor Web|⭕]]\n\t- 9:00am - 10:00am");
    const m = tr.build([twin], index);
    const sel = billing.select(m, tr, index, { project: WEB, through: "2026-09-05", ledger: emptyLedger() });
    assert.equal(sel.entries.length, 1);
    assert.deepEqual(plain(sel.heldBack.map((h) => h.why)), ["duplicate"]);
    assert.deepEqual(plain(sel.problems.map((p) => p.kind)), ["overlap"], "and the overlap is under Fix first");
    // An invoice written by hand with the same row twice is caught when it's read
    const rows = billing.snapshot([m.entries[0], m.entries[0]], m, tr);
    const ledger = billing.ledger([read(invoiceNote("1001-HBR", "sent", rows))]);
    assert.deepEqual(plain(ledger.twice.map((t) => t.invoices.map((i) => i.name))), [["1001-HBR", "1001-HBR"]]);
});

// ------------------------------------------------------------------ invoice lines

test("rows: a row per date and rate, rounded entries added up, amounts to the cent", () => {
    const sel = billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: emptyLedger() });
    assert.deepEqual(plain(billing.rows(billing.snapshot(sel.entries, model, tr))), [
        { date: "2026-09-01", cents: 8000, minutes: 90, tasks: ["Site map"], amount: 12000 },
        { date: "2026-09-02", cents: 10000, minutes: 60, tasks: ["Shoot"], amount: 10000 },
        { date: "2026-09-02", cents: 8000, minutes: 60, tasks: ["Build pages"], amount: 8000 },
    ]);
    assert.equal(billing.rows([{ date: "2026-09-01", cents: 9510, billed: 15, task: "x" }])[0].amount, 2378, "23.775 rounds to 23.78");
});

// ------------------------------------------------------------------ changed since invoiced

test("changes: times, gone, 🆓, another project, wording; entries logged late", () => {
    const rows = billing.snapshot(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: emptyLedger() }).entries, model, tr);
    const invoice = read(invoiceNote("1001-HBR", "sent", rows));
    const ledger = billing.ledger([invoice]);
    const kinds = (notes) => {
        const m = tr.build(notes, index);
        return plain(billing.changes(invoice, m, tr, index, ledger).changes.map((c) => [c.row.date, tr.formatTime(c.row.start), c.kind]));
    };
    assert.deepEqual(kinds(NOTES), [], "nothing changed");
    assert.deepEqual(kinds([{ ...NOTES[0], text: NOTES[0].text.replace("2:30pm", "2:45pm") }, NOTES[1]]), [["2026-09-01", "1:00pm", "times"]]);
    assert.deepEqual(kinds([{ ...NOTES[0], text: NOTES[0].text.replace("first pass", "second pass") }, NOTES[1]]), [["2026-09-01", "1:00pm", "wording"]]);
    assert.deepEqual(kinds([NOTES[0], { ...NOTES[1], text: NOTES[1].text.replace("9:50am\n", "9:50am: 🆓\n") }]), [["2026-09-02", "9:00am", "free"]]);
    assert.deepEqual(kinds([NOTES[0], { ...NOTES[1], text: NOTES[1].text.replace("Build pages [[Harbor Web|⭕]]", "Build pages [[Dune Books|⭕]]") }]), [["2026-09-02", "9:00am", "project"]]);
    const moved = NOTES[1].text.replace("- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am\n", "");
    assert.deepEqual(kinds([NOTES[0], { ...NOTES[1], text: moved }, day("2026-09-04", "- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am")]), [["2026-09-02", "9:00am", "gone"]], "moved to another day: nothing ties it to the row (OBS-215)");
    assert.deepEqual(kinds([NOTES[0], { ...NOTES[1], text: NOTES[1].text.replace("- [x] Shoot [[Harbor Photos|⭕]]\n\t- 1:00pm - 2:00pm\n", "") }]), [["2026-09-02", "1:00pm", "gone"]]);
    const late = tr.build([NOTES[0], { ...NOTES[1], text: NOTES[1].text + "\n- [x] Extra [[Harbor Web|⭕]]\n\t- 5:00pm - 5:30pm" }], index);
    assert.deepEqual(plain(billing.changes(invoice, late, tr, index, ledger).late.map((e) => [e.date, tr.formatTime(e.start)])), [["2026-09-02", "5:00pm"]]);
});

// ------------------------------------------------------------------ from the plan's review (2026-09-28)

const ledgerOf = (...notes) => billing.ledger(notes.map(read));
const billedAll = () => billing.snapshot(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: emptyLedger() }).entries, model, tr);

test("OBS-215, reversing a review: a billed entry moved to another day isn't guessed at: its row is gone, under Fix first, and nothing is held back", () => {
    const ledger = ledgerOf(invoiceNote("1001-HBR", "sent", billedAll()));
    const moved = NOTES[1].text.replace("- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am\n", "- [x] Build pages [[Harbor Web|⭕]]\n");
    const m = tr.build([NOTES[0], { ...NOTES[1], text: moved }, day("2026-09-04", "- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am")], index);
    const sel = billing.select(m, tr, index, { project: WEB, through: "2026-09-04", ledger });
    assert.deepEqual(picked(sel), [["2026-09-04", "9:00am", "Harbor Web"]]);
    assert.deepEqual(plain(sel.heldBack), []);
    assert.deepEqual(plain(sel.changed.map((c) => [c.change.kind, c.change.row.date])), [["gone", "2026-09-02"]]);
});
test("OBS-215, reversing a review: a billed entry retimed without overlapping isn't guessed at either", () => {
    const ledger = ledgerOf(invoiceNote("1001-HBR", "sent", billedAll()));
    const m = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("1:00pm - 2:30pm", "3:00pm - 4:30pm") }, NOTES[1]], index);
    const sel = billing.select(m, tr, index, { project: WEB, through: "2026-09-02", ledger });
    assert.deepEqual(picked(sel), [["2026-09-01", "3:00pm", "Harbor Web"]]);
    assert.deepEqual(plain(sel.heldBack), []);
    assert.deepEqual(plain(sel.changed.map((c) => [c.change.kind, tr.formatTime(c.change.row.start)])), [["gone", "1:00pm"]]);
});
test("review: the same times on another project aren't taken for a billed entry", () => {
    const ledger = ledgerOf(invoiceNote("1001-HBR", "sent", billedAll()));
    const m = tr.build([NOTES[0], { ...NOTES[1], text: NOTES[1].text + "\n- [x] Dune copy [[Dune Books|⭕]]\n\t- 9:00am - 9:50am" }], index);
    const dune = m.entries.find((e) => e.project === OTHER && e.date === "2026-09-02" && e.start === 540);
    const s = billing.standing(dune, ledger);
    assert.equal(s.kind, "changed", "held back and named, never skipped as billed");
    const sel = billing.select(m, tr, index, { project: OTHER, through: "2026-09-02", ledger });
    assert.deepEqual(plain(sel.heldBack.map((h) => [h.entry.date, h.why, h.invoice.name])), [["2026-09-02", "changed", "1001-HBR"]]);
});

test("review: an invoice whose Billed entries can't be trusted stops invoicing the project", () => {
    const rows = billedAll();
    const good = invoiceNote("1001-HBR", "sent", rows, { hours: 3.5, total: 300 });
    assert.equal(read(good).problem, null, "hours and total match the rows");
    const cases = [
        [{ ...good, text: good.text.replace(/\| 1:00pm - 2:30pm\s*\|/, "| 13:00 - 2:30pm |") }, /a Billed entries row that doesn't read/],
        [{ ...good, text: good.text.replace("## Billed entries", "## Notes") }, /has no Billed entries table/],
        [{ ...good, text: good.text.replace(/\| Date .*\n\| -+ .*\n/, "") }, /without its column names/],
        [{ ...good, text: `${good.text}\n\n> [!pm-billed]- Billed entries\n> | Date | Start | End | Minutes | Hours | Rate | Project | Task | Note |` }, /two Billed entries tables/],
        [{ ...good, props: { ...good.props, hours: 5 } }, /add up to 3\.50 hours, not its `hours` \(5\)/],
        [{ ...good, props: { ...good.props, total: 250 } }, /add up to \$300\.00, not its `total` \(250\)/],
    ];
    for (const [note, why] of cases) {
        const inv = read(note);
        assert.match(inv.problem ?? "", why);
        const sel = billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: billing.ledger([inv]) });
        assert.deepEqual(plain(sel.bad.map((b) => b.invoice?.name)), ["1001-HBR"], String(why));
    }
    // A canceled invoice's table doesn't matter
    const canceled = read({ ...good, props: { ...good.props, status: "canceled" }, text: "" });
    assert.deepEqual(plain(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: billing.ledger([canceled]) }).bad), []);
});

test("review: select refuses a date it can't read", () => {
    for (const through of [null, "", "soon", "2026-02-30"]) {
        assert.throws(() => billing.select(model, tr, index, { project: WEB, through, ledger: emptyLedger() }), /isn't a date/, String(through));
    }
});

test("review: touching isn't overlapping, in changes too", () => {
    const rows = billing.snapshot([entry(model, "2026-09-01", "1:00pm")], model, tr);
    const inv = read(invoiceNote("1001-HBR", "sent", rows));
    // The billed entry deleted, and another task's entry starting when it ended: gone, not "times"
    const m = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("- [x] Site map [[Harbor Web|⭕]]\n\t- 1:00pm - 2:30pm: first pass", "- [x] Other work [[Harbor Web|⭕]]\n\t- 2:30pm - 3:00pm") }], index);
    assert.deepEqual(plain(billing.changes(inv, m, tr, index, billing.ledger([inv])).changes.map((c) => c.kind)), ["gone"]);
});

test("review: changes says unassigned, and ignores another project's overlapping entry", () => {
    const rows = billing.snapshot([entry(model, "2026-09-01", "1:00pm")], model, tr);
    const inv = read(invoiceNote("1001-HBR", "sent", rows));
    const l = billing.ledger([inv]);
    const unlinked = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("Site map [[Harbor Web|⭕]]", "Site map") }], index);
    assert.deepEqual(plain(billing.changes(inv, unlinked, tr, index, l).changes.map((c) => c.kind)), ["unassigned"]);
    const other = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("- [x] Site map [[Harbor Web|⭕]]\n\t- 1:00pm - 2:30pm: first pass", "- [x] Dune [[Dune Books|⭕]]\n\t- 1:30pm - 2:00pm") }], index);
    assert.deepEqual(plain(billing.changes(inv, other, tr, index, l).changes.map((c) => c.kind)), ["gone"]);
});

test("review: late takes no notice of a leftover billed_through (OBS-192)", () => {
    const idx = tr.makeIndex(NOTES_INDEX.map((n) => (n.path === WEB ? { ...n, props: { ...n.props, billed_through: "2026-09-01" } } : n)));
    const m = tr.build(NOTES, idx);
    const inv = billing.readInvoice(invoiceNote("1001-HBR", "sent", billing.snapshot([entry(m, "2026-09-02", "9:00am")], m, tr), { period_start: "2026-09-01" }), tr, idx);
    const late = billing.changes(inv, m, tr, idx, billing.ledger([inv])).late;
    assert.ok(late.some((e) => e.date === "2026-09-01" && e.project === WEB), "9/1 is late, like any unbilled entry");
    assert.ok(late.some((e) => e.date === "2026-09-02" && e.project === PHOTO));
});

test("review: nextNumber reads only invoice-style numbers; statuses in any spelling", () => {
    assert.equal(billing.nextNumber([{ number: "2026-09-14" }, { number: "Invoice" }, { number: "2117-DUN" }, { number: "2118-KES-2" }, { number: "2119-A B" }]), 2120);
    for (const [status, want] of [["Canceled", "canceled"], ["CANCELLED", "canceled"], ["Sent", "sent"], ["on hold", "on hold"]]) {
        assert.equal(read(invoiceNote("1001-HBR", status, ROWS())).status, want);
    }
    // A status it doesn't know still bills
    const held = read(invoiceNote("1001-HBR", "on hold", ROWS().slice(0, 1)));
    assert.equal(billing.ledger([held]).byKey.size, 1);
});

test("review: Fix first starts at the first entry being billed, except a running clock", () => {
    const old = day("2026-08-01", "- [x] Old [[Harbor Web|⭕]]\n\t- 3:00 - 4:00pm\n- [/] Forgotten [[Harbor Web|⭕]]\n\t- 9:00am - ");
    const m = tr.build([old, ...NOTES], index);
    const ledger = billing.ledger([read(invoiceNote("1000-HBR", "paid", billing.snapshot(m.entries.filter((e) => e.date < "2026-09-01" && e.project === WEB), m, tr)))]);
    const sel = billing.select(m, tr, index, { project: WEB, through: "2026-09-02", ledger });
    assert.deepEqual(plain(sel.problems.map((p) => [p.date, p.kind])), [["2026-08-01", "open"]], "the old mistyped range is left out; the running clock stays");
});

// ------------------------------------------------------------------ from the branch review (2026-09-28)

test("final review, OBS-215: nothing on another day is taken for a billed entry, a recurring meeting or a single one nearby", () => {
    const standup = (d) => day(d, "- [<] 9:00am\tStandup [[Harbor Web|⭕]]\n\t- 9:20am");
    const m0 = tr.build([standup("2026-09-07"), standup("2026-09-08"), standup("2026-09-09")], index);
    const billed = billing.snapshot(m0.entries.filter((e) => e.date === "2026-09-08"), m0, tr);
    const inv = read(invoiceNote("1001-HBR", "sent", billed));
    const l = billing.ledger([inv]);
    // 9/8's end line dropped: other standups at the same times aren't it
    const m = tr.build([standup("2026-09-07"), day("2026-09-08", "- [<] 9:00am\tStandup [[Harbor Web|⭕]]"), standup("2026-09-09")], index);
    assert.deepEqual(plain(billing.changes(inv, m, tr, index, l).changes.map((c) => c.kind)), ["gone"]);
    const far = tr.build([day("2026-09-08", "- [<] 9:00am\tStandup [[Harbor Web|⭕]]"), standup("2026-09-15")], index);
    assert.deepEqual(plain(billing.changes(inv, far, tr, index, l).changes.map((c) => c.kind)), ["gone"]);
    // Even one candidate within three days is a guess (OBS-215)
    const near = tr.build([day("2026-09-08", "- [<] 9:00am\tStandup [[Harbor Web|⭕]]"), standup("2026-09-10")], index);
    assert.deepEqual(plain(billing.changes(inv, near, tr, index, l).changes.map((c) => [c.kind, c.entry?.date ?? null])), [["gone", null]]);
    assert.deepEqual(picked(billing.select(near, tr, index, { project: WEB, through: "2026-09-30", ledger: l })), [["2026-09-10", "9:00am", "Harbor Web"]]);
});
test("final review, OBS-215: new times on the same day are a guess too, the task's one entry or not", () => {
    const billed = billing.snapshot([entry(model, "2026-09-01", "1:00pm")], model, tr);
    const inv = read(invoiceNote("1001-HBR", "sent", billed));
    const l = billing.ledger([inv]);
    const one = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("1:00pm - 2:30pm", "3:00pm - 4:30pm") }], index);
    assert.deepEqual(plain(billing.changes(inv, one, tr, index, l).changes.map((c) => c.kind)), ["gone"]);
    const more = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("1:00pm - 2:30pm: first pass", "3:00pm - 4:30pm: first pass\n\t- 5:00pm - 6:00pm") }], index);
    assert.deepEqual(plain(billing.changes(inv, more, tr, index, l).changes.map((c) => c.kind)), ["gone"]);
    const sel = billing.select(more, tr, index, { project: WEB, through: "2026-09-01", ledger: l });
    assert.deepEqual(picked(sel), [["2026-09-01", "3:00pm", "Harbor Web"], ["2026-09-01", "5:00pm", "Harbor Web"]]);
    assert.deepEqual(plain(sel.changed.map((c) => c.change.kind)), ["gone"], "it's under Fix first instead");
});
test("final review, reversed by OBS-213: rows for a project archived since are checked like any other", () => {
    const ARCH = "Archive/Work/Harbor Web/Harbor Stills/Harbor Stills.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: ARCH, tags: ["project"], props: { rate: 100, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 10000, project: ARCH, task: "Shoot", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/1001-HBR.md`, props: { status: "paid", project: "[[Harbor Web]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    assert.equal(inv.rows[0].projectPath, ARCH);
    const logged = tr.build([day("2026-09-02", "- [x] Shoot [[Harbor Stills|⭕]]\n\t- 1:00pm - 2:00pm")], idx);
    assert.ok(logged.entries[0].archived);
    assert.deepEqual(plain(billing.changes(inv, logged, tr, idx, billing.ledger([inv])).changes), [], "its entry is still there, unchanged");
    assert.deepEqual(plain(billing.changes(inv, tr.build([], idx), tr, idx, billing.ledger([inv])).changes.map((c) => c.kind)), ["gone"], "and an entry that's gone is said, as for a live project");
});

test("OBS-213: an archived sub-project stays under its live parent, whose hours cap counts it (Brian, 2026-10-28), but out of its scope and invoices", () => {
    const ARCH = "Archive/Work/Harbor Stills/Harbor Stills.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: ARCH, tags: ["project"], parent: "[[Harbor Web]]", props: { rate: 100, rate_type: "hourly" } }]);
    const m = tr.build([...NOTES, day("2026-09-02", "- [x] Stills [[Harbor Stills|⭕]]\n\t- 3:00pm - 4:00pm")], idx);
    const stills = m.entries.find((e) => e.project === ARCH);
    assert.ok(stills.archived && stills.billable, "archived, and billable time like any");
    assert.equal(m.parent.get(ARCH), WEB, "it stays under its live parent");
    assert.ok(!billing.scope(WEB, m, tr, idx).has(ARCH), "but out of what Harbor Web invoices");
    // Harbor Web's invoice bills just what it does without the archived sub-project; its cap counts the hour
    const opts = { project: WEB, through: "2026-09-30", ledger: emptyLedger() };
    const sel = billing.select(m, tr, idx, opts), base = billing.select(model, tr, index, opts);
    assert.deepEqual(plain(sel.entries.map((e) => billing.key(e))), plain(base.entries.map((e) => billing.key(e))));
    assert.deepEqual(plain([base.cap, sel.cap]), [{ used: 435, cap: 180 }, { used: 495, cap: 180 }]);
    assert.ok(tr.render(m, { kind: "project", path: WEB }, "s").includes("**Hours:**\t\t8.25 used | 5.25 over"), "and so does its note");
    assert.equal(billing.select(m, tr, idx, { ...opts, project: ARCH }).entries.length, 0, "Invoice on its own note bills nothing");
    // Nor is it ever late on an invoice, its own included
    const own = billing.readInvoice({ path: `${INV}/1003-HBR.md`, props: { status: "sent", period_start: "2026-09-01", period_end: "2026-09-30", project: "[[Harbor Stills]]" }, text: "---\n---\n# Invoice No. 1003-HBR" }, tr, idx);
    assert.equal(own.project, ARCH);
    assert.ok(!billing.changes(own, m, tr, idx, emptyLedger()).late.includes(stills));
});

test("OBS-213, OBS-215: a live row whose times an archived entry now has says where the time went; nothing on another day is taken for it", () => {
    const KELP = "Archive/Work/Kelp/Kelp.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: KELP, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 6000, project: OTHER, task: "Weekly call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/1004-DUN.md`, props: { status: "paid", project: "[[Dune Books]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const ledger = billing.ledger([inv]);
    const m = tr.build([
        day("2026-09-02", "- [x] Old call [[Kelp|⭕]]\n\t- 1:00pm - 2:00pm"),
        day("2026-09-04", "- [x] Weekly call [[Dune Books|⭕]]\n\t- 1:00pm - 2:00pm"),
    ], idx);
    assert.deepEqual(plain(billing.changes(inv, m, tr, idx, ledger).changes.map((c) => [c.kind, c.entry?.project])), [["project", KELP]]);
    assert.deepEqual(picked(billing.select(m, tr, idx, { project: OTHER, through: "2026-09-30", ledger })), [["2026-09-04", "1:00pm", "Dune Books"]]);
});
test("OBS-213: a line that names an archived and a live project counts toward neither, and a billed row finds it on the live one", () => {
    const OLD = "Archive/Work/Old/Old.md", ACME = "Projects/Work/Acme/Acme.md", BETA = "Projects/Work/Beta/Beta.md";
    const idx = tr.makeIndex([...NOTES_INDEX,
        { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } },
        { path: ACME, tags: ["project"], props: { rate: 50, rate_type: "hourly" } },
        { path: BETA, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-04", start: 540, end: 600, minutes: 60, billed: 60, cents: 5000, project: BETA, task: "Call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/1005-BET.md`, props: { status: "sent", project: "[[Beta]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const ledger = billing.ledger([inv]);
    const m = tr.build([
        day("2026-09-03", "- [ ] Work [[Old|⭕]] [[Acme|⭕]]\n\t- 9:00am - 10:00am"),
        day("2026-09-04", "- [x] Call [[Beta|⭕]]\n\t- 10:00am - 11:00am"),
    ], idx);
    assert.ok(!m.entries.some((e) => e.date === "2026-09-03"), "nothing decides, so the report doesn't count the 9/3 call");
    assert.ok(!billing.entries(m).some((e) => e.date === "2026-09-03"), "and no invoice bills it");
    assert.equal(billing.byDate(m).live.get("2026-09-03")[0].project, ACME, "a billed row still finds it on the live project");
    // The billed 9/4 row's times are nowhere now: gone, and Beta's 10:00am entry is billed (OBS-215)
    assert.deepEqual(plain(billing.changes(inv, m, tr, idx, ledger).changes.map((c) => c.kind)), ["gone"]);
    assert.deepEqual(picked(billing.select(m, tr, idx, { project: BETA, through: "2026-09-30", ledger })), [["2026-09-04", "10:00am", "Beta"]]);
});
test("OBS-213: billed time whose line now names an archived project shows on its invoice as on that project, and isn't billed again", () => {
    const OLD = "Archive/Work/Old/Old.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 6000, project: OTHER, task: "Call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/1006-DUN.md`, props: { status: "paid", project: "[[Dune Books]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const ledger = billing.ledger([inv]);
    // Billed on Dune Books; the line's ⭕ changed to the archived Old since
    const m = tr.build([day("2026-09-02", "- [x] Call [[Old|⭕]]\n\t- 1:00pm - 2:00pm")], idx);
    const entry = m.entries[0];
    assert.equal(entry.project, OLD);
    assert.deepEqual(plain(billing.changes(inv, m, tr, idx, ledger).changes.map((c) => [c.kind, c.entry?.project])), [["project", OLD]]);
    assert.equal(billing.select(m, tr, idx, { project: OTHER, through: "2026-09-30", ledger }).entries.length, 0);
});

test("a line whose ⭕ and note name different projects counts toward neither, isn't billed, and is listed on both and on the invoice that billed it (Brian, 2026-10-28)", () => {
    const OLD = "Archive/Work/Old/Old.md";
    for (const [lineProject, filed] of [["Old", "Projects/Work/Dune Books/Brief.md"], ["Dune Books", "Archive/Work/Old/Brief.md"], ["Harbor Web", "Projects/Work/Dune Books/Brief.md"]]) {
        const idx = tr.makeIndex([...NOTES_INDEX, { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }, { path: filed, tags: ["task"] }]);
        const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 6000, project: OTHER, task: "Call", note: "" }];
        const inv = billing.readInvoice({ path: `${INV}/1007-DUN.md`, props: { status: "paid", project: "[[Dune Books]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
        const ledger = billing.ledger([inv]);
        const m = tr.attachBilling(tr.build([day("2026-09-02", `- [x] Call [[${lineProject}|⭕]] [[Brief|⋯]]\n\t- 1:00pm - 2:00pm`)], idx), [inv].map((i) => ({ path: i.path, props: { status: "paid", project: "[[Dune Books]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") })), idx, billing);
        assert.deepEqual(plain(m.entries), [], `${lineProject}: counted on neither`);
        const named = m.projectProblems.filter((p) => p.conflict).map((p) => tr.basename(p.project)).sort();
        assert.equal(named.length, 2, `${lineProject}: listed on both (${named})`);
        assert.deepEqual(plain(billing.changes(inv, m, tr, idx, ledger).changes.map((c) => c.kind)), ["disputed"], `${lineProject}: the invoice that billed it says so`);
        assert.equal(billing.select(m, tr, idx, { project: OTHER, through: "2026-09-30", ledger }).entries.length, 0, `${lineProject}: and nothing bills it`);
    }
});

test("OBS-213: an archived project's billed row whose line now disagrees with its note says so, as a live one's does", () => {
    const OLD = "Archive/Work/Old/Old.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }, { path: "Projects/Work/Dune Books/Brief.md", tags: ["task"] }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 5000, project: OLD, task: "Call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/0701-OLD.md`, props: { status: "paid", project: "[[Old]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const m = tr.build([day("2026-09-02", "- [x] Call [[Old|⭕]] [[Brief|⋯]]\n\t- 1:00pm - 2:00pm")], idx);
    assert.deepEqual(plain(billing.changes(inv, m, tr, idx, billing.ledger([inv])).changes.map((c) => c.kind)), ["disputed"]);
});

test("OBS-213: a billed row whose entry now counts toward an archived project says so, instead of gone", () => {
    const OLD = "Archive/Work/Old/Old.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 6000, project: OTHER, task: "Call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/1008-DUN.md`, props: { status: "paid", project: "[[Dune Books]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const m = tr.build([day("2026-09-02", "- [x] Call [[Old|⭕]]\n\t- 1:00pm - 2:00pm")], idx);
    assert.deepEqual(plain(billing.changes(inv, m, tr, idx, billing.ledger([inv])).changes.map((c) => [c.kind, c.entry?.project])), [["project", OLD]]);
});

test("OBS-215: an archived invoice's row takes nothing on another day for its entry, archived or live, the same as a live invoice's row", () => {
    const KELP = "Archive/Work/Kelp/Kelp.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: KELP, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 5000, project: KELP, task: "Weekly call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/0700-KLP.md`, props: { status: "paid", project: "[[Kelp]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const ledger = billing.ledger([inv]);
    for (const line of ["- [x] Weekly call [[Dune Books|⭕]]", "- [x] Weekly call [[Kelp|⭕]]"]) {
        const m = tr.build([day("2026-09-04", `${line}\n\t- 1:00pm - 2:00pm`)], idx);
        assert.deepEqual(plain(billing.changes(inv, m, tr, idx, ledger).changes.map((c) => c.kind)), ["gone"], line);
    }
    // Dune Books's 9/4 call is billed, and Kelp's gone row is under Dune Books's Fix first
    const live = tr.build([day("2026-09-04", "- [x] Weekly call [[Dune Books|⭕]]\n\t- 1:00pm - 2:00pm")], idx);
    const sel = billing.select(live, tr, idx, { project: OTHER, through: "2026-09-30", ledger });
    assert.deepEqual(picked(sel), [["2026-09-04", "1:00pm", "Dune Books"]]);
    assert.deepEqual(plain(sel.changed.map((c) => [c.invoice.name, c.change.kind])), [["0700-KLP", "gone"]]);
});

test("OBS-215: an archived invoice's row whose day and times are now on a live project's line says so, instead of gone, and that entry is held back", () => {
    const KELP = "Archive/Work/Kelp/Kelp.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: KELP, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const rows = [{ date: "2026-09-02", start: 780, end: 840, minutes: 60, billed: 60, cents: 5000, project: KELP, task: "Call", note: "" }];
    const inv = billing.readInvoice({ path: `${INV}/0700-KLP.md`, props: { status: "paid", project: "[[Kelp]]" }, text: billing.billedLines(rows, tr, (p) => p.replace(/\.md$/, "")).join("\n") }, tr, idx);
    const ledger = billing.ledger([inv]);
    const kinds = (text) => plain(billing.changes(inv, tr.build([day("2026-09-02", text)], idx), tr, idx, ledger).changes.map((c) => [c.kind, c.entry?.project, tr.formatTime(c.entry?.end ?? 0)]));
    assert.deepEqual(kinds("- [x] Call [[Dune Books|⭕]]\n\t- 1:00pm - 2:00pm"), [["project", OTHER, "2:00pm"]], "now on Dune Books");
    assert.deepEqual(kinds("- [x] Call [[Dune Books|⭕]]\n\t- 1:00pm - 2:45pm"), [["times", OTHER, "2:45pm"]], "now 1:00pm - 2:45pm");
    // Its own archived line at the same times comes first, before a live one
    assert.deepEqual(kinds("- [x] Call [[Kelp|⭕]]\n\t- 1:00pm - 2:00pm"), []);
    const m = tr.build([day("2026-09-02", "- [x] Call [[Dune Books|⭕]]\n\t- 1:00pm - 2:00pm")], idx);
    const sel = billing.select(m, tr, idx, { project: OTHER, through: "2026-09-30", ledger });
    assert.deepEqual(plain([picked(sel), sel.heldBack.map((h) => [h.why, h.invoice.name])]), [[], [["changed", "0700-KLP"]]]);
    assert.deepEqual(plain(sel.changed), [], "only a gone row from another project's invoice is listed");
});

test("OBS-359: an archived project's invoice whose Billed entries can't be read isn't listed, since it's never invoiced; a live project's still is", () => {
    const OLD = "Archive/Work/Old/Old.md";
    const idx = tr.makeIndex([...NOTES_INDEX, { path: OLD, tags: ["project"], props: { rate: 50, rate_type: "hourly" } }]);
    const invoices = (project, path) => [
        // Made before invoices kept a table
        { path: `${INV}/0700-OLD.md`, props: { status: "paid", parent: `[[${project}]]` }, text: "---\n---\n# Invoice No. 0700-OLD" },
        // Rows that don't add up to its total
        { path: `${INV}/0701-OLD.md`, props: { status: "paid", parent: `[[${project}]]`, total: 80 },
            text: billing.billedLines([{ date: "2026-08-03", start: 780, end: 840, minutes: 60, billed: 60, cents: 5000, project: path, task: "Call", note: "" }], tr, name).join("\n") },
    ];
    const listed = (project, path) => {
        const m = tr.attachBilling(tr.build([], idx), invoices(project, path), idx, billing);
        assert.deepEqual(plain(m.billing.invoices.map((i) => [i.project, !!i.problem])), [[path, true], [path, true]], "both read as broken, on the project");
        assert.equal(m.billing.ledger.byKey.size, 1, "the row that reads still counts as billed");
        return { note: plain(m.projectProblems.filter((p) => p.invoice).map((p) => [p.invoice.name, p.problem ? "unreadable" : p.change?.kind])), sheet: plain(tr.sheetProblems(m, new Set([path]), [], (p) => p)) };
    };
    // Archived: on neither its note nor its timesheet, but 0701-OLD's row that reads, whose entry is gone,
    // is listed as any invoice's, as the error log lists it (review round 1)
    const archived = listed("Old", OLD);
    assert.deepEqual(archived.note, [["0701-OLD", "gone"]]);
    assert.equal(archived.sheet.length, 1);
    assert.match(archived.sheet[0], /^- \[\[0701-OLD\]\] .*was billed, but now it's missing/);
    const live = listed("Dune Books", OTHER);
    assert.deepEqual(live.note, [["0700-OLD", "unreadable"], ["0701-OLD", "unreadable"]], "live: on its note, as before");
    assert.deepEqual(plain(live.sheet.map((l) => l.match(/^- \[\[(.+?)\]\] .*so this project can't be invoiced until it's fixed$/)?.[1])), ["0700-OLD", "0701-OLD"], "and its timesheet");
});

test("OBS-215: Fix first lists every invoice's gone rows, whatever project is invoiced, and no other project's other changes", () => {
    const rows = billing.snapshot(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: emptyLedger() }).entries, model, tr);
    const ledger = billing.ledger([read(invoiceNote("1001-HBR", "sent", rows))]);
    // Harbor Web's 9/2 Build pages line deleted; its 9/1 entry now 🆓
    const m = tr.build([{ ...NOTES[0], text: NOTES[0].text.replace("1:00pm - 2:30pm: first pass", "1:00pm - 2:30pm: 🆓 first pass") },
        { ...NOTES[1], text: NOTES[1].text.replace("- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am\n", "- [x] Build pages [[Harbor Web|⭕]]\n") }], index);
    const kinds = (project) => plain(billing.select(m, tr, index, { project, through: "2026-09-30", ledger }).changed.map((c) => c.change.kind).sort());
    assert.deepEqual(kinds(WEB), ["free", "gone"]);
    assert.deepEqual(kinds(OTHER), ["gone"], "Dune Books sees the gone row, not the 🆓 one");
});
test("final review: an invoice that lost its tag, or whose frontmatter doesn't read, stays billed and blocks invoicing", () => {
    const note = invoiceNote("1001-HBR", "sent", ROWS().slice(0, 1));
    for (const [flags, why] of [[{ tagged: false }, /isn't tagged `invoice` any more/], [{ error: "bad yaml" }, /frontmatter that doesn't read/]]) {
        const inv = billing.readInvoice({ ...note, ...flags }, tr, index);
        assert.match(inv.problem, why);
        const l = billing.ledger([inv]);
        assert.equal(l.byKey.size, 1, "its rows still count as billed");
        assert.equal(billing.select(model, tr, index, { project: WEB, through: "2026-09-02", ledger: l }).bad.length, 1);
    }
});

test("final review: a project link to a note that isn't a project falls back to the invoice's folder", () => {
    const idx = tr.makeIndex([...NOTES_INDEX, { path: "Reference/Notes/Harbor Web ideas.md", tags: [], props: {} }]);
    const inv = billing.readInvoice({ ...invoiceNote("1001-HBR", "sent", ROWS()), props: { status: "sent", project: "[[Harbor Web ideas]]" } }, tr, idx);
    assert.equal(inv.project, WEB);
});
