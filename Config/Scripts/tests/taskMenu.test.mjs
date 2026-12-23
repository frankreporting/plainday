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
    "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]",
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
// The name at the menu's top on line `at` of `path`
const nameOf = async (v, path, at) => {
    v.open(path, at);
    const ls = lines(v, path);
    return (await menuOf(v).stops(v.file(path), (n) => ls[n], at)).name;
};
// The real timer and Toggle non-billable in the stand-in vault, which has neither, and a frame that comes at once
const withTimer = (v) => {
    v.plainday.ToggleNonBillable = new (loadClass("toggleNonBillable.js", v.globals))();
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
        `⏱️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`,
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
        `⏱️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`,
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
    assert.deepEqual((await menu(v, LOG, at.log))[0], `✅ Mon 9/21 (done) @${day("2026-09-21")}:${at.d21}`);
});

test("with no open or done line left, the sent line's forward date says where it's scheduled", async () => {
    const { v, at } = await spread();
    await setLine(v, day("2026-09-21"), at.d21, "- [ ] Something else");
    const got = await menu(v, LOG, at.log);
    assert.deepEqual(got[0], "🗓️ Mon 9/21 (scheduled)", "it opens through the forward date's link, which lands on the line if it's there");
});

test("lines with no ID list their own links: a task with its note, its nested task, an event, and a line with nothing (test plan 7)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-18")]: "- [ ] Renew car registration [[Household|🗃️]] [[2026-09-30|🚩 9/30]] [[Renew car registration|📝]]\n" } });
    const renew = ["📝 Renew car registration (note)", "🗃️ Household (area)", "🚩 Wed 9/30 (due)"];
    assert.deepEqual(await menu(v, day("2026-09-17"), 7), renew, "9/18's line shares the 📝 but no ID, so it isn't listed");
    assert.deepEqual(await menu(v, day("2026-09-17"), 8), [], "the nested task has nothing of its own, and its task's are left out (OBS-376)");
    const pin = ["⭕ Pinecrest Library Brochure (project)", "🗃️ Freelance (area)"];
    assert.deepEqual(await menu(v, day("2026-09-17"), 0), pin, "an event: its own links, and its project's area");
    assert.deepEqual(await menu(v, day("2026-09-17"), 1), pin, "a time entry under the event: the event's");
    assert.deepEqual(await menu(v, day("2026-09-17"), 2), [], "a task nested under an event: none of the event's (OBS-376)");
    assert.deepEqual(await menu(v, LOG, v.lineOf(LOG, "The printer wants")), []);
});

test("the days it was worked on come last, after a nested line's own links too", async () => {
    const { v, at } = await spread();
    await setLine(v, day("2026-09-21"), at.d21 + 1, "\t- Ask [[Household]] about the gate code", true);
    const got = await menu(v, day("2026-09-21"), at.d21 + 1);
    assert.deepEqual(got[0], "🔗 Household (link)", "the nested line's own link first");
    assert.deepEqual(got[got.length - 1], `⏱️ Sat 9/19 (worked) @${day("2026-09-19")}:${at.d19}`);
    assert.equal(got.filter((s) => s.includes("(worked)")).length, 1);
});

test("a bullet's own links come first, then those of the nested task it's under, and none of the task's above that (OBS-376)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-17")]: D17.replace("\t\t- Imogen sent the tone guide", "\t\t- [[Rafe Oakes]] sent the tone guide [[2026-09-24|🚩 9/24]]").replace("\t- [ ] Write the category blurbs", "\t- [ ] Write the category blurbs [[Renew car registration|📝]]") } });
    assert.deepEqual(await menu(v, day("2026-09-17"), 6), [
        "🚩 Thu 9/24 (due)",
        "🔗 Rafe Oakes (link)",
        "📝 Renew car registration (note)",
    ]);
    assert.deepEqual(await menu(v, day("2026-09-17"), 5), ["📝 Renew car registration (note)"], "on the nested task itself, its own only");
    assert.deepEqual(await menu(v, day("2026-09-17"), 3), ["⭕ Kestrel Outfitters 2026 (project)", "🗃️ Freelance (area)"], "the task's own menu: as before, without what's under it");
});

