// A worked-on task's notes move into its note when its line stays on its day as [>] (OBS-211): the real scripts
// on a stand-in vault, in the shapes of the sample notes, with the task checks after each step. Run from the
// vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { standIn, PLANNER } from "./standInVault.mjs";

const day = (d) => `${PLANNER}/days/${d}.md`;
const BPP = "Projects/Personal/Block Party Poster/Block Party Poster.md";
const POSTER = "Projects/Personal/Block Party Poster/Block party poster - pick the typefaces.md";
const PIN = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const COPY = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const KES = "Projects/Freelance/Kestrel/Kestrel.md";
const WIRES = "Projects/Freelance/Kestrel/Draft homepage wireframes.md";
const OWN = "[[Block party poster - pick the typefaces|⋯]]";
const TASK = "Block party poster: pick the typefaces [[Block Party Poster|⭕]]";
const NOTES = {
    [BPP]: "---\ntags: [project]\n---\n",
    [PIN]: "---\ntags: [project]\n---\n",
    [KES]: "---\ntags: [project]\n---\n",
    [COPY]: "---\ntags: [task]\nparent: \"[[Pinecrest Library Brochure]]\"\n---\nCopy for the six panels.\n\n- [x] First draft\n- [>] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe\n\n## Notes\n\n- Keep every panel short.\n",
    [day("2026-09-17")]: `- [>] ${TASK.replace(" [[Block", " [[2026-09-19#^t4pf9x|9/19]] [[Block")} ^t4pf9x\n\t- 8:00pm - 9:00pm\n- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe\n\t- 11:00am - 11:15am\n\t- Rafe wants a PDF and the Word file\n`,
    [day("2026-09-19")]: `- [/] ${TASK} ^t4pf9x\n\t- 4:00pm - 4:45pm\n\t- Down to two serifs for the headline\n\t- Ask the committee which reads better from across the street\n\t- [ ] Try a serif for the headline\n`,
};
const scenario = (name, fn) => {
    for (const lag of [false, true]) test(`${name}${lag ? " (the cache a command behind)" : ""}`, () => fn({ lag }));
};
const Schedule = () => standIn({}).plainday.Schedule.constructor;

scenario("a worked-on task with notes and no note: one is made in its project, every line of the task links it, and the notes go under its ## Notes; forwarded again, they join the same list (test plan 1 to 3)", async ({ lag }) => {
    const v = standIn({ notes: NOTES, open: day("2026-09-19"), at: 0, lag });
    await v.schedule("2026-09-21");
    assert.deepEqual(v.notices, [], "no notice: the line stays, and its ⋯ shows where the notes went");
    assert.equal(v.notes()[day("2026-09-19")], `- [>] ${TASK.replace(" [[Block", " [[2026-09-21#^t4pf9x|9/21]] [[Block")} ${OWN} ^t4pf9x\n\t- 4:00pm - 4:45pm\n`);
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [/] ${TASK} ${OWN} ^t4pf9x\n\t- [ ] Try a serif for the headline`);
    assert.equal(v.notes()[day("2026-09-17")].split("\n")[0], `- [>] ${TASK.replace(" [[Block", " [[2026-09-19#^t4pf9x|9/19]] [[Block")} ${OWN} ^t4pf9x`, "the earlier day's line links the note too");
    assert.match(v.notes()[POSTER], /parent: "\[\[Block Party Poster\]\]"/);
    assert.ok(v.notes()[POSTER].endsWith("---\n## Notes\n\n- Down to two serifs for the headline\n- Ask the committee which reads better from across the street\n"), v.notes()[POSTER]);
    assert.deepEqual(v.check(), []);

    // Again, now that it has a note: no new note, and the notes go at the end of the list, with no date
    const count = Object.keys(v.notes()).length;
    const d21 = v.notes()[day("2026-09-21")].replace(/\n*$/, "\n\t- 9:00am - 9:30am\n\t- The committee picked the second one\n\t\t- by a show of hands\n");
    await v.app.vault.process(v.app.vault.getFileByPath(day("2026-09-21")), () => d21);
    v.open(day("2026-09-21"), 0);
    await v.schedule("2026-09-22");
    assert.deepEqual(v.notices, []);
    assert.equal(Object.keys(v.notes()).length, count + 1, "only the new day's note");
    assert.ok(v.notes()[POSTER].endsWith("- Ask the committee which reads better from across the street\n- The committee picked the second one\n\t- by a show of hands\n"), v.notes()[POSTER]);
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [>] ${TASK.replace(" [[Block", " [[2026-09-22#^t4pf9x|9/22]] [[Block")} ${OWN} ^t4pf9x\n\t- 9:00am - 9:30am`);
    assert.equal(v.notes()[day("2026-09-22")].trim(), `- [/] ${TASK} ${OWN} ^t4pf9x\n\t- [ ] Try a serif for the headline`);
    assert.deepEqual(v.check(), []);
});

