// Tests for Plainday reading only its own folders (OBS-344): the notes it walks (TaskIds.ownNotes), a project,
// invoice or timesheet outside them that stops counting, the Problem a ⭕ linking such a project gets, a renamed
// folder's setting that follows it, and the invoices that move, after asking, when the invoice folder changes.
// Every note, name and folder is invented.
//
// Run from the repository root: node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { classScript } from "../../../plugin/classShape.mjs";
import { standIn, PLANNER } from "./standInVault.mjs";

const plain = (x) => JSON.parse(JSON.stringify(x));
const day = (d) => `${PLANNER}/days/${d}.md`;
const PROJECT = "---\ntags: [project]\n---\n";
const GARDEN = "Projects/Volunteer/Garden Club/Garden Club.md";
const MOVED = "Elsewhere/Garden Club/Garden Club.md";
const INVOICE = (n) => `---\ntags: [invoice]\nnumber: ${n}\ninvoice_status: sent\nparent: "[[Garden Club]]"\n---\n`;

test("ownNotes: the notes in Projects, the Inbox, Archive and the invoice folder, and the periodic notes where their dates put them; nothing anywhere else", () => {
    const inside = [GARDEN, "Inbox/Lamp.md", "Archive/Old/Old.md", "Reference/Invoices/2026/1001-GAR.md",
        day("2026-09-16"), `${PLANNER}/weeks/2026w38.md`, `${PLANNER}/months/2026-09.md`, `${PLANNER}/years/2026.md`];
    const outside = [MOVED, "Reference/People/Someone.md", `${PLANNER}/days/About days.md`, `${PLANNER}/2026-09-17.md`, "2026-09-18.md", "Config/Gear list.md"];
    const v = standIn({ notes: Object.fromEntries([...inside, ...outside].map((p) => [p, ""])) });
    assert.deepEqual(plain(v.plainday.TaskIds.ownNotes().map((f) => f.path).sort()), [...inside].sort());
});

test("ownNotes: daily notes at the top of the vault in a folder per year are walked one folder deep, and only notes their dates put there count", () => {
    const v = standIn({ notes: Object.fromEntries(["2026/2026-09-16.md", "2026/Plans.md", "Elsewhere/2026-09-17.md", "Elsewhere/2026/2026-09-18.md", "2026-09-19.md", GARDEN].map((p) => [p, ""])) });
    v.plainday.Schedule.dailyOpts = () => ({ folder: "", dateFolders: "YYYY", format: "YYYY-MM-DD", template: "" });
    assert.deepEqual(plain(v.plainday.TaskIds.ownNotes().map((f) => f.path).sort()), ["2026/2026-09-16.md", GARDEN].sort());
});

test("a project outside Plainday's folders doesn't count: its line's time is Unassigned, its day lists why, and the error log links the project", async () => {
    const line = "- [x] Draft the newsletter [[Garden Club|⭕]]\n\t- 9:00am - 10:00am\n";
    const read = async (where) => {
        const v = standIn({ notes: { [where]: PROJECT, [day("2026-09-16")]: line } });
        const tr = v.plainday.TimeReport, index = tr.appIndex();
        const daily = await tr.readDailyNotes(v.plainday.Schedule);
        const model = tr.build(daily, index, {});
        tr.addTaskProblems(model, index, await tr.taskNotes(daily));
        return { model, outside: model.problems.filter((p) => p.rule === "outside") };
    };
    const before = await read(GARDEN);
    assert.deepEqual(plain(before.model.entries.map((e) => e.project)), [GARDEN]);
    assert.deepEqual(plain(before.outside), []);

    const after = await read(MOVED);
    assert.deepEqual(plain(after.model.entries.map((e) => e.project)), [null], "Unassigned");
    assert.deepEqual(plain(after.outside.map((p) => [p.date, p.line, p.message, p.about])), [[
        "2026-09-16", 1, "has a ⭕ linking Garden Club, which is outside Projects and Archive, so its time is Unassigned: move the project back into Projects", MOVED,
    ]]);
    const ErrorLog = vm.runInContext(`${classScript("errorLog.js")}\n;ErrorLog`, vm.createContext({}));
    const items = new ErrorLog().fromModel(after.model, (p) => `[[${p.split("/").pop().replace(/\.md$/, "")}]]`);
    assert.deepEqual(plain(items.map((i) => [i.kind, i.link])), [["Project outside Plainday's folders", "[[Garden Club]]"]], "moving the project back fixes every line");
});

