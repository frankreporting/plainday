// Undo (OBS-390) with CodeMirror's own history: one ⌘Z in the note a command ran from takes back every one of its
// steps there and what it wrote in other notes, and ⇧⌘Z writes it all again. The editor is a real EditorState with
// Obsidian's history, and Undo's real editor extension; the notes elsewhere are a stand-in vault. What a record holds,
// with the real Schedule and CheckOff, is Config/Scripts/tests/undo.test.mjs's.
//
// Run from the repository root, after `npm ci`: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history, historyField, invertedEffects, isolateHistory, redo, undo } from "@codemirror/commands";
import { loadClass } from "../classShape.mjs";

const ORIGIN = "obsidian-pm";
const HOME = "Reference/Planner/days/2026-09-17.md", OTHER = "Projects/Kestrel/Draft wireframes.md";

// Where a note's properties end, right after their closing `---` (-1 for a note with none)
const propertiesEnd = (doc) => {
    const m = /^---\n(?:[\s\S]*?\n)?---/.exec(doc);
    return m ? m[0].length : -1;
};
// Obsidian's Properties editor (1.16, seen in the app): an edit with a user event that makes a note's properties
// shorter, and leaves a cursor at or above where they ended, is dropped whole, its effects too. A cursor at the start
// of the note's text, where Obsidian puts it when it opens a note, counts. A write from outside the editor (set)
// reaches it, and ⌘Z and ⇧⌘Z skip filters (OBS-395).
const propertiesFilter = EditorState.transactionFilter.of((tr) => {
    const ev = tr.annotation(Transaction.userEvent);
    if (!tr.docChanged || ev === undefined || ev === "set") return tr;
    const was = propertiesEnd(tr.startState.doc.toString());
    if (was === -1 || propertiesEnd(tr.newDoc.toString()) >= was) return tr;
    return tr.newSelection.ranges.some((r) => r.from <= was) ? [] : tr;
});

// A stand-in vault, Plainday and Obsidian's editor around a real EditorState per open note
// With `lag`, Obsidian hands a write on disk to the note's editor a moment later, as it does after reading it again
function setUp(notes = {}, { active = HOME, lag = false } = {}) {
    const vault = new Map(Object.entries({ [HOME]: "- [ ] Draft the wireframes ^w2h5nf\n- [ ] Call the printer\n", [OTHER]: "# Draft wireframes\n\n- [>] Draft the wireframes [[2026-09-17#^w2h5nf|9/17]] ^w2h5nf\n", ...notes }));
    const files = new Map();
    const fileOf = (p) => (vault.has(p) ? (files.get(p) ?? files.set(p, { path: p, basename: p.split("/").pop().replace(/\.md$/, "") }).get(p)) : null);
    const notices = [], trashed = [];
    // The note an editor shows, read by Undo as Obsidian's editorInfoField gives it
    let opening = null;
    const editorInfoField = StateField.define({ create: () => ({ file: opening }), update: (v) => v });
    const views = new Map();
    // A write on disk handed to the note's editor, as Obsidian does: the span that changed, as an edit from outside (set)
    const setIn = (view, before, after) => {
        if (lag) return void setTimeout(() => setNow(view, before, after), 0);
        setNow(view, before, after);
    };
    const setNow = (view, before, after) => {
        let a = 0;
        while (before[a] === after[a]) a++;
        let e = 0;
        while (e < before.length - a && e < after.length - a && before[before.length - 1 - e] === after[after.length - 1 - e]) e++;
        view.editor.cm.dispatch({ changes: { from: a, to: before.length - e, insert: after.slice(a, after.length - e) }, userEvent: "set" });
    };
    const app = {
        workspace: {
            editorExtensions: [],
            updateOptions() {},
            getActiveViewOfType: () => views.get(active) ?? null,
            getLeavesOfType: () => [...views.values()].map((view) => ({ view })),
        },
        vault: {
            getFileByPath: fileOf,
            getFolderByPath: () => null,
            getAbstractFileByPath: fileOf,
            // A write to a note open in an editor reaches it as an edit from outside (set), as Obsidian hands it over
            process: async (f, fn) => {
                const before = vault.get(f.path), t = fn(before);
                vault.set(f.path, t);
                const view = views.get(f.path);
                if (view && t !== before) setIn(view, before, t);
                return t;
            },
            create: async (p, t) => { vault.set(p, t); return fileOf(p); },
            read: async (f) => vault.get(f.path),
        },
        fileManager: {
            trashFile: async (f) => { vault.delete(f.path); trashed.push(f.path); },
            // Obsidian's move: the note's text goes to its new path, and its editor shows it there (OBS-391)
            renameFile: async (f, to) => {
                if (vault.has(to)) throw new Error("Destination file already exists!");
                const from = f.path;
                vault.set(to, vault.get(from));
                vault.delete(from);
                files.delete(from);
                Object.assign(f, { path: to, basename: to.split("/").pop().replace(/\.md$/, "") });
                files.set(to, f);
                if (views.has(from)) { views.set(to, views.get(from)); views.delete(from); }
                if (active === from) active = to;
            },
            // Obsidian's processFrontMatter: each property `fn` set written as a line of the note's properties on disk,
            // and handed to the note's editor, when it's open, as an edit from outside it (set)
            processFrontMatter: async (f, fn) => {
                const props = {};
                fn(props);
                const before = vault.get(f.path), lines = before.split("\n");
                for (const [k, v] of Object.entries(props)) {
                    const at = lines.findIndex((l) => l.startsWith(`${k}:`));
                    if (at !== -1) lines[at] = `${k}: "${v}"`;
                }
                const after = lines.join("\n");
                vault.set(f.path, after);
                const view = views.get(f.path);
                if (view && after !== before) setIn(view, before, after);
            },
        },
    };
    let slot = null;
    const plainday = {
        plugin: { registerEditorExtension: (e) => { slot = e; } },
        TaskIds: { readNow: async (f) => views.get(f.path)?.editor.getValue() ?? vault.get(f.path), touched() {} },
        // A tick CheckOff follows: here, any edit of yours that changes a box
        CheckOff: { ticks: (tr) => !tr.annotation(Transaction.userEvent)?.startsWith(ORIGIN) && /\[[x ]\]/.test(tr.newDoc.toString()) && tr.startState.doc.toString().replace(/\[x\]/g, "[ ]") === tr.newDoc.toString().replace(/\[x\]/g, "[ ]") },
    };
    const context = vm.createContext({
        EditorView, EditorState, StateEffect, Transaction, invertedEffects, isolateHistory, undo, redo, editorInfoField,
        MarkdownView: class {}, Notice: class { constructor(m) { notices.push(m); } }, app, plainday, console, setTimeout, clearTimeout,
    });
    const Undo = loadClass("undo.js", context);
    const U = new Undo();
    plainday.Undo = U;
    // Each transaction a test's editors made, and what Undo said each one was (stepOf, as CheckOff asks)
    const seen = [];
    // A note open in editing view: its EditorState with Obsidian's history and Plainday's extensions, dispatching
    // as an EditorView does and running the update listeners after each edit. With `properties`, its Properties
    // editor's filter, and its cursor at the start of its text, where Obsidian opens a note ("under"), in its
    // properties ("in") or at the end of its text ("text") (OBS-395)
    const open = (path, { pane = false, properties = null } = {}) => {
        opening = fileOf(path);
        // The note it shows, wherever it moves
        const file = opening;
        const spy = EditorView.updateListener.of((u) => { for (const tr of u.transactions) seen.push({ tr, step: U.stepOf(tr) }); });
        const extensions = [history(), editorInfoField, slot, spy, properties ? propertiesFilter : []];
        const doc = vault.get(path);
        const at = { in: 0, under: propertiesEnd(doc) + 1, text: doc.length };
        let state = EditorState.create({ doc, extensions, selection: properties ? { anchor: at[properties] } : undefined });
        const cm = {
            get state() { return state; },
            dispatch(spec) {
                const tr = spec instanceof Transaction ? spec : state.update(spec);
                state = tr.state;
                if (tr.docChanged) vault.set(file.path, state.doc.toString());
                for (const l of state.facet(EditorView.updateListener)) l({ transactions: [tr], view: cm, state });
            },
            // A tab switched away and back, or the note closed and opened: the history kept as JSON, as Obsidian
            // keeps it, which drops effects
            reload() {
                opening = file;
                state = EditorState.fromJSON(state.toJSON({ history: historyField }), { extensions }, { history: historyField });
            },
        };
        const editor = {
            cm,
            getValue: () => cm.state.doc.toString(),
            replaceRange: (text, from, to) => cm.dispatch({ changes: { from, to, insert: text }, userEvent: ORIGIN }),
        };
        const view = { file: opening, editor, getMode: () => "source" };
        // A second pane on a note is its own editor, which Obsidian finds after the first
        if (!pane) views.set(path, view);
        return cm;
    };
    // Undo's queue and the chain's ⌘Zs, done
    const settle = async () => {
        for (let round = 0; round < 20; round++) {
            for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
            const q = context.window.pmUndo?.queue;
            await q;
            if (context.window.pmUndo?.queue === q && !context.window.pmUndo?.busy) return;
        }
    };
    // A write in another note as Schedule.rewrite makes one: through its editor when it's open, changing only the
    // span that differs, with the system's tag; else through the vault
    const write = async (path, fn) => {
        const view = views.get(path);
        const before = view ? view.editor.getValue() : vault.get(path), after = fn(before);
        if (after === before) return;
        U.wrote(fileOf(path), before, after);
        if (!view) return void vault.set(path, after);
        let s = 0, e = 0;
        while (s < before.length && s < after.length && before[s] === after[s]) s++;
        while (e < before.length - s && e < after.length - s && before[before.length - 1 - e] === after[after.length - 1 - e]) e++;
        view.editor.cm.dispatch({ changes: { from: s, to: before.length - e, insert: after.slice(s, after.length - e) }, userEvent: ORIGIN });
    };
    // A note closed: its editor gone, so a write reaches it through the vault
    const close = (path) => views.delete(path);
    // Your own typing at the end of the note
    const type = (cm, text) => cm.dispatch({ changes: { from: cm.state.doc.length, insert: text }, userEvent: "input.type" });
    // The cursor moved, as a click does
    const cursor = (cm, at) => cm.dispatch({ selection: { anchor: at }, userEvent: "select.pointer" });
    return { U, app, vault, notices, trashed, seen, open, close, settle, write, type, cursor, fileOf, kept: () => context.window.pmUndo, edit: (cm, from, to, insert) => cm.dispatch({ changes: { from, to, insert }, userEvent: ORIGIN }) };
}

