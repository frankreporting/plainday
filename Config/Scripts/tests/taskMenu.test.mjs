// The task menu (OBS-187): the list of everything the task on the cursor's line connects to, and its order
// on each kind of line, on the real scripts in a stand-in vault shaped like the sample notes. Run from the
// vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { standIn, src, PLANNER } from "./standInVault.mjs";
import { loadClass } from "../../../plugin/classShape.mjs";

const day = (d) => `${PLANNER}/days/${d}.md`;
const PIN = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const LOG = "Projects/Freelance/Pinecrest Library Brochure/›logs/2026-09-18 Printer call.md";
const KO = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const HOMEPAGE = "Projects/Freelance/Kestrel Outfitters 2026/Homepage build - category pages.md";
const HOUSE = "Projects/Household/Household.md";
const RENEW = "Projects/Household/Renew car registration.md";
const RAFE = "Reference/People/Rafe Oakes.md";
const FREELANCE = "Projects/Freelance/Freelance.md";
const D17 = [
    "- [<] 1:00pm\tCall with Rafe Oakes [[Pinecrest Library Brochure|⭕]] ^e-ygtclj",
    "\t- 1:30pm: 🆓 quick check-in, not billing it",
    "\t- [ ] Confirm the print run with Rafe",
    "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
    "\t- [ ] Pick a hero image for each category",
    "\t- [ ] Write the category blurbs",
    "\t\t- Imogen sent the tone guide",
    "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|⋯]]",
    "\t- [ ] Find the insurance card",
    "",
].join("\n");
const NOTES = {
    [PIN]: "---\ntags: [project]\n---\n## To Do\n\n- [ ] Proof the cover with [[Rafe Oakes]]\n",
    [LOG]: "---\ntags: log\nparent: \"[[Pinecrest Library Brochure|⭕.Freelance.Pinecrest Library Brochure]]\"\n---\n## Notes\n\n- The printer wants the final files by the 22nd: PDF/X-4, with bleed, one file per side.\n\n## Follow-ups\n\n- [ ] Send the final files by the 22nd\n- [ ] Confirm the delivery address with [[Rafe Oakes]]\n",
    [KO]: "---\ntags: [project]\n---\n",
    [HOUSE]: "---\ntags: [area]\n---\n",
    [RENEW]: "---\ntags: [task]\nparent: \"[[Household]]\"\ndue: 2026-09-30\n---\nRegistration runs out at the end of the month.\n",
    [RAFE]: "Prints with the library.\n",
    [FREELANCE]: "---\ntags: [area]\n---\n",
    [day("2026-09-17")]: D17,
};
const lines = (v, path) => (v.notes()[path] ?? "").split("\n");
const idOf = (line) => line.match(/\^([a-z0-9]+)$/)[1];
// The class, loaded once in each stand-in vault's context
const loaded = new WeakMap();
const menuOf = (v) => {
    if (!loaded.has(v.globals)) loaded.set(v.globals, vm.runInContext(`${src("taskMenu")}\n;TaskMenu`, v.globals));
    return new (loaded.get(v.globals))();
};
// The menu on line `at` of `path`, as "label (kind)", and "@path:line" for an entry that opens at a line
const menu = async (v, path, at) => {
    v.open(path, at);
    const ls = lines(v, path);
    const { stops } = await menuOf(v).stops(v.file(path), (n) => ls[n], at);
    return [...stops].map((s) => `${s.label} (${s.kind})${s.line === null ? "" : ` @${s.file.path}:${s.line}`}`);
};
// The real timer in the stand-in vault, which has none of its own, and a frame that comes at once
const withTimer = (v) => {
    v.plainday.ToggleTimeEntry = new (loadClass("toggleTimeEntry.js", v.globals))();
    v.globals.requestAnimationFrame = (fn) => { fn(); return 0; };
    return v;
};
// The actions on line `at` of `path`, by name, with the hotkey after a name that has one
const actions = (v, path, at) => {
    v.open(path, at);
    return [...menuOf(v).actions(v.file(path), lines(v, path), at)].map((a) => (a.hotkey ? `${a.name} ${a.hotkey}` : a.name));
};
// A line of a note set by hand, as typing it would
const setLine = async (v, path, at, text, insert = false) => {
    await v.app.vault.process(v.file(path), (t) => { const ls = t.split("\n"); ls.splice(at, insert ? 0 : 1, text); return ls.join("\n"); });
};

