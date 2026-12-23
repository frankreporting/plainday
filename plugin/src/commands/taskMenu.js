import { EditorView } from "@codemirror/view";
import { FuzzySuggestModal, Keymap, MarkdownView, moment, Notice, Platform, renderResults } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { Editor, FuzzyMatch, TFile } from "obsidian" */
/** @import { CmEditor, MomentFn } from "../host.js" */
/** @import { TaskLine } from "../shared/taskIds.js" */
/**
 * A link on a line (linksOf): what kind it is, the link as written (with any heading or block after its
 * name), its name alone, and its mark (⭕ or 🗃️ for a project or area).
 *   ahead: its forward date, where it's scheduled
 *   note:  its own note (📝), or for an event its log (📝, or the link an older event's title is wrapped in)
 *   from:  the note it was sent from, its parent (↗)
 *   home:  its project or area (⭕ or 🗃️); a project's area follows it
 *   due:   its due date's day (🚩)
 *   text:  a link in its text
 * @typedef {{ type: "note" | "home" | "due" | "ahead" | "text" | "from", link: string, name: string, mark: string }} LineLinkOf
 *
 * One entry of the menu: the words it shows, its kind beside them, the note (null for a due date's day with
 * no note yet, `day` then its date), the task's line in that note to put the cursor on (null for none), and
 * the link to open it by, as a click on it would (null to open the note itself). An action has no note: it
 * says what it does instead (`action`).
 * @typedef {{ label: string, kind: string, file: TFile | null, line: number | null, link: string | null, day: string | null, action?: Action }} Stop
 *
 * An action on the line (OBS-356): its name, and either the command it runs (its class, and its id for the
 * hotkey) or the mark it sets on the task line's box (`line`, read as `text`). `hotkey` is the command's, as
 * Settings → Hotkeys has it, or "" for none.
 * @typedef {"Schedule" | "DueDate" | "AddTaskNote" | "AddProjectLink" | "ToggleTimeEntry" | "ToggleNonBillable"} ActionClass
 * @typedef {{ name: string, run: ActionClass | null, id: string | null, mark: string | null, line: number, text: string, hotkey: string }} Action
 *
 * The list in Obsidian's prompt, as the menu moves through it: the entries it shows, the one selected, and
 * selecting or choosing one
 * @typedef {{ values: FuzzyMatch<Stop>[] | null, selectedItem: number, setSelectedItem(n: number, evt: KeyboardEvent): void, useSelectedItem(evt: KeyboardEvent): void }} Chooser
 *
 * Where the popup goes (place): its left edge, its top edge (its bottom one when `above`), and the most height
 * it may take. `tight`: neither side of the line has room, so it covers the line.
 * @typedef {{ x: number, y: number, height: number, above: boolean, tight: boolean }} Place
 */

export default class TaskMenu {
    // The "Task menu" command (OBS-187): a type-to-filter list of everything the task on the cursor's line
    // connects to, in this order (Brian, 11/28):
    //   1. where it's scheduled: the day, week, month or year holding its open line, else the one it was done
    //      or canceled on, else where its sent line's forward date points;
    //   2. upward from the task: its own note (📝), its parent (the note it was sent from, and any ↗), its
    //      project or area (⭕ or 🗃️) and a project's area, then its due date's day (🚩), read from every line
    //      of the task;
    //   3. the links in its text;
    //   4. the days it was worked on, its [>] lines in the periodic notes, newest first, always last (Brian, 11/28).
    // A task's lines are the ones ending in its ID (TaskIds.gather), and only when they're a task's
    // (TaskIds.isTask): a line with no ID, or a block ID of your own, lists its own links. From a plain bullet
    // or a time entry, that line's own links come first, then the list of the task it's under. A nested task,
    // or a task under an event, lists only what its own lines link to, never the links or days of the line it's
    // under (OBS-376, Brian, 12/18). An event lists its own links: its log, its ⭕ and the links in its text.
    // The task the menu acts on is named at the top, above the list, on every line: the task or event line the
    // cursor is on, or the one its bullet or time entry is under. It's no entry, so it's never selected, and it
    // stays while you type (OBS-376).
    // One entry per note, the first; the note you're in is left out, and so is a link to a note that
    // doesn't exist, except a due date's day. Enter opens the entry in this tab, ⌘ Enter in a split to the
    // right; a note holding one of the task's lines opens with the cursor on it, unfolded, and any other
    // as a click on its link would. A due date's day with no note yet is made after asking, as Jump to
    // date makes one. Opening writes nothing, and the menu reads once, when the key is pressed.
    //
    // Its actions (OBS-356, Brian, 12/2) come between the links and the days worked: the commands that work on
    // the line, as their hotkeys would (Schedule, Due date, Add note, Add to project, the timer, Toggle
    // non-billable), then Complete and Cancel, which set the task line's box as a click on it does. Each entry
    // starts with a mark that says its kind, in a column of its own: the line's own (📝 ↗ ⭕ 🗃 🚩), else 🗓️ where
    // it's scheduled, ✅ where it was done, ❌ where it was canceled, ⏱️ a day worked, 🔗 a link in its text (a
    // day's too), and ⚡ an action (OBS-411, Brian, 12/18). While nothing is typed, a heading names each group
    // (Links, Actions, Days worked), and ⌘↓ and ⌘↑ jump between them.
    //
    // The list is Obsidian's prompt drawn as a small popup beside the line, like the slash command menu, on
    // every device (OBS-411, Brian, 12/14): below the line, or above it where there's more room, never over it.
    static PLACEHOLDER = "Open a link or edit task...";
    static NOTHING = "Nothing to open or run from this line";
    // Ends the name of an action that works on the line at the top of the nest, not the one the menu names (OBS-414)
    static PARENT = " (applies to parent)";
    // The marks this menu adds: where the task is scheduled, was done or was canceled, a day it was worked on,
    // a link in its text, and an action
    static DAY = "🗓️";
    static DONE = "✅";
    static CANCELED = "❌";
    static WORKED = "⏱️";
    static LINK = "🔗";
    static ACTION = "⚡";
    // The groups' headings, in the menu's order
    static HEADINGS = { links: "Links", actions: "Actions", days: "Days worked" };
    // The popup, in px: the most height it takes, the least its list may be cut to (about five entries), its gap
    // from the line, its margin from the window's edges, and the space iOS's own search field takes at the bottom
    static MAX_PX = 600;
    static LIST_PX = 160;
    static GAP_PX = 4;
    static EDGE_PX = 10;
    static SEARCH_PX = 72;
    // How long an iPhone takes to put that field away: Obsidian asks 100 ms after the menu closes, then it slides
    static IOS_SEARCH_MS = 350;