// A command that changes two lines of the note it ran from, in two writes, and a line in another note
const schedule = async (s, cm) => {
    await s.U.command("Schedule", async () => {
        s.U.answered();
        s.edit(cm, 3, 4, ">");
        await s.write(OTHER, (t) => t.replace("[>] Draft the wireframes [[2026-09-17#^w2h5nf|9/17]]", "[ ] Draft the wireframes"));
        const at = cm.state.doc.toString().indexOf("Call the printer");
        s.edit(cm, at, at, "Today: ");
    });
};

test("one ⌘Z takes back every step in the note and the write in another; ⇧⌘Z writes them all again; typing after comes off first", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    await schedule(s, cm);
    const after = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    assert.notEqual(after.home, before.home);
    s.type(cm, "typed after");
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), after.home, "the first ⌘Z takes back the typing");
    assert.equal(s.vault.get(OTHER), after.other);
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home, "one ⌘Z, both steps");
    assert.equal(s.vault.get(OTHER), before.other, "and the other note");
    redo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), after.home, "one ⇧⌘Z, both steps again");
    assert.equal(s.vault.get(OTHER), after.other);
    redo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), `${after.home}typed after`);
    assert.deepEqual(s.notices, []);
});

test("each ⌘Z and ⇧⌘Z of a step is one CheckOff leaves alone; your own edits aren't", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    await schedule(s, cm);
    s.type(cm, "x");
    s.seen.length = 0;
    undo(cm);
    await s.settle();
    undo(cm);
    await s.settle();
    const undos = s.seen.filter((x) => /^undo/.test(x.tr.annotation(Transaction.userEvent)));
    assert.deepEqual(undos.map((x) => !!x.step), [false, true, true], "the typing, then the two steps");
});

test("after the tab switched away and back, CheckOff still sees each ⌘Z and ⇧⌘Z of a step as one, though Undo's listener reads it first", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    await schedule(s, cm);
    cm.reload();
    s.seen.length = 0;
    undo(cm);
    await s.settle();
    redo(cm);
    await s.settle();
    const undos = s.seen.filter((x) => /^(undo|redo)/.test(x.tr.annotation(Transaction.userEvent)));
    assert.deepEqual(undos.map((x) => !!x.step), [true, true, true, true], "two steps back, two again");
});

test("after the tab switched away and back, the history kept as JSON: ⌘Z still finds the steps by their changes", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    await schedule(s, cm);
    const after = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    cm.reload();
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other);
    redo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), after.home);
    assert.equal(s.vault.get(OTHER), after.other);
});

test("after Plainday reloads, the steps already in the history still match", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    await schedule(s, cm);
    s.U.deconstructor();
    await s.U.invoke();
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other);
});

test("an edit Obsidian makes twice gets one step, and stays an event of its own", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    await s.U.command("Schedule", async () => {
        s.U.answered();
        const step = s.kept().step;
        const spec = { changes: { from: 3, to: 4, insert: ">" }, userEvent: ORIGIN };
        const first = cm.state.update(spec);
        const again = cm.state.update({ ...spec, effects: first.effects });
        assert.equal(again.effects.filter((e) => e.is(step)).length, 1);
        assert.equal(again.annotation(isolateHistory), "full", "still an event of its own");
        cm.dispatch(again);
        assert.equal(s.kept().current.steps.size, 1);
    });
    assert.equal(s.kept().records.length, 0, "one step and nothing elsewhere: a plain ⌘Z does it, so no record is kept");
});

test("a command that wrote only in other notes gets a step with no changes, so ⌘Z in the note it ran from reaches it", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = s.vault.get(OTHER);
    const home = cm.state.doc.toString();
    await s.U.command("DueDate", async () => {
        s.U.answered();
        await s.write(OTHER, (t) => t.replace("^w2h5nf", "[[2026-09-25|🚩 9/25]] ^w2h5nf"));
    });
    undo(cm);
    await s.settle();
    assert.equal(s.vault.get(OTHER), before);
    assert.equal(cm.state.doc.toString(), home);
});

test("a command that wrote only in other notes, the tab switched away and back: ⌘Z there takes it back and ⇧⌘Z writes it again, each time (OBS-394)", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = s.vault.get(OTHER), home = cm.state.doc.toString();
    await s.U.command("DueDate", async () => {
        s.U.answered();
        await s.write(OTHER, (t) => t.replace("9/17]] ^w2h5nf", "9/17]] [[2026-09-25|🚩 9/25]] ^w2h5nf"));
    });
    const after = s.vault.get(OTHER);
    // The trip before the first ⌘Z only, then before each press: a ⇧⌘Z whose history kept it as JSON too
    for (const [trip, press, want] of [[true, undo, before], [false, redo, after], [true, undo, before], [true, redo, after], [true, undo, before]]) {
        if (trip) cm.reload();
        press(cm);
        await s.settle();
        assert.equal(s.vault.get(OTHER), want);
        assert.equal(cm.state.doc.toString(), home, "nothing in the note itself");
    }
    assert.deepEqual(s.notices, []);
});

test("a tick: ⌘Z takes back the tick and what CheckOff wrote for it in the task's other note", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    // Your click on the box: the tick's record is made with its first step
    cm.dispatch({ changes: { from: 3, to: 4, insert: "x" } });
    const rec = s.kept().records.at(-1);
    assert.equal(rec.name, "the tick");
    // What CheckOff then writes, within the record, which closes after it
    await s.U.within(rec, () => s.write(OTHER, (t) => t.replace("[>]", "[x]")));
    await s.U.close(rec);
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other);
});

test("a ⌘Z the chain sends that reaches your own edit between two steps puts it back and stops; the next ⌘Zs go on", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    await s.U.command("Schedule", async () => {
        s.U.answered();
        s.edit(cm, 3, 4, ">");
        await s.write(OTHER, (t) => t.replace("[>]", "[ ]"));
        s.type(cm, "typed between");
        s.edit(cm, 0, 0, "Top\n");
    });
    undo(cm);
    await s.settle();
    assert.match(cm.state.doc.toString(), /typed between$/, "your edit stays");
    assert.doesNotMatch(cm.state.doc.toString(), /^Top/, "the last step went");
    assert.notEqual(s.vault.get(OTHER), before.other, "the other note waits for the first step");
    undo(cm);
    await s.settle();
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other);
});

test("⌘Z of a command whose write in another note was changed there since leaves that note, and says so", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    await schedule(s, cm);
    s.vault.set(OTHER, s.vault.get(OTHER).replace("- [ ] Draft the wireframes", "- [ ] Draft the wireframes for the homepage"));
    const changed = s.vault.get(OTHER);
    undo(cm);
    await s.settle();
    assert.equal(s.vault.get(OTHER), changed);
    assert.deepEqual(s.notices, ["Undo left Draft wireframes as it is: changed after Schedule"]);
});

