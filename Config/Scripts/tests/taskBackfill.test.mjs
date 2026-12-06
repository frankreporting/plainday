// Tests for plugin/src/shared/taskBackfill.js (OBS-188), the one-time backfill of task IDs: the real scripts on a
// stand-in vault (today is 9/20). Each kind of change, each case it leaves alone, what it never writes, the dry
// run's reading of the report, a second run, the commands that give a line the task's ID from now on, and the
// demo's own notes. Every name, note and date here is invented. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { standIn, PLANNER } from "./standInVault.mjs";

const day = (d) => `${PLANNER}/days/${d}.md`;
const ACME = "Projects/Work/Acme/Acme.md", BOLT = "Projects/Work/Bolt/Bolt.md", HOME = "Projects/Home/Home.md";
const project = (todo = []) => `---\ntags: [project]\n---\n## To Do\n\n${todo.map((l) => `${l}\n`).join("")}`;
const taskNote = (parent, body = "What it's for.\n", due = "") => `---\ntags:\n- task\nparent: "[[${parent}]]"\ndue: ${due}\n---\n${body}`;
const note = (name, folder = "Projects/Work/Acme") => `${folder}/${name}.md`;
const lineOf = (v, p, text) => v.notes()[p].split("\n").find((l) => l.includes(text));
const idOf = (line) => line.match(/\^([a-z0-9]+)$/)?.[1] ?? null;
const run = (v, write = false) => v.plainday.TaskBackfill.run({ write });
// A value made in the vault's own context, as one of this file's (its arrays have another Array)
const plain = (x) => JSON.parse(JSON.stringify(x));
// What a run found, as the dry run lists it: each task's lines (note, line, before and after), each note removed
// with its other links, each task left alone with why, and the count of day lines it can't tie
const listed = (r) => plain({
    tasks: r.tasks.map((t) => t.map((f) => ({ path: f.l.file.path, line: f.l.at + 1, before: f.before, after: f.after }))),
    removed: r.removed.map((x) => ({ note: x.note.path, links: x.links })),
    left: r.left.map((x) => ({ reason: x.reason, lines: x.lines.map((l) => `${l.path}:${l.line}`) })),
    unjoined: r.unjoined,
});
const nothing = { tasks: [], removed: [], left: [], unjoined: 0 };

test("lines joined only by ⋯ get one new ID; the earlier day becomes [>] naming the next, and the To Do line [>] naming where the task is", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(["- [ ] Draft the brief [[Draft the brief|⋯]]"]),
        [note("Draft the brief")]: taskNote("Acme"),
        [day("2026-09-14")]: "- [x] Draft the brief [[Acme|⭕]] [[Draft the brief|⋯]]\n\t- 9:00am - 10:00am\n",
        [day("2026-09-16")]: "- [/] Draft the brief: second pass [[Acme|⭕]] [[Draft the brief|⋯]]\n",
    } });
    const dry = await run(v);
    assert.equal(dry.tasks.length, 1);
    let id = idOf(dry.tasks[0][0].after);
    assert.match(id, /^[a-z0-9]{6}$/);
    assert.deepEqual(listed(dry).tasks[0].map((x) => x.after).sort(), [
        `- [/] Draft the brief: second pass [[Acme|⭕]] [[Draft the brief|⋯]] ^${id}`,
        `- [>] Draft the brief [[Acme|⭕]] [[2026-09-16#^${id}|9/16]] [[Draft the brief|⋯]] ^${id}`,
        `- [>] Draft the brief [[2026-09-16#^${id}|9/16]] [[Draft the brief|⋯]] ^${id}`,
    ].sort());
    assert.deepEqual(plain({ hours: dry.hours, problems: dry.problems }), { hours: [], problems: [] }, "no hours move, and no new Problem");
    assert.equal(v.notes()[ACME], project([`- [ ] Draft the brief [[Draft the brief|⋯]]`]), "a dry run writes nothing");

    const done = await run(v, true);
    assert.deepEqual(listed(done.again), nothing, "a second run finds nothing");
    // The write draws its own ID
    id = idOf(lineOf(v, day("2026-09-16"), "Draft the brief"));
    assert.equal(v.notes()[day("2026-09-14")], `- [>] Draft the brief [[Acme|⭕]] [[2026-09-16#^${id}|9/16]] [[Draft the brief|⋯]] ^${id}\n\t- 9:00am - 10:00am\n`, "its time stays");
    assert.equal(lineOf(v, ACME, "Draft the brief"), `- [>] Draft the brief [[2026-09-16#^${id}|9/16]] [[Draft the brief|⋯]] ^${id}`);
    assert.deepEqual(v.problems(), []);
    assert.deepEqual([...v.left].sort(), [day("2026-09-14"), day("2026-09-16")], "each daily note written has its fold snapshot refreshed");
});

