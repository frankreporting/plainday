// A subtask finished under its task on its day reopens from any of its lines, where it is (OBS-364): a nested line
// on a day ending in a subtask's ID is that subtask's line there, whatever its box. The test plan's steps on the
// demo's own notes, in its order, then the cases around them on invented notes. The real scripts on the stand-in
// vault, with the task checks after each step. Run from the vault root:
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
const demo = () => ({ ...read("Projects"), ...read("Inbox"), ...read("Reference") });
const day = (d) => `${PLANNER}/days/${d}.md`;
const plain = (x) => JSON.parse(JSON.stringify(x));
const idOf = (line) => line.match(/\^([a-z0-9]+)$/)[1];
const BUTTONS = ["Do nothing", "Cancel it", "Mark done"];
const BROCHURE = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const HOMEPAGE = "Projects/Freelance/Kestrel Outfitters 2026/Homepage build - category pages.md";
const HERO = "Pick a hero image for each category";
const scenario = (name, fn) => {
    for (const lag of [false, true]) test(`${name}${lag ? " (the cache a command behind)" : ""}`, () => fn({ lag }));
};
// The marks on nested lines the report lists (rules 5 and 15)
const nestedMarks = (v) => {
    const tr = v.plainday.TimeReport, tasks = v.plainday.TaskIds;
    const notes = Object.entries(v.notes()).filter(([p]) => tasks.inSystem(v.app.vault.getFileByPath(p))).map(([p, text]) => ({ path: p, text, kind: tasks.kindOf(v.app.vault.getFileByPath(p)) }));
    return plain(tr.subTaskProblems(notes, tasks.constructor).map((l) => `${l.path}:${l.line}`));
};
const lines = (v, p) => (v.notes()[p] ?? "").split("\n");
const tools = (v) => ({
    line: (p, text) => (v.notes()[p] ?? "").split("\n").find((l) => l.includes(text)),
    go: (p, text) => { assert.notEqual(v.lineOf(p, text), -1, `${p}: ${text}`); v.open(p, v.lineOf(p, text)); },
    mine: (ids) => v.check().filter((x) => ids.includes(x.id)),
});

