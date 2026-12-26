import { editorInfoField, MarkdownView, Notice } from "obsidian";
import { EditorView } from "@codemirror/view";
import { EditorState, StateEffect, Transaction } from "@codemirror/state";
import { invertedEffects, isolateHistory, redo, undo } from "@codemirror/commands";
import { app, plainday } from "../host.js";

/** @import { TAbstractFile, TFile, WorkspaceLeaf } from "obsidian" */
/** @import { Extension, StateEffectType, TransactionSpec } from "@codemirror/state" */
/** @import { ViewUpdate } from "@codemirror/view" */
/** @import { CmEditor, HistoryEntry, HistoryLeaf } from "../host.js" */
/**
 * One of a record's edits in a note open in editing view (a step): the note (a path); its flip (0, the command's own
 * edit; then one more for each ⌘Z or ⇧⌘Z that wrote the record's notes back from another note, OBS-393); its changes
 * and their inverse as JSON, which a ⌘Z or ⇧⌘Z whose history lost the step is matched by (Obsidian keeps a note's
 * history as JSON while its tab shows another note, and after the note closes, and JSON drops effects); and whether
 * it's done now.
 * @typedef {{ path: string, flip: number, fwd: string, inv: string, done: boolean }} Step
 *
 * What a command wrote in a note, the note it ran from included: its text before the command's first write there,
 * and after its last.
 * @typedef {{ before: string, after: string }} Wrote
 *
 * A note or folder the command moved (OBS-391): from where, to where
 * @typedef {{ from: string, to: string }} Move
 *
 * Where a record is once it's done: closed (what the command wrote is there) or undone
 * @typedef {"closed" | "undone"} Side
 *
 * A note the command made and opened in the tab it ran from (OBS-392): its path; the class that opens it again
 * (`by`); and once a ⌘Z in it showed the note the command ran from again in that tab (`leaf`), `back`, so the ⇧⌘Z
 * there that writes the command again opens it again in that tab
 * @typedef {{ path: string, by: "ProjectNotes" | "EventLog" | "JumpToDate", back: boolean, leaf: WorkspaceLeaf | null }} Opened
 *
 * A command's record (OBS-390): its name for a notice, the note it ran from (`home`, a path), and where it is:
 * waiting for its date box to be answered, recording, closed (⌘Z takes it back), or undone (⇧⌘Z writes it again).
 * `paused` counts the questions up meanwhile. `steps`: its edits in the notes open in editing view, by the order
 * they were made in, across notes; `flips`: where each flip left the record, the command's own (0) first;
 * `notes`: what it wrote in each note; `made`: the notes it made, with their text once it was done (null until then);
 * `folders`: the folders it made, in order. `moves`: the notes and folders it moved, in order (OBS-391); `quiet`:
 * what it wrote in a note open in editing view kept out of that note's history (the `parent` the folder watcher
 * sets), so a ⌘Z there that walks its history puts it back by its lines; `looks`: the made notes that are a project's
 * or an area's own, with their kind, which get their look in Notebook Navigator again when made again. Every path
 * is where the note is now: a move takes the record's paths with it. `leftByUndo`: the notes the last undo left as
 * they were, which the next redo leaves too; `leftByRedo` the other way. `owed`: the note a ⌘Z went back through
 * while the command was still writing, which takes the rest back once it closes; null when none. `opened`: the note
 * it made and opened in the tab it ran from (OBS-392), or null.
 * @typedef {{
 *   id: number, name: string, home: string, state: "waiting" | "recording" | Side,
 *   started: number, paused: number, next: number,
 *   steps: Map<number, Step>, flips: Side[], notes: Map<string, Wrote>, made: Map<string, string | null>, folders: string[],
 *   moves: Move[], quiet: Map<string, Wrote>, looks: Map<string, string>,
 *   leftByUndo: Set<string>, leftByRedo: Set<string>, owed: string | null, opened: Opened | null,
 * }} Rec
 *
 * A step's value in the editor: its record's id, its place among the record's steps, and its flip (0 when left
 * out). A tick's first step names the note (`tick`, its path): its record is made once the edit is made (recOf),
 * since Obsidian makes an edit two or three times before it's made.
 * @typedef {{ id: number, i: number, f?: number, tick?: string }} StepRef
 *
 * A step found in an edit (stepOf): its record and its place
 * @typedef {{ rec: Rec, i: number }} Found
 *
 * The next ⌘Z or ⇧⌘Z the chain sends (chain): in which editor, which way, and the step it must reach
 * @typedef {{ view: EditorView, dir: "undo" | "redo", rec: Rec, i: number }} Expect
 *
 * One run of changed lines between two versions of a note (hunks): lines a1 to a2 (not included) of the first
 * become lines b1 to b2 of the second, from 0
 * @typedef {{ a1: number, a2: number, b1: number, b2: number }} Hunk
 *
 * What Undo keeps on window, so a reload of Plainday finds it: the step type (a new one would leave the steps
 * already in the notes' histories unmatched), the records, the slot its editor extensions are in, the record
 * writes go to now, the last record's id, the chain's next ⌘Z, how many ⌘Zs the chain has sent for this press, whether
 * it's putting back an edit it reached by mistake, the queue its writes wait in, the note whose next write from
 * outside its editor stays out of its history (`hush`, frontMatter), or is the step `ref` (hushed), the last ⌘Z
 * refused (`refused`, so its notice shows once), how many take-backs and write-agains are queued or running
 * (`busy`), and the last action from outside Obsidian, once it's done (`outside`).
 * @typedef {{
 *   step?: StateEffectType<StepRef>, records: Rec[], slot?: Extension[], current: Rec | null, seq: number,
 *   expect: Expect | null, chained: number, reversing: boolean, queue: Promise<unknown>,
 *   hush?: { path: string, until: number, ref?: StepRef | null } | null, refused?: { id: number, at: number } | null, busy?: number,
 *   outside?: Promise<void>,
 * }} Kept
 * @typedef {Window & { pmUndo?: Kept }} KeptWindow
 */

export default class Undo {
    // Startup script (OBS-390): one ⌘Z in the note you ran Schedule or Due date from, or ticked a task in, takes
    // back what it wrote in every note, and ⇧⌘Z writes it all again. Since OBS-393, the same in any note it wrote.
    //   - A command's edits in each note open in editing view stay ordinary history events, each one its own and
    //     carrying a step of the command's record. A ⌘Z that takes back a step that isn't that note's first of the
    //     command sends the next ⌘Z itself, so one press takes back all of them; at the first, every other note goes
    //     back as it was before the command. ⇧⌘Z does the same the other way. Typing after the command comes off
    //     first, since it came last. A command that wrote nothing in the note you ran it from leaves a step with no
    //     changes there.
    //   - Each other note gets the change as a new edit, a step of a new flip of the record, so a ⌘Z there later
    //     flips the whole command again: after a ⌘Z it writes it all again, as ⇧⌘Z does (OBS-393). A ⌘Z that reaches
    //     a step whose flip left the record where it is already (a note the last flip left as it was) changes only
    //     that note.
    //   - The record holds each note's text before the command's first write and after its last, and the notes and
    //     folders it made. A ⌘Z puts back only the lines the command changed, each found once, with a line of
    //     context or alone (a task's ID makes its line unique), or by the line beside them for lines it took out; a
    //     note changed there since keeps its text, with a notice naming it, and ⇧⌘Z leaves it too. A note the
    //     command made goes to the trash if nothing changed it since, and ⇧⌘Z makes it again, as it was.
    //   - A note or folder the command moved moves back, and a ⌘Z that would put it where another one is now changes
    //     nothing anywhere, with a notice (OBS-391). The `parent` the folder watcher sets in a moved note open in
    //     editing view stays out of that note's history, so a ⌘Z there reaches the command first.
    //   - A note the command made and opened in the tab it ran from (New project, New area, New client, New event
    //     log) gets a step with no changes as it opens, so ⌘Z there reaches the command (OBS-392). That ⌘Z shows the
    //     note the command ran from again in that tab and presses ⌘Z there for you (handBack): that note takes the
    //     command back through its own history, the new note goes to the trash, and ⇧⌘Z there writes it all again
    //     and opens the new note again.
    //   - Raycast's actions, and Jump to date when it makes a note, make a record too (outside, OBS-422): the event
    //     log, day, week or month they make and open gets the same ⌘Z.
    //   - Which runs make a record: Schedule and Due date (COMMANDS), from your answer in their date box to their
    //     last write, and Add note, Add to project, Move to project, Convert to project and New event log (OBS-391)
    //     and New project, New area and New client (OBS-392) from the start, from the palette, a hotkey, the phone's
    //     toolbar or the Task menu; a tick CheckOff follows (a click, ⌘⏎, typing, Task Status's menu, the Task menu's
    //     Complete and Cancel), from the tick to the last job CheckOff runs for it; and the answer to a [>] box's
    //     question. Nothing is recorded while a box or a
    //     question waits for you, so a write made meanwhile is never taken back. CheckOff stays out of a ⌘Z or ⇧⌘Z
    //     that takes back a record (stepOf), so the task's other line changes once.
    //   - It survives switching the note's tab and back, closing and reopening the note, and a reload of Plainday:
    //     the step type and the records stay on window. After Obsidian restarts, ⌘Z takes back only the note you're
    //     on, as before.
    // It needs Obsidian's own CodeMirror, and its history, which Plainday passes in, as CheckOff does.