test("a task with an ID on its days: its ⋯-only To Do line takes the ID and the last day's canceled box, with that day's date", async () => {
    const days = {
        [day("2026-09-14")]: "- [>] Order samples [[Acme|⭕]] [[2026-09-15#^os4k2m|9/15]] [[Order samples|⋯]] ^os4k2m\n\t- 1:00pm - 2:00pm\n",
        [day("2026-09-15")]: "- [-] Order samples [[Acme|⭕]] [[Order samples|⋯]] ^os4k2m\n",
    };
    const v = standIn({ today: "2026-09-20", notes: { [ACME]: project(["- [ ] Order samples [[Order samples|⋯]]"]), [note("Order samples")]: taskNote("Acme"), ...days } });
    const done = await run(v, true);
    assert.deepEqual(listed(done).tasks, [[{ path: ACME, line: 6, before: "- [ ] Order samples [[Order samples|⋯]]", after: "- [-] Order samples [[2026-09-15#^os4k2m|9/15]] [[Order samples|⋯]] ^os4k2m" }]]);
    for (const [p, text] of Object.entries(days)) assert.equal(v.notes()[p], text, "the days are as Schedule left them");
    assert.deepEqual(listed(done.again), nothing);
    assert.deepEqual(v.problems(), []);
});

test("a task joined by its ID: a day's [>] line with no date gets the next day's; one with no later line is listed; a [>] line with no ID or ⋯ is only counted", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(["- [>] Book the venue [[2026-09-10#^bv5w8q|9/10]] ^bv5w8q"]),
        [day("2026-09-10")]: "- [>] Call the printer [[Acme|⭕]] ^cp1x4z\n\t- 9:00am - 9:30am\n- [>] Book the venue [[Acme|⭕]] ^bv5w8q\n- [>] Water the plants\n",
        [day("2026-09-12")]: "- [x] Call the printer [[Acme|⭕]] ^cp1x4z\n",
    } });
    const dry = await run(v);
    assert.deepEqual(listed(dry), {
        tasks: [[{ path: day("2026-09-10"), line: 1, before: "- [>] Call the printer [[Acme|⭕]] ^cp1x4z", after: "- [>] Call the printer [[Acme|⭕]] [[2026-09-12#^cp1x4z|9/12]] ^cp1x4z" }]],
        removed: [],
        left: [{ reason: "a day's [>] line with no later line of its task", lines: [`${ACME}:6`, `${day("2026-09-10")}:3`] }],
        unjoined: 1,
    });
    const done = await run(v, true);
    assert.deepEqual(listed(done.again).tasks, []);
    assert.equal(lineOf(v, day("2026-09-10"), "Book the venue"), "- [>] Book the venue [[Acme|⭕]] ^bv5w8q", "left as it was");
});

test("left alone and listed: two IDs, a last line that's [>], two lines in one note, notes that start on the same day, two notes outside the periodic notes, no periodic line, a log's follow-ups, an older date naming no later line, a breadcrumb on its own", async () => {
    const notes = {
        [ACME]: project([
            "- [>] [[2026-09-16|9/16]] Send the invoice [[Send the invoice|⋯]]",
            "- [>] [[2026-09-18|9/18]] Call the bank",
            "- [ ] Paint the sign [[Paint the sign|⋯]]",
            "- [ ] Rent the hall [[Rent the hall|⋯]]",
            "- [>] Hand off the files [[2026-09-14|9/14]] [[Hand off the files|⋯]]",
        ]),
        "Projects/Work/Acme/›logs/2026-09-10 Kickoff.md": "---\ntags: [log]\n---\nWhat we agreed.\n",
        [HOME]: project(["- [ ] Paint the sign [[Paint the sign|⋯]]", "- [ ] Rent the hall [[Rent the hall|⋯]]"]),
        [day("2026-09-13")]: "- [ ] Plan the picnic [[Home|⭕]] [[Plan the picnic|⋯]]\n",
        [`${PLANNER}/weeks/2026w38.md`]: "- [ ] Plan the picnic [[Home|⭕]] [[Plan the picnic|⋯]]\n",
        [day("2026-09-14")]: "- [ ] Pack the van [[Acme|⭕]] [[Pack the van|⋯]] ^pv1aaa\n- [x] Fix the gate [[Home|⭕]] [[Fix the gate|⋯]]\n- [x] Sort the mail [[Home|⭕]] [[Sort the mail|⋯]]\n- [ ] Sort the mail [[Home|⭕]] [[Sort the mail|⋯]]\n- [ ] Paint the sign [[Home|⭕]] [[Paint the sign|⋯]]\n",
        [day("2026-09-15")]: "- [ ] Pack the van [[Acme|⭕]] [[Pack the van|⋯]] ^pv2bbb\n- [x] Hand off the files [[Acme|⭕]] [[Hand off the files|⋯]]\n- [x] Send the minutes [[Acme|⭕]] [[2026-09-10 Kickoff|⋯]]\n",
        [day("2026-09-16")]: "- [>] Fix the gate [[Home|⭕]] [[Fix the gate|⋯]]\n- [ ] Book the next room [[Acme|⭕]] [[2026-09-10 Kickoff|⋯]]\n",
        [day("2026-09-17")]: "- [ ] Send the invoice [[Acme|⭕]] [[Send the invoice|⋯]]\n",
    };
    for (const name of ["Send the invoice", "Paint the sign", "Rent the hall", "Plan the picnic", "Pack the van", "Fix the gate", "Sort the mail", "Hand off the files"]) notes[note(name)] = taskNote("Acme");
    const v = standIn({ today: "2026-09-20", notes });
    const dry = await run(v);
    const why = {};
    for (const x of listed(dry).left) why[x.reason] = [...(why[x.reason] ?? []), ...x.lines].sort();
    for (const k of Object.keys(why)) why[k].sort();
    const want = {
        "an older breadcrumb, its date in front": [`${ACME}:7`],
        "an older date on a line that names no note with a later line of its task": [`${ACME}:6`, `${day("2026-09-17")}:1`, `${ACME}:10`, `${day("2026-09-15")}:2`].sort(),
        "two task IDs among its lines": [`${day("2026-09-14")}:1`, `${day("2026-09-15")}:1`],
        "its last line is [>], so nothing says where it went": [`${day("2026-09-14")}:2`, `${day("2026-09-16")}:1`],
        "two of its lines in one note": [`${day("2026-09-14")}:3`, `${day("2026-09-14")}:4`],
        "two of its lines in notes that start on the same day": [`${PLANNER}/weeks/2026w38.md:1`, `${day("2026-09-13")}:1`],
        "lines in two notes outside the periodic notes": [`${ACME}:8`, `${HOME}:6`, `${day("2026-09-14")}:5`].sort(),
        "no line in a daily, weekly, monthly or yearly note": [`${ACME}:9`, `${HOME}:7`],
        "lines joined by a ⋯ to a note that isn't a task note": [`${day("2026-09-15")}:3`, `${day("2026-09-16")}:2`],
    };
    for (const k of Object.keys(want)) want[k].sort();
    assert.deepEqual(why, want);
    assert.equal(dry.left.length, 10, "the older breadcrumb with nothing joined to it is listed on its own");
    assert.deepEqual(dry.left.find((x) => x.lines[0].text.includes("Call the bank")).reason, "an older breadcrumb, its date in front");
    const before = v.notes();
    const done = await run(v, true);
    assert.deepEqual(plain(done.tasks), []);
    assert.deepEqual(v.notes(), before, "nothing is written");
});

