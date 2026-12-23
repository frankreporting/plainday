// Changing the mark for a line's own note (LineMarks, OBS-415): which lines change, that nothing else in a
// note does, and that the mark is saved only once every line has it. Every note here is invented. Run from the
// vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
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
const DAY = `${PLANNER}/days/2026-09-16.md`, NEXT = `${PLANNER}/days/2026-09-17.md`, PROJECT = "Projects/Studio/Studio.md";
const plain = (x) => JSON.parse(JSON.stringify(x));
// A stand-in vault whose settings save (`saves`) and whose mark is `mark`
function vault(notes, { mark = "📝", open = null } = {}) {
    const v = standIn({ notes, open });
    const saves = [];
    v.plainday.plugin = { saveData: async (d) => { saves.push(d.marks.note); } };
    v.plainday.Settings.get().marks.note = mark;
    // The open note's editor saves as you type here
    v.app.workspace.activeLeaf.view.save = async () => {};
    const counts = async (next) => plain((await v.plainday.LineMarks.plan(next)).map((n) => [n.file.path, n.lines]));
    return { ...v, saves, counts, marks: v.plainday.LineMarks };
}

// Each line, and whether its mark changes
const LINES = [
    ["- [ ] Draft the brief [[Draft the brief|📝]]", true],
    ["- [x] Draft the brief [[Studio|⭕]] [[2026-09-30|🚩 9/30]] [[Draft the brief|📝]] [[Studio#^k3x9m2|↗]] ^k3x9m2", true],
    ["- [>] Draft the brief [[2026-09-17#^k3x9m2|9/17]] [[Draft the brief|📝]] ^k3x9m2", true],
    ["\t- [ ] A nested one [[Nested one|📝]]", true],
    ["* [ ] Another bullet [[Draft the brief| 📝 ]]  ", true],
    ["1. [ ] A numbered one [[Draft the brief|📝]]", true],
    ["- [<] 10:00am\tPlanning ℹ️ 🆓 [[Studio|⭕]] [[2026-09-16 Planning|📝]] ^e-abc123", true],
    ["- [<] 11:00am\tPlanning [[2026-09-16 Planning|📝]] 🆓", true],
    ["- [-] 1:00pm\tPlanning [[2026-09-16 Planning|📝]]", true],
    ["10:00am\tPlanning [[2026-09-16 Planning|📝]]", true],
    ["- [ ] With a comment after [[Draft the brief|📝]] %%later%%", true],
    ["- [ ] With one before %%[[Draft the brief|x]]%% [[Draft the brief|📝]] <!-- later -->", true],
    // In the text, in code, or on a line that isn't a task or an event
    ["- [ ] Ask about [[Draft the brief|📝]] today", false],
    ["- [ ] Write `[[Draft the brief|📝]]`", false],
    ["- [ ] Draft 📝", false],
    ["- [ ] Draft the brief [[Draft the brief|📝 notes]]", false],
    ["- See [[Draft the brief|📝]]", false],
    ["\t- 9:00am - 10:00am [[Draft the brief|📝]]", false],
    ["## Notes [[Draft the brief|📝]]", false],
    ["Some text [[Draft the brief|📝]]", false],
    ["| [[Draft the brief\\|📝]] |", false],
];
test("a mark changes at the end of a task or event line, and nowhere else", async () => {
    for (const [line, changes] of LINES) {
        for (const end of ["\n", "\r\n"]) {
            const text = ["## Tasks", line, "Last line", ""].join(end);
            const v = vault({ [DAY]: text });
            assert.deepEqual(await v.counts("💬"), changes ? [[DAY, 1]] : [], line);
            assert.equal(await v.marks.apply("💬"), changes ? 1 : 0, line);
            assert.equal(v.notes()[DAY], changes ? text.replace("📝", "💬") : text, line);
            assert.deepEqual(v.saves, changes ? ["📝", "💬"] : ["💬"], line);
        }
    }
});