    // Schedule.ORIGIN, the system's tag; a copy, since the class must load on its own (CI's check)
    static ORIGIN = "obsidian-pm";
    // The tag on Undo's own writes in another note's editor: the system's, so CheckOff leaves them alone, and never a
    // step of a record
    static OWN = "obsidian-pm.undo";
    // The commands that make a record, by class, with their names for a notice
    /** @type {Record<string, string>} */
    static COMMANDS = {
        Schedule: "Schedule", DueDate: "Due date",
        AddTaskNote: "Add note", AddProjectLink: "Add to project", MoveToProject: "Move to project", ConvertToProject: "Convert to project", NewEventLog: "New event log",
        NewProject: "New project", NewArea: "New area", NewClient: "New client",
    };
    // The ones whose record waits for their date box to be answered (answered); the others record from the start
    static DATED = ["Schedule", "DueDate"];
    // A tick's name for a notice
    static TICK = "the tick";

    // What stepOf found for each edit, so CheckOff's listener, after Undo's, gets the same answer though Undo's has
    // marked the step undone or done meanwhile
    /** @type {WeakMap<Transaction, Found | null>} */
    found = new WeakMap();
    // The records kept once closed, the newest last: an older one's ⌘Z takes back only the note you're on
    static KEEP = 30;
    // The most ⌘Zs or ⇧⌘Zs the chain sends for one press, so it can never run on
    static MAX_CHAIN = 200;
    // A record that has been recording this long records nothing more, so a run that never ends can't take in
    // what comes after it (CheckOff.JOB_MS)
    static MAX_MS = 300000;
    // Two versions of a note whose changed lines, once the lines both start and end with are left out, are more
    // than this (as lines times lines) are read as one run of changes
    static MAX_DIFF = 1000000;
    // How long a note's next write from outside its editor is waited for, to keep it out of its history (frontMatter)
    static HUSH_MS = 2000;
    // How long a note being opened is waited for to show in its tab (showing; OBS-392)
    static OPEN_MS = 2000;
    // How long an action from outside Obsidian waits for the one before it (outside; OBS-422)
    static OUTSIDE_MS = 10000;

    // An edit tagged `userEvent` is ⌘Z or ⇧⌘Z
    /** @param {string | undefined} userEvent @returns {boolean} */
    static undoing(userEvent) {
        return !!userEvent && /^(undo|redo)($|\.)/.test(userEvent);
    }

    // An edit tagged `userEvent` carries `tag`, or one of its kinds
    /** @param {string | undefined} userEvent @param {string} tag @returns {boolean} */
    static is(userEvent, tag) {
        return !!userEvent && (userEvent === tag || userEvent.startsWith(`${tag}.`));
    }

    // A note's name for a notice, from its path
    /** @param {string} path @returns {string} */
    static nameOf(path) {
        return path.split("/").pop().replace(/\.md$/, "");
    }

    // `path` once what was at `from` (a note, or a folder with everything in it) is at `to`
    /** @param {string} path @param {string} from @param {string} to @returns {string} */
    static moved(path, from, to) {
        if (path === from) return to;
        return path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
    }

    // Whether `path` is `at` or inside it
    /** @param {string} path @param {string} at @returns {boolean} */
    static under(path, at) {
        return path === at || path.startsWith(`${at}/`);
    }

    // `map` with each key (a path) as `at` gives it
    /** @template V @param {Map<string, V>} map @param {(path: string) => string} at @returns {Map<string, V>} */
    static rekey(map, at) {
        return new Map([...map].map(([p, v]) => [at(p), v]));
    }

    // `rec`'s paths, once what was at `from` is at `to`: the note it ran from, its steps, the notes it wrote, made
    // and left, and the folders it made
    /** @param {Rec} rec @param {string} from @param {string} to */
    static repath(rec, from, to) {
        const at = (/** @type {string} */ p) => Undo.moved(p, from, to);
        rec.home = at(rec.home);
        for (const s of rec.steps.values()) s.path = at(s.path);
        rec.notes = Undo.rekey(rec.notes, at);
        rec.quiet = Undo.rekey(rec.quiet, at);
        rec.made = Undo.rekey(rec.made, at);
        rec.looks = Undo.rekey(rec.looks, at);
        rec.folders = rec.folders.map(at);
        rec.leftByUndo = new Set([...rec.leftByUndo].map(at));
        rec.leftByRedo = new Set([...rec.leftByRedo].map(at));
        if (rec.owed) rec.owed = at(rec.owed);
        if (rec.opened) rec.opened.path = at(rec.opened.path);
    }

    // ---------------------------------------------------------------- putting back lines