// The command's notes as they are: the one it ran from, and the other one, through its editor when it's open
const both = (s, cm, other) => ({ home: cm.state.doc.toString(), other: other ? other.state.doc.toString() : s.vault.get(OTHER) });

test("the other note open in a tab: after ⌘Z in the note it ran from, ⌘Z there writes it all again, the next takes it all back, and so does ⌘Z back home (OBS-393)", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const after = both(s, cm, other);
    assert.notEqual(after.other, before.other, "the command wrote it through its editor");
    undo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before, "⌘Z in the note it ran from: all of it");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after, "⌘Z there: all of it again, as ⇧⌘Z does");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before, "the next ⌘Z there: all of it back");
    undo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after, "⌘Z back in the note it ran from: all of it again");
    assert.deepEqual(s.notices, []);
});

test("⌘Z in the other note right after the command takes it all back, ⇧⌘Z there writes it all again, and ⌘Z takes it back again", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const after = both(s, cm, other);
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before);
    redo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after);
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before);
    // And the note it ran from follows: its ⌘Z now writes it all again
    undo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after);
    assert.deepEqual(s.notices, []);
});

test("typing in the other note since the command comes off first; the next ⌘Z there takes the command back everywhere", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const after = both(s, cm, other);
    s.type(other, "\nA note typed since");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after, "only the typing");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before, "then the command, in every note");
});

test("after the other note's tab switched away and back, its history kept as JSON: ⌘Z and ⇧⌘Z there still act on the whole command", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const after = both(s, cm, other);
    other.reload();
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before);
    redo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after);
    // The note it ran from, switched too, after a flip from the other note: ⌘Z there finds Undo's write by its changes
    undo(other);
    await s.settle();
    cm.reload();
    undo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after);
});

test("two records that both wrote the other note: each ⌘Z there takes back one of them, the later first, each whole", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const middle = both(s, cm, other);
    await s.U.command("DueDate", async () => {
        s.U.answered();
        const at = cm.state.doc.toString().indexOf(" ^w2h5nf");
        s.edit(cm, at, at, " [[2026-09-25|🚩 9/25]]");
        await s.write(OTHER, (t) => t.replace(" ^w2h5nf", " [[2026-09-25|🚩 9/25]] ^w2h5nf"));
    });
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), middle, "the later record, in both notes");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before, "then the earlier one");
    assert.deepEqual(s.notices, []);
});

test("a tick: ⌘Z in the task's other note takes back the tick and what CheckOff wrote there, and CheckOff stays out of each ⌘Z and ⇧⌘Z", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    cm.dispatch({ changes: { from: 3, to: 4, insert: "x" } });
    const rec = s.kept().records.at(-1);
    await s.U.within(rec, () => s.write(OTHER, (t) => t.replace("[>]", "[x]")));
    await s.U.close(rec);
    const after = both(s, cm, other);
    s.seen.length = 0;
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before);
    redo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after);
    const undos = s.seen.filter((x) => /^(undo|redo)/.test(x.tr.annotation(Transaction.userEvent)));
    assert.deepEqual(undos.map((x) => !!x.step), [true, true], "each a step CheckOff leaves to Undo");
    const own = s.seen.filter((x) => x.tr.annotation(Transaction.userEvent) === "obsidian-pm.undo");
    assert.equal(own.length, 2, "Undo's writes in the note ticked in, tagged its own, which CheckOff never follows");
    assert.ok(own.every((x) => x.step), "and each a step, so a ⌘Z of it is one too");
});

test("a command that wrote nothing in the note it ran from: after ⌘Z in the other note, ⌘Z in the note it ran from writes it all again", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await s.U.command("DueDate", async () => {
        s.U.answered();
        await s.write(OTHER, (t) => t.replace(" ^w2h5nf", " [[2026-09-25|🚩 9/25]] ^w2h5nf"));
    });
    const after = both(s, cm, other);
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before);
    undo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after, "a step with no changes was there to reach");
});

test("the note it ran from closed: ⌘Z in the other note puts it back through the vault", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    s.close(HOME);
    undo(other);
    await s.settle();
    assert.equal(s.vault.get(HOME), before.home);
    assert.equal(other.state.doc.toString(), before.other);
});

test("a note the last ⌘Z left as it was catches up by its own ⌘Z alone, and the next ⇧⌘Z writes it again", async () => {
    const s = setUp();
    await s.U.invoke();
    const other = s.open(OTHER);
    const cm = s.open(HOME);
    const before = both(s, cm, other);
    await schedule(s, cm);
    const after = both(s, cm, other);
    // Typed into the line the command wrote there
    const at = other.state.doc.toString().indexOf("Draft the wireframes") + "Draft the wireframes".length;
    other.dispatch({ changes: { from: at, insert: " today" }, userEvent: "input.type" });
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.deepEqual(s.notices, ["Undo left Draft wireframes as it is: changed after Schedule"]);
    undo(other);
    await s.settle();
    assert.equal(other.state.doc.toString(), after.other, "the typing");
    undo(other);
    await s.settle();
    assert.deepEqual(both(s, cm, other), before, "the command's write there, and nothing else changes");
    redo(cm);
    await s.settle();
    assert.deepEqual(both(s, cm, other), after, "⇧⌘Z writes it again there too");
});

test("two records whose steps alternate in one note: each ⌘Z goes back a step, never runs on, and both records come back whole", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME);
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    // Two ticks' follow-up jobs writing in the same note, a moment apart: X.0, Y.0, X.1, Y.1
    const x = s.U.open("the tick", HOME, "recording"), y = s.U.open("the tick", HOME, "recording");
    const at = (text) => cm.state.doc.toString().indexOf(text);
    await s.U.within(x, async () => { s.edit(cm, 3, 4, "x"); await s.write(OTHER, (t) => t.replace("[>]", "[x]")); });
    await s.U.within(y, async () => { s.edit(cm, at("Call the printer") - 3, at("Call the printer") - 2, "x"); });
    await s.U.within(x, async () => { s.edit(cm, 0, 0, "A\n"); });
    await s.U.within(y, async () => { s.edit(cm, 0, 0, "B\n"); });
    await s.U.close(x);
    await s.U.close(y);
    let dispatched = 0;
    const dispatch = cm.dispatch;
    cm.dispatch = (spec) => { if (++dispatched > 100) throw new Error("runs on"); dispatch(spec); };
    for (let press = 0; press < 4; press++) {
        undo(cm);
        await s.settle();
    }
    assert.ok(dispatched < 20, `${dispatched} edits for four presses`);
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other, "X's write in the other note goes back at X's first step");
});

test("the note open in two panes: the second pane's copy of each step, tagged set, is no step, and ⌘Z in the first takes it all back", async () => {
    const s = setUp();
    await s.U.invoke();
    const cm = s.open(HOME), second = s.open(HOME, { pane: true });
    // Each edit in the first pane reaches the second as "set", as Obsidian sends it: the span that differs
    const dispatch = cm.dispatch;
    cm.dispatch = (spec) => {
        const was = cm.state.doc.toString();
        dispatch(spec);
        const now = cm.state.doc.toString();
        if (now === was) return;
        let s = 0, e = 0;
        while (s < was.length && s < now.length && was[s] === now[s]) s++;
        while (e < was.length - s && e < now.length - s && was[was.length - 1 - e] === now[now.length - 1 - e]) e++;
        second.dispatch({ changes: { from: s, to: was.length - e, insert: now.slice(s, now.length - e) }, userEvent: "set" });
    };
    const before = { home: cm.state.doc.toString(), other: s.vault.get(OTHER) };
    await schedule(s, cm);
    assert.equal(s.kept().records.at(-1).steps.size, 2, "the first pane's two writes, and nothing from the second");
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), before.home);
    assert.equal(s.vault.get(OTHER), before.other);
});

// ------------------------------------------------------------------ notes moved (OBS-391)

const MOVED = "Projects/Pinecrest/Draft wireframes.md";
const NOTE = (parent) => `---\nparent: "[[${parent}]]"\n---\n# Draft wireframes\n\n- [ ] Draft the wireframes ^w2h5nf\n`;
// Move to project, run from the note it moves, as TaskChange writes it: the note moved, its `parent` set by the folder
// watcher's own write, and the task's line in a day given the new project
const moveToProject = async (s) => {
    await s.U.command("MoveToProject", async () => {
        const file = s.fileOf(OTHER);
        await s.U.rename(file, MOVED);
        await s.U.frontMatter(file, (f) => { f.parent = "[[Pinecrest]]"; });
        await s.write(HOME, (t) => t.replace("Draft the wireframes ^w2h5nf", "Draft the wireframes [[Pinecrest|⭕]] ^w2h5nf"));
    });
};

