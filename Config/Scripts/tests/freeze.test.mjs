// A table's own settings, which Better Markdown Tables keeps in hidden comments before its first column's
// name, such as a freeze (OBS-238): the report, the timesheets and a rebuilt invoice draft keep them through
// every rewrite, as written and unread, and write none of their own (OBS-413). Every project, entry and
// amount here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { obsidianPadded, segments, tablesIn as spans } from "./tables.mjs";
import { classScript } from "../../../plugin/classShape.mjs";
import { withDates } from "./standInVault.mjs";

const load = (file, name) => vm.runInContext(classScript(`${file}`) + `\n;${name}`, vm.createContext({ plainday: withDates({}) }));
const TimeReport = load("timeReport.js", "TimeReport");
const tr = new TimeReport();
const billing = new (load("billing.js", "Billing"))();
const inv = new (load("invoice.js", "Invoice"))();
const plain = (x) => JSON.parse(JSON.stringify(x));

const DAYS = "Reference/Planner/days";
const WEB = "Projects/Work/Harbor Web/Harbor Web.md";                     // hourly $80
const PHOTO = "Projects/Work/Harbor Web/Harbor Photos/Harbor Photos.md";   // its sub-project, hourly $100
const CLIENT = "Reference/Entities/Harbor Co.md";
const index = tr.makeIndex([
    { path: WEB, tags: ["project"], props: { rate: 80, rate_type: "hourly", include_subprojects: true, client: "[[Harbor Co]]" } },
    { path: PHOTO, tags: ["project"], props: { rate: 100, rate_type: "hourly" } },
    { path: CLIENT, tags: [], props: { client_code: "hbr" } },
]);
const day = (date, text) => ({ date, path: `${DAYS}/${date}.md`, text });
const NOTES = [
    day("2026-09-01", "- [x] Site map [[Harbor Web|⭕]]\n\t- 1:00pm - 2:30pm: first pass\n- [x] Fix a typo [[Harbor Web|⭕]] 🆓\n\t- 3:00pm - 3:20pm"),
    day("2026-09-02", "- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am"),
];
const modelOf = (notes) => tr.build(notes, index);
const MORE = [...NOTES, day("2026-09-03", "- [x] Polish [[Harbor Web|⭕]]\n\t- 10:00am - 11:00am")];
const SHOOT = [...NOTES, day("2026-09-03", "- [x] Shoot [[Harbor Photos|⭕]]\n\t- 1:00pm - 2:00pm")];

// A report run's write of `block` into `content`, as writeBlock plans it
function write(content, block, opts = {}) {
    const edits = tr.blockEdits(content, block, { onlyIfChanged: true, ...opts });
    assert.ok(!edits.error, edits.error);
    return edits.reduce((c, e) => c.slice(0, e.start) + e.text + c.slice(e.end), content);
}
const sheet = (model) => tr.render(model, { kind: "timesheet", path: WEB }, "s");
const project = (notes) => tr.render(modelOf(notes), { kind: "project", path: WEB }, "s");
const SHEET = { heading: false };

// The header rows of `text`'s tables, by the heading above each (as tablesIn keys it)
function headers(text) {
    const lines = text.split("\n");
    return plain(tr.tablesIn(lines)).map(({ at, heading }) => [heading, lines[at]]);
}
// The first header cell under the heading that includes `match`, its padding off
function first(text, match) {
    const [, row] = headers(text).find(([h]) => h.includes(match)) ?? [];
    assert.ok(row, `no table under a heading with ${match}`);
    return segments(row)[0].trim();
}
// Whether each table of `text` is padded as Obsidian's table editor pads it
function assertPadded(text) {
    const lines = text.split("\n");
    for (const t of spans(lines)) assert.deepEqual(lines.slice(t.from, t.to + 1), obsidianPadded(lines.slice(t.from, t.to + 1)));
}

