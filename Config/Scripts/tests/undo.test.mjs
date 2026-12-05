// Undo (OBS-390): ⌘Z after Schedule, Due date or a tick takes back what it wrote in every note. Here: how a note's
// changed lines are put back (reapply), and what a record holds and takes back, with the real scripts on the
// stand-in vault (today is 9/16). The stand-in's editor has no CodeMirror, so a record's steps in the note it ran
// from, and ⌘Z itself, are plugin/test/undo.test.mjs's, with CodeMirror's own history.
// Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadClass } from "../../../plugin/classShape.mjs";
import { standIn, PLANNER } from "./standInVault.mjs";

const Undo = loadClass("undo.js", vm.createContext({}));
const day = (d) => `${PLANNER}/days/${d}.md`;
const COPY = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const PIN = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const SOURCE = "- [>] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe";
const OPEN = "- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe";
const copyNote = (line = SOURCE) => `---\ntags: [task]\nparent: "[[Pinecrest Library Brochure]]"\n---\nCopy for the six panels.\n\n- [x] First draft\n${line}\n\n## Notes\n\n- Keep every panel short.\n`;
const notes = (extra = {}) => ({
    [PIN]: "---\ntags: [project]\n---\n## To Do\n\n- [ ] Pick the paper stock\n",
    [COPY]: copyNote(),
    [day("2026-09-17")]: `- [ ] Homepage build: category pages\n${OPEN}\n- [ ] Renew the car registration\n`,
    [day("2026-09-16")]: "- [ ] Water the plants\n",
    ...extra,
});
const plain = (x) => JSON.parse(JSON.stringify(x));

// ------------------------------------------------------------------ putting back lines

test("reapply: a note as the command left it goes back whole; one already back is left; nothing to do is nothing", () => {
    const before = "a\nb\nc\n", after = "a\nB\nc\n";
    assert.equal(Undo.reapply(after, after, before), before);
    assert.equal(Undo.reapply(before, after, before), before, "already back");
    assert.equal(Undo.reapply("x\n", "x\n", "x\n"), "x\n");
});

test("reapply: lines changed elsewhere since stay; only the command's lines go back", () => {
    const before = "# Day\n- [ ] Call the printer ^a1\n- [ ] Pay rent ^b2\n";
    const after = "# Day\n- [x] Call the printer ^a1\n- [ ] Pay rent ^b2\n";
    const now = "# Day\nNotes typed since\n- [x] Call the printer ^a1\n- [ ] Pay rent ^b2\n- [ ] A new task\n";
    assert.equal(Undo.reapply(now, after, before), "# Day\nNotes typed since\n- [ ] Call the printer ^a1\n- [ ] Pay rent ^b2\n- [ ] A new task\n");
});

test("reapply: a line the command changed and you changed since is no one place, so the note is left (null)", () => {
    const before = "- [ ] Call the printer ^a1\n", after = "- [x] Call the printer ^a1\n";
    assert.equal(Undo.reapply("- [x] Call the printer about paper ^a1\n", after, before), null);
    assert.equal(Undo.reapply("", after, before), null, "gone");
});

test("reapply: a line found twice is told apart by the line above or below it", () => {
    const before = "## Mon\n- [ ] Stretch\n## Tue\n- [ ] Stretch\n", after = "## Mon\n- [ ] Stretch\n## Tue\n- [x] Stretch\n";
    assert.equal(Undo.reapply(`Top\n${after}`, after, before), `Top\n${before}`);
    // Both copies and their neighbours alike: no one place
    assert.equal(Undo.reapply("x\n- [x] Stretch\ny\nx\n- [x] Stretch\ny\n", "x\n- [x] Stretch\ny\n", "x\n- [ ] Stretch\ny\n"), null);
});

