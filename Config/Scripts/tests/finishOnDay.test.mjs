// Mark done or Cancel it on a day's [>] line finishes the task on that day and takes it off later days (OBS-353):
// the test plan's steps on the demo's own notes, in its order, then the cases around them on invented notes. The real
// scripts on the stand-in vault, with the task checks after each step. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { standIn, PLANNER } from "./standInVault.mjs";
import { loadClass, withWindow } from "../../../plugin/classShape.mjs";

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
const WORDS = "Marking it canceled or done here will also unschedule it from future dates. What would you like to do?";
const POSTER = "Projects/Personal/Block Party Poster/Block Party Poster.md";
const BROCHURE = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const HOMEPAGE = "Projects/Freelance/Kestrel Outfitters 2026/Homepage build - category pages.md";
const GARDEN = "Projects/Personal/Garden Club Newsletter/Garden Club Newsletter.md";
const MONTH = `${PLANNER}/months/2026-09.md`;
const scenario = (name, fn) => {
    for (const lag of [false, true]) test(`${name}${lag ? " (the cache a command behind)" : ""}`, () => fn({ lag }));
};

scenario("OBS-353's QA steps on the demo, in order", async ({ lag }) => {
    const v = standIn({ notes: demo(), today: "2026-09-20", lag });
    const line = (p, text) => (v.notes()[p] ?? "").split("\n").find((l) => l.includes(text));
    const go = (p, text) => { assert.notEqual(v.lineOf(p, text), -1, `${p}: ${text}`); v.open(p, v.lineOf(p, text)); };
    const mine = (ids) => v.check().filter((x) => ids.includes(x.id));
    const D17 = day("2026-09-17");

    // 1. A task worked on 9/17 and open on 9/19: the question, Do nothing, then Mark done
    const typefaces = "- [>] Block party poster: pick the typefaces [[Block Party Poster|⭕]] [[2026-09-19#^t4pf9x|9/19]] ^t4pf9x";
    assert.equal(line(D17, "pick the typefaces"), typefaces, "the sample line");
    go(D17, "pick the typefaces");
    const before = v.notes();
    const asked = await v.click({ answer: "Do nothing" });
    assert.deepEqual(plain(asked), { title: "This task is scheduled for Sat 9/19.", words: WORDS, buttons: BUTTONS, cta: "Mark done" });
    assert.deepEqual(v.notes(), before, "Do nothing changes nothing");
    go(D17, "pick the typefaces");
    await v.click({ answer: "Mark done" });
    const d17 = v.notes()[D17].split("\n"), at = d17.findIndex((l) => l.includes("pick the typefaces"));
    assert.deepEqual(d17.slice(at, at + 3), ["- [x] Block party poster: pick the typefaces [[Block Party Poster|⭕]] ^t4pf9x", "\t- 8:00pm - 9:00pm", "\t- [ ] Try a serif for the headline"]);
    assert.equal(line(day("2026-09-19"), "typefaces"), undefined);
    assert.ok(v.notes()[day("2026-09-19")].includes("## Notes"), "the rest of 9/19 stays");
    assert.deepEqual(plain(v.notices), []);
    assert.deepEqual(mine(["t4pf9x"]), []);

    // 2. Time on later days: the warning, then Cancel it
    const order = (box, fwd) => `- [${box}] Order the poster prints [[Block Party Poster|⭕]] ${fwd ? `[[${fwd}#^or4prt|${fwd.slice(6).replace("-", "/").replace(/^0/, "")}]] ` : ""}^or4prt`;
    // Written as a script would, once the editor has saved
    v.tick();
    await v.app.vault.process(v.file(D17), (t) => `${t}${order(">", "2026-09-18")}\n\t- 6:00am - 6:30am\n`);
    await v.app.vault.process(v.file(day("2026-09-18")), (t) => `${t}${order(">", "2026-09-21")}\n\t- 6:00am - 6:45am\n`);
    await v.app.vault.create(day("2026-09-21"), `${order("/")}\n\t- 7:00am - 7:30am\n\t- [ ] Ask the print shop for a proof\n`);
    v.tick();
    go(D17, "Order the poster prints");
    const warned = await v.click({ answer: "Cancel it" });
    assert.deepEqual(plain(warned), { title: "This task is scheduled for Mon 9/21.", words: `Time is logged on it as late as Mon 9/21. ${WORDS}`, buttons: BUTTONS, cta: "Do nothing" });
    assert.ok(v.notes()[D17].endsWith(`${order("-")}\n\t- 6:00am - 6:30am\n\t- [ ] Ask the print shop for a proof\n`), v.notes()[D17]);
    assert.ok(v.notes()[day("2026-09-18")].endsWith(`${order(">", "2026-09-21")}\n\t- 6:00am - 6:45am\n`), "9/18 keeps its line, still naming 9/21");
    assert.equal(v.notes()[day("2026-09-21")], `${order(">", "2026-09-17")}\n\t- 7:00am - 7:30am\n`, "9/21 keeps a [>] line with its time, naming 9/17");
    assert.deepEqual(mine(["or4prt"]), []);

    // 3. A task with a line in a note
    go(D17, "Send final copy to Rafe");
    const e = v.app.workspace.activeLeaf.view.editor, rafe = v.lineOf(D17, "Send final copy to Rafe");
    e.replaceRange("\n\t- 11:00am - 11:30am", { line: rafe, ch: e.getLine(rafe).length });
    go(D17, "Send final copy to Rafe");
    await v.schedule("2026-09-21");
    go(D17, "Send final copy to Rafe");
    await v.click({ answer: "Mark done" });
    assert.equal(line(D17, "Send final copy"), "- [x] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe");
    assert.equal(v.notes()[D17].split("\n")[v.lineOf(D17, "Send final copy") + 1], "\t- 11:00am - 11:30am");
    assert.equal(line(day("2026-09-21"), "Send final copy"), undefined);
    assert.equal(line(BROCHURE, "Send final copy"), "- [x] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe");
    assert.deepEqual(mine(["p7d2qe"]), []);

    // 4. Setting up a subtask
    go(D17, "Pick a hero image for each category");
    await v.schedule("2026-09-19");
    const hero = line(D17, "Pick a hero image"), id = idOf(hero);
    assert.equal(hero, `\t- [>] Pick a hero image for each category [[2026-09-19#^${id}|9/19]] ^${id}`);
    assert.ok(line(day("2026-09-19"), "Pick a hero image").startsWith("- [ ] Pick a hero image for each category"));

    // 5. A subtask's line under its task
    go(D17, "Pick a hero image for each category");
    const sub = await v.click({ answer: "Mark done" });
    assert.equal(sub.title, "This task is scheduled for Sat 9/19.");
    assert.equal(sub.words, WORDS);
    const after = v.notes()[D17].split("\n"), h = after.findIndex((l) => l.includes("Pick a hero image"));
    assert.ok(after[h - 1].startsWith("- [ ] Homepage build: category pages"), "it stays under its task");
    assert.equal(after[h], `\t- [x] Pick a hero image for each category ^${id}`);
    assert.equal(line(day("2026-09-19"), "Pick a hero image"), undefined);
    assert.equal(line(HOMEPAGE, "Pick a hero image"), `- [x] Pick a hero image for each category [[2026-09-17#^${id}|9/17]] ^${id}`);
    assert.deepEqual(mine([id]), []);

    // 7. A [>] line in a note keeps its question, and Mark done there finishes the task where it is
    go(GARDEN, "Collect member photos for the October issue");
    const note = await v.click({ answer: "Mark done" });
    assert.deepEqual(plain(note), { title: "This task is scheduled for Sep. 2026. What would you like to do?", buttons: BUTTONS, cta: "Mark done" });
    assert.match(line(MONTH, "Collect member photos"), /^- \[x\] /);
    assert.match(line(GARDEN, "Collect member photos"), /^- \[x\] .*\[\[2026-09#\^\w+\|Sep\. 2026\]\] \^\w+$/);

    // 8. Nothing listed for any of them
    assert.deepEqual(v.check(), []);
    assert.deepEqual(v.problems(), []);
    assert.deepEqual(plain(v.notices), []);
});

// ------------------------------------------------------------------ around the steps, on invented notes

const WEEK = `${PLANNER}/weeks/2026w38.md`;
const KITE = "Projects/Personal/Kite Festival/Kite Festival.md";
const kite = (box, rest = "") => `- [${box}] Glue the kite spars [[Kite Festival|⭕]] ${rest}^k1t3sp`;

scenario("the warning names the latest later day with time, not the day clicked", async ({ lag }) => {
    // Worked on 9/14 and 9/15, open on 9/18 with nothing under it
    const notes = {
        [KITE]: "---\ntags: [project]\n---\n",
        [day("2026-09-14")]: `${kite(">", "[[2026-09-15#^k1t3sp|9/15]] ")}\n\t- 9:00am - 9:30am\n`,
        [day("2026-09-15")]: `${kite(">", "[[2026-09-18#^k1t3sp|9/18]] ")}\n\t- 9:00am - 9:30am\n`,
        [day("2026-09-18")]: `${kite("/")}\n`,
    };
    let v = standIn({ notes, open: day("2026-09-14"), at: 0, lag });
    let asked = await v.click({ answer: "Do nothing" });
    assert.equal(asked.words, `Time is logged on it as late as Tue 9/15. ${WORDS}`);
    assert.equal(asked.cta, "Do nothing");
    // From 9/15 itself: no later day has time
    v = standIn({ notes, open: day("2026-09-15"), at: 0, lag });
    asked = await v.click({ answer: "Mark done" });
    assert.equal(asked.words, WORDS);
    assert.equal(asked.cta, "Mark done");
    assert.equal(v.notes()[day("2026-09-15")], `${kite("x")}\n\t- 9:00am - 9:30am\n`);
    assert.equal(v.notes()[day("2026-09-14")], notes[day("2026-09-14")], "the earlier day keeps naming 9/15");
    assert.equal(v.notes()[day("2026-09-18")].trim(), "");
    assert.deepEqual(v.check(), []);
});

scenario("a task open in a weekly note comes back whole; a day in between names the day clicked once the day it named loses the line", async ({ lag }) => {
    const notes = {
        [KITE]: "---\ntags: [project]\n---\n",
        [day("2026-09-14")]: `${kite(">", "[[2026-09-15#^k1t3sp|9/15]] ")}\n\t- 9:00am - 9:30am\n`,
        [day("2026-09-15")]: `${kite(">", "[[2026w38#^k1t3sp|Wk of 9/13]] ")}\n\t- 9:00am - 9:30am\n`,
        [WEEK]: `${kite("/")}\n\t- [ ] Buy more glue\n\t- The craft shop opens at ten\n`,
    };
    const v = standIn({ notes, open: day("2026-09-14"), at: 0, lag });
    await v.click({ answer: "Mark done" });
    assert.equal(v.notes()[day("2026-09-14")], `${kite("x")}\n\t- 9:00am - 9:30am\n\t- [ ] Buy more glue\n\t- The craft shop opens at ten\n`);
    assert.equal(v.notes()[WEEK].trim(), "");
    assert.equal(v.notes()[day("2026-09-15")], `${kite(">", "[[2026-09-14#^k1t3sp|9/14]] ")}\n\t- 9:00am - 9:30am\n`, "9/15 named the week, which lost the line");
    assert.deepEqual(v.check(), []);
});

scenario("a [>] line on a week keeps the question as it was, and Mark done finishes the task where it's open", async ({ lag }) => {
    const notes = { [KITE]: "---\ntags: [project]\n---\n", [WEEK]: `${kite(">", "[[2026-09-18#^k1t3sp|9/18]] ")}\n`, [day("2026-09-18")]: `${kite(" ")}\n` };
    const v = standIn({ notes, open: WEEK, at: 0, lag });
    const asked = await v.click({ answer: "Mark done" });
    assert.deepEqual(plain(asked), { title: "This task is scheduled for Fri 9/18. What would you like to do?", buttons: BUTTONS, cta: "Mark done" });
    assert.equal(v.notes()[WEEK], notes[WEEK]);
    assert.equal(v.notes()[day("2026-09-18")], `${kite("x")}\n`);
});

scenario("in reading view a click on a day's [>] box asks the same question, and Mark done finishes it there", async ({ lag }) => {
    const notes = { [KITE]: "---\ntags: [project]\n---\n", [day("2026-09-14")]: `${kite(">", "[[2026-09-18#^k1t3sp|9/18]] ")}\n\t- 9:00am - 9:30am\n`, [day("2026-09-18")]: `${kite(" ")}\n` };
    const v = standIn({ notes, open: day("2026-09-14"), at: 0, lag });
    v.reading();
    const { asked } = await v.readClick({ answer: "Mark done" });
    assert.equal(asked.title, "This task is scheduled for Fri 9/18.");
    assert.equal(asked.words, WORDS);
    assert.equal(v.notes()[day("2026-09-14")], `${kite("x")}\n\t- 9:00am - 9:30am\n`);
    assert.equal(v.notes()[day("2026-09-18")].trim(), "");
    assert.deepEqual(v.check(), []);
});

// ------------------------------------------------------------------ a subtask's line under its task

const D17 = [
    "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
    "\t- [ ] Pick a hero image for each category",
    "\t- [ ] Write the category blurbs",
    "",
].join("\n");
const SUB_NOTES = { "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md": "---\ntags: [project]\n---\n", [day("2026-09-17")]: D17 };
const lines = (v, p) => (v.notes()[p] ?? "").split("\n");
const nestedMarks = (v) => {
    const tr = v.plainday.TimeReport, tasks = v.plainday.TaskIds;
    const notes = Object.entries(v.notes()).filter(([p]) => tasks.inSystem(v.app.vault.getFileByPath(p))).map(([p, text]) => ({ path: p, text, kind: tasks.kindOf(v.app.vault.getFileByPath(p)) }));
    return plain(tr.subTaskProblems(notes, tasks.constructor).map((l) => `${l.path}:${l.line}`));
};

scenario("a subtask worked on its later day: Cancel it on its line under its task leaves that day a [>] line with its time, naming the day clicked", async ({ lag }) => {
    const v = standIn({ notes: SUB_NOTES, open: day("2026-09-17"), at: 1, lag });
    await v.schedule("2026-09-19");
    const id = idOf(lines(v, day("2026-09-17"))[1]);
    await v.app.vault.process(v.file(day("2026-09-19")), (s) => s.replace(/(Pick a hero image.*)$/m, "$1\n\t- 10:00am - 10:30am\n\t- [ ] Ask Imogen for the photo folder"));
    v.tick();
    v.open(day("2026-09-17"), 1);
    const asked = await v.click({ answer: "Cancel it" });
    assert.equal(asked.words, `Time is logged on it as late as Sat 9/19. ${WORDS}`);
    assert.deepEqual(lines(v, day("2026-09-17")).slice(0, 4), [`${D17.split("\n")[0]} [[Homepage build - category pages|⋯]]`, `\t- [-] Pick a hero image for each category ^${id}`, "\t\t- [ ] Ask Imogen for the photo folder", "\t- [ ] Write the category blurbs"]);
    assert.deepEqual(lines(v, day("2026-09-19")).filter(Boolean), [`- [>] Pick a hero image for each category [[Kestrel Outfitters 2026|⭕]] [[2026-09-17#^${id}|9/17]] [[Homepage build - category pages#^${id}|↗]] ^${id}`, "\t- 10:00am - 10:30am"]);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [-] Pick a hero image for each category [[2026-09-17#^${id}|9/17]] ^${id}`));
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
});

scenario("a subtask finished under its task keeps its task on its day, and scheduled again it goes from its task's note, its line there [>] again", async ({ lag }) => {
    const v = standIn({ notes: SUB_NOTES, open: day("2026-09-17"), at: 1, lag });
    await v.schedule("2026-09-19");
    const id = idOf(lines(v, day("2026-09-17"))[1]);
    v.open(day("2026-09-17"), 1);
    await v.click({ answer: "Mark done" });
    assert.equal(lines(v, day("2026-09-17"))[1], `\t- [x] Pick a hero image for each category ^${id}`);
    // Its task scheduled on: it stays on 9/17 as [>], with the finished line under it
    v.open(day("2026-09-17"), 0);
    await v.schedule("2026-09-18");
    const task = idOf(lines(v, day("2026-09-17"))[0]);
    assert.deepEqual(lines(v, day("2026-09-17")), [`- [>] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] [[2026-09-18#^${task}|9/18]] [[Homepage build - category pages|⋯]] ^${task}`, `\t- [x] Pick a hero image for each category ^${id}`, ""]);
    assert.ok(v.notes()[day("2026-09-18")].includes("\t- [ ] Write the category blurbs"), "its open step went with it");
    assert.deepEqual(v.check(), []);
    // The subtask scheduled again from its finished line
    v.open(day("2026-09-17"), 1);
    assert.equal(await v.schedule("2026-09-22"), "Done on Thu 9/17. Reopen it on");
    assert.equal(lines(v, day("2026-09-17"))[1], `\t- [>] Pick a hero image for each category [[2026-09-22#^${id}|9/22]] ^${id}`);
    assert.equal(v.notes()[day("2026-09-22")].trim(), `- [ ] Pick a hero image for each category [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages#^${id}|↗]] ^${id}`);
    assert.ok(v.notes()[HOMEPAGE].includes(`- [>] Pick a hero image for each category [[2026-09-22#^${id}|9/22]] ^${id}`));
    assert.equal(v.notes()[HOMEPAGE].split("\n").filter((l) => l.includes("Pick a hero image")).length, 1, "no second line in the note");
    assert.deepEqual(plain(v.notices), []);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
});

scenario("a finished nested line with a block ID of your own is no subtask's: Schedule sends it through its task's note, as before", async ({ lag }) => {
    const D = day("2026-09-15");
    const v = standIn({ notes: { ...SUB_NOTES, [D]: "- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]]\n\t- [x] Lights ^myown1\n" }, open: D, at: 1, lag });
    assert.equal(await v.schedule("2026-09-18"), "Schedule for");
    assert.equal(lines(v, D)[1], "\t- [>] Lights [[2026-09-18#^myown1|9/18]] ^myown1");
    assert.equal(v.notes()[day("2026-09-18")].trim(), "- [ ] Lights [[Kestrel Outfitters 2026|⭕]] [[Shoot prep#^myown1|↗]] ^myown1");
    assert.ok(v.notes()["Projects/Freelance/Kestrel Outfitters 2026/Shoot prep.md"]?.includes("- [>] Lights [[2026-09-18#^myown1|9/18]] ^myown1"));
    assert.deepEqual(v.check(), []);
});

// ------------------------------------------------------------------ from the review

scenario("one edit that ticks a day's [>] task line and a subtask's day line below it finishes both, though the first moved the second down", async ({ lag }) => {
    const notes = {
        ...SUB_NOTES,
        [KITE]: "---\ntags: [project]\n---\n",
        [day("2026-09-17")]: `${kite(">", "[[2026-09-19#^k1t3sp|9/19]] ")}\n${D17}`,
        [day("2026-09-19")]: `${kite(" ")}\n\t- [ ] Buy more glue\n\t- [ ] Sand the ends\n`,
    };
    const v = standIn({ notes, open: day("2026-09-17"), at: 2, lag });
    await v.schedule("2026-09-19");
    const id = idOf(lines(v, day("2026-09-17"))[2]);
    v.tick();
    v.open(day("2026-09-17"), 0);
    const e = v.app.workspace.activeLeaf.view.editor, C = v.plainday.CheckOff, file = v.file(day("2026-09-17"));
    const b0 = e.getLine(0), b2 = e.getLine(2);
    e.replaceRange("x", { line: 0, ch: 3 }, { line: 0, ch: 4 });
    e.replaceRange("x", { line: 2, ch: 4 }, { line: 2, ch: 5 });
    // Each box's line as the edit left it, as CheckOff reads them before following either
    const a0 = e.getLine(0), a2 = e.getLine(2);
    await C.follow(file, { line: 0, before: b0, after: a0 });
    await C.follow(file, { line: 2, before: b2, after: a2 });
    assert.deepEqual(lines(v, day("2026-09-17")).slice(0, 5), [kite("x"), "\t- [ ] Buy more glue", "\t- [ ] Sand the ends", `${D17.split("\n")[0]} [[Homepage build - category pages|⋯]]`, `\t- [x] Pick a hero image for each category ^${id}`]);
    assert.equal(v.notes()[day("2026-09-19")].trim(), "");
    assert.deepEqual(v.check(), []);
});

scenario("finishing on an earlier day keeps that day's time billing as it did, 🆓 or not, whatever the later line says", async ({ lag }) => {
    for (const [early, late] of [["", "🆓 "], ["🆓 ", ""]]) {
        const notes = {
            [KITE]: "---\ntags: [project]\nrate: 100\nrate_type: hourly\n---\n",
            [day("2026-09-14")]: `${kite(">", `${early}[[2026-09-18#^k1t3sp|9/18]] `)}\n\t- 9:00am - 10:00am\n`,
            [day("2026-09-18")]: `- [/] Glue the kite spars ${late}[[Kite Festival|⭕]] ^k1t3sp\n\t- [ ] Sand the ends\n`,
        };
        const v = standIn({ notes, open: day("2026-09-14"), at: 0, lag });
        await v.click({ answer: "Mark done" });
        assert.equal(lines(v, day("2026-09-14"))[0], `- [x] Glue the kite spars ${early}[[Kite Festival|⭕]] ^k1t3sp`, JSON.stringify(early));
        assert.deepEqual(v.check(), []);
    }
});

test("withFree adds 🆓 before the links, or takes it out of the text and the links, and leaves a line that agrees alone", () => {
    const v = standIn({ notes: {} });
    const C = v.plainday.CheckOff.constructor;
    assert.equal(C.withFree("- [x] Redo the crop [[Kestrel|⭕]] ^r3d0cr", true), "- [x] Redo the crop 🆓 [[Kestrel|⭕]] ^r3d0cr");
    assert.equal(C.withFree("- [x] Redo the crop 🆓 [[Kestrel|⭕]] ^r3d0cr", false), "- [x] Redo the crop [[Kestrel|⭕]] ^r3d0cr");
    assert.equal(C.withFree("- [x] 🆓 Redo the crop, on us [[Kestrel|⭕]] ^r3d0cr", false), "- [x] Redo the crop, on us [[Kestrel|⭕]] ^r3d0cr");
    assert.equal(C.withFree("- [x] Redo the crop 🆓 [[Kestrel|⭕]] ^r3d0cr", true), "- [x] Redo the crop 🆓 [[Kestrel|⭕]] ^r3d0cr");
    assert.equal(C.withFree("- [x] Redo the crop [[Kestrel|⭕]]", false), "- [x] Redo the crop [[Kestrel|⭕]]");
    // Its indent and a link in its text stay as they are (review)
    assert.equal(C.withFree("    - [x] Redo the crop 🆓 [[Kestrel|⭕]] ^r3d0cr", false), "    - [x] Redo the crop [[Kestrel|⭕]] ^r3d0cr");
    assert.equal(C.withFree("- [x] Ask about the [[🆓 tier]] 🆓 [[Kestrel|⭕]] ^r3d0cr", false), "- [x] Ask about the [[🆓 tier]] [[Kestrel|⭕]] ^r3d0cr");
});

// ------------------------------------------------------------------ the question itself

test("the question shows its title, its words and its buttons, with no line naming the task (Brian, OBS-353)", async () => {
    const shown = [];
    const el = () => ({
        createEl(tag, o = {}) { shown.push([tag, o.text ?? null]); return el(); },
        createDiv() { shown.push(["div", null]); return el(); },
        appendText(t) { shown.push(["text", t]); },
    });
    let opened = null;
    class Modal {
        constructor() {
            this.titleEl = { setText: (t) => shown.push(["title", t]) };
            this.contentEl = el();
            this.containerEl = { addEventListener() {}, ownerDocument: {} };
            this.scope = { register() {} };
        }
        open() { opened = this; this.onOpen(); }
        close() { this.onClose(); }
    }
    class ButtonComponent {
        constructor() { this.buttonEl = { focus() {} }; }
        setButtonText(t) { this.label = t; shown.push(["button", t]); return this; }
        setCta() { shown.push(["cta", this.label]); return this; }
        onClick(fn) { this.press = fn; return this; }
    }
    const ctx = withWindow(vm.createContext({
        app: {}, plainday: {}, Notice: class {}, moment: () => ({}), Modal, ButtonComponent, editorInfoField: {},
        EditorView: {}, EditorState: {}, StateEffect: { define: () => ({ of: () => ({}) }) }, Transaction: {},
        requestAnimationFrame() {}, setTimeout: (fn) => fn(),
    }));
    const CheckOff = loadClass("checkOff.js", ctx);
    const answer = new CheckOff().choose({ title: "This task is scheduled for Sat 9/19.", words: WORDS, buttons: BUTTONS, cta: "Mark done" });
    assert.ok(opened, "the question opened");
    assert.deepEqual(shown, [["title", "This task is scheduled for Sat 9/19."], ["p", WORDS], ["div", null], ["button", "Do nothing"], ["button", "Cancel it"], ["button", "Mark done"], ["cta", "Mark done"]]);
    opened.close();
    assert.equal(await answer, null);
});
