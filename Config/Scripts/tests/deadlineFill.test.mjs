// A line with no 🚩 takes its task note's `due` when Schedule moves the task or Add note links the note, and a note
// with no `due` takes the line's 🚩 (OBS-66): the test plan's steps on the demo's own notes, in its order, then the
// cases the demo doesn't hold, on the stand-in vault. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
// Every name, note and date here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { standIn, PLANNER } from "./standInVault.mjs";

const root = new URL("../../../", import.meta.url).pathname;
const read = (dir, out = {}) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) read(rel, out);
        else if (e.name.endsWith(".md")) out[rel] = fs.readFileSync(path.join(root, rel), "utf8");
    }
    return out;
};
const demo = () => ({ ...read("Projects"), ...read("Inbox"), ...read("Reference") });
const day = (d) => `${PLANNER}/days/${d}.md`;
const PINECREST = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const BROCHURE = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const CATALOG = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Kestrel Fall Catalog.md";
const SHOT = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Shot list for catalog.md";
const KESTREL = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const WIREFRAMES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md";
const CAR = "Projects/Household/Renew car registration.md";
const FLAG = /\[\[[^\]|]+\|🚩️? \d+\/\d+\]\]/g;
const flags = (line) => (line ?? "").match(FLAG) ?? [];

// The helpers every test here uses, on vault `v`
const on = (v) => {
    const at = (p, text) => v.lineOf(p, text);
    const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
    const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
    const add = (p, text) => {
        v.open(p, 0);
        const e = v.app.workspace.activeLeaf.view.editor, last = e.lineCount() - 1;
        e.replaceRange(`\n${text}`, { line: last, ch: e.getLine(last).length });
        v.open(p, at(p, text));
    };
    // A note's text changed by hand
    const edit = (p, change) => {
        v.open(p, 0);
        const e = v.app.workspace.activeLeaf.view.editor, last = e.lineCount() - 1;
        e.replaceRange(change(e.getValue()), { line: 0, ch: 0 }, { line: last, ch: e.getLine(last).length });
        v.open(p, 0);
    };
    const due = (p) => v.notes()[p].match(/^due:[ \t]*(.*)$/m)?.[1] ?? null;
    // The tasks the time report lists as having deadlines that differ, as it says each
    const deadlines = () => {
        v.tick();
        const tr = v.plainday.TimeReport, ids = v.plainday.TaskIds;
        const list = Object.entries(v.notes()).filter(([p]) => ids.inSystem(v.file(p))).map(([path, text]) => ({ path, kind: ids.kindOf(v.file(path)), text }));
        const model = { problems: [], projectProblems: [], entries: [], billing: null };
        tr.addTaskProblems(model, tr.appIndex(), list);
        return [...new Set(JSON.parse(JSON.stringify([...model.problems, ...model.projectProblems])).filter((p) => p.rule === "deadline").map((p) => (p.said ?? p.message).replace(/^.*belongs to/, "")))];
    };
    return { at, line, go, add, edit, due, deadlines };
};