test("what changes is what the time report reads as a line's own note", () => {
    const { plainday } = vault({});
    const tr = plainday.TimeReport;
    for (const [line, changes] of LINES) {
        const shown = tr.scan([line]).visible[0], kind = tr.classify(shown);
        const task = kind.box || kind.kind === "event";
        assert.equal(!!task && tr.lineLinks(kind.body).notes.length > 0, changes, line);
    }
});

test("properties and code blocks stay, a task in a comment changes, and only the mark on a line that has it twice", async () => {
    const task = "- [ ] Draft the brief [[Draft the brief|📝]]", done = task.replace("📝", "💬");
    const of = (t) => ["---", "tasks:", `${task}`, "---", "```", task, "```", "~~~md", task, "~~~", "%%", t, "```", "%%", t, "- [ ] About [[A|📝]], then [[B|📝]]", ""].join("\n");
    const v = vault({ [DAY]: of(task) });
    assert.deepEqual(await v.counts("💬"), [[DAY, 3]]);
    await v.marks.apply("💬");
    assert.equal(v.notes()[DAY], of(done).replace("[[B|📝]]", "[[B|💬]]"));
});

test("the notes Plainday reads change, the archive's too, and no others; the list has the most lines first", async () => {
    const t = (n) => Array.from({ length: n }, (_, i) => `- [ ] Task ${i} [[Task ${i}|📝]]`).join("\n");
    const v = vault({ [DAY]: t(1), [NEXT]: t(3), [PROJECT]: t(2), "Inbox/Errand.md": t(1), "Archive/Old/Old.md": t(1), "Reference/Reading.md": t(4), "Templates/Task.md": t(1) });
    assert.deepEqual(await v.counts("💬"), [[NEXT, 3], [PROJECT, 2], [DAY, 1], ["Inbox/Errand.md", 1], ["Archive/Old/Old.md", 1]]);
    assert.equal(await v.marks.apply("💬"), 8);
    assert.deepEqual([v.notes()["Reference/Reading.md"], v.notes()["Templates/Task.md"]], [t(4), t(1)]);
    assert.deepEqual(await v.counts("⋯"), await v.counts("📝"), "and back");
});

test("any mark, from any other: punctuation, one with U+FE0F, one of several characters", async () => {
    const line = (m) => `- [ ] Draft the brief [[Studio|⭕]] [[Draft the brief|${m}]] ^k3x9m2`;
    const marks = ["📝", "⋯", "✏️", "👩‍💻", "1️⃣", ..."!\"#%&'()*+,-./:;<=>?@^_{}~"];
    const v = vault({ [DAY]: line("📝") });
    for (const m of [...marks.slice(1), "📝"]) {
        assert.equal(await v.marks.apply(m), 1, m);
        assert.equal(v.notes()[DAY], line(m));
    }
    // A mark whose U+FE0F a phone dropped is read, so it changes too; one that's the new mark already isn't counted
    const w = vault({ [DAY]: `${line("✏")}\n${line("✏️")}` }, { mark: "✏️" });
    assert.deepEqual(await w.counts("✏️"), [[DAY, 1]]);
    assert.equal(await w.marks.apply("💬"), 2);
});

test("a note changed since the list, and one that came in meanwhile, are changed as they are now", async () => {
    const v = vault({ [DAY]: "- [ ] One [[One|📝]]" });
    assert.deepEqual(await v.counts("💬"), [[DAY, 1]]);
    await v.app.vault.process({ path: DAY }, () => "New first line\n- [ ] One [[One|📝]]\n- [ ] Two [[Two|📝]]");
    // Sync brings a note while the first is being written
    const process = v.app.vault.process;
    v.app.vault.process = async (f, fn) => { const out = await process(f, fn); if (f.path === DAY && !v.notes()[PROJECT]) await v.app.vault.create(PROJECT, "- [ ] Three [[Three|📝]]"); return out; };
    assert.equal(await v.marks.apply("💬"), 3);
    assert.equal(v.notes()[DAY], "New first line\n- [ ] One [[One|💬]]\n- [ ] Two [[Two|💬]]");
    assert.equal(v.notes()[PROJECT], "- [ ] Three [[Three|💬]]");
});