test("an older date, in front or at the end, that names a note holding a later line of its task comes off, the forward date in its place; one naming no such note is listed; a 🚩 isn't one", async () => {
    const notes = {
        [ACME]: project([
            "- [>] [[2026-09-14|9/14]] Send the invoice [[Send the invoice|⋯]]",
            "- [>] Hand off the files [[2026-09-15|9/15]] [[Hand off the files|⋯]]",
            "- [>] [[2026-09-16|9/16]] Order the chairs [[Order the chairs|⋯]]",
            "- [>] Prep for [[2026-09-18|9/18]] [[Prep for the fair|⋯]]",
        ]),
        [day("2026-09-14")]: "- [>] Send the invoice [[Acme|⭕]] [[Send the invoice|⋯]]\n",
        [day("2026-09-15")]: "- [x] Hand off the files [[Acme|⭕]] [[Hand off the files|⋯]]\n- [>] Pay the bill [[Acme|⭕]] [[2026-09-25|🚩 9/25]] [[Pay the bill|⋯]]\n",
        [day("2026-09-17")]: "- [ ] Order the chairs [[Acme|⭕]] [[Order the chairs|⋯]]\n",
        // A no-break space before the ⭕, as typed on some keyboards
        [day("2026-09-18")]: "- [ ] Send the invoice [[Acme|⭕]] [[Send the invoice|⋯]]\n- [ ] Prep for [[2026-09-18|9/18]] [[Acme|⭕]] [[Prep for the fair|⋯]]\n- [x] Pay the bill [[2026-09-25|🚩 9/25]]\u00a0[[Acme|⭕]] [[Pay the bill|⋯]] ^pb1ccc\n",
    };
    for (const name of ["Send the invoice", "Hand off the files", "Order the chairs", "Prep for the fair", "Pay the bill"]) notes[note(name)] = taskNote("Acme");
    const v = standIn({ today: "2026-09-20", notes });
    const dry = await run(v);
    assert.deepEqual(plain(dry.left.map((x) => [x.reason, x.lines.map((l) => l.text.match(/\] (?:\[\[[^\]]*\]\] )?(\w+)/)[1])])).sort(), [
        ["an older date on a line that names no note with a later line of its task", ["Order", "Order"]],
        ["an older date on a line that names no note with a later line of its task", ["Prep", "Prep"]],
    ], "a breadcrumb naming a day without the task's line, and a date both lines carry, which is the title's");
    const done = await run(v, true);
    assert.deepEqual(plain(done.failed), []);
    const sent = idOf(lineOf(v, day("2026-09-18"), "Send the invoice")), off = idOf(lineOf(v, day("2026-09-15"), "Hand off"));
    assert.ok(sent && off && sent !== off);
    // Sent from the project to 9/14, then on to 9/18
    assert.equal(lineOf(v, ACME, "Send the invoice"), `- [>] Send the invoice [[2026-09-18#^${sent}|9/18]] [[Send the invoice|⋯]] ^${sent}`);
    assert.equal(lineOf(v, day("2026-09-14"), "Send the invoice"), `- [>] Send the invoice [[Acme|⭕]] [[2026-09-18#^${sent}|9/18]] [[Send the invoice|⋯]] ^${sent}`);
    assert.equal(lineOf(v, day("2026-09-18"), "Send the invoice"), `- [ ] Send the invoice [[Acme|⭕]] [[Send the invoice|⋯]] ^${sent}`);
    assert.equal(lineOf(v, ACME, "Hand off"), `- [x] Hand off the files [[2026-09-15#^${off}|9/15]] [[Hand off the files|⋯]] ^${off}`);
    assert.equal(lineOf(v, day("2026-09-15"), "Hand off"), `- [x] Hand off the files [[Acme|⭕]] [[Hand off the files|⋯]] ^${off}`);
    // The 🚩 stays where it is, a deadline
    assert.match(lineOf(v, day("2026-09-15"), "Pay the bill"), /^- \[>\] Pay the bill .*\[\[2026-09-25\|🚩 9\/25\]\].*\[\[2026-09-18#\^pb1ccc\|9\/18\]\].* \^pb1ccc$/);
    assert.ok(lineOf(v, ACME, "Order the chairs").startsWith("- [>] [[2026-09-16|9/16]] Order"), "left as it was");
    assert.deepEqual(plain(done.again.tasks), [], "a second run finds nothing to change");
});

test("a link to a day or week ending a line's text whose label is words, or that has none, is the title's and stays", async () => {
    const notes = {
        [ACME]: project(["- [ ] Write up the notes from [[2026-09-14]] [[Write-up|⋯]]"]),
        [day("2026-09-10")]: "- [x] Prep for [[2026-09-14|Monday]] [[Acme|⭕]] [[Prep|⋯]]\n",
        [day("2026-09-11")]: "- [x] Plan [[2026w38|next week]] [[Acme|⭕]] [[Plan|⋯]]\n",
        [day("2026-09-12")]: "- [x] Prep: slides [[Acme|⭕]] [[Prep|⋯]]\n",
        [day("2026-09-14")]: "- [ ] Prep: final run-through [[Acme|⭕]] [[Prep|⋯]]\n- [x] Write-up: draft [[Acme|⭕]] [[Write-up|⋯]]\n",
        [day("2026-09-15")]: "- [ ] Write-up: send [[Acme|⭕]] [[Write-up|⋯]]\n",
        [`${PLANNER}/weeks/2026w38.md`]: "- [ ] Plan: book the rooms [[Acme|⭕]] [[Plan|⋯]]\n",
    };
    for (const name of ["Prep", "Plan", "Write-up"]) notes[note(name)] = taskNote("Acme");
    const v = standIn({ today: "2026-09-20", notes });
    await run(v, true);
    assert.match(lineOf(v, day("2026-09-10"), "Prep for"), /^- \[>\] Prep for \[\[2026-09-14\|Monday\]\] \[\[Acme\|⭕\]\] \[\[2026-09-12#\^\w+\|9\/12\]\]/);
    assert.match(lineOf(v, day("2026-09-11"), "Plan"), /^- \[>\] Plan \[\[2026w38\|next week\]\] \[\[Acme\|⭕\]\] \[\[2026w38#\^\w+\|Wk of 9\/13\]\]/);
    assert.match(lineOf(v, ACME, "Write up"), /^- \[>\] Write up the notes from \[\[2026-09-14\]\] \[\[2026-09-15#\^\w+\|9\/15\]\]/);
});

test("a task is one task whatever order the notes come in: the search starts from a line with an ID, which reaches a day's nested [>] line and its ⋯", async () => {
    const files = {
        [day("2026-09-08")]: "- [x] Call the printer: find the number [[Acme|⭕]] [[Call the printer|⋯]]\n",
        [day("2026-09-09")]: "- [x] Call the printer: first try [[Acme|⭕]] [[Call the printer|⋯]]\n",
        [day("2026-09-12")]: "- [ ] Draft the brief [[Acme|⭕]] ^db0r1f\n\t- [>] Call the printer [[2026-09-13#^cp1x4z|9/13]] [[Call the printer|⋯]] ^cp1x4z\n",
        [day("2026-09-13")]: "- [ ] Call the printer [[Acme|⭕]] ^cp1x4z\n",
    };
    for (const order of [Object.keys(files), Object.keys(files).reverse()]) {
        const notes = { [ACME]: project(), [note("Call the printer")]: taskNote("Acme") };
        for (const p of order) notes[p] = files[p];
        const v = standIn({ today: "2026-09-20", notes });
        const dry = await run(v);
        assert.equal(dry.tasks.length, 1, order[0]);
        const done = await run(v, true);
        assert.deepEqual(plain(done.missed), []);
        assert.equal(lineOf(v, day("2026-09-08"), "find the number"), "- [>] Call the printer: find the number [[Acme|⭕]] [[2026-09-09#^cp1x4z|9/9]] [[Call the printer|⋯]] ^cp1x4z");
        assert.equal(lineOf(v, day("2026-09-09"), "first try"), "- [>] Call the printer: first try [[Acme|⭕]] [[2026-09-12#^cp1x4z|9/12]] [[Call the printer|⋯]] ^cp1x4z");
        assert.deepEqual(plain(done.again.tasks), []);
    }
});

test("never written: an event line, a nested line and a line in Archive whose ⋯ links the same note, and a task on one line gets no ID", async () => {
    const archived = "Archive/Old/Old.md";
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(),
        [note("Plan the launch")]: taskNote("Acme"),
        [note("Water the fern")]: taskNote("Acme"),
        [archived]: project(["- [ ] Plan the launch [[Plan the launch|⋯]]"]),
        [day("2026-09-14")]: "- [<] 10:00am\tLaunch call [[Plan the launch|⋯]]\n- [x] Plan the launch [[Acme|⭕]] [[Plan the launch|⋯]]\n\t- [ ] Plan the launch: the venue [[Plan the launch|⋯]]\n",
        [day("2026-09-16")]: "- [/] Plan the launch [[Acme|⭕]] [[Plan the launch|⋯]]\n- [ ] Water the fern [[Acme|⭕]] [[Water the fern|⋯]]\n",
    } });
    const done = await run(v, true);
    assert.equal(done.tasks.length, 1);
    const id = idOf(lineOf(v, day("2026-09-16"), "Plan the launch"));
    assert.equal(v.notes()[day("2026-09-14")], `- [<] 10:00am\tLaunch call [[Plan the launch|⋯]]\n- [>] Plan the launch [[Acme|⭕]] [[2026-09-16#^${id}|9/16]] [[Plan the launch|⋯]] ^${id}\n\t- [ ] Plan the launch: the venue [[Plan the launch|⋯]]\n`);
    assert.equal(v.notes()[archived], project(["- [ ] Plan the launch [[Plan the launch|⋯]]"]));
    assert.equal(lineOf(v, day("2026-09-16"), "Water the fern"), "- [ ] Water the fern [[Acme|⭕]] [[Water the fern|⋯]]");
    assert.deepEqual(listed(done.again), nothing);
});

test("a task note with nothing below its properties loses the ⋯ on its task's lines and goes to the trash, another note's link to it listed first; one with notes, or a due its 🚩 doesn't match, stays", async () => {
    const empty = (due) => `---\ntags:\n- task\nparent: "[[Acme]]"\ndue: ${due}\n---\n\n## Notes\n\n`;
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(),
        [note("Prep slides")]: empty("2026-09-18"),
        [note("Book flights")]: empty("2026-09-25"),
        [note("Pick a printer")]: taskNote("Acme", "Ask for three quotes.\n"),
        "Inbox/Reading list.md": "- [[Prep slides]] has the outline\n",
        [day("2026-09-14")]: [
            "- [>] Prep slides [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^ps0t1a|9/15]] [[Prep slides|⋯]] ^ps0t1a",
            "- [>] Book flights [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^bf0t1a|9/15]] [[Book flights|⋯]] ^bf0t1a",
            "- [>] Pick a printer [[Acme|⭕]] [[2026-09-15#^pp0t1a|9/15]] [[Pick a printer|⋯]] ^pp0t1a",
            "",
        ].join("\n"),
        [day("2026-09-15")]: [
            "- [x] Prep slides [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[Prep slides|⋯]] ^ps0t1a",
            "- [x] Book flights [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[Book flights|⋯]] ^bf0t1a",
            "- [x] Pick a printer [[Acme|⭕]] [[Pick a printer|⋯]] ^pp0t1a",
            "",
        ].join("\n"),
    } });
    const dry = await run(v);
    assert.deepEqual(listed(dry).removed, [{ note: note("Prep slides"), links: ["Inbox/Reading list.md"] }]);
    assert.deepEqual(listed(dry).tasks[0].map((x) => x.after), [
        "- [>] Prep slides [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^ps0t1a|9/15]] ^ps0t1a",
        "- [x] Prep slides [[Acme|⭕]] [[2026-09-18|🚩 9/18]] ^ps0t1a",
    ]);
    assert.equal(dry.tasks.length, 1, "the other two tasks change nothing");
    const done = await run(v, true);
    assert.deepEqual(plain(v.trashed), [note("Prep slides")]);
    assert.ok(v.notes()[note("Book flights")] && v.notes()[note("Pick a printer")]);
    assert.equal(lineOf(v, day("2026-09-15"), "Book flights"), "- [x] Book flights [[Acme|⭕]] [[2026-09-18|🚩 9/18]] [[Book flights|⋯]] ^bf0t1a");
    assert.deepEqual(listed(done.again), nothing);
});

test("a write cut short by a line that changed meanwhile keeps every ⋯ and the note, says so, and the next run finishes", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(["- [ ] Bar [[Bar|⋯]]"]),
        [note("Bar")]: `---\ntags:\n- task\nparent: "[[Acme]]"\n---\n`,
        [day("2026-09-14")]: "- [x] Bar [[Acme|⭕]] [[Bar|⋯]]\n",
        [day("2026-09-16")]: "- [ ] Bar [[Acme|⭕]] [[Bar|⋯]]\n",
    } });
    const B = v.plainday.TaskBackfill;
    const found = await B.find();
    assert.equal(found.removed.length, 1);
    await v.app.vault.process(v.file(ACME), (t) => t.replace("- [ ] Bar [[Bar|⋯]]", "- [ ] Bar, soon [[Bar|⋯]]"));
    const { failed, missed } = await B.write(found);
    assert.deepEqual(plain({ failed, missed }), { failed: [], missed: [{ path: ACME, line: 6, text: "- [ ] Bar [[Bar|⋯]]" }] });
    assert.match(lineOf(v, day("2026-09-14"), "Bar"), /^- \[>\] Bar \[\[Acme\|⭕\]\] \[\[2026-09-16#\^[a-z0-9]{6}\|9\/16\]\] \[\[Bar\|⋯\]\] \^[a-z0-9]{6}$/, "its ⋯ kept");
    assert.ok(v.notes()[note("Bar")], "the note stays");
    const done = await run(v, true);
    const id = idOf(lineOf(v, day("2026-09-16"), "Bar"));
    assert.equal(lineOf(v, ACME, "Bar"), `- [>] Bar, soon [[2026-09-16#^${id}|9/16]] ^${id}`);
    assert.equal(lineOf(v, day("2026-09-14"), "Bar"), `- [>] Bar [[Acme|⭕]] [[2026-09-16#^${id}|9/16]] ^${id}`);
    assert.deepEqual(plain(v.trashed), [note("Bar")]);
    assert.deepEqual(listed(done.again), nothing);
});

test("lines that share a block ID of their own, joined by their ⋯, take the whole rule and keep that ID", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(), [note("Foo")]: taskNote("Acme"),
        [day("2026-09-14")]: "- [x] Foo [[Acme|⭕]] [[Foo|⋯]] ^abc123\n",
        [day("2026-09-16")]: "- [ ] Foo [[Acme|⭕]] [[Foo|⋯]] ^abc123\n",
    } });
    const done = await run(v, true);
    assert.equal(lineOf(v, day("2026-09-14"), "Foo"), "- [>] Foo [[Acme|⭕]] [[2026-09-16#^abc123|9/16]] [[Foo|⋯]] ^abc123");
    assert.deepEqual(listed(done.again), nothing);
    assert.deepEqual(v.problems(), []);
});

