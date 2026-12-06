// OBS-383: the one-time sweep that puts the links ending each task line in the order Plainday shows them (⭕ or 🗃️,
// 🚩, forward date, ⋯, ↗, then the ID), for lines written before OBS-382. Every note here is invented. Run from
// the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { standIn, PLANNER } from "./standInVault.mjs";
import { classScript } from "../../../plugin/classShape.mjs";
import { periodicNames } from "./dayNames.mjs";

const TaskIds = vm.runInContext(classScript("taskIds.js") + "\n;TaskIds", vm.createContext({ plainday: { PeriodicNotes: periodicNames() } }));
const plain = (x) => JSON.parse(JSON.stringify(x));
const day = (d) => `${PLANNER}/days/${d}.md`;
const PROJECT = "---\ntags: [project]\n---\n";

// ---------------------------------------------------------------- one line

test("inShownOrder: ⭕ or 🗃️, 🚩, forward date, ⋯, ↗, then the ID; the text before them as it is", () => {
    const order = (line) => TaskIds.inShownOrder(line);
    // Every kind, as main wrote them before OBS-382
    assert.equal(order("- [>] Draft wireframes [[2026-09-18|🚩 9/18]] [[2026-09-15#^w2h5nf|9/15]] [[Kestrel|⭕]] [[Draft wireframes|⋯]] ^w2h5nf"),
        "- [>] Draft wireframes [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^w2h5nf|9/15]] [[Draft wireframes|⋯]] ^w2h5nf");
    assert.equal(order("- [ ] Renew registration [[2026-09-30|🚩 9/30]] [[Household|🗃️]] [[Renew registration|⋯]]"),
        "- [ ] Renew registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew registration|⋯]]");
    assert.equal(order("- [ ] Send copy [[Brand guide#^p7d2qe|↗]] [[Send copy|⋯]] [[Pinecrest|⭕]] ^p7d2qe"),
        "- [ ] Send copy [[Pinecrest|⭕]] [[Send copy|⋯]] [[Brand guide#^p7d2qe|↗]] ^p7d2qe", "the ⋯ before the ↗");
    // A forward date to a week, and one written with a ➡️ (OBS-185's first round)
    assert.equal(order("- [>] Book it [[2026w38#^k3x9m2|Wk of 9/13]] [[Kestrel|⭕]] ^k3x9m2"), "- [>] Book it [[Kestrel|⭕]] [[2026w38#^k3x9m2|Wk of 9/13]] ^k3x9m2");
    assert.equal(order("- [>] Book it [[2026-09-15#^k3x9m2|➡️ 9/15]] [[Kestrel|⭕]] ^k3x9m2"), "- [>] Book it [[Kestrel|⭕]] [[2026-09-15#^k3x9m2|➡️ 9/15]] ^k3x9m2");
    // ℹ️ and 🆓 stay ahead of the links, in their order
    assert.equal(order("- [x] Call [[Kestrel|⭕]] 🆓"), "- [x] Call 🆓 [[Kestrel|⭕]]");
    // Two of a kind keep their order
    assert.equal(order("- [ ] Both [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]] [[Pinecrest|⭕]]"), "- [ ] Both [[Kestrel|⭕]] [[Pinecrest|⭕]] [[2026-09-18|🚩 9/18]]");
});

test("inShownOrder: a line in order already is left byte for byte, spaces and all", () => {
    for (const line of [
        "- [ ] Renew registration [[Household|🗃️]]  [[2026-09-30|🚩 9/30]] [[Renew registration|⋯]]  ^k3x9m2 ",
        "- [ ] No links at all",
        "- [ ] Only an ID ^k3x9m2",
        "- [x] One link [[2026-09-30|🚩 9/30]]",
        "- [<] 10:00am\tReview ℹ️ 🆓 [[Kestrel|⭕]] [[2026-09-14 Review|⋯]] ^e-k3x9m2",
    ]) assert.equal(TaskIds.inShownOrder(line), line);
});

test("inShownOrder: a nested line and an event line; only the run that ends the line moves", () => {
    const order = (line) => TaskIds.inShownOrder(line);
    assert.equal(order("\t- [ ] Pick fonts [[Pick fonts|⋯]] [[2026-09-18|🚩 9/18]] ^p1ck0f"), "\t- [ ] Pick fonts [[2026-09-18|🚩 9/18]] [[Pick fonts|⋯]] ^p1ck0f", "its indent kept");
    assert.equal(order("- [<] 10:00am\tReview [[2026-09-14 Review|⋯]] [[Kestrel|⭕]] ℹ️ ^e-k3x9m2"), "- [<] 10:00am\tReview ℹ️ [[Kestrel|⭕]] [[2026-09-14 Review|⋯]] ^e-k3x9m2",
        "as the calendar sync writes one");
    // A ⭕ in the text, and a block link of your own with words for its label, end the text: they don't move
    assert.equal(order("- [ ] Ask [[Kestrel|⭕]] about [[2026-09-15#^abc123|the call]] [[2026-09-18|🚩 9/18]] [[Pinecrest|⭕]]"),
        "- [ ] Ask [[Kestrel|⭕]] about [[2026-09-15#^abc123|the call]] [[Pinecrest|⭕]] [[2026-09-18|🚩 9/18]]");
    // A date-shaped link to a line in a note that isn't a periodic note is text too, by the reader of names
    assert.equal(order("- [ ] Book it [[Kickoff notes#^abc123|9/15]] [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]]"),
        "- [ ] Book it [[Kickoff notes#^abc123|9/15]] [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]]");
});

