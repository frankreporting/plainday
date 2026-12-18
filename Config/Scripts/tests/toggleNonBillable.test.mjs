// Tests for plugin/src/commands/toggleNonBillable.js (OBS-12): which line gets the 🆓 from the line the cursor
// is on, what it looks like on and off, where the cursor ends up, and that the time report reads each result as
// the command means it. The real scripts on a stand-in vault. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClass } from "../../../plugin/classShape.mjs";
import { standIn, PLANNER } from "./standInVault.mjs";

const DAY = `${PLANNER}/days/2026-09-16.md`;
const CATALOG = "Projects/Freelance/Kestrel Fall Catalog/Kestrel Fall Catalog.md";
const vault = (text, path = DAY) => standIn({ notes: { [CATALOG]: "---\ntags: [project]\n---\n", [path]: text }, open: path, today: "2026-09-16" });
const v = vault("");
const command = new (loadClass("toggleNonBillable.js", v.globals))();
const report = v.plainday.TimeReport;

// Arrays from the scripts' own context, compared as this one's
const plain = (x) => JSON.parse(JSON.stringify(x));

// The note after the command on line `at`, or the notice it gives instead
const run = (note, at) => {
    const lines = Array.isArray(note) ? note : note.split("\n");
    const r = command.toggled(lines, at);
    if (r.notice) return r.notice;
    const out = lines.slice();
    for (const e of r.edits) out[e.line] = e.text;
    return out.join("\n");
};
// On, then off: the note is `on`, then `off` (as it was, unless given)
const both = (note, at, on, off = note) => {
    assert.equal(run(note, at), on, "on");
    assert.equal(run(on, at), off, "off");
};
// What the time report reads: each entry's 🆓, the ended events' among them, and its Problems about a 🆓
const read = (note) => {
    const m = report.parseNote(note, "2026-09-15");
    return plain({
        free: [...m.entries.map((e) => e.free), ...m.events.filter((e) => e.end !== null && !e.ranges).map((e) => e.lineFree || e.endFree)],
        problems: m.problems.filter((p) => p.kind === "free").map((p) => p.message),
    });
};

test("a time entry: 🆓 right after the colon, which it adds when there's no note; again, as it was", () => {
    const under = (entry) => `- [x] Plan the shoot [[Kestrel Fall Catalog|⭕]]\n\t${entry}`;
    both(under("- 9:01am - 9:40am"), 1, under("- 9:01am - 9:40am: 🆓 "));
    both(under("- 9:01am - 9:40am: prepping"), 1, under("- 9:01am - 9:40am: 🆓 prepping"));
    both(under("* 9:01am – 9:40am: prepping"), 1, under("* 9:01am – 9:40am: 🆓 prepping"));
    both(under("- 9:01am - 9:40am:prepping"), 1, under("- 9:01am - 9:40am: 🆓 prepping"), under("- 9:01am - 9:40am: prepping"));
    both(under("- 9:01am - 9:40am:"), 1, under("- 9:01am - 9:40am: 🆓 "), under("- 9:01am - 9:40am"));
    both(under("- 9:01am - 9:40am  "), 1, under("- 9:01am - 9:40am: 🆓 "), under("- 9:01am - 9:40am"));
    // A 🆓 typed by hand, with or without a note after it, and with the U+FE0F a phone may add
    assert.equal(run(under("- 9:01am - 9:40am: 🆓"), 1), under("- 9:01am - 9:40am"));
    assert.equal(run(under("- 9:01am - 9:40am:🆓\uFE0F redid the nav"), 1), under("- 9:01am - 9:40am: redid the nav"));
    for (const entry of ["- 9:01am - 9:40am", "- 9:01am - 9:40am: prepping", "- 9:01am - 9:40am:prepping"]) {
        const on = run(under(entry), 1);
        assert.deepEqual(read(on), { free: [true], problems: [] });
        assert.deepEqual(read(run(on, 1)), { free: [false], problems: [] });
    }
});