test("a note the command moved: its parent, set from outside its editor, stays out of its history; one ⌘Z there moves it back with its parent and the day's line, ⇧⌘Z moves it all again", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const cm = s.open(OTHER);
    const before = s.vault.get(HOME);
    s.type(cm, "- typed before\n");
    await moveToProject(s);
    const after = { note: cm.state.doc.toString(), day: s.vault.get(HOME) };
    assert.match(after.note, /parent: "\[\[Pinecrest\]\]"/);
    assert.equal(s.vault.get(OTHER), undefined);
    undo(cm);
    await s.settle();
    assert.equal(s.vault.get(MOVED), undefined, "moved back");
    assert.equal(s.vault.get(OTHER), `${NOTE("Kestrel")}- typed before\n`, "with its parent back, and what you typed before");
    assert.equal(cm.state.doc.toString(), s.vault.get(OTHER));
    assert.equal(s.vault.get(HOME), before, "and the day's line");
    redo(cm);
    await s.settle();
    assert.equal(s.vault.get(OTHER), undefined);
    assert.equal(s.vault.get(MOVED), after.note, "moved again, with its parent");
    assert.equal(s.vault.get(HOME), after.day);
    undo(cm);
    await s.settle();
    assert.equal(s.vault.get(OTHER), `${NOTE("Kestrel")}- typed before\n`, "and back again");
    undo(cm);
    await s.settle();
    assert.equal(cm.state.doc.toString(), NOTE("Kestrel"), "the next ⌘Z goes on to what you typed before the command");
    assert.deepEqual(s.notices, []);
});

test("a note the command moved, its tab switched away and back: ⌘Z there moves it all back, ⇧⌘Z moves it all again, each time (OBS-394)", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const cm = s.open(OTHER);
    const before = s.vault.get(HOME);
    await moveToProject(s);
    const after = { note: cm.state.doc.toString(), day: s.vault.get(HOME) };
    const back = { path: OTHER, note: NOTE("Kestrel"), day: before }, again = { path: MOVED, note: after.note, day: after.day };
    // The trip before each ⌘Z: the ⇧⌘Z right after it carries the step the ⌘Z put back
    for (const [trip, press, want] of [[true, undo, back], [false, redo, again], [true, undo, back], [false, redo, again]]) {
        if (trip) cm.reload();
        press(cm);
        await s.settle();
        assert.equal(s.vault.get(want.path), want.note, "moved, with its parent");
        assert.equal(s.vault.get(want.path === OTHER ? MOVED : OTHER), undefined);
        assert.equal(s.vault.get(HOME), want.day, "and the day's line");
    }
    assert.deepEqual(s.notices, []);
});

test("a ⌘Z in the day the move wrote takes it all back too, the moved note's parent with it (OBS-393, OBS-391)", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const note = s.open(OTHER), day = s.open(HOME);
    const before = day.state.doc.toString();
    await moveToProject(s);
    undo(day);
    await s.settle();
    assert.equal(day.state.doc.toString(), before);
    assert.equal(s.vault.get(OTHER), NOTE("Kestrel"), "moved back, its parent with it");
    assert.equal(note.state.doc.toString(), NOTE("Kestrel"));
    undo(note);
    await s.settle();
    assert.equal(s.vault.get(MOVED), note.state.doc.toString(), "⌘Z in the note then moves it all again");
    assert.match(s.vault.get(MOVED), /Pinecrest/);
    assert.match(day.state.doc.toString(), /\[\[Pinecrest\|⭕\]\]/);
    undo(day);
    await s.settle();
    assert.equal(day.state.doc.toString(), before, "and ⌘Z in the day takes it all back again");
    assert.equal(s.vault.get(OTHER), NOTE("Kestrel"));
    assert.deepEqual(s.notices, []);
});

test("a moved note's old place taken: ⌘Z in it or in the day changes nothing anywhere, and says why", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const note = s.open(OTHER), day = s.open(HOME);
    await moveToProject(s);
    const after = { note: note.state.doc.toString(), day: day.state.doc.toString() };
    s.vault.set(OTHER, "A new note where it was\n");
    undo(note);
    await s.settle();
    assert.equal(s.vault.get(MOVED), after.note, "still moved, its parent as it is");
    assert.equal(day.state.doc.toString(), after.day);
    undo(day);
    await s.settle();
    assert.equal(day.state.doc.toString(), after.day, "the day's own ⌘Z is put back too");
    assert.equal(s.vault.get(MOVED), after.note);
    assert.deepEqual(s.notices, ["Undo left Move to project as it is: Projects/Kestrel already has a note named Draft wireframes"]);
    // Once the place is free again, ⌘Z works
    s.vault.delete(OTHER);
    undo(day);
    await s.settle();
    assert.equal(s.vault.get(OTHER), NOTE("Kestrel"));
});

test("a ⇧⌘Z pressed while the ⌘Z is still moving the note back waits for it, and moves it all again", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const cm = s.open(OTHER);
    await moveToProject(s);
    const after = { note: cm.state.doc.toString(), day: s.vault.get(HOME) };
    // A move that takes a while, as Obsidian's does while it updates links
    const rename = s.app.fileManager.renameFile;
    s.app.fileManager.renameFile = async (f, to) => { await new Promise((r) => setTimeout(r, 20)); return rename(f, to); };
    undo(cm);
    await new Promise((r) => setTimeout(r, 5));
    assert.ok(s.vault.get(MOVED), "still moving back");
    redo(cm);
    await s.settle();
    await new Promise((r) => setTimeout(r, 60));
    await s.settle();
    assert.equal(s.vault.get(OTHER), undefined);
    assert.equal(s.vault.get(MOVED), after.note, "moved again, with its parent");
    assert.equal(s.vault.get(HOME), after.day);
    assert.deepEqual(s.notices, []);
});

test("New event log run from a note it doesn't write: that note gets its step before the log takes its tab, so ⌘Z back there takes the log back", async () => {
    const LOG = "Inbox/2026-09-17 Kestrel standup.md";
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const cm = s.open(OTHER);
    const day = s.vault.get(HOME);
    await s.U.command("NewEventLog", async () => {
        await s.write(HOME, (t) => `${t}- [<] Kestrel standup [[2026-09-17 Kestrel standup|📝]]\n`);
        s.vault.set(LOG, "---\ntags: [log]\n---\n");
        s.U.made(s.fileOf(LOG));
        s.U.leaving();
        // EventLog.open: the log takes the tab
        s.close(OTHER);
    });
    assert.equal(s.kept().records.length, 1, "kept");
    // Back in the note it ran from
    undo(cm);
    await s.settle();
    assert.equal(s.vault.get(HOME), day);
    assert.equal(s.vault.get(LOG), undefined);
    assert.equal(cm.state.doc.toString(), NOTE("Kestrel"), "nothing in the note itself");
});

test("⌘Z in the day, then in the moved note, then in the day: each takes the whole move back or does it again, the note's own lines and parent with it, and no notice", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const note = s.open(OTHER), day = s.open(HOME);
    const was = { note: note.state.doc.toString(), day: day.state.doc.toString() };
    await s.U.command("MoveToProject", async () => {
        const file = s.fileOf(OTHER);
        await s.U.rename(file, MOVED);
        await s.U.frontMatter(file, (f) => { f.parent = "[[Pinecrest]]"; });
        // The task's line in the note itself takes the ⭕ too
        await s.write(MOVED, (t) => t.replace("- [ ] Draft the wireframes ^w2h5nf", "- [ ] Draft the wireframes [[Pinecrest|⭕]] ^w2h5nf"));
        await s.write(HOME, (t) => t.replace("Draft the wireframes ^w2h5nf", "Draft the wireframes [[Pinecrest|⭕]] ^w2h5nf"));
    });
    const after = { note: note.state.doc.toString(), day: day.state.doc.toString() };
    for (const [cm, want, path] of [[day, was, OTHER], [note, after, MOVED], [day, was, OTHER]]) {
        undo(cm);
        await s.settle();
        assert.deepEqual({ note: note.state.doc.toString(), day: day.state.doc.toString() }, want);
        assert.equal(s.vault.get(path), want.note);
    }
    assert.deepEqual(s.notices, []);
});

