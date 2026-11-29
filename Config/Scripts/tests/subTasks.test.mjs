// Task commands on a nested task act on that line, in every note, and from a plain bullet or a time entry, on
// the nearest task line above (Brian, 2026-11-09): DueDate and AddTaskNote give it a deadline and a note of its
// own (OBS-194), and AddProjectLink makes it a task of its own when it takes another project (OBS-256), all run
// on a stand-in vault. Schedule's cases are in taskIdentity.test.mjs, the
// timer's in timeReport.test.mjs. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { standIn, PLANNER } from "./standInVault.mjs";

const day = (d) => `${PLANNER}/days/${d}.md`;
const HOUSE = "Projects/Household/Household.md";
const KES = "Projects/Freelance/Kestrel/Kestrel.md";
const CAT = "Projects/Freelance/Kestrel/Catalog/Catalog.md";
const NOTES = {
    [HOUSE]: "---\ntags: [area]\n---\n",
    [KES]: "---\ntags: [project]\n---\n",
    [CAT]: "---\ntags: [project]\n---\n## Tasks\n\n- [ ] Deliver edited selects\n\t- [ ] Order the prop rentals\n",
    [day("2026-09-16")]: "- [ ] Test the timer\n\t- [ ] A sub-step\n\t\t- a note\n",
    [day("2026-09-17")]: "- [<] 9:00am\tKestrel standup [[Kestrel|⭕]]\n\t- 9:20am\n\t- [ ] Bring the sitemap\n",
    [day("2026-09-18")]: "- [ ] Renew the car [[2026-09-20|🚩 9/20]] [[Household|⋯]]\n\t- [ ] Find the form\n",
    "Projects/Freelance/Kestrel/Draft wireframes.md": "---\ntags: [task]\n---\n- [ ] Mobile layout\n\t- [ ] Nav first\n",
};

// DueDate on line `at` of `path`, column `ch`, the date box handing on 9/25/26, the whole pick awaited: since
// OBS-229 it goes on to search for the task's other lines
const dueDate = async (path, at, ch = null) => {
    const v = standIn({ notes: NOTES, open: path, at });
    v.open(path, at, ch);
    const picked = await v.dueDate("2026-09-25") !== null;
    return { v, picked, lines: v.notes()[path].split("\n") };
};

test("DueDate on a nested task, or a bullet under it, puts the 🚩 on that nested task, in a day, a project note and a task note (OBS-194)", async () => {
    for (const [path, at, on] of [[day("2026-09-16"), 1, 1], [day("2026-09-16"), 2, 1], [CAT, 6, 6], ["Projects/Freelance/Kestrel/Draft wireframes.md", 4, 4]]) {
        const { v, lines } = await dueDate(path, at);
        assert.match(lines[on], /\[\[2026-09-25\|🚩 9\/25\]\] $/, `${path} ${at}`);
        assert.equal(lines.filter((l) => l.includes("🚩")).length, 1, `${path} ${at}: only that line gets it`);
        assert.deepEqual(v.notices, []);
    }
});

test("DueDate on a task with a 🚩 replaces it, and the cursor stays where it was; on a nested task under it, the task keeps its own (OBS-65, OBS-194)", async () => {
    const want = "- [ ] Renew the car [[2026-09-25|🚩 9/25]] [[Household|⋯]]";
    assert.equal((await dueDate(day("2026-09-18"), 0)).lines[0], want);
    assert.deepEqual((await dueDate(day("2026-09-18"), 1)).lines.slice(0, 2), ["- [ ] Renew the car [[2026-09-20|🚩 9/20]] [[Household|⋯]]", "\t- [ ] Find the form [[2026-09-25|🚩 9/25]] "]);
    assert.deepEqual((await dueDate(day("2026-09-18"), 0, 11)).v.placed(), { line: 0, ch: 11 }, "in the title");
    assert.deepEqual((await dueDate(day("2026-09-16"), 0, 11)).v.placed(), { line: 0, ch: 11 }, "on a line that gets its first 🚩");
});