test("a note open in an editor changes there, mark by mark, and is saved before the mark is", async () => {
    const text = "- [ ] One [[One|📝]] [[Studio#^k3x9m2|↗]]\nText between\n- [ ] Two [[Two|📝]]";
    const v = vault({ [DAY]: text }, { open: DAY });
    v.open(DAY, 1);
    const view = v.app.workspace.activeLeaf.view, order = [];
    const transaction = view.editor.transaction.bind(view.editor);
    view.editor.transaction = (tx, origin) => { order.push(`${tx.changes.length} changes`); assert.equal(origin, v.plainday.Schedule.constructor.ORIGIN); transaction(tx); };
    view.save = async () => { order.push("saved"); };
    v.plainday.plugin.saveData = async () => { order.push("mark"); };
    assert.equal(await v.marks.apply("💬"), 2);
    assert.deepEqual(order, ["mark", "2 changes", "saved", "mark"]);
    assert.equal(v.notes()[DAY], text.replaceAll("📝", "💬"));
});

test("a note that can't be written leaves the old mark in the settings, and changing it again finishes", async () => {
    const v = vault({ [DAY]: "- [ ] One [[One|📝]]", [NEXT]: "- [ ] Two [[Two|📝]]" });
    const process = v.app.vault.process;
    v.app.vault.process = async (f, fn) => { if (f.path === DAY) throw new Error("locked"); return process(f, fn); };
    await assert.rejects(v.marks.apply("💬"), /^Error: 2026-09-16 couldn't be changed$/);
    assert.deepEqual([plain(v.plainday.Settings.get().marks), v.saves], [{ note: "📝", changing: ["💬"] }, ["📝"]], "the old mark stays");
    assert.deepEqual(await v.counts("💬"), [[DAY, 1]], "the rest");
    v.app.vault.process = process;
    assert.equal(await v.marks.apply("💬"), 1);
    assert.deepEqual([v.plainday.Settings.get().marks.note, v.saves], ["💬", ["📝", "💬"]]);
    assert.deepEqual(plain(v.plainday.Settings.get().marks), { note: "💬", changing: [] });
    // The mark changed by Sync while the lines are being changed: nothing is saved over it
    v.app.vault.process = async (f, fn) => { v.plainday.Settings.get().marks.note = "?"; return process(f, fn); };
    await assert.rejects(v.marks.apply("📝"), /settings changed meanwhile/);
    assert.deepEqual([v.plainday.Settings.get().marks.note, v.saves.at(-1)], ["?", "💬"]);
});

test("after a change that didn't finish, one to another mark, or back, finds the lines with either", async () => {
    const notes = { [DAY]: "- [ ] One [[One|📝]]", [NEXT]: "- [ ] Two [[Two|📝]]", [PROJECT]: "- [ ] Three [[Three|📝]]" };
    for (const to of ["✏️", "📝", "💬"]) {
        const v = vault(notes), process = v.app.vault.process;
        const failing = (p) => { v.app.vault.process = async (f, fn) => { if (f.path === p) throw new Error("locked"); return process(f, fn); }; };
        failing(DAY); await assert.rejects(v.marks.apply("💬"));
        failing(NEXT); await assert.rejects(v.marks.apply("?"));
        // As a start of Obsidian reads the file
        assert.deepEqual(plain(v.plainday.Settings.normalize(plain(v.plainday.Settings.get())).marks), { note: "📝", changing: ["💬", "?"] });
        v.app.vault.process = process;
        await v.marks.apply(to);
        for (const [p, text] of Object.entries(notes)) assert.equal(v.notes()[p], text.replace("📝", to), to);
        assert.deepEqual(plain(v.plainday.Settings.get().marks), { note: to, changing: [] });
    }
});

test("a copy of the link in a comment on its line stays", async () => {
    const v = vault({ [DAY]: "- [ ] A [[A|📝]] %% see [[A|📝]], [[A|📝]] in there %%" });
    assert.equal(await v.marks.apply("💬"), 1);
    assert.equal(v.notes()[DAY], "- [ ] A [[A|💬]] %% see [[A|📝]], [[A|📝]] in there %%");
});

test("a change that didn't finish is kept when Sync or a copy says nothing of it, and dropped when one says it did", async () => {
    const S = () => { const { plainday } = vault({}); plainday.Settings.get().marks = { note: "📝", changing: ["💬"] }; return plainday; };
    const after = async (how, marks) => {
        const p = S(), raw = plain({ ...p.Settings.get(), marks });
        p.plugin.loadData = async () => raw;
        p.Settings.storedIds = () => [];
        if (how === "Sync") await p.Settings.reload(); else await p.Settings.replaceWith(p.Settings.normalize(raw));
        return plain(p.Settings.get().marks);
    };
    for (const how of ["Sync", "a copy"]) {
        assert.deepEqual(await after(how, { note: "📝" }), { note: "📝", changing: ["💬"] }, how);
        assert.deepEqual(await after(how, { note: "?" }), { note: "?", changing: ["📝", "💬"] }, how);
        assert.deepEqual(await after(how, { note: "💬", changing: [] }), { note: "💬", changing: [] }, how);
    }
});

test("one change at a time", async () => {
    const v = vault({ [DAY]: "- [ ] One [[One|📝]]", [NEXT]: "- [ ] Two [[Two|📝]]" });
    const first = v.marks.apply("💬");
    await assert.rejects(v.marks.apply("✏️"), /still going on/);
    assert.equal(await first, 2);
    assert.equal(await v.marks.apply("✏️"), 2);
});

test("with a punctuation mark, a link whose label only starts with it is still a link in the text", () => {
    for (const m of ["@", "#", "(", '"', "📝"]) {
        const v = vault({}, { mark: m }), tr = v.plainday.TimeReport;
        assert.equal(tr.taskText(`[ ] Invoice [[Acme|${m}acme]] for September [[Invoice|${m}]]`).includes(`${m}acme`), true, m);
        const line = `- [ ] Email [[Ana Ruiz|${m}Ana]]`;
        assert.equal(v.plainday.AddTaskNote.constructor.MARK_LABEL.test(`${m}Ana`), false);
        assert.deepEqual([...line.matchAll(v.plainday.DueDate.constructor.NOTE_LINK)], []);
        assert.equal([...`${line} [[Email|${m}]]`.matchAll(v.plainday.DueDate.constructor.NOTE_LINK)].length, 1);
    }
});

test("the sample notes, changed to 💬 and back, are as they were, and only marks differ between", async () => {
    const notes = { ...read("Projects"), ...read("Inbox"), ...read("Archive"), ...read("Reference") };
    const v = vault(notes);
    const list = await v.counts("💬"), lines = list.reduce((n, [, x]) => n + x, 0);
    assert.ok(lines > 10, `${lines} lines`);
    assert.deepEqual(list.find(([p]) => p.endsWith("/2026-09-15.md")), [`${PLANNER}/days/2026-09-15.md`, 2]);
    assert.equal(await v.marks.apply("💬"), lines);
    const between = v.notes();
    for (const [p, text] of Object.entries(notes)) assert.equal(between[p].replaceAll("|💬]]", "|📝]]"), text, p);
    assert.deepEqual(Object.values(between).filter((t) => t.includes("|📝]]")), [], "no line is left");
    assert.equal(await v.marks.apply("📝"), lines);
    assert.deepEqual(v.notes(), notes);
    console.log(`# ${lines} lines in ${list.length} notes`);
});