// The moved note open beside the note you press in, a cursor in its properties, where Obsidian refuses Plainday's
// edits to them (OBS-395): ⌘Z or ⇧⌘Z in each of `presses`, each leaving the note at `path` with `parent`, in its
// editor and on disk, and the day as `want` says (`was` or `after`)
const pressing = async (s, note, day, presses, was, after) => {
    for (const [cm, press, path, parent, want] of presses) {
        press(cm === "note" ? note : day);
        await s.settle();
        const label = `${press === undo ? "⌘Z" : "⇧⌘Z"} in the ${cm}`;
        assert.equal(s.vault.get(path === OTHER ? MOVED : OTHER), undefined, label);
        assert.match(s.vault.get(path) ?? "", new RegExp(`parent: "\\[\\[${parent}\\]\\]"`), `${label}: its parent on disk`);
        assert.equal(note.state.doc.toString(), s.vault.get(path), `${label}: and in its editor`);
        assert.equal(day.state.doc.toString(), want === "was" ? was : after, `${label}: the day`);
    }
};

test("Move to project from a note with its cursor in its properties: ⌘Z and ⇧⌘Z in the day set its parent, and ⌘Z in it then takes it all back (OBS-395)", async () => {
    const s = setUp({ [OTHER]: NOTE("Kestrel") }, { active: OTHER });
    await s.U.invoke();
    const note = s.open(OTHER, { properties: "in" }), day = s.open(HOME);
    const was = day.state.doc.toString();
    await moveToProject(s);
    const after = day.state.doc.toString();
    await pressing(s, note, day, [
        ["day", undo, OTHER, "Kestrel", "was"],
        ["day", redo, MOVED, "Pinecrest", "after"],
        ["note", undo, OTHER, "Kestrel", "was"],
    ], was, after);
    assert.equal(note.state.doc.toString(), NOTE("Kestrel"));
    assert.deepEqual(s.notices, []);
});

// Add to project from the day, as Plainday writes it
const addProjectLink = async (s, day) => {
    await s.U.command("AddProjectLink", async () => {
        const file = s.fileOf(OTHER);
        await s.U.rename(file, MOVED);
        await s.U.frontMatter(file, (f) => { f.parent = "[[Pinecrest]]"; });
        s.edit(day, 0, day.state.doc.toString().indexOf(" ^w2h5nf"), "- [ ] Draft the wireframes [[Pinecrest|⭕]] [[Draft wireframes|📝]]");
    });
};

for (const lag of [false, true]) {
    const late = lag ? ", Obsidian handing each write on disk to the note a moment later" : "";
    // The task's note open in a pane of its own, its cursor at the start of its text, where Obsidian opens it; `trip`, its tab switched away and back
    // (its history kept as JSON) after the presses given
    const run = async (presses, trip) => {
        const s = setUp({ [OTHER]: NOTE("Kestrel") }, { lag });
        await s.U.invoke();
        const day = s.open(HOME), note = s.open(OTHER, { properties: "under" });
        const was = day.state.doc.toString();
        await addProjectLink(s, day);
        const after = day.state.doc.toString();
        assert.notEqual(after, was);
        await pressing(s, note, day, presses.slice(0, trip), was, after);
        note.reload();
        await pressing(s, note, day, presses.slice(trip), was, after);
        assert.deepEqual(s.notices, []);
    };

    test(`Add to project from the day, the task's note open with its cursor where Obsidian opens it: ⌘Z and ⇧⌘Z in the day set its parent, and each ⌘Z in it flips the whole command${late} (OBS-395)`, () => run([
        ["day", undo, OTHER, "Kestrel", "was"],
        ["day", redo, MOVED, "Pinecrest", "after"],
        ["note", undo, OTHER, "Kestrel", "was"],
        ["note", undo, MOVED, "Pinecrest", "after"],
    ], 4));

    test(`the moved note's tab switched away and back after ⌘Z in the day: ⌘Z there writes it all again, the next takes it all back${late} (OBS-395)`, () => run([
        ["day", undo, OTHER, "Kestrel", "was"],
        ["note", undo, MOVED, "Pinecrest", "after"],
        ["note", undo, OTHER, "Kestrel", "was"],
    ], 1));

    test(`the moved note's tab switched away and back between ⌘Z and ⇧⌘Z in the day: each ⌘Z in it then flips the whole command${late} (OBS-395)`, () => run([
        ["day", undo, OTHER, "Kestrel", "was"],
        ["day", redo, MOVED, "Pinecrest", "after"],
        ["note", undo, OTHER, "Kestrel", "was"],
        ["note", undo, MOVED, "Pinecrest", "after"],
    ], 1));

    test(`the moved note's tab switched away and back before ⌘Z in the day: ⌘Z in it then writes it all again, the next takes it all back${late} (OBS-395)`, () => run([
        ["day", undo, OTHER, "Kestrel", "was"],
        ["note", undo, MOVED, "Pinecrest", "after"],
        ["note", undo, OTHER, "Kestrel", "was"],
    ], 0));
}

// ------------------------------------------------------------------ any property in another open note (OBS-395)

// A task note, with no deadline when `due` is null
const TASK = (due) => `---\nid: 2026091208153390\n${due ? `due: ${due}\n` : ""}---\n# Draft wireframes\n\n- [ ] Draft the wireframes ^w2h5nf\n`;
// Due date run from the day, as Plainday writes it: a 🚩 on the day's line, and the task note's first `due`, through
// its editor when it's open. ⌘Z takes that line out, which makes the note's properties shorter.
const dueDate = async (s, day) => {
    await s.U.command("DueDate", async () => {
        s.U.answered();
        const at = day.state.doc.toString().indexOf(" ^w2h5nf");
        s.edit(day, at, at, " [[2026-09-25|🚩 9/25]]");
        await s.write(OTHER, (t) => t.replace("\n---\n#", "\ndue: 2026-09-25\n---\n#"));
    });
};
// ⌘Z or ⇧⌘Z in each of `presses`, leaving the task note's `due` as each says, in its editor and on disk, and the day
// as `want` says
const pressingDue = async (s, task, day, presses, was, after) => {
    for (const [cm, press, due, want] of presses) {
        press(cm === "note" ? task : day);
        await s.settle();
        const label = `${press === undo ? "⌘Z" : "⇧⌘Z"} in the ${cm}`;
        assert.equal(s.vault.get(OTHER), TASK(due), `${label}: the task note on disk`);
        assert.equal(task.state.doc.toString(), TASK(due), `${label}: and in its editor`);
        assert.equal(day.state.doc.toString(), want === "was" ? was : after, `${label}: the day`);
    }
};

for (const lag of [false, true]) {
    const late = lag ? ", Obsidian handing each write on disk to the note a moment later" : "";

    test(`Due date on a task with no deadline, its note open with its cursor in its text, then at the start of its text: ⌘Z and ⇧⌘Z in the day take its due out and put it back, and each ⌘Z in it flips the whole command, down to the command's own write there${late} (OBS-395)`, async () => {
        const s = setUp({ [OTHER]: TASK(null) }, { lag });
        await s.U.invoke();
        const day = s.open(HOME), task = s.open(OTHER, { properties: "text" });
        const was = day.state.doc.toString();
        await dueDate(s, day);
        const after = day.state.doc.toString();
        assert.equal(task.state.doc.toString(), TASK("2026-09-25"), "the command's write, in the note's own history");
        s.cursor(task, task.state.doc.toString().indexOf("\n#") + 1);
        await pressingDue(s, task, day, [
            ["day", undo, null, "was"],
            ["day", redo, "2026-09-25", "after"],
            ["note", undo, null, "was"],
            ["note", undo, "2026-09-25", "after"],
            ["note", undo, null, "was"],
        ], was, after);
        assert.deepEqual(s.notices, []);
    });

    for (const where of ["under", "in"]) test(`Due date on a task with no deadline, its note opened after it with its cursor ${where === "in" ? "in its properties" : "where Obsidian opens it"}: ⌘Z and ⇧⌘Z in the day take its due out and put it back, and ⌘Z in it takes the whole command back${late} (OBS-395)`, async () => {
        const s = setUp({ [OTHER]: TASK(null) }, { lag });
        await s.U.invoke();
        const day = s.open(HOME);
        const was = day.state.doc.toString();
        await dueDate(s, day);
        const after = day.state.doc.toString();
        assert.equal(s.vault.get(OTHER), TASK("2026-09-25"));
        const task = s.open(OTHER, { properties: where });
        await pressingDue(s, task, day, [
            ["day", undo, null, "was"],
            ["day", redo, "2026-09-25", "after"],
            ["note", undo, null, "was"],
        ], was, after);
        assert.deepEqual(s.notices, []);
    });
}

// ------------------------------------------------------------------ a note the command made and opened (OBS-392)