test("reapply: lines the command added go, and lines it took out come back beside the line that was next to them", () => {
    const before = "- [ ] One ^a1\n- [ ] Two ^b2\n- [ ] Three ^c3\n", after = "- [ ] One ^a1\n- [ ] Three ^c3\n- [ ] Four ^d4\n";
    const now = "Since\n- [ ] One ^a1\n- [ ] Three ^c3\n- [ ] Four ^d4\n";
    assert.equal(Undo.reapply(now, after, before), "Since\n- [ ] One ^a1\n- [ ] Two ^b2\n- [ ] Three ^c3\n");
    // and the other way, as ⇧⌘Z writes them again
    assert.equal(Undo.reapply("Since\n" + before, before, after), now);
});

test("reapply: a note with Windows line ends keeps them", () => {
    const before = "a\nb\n", after = "a\nB\n";
    assert.equal(Undo.reapply("x\r\na\r\nB\r\n", after, before), "x\r\na\r\nb\r\n");
});

test("hunks: the runs of changed lines, in order, between lines both share", () => {
    assert.deepEqual(plain(Undo.hunks(["a", "b", "c", "d"], ["a", "B", "c", "D", "e"])), [{ a1: 1, a2: 2, b1: 1, b2: 2 }, { a1: 3, a2: 4, b1: 3, b2: 5 }]);
    assert.deepEqual(plain(Undo.hunks(["a"], ["a"])), []);
});

// ------------------------------------------------------------------ what a record holds and takes back

// The stand-in's editor has no CodeMirror, so a record that wrote only in other notes gets a step here by hand, as
// close() gives it one in the editor; it's kept then, as in Obsidian
const setUp = (options) => {
    const v = standIn(options);
    const U = v.plainday.Undo;
    U.mark = (rec, f) => { rec.steps.set(rec.next++, { path: rec.home, flip: f, fwd: "[]", inv: "[]", done: true }); };
    return { v, U, last: () => v.globals.window.pmUndo?.records.at(-1) ?? null };
};
// A command run as from the palette, its date box answered with `date`
const command = async (v, U, script, date, unit = "day") => {
    let prompt = null;
    v.plainday.DatePrompt.open = (title, onPick) => { prompt = { onPick }; return {}; };
    v.tick();
    await U.command(script, async () => {
        await v.plainday[script].invoke();
        if (!prompt) return;
        U.answered();
        await prompt.onPick(v.plainday.DatePrompt.result(date, unit), { close() {} });
    });
};

test("Schedule from a day: the record holds the note it ran from, the source note's write and the day it made; ⌘Z takes them back, ⇧⌘Z writes them again", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    const was = v.notes();
    await command(v, U, "Schedule", "2026-09-20");
    const after = v.notes();
    assert.match(after[day("2026-09-20")], /Send final copy/, "the day made");
    assert.match(after[COPY], /2026-09-20/, "the forward date followed");
    const rec = last();
    assert.equal(rec.name, "Schedule");
    assert.equal(rec.home, day("2026-09-17"));
    assert.equal(rec.state, "closed");
    assert.deepEqual([...rec.notes.keys()], [COPY], "the note it ran from is the editor's; the day made is taken whole");
    assert.deepEqual([...rec.made.keys()], [day("2026-09-20")]);
    await U.takeBack(rec);
    assert.equal(v.notes()[COPY], was[COPY]);
    assert.deepEqual(plain(v.trashed), [day("2026-09-20")]);
    assert.equal(v.notes()[day("2026-09-20")], undefined);
    await U.putBack(rec);
    assert.equal(v.notes()[COPY], after[COPY]);
    assert.equal(v.notes()[day("2026-09-20")], after[day("2026-09-20")], "made again as it was");
    assert.deepEqual(plain(v.notices.filter((n) => /^(Undo|Redo) left/.test(n))), []);
});

test("Schedule to a week whose folder isn't there: ⌘Z trashes the note, then the folder, ⇧⌘Z makes both again", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    await command(v, U, "Schedule", "2026-09-20", "week");
    const rec = last();
    const week = [...rec.made.keys()][0];
    assert.ok(week?.startsWith(`${PLANNER}/weeks/`), week);
    assert.deepEqual(plain(rec.folders), [`${PLANNER}/weeks`]);
    const text = v.notes()[week];
    await U.takeBack(rec);
    assert.deepEqual(plain(v.trashed), [week, `${PLANNER}/weeks`], "the note, then its folder");
    assert.equal(v.app.vault.getFolderByPath(`${PLANNER}/weeks`), null);
    await U.putBack(rec);
    assert.ok(v.app.vault.getFolderByPath(`${PLANNER}/weeks`));
    assert.equal(v.notes()[week], text);
});