// Test plan step 1: the task sent from the log to 9/19, given a deadline there, worked on, then sent on to 9/21
async function spread() {
    const v = standIn({ notes: NOTES, open: LOG });
    v.open(LOG, v.lineOf(LOG, "Confirm the delivery address"));
    await v.schedule("2026-09-19");
    v.open(day("2026-09-19"), v.lineOf(day("2026-09-19"), "Confirm the delivery address"));
    await v.dueDate("2026-09-25");
    const at19 = v.lineOf(day("2026-09-19"), "Confirm the delivery address");
    await setLine(v, day("2026-09-19"), at19 + 1, "\t- 10:00am - 10:30am", true);
    v.open(day("2026-09-19"), at19);
    await v.schedule("2026-09-21");
    const id = idOf(lines(v, day("2026-09-21")).find((l) => l.includes("Confirm the delivery address")));
    return { v, id, at: { log: v.lineOf(LOG, "Confirm the delivery address"), d19: v.lineOf(day("2026-09-19"), "Confirm the delivery address"), d21: v.lineOf(day("2026-09-21"), "Confirm the delivery address") } };
}

test("test plan step 1: the task's lines, as the commands write them (9/21's is started, [/], since 9/19 has time on it, and 9/19's [>] line names 9/21, OBS-354)", async () => {
    const { v, id, at } = await spread();
    assert.equal(lines(v, LOG)[at.log], `- [>] Confirm the delivery address with [[Rafe Oakes]] [[2026-09-25|🚩 9/25]] [[2026-09-21#^${id}|9/21]] ^${id}`);
    assert.equal(lines(v, day("2026-09-19"))[at.d19], `- [>] Confirm the delivery address with [[Rafe Oakes]] [[Pinecrest Library Brochure|⭕]] [[2026-09-25|🚩 9/25]] [[2026-09-21#^${id}|9/21]] [[2026-09-18 Printer call#^${id}|↗]] ^${id}`);
    assert.equal(lines(v, day("2026-09-19"))[at.d19 + 1], "\t- 10:00am - 10:30am");
    assert.equal(lines(v, day("2026-09-21"))[at.d21], `- [/] Confirm the delivery address with [[Rafe Oakes]] [[Pinecrest Library Brochure|⭕]] [[2026-09-25|🚩 9/25]] [[2026-09-18 Printer call#^${id}|↗]] ^${id}`);
    assert.deepEqual(v.check(), []);
});

test("on the open line: upward from the task, its parent, project and the project's area, then its due date, the links in its text and the days it was worked on (test plan 2)", async () => {
    const { v, at } = await spread();
    assert.deepEqual(await menu(v, day("2026-09-21"), at.d21), [
        `↗ 2026-09-18 Printer call (parent) @${LOG}:${at.log}`,
        "⭕ Pinecrest Library Brochure (project)",
        "🗃️ Freelance (area)",
        "🚩 Fri 9/25 (due)",
        "🔗 Rafe Oakes (link)",
        `🗓️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`,
    ]);
});

test("on a day it was worked on, and on a time entry under it: where it's scheduled comes first, and that day is left out (test plan 4)", async () => {
    const { v, at } = await spread();
    const want = [
        `🗓️ Mon 9/21 (scheduled) @${day("2026-09-21")}:${at.d21}`,
        `↗ 2026-09-18 Printer call (parent) @${LOG}:${at.log}`,
        "⭕ Pinecrest Library Brochure (project)",
        "🗃️ Freelance (area)",
        "🚩 Fri 9/25 (due)",
        "🔗 Rafe Oakes (link)",
    ];
    assert.deepEqual(await menu(v, day("2026-09-19"), at.d19), want);
    assert.deepEqual(await menu(v, day("2026-09-19"), at.d19 + 1), want, "a time entry has no links of its own, so its task's list");
});