scenario("a line sent from a note: Schedule on its [>] line there puts its notes under that line, and makes no note; with a note of its own, they go there (test plan 4)", async ({ lag }) => {
    const v = standIn({ notes: NOTES, open: COPY, at: 7, lag });
    const count = Object.keys(v.notes()).length;
    await v.schedule("2026-09-18");
    assert.equal(Object.keys(v.notes()).length, count + 1, "only the new day's note");
    assert.deepEqual(v.notes()[day("2026-09-17")].split("\n").slice(2, 4), ["- [>] Send final copy to Rafe [[2026-09-18#^p7d2qe|9/18]] [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe", "\t- 11:00am - 11:15am"]);
    assert.equal(v.notes()[day("2026-09-17")].includes("Rafe wants a PDF"), false);
    assert.ok(v.notes()[COPY].includes("- [>] Send final copy to Rafe [[2026-09-18#^p7d2qe|9/18]] ^p7d2qe\n\t- Rafe wants a PDF and the Word file\n\n## Notes\n"), v.notes()[COPY]);
    assert.equal(v.notes()[day("2026-09-18")].trim(), "- [/] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe");
    assert.deepEqual(v.check(), []);

    // With a note of its own (Add note on its line), its notes go to the end of that note
    v.open(day("2026-09-18"), 0);
    await v.addTaskNote();
    const SEND = "Projects/Freelance/Pinecrest Library Brochure/Send final copy to Rafe.md";
    assert.ok(v.notes()[SEND], "Add note made its note");
    const d18 = v.notes()[day("2026-09-18")].replace(/\n*$/, "\n\t- 2:00pm - 2:15pm\n\t- Sent both files\n");
    await v.app.vault.process(v.app.vault.getFileByPath(day("2026-09-18")), () => d18);
    v.open(day("2026-09-18"), 0);
    await v.schedule("2026-09-21");
    assert.ok(v.notes()[SEND].endsWith("## Notes\n\n- Sent both files\n"), v.notes()[SEND]);
    assert.equal(v.notes()[COPY].includes("Sent both files"), false);
    assert.equal(v.notes()[day("2026-09-18")].includes("Sent both files"), false);
    assert.deepEqual(v.check(), []);
});

scenario("Reopen today on a finished task: the day it was done keeps its [>] line and its time, and its notes go to the end of its note's ## Notes (test plan 5)", async ({ lag }) => {
    const WIRE = "Draft homepage wireframes [[Kestrel|⭕]] [[Draft homepage wireframes|⋯]] ^w2h5nf";
    const v = standIn({ notes: {
        ...NOTES,
        [WIRES]: "---\ntags: [task]\nparent: \"[[Kestrel]]\"\n---\nWireframes.\n\n- [x] Desktop layout\n\n## Notes\n\n- Two-column hero on desktop.\n\n## Links\n\n- none yet\n",
        [day("2026-09-14")]: `- [>] ${WIRE}\n\t- 11:00am - 12:30pm\n`,
        [day("2026-09-15")]: `- [x] ${WIRE}\n\t- 9:15am - 11:15am\n\t- Imogen wants the PDFs by noon\n`,
    }, open: day("2026-09-14"), at: 0, lag });
    await v.click({ answer: "Reopen today" });
    assert.equal(v.notes()[day("2026-09-15")], `- [>] ${WIRE.replace(" [[Kestrel|⭕]]", " [[2026-09-16#^w2h5nf|9/16]] [[Kestrel|⭕]]")}\n\t- 9:15am - 11:15am\n`);
    assert.ok(v.notes()[WIRES].endsWith("## Notes\n\n- Two-column hero on desktop.\n- Imogen wants the PDFs by noon\n\n## Links\n\n- none yet\n"), v.notes()[WIRES]);
    assert.equal(v.notes()[day("2026-09-16")].trim(), `- [/] ${WIRE}`);
    assert.deepEqual(JSON.parse(JSON.stringify(v.notices)), ["Reopened on 9/16"]);
    assert.deepEqual(v.check(), []);
});