// `text` with `comments` before the first column's name in the table under `match`, where Better Markdown
// Tables writes a table's settings, unpadded: the report pads the table when it rewrites it
function start(text, match, comments) {
    const lines = text.split("\n");
    const t = tr.tablesIn(lines).find((x) => x.heading.includes(match));
    lines[t.at] = lines[t.at].replace(/^\|\s*/, () => `| ${comments} `);
    return lines.join("\n");
}
const FROZEN = "<!-- table: freeze 2 rows, 1 column -->", OLD = "%%freeze 2 1%%";
// Kept as written, whatever they say
const KEPT = [FROZEN, OLD, "<!-- table: freeze none -->", "%%freeze 0 0%%", "<!-- table: freeze 2 rows; width full -->", "<!--TABLE:freeze   1 ROW-->", "%% freeze 2  1 %%",
    "%%note%%", "<!-- mine -->", `${FROZEN} ${OLD}`, `${OLD}  <!-- x --><!-- y -->`, "<!-- table: a \\| b \\-\\- c $& $1 -->"];

// ------------------------------------------------------------------ defusing

test("defuse: whatever the text, nothing it leaves can open a comment that hides the block's end, and twice is once", () => {
    const parts = ["%", "%%", "<", "!--", "-->", "<%", "%%custom%%", "%%freeze 1 2%%", FROZEN, "x", " ", "`"];
    let seed = 11;
    const pick = () => parts[(seed = (seed * 1103515245 + 12345) % 2147483648) % parts.length];
    for (let n = 0; n < 2000; n++) {
        const s = Array.from({ length: 1 + (n % 9) }, pick).join("");
        const d = tr.defuse(s);
        assert.equal(tr.defuse(d), d, JSON.stringify(s));
        assert.ok(!d.includes("%%") && !d.includes("<%") && !d.includes("<!--") && !d.includes("-->"), JSON.stringify(s));
        const read = tr.scan([d, TimeReport.END]);
        assert.deepEqual(plain(read.unclosed), [], JSON.stringify(s));
        assert.deepEqual(plain(read.ends), [1], JSON.stringify(s));
    }
});

// ------------------------------------------------------------------ the writer

test("table: the comments go at the start of the first cell as they are, and its column is padded for them as Obsidian pads it", () => {
    const lines = [...tr.table(["", "Date", "Hours"], ["center", null, "right"], [["✅", "**9/1**", "1.50"], ["⚠️", "", "0.25"]], { comments: "%%freeze 1 2%%" })];
    assert.deepEqual(lines, [
        "| %%freeze 1 2%% | Date    | Hours |",
        "| :------------: | ------- | ----: |",
        "|       ✅        | **9/1** |  1.50 |",
        "|       ⚠️       |         |  0.25 |",
    ]);
    const named = [...tr.table(["Project", "Total"], [null, "right"], [["[[Harbor Web]]", "2.00"]], { comments: FROZEN })];
    assert.equal(named[0], `| ${FROZEN} Project | Total |`);
    for (const t of [lines, named]) assert.deepEqual(t, obsidianPadded(t));
});

// ------------------------------------------------------------------ what's kept

test("headerComments: the hidden comments before the first column's name, as written", () => {
    for (const c of KEPT) {
        assert.equal(tr.headerComments(`| ${c} Project | Total |`), c);
        assert.equal(tr.headerComments(`|${c}| Total |`), c, "with no name after them, as on a timesheet");
        assert.equal(tr.headerComments(`| ${c} Project <!-- column: width 100 --> | Total |`), c, "the column's own aren't");
    }
});

test("headerComments: not one after the name, in a later cell, in code, or left open", () => {
    for (const row of ["| Project | Total |", `| Project ${FROZEN} | Total |`, `| Project | ${FROZEN} Total |`, `| \`${FROZEN}\` Project | Total |`, "| <!-- table: freeze 1 row Project | Total --> |", "| %%freeze 2 1 Project | Total |"]) {
        assert.equal(tr.headerComments(row), "", row);
    }
});

test("headerComments: not one that could run as Templater, or hide the block's end", () => {
    for (const c of ["<!-- <% x %> -->", "%%<% x %>%%", `${FROZEN} <!-- <% x %> -->`, "<!-- a %% b -->", "%% <!-- %%", "%% --> %%"]) {
        assert.equal(tr.headerComments(`| ${c} Project | Total |`), "", c);
    }
});