test("DueDate on an event, or a time entry under one, does nothing and says an event has no deadline; a task nested under it gets its own (rule 14, OBS-194)", async () => {
    for (const at of [0, 1]) {
        const { v, picked } = await dueDate(day("2026-09-17"), at);
        assert.equal(picked, false, `line ${at}: no date box`);
        assert.equal(v.notes()[day("2026-09-17")], NOTES[day("2026-09-17")], `line ${at}`);
        assert.deepEqual(v.notices, ["An event has no deadline, so none was set"], `line ${at}`);
    }
    const { v, lines } = await dueDate(day("2026-09-17"), 2);
    assert.deepEqual(lines.slice(0, 3), ["- [<] 9:00am\tKestrel standup [[Kestrel|⭕]]", "\t- 9:20am", "\t- [ ] Bring the sitemap [[2026-09-25|🚩 9/25]] "]);
    assert.deepEqual(v.notices, []);
});

// AddProjectLink on line `at` of `path`, the menu handing on `pick`
const projectLink = async (path, at, pick) => {
    const v = standIn({ notes: NOTES, open: path, at });
    v.plainday.AddTaskNote.pickHome = async () => v.app.vault.getFileByPath(pick);
    await v.plainday.AddProjectLink.invoke();
    return { v, lines: v.notes()[path].split("\n") };
};

test("AddProjectLink on a sub-task, or a bullet under it, gives that sub-task the project: it moves out of its nest, with what's under it; under an event, the same; on a bullet under the top, the top (OBS-256)", async () => {
    let { v, lines } = await projectLink(day("2026-09-16"), 1, HOUSE);
    assert.deepEqual(lines.slice(0, 3), ["- [ ] Test the timer", "- [ ] A sub-step [[Household|🗃️]]", "\t- a note"], "a top with no project counts as another");
    assert.deepEqual(v.asked, []);
    ({ lines } = await projectLink(day("2026-09-16"), 2, HOUSE));
    assert.deepEqual(lines.slice(0, 3), ["- [ ] Test the timer", "- [ ] A sub-step [[Household|🗃️]]", "\t- a note"], "from a bullet under it");
    ({ lines } = await projectLink(day("2026-09-17"), 2, HOUSE));
    assert.deepEqual(lines.slice(0, 3), ["- [<] 9:00am\tKestrel standup [[Kestrel|⭕]]", "\t- 9:20am", "- [ ] Bring the sitemap [[Household|🗃️]]"]);
    ({ lines } = await projectLink(day("2026-09-17"), 1, HOUSE));
    assert.deepEqual(lines.slice(0, 3), ["- [<] 9:00am\tKestrel standup [[Household|🗃️]]", "\t- 9:20am", "\t- [ ] Bring the sitemap"], "a bullet under the event: the event");
    ({ v, lines } = await projectLink(day("2026-09-17"), 2, KES));
    assert.deepEqual(lines, NOTES[day("2026-09-17")].split("\n"), "the event's own project: nothing changes");
    assert.deepEqual(v.notices, ["Already in Kestrel, with its task"]);
});