    async invoke() {
        const view = app.workspace.getActiveViewOfType(MarkdownView);
        // In reading view the cursor is hidden, so there's no line to start from
        const editor = view?.file && view.getMode() === "source" ? view.editor : null;
        if (!view?.file || !editor) { new Notice("Put the cursor on a line of a note in editing view first"); return; }
        if (!plainday.TaskChange.ready()) return;
        const file = view.file;
        const lines = plainday.TimeReport.lines(editor.getValue()), at = editor.getCursor().line;
        const { stops, name } = await this.stops(file, (n) => lines[n], at);
        const entries = this.entries(stops, this.actions(file, lines, at));
        if (!entries.length) { new Notice(TaskMenu.NOTHING); return; }
        const choice = await this.pick(entries, TaskMenu.PLACEHOLDER, name, /** @type {CmEditor} */ (editor).cm);
        if (!choice) return;
        const { item } = choice;
        try {
            if (item.action) await this.run(item.action, editor);
            else await this.open(item, choice.split, file);
        } catch (err) {
            console.error("TaskMenu:", err);
            new Notice(`Couldn't ${item.action ? "run" : "open"} ${item.action?.name ?? item.label}: ${err.message}`);
        }
    }

    // The menu's entries in order (OBS-356): the links, then the actions, then the days worked
    /**
     * @param {Stop[]} stops
     * @param {Action[]} actions
     * @returns {Stop[]}
     */
    entries(stops, actions) {
        /** @type {Stop[]} */
        const acts = actions.map((action) => ({ label: `${TaskMenu.ACTION} ${action.name}`, kind: "", file: null, line: null, link: null, day: null, action }));
        return [...stops.filter((s) => this.groupOf(s) === "links"), ...acts, ...stops.filter((s) => this.groupOf(s) === "days")];
    }

    // Which group an entry is in, under its heading
    /** @param {Stop} stop @returns {keyof typeof TaskMenu.HEADINGS} */
    groupOf(stop) {
        return stop.action ? "actions" : stop.kind === "worked" ? "days" : "links";
    }

    // The actions that work on line `i` of `file` (`lines`, as the editor has them), in the menu's order. Each
    // works on the line its command's hotkey would: the task line the cursor is on, or the nearest one above a
    // plain bullet or time entry. One is left out where its command would only refuse or change nothing:
    //   Schedule, Due date: a task line, not an event (the calendar moves it, and it has no deadline);
    //   Add note: a task line or an event, but not one the calendar moved to another day;
    //   Add to project: a task line or an event, in a day, week, month or year note;
    //   the timer: where ⌘T would start or stop one from this line, named for which;
    //   Toggle non-billable: where it would put a 🆓 on or take it off;
    //   Complete, Cancel: a task line not already done, or canceled.
    // Time counts only at the top of a nest, so from a nested task the timer and Toggle non-billable work on the
    // task or event it's under, and their names say so (forLine; OBS-414, Brian, 12/18).
    // None in a note outside Plainday's folders, or on a line Obsidian doesn't show as text (in a code block or
    // a comment). Pure but for the reads of the note's kind, the clock and the hotkeys.
    /**
     * @param {TFile} file
     * @param {string[]} lines
     * @param {number} i
     * @returns {Action[]}
     */
    actions(file, lines, i) {
        const tasks = plainday.TaskIds, report = plainday.TimeReport;
        if (!tasks.inSystem(file)) return [];
        const at = report.taskAt((n) => lines[n], i), text = lines[at] ?? "";
        if (report.scan(lines).hidden[at]) return [];
        const event = report.eventKind(text);
        const box = /^\s*[-*+]\s+\[(.)\]/.exec(text)?.[1] ?? null;
        const task = box !== null && event === null;
        /** @type {Action[]} */
        const out = [];
        const hotkey = (/** @type {string} */ id) => app.hotkeyManager?.printHotkeyForCommand(`plainday:${id}`) ?? "";
        const command = (/** @type {string} */ name, /** @type {ActionClass} */ run, /** @type {string} */ id) => out.push({ name, run, id, mark: null, line: at, text, hotkey: hotkey(id) });
        const mark = (/** @type {string} */ name, /** @type {string} */ m) => out.push({ name, run: null, id: null, mark: m, line: at, text, hotkey: "" });
        if (task) command("Schedule", "Schedule", "schedule");
        if (task) command("Due date", "DueDate", "due-date");
        if ((task || event) && event !== "forwarded") command("Add note", "AddTaskNote", "add-note");
        if ((task || event) && tasks.kindOf(file) !== "other") command("Add to project", "AddProjectLink", "add-project-link");
        const timer = this.timerName(file, lines, i);
        if (timer) command(timer, "ToggleTimeEntry", "toggle-time-entry");
        const free = plainday.ToggleNonBillable.toggled(lines, i);
        if (free.notice === undefined) command(this.forLine("Toggle non-billable", free.at, i, at), "ToggleNonBillable", "toggle-non-billable");
        if (task && box !== "x" && box !== "X") mark("Complete", "x");
        if (task && box !== "-") mark("Cancel", "-");
        return out;
    }