scenario("OBS-364's QA steps on the demo, in order", async ({ lag }) => {
    const v = standIn({ notes: demo(), today: "2026-09-20", lag });
    const { line, go, mine } = tools(v);
    const D17 = day("2026-09-17"), D21 = day("2026-09-21"), D22 = day("2026-09-22"), D23 = day("2026-09-23");
    const before = v.problems();
    const sent = (id) => `${HERO} [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages#^${id}|↗]] ^${id}`;

    // 1. Setting up: sent to 9/19, then finished on 9/17, under its task
    go(D17, HERO);
    await v.schedule("2026-09-19");
    const id = idOf(line(D17, HERO));
    go(D17, HERO);
    await v.click({ answer: "Mark done" });
    const under = (box, to = null) => `\t- [${box}] ${HERO} ${to ? `[[2026-09-${to}#^${id}|9/${to}]] ` : ""}^${id}`;
    const note = (box, to) => `- [${box}] ${HERO} [[2026-09-${to}#^${id}|9/${to}]] ^${id}`;
    assert.equal(line(D17, HERO), under("x"));
    assert.equal(line(HOMEPAGE, HERO), note("x", 17));

    // 2. Unticking the nested line: it opens where it is, and nothing else moves
    go(D17, HERO);
    assert.equal(await v.click(), null, "no question");
    assert.equal(line(D17, HERO), under(" "));
    assert.ok(lines(v, D17)[v.lineOf(D17, HERO) - 1].startsWith("- [ ] Homepage build: category pages"), "still under its task");
    assert.equal(line(HOMEPAGE, HERO), note(">", 17));
    assert.equal(line(day("2026-09-20"), HERO), undefined, "nothing on today");
    assert.deepEqual(plain(v.notices), []);
    assert.deepEqual(mine([id]), []);
    assert.deepEqual(nestedMarks(v), []);
    // Ticked again, both are done; then unticked once more
    go(D17, HERO);
    await v.click();
    assert.equal(line(D17, HERO), under("x"));
    assert.equal(line(HOMEPAGE, HERO), note("x", 17));
    go(D17, HERO);
    await v.click();
    assert.equal(line(HOMEPAGE, HERO), note(">", 17));

    // 3. Unticking its line in the task note
    go(D17, HERO);
    await v.click();
    assert.equal(line(HOMEPAGE, HERO), note("x", 17));
    go(HOMEPAGE, HERO);
    assert.equal(await v.click(), null);
    assert.equal(line(HOMEPAGE, HERO), note(">", 17));
    assert.equal(line(D17, HERO), under(" "));
    assert.deepEqual(mine([id]), []);

    // 4. Schedule on the reopened line
    go(D17, HERO);
    assert.equal(await v.schedule("2026-09-21"), "Scheduled for Thu 9/17. Move it to");
    assert.equal(line(D17, HERO), under(">", 21));
    assert.equal(line(D21, HERO), `- [ ] ${sent(id)}`);
    assert.equal(line(HOMEPAGE, HERO), note(">", 21));
    assert.equal(lines(v, HOMEPAGE).filter((l) => l.includes(HERO)).length, 1, "no second line in the note");
    assert.deepEqual(plain(v.notices), []);
    assert.deepEqual(mine([id]), []);

    // 5. Schedule on its line in the task note, while it's finished under its task
    go(D17, HERO);
    await v.click({ answer: "Mark done" });
    assert.equal(line(D17, HERO), under("x"));
    assert.equal(line(D21, HERO), undefined, "9/21's line came off");
    go(HOMEPAGE, HERO);
    assert.equal(await v.schedule("2026-09-22"), "Done on Thu 9/17. Reopen it on");
    assert.equal(line(D22, HERO), `- [ ] ${sent(id)}`);
    assert.equal(line(D17, HERO), under(">", 22));
    assert.equal(line(HOMEPAGE, HERO), note(">", 22));
    assert.deepEqual(mine([id]), []);

    // 6. A click on another of its [>] lines: 9/22 keeps a [>] line with its time
    v.tick();
    await v.app.vault.process(v.file(D22), (t) => t.replace(/(Pick a hero image.*)$/m, "$1\n\t- 10:00am - 10:30am"));
    v.tick();
    go(D22, HERO);
    await v.schedule("2026-09-23");
    go(D17, HERO);
    const warned = await v.click({ answer: "Mark done" });
    assert.match(warned.words, /^Time is logged on it as late as Tue 9\/22\. /);
    assert.equal(line(D23, HERO), undefined, "9/23's line came off");
    go(D17, HERO);
    await v.click();
    assert.equal(line(D17, HERO), under(" "));
    const kept = `- [>] ${HERO} [[Kestrel Outfitters 2026|⭕]] [[2026-09-17#^${id}|9/17]] [[Homepage build - category pages#^${id}|↗]] ^${id}`;
    assert.equal(line(D22, HERO), kept);
    go(D22, HERO);
    const open = await v.click({ answer: "Mark done" });
    assert.deepEqual(plain(open), { title: "This task is scheduled for Thu 9/17. What would you like to do?", buttons: BUTTONS, cta: "Mark done" });
    assert.equal(line(D17, HERO), under("x"));
    assert.equal(line(HOMEPAGE, HERO), note("x", 17));
    assert.equal(line(D22, HERO), kept);
    assert.equal(lines(v, D22)[v.lineOf(D22, HERO) + 1], "\t- 10:00am - 10:30am");
    go(D22, HERO);
    const state = v.notes();
    const done = await v.click({ answer: "Do nothing" });
    assert.deepEqual(plain(done), { title: "This task was completed on Thu 9/17. What would you like to do?", buttons: ["Do nothing", "Reopen today"], cta: "Do nothing" });
    assert.deepEqual(v.notes(), state);
    assert.deepEqual(mine([id]), []);

    // 7. Canceled, and a block ID of your own
    go(D17, HERO);
    await v.box("-");
    assert.equal(line(D17, HERO), under("-"));
    assert.equal(line(HOMEPAGE, HERO), note("-", 17));
    v.tick();
    await v.app.vault.process(v.file(D17), (t) => t.replace(/(\t- \[-\] Pick a hero image.*)$/m, "$1\n\t- [x] Sand the ends ^myown1"));
    v.tick();
    const others = () => Object.fromEntries(Object.entries(v.notes()).filter(([p]) => p !== D17));
    const rest = others();
    go(D17, "Sand the ends");
    assert.equal(await v.click(), null);
    assert.equal(line(D17, "Sand the ends"), "\t- [ ] Sand the ends ^myown1");
    assert.deepEqual(others(), rest, "only its box changes");
    assert.deepEqual(plain(v.notices), []);

    // 8. A task's own done line, as before, and the report
    go(BROCHURE, "Revisions from Rafe");
    await v.click();
    assert.equal(line(BROCHURE, "Revisions from Rafe"), "- [>] Revisions from Rafe [[2026-09-16#^r3v1sn|9/16]] ^r3v1sn");
    assert.equal(line(day("2026-09-16"), "Revisions from Rafe"), "- [ ] Revisions from Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^r3v1sn|↗]] ^r3v1sn");
    assert.deepEqual(v.check(), []);
    assert.deepEqual(v.problems(), before);
    assert.deepEqual(nestedMarks(v), []);
});

// ------------------------------------------------------------------ around the steps, on invented notes

const KES = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const D17 = day("2026-09-17"), D19 = day("2026-09-19");
const NOTES = {
    [KES]: "---\ntags: [project]\n---\n",
    [D17]: ["- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]", `\t- [ ] ${HERO}`, "\t- [ ] Write the category blurbs", ""].join("\n"),
};
// A subtask sent to 9/19 and finished on 9/17, under its task; with `time`, 9/19 keeps a [>] line with time
const finished = async ({ lag, time = false, today = "2026-09-20" }) => {
    const v = standIn({ notes: NOTES, open: D17, at: 1, today, lag });
    await v.schedule("2026-09-19");
    const id = idOf(lines(v, D17)[1]);
    if (time) {
        await v.app.vault.process(v.file(D19), (s) => s.replace(/(Pick a hero image.*)$/m, "$1\n\t- 10:00am - 10:30am"));
        v.tick();
    }
    v.open(D17, 1);
    await v.click({ answer: "Mark done" });
    assert.equal(lines(v, D17)[1], `\t- [x] ${HERO} ^${id}`);
    v.notices.length = 0;
    return { v, id };
};
const sentLine = (id, box = " ") => `- [${box}] ${HERO} [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages#^${id}|↗]] ^${id}`;

scenario("Reopen today, from another of its [>] lines while it's finished under its task: a line sent from its task's note goes to today, and the nested line is [>], naming today", async ({ lag }) => {
    const { v, id } = await finished({ lag, time: true });
    v.open(D19, v.lineOf(D19, HERO));
    const asked = await v.click({ answer: "Reopen today" });
    assert.equal(asked.title, "This task was completed on Thu 9/17. What would you like to do?");
    assert.equal(v.notes()[day("2026-09-20")].trim(), sentLine(id));
    assert.equal(lines(v, D17)[1], `\t- [>] ${HERO} [[2026-09-20#^${id}|9/20]] ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] ${HERO} [[2026-09-20#^${id}|9/20]] ^${id}`));
    assert.equal(lines(v, D19)[0], `- [>] ${HERO} [[Kestrel Outfitters 2026|⭕]] [[2026-09-17#^${id}|9/17]] [[Homepage build - category pages#^${id}|↗]] ^${id}`, "9/19 keeps naming the day it went to from there");
    assert.deepEqual(plain(v.notices), ["Reopened on 9/20"]);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
});

scenario("Schedule on another of its [>] lines while it's open under its task: a copy of that line goes, and the nested line is [>], naming the new day", async ({ lag }) => {
    const { v, id } = await finished({ lag, time: true });
    v.open(D17, 1);
    await v.click();
    v.open(D19, v.lineOf(D19, HERO));
    assert.equal(await v.schedule("2026-09-22"), "Scheduled for Thu 9/17. Move it to");
    assert.equal(v.notes()[day("2026-09-22")].trim(), sentLine(id));
    assert.equal(lines(v, D17)[1], `\t- [>] ${HERO} [[2026-09-22#^${id}|9/22]] ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] ${HERO} [[2026-09-22#^${id}|9/22]] ^${id}`));
    assert.deepEqual(v.check(), []);
});