test("a running entry: one space after its dash, and stopping the timer keeps the 🆓", () => {
    const under = (entry) => `- [/] Plan the shoot\n\t${entry}`;
    both(under("- 3:00pm - "), 1, under("- 3:00pm - : 🆓 "));
    both(under("- 3:00pm -"), 1, under("- 3:00pm - : 🆓 "), under("- 3:00pm - "));
    both(under("- 3:00pm - : drafting"), 1, under("- 3:00pm - : 🆓 drafting"));
    const on = run(under("- 3:00pm - "), 1).split("\n");
    assert.equal(report.stopEntry(on, 1, "3:40pm").text, "\t- 3:00pm - 3:40pm: 🆓");
    assert.equal(report.stopEntry(run(under("- 3:00pm - : drafting"), 1).split("\n"), 1, "3:40pm").text, "\t- 3:00pm - 3:40pm: 🆓 drafting");
});

test("an entry with a 🆓 that doesn't count: it moves to the front", () => {
    const under = (entry) => `- [x] Plan the shoot\n\t${entry}`;
    for (const [entry, on, off] of [
        ["- 9:00am - 9:30am: fixing 🆓 my mistake", "- 9:00am - 9:30am: 🆓 fixing my mistake", "- 9:00am - 9:30am: fixing my mistake"],
        ["- 9:00am - 9:30am: call 🆓", "- 9:00am - 9:30am: 🆓 call", "- 9:00am - 9:30am: call"],
        ["- 9:00am - 9:30am: call🆓", "- 9:00am - 9:30am: 🆓 call", "- 9:00am - 9:30am: call"],
    ]) {
        assert.equal(read(under(entry)).problems.length, 1, entry);
        both(under(entry), 1, under(on), under(off));
        assert.deepEqual(read(under(on)), { free: [true], problems: [] });
        assert.deepEqual(read(under(off)), { free: [false], problems: [] });
    }
    // One in a link's name is the link's
    both(under("- 9:00am - 9:30am: see [[Notes 🆓 Sweep]]"), 1, under("- 9:00am - 9:30am: 🆓 see [[Notes 🆓 Sweep]]"));
});

test("a task line: 🆓 after its text, before its links and ID; from its line, a note, a nested task or under one", () => {
    const note = (line) => [line, "\t- 9:00am - 9:30am", "\t\t- Imogen sent the sizes", "\t- Ask about the props", "\t- [ ] Book the van", "\t\t- before noon"].join("\n");
    const off = note("- [ ] Plan the shoot [[Kestrel Fall Catalog|⭕]] [[2026-09-18|🚩 9/18]] ^k3x9m2");
    const on = note("- [ ] Plan the shoot 🆓 [[Kestrel Fall Catalog|⭕]] [[2026-09-18|🚩 9/18]] ^k3x9m2");
    for (const at of [0, 2, 3, 4, 5]) both(off, at, on);
    assert.deepEqual(read(on), { free: [true], problems: [] });
    both("* [x] Plan the shoot", 0, "* [x] Plan the shoot 🆓");
    both("- [>] Plan the shoot [[2026-09-17#^k3x9m2|9/17]] ^k3x9m2", 0, "- [>] Plan the shoot 🆓 [[2026-09-17#^k3x9m2|9/17]] ^k3x9m2");
    // Typed by hand anywhere on the line, it comes off
    assert.equal(run("- [ ] 🆓 Plan the shoot [[Kestrel Fall Catalog|⭕]]", 0), "- [ ] Plan the shoot [[Kestrel Fall Catalog|⭕]]");
    assert.equal(run("- [ ] Plan 🆓\uFE0F the shoot", 0), "- [ ] Plan the shoot");
    assert.equal(run("- [ ] Plan the shoot (🆓) [[Kestrel Fall Catalog|⭕]]", 0), "- [ ] Plan the shoot [[Kestrel Fall Catalog|⭕]]");
});