test("on the line it was sent from: where it's scheduled first, the log left out, and the project read from the other lines (test plan 5)", async () => {
    const { v, at } = await spread();
    assert.deepEqual(await menu(v, LOG, at.log), [
        `🗓️ Mon 9/21 (scheduled) @${day("2026-09-21")}:${at.d21}`,
        "⭕ Pinecrest Library Brochure (project)",
        "🗃️ Freelance (area)",
        "🚩 Fri 9/25 (due)",
        "🔗 Rafe Oakes (link)",
        `🗓️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`,
    ]);
});

test("a due date's day with no note yet stays in the list, with its date, to be made (test plan 6)", async () => {
    const { v, at } = await spread();
    v.open(day("2026-09-21"), at.d21);
    const ls = lines(v, day("2026-09-21"));
    const { stops } = await menuOf(v).stops(v.file(day("2026-09-21")), (n) => ls[n], at.d21);
    const due = stops.find((s) => s.kind === "due");
    assert.deepEqual({ file: due.file, day: due.day, line: due.line }, { file: null, day: "2026-09-25", line: null });
});

test("once it's done, the day it was done comes first", async () => {
    const { v, at } = await spread();
    await setLine(v, day("2026-09-21"), at.d21, lines(v, day("2026-09-21"))[at.d21].replace("[/]", "[x]"));
    assert.deepEqual((await menu(v, LOG, at.log))[0], `🗓️ Mon 9/21 (done) @${day("2026-09-21")}:${at.d21}`);
});

test("with no open or done line left, the sent line's forward date says where it's scheduled", async () => {
    const { v, at } = await spread();
    await setLine(v, day("2026-09-21"), at.d21, "- [ ] Something else");
    const got = await menu(v, LOG, at.log);
    assert.deepEqual(got[0], "🗓️ Mon 9/21 (scheduled)", "it opens through the forward date's link, which lands on the line if it's there");
});

test("lines with no ID list their own links: a task with its note, its nested task, an event, and a line with nothing (test plan 7)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-18")]: "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|⋯]]\n" } });
    const renew = ["⋯ Renew car registration (note)", "🗃️ Household (area)", "🚩 Wed 9/30 (due)"];
    assert.deepEqual(await menu(v, day("2026-09-17"), 7), renew, "9/18's line shares the ⋯ but no ID, so it isn't listed");
    assert.deepEqual(await menu(v, day("2026-09-17"), 8), renew, "the nested task has nothing of its own: its task's");
    const pin = ["⭕ Pinecrest Library Brochure (project)", "🗃️ Freelance (area)"];
    assert.deepEqual(await menu(v, day("2026-09-17"), 0), pin, "an event: its own links, and its project's area");
    assert.deepEqual(await menu(v, day("2026-09-17"), 2), pin, "a task nested under an event: its event's");
    assert.deepEqual(await menu(v, LOG, v.lineOf(LOG, "The printer wants")), []);
});

test("the days it was worked on come last, after a nested line's own links too", async () => {
    const { v, at } = await spread();
    await setLine(v, day("2026-09-21"), at.d21 + 1, "\t- Ask [[Household]] about the gate code", true);
    const got = await menu(v, day("2026-09-21"), at.d21 + 1);
    assert.deepEqual(got[0], "🔗 Household (link)", "the nested line's own link first");
    assert.deepEqual(got[got.length - 1], `🗓️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`);
    assert.equal(got.filter((s) => s.includes("(worked)")).length, 1);
});