const DAY18 = "Reference/Planner/days/2026-09-18.md";
const LOG = "Inbox/2026-09-17 Kestrel standup.md";
const DAY = "- [ ] Draft the wireframes ^w2h5nf\n- [<] 9:00am\tKestrel standup\n";
const project = (name) => ({ folder: `Projects/${name}`, path: `Projects/${name}/${name}.md`, text: `---\naliases:\n  - ⭕.${name}\ntags:\n  - project\n---\n` });

// One tab as Obsidian has it, its back and forward history included, over a stand-in vault with folders. Leaving a
// note keeps its undo history as JSON (which drops effects), by path, when an event in it has changes (a step with
// no changes counts); opening it again gives that history back when the note's length is the same. With `lag`, the
// tab shows a note that many ms after openFile or the back button resolves, as with a plugin that wraps openFile
// (Vertical Tabs).
function tabs({ lag = 0 } = {}) {
    const vault = new Map([[HOME, DAY], [DAY18, "- [ ] Call the printer\n"]]);
    const folders = new Set(["Projects", "Inbox", "Reference", "Reference/Planner", "Reference/Planner/days"]);
    const files = new Map();
    const fileOf = (p) => (vault.has(p) ? (files.get(p) ?? files.set(p, { path: p, basename: p.split("/").pop().replace(/\.md$/, "") }).get(p)) : null);
    const folderOf = (p) => (folders.has(p) ? { path: p, children: [...vault.keys(), ...folders].filter((x) => x.startsWith(`${p}/`) && !x.slice(p.length + 1).includes("/")) } : null);
    const notices = [], trashed = [], looks = [], kept = new Map();
    let opening = null, slot = null;
    const editorInfoField = StateField.define({ create: () => ({ file: opening }), update: (v) => v });
    const extensions = () => [history(), editorInfoField, slot];
    // The editor of `file`, with Obsidian's history and Plainday's extensions, as an EditorView dispatches
    const editorOf = (file, state, mode = "source") => {
        const cm = {
            get state() { return state; },
            dispatch(spec) {
                const tr = spec instanceof Transaction ? spec : state.update(spec);
                state = tr.state;
                if (vault.has(file.path)) vault.set(file.path, state.doc.toString());
                for (const l of state.facet(EditorView.updateListener)) l({ transactions: [tr], view: cm, state });
            },
        };
        return { file, getMode: () => mode, save: async () => {}, editor: { cm, getValue: () => cm.state.doc.toString(), replaceRange: (text, from, to) => cm.dispatch({ changes: { from, to, insert: text }, userEvent: ORIGIN }) } };
    };
    const leaf = {
        view: null,
        history: {
            backHistory: [], forwardHistory: [],
            async back() {
                const e = this.backHistory.pop();
                if (!e) return;
                this.forwardHistory.push(leaf.entry());
                await leaf.later(e.state.state.file, e.state.state.mode);
            },
        },
        changed: 0,
        entry: () => (leaf.view.file ? { state: { type: "markdown", state: { file: leaf.view.file.path, mode: leaf.view.getMode() } } } : { state: { type: "empty", state: {} } }),
        trigger(name) { if (name === "history-change") leaf.changed++; },
        async openFile(file, { state = {} } = {}) {
            if (leaf.view) {
                leaf.history.backHistory.push(leaf.entry());
                leaf.history.forwardHistory = [];
            }
            await leaf.later(file.path, state.mode);
        },
        async later(path, mode) {
            if (lag) setTimeout(() => void leaf.show(path, mode), lag);
            else await leaf.show(path, mode);
        },
        // The note at `path`, in editing view unless `mode` is "preview"; an empty tab for null
        async show(path, mode = "source") {
            const was = leaf.view;
            if (was?.file && vault.has(was.file.path)) {
                const json = was.editor.cm.state.toJSON({ history: historyField });
                if ([...json.history.done, ...json.history.undone].some((e) => e.changes)) kept.set(was.file.path, { length: json.doc.length, history: json.history });
            }
            await Promise.resolve();
            if (path === null) { leaf.view = {}; return; }
            const file = fileOf(path), text = vault.get(path), k = kept.get(path);
            opening = file;
            const state = k && k.length === text.length
                ? EditorState.fromJSON({ doc: text, selection: { ranges: [{ anchor: 0, head: 0 }], main: 0 }, history: k.history }, { extensions: extensions() }, { history: historyField })
                : EditorState.create({ doc: text, extensions: extensions() });
            leaf.view = editorOf(file, state, mode);
        },
    };
    const app = {
        workspace: {
            editorExtensions: [],
            updateOptions() {},
            getActiveViewOfType: () => leaf.view,
            getLeavesOfType: () => (leaf.view ? [leaf] : []),
        },
        vault: {
            getFileByPath: fileOf,
            getFolderByPath: folderOf,
            getAbstractFileByPath: (p) => fileOf(p) ?? folderOf(p),
            read: async (f) => vault.get(f.path),
            create: async (p, t) => { vault.set(p, t); return fileOf(p); },
            createFolder: async (p) => { folders.add(p); },
            process: async (f, fn) => {
                const t = fn(vault.get(f.path));
                if (leaf.view?.file?.path === f.path) leaf.view.editor.cm.dispatch({ changes: { from: 0, to: leaf.view.editor.cm.state.doc.length, insert: t }, userEvent: "set" });
                vault.set(f.path, t);
                return t;
            },
        },
        fileManager: {
            trashFile: async (f) => {
                trashed.push(f.path);
                if (folders.has(f.path)) folders.delete(f.path);
                else vault.delete(f.path);
            },
        },
    };
    const plainday = {
        plugin: { registerEditorExtension: (e) => { slot = e; } },
        TaskIds: { readNow: async (f) => (leaf.view?.file?.path === f.path ? leaf.view.editor.getValue() : vault.get(f.path)), touched() {} },
        CheckOff: { ticks: () => false },
        // As ProjectNotes and EventLog open a note they made: in the tab given, else this one, then Undo told
        ProjectNotes: { look: async (f, kind) => looks.push([f.path, kind]), async open(file, tab = leaf) { await tab.openFile(file); await plainday.Undo.opened(tab, file, "ProjectNotes"); } },
        EventLog: { async open(file, tab = leaf) { await tab.openFile(file); await plainday.Undo.opened(tab, file, "EventLog"); } },
        JumpToDate: { async open(file, tab = leaf) { await tab.openFile(file); await plainday.Undo.opened(tab, file, "JumpToDate"); } },
    };
    const context = vm.createContext({
        EditorView, EditorState, StateEffect, Transaction, invertedEffects, isolateHistory, undo, redo, editorInfoField,
        MarkdownView: class {}, Notice: class { constructor(m) { notices.push(m); } }, app, plainday, console, setTimeout, clearTimeout,
    });
    const Undo = loadClass("undo.js", context);
    const U = new Undo();
    plainday.Undo = U;
    // Undo's queue, the chain's ⌘Zs and the tab's moves, done
    const settle = async () => {
        if (lag) await new Promise((r) => setTimeout(r, lag * 4));
        for (let round = 0; round < 20; round++) {
            for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
            const q = context.window.pmUndo?.queue;
            await q;
            if (context.window.pmUndo?.queue === q && !context.window.pmUndo?.busy) return;
        }
    };
    // The tab opens the note it shows first
    const start = async (path = HOME, mode) => {
        await U.invoke();
        await leaf.show(path, mode);
    };
    // The tab, once it shows what it was last asked to
    const shown = () => new Promise((r) => setTimeout(r, lag * 3));
    // New project, as ProjectNotes.create makes and opens one, run from the note the tab shows
    const newProject = async (name = "Riverside Mural") => {
        const p = project(name);
        await U.command("NewProject", async () => {
            await app.vault.createFolder(p.folder);
            U.folderMade(p.folder);
            const file = await app.vault.create(p.path, p.text);
            U.made(file, "project");
            await plainday.ProjectNotes.open(file);
        });
        return p;
    };
    // New event log, run from the note the tab shows: the 📝 on the day's event line, through its editor when the tab
    // shows the day, else on disk, as Schedule.rewrite writes a note that isn't open; then the log made and opened
    const newEventLog = async (record = (run) => U.command("NewEventLog", run)) => {
        await record(async () => {
            if (leaf.view.file?.path === HOME && leaf.view.getMode() === "source") {
                const cm = leaf.view.editor.cm, at = cm.state.doc.toString().indexOf("Kestrel standup") + "Kestrel standup".length;
                leaf.view.editor.replaceRange(" [[2026-09-17 Kestrel standup|📝]]", at, at);
            } else {
                const before = vault.get(HOME), after = before.replace("Kestrel standup", "Kestrel standup [[2026-09-17 Kestrel standup|📝]]");
                U.wrote(fileOf(HOME), before, after);
                vault.set(HOME, after);
            }
            const file = await app.vault.create(LOG, "---\ntags:\n  - log\n---\n");
            U.made(file);
            U.leaving();
            await plainday.EventLog.open(file);
        });
    };
    // Open Log Note from Raycast, as EventLog.openLog makes the log, and Open Daily Note, as JumpToDate.openNote makes a
    // day (OBS-422)
    const openLog = () => newEventLog((run) => U.outside("Open Log Note", leaf, run, HOME));
    const openDay = (path, text = "- [ ] From its template\n") => U.outside("Open Daily Note", leaf, async () => {
        let file = fileOf(path);
        if (!file) U.made(file = await app.vault.create(path, text));
        U.leaving();
        await plainday.JumpToDate.open(file, leaf);
    });
    const shows = () => leaf.view.file.path;
    const cm = () => leaf.view.editor.cm;
    const inHistory = (h) => [...h.backHistory, ...h.forwardHistory].map((e) => e.state.state.file);
    return { U, app, vault, folders, notices, trashed, looks, kept, leaf, settle, start, newProject, newEventLog, openLog, openDay, shows, cm, files: inHistory, fileOf, shown, records: () => context.window.pmUndo.records };
}