test("the dry run reads the report as it would be: time that would move, and a Problem joining the lines would show", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(), [BOLT]: project(),
        // Filed in Bolt while its lines name Acme: their time counts nowhere until the note goes
        [note("Fix the logo", "Projects/Work/Bolt")]: `---\ntags:\n- task\nparent: "[[Bolt]]"\n---\n`,
        "Inbox/Review the contract.md": `---\ntags:\n- task\n---\nClause 4 first.\n`,
        [day("2026-09-14")]: "- [>] Fix the logo [[Acme|⭕]] [[2026-09-15#^fl0g0a|9/15]] [[Fix the logo|⋯]] ^fl0g0a\n\t- 9:00am - 10:00am\n- [x] Review the contract [[Acme|⭕]] [[Review the contract|⋯]]\n\t- 1:00pm - 2:00pm\n",
        [day("2026-09-15")]: "- [/] Fix the logo [[Acme|⭕]] [[Fix the logo|⋯]] ^fl0g0a\n- [/] Review the contract [[Bolt|⭕]] [[Review the contract|⋯]]\n",
    } });
    const dry = await run(v);
    assert.deepEqual(plain(dry.hours.map((h) => [h.project, h.minutes])).sort(), [[ACME, 60], ["nowhere", -60]]);
    assert.deepEqual(plain(dry.problems.map((p) => `${p.rule} ${p.path}:${p.line}`)).sort(), [`project ${day("2026-09-14")}:3`, `project ${day("2026-09-15")}:2`]);
});