test("a note changed since, where the command wrote, is left as it is, named; ⇧⌘Z leaves it too, and a made note changed since stays", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    await command(v, U, "Schedule", "2026-09-20");
    const rec = last();
    const copy = v.app.vault.getFileByPath(COPY), made = v.app.vault.getFileByPath(day("2026-09-20"));
    await v.app.vault.process(copy, (t) => t.replace(/- \[>\] Send final copy to Rafe/, "- [>] Send the final copy to Rafe"));
    await v.app.vault.process(made, (t) => `${t}- [ ] Something typed there\n`);
    const changed = v.notes();
    await U.takeBack(rec);
    assert.equal(v.notes()[COPY], changed[COPY]);
    assert.equal(v.notes()[day("2026-09-20")], changed[day("2026-09-20")]);
    assert.deepEqual(plain(v.notices.filter((n) => /^Undo left/.test(n))), ["Undo left Write brochure copy as it is: changed after Schedule", "Undo left 2026-09-20 as it is: changed after Schedule"]);
    await U.putBack(rec);
    assert.deepEqual(v.notes(), changed, "nothing written again where the undo wrote nothing");
});

test("Due date: the deadline it spreads to the task's other notes is recorded, and goes", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    const was = v.notes();
    await command(v, U, "DueDate", "2026-09-25");
    assert.notEqual(v.notes()[COPY], was[COPY], "the deadline spread");
    const rec = last();
    assert.equal(rec.name, "Due date");
    assert.ok(rec.notes.has(COPY));
    await U.takeBack(rec);
    assert.equal(v.notes()[COPY], was[COPY]);
});

test("nothing is recorded while the date box or a question waits, nor once the box closes without an answer", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    const copy = v.app.vault.getFileByPath(COPY);
    v.plainday.DatePrompt.open = () => ({});
    await U.command("Schedule", async () => {
        await v.plainday.Schedule.invoke();
        // A write meanwhile (the calendar sync, another pane): the box hasn't been answered
        await v.plainday.Schedule.rewrite(copy, (t) => `${t}- written while the box waits\n`);
    });
    assert.equal(last(), null, "a box closed with no answer keeps no record");
    await U.command("Schedule", async () => {
        U.answered();
        const resume = U.pause();
        await v.plainday.Schedule.rewrite(copy, (t) => `${t}- written while a question waits\n`);
        resume();
        await v.plainday.Schedule.rewrite(copy, (t) => `${t}- written after it\n`);
    });
    const rec = last();
    assert.match(rec.notes.get(COPY).before, /written while a question waits/);
    assert.doesNotMatch(rec.notes.get(COPY).before, /written after it/);
});

test("a command not on Undo's list, or with no note open in editing view, runs with no record", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    let ran = 0;
    await U.command("TimeReport", async () => { ran++; U.answered(); });
    assert.equal(ran, 1);
    assert.equal(last(), null);
    v.reading(true);
    await U.command("Schedule", async () => { ran++; U.answered(); });
    assert.equal(ran, 2);
    assert.equal(last(), null);
});

test("a tick: what CheckOff writes for it is recorded under it, and goes", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    const was = v.notes();
    // As CheckOff's listener runs a tick's jobs: within the record its first step opened, then closed
    const rec = U.open(Undo.TICK, day("2026-09-17"), "recording");
    await U.within(rec, () => v.click());
    await U.close(rec);
    assert.match(v.notes()[COPY], /- \[x\] Send final copy/);
    assert.equal(last(), rec);
    assert.deepEqual([...rec.notes.keys()], [COPY]);
    await U.takeBack(rec);
    assert.equal(v.notes()[COPY], was[COPY]);
});

