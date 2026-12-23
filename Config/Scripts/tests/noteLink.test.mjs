// A line's link to its own note (a task's note, an event's log) is written 📝, and the link to the note
// Schedule sent it from ↗ (OBS-208); every script reads both spellings of the link, the ↗ with or without the
// U+FE0F a phone may add, and only what a line's own note decides reads the 📝 alone. 🗒️ and 🔗, the marks before,
// and a typed … mean nothing. Each script keeps its own pattern (TimeReport has to stand alone for the
// Raycast timer), so this checks they all read the same spellings, and all write the same marks. Run from
// the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { classScript } from "../../../plugin/classShape.mjs";

const here = new URL(".", import.meta.url);
const context = vm.createContext({ plainday: {}, app: {}, window: {}, console });
const load = (file, name) => vm.runInContext(classScript(`${file}`) + `\n;${name}`, context);
const AddTaskNote = load("addTaskNote.js", "AddTaskNote");
context.plainday.AddTaskNote = new AddTaskNote();
const AddProjectLink = load("addProjectLink.js", "AddProjectLink");
const Schedule = load("schedule.js", "Schedule");
const DueDate = load("setDueDate.js", "DueDate");
const TimeReport = load("timeReport.js", "TimeReport");
const CalendarSync = load("calendarSync.js", "CalendarSync");
const EventLog = load("eventLog.js", "EventLog");
const eventLog = new EventLog();
const recordEvent = (...args) => JSON.parse(JSON.stringify(eventLog.recordEvent(...args)));
const [linker, report, sync] = [new AddProjectLink(), new TimeReport(), new CalendarSync()];

const SPELLINGS = { "📝": "📝", "↗": "↗", "↗ + U+FE0F": "↗\uFE0F" };
// The marks before OBS-208, which the one-time conversion replaced, and the ellipsis a phone types
const NOTHING = { "🗒️": "🗒️", "🗒 (no U+FE0F)": "🗒", "🔗": "🔗", "🔗 + U+FE0F": "🔗\uFE0F", "… (U+2026)": "…" };
const once = (re) => new RegExp(re.source, re.flags.replace("g", ""));

test("every script reads 📝, ↗ and ↗ + U+FE0F as a line's note link (OBS-208)", () => {
    for (const [name, mark] of Object.entries(SPELLINGS)) {
        const link = `[[Draft the brief|${mark}]]`;
        assert.ok(AddTaskNote.NOTE_LINK.test(link), `AddTaskNote: ${name}`);
        assert.ok(once(DueDate.NOTE_LINK).test(link), `DueDate: ${name}`);
        assert.ok(once(TimeReport.SYMBOL_LINK).test(link), `TimeReport.SYMBOL_LINK: ${name}`);
        const read = report.lineLinks(`[ ] Draft the brief ${link}`);
        assert.equal(read.notes.length + read.from.length, 1, `TimeReport.lineLinks: ${name}`);
        assert.equal(sync.splitTail(`Planning [[2026-09-16 Planning|${mark}]]`, true).log, `[[2026-09-16 Planning|${mark}]]`, `CalendarSync: ${name}`);
        const day = `- [<] 4:00pm\tPlanning [[2026-09-16 Planning|${mark}]]\n\t- 4:30pm`;
        assert.equal(recordEvent(day, { log: "2026-09-16 Planning", title: "Planning" }, sync).outcome, "present", `recordEvent: ${name}`);
    }
});

test("🗒️, 🔗 and … are a note link to none of them now (OBS-208)", () => {
    for (const [name, mark] of Object.entries(NOTHING)) {
        const link = `[[Draft the brief|${mark}]]`;
        assert.ok(!AddTaskNote.NOTE_LINK.test(link), `AddTaskNote: ${name}`);
        assert.ok(!once(DueDate.NOTE_LINK).test(link), `DueDate: ${name}`);
        assert.ok(!once(TimeReport.SYMBOL_LINK).test(link), `TimeReport.SYMBOL_LINK: ${name}`);
        const read = report.lineLinks(`[ ] Draft the brief ${link}`);
        assert.equal(read.notes.length + read.from.length, 0, `TimeReport.lineLinks: ${name}`);
        assert.equal(sync.splitTail(`Planning [[2026-09-16 Planning|${mark}]]`, true).log, null, `CalendarSync: ${name}`);
    }
});

test("a ⭕ or 🗃️ isn't a note link to any of them", () => {
    for (const link of ["[[Studio|⭕]]", "[[Home|🗃️]]", "[[2026-09-30|🚩 9/30]]", "[[Draft the brief|Brief]]"]) {
        assert.ok(!AddTaskNote.NOTE_LINK.test(link), `AddTaskNote: ${link}`);
        assert.equal(sync.splitTail(`Planning ${link}`, true).log, null, `CalendarSync: ${link}`);
    }
    for (const link of ["[[Studio|⭕]]", "[[Draft the brief|Brief]]"]) assert.equal(report.lineLinks(`[ ] Draft the brief ${link}`).notes.length, 0, link);
});

test("every writer writes the same marks, 📝 for a line's own note and ↗ for the note it was sent from (OBS-208)", () => {
    assert.equal(AddTaskNote.NOTE_MARK, "📝");
    assert.equal(Schedule.NOTE_MARK, AddTaskNote.NOTE_MARK);
    assert.equal(CalendarSync.NOTE_MARK, AddTaskNote.NOTE_MARK);
    assert.equal(Schedule.FROM_MARK, "↗");
    assert.equal(AddTaskNote.FROM_MARK, Schedule.FROM_MARK);
});