// ---------------------------------------------------------------- going forward: the commands give a line the ID

const BRIEF = note("Draft the brief");
const forward = (extra = {}) => ({
    [ACME]: project(["- [>] Draft the brief [[2026-09-15#^db0r1f|9/15]] [[Draft the brief|⋯]] ^db0r1f"]),
    [BOLT]: project(),
    [BRIEF]: taskNote("Acme"),
    [day("2026-09-12")]: "- [x] Draft the brief: outline [[Acme|⭕]] [[Draft the brief|⋯]]\n",
    [day("2026-09-14")]: "- [>] Draft the brief [[Acme|⭕]] [[2026-09-15#^db0r1f|9/15]] [[Draft the brief|⋯]] ^db0r1f\n",
    [day("2026-09-15")]: "- [ ] Draft the brief [[Acme|⭕]] [[Draft the brief|⋯]] ^db0r1f\n",
    ...extra,
});

for (const lag of [false, true]) {
    const as = lag ? " (the cache a command behind)" : "";
    test(`DueDate gives a line joined only by ⋯ the task's ID with its 🚩, and the line you're on too when it has none${as}`, async () => {
        const v = standIn({ today: "2026-09-20", lag, notes: forward() });
        v.open(day("2026-09-15"), 0);
        await v.dueDate("2026-09-19");
        assert.equal(lineOf(v, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Acme|⭕]] [[2026-09-19|🚩 9/19]] [[Draft the brief|⋯]] ^db0r1f");
        v.open(day("2026-09-12"), 0);
        const w = standIn({ today: "2026-09-20", lag, notes: forward() });
        w.open(day("2026-09-12"), 0);
        await w.dueDate("2026-09-21");
        assert.equal(lineOf(w, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Acme|⭕]] [[2026-09-21|🚩 9/21]] [[Draft the brief|⋯]] ^db0r1f");
        assert.equal(lineOf(w, day("2026-09-15"), "Draft the brief"), "- [ ] Draft the brief [[Acme|⭕]] [[2026-09-21|🚩 9/21]] [[Draft the brief|⋯]] ^db0r1f");
    });

    test(`AddProjectLink and MoveToProject give a day's line joined only by ⋯ the task's ID with its new ⭕${as}`, async () => {
        const v = standIn({ today: "2026-09-20", lag, notes: forward() });
        v.open(day("2026-09-15"), 0);
        await v.addProjectLink(BOLT);
        assert.equal(lineOf(v, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Bolt|⭕]] [[Draft the brief|⋯]] ^db0r1f");
        const w = standIn({ today: "2026-09-20", lag, notes: forward() });
        w.open(BRIEF, 0);
        await w.moveToProject(BOLT);
        assert.equal(lineOf(w, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Bolt|⭕]] [[Draft the brief|⋯]] ^db0r1f");
    });

    test(`AddTaskNote linking the note of the task's name gives the lines that already link it the task's ID${as}`, async () => {
        const v = standIn({ today: "2026-09-20", lag, notes: forward({
            [day("2026-09-14")]: "- [>] Draft the brief [[Acme|⭕]] [[2026-09-15#^db0r1f|9/15]] ^db0r1f\n",
            [day("2026-09-15")]: "- [ ] Draft the brief [[Acme|⭕]] ^db0r1f\n",
            [ACME]: project(["- [>] Draft the brief [[2026-09-15#^db0r1f|9/15]] ^db0r1f"]),
        }) });
        v.open(day("2026-09-15"), 0);
        await v.addTaskNote();
        assert.equal(lineOf(v, day("2026-09-15"), "Draft the brief"), "- [ ] Draft the brief [[Acme|⭕]] [[Draft the brief|⋯]] ^db0r1f");
        assert.equal(lineOf(v, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Acme|⭕]] [[Draft the brief|⋯]] ^db0r1f");
    });
}