test("a task line with a 🆓 stuck to its text, which doesn't count: that one goes, and a word of its own comes", () => {
    const stuck = "- [ ] Plan the shoot🆓 [[Kestrel Fall Catalog|⭕]]\n\t- 9:00am - 9:30am";
    const on = "- [ ] Plan the shoot 🆓 [[Kestrel Fall Catalog|⭕]]\n\t- 9:00am - 9:30am";
    assert.equal(read(stuck).problems.length, 1);
    both(stuck, 0, on, "- [ ] Plan the shoot [[Kestrel Fall Catalog|⭕]]\n\t- 9:00am - 9:30am");
    assert.deepEqual(read(on), { free: [true], problems: [] });
    // Off takes a stuck one along too, so none is left to be a Problem
    assert.equal(run("- [ ] Plan🆓 the shoot 🆓", 0), "- [ ] Plan the shoot");
    // One in a link, a comment or code isn't the line's
    both("- [ ] Read [[Notes 🆓 Sweep]]", 0, "- [ ] Read [[Notes 🆓 Sweep]] 🆓");
    both("- [ ] Write up `🆓` for the team", 0, "- [ ] Write up `🆓` for the team 🆓");
});

test("a task and an entry under it: each keeps its own, and both at once is no Problem", () => {
    const both = "- [x] Redo the hero 🆓\n\t- 9:00am - 9:30am: 🆓 redid the nav\n\t- 10:00am - 10:30am";
    const task = "- [x] Redo the hero\n\t- 9:00am - 9:30am: 🆓 redid the nav\n\t- 10:00am - 10:30am";
    assert.equal(run(task, 0), both);
    assert.deepEqual(read(both), { free: [true, true], problems: [] });
    assert.equal(run(both, 0), task);
    assert.deepEqual(read(task), { free: [true, false], problems: [] });
    // On the entry under a marked task, the entry's own
    assert.equal(run(both, 1), "- [x] Redo the hero 🆓\n\t- 9:00am - 9:30am: redid the nav\n\t- 10:00am - 10:30am");
});

test("an event: the event line, from its own line or its end time; ℹ️ stays before the 🆓", () => {
    const event = (title, end = "- 9:20am") => `- [<] 9:00am\t${title} [[Kestrel Fall Catalog|⭕]] ^e-q7m2xk\n\t${end}`;
    for (const at of [0, 1]) both(event("Kestrel standup"), at, event("Kestrel standup 🆓"));
    assert.deepEqual(read(event("Kestrel standup 🆓")), { free: [true], problems: [] });
    both(event("Kestrel standup ℹ️"), 0, event("Kestrel standup ℹ️ 🆓"));
    both("- [<] All day\tFarmers market", 0, "- [<] All day\tFarmers market 🆓");
    both("- [<] 9:00am\t[[2026-09-16 Standup|Standup]]", 0, "- [<] 9:00am\t[[2026-09-16 Standup|Standup]] 🆓");
    // With entries of its own: the event line from the end line, the entry from the entry
    const ranges = event("Kestrel standup") + "\n\t- 9:00am - 9:10am";
    both(ranges, 1, event("Kestrel standup 🆓") + "\n\t- 9:00am - 9:10am");
    both(ranges, 2, event("Kestrel standup") + "\n\t- 9:00am - 9:10am: 🆓 ");
});

test("an event with a 🆓 on its end time is marked: the command takes it off, and one on the event line too", () => {
    const event = (title, end) => `- [<] 1:00pm\t${title} [[Kestrel Fall Catalog|⭕]]\n\t- [ ] Send the notes\n\t\t- 1:45pm: 🆓 not the end time\n\t${end}`;
    const off = event("Call with Rafe", "- 1:30pm: quick check-in");
    for (const at of [0, 1, 3]) assert.equal(run(event("Call with Rafe", "- 1:30pm: 🆓 quick check-in"), at), off);
    assert.equal(run(event("Call with Rafe 🆓", "- 1:30pm: 🆓 quick check-in"), 0), off);
    assert.equal(run(event("Call with Rafe", "- 1:30pm: 🆓"), 0), event("Call with Rafe", "- 1:30pm"));
    assert.deepEqual(read(event("Call with Rafe 🆓", "- 1:30pm: 🆓 quick check-in")), { free: [true], problems: [] });
    // Then on again, on the event line
    assert.equal(run(off, 3), event("Call with Rafe 🆓", "- 1:30pm: quick check-in"));
    // A lone time under a task is no end time
    assert.equal(run("- [ ] Call Rafe\n\t- 1:30pm: 🆓 maybe", 0), "- [ ] Call Rafe 🆓\n\t- 1:30pm: 🆓 maybe");
});