test("a nested line's own links come first, then those of the lines it's under, then its task's", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-17")]: D17.replace("\t\t- Imogen sent the tone guide", "\t\t- [[Rafe Oakes]] sent the tone guide [[2026-09-24|🚩 9/24]]").replace("\t- [ ] Write the category blurbs", "\t- [ ] Write the category blurbs [[Renew car registration|⋯]]") } });
    assert.deepEqual(await menu(v, day("2026-09-17"), 6), [
        "🚩 Thu 9/24 (due)",
        "🔗 Rafe Oakes (link)",
        "⋯ Renew car registration (note)",
        "⭕ Kestrel Outfitters 2026 (project)",
        "🗃️ Freelance (area)",
    ]);
});

test("a nested task sent on its own (OBS-254): its forward date first on its day's [>] line, and its day's [>] line as a day it was worked on", async () => {
    const v = standIn({ notes: NOTES, open: day("2026-09-17"), at: 4 });
    await v.schedule("2026-09-19");
    const d17 = lines(v, day("2026-09-17")), id = idOf(d17[4]);
    assert.equal(d17[4], `\t- [>] Pick a hero image for each category [[2026-09-19#^${id}|9/19]] ^${id}`);
    assert.deepEqual(await menu(v, day("2026-09-17"), 4), [
        "🗓️ Sat 9/19 (scheduled)",
        "⋯ Homepage build - category pages (note)",
        "⭕ Kestrel Outfitters 2026 (project)",
        "🗃️ Freelance (area)",
    ]);
    const at19 = v.lineOf(day("2026-09-19"), "Pick a hero image");
    assert.deepEqual(await menu(v, day("2026-09-19"), at19), [
        `↗ Homepage build - category pages (parent) @${HOMEPAGE}:${v.lineOf(HOMEPAGE, "Pick a hero image")}`,
        "⭕ Kestrel Outfitters 2026 (project)",
        "🗃️ Freelance (area)",
        `🗓️ Thu 9/17 (worked) @${day("2026-09-17")}:4`,
    ]);
});

test("one entry per note: a project note holding the task's sent line, its parent, shows once, as the project, and opens at that line", async () => {
    const v = standIn({ notes: NOTES, open: PIN });
    v.open(PIN, v.lineOf(PIN, "Proof the cover"));
    await v.schedule("2026-09-20");
    const at = v.lineOf(day("2026-09-20"), "Proof the cover");
    assert.deepEqual(await menu(v, day("2026-09-20"), at), [
        `⭕ Pinecrest Library Brochure (project) @${PIN}:${v.lineOf(PIN, "Proof the cover")}`,
        "🗃️ Freelance (area)",
        "🔗 Rafe Oakes (link)",
    ]);
});

test("a link to a note that doesn't exist is left out, and so is the note you're in", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-17")]: "- [ ] Read [[No such note]] and [[2026-09-17]] again [[Rafe Oakes]]\n" } });
    assert.deepEqual(await menu(v, day("2026-09-17"), 0), ["🔗 Rafe Oakes (link)"]);
});

test("a block ID of your own on a line never sent joins nothing: its own links only", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-17")]: "- [ ] Call [[Rafe Oakes]] ^mine1\n", [day("2026-09-18")]: "- [ ] Call him back [[Household|🗃️]] ^mine1\n" } });
    assert.deepEqual(await menu(v, day("2026-09-17"), 0), ["🔗 Rafe Oakes (link)"]);
});