scenario("scheduled onto the day it's under its task on, nothing moves: a finished one opens where it is, and an open one is already there", async ({ lag }) => {
    const { v, id } = await finished({ lag });
    v.open(HOMEPAGE, v.lineOf(HOMEPAGE, HERO));
    await v.schedule("2026-09-17");
    assert.equal(lines(v, D17)[1], `\t- [ ] ${HERO} ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] ${HERO} [[2026-09-17#^${id}|9/17]] ^${id}`));
    assert.deepEqual(plain(v.notices), ["Reopened on 9/17"]);
    const state = v.notes();
    v.open(D17, 1);
    await v.schedule("2026-09-17");
    assert.deepEqual(v.notes(), state);
    assert.equal(v.notices.at(-1), "Already on 9/17");
    assert.deepEqual(v.check(), []);
});

scenario("Task Status sets another of its [>] lines done while it's open under its task: it's finished under its task, and that line stays [>]", async ({ lag }) => {
    const { v, id } = await finished({ lag, time: true });
    v.open(D17, 1);
    await v.click();
    v.open(D19, v.lineOf(D19, HERO));
    const kept = lines(v, D19)[0];
    await v.box("x");
    assert.equal(lines(v, D19)[0], kept);
    assert.equal(lines(v, D17)[1], `\t- [x] ${HERO} ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [x] ${HERO} [[2026-09-17#^${id}|9/17]] ^${id}`));
    assert.deepEqual(v.check(), []);
});