test("an event with entries of its own and a 🆓 on its end time isn't marked, since the report doesn't count that one", () => {
    const event = (title, end, under) => `- [<] 1:00pm\t${title} [[Kestrel Fall Catalog|⭕]]\n\t${end}\n\t${under}`;
    const entry = "- 1:00pm - 1:20pm", was = event("Call with Rafe", "- 1:30pm: 🆓 quick check-in", entry);
    assert.equal(read(was).free[0], false);
    assert.match(read(was).problems[0], /has 🆓 on its end line, but the entries under it are its time/);
    // On: the event line, so its entries are free; the one that did nothing goes, and its Problem with it
    const on = event("Call with Rafe 🆓", "- 1:30pm: quick check-in", entry);
    for (const at of [0, 1]) both(was, at, on, event("Call with Rafe", "- 1:30pm: quick check-in", entry));
    assert.deepEqual(read(on), { free: [true], problems: [] });
    // On the entry itself, that entry's own
    assert.equal(run(was, 2), `${was}: 🆓 `);
    // A running entry, and one with its format off, are its time too
    for (const under of ["- 1:00pm - ", "- 1:00 - 1:20pm"]) {
        assert.equal(run(event("Call with Rafe", "- 1:30pm: 🆓 quick check-in", under), 0), event("Call with Rafe 🆓", "- 1:30pm: quick check-in", under));
    }
    // An event with no start time has no end time either
    assert.equal(run("- [<] Printer call\n\t- 1:30pm: 🆓 maybe", 0), "- [<] Printer call 🆓\n\t- 1:30pm: 🆓 maybe");
    // One the report would no longer read as an event
    assert.equal(run("- [<] 1:00pm\t[[Kestrel Fall Catalog|⭕]]\n\t- 1:30pm", 0), command.constructor.BY_HAND);
});

test("two end times under an event: the one the report uses, so the event's time never changes", () => {
    const event = (title, ...ends) => [`- [<] 1:00pm\t${title} [[Kestrel Fall Catalog|⭕]]`, ...ends.map((e) => `\t${e}`)].join("\n");
    const end = (note) => report.parseNote(note, "2026-09-15").events[0].endText;
    // The one without a note is the event's, or else the first. The other's 🆓 counts for nothing, and stays.
    for (const ends of [["- 1:30pm: call notes", "- 1:45pm: 🆓"], ["- 1:45pm: 🆓", "- 1:30pm"], ["- 1:30pm: 🆓 quick check-in", "- 1:45pm"]]) {
        const was = event("Call with Rafe", ...ends), on = event("Call with Rafe 🆓", ...ends);
        both(was, 0, on);
        assert.equal(end(on), end(was));
        assert.deepEqual(read(on), { free: [true], problems: [] });
    }
    // Marked by its first end time: that one's comes off, and the second, ignored before, still is
    const marked = event("Call with Rafe", "- 1:30pm: 🆓 quick check-in", "- 1:45pm: 🆓");
    assert.equal(run(marked, 0), event("Call with Rafe", "- 1:30pm: quick check-in", "- 1:45pm: 🆓"));
    assert.equal(end(run(marked, 0)), "1:30pm");
    // An ℹ️ that would no longer count, so the event would
    assert.equal(run("- [<] 1:00pm\tCall (🆓 ℹ️ [[Kestrel Fall Catalog|⭕]]\n\t- 1:30pm", 0), command.constructor.BY_HAND);
});