test("the answer to a [>] box's question is recorded as what you picked, from the note you answered in", async () => {
    const open = `- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe`;
    const sent = "- [>] Send final copy to Rafe [[2026-09-18#^p7d2qe|9/18]] ^p7d2qe";
    const { v, U, last } = setUp({ notes: notes({ [day("2026-09-17")]: `${sent}\n`, [day("2026-09-18")]: `${open}\n`, [COPY]: copyNote(SOURCE.replace("2026-09-17#^p7d2qe|9/17", "2026-09-18#^p7d2qe|9/18")) }), open: day("2026-09-17"), at: 0 });
    const was = v.notes();
    await v.click({ answer: "Mark done" });
    const rec = last();
    assert.equal(rec.name, "Mark done");
    assert.equal(rec.home, day("2026-09-17"));
    assert.ok(rec.notes.size > 1, "it wrote in the task's other notes");
    // The note it ran from goes back through its own history on ⌘Z there; the others by their lines
    const after = v.notes();
    await U.takeBack(rec);
    for (const p of rec.notes.keys()) assert.equal(v.notes()[p], p === rec.home ? after[p] : was[p], p);
});

test("the note a command ran from has its text kept too, so ⌘Z in another note it wrote puts it back by its lines (OBS-393)", async () => {
    const open = `- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe`;
    const sent = "- [>] Send final copy to Rafe [[2026-09-18#^p7d2qe|9/18]] ^p7d2qe";
    const { v, U, last } = setUp({ notes: notes({ [day("2026-09-17")]: `${sent}\n`, [day("2026-09-18")]: `${open}\n`, [COPY]: copyNote(SOURCE.replace("2026-09-17#^p7d2qe|9/17", "2026-09-18#^p7d2qe|9/18")) }), open: day("2026-09-17"), at: 0 });
    const was = v.notes();
    await v.click({ answer: "Mark done" });
    const rec = last(), after = v.notes();
    assert.equal(rec.notes.get(rec.home)?.before, was[rec.home], "its text before the command");
    assert.equal(rec.notes.get(rec.home)?.after, after[rec.home], "and after");
    // ⌘Z in the task's note: it goes back through its own history, every other note by its lines
    await U.takeBack(rec, COPY);
    for (const p of rec.notes.keys()) assert.equal(v.notes()[p], p === COPY ? after[p] : was[p], p);
    await U.putBack(rec, COPY);
    assert.deepEqual(v.notes(), after);
    assert.deepEqual(plain(v.notices.filter((n) => /^(Undo|Redo) left/.test(n))), []);
});

test("a note ⇧⌘Z left as it was, changed since the undo, is left by the next ⌘Z too", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 1 });
    await command(v, U, "Schedule", "2026-09-20");
    const rec = last();
    await U.takeBack(rec);
    const copy = v.app.vault.getFileByPath(COPY);
    await v.app.vault.process(copy, (t) => t.replace("- [>] Send final copy to Rafe [[2026-09-17", "- [>] Send the final copy to Rafe [[2026-09-17"));
    await U.putBack(rec);
    const changed = v.notes()[COPY];
    assert.deepEqual(plain(v.notices.filter((n) => /^Redo left/.test(n))), ["Redo left Write brochure copy as it is: changed since the undo"]);
    await U.takeBack(rec);
    assert.equal(v.notes()[COPY], changed, "nothing taken back that the redo didn't write");
});

// ------------------------------------------------------------------ notes made and moved (OBS-391)