test("the command: a notice on a line with nothing to open or run, else the list, which opens a link or runs an action", async () => {
    const v = withTimer(standIn({ notes: NOTES, open: LOG, at: NOTES[LOG].split("\n").findIndex((l) => l.includes("The printer wants")) }));
    const m = menuOf(v);
    let shown = null, opened = null, ran = null;
    m.pick = async (stops, placeholder) => { shown = { stops, placeholder }; return { item: stops[0], split: true }; };
    m.open = async (stop, split, from) => { opened = { label: stop.label, split, from: from.path }; };
    m.run = async (action) => { ran = action.name; };
    await m.invoke();
    assert.deepEqual(v.notices, ["Nothing to open or run from this line"]);
    assert.equal(shown, null);

    v.open(day("2026-09-17"), 7);
    await m.invoke();
    assert.equal(shown.placeholder, "Open a link or edit task...");
    assert.deepEqual(opened, { label: "⋯ Renew car registration", split: true, from: day("2026-09-17") });
    assert.equal(ran, null);

    // A task with no links: only its actions, and the first one runs (before OBS-356, the notice)
    v.open(LOG, v.lineOf(LOG, "Send the final files"));
    await m.invoke();
    assert.deepEqual([...shown.stops].map((s) => s.label), ["⚡ Schedule", "⚡ Due date", "⚡ Add note", "⚡ Complete", "⚡ Cancel"]);
    assert.equal(ran, "Schedule");

    const { v: w, at } = await spread();
    withTimer(w);
    const n = menuOf(w);
    n.pick = async (stops, placeholder) => { shown = { stops, placeholder }; return null; };
    w.open(day("2026-09-21"), at.d21);
    await n.invoke();
    assert.equal(shown.placeholder, "Open a link or edit task...", "the same on a task's line");
});

test("opening: at the task's line, by its block link, in this tab or a split, a link as a click would, and a missing due date's day after asking", async () => {
    const { v, at } = await spread();
    const m = menuOf(v);
    const calls = [];
    const took = () => JSON.parse(JSON.stringify(calls.splice(0)));
    v.plainday.ToggleTimeEntry = { goTo: async (file, pos) => { calls.push(["goTo", file.path, pos]); } };
    v.plainday.RefoldDailyNotes.onOpen = async (file) => { calls.push(["refold", file.path]); };
    const leaf = (how) => ({ openFile: async (file, state) => { calls.push(["openFile", how, file.path, state ?? null]); } });
    Object.assign(v.app.workspace, {
        getLeaf: (a, b) => leaf(a ? `${a} ${b}` : "this tab"),
        openLinkText: async (link, from, newLeaf, state) => { calls.push(["openLinkText", link, from, newLeaf, ...(state ? [state] : [])]); },
    });
    v.open(day("2026-09-21"), at.d21);
    const ls = lines(v, day("2026-09-21"));
    const { stops } = await m.stops(v.file(day("2026-09-21")), (n) => ls[n], at.d21);
    const by = (kind) => stops.find((s) => s.kind === kind);
    const here = v.file(day("2026-09-21"));

    await m.open(by("worked"), false, here);
    const id = lines(v, day("2026-09-19"))[at.d19].match(/\^([a-z0-9]+)$/)[1];
    const atText = { line: at.d19, ch: "- [>] ".length };
    const state = { active: true, state: { mode: "source" } };
    assert.deepEqual(took(), [
        ["openLinkText", `2026-09-19#^${id}`, day("2026-09-21"), false, state],
        ["refold", day("2026-09-19")],
        ["goTo", day("2026-09-19"), atText],
    ], "through the line's block link, so Obsidian highlights it, with the cursor at the start of its text");

    await m.open(by("worked"), true, here);
    assert.deepEqual(took(), [
        ["openLinkText", `2026-09-19#^${id}`, day("2026-09-21"), "split", state],
        ["refold", day("2026-09-19")],
        ["goTo", day("2026-09-19"), atText],
    ]);

    await m.open(by("link"), true, here);
    assert.deepEqual(took(), [["openLinkText", "Rafe Oakes", day("2026-09-21"), "split"]]);

    let asked = 0;
    v.app.loadLocalStorage = () => null;
    v.plainday.JumpToDate.confirm = async () => { asked++; return false; };
    await m.open(by("due"), false, here);
    assert.deepEqual([asked, took(), v.notes()[day("2026-09-25")]], [1, [], undefined], "Cancel makes nothing");
    v.plainday.JumpToDate.confirm = async () => { asked++; return true; };
    await m.open(by("due"), false, here);
    assert.equal(asked, 2);
    assert.ok(v.notes()[day("2026-09-25")] !== undefined, "Create makes the day's note");
    assert.deepEqual(took(), [["openFile", "this tab", day("2026-09-25"), null]]);
});