test("where it changes nothing, it says why", () => {
    const NOWHERE = command.constructor.NOWHERE, FORMAT = command.constructor.FORMAT, BY_HAND = command.constructor.BY_HAND;
    assert.equal(run("## Notes\n\n- The van is booked\n\t- before noon", 2), NOWHERE);
    assert.equal(run("## Notes\n\n- The van is booked\n\t- before noon", 3), NOWHERE);
    assert.equal(run("## Notes\n\n- The van is booked", 0), NOWHERE);
    assert.equal(run("- [ ] Plan the shoot\n\nSome words", 1), NOWHERE);
    assert.equal(run("- [ ] Plan the shoot\n\nSome words", 2), NOWHERE);
    assert.equal(run("---\ntags: [x]\n---\n- [ ] Plan the shoot", 1), NOWHERE);
    assert.equal(run("```\n- [ ] Plan the shoot\n\t- 9:00am - 9:30am\n```", 1), NOWHERE);
    assert.equal(run("```\n- [ ] Plan the shoot\n\t- 9:00am - 9:30am\n```", 2), NOWHERE);
    assert.equal(run("%%\n- [ ] Plan the shoot\n%%", 1), NOWHERE);
    assert.equal(run("%% time:start %%\n- [ ] Plan the shoot\n%% time:end %%", 1), NOWHERE);
    for (const entry of ["- 2:30 - 3:45pm", "- 9am - 10am: sizes", "- 2:30pm to 3:45pm"]) assert.equal(run(`- [x] Plan the shoot\n\t${entry}`, 1), FORMAT, entry);
    // A comment in among the times, or one that swallows the line's end
    assert.equal(run("- [x] Plan the shoot\n\t- 9:00am %%or 8%% - 9:30am", 1), BY_HAND);
    assert.equal(run("- [x] Plan the shoot\n\t- 9:00am - 9:30am %%c%%: sizes", 1), BY_HAND);
    assert.equal(run("- [x] Plan the shoot %% was\nlonger %%", 0), BY_HAND);
});

test("a comment on the line stays where it is", () => {
    const under = (entry) => `- [x] Plan the shoot\n\t${entry}`;
    both(under("- 9:00am - 9:30am %%billable%%"), 1, under("- 9:00am - 9:30am: 🆓 %%billable%%"));
    both(under("- 9:00am - %%billable%%"), 1, under("- 9:00am - : 🆓 %%billable%%"));
    both(under("- 9:00am - 9:30am: sizes %%was 🆓%%"), 1, under("- 9:00am - 9:30am: 🆓 sizes %%was 🆓%%"));
    both("- [x] Plan the shoot %%ask Imogen%% [[Kestrel Fall Catalog|⭕]]", 0, "- [x] Plan the shoot %%ask Imogen%% 🆓 [[Kestrel Fall Catalog|⭕]]");
    assert.deepEqual(read(under("- 9:00am - 9:30am: 🆓 %%billable%%")), { free: [true], problems: [] });
});

test("a task under a code block or a comment that looks like one is its own top", () => {
    const note = "%%\n- [ ] Hidden\n%%\n\t- [ ] Plan the shoot";
    both(note, 3, "%%\n- [ ] Hidden\n%%\n\t- [ ] Plan the shoot 🆓");
});

// ------------------------------------------------------------------ in the editor

// An editor on `text` with the cursor at `line` and `ch`, taking the one transaction the command makes as
// CodeMirror does: a cursor where text goes in stays before it
const editorOn = (text, line, ch, selected = false) => {
    const e = {
        lines: text.split("\n"), cursor: { line, ch }, transactions: 0,
        getValue: () => e.lines.join("\n"), getCursor: () => e.cursor, somethingSelected: () => selected,
        setCursor(c) { e.cursor = { line: c.line, ch: c.ch }; },
        transaction({ changes }) {
            e.transactions++;
            for (const { from, to, text: put } of changes) {
                assert.equal(from.line, to.line);
                const l = e.lines[from.line], c = e.cursor;
                for (const at of [from.ch, to.ch]) assert.ok(!/[\uDC00-\uDFFF]/.test(l[at] ?? ""), "never inside an emoji");
                e.lines[from.line] = l.slice(0, from.ch) + put + l.slice(to.ch);
                if (c.line === from.line && c.ch > from.ch) e.cursor = { line: c.line, ch: c.ch >= to.ch ? c.ch + put.length - (to.ch - from.ch) : from.ch };
            }
        },
    };
    return e;
};
// The command in `text`, whose cursor is the ‸: the note after, with its cursor, and the notices
const inEditor = async (text, { mode = "source", path = DAY, selected = false } = {}) => {
    const s = vault("", path), at = text.indexOf("‸"), before = text.slice(0, at).split("\n");
    const editor = editorOn(text.replace("‸", ""), before.length - 1, before.at(-1).length, selected);
    s.app.workspace.getActiveViewOfType = () => (mode === null ? null : { file: s.file(path), editor, getMode: () => mode });
    await new (loadClass("toggleNonBillable.js", s.globals))().invoke();
    const out = editor.lines.slice();
    out[editor.cursor.line] = out[editor.cursor.line].slice(0, editor.cursor.ch) + "‸" + out[editor.cursor.line].slice(editor.cursor.ch);
    return { text: out.join("\n"), notices: s.notices, transactions: editor.transactions };
};