test("a nested task sent on its own (OBS-254) keeps what its own lines link to, and leaves out its task's 📝 and days (OBS-376, test plan 4)", async () => {
    const v = standIn({ notes: NOTES, open: day("2026-09-17"), at: 4 });
    await v.schedule("2026-09-19");
    const d17 = lines(v, day("2026-09-17")), id = idOf(d17[4]);
    assert.equal(d17[4], `\t- [>] Pick a hero image for each category [[2026-09-19#^${id}|9/19]] ^${id}`);
    const at19 = v.lineOf(day("2026-09-19"), "Pick a hero image");
    assert.deepEqual(await menu(v, day("2026-09-17"), 4), [
        `🗓️ Sat 9/19 (scheduled) @${day("2026-09-19")}:${at19}`,
        `↗ Homepage build - category pages (parent) @${HOMEPAGE}:${v.lineOf(HOMEPAGE, "Pick a hero image")}`,
        "⭕ Kestrel Outfitters 2026 (project)",
        "🗃️ Freelance (area)",
    ], "its ↗ is the note it was sent by way of, and the ⭕ is the one on its 9/19 line");
    assert.deepEqual(await menu(v, day("2026-09-19"), at19), [
        `↗ Homepage build - category pages (parent) @${HOMEPAGE}:${v.lineOf(HOMEPAGE, "Pick a hero image")}`,
        "⭕ Kestrel Outfitters 2026 (project)",
        "🗃️ Freelance (area)",
        `⏱️ Thu 9/17 (worked) @${day("2026-09-17")}:4`,
    ]);
});

test("a nested task open under its task on another day: that day is where it's scheduled, and with that line gone its own forward date still says so (OBS-376)", async () => {
    const own = "\t- [>] Pick a hero image for each category [[2026-09-19#^h3r0im|9/19]] ^h3r0im";
    const D19 = "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]\n\t- [ ] Pick a hero image for each category [[2026-09-25|🚩 9/25]] ^h3r0im\n";
    const notes = { ...NOTES, [day("2026-09-17")]: D17.replace("\t- [ ] Pick a hero image for each category", own), [day("2026-09-19")]: D19 };
    const v = standIn({ notes });
    assert.deepEqual(await menu(v, day("2026-09-17"), 4), [`🗓️ Sat 9/19 (scheduled) @${day("2026-09-19")}:1`, "🚩 Fri 9/25 (due)"], "no ⭕: neither of its lines has one");
    assert.deepEqual(await menu(v, day("2026-09-19"), 1), ["🚩 Fri 9/25 (due)", `⏱️ Thu 9/17 (worked) @${day("2026-09-17")}:4`]);
    const gone = standIn({ notes: { ...notes, [day("2026-09-19")]: "- [ ] Something else\n" } });
    assert.deepEqual(await menu(gone, day("2026-09-17"), 4), ["🗓️ Sat 9/19 (scheduled)"]);
});

test("a nested task's line its ID's search leaves out (no forward date, in a project note) still lists its own links first", async () => {
    const v = standIn({ notes: {
        ...NOTES,
        [PIN]: "---\ntags: [project]\n---\n## To Do\n\n- [ ] Proof the cover\n\t- [ ] Call [[Rafe Oakes]] ^c4llra\n",
        [day("2026-09-19")]: "- [>] Call him [[Pinecrest Library Brochure|⭕]] [[2026-09-21#^c4llra|9/21]] ^c4llra\n",
        [day("2026-09-21")]: "- [ ] Call him [[Pinecrest Library Brochure|⭕]] ^c4llra\n",
    } });
    const got = await menu(v, PIN, v.lineOf(PIN, "Call [[Rafe"));
    assert.deepEqual(got, ["🔗 Rafe Oakes (link)", `🗓️ Mon 9/21 (scheduled) @${day("2026-09-21")}:0`, "🗃️ Freelance (area)", `⏱️ Sat 9/19 (worked) @${day("2026-09-19")}:0`]);
});

// ---------------------------------------------------------------- the name at the top (OBS-376)