    // An action's name, with PARENT when the line it works on (`on`) is neither the cursor's (`i`) nor the one the
    // menu names (`at`)
    /**
     * @param {string} name
     * @param {number} on
     * @param {number} i
     * @param {number} at
     * @returns {string}
     */
    forLine(name, on, i, at) {
        return on === i || on === at ? name : name + TaskMenu.PARENT;
    }

    // What ⌘T would do from line `i`, worked out as it works it out and writing nothing: "Start timer",
    // "Stop timer" (a running one, or a question which), or null where it would open its list of today's tasks
    // or say why it can't. It works on the running entry the cursor is on, else on the task or event at the top
    // of the nest, as toggleEntry has it.
    /**
     * @param {TFile} file
     * @param {string[]} lines
     * @param {number} i
     * @returns {string | null}
     */
    timerName(file, lines, i) {
        const timer = plainday.ToggleTimeEntry, report = plainday.TimeReport;
        const now = /** @type {MomentFn} */ (moment)().format("h:mma");
        const r = report.toggleEntry(lines, i, now, timer.daysAgo(file), timer.canStart(file));
        const name = r.action === "start" ? "Start timer" : r.action === "stop" || r.jump || r.choose ? "Stop timer" : null;
        if (!name) return null;
        const on = report.openLines(lines).includes(i) ? i : report.anchorLine(lines, i);
        return this.forLine(name, on, i, report.taskAt((n) => lines[n], i));
    }

    // Runs an action, a frame after the menu has closed, so the Enter that picked it can't reach a box its command
    // opens (OBS-50). On an iPhone it waits for iOS to put its own search field away, which Obsidian asks for only
    // after the menu has closed: a box that takes the keyboard sooner leaves the field's ✕ on screen. A command runs as its hotkey runs it, on the line the cursor is on, which the menu never
    // moves. Complete and Cancel set the box through the editor, as your own edit, so CheckOff follows them to the
    // task's other lines as it follows a click (OBS-232), unless the line changed while the menu was open.
    /**
     * @param {Action} action
     * @param {Editor} editor
     * @returns {Promise<void>}
     */
    async run(action, editor) {
        await new Promise((done) => {
            if (Platform.isIosApp && Platform.isPhone) window.setTimeout(() => done(undefined), TaskMenu.IOS_SEARCH_MS);
            else window.requestAnimationFrame(() => done(undefined));
        });
        // Through Undo, as from the palette: ⌘Z takes back what Schedule or Due date wrote in every note (OBS-390)
        if (action.run) {
            const script = plainday[action.run];
            return plainday.Undo ? plainday.Undo.command(action.run, () => script.invoke()) : script.invoke();
        }
        if (editor.getLine(action.line) !== action.text) { new Notice("The line changed while the menu was open, so nothing was changed"); return; }
        const ch = /^\s*[-*+]\s+\[/.exec(action.text)?.[0].length ?? 0;
        editor.replaceRange(/** @type {string} */ (action.mark), { line: action.line, ch }, { line: action.line, ch: ch + 1 });
    }

    // The menu for line `i` of `file` (`lineAt(n)` gives line n, undefined past the end): { stops, name }, the
    // entries in order and the name of the line it acts on (nameLine)
    /**
     * @param {TFile} file
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @returns {Promise<{ stops: Stop[], name: string }>}
     */
    async stops(file, lineAt, i) {
        // The line it acts on, as its actions do: the task line the cursor is on, or the one it's under
        const at = plainday.TimeReport.taskAt(lineAt, i), text = lineAt(at) ?? "";
        // The cursor's line first, when it's a bullet or time entry under that line
        const stops = at === i ? [] : this.own(lineAt(i) ?? "", file);
        const lines = await this.taskLines(file, text);
        // A nested line gather leaves out (one with an ID but no forward date, outside the periodic notes) is
        // read all the same
        if (lines && !lines.some((l) => l.file.path === file.path && l.line === at)) stops.push(...this.own(text, file));
        stops.push(...(lines ? this.taskStops(lines, file, at) : this.own(text, file)));
        return { stops: this.tidy(stops, file, lines ?? []), name: this.nameLine(text) };
    }

    // What the menu calls the line it acts on: a task's or an event's text, without its box, an event's time,
    // the links that end it or its ID, as the notices name it (TimeReport.taskText), and a web link as its words;
    // any other list item's text, such as a log's bullet; "" for a line that's neither. Pure.
    /** @param {string} text @returns {string} */
    nameLine(text) {
        const report = plainday.TimeReport;
        if (plainday.TaskIds.constructor.CHECKBOX.test(text) || report.eventKind(text) !== null) return report.taskText(report.classify(text).body).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
        return /^\s*(?:[-*+]|\d+[.)])\s/.test(text) ? report.itemLabel(text) : "";
    }