// ---------------------------------------------------------------- the actions (OBS-356)

test("test plan 2: the links, then the actions, then the days worked, each with its mark, and no timer on a day that isn't today", async () => {
    const { v, at } = await spread();
    withTimer(v);
    const m = menuOf(v), ls = lines(v, day("2026-09-21"));
    v.open(day("2026-09-21"), at.d21);
    const { stops } = await m.stops(v.file(day("2026-09-21")), (n) => ls[n], at.d21);
    const entries = m.entries(stops, m.actions(v.file(day("2026-09-21")), ls, at.d21));
    assert.deepEqual([...entries].map((s) => `${m.groupOf(s)}: ${s.label}`), [
        "links: ↗ 2026-09-18 Printer call",
        "links: ⭕ Pinecrest Library Brochure",
        "links: 🗃️ Freelance",
        "links: 🚩 Fri 9/25",
        "links: 🔗 Rafe Oakes",
        "actions: ⚡ Schedule",
        "actions: ⚡ Due date",
        "actions: ⚡ Add note",
        "actions: ⚡ Add project link",
        "actions: ⚡ Complete",
        "actions: ⚡ Cancel",
        "days: 🗓️ Sat 9/19",
    ]);
});

test("each action's hotkey, as Settings → Hotkeys has it; Complete and Cancel have none", async () => {
    const { v, at } = await spread();
    withTimer(v);
    const keys = { "plainday:schedule": "⌘ S", "plainday:due-date": "⇧ ⌘ D", "plainday:add-project-link": "⌥ ⌘ P" };
    v.app.hotkeyManager = { printHotkeyForCommand: (id) => keys[id] ?? "" };
    assert.deepEqual(actions(v, day("2026-09-21"), at.d21), ["Schedule ⌘ S", "Due date ⇧ ⌘ D", "Add note", "Add project link ⌥ ⌘ P", "Complete", "Cancel"]);
});

test("test plan 5: an event gets Add note and Add project link; a task nested under it every task action; a task in a log no Add project link", () => {
    const v = withTimer(standIn({ notes: NOTES }));
    assert.deepEqual(actions(v, day("2026-09-17"), 0), ["Add note", "Add project link"]);
    assert.deepEqual(actions(v, day("2026-09-17"), 1), ["Add note", "Add project link"], "a line under the event: the event's");
    assert.deepEqual(actions(v, day("2026-09-17"), 2), ["Schedule", "Due date", "Add note", "Add project link", "Complete", "Cancel"]);
    assert.deepEqual(actions(v, LOG, v.lineOf(LOG, "Send the final files")), ["Schedule", "Due date", "Add note", "Complete", "Cancel"]);
    assert.deepEqual(actions(v, LOG, v.lineOf(LOG, "The printer wants")), [], "a plain bullet under no task");
    assert.deepEqual(actions(v, day("2026-09-17"), 6), ["Schedule", "Due date", "Add note", "Add project link", "Complete", "Cancel"], "a plain bullet under a nested task: that task's");
});

test("a done task has no Complete, a canceled one no Cancel, an event the calendar moved or canceled no Add note or task actions", () => {
    const v = withTimer(standIn({ notes: { ...NOTES, [day("2026-09-18")]: [
        "- [x] Done already",
        "- [-] Dropped",
        "- [>] [[2026-09-19]] 1:00pm\tCall with Rafe Oakes",
        "- [-] 2:00pm\tStandup",
        "- [>] Worked on, then sent on",
        "",
    ].join("\n") } }));
    assert.deepEqual(actions(v, day("2026-09-18"), 0), ["Schedule", "Due date", "Add note", "Add project link", "Cancel"]);
    assert.deepEqual(actions(v, day("2026-09-18"), 1), ["Schedule", "Due date", "Add note", "Add project link", "Complete"]);
    assert.deepEqual(actions(v, day("2026-09-18"), 2), ["Add project link"], "moved: its log is linked from its line on the new day");
    assert.deepEqual(actions(v, day("2026-09-18"), 3), ["Add note", "Add project link"], "canceled in the calendar");
    assert.deepEqual(actions(v, day("2026-09-18"), 4), ["Schedule", "Due date", "Add note", "Add project link", "Complete", "Cancel"], "a day's [>] line: finishing it finishes the task there (OBS-353)");
});