test("the menu names the task it acts on: its own line's, a nested task's, an event's, and from a bullet or time entry the one it's under (test plan 1 to 3)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-18")]: [
        "- [x] Proof [[Rafe Oakes|Rafe]]'s cover for [[Household]] (🆓) [[Pinecrest Library Brochure|⭕]] [[2026-09-25|🚩 9/25]] [[2026-09-21#^pr00fc|9/21]] [[2026-09-18 Printer call#^pr00fc|↗]] ^pr00fc",
        "- [>] [[2026-09-21|9/21]] 2:00pm\tPress check [[Pinecrest Library Brochure|⭕]]",
        "- [<] All day\tLibrary closed",
        "- [ ] ",
        "- [ ] Read [the paper guide](https://example.com/paper?size=a4) first",
        "",
    ].join("\n") } });
    const at = (d, i) => nameOf(v, day(d), i);
    assert.equal(await at("2026-09-17", 3), "Homepage build: category pages");
    assert.equal(await at("2026-09-17", 5), "Write the category blurbs");
    assert.equal(await at("2026-09-17", 6), "Write the category blurbs", "a bullet under a nested task: the nested task");
    assert.equal(await at("2026-09-17", 2), "Confirm the print run with Rafe", "under an event: its own");
    assert.equal(await at("2026-09-17", 0), "Call with Rafe Oakes", "an event, without its time, ⭕ or ID");
    assert.equal(await at("2026-09-17", 1), "Call with Rafe Oakes", "a time entry under the event");
    assert.equal(await at("2026-09-17", 7), "Renew car registration", "no 🗃️, 🚩 or 📝");
    assert.equal(await at("2026-09-18", 0), "Proof Rafe's cover for Household", "links in the text as their words, and none of the links that end it");
    assert.equal(await at("2026-09-18", 1), "Press check", "an event the calendar moved");
    assert.equal(await at("2026-09-18", 2), "Library closed");
    assert.equal(await at("2026-09-18", 3), "", "a task with no text yet has no name to show");
    assert.equal(await at("2026-09-18", 4), "Read the paper guide first", "a web link as its words, not its address");
});

test("a line under no task is named itself, and a line that's no list item has no name", async () => {
    const v = standIn({ notes: { ...NOTES, [RAFE]: "Prints with the library.\n\n## Notes\n\n- Met at the [[Household|house]] show\n\t- 9:00am - 10:00am\n" } });
    assert.equal(await nameOf(v, LOG, v.lineOf(LOG, "The printer wants")), "The printer wants the final files by the 22nd: PDF/X-4, with bleed, one file per side.");
    assert.equal(await nameOf(v, RAFE, 4), "Met at the house show");
    assert.equal(await nameOf(v, RAFE, 5), "9:00am - 10:00am");
    assert.deepEqual([await nameOf(v, RAFE, 0), await nameOf(v, RAFE, 2)], ["", ""]);
});

test("the name is drawn between the box and the list, outside the list Obsidian redraws, and not at all when there's none", async () => {
    const v = standIn({ notes: NOTES });
    let modal = null;
    // Obsidian's prompt, as SuggestModal builds it: the box, then the results, then (setInstructions) the keys
    const el = (cls, text = "") => ({ cls, text, children: [], value: "",
        createDiv(o) { const d = el(o.cls, o.text); this.children.push(d); return d; },
        // As the DOM's: takes `node` from where it is and puts it in front of this element
        before(node) { const p = modal.modalEl; p.children = p.children.filter((c) => c !== node); p.children.splice(p.children.indexOf(this), 0, node); } });
    v.globals.FuzzySuggestModal = class {
        constructor() {
            modal = this;
            this.modalEl = el("prompt");
            this.containerEl = { addClass: (c) => { this.containerClass = c; } };
            this.inputEl = this.modalEl.createDiv({ cls: "prompt-input-container" });
            this.resultContainerEl = this.modalEl.createDiv({ cls: "prompt-results" });
            this.scope = { register() {} };
            this.chooser = {};
        }
        setPlaceholder() {}
        setInstructions() { this.modalEl.createDiv({ cls: "prompt-instructions" }); }
        open() {}
        close() { assert.equal(stopped, ++closed, "the popup is let go before Obsidian closes it"); this.onClose(); }
    };
    let stopped = 0, closed = 0;
    const m = menuOf(v);
    m.anchor = () => () => { stopped++; };
    v.globals.window = { setTimeout: (fn) => fn() };
    const drawn = async (name) => {
        const picked = m.pick([], "", name, {});
        const got = modal.modalEl.children.map((c) => (c.text ? `${c.cls}: ${c.text}` : c.cls));
        modal.close();
        assert.equal(await picked, null);
        return got;
    };
    assert.deepEqual(await drawn("Write the category blurbs"), ["prompt-input-container", "plainday-menu-task: Write the category blurbs", "prompt-results", "prompt-instructions"]);
    assert.deepEqual(await drawn(""), ["prompt-input-container", "prompt-results", "prompt-instructions"]);
    assert.equal(modal.containerClass, "plainday-menu");
    assert.equal(stopped, 2);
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
    m.pick = async (stops, placeholder, name) => { shown = { stops, placeholder, name }; return { item: stops[0], split: true }; };
    m.open = async (stop, split, from) => { opened = { label: stop.label, split, from: from.path }; };
    m.run = async (action) => { ran = action.name; };
    await m.invoke();
    assert.deepEqual(v.notices, ["Nothing to open or run from this line"]);
    assert.equal(shown, null);

    v.open(day("2026-09-17"), 7);
    await m.invoke();
    assert.equal(shown.placeholder, "Open a link or edit task...");
    assert.equal(shown.name, "Renew car registration");
    assert.deepEqual(opened, { label: "📝 Renew car registration", split: true, from: day("2026-09-17") });
    assert.equal(ran, null);

    // A task with no links: only its actions, and the first one runs (before OBS-356, the notice)
    v.open(LOG, v.lineOf(LOG, "Send the final files"));
    await m.invoke();
    assert.deepEqual([...shown.stops].map((s) => s.label), ["⚡ Schedule", "⚡ Due date", "⚡ Add note", "⚡ Toggle non-billable", "⚡ Complete", "⚡ Cancel"]);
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
        "actions: ⚡ Add to project",
        "actions: ⚡ Toggle non-billable",
        "actions: ⚡ Complete",
        "actions: ⚡ Cancel",
        "days: ⏱️ Sat 9/19",
    ]);
});