test("an invoice or timesheet outside Plainday's folders isn't read", async () => {
    const sheet = "---\ntags: [timesheet]\nparent: \"[[Garden Club]]\"\n---\n";
    const v = standIn({ notes: {
        [GARDEN]: PROJECT, "Reference/Invoices/1001-GAR.md": INVOICE("1001-GAR"), "Elsewhere/1002-GAR.md": INVOICE("1002-GAR"),
        "Elsewhere/Garden Club timesheet.md": sheet,
    } });
    const tr = v.plainday.TimeReport;
    assert.deepEqual(plain((await tr.readInvoices(v.plainday.Billing)).map((i) => i.path)), ["Reference/Invoices/1001-GAR.md"]);
    assert.equal(tr.timesheetNotes(tr.appIndex()).size, 0);
});

test("a folder Plainday's settings name, renamed or moved, takes its setting with it, as does the error log note", async () => {
    const v = standIn({ notes: {} });
    const s = v.plainday.Settings;
    s.save = async () => {};
    s.get().folders.week = "[Reference/Planner/weeks]/gggg[w]ww";
    assert.deepEqual(plain(await s.followRename("Reference/Billing", "Reference/Invoices")), ["invoices"]);
    assert.equal(s.get().invoices.folder, "Reference/Billing");
    assert.deepEqual(plain(await s.followRename("Ref", "Reference")), ["week", "invoices"], "a folder holding one");
    assert.deepEqual([s.get().folders.week, s.get().invoices.folder], ["[Ref/Planner/weeks]/gggg[w]ww", "Ref/Billing"]);
    assert.deepEqual(plain(await s.followRename("Work", "Projects")), ["projects"]);
    assert.equal(s.folders().projects, "Work");
    assert.deepEqual(plain(await s.followRename("Logs/Plainday error log.md", "Plainday error log.md")), ["errorLog"], "the error log note, set or not");
    assert.equal(s.errorLogPath(), "Logs/Plainday error log.md");
    assert.deepEqual(plain(await s.followRename("Work/Sub 2", "Work/Sub")), [], "a folder inside one changes nothing");
    assert.deepEqual(plain(await s.followRename("Inboxes", "Inbox/Lamp.md")), [], "nor a note in one");
});

test("changing the invoice folder moves its invoices, after asking: Move saves the folder and takes each into it, keeping its folders; one whose place is taken stays; Cancel keeps the old folder", async () => {
    const notes = {
        [GARDEN]: PROJECT, "Reference/Invoices/1001-GAR.md": INVOICE("1001-GAR"), "Reference/Invoices/2026/1002-GAR.md": INVOICE("1002-GAR"),
        "Reference/Invoices/Notes.md": "Not an invoice.\n", "Business/Invoices/1001-GAR.md": "Taken.\n",
    };
    const v = standIn({ notes });
    const invoice = v.plainday.Invoice;
    const asked = [];
    let stored = 0;
    const store = async () => { stored++; return true; };
    invoice.choose = async (title, text, buttons) => { asked.push([title, ...text, buttons.map((b) => b[1])]); return "move"; };
    assert.equal(await invoice.changeFolder("Reference/Invoices", "Business/Invoices", store), 1);
    assert.deepEqual(plain(asked), [["Move your invoices?", "2 invoices will be moved from Reference/Invoices to Business/Invoices.", ["Cancel", "Move"]]]);
    assert.equal(stored, 1, "the folder saved");
    const paths = Object.keys(v.notes());
    assert.ok(paths.includes("Business/Invoices/2026/1002-GAR.md"), "moved, keeping its folder");
    assert.ok(paths.includes("Reference/Invoices/1001-GAR.md") && paths.includes("Reference/Invoices/Notes.md"), "a taken place stays, and a note that isn't an invoice isn't counted");
    assert.equal(v.notices.at(-1), "1001-GAR stayed in Reference/Invoices: Business/Invoices already has a note of that name, or the move failed. Move it yourself.");

    // Cancel, or Esc: nothing saved, nothing moved
    asked.length = 0;
    stored = 0;
    invoice.choose = async (title, text) => { asked.push(text[0]); return null; };
    assert.equal(await invoice.changeFolder("Reference/Invoices", "Business/Invoices", store), null);
    assert.deepEqual(plain(asked), ["1 invoice will be moved from Reference/Invoices to Business/Invoices."]);
    assert.equal(stored, 0);
    assert.ok(Object.keys(v.notes()).includes("Reference/Invoices/1001-GAR.md"));

    // A folder with no invoices, or none chosen before: nothing asked, the folder saved
    asked.length = 0;
    assert.equal(await invoice.changeFolder("Inbox", "Business/Invoices", store), 0);
    assert.equal(await invoice.changeFolder("", "Business/Invoices", store), 0);
    assert.deepEqual([asked.length, stored], [0, 2]);
});
