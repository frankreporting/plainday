import { editorInfoField, MarkdownView, Notice } from "obsidian";
import { EditorView } from "@codemirror/view";
import { EditorState, StateEffect, Transaction } from "@codemirror/state";
import { invertedEffects, isolateHistory, redo, undo } from "@codemirror/commands";
import { app, plainday } from "../host.js";

/** @import { TFile } from "obsidian" */
/** @import { Extension, StateEffectType, TransactionSpec } from "@codemirror/state" */
/** @import { ViewUpdate } from "@codemirror/view" */
/** @import { CmEditor } from "../host.js" */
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
 * Where a record is once it's done: closed (what the command wrote is there) or undone
 * @typedef {"closed" | "undone"} Side
 *
 * A command's record (OBS-390): its name for a notice, the note it ran from (`home`, a path), and where it is:
 * waiting for its date box to be answered, recording, closed (⌘Z takes it back), or undone (⇧⌘Z writes it again).
 * `paused` counts the questions up meanwhile. `steps`: its edits in the notes open in editing view, by the order
 * they were made in, across notes; `flips`: where each flip left the record, the command's own (0) first;
 * `notes`: what it wrote in each note; `made`: the notes it made, with their text once it was done (null until then);
 * `folders`: the folders it made, in order. `leftByUndo`: the notes the last undo left as they were, which the next
 * redo leaves too; `leftByRedo` the other way. `owed`: the note a ⌘Z went back through while the command was still
 * writing, which takes the rest back once it closes; null when none.
 * @typedef {{
 *   id: number, name: string, home: string, state: "waiting" | "recording" | Side,
 *   started: number, paused: number, next: number,
 *   steps: Map<number, Step>, flips: Side[], notes: Map<string, Wrote>, made: Map<string, string | null>, folders: string[],
 *   leftByUndo: Set<string>, leftByRedo: Set<string>, owed: string | null,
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
 * it's putting back an edit it reached by mistake, and the queue its writes wait in.
 * @typedef {{
 *   step?: StateEffectType<StepRef>, records: Rec[], slot?: Extension[], current: Rec | null, seq: number,
 *   expect: Expect | null, chained: number, reversing: boolean, queue: Promise<unknown>,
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
    //   - Which runs make a record: Schedule and Due date (COMMANDS), from the palette, a hotkey, the phone's toolbar
    //     or the Task menu, from your answer in their date box to their last write; a tick CheckOff follows (a
    //     click, ⌘⏎, typing, Task Status's menu, the Task menu's Complete and Cancel), from the tick to the last
    //     job CheckOff runs for it; and the answer to a [>] box's question. Nothing is recorded while a box or a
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
    static COMMANDS = { Schedule: "Schedule", DueDate: "Due date" };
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
        const rec = { id: id ?? ++k.seq, name, home, state, started: Date.now(), paused: 0, next: 0, steps: new Map(), flips: ["closed"], notes: new Map(), made: new Map(), folders: [], leftByUndo: new Set(), leftByRedo: new Set(), owed: null };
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
    // COMMANDS runs with a record, which waits until its date box is answered (answered) and closes once `run` is
    // done, its date box's work included. Any other runs as it is, and so does one Undo can't keep a record for.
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
        return this.within(this.open(name, home, "waiting"), run, true);
    }

    // `run`, recorded as `name` from `file`, from now on: an answer to one of CheckOff's questions
    /** @template T @param {string} name @param {TFile} file @param {() => Promise<T>} run @returns {Promise<T>} */
    async record(name, file, run) {
        return this.within(this.open(name, file.path, "recording"), run, true);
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
    /** @param {Rec} rec @param {string} path @param {string} before @param {string} after */
    static note(rec, path, before, after) {
        const had = rec.notes.get(path);
        if (had) had.after = after;
        else rec.notes.set(path, { before, after });
    }

    // A note the command made (PeriodicNotes, AddTaskNote): its text is read once the command is done
    /** @param {TFile | null | undefined} file */
    made(file) {
        const rec = this.live();
        if (rec && file?.path && file.path !== rec.home) rec.made.set(file.path, null);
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
            rec.made.set(path, file ? await plainday.TaskIds.readNow(file) : null);
            // Taken back whole
            rec.notes.delete(path);
        }
        const elsewhere = rec.notes.size - (rec.notes.has(rec.home) ? 1 : 0) + rec.made.size + rec.folders.length;
        if (elsewhere && ![...rec.steps.values()].some((s) => s.path === rec.home)) this.mark(rec, 0);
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

    // A step of `rec`'s flip `f` with no changes in the editor of the note it ran from, when it's open in editing
    // view: the command's own (0) when it wrote nothing there, or a flip that changed nothing there, so a ⌘Z there
    // reaches the flip first
    /** @param {Rec} rec @param {number} f */
    mark(rec, f) {
        const step = this.kept().step, cm = /** @type {CmEditor | undefined} */ (this.sourceView(rec.home)?.editor)?.cm;
        if (!step || !cm?.dispatch) return;
        cm.dispatch({ effects: step.of({ id: rec.id, i: rec.next++, f }), annotations: isolateHistory.of("full") });
    }

    // `job` after the writes before it, one at a time, so a ⇧⌘Z right after a ⌘Z waits for it
    /** @param {() => Promise<void>} job @returns {Promise<void>} */
    async queue(job) {
        const k = this.kept();
        const run = k.queue.then(job).catch((e) => console.error("Undo:", e));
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
    // there: each other note goes back as it was before the command, a note made goes to the trash, and then a
    // folder made, once it's empty. A note changed since, there, is left as it is, and named. A note open in editing
    // view gets it as a step of a new flip; the note the command ran from gets one with no changes when nothing in it
    // changes, so a ⌘Z there reaches this flip first.
    /** @param {Rec} rec @param {string} [walker] @returns {Promise<void>} */
    async takeBack(rec, walker = rec.home) {
        const skip = rec.leftByRedo, f = Undo.flip(rec, "undone");
        rec.leftByUndo = new Set();
        const keep = (/** @type {string} */ path) => {
            rec.leftByUndo.add(path);
            new Notice(`Undo left ${Undo.nameOf(path)} as it is: changed after ${rec.name}`);
        };
        for (const [path, w] of rec.notes) {
            if (path === walker) continue;
            if (skip.has(path)) { rec.leftByUndo.add(path); continue; }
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
    // folders and notes it made are made again, as it left them, and each other note the undo put back gets the
    // command's changes again, as takeBack writes them. A note changed since the undo, there, is left as it is, and
    // named.
    /** @param {Rec} rec @param {string} [walker] @returns {Promise<void>} */
    async putBack(rec, walker = rec.home) {
        const skip = rec.leftByUndo, f = Undo.flip(rec, "closed");
        rec.leftByRedo = new Set();
        const keep = (/** @type {string} */ path) => {
            rec.leftByRedo.add(path);
            new Notice(`Redo left ${Undo.nameOf(path)} as it is: changed since the undo`);
        };
        for (const path of rec.folders) {
            if (app.vault.getFolderByPath(path)) continue;
            try {
                await app.vault.createFolder(path);
            } catch (e) {
                if (!app.vault.getFolderByPath(path)) console.error(`Undo: couldn't make the folder ${path} again`, e);
            }
        }
        for (const [path, text] of rec.made) {
            if (skip.has(path) || text === null) { rec.leftByRedo.add(path); continue; }
            if (app.vault.getAbstractFileByPath(path)) { keep(path); continue; }
            if (!(await this.safely(async () => { await this.makeAgain(path, text); return true; }))) keep(path);
        }
        for (const [path, w] of rec.notes) {
            if (path === walker) continue;
            if (skip.has(path)) { rec.leftByRedo.add(path); continue; }
            if (!(await this.safely(() => this.reapplyIn(path, w.before, w.after, rec, f)))) keep(path);
        }
        if (walker !== rec.home && !rec.notes.has(rec.home)) this.mark(rec, f);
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

    // Note `path` made again with `text`, whole, as the command left it: Templater's trigger and Plainday's
    // finisher for new periodic notes leave it alone, as they leave a note Plainday is making (PeriodicNotes)
    /** @param {string} path @param {string} text @returns {Promise<void>} */
    async makeAgain(path, text) {
        const notes = plainday.PeriodicNotes;
        notes?.hold?.(path);
        const making = app.vault.create(path, text);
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
    // that write's place in the history pointing at text that's gone, and a ⌘Z there would garble the line.
    /** @param {MarkdownView} view @param {string} now @param {string} next @param {StepRef} ref */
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
            cm.dispatch({ changes: { from: s, to: now.length - e, insert }, effects: step ? step.of(ref) : [], annotations: [Transaction.userEvent.of(Undo.OWN), isolateHistory.of("full")] });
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
    // times for one edit, so an edit that has a step already gets nothing more. Undo and redo, Undo's own writes,
    // which carry their step, and an edit kept out of the history, get none.
    /** @param {Transaction} tr @returns {TransactionSpec | null} */
    extend(tr) {
        const k = this.kept(), step = k.step;
        if (!step || !tr.docChanged) return null;
        // Made again with its step: kept an event of its own
        if (tr.effects.some((e) => e.is(step))) return tr.annotation(isolateHistory) === "full" ? null : { annotations: isolateHistory.of("full") };
        const ev = tr.annotation(Transaction.userEvent);
        if (Undo.undoing(ev) || ev === Undo.OWN || tr.annotation(Transaction.addToHistory) === false) return null;
        const file = tr.startState.field(editorInfoField, false)?.file;
        if (!file) return null;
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
            return this.reach(rec, side === "closed" ? "undone" : "closed", s.path);
        }
        if (i === order[0]) this.reach(rec, side, s.path);
        const after = order.find((j) => j > i && !rec.steps.get(j).done);
        if (after !== undefined) this.chain(view, "redo", rec, after);
    }

    // A ⌘Z or ⇧⌘Z in note `walker` went through a flip's steps there, which leaves that note `side`: every other note
    // follows (takeBack, putBack). While the command still writes, a ⌘Z is owed until it's done, and a ⇧⌘Z cancels
    // it. When the record is there already, only that note has caught up, and the next flip writes it again.
    /** @param {Rec} rec @param {Side} side @param {string} walker */
    reach(rec, side, walker) {
        if (rec.state === "waiting" || rec.state === "recording") {
            rec.owed = side === "undone" ? walker : null;
            return;
        }
        if (rec.state === side) {
            (side === "undone" ? rec.leftByUndo : rec.leftByRedo).delete(walker);
            return;
        }
        rec.state = side;
        void this.queue(() => (side === "undone" ? this.takeBack(rec, walker) : this.putBack(rec, walker)));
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
        // Records kept by a Plainday from before OBS-393, whose steps were all in the note the command ran from
        for (const rec of k.records) {
            rec.flips ??= ["closed"];
            rec.owed ||= null;
            for (const s of rec.steps.values()) { s.path ??= rec.home; s.flip ??= 0; }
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