for (const lag of [0, 30]) test(`New project: ⌘Z in the note it opened puts it and its folder in the trash and shows the day again in that tab; ⇧⌘Z there makes it again and opens it; ⌘Z there takes it back again; ⌘Z back on the day leaves it in the trash${lag ? ", with the tab a moment behind openFile" : ""}`, async () => {
    const s = tabs({ lag });
    await s.start();
    // A line typed on the day before the command, for the last ⌘Z there to reach
    s.cm().dispatch({ changes: { from: s.cm().state.doc.length, insert: "- [ ] Typed first\n" }, userEvent: "input.type" });
    const typed = s.vault.get(HOME);
    const p = await s.newProject();
    assert.equal(s.shows(), p.path, "the command opened it in the tab");
    assert.equal(s.records().length, 1, "a record, with its step in the new note");
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME, "the day again, in that tab");
    assert.equal(s.vault.get(p.path), undefined);
    assert.ok(!s.folders.has(p.folder), "its folder too");
    assert.deepEqual(s.trashed, [p.path, p.folder]);
    assert.deepEqual(s.files(s.leaf.history), [], "neither button leads to the note in the trash");
    assert.ok(s.leaf.changed > 0, "the buttons told");
    assert.equal(s.vault.get(HOME), typed, "the day as it was, typing included");
    redo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(p.path), p.text, "made again as it was");
    assert.ok(s.folders.has(p.folder));
    assert.deepEqual(s.looks, [[p.path, "project"]], "its folder's look again");
    assert.equal(s.shows(), p.path, "and opened in the tab");
    assert.deepEqual(s.files(s.leaf.history), [HOME], "back leads to the day");
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(p.path), undefined, "taken back again");
    assert.ok(!s.folders.has(p.folder));
    // ⌘Z on the day goes further back there: the typing comes off, and the project stays in the trash. The first
    // press may reach the first round's own step and do nothing (a step kept as JSON), so up to two presses
    for (let i = 0; i < 2 && s.vault.get(HOME) !== DAY; i++) {
        undo(s.cm());
        await s.settle();
        assert.equal(s.vault.get(p.path), undefined, "the project stays in the trash");
        assert.equal(s.shows(), HOME);
    }
    assert.equal(s.vault.get(HOME), DAY, "the typing off");
    assert.deepEqual(s.notices, []);
});

for (const lag of [0, 30]) test(`New event log: ⌘Z in the log takes the 📝 off the day's line through the day's own history, puts the log in the trash, and shows the day; ⇧⌘Z there puts both back and opens the log again${lag ? ", with the tab a moment behind openFile" : ""}`, async () => {
    const s = tabs({ lag });
    await s.start();
    let takes = 0;
    const takeBack = s.U.takeBack.bind(s.U);
    s.U.takeBack = (...a) => { takes++; return takeBack(...a); };
    await s.newEventLog();
    const after = s.vault.get(HOME);
    assert.match(after, /Kestrel standup \[\[2026-09-17 Kestrel standup\|📝\]\]/);
    assert.equal(s.shows(), LOG);
    assert.ok(s.kept.has(HOME), "the day's history, kept as the log took its tab");
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(HOME), DAY, "the 📝 off");
    assert.equal(s.vault.get(LOG), undefined, "the log in the trash");
    assert.equal(takes, 1, "the record taken back once");
    assert.equal(s.records()[0].flips.length, 2, "by the day's own history: no flip of its own");
    redo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(HOME), after, "the 📝 back");
    assert.ok(s.vault.get(LOG), "the log made again");
    assert.equal(s.shows(), LOG, "and opened");
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(HOME), DAY);
    assert.equal(s.vault.get(LOG), undefined);
    assert.deepEqual(s.notices, []);
});

test("typing in the new note first: ⌘Z takes back the typing, then the next ⌘Z the note", async () => {
    const s = tabs();
    await s.start();
    const p = await s.newProject("Riverside Mural 5");
    s.cm().dispatch({ changes: { from: s.cm().state.doc.length, insert: "A line typed in its body\n" }, userEvent: "input.type" });
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), p.path, "only the typing");
    assert.equal(s.vault.get(p.path), p.text);
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(p.path), undefined);
    assert.deepEqual(s.notices, []);
});

test("the tab gone to another note and back: ⌘Z in the new note still finds its step, kept as JSON, and ⇧⌘Z on the day still makes it again", async () => {
    const s = tabs();
    await s.start();
    const p = await s.newProject("Riverside Mural 6");
    await s.leaf.openFile(s.fileOf(DAY18));
    await s.leaf.history.back();
    assert.equal(s.shows(), p.path);
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(p.path), undefined);
    assert.deepEqual(s.files(s.leaf.history), [DAY18], "only the other day is left in the tab's history");
    redo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(p.path), p.text);
    assert.equal(s.shows(), p.path);
});

test("the tab opened the new note again rather than going back: ⌘Z there shows the day in that tab all the same", async () => {
    const s = tabs();
    await s.start();
    const p = await s.newProject("Riverside Mural 6b");
    await s.leaf.openFile(s.fileOf(DAY18));
    await s.leaf.openFile(s.fileOf(p.path));
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(p.path), undefined);
    assert.deepEqual(s.files(s.leaf.history), [HOME, DAY18]);
});

test("a synced write into the open new note: the first ⌘Z takes it back, as in any open note; the second puts the note in the trash", async () => {
    const s = tabs();
    await s.start();
    const p = await s.newProject("Riverside Mural 7");
    // Written on disk and handed to the open editor as an edit from outside (set), as Obsidian does
    s.cm().dispatch({ changes: { from: s.cm().state.doc.length, insert: "A line from another device\n" }, userEvent: "set" });
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), p.path);
    assert.equal(s.vault.get(p.path), p.text);
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(p.path), undefined);
});

test("a sync wrote to the day while the log had the tab: ⌘Z in the log takes the 📝 and the log back and keeps the synced line; ⇧⌘Z on the day makes both again, each time (OBS-396)", async () => {
    const s = tabs();
    await s.start();
    await s.newEventLog();
    // Its length changed, so Obsidian drops the day's undo history
    s.vault.set(HOME, `${s.vault.get(HOME)}- [ ] Synced in\n`);
    const after = s.vault.get(HOME), log = s.vault.get(LOG);
    for (let round = 0; round < 3; round++) {
        undo(s.cm());
        await s.settle();
        assert.equal(s.shows(), HOME);
        assert.equal(s.vault.get(HOME), `${DAY}- [ ] Synced in\n`, "the 📝 off, the synced line kept");
        assert.equal(s.vault.get(LOG), undefined);
        redo(s.cm());
        await s.settle();
        assert.equal(s.vault.get(HOME), after, "the 📝 back");
        assert.equal(s.vault.get(LOG), log, "the log made again");
        assert.equal(s.shows(), LOG, "and opened");
    }
    assert.deepEqual(s.notices, []);
});

test("the day's line changed in that sync too: ⌘Z in the log puts the log in the trash, leaves the line, and says so", async () => {
    const s = tabs();
    await s.start();
    await s.newEventLog();
    const changed = s.vault.get(HOME).replace("Kestrel standup [[", "Kestrel standup, moved [[");
    s.vault.set(HOME, changed);
    undo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(HOME), changed);
    assert.equal(s.vault.get(LOG), undefined);
    assert.deepEqual(s.notices, ["Undo left 2026-09-17 as it is: changed after New event log"]);
});