test("no actions in a note outside Plainday's folders, or on a line in a code block", () => {
    const v = withTimer(standIn({ notes: { ...NOTES, [RAFE]: "- [ ] Call back\n", [day("2026-09-18")]: "```\n- [ ] Not a task\n```\n" } }));
    assert.deepEqual(actions(v, RAFE, 0), []);
    assert.deepEqual(actions(v, day("2026-09-18"), 1), []);
});

test("test plan 7: the timer in today's note, Start timer after Add project link, then Stop timer once it runs; none on another day", () => {
    const today = day("2026-09-16");
    const v = withTimer(standIn({ notes: { ...NOTES, [today]: "- [ ] Try the task menu's timer\n" } }));
    assert.deepEqual(actions(v, today, 0), ["Schedule", "Due date", "Add note", "Add project link", "Start timer", "Complete", "Cancel"]);
    const started = v.plainday.TimeReport.toggleText(v.notes()[today], 0, "2:00pm", 0, true).content;
    const w = withTimer(standIn({ notes: { ...NOTES, [today]: started } }));
    assert.match(started, /^- \[\/\] Try the task menu's timer\n\t- 2:00pm - ?\n/);
    assert.deepEqual(actions(w, today, 0), ["Schedule", "Due date", "Add note", "Add project link", "Stop timer", "Complete", "Cancel"]);
    assert.deepEqual(actions(w, today, 1), ["Schedule", "Due date", "Add note", "Add project link", "Stop timer", "Complete", "Cancel"], "on the entry, its task's");
    assert.ok(!actions(v, day("2026-09-17"), 2).some((a) => a.endsWith("timer")), "9/17 isn't today");
});

test("picking a command runs that command's own invoke, a frame after the menu closes, and nothing else", async () => {
    const v = withTimer(standIn({ notes: NOTES }));
    const m = menuOf(v);
    const calls = [];
    let frames = 0;
    v.globals.requestAnimationFrame = (fn) => { frames++; calls.push("frame"); fn(); return 0; };
    for (const name of ["Schedule", "DueDate", "AddTaskNote", "AddProjectLink", "ToggleTimeEntry"]) v.plainday[name].invoke = async () => { calls.push(name); };
    const before = JSON.stringify(v.notes());
    for (const a of m.actions(v.file(day("2026-09-17")), lines(v, day("2026-09-17")), 2)) if (a.run) await m.run(a, null);
    assert.deepEqual(calls, ["frame", "Schedule", "frame", "DueDate", "frame", "AddTaskNote", "frame", "AddProjectLink"]);
    assert.equal(frames, 4);
    assert.equal(JSON.stringify(v.notes()), before, "the menu itself writes nothing");
});

test("test plan 6: Complete and Cancel change only the box, as your own edit, and CheckOff follows them to the task's other lines as it follows a click", async () => {
    const { v, id, at } = await spread();
    withTimer(v);
    const m = menuOf(v), C = v.plainday.CheckOff;
    const file = v.file(day("2026-09-21")), editor = v.app.workspace.getActiveViewOfType().editor;
    const pick = (name) => m.actions(file, lines(v, day("2026-09-21")), at.d21).find((a) => a.name === name);
    v.open(day("2026-09-21"), at.d21);
    const was = lines(v, day("2026-09-21"))[at.d21];
    await m.run(pick("Complete"), editor);
    const now = lines(v, day("2026-09-21"))[at.d21];
    assert.equal(now, was.replace("[/]", "[x]"), "only the box");
    assert.equal(v.origins.at(-1), null, "untagged, so CheckOff counts it as yours");
    assert.equal(C.constructor.yours(undefined), true);
    // What CheckOff's editor listener does with that edit
    await C.follow(file, { line: at.d21, before: was, after: now });
    assert.equal(lines(v, LOG)[at.log], `- [x] Confirm the delivery address with [[Rafe Oakes]] [[2026-09-25|🚩 9/25]] [[2026-09-21#^${id}|9/21]] ^${id}`);
    assert.match(lines(v, day("2026-09-19"))[at.d19], /^- \[>\] /, "an earlier day's [>] line stays");

    v.open(day("2026-09-21"), at.d21);
    assert.deepEqual([...m.actions(file, lines(v, day("2026-09-21")), at.d21)].map((a) => a.name).filter((n) => n === "Complete" || n === "Cancel"), ["Cancel"]);
    const done = lines(v, day("2026-09-21"))[at.d21];
    await m.run(pick("Cancel"), editor);
    await C.follow(file, { line: at.d21, before: done, after: lines(v, day("2026-09-21"))[at.d21] });
    assert.match(lines(v, day("2026-09-21"))[at.d21], /^- \[-\] /);
    assert.match(lines(v, LOG)[at.log], /^- \[-\] /);
});

test("Complete on a line that changed while the menu was open writes nothing and says so", async () => {
    const v = withTimer(standIn({ notes: NOTES, open: day("2026-09-17"), at: 2 }));
    const m = menuOf(v), editor = v.app.workspace.getActiveViewOfType().editor;
    const done = m.actions(v.file(day("2026-09-17")), lines(v, day("2026-09-17")), 2).find((a) => a.name === "Complete");
    await setLine(v, day("2026-09-17"), 2, "\t- [ ] Confirm the print run with Rafe and the bindery");
    v.open(day("2026-09-17"), 2);
    await m.run(done, editor);
    assert.equal(lines(v, day("2026-09-17"))[2], "\t- [ ] Confirm the print run with Rafe and the bindery");
    assert.deepEqual(v.notices, ["The line changed while the menu was open, so nothing was changed"]);
});

test("marks: a link to a day note gets the day's, any other note the link's", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-18")]: "- [ ] Nothing\n", [day("2026-09-20")]: "- [ ] Ask [[Rafe Oakes]] what [[2026-09-18]] said\n" } });
    assert.deepEqual(await menu(v, day("2026-09-20"), 0), ["🔗 Rafe Oakes (link)", "🗓️ Fri 9/18 (link)"]);
});

test("⌘↓ and ⌘↑ go to the next and previous group's first entry while the headings show, and to the bottom and top while you type", () => {
    const v = standIn({ notes: NOTES });
    const m = menuOf(v);
    const link = (label) => ({ label, kind: "link", file: null, line: null, link: null, day: null });
    const shown = [link("a"), link("b"), { ...link("⚡ Schedule"), kind: "", action: {} }, { ...link("⚡ Complete"), kind: "", action: {} }, { ...link("🗓️ Sat 9/19"), kind: "worked" }];
    const down = (at) => m.sectionStep(shown, at, true, true), up = (at) => m.sectionStep(shown, at, false, true);
    assert.deepEqual([down(0), down(1), down(2), down(3), down(4)], [2, 2, 4, 4, 4]);
    assert.deepEqual([up(4), up(3), up(2), up(1), up(0)], [2, 0, 0, 0, 0]);
    assert.deepEqual([m.sectionStep(shown, 1, true, false), m.sectionStep(shown, 3, false, false)], [4, 0]);
    // test plan 2: ⌘↓ to Schedule, ⌘↓ to Sat 9/19, ⌘↑ back to Schedule
    assert.deepEqual([down(0), down(down(0)), up(down(down(0)))], [2, 4, 2]);
});