for (const [kind, other] of [["a log", "Projects/Work/Acme/›logs/2026-09-10 Kickoff.md"], ["a plain note", "Projects/Work/Acme/Venue list.md"]]) {
    test(`a line joined only by a ⋯ to ${kind} is a task of its own: no command gives it the task's ID`, async () => {
        const name = other.split("/").pop().replace(/\.md$/, "");
        const notes = () => ({
            [ACME]: project(), [BOLT]: project(),
            [other]: `---\ntags: [${kind === "a log" ? "log" : "reading"}]\n---\nWhat we agreed.\n`,
            [day("2026-09-11")]: `- [>] Send the recap [[Acme|⭕]] [[2026-09-12#^sr1x2y|9/12]] [[${name}|⋯]] ^sr1x2y\n`,
            [day("2026-09-12")]: `- [ ] Send the recap [[Acme|⭕]] [[${name}|⋯]] ^sr1x2y\n- [ ] Book the room [[Acme|⭕]] [[${name}|⋯]]\n`,
        });
        const room = (v) => lineOf(v, day("2026-09-12"), "Book the room");
        let v = standIn({ today: "2026-09-20", notes: notes() });
        v.open(day("2026-09-12"), 0);
        await v.dueDate("2026-09-19");
        assert.ok(!idOf(room(v)), `DueDate: ${room(v)}`);
        v = standIn({ today: "2026-09-20", notes: notes() });
        v.open(day("2026-09-12"), 0);
        await v.addProjectLink(BOLT);
        assert.ok(!idOf(room(v)), `AddProjectLink: ${room(v)}`);
        v = standIn({ today: "2026-09-20", notes: notes() });
        v.open(other, 0);
        await v.moveToProject(BOLT);
        assert.ok(!idOf(room(v)), `MoveToProject: ${room(v)}`);
        v = standIn({ today: "2026-09-20", notes: notes() });
        v.open(day("2026-09-12"), 0);
        await v.addTaskNote();
        assert.ok(!idOf(room(v)), `AddTaskNote: ${room(v)}`);
    });
}

