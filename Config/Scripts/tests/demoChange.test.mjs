// OBS-225's, OBS-229's, OBS-256's and others' QA steps on the demo's own notes, in each test plan's order, on the stand-in vault:
// what each command writes and asks, before anyone opens the app. Run from the vault root:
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
const notes = () => ({ ...read("Projects"), ...read("Inbox"), ...read("Reference") });
const day = (d) => `${PLANNER}/days/${d}.md`;
const plain = (x) => JSON.parse(JSON.stringify(x));
const KESTREL = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const PINECREST = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const GARDEN = "Projects/Personal/Garden Club Newsletter/Garden Club Newsletter.md";
const POSTER = "Projects/Personal/Block Party Poster/Block Party Poster.md";
const CATALOG = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Kestrel Fall Catalog.md";
const BROCHURE = "Projects/Freelance/Pinecrest Library Brochure/Write brochure copy.md";
const LOG = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/›logs/2026-09-16 Catalog shoot planning.md";
const SHOT = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Shot list for catalog.md";
const CAR = "Projects/Household/Renew car registration.md";

for (const lag of [false, true]) {
    test(`OBS-225's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const add = (p, text) => { v.open(p, 0); const e = v.app.workspace.activeLeaf.view.editor; const last = e.lineCount() - 1; e.replaceRange(`\n${text}`, { line: last, ch: e.getLine(last).length }); v.open(p, at(p, text)); };
        const questions = () => plain(v.asked).map((q) => q.title);

        // A subtask's day, picking its parent's own project: nothing leaves, and nothing changes (OBS-256)
        const untouched = v.notes();
        go(day("2026-09-17"), "Send final copy to Rafe");
        await v.addProjectLink(PINECREST);
        assert.deepEqual(plain(v.asked), []);
        assert.deepEqual(v.notes(), untouched);
        assert.equal(v.notices.at(-1), "Already linked to Pinecrest Library Brochure");

        // A task with a note moves with its note, its days and its subtasks. The one decision; the days and lines
        // go without saying (Brian, 2026-11-03), and so does its time (Brian, 2026-11-28)
        const shown = (q) => [q.title, `${q.label}: ${q.name}`, ...q.words];
        const KES = "⭕ Kestrel Outfitters 2026";
        go(day("2026-09-11"), "Brochure copy: first draft");
        await v.addProjectLink(KESTREL);
        assert.deepEqual(plain(v.asked).map(shown), [["Move task?", ": ", `Any subtasks and task notes will also move to ${KES}.`]]);
        assert.deepEqual(plain(v.asked).map((q) => q.lines), ["9/11, 9/15, 9/16, 9/17"]);
        const moved = "Projects/Freelance/Kestrel Outfitters 2026/Write brochure copy.md";
        assert.ok(v.notes()[moved] && !v.notes()[BROCHURE]);
        assert.match(line(day("2026-09-11"), "first draft"), /\[\[Kestrel Outfitters 2026\|⭕\]\] \[\[2026-09-15#\^hzt03c\|9\/15\]\] \[\[Write brochure copy\|📝\]\] \^hzt03c$/);
        assert.match(line(day("2026-09-15"), "revisions"), /\[\[Kestrel Outfitters 2026\|⭕\]\] \[\[Write brochure copy\|📝\]\] \^hzt03c$/);
        assert.equal(line(day("2026-09-17"), "Send final copy"), "- [ ] Send final copy to Rafe [[Kestrel Outfitters 2026|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe");
        // A subtask finished from its source line (OBS-232) moves with it too
        assert.equal(line(day("2026-09-16"), "Revisions from Rafe"), "- [x] Revisions from Rafe [[Kestrel Outfitters 2026|⭕]] [[Write brochure copy#^r3v1sn|↗]] ^r3v1sn");
        assert.ok(v.notes()["Projects/Freelance/Pinecrest Library Brochure/›logs/2026-09-02 Brochure kickoff.md"], "a log that names the note only in its text stays");
        assert.equal(line(PINECREST, "Write brochure copy"), undefined);
        assert.equal(line(KESTREL, "Write brochure copy"), "- [x] Write brochure copy [[2026-09-15#^hzt03c|9/15]] [[Write brochure copy|📝]] ^hzt03c");
        assert.ok(at(KESTREL, "Write brochure copy") > at(KESTREL, "Category page templates"), "at the end of its To Do");
        assert.deepEqual(v.problems(), []);

        // It refuses to move billed time
        v.asked.length = 0;
        go(day("2026-09-11"), "Sitemap and content inventory");
        const sitemap = line(day("2026-09-11"), "Sitemap");
        await v.addProjectLink(PINECREST);
        assert.deepEqual(plain(v.asked), [], "moving a task moves its time: nothing asks");
        assert.equal(line(day("2026-09-11"), "Sitemap"), sitemap);
        assert.equal(v.notices.at(-1), "Nothing changed: this task's time on 9/11 is on 1001-KES (paid 9/15).");

        // A log moves its days, and a follow-up's day to another project leaves its log (OBS-256)
        v.asked.length = 0;
        const follow = "Confirm the product list against";
        go(LOG, follow);
        await v.addProjectLink(GARDEN);
        assert.equal(v.notices.at(-1), "Run MoveToProject on this note: the note says the project, and its lines follow");
        go(LOG, follow);
        await v.schedule("2026-09-19");
        assert.match(line(day("2026-09-19"), follow), /\[\[Kestrel Fall Catalog\|⭕\]\] \[\[2026-09-16 Catalog shoot planning#\^[a-z0-9]{6}\|↗\]\] \^[a-z0-9]{6}$/);
        v.open(LOG, 0);
        await v.moveToProject(GARDEN);
        const [log] = plain(v.asked);
        assert.deepEqual(shown(log), ["Move log?", "Log: 2026-09-16 Catalog shoot planning", "Its follow-up tasks, along with any task notes, will also move to ⭕ Garden Club Newsletter."]);
        assert.equal(log.lines, "9/16, 9/19");
        const filed = "Projects/Personal/Garden Club Newsletter/›logs/2026-09-16 Catalog shoot planning.md";
        assert.ok(v.notes()[filed] && !v.notes()[LOG]);
        assert.match(line(day("2026-09-16"), "Catalog shoot planning"), /\[\[Garden Club Newsletter\|⭕\]\]/);
        assert.match(line(day("2026-09-19"), follow), /\[\[Garden Club Newsletter\|⭕\]\]/);
        assert.ok(v.notes()[SHOT], "linked only in the text: it stays");
        v.asked.length = 0;
        go(day("2026-09-19"), follow);
        await v.addProjectLink(CATALOG);
        assert.deepEqual(plain(v.asked).map(shown), [["Move subtask?", "Subtask of: 2026-09-16 Catalog shoot planning", "Moving this subtask to ⭕ Kestrel Fall Catalog will remove it from its parent note."]]);
        assert.ok(v.notes()[filed] && !v.notes()[LOG], "the log stays in Garden Club Newsletter's ›logs");
        assert.equal(line(filed, follow), undefined, "without the follow-up");
        assert.match(line(CATALOG, follow), /^- \[>\] Confirm the product list against .*\[\[2026-09-19#\^[a-z0-9]{6}\|9\/19\]\] \^[a-z0-9]{6}$/);
        assert.match(line(day("2026-09-16"), "Catalog shoot planning"), /\[\[Garden Club Newsletter\|⭕\]\]/);
        assert.match(line(day("2026-09-19"), follow), /\[\[Kestrel Fall Catalog\|⭕\]\] \^[a-z0-9]{6}$/);
        assert.deepEqual(v.problems(), []);

        // A task in a project note gets a note, then changes project from its day
        v.asked.length = 0;
        go(KESTREL, "- [ ] Homepage build");
        await v.addProjectLink(PINECREST);
        assert.match(v.notices.at(-1), /^A task moves from one of its days/);
        go(KESTREL, "- [ ] Homepage build");
        await v.addTaskNote();
        const home = "Projects/Freelance/Kestrel Outfitters 2026/Homepage build.md";
        assert.ok(v.notes()[home]);
        assert.equal(line(KESTREL, "- [ ] Homepage build"), "- [ ] Homepage build [[Homepage build|📝]]");
        go(KESTREL, "- [ ] Homepage build");
        await v.schedule("2026-09-19");
        assert.match(line(day("2026-09-19"), "Homepage build"), /^- \[ \] Homepage build \[\[Kestrel Outfitters 2026\|⭕\]\] \[\[Homepage build\|📝\]\] \^[a-z0-9]{6}$/);
        assert.match(line(KESTREL, "Homepage build"), /^- \[>\] Homepage build \[\[2026-09-19#\^/);
        go(day("2026-09-19"), "Homepage build");
        await v.addProjectLink(PINECREST);
        const [build] = plain(v.asked);
        assert.deepEqual(shown(build), ["Move task?", ": ", "Any subtasks and task notes will also move to ⭕ Pinecrest Library Brochure."]);
        assert.equal(build.lines, "9/19");
        assert.ok(v.notes()["Projects/Freelance/Pinecrest Library Brochure/Homepage build.md"]);
        assert.equal(line(KESTREL, "Homepage build"), undefined);
        assert.match(line(PINECREST, "Homepage build"), /^- \[>\] Homepage build \[\[2026-09-19#\^/);
        assert.match(line(day("2026-09-19"), "Homepage build"), /\[\[Pinecrest Library Brochure\|⭕\]\]/);
        assert.ok(v.notes()[KESTREL], "Kestrel's folder hasn't moved");

        // Filing from the Inbox doesn't ask
        v.asked.length = 0;
        add(day("2026-09-18"), "- [ ] Call the printer");
        await v.addTaskNote();
        assert.ok(v.notes()["Inbox/Call the printer.md"]);
        assert.equal(line(day("2026-09-18"), "Call the printer"), "- [ ] Call the printer [[Call the printer|📝]]");
        go(day("2026-09-18"), "Call the printer");
        await v.addProjectLink(PINECREST);
        assert.deepEqual(questions(), []);
        assert.ok(v.notes()["Projects/Freelance/Pinecrest Library Brochure/Call the printer.md"]);
        assert.equal(line(day("2026-09-18"), "Call the printer"), "- [ ] Call the printer [[Pinecrest Library Brochure|⭕]] [[Call the printer|📝]]");

        // AddTaskNote files an Inbox note in the line's project
        add(day("2026-09-18"), "- [ ] Desk lamp for the studio");
        await v.addProjectLink(POSTER);
        go(day("2026-09-18"), "Desk lamp");
        await v.addTaskNote();
        assert.deepEqual(questions(), []);
        assert.ok(v.notes()["Projects/Personal/Block Party Poster/Desk lamp for the studio.md"]);
        assert.equal(line(day("2026-09-18"), "Desk lamp"), "- [ ] Desk lamp for the studio [[Block Party Poster|⭕]] [[Desk lamp for the studio|📝]]");

        // AddTaskNote asks Move or Leave it
        add(day("2026-09-18"), "- [ ] Shot list for catalog");
        await v.addProjectLink(GARDEN);
        go(day("2026-09-18"), "Shot list for catalog");
        await v.addTaskNote("leave");
        const [shot] = plain(v.asked);
        assert.deepEqual([...shown(shot), shot.cancel], ["A note with this name already exists", "Task note: Shot list for catalog, in ⭕ Kestrel Fall Catalog",
            "This task will link to that note. Move the note to ⭕ Garden Club Newsletter with this task, or leave it where it is and give this task ⭕ Kestrel Fall Catalog?",
            "For a separate note, press Esc and give this task a different name.", "Leave it"]);
        assert.ok(v.notes()[SHOT]);
        // The line takes the note's due, since it had no 🚩 (OBS-66)
        assert.equal(line(day("2026-09-18"), "Shot list for catalog"), "- [ ] Shot list for catalog [[Kestrel Fall Catalog|⭕]] [[2026-09-23|🚩 9/23]] [[Shot list for catalog|📝]]");

        // A subtask gets a note of its own
        go(SHOT, "Confirm the product list with Imogen");
        await v.addTaskNote();
        assert.ok(v.notes()["Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Confirm the product list with Imogen.md"]);
        assert.equal(line(SHOT, "Confirm the product list"), "- [ ] Confirm the product list with Imogen [[Confirm the product list with Imogen|📝]]");

        // AddTaskNote puts the 📝 on every line of the task
        go(day("2026-09-17"), "Send final copy to Rafe");
        await v.addTaskNote();
        assert.ok(v.notes()["Projects/Freelance/Kestrel Outfitters 2026/Send final copy to Rafe.md"]);
        assert.equal(line(day("2026-09-17"), "Send final copy"), "- [ ] Send final copy to Rafe [[Kestrel Outfitters 2026|⭕]] [[Send final copy to Rafe|📝]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe");
        assert.equal(line(moved, "Send final copy"), "- [>] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] [[Send final copy to Rafe|📝]] ^p7d2qe");
        go(moved, "Send final copy");
        await v.addTaskNote();
        assert.equal(v.notices.at(-1), "Every line of this task already links Send final copy to Rafe");

        // The cursor stays where it was
        const words = "- [ ] Send September".length;
        v.open(day("2026-09-18"), at(day("2026-09-18"), "Send September invoices"), words);
        await v.addProjectLink(KESTREL);
        assert.deepEqual(v.placed(), { line: at(day("2026-09-18"), "Send September invoices"), ch: words });
        v.open(day("2026-09-18"), at(day("2026-09-18"), "Send September invoices"), words);
        await v.addTaskNote();
        assert.deepEqual(v.placed(), { line: at(day("2026-09-18"), "Send September invoices"), ch: words });
        assert.ok(v.notes()["Projects/Freelance/Kestrel Outfitters 2026/Send September invoices.md"]);

        // A dragged note is put right
        v.asked.length = 0;
        await v.app.fileManager.renameFile(v.file(CAR), "Projects/Freelance/Kestrel Outfitters 2026/Renew car registration.md");
        assert.ok(v.problems().some((p) => p === `own note ${day("2026-09-17")}:${at(day("2026-09-17"), "Renew car registration") + 1}`));
        v.open("Projects/Freelance/Kestrel Outfitters 2026/Renew car registration.md", 0);
        await v.moveToProject(KESTREL);
        assert.deepEqual(questions(), []);
        assert.match(line(day("2026-09-17"), "Renew car registration"), /\[\[Kestrel Outfitters 2026\|⭕\]\] \[\[2026-09-30\|🚩 9\/30\]\] \[\[Renew car registration\|📝\]\]$/);
        assert.match(v.notices.at(-1), /^Renew car registration was already in Kestrel Outfitters 2026/);

        // Outside the system, and the notes MoveToProject leaves where they are
        const RAFE = "Reference/People/Rafe Oakes.md";
        const before = v.notes()[RAFE];
        add(RAFE, "- [ ] Ask for the photo release list");
        v.menus.length = 0;
        await v.addProjectLink(KESTREL);
        assert.match(v.notices.at(-1), /^Plainday only acts on periodic notes or notes in the Projects or Inbox folders\./);
        await v.addTaskNote();
        assert.match(v.notices.at(-1), /^Plainday only acts on periodic notes or notes in the Projects or Inbox folders\./);
        await v.moveToProject(KESTREL);
        assert.match(v.notices.at(-1), /^Plainday only acts on periodic notes or notes in the Projects or Inbox folders\./);
        v.open(day("2026-09-18"), 0);
        await v.moveToProject(KESTREL);
        assert.equal(v.notices.at(-1), "2026-09-18 stays where it is: run AddProjectLink on a line in it");
        const SHEET = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026 timesheet.md";
        v.open(SHEET, 0);
        await v.moveToProject(KESTREL);
        assert.equal(v.notices.at(-1), "Kestrel Outfitters 2026 timesheet stays where it is: a timesheet belongs to the time report");
        assert.deepEqual(plain(v.menus), [], "no menu opened");
        assert.notEqual(before, undefined);
    });
}

const WIREFRAMES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md";
const REVIEW = "Projects/Freelance/Kestrel Outfitters 2026/›logs/2026-09-14 Homepage review with Imogen.md";
for (const lag of [false, true]) {
    test(`OBS-229's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const start = v.notes();
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const flags = (p, text) => [...line(p, text).matchAll(/\[\[\d{4}-\d{2}-\d{2}\|🚩 [^\]]*\]\]/gu)].map((m) => m[0]);
        const due = (p) => v.notes()[p].match(/^due:(.*)$/m)[1].trim();
        const run = async (p, text, date, ch = null) => {
            const at = v.lineOf(p, text);
            assert.notEqual(at, -1, `${p}: ${text}`);
            v.open(p, at, ch);
            v.notices.length = 0;
            assert.equal(await v.dueDate(date), "Due date");
        };
        const changed = () => Object.keys(v.notes()).filter((p) => v.notes()[p] !== start[p]).sort();

        // Every line of the task, and its note: from 9/15, the cursor in the middle of the task's text
        const mid = "- [x] Draft homepage".length;
        await run(day("2026-09-15"), "Draft homepage wireframes", "2026-09-25", mid);
        assert.equal(line(day("2026-09-15"), "Draft homepage wireframes"), "- [x] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]] [[2026-09-25|🚩 9/25]] [[Draft homepage wireframes|📝]] ^w2h5nf");
        assert.deepEqual(v.placed(), { line: v.lineOf(day("2026-09-15"), "Draft homepage wireframes"), ch: mid }, "the cursor on the same words");
        assert.equal(line(day("2026-09-14"), "Draft homepage wireframes"), "- [>] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]] [[2026-09-25|🚩 9/25]] [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|📝]] ^w2h5nf", "its forward date stays between the 🚩 and the ⭕");
        assert.equal(line(KESTREL, "Draft homepage wireframes"), "- [x] Draft homepage wireframes [[2026-09-25|🚩 9/25]] [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|📝]] ^w2h5nf", "before its forward date");
        assert.equal(v.notes()[WIREFRAMES], start[WIREFRAMES].replace("due: 2026-09-18", "due: 2026-09-25"), "its due, and nothing else in the note");
        assert.equal(line(REVIEW, "Mobile layout for"), "- [x] Mobile layout for [[Draft homepage wireframes]]");
        assert.deepEqual(changed(), [KESTREL, WIREFRAMES, day("2026-09-14"), day("2026-09-15")].sort());
        assert.deepEqual(v.notices, [], "nothing to say when it all went through");

        // Again, from the task's line in the project note
        await run(KESTREL, "Draft homepage wireframes", "2026-09-26");
        for (const [p, text] of [[KESTREL, "Draft homepage wireframes"], [day("2026-09-14"), "Draft homepage wireframes"], [day("2026-09-15"), "Draft homepage wireframes"]]) {
            assert.deepEqual(flags(p, text), ["[[2026-09-26|🚩 9/26]]"], p);
        }
        assert.equal(due(WIREFRAMES), "2026-09-26");

        // A task whose lines were joined by its note alone until the backfill (OBS-188)
        await run(PINECREST, "Write brochure copy", "2026-09-23");
        for (const [p, text] of [[PINECREST, "Write brochure copy"], [day("2026-09-11"), "Brochure copy: first draft"], [day("2026-09-15"), "Brochure copy: revisions"]]) {
            assert.deepEqual(flags(p, text), ["[[2026-09-23|🚩 9/23]]"], p);
        }
        assert.equal(due(BROCHURE), "2026-09-23");
        assert.deepEqual(flags(BROCHURE, "Send final copy to Rafe"), [], "its subtask, in the note");
        assert.deepEqual(flags(day("2026-09-17"), "Send final copy to Rafe"), [], "and on its day");
        assert.deepEqual(v.notices, []);

        // A subtask keeps its own deadline
        await run(day("2026-09-17"), "Send final copy to Rafe", "2026-09-24");
        assert.equal(line(day("2026-09-17"), "Send final copy to Rafe"), "- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[2026-09-24|🚩 9/24]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe");
        assert.equal(line(BROCHURE, "Send final copy to Rafe"), "- [>] Send final copy to Rafe [[2026-09-24|🚩 9/24]] [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe", "before its forward date");
        assert.equal(due(BROCHURE), "2026-09-23");
        for (const [p, text] of [[PINECREST, "Write brochure copy"], [day("2026-09-11"), "Brochure copy: first draft"], [day("2026-09-15"), "Brochure copy: revisions"]]) {
            assert.deepEqual(flags(p, text), ["[[2026-09-23|🚩 9/23]]"], p);
        }
        assert.deepEqual(v.notices, []);

        // One line on its own: no ID and no 📝
        const before = v.notes();
        await run(day("2026-09-14"), "Reply to Rafe about proof dates", "2026-09-19");
        assert.equal(line(day("2026-09-14"), "Reply to Rafe"), "- [x] Reply to Rafe about proof dates [[Pinecrest Library Brochure|⭕]] [[2026-09-19|🚩 9/19]]");
        assert.deepEqual(Object.keys(v.notes()).filter((p) => v.notes()[p] !== before[p]), [day("2026-09-14")]);
        assert.deepEqual(v.notices, []);
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-233's QA steps: the report's own checks, read through the demo's render (renderReports.mjs) on the demo's notes
// as the stand-in leaves them, with the commands run on the stand-in
const SITEMAP = "Sitemap and content inventory";
for (const lag of [false, true]) {
    test(`OBS-233's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const edit = (p, text, change) => {
            const at = v.lineOf(p, text);
            assert.notEqual(at, -1, `${p}: ${text}`);
            v.open(p, at);
            const was = v.notes()[p].split("\n")[at];
            v.app.workspace.activeLeaf.view.editor.replaceRange(change(was), { line: at, ch: 0 }, { line: at, ch: was.length });
            assert.notEqual(line(p, text), was);
        };
        const go = (p, text) => { assert.notEqual(v.lineOf(p, text), -1, `${p}: ${text}`); v.open(p, v.lineOf(p, text)); };
        // A TimeReport run on the demo as the stand-in has it now: each note's Problems callout, by path
        const report = () => {
            const vault = readVault(ROOT);
            for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
            const plan = planReports(loadTimeReport(), vault);
            const problems = (p) => (plan.blocks.get(p) ?? "").split("\n").filter((l) => l.startsWith("> - "));
            const hours = (p) => plan.model.entries.filter((e) => e.project === p).reduce((m, e) => m + e.minutes, 0);
            return { plan, problems, hours, rules: plan.model.problems.concat(plan.model.projectProblems).filter((x) => ["stray", "subtaskProject", "deadline", "project"].includes(x.rule)) };
        };
        const W38 = `${PLANNER}/weeks/2026w38.md`, SEP = `${PLANNER}/months/2026-09.md`, YEAR = `${PLANNER}/years/2026.md`;
        const start = report();

        // The demo lists nothing new
        assert.deepEqual(plain(start.rules), []);

        // A ⭕ outside a periodic note
        edit(KESTREL, "Proposal and estimate", (l) => `${l} [[Pinecrest Library Brochure|⭕]]`);
        let r = report();
        assert.deepEqual(r.problems(KESTREL).filter((l) => l.includes("says nothing outside")).length, 1, r.problems(KESTREL).join("\n"));
        // On its own note: "This project note", not the note's name twice (Brian, the test round)
        assert.ok(r.problems(KESTREL).includes("> - This project note has a task line (line 27) that ends in a ⭕, which says nothing outside a daily, weekly, monthly or yearly note. Take the ⭕ off or move the task to the other project"), r.problems(KESTREL).join("\n"));
        assert.ok(!r.problems(PINECREST).some((l) => l.includes("says nothing outside")));
        for (const p of [KESTREL, PINECREST]) assert.equal(r.hours(p), start.hours(p), "neither project's hours change");
        edit(KESTREL, "Proposal and estimate", (l) => l.replace(" [[Pinecrest Library Brochure|⭕]]", ""));
        assert.deepEqual(plain(report().rules), []);

        // A subtask's day in another project than its task note
        edit(day("2026-09-17"), "Send final copy to Rafe", (l) => l.replace("[[Pinecrest Library Brochure|⭕]]", "[[Kestrel Outfitters 2026|⭕]]"));
        r = report();
        for (const p of [PINECREST, KESTREL, W38, SEP, YEAR]) {
            // Brian's words from the test round, as the step says
            const said = r.problems(p).filter((l) => l.includes("Send final copy to Rafe"));
            assert.deepEqual(said, ["> - Project disagreement on [[2026-09-17|9/17/26]] line 19: `Send final copy to Rafe` names and counts toward [[Kestrel Outfitters 2026]], but it's a subtask of [[Write brochure copy]], which is filed in [[Pinecrest Library Brochure]]. Choose one project by running AddProjectLink on one of its task lines or MoveToProject on the task note"], `${p}:\n${r.problems(p).join("\n")}`);
        }
        v.asked.length = 0;
        go(day("2026-09-17"), "Send final copy to Rafe");
        await v.addProjectLink(PINECREST);
        assert.deepEqual(plain(v.asked), [], "nothing is asked");
        assert.match(line(day("2026-09-17"), "Send final copy to Rafe"), /\[\[Pinecrest Library Brochure\|⭕\]\]/);
        assert.deepEqual(plain(report().rules), []);

        // Two projects, with billed time
        go(day("2026-09-11"), SITEMAP);
        await v.schedule("2026-09-18");
        // A sent line in a periodic note has no forward date: its ID ties it to the day it went to
        assert.match(line(day("2026-09-11"), SITEMAP), /^- \[>\] Sitemap and content inventory \[\[Kestrel Outfitters 2026\|⭕\]\] \[\[2026-09-18#\^([a-z0-9]{6})\|9\/18\]\] \^\1$/);
        const id = line(day("2026-09-11"), SITEMAP).match(/\^([a-z0-9]{6})$/)[1];
        assert.equal(line(day("2026-09-18"), SITEMAP), `- [/] Sitemap and content inventory [[Kestrel Outfitters 2026|⭕]] ^${id}`);
        assert.equal(report().rules.length, 0);
        edit(day("2026-09-18"), SITEMAP, (l) => l.replace("[[Kestrel Outfitters 2026|⭕]]", "[[Pinecrest Library Brochure|⭕]]"));
        r = report();
        // Each week lists its own day's line: 9/11 is in 2026w37
        for (const [p, days] of [[KESTREL, ["2026-09-11", "2026-09-18"]], [PINECREST, ["2026-09-11", "2026-09-18"]], [`${PLANNER}/weeks/2026w37.md`, ["2026-09-11"]], [W38, ["2026-09-18"]]]) {
            const said = r.problems(p).filter((l) => l.includes("don't name the same project"));
            assert.deepEqual(said.map((l) => l.match(/^> - \[\[(2026-09-\d\d)\|/)?.[1]).sort(), days, `${p}:\n${r.problems(p).join("\n")}`);
            for (const l of said) assert.ok(l.endsWith("and they don't name the same project: run AddProjectLink on one of its lines and pick the task's one project"), l);
        }
        v.asked.length = 0;
        go(day("2026-09-18"), SITEMAP);
        await v.addProjectLink(KESTREL);
        assert.deepEqual(plain(v.asked), [], "nothing is asked: 9/18 has no time and 9/11 names Kestrel already");
        assert.match(line(day("2026-09-18"), SITEMAP), /\[\[Kestrel Outfitters 2026\|⭕\]\]/);
        assert.deepEqual(plain(report().rules), []);

        // Deadlines that differ
        edit(day("2026-09-14"), "Draft homepage wireframes", (l) => l.replace("[[2026-09-18|🚩 9/18]]", "[[2026-09-27|🚩 9/27]]"));
        r = report();
        for (const p of [KESTREL, W38, SEP, YEAR]) {
            const said = r.problems(p).filter((l) => l.includes("deadlines differ"));
            assert.equal(said.length, 1, `${p}:\n${r.problems(p).join("\n")}`);
            assert.ok(said[0].endsWith("` belongs to a task whose deadlines differ, 9/18/26 and 9/27/26: run DueDate on any of its lines to give it one"), said[0]);
        }
        go(day("2026-09-15"), "Draft homepage wireframes");
        assert.equal(await v.dueDate("2026-09-26"), "Due date");
        for (const [p, text] of [[day("2026-09-14"), "Draft homepage wireframes"], [day("2026-09-15"), "Draft homepage wireframes"], [KESTREL, "Draft homepage wireframes"]]) {
            assert.deepEqual([...line(p, text).matchAll(/\[\[\d{4}-\d{2}-\d{2}\|🚩 [^\]]*\]\]/gu)].map((m) => m[0]), ["[[2026-09-26|🚩 9/26]]"], p);
        }
        assert.match(v.notes()["Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md"], /^due: 2026-09-26$/m);
        assert.deepEqual(plain(report().rules), []);
        assert.deepEqual(v.problems(), []);
    });
}