for (const lag of [false, true]) {
    test(`OBS-66's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: demo(), today: "2026-09-20", lag });
        const { line, go, add, edit, due, deadlines } = on(v);
        const quiet = () => assert.deepEqual(v.notices.filter((n) => /deadline|due/i.test(n)), []);
        assert.deepEqual(deadlines(), [], "the demo starts with no task whose deadlines differ");

        // 1. Schedule on a line with no 🚩 whose note is due 9/22: the new line gets it, where Due date puts it, and
        // so do the task's other lines, past days and the project note's included
        assert.deepEqual(flags(line(day("2026-09-15"), "Brochure copy: revisions")), []);
        go(day("2026-09-15"), "Brochure copy: revisions");
        await v.schedule("2026-09-18");
        const D22 = "[[2026-09-22|🚩 9/22]]";
        assert.equal(line(day("2026-09-18"), "Brochure copy: revisions"), `- [/] Brochure copy: revisions [[Pinecrest Library Brochure|⭕]] ${D22} [[Write brochure copy|⋯]] ^hzt03c`);
        assert.deepEqual(flags(line(day("2026-09-15"), "Brochure copy: revisions")), [D22], "the line left on 9/15");
        assert.match(line(day("2026-09-15"), "Brochure copy: revisions"), /^- \[>\] Brochure copy: revisions \[\[Pinecrest Library Brochure\|⭕\]\] \[\[2026-09-22\|🚩 9\/22\]\] \[\[2026-09-18#\^hzt03c\|9\/18\]\] /);
        assert.deepEqual(flags(line(day("2026-09-11"), "Brochure copy: first draft")), [D22], "an earlier day");
        assert.deepEqual(flags(line(PINECREST, "Write brochure copy|⋯")), [D22], "the project note's line");
        assert.equal(due(BROCHURE), "2026-09-22", "the note's due is as it was");
        quiet();

        // 2. From a project note: the new line and the line left there
        go(CATALOG, "Shot list for catalog");
        await v.schedule("2026-09-16");
        const D23 = "[[2026-09-23|🚩 9/23]]";
        assert.deepEqual(flags(line(day("2026-09-16"), "Shot list for catalog")), [D23]);
        assert.match(line(day("2026-09-16"), "Shot list for catalog"), /^- \[ \] Shot list for catalog \[\[Kestrel Fall Catalog[^\]]*\|⭕\]\] \[\[2026-09-23\|🚩 9\/23\]\] /);
        assert.deepEqual(flags(line(CATALOG, "Shot list for catalog|⋯")), [D23]);
        quiet();

        // 3. Add note on a new line named for a note that exists: the line links it and gets its due
        add(day("2026-09-17"), "- [ ] Write brochure copy");
        await v.addTaskNote();
        assert.match(line(day("2026-09-17"), "- [ ] Write brochure copy"), /^- \[ \] Write brochure copy \[\[Pinecrest Library Brochure\|⭕\]\] \[\[2026-09-22\|🚩 9\/22\]\] \[\[Write brochure copy\|⋯\]\]/);
        quiet();
        assert.deepEqual(deadlines(), []);

        // 4. A line whose 🚩 names another day than its note's due keeps it, and gets no second
        edit(CAR, (t) => t.replace("due: 2026-09-30", "due: 2026-09-28"));
        go(day("2026-09-17"), "Renew car registration");
        await v.schedule("2026-09-18");
        assert.deepEqual(flags(line(day("2026-09-18"), "Renew car registration")), ["[[2026-09-30|🚩 9/30]]"]);
        assert.equal(due(CAR), "2026-09-28");
        quiet();
        assert.equal(deadlines().length, 1, "the report lists the task's deadlines as differing");

        // 5. A subtask sent from its task's note has a ↗ and no ⋯: that due is the task's, so it gets no 🚩
        go(CAR, "Renew online");
        await v.schedule("2026-09-19");
        assert.match(line(day("2026-09-19"), "Renew online"), /\|↗\]\]/);
        assert.deepEqual(flags(line(day("2026-09-19"), "Renew online")), []);
        assert.deepEqual(flags(line(CAR, "Renew online")), []);

        // 6. A note with an empty due takes the 🚩 of the line Add note links it from, and its other lines follow
        const bare = (t) => t.split("\n").map((l) => (l.includes("Shot list for catalog|⋯") ? l.replace(/ \[\[2026-09-23\|🚩 9\/23\]\]/, "") : l)).join("\n");
        edit(day("2026-09-16"), bare);
        edit(CATALOG, bare);
        edit(SHOT, (t) => t.replace("due: 2026-09-23", "due:"));
        assert.equal(due(SHOT), "");
        add(day("2026-09-18"), "- [ ] Shot list for catalog");
        await v.dueDate("2026-09-25");
        await v.addTaskNote();
        const D25 = "[[2026-09-25|🚩 9/25]]";
        assert.equal(due(SHOT), "2026-09-25");
        assert.deepEqual(flags(line(day("2026-09-18"), "Shot list for catalog")), [D25]);
        assert.deepEqual(flags(line(day("2026-09-16"), "Shot list for catalog")), [D25]);
        assert.deepEqual(flags(line(CATALOG, "Shot list for catalog|⋯")), [D25]);
        quiet();

        // 7. A line with another 🚩 than the note's due: neither changes, and the task's other lines keep theirs
        const before = [line(day("2026-09-14"), "Draft homepage wireframes"), line(day("2026-09-15"), "Draft homepage wireframes"), flags(line(KESTREL, "Draft homepage wireframes|⋯"))];
        add(day("2026-09-19"), "- [ ] Draft homepage wireframes");
        await v.dueDate("2026-09-25");
        await v.addTaskNote();
        assert.equal(due(WIREFRAMES), "2026-09-18");
        assert.deepEqual(flags(line(day("2026-09-19"), "Draft homepage wireframes")), [D25]);
        assert.deepEqual([line(day("2026-09-14"), "Draft homepage wireframes"), line(day("2026-09-15"), "Draft homepage wireframes"), flags(line(KESTREL, "Draft homepage wireframes|⋯"))], before);
        quiet();
        assert.equal(deadlines().length, 2, "the report lists this task too");
    });
}

// A small vault: a project, a task note in it due 10/2, and days
const HAWK = "Projects/Hawk Ledger/Hawk Ledger.md", NOTE = "Projects/Hawk Ledger/Order the toner.md";
const small = ({ due = "due: 2026-10-02", tags = "task", days = {}, extra = {} } = {}) => ({
    [HAWK]: "---\ntags: [project]\n---\n## To Do\n\n",
    [NOTE]: `---\ntags: [${tags}]\n${due}\n---\nBlack and cyan.\n`,
    ...Object.fromEntries(Object.entries(days).map(([d, text]) => [day(d), `${text}\n`])),
    ...extra,
});
const HOME = "[[Hawk Ledger|⭕]]", NOTE_LINK = "[[Order the toner|⋯]]", OWN = `${HOME} ${NOTE_LINK}`, D = "[[2026-10-02|🚩 10/2]]";

test("Schedule: a line moved whole from a day arrives with its note's due, after its ⭕ and ahead of its ⋯ (OBS-382)", async () => {
    const v = standIn({ notes: small({ days: { "2026-09-16": `- [ ] Order the toner ${OWN}` } }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.equal(line(day("2026-09-18"), "Order the toner").trimEnd(), `- [ ] Order the toner ${HOME} ${D} ${NOTE_LINK}`);
    assert.equal(v.lineOf(day("2026-09-16"), "Order the toner"), -1, "it moved whole");
    assert.deepEqual(v.notices.filter((n) => /deadline|due/i.test(n)), []);
});

test("Schedule: a line already sent, moved again from its day, and the [>] line in its note, both get the 🚩", async () => {
    const v = standIn({ notes: small({ days: { "2026-09-16": `- [ ] Order the toner ${OWN} ^k3x9m2` }, extra: { [HAWK]: `---\ntags: [project]\n---\n## To Do\n\n- [>] Order the toner [[2026-09-16#^k3x9m2|9/16]] [[Order the toner|⋯]] ^k3x9m2\n` } }) });
    const { line, go } = on(v);
    go(HAWK, "Order the toner");
    await v.schedule("2026-09-21");
    assert.deepEqual(flags(line(day("2026-09-21"), "Order the toner")), [D]);
    assert.match(line(HAWK, "Order the toner"), /^- \[>\] Order the toner \[\[2026-10-02\|🚩 10\/2\]\] \[\[2026-09-21#\^k3x9m2\|9\/21\]\] \[\[Order the toner\|⋯\]\] \^k3x9m2$/);
});

test("Schedule: a 🚩 with the U+FE0F a phone adds counts as one, so no second is added", async () => {
    const mine = "[[2026-10-02|🚩️ 10/2]]";
    const v = standIn({ notes: small({ days: { "2026-09-16": `- [ ] Order the toner ${mine} ${OWN}`, "2026-09-15": `- [>] Order the toner ${OWN}` } }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.deepEqual(flags(line(day("2026-09-18"), "Order the toner")), [mine]);
    assert.deepEqual(flags(line(day("2026-09-15"), "Order the toner")), [D], "the line without one is filled in");
});

test("Schedule: no 🚩 from a note with no due, a due that isn't a day, a log, a plain note, or a note outside the system", async () => {
    const cases = {
        "an empty due": small({ due: "due:" }),
        "no due at all": small({ due: "status: open" }),
        "a due that isn't a day": small({ due: "due: next week" }),
        "a log": small({ tags: "log" }),
        "a plain note": small({ tags: "reference" }),
    };
    for (const [name, notes] of Object.entries(cases)) {
        const v = standIn({ notes: { ...notes, [day("2026-09-16")]: `- [ ] Order the toner ${OWN}\n` } });
        const { line, go } = on(v);
        go(day("2026-09-16"), "Order the toner");
        await v.schedule("2026-09-18");
        assert.equal(line(day("2026-09-18"), "Order the toner").trimEnd(), `- [ ] Order the toner ${OWN}`, name);
    }
    const out = "Elsewhere/Order the toner.md";
    const v = standIn({ notes: { [HAWK]: "---\ntags: [project]\n---\n", [out]: "---\ntags: [task]\ndue: 2026-10-02\n---\n", [day("2026-09-16")]: "- [ ] Order the toner [[Order the toner|⋯]]\n" } });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.deepEqual(flags(line(day("2026-09-18"), "Order the toner")), [], "a task note outside the system");
});

test("Schedule: an event's line among the task's lines gets no 🚩, and a task whose lines already differ is left alone", async () => {
    const other = "[[2026-10-09|🚩 10/9]]";
    const v = standIn({ notes: small({ days: { "2026-09-14": `- [>] Order the toner ${other} ${OWN}`, "2026-09-15": `- [>] Order the toner ${OWN}`, "2026-09-16": `- [ ] Order the toner ${OWN}` } }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.deepEqual(flags(line(day("2026-09-18"), "Order the toner")), [], "the note says 10/2 and a line 10/9: no line takes a side");
    assert.deepEqual(flags(line(day("2026-09-15"), "Order the toner")), []);
    assert.deepEqual(flags(line(day("2026-09-14"), "Order the toner")), [other]);
});

test("Add note: a note with a due in a way Due date doesn't write is left as it is, silently, and no line changes", async () => {
    const v = standIn({ notes: small({ due: "due: 2026-10-02 # moved once", days: { "2026-09-16": "- [ ] Order the toner [[Hawk Ledger|⭕]] [[2026-10-09|🚩 10/9]]" } }) });
    const { line, go } = on(v);
    const before = v.notes()[NOTE];
    go(day("2026-09-16"), "Order the toner");
    await v.addTaskNote();
    assert.equal(v.notes()[NOTE], before);
    assert.deepEqual(flags(line(day("2026-09-16"), "Order the toner")), ["[[2026-10-09|🚩 10/9]]"]);
    assert.deepEqual(v.notices.filter((n) => /deadline|due/i.test(n)), []);
});

test("Add note: the note's own ⋯ on the task's other lines (spread) fills in their 🚩 too", async () => {
    const v = standIn({ notes: small({ days: { "2026-09-15": "- [>] Order the toner [[Hawk Ledger|⭕]] [[2026-09-16#^k3x9m2|9/16]] ^k3x9m2", "2026-09-16": `- [ ] Order the toner ${OWN} ^k3x9m2` } }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.addTaskNote();
    assert.match(line(day("2026-09-15"), "Order the toner"), /\[\[Order the toner\|⋯\]\] \^k3x9m2$/, "the earlier line links the note now");
    assert.deepEqual(flags(line(day("2026-09-15"), "Order the toner")), [D]);
    assert.deepEqual(flags(line(day("2026-09-16"), "Order the toner")), [D]);
});

test("Schedule: a line that also links a second note leaves the other tasks linking that note without a 🚩", async () => {
    const both = `- [ ] Order the toner ${OWN} [[Vendor notes|⋯]]`;
    const v = standIn({ notes: small({ days: { "2026-09-14": "- [x] Call the vendor [[Hawk Ledger|⭕]] [[Vendor notes|⋯]]", "2026-09-15": "- [ ] Ask about paper [[Hawk Ledger|⭕]] [[Vendor notes|⋯]]", "2026-09-16": both }, extra: { "Projects/Hawk Ledger/Vendor notes.md": "---\ntags: [reference]\n---\nWho to call.\n" } }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.deepEqual(flags(line(day("2026-09-18"), "Order the toner")), [D]);
    assert.deepEqual(flags(line(day("2026-09-14"), "Call the vendor")), []);
    assert.deepEqual(flags(line(day("2026-09-15"), "Ask about paper")), []);
});

test("Schedule: a line that also links a second note takes no ID from, and isn't stopped by, the other tasks linking that note", async () => {
    const VENDOR = "Projects/Hawk Ledger/Vendor notes.md", CALL = "Projects/Hawk Ledger/Call the vendor.md";
    const v = standIn({ notes: small({
        days: {
            "2026-09-12": `- [x] Order the toner: get quotes ${OWN}`,
            "2026-09-14": "- [>] Call the vendor [[Hawk Ledger|⭕]] [[2026-09-15#^vvv111|9/15]] [[Call the vendor|⋯]] [[Vendor notes|⋯]] ^vvv111",
            "2026-09-15": "- [x] Call the vendor [[Hawk Ledger|⭕]] [[Call the vendor|⋯]] [[Vendor notes|⋯]] ^vvv111",
            "2026-09-16": `- [ ] Order the toner ${OWN} [[Vendor notes|⋯]]`,
        },
        extra: { [VENDOR]: "---\ntags: [reference]\n---\nWho to call.\n", [CALL]: "---\ntags: [task]\ndue: 2026-10-09\n---\n" },
    }) });
    const { line, go } = on(v);
    go(day("2026-09-16"), "Order the toner");
    await v.schedule("2026-09-18");
    assert.equal(line(day("2026-09-12"), "get quotes").trimEnd(), `- [x] Order the toner: get quotes ${HOME} ${D} ${NOTE_LINK}`, "filled in, with no ID of another task's");
    assert.deepEqual(flags(line(day("2026-09-18"), "Order the toner")), [D]);
    assert.deepEqual(flags(line(day("2026-09-14"), "Call the vendor")), []);
    assert.deepEqual(flags(line(day("2026-09-15"), "Call the vendor")), []);
});

test("Add note: a due that holds anything, a real day or not, is never replaced by the line's 🚩", async () => {
    for (const due of ["due: 2026-02-30", "due: next week", "due: 2026-10-02"]) {
        const v = standIn({ notes: small({ due, days: { "2026-09-16": "- [ ] Order the toner [[Hawk Ledger|⭕]] [[2026-10-09|🚩 10/9]]" } }) });
        const { go } = on(v);
        const before = v.notes()[NOTE];
        go(day("2026-09-16"), "Order the toner");
        await v.addTaskNote();
        assert.equal(v.notes()[NOTE], before, due);
    }
});