test("going forward, a note holds one line of the task: a second line there, or two that would take the ID, get none", async () => {
    const notes = {
        [ACME]: project(), [BRIEF]: taskNote("Acme"),
        [day("2026-09-11")]: "- [>] Draft the brief [[Acme|⭕]] [[2026-09-12#^db0r1f|9/12]] [[Draft the brief|⋯]] ^db0r1f\n",
        [day("2026-09-12")]: "- [ ] Draft the brief [[Acme|⭕]] [[Draft the brief|⋯]] ^db0r1f\n- [ ] Draft the brief: call the printer [[Acme|⭕]] [[Draft the brief|⋯]]\n",
        [day("2026-09-14")]: "- [x] Draft the brief: outline [[Acme|⭕]] [[Draft the brief|⋯]]\n- [x] Draft the brief: notes [[Acme|⭕]] [[Draft the brief|⋯]]\n",
    };
    const v = standIn({ today: "2026-09-20", notes });
    v.open(day("2026-09-12"), 0);
    await v.dueDate("2026-09-19");
    for (const [d, text] of [["2026-09-12", "call the printer"], ["2026-09-14", "outline"], ["2026-09-14", "notes"]]) assert.ok(!idOf(lineOf(v, day(d), text)), `${d}: ${text}`);
    assert.deepEqual(v.check(), []);
});

test("going forward, a day's nested [>] line of the task counts as its line in that note", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(), [note("Call the printer")]: taskNote("Acme"),
        [day("2026-09-12")]: "- [ ] Draft the brief [[Acme|⭕]] ^db0r1f\n\t- [>] Call the printer [[2026-09-13#^cp1x4z|9/13]] ^cp1x4z\n- [x] Call the printer: find the number [[Acme|⭕]] [[Call the printer|⋯]]\n",
        [day("2026-09-13")]: "- [ ] Call the printer [[Acme|⭕]] [[Call the printer|⋯]] ^cp1x4z\n",
    } });
    v.open(day("2026-09-13"), 0);
    await v.dueDate("2026-09-19");
    assert.ok(!idOf(lineOf(v, day("2026-09-12"), "find the number")));
    assert.deepEqual(v.check(), []);
});