scenario("Mark done from its line in its task's note while it's open under its task finishes it there", async ({ lag }) => {
    const { v, id } = await finished({ lag });
    v.open(D17, 1);
    await v.click();
    v.open(HOMEPAGE, v.lineOf(HOMEPAGE, HERO));
    const asked = await v.click({ answer: "Cancel it" });
    assert.deepEqual(plain(asked), { title: "This task is scheduled for Thu 9/17. What would you like to do?", buttons: BUTTONS, cta: "Mark done" });
    assert.equal(lines(v, D17)[1], `\t- [-] ${HERO} ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [-] ${HERO} [[2026-09-17#^${id}|9/17]] ^${id}`));
    assert.deepEqual(v.check(), []);
});

scenario("in reading view, a click on the finished nested box opens it where it is, and its note's line is [>]", async ({ lag }) => {
    const { v, id } = await finished({ lag });
    v.open(D17, 1);
    v.reading();
    const { asked, left } = await v.readClick();
    assert.equal(asked, null);
    assert.equal(left, false, "CheckOff makes the change itself");
    assert.equal(lines(v, D17)[1], `\t- [ ] ${HERO} ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] ${HERO} [[2026-09-17#^${id}|9/17]] ^${id}`));
    assert.deepEqual(v.check(), []);
});