test("a log that was there already: the command made nothing, so ⌘Z in it acts as ever", async () => {
    const s = tabs();
    await s.start();
    s.vault.set(LOG, "---\ntags:\n  - log\n---\nNotes\n");
    await s.U.command("NewEventLog", async () => {
        const cm = s.cm(), at = cm.state.doc.toString().indexOf("Kestrel standup") + "Kestrel standup".length;
        s.leaf.view.editor.replaceRange(" [[2026-09-17 Kestrel standup|📝]]", at, at);
        // EventLog.make found the log there (made: false), and opens it
        await s.leaf.openFile(s.fileOf(LOG));
        s.U.opened(s.leaf, s.fileOf(LOG), "EventLog");
    });
    assert.equal(s.records()[0]?.opened ?? null, null);
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), LOG, "nothing to take back there");
    assert.ok(s.vault.get(LOG));
});

const KESTREL = "Projects/Kestrel/Kestrel.md";
for (const trip of ["back", "again", "each"]) test(`New event log run from a project note, back in that note ${{ back: "by the back button", again: "opened again in that tab", each: "and away and back before each press" }[trip]}: ⌘Z there takes the log back, ⇧⌘Z makes it again, each time, and the tab stays on that note (OBS-394)`, async () => {
    const s = tabs();
    s.vault.set(KESTREL, "# Kestrel\n\n- [ ] Draft the wireframes\n");
    await s.start(KESTREL);
    await s.newEventLog();
    const after = s.vault.get(HOME), log = s.vault.get(LOG);
    assert.match(after, /Kestrel standup \[\[2026-09-17 Kestrel standup\|📝\]\]/);
    assert.equal(s.shows(), LOG, "the log took the tab");
    if (trip === "again") await s.leaf.openFile(s.fileOf(KESTREL));
    else await s.leaf.history.back();
    assert.equal(s.shows(), KESTREL);
    for (const [press, day, made] of [[undo, DAY, undefined], [redo, after, log], [undo, DAY, undefined], [redo, after, log]]) {
        if (trip === "each") {
            await s.leaf.openFile(s.fileOf(DAY18));
            await s.leaf.history.back();
        }
        press(s.cm());
        await s.settle();
        assert.equal(s.vault.get(HOME), day, "the day's line");
        assert.equal(s.vault.get(LOG), made, "the log");
        assert.equal(s.shows(), KESTREL, "the tab stays on the note");
        assert.equal(s.cm().state.doc.toString(), "# Kestrel\n\n- [ ] Draft the wireframes\n", "nothing in the note itself");
    }
    assert.deepEqual(s.notices, []);
});

// ------------------------------------------------------------------ actions from outside Obsidian (OBS-422)

const COPY = "Projects/Kestrel/Write brochure copy.md", COPY_TEXT = "# Write brochure copy\n";
const typeIn = (s, text) => s.cm().dispatch({ changes: { from: s.cm().state.doc.length, insert: text }, userEvent: "input.type" });

for (const lag of [0, 30]) test(`Raycast's Open Log Note from an unrelated note: ⌘Z in the log takes it and the day's 📝 back and shows that note, your typing there kept; ⇧⌘Z and ⌘Z again; one more ⌘Z takes back the typing${lag ? ", with the tab a moment behind openFile" : ""}`, async () => {
    const s = tabs({ lag });
    s.vault.set(COPY, COPY_TEXT);
    await s.start(COPY);
    typeIn(s, "Typed first\n");
    await s.openLog();
    const after = s.vault.get(HOME), log = s.vault.get(LOG);
    assert.equal(s.shows(), LOG);
    assert.equal(s.records()[0].name, "Open Log Note");
    for (const [press, day, made, shown] of [[undo, DAY, undefined, COPY], [redo, after, log, LOG], [undo, DAY, undefined, COPY]]) {
        press(s.cm());
        await s.settle();
        assert.equal(s.vault.get(HOME), day);
        assert.equal(s.vault.get(LOG), made);
        assert.equal(s.shows(), shown);
        assert.equal(s.vault.get(COPY), `${COPY_TEXT}Typed first\n`);
    }
    undo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(COPY), COPY_TEXT, "one press, no dead one first");
    assert.equal(s.vault.get(LOG), undefined);
    assert.deepEqual(s.notices, []);
});

for (const [from, path, mode] of [["an empty tab", null], ["a note in reading view", COPY, "preview"], ["the day in reading view", HOME, "preview"]]) {
    test(`Raycast's Open Log Note from ${from}: ⌘Z in the log takes it back and shows the event's day in editing view; ⇧⌘Z there makes it again, each time`, async () => {
        const s = tabs();
        s.vault.set(COPY, COPY_TEXT);
        await s.start(path, mode);
        await s.openLog();
        const after = s.vault.get(HOME), log = s.vault.get(LOG);
        assert.match(after, /\|📝\]\]/);
        for (let round = 0; round < 3; round++) {
            undo(s.cm());
            await s.settle();
            assert.equal(s.shows(), HOME);
            assert.equal(s.leaf.view.getMode(), "source");
            assert.equal(s.vault.get(HOME), DAY);
            assert.equal(s.vault.get(LOG), undefined);
            redo(s.cm());
            await s.settle();
            assert.equal(s.shows(), LOG);
            assert.equal(s.vault.get(HOME), after);
            assert.equal(s.vault.get(LOG), log);
        }
        assert.deepEqual(s.notices, []);
    });
}

test("Raycast's Open Daily Note makes a day: ⌘Z there puts it in the trash and shows the note you were on, ⇧⌘Z makes and opens it again; a day that was there keeps no record", async () => {
    const s = tabs(), DAY20 = "Reference/Planner/days/2026-09-20.md";
    await s.start();
    typeIn(s, "- [ ] Typed first\n");
    const typed = s.vault.get(HOME);
    await s.openDay(DAY20);
    const text = s.vault.get(DAY20);
    for (let round = 0; round < 2; round++) {
        undo(s.cm());
        await s.settle();
        assert.equal(s.shows(), HOME);
        assert.equal(s.vault.get(DAY20), undefined);
        assert.equal(s.vault.get(HOME), typed);
        redo(s.cm());
        await s.settle();
        assert.equal(s.shows(), DAY20);
        assert.equal(s.vault.get(DAY20), text);
    }
    const kept = s.records().length;
    await s.openDay(DAY18);
    assert.equal(s.records().length, kept, "only opened");
    undo(s.cm());
    await s.settle();
    assert.equal(s.shows(), DAY18);
    assert.ok(s.vault.has(DAY18));
    assert.deepEqual(s.notices, []);
});

test("Raycast's Open Daily Note from an empty tab: ⌘Z puts the day in the trash", async () => {
    const s = tabs(), DAY20 = "Reference/Planner/days/2026-09-20.md";
    await s.start(null);
    await s.openDay(DAY20);
    undo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(DAY20), undefined);
    assert.deepEqual(s.trashed, [DAY20]);
    assert.deepEqual(s.notices, []);
});

test("two Raycast actions at once run one after the other, each with its own record; one that fails doesn't stop the next", async () => {
    const s = tabs(), DAY20 = "Reference/Planner/days/2026-09-20.md";
    await s.start();
    const failing = s.U.outside("Open Daily Note", s.leaf, async () => { throw new Error("no"); });
    await Promise.all([assert.rejects(failing, /no/), s.openLog(), s.openDay(DAY20)]);
    assert.deepEqual([...s.records()].map((r) => [r.name, r.home, [...r.made.keys()]]), [["Open Log Note", HOME, [LOG]], ["Open Daily Note", LOG, [DAY20]]], "each its own");
    undo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(DAY20), undefined);
    assert.equal(s.shows(), LOG, "back in the log");
    undo(s.cm());
    await s.settle();
    assert.equal(s.vault.get(LOG), undefined);
    assert.equal(s.shows(), HOME);
    assert.equal(s.vault.get(HOME), DAY);
    assert.deepEqual(s.notices, []);
});

test("Raycast's Open Log Note while a Plainday command waits for its date: the command keeps its own record", async () => {
    const s = tabs();
    await s.start();
    let waiting = null;
    await s.U.command("Schedule", async () => {
        waiting = s.records()[0];
        await s.openLog();
        s.U.answered();
        assert.equal(waiting.state, "recording");
    });
    assert.deepEqual([...s.records()].map((r) => r.name), ["Open Log Note"], "Schedule wrote nothing");
});