const PROJECT = "---\ntags: [project]\n---\n";
const OLD = "Projects/Old/Old.md", NEW = "Projects/New/New.md", NOTE = "Projects/Old/Write copy.md", MOVED = "Projects/New/Write copy.md";
const taskNote = (body = "") => `---\ntags: [task]\nparent: "[[Old]]"\n---\n${body}`;
const moving = () => ({
    [OLD]: `${PROJECT}## To Do\n\n- [x] Write copy [[Write copy|⋯]]\n- [ ] Stay here\n\n## Time Report\n`,
    [NEW]: `${PROJECT}## To Do\n\n- [ ] Already here\n\n## Time Report\n`,
    [NOTE]: taskNote("- [x] First draft\n- [>] Send final copy [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe\n"),
    [day("2026-09-11")]: "- [x] Copy: first draft [[Old|⭕]] [[Write copy|⋯]]\n\t- 3:00pm - 4:20pm\n",
    [day("2026-09-17")]: "- [ ] Send final copy [[Old|⭕]] [[Write copy#^p7d2qe|↗]] ^p7d2qe\n",
});
// A command run as from the palette, with no date box
const run = (U, script, fn) => U.command(script, fn);

test("Move to project on a task note: the record holds the move, the note's parent and its lines; ⌘Z there moves it back and puts every line back; ⇧⌘Z does it all again", async () => {
    const { v, U, last } = setUp({ notes: moving(), open: NOTE, at: 4 });
    const was = v.notes();
    await run(U, "MoveToProject", () => v.moveToProject(NEW));
    const after = v.notes();
    assert.match(after[MOVED], /parent: "\[\[New/);
    const rec = last();
    assert.equal(rec.name, "Move to project");
    assert.equal(rec.home, MOVED, "the note it ran from, where it is now");
    assert.deepEqual(plain(rec.moves), [{ from: NOTE, to: MOVED }]);
    assert.deepEqual([...rec.quiet.keys()], [MOVED], "its parent, kept out of its history");
    await U.takeBack(rec);
    assert.deepEqual(v.notes(), was);
    assert.equal(rec.home, NOTE);
    await U.putBack(rec);
    assert.deepEqual(v.notes(), after);
    assert.deepEqual(plain(v.notices.filter((n) => /^(Undo|Redo) left/.test(n))), []);
});

test("a moved note's old place taken: ⌘Z leaves the whole move as it is, its lines and parent too, and says why", async () => {
    const { v, U, last } = setUp({ notes: moving(), open: NOTE, at: 4 });
    await run(U, "MoveToProject", () => v.moveToProject(NEW));
    const rec = last();
    await v.app.vault.create(NOTE, "A new note where it was\n");
    const now = v.notes();
    await U.takeBack(rec);
    assert.deepEqual(v.notes(), now);
    assert.equal(rec.state, "closed", "still there to take back once the place is free");
    assert.deepEqual(plain(v.notices.filter((n) => /^Undo left/.test(n))), ["Undo left Move to project as it is: Projects/Old already has a note named Write copy"]);
});

test("Add project link on a day line: ⌘Z moves the task's note back, with its parent, and puts its lines back; ⇧⌘Z again", async () => {
    const { v, U, last } = setUp({ notes: moving(), open: day("2026-09-11"), at: 0 });
    const was = v.notes();
    await run(U, "AddProjectLink", () => v.addProjectLink(NEW));
    const after = v.notes();
    assert.equal(after[NOTE], undefined);
    const rec = last();
    assert.equal(rec.name, "Add project link");
    assert.deepEqual(plain(rec.moves), [{ from: NOTE, to: MOVED }]);
    // The day it ran from goes back through its own history on ⌘Z there; the rest by the record
    await U.takeBack(rec);
    for (const p of Object.keys(was)) assert.equal(v.notes()[p], p === rec.home ? after[p] : was[p], p);
    await U.putBack(rec);
    assert.deepEqual(v.notes(), after);
});

test("Move to project on a project: ⌘Z moves its whole folder back, its note's parent with it; ⇧⌘Z again", async () => {
    const AREA = "---\ntags: [area]\n---\n";
    const POSTER = "Projects/Personal/Block Party Poster/Block Party Poster.md";
    const notes = {
        "Projects/Personal/Personal.md": AREA, "Projects/Household/Household.md": AREA,
        [POSTER]: `---\ntags: [project]\nparent: "[[Personal]]"\n---\n## To Do\n\n- [ ] Pick the typefaces\n`,
        "Projects/Personal/Block Party Poster/Print it.md": `---\ntags: [task]\nparent: "[[Block Party Poster]]"\n---\n`,
    };
    const { v, U, last } = setUp({ notes, open: POSTER, at: 5 });
    const was = v.notes();
    await run(U, "MoveToProject", () => v.moveToProject("Projects/Household/Household.md"));
    const after = v.notes();
    const there = "Projects/Household/Block Party Poster/Block Party Poster.md";
    assert.match(after[there], /parent: "\[\[Household/, "its note's parent, set as it moved");
    const rec = last();
    assert.deepEqual(plain(rec.moves), [{ from: "Projects/Personal/Block Party Poster", to: "Projects/Household/Block Party Poster" }]);
    assert.equal(rec.home, there);
    await U.takeBack(rec);
    assert.deepEqual(v.notes(), was);
    await U.putBack(rec);
    assert.deepEqual(v.notes(), after);
});

test("Add note: ⌘Z puts the note it made in the trash, ⇧⌘Z makes it again", async () => {
    const { v, U, last } = setUp({ notes: moving(), open: day("2026-09-17"), at: 0 });
    await run(U, "AddTaskNote", () => v.addTaskNote());
    const made = "Projects/Old/Send final copy.md", text = v.notes()[made];
    assert.ok(text);
    const rec = last();
    assert.equal(rec.name, "Add note");
    assert.deepEqual([...rec.made.keys()], [made]);
    await U.takeBack(rec);
    assert.equal(v.notes()[made], undefined);
    assert.deepEqual(plain(v.trashed), [made]);
    await U.putBack(rec);
    assert.equal(v.notes()[made], text);
});

test("Convert to project: ⌘Z puts the project and its folder in the trash, ⇧⌘Z makes them again", async () => {
    const DAY = day("2026-09-18"), MADE = "Projects/Holiday Window Display/Holiday Window Display.md";
    const { v, U, last } = setUp({ notes: { "Projects/Freelance/Freelance.md": "---\ntags: [area]\n---\n", [DAY]: "- [ ] Sketch ideas for the Holiday Window Display\n" }, open: DAY, at: 0 });
    v.select(27, 49);
    await run(U, "ConvertToProject", () => v.plainday.ConvertToProject.invoke());
    const text = v.notes()[MADE];
    assert.ok(text);
    const rec = last();
    assert.equal(rec.name, "Convert to project");
    assert.deepEqual([...rec.made.keys()], [MADE]);
    assert.deepEqual([...rec.folders], ["Projects/Holiday Window Display"]);
    assert.equal(rec.looks.get(MADE), "project", "its look, for ⇧⌘Z");
    await U.takeBack(rec);
    assert.equal(v.notes()[MADE], undefined);
    assert.equal(v.app.vault.getFolderByPath("Projects/Holiday Window Display"), null, "its folder too");
    await U.putBack(rec);
    assert.equal(v.notes()[MADE], text);
});

test("New event log: ⌘Z takes the ⋯ off the day's line and puts the log in the trash, ⇧⌘Z puts both back", async () => {
    const D = day("2026-09-17"), LOG = "Inbox/2026-09-17 Kestrel standup.md";
    const was = "- [<] 9:00am\tKestrel standup ^e-q7m2xk\n\t- 9:20am\n- [ ] Send the invoice\n";
    // Run from a note with no editor open on the day, so the line is written the way a closed day is
    const { v, U, last } = setUp({ notes: { [D]: was, [MOVED]: taskNote() }, open: MOVED, at: 4 });
    await run(U, "NewEventLog", () => v.plainday.EventLog.make({ date: "2026-09-17", title: "Kestrel standup" }));
    const after = v.notes();
    assert.match(after[D], /Kestrel standup \[\[2026-09-17 Kestrel standup\|⋯\]\]/);
    assert.ok(after[LOG]);
    const rec = last();
    assert.equal(rec.name, "New event log");
    await U.takeBack(rec);
    assert.equal(v.notes()[D], was);
    assert.equal(v.notes()[LOG], undefined);
    await U.putBack(rec);
    assert.deepEqual(v.notes(), after);
});

test("Add note, then the new note changed: ⌘Z leaves it, with a notice naming it, and ⇧⌘Z makes no second note", async () => {
    const { v, U, last } = setUp({ notes: moving(), open: day("2026-09-17"), at: 0 });
    await run(U, "AddTaskNote", () => v.addTaskNote());
    const made = "Projects/Old/Send final copy.md";
    await v.app.vault.process(v.app.vault.getFileByPath(made), (t) => `${t}- typed since\n`);
    const kept = v.notes()[made];
    const rec = last();
    await U.takeBack(rec);
    assert.equal(v.notes()[made], kept);
    assert.deepEqual(plain(v.notices.filter((n) => /^Undo left/.test(n))), ["Undo left Send final copy as it is: changed after Add note"]);
    await U.putBack(rec);
    assert.equal(v.notes()[made], kept);
    assert.equal(Object.keys(v.notes()).filter((p) => p.includes("Send final copy")).length, 1);
});

// ------------------------------------------------------------------ notes a command made and opened (OBS-392)

test("New project, New area and New client: the record holds the note and folder made, Undo is told as the note opens, ⌘Z puts them in the trash, ⇧⌘Z makes them again; a client's folder stays (OBS-392)", async () => {
    const ENTITIES = "Reference/Entities/Kestrel Outfitters.md";
    // Each command's invoke() is ProjectNotes.create with its kind
    for (const [script, kind, name, made, folder] of [
        ["NewProject", "project", "Riverside Mural", "Projects/Riverside Mural/Riverside Mural.md", "Projects/Riverside Mural"],
        ["NewArea", "area", "Volunteering", "Projects/Volunteering/Volunteering.md", "Projects/Volunteering"],
        ["NewClient", "client", "Juniper Bakery", "Reference/Entities/Juniper Bakery.md", null],
    ]) {
        const { v, U, last } = setUp({ notes: { ...notes(), [ENTITIES]: "---\ntags:\n  - client\n---\n" }, open: day("2026-09-17"), at: 0 });
        v.plainday.Settings.get().folders.clients = [{ folder: "Reference/Entities", template: "" }];
        const p = v.plainday.ProjectNotes;
        p.ask = async () => name;
        p.askClient = async () => ({ name, folder: "Reference/Entities" });
        v.app.workspace.getLeaf = () => ({ openFile: async (f) => v.open(f.path, 0) });
        // What the note's opening tells Undo, which in Obsidian puts a step in its editor (plugin/test/undo.test.mjs)
        const told = [];
        U.opened = (leaf, file, by) => told.push({ path: file.path, by, recording: U.live()?.name ?? null });
        const was = v.notes();
        await U.command(script, () => p.create(kind));
        const after = v.notes();
        assert.ok(after[made], `${script} made ${made}`);
        const rec = last();
        assert.equal(rec.name, Undo.COMMANDS[script]);
        assert.deepEqual([...rec.made.keys()], [made]);
        assert.deepEqual([...rec.folders], folder ? [folder] : [], "a client goes into a folder that's there");
        assert.equal(rec.looks.get(made) ?? null, kind === "client" ? null : kind, "a folder's look, for ⇧⌘Z");
        assert.deepEqual(told, [{ path: made, by: "ProjectNotes", recording: Undo.COMMANDS[script] }], "told while the command records");
        await U.takeBack(rec);
        assert.deepEqual(v.notes(), was);
        if (folder) assert.equal(v.app.vault.getFolderByPath(folder), null, "its folder too");
        assert.ok(v.app.vault.getFolderByPath("Reference/Entities"));
        await U.putBack(rec);
        assert.deepEqual(v.notes(), after);
        if (folder) assert.ok(v.app.vault.getFolderByPath(folder));
    }
});

test("New project's name box closed: nothing is recorded (OBS-392)", async () => {
    const { v, U, last } = setUp({ notes: notes(), open: day("2026-09-17"), at: 0 });
    v.plainday.ProjectNotes.ask = async () => null;
    await U.command("NewProject", () => v.plainday.ProjectNotes.create("project"));
    assert.equal(last(), null);
});