scenario("its task scheduled on while the subtask is open under it takes the subtask along, as any open nested task, and its note's line names the new day (OBS-373)", async ({ lag }) => {
    const { v, id } = await finished({ lag });
    v.open(D17, 1);
    await v.click();
    v.open(D17, 0);
    await v.schedule("2026-09-18");
    assert.equal(v.notes()[D17].trim(), "", "nothing keeps its task on 9/17");
    assert.ok(v.notes()[day("2026-09-18")].includes(`\t- [ ] ${HERO} ^${id}`));
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] ${HERO} [[2026-09-18#^${id}|9/18]] ^${id}`), v.notes()[HOMEPAGE]);
    assert.deepEqual(v.check(), []);
});

scenario("a project change on a subtask open under its task moves it out as a task of its own, as it moves a [>] one", async ({ lag }) => {
    const OTHER = "Projects/Freelance/Pinecrest/Pinecrest.md";
    const { v, id } = await finished({ lag });
    await v.app.vault.create(OTHER, "---\ntags: [project]\n---\n");
    v.tick();
    v.open(D17, 1);
    await v.click();
    v.open(D17, 1);
    await v.addProjectLink(OTHER, "move");
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
    assert.equal(lines(v, D17).filter((l) => l.includes(HERO)).length, 1);
    assert.match(lines(v, D17).find((l) => l.includes(HERO)), new RegExp(`^- \\[ \\] ${HERO} \\[\\[Pinecrest\\|⭕\\]\\].* \\^${id}$`), "at the left edge, in its new project");
});

// From the review: a block ID of your own, never sent, repeated on another day (a checklist copied with its ID)
scenario("a block ID of your own on nested lines on two days ties nothing together: Schedule on one sends it as any nested task, and the other day is left alone", async ({ lag }) => {
    const routine = "- [ ] Morning routine [[Kestrel Outfitters 2026|⭕]]\n\t- [ ] Stretch ^step01\n";
    const D18 = day("2026-09-18");
    const v = standIn({ notes: { [KES]: NOTES[KES], [D17]: routine, [D18]: routine }, open: D17, at: 1, lag });
    assert.equal(await v.schedule("2026-09-21"), "Schedule for");
    assert.equal(v.notes()[D18], routine);
    const id = idOf(lines(v, D17)[1]);
    assert.notEqual(id, "step01", "an ID another note has gives way to a new one");
    assert.equal(lines(v, D17)[1], `\t- [>] Stretch [[2026-09-21#^${id}|9/21]] ^${id}`);
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [ ] Stretch [[Kestrel Outfitters 2026|⭕]] [[Morning routine#^${id}|↗]] ^${id}`);
});

scenario("Schedule on a task at the left edge leaves a nested line on another day with the same block ID alone, open or finished, while that ID was never sent", async ({ lag }) => {
    for (const box of [" ", "x"]) {
        const D18 = day("2026-09-18"), other = `- [ ] Morning routine [[Kestrel Outfitters 2026|⭕]]\n\t- [${box}] Stretch ^step01\n`;
        const v = standIn({ notes: { [KES]: NOTES[KES], [D17]: "- [ ] Stretch [[Kestrel Outfitters 2026|⭕]] ^step01\n", [D18]: other }, open: D17, at: 0, lag });
        await v.schedule("2026-09-21");
        assert.equal(v.notes()[D18], other, JSON.stringify(box));
        assert.equal(v.notes()[day("2026-09-21")].trim(), "- [ ] Stretch [[Kestrel Outfitters 2026|⭕]] ^step01");
    }
});

test("TaskIds.reopenIn: with a forward date, a nested line on a day ending in the ID becomes [>] with it, open or finished; without one, only top-level done lines", () => {
    const v = standIn({ notes: {} });
    const T = v.plainday.TaskIds.constructor;
    const text = "- [ ] Task\n\t- [x] Sub ^abc123\n\t- [ ] Other ^zzz999\n- [x] Sub [[P|⭕]] ^abc123\n- [ ] Task two\n\t- [/] Sub ^abc123\r";
    assert.equal(T.reopenIn(text, "abc123").text, text.replace("- [x] Sub [[P|⭕]]", "- [>] Sub [[P|⭕]]"));
    const fwd = "[[2026-09-21#^abc123|9/21]]";
    assert.equal(T.reopenIn(text, "ABC123", { forward: fwd }).text, `- [ ] Task\n\t- [>] Sub ${fwd} ^abc123\n\t- [ ] Other ^zzz999\n- [>] Sub [[P|⭕]] ^abc123\n- [ ] Task two\n\t- [>] Sub ${fwd} ^abc123\r`);
    assert.equal(T.reopenIn("- [ ] Task\n\t- [>] Sub [[2026-09-19#^abc123|9/19]] ^abc123", "abc123", { forward: fwd }).changed, false, "a day's [>] line keeps naming where it went from there");
});

test("Schedule.holdsDayLine: a nested [>] or finished line ending in an ID keeps its parent on its day; an open one doesn't", () => {
    const v = standIn({ notes: {} });
    const S = v.plainday.Schedule.constructor;
    const nest = (sub) => ["- [ ] Task", sub, "\t- [ ] Step"];
    assert.equal(S.holdsDayLine(nest("\t- [>] Sub [[2026-09-19#^abc123|9/19]] ^abc123"), 0, 2), true);
    assert.equal(S.holdsDayLine(nest("\t- [x] Sub ^abc123"), 0, 2), true);
    assert.equal(S.holdsDayLine(nest("\t- [ ] Sub ^abc123"), 0, 2), false);
    assert.equal(S.holdsDayLine(nest("\t- [/] Sub ^abc123"), 0, 2), false);
});