// ---------------------------------------------------------------- the pass

const KES = "Projects/Freelance/Kestrel/Kestrel.md";
const NOTES = () => ({
    [KES]: `${PROJECT}## To Do\n\n- [ ] Book it [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]] [[Book it|⋯]]\n- [ ] In order [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]]\n`,
    "Projects/Freelance/Kestrel/Book it.md": "---\ntags: [task]\n---\n",
    [day("2026-09-17")]: [
        "- [>] Draft wireframes [[2026-09-18|🚩 9/18]] [[2026-09-18#^w2h5nf|9/18]] [[Kestrel|⭕]] ^w2h5nf",
        "\t- 9:00am - 10:00am",
        "- A bullet, not a task [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]]",
        "- [ ] Renew registration [[2026-09-30|🚩 9/30]] [[Household|🗃️]]",
    ].join("\n") + "\n",
    [day("2026-09-18")]: "- [ ] Draft wireframes [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]] ^w2h5nf\n",
    "Projects/Areas/Household/Household.md": "---\ntags: [area]\n---\n",
    "Archive/Old/Old.md": `${PROJECT}- [x] Wrap up [[2026-08-30|🚩 8/30]] [[Old|⭕]]\n`,
    "Reference/People/Rafe Oakes.md": "- [ ] Ask for the list [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]]\n",
});

test("orderPass: lists every checklist line it would change in the system and Archive, as it is and as it will be, and writes nothing", async () => {
    const v = standIn({ notes: NOTES() });
    const { changes } = await v.plainday.TaskIds.orderPass();
    assert.deepEqual(plain(changes).map((c) => [c.path.split("/").pop(), c.line, c.after]).sort(), [
        ["2026-09-17.md", 1, "- [>] Draft wireframes [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-18#^w2h5nf|9/18]] ^w2h5nf"],
        ["2026-09-17.md", 4, "- [ ] Renew registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]]"],
        ["2026-09-18.md", 1, "- [ ] Draft wireframes [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]] ^w2h5nf"],
        ["Kestrel.md", 6, "- [ ] Book it [[Kestrel|⭕]] [[2026-09-18|🚩 9/18]] [[Book it|⋯]]"],
        ["Old.md", 4, "- [x] Wrap up [[Old|⭕]] [[2026-08-30|🚩 8/30]]"],
    ]);
    assert.equal(changes.find((c) => c.path === KES).before, "- [ ] Book it [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]] [[Book it|⋯]]");
    assert.deepEqual(v.notes(), NOTES(), "a dry run writes nothing");
});

test("orderPass with write: each line written, the open note through its editor, nothing else changed, and a second run finds nothing", async () => {
    const v = standIn({ notes: NOTES(), open: day("2026-09-17"), at: 2 });
    const { changes, left } = await v.plainday.TaskIds.orderPass({ write: true });
    assert.equal(changes.length, 5);
    assert.deepEqual(plain(left), []);
    const notes = v.notes(), was = NOTES();
    // Every note it changed, line for line: only the listed lines differ, each now its `after`
    for (const [path, text] of Object.entries(was)) {
        const mine = changes.filter((c) => c.path === path);
        const want = text.split("\n");
        for (const c of mine) want[c.line - 1] = c.after;
        assert.equal(notes[path], want.join("\n"), path);
    }
    assert.equal(notes["Reference/People/Rafe Oakes.md"], was["Reference/People/Rafe Oakes.md"], "outside the system: left alone");
});

test("orderPass with write: a line changed after the pass read it is left as it is, for the next run", async () => {
    const v = standIn({ notes: NOTES() });
    const T = v.plainday.TaskIds, p = day("2026-09-18");
    const edited = "- [ ] Draft wireframes, edited [[2026-09-18|🚩 9/18]] [[Kestrel|⭕]] ^w2h5nf\n";
    const read = T.readNow.bind(T);
    let once = true;
    // The pass reads the note as it was; by the time it writes, the line has changed
    T.readNow = async (file) => {
        if (file.path !== p || !once) return read(file);
        once = false;
        const was = await read(file);
        await v.app.vault.process(file, () => edited);
        return was;
    };
    const { changes, left } = await T.orderPass({ write: true });
    assert.equal(changes.length, 5);
    assert.equal(v.notes()[p], edited, "not overwritten");
    assert.deepEqual(plain(left).map((c) => c.path), [p], "the second run finds it");
});