for (const lag of [false, true]) {
    test(`OBS-256's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text, ch = null) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text), ch); };
        const add = (p, text, after = null) => {
            v.open(p, 0);
            const e = v.app.workspace.activeLeaf.view.editor;
            const last = after === null ? e.lineCount() - 1 : at(p, after);
            e.replaceRange(`\n${text}`, { line: last, ch: e.getLine(last).length });
            v.open(p, at(p, text.trim()));
        };
        const lines = (p) => v.notes()[p].split("\n");
        const toDo = (p) => { const ls = lines(p), from = ls.indexOf("## To Do"); return ls.slice(from + 2, ls.findIndex((l, i) => i > from && /^## /.test(l))).filter(Boolean); };
        const D17 = day("2026-09-17");
        // What it asked since the last look, as the dialog shows it
        const asked = () => plain(v.asked.splice(0)).map((q) => [q.title, `${q.label}: ${q.name}`, ...q.words]);
        const leaves = (to, from) => [["Move subtask?", `Subtask of: ${from}`, `Moving this subtask to ${to} will remove it from its parent note.`]];

        // 1. A nested line to another project: out of its nest, with the ⭕, the cursor on the same words
        const ch = "\t- [ ] Pick a hero".length;
        go(D17, "Pick a hero image", ch);
        await v.addProjectLink(CATALOG);
        assert.deepEqual(plain(v.asked), []);
        const homepage = at(D17, "Homepage build: category pages");
        assert.deepEqual(lines(D17).slice(homepage, homepage + 5), [
            "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
            "\t- [ ] Write the category blurbs",
            "\t\t- Imogen sent the tone guide",
            "\t\t- [ ] Draft the outerwear blurb",
            "- [ ] Pick a hero image for each category [[Kestrel Fall Catalog|⭕]]",
        ]);
        assert.deepEqual(v.placed(), { line: homepage + 4, ch: ch - 1 });
        assert.deepEqual(v.problems(), []);

        // 2. A subtask's day to another project: it asks, then leaves its task note for the new To Do
        const before2 = v.notes();
        go(D17, "Send final copy to Rafe");
        await v.addProjectLink(KESTREL, null);
        assert.deepEqual(asked(), leaves("⭕ Kestrel Outfitters 2026", "Write brochure copy"));
        assert.deepEqual(v.notes(), before2, "Cancel changes nothing");
        go(D17, "Send final copy to Rafe");
        await v.addProjectLink(KESTREL);
        assert.deepEqual(asked(), leaves("⭕ Kestrel Outfitters 2026", "Write brochure copy"));
        assert.equal(line(D17, "Send final copy"), "- [ ] Send final copy to Rafe [[Kestrel Outfitters 2026|⭕]] ^p7d2qe");
        assert.equal(toDo(KESTREL).at(-1), "- [>] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe");
        assert.ok(v.notes()[BROCHURE]);
        assert.equal(line(BROCHURE, "Send final copy"), undefined);
        assert.ok(line(BROCHURE, "First draft") && line(BROCHURE, "Revisions from Rafe"));
        assert.match(line(day("2026-09-11"), "Brochure copy: first draft"), /\[\[Pinecrest Library Brochure\|⭕\]\] \[\[2026-09-15#\^hzt03c\|9\/15\]\] \[\[Write brochure copy\|📝\]\] \^hzt03c$/);
        assert.match(line(day("2026-09-15"), "Brochure copy"), /\[\[Pinecrest Library Brochure\|⭕\]\] \[\[Write brochure copy\|📝\]\] \^hzt03c$/);
        assert.ok(!v.notices.some((n) => /went to|now link/.test(n)), "the question said it all: no notice after");
        assert.deepEqual(v.problems(), []);

        // 3. A subtask sent from a day, then to another project: every line of it leaves its parent
        go(D17, "Find the insurance card");
        await v.schedule("2026-09-21");
        const D21 = day("2026-09-21");
        const id = line(D21, "Find the insurance card").match(/\^([a-z0-9]{6})$/)[1];
        assert.equal(line(D21, "Find the insurance card"), `- [ ] Find the insurance card [[Household|🗃️]] [[Renew car registration#^${id}|↗]] ^${id}`);
        assert.equal(line(D17, "Find the insurance card"), `\t- [>] Find the insurance card [[2026-09-21#^${id}|9/21]] ^${id}`);
        go(D21, "Find the insurance card");
        await v.addProjectLink(GARDEN);
        assert.deepEqual(asked(), leaves("⭕ Garden Club Newsletter", "Renew car registration"));
        assert.equal(line(D21, "Find the insurance card"), `- [ ] Find the insurance card [[Garden Club Newsletter|⭕]] ^${id}`);
        const car = at(D17, "Renew car registration");
        assert.deepEqual(lines(D17).slice(car, car + 2), [
            "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]",
            `- [>] Find the insurance card [[Garden Club Newsletter|⭕]] [[2026-09-21#^${id}|9/21]] ^${id}`,
        ]);
        assert.equal(toDo(GARDEN).at(-1), `- [>] Find the insurance card [[2026-09-21#^${id}|9/21]] ^${id}`);
        assert.equal(line(CAR, "Find the insurance card"), undefined);
        assert.ok(v.notes()[CAR], "its parent stays in Household");
        assert.ok(!v.notices.some((n) => /went to|now link/.test(n)), "the question said it all: no notice after");
        assert.deepEqual(v.problems(), []);

        // 4. A nested line to its task's own project changes nothing; from a bullet under it, to another, it moves out
        go(D17, "Imogen sent the tone guide");
        const before = v.notes()[D17];
        await v.addProjectLink(KESTREL);
        assert.equal(v.notes()[D17], before);
        assert.equal(v.notices.at(-1), "Already in Kestrel Outfitters 2026, with its task");
        go(D17, "Imogen sent the tone guide");
        await v.addProjectLink(PINECREST);
        const top = at(D17, "Homepage build: category pages");
        assert.deepEqual(lines(D17).slice(top, top + 5), [
            "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
            "- [ ] Write the category blurbs [[Pinecrest Library Brochure|⭕]]",
            "\t- Imogen sent the tone guide",
            "\t- [ ] Draft the outerwear blurb",
            "- [ ] Pick a hero image for each category [[Kestrel Fall Catalog|⭕]]",
        ]);
        assert.deepEqual(v.problems(), []);

        // 5. A nested task sent from a project's To Do: its [>] line leaves its parent for the new To Do
        go(CATALOG, "Book two store staff");
        await v.schedule("2026-09-19");
        const D19 = day("2026-09-19");
        const staff = line(D19, "Book two store staff").match(/\^([a-z0-9]{6})$/)[1];
        assert.equal(line(D19, "Book two store staff"), `- [ ] Book two store staff to model the jackets [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`);
        go(D19, "Book two store staff");
        await v.addProjectLink(KESTREL);
        assert.deepEqual(asked(), leaves("⭕ Kestrel Outfitters 2026", "Kestrel Fall Catalog"));
        assert.equal(toDo(KESTREL).at(-1), `- [>] Book two store staff to model the jackets [[2026-09-19#^${staff}|9/19]] ^${staff}`);
        assert.equal(line(D19, "Book two store staff"), `- [ ] Book two store staff to model the jackets [[Kestrel Outfitters 2026|⭕]] ^${staff}`);
        const shoot = at(CATALOG, "Shoot day on the 24th");
        assert.ok(shoot !== -1 && !/^\s/.test(lines(CATALOG)[shoot + 1] ?? ""), "Shoot day stays, with nothing under it");
        assert.equal(line(CATALOG, "Book two store staff"), undefined);
        assert.ok(!v.notices.some((n) => /went to|now link/.test(n)), "the question said it all: no notice after");
        assert.deepEqual(v.problems(), []);

        // 6. A subtask's day with time on it: its time goes with it, nothing asked about the time
        const D16 = day("2026-09-16");
        add(D16, "\t- 3:00pm - 3:30pm", "Revisions from Rafe");
        go(D16, "Revisions from Rafe");
        await v.addProjectLink(GARDEN);
        assert.deepEqual(asked(), leaves("⭕ Garden Club Newsletter", "Write brochure copy"));
        assert.equal(line(D16, "Revisions from Rafe"), "- [x] Revisions from Rafe [[Garden Club Newsletter|⭕]] ^r3v1sn");
        assert.equal(toDo(GARDEN).at(-1), "- [x] Revisions from Rafe [[2026-09-16#^r3v1sn|9/16]] ^r3v1sn");
        assert.equal(line(BROCHURE, "Revisions from Rafe"), undefined);
        const tc = v.plainday.TaskChange, rev = at(D16, "Revisions from Rafe");
        const timed = (await tc.entries([{ file: v.file(D16), at: rev }], v.plainday.TimeReport.appIndex())).get(`${D16}:${rev}`);
        assert.deepEqual(plain(timed.map((e) => [e.project, e.minutes, !!e.disputed])), [[GARDEN, 30, false]], "the time report counts its 30 minutes toward Garden Club Newsletter");
        assert.deepEqual(v.problems(), []);

        // 7. MoveToProject on a subtask's own note: it asks about the note only, and the subtask leaves its parent
        add(BROCHURE, "- [ ] Proof the printed panels", "First draft");
        await v.schedule("2026-09-18");
        const D18 = day("2026-09-18");
        go(D18, "Proof the printed panels");
        await v.addTaskNote();
        const PROOF = "Projects/Freelance/Pinecrest Library Brochure/Proof the printed panels.md";
        assert.ok(v.notes()[PROOF]);
        v.asked.length = 0;
        // You open the note: by then Obsidian has read it
        v.tick();
        const unmoved = v.notes();
        v.open(PROOF, 0);
        await v.moveToProject(POSTER, null);
        assert.deepEqual(asked(), [["Move subtask?", "Subtask of: Write brochure copy", "Moving this subtask to ⭕ Block Party Poster will remove it from its parent note.", "Any subtasks and task notes will also move to ⭕ Block Party Poster."]]);
        assert.deepEqual(v.notes(), unmoved, "Cancel changes nothing");
        v.open(PROOF, 0);
        await v.moveToProject(POSTER);
        assert.ok(v.notes()["Projects/Personal/Block Party Poster/Proof the printed panels.md"] && !v.notes()[PROOF]);
        const proof = line(D18, "Proof the printed panels").match(/\^([a-z0-9]{6})$/)[1];
        assert.equal(toDo(POSTER).at(-1), `- [>] Proof the printed panels [[2026-09-18#^${proof}|9/18]] [[Proof the printed panels|📝]] ^${proof}`);
        assert.equal(line(D18, "Proof the printed panels"), `- [ ] Proof the printed panels [[Block Party Poster|⭕]] [[Proof the printed panels|📝]] ^${proof}`);
        assert.equal(line(BROCHURE, "Proof the printed panels"), undefined);
        assert.ok(v.notes()[BROCHURE], "its parent stays in Pinecrest Library Brochure");
        assert.deepEqual(v.problems(), []);

        // 8. Add note's Leave it on a subtask: it leaves its parent for the note's project
        add(BROCHURE, "- [ ] Order the paper samples", "First draft");
        await v.schedule("2026-09-18");
        const PAPER = "Projects/Freelance/Kestrel Outfitters 2026/Order the paper samples.md";
        await v.app.vault.create(PAPER, "---\ntags:\n- task\nparent: \"[[Kestrel Outfitters 2026|⭕.Freelance.Kestrel Outfitters 2026]]\"\n---\n");
        v.asked.length = 0;
        // You make the note, then go back to 9/18: by then Obsidian has read it
        v.tick();
        go(D18, "Order the paper samples");
        await v.addTaskNote("leave");
        assert.deepEqual(asked(), [["A note with this name already exists", "Task note: Order the paper samples, in ⭕ Kestrel Outfitters 2026",
            "This task will link to that note. Move the note to ⭕ Pinecrest Library Brochure with this task, or leave it where it is and give this task ⭕ Kestrel Outfitters 2026?",
            "Leave it takes this subtask out of its parent note: Write brochure copy.",
            "For a separate note, press Esc and give this task a different name."]]);
        const paper = line(D18, "Order the paper samples").match(/\^([a-z0-9]{6})$/)[1];
        assert.equal(line(D18, "Order the paper samples"), `- [ ] Order the paper samples [[Kestrel Outfitters 2026|⭕]] [[Order the paper samples|📝]] ^${paper}`);
        assert.equal(toDo(KESTREL).at(-1), `- [>] Order the paper samples [[2026-09-18#^${paper}|9/18]] [[Order the paper samples|📝]] ^${paper}`);
        assert.equal(line(BROCHURE, "Order the paper samples"), undefined);
        assert.ok(v.notes()[PAPER] && v.notes()[BROCHURE], "both notes stay where they were");
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-194: a nested task's own deadline and note. Its test plan's steps on the demo, in order.
for (const lag of [false, true]) {
    test(`OBS-194's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text, ch = null) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text), ch); };
        const lines = (p) => v.notes()[p].split("\n");
        const asked = () => plain(v.asked.splice(0)).map((q) => [q.title, `${q.label}: ${q.name}`, ...q.words]);
        // What the time report lists about nested tasks, deadlines and a note in another project
        const reported = () => {
            v.tick();
            const tr = v.plainday.TimeReport, ids = v.plainday.TaskIds;
            const list = Object.entries(v.notes()).filter(([p]) => ids.inSystem(v.file(p))).map(([path, text]) => ({ path, kind: ids.kindOf(v.file(path)), text }));
            const model = { problems: [], projectProblems: [], entries: [], billing: null };
            tr.addTaskProblems(model, tr.appIndex(), list);
            return plain([...model.problems, ...model.projectProblems].filter((p) => p.kind === "subtask" || ["deadline", "subtaskProject", "nestedNote"].includes(p.rule)).map((p) => p.said ?? p.message));
        };
        const D17 = day("2026-09-17");
        const HERO = "Pick a hero image for each category", BOOK = "Book two store staff to model the jackets", PRINT = "Confirm the print run with Rafe";
        const inWords = "\t- [ ] Pick a hero".length;
        const before = reported();

        // 1. A nested task's own deadline: on its line, its task unchanged, the cursor on the same words
        const homepage = line(D17, "Homepage build: category pages");
        go(D17, HERO, inWords);
        await v.dueDate("2026-09-25");
        assert.equal(line(D17, HERO), `\t- [ ] ${HERO} [[2026-09-25|🚩 9/25]] `);
        assert.equal(line(D17, "Homepage build: category pages"), homepage);
        assert.deepEqual(v.placed(), { line: at(D17, HERO), ch: inWords });
        assert.deepEqual(v.notices, []);

        // 2. Its own note: in its task's project, with the 🚩 as its due, the 📝 on the nested line only, no ⭕
        go(D17, HERO, inWords);
        await v.addTaskNote();
        assert.equal(line(D17, HERO), `\t- [ ] ${HERO} [[2026-09-25|🚩 9/25]] [[${HERO}|📝]]`);
        const HERO_NOTE = `Projects/Freelance/Kestrel Outfitters 2026/${HERO}.md`;
        assert.match(v.notes()[HERO_NOTE], /^due: 2026-09-25$/m);
        assert.match(v.notes()[HERO_NOTE], /^parent: "\[\[Kestrel Outfitters 2026[|\]]/m);
        assert.equal(line(D17, "Homepage build: category pages"), homepage);
        assert.deepEqual(asked(), []);
        assert.deepEqual(v.notices, []);

        // 3. A project change on its task takes the nested task's note along, and the question names it
        // By the time you run the next command, Obsidian has read the new note
        v.tick();
        go(D17, "Homepage build: category pages");
        await v.addProjectLink(CATALOG);
        assert.deepEqual(asked(), [["Move task?", ": ", "Any subtasks and task notes will also move to ⭕ Kestrel Fall Catalog."]]);
        assert.equal(line(D17, "Homepage build: category pages"), "- [ ] Homepage build: category pages [[Kestrel Fall Catalog|⭕]]");
        const HERO_CAT = `Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/${HERO}.md`;
        assert.ok(v.notes()[HERO_CAT] && !v.notes()[HERO_NOTE]);
        assert.match(v.notes()[HERO_CAT], /^parent: "\[\[Kestrel Fall Catalog[|\]]/m);
        assert.equal(line(D17, HERO), `\t- [ ] ${HERO} [[2026-09-25|🚩 9/25]] [[${HERO}|📝]]`, "still nested, with no ⭕");
        assert.deepEqual(reported(), before);

        // 4. Due date again, which sets the note's due; from a bullet, the nearest task line above; an event has none
        v.notices.length = 0;
        go(D17, HERO, inWords);
        await v.dueDate("2026-09-28");
        assert.equal(line(D17, HERO), `\t- [ ] ${HERO} [[2026-09-28|🚩 9/28]] [[${HERO}|📝]]`);
        assert.match(v.notes()[HERO_CAT], /^due: 2026-09-28$/m);
        assert.ok(!line(D17, "Homepage build: category pages").includes("🚩"));
        go(D17, "Imogen sent the tone guide");
        await v.dueDate("2026-09-26");
        assert.equal(line(D17, "Write the category blurbs"), "\t- [ ] Write the category blurbs [[2026-09-26|🚩 9/26]] ");
        assert.ok(!line(D17, "Homepage build: category pages").includes("🚩"));
        assert.deepEqual(v.notices, []);
        go(D17, "quick check-in, not billing it");
        assert.equal(await v.dueDate("2026-09-26"), null);
        assert.deepEqual(v.notices.splice(0), ["An event has no deadline, so none was set"]);

        // 5. A change from the nested task's note, to another project than its task's: it's a task of its own
        v.open(HERO_CAT, 0);
        await v.moveToProject(KESTREL);
        assert.deepEqual(asked(), [["Move task?", ": ", "Any subtasks and task notes will also move to ⭕ Kestrel Outfitters 2026."]]);
        const top = at(D17, "Homepage build: category pages");
        assert.deepEqual(lines(D17).slice(top, top + 5), [
            "- [ ] Homepage build: category pages [[Kestrel Fall Catalog|⭕]]",
            "\t- [ ] Write the category blurbs [[2026-09-26|🚩 9/26]] ",
            "\t\t- Imogen sent the tone guide",
            "\t\t- [ ] Draft the outerwear blurb",
            `- [ ] ${HERO} [[Kestrel Outfitters 2026|⭕]] [[2026-09-28|🚩 9/28]] [[${HERO}|📝]]`,
        ]);
        assert.ok(v.notes()[HERO_NOTE] && !v.notes()[HERO_CAT]);

        // 6. In a project note: the note is filed in that project, and the line stays nested
        go(CATALOG, BOOK, "\t- [ ] Book two".length);
        await v.addTaskNote();
        const shoot = at(CATALOG, "Shoot day on the 24th");
        assert.deepEqual(lines(CATALOG).slice(shoot, shoot + 2), ["- [ ] Shoot day on the 24th", `\t- [ ] ${BOOK} [[${BOOK}|📝]]`]);
        const BOOK_NOTE = `Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/${BOOK}.md`;
        assert.ok(v.notes()[BOOK_NOTE]);
        assert.deepEqual(asked(), []);

        // 7. The report: a nested 🚩 against its note's due, and a nested task's note in another project
        go(CATALOG, BOOK, "\t- [ ] Book two".length);
        await v.dueDate("2026-09-23");
        assert.match(v.notes()[BOOK_NOTE], /^due: 2026-09-23$/m);
        assert.deepEqual(reported(), before);
        await v.app.vault.process(v.file(BOOK_NOTE), (t) => t.replace("due: 2026-09-23", "due: 2026-09-26"));
        assert.deepEqual(reported().filter((m) => !before.includes(m)), ["belongs to a task whose deadlines differ, 9/23/26 and 9/26/26: run DueDate on any of its lines to give it one"]);
        go(CATALOG, BOOK, "\t- [ ] Book two".length);
        await v.dueDate("2026-09-23");
        assert.deepEqual(reported(), before);
        const BOOK_PINE = `Projects/Freelance/Pinecrest Library Brochure/${BOOK}.md`;
        await v.app.fileManager.renameFile(v.file(BOOK_NOTE), BOOK_PINE);
        const said = "is nested under a task in [[Kestrel Fall Catalog]], but its note [[Book two store staff to model the jackets]] is filed in [[Pinecrest Library Brochure]]. Run MoveToProject on the note and pick [[Kestrel Fall Catalog]]";
        assert.deepEqual(reported().filter((m) => !before.includes(m)), [said, said], "on both projects");
        v.open(BOOK_PINE, 0);
        await v.moveToProject(CATALOG);
        assert.deepEqual(asked(), [["Move task?", ": ", "Any subtasks and task notes will also move to ⭕ Kestrel Fall Catalog."]]);
        assert.ok(v.notes()[BOOK_NOTE] && !v.notes()[BOOK_PINE]);
        assert.deepEqual(lines(CATALOG).slice(shoot, shoot + 2), ["- [ ] Shoot day on the 24th", `\t- [ ] ${BOOK} [[2026-09-23|🚩 9/23]] [[${BOOK}|📝]]`], "still nested");
        assert.deepEqual(reported(), before);

        // 8. Under an event: its own 🚩 and 📝, and a task note in the event's project
        const call = line(D17, "Call with Rafe Oakes");
        go(D17, PRINT, "\t- [ ] Confirm".length);
        await v.dueDate("2026-09-25");
        go(D17, PRINT, "\t- [ ] Confirm".length);
        await v.addTaskNote();
        assert.equal(line(D17, PRINT), `\t- [ ] ${PRINT} [[2026-09-25|🚩 9/25]] [[${PRINT}|📝]]`);
        assert.match(v.notes()[`Projects/Freelance/Pinecrest Library Brochure/${PRINT}.md`], /^due: 2026-09-25$/m);
        assert.equal(line(D17, "Call with Rafe Oakes"), call);
        assert.deepEqual(reported(), before, "no 🚩 or 📝 on a nested line is listed");
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-264: Schedule on a task nested two deep. Its test plan's steps on the demo, in order.
for (const lag of [false, true]) {
    test(`OBS-264's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const lines = (p) => v.notes()[p].split("\n");
        const nest = (p, text, n) => lines(p).slice(at(p, text), at(p, text) + n);
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        // Every report block the demo renders, as the stand-in has the notes now
        const blocks = () => {
            const vault = readVault(ROOT);
            for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
            return plain([...planReports(loadTimeReport(), vault).blocks]);
        };
        const D17 = day("2026-09-17"), HOME = "Homepage build: category pages", BLURBS = "Write the category blurbs", DRAFT = "Draft the outerwear blurb";
        const NOTE = `Projects/Freelance/Kestrel Outfitters 2026/${BLURBS}.md`;
        const start = blocks();

        // 1. Two deep, from a day
        go(D17, DRAFT);
        await v.schedule("2026-09-19");
        assert.deepEqual(v.notices, []);
        assert.deepEqual(plain(v.asked), []);
        const id = lines(D17)[at(D17, DRAFT)].match(/\^([a-z0-9]+)$/)[1];
        assert.deepEqual(nest(D17, HOME, 5), [
            `- [ ] ${HOME} [[Kestrel Outfitters 2026|⭕]]`,
            "\t- [ ] Pick a hero image for each category",
            `\t- [ ] ${BLURBS} [[${BLURBS}|📝]]`,
            "\t\t- Imogen sent the tone guide",
            `\t\t- [>] ${DRAFT} [[2026-09-19#^${id}|9/19]] ^${id}`,
        ]);

        // 2. The parent's note and the new day
        assert.match(v.notes()[NOTE], /\nparent: "\[\[Kestrel Outfitters 2026[|\]].*\ndue:\n---\n/);
        assert.ok(v.notes()[NOTE].endsWith(`---\n- [>] ${DRAFT} [[2026-09-19#^${id}|9/19]] ^${id}\n`), v.notes()[NOTE]);
        const open = `- [ ] ${DRAFT} [[Kestrel Outfitters 2026|⭕]] [[${BLURBS}#^${id}|↗]] ^${id}`;
        const top19 = v.plainday.CalendarSync.checklist(lines(day("2026-09-19")));
        assert.equal(lines(day("2026-09-19"))[top19.end], open, "the last line of its first checklist");

        // 3. Moving it again
        go(day("2026-09-19"), DRAFT);
        await v.schedule("2026-09-22");
        assert.equal(v.notices.at(-1), "Moved to 9/22");
        assert.ok(lines(day("2026-09-22")).includes(open) && !lines(day("2026-09-19")).includes(open));
        const sent = `- [>] ${DRAFT} [[2026-09-22#^${id}|9/22]] ^${id}`;
        assert.equal(lines(D17)[at(D17, DRAFT)], `\t\t${sent}`);
        assert.ok(v.notes()[NOTE].endsWith(`---\n${sent}\n`));

        // 4. The report: nothing listed, and every block as it was
        assert.deepEqual(v.problems(), []);
        assert.deepEqual(blocks(), start);

        // 5. Scheduling the whole task afterwards: the nested task in between is forwarded like its task
        const said = v.notices.length;
        go(D17, HOME);
        await v.schedule("2026-09-18");
        assert.equal(v.notices.length, said, "no notice");
        const task = lines(D17)[at(D17, HOME)].match(/\^([a-z0-9]+)$/)[1];
        assert.deepEqual(nest(D17, HOME, 5), [
            `- [>] ${HOME} [[Kestrel Outfitters 2026|⭕]] [[2026-09-18#^${task}|9/18]] ^${task}`,
            `\t- [>] ${BLURBS} [[${BLURBS}|📝]]`,
            "\t\t- Imogen sent the tone guide",
            `\t\t${sent}`,
            "- [ ] Send final copy to Rafe [[Pinecrest Library Brochure|⭕]] [[Write brochure copy#^p7d2qe|↗]] ^p7d2qe",
        ]);
        const D18 = day("2026-09-18");
        assert.deepEqual(nest(D18, HOME, 3), [`- [ ] ${HOME} [[Kestrel Outfitters 2026|⭕]] ^${task}`, "\t- [ ] Pick a hero image for each category", `\t- [ ] ${BLURBS} [[${BLURBS}|📝]]`]);
        assert.ok(!/^\t/.test(lines(D18)[at(D18, HOME) + 3] ?? ""), "and nothing else under it");
        assert.deepEqual(v.problems(), []);

        // 6. A project change on the task
        go(D18, HOME);
        await v.addProjectLink(CATALOG);
        assert.equal(plain(v.asked).at(-1).title, "Move task?");
        assert.ok(v.notes()[NOTE.replace(`/${BLURBS}`, `/Kestrel Fall Catalog/${BLURBS}`)] && !v.notes()[NOTE]);
        assert.equal(lines(D17)[at(D17, HOME)], `- [>] ${HOME} [[Kestrel Fall Catalog|⭕]] [[2026-09-18#^${task}|9/18]] ^${task}`);
        assert.equal(lines(D18)[at(D18, HOME)], `- [ ] ${HOME} [[Kestrel Fall Catalog|⭕]] ^${task}`);
        assert.ok(lines(day("2026-09-22")).includes(`- [ ] ${DRAFT} [[Kestrel Fall Catalog|⭕]] [[${BLURBS}#^${id}|↗]] ^${id}`));
        assert.ok(![...nest(D17, HOME, 4).slice(1), ...nest(D18, HOME, 3).slice(1)].some((l) => l.includes("⭕")), "no nested line has a ⭕");
        assert.deepEqual(v.problems(), []);

        // 7. In a task note, with an invented line: it stays where it is, and no note is made
        const WIRES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md", PHONE = "Check the mobile PDF on a phone", TRY = "Try it on a small phone";
        v.open(WIRES, at(WIRES, PHONE));
        const e = v.app.workspace.activeLeaf.view.editor, n = at(WIRES, PHONE);
        e.replaceRange(`\n\t\t- [ ] ${TRY}`, { line: n, ch: e.getLine(n).length });
        const had = Object.keys(v.notes());
        const quiet = v.notices.length;
        go(WIRES, TRY);
        await v.schedule("2026-09-23");
        const tid = lines(WIRES)[at(WIRES, TRY)].match(/\^([a-z0-9]+)$/)[1];
        assert.equal(lines(WIRES)[at(WIRES, TRY)], `\t\t- [>] ${TRY} [[2026-09-23#^${tid}|9/23]] ^${tid}`);
        assert.equal(lines(WIRES)[at(WIRES, PHONE)], `\t- [ ] ${PHONE}`);
        assert.ok(lines(day("2026-09-23")).includes(`- [ ] ${TRY} [[Kestrel Outfitters 2026|⭕]] [[Draft homepage wireframes#^${tid}|↗]] ^${tid}`));
        assert.deepEqual(Object.keys(v.notes()).filter((p) => !had.includes(p)).filter((p) => p !== day("2026-09-23")), [], "no note made");
        assert.equal(v.notices.length, quiet, "no notice");
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-357's QA steps: a project change takes along a nested task Schedule sent on its own, from a task note and from
// a project's To Do
for (const lag of [false, true]) {
    test(`OBS-357's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const lines = (p) => v.notes()[p].split("\n");
        const toDo = (p) => { const ls = lines(p), from = ls.indexOf("## To Do"); return ls.slice(from + 2, ls.findIndex((l, i) => i > from && /^## /.test(l))).filter(Boolean); };
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const WIRES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md";
        const AWAY = "Projects/Personal/Garden Club Newsletter/Draft homepage wireframes.md";
        const PHONE = "Check the mobile PDF on a phone", SHOOT = "Shoot day on the 24th", STAFF = "Book two store staff to model the jackets";
        const D14 = day("2026-09-14"), D15 = day("2026-09-15"), D18 = day("2026-09-18");

        // 1. Setup: a nested task in a task note, sent on its own to 9/18
        go(WIRES, PHONE);
        await v.schedule("2026-09-18");
        const phone = idOf(line(WIRES, PHONE));
        assert.equal(line(WIRES, PHONE), `\t- [>] ${PHONE} [[2026-09-18#^${phone}|9/18]] ^${phone}`);
        assert.equal(line(D18, PHONE), `- [ ] ${PHONE} [[Kestrel Outfitters 2026|⭕]] [[Draft homepage wireframes#^${phone}|↗]] ^${phone}`);
        assert.deepEqual(v.problems(), []);

        // 2. MoveToProject on the task note: its days and the sent nested task's day take the project
        v.asked.length = 0;
        v.open(WIRES, 0);
        await v.moveToProject(GARDEN);
        assert.deepEqual(plain(v.asked).map((q) => q.title), ["Move task?"]);
        assert.ok(v.notes()[AWAY] && !v.notes()[WIRES]);
        for (const p of [D14, D15]) assert.match(line(p, "Draft homepage wireframes"), /\[\[Garden Club Newsletter\|⭕\]\] \[\[2026-09-18\|🚩 9\/18\]\](?: \[\[2026-09-15#\^w2h5nf\|9\/15\]\])? \[\[Draft homepage wireframes\|📝\]\] \^w2h5nf$/, p);
        assert.equal(line(D18, PHONE), `- [ ] ${PHONE} [[Garden Club Newsletter|⭕]] [[Draft homepage wireframes#^${phone}|↗]] ^${phone}`);
        assert.match(v.notices.at(-1), /3 lines now link ⭕ Garden Club Newsletter/);
        assert.deepEqual(v.problems(), []);

        // 3. AddProjectLink on its day brings it all back
        v.asked.length = 0;
        go(D15, "Draft homepage wireframes");
        await v.addProjectLink(KESTREL);
        assert.ok(v.notes()[WIRES] && !v.notes()[AWAY]);
        assert.equal(line(D18, PHONE), `- [ ] ${PHONE} [[Kestrel Outfitters 2026|⭕]] [[Draft homepage wireframes#^${phone}|↗]] ^${phone}`);
        assert.deepEqual(v.problems(), []);

        // 4. Setup: a nested task in a project's To Do sent on its own, then its task, both to 9/18: the subtask goes
        // under its task there (OBS-373)
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        go(CATALOG, SHOOT);
        await v.schedule("2026-09-18");
        const shoot = idOf(line(CATALOG, SHOOT)), staff = idOf(line(CATALOG, STAFF));
        assert.deepEqual(toDo(CATALOG).slice(2, 4), [`- [>] ${SHOOT} [[2026-09-18#^${shoot}|9/18]] ^${shoot}`, `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`]);
        assert.equal(line(D18, SHOOT), `- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`);
        assert.equal(line(D18, STAFF), `\t- [ ] ${STAFF} ^${staff}`);
        assert.deepEqual(v.problems(), []);

        // 5. AddProjectLink on the task's day: its block goes to the new To Do, its day line takes the project, and the
        // subtask's line stays under it
        v.asked.length = 0;
        go(D18, SHOOT);
        await v.addProjectLink(KESTREL);
        assert.deepEqual(plain(v.asked), [], "nothing asks");
        assert.deepEqual(toDo(KESTREL).slice(-2), [`- [>] ${SHOOT} [[2026-09-18#^${shoot}|9/18]] ^${shoot}`, `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`]);
        assert.equal(line(CATALOG, SHOOT), undefined);
        assert.equal(line(CATALOG, STAFF), undefined);
        assert.equal(line(D18, SHOOT), `- [ ] ${SHOOT} [[Kestrel Outfitters 2026|⭕]] ^${shoot}`);
        assert.equal(line(D18, STAFF), `\t- [ ] ${STAFF} ^${staff}`);
        assert.equal(v.notices.at(-1), "Its line in Kestrel Fall Catalog went to Kestrel Outfitters 2026's To Do");
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-372's QA steps: the report lists a nested task Schedule sent on its own whose day is in another project than its
// task, from a task note and from a project's To Do, and AddProjectLink on the day brings it back
for (const lag of [false, true]) {
    test(`OBS-372's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(v.lineOf(p, text), -1, `${p}: ${text}`); v.open(p, v.lineOf(p, text)); };
        const edit = (p, text, change) => {
            const at = v.lineOf(p, text);
            v.open(p, at);
            const was = v.notes()[p].split("\n")[at];
            v.app.workspace.activeLeaf.view.editor.replaceRange(change(was), { line: at, ch: 0 }, { line: at, ch: was.length });
            assert.notEqual(line(p, text), was);
        };
        // A TimeReport run on the demo as the stand-in has it now: each note's Problems callout, by path
        const report = () => {
            const vault = readVault(ROOT);
            for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
            const plan = planReports(loadTimeReport(), vault);
            return (p, text) => (plan.blocks.get(p) ?? "").split("\n").filter((l) => l.startsWith("> - ") && l.includes(text));
        };
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const WIRES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md";
        const W38 = `${PLANNER}/weeks/2026w38.md`, D18 = day("2026-09-18");
        const PHONE = "Check the mobile PDF on a phone", STAFF = "Book two store staff to model the jackets";
        assert.deepEqual(report()(W38, "Project disagreement"), [], "the demo lists none");

        // 1. A nested task sent from a task note, its day's ⭕ changed by hand
        go(WIRES, PHONE);
        await v.schedule("2026-09-18");
        const phone = idOf(line(WIRES, PHONE));
        assert.equal(line(WIRES, PHONE), `\t- [>] ${PHONE} [[2026-09-18#^${phone}|9/18]] ^${phone}`);
        assert.deepEqual(report()(W38, PHONE), [], "nothing while the day agrees");
        edit(D18, PHONE, (l) => l.replace("[[Kestrel Outfitters 2026|⭕]]", "[[Garden Club Newsletter|⭕]]"));
        let listed = report();
        const phoneAt = v.lineOf(D18, PHONE) + 1;
        for (const p of [W38, KESTREL, GARDEN]) {
            assert.deepEqual(listed(p, PHONE), [`> - Project disagreement on [[2026-09-18|9/18/26]] line ${phoneAt}: \`${PHONE}\` names and counts toward [[Garden Club Newsletter]], but it's a subtask of [[Draft homepage wireframes]], which is filed in [[Kestrel Outfitters 2026]]. Choose one project by running AddProjectLink on one of its task lines or MoveToProject on the task note`], p);
        }

        // 2. AddProjectLink on that day line, picking the task's project, brings it back
        go(D18, PHONE);
        await v.addProjectLink(KESTREL);
        assert.equal(line(D18, PHONE), `- [ ] ${PHONE} [[Kestrel Outfitters 2026|⭕]] [[Draft homepage wireframes#^${phone}|↗]] ^${phone}`);
        assert.equal(line(WIRES, PHONE), `\t- [>] ${PHONE} [[2026-09-18#^${phone}|9/18]] ^${phone}`, "still nested under its task");
        listed = report();
        for (const p of [W38, KESTREL, GARDEN]) assert.deepEqual(listed(p, PHONE), [], p);

        // 3. A nested task sent from a project's To Do, its day's ⭕ changed by hand
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        const staff = idOf(line(CATALOG, STAFF));
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`);
        assert.deepEqual(report()(W38, STAFF), [], "nothing while the day agrees");
        edit(D18, STAFF, (l) => l.replace(`[[Kestrel Fall Catalog#^${staff}|⭕]]`, "[[Garden Club Newsletter|⭕]]"));
        listed = report();
        const at = v.lineOf(CATALOG, STAFF) + 1, on18 = v.lineOf(D18, STAFF) + 1;
        assert.deepEqual(listed(W38, STAFF), [`> - [[2026-09-18|9/18/26]] line ${on18}: \`- [ ] ${STAFF} [[Garden Club Newsletter|⭕]] ^${staff.slice(0, 1)}…\` is the same task as [[Kestrel Fall Catalog|Kestrel Fall Catalog]] line ${at}, and they don't name the same project: run AddProjectLink on one of its lines and pick the task's one project`], "as a line at the To Do's left edge is");
        // Each project lists both lines: the day's, and the To Do's, which its own note calls "This project note"
        const TWO = "don't name the same project";
        for (const p of [CATALOG, GARDEN]) assert.equal(listed(p, TWO).length, 2, `${p}:\n${listed(p, TWO).join("\n")}`);
        assert.ok(listed(CATALOG, TWO).includes(`> - This project note has a task line (line ${at}) that is the same task as [[2026-09-18|9/18/26]] line ${on18}, and they don't name the same project: run AddProjectLink on one of its lines and pick the task's one project`));

        // 4. AddProjectLink on that day line, picking the task's project, brings it back
        go(D18, STAFF);
        await v.addProjectLink(CATALOG);
        assert.equal(line(D18, STAFF), `- [ ] ${STAFF} [[Kestrel Fall Catalog|⭕]] ^${staff}`);
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`, "still nested under its task");
        listed = report();
        for (const p of [W38, CATALOG, GARDEN]) assert.deepEqual(listed(p, TWO), [], p);
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-373's QA steps: a subtask and its task on the same day, in either order, end up as one task there, the subtask
// nested under it, from a project's To Do and from a day
for (const lag of [false, true]) {
    test(`OBS-373's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const lines = (p) => v.notes()[p].split("\n");
        const nest = (p, text, n) => lines(p).slice(at(p, text), at(p, text) + n);
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const add = (p, text, after) => {
            v.open(p, 0);
            const e = v.app.workspace.activeLeaf.view.editor, last = at(p, after);
            e.replaceRange(`\n${text}`, { line: last, ch: e.getLine(last).length });
            v.open(p, at(p, text.trim()));
        };
        const SHOOT = "Shoot day on the 24th", STAFF = "Book two store staff to model the jackets", RACK = "Rent a rolling rack";
        const HOME = "Homepage build: category pages", HERO = "Pick a hero image for each category", BLURBS = "Write the category blurbs";
        const D17 = day("2026-09-17"), D18 = day("2026-09-18"), D19 = day("2026-09-19");

        // 1. The task lands on its subtask's day: the subtask goes under it there
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        const said = v.notices.length;
        go(CATALOG, SHOOT);
        await v.schedule("2026-09-18");
        const shoot = idOf(line(CATALOG, SHOOT)), staff = idOf(line(CATALOG, STAFF));
        assert.deepEqual(lines(D18).slice(-3), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`, ""]);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), [`- [>] ${SHOOT} [[2026-09-18#^${shoot}|9/18]] ^${shoot}`, `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`]);
        assert.equal(v.notices.length, said, "no notice");
        assert.deepEqual(v.problems(), []);

        // 3. Moving the task on takes the subtask along, and the To Do's subtask line names the new day too
        go(D18, SHOOT);
        await v.schedule("2026-09-19");
        assert.equal(line(D18, SHOOT), undefined);
        assert.equal(line(D18, STAFF), undefined);
        assert.deepEqual(nest(D19, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), [`- [>] ${SHOOT} [[2026-09-19#^${shoot}|9/19]] ^${shoot}`, `\t- [>] ${STAFF} [[2026-09-19#^${staff}|9/19]] ^${staff}`]);
        assert.deepEqual(v.problems(), []);

        // 4. A subtask sent to a day its task is on goes under it there, after what's under it
        add(CATALOG, `\t- [ ] ${RACK}`, STAFF);
        await v.schedule("2026-09-19");
        const rack = idOf(line(CATALOG, RACK));
        assert.deepEqual(nest(D19, SHOOT, 4), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`, `\t- [ ] ${RACK} ^${rack}`, ""]);
        assert.equal(line(CATALOG, RACK), `\t- [>] ${RACK} [[2026-09-19#^${rack}|9/19]] ^${rack}`);
        assert.deepEqual(v.problems(), []);

        // 5. Ticking the subtask on its day ticks its line in the To Do
        go(D19, STAFF);
        await v.box("x");
        assert.match(line(CATALOG, STAFF), /^\t- \[x\] Book two store staff/);
        assert.deepEqual(v.problems(), []);

        // 6. From a day: the subtask goes by way of its task's note, then the task lands on the same day
        go(D17, HERO);
        await v.schedule("2026-09-19");
        const NOTE = "Homepage build - category pages";
        assert.ok(v.notes()[`Projects/Freelance/Kestrel Outfitters 2026/${NOTE}.md`], "Add note makes its task's note, as before");
        const hero = idOf(line(D19, HERO));
        // Time logged under it on 9/19 becomes the task's when the task comes (Brian, 12/3)
        v.open(D19, at(D19, HERO));
        const ed = v.app.workspace.activeLeaf.view.editor, h = at(D19, HERO);
        ed.replaceRange("\n\t- 2:00pm - 2:30pm", { line: h, ch: ed.getLine(h).length });
        go(D17, HOME);
        await v.schedule("2026-09-19");
        const home = idOf(line(D17, HOME));
        // At the top of the task's lines, where its own time goes (OBS-381, Brian, 12/18)
        assert.deepEqual(nest(D19, HOME, 6), [
            `- [ ] ${HOME} [[Kestrel Outfitters 2026|⭕]] [[${NOTE}|📝]] ^${home}`,
            `\t- 2:00pm - 2:30pm: ${HERO}`,
            `\t- [ ] ${BLURBS}`,
            "\t\t- Imogen sent the tone guide",
            "\t\t- [ ] Draft the outerwear blurb",
            `\t- [ ] ${HERO} ^${hero}`,
        ]);
        assert.deepEqual(nest(D17, HOME, 2), [
            `- [>] ${HOME} [[Kestrel Outfitters 2026|⭕]] [[2026-09-19#^${home}|9/19]] [[${NOTE}|📝]] ^${home}`,
            `\t- [>] ${HERO} [[2026-09-19#^${hero}|9/19]] ^${hero}`,
        ]);
        assert.deepEqual(v.problems(), []);

        // 7. The subtask on its own to 9/18, as before; then the task's line moves there too, and they meet again
        go(D19, `] ${HERO}`);
        await v.schedule("2026-09-18");
        assert.equal(line(D19, `] ${HERO}`), `\t- [>] ${HERO} [[2026-09-18#^${hero}|9/18]] ^${hero}`);
        assert.equal(line(D18, HERO), `- [ ] ${HERO} [[Kestrel Outfitters 2026|⭕]] [[${NOTE}#^${hero}|↗]] ^${hero}`);
        go(D17, HOME);
        await v.schedule("2026-09-18");
        // Started: the time 9/19 took over from the hero line stays there, under its [>] line
        assert.deepEqual(nest(D18, HOME, 5), [
            `- [/] ${HOME} [[Kestrel Outfitters 2026|⭕]] [[${NOTE}|📝]] ^${home}`,
            `\t- [ ] ${BLURBS}`,
            "\t\t- Imogen sent the tone guide",
            "\t\t- [ ] Draft the outerwear blurb",
            `\t- [ ] ${HERO} ^${hero}`,
        ]);
        assert.deepEqual(nest(D19, HOME, 3), [
            `- [>] ${HOME} [[Kestrel Outfitters 2026|⭕]] [[2026-09-18#^${home}|9/18]] [[${NOTE}|📝]] ^${home}`,
            `\t- 2:00pm - 2:30pm: ${HERO}`,
            `\t- [>] ${HERO} [[2026-09-18#^${hero}|9/18]] ^${hero}`,
        ]);
        assert.ok(!/^\t/.test(lines(D19)[at(D19, HOME) + 3] ?? ""), "and nothing else under it");
        assert.deepEqual(v.problems(), []);

        // The reports list nothing about any of them
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        const vault = readVault(ROOT);
        for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
        const listed = [...planReports(loadTimeReport(), vault).blocks.values()].flatMap((b) => b.split("\n")).filter((l) => l.startsWith("> - "));
        assert.deepEqual(listed.filter((l) => [SHOOT, STAFF, RACK, HOME, HERO, BLURBS].some((t) => l.includes(t))), []);
    });

    // OBS-381's QA steps: time moved up from the subtask's line names it in its note, and the timesheet shows it there
    test(`OBS-381's QA steps on the demo: time moved up from a subtask's line names the subtask in its note${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const lines = (p) => v.notes()[p].split("\n");
        const HOME = "Homepage build: category pages", HERO = "Pick a hero image for each category";
        const D17 = day("2026-09-17"), D18 = day("2026-09-18"), D19 = day("2026-09-19");

        // 1. The subtask to 9/19, and two entries under it there
        go(D17, HERO);
        await v.schedule("2026-09-19");
        go(D19, `] ${HERO}`);
        const ed = v.app.workspace.activeLeaf.view.editor, h = at(D19, `] ${HERO}`);
        ed.replaceRange("\n\t- 2:00pm - 2:30pm\n\t- 3:00pm - 3:15pm: 🆓 sizes from the shoot", { line: h, ch: ed.getLine(h).length });

        // 2. Its task to 9/19: the entries move up to the top of the task's lines, each naming it (Brian, 12/18)
        go(D17, `] ${HOME}`);
        await v.schedule("2026-09-19");
        const home = at(D19, `] ${HOME}`);
        assert.match(lines(D19)[home], /^- \[ \] Homepage build: category pages /);
        assert.deepEqual(lines(D19).slice(home + 1, home + 4), [
            `\t- 2:00pm - 2:30pm: ${HERO}`,
            `\t- 3:00pm - 3:15pm: 🆓 ${HERO}: sizes from the shoot`,
            "\t- [ ] Write the category blurbs",
        ]);
        const hero = at(D19, `] ${HERO}`);
        assert.match(lines(D19)[hero], /^\t- \[ \] Pick a hero image for each category \^[a-z0-9]+$/);
        assert.equal(lines(D19)[hero + 1], "", "nothing under the hero line");
        assert.deepEqual(v.problems(), []);

        // 3. The timesheet lists both on 9/19 as the task's, the 2:00pm one billable and the 3:00pm one 🆓, each with its
        // note, and the report lists nothing about them
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        const { segments } = await import("./tables.mjs");
        const report = () => {
            const vault = readVault(ROOT);
            for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
            const { blocks } = planReports(loadTimeReport(), vault);
            const sheet = blocks.get("Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026 timesheet.md").split("\n");
            const sat = sheet.findIndex((l) => l.includes("Sat 9/19"));
            assert.notEqual(sat, -1);
            // 9/19's rows, up to the next day's: free mark, time, project, bill, 🆓, task, notes, invoice
            const next = sheet.findIndex((l, i) => i > sat && /\*\*\[\[2026-/.test(l));
            const rows = sheet.slice(sat + 1, next).map((l) => segments(l).map((c) => c.trim()));
            const listed = [...blocks.values()].flatMap((b) => b.split("\n")).filter((l) => l.startsWith("> - "));
            return { rows, listed: listed.filter((l) => [HOME, HERO, "2026-09-19"].some((t) => l.includes(t))) };
        };
        const KESTREL = "[[Kestrel Outfitters 2026]]";
        const first = report();
        assert.deepEqual(first.rows, [
            ["", "2:00pm - 2:30pm", KESTREL, "0.50", "", HOME, HERO, ""],
            ["🆓", "3:00pm - 3:15pm", KESTREL, "", "0.25", HOME, `${HERO}: sizes from the shoot`, ""],
        ]);
        assert.deepEqual(first.listed, []);

        // 4. The task on to 9/18, its [>] line staying on 9/19 with its time; the subtask back to 9/19 on its own, with
        // two entries under it there, one before the task's and one after
        go(D19, `] ${HOME}`);
        await v.schedule("2026-09-18");
        assert.match(lines(D19)[at(D19, `] ${HOME}`)], /^- \[>\] Homepage build: category pages /);
        go(D18, `] ${HERO}`);
        await v.schedule("2026-09-19");
        const back = at(D19, `] ${HERO}`);
        assert.match(lines(D19)[back], /^- \[ \] Pick a hero image for each category /);
        v.open(D19, back);
        const ed2 = v.app.workspace.activeLeaf.view.editor;
        ed2.replaceRange("\n\t- 11:00am - 11:30am\n\t- 4:00pm - 4:30pm: crops for the banner", { line: back, ch: ed2.getLine(back).length });

        // 5. The task back to 9/19: its line there reopens, and the subtask's entries go in among its own by start time
        go(D18, `] ${HOME}`);
        await v.schedule("2026-09-19");
        const again = at(D19, `] ${HOME}`);
        assert.match(lines(D19)[again], /^- \[\/\] Homepage build: category pages /);
        assert.deepEqual(lines(D19).slice(again + 1, again + 6), [
            `\t- 11:00am - 11:30am: ${HERO}`,
            `\t- 2:00pm - 2:30pm: ${HERO}`,
            `\t- 3:00pm - 3:15pm: 🆓 ${HERO}: sizes from the shoot`,
            `\t- 4:00pm - 4:30pm: ${HERO}: crops for the banner`,
            "\t- [ ] Write the category blurbs",
        ]);
        const hero2 = at(D19, `] ${HERO}`);
        assert.match(lines(D19)[hero2], /^\t- \[ \] Pick a hero image for each category \^[a-z0-9]+$/);
        assert.equal(lines(D19)[hero2 + 1], "", "nothing under the hero line");
        assert.deepEqual(v.problems(), []);
        const second = report();
        assert.deepEqual(second.rows.map((r) => [r[1], r[3], r[4], r[5], r[6]]), [
            ["11:00am - 11:30am", "0.50", "", HOME, HERO],
            ["2:00pm - 2:30pm", "0.50", "", HOME, HERO],
            ["3:00pm - 3:15pm", "", "0.25", HOME, `${HERO}: sizes from the shoot`],
            ["4:00pm - 4:30pm", "0.50", "", HOME, `${HERO}: crops for the banner`],
        ]);
        assert.deepEqual(second.listed, []);
    });

    // Beyond the test plan: a subtask's line that's finished, or has time under it, stays where it is
    test(`OBS-373: a subtask line with time under it goes under its task, its entries moved up to the task; a finished one, or one whose time would bill otherwise, stays${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const SHOOT = "Shoot day on the 24th", STAFF = "Book two store staff to model the jackets";
        const D18 = day("2026-09-18");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        const staff = idOf(line(D18, STAFF));
        // Time logged under it on 9/18, with a note: the entries become the task's, so they still count (Brian, 12/3)
        v.open(D18, at(D18, STAFF));
        const e = v.app.workspace.activeLeaf.view.editor, n = at(D18, STAFF);
        e.replaceRange("\n\t- 2:00pm - 2:30pm\n\t- Ask about sizes\n\t- 3:00pm - 3:15pm: 🆓 quick check", { line: n, ch: e.getLine(n).length });
        go(CATALOG, SHOOT);
        await v.schedule("2026-09-18");
        const shoot = idOf(line(D18, SHOOT));
        const d18 = v.notes()[D18].split("\n");
        assert.deepEqual(d18.slice(at(D18, SHOOT), at(D18, SHOOT) + 5), [
            `- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`,
            `\t- 2:00pm - 2:30pm: ${STAFF}`,
            `\t- 3:00pm - 3:15pm: 🆓 ${STAFF}: quick check`,
            `\t- [ ] ${STAFF} ^${staff}`,
            "\t\t- Ask about sizes",
        ]);
        assert.equal(d18.filter((l) => l.includes(`] ${STAFF}`)).length, 1);
        assert.deepEqual(v.problems(), []);
        assert.deepEqual(v.check(), []);

        // 🆓 on its line and not the task's: under the task its time would bill, so it stays
        const f = standIn({ notes: notes(), today: "2026-09-20", lag });
        const fline = (p, text) => f.notes()[p].split("\n").find((l) => l.includes(text));
        f.open(CATALOG, f.lineOf(CATALOG, STAFF));
        await f.schedule("2026-09-18");
        f.open(D18, f.lineOf(D18, STAFF));
        const fe = f.app.workspace.activeLeaf.view.editor, fn = f.lineOf(D18, STAFF);
        fe.replaceRange(" 🆓", { line: fn, ch: fe.getLine(fn).indexOf(" [[") });
        fe.replaceRange("\n\t- 2:00pm - 2:30pm", { line: fn, ch: fe.getLine(fn).length });
        const free = fline(D18, STAFF);
        assert.match(free, /^- \[ \] Book two store staff to model the jackets 🆓 \[\[/);
        f.open(CATALOG, f.lineOf(CATALOG, SHOOT));
        await f.schedule("2026-09-18");
        assert.equal(fline(D18, STAFF), free);
        assert.equal(f.notes()[D18].split("\n")[f.lineOf(D18, STAFF) + 1], "\t- 2:00pm - 2:30pm");
        assert.deepEqual(f.problems(), []);

        // Done on 9/18 before its task came: it stays too
        const w = standIn({ notes: notes(), today: "2026-09-20", lag });
        const wline = (p, text) => w.notes()[p].split("\n").find((l) => l.includes(text));
        w.open(CATALOG, w.lineOf(CATALOG, STAFF));
        await w.schedule("2026-09-18");
        w.open(D18, w.lineOf(D18, STAFF));
        await w.click();
        const done = wline(D18, STAFF);
        assert.match(done, /^- \[x\] /);
        w.open(CATALOG, w.lineOf(CATALOG, SHOOT));
        await w.schedule("2026-09-18");
        assert.equal(wline(D18, STAFF), done);
        assert.deepEqual(w.problems(), []);
    });

    test(`OBS-373: a subtask moved back onto a day where its [>] line sits under its open task opens that line, not a second one${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const nest = (p, text, n) => v.notes()[p].split("\n").slice(at(p, text), at(p, text) + n);
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const SHOOT = "Shoot day on the 24th", STAFF = "Book two store staff to model the jackets";
        const D18 = day("2026-09-18"), D19 = day("2026-09-19");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        go(CATALOG, SHOOT);
        await v.schedule("2026-09-18");
        const shoot = idOf(line(CATALOG, SHOOT)), staff = idOf(line(CATALOG, STAFF));
        // On to 9/19 on its own: its line under its task on 9/18 is [>] (OBS-364)
        go(D18, STAFF);
        await v.schedule("2026-09-19");
        assert.equal(line(D18, STAFF), `\t- [>] ${STAFF} [[2026-09-19#^${staff}|9/19]] ^${staff}`);
        assert.equal(line(D19, STAFF), `- [ ] ${STAFF} [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`);
        // And back to 9/18
        go(D19, STAFF);
        await v.schedule("2026-09-18");
        assert.equal(line(D19, STAFF), undefined);
        assert.deepEqual(nest(D18, SHOOT, 3), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`, ""]);
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026-09-18#^${staff}|9/18]] ^${staff}`);
        assert.deepEqual(v.problems(), []);
    });
    test(`OBS-373: a task that brings its subtask back onto a day with the subtask's [>] line opens that line, not a second one${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const pick = (p, re) => v.notes()[p].split("\n").filter((l) => re.test(l));
        const D17 = day("2026-09-17"), D19 = day("2026-09-19");
        const HOME = "Homepage build: category pages", HERO = "Pick a hero image for each category";
        go(D17, HERO);
        await v.schedule("2026-09-19");
        go(D17, `] ${HOME}`);
        await v.schedule("2026-09-19");
        go(D19, `] ${HOME}`);
        await v.schedule("2026-09-17");
        const hero = pick(D17, new RegExp(HERO));
        assert.equal(hero.length, 1);
        assert.match(hero[0], /^\t- \[ \] Pick a hero image for each category \^[a-z0-9]+$/);
        assert.deepEqual(pick(D19, new RegExp(`${HOME}|${HERO}`)), []);
        assert.match(pick("Projects/Freelance/Kestrel Outfitters 2026/Homepage build - category pages.md", new RegExp(HERO))[0], /\[\[2026-09-17#\^[a-z0-9]+\|9\/17\]\]/);
        assert.deepEqual(v.problems(), []);

        // With time under the subtask's [>] line at the left edge, that line opens, and goes under its task with its time
        // moved up to the task
        const w = standIn({ notes: notes(), today: "2026-09-20", lag });
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const D18 = day("2026-09-18");
        const wgo = (p, text) => w.open(p, w.lineOf(p, text));
        wgo(CATALOG, STAFF);
        await w.schedule("2026-09-18");
        const n = w.lineOf(D18, `] ${STAFF}`), ed = w.app.workspace.activeLeaf.view.editor;
        wgo(D18, `] ${STAFF}`);
        ed.replaceRange("\n\t- 2:00pm - 2:30pm", { line: n, ch: ed.getLine(n).length });
        wgo(D18, `] ${STAFF}`);
        await w.schedule("2026-09-19");
        wgo(CATALOG, `] ${SHOOT}`);
        await w.schedule("2026-09-19");
        wgo(day("2026-09-19"), `] ${SHOOT}`);
        await w.schedule("2026-09-18");
        const lines = w.notes()[D18].split("\n").filter((l) => /Shoot day|Book two|2:00pm - 2:30pm/.test(l));
        assert.equal(lines.length, 3);
        assert.match(lines[0], /^- \[ \] Shoot day on the 24th /);
        assert.deepEqual(lines.slice(1, 2), [`\t- 2:00pm - 2:30pm: ${STAFF}`]);
        assert.match(lines[2], /^\t- \[\/\] Book two store staff to model the jackets \^[a-z0-9]+$/);
        assert.deepEqual(w.problems(), []);
    });

    test(`OBS-373: a task moved from its open line on a day takes its subtask sent from its note under it on the day it goes to${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const D18 = day("2026-09-18"), D19 = day("2026-09-19");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-19");
        go(D19, `] ${SHOOT}`);
        await v.schedule("2026-09-18");
        const lines = v.notes()[D18].split("\n").filter((l) => /Shoot day|Book two/.test(l));
        assert.equal(lines.length, 2);
        assert.match(lines[0], /^- \[ \] Shoot day on the 24th \[\[Kestrel Fall Catalog#\^[a-z0-9]+\|⭕\]\] \^[a-z0-9]+$/);
        assert.match(lines[1], /^\t- \[ \] Book two store staff to model the jackets \^[a-z0-9]+$/);
        assert.deepEqual(v.problems(), []);
    });
    test(`OBS-373: a subtask that comes back to a day where its task went on opens its line under the task's [>] line there${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const D22 = day("2026-09-22");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-22");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-22");
        go(D22, STAFF);
        await v.schedule("2026-09-23");
        go(D22, `] ${SHOOT}`);
        await v.schedule("2026-09-24");
        go(day("2026-09-23"), STAFF);
        await v.schedule("2026-09-22");
        const lines = v.notes()[D22].split("\n").filter((l) => /Shoot day|Book two/.test(l));
        assert.equal(lines.length, 2);
        assert.match(lines[0], /^- \[>\] Shoot day on the 24th \[\[Kestrel Fall Catalog#\^[a-z0-9]+\|⭕\]\] \[\[2026-09-24#/);
        assert.match(lines[1], /^\t- \[ \] Book two store staff to model the jackets \^[a-z0-9]+$/);
        assert.deepEqual(v.problems(), []);
    });

    test(`OBS-373: time under a subtask's second line at the left edge still counts when its task comes back to that day${lag ? " (the cache a command behind)" : ""}`, async () => {
        // A task typed on a day, with no ID; its step sent away and back leaves the step twice there, as before OBS-373
        const D21 = day("2026-09-21"), D23 = day("2026-09-23"), STEP = "Ask the printer for a quote", TASK = "Plan the zine";
        const v = standIn({ notes: { ...notes(), [D21]: `- [ ] ${TASK} [[Block Party Poster|⭕]]\n\t- [ ] ${STEP}\n` }, today: "2026-09-20", lag });
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const counted = () => JSON.parse(JSON.stringify(v.plainday.TimeReport.parseNote(v.notes()[D21], "2026-09-21").entries.map((e) => !e.subTask)));
        go(D21, STEP);
        await v.schedule("2026-09-22");
        go(day("2026-09-22"), STEP);
        await v.schedule("2026-09-21");
        const n = v.lineOf(D21, `- [ ] ${STEP}`);
        v.open(D21, n);
        const e = v.app.workspace.activeLeaf.view.editor;
        e.replaceRange("\n\t- 2:00pm - 2:30pm", { line: n, ch: e.getLine(n).length });
        assert.deepEqual(counted(), [true]);
        go(D21, TASK);
        await v.schedule("2026-09-23");
        go(D23, TASK);
        await v.schedule("2026-09-21");
        assert.deepEqual(counted(), [true], "the entry still counts");
        const lines = v.notes()[D21].split("\n").filter((l) => l.includes(`] ${STEP}`));
        assert.equal(lines.length, 1);
        assert.ok(v.notes()[D21].split("\n").includes(`\t- 2:00pm - 2:30pm: ${STEP}`), "its entry names it (OBS-381)");
        assert.match(lines[0], /^\t- \[ \] Ask the printer for a quote \^[a-z0-9]+$/);
        assert.deepEqual(v.problems(), []);
    });

    test(`OBS-373, OBS-380: in a week, a subtask sent there first goes under its task when the task arrives${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const W39 = `${PLANNER}/weeks/2026w39.md`;
        go(CATALOG, STAFF);
        await v.schedule("2026-09-21", "week");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-21", "week");
        const lines = v.notes()[W39].split("\n").filter((l) => /Shoot day|Book two/.test(l));
        assert.equal(lines.length, 2);
        assert.match(lines[0], /^- \[ \] Shoot day on the 24th \[\[Kestrel Fall Catalog#\^[a-z0-9]+\|⭕\]\] \^[a-z0-9]+$/);
        assert.match(lines[1], /^\t- \[ \] Book two store staff to model the jackets \^[a-z0-9]+$/);
        assert.deepEqual(v.problems(), []);
    });
}

// OBS-380's QA steps: a subtask's line under its task in a week, a month or a year is its line there, as on a day
for (const lag of [false, true]) {
    test(`OBS-380's QA steps on the demo, in order${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const at = (p, text) => v.lineOf(p, text);
        const line = (p, text) => (v.notes()[p] ?? "").split("\n").find((l) => l.includes(text));
        const go = (p, text) => { assert.notEqual(at(p, text), -1, `${p}: ${text}`); v.open(p, at(p, text)); };
        const lines = (p) => v.notes()[p].split("\n");
        const nest = (p, text, n) => lines(p).slice(at(p, text), at(p, text) + n);
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const SHOOT = "Shoot day on the 24th", STAFF = "Book two store staff to model the jackets";
        const D18 = day("2026-09-18"), D19 = day("2026-09-19");
        const W38 = `${PLANNER}/weeks/2026w38.md`, M09 = `${PLANNER}/months/2026-09.md`, Y26 = `${PLANNER}/years/2026.md`;
        const paths = () => Object.keys(v.notes()).sort();
        const { readVault, planReports, loadTimeReport, frontmatter, ROOT } = await import("./demo/renderReports.mjs");
        const report = () => {
            const vault = readVault(ROOT);
            for (const [p, text] of Object.entries(v.notes())) vault.notes.set(p, { text, fm: frontmatter(text) });
            const listed = [...planReports(loadTimeReport(), vault).blocks.values()].flatMap((b) => b.split("\n")).filter((l) => l.startsWith("> - "));
            return listed.filter((l) => [SHOOT, STAFF].some((t) => l.includes(t)));
        };
        const toDo = (label, shoot, staff, link) => [
            `- [>] ${SHOOT} [[${link}#^${shoot}|${label}]] ^${shoot}`,
            `\t- [>] ${STAFF} [[${link}#^${staff}|${label}]] ^${staff}`,
        ];

        // 1. A task takes its subtask to a week
        go(CATALOG, STAFF);
        await v.schedule("2026-09-18");
        go(CATALOG, SHOOT);
        await v.schedule("2026-09-18");
        const shoot = idOf(line(CATALOG, SHOOT)), staff = idOf(line(CATALOG, STAFF));
        assert.deepEqual(nest(D18, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        go(D18, SHOOT);
        await v.schedule("2026-09-13", "week");
        assert.deepEqual(nest(W38, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.equal(lines(W38)[at(W38, STAFF) + 1], "", "it ends the week's list");
        assert.equal(line(D18, SHOOT), undefined);
        assert.equal(line(D18, STAFF), undefined);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), toDo("Wk of 9/13", shoot, staff, "2026w38"));
        assert.deepEqual(v.problems(), []);
        assert.deepEqual(report(), []);

        // 2. A tick on it in the week reaches its To Do line, and so does an untick
        go(W38, STAFF);
        await v.box("x");
        assert.equal(line(CATALOG, STAFF), `\t- [x] ${STAFF} [[2026w38#^${staff}|Wk of 9/13]] ^${staff}`);
        assert.deepEqual(v.problems(), []);
        go(W38, STAFF);
        await v.box(" ");
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026w38#^${staff}|Wk of 9/13]] ^${staff}`);
        assert.deepEqual(v.problems(), []);

        // 3. Schedule on it in the week sends it on, keeping its ID: the week keeps nothing of it
        const before = paths(), said = v.notices.length;
        go(W38, STAFF);
        await v.schedule("2026-09-19");
        assert.equal(line(W38, STAFF), undefined);
        assert.equal(lines(W38)[at(W38, SHOOT) + 1], "", "its task stays on its own");
        assert.equal(line(D19, STAFF), `- [ ] ${STAFF} [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`);
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026-09-19#^${staff}|9/19]] ^${staff}`);
        assert.deepEqual(paths(), before, "no note is made");
        assert.ok(!v.notices.slice(said).some((n) => /new ID/.test(n)), v.notices.slice(said).join("; "));
        assert.deepEqual(v.problems(), []);

        // 4. Sent back to the week, it goes under its task there
        go(D19, STAFF);
        await v.schedule("2026-09-13", "week");
        assert.equal(line(D19, STAFF), undefined);
        assert.deepEqual(nest(W38, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), toDo("Wk of 9/13", shoot, staff, "2026w38"));
        assert.deepEqual(v.problems(), []);

        // 5. The task to the month takes it along
        go(W38, SHOOT);
        await v.schedule("2026-09-01", "month");
        assert.equal(line(W38, SHOOT), undefined);
        assert.equal(line(W38, STAFF), undefined);
        assert.deepEqual(nest(M09, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), toDo("Sep. 2026", shoot, staff, "2026-09"));
        assert.deepEqual(v.problems(), []);
        assert.deepEqual(report(), []);

        // 6. The subtask to the year, then its task: they meet there
        go(M09, STAFF);
        await v.schedule("2026-01-01", "year");
        assert.equal(line(Y26, STAFF), `- [ ] ${STAFF} [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`);
        go(M09, SHOOT);
        await v.schedule("2026-01-01", "year");
        assert.deepEqual(nest(Y26, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.equal(lines(Y26).filter((l) => l.includes(STAFF)).length, 1);
        assert.equal(line(M09, STAFF), undefined);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), toDo("2026", shoot, staff, "2026"));
        assert.deepEqual(v.problems(), []);

        // 7. The task from the year to a day, its subtask under it
        go(Y26, SHOOT);
        await v.schedule("2026-09-19");
        assert.equal(line(Y26, SHOOT), undefined);
        assert.equal(line(Y26, STAFF), undefined);
        assert.deepEqual(nest(D19, SHOOT, 2), [`- [ ] ${SHOOT} [[Kestrel Fall Catalog#^${shoot}|⭕]] ^${shoot}`, `\t- [ ] ${STAFF} ^${staff}`]);
        assert.deepEqual(nest(CATALOG, SHOOT, 2), toDo("9/19", shoot, staff, "2026-09-19"));
        assert.deepEqual(v.problems(), []);
        assert.deepEqual(report(), []);
    });

    // Beyond the test plan: the issue's repro cases from the To Do, and a finished subtask moving with its task
    test(`OBS-380: from the To Do, a subtask sent to its task's week goes under it, and Schedule or a tick on its To Do line reaches its line there${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const line = (p, text) => (v.notes()[p] ?? "").split("\n").find((l) => l.includes(text));
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const W39 = `${PLANNER}/weeks/2026w39.md`, D22 = day("2026-09-22");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-21", "week");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-21", "week");
        const shoot = idOf(line(CATALOG, SHOOT)), staff = idOf(line(CATALOG, STAFF));
        assert.equal(line(W39, STAFF), `\t- [ ] ${STAFF} ^${staff}`);
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026w39#^${staff}|Wk of 9/20]] ^${staff}`);
        assert.deepEqual(v.problems(), []);
        // Done from its To Do line: its line in the week is done where it is
        go(CATALOG, STAFF);
        await v.box("x");
        assert.equal(line(W39, STAFF), `\t- [x] ${STAFF} ^${staff}`);
        assert.deepEqual(v.problems(), []);
        // Reopened from its To Do line onto a day: it leaves the week, open, as a line sent from the To Do
        go(CATALOG, STAFF);
        await v.box(" ");
        go(CATALOG, STAFF);
        await v.schedule("2026-09-22");
        assert.equal(line(W39, STAFF), undefined);
        assert.equal(line(D22, STAFF), `- [ ] ${STAFF} [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`);
        assert.equal(line(CATALOG, STAFF), `\t- [>] ${STAFF} [[2026-09-22#^${staff}|9/22]] ^${staff}`);
        assert.match(line(W39, SHOOT), new RegExp(`\\^${shoot}$`));
        assert.deepEqual(v.problems(), []);
    });

    test(`OBS-380: a finished subtask under its task in a week goes along with it, and its To Do line names where it went, still finished${lag ? " (the cache a command behind)" : ""}`, async () => {
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const line = (p, text) => (v.notes()[p] ?? "").split("\n").find((l) => l.includes(text));
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const idOf = (l) => l.match(/\^([a-z0-9]+)$/)[1];
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const W39 = `${PLANNER}/weeks/2026w39.md`, M09 = `${PLANNER}/months/2026-09.md`;
        go(CATALOG, STAFF);
        await v.schedule("2026-09-21", "week");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-21", "week");
        const staff = idOf(line(CATALOG, STAFF));
        go(W39, STAFF);
        await v.box("x");
        assert.equal(line(CATALOG, STAFF), `\t- [x] ${STAFF} [[2026w39#^${staff}|Wk of 9/20]] ^${staff}`);
        go(W39, `] ${SHOOT}`);
        await v.schedule("2026-09-01", "month");
        assert.equal(line(W39, STAFF), undefined);
        assert.equal(line(M09, STAFF), `\t- [x] ${STAFF} ^${staff}`);
        assert.equal(line(CATALOG, STAFF), `\t- [x] ${STAFF} [[2026-09#^${staff}|Sep. 2026]] ^${staff}`);
        assert.deepEqual(v.problems(), []);
    });

    test(`OBS-380: a finished subtask its task brings back to a day that holds its [>] line takes that line's place, under its task or at the left edge${lag ? " (the cache a command behind)" : ""}`, async () => {
        const STAFF = "Book two store staff to model the jackets", SHOOT = "Shoot day on the 24th";
        const W38 = `${PLANNER}/weeks/2026w38.md`, D19 = day("2026-09-19");
        // Under its task: the subtask went on to the week from under its task on 9/19, then its task followed, which leaves
        // the task [>] on 9/19; ticked in the week, the subtask comes back finished with its task
        const v = standIn({ notes: notes(), today: "2026-09-20", lag });
        const go = (p, text) => v.open(p, v.lineOf(p, text));
        const on = (p, text) => (v.notes()[p] ?? "").split("\n").filter((l) => l.includes(text));
        go(CATALOG, STAFF);
        await v.schedule("2026-09-19");
        go(CATALOG, `] ${SHOOT}`);
        await v.schedule("2026-09-19");
        go(D19, STAFF);
        await v.schedule("2026-09-13", "week");
        go(D19, `] ${SHOOT}`);
        await v.schedule("2026-09-13", "week");
        go(W38, STAFF);
        await v.box("x");
        go(W38, `] ${SHOOT}`);
        await v.schedule("2026-09-19");
        const staff = on(CATALOG, STAFF)[0].match(/\^([a-z0-9]+)$/)[1];
        assert.deepEqual(on(D19, STAFF), [`\t- [x] ${STAFF} ^${staff}`]);
        assert.match(on(D19, SHOOT)[0], /^- \[ \] Shoot day on the 24th /);
        assert.equal(v.notes()[D19].split("\n")[v.lineOf(D19, SHOOT) + 1], `\t- [x] ${STAFF} ^${staff}`);
        assert.deepEqual(on(CATALOG, STAFF), [`\t- [x] ${STAFF} [[2026-09-19#^${staff}|9/19]] ^${staff}`]);
        assert.deepEqual(v.problems(), []);

        // At the left edge: worked on at 9/19's left edge and forwarded from there, it keeps its time there
        const w = standIn({ notes: notes(), today: "2026-09-20", lag });
        const wgo = (p, text) => w.open(p, w.lineOf(p, text));
        const won = (p, text) => (w.notes()[p] ?? "").split("\n").filter((l) => l.includes(text));
        wgo(CATALOG, STAFF);
        await w.schedule("2026-09-19");
        wgo(D19, STAFF);
        const e = w.app.workspace.activeLeaf.view.editor, n = w.lineOf(D19, STAFF);
        e.replaceRange("\n\t- 9:00am - 10:00am", { line: n, ch: e.getLine(n).length });
        wgo(D19, STAFF);
        await w.schedule("2026-09-13", "week");
        wgo(CATALOG, `] ${SHOOT}`);
        await w.schedule("2026-09-13", "week");
        wgo(W38, STAFF);
        await w.box("x");
        wgo(W38, `] ${SHOOT}`);
        await w.schedule("2026-09-19");
        assert.deepEqual(won(D19, STAFF), [`- [x] ${STAFF} [[Kestrel Fall Catalog#^${staff}|⭕]] ^${staff}`]);
        assert.equal(w.notes()[D19].split("\n")[w.lineOf(D19, STAFF) + 1], "\t- 9:00am - 10:00am");
        assert.deepEqual(w.problems(), []);
    });
}

// Right after two renames in a row, Obsidian's record of which note links which (resolvedLinks, what the backlinks pane
// reads) can file a note's links under a path that's gone, until that note is edited again (OBS-370's test round).
// A change still finds every line that links its note, from each note's own links (OBS-387).
test("Move to project updates a line Obsidian's record of links files under a gone path (OBS-387)", async () => {
    const v = standIn({ notes: notes(), today: "2026-09-20" });
    const D17 = day("2026-09-17");
    const line = () => v.notes()[D17].split("\n").find((l) => l.includes("] Renew car registration"));
    // The area renamed Home and back, its folder with it
    const rename = async (from, to) => {
        await v.app.fileManager.renameFile(v.file(`Projects/${from}/${from}.md`), `Projects/${from}/${to}.md`);
        await v.app.fileManager.renameFile(v.app.vault.getFolderByPath(`Projects/${from}`), `Projects/${to}`);
    };
    await rename("Household", "Home");
    await rename("Home", "Household");
    assert.equal(line(), "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]");
    const live = Object.getOwnPropertyDescriptor(v.app.metadataCache, "resolvedLinks").get;
    Object.defineProperty(v.app.metadataCache, "resolvedLinks", {
        get() {
            const out = live.call(this);
            out[D17] = Object.fromEntries(Object.entries(out[D17]).map(([p, n]) => [p.replace(/^Projects\/Household\//, "Projects/Home/"), n]));
            return out;
        },
    });
    assert.ok(!v.app.metadataCache.resolvedLinks[D17][CAR], "the record lags");
    // The day isn't open, and no command wrote it a moment ago
    v.open(CAR, 0);
    await v.moveToProject("Projects/Personal/Personal.md");
    assert.ok(v.notes()["Projects/Personal/Renew car registration.md"], "the note moved");
    assert.equal(line(), "- [ ] Renew car registration [[Personal|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]");
    assert.deepEqual(v.problems(), []);
});