    // The runs of lines that differ between `a` and `b` (two versions of a note's lines), as hunks, in order. Each
    // run sits between lines both versions share, at least one of them.
    /** @param {string[]} a @param {string[]} b @returns {Hunk[]} */
    static hunks(a, b) {
        let s = 0;
        while (s < a.length && s < b.length && a[s] === b[s]) s++;
        let e = 0;
        while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
        const n = a.length - s - e, m = b.length - s - e;
        if (!n && !m) return [];
        if (n * m > Undo.MAX_DIFF) return [{ a1: s, a2: s + n, b1: s, b2: s + m }];
        // The longest run of lines both share, from each pair of places to the end
        const w = m + 1, longest = new Uint32Array((n + 1) * w);
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                longest[i * w + j] = a[s + i] === b[s + j] ? longest[(i + 1) * w + j + 1] + 1 : Math.max(longest[(i + 1) * w + j], longest[i * w + j + 1]);
            }
        }
        /** @type {Hunk[]} */
        const out = [];
        let i = 0, j = 0, /** @type {Hunk | null} */ open = null;
        while (i < n || j < m) {
            if (i < n && j < m && a[s + i] === b[s + j]) {
                if (open) out.push(open);
                open = null;
                i++; j++;
                continue;
            }
            open ??= { a1: s + i, a2: s + i, b1: s + j, b2: s + j };
            if (j < m && (i >= n || longest[i * w + j + 1] >= longest[(i + 1) * w + j])) open.b2 = s + ++j;
            else open.a2 = s + ++i;
        }
        if (open) out.push(open);
        return out;
    }

    // Where hunk `h`'s lines of `from` are among `now` (a note's lines as they are): the one place they are, alone
    // or with the line above and below them in `from` (a task's ID makes its line unique alone); for lines `from`
    // doesn't have (b's alone), the one place between those two lines, or after the line above, or before the
    // line below. Null when there's no one place: the note changed there.
    /** @param {string[]} now @param {string[]} from @param {Hunk} h @returns {number | null} */
    static locate(now, from, h) {
        const run = from.slice(h.a1, h.a2);
        const above = h.a1 > 0 ? from[h.a1 - 1] : null, below = h.a2 < from.length ? from[h.a2] : null;
        /** @type {number[]} */
        const all = [];
        for (let p = 0; p + run.length <= now.length; p++) if (run.every((l, k) => now[p + k] === l)) all.push(p);
        if (run.length && all.length < 2) return all.length ? all[0] : null;
        const up = (/** @type {number} */ p) => (above === null ? p === 0 : now[p - 1] === above);
        const down = (/** @type {number} */ p) => (below === null ? p + run.length === now.length : now[p + run.length] === below);
        const one = (/** @type {number[]} */ list) => (list.length === 1 ? list[0] : null);
        return one(all.filter((p) => up(p) && down(p))) ?? one(all.filter(up)) ?? one(all.filter(down));
    }

    // `now` (a note's text) with the changes that turned `from` into `to` made in it: `to` when it's still `from`,
    // `now` when it's `to` already, else each run of changed lines put where it's found (locate). Null when one
    // isn't found once, so the note is left as it is rather than half put back. A note with CRLF line endings keeps
    // them.
    /** @param {string} now @param {string} from @param {string} to @returns {string | null} */
    static reapply(now, from, to) {
        const cr = now.includes("\r\n");
        const lf = (/** @type {string} */ t) => t.replace(/\r\n/g, "\n");
        const back = (/** @type {string} */ t) => (cr ? t.replace(/\n/g, "\r\n") : t);
        const n = lf(now), f = lf(from), t = lf(to);
        if (n === f) return back(t);
        if (n === t) return now;
        const a = f.split("\n"), b = t.split("\n"), lines = n.split("\n");
        /** @type {string[]} */
        const out = [];
        let at = 0;
        for (const h of Undo.hunks(a, b)) {
            const p = Undo.locate(lines, a, h);
            if (p === null || p < at) return null;
            out.push(...lines.slice(at, p), ...b.slice(h.b1, h.b2));
            at = p + h.a2 - h.a1;
        }
        out.push(...lines.slice(at));
        return back(out.join("\n"));
    }

    // ---------------------------------------------------------------- the records

    // What Undo keeps on window, made the first time
    /** @returns {Kept} */
    kept() {
        const w = /** @type {KeptWindow} */ (window);
        w.pmUndo ??= { records: [], current: null, seq: 0, expect: null, chained: 0, reversing: false, queue: Promise.resolve() };
        return w.pmUndo;
    }

    // The record with id `id`, while it's kept
    /** @param {number} id @returns {Rec | null} */
    find(id) {
        return this.kept().records.find((r) => r.id === id) ?? null;
    }

    // The record a step belongs to; a tick's, made the first time its edit is seen made (`make`)
    /** @param {StepRef} ref @param {boolean} make @returns {Rec | null} */
    recOf(ref, make) {
        const rec = this.find(ref.id);
        if (rec || !make || !ref.tick || ref.i !== 0) return rec;
        return this.open(Undo.TICK, ref.tick, "recording", ref.id);
    }

    // A new record for `name`, run from `home` (a path), with a new id unless it has one (`id`, a tick's)
    /** @param {string} name @param {string} home @param {Rec["state"]} state @param {number} [id] @returns {Rec} */
    open(name, home, state, id) {
        const k = this.kept();
        /** @type {Rec} */
        const rec = { id: id ?? ++k.seq, name, home, state, started: Date.now(), paused: 0, next: 0, steps: new Map(), flips: ["closed"], notes: new Map(), made: new Map(), folders: [], moves: [], quiet: new Map(), looks: new Map(), leftByUndo: new Set(), leftByRedo: new Set(), owed: null, opened: null };
        // One still open long after it could record anything (a run that never closed) is let go
        const now = Date.now();
        k.records = k.records.filter((r) => !((r.state === "waiting" || r.state === "recording") && now - r.started > 2 * Undo.MAX_MS));
        k.records.push(rec);
        return rec;
    }

    // The record writes go to now: recording, no question up, and not past MAX_MS. Null when there's none.
    /** @returns {Rec | null} */
    live() {
        const rec = this.kept().current;
        return rec && rec.state === "recording" && !rec.paused && Date.now() - rec.started < Undo.MAX_MS ? rec : null;
    }

    // The editor you'd run a command from: the active note's, in editing view
    /** @returns {MarkdownView | null} */
    homeView() {
        const view = app.workspace.getActiveViewOfType(MarkdownView);
        return view?.file && view.editor && (view.getMode?.() ?? "source") === "source" ? view : null;
    }

    // An editor showing note `path` in editing view, as Schedule.rewrite finds one
    /** @param {string} path @returns {MarkdownView | null} */
    sourceView(path) {
        return app.workspace.getLeavesOfType("markdown").map((l) => /** @type {MarkdownView} */ (l.view)).find((v) => v?.file?.path === path && v.editor && (v.getMode?.() ?? "source") === "source") ?? null;
    }

    // A command run from the palette, a hotkey, the phone's toolbar or the Task menu (`script`, its class): one in
    // COMMANDS runs with a record, which closes once `run` is done, its date box's work included. One in DATED waits
    // until its date box is answered (answered); the others record from the start, but for the questions they ask
    // (pause). Any other runs as it is, and so does one Undo can't keep a record for.
    /** @template T @param {string} script @param {() => Promise<T>} run @returns {Promise<T>} */
    async command(script, run) {
        const name = Object.hasOwn(Undo.COMMANDS, script) ? Undo.COMMANDS[script] : null;
        let home = null;
        try {
            home = name ? this.homeView()?.file?.path ?? null : null;
        } catch (e) {
            console.error("Undo:", e);
        }
        if (!name || !home) return run();
        return this.within(this.open(name, home, Undo.DATED.includes(script) ? "waiting" : "recording"), run, true);
    }

    // `run`, recorded as `name` from `file`, from now on: an answer to one of CheckOff's questions
    /** @template T @param {string} name @param {TFile} file @param {() => Promise<T>} run @returns {Promise<T>} */
    async record(name, file, run) {
        return this.within(this.open(name, file.path, "recording"), run, true);
    }

    // `run`, recorded as `name`: an action that opens its note in `leaf` and has no command of its own, such as
    // Raycast's Open Log Note, or Jump to date once its question is answered (OBS-422). It ran from the note `leaf`
    // shows in editing view, which ⌘Z in the new note shows again. With none there (an empty tab, a PDF, reading
    // view, a new split), it ran from `fallback` (a path; a log's day), or from no note at all (""): then ⌘Z takes it
    // back from the new note itself. One at a time, so two presses in Raycast don't write in each other's records.
    /** @template T @param {string} name @param {WorkspaceLeaf | null} leaf @param {() => Promise<T>} run @param {string} [fallback] @returns {Promise<T>} */
    async outside(name, leaf, run, fallback = "") {
        const k = this.kept(), before = k.outside;
        /** @type {() => void} */
        let done = () => {};
        k.outside = new Promise((r) => { done = r; });
        try {
            if (before) {
                let timer = 0;
                await Promise.race([before, new Promise((r) => { timer = window.setTimeout(r, Undo.OUTSIDE_MS); })]);
                window.clearTimeout(timer);
            }
            const view = /** @type {MarkdownView | undefined} */ (leaf?.view);
            const editing = view?.file && view.editor && (view.getMode?.() ?? "source") === "source";
            return await this.within(this.open(name, editing ? view.file.path : fallback, "recording"), run, true);
        } finally {
            done();
        }
    }

    // `run` with `rec` as the record writes go to; closed once it's done when `close`
    /** @template T @param {Rec} rec @param {() => Promise<T>} run @param {boolean} [close] @returns {Promise<T>} */
    async within(rec, run, close = false) {
        const k = this.kept(), was = k.current;
        k.current = rec;
        try {
            return await run();
        } finally {
            if (k.current === rec) k.current = was && was !== rec && (was.state === "waiting" || was.state === "recording") ? was : null;
            if (close) await this.close(rec).catch((e) => console.error("Undo:", e));
        }
    }

    // Your answer in a command's date box (DatePrompt): its record starts recording
    answered() {
        const rec = this.kept().current;
        if (rec?.state !== "waiting") return;
        rec.state = "recording";
        rec.started = Date.now();
    }

    // A question is up: nothing is recorded until the function it returns is called
    /** @returns {() => void} */
    pause() {
        const rec = this.kept().current;
        if (!rec) return () => {};
        rec.paused++;
        let done = false;
        return () => {
            if (done) return;
            done = true;
            rec.paused--;
        };
    }

    // A write to `file`, from `before` to `after` (Schedule.rewrite), recorded: the note the command ran from too,
    // so a ⌘Z in another note puts it back by its lines (OBS-393)
    /** @param {TFile} file @param {string} before @param {string} after */
    wrote(file, before, after) {
        const rec = this.live();
        if (rec && file?.path && before !== after) Undo.note(rec, file.path, before, after);
    }

    // `rec`'s text for note `path`: from `before`, the first time, to `after`
    /** @param {Pick<Rec, "notes">} rec @param {string} path @param {string} before @param {string} after */
    static note(rec, path, before, after) {
        const had = rec.notes.get(path);
        if (had) had.after = after;
        else rec.notes.set(path, { before, after });
    }

    // A note the command made (PeriodicNotes, AddTaskNote, ProjectNotes, EventLog): its text is read once the command
    // is done. `look`: a project's or an area's note, by its kind, whose folder gets its look in Notebook Navigator
    // again when ⇧⌘Z makes it again.
    /** @param {TFile | null | undefined} file @param {string | null} [look] */
    made(file, look = null) {
        const rec = this.live();
        if (!rec || !file?.path || file.path === rec.home) return;
        rec.made.set(file.path, null);
        if (look) rec.looks.set(file.path, look);
    }

    // `file` (a note, or a folder) moved to `to`, recorded as the command's (OBS-391), and the record's paths with it.
    // Obsidian's updates of the links to it aren't recorded: moving it back undoes them.
    /** @param {TAbstractFile} file @param {string} to @returns {Promise<void>} */
    async rename(file, to) {
        const rec = this.live(), from = file.path;
        await app.fileManager.renameFile(file, to);
        const at = app.vault.getAbstractFileByPath(to) ? to : file.path;
        if (!rec || at === from) return;
        rec.moves.push({ from, to: at });
        Undo.repath(rec, from, at);
    }

    // `fn` run on `file`'s properties, as processFrontMatter does: recorded as the command's write while a command
    // records. When the note is open in editing view, Obsidian hands the write to its editor as an edit from outside
    // (set), which is kept out of that note's history and recorded as `quiet`, so ⌘Z there reaches the command first,
    // as for the `parent` the folder watcher sets in a note Move to project moved (OBS-391).
    /** @param {TFile} file @param {(front: Record<string, unknown>) => void} fn @returns {Promise<void>} */
    async frontMatter(file, fn) {
        const rec = this.live();
        if (!rec) return app.fileManager.processFrontMatter(file, fn);
        const view = this.sourceView(file.path);
        if (view) await view.save?.();
        const before = view ? view.editor.getValue() : await app.vault.read(file);
        await this.hushing(file, view, () => app.fileManager.processFrontMatter(file, fn));
        const after = await app.vault.read(file);
        if (before === after) return;
        Undo.note(rec, file.path, before, after);
        if (view) Undo.note({ notes: rec.quiet }, file.path, before, after);
    }

    // `write` to `file` on disk, which Obsidian hands to its editor, when `view` is open, as an edit from outside
    // (set): kept out of that note's history (extend) until the editor has it, or HUSH_MS. With `ref`, that edit is
    // step `ref` instead, an event of its own in the note's history (OBS-395).
    /** @param {TFile} file @param {MarkdownView | null} view @param {() => Promise<unknown>} write @param {StepRef | null} [ref] @returns {Promise<void>} */
    async hushing(file, view, write, ref = null) {
        const k = this.kept(), hush = view ? { path: file.path, until: Date.now() + Undo.HUSH_MS, ref } : null;
        if (hush) k.hush = hush;
        try {
            await write();
        } finally {
            if (hush) {
                const done = () => { if (k.hush === hush) k.hush = null; };
                if (view.editor.getValue() === (await app.vault.read(file))) done();
                else window.setTimeout(done, Undo.HUSH_MS);
            }
        }
    }

    // A folder the command made
    /** @param {string | null | undefined} path */
    folderMade(path) {
        const rec = this.live();
        if (rec && path) rec.folders.push(path);
    }

    // The command is done: its notes made are read as it left them, and a record with nothing to take back is let
    // go. One that wrote in other notes and not in the note it ran from gets a step there with no changes, so ⌘Z
    // there reaches it. An undo that reached it while it was writing is done now.
    /** @param {Rec} rec @returns {Promise<void>} */
    async close(rec) {
        if (rec.state !== "waiting" && rec.state !== "recording") return;
        const k = this.kept();
        if (k.current === rec) k.current = null;
        rec.state = "closed";
        for (const path of rec.made.keys()) {
            const file = app.vault.getFileByPath(path);
            // From disk, where the commands write the notes they make: a note being opened in a pane (New event
            // log's) can show the pane's last note in its editor for a moment (OBS-391)
            rec.made.set(path, file ? await app.vault.read(file) : null);
            // Taken back whole
            rec.notes.delete(path);
        }
        const elsewhere = Undo.elsewhere(rec);
        const stepped = (/** @type {string} */ path) => [...rec.steps.values()].some((s) => s.path === path);
        // A write kept out of a note's history reaches its editor a moment after the write on disk: waited for, so a
        // step with no changes there holds the note's length with it, which a ⌘Z after the tab switches away and back
        // is matched by (OBS-395)
        for (const path of rec.quiet.keys()) {
            const file = app.vault.getFileByPath(path);
            if (file && !stepped(path)) await this.caughtUp(file);
        }
        if (elsewhere && !stepped(rec.home)) this.mark(rec, 0);
        // A note open in editing view that has only a write kept out of its history: a step there too, so ⌘Z there
        // reaches the command
        for (const path of rec.quiet.keys()) if (path !== rec.home && !stepped(path)) this.mark(rec, 0, path);
        // Nothing for one ⌘Z to do that ⌘Z doesn't do already: no steps, or one and nothing in other notes
        if (!rec.steps.size || (rec.steps.size === 1 && !elsewhere)) {
            k.records = k.records.filter((r) => r !== rec);
            return;
        }
        // The oldest closed records go past KEEP; open ones stay until they close
        const done = k.records.filter((r) => r.state === "closed" || r.state === "undone");
        const gone = new Set(done.slice(0, Math.max(0, done.length - Undo.KEEP)));
        if (gone.size) k.records = k.records.filter((r) => !gone.has(r));
        if (rec.owed) {
            const walker = rec.owed;
            rec.owed = null;
            rec.state = "undone";
            await this.queue(() => this.takeBack(rec, walker));
        }
    }

    // How much `rec` did outside the note it ran from's own history: other notes written, notes and folders made,
    // moves, and a write kept out of that note's history
    /** @param {Rec} rec @returns {number} */
    static elsewhere(rec) {
        return rec.notes.size - (rec.notes.has(rec.home) ? 1 : 0) + rec.made.size + rec.folders.length + rec.moves.length + (rec.quiet.has(rec.home) ? 1 : 0);
    }

    // The command is about to show another note in the tab of the note it ran from (New event log opens its log
    // there): the step with no changes that close gives that note when the command wrote nothing in it, given now,
    // while it's still open, so ⌘Z back there reaches the command
    leaving() {
        const rec = this.live();
        if (!rec || !Undo.elsewhere(rec) || [...rec.steps.values()].some((s) => s.path === rec.home)) return;
        this.mark(rec, 0);
    }

    // The command opened `file`, a note it made, in `leaf` (ProjectNotes.open, EventLog.open; OBS-392): a step of the
    // record with no changes there, as the note's first history event, so ⌘Z there reaches the command, which hands
    // it to the note the command ran from (handBack). `by`, the class that opened it, opens it again on ⇧⌘Z. `rec` is
    // the record writes go to, unless given (reopen, once the record is closed). A note it didn't make (a log that
    // was there already) gets none, so ⌘Z there acts as ever.
    /** @param {WorkspaceLeaf} leaf @param {TFile} file @param {Opened["by"]} by @param {Rec | null} [rec] @returns {Promise<void>} */
    async opened(leaf, file, by, rec = this.live()) {
        const step = this.kept().step;
        if (!rec || !step || !file?.path || !rec.made.has(file.path)) return;
        const at = await this.showing(file, leaf);
        const cm = /** @type {CmEditor | undefined} */ (at?.view.editor)?.cm;
        if (!cm?.dispatch) return;
        rec.opened = { path: file.path, by, back: false, leaf: null };
        cm.dispatch({ effects: step.of({ id: rec.id, i: rec.next++, f: 0 }), annotations: isolateHistory.of("full") });
    }

    // The tab that shows note `file` in editing view, with its text loaded: `leaf` when it does, else any. Opening a
    // note can finish a moment after openFile or the back button says it has: a plugin that wraps openFile, such as
    // Vertical Tabs, opens it then, and can open it in another tab. Null after OPEN_MS, or at once when `leaf` shows
    // it in reading view.
    /** @param {TFile} file @param {WorkspaceLeaf | null} leaf @returns {Promise<{ leaf: HistoryLeaf, view: MarkdownView } | null>} */
    async showing(file, leaf) {
        const shows = async (/** @type {WorkspaceLeaf | null | undefined} */ l) => {
            const view = /** @type {MarkdownView | undefined} */ (l?.view);
            if (view?.file?.path !== file.path || !view.editor || (view.getMode?.() ?? "source") !== "source") return false;
            return view.editor.getValue() === await app.vault.read(file);
        };
        for (const end = Date.now() + Undo.OPEN_MS; ;) {
            if (await shows(leaf)) return { leaf: /** @type {HistoryLeaf} */ (leaf), view: /** @type {MarkdownView} */ (leaf?.view) };
            for (const l of app.workspace.getLeavesOfType("markdown")) if (await shows(l)) return { leaf: l, view: /** @type {MarkdownView} */ (l.view) };
            const view = /** @type {MarkdownView | undefined} */ (leaf?.view);
            if (Date.now() >= end || (view?.file?.path === file.path && view.getMode?.() === "preview")) return null;
            await new Promise((r) => window.setTimeout(r, 20));
        }
    }

    // A ⌘Z in `view`, in the note `rec` made and opened (opened), reached the command (OBS-392). The note the command
    // ran from is shown again in that tab, as its back button shows it, with its cursor where it was, and the new
    // note leaves the tab's back and forward history. Then ⌘Z is pressed there for you: that note takes the command
    // back through its own history, as the walker (reach), the new note goes to the trash with the rest, and its
    // ⇧⌘Z writes it all again (putBack, which opens the new note again). The press goes through the command's own
    // last step there when that's what its history ends on (New event log's 📝, or leaving's step with no changes);
    // else a step of a new flip is put there and taken back at once, so it waits for ⇧⌘Z, live: with no changes, or,
    // when the command wrote there and Obsidian dropped its history (a sync wrote to it meanwhile, OBS-396) or it
    // wasn't open (a log's day, OBS-422), with what the command wrote (again). The new note is saved first, so
    // whether it changed since is read as its editor has it. When the note the command ran from can't take the press
    // (it's gone, or not shown in editing view, or the command wrote there and its history ends on something else, or
    // its lines changed since), the new note is the walker, as for a ⌘Z in any other note the command wrote (OBS-393).
    /** @param {Rec} rec @param {EditorView} view @returns {Promise<void>} */
    async handBack(rec, view) {
        const o = rec.opened, k = this.kept(), step = k.step;
        if (!o || rec.state !== "closed") return;
        const elsewhere = () => {
            o.back = false;
            this.reach(rec, "undone", o.path);
        };
        const leaf = this.leafOf(view), home = app.vault.getFileByPath(rec.home);
        if (!leaf || !home || !step) return elsewhere();
        await /** @type {MarkdownView} */ (leaf.view).save?.();
        const h = leaf.history, at = (/** @type {HistoryEntry | undefined} */ e) => e?.state?.state?.file;
        const prior = h?.backHistory.at(-1);
        if (h && at(prior) === rec.home && prior?.state?.state?.mode !== "preview") await h.back();
        else await leaf.openFile(home, { state: { mode: "source" }, eState: { focus: true } });
        const shown = await this.showing(home, leaf), cm = /** @type {CmEditor | undefined} */ (shown?.view.editor)?.cm;
        for (const l of new Set([leaf, shown?.leaf])) {
            const lh = /** @type {HistoryLeaf | undefined} */ (l)?.history;
            if (!l || !lh) continue;
            lh.backHistory = lh.backHistory.filter((e) => at(e) !== o.path);
            lh.forwardHistory = lh.forwardHistory.filter((e) => at(e) !== o.path);
            l.trigger("history-change");
        }
        if (!shown || !cm?.dispatch) return elsewhere();
        o.back = true;
        o.leaf = shown.leaf;
        const last = [...rec.steps.entries()].filter(([, s]) => s.path === rec.home && s.done).sort(([a], [b]) => b - a)[0];
        let other = false;
        if (last) {
            k.expect = { view: cm, dir: "undo", rec, i: last[0] };
            try {
                other = undo(cm);
            } finally {
                k.expect = null;
            }
            // A ⌘Z that reached another edit is put back right after (undid)
            await Promise.resolve();
            if (!last[1].done) return;
        }
        const w = rec.notes.get(rec.home);
        if (!w) {
            const f = Undo.flip(rec, "closed");
            cm.dispatch({ effects: step.of({ id: rec.id, i: rec.next++, f }), annotations: isolateHistory.of("full") });
            undo(cm);
        } else if (other || !this.again(rec, shown.view, w)) elsewhere();
    }

    // The note `rec` ran from, shown in `view` with none of the command's steps in its history, though the command
    // wrote there (`w`): its lines go back as they were by an edit kept out of the history, then are written again as
    // a step of a new flip, which is taken back at once, so ⇧⌘Z there writes them, and everything else, again
    // (OBS-396). False when its lines aren't found: they changed since.
    /** @param {Rec} rec @param {MarkdownView} view @param {Wrote} w @returns {boolean} */
    again(rec, view, w) {
        const now = view.editor.getValue(), was = Undo.reapply(now, w.after, w.before);
        if (was === null || was === now) return false;
        this.writeEditor(view, now, was, null);
        this.writeEditor(view, was, now, { id: rec.id, i: rec.next++, f: Undo.flip(rec, "closed") });
        undo(/** @type {CmEditor} */ (view.editor).cm);
        return true;
    }

    // ⇧⌘Z in the note `rec` ran from wrote it all again, after a ⌘Z in the note it made and opened had shown that note
    // (handBack): the new note opens again in the tab it was in, as the command opened it, with a step of `rec`, so
    // ⌘Z there takes it all back again. Not when it wasn't made again (changed since, or something else is there).
    /** @param {Rec} rec @returns {Promise<void>} */
    async reopen(rec) {
        const o = rec.opened, file = o ? app.vault.getFileByPath(o.path) : null;
        if (!o || !file || rec.leftByRedo.has(o.path)) return;
        const leaves = app.workspace.getLeavesOfType("markdown");
        const shows = (/** @type {WorkspaceLeaf} */ l) => /** @type {MarkdownView | undefined} */ (l.view)?.file?.path === rec.home;
        const leaf = o.leaf && leaves.includes(o.leaf) && shows(o.leaf) ? o.leaf : leaves.find(shows) ?? null;
        if (!leaf) return;
        await plainday[o.by]?.open?.(file, leaf);
        await this.opened(leaf, file, o.by, rec);
    }

    // The tab whose editor is `view`
    /** @param {EditorView} view @returns {HistoryLeaf | null} */
    leafOf(view) {
        return app.workspace.getLeavesOfType("markdown").find((l) => /** @type {CmEditor | undefined} */ (/** @type {MarkdownView | undefined} */ (l.view)?.editor)?.cm === view) ?? null;
    }

    // A step with no changes (mark, opened): its changes as JSON are only the note's length
    /** @param {Step} s @returns {boolean} */
    static blank(s) {
        return /^\[\d+\]$/.test(s.fwd);
    }

    // A step of `rec`'s flip `f` with no changes in the editor of note `path` (the one it ran from unless said), when
    // it's open in editing view: the command's own (0) when it wrote nothing there, or a flip that changed nothing
    // there, so a ⌘Z there reaches the flip first
    /** @param {Rec} rec @param {number} f @param {string} [path] */
    mark(rec, f, path = rec.home) {
        const step = this.kept().step, cm = /** @type {CmEditor | undefined} */ (this.sourceView(path)?.editor)?.cm;
        if (!step || !cm?.dispatch) return;
        cm.dispatch({ effects: step.of({ id: rec.id, i: rec.next++, f }), annotations: isolateHistory.of("full") });
    }

    // `job` after the writes before it, one at a time, so a ⇧⌘Z right after a ⌘Z waits for it. While one is queued
    // or running, the vault isn't yet as the record will leave it, so whether a move can go is decided in the job
    // (stopped)
    /** @param {() => Promise<void>} job @returns {Promise<void>} */
    async queue(job) {
        const k = this.kept();
        k.busy = (k.busy ?? 0) + 1;
        const run = k.queue.then(job).catch((e) => console.error("Undo:", e)).finally(() => { k.busy = Math.max(0, (k.busy ?? 1) - 1); });
        k.queue = run;
        await run;
    }

    // A new flip of `rec`, to `side`: its number, for the steps it writes
    /** @param {Rec} rec @param {Side} side @returns {number} */
    static flip(rec, side) {
        rec.flips.push(side);
        return rec.flips.length - 1;
    }

    // ⌘Z in `walker` (a path; the note the command ran from unless said) went back through the command's steps
    // there: what it moved moves back, newest first, each other note goes back as it was before the command, a note
    // made goes to the trash, and then a folder made, once it's empty. A note changed since, there, is left as it
    // is, and named. A note open in editing view gets it as a step of a new flip; the note the command ran from gets
    // one with no changes when nothing in it changes, so a ⌘Z there reaches this flip first. `walker` gets back what
    // was kept out of its history (quiet) out of its history too, when the steps it went through didn't hold it
    // (`quiet`, quietIn). Another note open in editing view whose properties the command changed gets its changes on
    // disk, as its step of the new flip (onDisk, hushed). When something moved can't go back (another note is where
    // it was), nothing changes, and a notice says why.
    /** @param {Rec} rec @param {string} [walker] @param {boolean} [quiet] @returns {Promise<void>} */
    async takeBack(rec, walker = rec.home, quiet = true) {
        const why = this.blocked(rec, "undone");
        if (why) {
            rec.state = "closed";
            this.refuse(rec, why);
            return;
        }
        const skip = rec.leftByRedo, f = Undo.flip(rec, "undone");
        rec.leftByUndo = new Set();
        const keep = (/** @type {string} */ path) => {
            rec.leftByUndo.add(path);
            new Notice(`Undo left ${Undo.nameOf(path)} as it is: changed after ${rec.name}`);
        };
        for (const m of [...rec.moves].reverse()) walker = await this.move(rec, m.to, m.from, walker);
        if (quiet) await this.hushed(rec, walker, "undone");
        for (const [path, w] of rec.notes) {
            if (path === walker) continue;
            if (skip.has(path)) { rec.leftByUndo.add(path); continue; }
            if (this.onDisk(rec, path)) { await this.hushed(rec, path, "undone", f); continue; }
            if (!(await this.safely(() => this.reapplyIn(path, w.after, w.before, rec, f)))) keep(path);
        }
        if (walker !== rec.home && !rec.notes.has(rec.home)) this.mark(rec, f);
        for (const [path, text] of rec.made) {
            const file = app.vault.getFileByPath(path);
            if (!file) continue;
            if (skip.has(path)) { rec.leftByUndo.add(path); continue; }
            const trashed = await this.safely(async () => {
                if (text === null || (await plainday.TaskIds.readNow(file)) !== text) return false;
                await app.fileManager.trashFile(file);
                return true;
            });
            if (!trashed) keep(path);
        }
        for (const path of [...rec.folders].reverse()) {
            const folder = app.vault.getFolderByPath(path);
            if (!folder || folder.children.length) continue;
            try {
                await app.fileManager.trashFile(folder);
            } catch (e) {
                console.error(`Undo: couldn't remove the folder ${path}`, e);
            }
        }
    }

    // ⇧⌘Z in `walker` reached the command's first step there, or a ⌘Z there reached a flip that took it back: the
    // folders it made are made again, what it moved moves again, the notes it made are made again, as it left them,
    // and each other note the undo put back gets the command's changes again, as takeBack writes them. A note changed
    // since the undo, there, is left as it is, and named. When something can't move again (another note is where it
    // went), nothing changes, and a notice says why. `quiet` as for takeBack.
    /** @param {Rec} rec @param {string} [walker] @param {boolean} [quiet] @returns {Promise<void>} */
    async putBack(rec, walker = rec.home, quiet = true) {
        const why = this.blocked(rec, "closed");
        if (why) {
            rec.state = "undone";
            this.refuse(rec, why);
            return;
        }
        const skip = rec.leftByUndo, f = Undo.flip(rec, "closed");
        rec.leftByRedo = new Set();
        const keep = (/** @type {string} */ path) => {
            rec.leftByRedo.add(path);
            new Notice(`Redo left ${Undo.nameOf(path)} as it is: changed since the undo`);
        };
        /** @type {Set<string>} */
        const fresh = new Set();
        for (const path of rec.folders) {
            if (app.vault.getFolderByPath(path)) continue;
            try {
                await app.vault.createFolder(path);
                fresh.add(path);
            } catch (e) {
                if (!app.vault.getFolderByPath(path)) console.error(`Undo: couldn't make the folder ${path} again`, e);
            }
        }
        for (const m of rec.moves) walker = await this.move(rec, m.from, m.to, walker);
        for (const [path, text] of rec.made) {
            if (skip.has(path) || text === null) { rec.leftByRedo.add(path); continue; }
            const there = app.vault.getAbstractFileByPath(path);
            // Another plugin made the folder's note as the folder was made again (Folder Notes): it's blank, and
            // takes the note's text
            const blank = there && fresh.has(path.slice(0, path.lastIndexOf("/"))) && !(await app.vault.read(/** @type {TFile} */ (there))).trim();
            if (there && !blank) { keep(path); continue; }
            if (!(await this.safely(async () => { await this.makeAgain(path, text, blank ? /** @type {TFile} */ (there) : null); return true; }))) { keep(path); continue; }
            const look = rec.looks.get(path), file = app.vault.getFileByPath(path);
            if (look && file) await this.safely(async () => { await plainday.ProjectNotes?.look?.(file, look); return true; });
        }
        if (quiet) await this.hushed(rec, walker, "closed");
        for (const [path, w] of rec.notes) {
            if (path === walker) continue;
            if (skip.has(path)) { rec.leftByRedo.add(path); continue; }
            if (this.onDisk(rec, path)) { await this.hushed(rec, path, "closed", f); continue; }
            if (!(await this.safely(() => this.reapplyIn(path, w.before, w.after, rec, f)))) keep(path);
        }
        if (walker !== rec.home && !rec.notes.has(rec.home)) this.mark(rec, f);
        // A ⌘Z in the note it made and opened showed the note it ran from: ⇧⌘Z there opens it again (OBS-392)
        const back = !!rec.opened?.back;
        if (rec.opened) rec.opened.back = false;
        if (back && walker === rec.home) await this.reopen(rec);
    }

    // Why what `rec` moved can't be taken to `side` (undone: back where it was; closed: where the command put it),
    // or null when it can: each move, in the order it's made, finds what it moves where it was left, and nothing
    // of that name (in any case) where it goes
    /** @param {Rec} rec @param {Side} side @returns {string | null} */
    blocked(rec, side) {
        if (!rec.moves.length) return null;
        const steps = side === "undone" ? [...rec.moves].reverse().map((m) => ({ at: m.to, to: m.from })) : rec.moves.map((m) => ({ at: m.from, to: m.to }));
        /** @type {Map<string, boolean>} */
        const sim = new Map();
        const has = (/** @type {string} */ p) => sim.get(p.toLowerCase()) ?? !!(app.vault.getAbstractFileByPathInsensitive?.(p) ?? app.vault.getAbstractFileByPath(p));
        const dir = (/** @type {string} */ p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "The vault");
        const kind = (/** @type {string} */ p) => (p.endsWith(".md") ? "note" : "folder");
        for (const { at, to } of steps) {
            if (!has(at)) return `${Undo.nameOf(at)} isn't where ${rec.name} ${side === "undone" ? "left" : "found"} it`;
            if (has(to)) return `${dir(to)} already has a ${kind(to)} named ${Undo.nameOf(to)}`;
            sim.set(at.toLowerCase(), false);
            sim.set(to.toLowerCase(), true);
        }
        return null;
    }

    // `rec` can't be taken back or written again: why, in a notice, once a press
    /** @param {Rec} rec @param {string} why */
    refuse(rec, why) {
        const k = this.kept(), now = Date.now();
        if (k.refused?.id === rec.id && now - k.refused.at < 1000) return;
        k.refused = { id: rec.id, at: now };
        new Notice(`${rec.state === "closed" ? "Undo" : "Redo"} left ${rec.name} as it is: ${why}`);
    }

    // What's at `at` (a note, or a folder) moved to `to`, its open editors saved first, or the move reads them again
    // from disk; the record's paths go with it, and the folder watcher leaves what moved alone (the record puts its
    // `parent` back). Returns `walker`'s path once it's moved.
    /** @param {Rec} rec @param {string} at @param {string} to @param {string} walker @returns {Promise<string>} */
    async move(rec, at, to, walker) {
        const file = app.vault.getAbstractFileByPath(at);
        if (!file) return walker;
        for (const leaf of app.workspace.getLeavesOfType("markdown")) {
            const view = /** @type {MarkdownView} */ (leaf.view);
            if (view?.file && Undo.under(view.file.path, at)) await view.save?.();
        }
        await app.fileManager.renameFile(file, to);
        Undo.repath(rec, at, to);
        const queue = /** @type {{ queue?: Map<TAbstractFile, string> } | undefined} */ (plainday.SyncArea)?.queue;
        if (queue) for (const f of [...queue.keys()]) if (Undo.under(f.path, to)) queue.delete(f);
        return Undo.moved(walker, at, to);
    }

    // Note `path` taken to `side` on disk, never in its editor: right after a move, Obsidian reads the open note from
    // disk again, and would take back a write made only in its editor; and it refuses an edit to a note's properties
    // in its editor while a cursor sits in them (OBS-395). With no flip `f`: the note the ⌘Z or ⇧⌘Z went through,
    // whose own steps don't hold what was kept out of its history (quiet), which follows out of its history too.
    // With `f`: another note open in editing view whose properties the command changed (onDisk), which takes all
    // the command's changes there, as a step of flip `f`: the edit Obsidian makes as it hands the write to the
    // editor (hushing), or a step with no changes when it makes none (mark). Either way the editor has it before
    // the next note is written. A note changed there since is left as it is, with a notice.
    /** @param {Rec} rec @param {string} path @param {Side} side @param {number | null} [f] @returns {Promise<void>} */
    async hushed(rec, path, side, f = null) {
        const w = f === null ? rec.quiet.get(path) : rec.notes.get(path);
        if (!w) return;
        const [from, to] = side === "undone" ? [w.after, w.before] : [w.before, w.after];
        const view = this.sourceView(path), file = app.vault.getFileByPath(path);
        if (!file) return;
        if (view) await view.save?.();
        /** @type {StepRef | null} */
        const ref = f === null ? null : { id: rec.id, i: rec.next++, f };
        let ok = true;
        const wrote = await this.safely(async () => {
            await this.hushing(file, view, () => app.vault.process(file, (now) => {
                const next = Undo.reapply(now, from, to);
                if (next === null) ok = false;
                return next ?? now;
            }), ref);
            return true;
        });
        if (view) await this.caughtUp(file);
        const k = this.kept();
        if (ref && k.hush?.ref === ref) k.hush.ref = null;
        if (wrote && ok) {
            if (f !== null && ref && !rec.steps.has(ref.i)) this.mark(rec, f, path);
            return;
        }
        (side === "undone" ? rec.leftByUndo : rec.leftByRedo).add(path);
        new Notice(`${side === "undone" ? "Undo" : "Redo"} left ${Undo.nameOf(path)} as it is: changed ${side === "undone" ? `after ${rec.name}` : "since the undo"}`);
    }

    // Until `file`'s editor shows what's on disk, or HUSH_MS: Obsidian hands a write on disk to the editor a moment
    // after it
    /** @param {TFile} file @returns {Promise<void>} */
    async caughtUp(file) {
        const lf = (/** @type {string} */ t) => t.replace(/\r\n/g, "\n");
        for (const end = Date.now() + Undo.HUSH_MS; Date.now() < end; await new Promise((r) => window.setTimeout(r, 20))) {
            const view = this.sourceView(file.path);
            if (!view || lf(view.editor.getValue()) === lf(await app.vault.read(file))) return;
        }
    }

    // A note's properties, as written at its top, or "" when it has none
    /** @param {string} text @returns {string} */
    static properties(text) {
        return /^---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$)/.exec(text)?.[0] ?? "";
    }

    // Note `path` is open in editing view, and `rec` changed its properties there: a ⌘Z or ⇧⌘Z in another note writes
    // the command's changes there on disk (hushed), never in its editor, which Obsidian refuses while a cursor sits in
    // the properties (OBS-395)
    /** @param {Rec} rec @param {string} path @returns {boolean} */
    onDisk(rec, path) {
        const w = rec.notes.get(path);
        return !!w && Undo.properties(w.before) !== Undo.properties(w.after) && !!this.sourceView(path);
    }

    // Note `path` is open in editing view, and what `rec` wrote there is only what it kept out of its history: a note
    // the command moved, whose `parent` the folder watcher set (OBS-391)
    /** @param {Rec} rec @param {string} path @returns {boolean} */
    onlyQuiet(rec, path) {
        const q = rec.quiet.get(path), w = rec.notes.get(path);
        return !!q && !!w && q.before === w.before && q.after === w.after && !!this.sourceView(path);
    }

    // `write`'s answer, or false when it fails, logged: one note that can't be written never stops the others
    /** @param {() => Promise<boolean>} write @returns {Promise<boolean>} */
    async safely(write) {
        try {
            return await write();
        } catch (e) {
            console.error("Undo:", e);
            return false;
        }
    }

    // Note `path` made again with `text`, whole, as the command left it, or `blank` (a note another plugin just made
    // there) given it: Templater's trigger and Plainday's finisher for new periodic notes leave it alone, as they
    // leave a note Plainday is making (PeriodicNotes)
    /** @param {string} path @param {string} text @param {TFile | null} [blank] @returns {Promise<void>} */
    async makeAgain(path, text, blank = null) {
        const notes = plainday.PeriodicNotes;
        notes?.hold?.(path);
        const making = blank ? app.vault.modify(blank, text).then(() => blank) : app.vault.create(path, text);
        notes?.making?.set(path, making);
        try {
            await making;
        } finally {
            window.setTimeout(() => { if (notes?.making?.get(path) === making) notes.making.delete(path); }, 1500);
        }
    }

    // Note `path` with the changes that turned `from` into `to` made in it (reapply), as a step of `rec`'s flip `f`:
    // through its editor when it's open in editing view, so its cursor and folds stay; else through the vault. False
    // when the note is gone, or changed where those changes go. The note the command ran from gets a step with no
    // changes when nothing in it changes.
    /** @param {string} path @param {string} from @param {string} to @param {Rec} rec @param {number} f @returns {Promise<boolean>} */
    async reapplyIn(path, from, to, rec, f) {
        const file = app.vault.getFileByPath(path);
        if (!file) return false;
        const view = this.sourceView(path);
        let ok = true;
        if (view) {
            const now = view.editor.getValue(), next = Undo.reapply(now, from, to);
            if (next === null) return false;
            if (next !== now) this.writeEditor(view, now, next, { id: rec.id, i: rec.next++, f });
            else if (path === rec.home) this.mark(rec, f);
        } else {
            await app.vault.process(file, (now) => {
                const next = Undo.reapply(now, from, to);
                if (next === null) ok = false;
                return next ?? now;
            });
        }
        plainday.TaskIds?.touched?.(file);
        return ok;
    }

    // `view`'s note from `now` to `next`, changing only the span that differs (as Schedule.rewrite does), tagged as
    // Undo's own (OWN) and carrying step `ref`. It's an edit of its own in that note's history, after the command's
    // write there: a ⌘Z there takes it back, which flips the record again. Kept out of the history, it would leave
    // that write's place in the history pointing at text that's gone, and a ⌘Z there would garble the line. With no
    // `ref`, it's kept out of the history: what the command kept out of it (hushed).
    /** @param {MarkdownView} view @param {string} now @param {string} next @param {StepRef | null} ref */
    writeEditor(view, now, next, ref) {
        let s = 0;
        while (s < now.length && s < next.length && now[s] === next[s]) s++;
        let e = 0;
        while (e < now.length - s && e < next.length - s && now[now.length - 1 - e] === next[next.length - 1 - e]) e++;
        // Never split an emoji's two halves
        if (s > 0 && /[\uDC00-\uDFFF]/.test(now[s] ?? "")) s--;
        if (e > 0 && /[\uD800-\uDBFF]/.test(now[now.length - e - 1] ?? "")) e--;
        const insert = next.slice(s, next.length - e), cm = /** @type {CmEditor} */ (view.editor).cm, step = this.kept().step;
        if (cm?.dispatch) {
            const history = ref ? isolateHistory.of("full") : Transaction.addToHistory.of(false);
            cm.dispatch({ changes: { from: s, to: now.length - e, insert }, effects: step && ref ? step.of(ref) : [], annotations: [Transaction.userEvent.of(Undo.OWN), history] });
        } else {
            view.editor.replaceRange(insert, view.editor.offsetToPos(s), view.editor.offsetToPos(now.length - e), Undo.OWN);
        }
    }

    // ---------------------------------------------------------------- the editor extension

    // The step an edit carries, from its effects, or for a ⌘Z or ⇧⌘Z whose history lost them, by its changes
    // among the records' steps in its note. Null for any other edit. CheckOff asks it, to stay out of an undo or a
    // redo that takes back a record.
    /** @param {Transaction} tr @returns {Found | null} */
    stepOf(tr) {
        if (this.found.has(tr)) return this.found.get(tr) ?? null;
        const got = this.findStep(tr);
        this.found.set(tr, got);
        return got;
    }

    // stepOf's search
    /** @param {Transaction} tr @returns {Found | null} */
    findStep(tr) {
        const k = this.kept();
        if (!k.step) return null;
        const ev = tr.annotation(Transaction.userEvent);
        for (const e of tr.effects) {
            if (!e.is(k.step)) continue;
            const rec = this.recOf(e.value, !Undo.undoing(ev));
            return rec ? { rec, i: e.value.i } : null;
        }
        if (!Undo.undoing(ev)) return null;
        const path = tr.startState.field(editorInfoField, false)?.file?.path;
        if (!path) return null;
        const json = JSON.stringify(tr.changes.toJSON()), back = ev.startsWith("undo");
        for (let r = k.records.length - 1; r >= 0; r--) {
            const rec = k.records[r];
            // A ⌘Z reaches the latest step that's done, a ⇧⌘Z the earliest that isn't
            const order = [...rec.steps.keys()].sort((x, y) => (back ? y - x : x - y));
            for (const i of order) {
                const s = rec.steps.get(i);
                if (s.path === path && (back ? s.done && s.inv === json : !s.done && s.fwd === json)) return { rec, i };
            }
        }
        return null;
    }

    // The record a tick started (the extender): its first step, on the tick's own edit. CheckOff runs its jobs for
    // the tick within it.
    /** @param {Transaction} tr @returns {Rec | null} */
    tickOf(tr) {
        const ev = tr.annotation(Transaction.userEvent);
        if (Undo.undoing(ev)) return null;
        const got = this.stepOf(tr);
        return got && got.i === 0 && got.rec.name === Undo.TICK ? got.rec : null;
    }

    // What an edit takes on before it's made: a step of the record writes go to, for the system's edit in the note it
    // ran from, or in another note the record holds a write in (Schedule.rewrite tells it first, OBS-393); or the
    // first step of a new record, for a tick CheckOff follows. Never an edit tagged "set": that's one from outside
    // this editor (Sync, the vault, the same note in a second pane, whose copy of a step would be a step in another
    // editor's history, which this one's ⌘Z can't reach). Each its own history event. Obsidian runs this two or three
    // times for one edit, so an edit that has a step already gets nothing more. Undo's own writes, which carry their
    // step, and an edit kept out of the history, get none. A ⌘Z or ⇧⌘Z that found its step by its changes alone
    // (stepOf: Obsidian kept the note's history as JSON, which drops a step) gets that step back, so CodeMirror keeps
    // it for the press the other way: a step with no changes would otherwise leave ⇧⌘Z nothing to redo (OBS-394).
    /** @param {Transaction} tr @returns {TransactionSpec | null} */
    extend(tr) {
        const k = this.kept(), step = k.step;
        if (!step) return null;
        const ev = tr.annotation(Transaction.userEvent);
        if (Undo.undoing(ev)) {
            if (tr.effects.some((e) => e.is(step))) return null;
            const got = this.stepOf(tr), s = got?.rec.steps.get(got.i);
            return got && s ? { effects: step.of({ id: got.rec.id, i: got.i, f: s.flip }) } : null;
        }
        if (!tr.docChanged) return null;
        // Made again with its step: kept an event of its own
        if (tr.effects.some((e) => e.is(step))) return tr.annotation(isolateHistory) === "full" ? null : { annotations: isolateHistory.of("full") };
        if (ev === Undo.OWN || tr.annotation(Transaction.addToHistory) === false) return null;
        const file = tr.startState.field(editorInfoField, false)?.file;
        if (!file) return null;
        // A command's write to this note from outside its editor (frontMatter): kept out of its history. An undo's
        // write there (hushed, for another note) is the flip's step there (OBS-395).
        const hush = k.hush;
        if (hush && hush.path === file.path && Date.now() < hush.until && (ev === undefined || Undo.is(ev, "set"))) {
            return hush.ref ? { effects: step.of(hush.ref), annotations: isolateHistory.of("full") } : { annotations: Transaction.addToHistory.of(false) };
        }
        const rec = this.live();
        /** @type {StepRef | null} */
        let ref = null;
        if (rec && (rec.home === file.path || rec.notes.has(file.path)) && Undo.is(ev, Undo.ORIGIN)) ref = { id: rec.id, i: rec.next++, f: 0 };
        else if (plainday.CheckOff?.ticks?.(tr, file)) ref = { id: ++k.seq, i: 0, f: 0, tick: file.path };
        return ref ? { effects: step.of(ref), annotations: isolateHistory.of("full") } : null;
    }

    // After the edits: each step made is noted with its note, its flip and its changes, and the command's own with
    // the note's text before and after it; a ⌘Z or ⇧⌘Z of a step goes on to the record's other steps there (chain),
    // and at the first takes back the other notes, or writes them again
    /** @param {ViewUpdate} u */
    listen(u) {
        const step = this.kept().step;
        if (!step) return;
        for (const tr of u.transactions) {
            const ev = tr.annotation(Transaction.userEvent);
            if (Undo.undoing(ev)) { this.undid(tr, u.view, ev.startsWith("undo") ? "undo" : "redo"); continue; }
            for (const e of tr.effects) {
                if (!e.is(step)) continue;
                const rec = this.recOf(e.value, true);
                const path = tr.startState.field(editorInfoField, false)?.file?.path;
                if (!rec || !path) continue;
                const f = e.value.f ?? 0;
                // The write the hush waited for is made: one step, so a later edit from outside isn't another
                const hush = this.kept().hush;
                if (hush?.ref?.id === rec.id && hush.ref.i === e.value.i) hush.ref = null;
                rec.next = Math.max(rec.next, e.value.i + 1);
                rec.steps.set(e.value.i, { path, flip: f, fwd: JSON.stringify(tr.changes.toJSON()), inv: JSON.stringify(tr.changes.invert(tr.startState.doc).toJSON()), done: true });
                if (!f && tr.docChanged) Undo.note(rec, path, tr.startState.doc.toString(), tr.state.doc.toString());
            }
        }
    }

    // A ⌘Z (`dir` "undo") or ⇧⌘Z in `view`. A step that isn't the first of its flip in its note sends the next one;
    // the first takes back the other notes, or for ⇧⌘Z writes them again before the steps after it (reach). When the
    // next one the chain sent reaches an edit that isn't the record's (something came between its steps), that edit
    // is put back and the chain stops: the put-back changes nothing and sends nothing, so two records whose steps
    // alternate in one note go back a step a press, and never run on. No press sends more than MAX_CHAIN.
    /** @param {Transaction} tr @param {EditorView} view @param {"undo" | "redo"} dir */
    undid(tr, view, dir) {
        const k = this.kept();
        if (k.reversing) return;
        const ex = k.expect, got = this.stepOf(tr);
        const sent = !!ex && ex.view === view;
        k.chained = sent ? k.chained + 1 : 0;
        if (sent) {
            k.expect = null;
            if (!got || got.rec !== ex.rec || got.i !== ex.i) {
                void Promise.resolve().then(() => {
                    k.reversing = true;
                    try {
                        (dir === "undo" ? redo : undo)(view);
                    } finally {
                        k.reversing = false;
                    }
                });
                return;
            }
        }
        if (!got) return;
        const { rec, i } = got, s = rec.steps.get(i);
        if (!s) return;
        s.done = dir === "redo";
        // This note's steps of the same flip, in order
        const order = [...rec.steps.keys()].filter((j) => rec.steps.get(j).path === s.path && rec.steps.get(j).flip === s.flip).sort((x, y) => x - y);
        const side = rec.flips[s.flip] ?? "closed";
        if (dir === "undo") {
            const before = order.filter((j) => j < i && rec.steps.get(j).done).pop();
            if (before !== undefined) return this.chain(view, "undo", rec, before);
            const target = side === "closed" ? "undone" : "closed";
            if (this.stopped(rec, target, view, order.filter((j) => !rec.steps.get(j).done), "redo")) return;
            // In a note the command made and opened, the note it ran from takes the press (OBS-392)
            if (target === "undone" && rec.state === "closed" && rec.opened?.path === s.path && s.path !== rec.home) {
                void this.queue(() => this.handBack(rec, view));
                return;
            }
            return this.reach(rec, target, s.path, this.quietIn(rec, s));
        }
        if (i === order[0]) {
            if (this.stopped(rec, side, view, [i], "undo")) return;
            this.reach(rec, side, s.path, this.quietIn(rec, s));
        }
        const after = order.find((j) => j > i && !rec.steps.get(j).done);
        if (after !== undefined) this.chain(view, "redo", rec, after);
    }

    // A ⌘Z or ⇧⌘Z in `view` went through `rec`'s steps `went` there, to take the record to `target`, and what it
    // moved can't go there (blocked): the steps are put back as they were (`back`, the other way), so nothing
    // changes in any note, and a notice says why. False when it can go, or the record is there already or still
    // being written, or a take-back or write-again is still under way (busy): the vault isn't as it will be, and
    // takeBack or putBack decide for themselves once it's done.
    /** @param {Rec} rec @param {Side} target @param {EditorView} view @param {number[]} went @param {"undo" | "redo"} back @returns {boolean} */
    stopped(rec, target, view, went, back) {
        if (rec.state === target || (rec.state !== "closed" && rec.state !== "undone") || this.kept().busy) return false;
        const why = this.blocked(rec, target);
        if (!why) return false;
        this.refuse(rec, why);
        for (const j of went) rec.steps.get(j).done = back === "redo";
        void Promise.resolve().then(() => {
            const k = this.kept();
            k.reversing = true;
            try {
                for (let n = 0; n < went.length; n++) (back === "redo" ? redo : undo)(view);
            } finally {
                k.reversing = false;
            }
        });
        return true;
    }

    // Whether the steps a ⌘Z or ⇧⌘Z went through in a note, ending at `s`, left out what the record kept out of that
    // note's history (quiet): the command's own (flip 0), or a later flip's step with no changes in a note whose only
    // write that is (onlyQuiet), given when the flip's write there made no edit (hushed; OBS-395)
    /** @param {Rec} rec @param {Step} s @returns {boolean} */
    quietIn(rec, s) {
        return !s.flip || (Undo.blank(s) && this.onlyQuiet(rec, s.path));
    }

    // A ⌘Z or ⇧⌘Z in note `walker` went through a flip's steps there, which leaves that note `side`: every other note
    // follows (takeBack, putBack). While the command still writes, a ⌘Z is owed until it's done, and a ⇧⌘Z cancels
    // it. When the record is there already, only that note has caught up, and the next flip writes it again. `quiet`:
    // the steps it went through didn't hold what was kept out of its history (quietIn), so that follows too.
    /** @param {Rec} rec @param {Side} side @param {string} walker @param {boolean} [quiet] */
    reach(rec, side, walker, quiet = true) {
        if (rec.state === "waiting" || rec.state === "recording") {
            rec.owed = side === "undone" ? walker : null;
            return;
        }
        if (rec.state === side) {
            (side === "undone" ? rec.leftByUndo : rec.leftByRedo).delete(walker);
            return;
        }
        rec.state = side;
        void this.queue(() => (side === "undone" ? this.takeBack(rec, walker, quiet) : this.putBack(rec, walker, quiet)));
    }

    // The next ⌘Z or ⇧⌘Z of a record's steps, once this edit is made, expecting its step `i`
    /** @param {EditorView} view @param {"undo" | "redo"} dir @param {Rec} rec @param {number} i */
    chain(view, dir, rec, i) {
        if (this.kept().chained >= Undo.MAX_CHAIN) return;
        void Promise.resolve().then(() => {
            const k = this.kept();
            k.expect = { view, dir, rec, i };
            try {
                (dir === "undo" ? undo : redo)(view);
            } finally {
                k.expect = null;
            }
        });
    }

    async invoke() {
        // The handles live on window, so a second run undoes the first
        this.deconstructor();
        const k = this.kept(), ws = app.workspace;
        // One step type for as long as Obsidian runs, so a reload of Plainday still matches the steps in the
        // notes' histories
        k.step ??= /** @type {StateEffectType<StepRef>} */ (StateEffect.define());
        const step = k.step;
        // Records kept by a Plainday from before OBS-393 never kept the text of the note the command ran from: let go,
        // so ⌘Z takes back only the note you're on, as after a restart
        k.records = k.records.filter((r) => Array.isArray(r.flips));
        // Records kept by a Plainday from before OBS-391 moved nothing and kept nothing out of a note's history
        for (const r of k.records) {
            r.moves ??= [];
            r.quiet ??= new Map();
            r.looks ??= new Map();
            // and opened none (OBS-392)
            r.opened ??= null;
        }
        // One registered slot per load of Plainday; a rerun swaps what's in it
        const slot = k.slot && ws.editorExtensions?.includes?.(k.slot) ? k.slot : null;
        k.slot = slot ?? [];
        if (!slot) plainday.plugin.registerEditorExtension(k.slot);
        // A bug here must never stop an edit: it's logged, and the edit goes ahead as it would
        const safe = (/** @type {() => void} */ fn) => { try { fn(); } catch (e) { console.error("Undo:", e); } };
        k.slot.length = 0;
        k.slot.push(
            EditorState.transactionExtender.of((tr) => { let out = null; safe(() => { out = this.extend(tr); }); return out; }),
            // ⌘Z and ⇧⌘Z carry the step they take back
            invertedEffects.of((tr) => tr.effects.filter((e) => e.is(step))),
            EditorView.updateListener.of((u) => safe(() => this.listen(u))),
        );
        ws.updateOptions();
    }

    deconstructor() {
        const k = /** @type {KeptWindow} */ (window).pmUndo;
        if (!k?.slot) return;
        // The slot stays registered for the next run to fill; the records and the step type stay too
        k.slot.length = 0;
        k.current = null;
        app.workspace.updateOptions();
    }
}