test("each action's hotkey, as Settings → Hotkeys has it; Complete and Cancel have none", async () => {
    const { v, at } = await spread();
    withTimer(v);
    const keys = { "plainday:schedule": "⌘ S", "plainday:due-date": "⇧ ⌘ D", "plainday:add-project-link": "⌥ ⌘ P" };
    v.app.hotkeyManager = { printHotkeyForCommand: (id) => keys[id] ?? "" };
    assert.deepEqual(actions(v, day("2026-09-21"), at.d21), ["Schedule ⌘ S", "Due date ⇧ ⌘ D", "Add note", "Add to project ⌥ ⌘ P", "Toggle non-billable", "Complete", "Cancel"]);
});

test("test plan 5: an event gets Add note, Add to project and Toggle non-billable; a task nested under it every task action; a task in a log no Add to project", () => {
    const v = withTimer(standIn({ notes: NOTES }));
    assert.deepEqual(actions(v, day("2026-09-17"), 0), ["Add note", "Add to project", "Toggle non-billable"]);
    assert.deepEqual(actions(v, day("2026-09-17"), 1), ["Add note", "Add to project", "Toggle non-billable"], "a line under the event: the event's");
    assert.deepEqual(actions(v, day("2026-09-17"), 2), ["Schedule", "Due date", "Add note", "Add to project", "Toggle non-billable (applies to parent)", "Complete", "Cancel"]);
    assert.deepEqual(actions(v, LOG, v.lineOf(LOG, "Send the final files")), ["Schedule", "Due date", "Add note", "Toggle non-billable", "Complete", "Cancel"]);
    assert.deepEqual(actions(v, LOG, v.lineOf(LOG, "The printer wants")), [], "a plain bullet under no task");
    assert.deepEqual(actions(v, day("2026-09-17"), 6), ["Schedule", "Due date", "Add note", "Add to project", "Toggle non-billable (applies to parent)", "Complete", "Cancel"], "a plain bullet under a nested task: that task's");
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
    assert.deepEqual(actions(v, day("2026-09-18"), 0), ["Schedule", "Due date", "Add note", "Add to project", "Toggle non-billable", "Cancel"]);
    assert.deepEqual(actions(v, day("2026-09-18"), 1), ["Schedule", "Due date", "Add note", "Add to project", "Toggle non-billable", "Complete"]);
    assert.deepEqual(actions(v, day("2026-09-18"), 2), ["Add to project", "Toggle non-billable"], "moved: its log is linked from its line on the new day");
    assert.deepEqual(actions(v, day("2026-09-18"), 3), ["Add note", "Add to project", "Toggle non-billable"], "canceled in the calendar");
    assert.deepEqual(actions(v, day("2026-09-18"), 4), ["Schedule", "Due date", "Add note", "Add to project", "Toggle non-billable", "Complete", "Cancel"], "a day's [>] line: finishing it finishes the task there (OBS-353)");
});