test("withComments leaves a table alone when a row has more cells than its columns, rather than stop", () => {
    const lines = ["## Billable hours", "", "| Line item | Qty |", "| --- | --: |", "| 9/1 — Fix a \\\\| b | 1.00 | 2.00 |"];
    assert.deepEqual([...tr.withComments(lines, new Map([["## Billable hours", [FROZEN]]]))], lines);
});

// ------------------------------------------------------------------ a report run

test("a new timesheet carries no comment, and keeping none changes nothing", () => {
    const block = sheet(modelOf(NOTES));
    assert.equal(tr.keepComments(block, ""), block);
    const note = write("", block, SHEET);
    assert.equal(first(note, "Billable"), "");
    assert.equal(tr.keepComments(block, note), block);
    assert.deepEqual(plain(tr.blockEdits(note, block, SHEET)), [], "the next run changes nothing");
});

test("a table's comments stay through every rewrite, as written, and a run with nothing new writes nothing", () => {
    const fresh = write("", sheet(modelOf(NOTES)), SHEET);
    for (const c of KEPT) {
        let note = write(start(fresh, "Billable", c), sheet(modelOf(NOTES)), SHEET);
        for (const notes of [NOTES, MORE]) {
            note = write(note, sheet(modelOf(notes)), SHEET);
            assert.equal(first(note, "Billable"), c);
            assertPadded(note);
            assert.deepEqual(plain(tr.blockEdits(note, sheet(modelOf(notes)), SHEET)), [], c);
            // The block reads as it did: one block, nothing unclosed
            const read = tr.scan(note.split("\n"));
            assert.deepEqual(plain(read.unclosed), []);
            assert.equal(read.blocks.length, 1);
        }
        assert.ok(note.includes("Thu 9/3") && note.includes("Billable time: 3.50 hrs"), "the timesheet took the new entry, and its heading's total changed");
        // Deleting them gives the table back to Better Markdown Tables' default
        assert.equal(write(note.replace(`${c} `, () => ""), sheet(modelOf(NOTES)), SHEET), fresh);
    }
});

test("a timesheet with Windows line endings keeps its table's comments too", () => {
    const note = start(write("", sheet(modelOf(NOTES)), SHEET), "Billable", FROZEN).replace(/\n/g, "\r\n");
    assert.equal(first(write(note, sheet(modelOf(MORE)), SHEET).replace(/\r/g, ""), "Billable"), FROZEN);
});

test("a timesheet's table keeps its comments when its summary line gains or loses a kind of time (OBS-242)", () => {
    const billableOnly = [day("2026-09-02", "- [x] Build pages [[Harbor Web|⭕]]\n\t- 9:00am - 9:50am")];
    let note = write("", sheet(modelOf(billableOnly)), SHEET);
    assert.ok(note.includes("### Billable time: 1.00 hrs\n"), note);
    note = write(start(note, "Billable", FROZEN), sheet(modelOf(NOTES)), SHEET);
    assert.ok(note.includes("### Billable time: 2.50 hrs · 🆓 time: 0.50 hrs"), note);
    assert.equal(first(note, "Billable"), FROZEN, "its first 🆓 entry doesn't make it a new table");
});

test("tables match by heading, so one that appears doesn't take another's comments, and a column's settings go", () => {
    let note = write("## Time Report\n", project(NOTES));
    assert.deepEqual(headers(note).map(([h]) => h), ["### By Week"]);
    note = start(note, "By Week", FROZEN).replace(/ Week /, " Week <!-- column: width 100 --> ");
    assert.equal(first(note, "By Week"), `${FROZEN} Week <!-- column: width 100 -->`);
    // Time logged to a sub-project brings By Project in, above By Week
    note = write(note, project(SHOOT));
    assert.deepEqual(headers(note).map(([h]) => h), ["### By Project", "### By Week"]);
    assert.equal(first(note, "By Project"), "Project");
    assert.equal(first(note, "By Week"), `${FROZEN} Week`);
    assertPadded(note);
});