test("the cursor stays on the same words; at an entry's end it goes after the 🆓, ready for a note", async () => {
    for (const [before, after] of [
        ["- [x] A\n\t- 9:00am - 9:30am‸", "- [x] A\n\t- 9:00am - 9:30am: 🆓 ‸"],
        ["- [x] A\n\t- 9:00am - 9:30am: ‸", "- [x] A\n\t- 9:00am - 9:30am: 🆓 ‸"],
        ["- [x] A\n\t- 3:00pm - ‸", "- [x] A\n\t- 3:00pm - : 🆓 ‸"],
        ["- [x] A\n\t- 3:00pm -‸", "- [x] A\n\t- 3:00pm - : 🆓 ‸"],
        ["- [x] A\n\t- 9:00am - 9:30am: ‸sizes", "- [x] A\n\t- 9:00am - 9:30am: 🆓 ‸sizes"],
        ["- [x] A\n\t- 9:00am - 9:30am: siz‸es", "- [x] A\n\t- 9:00am - 9:30am: 🆓 siz‸es"],
        ["- [x] A\n\t- 9:00‸am - 9:30am: sizes", "- [x] A\n\t- 9:00‸am - 9:30am: 🆓 sizes"],
        ["- [x] A\n\t- 9:00am - 9:30am: 🆓 ‸", "- [x] A\n\t- 9:00am - 9:30am‸"],
        ["- [x] A\n\t- 9:00am - 9:30am: 🆓 siz‸es", "- [x] A\n\t- 9:00am - 9:30am: siz‸es"],
        ["- [x] A\n\t- 9:00am - 9:30am: 🍅 siz‸es", "- [x] A\n\t- 9:00am - 9:30am: 🆓 🍅 siz‸es"],
        ["- [x] Plan the shoot‸ [[Kestrel Fall Catalog|⭕]]", "- [x] Plan the shoot‸ 🆓 [[Kestrel Fall Catalog|⭕]]"],
        ["- [x] Plan the shoot\n\t- ask‸ Imogen", "- [x] Plan the shoot 🆓\n\t- ask‸ Imogen"],
    ]) {
        const r = await inEditor(before);
        assert.equal(r.text, after, before);
        assert.deepEqual([...r.notices], []);
        assert.equal(r.transactions, 1, "one step for ⌘Z");
    }
});

test("both of an event's 🆓s go in one step", async () => {
    const r = await inEditor("- [<] 1:00pm\tCall 🆓\n\t- 1:30pm‸: 🆓 quick");
    assert.equal(r.text, "- [<] 1:00pm\tCall\n\t- 1:30pm‸: quick");
    assert.equal(r.transactions, 1);
});

test("with no line to work on, or a note outside Plainday's folders, it writes nothing and says why", async () => {
    const editing = "Put the cursor on a line of a note in editing view first";
    for (const mode of [null, "preview"]) {
        const r = await inEditor("- [ ] A‸", { mode });
        assert.deepEqual([r.text, [...r.notices], r.transactions], ["- [ ] A‸", [editing], 0]);
    }
    const notes = await inEditor("- The van is booked‸");
    assert.deepEqual([[...notes.notices], notes.transactions], [[command.constructor.NOWHERE], 0]);
    const out = await inEditor("- [ ] A‸", { path: "Reference/People/Rafe Oakes.md" });
    assert.equal(out.transactions, 0);
    assert.match(out.notices[0], /^Plainday only acts on periodic notes or notes in the /);
});