test("no actions in a note outside Plainday's folders, or on a line in a code block", () => {
    const v = withTimer(standIn({ notes: { ...NOTES, [RAFE]: "- [ ] Call back\n", [day("2026-09-18")]: "```\n- [ ] Not a task\n```\n" } }));
    assert.deepEqual(actions(v, RAFE, 0), []);
    assert.deepEqual(actions(v, day("2026-09-18"), 1), []);
});

test("test plan 7: the timer in today's note, Start timer after Add to project, then Stop timer once it runs; none on another day", () => {
    const today = day("2026-09-16");
    const v = withTimer(standIn({ notes: { ...NOTES, [today]: "- [ ] Try the task menu's timer\n" } }));
    assert.deepEqual(actions(v, today, 0), ["Schedule", "Due date", "Add note", "Add to project", "Start timer", "Toggle non-billable", "Complete", "Cancel"]);
    const started = v.plainday.TimeReport.toggleText(v.notes()[today], 0, "2:00pm", 0, true).content;
    const w = withTimer(standIn({ notes: { ...NOTES, [today]: started } }));
    assert.match(started, /^- \[\/\] Try the task menu's timer\n\t- 2:00pm - ?\n/);
    assert.deepEqual(actions(w, today, 0), ["Schedule", "Due date", "Add note", "Add to project", "Stop timer", "Toggle non-billable", "Complete", "Cancel"]);
    assert.deepEqual(actions(w, today, 1), ["Schedule", "Due date", "Add note", "Add to project", "Stop timer", "Toggle non-billable", "Complete", "Cancel"], "on the entry, its task's");
    assert.ok(!actions(v, day("2026-09-17"), 2).some((a) => a.endsWith("timer")), "9/17 isn't today");
});

// The two actions on time, on line `at`: the timer's and Toggle non-billable's names, as the menu has them
const onTime = (v, path, at) => actions(v, path, at).filter((a) => /timer|non-billable/.test(a));

test("Toggle non-billable is listed where the command would change a line, and says when that's the line's parent (OBS-414)", () => {
    const own = ["Toggle non-billable"], parent = ["Toggle non-billable (applies to parent)"], path = day("2026-09-18");
    const cases = [
        ["- [<] 9:00am\tStandup ^e-abc123", own],
        ["\t- 9:20am", own],
        ["- [<] 1:00pm\tCall with Rafe Oakes", own],
        ["\t- 1:30pm: 🆓 quick check-in", own],
        ["\t- [ ] Confirm the print run", parent],
        ["- [ ] Homepage build", own],
        ["\t- 9:30am - 10:00am: crops", own],
        ["\t- 2:30 - 3:45pm", []],
        ["\t- A note", own],
        ["\t- [ ] Write the blurbs", parent],
        ["\t\t- 11:00am - 11:30am", own],
        ["\t\t- Imogen sent the tone guide", parent],
        ["\t\t- [ ] Draft the outerwear blurb", parent],
        ["", null],
        ["- A bullet under no task", []],
        ["\t- And one under it", []],
    ];
    const v = withTimer(standIn({ notes: { ...NOTES, [path]: cases.map(([l]) => l).join("\n") } }));
    cases.forEach(([line, want], at) => { if (want) assert.deepEqual(onTime(v, path, at), want, line); });
    // It's listed exactly where the command wouldn't refuse
    const ls = cases.map(([l]) => l);
    cases.forEach(([line, want], at) => { if (want) assert.equal(want.length > 0, v.plainday.ToggleNonBillable.toggled(ls, at).notice === undefined, line); });
});

test("a line the command leaves to you to mark by hand doesn't list it", () => {
    const path = day("2026-09-18"), text = "- [ ] Plan the shoot\n\t- 9:00am %% about %% - 9:30am: sizes\n";
    const v = withTimer(standIn({ notes: { ...NOTES, [path]: text } }));
    assert.equal(v.plainday.ToggleNonBillable.toggled(text.split("\n"), 1).notice, v.plainday.ToggleNonBillable.constructor.BY_HAND);
    assert.deepEqual(onTime(v, path, 1), []);
});

test("the timer says when it works on the line's parent, and starts and stops it there (OBS-414, test plan 4)", () => {
    const today = day("2026-09-16"), free = "Toggle non-billable", to = " (applies to parent)";
    const note = "- [ ] Homepage build\n\t- [ ] Write the blurbs\n\t\t- The tone guide\n\t\t- [ ] Draft the outerwear blurb\n\t\t- 9:00am - 9:30am\n- [<] 1:00pm\tCall\n\t- [ ] Confirm the print run\n";
    const v = withTimer(standIn({ notes: { ...NOTES, [today]: note } }));
    assert.deepEqual(onTime(v, today, 0), ["Start timer", free]);
    for (const at of [1, 2, 3, 6]) assert.deepEqual(onTime(v, today, at), [`Start timer${to}`, `${free}${to}`], `line ${at}`);
    assert.deepEqual(onTime(v, today, 4), [`Start timer${to}`, free], "a finished entry under a subtask: the entry is marked, the task timed");
    const started = v.plainday.TimeReport.toggleText(note, 1, "2:00pm", 0, true).content;
    const running = started.split("\n").findIndex((l) => l.includes("2:00pm"));
    assert.match(started.split("\n")[running], /^\t- 2:00pm - ?$/, "right under the task");
    const w = withTimer(standIn({ notes: { ...NOTES, [today]: started } }));
    assert.deepEqual(onTime(w, today, 0), ["Stop timer", free]);
    assert.deepEqual(onTime(w, today, w.lineOf(today, "Write the blurbs")), [`Stop timer${to}`, `${free}${to}`]);
    assert.deepEqual(onTime(w, today, running), ["Stop timer", free], "on the running entry");
    // A running entry moved under a subtask is the cursor's own line, so nothing is above it to name
    const under = "- [/] Homepage build\n\t- [ ] Write the blurbs\n\t\t- 2:00pm - \n";
    const x = withTimer(standIn({ notes: { ...NOTES, [today]: under } }));
    assert.deepEqual(onTime(x, today, 2), ["Stop timer", free]);
});

test("on an iPhone an action waits for iOS's search field to go, and elsewhere for a frame", async () => {
    const path = day("2026-09-17");
    for (const [platform, want] of [[{ isIosApp: true, isPhone: true }, [350]], [{ isIosApp: true, isPhone: false }, ["frame"]], [{ isIosApp: false, isPhone: true }, ["frame"]]]) {
        const v = standIn({ notes: NOTES, open: path }), waits = [];
        v.globals.Platform = platform;
        v.globals.window = { setTimeout: (fn, ms) => { waits.push(ms); fn(); }, requestAnimationFrame: (fn) => { waits.push("frame"); fn(); } };
        const m = menuOf(v), action = { name: "Complete", run: null, id: null, mark: "x", line: 0, text: "- [ ] A task", hotkey: "" };
        const set = [];
        await m.run(action, { getLine: () => "- [ ] A task", replaceRange: (c) => set.push(c) });
        assert.deepEqual([waits, set], [want, ["x"]]);
    }
});

test("picked from the menu, Toggle non-billable marks the entry or the parent, and again takes it off (OBS-414)", async () => {
    const path = day("2026-09-17");
    const pick = async (v, at) => {
        v.open(path, at);
        const m = menuOf(v), action = m.actions(v.file(path), lines(v, path), at).find((a) => a.name.startsWith("Toggle non-billable"));
        await m.run(action, v.app.workspace.getActiveViewOfType().editor);
    };
    const v = withTimer(standIn({ notes: NOTES, open: path })), at = v.lineOf(path, "Write the category blurbs"), was = v.notes()[path];
    await pick(v, at);
    assert.equal(v.notes()[path], was.replace("category pages [[", "category pages 🆓 [["));
    await pick(v, at);
    assert.equal(v.notes()[path], was);
    // The call's 🆓 is on its end time, so the end time's line is the only one that changes
    await pick(v, 0);
    assert.equal(v.notes()[path], was.replace("1:30pm: 🆓 quick", "1:30pm: quick"));
});

test("picking a command runs that command's own invoke, a frame after the menu closes, and nothing else", async () => {
    const v = withTimer(standIn({ notes: NOTES }));
    const m = menuOf(v);
    const calls = [];
    let frames = 0;
    v.globals.requestAnimationFrame = (fn) => { frames++; calls.push("frame"); fn(); return 0; };
    for (const name of ["Schedule", "DueDate", "AddTaskNote", "AddProjectLink", "ToggleTimeEntry", "ToggleNonBillable"]) v.plainday[name].invoke = async () => { calls.push(name); };
    const before = JSON.stringify(v.notes());
    for (const a of m.actions(v.file(day("2026-09-17")), lines(v, day("2026-09-17")), 2)) if (a.run) await m.run(a, null);
    assert.deepEqual(calls, ["frame", "Schedule", "frame", "DueDate", "frame", "AddTaskNote", "frame", "AddProjectLink", "frame", "ToggleNonBillable"]);
    assert.equal(frames, 5);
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

test("marks: a link in the text gets the link's, a day note's too (OBS-411)", async () => {
    const v = standIn({ notes: { ...NOTES, [day("2026-09-18")]: "- [ ] Nothing\n", [day("2026-09-20")]: "- [ ] Ask [[Rafe Oakes]] what [[2026-09-18]] said\n" } });
    assert.deepEqual(await menu(v, day("2026-09-20"), 0), ["🔗 Rafe Oakes (link)", "🔗 Fri 9/18 (link)"]);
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

// ---------------------------------------------------------------- the popup (OBS-411)

test("each kind has a mark of its own: done, canceled, worked and a day linked in the text", async () => {
    const v = standIn({ notes: { ...NOTES,
        [day("2026-09-17")]: "- [>] Return the library books [[2026-09-18#^c4ncel|9/18]] ^c4ncel\n- [ ] Ask about the [[2026-09-18]] notes\n",
        [day("2026-09-18")]: "- [-] Return the library books ^c4ncel\n" } });
    assert.deepEqual(await menu(v, day("2026-09-17"), 0), [`❌ Fri 9/18 (canceled) @${day("2026-09-18")}:0`]);
    assert.deepEqual(await menu(v, day("2026-09-18"), 0), [`⏱️ Thu 9/17 (worked) @${day("2026-09-17")}:0`]);
    assert.deepEqual(await menu(v, day("2026-09-17"), 1), ["🔗 Fri 9/18 (link)"]);
});

const PLACE = { width: 360, height: 400, least: 260 };
const ROOM = { left: 10, top: 10, right: 1190, bottom: 790 };
const placed = (line, size = {}, room = {}) => ({ ...menuOf(standIn({ notes: NOTES })).constructor.place(line, { ...PLACE, ...size }, { ...ROOM, ...room }) });

test("the popup opens below the line, past its last row, with its left edge at the cursor", () => {
    assert.deepEqual(placed({ x: 300, top: 100, bottom: 160 }), { x: 300, y: 164, height: 600, above: false, tight: false });
});

test("with too little room below it opens above the line, its bottom edge at the line", () => {
    assert.deepEqual(placed({ x: 300, top: 600, bottom: 630 }), { x: 300, y: 596, height: 586, above: true, tight: false });
});

test("where neither side holds it all, it takes the larger one, cut to the room there", () => {
    assert.deepEqual(placed({ x: 300, top: 340, bottom: 370 }, {}, { bottom: 700 }), { x: 300, y: 374, height: 326, above: false, tight: false });
    assert.deepEqual(placed({ x: 300, top: 370, bottom: 400 }, {}, { bottom: 700 }), { x: 300, y: 366, height: 356, above: true, tight: false });
});

test("its sides stay in the window", () => {
    assert.equal(placed({ x: 1100, top: 100, bottom: 130 }).x, 830);
    assert.equal(placed({ x: 2, top: 100, bottom: 130 }).x, 10);
    assert.equal(placed({ x: 200, top: 100, bottom: 130 }, { width: 370 }, { right: 380 }).x, 10, "one as wide as the window");
});

test("with room for only a few entries on both sides, as in a very short window, it says so and stays inside the room", () => {
    const p = placed({ x: 10, top: 200, bottom: 230 }, {}, { bottom: 430 });
    assert.deepEqual(p, { x: 10, y: 30, height: 400, above: false, tight: true });
    assert.equal(placed({ x: 10, top: 20, bottom: 50 }, {}, { bottom: 430 }).tight, false, "scrolled to the top, it fits below");
    // A short list needs no more than its own height
    assert.equal(placed({ x: 10, top: 200, bottom: 230 }, { height: 150 }, { bottom: 430 }).tight, false);
});

test("a line behind the keyboard puts nothing past the room", () => {
    const p = placed({ x: 10, top: 700, bottom: 730 }, {}, { bottom: 430 });
    assert.deepEqual([p.above, p.y, p.height], [true, 430, 420]);
});

test("on a phone it goes over the note, up from just above the keyboard, and follows it, never scrolling the note", () => {
    const v = standIn({ notes: NOTES }), css = { "--keyboard-height": "336px", "--safe-area-inset-top": "50px", "--safe-area-inset-bottom": "34px" };
    const win = { innerHeight: 844, getComputedStyle: () => ({ getPropertyValue: (n) => css[n] ?? "" }), addEventListener() {}, removeEventListener() {}, requestAnimationFrame: () => assert.fail("it waits for no scroll") };
    let moved = null, set = null, above = null;
    v.globals.MutationObserver = class { constructor(fn) { moved = fn; } observe() {} disconnect() {} };
    v.globals.Platform = { isPhone: true };
    const containerEl = { win, doc: { documentElement: {}, body: {} }, addClass: () => assert.fail("nothing hides it"), removeClass() {}, toggleClass: (_c, on) => { above = on; }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 844 }) };
    const modalEl = { hasClass: () => true, setCssProps: (p) => { set = { ...p }; } };
    // An editor that's only there: reading the line or scrolling to it would throw
    const stop = menuOf(v).anchor({ containerEl, modalEl, resultContainerEl: {} }, { dom: { isConnected: true } });
    // 844 less the keyboard (336), iOS's search field (72) and the margin (10), up to the status bar and the margin (60)
    assert.deepEqual([above, set], [true, { "--plainday-menu-x": "10px", "--plainday-menu-y": "418px", "--plainday-menu-h": "366px" }]);
    css["--keyboard-height"] = "0px";
    moved();
    assert.deepEqual([set["--plainday-menu-y"], set["--plainday-menu-h"]], ["116px", "668px"], "the keyboard down");
    stop();
});

test("an entry's mark and name are drawn apart, and a match keeps to the name", () => {
    const m = menuOf(standIn({ notes: NOTES }));
    const split = (label, matches = []) => JSON.parse(JSON.stringify(m.split(label, matches)));
    assert.deepEqual(split("↗ 2026-09-18 Printer call"), { mark: "↗", name: "2026-09-18 Printer call", matches: [] });
    assert.deepEqual(split("🗓️ Sat 9/19").mark, "🗓️");
    // "🚩 Wed 9/30 due": W is at 3. A match on the kind is left out, and one across the end is cut
    assert.deepEqual(split("🚩 Wed 9/30", [[3, 6], [12, 15]]).matches, [[0, 3]]);
    assert.deepEqual(split("🚩 Wed 9/30", [[0, 4], [9, 13]]).matches, [[0, 1], [6, 8]]);
});

test("an entry is drawn as its mark, its name and an action's hotkey, with no kind word, and typing the kind still finds it", async () => {
    const v = standIn({ notes: NOTES });
    let modal = null;
    const el = (cls, text = "") => ({ cls, text, children: [], value: "", addClass() {}, before() {},
        createDiv(o) { const d = el(o.cls, o.text); this.children.push(d); return d; }, createEl(_t, o) { return this.createDiv(o); } });
    v.globals.FuzzySuggestModal = class {
        constructor() { modal = this; this.modalEl = el("prompt"); this.containerEl = el(""); this.inputEl = el(""); this.resultContainerEl = el(""); this.scope = { register() {} }; this.chooser = {}; }
        setPlaceholder() {} setInstructions() {} open() {}
    };
    v.globals.window = { setTimeout: (fn) => fn() };
    v.globals.renderResults = (to, text, match) => { to.text = text; to.matches = JSON.stringify(match.matches); };
    const m = menuOf(v);
    m.anchor = () => () => {};
    const due = { label: "🚩 Wed 9/30", kind: "due", file: null, line: null, link: null, day: "2026-09-30" };
    const act = { label: "⚡ Schedule", kind: "", file: null, line: null, link: null, day: null, action: { hotkey: "⌘ S" } };
    const picked = m.pick([due, act], "", "", {});
    const draw = (item, matches) => { const row = el("row"); modal.renderSuggestion({ item, match: { score: 0, matches } }, row); return row.children.map((c) => `${c.cls}: ${c.text || c.children[0].text}`); };
    assert.deepEqual(draw(due, [[12, 15]]), ["suggestion-icon plainday-menu-mark: 🚩", "suggestion-content: Wed 9/30"]);
    assert.deepEqual(draw(act, []), ["suggestion-icon plainday-menu-mark: ⚡", "suggestion-content: Schedule", "suggestion-aux: ⌘ S"]);
    assert.equal(modal.getItemText(due), "🚩 Wed 9/30 due");
    modal.onClose();
    await picked;
});