test("a table of yours outside the block is never read or touched", () => {
    const outside = `| ${FROZEN} Mine | B |\n| --- | --- |\n| 1 | 2 |\n\n`;
    const note = write(outside + write("", sheet(modelOf(NOTES)), SHEET), sheet(modelOf(MORE)), SHEET);
    assert.ok(note.startsWith(outside));
    assert.equal(first(note.slice(outside.length), "Billable"), "");
});

// ------------------------------------------------------------------ invoices

const DATA = (more = {}) => ({
    id: "2026090312000000", name: "1001-HBR", status: "draft",
    parent: "[[Harbor Web|Harbor Web]]", clientLink: "Harbor Co", billToLink: "Harbor Co",
    invoiceDate: "2026-09-03", periodStart: "2026-09-01", periodEnd: "2026-09-02",
    from: { name: "Juniper Hale", address: ["418 Larkspur Lane"] }, billTo: { name: "Harbor Co", address: ["1 Dock Street"] },
    projectCode: "", requestedBy: "", terms: "Net 30", paymentNote: "Please pay within 30 days.",
    billed: billing.snapshot(modelOf(NOTES).entries.filter((e) => e.billable), modelOf(NOTES), tr), linkText: (p) => tr.basename(p), ...more,
});
// What rebuild() hands body(): the comments the draft's tables start with now
const commentsOf = (text) => tr.commentsIn(inv.split(text).body.split(/\r?\n/));

test("a new invoice's two tables carry no comment", () => {
    const text = inv.noteText(DATA(), tr, billing);
    assert.equal(first(text, "Billable hours"), "Line item");
    assert.equal(first(text, "Billed entries"), "Date");
    assertPadded(text);
});

test("Rebuild keeps the comments on both of an invoice's tables, and Billing still reads its Billed entries", () => {
    const plainText = inv.noteText(DATA(), tr, billing);
    for (const c of KEPT) {
        const before = start(start(plainText, "Billable hours", OLD), "Billed entries", c);
        const rebuilt = inv.noteText(DATA({ tableComments: commentsOf(before) }), tr, billing);
        assert.equal(first(rebuilt, "Billable hours"), `${OLD} Line item`);
        assert.equal(first(rebuilt, "Billed entries"), `${c} Date`);
        assertPadded(rebuilt);
        for (const text of [before, rebuilt]) {
            const read = billing.readBilled(text, tr);
            assert.equal(read.head, true, "the header still reads as Billed entries' columns");
            assert.deepEqual(plain(read.bad), []);
            assert.deepEqual(plain(read.rows), plain(billing.readBilled(plainText, tr).rows));
            assert.ok(read.rows.length > 0);
        }
        // The descriptions Rebuild keeps read from the line items' body rows, which carry no comments
        assert.deepEqual([...inv.descriptions(before, billing)], [...inv.descriptions(plainText, billing)]);
    }
});

test("Billing reads a Billed entries header with a hidden comment in any cell", () => {
    const text = inv.noteText(DATA(), tr, billing);
    const head = text.split("\n").find((l) => /^\| Date +\| Time/.test(l));
    for (const edited of [
        text.replace(head, head.replace("| Date ", `| ${FROZEN} Date <!-- column: width 100 --> `)),
        text.replace(head, head.replace(/ \|$/, " %%freeze 1 1%% |")),
        text.replace(head, head.replace("| Task ", "| Task <!-- column: select A, B --> ")),
        text.replace(head, head.replace("| Task ", "| %%my note%% Task ")),
    ]) {
        assert.notEqual(edited, text);
        const read = billing.readBilled(edited, tr);
        assert.equal(read.head, true, edited.split("\n").find((l) => l.includes("| Notes")));
        assert.deepEqual(plain(read.bad), []);
        assert.deepEqual(plain(read.rows), plain(billing.readBilled(text, tr).rows));
    }
});

