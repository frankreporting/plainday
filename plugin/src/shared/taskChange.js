import { moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { TFile } from "obsidian" */
/** @import { MomentFn } from "../host.js" */
/** @import { MoveStep } from "../commands/moveToProject.js" */
/** @import { Entry, ReportIndex } from "../commands/timeReport.js" */
/** @import { Invoice } from "./billing.js" */
/** @import { CachedLine } from "./taskIds.js" */
/**
 * A note's lines as a change reads them (shown): as written, as the system sees them (a hidden line is
 * ""), and which are hidden (in the properties, a code block or a comment).
 * @typedef {{ raw: string[], visible: string[], hidden: boolean[] }} Shown
 *
 * A line a change covers (find): its note and line, as written and as seen, whether it's one of the
 * start's task's lines, the notes its links name (null for a link to no note), `gone` once a
 * write has moved it to a project's To Do, and `sub` for a nested line (a day's [>] line, TaskIds.isDayLine,
 * OBS-254). `mine`: one of the task the change starts from, from a line or from a note (OBS-256); `up`: the task
 * note or log such a line sits in, its parent, which the change doesn't take along. `beneath`: one of a nested task's
 * lines that Schedule sent from under a line of the change (OBS-357).
 * @typedef {{ file: TFile, at: number, raw: string, seen: string, task: boolean, targets: (TFile | null)[], gone?: boolean, sub?: boolean, mine?: boolean, up?: TFile, beneath?: boolean }} ChangeLine
 *
 * What a change covers (find): the notes that move with it, own notes it doesn't move, its lines, the
 * notes the start's task's lines link (null from a note), the one task ID the start's task's lines carry, as
 * written, or null for none or more than one, and its lines without it that take it when a command writes them:
 * those whose ⋯ links only task notes (OBS-188).
 * @typedef {{ notes: TFile[], stays: TFile[], lines: ChangeLine[], own?: TFile[] | null, taskId?: string | null, joins?: Set<ChangeLine> }} Found
 *
 * Where a change starts (find): a line ({ file, at }) or a note ({ note }).
 * @typedef {{ file?: TFile, at?: number, note?: TFile }} ChangeStart
 *
 * What a change wrote (write): the notes it moved, how many lines it gave the project, the lines that
 * went to a To Do, the notes it couldn't write, the lines whose text it changed, those it gave the project,
 * and the nested lines it moved out of their nest (Outdented).
 * @typedef {{ moved: MoveStep[], wrote: number, toDo: ChangeLine[], failed: TFile[], written: Set<ChangeLine>, rehomed: ChangeLine[], outdented: Outdented[] }} Written
 *
 * A nested line moved out of its nest (outdent): the line, where it was and where its block ended, and how
 * many characters of indent each of its lines lost.
 * @typedef {{ l: ChangeLine, was: number, end: number, cut: number }} Outdented
 *
 * How a change ended (run): cancelled, refused, or done, with the project it went to and what it wrote.
 * @typedef {{ cancelled?: boolean, refused?: boolean, done?: boolean, target?: TFile | null } & Partial<Written>} ChangeResult
 *
 * A line by its note and its place there.
 * @typedef {{ file: TFile, at: number }} LineAt
 *
 * A note as a notice names it: the note, or its path and name.
 * @typedef {{ path: string, basename: string }} NoteName
 *
 * A line a change would leave disagreeing with itself (breaking): its own note and the project that's
 * filed in, or, with `inbox`, its own note waiting in the Inbox and the project the line names.
 * @typedef {{ l: ChangeLine, note: NoteName, filed: string | null, inbox?: boolean, project?: string }} Break
 *
 * What a change would do, read before anything is written (weigh).
 * @typedef {{
 *   link: string | null, moves: MoveStep[], leaving: MoveStep[], clash: MoveStep | null, lines: ChangeLine[],
 *   stops: { l: ChangeLine, from: string }[], checked: Entry[], stopped: Entry[], toDo: ChangeLine[],
 *   out: ChangeLine[], left: TFile[], parents: TFile[], breaks: Break[],
 * }} Weighed
 *
 * The time the one refusal names, and the invoice that billed it (billed).
 * @typedef {{ entry: Entry, invoice: Invoice }} BilledTime
 *
 * What TaskChange keeps between calls: for each change's reading of the notes (its memo), the notes whose own
 * links name each note (MoveToProject.linkNames), made the first time the change looks for a note's lines.
 * @typedef {TaskChange & { linkNames?: WeakMap<Map<string, Shown>, Map<string, string[]>> }} Kept
 */
export default class TaskChange {
    // A project change (rules 8 to 12, OBS-225): the edit you'd make by hand, on every copy a command can
    // find. Every command that changes a line's ⭕ or 🗃️, or moves a note into another project, goes through
    // here, so the one question and the one refusal can't be skipped:
    //   find    what a change covers, from a line or from a note;
    //   weigh   what it would do, read before anything is written;
    //   ask     the one question, when a note leaves a project (moving a task moves its time: nothing to ask);
    //   billed  the one refusal: time on a sent or paid invoice leaving the project that billed it;
    //   write   the note first, then each line, read again, so a failure leaves a disagreement the report
    //           lists, and running again finishes.
    // run does all of it. What a line reads is TimeReport.resolve's to say; nothing here works it out again.

    // Until Obsidian has indexed the vault at startup, a task's other lines can't be found
    /** @returns {boolean} */
    ready() {
        if (app.metadataCache.initialized !== false) return true;
        new Notice("Obsidian is still indexing the vault; try again in a moment");
        return false;
    }

    // Where a line of a change sits: as placeOf says for its note, or "sub" for a nested line, such as a day's [>]
    // line (OBS-254), which DueDate and AddTaskNote write as one of its subtask's lines and a project change passes
    // by: its project is its parent's, and it carries no ⭕ or 🗃️, until it leaves its parent (weigh's `out`)
    /**
     * @param {ChangeLine} l
     * @returns {"periodic" | "home" | "other" | "sub"}
     */
    placeAt(l) {
        return l.sub ? "sub" : this.placeOf(l.file);
    }

    // Where a line's note puts it: "periodic", "home" (a project's or area's own note) or "other"
    /**
     * @param {TFile} file
     * @returns {"periodic" | "home" | "other"}
     */
    placeOf(file) {
        if (plainday.TaskIds.kindOf(file) !== "other") return "periodic";
        return plainday.MoveToProject.isFolderNote(file) ? "home" : "other";
    }

    // Whether a change moves `note` when a line's ⋯ links it: a task note, log or plain note in the system.
    // A project or area note moves only by MoveToProject, as its folder (rule 8).
    /**
     * @param {TFile} note
     * @returns {boolean}
     */
    ours(note) {
        const tasks = plainday.TaskIds;
        // A note in a folder of its own name that the cache doesn't know yet may be a project made a moment ago
        if (!app.metadataCache.getFileCache(note) && note.parent?.name === note.basename) return false;
        return tasks.inSystem(note) && tasks.kindOf(note) === "other" && !plainday.MoveToProject.isFolderNote(note) && !plainday.MoveToProject.billingNote(note);
    }

    // A note's lines as they are now, once per command: { raw, visible, hidden }, `visible` as Obsidian shows
    // them, so a code block or a comment is no line of a task
    /**
     * @param {TFile} file
     * @param {Map<string, Shown>} memo
     * @returns {Promise<Shown>}
     */
    async shown(file, memo) {
        if (!memo.has(file.path)) {
            const raw = (await plainday.TaskIds.readNow(file)).split("\n").map((l) => l.replace(/\r$/, ""));
            const { visible, hidden } = plainday.TimeReport.scan(raw);
            memo.set(file.path, { raw, visible, hidden });
        }
        return memo.get(file.path);
    }

    // The notes a line's ⋯ links, or the log its title is wrapped in, in the order they're written
    /**
     * @param {string} text
     * @param {string} from
     * @returns {TFile[]}
     */
    linked(text, from) {
        const tr = plainday.TimeReport;
        const links = tr.lineLinks(tr.classify(text).body);
        return [...links.notes, ...(links.title ? [links.title] : [])]
            .map((l) => app.metadataCache.getFirstLinkpathDest(l.target, from)).filter(Boolean);
    }

    // The task and event lines in the system whose ⋯ links `note`, or whose title is wrapped in a link to it:
    // [{ file, at }], through its backlinks and the notes whose own links name it (OBS-387), and every note the
    // cache may be behind on. A nested task's line counts like one at the left edge: its note is its own
    // (OBS-194). With `self`, a line in `note` itself that links it counts too (DueDate's search, OBS-229).
    /**
     * @this {Kept}
     * @param {TFile} note
     * @param {Map<string, Shown>} memo
     * @param {{ self?: boolean }} [options]
     * @returns {Promise<LineAt[]>}
     */
    async linking(note, memo, { self = false } = {}) {
        const tasks = plainday.TaskIds, T = tasks.constructor, tr = plainday.TimeReport, helper = plainday.AddTaskNote, mover = plainday.MoveToProject;
        // One pass over every note's links for each change, however many notes it looks up
        const kept = (this.linkNames ??= new WeakMap());
        if (!kept.has(memo)) kept.set(memo, mover.linkNames());
        const files = new Map(mover.linkingNotes(note, kept.get(memo)).map((f) => [f.path, f]));
        for (const f of tasks.nowFiles()) files.set(f.path, f);
        if (self) files.set(note.path, note);
        /** @type {LineAt[]} */
        const out = [];
        for (const file of files.values()) {
            if (tasks.ignored(file) || (file.path === note.path && !self)) continue;
            const { visible, hidden } = await this.shown(file, memo);
            visible.forEach((text, at) => {
                if (hidden[at] || !text.includes("[[") || !(T.CHECKBOX.test(text) || tr.eventKind(text)) || !this.inNest(visible, at)) return;
                if (this.linked(text, file.path).some((n) => helper.isSameNote(n, note))) out.push({ file, at });
            });
        }
        return out;
    }

    // Whether line `at` can link a note of its own: the top of its nest, as before, or nested under a task or
    // event at the left edge (OBS-194)
    /**
     * @param {string[]} visible
     * @param {number} at
     * @returns {boolean}
     */
    inNest(visible, at) {
        const tr = plainday.TimeReport, top = tr.nestTop((n) => visible[n], at);
        return top === at || tr.indentWidth(visible[top]) === 0;
    }

    // The notes the nested tasks under line `at` link with their ⋯, a change can move (ours): a nested task's note
    // is filed in its task's project, and goes where its task goes (OBS-194)
    /**
     * @param {TFile} file
     * @param {Shown} shown
     * @param {number} at
     * @returns {{ note: TFile, at: number }[]}
     */
    under(file, { visible, hidden }, at) {
        const tr = plainday.TimeReport, T = plainday.TaskIds.constructor;
        /** @type {{ note: TFile, at: number }[]} */
        const out = [];
        for (let j = at + 1, end = tr.subtreeEnd(visible, at); j <= end; j++) {
            if (hidden[j] || !visible[j].includes("[[") || !T.CHECKBOX.test(visible[j])) continue;
            for (const note of this.linked(visible[j], file.path)) if (this.ours(note)) out.push({ note, at: j });
        }
        return out;
    }

    // The nested tasks under line `at` that Schedule sent on their own (OBS-254), by their line there: a day's [>]
    // line (TaskIds.isDayLine) in a periodic note, a nested sent line (TaskIds.isNestedSent) anywhere else. Each is
    // one of a subtask's lines, which a change takes along with the task it's under (OBS-357).
    /**
     * @param {TFile} file
     * @param {Shown} shown
     * @param {number} at
     * @returns {LineAt[]}
     */
    sentUnder(file, { visible, hidden }, at) {
        const tr = plainday.TimeReport, T = plainday.TaskIds.constructor;
        const periodic = this.placeOf(file) === "periodic";
        /** @type {LineAt[]} */
        const out = [];
        for (let j = at + 1, end = tr.subtreeEnd(visible, at); j <= end; j++) {
            if (hidden[j] || !visible[j].includes("^")) continue;
            if (periodic ? T.isDayLine(visible, j) : T.isNestedSent(visible, j)) out.push({ file, at: j });
        }
        return out;
    }

    // Whether `note` is a parent: a task note or a log in the system, whose subtasks (its follow-ups, for a log)
    // share its project (Brian, 2026-11-02). A plain note, a project's or area's own note and a periodic note
    // aren't. Read from its own text when the cache doesn't know it yet, as for a note made a moment ago.
    /**
     * @param {TFile} note
     * @param {Map<string, Shown>} memo
     * @returns {Promise<boolean>}
     */
    async holds(note, memo) {
        if (!this.ours(note)) return false;
        const helper = plainday.AddTaskNote;
        if (helper.isLogsFolderName(note.parent?.name)) return true;
        const cache = app.metadataCache.getFileCache(note);
        const tags = cache ? helper.tagsOf(cache) : TaskChange.frontTags((await this.shown(note, memo)).raw);
        return tags.includes("task") || tags.includes("log");
    }

    // Whether `note` is a task note: tagged #task, and not a log (tagged #log, or in a `›logs` folder); read from
    // its own text when the cache doesn't know it yet. Wherever it is: the caller asks whether it's in the system.
    /**
     * @param {TFile | null} note
     * @param {Map<string, Shown>} [memo]
     * @returns {Promise<boolean>}
     */
    async isTaskNote(note, memo = new Map()) {
        const helper = plainday.AddTaskNote;
        if (note?.extension !== "md" || helper.isLogsFolderName(note.parent?.name)) return false;
        const cache = app.metadataCache.getFileCache(note);
        const tags = cache ? helper.tagsOf(cache) : TaskChange.frontTags((await this.shown(note, memo)).raw);
        return tags.includes("task") && !tags.includes("log");
    }

    // The tags a note's frontmatter gives, lowercased and without #: `tags:` (or `tag:`) as a list, inline
    // or one item a line, or as words
    /**
     * @param {string[]} raw
     * @returns {string[]}
     */
    static frontTags(raw) {
        if (raw[0]?.trim() !== "---") return [];
        const end = raw.findIndex((l, i) => i > 0 && l.trim() === "---");
        const fm = raw.slice(1, end === -1 ? 0 : end);
        const at = fm.findIndex((l) => /^tags?:/i.test(l));
        if (at === -1) return [];
        const value = fm[at].replace(/^tags?:/i, "").trim();
        const items = value ? value.replace(/^\[|\]$/g, "").split(/[,\s]+/)
            : fm.slice(at + 1).filter((l, i, all) => all.slice(0, i + 1).every((x) => /^\s*-\s/.test(x))).map((l) => l.replace(/^\s*-\s*/, ""));
        return items.map((t) => t.trim().replace(/^["']|["']$/g, "").replace(/^#/, "").toLowerCase()).filter(Boolean);
    }

    // A note's subtasks: its top-level checklist lines, as shown
    /**
     * @param {string[]} visible
     * @param {boolean[]} hidden
     * @returns {number[]}
     */
    subtasks(visible, hidden) {
        const T = plainday.TaskIds.constructor;
        return visible.map((text, at) => at).filter((at) => !hidden[at] && T.CHECKBOX.test(visible[at]) && T.isTop(visible, at));
    }

    // What a change covers: a task and everything under it share one project (Brian, 2026-11-02, replacing
    // rule 9's "nothing further moves"). { notes: the notes that move with it, stays: own notes it doesn't move,
    // said so, lines: [{ file, at, raw, seen, task }], own: the notes the start's task's lines link, null from a
    // note }. `task`: the line is one of the start's task's, the lines AddTaskNote and DueDate write. A note that
    // moves and isn't the start's own is a parent it sits under, which the question names as one.
    //   The start's task: from a line ({ file, at }), its lines by ID and by ⋯, with every line that links the
    //   same note (`note` too, AddTaskNote's for a line with no ⋯ yet), until nothing new turns up. From a note
    //   ({ note }), the note.
    //   Then everything tied to it, until nothing new turns up: the note a line's ⋯ (or wrapped title) links,
    //   in the system, with every line that links it; the task note or log a line sits in, its parent, with
    //   every line that links it; and each task in a note that moves, with its lines by ID.
    //   The start's task ties nothing above it (Brian, 2026-11-09, OBS-256): the task note or log one of its lines
    //   sits in is its parent, and stays where it is, marked `up` on the line, so weigh can take the subtask out
    //   of it when it goes to another project. Those lines are `mine`: from a line, the start's task's; from a
    //   note, the lines that link it and their lines by ID. A change started from the parent still takes
    //   everything under it.
    //   And downward (OBS-194): the note a nested task under any of those lines links with its ⋯ moves too, with
    //   every line that links it. Such a nested line ties nothing above it: its parent is the line it's under.
    //   So does a nested task Schedule sent on its own from under any of those lines (sentUnder, OBS-357): its
    //   lines by ID take the project, `beneath`, and tie nothing above them either.
    //   Nothing else ties: a ↗ alone, a link in a line's text, a nested line with neither a ⋯ nor a forward date
    //   and an ID, or a plain, project or periodic note as a parent. A note in Archive or outside the system, or an invoice or timesheet, never moves.
    //   With `family: false`, it stops at the start's task: its lines, `own` and `stays` are all DueDate reads,
    //   since a deadline is the task's alone and a subtask keeps its own (OBS-229). Its lines then include
    //   those whose ⋯ links a task note no change moves (in Archive or outside the system), which share that
    //   deadline though they can't share a project, and they don't depend on which line it starts from.
    //   `map`: TaskIds.map() already made, for a caller that finds many tasks at once (TaskBackfill).
    /**
     * @param {ChangeStart} start
     * @param {{ note?: TFile | null, family?: boolean, map?: Map<string, CachedLine[]> | null }} [options]
     * @returns {Promise<Found>}
     */
    async find(start, { note = null, family = true, map = null } = {}) {
        const tasks = plainday.TaskIds, T = tasks.constructor, mover = plainday.MoveToProject;
        // Every task ID's lines, one pass over the cache, made the first time a line has an ID: a line with none
        // (a task of its own) costs nothing here
        /** @type {Map<string, CachedLine[]> | null} */
        let ids = map;
        // The IDs walked that are a task's (gatherMany found its lines), lowercased, to the ID as written
        /** @type {Map<string, string>} */
        const taskIds = new Map();
        /** @type {Map<string, Shown>} */
        const memo = new Map();
        /** @type {Found} */
        const found = { notes: [], stays: [], lines: [], own: start.note ? null : [] };
        const /** @type {Set<string>} */ held = new Set(), /** @type {Set<string>} */ idsDone = new Set(), /** @type {Set<TFile>} */ queued = new Set(), /** @type {TFile[]} */ queue = [];
        // Without the family, the notes whose linking lines were walked: `queued` also holds the notes a line sits in
        /** @type {Set<TFile>} */
        const walked = new Set();
        /** @param {TFile} n */
        const addNote = (n) => {
            if (!found.notes.includes(n)) found.notes.push(n);
            if (!queued.has(n)) { queued.add(n); queue.push(n); }
        };
        /**
         * @param {LineAt[]} seeds
         * @param {boolean} task
         * @param {boolean} [mine] the start's task's lines, which tie no parent (OBS-256)
         * @param {boolean} [beneath] the lines of a nested task sent from under one of the change's lines (OBS-357)
         */
        const walk = async (seeds, task, mine = false, beneath = false) => {
            const todo = [...seeds];
            /** @type {LineAt[]} */
            const sent = [];
            while (todo.length) {
                const { file, at } = /** @type {LineAt} */ (todo.pop());
                if (held.has(`${file.path}:${at}`)) continue;
                held.add(`${file.path}:${at}`);
                const { raw, visible, hidden } = await this.shown(file, memo);
                if (hidden[at] || visible[at] === undefined) continue;
                const sub = !T.isTop(visible, at);
                /** @type {ChangeLine} */
                const line = { file, at, raw: raw[at], seen: visible[at], task, targets: this.targetsOf(raw[at], file.path), ...(sub ? { sub } : {}), ...(mine ? { mine } : {}), ...(beneath ? { beneath } : {}) };
                found.lines.push(line);
                const id = T.idOf(visible[at])?.toLowerCase();
                if (id && !idsDone.has(id)) {
                    idsDone.add(id);
                    const got = (await tasks.gatherMany([id], ids ??= tasks.map())).get(id);
                    if (got) taskIds.set(id, /** @type {string} */ (T.idOf(visible[at])));
                    for (const l of got ?? []) todo.push({ file: l.file, at: l.line });
                }
                for (const own of this.linked(visible[at], file.path)) {
                    if (!this.ours(own)) {
                        if ((!tasks.inSystem(own) || mover.billingNote(own)) && !found.stays.includes(own)) found.stays.push(own);
                        if (!family && task && !tasks.inSystem(own) && !walked.has(own) && await this.isTaskNote(own, memo)) {
                            walked.add(own);
                            todo.push(...await this.linking(own, memo, { self: true }));
                        }
                        continue;
                    }
                    // The start's own note: the lines that link it are the start's task's lines
                    if (task && !family && !walked.has(own)) {
                        walked.add(own);
                        todo.push(...await this.linking(own, memo, { self: true }));
                    } else if (task && family && !queued.has(own)) todo.push(...await this.linking(own, memo));
                    if (task && !found.own.includes(own)) found.own.push(own);
                    addNote(own);
                }
                if (family) {
                    for (const down of this.under(file, { raw, visible, hidden }, at)) addNote(down.note);
                    sent.push(...this.sentUnder(file, { raw, visible, hidden }, at));
                }
                // A line of a task sent from under one the change takes ties nothing above it: its task is that line's
                if (!beneath && await this.holds(file, memo)) {
                    if (mine) line.up = file;
                    // A nested line found by its ⋯ ties nothing above it: its parent is the line it's under (OBS-194).
                    // One Schedule sent, found by its subtask's ID, ties its note as before.
                    else if (!sub || T.idOf(visible[at])) addNote(file);
                }
            }
            // Apart, so they take neither `task` nor `mine` from these: a `mine` line leaves its parent (weigh), and a
            // nested one would be taken out of the block it goes with
            if (sent.length) await walk(sent, false, false, true);
        };
        if (start.note) addNote(start.note);
        else {
            await walk([{ file: start.file, at: start.at }], true, family);
            if (note && this.ours(note) && !queued.has(note)) {
                await walk(await this.linking(note, memo), true, family);
                addNote(note);
            }
            if (note && !found.own.includes(note)) found.own.push(note);
        }
        // The one task ID among the start's task's lines, and its lines without it that a command gives it (OBS-188): a
        // line tied to the task by a ⋯ to a task note. A log's follow-ups, and the lines citing a plain note, are tasks
        // of their own, and an event line never has a task's ID.
        const settle = async () => {
            const mine = found.lines.filter((l) => (l.task || l.mine) && !l.sub);
            const on = new Set(mine.map((l) => T.idOf(l.seen)?.toLowerCase()).filter((id) => id && taskIds.has(id)));
            const taskId = on.size === 1 ? taskIds.get(/** @type {string} */ ([...on][0])) : null;
            /** @type {Set<ChangeLine>} */
            const joins = new Set();
            // A note holds one line of a task: never a second, beside one with the ID (a day's nested [>] line included) or
            // another line that would take it
            const held = new Set(found.lines.filter((l) => (l.task || l.mine) && taskId && T.idOf(l.seen)?.toLowerCase() === taskId.toLowerCase()).map((l) => l.file.path));
            for (const l of taskId ? mine : []) {
                if (T.idOf(l.seen) || held.has(l.file.path) || plainday.TimeReport.eventKind(l.seen) !== null) continue;
                // One ⋯, to a task note
                const notes = this.linked(l.seen, l.file.path);
                if (notes.length === 1 && await this.isTaskNote(notes[0], memo)) joins.add(l);
            }
            const all = [...joins];
            for (const l of all) if (all.some((o) => o !== l && o.file.path === l.file.path)) joins.delete(l);
            return Object.assign(found, { taskId, joins });
        };
        if (!family) return settle();
        while (queue.length) {
            const n = /** @type {TFile} */ (queue.shift());
            // A note that moves takes its tasks along, a plain note's too; only a task note or log is a parent.
            // From a note, the lines that link it are its task's, which tie nothing above it.
            await walk(await this.linking(n, memo), false, n === start.note);
            const { visible, hidden } = await this.shown(n, memo);
            await walk(this.subtasks(visible, hidden).map((at) => ({ file: n, at })), false);
        }
        return settle();
    }

    // `text`, line `l` of a change, with the task's ID (`found.taskId`) when it's one of the start's task's lines that
    // find says take it (`found.joins`): a line typed by hand with a ⋯ to the task's note joins the task's ID the
    // first time a command writes it (OBS-188).
    /**
     * @param {string} text
     * @param {ChangeLine} l
     * @param {Found} found
     * @returns {string}
     */
    joined(text, l, found) {
        if (!found.taskId || !found.joins?.has(l)) return text;
        return plainday.TaskIds.constructor.withId(text, found.taskId);
    }

    // The lines of `lines` a change would leave disagreeing with themselves (rule 4): a line in a periodic note
    // whose ⭕ (`home`'s, once written, or else its own) names another project than one of its own notes is
    // filed in, a note that isn't among `moving` (which go to `home`). `adds`: the note AddTaskNote links on the
    // task's lines. The change still happens: the question says their time stops counting, and a notice says
    // so afterwards (Brian, 2026-11-02: warn after, never block). [{ l, note, filed }], and with `inbox` and
    // `project`, a line that names a project while its own note waits in the Inbox: its time still counts,
    // and the report lists it until the note is filed (rule 15).
    /**
     * @param {ChangeLine[]} lines
     * @param {{ home?: TFile | null, moving?: TFile[], adds?: NoteName | null }} [options]
     * @returns {Break[]}
     */
    breaking(lines, { home = null, moving = [], adds = null } = {}) {
        const tr = plainday.TimeReport, T = plainday.TaskIds.constructor, index = tr.appIndex();
        const movingPaths = new Set(moving.map((n) => n.path));
        /** @type {Break[]} */
        const out = [];
        for (const l of lines) {
            if (this.placeAt(l) !== "periodic") continue;
            const project = home ? home.path : tr.resolve((n) => (n === l.at ? l.seen : ""), l.at, l.file.path, index, l.at).project;
            if (!project) continue;
            // Its own notes as the report reads them, and the one AddTaskNote adds to a line with none
            const own = tr.ownNote(tr.lineLinks(tr.classify(l.seen).body), l.file.path, index);
            if (adds && l.task && !T.hasOwnNote(l.seen) && (index.inSystem(adds.path) || tr.isArchived(adds.path))) own.push(adds.path);
            const staying = own.filter((path) => !movingPaths.has(path));
            /** @param {string} path @returns {NoteName} */
            const note = (path) => app.vault.getFileByPath(path) ?? { path, basename: tr.basename(path) };
            const against = staying.map((path) => ({ path, filed: tr.projectOfNote(path, index) })).find(({ filed }) => filed && filed !== project);
            const waiting = against ? null : staying.find((path) => !tr.projectOfNote(path, index) && index.inInbox(path));
            if (against) out.push({ l, note: note(against.path), filed: against.filed });
            else if (waiting) out.push({ l, note: note(waiting), filed: null, inbox: true, project });
        }
        return out;
    }

    // The notices for `breaking`'s lines, none when there are none
    /**
     * @param {Break[]} breaks
     * @returns {string[]}
     */
    warned(breaks) {
        const /** @type {string[]} */ out = [], name = (/** @type {string} */ path) => plainday.TimeReport.basename(path);
        const days = (/** @type {Break[]} */ list) => [...new Set([...list].sort((a, b) => a.l.file.basename.localeCompare(b.l.file.basename)).map((b) => this.dayName(b.l.file)))].join(", ");
        const against = breaks.filter((b) => !b.inbox), waiting = breaks.filter((b) => b.inbox);
        if (against.length === 1) {
            const [{ l, note, filed }] = against;
            out.push(`${this.dayName(l.file)}'s line now disagrees with its note ${note.basename}, which is filed in ${name(filed)}, so its time counts nowhere until you fix it. The report lists it under Problems`);
        } else if (against.length) out.push(`${against.length} lines (${days(against)}) now disagree with their notes, so their time counts nowhere until you fix them. The report lists them under Problems`);
        if (waiting.length === 1) {
            const [{ l, note, project }] = waiting;
            out.push(`${this.dayName(l.file)}'s line links ${plainday.AddTaskNote.markOf(app.vault.getFileByPath(project))}, but its note ${note.basename} waits in ${plainday.TimeReport.inboxWords()}. The report lists it under Problems until you run AddProjectLink on the line or MoveToProject on the note`);
        } else if (waiting.length) out.push(`${waiting.length} lines (${days(waiting)}) link a project, but their notes wait in ${plainday.TimeReport.inboxWords()}. The report lists them under Problems until you run AddProjectLink on the lines or MoveToProject on the notes`);
        return out;
    }

    // The one project the start's task's lines name, when they agree and one names any, an archived one aside;
    // else null. For AddTaskNote on a line that names none. A line in a project's own note names that project,
    // and one in a task note, log or other note names the project the note is filed in: a task and everything
    // under it share one project (Brian, 2026-11-02).
    /**
     * @param {Found} found
     * @returns {TFile | null}
     */
    agreedHome(found) {
        const tr = plainday.TimeReport, index = tr.appIndex();
        /** @type {Set<string>} */
        const named = new Set();
        for (const l of found.lines) {
            if (!l.task) continue;
            if (this.placeAt(l) === "home") {
                named.add(l.file.path);
                continue;
            }
            if (this.placeAt(l) === "other") {
                const filed = tr.projectOfNote(l.file.path, index);
                if (filed && !tr.isArchived(filed)) named.add(filed);
                continue;
            }
            if (this.placeAt(l) !== "periodic") continue;
            const where = tr.resolve((n) => (n === l.at ? l.seen : ""), l.at, l.file.path, index, l.at);
            if (where.conflict) return null;
            if (where.project && !where.archived) named.add(where.project);
        }
        return named.size === 1 ? app.vault.getFileByPath([...named][0]) : null;
    }

    // The entries under each line of `days` ([{ file, at }] in daily notes): Map from `${path}:${at}` to the
    // entries the report reads there, an ended event's span included, each `disputed` when its line's time
    // counts nowhere. Time under a nested task, which counts nowhere, is that nested line's, for a change that
    // takes it out of its nest (OBS-256).
    /**
     * @param {LineAt[]} days
     * @param {ReportIndex} index
     * @returns {Promise<Map<string, Entry[]>>}
     */
    async entries(days, index) {
        const tr = plainday.TimeReport, /** @type {Map<string, Entry[]>} */ out = new Map();
        if (!days.length) return out;
        const clock = /** @type {MomentFn} */ (moment)();
        const notes = await Promise.all([...new Map(days.map((l) => [l.file.path, l.file])).values()]
            .map(async (f) => ({ path: f.path, date: tr.dailyDate(f.path), text: await plainday.TaskIds.readNow(f) })));
        const model = tr.build(notes, index, { now: { date: clock.format("YYYY-MM-DD"), minutes: clock.hours() * 60 + clock.minutes() } });
        for (const e of [...model.entries, ...model.disputed]) {
            const key = `${e.path}:${e.subTask ? e.context[0].line - 1 : e.top ?? e.context[0].line - 1}`;
            if (!out.has(key)) out.set(key, []);
            out.get(key).push(e);
        }
        return out;
    }

    // What `found` would do with `home` as its project, read before anything is written: { moves: steps
    // (MoveToProject.plan's) for the notes that move, leaving: those that leave a project, clash: a note of
    // that name at the destination, or null, lines: the lines in a periodic note whose ⭕ changes, stops: the
    // daily notes' lines whose counted time would stop counting (breaking's), checked and stopped: the entries
    // the billed-time check reads for each, toDo: the lines in a project note that go to `home`'s To Do, out:
    // the nested lines that move out of their nest where they are, left: the parents the start's task leaves,
    // parents: the notes its lines are taken out of, for the question }.
    // With no `home`, nothing changes project: only AddTaskNote's ⋯ is written.
    //   A subtask shares its parent's project (Brian, 2026-11-09, OBS-256): when the change gives one of the
    //   start's task's lines (`mine`) another project than its parent's, the subtask leaves its parent first
    //   (leaves). Its line at the left edge of a task note or log that stays, and its nested [>] line in a
    //   project's, area's or task note or a log, go to `home`'s To Do; a nested line in a periodic or plain note
    //   moves out of its nest, where it is, and in a periodic note takes the ⭕. A parent with no project counts
    //   as another.
    /**
     * @param {Found} found
     * @param {TFile | null} home
     * @param {{ adds?: NoteName | null }} [options]
     * @returns {Promise<Weighed>}
     */
    async weigh(found, home, { adds = null } = {}) {
        const tr = plainday.TimeReport, helper = plainday.AddTaskNote, mover = plainday.MoveToProject, schedule = plainday.Schedule;
        const index = tr.appIndex();
        const link = home ? helper.homeLink(home, helper.linktextFor(home)) : null;
        /** @type {Weighed} */
        const weighed = { link, moves: [], leaving: [], clash: null, lines: [], stops: [], checked: [], stopped: [], toDo: [], out: [], left: [], parents: [], breaks: [] };
        for (const step of home ? mover.plan(found.notes.map((n) => mover.itemFor(n)), home.parent.path, (p) => mover.exists(p), helper.logsFolder(home)) : []) {
            if (step.skip === "clash") weighed.clash ??= step;
            else if (!step.skip) {
                weighed.moves.push(step);
                if (step.from && step.from !== home) weighed.leaving.push(step);
            }
        }
        weighed.breaks = this.breaking(found.lines, { home, moving: home ? found.notes : [], adds });
        // A line whose note waits in the Inbox still counts: only one that disagrees stops
        const breaking = new Set(weighed.breaks.filter((b) => !b.inbox).map((b) => b.l));
        /** @type {Map<string, Shown>} */
        const memo = new Map();
        const places = found.lines.map((l) => ({ l, place: this.placeAt(l) }));
        // The start's task's lines that leave their parent: a nested line, out of its nest; a line in a parent
        // that stays, into the new To Do
        for (const { l } of places) {
            if (!home || !(await this.leaves(l, found, home, memo, index))) continue;
            // A plain note isn't a parent: its nested line moves out of its nest and stays in the note
            const held = l.sub && this.placeOf(l.file) === "other" && await this.holds(l.file, memo);
            if (l.sub && this.placeOf(l.file) !== "home" && !held) weighed.out.push(l);
            else {
                weighed.toDo.push(l);
                const from = l.up ?? l.file;
                if (!weighed.parents.includes(from)) weighed.parents.push(from);
            }
            // The parent its day lines' ↗ points to
            const parent = l.up ?? (held ? l.file : null);
            if (parent && !weighed.left.includes(parent)) weighed.left.push(parent);
        }
        const outOnDays = weighed.out.filter((l) => this.placeOf(l.file) === "periodic");
        const onDays = [...places.filter(({ place }) => place === "periodic").map(({ l }) => l), ...outOnDays].filter((l) => schedule.isDailyNote(l.file));
        const timed = await this.entries(onDays, index);
        for (const l of outOnDays) {
            weighed.lines.push(l);
            weighed.checked.push(...timed.get(`${l.file.path}:${l.at}`) ?? []);
        }
        for (const { l, place } of places) {
            if (home && place === "home" && l.file !== home) weighed.toDo.push(l);
            if (place !== "periodic") continue;
            const rehomed = home && this.withProject(l.raw, link) !== l.raw;
            if (rehomed) weighed.lines.push(l);
            const { visible } = await this.shown(l.file, memo);
            const where = tr.resolve((n) => visible[n], l.at, l.file.path, index);
            const list = timed.get(`${l.file.path}:${l.at}`) ?? [];
            const counted = !where.conflict && where.project && list.some((e) => !e.disputed);
            // Time that stops counting leaves the project that billed it as surely as time that moves
            if (counted && breaking.has(l)) {
                weighed.stops.push({ l, from: where.project });
                weighed.stopped.push(...list);
            }
            if (home && !breaking.has(l) && (where.conflict || where.project !== home.path)) weighed.checked.push(...list);
        }
        return weighed;
    }

    // Whether `l`, one of the start's task's lines (`mine`), leaves its parent when its task goes to `home`
    // (Brian, 2026-11-09, OBS-256): it sits under a parent, and that parent's project isn't `home`, none counting
    // as another. Its parent: the task note or log it sits in (`up`), when that doesn't move with the change; or,
    // for a nested line, the task at the top of its nest, whose project is its note's (the project's own note
    // itself), or on a day, the top line's ⭕ or 🗃️.
    /**
     * @param {ChangeLine} l
     * @param {Found} found
     * @param {TFile} home
     * @param {Map<string, Shown>} memo
     * @param {ReportIndex} index
     * @returns {Promise<boolean>}
     */
    async leaves(l, found, home, memo, index) {
        if (!l.mine) return false;
        const tr = plainday.TimeReport;
        /** @type {string | null} */
        let parent;
        if (l.sub) {
            const place = this.placeOf(l.file);
            if (place === "periodic") {
                const { visible } = await this.shown(l.file, memo);
                parent = tr.resolve((n) => visible[n], l.at, l.file.path, index).project;
            } else parent = place === "home" ? l.file.path : tr.projectOfNote(l.file.path, index);
            // A nested line in a note that moves goes with it, under its parent
            if (place !== "periodic" && found.notes.includes(l.file)) return false;
        } else if (l.up && !found.notes.includes(l.up)) parent = tr.projectOfNote(l.up.path, index);
        else return false;
        return parent !== home.path;
    }

    // `raw`, a line in a periodic note, with `link` as its one ⭕ or 🗃️. A comment with nothing shown after it
    // stays last, as it was; one before the links, or a %% in the text, is just part of the line.
    /**
     * @param {string} raw
     * @param {string} link
     * @returns {string}
     */
    withProject(raw, link) {
        const tr = plainday.TimeReport, linker = plainday.AddProjectLink;
        const shown = (/** @type {string} */ text) => tr.scan([text]).visible[0].trimEnd();
        const comment = raw.match(/\s*(?:%%[^%]*%%|<!--.*?-->)\s*$/)?.[0] ?? "";
        const head = raw.slice(0, raw.length - comment.length);
        return comment && shown(head) === shown(raw) ? linker.placed(head, link) + comment : linker.placed(raw, link);
    }

    // A day as the notices name it: "9/11", or a week's, month's or year's own name
    /**
     * @param {TFile} file
     * @returns {string}
     */
    dayName(file) {
        const schedule = plainday.Schedule;
        return schedule.isDailyNote(file) ? plainday.Dates.day(/** @type {MomentFn} */ (moment)(file.basename, schedule.dailyOpts().format, true)) : schedule.labelOf(file);
    }

    // The one question (rule 10): at most one per change, before anything is written. It asks when a note
    // filed in a project would leave it, when a subtask's line would be taken out of the note it sits in (Brian,
    // 2026-11-28: a change you can't see that changes a task's structure; a day's lines change without asking),
    // and always when `leave` offers keeping the note where it is. Moving a task moves its time, so time never
    // asks (Brian, 2026-11-28). It says the one thing to decide, highlighted, and what follows from it, and lists
    // no days or lines: the system takes care of those (Brian, 2026-11-03). `matched`: AddTaskNote linked a note
    // of the task's name, filed in that project; `alt`: weigh's for `leave`. Resolves to "move", "leave" or null
    // (Cancel).
    /**
     * @param {Weighed} weighed
     * @param {TFile} home
     * @param {{ leave?: TFile | null, name?: string | null, matched?: TFile | null, alt?: Weighed | null, below?: boolean }} [options]
     * @returns {Promise<"move" | "leave" | null>}
     */
    async ask(weighed, home, { leave = null, name = null, matched = null, alt = null, below = false } = {}) {
        if (!weighed.leaving.length && !weighed.parents.length && !leave) return "move";
        const parentsOf = (/** @type {Weighed | null} */ w) => (w?.parents ?? []).map((n) => n.basename).join(", ");
        const helper = plainday.AddTaskNote;
        const steps = weighed.moves, step = steps[0] ?? null;
        const mark = (/** @type {TFile | null} */ f) => helper.markOf(f), to = mark(home);
        /**
         * @param {string} title
         * @param {string} label
         * @param {string} shown
         * @param {string[]} words
         * @param {string} [cancel]
         */
        const asking = (title, label, shown, words, cancel = "Cancel") =>
            helper.confirmMove(step?.note ?? null, step?.from ?? null, home, { title, label, name: shown, words, cancel });
        // A note tagged #project that isn't its folder's own is a plain note (rule 3)
        const kindOf = (/** @type {TFile} */ note) => (["Project", "Area"].includes(helper.kindOf(note)) ? "Note" : helper.kindOf(note));
        // AddTaskNote found a note of the task's name in another project: why it asks, and what each answer does
        const named = matched && (steps.find((s) => s.from === matched)?.note ?? step?.note);
        if (named) {
            const what = /** @type {Record<string, string>} */ ({ Task: "Task note", Log: "Log" })[kindOf(named)] ?? "Note";
            // A subtask that either answer takes out of the note it sits in says so, as Move subtask? does
            const onMove = parentsOf(weighed), onLeave = leave ? parentsOf(alt) : "";
            const out = onMove && onLeave ? [`Either way, this subtask leaves its parent note: ${onMove}.`]
                : onLeave ? [`Leave it takes this subtask out of its parent note: ${onLeave}.`]
                : onMove ? [`Moving it takes this subtask out of its parent note: ${onMove}.`] : [];
            const words = leave
                ? [`This task will link to that note. Move the note to ${to} with this task, or leave it where it is and give this task ${mark(leave)}?`, ...out, "For a separate note, press Esc and give this task a different name."]
                : [`This task will link to that note, and the note moves to ${to} with it.`, ...out, "For a separate note, press Cancel and give this task a different name."];
            return asking("A note with this name already exists", what, `${named.basename}, in ${mark(matched)}`, words, leave ? "Leave it" : "Cancel");
        }
        const kind = !step ? "Task" : steps.length > 1 ? "Notes" : kindOf(step.note);
        const names = steps.length ? steps.map((s) => s.note.basename).join(", ") : name ?? "";
        // A line left disagreeing with its own note counts nowhere: its time stops counting, it doesn't move
        const stops = weighed.stops.length ? ["Some of its time will stop counting, because its lines disagree with the task note."] : [];
        const subject = /** @type {Record<string, string>} */ ({
            Task: "Any subtasks and task notes",
            Log: "Its follow-up tasks, along with any task notes,",
            Note: "Its tasks, along with any task notes,",
            Notes: "Their subtasks and task notes",
        })[kind];
        // A subtask leaving the note it sits in, its own note moving with it or not (Brian, 2026-11-28): the note
        // it leaves is the one thing highlighted
        if (weighed.parents.length) {
            const words = [`Moving this subtask to ${to} will remove it from its parent note.`];
            if (step) words.push(`${subject} will also move to ${to}.`);
            return asking("Move subtask?", "Subtask of", parentsOf(weighed), [...words, ...stops]);
        }
        if (!step) return asking("Change project?", "Task", names, [`It will now link ${to}.`, ...stops]);
        // Move task? names nothing (Brian, 2026-11-29): it says only what moves. That's one task note moving, or
        // only the notes of tasks nested under the task the command ran on.
        if (below || (steps.length === 1 && kind === "Task")) return asking("Move task?", "", "", [`Any subtasks and task notes will also move to ${to}.`, ...stops]);
        return asking(steps.length > 1 ? `Move ${steps.length} notes?` : `Move ${kind.toLowerCase()}?`, kind, names, [`${subject} will also move to ${to}.`, ...stops]);
    }

    // The one refusal (rule 11): the first of the entries `weighed` checks that a sent or paid invoice billed
    // to a project other than `home`, as Billing matches them: { entry, invoice }, or null. A row with no
    // project reads as its invoice's; with neither, it refuses nothing. "Sent or paid" is any invoice that
    // isn't a draft or canceled, a status of your own included.
    /**
     * @param {Weighed} weighed
     * @param {TFile} home
     * @returns {Promise<BilledTime | null>}
     */
    async billed(weighed, home) {
        if (!weighed.checked.length && !weighed.stopped.length) return null;
        const tr = plainday.TimeReport, billing = plainday.Billing;
        // Without the drafts, which refuse nothing and would otherwise hide a sent invoice's row for the same
        // entry. An invoice that can't be read isn't one: its rows are still checked.
        const ledger = billing.ledger(tr.readBilled(await tr.readInvoices(billing), tr.appIndex(), billing).filter((i) => i.status !== "draft" || i.unread));
        for (const entry of weighed.checked) {
            const { invoice, row } = billing.standing(entry, ledger);
            if (!invoice) continue;
            const bills = row.projectPath ?? invoice.project;
            if (bills && bills !== home.path) return { entry, invoice };
        }
        // Time that would stop counting, once billed, leaves its invoice's project whichever it is
        for (const entry of weighed.stopped) {
            const { invoice, row } = billing.standing(entry, ledger);
            if (invoice && (row.projectPath ?? invoice.project)) return { entry, invoice };
        }
        return null;
    }

    // "Nothing changed: this task's time on 9/11 is on 1001-KES (paid 9/15)."
    /**
     * @param {BilledTime} hit
     * @returns {string}
     */
    refused({ entry, invoice }) {
        const short = (/** @type {string} */ date) => plainday.Dates.day(date);
        if (invoice.unread) return `Nothing changed: this task's time on ${short(entry.date)} is on ${invoice.number}, whose status can't be read.`;
        const on = invoice.status === "paid" ? invoice.paid : invoice.status === "sent" ? invoice.invoiceDate : null;
        return `Nothing changed: this task's time on ${short(entry.date)} is on ${invoice.number} (${invoice.status}${on ? ` ${short(on)}` : ""}).`;
    }

    // The lines that go in a project's `## To Do`, at its end (rule 9). The section is made just above
    // `## Time Report`, or at the end of a note with none, when the note has none; the same lines already
    // there aren't added again, so a second run finishes a first that stopped between its two writes.
    /**
     * @param {string} text
     * @param {string[]} block
     * @returns {string}
     */
    static placeInToDo(text, block) {
        const cr = text.includes("\r\n") ? "\r" : "";
        const lines = text.split("\n");
        const bare = lines.map((l) => l.replace(/\r$/, ""));
        const there = bare.indexOf(block[0]);
        if (there !== -1 && block.every((l, i) => bare[there + i] === l)) return text;
        const add = block.map((l) => l + cr);
        const fmEnd = bare[0]?.trim() === "---" ? bare.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
        const blank = (/** @type {number} */ i) => !bare[i].trim();
        const heading = bare.findIndex((l, i) => i > fmEnd && /^##\s+to do\s*$/i.test(l));
        if (heading !== -1) {
            let end = bare.findIndex((l, i) => i > heading && (/^#{1,2}\s/.test(l) || l.trim() === "%% time:start %%"));
            if (end === -1) end = bare.length;
            while (end > heading + 1 && blank(end - 1)) end--;
            // The first line under the heading follows a blank line, as every heading does
            if (end === heading + 1) {
                const follows = end < bare.length && !blank(end);
                lines.splice(end, end < bare.length && blank(end) ? 1 : 0, cr, ...add, ...(follows || end < bare.length ? [cr] : []));
                return lines.join("\n");
            }
            lines.splice(end, 0, ...add);
            return lines.join("\n");
        }
        const report = bare.findIndex((l, i) => i > fmEnd && (/^##\s+time\s+(?:report|tracking)$/i.test(l.trim()) || l.trim() === "%% time:start %%"));
        let at = report === -1 ? bare.length : report;
        while (at > fmEnd + 1 && blank(at - 1)) at--;
        const above = at > fmEnd + 1 ? [cr] : [];
        const section = [...above, `## To Do${cr}`, cr, ...add];
        if (report !== -1) section.push(cr);
        else if (at === bare.length) section.push("");
        lines.splice(at, report === -1 ? bare.length - at : report - at, ...section, ...(report === -1 ? [""] : []));
        return lines.join("\n").replace(/\n\n$/, "\n");
    }

    // Where the line `l` holds is among `lines`, as they are now: its index, or -1. A note's move can have
    // rewritten any link's text, as its path, so failing the line as it was read, a line whose link texts alone
    // differ is taken when its links still lead to the notes they did when it was read (`l.targets`, find's),
    // and only one line does; a look-alike of another task's is never taken, and -1 says to run it again.
    /**
     * @param {string[]} lines
     * @param {ChangeLine} l
     * @returns {number}
     */
    locate(lines, l) {
        const bare = (/** @type {string} */ s) => s.replace(/\r$/, "");
        const masked = (/** @type {string} */ s) => bare(s).replace(/\[\[[^\]|#]*/g, "[[");
        if (lines[l.at] !== undefined && bare(lines[l.at]) === l.raw) return l.at;
        const exact = lines.findIndex((s) => bare(s) === l.raw);
        if (exact !== -1) return exact;
        const want = masked(l.raw), same = (/** @type {(TFile | null)[]} */ a, /** @type {(TFile | null)[]} */ b) => a.length === b.length && a.every((f, i) => f === b[i]);
        /** @type {number[]} */
        const hits = [];
        lines.forEach((s, i) => {
            if (masked(s) === want && (!l.targets || same(this.targetsOf(bare(s), l.file.path), l.targets))) hits.push(i);
        });
        if (hits.includes(l.at)) return l.at;
        return hits.length === 1 ? hits[0] : -1;
    }

    // Where each link in `text` leads, in order: its note, or null
    /**
     * @param {string} text
     * @param {string} from
     * @returns {(TFile | null)[]}
     */
    targetsOf(text, from) {
        return [...text.matchAll(/\[\[([^\]|#]*)/g)].map((m) => app.metadataCache.getFirstLinkpathDest(m[1], from) ?? null);
    }

    // Writes `list`, lines of `file`, each read again and passed through `next(text, l)`, through its editor
    // when it's open, and takes a daily note's fold snapshot again. Each line it wrote holds what it now says,
    // for whatever writes it next; resolves to { missed: the lines it couldn't find, changed: those whose text
    // it changed }.
    /**
     * @param {TFile} file
     * @param {ChangeLine[]} list
     * @param {(text: string, l: ChangeLine) => string} next
     * @returns {Promise<{ missed: ChangeLine[], changed: ChangeLine[] }>}
     */
    async rewrite(file, list, next) {
        /** @type {{ l: ChangeLine, at: number, now: string, changed: boolean }[]} */
        let wrote = [];
        await plainday.Schedule.rewrite(file, (text) => {
            const ls = text.split("\n");
            wrote = [];
            for (const l of list) {
                const at = this.locate(ls, l);
                if (at === -1) continue;
                const before = ls[at].replace(/\r$/, ""), now = next(before, l);
                ls[at] = now + (ls[at].endsWith("\r") ? "\r" : "");
                wrote.push({ l, at, now, changed: now !== before });
            }
            return ls.join("\n");
        });
        for (const { l, at, now } of wrote) Object.assign(l, { at, raw: now, targets: this.targetsOf(now, l.file.path) });
        if (plainday.Schedule.isDailyNote(file)) await plainday.RefoldDailyNotes?.onLeave?.(file);
        return { missed: list.filter((l) => !wrote.some((w) => w.l === l)), changed: wrote.filter((w) => w.changed).map((w) => w.l) };
    }

    // The change, in rule 19's order: the note first, waiting for SyncArea; then a nested line that leaves its
    // parent moves out of its nest (outdent); then each line, read again, the start's task's day lines losing a
    // ↗ to a parent it left; a line in a project note goes into the new To Do before it's taken out of the old
    // note, so a failed write can't lose it. `each(text, l)`, when given, changes a line further, such as
    // AddTaskNote's ⋯. With no `home`, only `each` is written. Resolves to { moved: notes, wrote: lines in
    // periodic notes, toDo: lines moved, failed: notes not written, written: the lines whose text it changed,
    // rehomed: the lines in periodic notes it gave `home`'s ⭕, outdented: the nested lines moved out }.
    /**
     * @param {Found} found
     * @param {Weighed} weighed
     * @param {TFile | null} home
     * @param {{ each?: ((text: string, l: ChangeLine) => string) | null }} [options]
     * @returns {Promise<Written>}
     */
    async write(found, weighed, home, { each = null } = {}) {
        const helper = plainday.AddTaskNote;
        const /** @type {MoveStep[]} */ moved = [], /** @type {TFile[]} */ failed = [];
        for (const step of weighed.moves) {
            try {
                await helper.makeFolder(step.to.slice(0, step.to.lastIndexOf("/")));
                // Through Undo, which records it for ⌘Z while a command records (OBS-391)
                await (plainday.Undo ? plainday.Undo.rename(step.note, step.to) : app.fileManager.renameFile(step.note, step.to));
            } catch (e) {
                // The note goes first, so nothing has moved away from it yet
                console.error(`TaskChange: couldn't move ${step.path}`, e);
                failed.push(step.note);
                return { moved, wrote: 0, toDo: [], failed, written: new Set(), rehomed: [], outdented: [] };
            }
            moved.push(step);
            try {
                await plainday.SyncArea?.sync?.(step.note, false);
            } catch (e) {
                console.error(`TaskChange: couldn't set the parent of ${step.note.path}`, e);
            }
        }
        /** @type {Outdented[]} */
        const outdented = [];
        for (const l of weighed.out) {
            try {
                const out = await this.outdent(l);
                if (!out) {
                    if (!failed.includes(l.file)) failed.push(l.file);
                    continue;
                }
                if (out.end >= out.was) outdented.push(out);
                // Out of its nest, it's a line of its task like any other, and takes the ⭕ on a day
                delete l.sub;
            } catch (e) {
                console.error(`TaskChange: couldn't move a line out of its nest in ${l.file.path}`, e);
                if (!failed.includes(l.file)) failed.push(l.file);
            }
        }
        const left = new Set(weighed.left.map((n) => n.path));
        const /** @type {Map<string, ChangeLine[]>} */ byFile = new Map(), /** @type {Set<ChangeLine>} */ written = new Set();
        for (const l of found.lines) {
            if ((!home || this.placeAt(l) !== "periodic") && !(each && l.task)) continue;
            if (!byFile.has(l.file.path)) byFile.set(l.file.path, []);
            byFile.get(l.file.path).push(l);
        }
        const changing = new Set(weighed.lines), /** @type {ChangeLine[]} */ rehomed = [];
        let wrote = 0;
        for (const list of byFile.values()) {
            const { file } = list[0];
            const periodic = this.placeOf(file) === "periodic";
            try {
                const { missed, changed } = await this.rewrite(file, list, (text, l) => {
                    // A nested task sent from under the subtask goes with it: its ↗ would name a line no longer there
                    const freed = periodic && (l.mine || l.beneath) && left.size ? this.withoutFrom(text, l, left) : text;
                    const homed = periodic && home && !l.sub ? this.withProject(freed, weighed.link) : freed;
                    return this.joined(each && l.task ? each(homed, l) : homed, l, found);
                });
                if (missed.length) failed.push(file);
                const homed = list.filter((l) => changing.has(l) && !missed.includes(l));
                wrote += homed.length;
                rehomed.push(...homed);
                for (const l of changed) written.add(l);
            } catch (e) {
                console.error(`TaskChange: couldn't write ${file.path}`, e);
                failed.push(file);
            }
        }
        /** @type {ChangeLine[]} */
        const toDo = [];
        // A day line of the subtask that couldn't be written keeps its ↗: its line stays in its parent too, so that
        // running it again finds the parent and finishes, the ↗ taken off
        const dayFailed = found.lines.some((l) => (l.mine || l.beneath) && this.placeOf(l.file) === "periodic" && failed.includes(l.file));
        for (const l of weighed.toDo) {
            if (dayFailed && (l.up || l.sub)) continue;
            try {
                if (await this.intoToDo(l, home)) { toDo.push(l); l.gone = true; }
                else if (!failed.includes(l.file)) failed.push(l.file);
            } catch (e) {
                console.error(`TaskChange: couldn't move a line out of ${l.file.path}`, e);
                if (!failed.includes(l.file)) failed.push(l.file);
            }
        }
        return { moved, wrote, toDo, failed, written, rehomed, outdented };
    }

    // `text`, line `l` in a periodic note, without a ↗ that links one of `left` (paths), the parents its task
    // left: it's no subtask of theirs now (OBS-256)
    /**
     * @param {string} text
     * @param {ChangeLine} l
     * @param {Set<string>} left
     * @returns {string}
     */
    withoutFrom(text, l, left) {
        const helper = plainday.AddTaskNote, H = helper.constructor;
        let bare = text.replace(/\s+$/, "");
        bare = bare.slice(0, bare.length - (bare.match(H.BLOCK_ID)?.[0].length ?? 0));
        /** @type {string[]} */
        const drop = [];
        let at = bare.length;
        for (let /** @type {RegExpMatchArray | null} */ item; (item = H.runItem(bare.slice(0, at)));) {
            at = /** @type {number} */ (item.index);
            if (!H.FROM_LINK.test(item[0])) continue;
            const target = item[0].trim().match(/^\[\[([^\]|#^]*)/)?.[1].trim();
            const note = target ? app.metadataCache.getFirstLinkpathDest(target, l.file.path) : null;
            if (note && left.has(note.path)) drop.push(item[0].trim());
        }
        return drop.length ? helper.withHome(text, null, drop, { inRun: true }) : text;
    }

    // Moves line `l`, a nested line, out of its nest with everything under it, to just after the nest at the
    // indent of the task at its top (Brian, 2026-11-09, OBS-256): out from under its parent first, then the
    // project. A line already out stays. Resolves to where it was (Outdented), `end` below `was` when it was
    // already out, or null when it can't be found; `l` holds where it is now.
    /**
     * @param {ChangeLine} l
     * @returns {Promise<Outdented | null>}
     */
    async outdent(l) {
        const tr = plainday.TimeReport;
        /** @type {Outdented | null} */
        let out = null;
        await plainday.Schedule.rewrite(l.file, (text) => {
            out = null;
            const ls = text.split("\n"), bare = ls.map((x) => x.replace(/\r$/, ""));
            const at = this.locate(ls, l);
            if (at === -1) return text;
            const top = tr.nestTop((n) => bare[n], at);
            if (top === at) {
                out = { l, was: at, end: at - 1, cut: 0 };
                return text;
            }
            const end = tr.subtreeEnd(bare, at);
            const from = /** @type {RegExpMatchArray} */ (bare[at].match(/^\s*/))[0], to = /** @type {RegExpMatchArray} */ (bare[top].match(/^\s*/))[0];
            const block = ls.splice(at, end - at + 1).map((x) => TaskChange.dedent(x, from, to));
            const after = tr.subtreeEnd(ls.map((x) => x.replace(/\r$/, "")), top) + 1;
            ls.splice(after, 0, ...block);
            out = { l, was: at, end, cut: from.length - to.length };
            Object.assign(l, { at: after, raw: block[0].replace(/\r$/, "") });
            return ls.join("\n");
        });
        return out;
    }

    // `line` with the indent `from` at its start given as `to`. With tabs and spaces mixed, it loses whole
    // characters of indent up to `from`'s width (a tab is 4, as TimeReport.indentWidth counts it), so a line
    // deeper than the moved one stays deeper. A blank line loses what it has.
    /**
     * @param {string} line
     * @param {string} from
     * @param {string} to
     * @returns {string}
     */
    static dedent(line, from, to) {
        if (!line.replace(/\r$/, "").trim()) return line.replace(/^[ \t]+/, "");
        if (line.startsWith(from)) return to + line.slice(from.length);
        const width = (/** @type {string} */ ch) => (ch === "\t" ? 4 : 1);
        const own = /** @type {RegExpMatchArray} */ (line.match(/^[ \t]*/))[0];
        const want = [...from].reduce((w, ch) => w + width(ch), 0);
        let cut = 0;
        for (let w = 0; cut < own.length && w + width(own[cut]) <= want; cut++) w += width(own[cut]);
        return to + line.slice(cut);
    }

    // Moves a task's line in a project note, with everything nested under it, to the end of `home`'s To Do,
    // at the left edge: a nested line leaves its nest. True once it's out of the old note.
    /**
     * @param {ChangeLine} l
     * @param {TFile} home
     * @returns {Promise<boolean>}
     */
    async intoToDo(l, home) {
        const tasks = plainday.TaskIds, tr = plainday.TimeReport;
        const lines = (await tasks.readNow(l.file)).split("\n").map((t) => t.replace(/\r$/, ""));
        const at = this.locate(lines, l);
        if (at === -1) return false;
        const indent = /** @type {RegExpMatchArray} */ (lines[at].match(/^\s*/))[0];
        const block = lines.slice(at, tr.subtreeEnd(lines, at) + 1).map((x) => TaskChange.dedent(x, indent, ""));
        await plainday.Schedule.rewrite(home, (t) => TaskChange.placeInToDo(t, block));
        await plainday.Schedule.rewrite(l.file, (t) => {
            const ls = t.split("\n");
            const from = this.locate(ls, l);
            if (from === -1) return t;
            // What's under it, as it is now
            ls.splice(from, tr.subtreeEnd(ls.map((x) => x.replace(/\r$/, "")), from) - from + 1);
            return ls.join("\n");
        });
        return true;
    }

    // What a change says when it's done. The lines it gave the project are named when there's more than the one
    // you ran it on, or, from AddTaskNote (`start`, its line), when one of them is another. With `quiet`, when the
    // question already said what happens (a subtask leaving its parent note, Brian, 2026-11-28), only a write that
    // failed.
    /**
     * @param {Written} result
     * @param {TFile | null} home
     * @param {{ here?: string | null, start?: ChangeLine | null, quiet?: boolean }} [options]
     * @returns {string}
     */
    said(result, home, { here = null, start = null, quiet = false } = {}) {
        const mover = plainday.MoveToProject;
        const { moved, wrote, toDo, failed } = result;
        const failing = failed.length ? `couldn't write ${failed.length === 1 ? "1 note" : `${failed.length} notes`}; run it again to finish` : "";
        if (quiet) return failing && failing[0].toUpperCase() + failing.slice(1);
        const parts = moved.map((s) => `Moved ${s.label} to ${s.to.slice(0, s.to.lastIndexOf("/"))}`);
        if (here && home) parts.push(`${here} ${wrote || toDo.length ? "was" : "is"} already in ${home.basename}`);
        const another = start && (result.rehomed ?? []).some((l) => l !== start);
        if (home && (moved.length || here || wrote > 1 || another) && wrote) parts.push(mover.linesNow(wrote, home));
        if (toDo.length) parts.push(`Its line in ${toDo[0].file.basename} went to ${home.basename}'s To Do`);
        if (failing) parts.push(failing);
        return parts.join(". ");
    }

    // One change to `home`, or with no `home`, AddTaskNote's ⋯ alone. Every write a command makes comes through
    // here, so the question, the refusal and the warning can't be skipped: find's `found`, weighed, asked,
    // checked and written. Options: `leave`, the project
    // the note stays in on *Leave it* (AddTaskNote); `stale()`, whether the line changed meanwhile; `ready()`,
    // run once nothing can stop the change, for a note that isn't made until then, false to stop; `each`, for
    // write; `here`, the note's name when MoveToProject runs on a note already there; `name`, the task's, for
    // the question when no note moves; `adds`, the note `each` links on the task's lines; `start`, AddTaskNote's
    // line, for what `said` names. Resolves to
    // { cancelled }, { refused }, or { done, ... } (write's).
    /**
     * @param {Found} found
     * @param {TFile | null} home
     * @param {{
     *   leave?: TFile | null,
     *   stale?: (() => boolean) | null,
     *   ready?: (() => Promise<boolean>) | null,
     *   each?: ((text: string, l: ChangeLine) => string) | null,
     *   here?: string | null,
     *   name?: string | null,
     *   adds?: { path: string, basename: string } | null,
     *   start?: ChangeLine | null,
     * }} [options]
     * @returns {Promise<ChangeResult>}
     */
    async run(found, home, { leave = null, stale = null, ready = null, each = null, here = null, name = null, adds = null, start = null } = {}) {
        const weighed = await this.weigh(found, home, { adds });
        if (weighed.clash) {
            const { to, label } = weighed.clash;
            new Notice(`${to.slice(0, to.lastIndexOf("/"))} already has a note named ${label}, so nothing changed`);
            return { refused: true };
        }
        const alt = leave ? await this.weigh(found, leave, { adds }) : null;
        // Leave it isn't offered when it couldn't be done: a note of that name where it would go
        // No note that moves is the start's task's own: each is a nested task's, under one of its lines (OBS-194)
        const below = !!found.own && weighed.moves.length > 0 && !weighed.moves.some((s) => /** @type {TFile[]} */ (found.own).includes(s.note));
        const answer = await this.ask(weighed, home, { leave: alt?.clash ? null : leave, name, matched: leave, alt, below });
        if (!answer) {
            new Notice("Nothing changed");
            return { cancelled: true };
        }
        if (stale?.()) {
            new Notice("The line changed while you were asked, so nothing changed");
            return { refused: true };
        }
        const [target, plan] = answer === "leave" ? [leave, alt] : [home, weighed];
        if (plan.clash) {
            const { to, label } = plan.clash;
            new Notice(`${to.slice(0, to.lastIndexOf("/"))} already has a note named ${label}, so nothing changed`);
            return { refused: true };
        }
        const hit = await this.billed(plan, target);
        if (hit) {
            new Notice(this.refused(hit));
            return { refused: true };
        }
        if (ready && !(await ready())) return { refused: true };
        // Moving a note waits for Obsidian's cache, up to a couple of seconds: say it's working meanwhile
        const busy = plan.moves.length ? new Notice(`Moving ${plan.moves.length === 1 ? plan.moves[0].note.basename : `${plan.moves.length} notes`} to ${target.basename}…`, 0) : null;
        /** @type {Written} */
        let result;
        try {
            result = await this.write(found, plan, target, { each });
        } finally {
            busy?.hide?.();
        }
        const text = this.said(result, target, { here, start, quiet: plan.parents.length > 0 });
        if (text) new Notice(text);
        // Only a line the change wrote: one that disagreed already, left as it was, the report has listed
        for (const warning of this.warned(plan.breaks.filter((b) => result.written.has(b.l)))) new Notice(warning);
        for (const note of target ? found.stays : []) {
            if (!plan.breaks.some((b) => b.note.path === note.path)) new Notice(`${note.basename} stays where it is, since nothing there is moved; the line links ${target.basename}`);
        }
        return { done: true, target, ...result };
    }
}