    // The task's lines when `text`, a line of `file`, is a task's line (its ID is a task's), else null.
    // Not an event's (an event's ID is the calendar's), and not a line in a note outside the system, where
    // no command finds a task's lines (rule 12).
    /**
     * @param {TFile} file
     * @param {string} text
     * @returns {Promise<TaskLine[] | null>}
     */
    async taskLines(file, text) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        const id = T.CHECKBOX.test(text) && !T.isEvent(text) ? T.idOf(text) : null;
        if (!id || !tasks.inSystem(file)) return null;
        const lines = await tasks.gather(id, [file]);
        return lines.length && T.isTask(lines) ? lines : null;
    }

    // The entries for a task's lines, in the menu's order (invoke), before tidy. `file` and `at` are
    // where the line the menu acts on is, whose links are read first. When that's a subtask's line under its
    // task in a periodic note, the subtask's other lines like it count as where it's scheduled or done too, and
    // with none of those its own forward date says where.
    /**
     * @param {TaskLine[]} lines
     * @param {TFile} file
     * @param {number} at
     * @returns {Stop[]}
     */
    taskStops(lines, file, at) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        const read = plainday.PeriodicNotes.reader();
        const periodic = (/** @type {TaskLine} */ l) => tasks.kindOf(l.file) !== "other";
        const here = (/** @type {TaskLine} */ l) => l.file.path === file.path && l.line === at;
        // The cursor's line first, then the open lines, then the rest, so their links lead
        const ordered = [...lines].sort((a, b) => Number(here(b)) - Number(here(a)) || Number(this.isOpen(b) && periodic(b)) - Number(this.isOpen(a) && periodic(a)));
        /** @type {Stop[]} */
        const out = [];
        // A periodic note holding one of its lines, with its kind's mark
        const marks = /** @type {Record<string, string>} */ ({ done: TaskMenu.DONE, canceled: TaskMenu.CANCELED, worked: TaskMenu.WORKED });
        const lineStop = (/** @type {TaskLine} */ l, /** @type {string} */ kind) => ({ label: `${marks[kind] ?? TaskMenu.DAY} ${this.nameOf(l.file)}`, kind, file: l.file, line: l.line, link: null, day: null });

        // 1. Where it's scheduled
        const nested = lines.some((l) => l.sub && here(l));
        const open = lines.filter((l) => periodic(l) && (nested || !l.sub) && this.isOpen(l));
        const done = lines.filter((l) => periodic(l) && (nested || !l.sub) && (l.task === "x" || l.task === "-"));
        if (open.length) out.push(...open.map((l) => lineStop(l, "scheduled")));
        else if (done.length) out.push(...done.map((l) => lineStop(l, l.task === "x" ? "done" : "canceled")));
        else {
            for (const l of lines.filter((x) => !periodic(x) || (nested && here(x)))) {
                const fwd = T.forwardOf(l.text, read);
                if (fwd) out.push(...this.stopsOf([{ type: "ahead", link: `${fwd.linkpath}${fwd.id ? `#^${fwd.id}` : ""}`, name: fwd.linkpath, mark: "" }], l.file));
            }
        }

        // 2. Upward from the task, its note, its parent, its project or area and a project's area, then its due date
        // and the links in its text, from every line
        const links = ordered.map((l) => ({ l, links: this.linksOf(l.text) }));
        const ofType = (/** @type {LineLinkOf["type"]} */ type) => {
            for (const { l, links: ls } of links) out.push(...this.stopsOf(ls.filter((x) => x.type === type), l.file));
        };
        ofType("note");
        for (const l of lines.filter((x) => !periodic(x))) out.push({ ...lineStop(l, "parent"), label: `↗ ${this.nameOf(l.file)}` });
        ofType("from");
        ofType("home");
        ofType("due");
        ofType("text");

        // 4. The days it was worked on, newest first
        const dateOf = (/** @type {TaskLine} */ l) => read(l.file.basename)?.date ?? "";
        const past = lines.filter((l) => periodic(l) && l.task === ">").sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
        out.push(...past.map((l) => lineStop(l, "worked")));
        return out;
    }

    // A line's own links, as entries, in linksOf's order
    /**
     * @param {string} text
     * @param {TFile} file
     * @returns {Stop[]}
     */
    own(text, file) {
        return this.stopsOf(this.linksOf(text), file);
    }

    // Whether a task line is open: anything but [>], done or canceled
    /** @param {{ task: string }} l @returns {boolean} */
    isOpen(l) {
        return l.task !== ">" && l.task !== "x" && l.task !== "-";
    }

    // The links on a line, by kind, as the time report reads the run of links that ends it (lineLinks), with
    // its forward date (TaskIds.forwardOf) and the links in its text, in the menu's order: its forward date,
    // its note, its ↗, its project or area, its due date, then the links in its text. Pure but for the reader
    // of periodic note names.
    /**
     * @param {string} text
     * @returns {LineLinkOf[]}
     */
    linksOf(text) {
        const report = plainday.TimeReport, T = plainday.TaskIds.constructor;
        const read = plainday.PeriodicNotes.reader();
        const event = report.eventKind(text) !== null;
        const run = report.lineLinks(report.classify(text).body, read);
        /** @type {LineLinkOf[]} */
        const out = [];
        const of = (/** @type {LineLinkOf["type"]} */ type, /** @type {{ target: string, alias: string }} */ l) => ({ type, link: l.target, name: l.target, mark: l.alias.replace(/[\s️]/gu, "") });
        const fwd = T.forwardOf(text, read);
        if (fwd) out.push({ type: "ahead", link: `${fwd.linkpath}${fwd.id ? `#^${fwd.id}` : ""}`, name: fwd.linkpath, mark: "" });
        out.push(...run.notes.map((l) => of("note", l)));
        // An older event's title wrapped in its log's link is its log too, and isn't listed again as a link
        if (run.title) out.push(of("note", run.title));
        out.push(...run.from.map((l) => of("from", l)), ...run.marks.map((l) => of("home", l)), ...run.due.map((l) => of("due", l)));
        // The links in the text: before the run that ends the line, an event's wrapped title aside
        const body = T.splitRun(text, read).text;
        for (const m of body.matchAll(/\[\[([^[\]|]+)(?:\|[^[\]]*)?\]\]/g)) {
            const link = m[1].trim(), name = link.split(/[#^]/)[0].trim();
            if (!name || (run.title && name === run.title.target)) continue;
            out.push({ type: "text", link, name, mark: "" });
        }
        if (event) for (const l of out) if (l.type === "note") l.mark = "log";
        return out;
    }

    // Links as entries: each resolved from `from`'s path. One to no note is dropped, but a due date's day,
    // which keeps its date to be made.
    /**
     * @param {LineLinkOf[]} links
     * @param {TFile} from
     * @returns {Stop[]}
     */
    stopsOf(links, from) {
        /** @type {Stop[]} */
        const out = [];
        for (const l of links) {
            const file = app.metadataCache.getFirstLinkpathDest(l.name, from.path);
            const period = file ? null : plainday.PeriodicNotes.reader()(l.name);
            if (!file && !(l.type === "due" && period?.unit === "day")) continue;
            const name = file ? this.nameOf(file) : this.dayName(/** @type {string} */ (period?.date));
            const stop = (/** @type {string} */ label, /** @type {string} */ kind) => ({ label, kind, file, line: null, link: file ? l.link : null, day: file ? null : period?.date ?? null });
            if (l.type === "note") out.push(stop(`${plainday.AddTaskNote.constructor.NOTE_MARK} ${name}`, l.mark === "log" ? "log" : "note"));
            else if (l.type === "home" && l.mark === "🗃") out.push(stop(`🗃️ ${name}`, "area"));
            else if (l.type === "home") {
                out.push(stop(`⭕ ${name}`, "project"));
                // Its area, the next note up (Brian, 11/28)
                const area = file ? this.areaOf(file) : null;
                if (area) out.push({ label: `🗃️ ${area.basename}`, kind: "area", file: area, line: null, link: null, day: null });
            }
            else if (l.type === "due") out.push(stop(`🚩 ${name}`, "due"));
            else if (l.type === "ahead") out.push(stop(`${TaskMenu.DAY} ${name}`, "scheduled"));
            else if (l.type === "from") out.push(stop(`↗ ${name}`, "parent"));
            else out.push(stop(`${TaskMenu.LINK} ${name}`, "link"));
        }
        return out;
    }

    // A project's area: the nearest area's folder note above it, as the time report files a project (rule 3),
    // or null
    /** @param {TFile} project @returns {TFile | null} */
    areaOf(project) {
        const report = plainday.TimeReport, index = report.appIndex();
        const path = report.nearestProjectFolder(report.dirname(project.path), project.path, index, (p) => index.isArea(p));
        return path ? app.vault.getFileByPath(path) : null;
    }

    // One entry per note, the first, with the cursor on the task's line in it when it holds one; the note
    // you're in left out. A parent that's also the task's project or area shows as that (the plan, 11/28).
    /**
     * @param {Stop[]} stops
     * @param {TFile} here
     * @param {TaskLine[]} lines
     * @returns {Stop[]}
     */
    tidy(stops, here, lines) {
        /** @type {Map<string, Stop>} */
        const seen = new Map();
        /** @type {Stop[]} */
        const out = [];
        for (const s of stops) {
            const key = s.file ? s.file.path : `day:${s.day}`;
            if (s.file?.path === here.path) continue;
            const was = seen.get(key);
            if (was) {
                if (was.kind === "parent" && (s.kind === "project" || s.kind === "area")) Object.assign(was, { label: s.label, kind: s.kind });
                continue;
            }
            const line = s.line ?? lines.find((l) => l.file.path === s.file?.path && !l.sub)?.line ?? lines.find((l) => l.file.path === s.file?.path)?.line ?? null;
            const kept = { ...s, line };
            seen.set(key, kept);
            out.push(kept);
        }
        return out;
    }

    // A note as an entry names it: a periodic note as Schedule's prompt says it ("Sat 9/19", "Wk of 9/13",
    // "Sep. 2026", "2026"), any other by its name
    /** @param {TFile} file @returns {string} */
    nameOf(file) {
        return plainday.TaskIds.kindOf(file) === "other" ? file.basename : plainday.Schedule.labelOf(file);
    }

    // A day with no note yet, as nameOf names a day's note: "Fri 9/25"
    /** @param {string} date @returns {string} */
    dayName(date) {
        const day = /** @type {MomentFn} */ (moment)(date, "YYYY-MM-DD", true);
        return `${day.format("ddd")} ${plainday.Dates.day(day)}`;
    }

    // Where ⌘↓ (`down`) or ⌘↑ goes from entry `at` of the list as it shows (`shown`): while the headings show
    // (`grouped`, nothing typed), the first entry of the next or the previous group, and past the last or the
    // first group, the last or the first entry; while you type, the last or the first entry
    /**
     * @param {Stop[]} shown
     * @param {number} at
     * @param {boolean} down
     * @param {boolean} grouped
     * @returns {number}
     */
    sectionStep(shown, at, down, grouped) {
        const last = Math.max(0, shown.length - 1);
        if (!grouped) return down ? last : 0;
        const starts = shown.map((_, n) => n).filter((n) => n === 0 || this.groupOf(shown[n]) !== this.groupOf(shown[n - 1]));
        const k = starts.filter((s) => s <= at).length - 1;
        return down ? starts[k + 1] ?? last : starts[k - 1] ?? 0;
    }

    // An entry's label in two: its mark, and its name with the ranges of a match on the label that fall in the
    // name, counted from its start (the kind that follows the label in the text matched is never drawn). Pure.
    /**
     * @param {string} label
     * @param {[number, number][]} matches
     * @returns {{ mark: string, name: string, matches: [number, number][] }}
     */
    split(label, matches) {
        const cut = label.indexOf(" ") + 1;
        const inName = matches.map(([from, to]) => /** @type {[number, number]} */ ([Math.max(from, cut) - cut, Math.min(to, label.length) - cut]));
        return { mark: label.slice(0, cut).trim(), name: label.slice(cut), matches: inName.filter(([from, to]) => from < to) };
    }

    // Where the popup goes, in the window's px: below the line when its list fits there or there's more room
    // than above, else above it, cut to the room on that side, with its left edge at the cursor (`x`), kept in
    // the room. `size` is its width, its height with the whole list, and the least height it's useful at. With
    // less than that on both sides (`tight`), it goes over the line, inside the room. Pure.
    /**
     * @param {{ x: number, top: number, bottom: number }} line
     * @param {{ width: number, height: number, least: number }} size
     * @param {{ left: number, top: number, right: number, bottom: number }} room
     * @returns {Place}
     */
    static place(line, size, room) {
        const want = Math.min(size.height, TaskMenu.MAX_PX);
        const top = Math.max(line.bottom + TaskMenu.GAP_PX, room.top), bottom = Math.min(line.top - TaskMenu.GAP_PX, room.bottom);
        const below = room.bottom - top, over = bottom - room.top;
        const x = Math.max(room.left, Math.min(line.x, room.right - size.width));
        const above = below < want && over > below, side = above ? over : below;
        if (side >= Math.min(want, size.least)) return { x, y: above ? bottom : top, height: Math.min(TaskMenu.MAX_PX, side), above, tight: false };
        const y = Math.max(room.top, Math.min(top, room.bottom - want));
        return { x, y, height: Math.min(TaskMenu.MAX_PX, room.bottom - y), above: false, tight: true };
    }

    // Where it goes on a phone, whose screen has no room for both the line and a useful list (Brian, 12/23): over
    // the note, up from the room's bottom, just above the keyboard, as tall as its list needs and the room
    // allows. The task's name at its top says what it acts on. Pure.
    /**
     * @param {{ left: number, top: number, right: number, bottom: number }} room
     * @returns {Place}
     */
    static fill(room) {
        return { x: room.left, y: room.bottom, height: Math.max(0, room.bottom - room.top), above: true, tight: false };
    }

    // Puts the open prompt beside the cursor's line in `cm`, or on a phone over the note (fill), which then never
    // scrolls, and keeps it there while the window's size or a
    // phone's keyboard changes: Obsidian gives the keyboard's height in --keyboard-height, on the root element,
    // and no resize comes with it. The line's box is the whole line's, with its wrapped rows and the row its
    // links may take. A line scrolled out of view is brought back first, and one with too little room on both
    // sides is scrolled to the top, each once. Returns what stops it, for when the menu closes.
    /**
     * @param {FuzzySuggestModal<Stop>} modal
     * @param {EditorView} cm
     * @returns {() => void}
     */
    anchor(modal, cm) {
        const { containerEl, modalEl, resultContainerEl: list } = modal;
        const win = containerEl.win, root = containerEl.doc.documentElement;
        let full = 0, shown = false, raised = false, open = true;
        const scroll = (/** @type {"center" | "start"} */ y) => {
            containerEl.addClass("plainday-menu-moving");
            cm.dispatch({ effects: EditorView.scrollIntoView(cm.state.selection.main.head, { y }) });
            // Placed two frames on, once CodeMirror has scrolled and measured
            win.requestAnimationFrame(() => win.requestAnimationFrame(place));
        };
        const put = (/** @type {Place} */ at, /** @type {DOMRect} */ box) => {
            containerEl.toggleClass("plainday-menu-above", at.above);
            const y = at.above ? box.bottom - at.y : at.y - box.top;
            modalEl.setCssProps({ "--plainday-menu-x": `${at.x - box.left}px`, "--plainday-menu-y": `${y}px`, "--plainday-menu-h": `${at.height}px` });
        };
        const place = () => {
            if (!open || !cm.dom.isConnected) return;
            containerEl.removeClass("plainday-menu-moving");
            const css = win.getComputedStyle(containerEl.doc.body), px = (/** @type {string} */ name) => parseFloat(css.getPropertyValue(name)) || 0;
            const box = containerEl.getBoundingClientRect(), edge = TaskMenu.EDGE_PX;
            const under = Math.max(px("--keyboard-height"), px("--safe-area-inset-bottom")) + (modalEl.hasClass("mod-native-search") ? TaskMenu.SEARCH_PX : 0);
            const room = {
                left: box.left + px("--safe-area-inset-left") + edge, right: box.right - px("--safe-area-inset-right") - edge,
                top: box.top + px("--safe-area-inset-top") + edge, bottom: Math.min(box.bottom, win.innerHeight - under) - edge,
            };
            if (Platform.isPhone) { put(TaskMenu.fill(room), box); return; }
            // The cursor first: asking for it makes CodeMirror measure what's waiting, which the line's box doesn't
            const head = cm.state.selection.main.head, x = cm.coordsAtPos(head)?.left ?? cm.contentDOM.getBoundingClientRect().left;
            const block = cm.lineBlockAt(head), line = { x, top: cm.documentTop + block.top, bottom: cm.documentTop + block.bottom };
            // The part of the note that shows, below a phone's header and above its keyboard
            const pane = cm.scrollDOM.getBoundingClientRect(), header = Math.max(0, ...cm.state.facet(EditorView.scrollMargins).map((f) => f(cm)?.top ?? 0));
            if (!shown && (line.bottom <= pane.top + header || line.top >= Math.min(pane.bottom, room.bottom))) { shown = true; scroll("center"); return; }
            // Its height with the whole list, kept from before you typed
            const rest = modalEl.offsetHeight - list.clientHeight;
            full = Math.max(full, rest + list.scrollHeight);
            const at = TaskMenu.place(line, { width: modalEl.offsetWidth, height: full, least: rest + TaskMenu.LIST_PX }, room);
            if (at.tight && !raised) { raised = true; scroll("start"); return; }
            put(at, box);
        };
        const keyboard = new MutationObserver(place);
        keyboard.observe(root, { attributes: true, attributeFilter: ["style"] });
        win.addEventListener("resize", place);
        place();
        return () => { open = false; keyboard.disconnect(); win.removeEventListener("resize", place); };
    }

    // The type-to-filter list, an action's hotkey beside it; an entry's kind isn't drawn, since its mark says it,
    // but typing it finds the entry. It opens beside the cursor's line in `cm`, or over the note on a phone (anchor). While nothing is typed, a heading above each group (OBS-356, Brian, 11/28); typing ranks the entries
    // by how well they match, so the groups break up and the headings go. A heading is drawn before its group's
    // first entry, outside Obsidian's list of entries, so ↑ and ↓ pass over it. `name` (nameLine), unless it's
    // "", goes between the box and the list, outside the part Obsidian redraws as you type, so it stays.
    // Resolves to { item, split } (split: chosen with ⌘ Enter), or null.
    /**
     * @param {Stop[]} stops
     * @param {string} placeholder
     * @param {string} name
     * @param {EditorView} cm
     * @returns {Promise<{ item: Stop, split: boolean } | null>}
     */
    pick(stops, placeholder, name, cm) {
        // The modal's own methods have their own `this`
        const groupOf = (/** @type {Stop} */ s) => this.groupOf(s);
        const sectionStep = (/** @type {Stop[]} */ shown, /** @type {number} */ at, /** @type {boolean} */ down, /** @type {boolean} */ grouped) => this.sectionStep(shown, at, down, grouped);
        const split = (/** @type {string} */ label, /** @type {[number, number][]} */ matches) => this.split(label, matches);
        return new Promise((resolve) => {
            let chosen = false, stop = () => {};
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return stops; }
                /** @param {Stop} item */
                getItemText(item) { return item.kind ? `${item.label} ${item.kind}` : item.label; }
                /**
                 * @param {FuzzyMatch<Stop>} match
                 * @param {HTMLElement} el
                 */
                renderSuggestion(match, el) {
                    const { item } = match, { mark, name, matches } = split(item.label, match.match.matches);
                    const n = stops.indexOf(item), group = groupOf(item), list = el.parentElement;
                    if (list && !this.inputEl.value.trim() && (n === 0 || groupOf(stops[n - 1]) !== group)) {
                        list.insertBefore(list.createDiv({ cls: "plainday-menu-heading", text: TaskMenu.HEADINGS[group] }), el);
                    }
                    el.addClass("mod-complex");
                    el.createDiv({ cls: "suggestion-icon plainday-menu-mark", text: mark });
                    renderResults(el.createDiv({ cls: "suggestion-content" }).createDiv({ cls: "suggestion-title" }), name, { score: match.match.score, matches });
                    if (item.action?.hotkey) el.createDiv({ cls: "suggestion-aux" }).createEl("kbd", { cls: "suggestion-hotkey", text: item.action.hotkey });
                }
                /**
                 * @param {Stop} item
                 * @param {MouseEvent | KeyboardEvent} evt
                 */
                onChooseItem(item, evt) { chosen = true; resolve({ item, split: !!evt && !!Keymap.isModEvent(evt) }); }
                // Before a phone slides it away, so nothing moves it, or the note, meanwhile
                close() { stop(); super.close(); }
                // Obsidian closes the modal before it reports the choice
                onClose() { window.setTimeout(() => { if (!chosen) resolve(null); }, 0); }
            })(app);
            const chooser = /** @type {typeof modal & { chooser: Chooser }} */ (modal).chooser;
            const step = (/** @type {boolean} */ down) => (/** @type {KeyboardEvent} */ evt) => {
                const shown = (chooser.values ?? []).map((v) => v.item);
                if (shown.length) chooser.setSelectedItem(sectionStep(shown, chooser.selectedItem, down, !modal.inputEl.value.trim()), evt);
                return false;
            };
            modal.setPlaceholder(placeholder);
            modal.containerEl.addClass("plainday-menu");
            if (name) modal.resultContainerEl.before(modal.modalEl.createDiv({ cls: "plainday-menu-task", text: name }));
            modal.setInstructions([{ command: "↵", purpose: "open or run" }, { command: "⌘ ↵", purpose: "open to the right" }, { command: "⌘ ↑↓", purpose: "sections" }]);
            modal.scope.register(["Mod"], "Enter", (evt) => { chooser.useSelectedItem(evt); return false; });
            modal.scope.register(["Mod"], "ArrowDown", step(true));
            modal.scope.register(["Mod"], "ArrowUp", step(false));
            modal.open();
            stop = this.anchor(modal, cm);
        });
    }

    // Where the cursor goes on a task's line: the start of its text, after its bullet and checkbox (Brian, 11/28)
    static TEXT_START = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/;

    // Opens an entry, in this tab or (`split`) a split to the right. A note holding one of the task's lines opens
    // through that line's own block link, as a click on one does, so Obsidian highlights the line, then the cursor
    // goes to the start of its text, unfolded (Brian, 11/28); any other entry as a click on its link would; a due
    // date's day with no note yet after asking, as Jump to date makes one. `from` is the note the menu ran in.
    /**
     * @param {Stop} stop
     * @param {boolean} split
     * @param {TFile} from
     * @returns {Promise<void>}
     */
    async open(stop, split, from) {
        const leaf = () => (split ? app.workspace.getLeaf("split", "vertical") : app.workspace.getLeaf(false));
        let file = stop.file;
        if (!file) {
            const jump = plainday.JumpToDate;
            const target = jump.target({ unit: "day", date: /** @type {string} */ (stop.day) }, plainday.DatePrompt.weekRules());
            file = app.vault.getFileByPath(target.path);
            if (!file) {
                if (!jump.skipping() && !(await jump.confirm(target))) return;
                file = await jump.create(target);
            }
            await leaf().openFile(file);
            return;
        }
        if (stop.line === null) {
            await app.workspace.openLinkText(stop.link ?? file.path, from.path, split ? "split" : false);
            return;
        }
        const text = plainday.TimeReport.lines(await plainday.TaskIds.readNow(file))[stop.line] ?? "";
        const id = plainday.TaskIds.constructor.idOf(text);
        const pos = { line: stop.line, ch: text.match(TaskMenu.TEXT_START)?.[0].length ?? 0 };
        // Opened here, by the line's block link (or, for a line with no ID, the note itself, in a split), in
        // editing view, and a daily note left to refold as it opens; goTo then finds it in front and only unfolds
        // the line and puts the cursor on it. Without either, goTo opens it in this tab itself.
        if (id || split) {
            const state = { active: true, state: { mode: "source" } };
            if (id) await app.workspace.openLinkText(`${app.metadataCache.fileToLinktext(file, from.path)}#^${id}`, from.path, split ? "split" : false, state);
            else await leaf().openFile(file, state);
            await plainday.RefoldDailyNotes?.onOpen(file);
        }
        await plainday.ToggleTimeEntry.goTo(file, pos);
    }
}