test("Billing reads the old Billed entries callout with hidden comments in its header", () => {
    const callout = (date) => ["> [!pm-billed]- Billed entries", `> | ${date} | Start | End | Minutes | Hours | Rate | Project | Task | Note |`, "> | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "> | [[2026-09-01\\|Tue 9/1]] | 1:00pm | 2:30pm | 90 | 1.50 | 80.00 | [[Harbor Web]] | Site map | first pass |"];
    const read = (date) => plain(billing.readCallout(callout(date), tr));
    assert.equal(read("Date").rows.length, 1);
    assert.deepEqual(read(`${FROZEN} Date <!-- column: width 100 -->`), read("Date"));
});

test("only an invoice's own two tables are rewritten: a table in the payment note is left as written, odd rows and all", () => {
    const paymentNote = "Pay to:\n\n| Bank | Account |\n| --- | --- |\n| Example Bank | 000-111 | (checking) |";
    const text = inv.noteText(DATA({ paymentNote }), tr, billing);
    assert.ok(text.includes(paymentNote.split("\n\n")[1]));
    // Rebuilt, the line items still match their own old table, not the payment note's
    const rebuilt = inv.noteText(DATA({ paymentNote, tableComments: commentsOf(start(text, "Billable hours", FROZEN)) }), tr, billing);
    assert.equal(first(rebuilt, "Billable hours"), `${FROZEN} Line item`);
    assert.ok(rebuilt.includes(paymentNote.split("\n\n")[1]));
});

test("a billed task quoting a comment isn't a wording change, however it was escaped when its invoice was made", () => {
    // From OBS-238 to OBS-413 defuse left `%%custom%%` whole; before and since, zero-width spaces go in
    const task = "Document the `%%custom%%` label";
    for (const before of [task, "Document the `%​%custom%​%` label"]) {
        assert.ok(billing.readsAs(tr, task, before));
        assert.ok(!billing.readsAs(tr, "Document the label", before), "a real change in wording still counts");
    }
});

// ------------------------------------------------------------------ writing to an open note

// A note open in an editor, as the scripts use one, with Better Markdown Tables' edit guard: while a cell is
// selected, the note's selection covers its whole table, and any change touching that selection is dropped,
// whatever sent it (the plugin's decide.ts, stopsEdit). `guard: "all"` drops every change, for another
// plugin that refuses for reasons of its own. Offsets map the way CodeMirror maps a selection.
function openEditor(text, { selection = [0, 0], guard = "cell" } = {}) {
    let value = text, [anchor, head] = selection;
    const posOf = (o) => { const lines = value.slice(0, o).split("\n"); return { line: lines.length - 1, ch: lines.at(-1).length }; };
    const offOf = ({ line, ch }) => value.split("\n").slice(0, line).reduce((n, l) => n + l.length + 1, 0) + ch;
    const editor = {
        moved: 0,
        getValue: () => value,
        posToOffset: offOf, offsetToPos: posOf,
        listSelections: () => [{ anchor: posOf(anchor), head: posOf(head) }],
        getCursor: (which = "head") => posOf(which === "anchor" ? anchor : head),
        setCursor(pos) { anchor = head = offOf(pos); editor.moved++; },
        replaceRange(t, from, to = from) {
            const s = offOf(from), e = offOf(to), lo = Math.min(anchor, head), hi = Math.max(anchor, head);
            if (guard === "all" || (guard === "cell" && lo !== hi && s <= hi && e >= lo)) return;
            value = value.slice(0, s) + t + value.slice(e);
            const map = (o) => (o <= s ? o : o >= e ? o + t.length - (e - s) : s + t.length);
            [anchor, head] = [map(anchor), map(head)];
        },
        get selection() { return [anchor, head]; },
    };
    return editor;
}
// The span of the table under the heading that includes `match`, as Better Markdown Tables selects it: [from, to]
function tableSpan(text, match) {
    const lines = text.split("\n");
    const t = tr.tablesIn(lines).find((x) => x.heading.includes(match));
    const from = lines.slice(0, t.at).reduce((n, l) => n + l.length + 1, 0);
    return [from, from + lines.slice(t.at, t.end + 1).join("\n").length];
}
// TimeReport and Invoice in a sandbox whose workspace has `editor` open on `file`; notices are kept
function withOpenNote(file, editor) {
    const notices = [];
    const context = vm.createContext({
        plainday: withDates({}), app: { workspace: { getLeavesOfType: () => [{ view: { file, editor } }] } },
        Notice: class { constructor(message) { notices.push(message); } },
    });
    const make = (file, name) => new (vm.runInContext(classScript(`${file}`) + `\n;${name}`, context))();
    return { tr: make("timeReport.js", "TimeReport"), inv: make("invoice.js", "Invoice"), notices };
}

test("Unfreeze leaves a cell selected: the report names the open timesheet instead of counting it, and moves nothing", async () => {
    const block = sheet(modelOf(NOTES));
    // Unfreeze table on Billable time, with that plugin's default on, and the cell stays selected
    const unfrozen = start(write("", block, SHEET), "Billable", "<!-- table: freeze none -->");
    const selection = tableSpan(unfrozen, "Billable");
    const editor = openEditor(unfrozen, { selection });
    const file = { path: "sheet.md" };
    const { tr: open } = withOpenNote(file, editor);
    const r = await open.writeBlock(file, block, { onlyIfChanged: true, heading: false });
    assert.equal(r.heldBack, true);
    assert.ok(r.error);
    assert.equal(editor.getValue(), unfrozen, "the plugin kept the change out");
    assert.equal(editor.moved, 0);
    assert.deepEqual(editor.selection, selection, "the selected cell is left as it was");
    // Click outside the table, run again: the change goes in
    editor.setCursor(editor.offsetToPos(0));
    const again = await open.writeBlock(file, block, { onlyIfChanged: true, heading: false });
    assert.equal(again.wrote, true);
    assert.equal(first(editor.getValue(), "Billable"), "<!-- table: freeze none -->");
});

test("a caret, or a selection outside what the report rewrites, stays where it is", async () => {
    const block = sheet(modelOf(NOTES));
    const note = `My own line above\n\n${start(write("", block, SHEET), "Billable", FROZEN)}`;
    const file = { path: "sheet.md" };
    for (const selection of [[3, 3], [0, 6]]) {
        const editor = openEditor(note, { selection });
        const { tr: open } = withOpenNote(file, editor);
        const r = await open.writeBlock(file, block, { onlyIfChanged: true, heading: false });
        assert.equal(r.wrote, true, String(selection));
        assert.equal(editor.moved, 0, String(selection));
        assert.deepEqual(editor.selection, selection, String(selection));
    }
});

test("an open note that refuses the change is named, not counted as written", async () => {
    const block = sheet(modelOf(NOTES));
    const note = start(write("", block, SHEET), "Billable", FROZEN);
    const editor = openEditor(note, { guard: "all" });
    const file = { path: "sheet.md" };
    const { tr: open } = withOpenNote(file, editor);
    const r = await open.writeBlock(file, block, { onlyIfChanged: true, heading: false });
    assert.equal(r.heldBack, true);
    assert.ok(r.error);
    assert.equal(editor.getValue(), note);
    // Nothing to write is still nothing, refused or not
    const done = openEditor(write("", block, SHEET), { guard: "all" });
    const { tr: open2 } = withOpenNote(file, done);
    assert.deepEqual(plain(await open2.writeBlock(file, block, { onlyIfChanged: true, heading: false })), { wrote: false, inserted: false });
});

test("Invoice's write to an open invoice: around a selected cell it goes in; into that table it's named, not lost", async () => {
    const before = "---\ninvoice_status: draft\n---\n\n## Billed entries\n\n| Date | Hours |\n| ---- | ----: |\n| 9/1  |  1.50 |\n";
    const file = { path: "1001-HBR.md" };
    const table = [before.indexOf("| Date"), before.length - 1];
    // Its status, outside the selected table
    const sent = before.replace("draft", "sent");
    const a = withOpenNote(file, openEditor(before, { selection: table }));
    assert.equal(await a.inv.write(file, before, sent, a.tr), true);
    // A change to the selected table: the plugin keeps it out, and Invoice says so
    const editor = openEditor(before, { selection: table });
    const b = withOpenNote(file, editor);
    assert.equal(await b.inv.write(file, before, before.replace("1.50", "2.00"), b.tr), false);
    assert.equal(editor.getValue(), before);
    assert.deepEqual(editor.selection, table);
    assert.match(b.notices.join("\n"), /didn't take the change/);
});