test("lines that link two different task notes with ⋯ are left alone and listed: they may be two tasks", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(), [note("Alpha")]: taskNote("Acme", ""), [note("Beta")]: taskNote("Acme", ""),
        [day("2026-09-10")]: "- [x] Alpha [[Acme|⭕]] [[Alpha|⋯]]\n",
        [day("2026-09-11")]: "- [x] Beta [[Acme|⭕]] [[Beta|⋯]]\n",
        [day("2026-09-12")]: "- [x] Alpha and Beta call [[Acme|⭕]] [[Alpha|⋯]] [[Beta|⋯]]\n",
        [day("2026-09-14")]: "- [ ] Beta [[Acme|⭕]] [[Beta|⋯]]\n",
    } });
    const dry = await run(v);
    assert.deepEqual(plain(dry.left.map((x) => x.reason)), ["its lines link two different notes with ⋯"]);
    assert.deepEqual(plain({ tasks: dry.tasks, removed: dry.removed }), { tasks: [], removed: [] });
});

test("with no task ID among its lines, a command adds none", async () => {
    const v = standIn({ today: "2026-09-20", notes: {
        [ACME]: project(), [BRIEF]: taskNote("Acme"),
        [day("2026-09-12")]: "- [x] Draft the brief: outline [[Acme|⭕]] [[Draft the brief|⋯]]\n",
        [day("2026-09-15")]: "- [ ] Draft the brief [[Acme|⭕]] [[Draft the brief|⋯]]\n",
    } });
    v.open(day("2026-09-15"), 0);
    await v.dueDate("2026-09-19");
    assert.equal(lineOf(v, day("2026-09-12"), "outline"), "- [x] Draft the brief: outline [[Acme|⭕]] [[2026-09-19|🚩 9/19]] [[Draft the brief|⋯]]");
});

// ---------------------------------------------------------------- the demo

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
const KESTREL = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const PINECREST = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
// The four lines as they were before the backfill, by the words that find them
const BEFORE = [
    [KESTREL, "Draft homepage wireframes", "- [x] Draft homepage wireframes [[Draft homepage wireframes|⋯]]"],
    [PINECREST, "Write brochure copy", "- [x] Write brochure copy [[Write brochure copy|⋯]]"],
    [day("2026-09-11"), "Brochure copy: first draft", "- [x] Brochure copy: first draft [[Pinecrest Library Brochure|⭕]] [[Write brochure copy|⋯]]"],
    [day("2026-09-15"), "Brochure copy: revisions", "- [x] Brochure copy: revisions [[Pinecrest Library Brochure|⭕]] [[Write brochure copy|⋯]]"],
];
const unfilled = () => {
    const notes = demo();
    for (const [p, words, line] of BEFORE) {
        const ls = notes[p].split("\n"), at = ls.findIndex((l) => /^- \[.\] /.test(l) && l.includes(words));
        assert.notEqual(at, -1, `${p}: ${words}`);
        ls[at] = line;
        notes[p] = ls.join("\n");
    }
    return notes;
};

test("the demo: its two tasks joined by ⋯ come out as the sample notes have them, and a run on the sample notes finds nothing", async () => {
    // The dry run and the write each draw the brochure's new ID, so each runs on a vault of its own
    const dry = await run(standIn({ today: "2026-09-20", notes: unfilled() }));
    assert.deepEqual(plain(dry.tasks.map((t) => t.length)), [1, 3], "Draft homepage wireframes' To Do line, and Write brochure copy's three lines");
    assert.deepEqual(plain({ removed: dry.removed, left: dry.left, unjoined: dry.unjoined, hours: dry.hours, problems: dry.problems }), { removed: [], left: [], unjoined: 0, hours: [], problems: [] });
    const v = standIn({ today: "2026-09-20", notes: unfilled() });
    await run(v, true);
    const committed = demo();
    for (const [p] of BEFORE) assert.equal(v.notes()[p], committed[p], p);
    assert.deepEqual(v.problems(), []);
    const w = standIn({ today: "2026-09-20", notes: demo() });
    assert.deepEqual(listed(await run(w)), nothing);
});

test("after the backfill, the wireframes' To Do line follows CheckOff: Reopen today makes it [>] naming today, and a tick on today's line ticks it (OBS-232)", async () => {
    const v = standIn({ today: "2026-09-20", notes: demo() });
    const today = day("2026-09-20");
    v.open(day("2026-09-14"), v.lineOf(day("2026-09-14"), "Draft homepage wireframes"));
    const asked = await v.click({ answer: "Reopen today" });
    assert.equal(asked.title, "This task was completed on Tue 9/15. What would you like to do?");
    assert.match(lineOf(v, KESTREL, "Draft homepage wireframes"), /^- \[>\] Draft homepage wireframes \[\[2026-09-18\|🚩 9\/18\]\] \[\[2026-09-20#\^w2h5nf\|9\/20\]\] \[\[Draft homepage wireframes\|⋯\]\] \^w2h5nf$/, "with its note's due, which a move fills in (OBS-66)");
    v.open(today, v.lineOf(today, "Draft homepage wireframes"));
    await v.box("x");
    assert.equal(lineOf(v, KESTREL, "Draft homepage wireframes"), "- [x] Draft homepage wireframes [[2026-09-18|🚩 9/18]] [[2026-09-20#^w2h5nf|9/20]] [[Draft homepage wireframes|⋯]] ^w2h5nf");
    assert.deepEqual(v.check(), []);
});