scenario("Schedule on an earlier day's [>] line, the task's open line in a note that isn't open: its note is made from there, and the notes go into it", async ({ lag }) => {
    const v = standIn({ notes: NOTES, open: day("2026-09-17"), at: 0, lag });
    assert.equal(await v.schedule("2026-09-21"), "Scheduled for Sat 9/19. Move it to");
    assert.equal(v.notes()[day("2026-09-19")], `- [>] ${TASK.replace(" [[Block", " [[2026-09-21#^t4pf9x|9/21]] [[Block")} ${OWN} ^t4pf9x\n\t- 4:00pm - 4:45pm\n`);
    assert.ok(v.notes()[POSTER].endsWith("---\n## Notes\n\n- Down to two serifs for the headline\n- Ask the committee which reads better from across the street\n"), v.notes()[POSTER]);
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [/] ${TASK} ${OWN} ^t4pf9x\n\t- [ ] Try a serif for the headline`);
    assert.equal(v.notes()[day("2026-09-17")].split("\n")[0], `- [>] ${TASK.replace(" [[Block", " [[2026-09-19#^t4pf9x|9/19]] [[Block")} ${OWN} ^t4pf9x`, "its own date stays (OBS-354)");
    assert.deepEqual(v.check(), []);
});

scenario("what stays on the day: time, a note with time under it, and finished nested tasks; a note goes with what's under it, and the report's totals don't change (test plan 7)", async ({ lag }) => {
    const D = day("2026-09-18"), SORT = "Projects/Freelance/Kestrel/Sort the shoot photos.md";
    const text = ["- [ ] Sort the shoot photos [[Kestrel|⭕]]", "\t- 2:00pm - 3:00pm", "\t- Picked forty for Imogen", "\t\t- the rest go in the archive folder", "\t- Call with the retoucher", "\t\t- 3:10pm - 3:30pm", "\t- [x] Rename the files", "\t\t- the shoot date goes first", ""].join("\n");
    const v = standIn({ notes: { ...NOTES, [D]: text }, open: D, at: 0, lag });
    // Every time entry, by the day it's on
    const hours = () => JSON.stringify(Object.entries(v.notes()).map(([p, t]) => [p, t.split("\n").filter((l) => /^\s*- \d+:\d\d[ap]m - /.test(l))]).filter(([, e]) => e.length));
    const before = hours();
    await v.schedule("2026-09-21");
    const id = v.notes()[D].match(/\^([a-z0-9]{6})$/m)[1];
    assert.equal(v.notes()[D], [`- [>] Sort the shoot photos [[2026-09-21#^${id}|9/21]] [[Kestrel|⭕]] [[Sort the shoot photos|⋯]] ^${id}`, "\t- 2:00pm - 3:00pm", "\t- Call with the retoucher", "\t\t- 3:10pm - 3:30pm", "\t- [x] Rename the files", "\t\t- the shoot date goes first", ""].join("\n"));
    assert.ok(v.notes()[SORT].endsWith("---\n## Notes\n\n- Picked forty for Imogen\n\t- the rest go in the archive folder\n"), v.notes()[SORT]);
    assert.equal(hours(), before, "every time entry is where it was");
    assert.deepEqual(v.check(), []);
});

scenario("a task whose note Schedule doesn't write in: it's forwarded, its notes stay on the day, and the notice says why (test plan 8); Add note's question cancelled stops the whole Schedule", async ({ lag }) => {
    const D = day("2026-09-18"), REF = "Reference/Shoot prep.md";
    let v = standIn({ notes: { ...NOTES, [REF]: "# Shoot prep\n", [D]: "- [ ] Shoot prep [[Kestrel|⭕]] [[Shoot prep|⋯]]\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n" }, open: D, at: 0, lag });
    await v.schedule("2026-09-21");
    const id = v.notes()[D].match(/\^([a-z0-9]{6})$/m)[1];
    assert.equal(v.notes()[D], `- [>] Shoot prep [[2026-09-21#^${id}|9/21]] [[Kestrel|⭕]] [[Shoot prep|⋯]] ^${id}\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n`);
    assert.equal(v.notes()[REF], "# Shoot prep\n");
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [/] Shoot prep [[Kestrel|⭕]] [[Shoot prep|⋯]] ^${id}`);
    assert.deepEqual(JSON.parse(JSON.stringify(v.notices)), ["This task's note Shoot prep is outside the Projects and Inbox folders, where Schedule doesn't add notes, so its notes stayed on Fri 9/18"]);

    // A note of that name filed in another project: Add note asks, after the date; cancelled, nothing changes
    const OTHER = "Projects/Freelance/Pinecrest Library Brochure/Shoot prep.md";
    v = standIn({ notes: { ...NOTES, [OTHER]: "---\ntags: [task]\n---\n", [D]: "- [ ] Shoot prep [[Kestrel|⭕]]\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n" }, open: D, at: 0, lag });
    const before = v.notes();
    v.answering(null, null);
    assert.equal(await v.schedule("2026-09-21"), "Schedule for");
    assert.equal(v.asked.length, 1, "Add note's question");
    assert.deepEqual(v.notes(), before);
});

scenario("a task with time and no notes is forwarded with no note made, and one with no time moves whole with its notes, as before", async ({ lag }) => {
    const D = day("2026-09-18");
    let v = standIn({ notes: { ...NOTES, [D]: "- [ ] Shoot prep [[Kestrel|⭕]]\n\t- 4:00pm - 4:30pm\n\t- [x] Charge the batteries\n" }, open: D, at: 0, lag });
    let count = Object.keys(v.notes()).length;
    await v.schedule("2026-09-21");
    assert.equal(Object.keys(v.notes()).length, count + 1, "only the new day's note");
    assert.doesNotMatch(v.notes()[D], /⋯/);

    v = standIn({ notes: { ...NOTES, [D]: "- [ ] Shoot prep [[Kestrel|⭕]]\n\t- bring the grey backdrop\n" }, open: D, at: 0, lag });
    count = Object.keys(v.notes()).length;
    await v.schedule("2026-09-21");
    assert.equal(Object.keys(v.notes()).length, count + 1);
    assert.equal(v.notes()[D].trim(), "");
    assert.equal(v.notes()[day("2026-09-21")].trim(), "- [ ] Shoot prep [[Kestrel|⭕]]\n\t- bring the grey backdrop");
});

scenario("a nested task with a note of its own, sent from a day: its notes go into its own note, not under its line in its parent's note (test plan 6)", async ({ lag }) => {
    const D = day("2026-09-17"), BLURBS = "Projects/Freelance/Kestrel/Write the category blurbs.md", HOME = "Projects/Freelance/Kestrel/Homepage build.md";
    const v = standIn({ notes: { ...NOTES, [BLURBS]: "---\ntags: [task]\nparent: \"[[Kestrel]]\"\n---\n", [HOME]: "---\ntags: [task]\nparent: \"[[Kestrel]]\"\n---\n", [D]: "- [ ] Homepage build [[Kestrel|⭕]] [[Homepage build|⋯]]\n\t- [ ] Write the category blurbs [[Write the category blurbs|⋯]]\n\t\t- Imogen sent the tone guide\n" }, open: D, at: 1, lag });
    await v.schedule("2026-09-18");
    assert.ok(v.notes()[BLURBS].endsWith("---\n## Notes\n\n- Imogen sent the tone guide\n"), v.notes()[BLURBS]);
    assert.equal(v.notes()[HOME].includes("Imogen"), false);
    assert.equal(v.notes()[D].includes("Imogen"), false);
    assert.match(v.notes()[HOME], /- \[>\] Write the category blurbs \[\[2026-09-18#\^[a-z0-9]{6}\|9\/18\]\] \[\[Write the category blurbs\|⋯\]\] \^[a-z0-9]{6}\n$/);
});

scenario("review round 1: a source clicked back to [ ] gets the notes under it and is [>] again; text that can't name a note still forwards, its notes staying; a note Add note links that Schedule doesn't write in takes none", async ({ lag }) => {
    // The sent line in the task note, clicked back to [ ]
    let v = standIn({ notes: { ...NOTES, [COPY]: NOTES[COPY].replace("- [>] Send final", "- [ ] Send final") }, open: COPY, at: 7, lag });
    let count = Object.keys(v.notes()).length;
    await v.schedule("2026-09-18");
    assert.equal(Object.keys(v.notes()).length, count + 1, "only the new day's note");
    assert.ok(v.notes()[COPY].includes("- [>] Send final copy to Rafe [[2026-09-18#^p7d2qe|9/18]] ^p7d2qe\n\t- Rafe wants a PDF and the Word file\n"), v.notes()[COPY]);
    assert.deepEqual(v.check(), []);

    // A task whose text is only a link
    const D = day("2026-09-18");
    v = standIn({ notes: { ...NOTES, [D]: "- [ ] [[Kestrel]]\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n" }, open: D, at: 0, lag });
    count = Object.keys(v.notes()).length;
    await v.schedule("2026-09-21");
    assert.equal(Object.keys(v.notes()).length, count + 1, "only the new day's note");
    assert.match(v.notes()[D], /^- \[>\] \[\[Kestrel\]\] \[\[2026-09-21#\^[a-z0-9]{6}\|9\/21\]\] \^[a-z0-9]{6}\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n$/);
    assert.deepEqual(JSON.parse(JSON.stringify(v.notices)), ["This task's text can't name a note, so its notes stayed on Fri 9/18"]);

    // A task named like a note outside the system: Add note links it, and Schedule writes nothing in it
    const REF = "Reference/Shoot prep.md";
    v = standIn({ notes: { ...NOTES, [REF]: "# Shoot prep\n", [D]: "- [ ] Shoot prep [[Kestrel|⭕]]\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n" }, open: D, at: 0, lag });
    await v.schedule("2026-09-21");
    assert.equal(v.notes()[REF], "# Shoot prep\n");
    assert.ok(v.notes()[D].endsWith("\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n"), v.notes()[D]);
    assert.match(v.notes()[day("2026-09-21")], /- \[\/\] Shoot prep/);
    assert.match(v.notices.at(-1), /^This task's note Shoot prep is outside the Projects and Inbox folders, where Schedule doesn't add notes, so its notes stayed on Fri 9\/18$/);

    // The same from an earlier day's [>] line, the open line in a note that isn't open
    v = standIn({ notes: { ...NOTES, [REF]: "# Shoot prep\n", [day("2026-09-15")]: "- [>] Shoot prep [[2026-09-18#^abc123|9/18]] [[Kestrel|⭕]] ^abc123\n", [D]: "- [ ] Shoot prep [[Kestrel|⭕]] ^abc123\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n" }, open: day("2026-09-15"), at: 0, lag });
    await v.schedule("2026-09-21");
    assert.equal(v.notes()[REF], "# Shoot prep\n");
    assert.ok(v.notes()[D].endsWith("\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n"), v.notes()[D]);
    assert.equal(v.notes()[day("2026-09-21")].trim(), "- [/] Shoot prep [[Kestrel|⭕]] [[Shoot prep|⋯]] ^abc123");
    assert.equal(v.notes()[D], "- [>] Shoot prep [[2026-09-21#^abc123|9/21]] [[Kestrel|⭕]] [[Shoot prep|⋯]] ^abc123\n\t- 4:00pm - 4:30pm\n\t- bring the grey backdrop\n", "one open line, not two (review round 2)");
    assert.match(v.notices.at(-1), /so its notes stayed on Fri 9\/18$/);
    assert.deepEqual(v.check(), []);

    // A nested task whose text is a link needs no note of its own: its notes go under its line in its parent's note (round 2)
    const HOME = "Projects/Freelance/Kestrel/Homepage build.md";
    v = standIn({ notes: { ...NOTES, [HOME]: "---\ntags: [task]\nparent: \"[[Kestrel]]\"\n---\n", [D]: "- [ ] Homepage build [[Kestrel|⭕]] [[Homepage build|⋯]]\n\t- [ ] [[Kestrel]]\n\t\t- nested note\n" }, open: D, at: 1, lag });
    await v.schedule("2026-09-21");
    assert.deepEqual(v.notices, []);
    assert.ok(v.notes()[HOME].endsWith("\n\t- nested note\n"), v.notes()[HOME]);
    assert.equal(v.notes()[D].includes("nested note"), false);
});

test("notesOf: every line directly under the task that isn't a time entry or a nested task, with what's under it; one with time under it stays", () => {
    const S = Schedule();
    const lines = ["- [ ] T", "\t- 9:00am - 9:30am", "\t\t- under the entry", "\t- a note", "\t\t- under it", "", "\t- [x] done", "\t\t- under done", "\tplain text", "\t- ![[shot.png]]", "\t- timed", "\t\t- 1:00pm - 1:30pm", "- [ ] next"];
    const got = S.notesOf(lines, 0, 11);
    assert.deepEqual([[...got.at], JSON.parse(JSON.stringify(got.text))], [[3, 4, 8, 9], ["- a note", "\t- under it", "plain text", "- ![[shot.png]]"]]);
});

test("intoNotes: at the end of ## Notes, before the next heading; a heading is added at the end of a note with none; CRLF kept", () => {
    const S = Schedule();
    assert.equal(S.intoNotes("---\ntags: [task]\n---\n", ["- a"]), "---\ntags: [task]\n---\n## Notes\n\n- a\n");
    assert.equal(S.intoNotes("---\ntags: [task]\n---\nIntro.\n\n- [ ] step\n", ["- a"]), "---\ntags: [task]\n---\nIntro.\n\n- [ ] step\n\n## Notes\n\n- a\n");
    assert.equal(S.intoNotes("Intro.\n\n## Notes\n\n- one\n\n\n## Links\n- x\n", ["- a", "\t- b"]), "Intro.\n\n## Notes\n\n- one\n- a\n\t- b\n\n## Links\n- x\n");
    assert.equal(S.intoNotes("## Notes\n## Links\n", ["- a"]), "## Notes\n\n- a\n\n## Links\n");
    assert.equal(S.intoNotes("## Notes\n\n- one", ["- a"]), "## Notes\n\n- one\n- a\n");
    assert.equal(S.intoNotes("Intro.\r\n\r\n## Notes\r\n\r\n- one\r\n", ["- a"]), "Intro.\r\n\r\n## Notes\r\n\r\n- one\r\n- a\r\n");
    assert.equal(S.intoNotes("```\n## Notes\n```\n", ["- a"]), "```\n## Notes\n```\n\n## Notes\n\n- a\n", "a heading in a code block isn't one");
});

test("underLine: under the line ending in the task's ID, after what's under it, indented as its nested lines are; null with no such line", () => {
    const S = Schedule();
    assert.equal(S.underLine("- [x] First\n- [>] Send [[2026-09-18#^abc123|9/18]] ^abc123\n\n## Notes\n", "abc123", ["- a", "\t- b"]), "- [x] First\n- [>] Send [[2026-09-18#^abc123|9/18]] ^abc123\n\t- a\n\t\t- b\n\n## Notes\n");
    assert.equal(S.underLine("- [ ] Top\n    - [>] Send ^abc123\n        - had\n- [ ] Next\n", "abc123", ["- a"]), "- [ ] Top\n    - [>] Send ^abc123\n        - had\n        - a\n- [ ] Next\n");
    assert.equal(S.underLine("- [>] Send ^abc123", "abc123", ["- a"]), "- [>] Send ^abc123\n\t- a");
    assert.equal(S.underLine("- [>] Send ^abc123\r\n", "abc123", ["- a"]), "- [>] Send ^abc123\r\n\t- a\r\n");
    assert.equal(S.underLine("- [>] Send ^zzz999\n", "abc123", ["- a"]), null);
});