test("AddTaskNote on a nested task makes its own note, filed in its task's project, with its 🚩 as the due and no ⭕ on the line; from a bullet under it too; under an event, in the event's project (OBS-194)", async () => {
    const D = day("2026-09-21");
    const notes = { ...NOTES, [D]: "- [ ] Homepage build [[Kestrel|⭕]]\n\t- [ ] Pick a hero image [[2026-09-25|🚩 9/25]]\n\t\t- from the shoot\n\t- 2:00pm - 2:30pm\n" };
    for (const at of [1, 2]) {
        const v = standIn({ notes, open: D, at });
        v.open(D, at, 9);
        await v.plainday.AddTaskNote.invoke();
        assert.deepEqual(v.notes()[D].split("\n").slice(0, 2), ["- [ ] Homepage build [[Kestrel|⭕]]", "\t- [ ] Pick a hero image [[2026-09-25|🚩 9/25]] [[Pick a hero image|⋯]]"], `line ${at}`);
        const note = v.notes()["Projects/Freelance/Kestrel/Pick a hero image.md"];
        assert.match(note, /^due: 2026-09-25$/m);
        assert.match(note, /^parent: "\[\[Kestrel\]\]"$/m);
        assert.deepEqual(v.asked, []);
        assert.deepEqual(v.notices, []);
    }
    // A time entry under the task is the task's: the nearest task line above it
    const t = standIn({ notes, open: D, at: 3 });
    await t.plainday.AddTaskNote.invoke();
    assert.equal(t.notes()[D].split("\n")[0], "- [ ] Homepage build [[Kestrel|⭕]] [[Homepage build|⋯]]");
    // With no project on its task, the note waits in the Inbox, as a task's does
    const n = standIn({ notes: NOTES, open: day("2026-09-16"), at: 1 });
    n.open(day("2026-09-16"), 1, 9);
    await n.plainday.AddTaskNote.invoke();
    assert.deepEqual(n.notes()[day("2026-09-16")].split("\n").slice(0, 2), ["- [ ] Test the timer", "\t- [ ] A sub-step [[A sub-step|⋯]]"]);
    assert.ok(n.notes()["Inbox/A sub-step.md"]);
    // Under an event: a task note in the event's project; on the event's time entry, the event's log, as before
    const e = standIn({ notes: NOTES, open: day("2026-09-17"), at: 2 });
    e.open(day("2026-09-17"), 2, 9);
    await e.plainday.AddTaskNote.invoke();
    assert.deepEqual(e.notes()[day("2026-09-17")].split("\n").slice(0, 3), ["- [<] 9:00am\tKestrel standup [[Kestrel|⭕]]", "\t- 9:20am", "\t- [ ] Bring the sitemap [[Bring the sitemap|⋯]]"]);
    assert.ok(e.notes()["Projects/Freelance/Kestrel/Bring the sitemap.md"]);
    const l = standIn({ notes: NOTES, open: day("2026-09-17"), at: 1 });
    await l.plainday.AddTaskNote.invoke();
    assert.deepEqual(l.notes()[day("2026-09-17")].split("\n").slice(0, 3), ["- [<] 9:00am\tKestrel standup [[Kestrel|⭕]] [[2026-09-17 Kestrel standup|⋯]]", "\t- 9:20am", "\t- [ ] Bring the sitemap"]);
});

test("AddTaskNote on a nested task in a project note and in a task note files its note in that project, and the line stays nested (OBS-194)", async () => {
    const WIRE = "Projects/Freelance/Kestrel/Draft wireframes.md";
    let v = standIn({ notes: NOTES, open: CAT, at: 6 });
    v.open(CAT, 6, 9);
    await v.plainday.AddTaskNote.invoke();
    assert.deepEqual(v.notes()[CAT].split("\n").slice(5, 7), ["- [ ] Deliver edited selects", "\t- [ ] Order the prop rentals [[Order the prop rentals|⋯]]"]);
    assert.ok(v.notes()["Projects/Freelance/Kestrel/Catalog/Order the prop rentals.md"]);
    v = standIn({ notes: NOTES, open: WIRE, at: 4 });
    v.open(WIRE, 4, 9);
    await v.plainday.AddTaskNote.invoke();
    assert.deepEqual(v.notes()[WIRE].split("\n").slice(3, 5), ["- [ ] Mobile layout", "\t- [ ] Nav first [[Nav first|⋯]]"]);
    assert.ok(v.notes()["Projects/Freelance/Kestrel/Nav first.md"]);
    assert.deepEqual(v.asked, []);
});