// The class files that read or write the mark, with a stand-in for Plainday's settings, `marks` in it
function withMark(marks) {
    const data = { marks };
    const ctx = vm.createContext({ plainday: { Settings: { get: () => data } }, app: {}, window: {}, console });
    const get = (file, name) => vm.runInContext(`${classScript(file)}\n;${name}`, ctx);
    const c = { AddTaskNote: get("addTaskNote.js", "AddTaskNote"), Schedule: get("schedule.js", "Schedule"), DueDate: get("setDueDate.js", "DueDate"), TimeReport: get("timeReport.js", "TimeReport"),
        CalendarSync: get("calendarSync.js", "CalendarSync"), EventLog: get("eventLog.js", "EventLog"), TaskIds: get("taskIds.js", "TaskIds"), TrailingLinks: get("trailingLinks.js", "TrailingLinks"), ErrorLog: get("errorLog.js", "ErrorLog") };
    ctx.plainday.AddTaskNote = new c.AddTaskNote();
    c.AddProjectLink = get("addProjectLink.js", "AddProjectLink");
    return { ...c, data };
}
const day = () => "day";
// What each class makes of a line that ends in a ⭕ and a link marked `mark`: whether it read the link as the line's own note
function reads(c, mark) {
    const link = `[[Draft the brief|${mark}]]`, line = `- [ ] Draft the brief [[Studio|⭕]] ${link} ^k3x9m2`;
    const report = new c.TimeReport(), sync = new c.CalendarSync(), log = new c.EventLog();
    const links = report.lineLinks(`[ ] Draft the brief [[Studio|⭕]] ${link}`, day);
    const event = `- [<] 4:00pm\tPlanning [[2026-09-16 Planning|${mark}]]`;
    return {
        AddTaskNote: c.AddTaskNote.NOTE_LINK.test(link) && c.AddTaskNote.OWN_NOTE_LINK.test(link) && c.AddTaskNote.AFTER_HOME.test(link) && !!c.AddTaskNote.trailItem(`x ${link}`),
        AddProjectLink: new c.AddProjectLink().label(line) === "Draft the brief",
        DueDate: once(c.DueDate.NOTE_LINK).test(link),
        "TimeReport.lineLinks": links.notes.length === 1 && links.marks.length === 1,
        "TimeReport.SYMBOL_LINK": once(c.TimeReport.SYMBOL_LINK).test(link),
        "TimeReport.SHOWN": c.TimeReport.marked().SHOWN.test(mark),
        CalendarSync: sync.splitTail(`Planning [[2026-09-16 Planning|${mark}]]`, true).log !== null && once(c.CalendarSync.NOTE_LINKS).test(link) && c.CalendarSync.FIRST_MARK.test(` ${link}`) && c.CalendarSync.RUN_END.test(` ${link}`),
        EventLog: c.EventLog.NOTE_LINK.test(link) && !!c.EventLog.trailItem(`x ${link}`) && log.recordEvent(event, { log: "2026-09-16 Planning", title: "Planning" }, sync).outcome === "present",
        TaskIds: c.TaskIds.hasOwnNote(line, day) && c.TaskIds.NOTE_ITEM.test(link),
        TrailingLinks: c.TrailingLinks.trail(line, day)?.links.map((l) => l.kind).join() === "project,note",
    };
}
const all = (got, want, why) => { for (const [name, value] of Object.entries(got)) assert.equal(value, want, `${name}: ${why}`); };

// A plain emoji, one that needs its U+FE0F, two of several characters (one starting with a digit, as a forward date
// does), ⋯, and the punctuation a pattern would otherwise read
const MARKS = ["💬", "✏️", "👩‍💻", "1️⃣", "⋯", "*", "?", ".", "+", "$", "-"];

test("every class reads and writes the mark in Plainday's settings, and only that one (OBS-412)", () => {
    for (const mark of MARKS) {
        const c = withMark({ note: mark });
        all(reads(c, mark), true, `reads ${mark}`);
        if (/\uFE0F/.test(mark)) all(reads(c, mark.replace(/\uFE0F/g, "")), true, `reads ${mark} without the U+FE0F a phone may drop`);
        all(reads(c, "📝"), false, `doesn't read 📝 when the mark is ${mark}`);
        for (const Class of [c.AddTaskNote, c.Schedule, c.CalendarSync]) assert.equal(Class.NOTE_MARK, mark, "written as the settings have it");
        assert.ok(c.ErrorLog.KINDS.includes(`Two ${mark} notes on one task`) && c.ErrorLog.RULE.ownNotes === `Two ${mark} notes on one task`);
        // A forward date and the other marks read as before
        const kinds = c.TrailingLinks.trail("- [>] Draft the brief [[Studio|⭕]] [[2026-10-02|🚩 10/2]] [[2026-10-08#^k3x9m2|10/8]] [[Note|↗]] ^k3x9m2", day).links.map((l) => l.kind);
        assert.deepEqual([...kinds], ["project", "due", "forward", "from"], mark);
    }
    all(reads(withMark({ note: "📝" }), "⋯"), false, "doesn't read ⋯ when the mark is 📝");
    all(reads(withMark(undefined), "📝"), true, "a new vault's mark where the settings have none");
});

test("a mark changed in the settings is read from then on, and the patterns are made only when it changes (OBS-412)", () => {
    const c = withMark({ note: "📝" });
    all(reads(c, "📝"), true, "reads 📝");
    assert.equal(c.TrailingLinks.LINK, c.TrailingLinks.LINK, "the same pattern, not one a call");
    c.data.marks = { note: "💬" };
    all(reads(c, "💬"), true, "reads 💬");
    all(reads(c, "📝"), false, "no longer reads 📝");
});