test("AddProjectLink on a meeting line in the form used before August 2025, or a line under one, links the meeting; its title's log is its note (OBS-193, rules 1 and 5)", async () => {
    const MEET = day("2025-03-04");
    const notes = { ...NOTES, [MEET]: "## Meetings\n\n11:00am [[2025-03-04 Team meeting|Team meeting]]\n\t- 11:00am - 11:45am\n\t- [ ] Action item\n" };
    for (const at of [2, 3]) {
        const v = standIn({ notes, open: MEET, at });
        v.plainday.AddTaskNote.pickHome = async () => v.app.vault.getFileByPath(HOUSE);
        await v.plainday.AddProjectLink.invoke();
        assert.equal(v.notes()[MEET].split("\n")[2], "11:00am [[2025-03-04 Team meeting|Team meeting]] [[Household|🗃️]]", `line ${at}`);
        assert.deepEqual(v.notices, [], `line ${at}`);
    }
    // A task under it is a task of its own once it has a project of its own (OBS-256)
    const v = standIn({ notes, open: MEET, at: 4 });
    v.plainday.AddTaskNote.pickHome = async () => v.app.vault.getFileByPath(HOUSE);
    await v.plainday.AddProjectLink.invoke();
    assert.deepEqual(v.notes()[MEET].split("\n").slice(2), ["11:00am [[2025-03-04 Team meeting|Team meeting]]", "\t- 11:00am - 11:45am", "- [ ] Action item [[Household|🗃️]]", ""]);
    const cmd = standIn({ notes }).plainday.AddProjectLink;
    assert.equal(cmd.label("11:00am [[2025-03-04 Team meeting|Team meeting]]"), "Team meeting");
});

test("AddTaskNote, review: on or under a meeting line in the form used before August 2025, or a canceled event the sync wrote, it links the event's log (OBS-193, rule 1)", async () => {
    const MEET = day("2025-03-04");
    const notes = { ...NOTES, [MEET]: "10:00am\tWeekly sync\n\t- an action item\n11:00am [[2025-03-04 Team meeting|Team meeting]]\n\t- another\n" };
    let v = standIn({ notes, open: MEET, at: 1 });
    await v.plainday.AddTaskNote.invoke();
    assert.equal(v.notes()[MEET].split("\n")[0], "10:00am\tWeekly sync [[2025-03-04 Weekly sync|⋯]]");
    v = standIn({ notes, open: MEET, at: 3 });
    await v.plainday.AddTaskNote.invoke();
    assert.equal(v.notes()[MEET], notes[MEET]);
    assert.equal(v.notices.at(-1), "This event already links a log");
    const CANCELED = day("2026-09-19");
    v = standIn({ notes: { ...NOTES, [CANCELED]: "- [-] 1:00pm\tCanceled call\n\t- x\n" }, open: CANCELED, at: 1 });
    await v.plainday.AddTaskNote.invoke();
    assert.equal(v.notes()[CANCELED].split("\n")[0], "- [-] 1:00pm\tCanceled call [[2026-09-19 Canceled call|⋯]]");
});

test("AddTaskNote, review: on a bullet under a task with no text yet, the empty link goes on the task, not the bullet (OBS-193)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-20")]: "- [ ] \n\t- a bullet\n" }, open: day("2026-09-20"), at: 1 });
    const editor = v.app.workspace.activeLeaf.view.editor;
    editor.transaction = ({ changes, selection, replaceSelection }) => {
        assert.ok(changes && !replaceSelection, "an explicit change, not typed at the cursor");
        for (const c of changes) editor.replaceRange(c.text, c.from, c.to ?? c.from);
        assert.equal(selection.from.line, 0);
    };
    await v.plainday.AddTaskNote.invoke();
    assert.deepEqual(v.notes()[day("2026-09-20")].split("\n").slice(0, 2), ["- [ ] [[|⋯]]", "\t- a bullet"]);
});

test("AddTaskNote, review round 2: on a [>] event line the calendar sync wrote, or under one, it says the log is linked from the event's new day (OBS-193, rule 1)", async () => {
    const D = day("2026-09-19");
    const notes = { ...NOTES, [D]: "- [>] [[2026-09-20|9/20]] 2:00pm\tMoved call\n\t- x\n" };
    for (const at of [0, 1]) {
        const v = standIn({ notes, open: D, at });
        await v.plainday.AddTaskNote.invoke();
        assert.equal(v.notes()[D], notes[D]);
        assert.equal(v.notices.at(-1), "This event moved to another day: link its log from its line there");
    }
});

test("DueDate, PR 54 review: does nothing on or under any form of event; and nothing when the line changed while the date box was open (rules 12, 14)", async () => {
    const D = day("2026-09-19");
    const notes = { ...NOTES, [D]: "- [>] [[2026-09-20|9/20]] 2:00pm\tMoved call\n\t- a\n- [-] 3:00pm\tCanceled call\n\t- b\n4:00pm Old meeting\n\t- c\n" };
    for (const at of [1, 3, 5]) {
        const w = standIn({ notes, open: D, at });
        let p = false;
        w.plainday.DatePrompt.open = () => { p = true; return {}; };
        await w.plainday.DueDate.invoke();
        assert.equal(p, false, `line ${at}: no date box`);
        assert.deepEqual(w.notices, ["An event has no deadline, so none was set"], `line ${at}`);
    }
    const v = standIn({ notes: NOTES, open: day("2026-09-16"), at: 1 });
    const editor = v.app.workspace.activeLeaf.view.editor;
    v.plainday.DatePrompt.open = (t, onPick) => {
        editor.replaceRange(" (edited)", { line: 1, ch: editor.getLine(1).length });
        onPick({ m: { format: (f) => ({ "YYYY-MM-DD": "2026-09-25", "M/D": "9/25" })[f] } }, { close() {} });
        return {};
    };
    await v.plainday.DueDate.invoke();
    assert.equal(v.notes()[day("2026-09-16")].split("\n")[1], "\t- [ ] A sub-step (edited)");
    assert.equal(v.notices.at(-1), "The line changed while the date box was open, so no deadline was set");
});

test("on a nested task, DueDate, AddProjectLink and AddTaskNote leave the cursor where it was (Brian, 2026-10-26)", async () => {
    const D = day("2026-09-16"), end = "\t- [ ] A sub-step".length;
    let v = standIn({ notes: NOTES, open: D, at: 1 });
    v.plainday.DatePrompt.open = (t, onPick) => { onPick({ m: { format: (f) => ({ "YYYY-MM-DD": "2026-09-25", "M/D": "9/25" })[f] } }, { close() {} }); return {}; };
    await v.plainday.DueDate.invoke();
    assert.deepEqual(v.placed(), { line: 1, ch: end }, "DueDate");
    v = standIn({ notes: NOTES, open: D, at: 1 });
    v.plainday.AddTaskNote.pickHome = async () => v.app.vault.getFileByPath(HOUSE);
    await v.plainday.AddProjectLink.invoke();
    assert.deepEqual(v.placed(), { line: 1, ch: end - 1 }, "AddProjectLink: out of its nest, on the same words (OBS-256)");
    v = standIn({ notes: NOTES, open: D, at: 2 });
    v.open(D, 2, 4);
    v.plainday.AddTaskNote.pickHome = async () => v.app.vault.getFileByPath(HOUSE);
    await v.plainday.AddProjectLink.invoke();
    assert.deepEqual(v.placed(), { line: 2, ch: 3 }, "AddProjectLink from a bullet under it: the bullet, moved out with it");
    v = standIn({ notes: NOTES, open: D, at: 1 });
    v.open(D, 1, 9);
    await v.plainday.AddTaskNote.invoke();
    assert.deepEqual(v.placed(), { line: 1, ch: 9 }, "AddTaskNote, in its words");
    v = standIn({ notes: NOTES, open: D, at: 2 });
    v.open(D, 2, 4);
    await v.plainday.AddTaskNote.invoke();
    assert.deepEqual(v.placed(), { line: 2, ch: 4 }, "AddTaskNote from a bullet under it");
});
