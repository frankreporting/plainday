import { FuzzySuggestModal, Keymap, MarkdownView, moment, Notice, renderResults } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { FuzzyMatch, TFile } from "obsidian" */
/** @import { MomentFn } from "../host.js" */
/** @import { TaskLine } from "../shared/taskIds.js" */
/**
 * A link on a line (linksOf): what kind it is, the link as written (with any heading or block after its
 * name), its name alone, and its mark (⭕ or 🗃️ for a project or area).
 *   note:  its own note (⋯), or for an event its log (⋯, or the link an older event's title is wrapped in)
 *   home:  its project or area (⭕ or 🗃️)
 *   due:   its deadline's day (🚩)
 *   ahead: its forward date, the note it was sent to
 *   text:  a link in its text
 *   from:  the note it was sent from (↗)
 * @typedef {{ type: "note" | "home" | "due" | "ahead" | "text" | "from", link: string, name: string, mark: string }} LineLinkOf
 *
 * One entry of the menu: the words it shows, its kind beside them, the note (null for a deadline's day with
 * no note yet, `day` then its date), the task's line in that note to put the cursor on (null for none), and
 * the link to open it by, as a click on it would (null to open the note itself).
 * @typedef {{ label: string, kind: string, file: TFile | null, line: number | null, link: string | null, day: string | null }} Stop
 */

export default class TaskMenu {
    // The "Task menu" command (OBS-187): a type-to-filter list of everything the task on the cursor's line
    // connects to, in this order:
    //   1. where the task is now: the day, week, month or year holding its open line, else the one it was
    //      done or canceled on, else where its sent line's forward date points;
    //   2. its own note (⋯), its project or area (⭕ or 🗃️), its deadline's day (🚩) and the notes linked in
    //      its text, read from every line of the task;
    //   3. where it was sent from: the note holding its sent line, and any ↗;
    //   4. the days it was worked on, its [>] lines in the periodic notes, newest first.
    // A task's lines are the ones ending in its ID (TaskIds.gather), and only when they're a task's
    // (TaskIds.isTask): a line with no ID, or a block ID of your own, lists its own links. On a line nested
    // under a task (a nested task, a plain bullet, a time entry), that line's own links come first, then
    // those of the checklist lines it's nested under, nearest first, then the list of the line at the top
    // of its nest. An event lists its own links: its log, its ⭕ and the links in its text.
    // One entry per note, the first; the note you're in is left out, and so is a link to a note that
    // doesn't exist, except a deadline's day. Enter opens the entry in this tab, ⌘ Enter in a split to the
    // right; a note holding one of the task's lines opens with the cursor on it, unfolded, and any other
    // as a click on its link would. A deadline's day with no note yet is made after asking, as Jump to
    // date makes one. It writes nothing, and reads once, when the key is pressed.
    async invoke() {
        const view = app.workspace.getActiveViewOfType(MarkdownView);
        // In reading view the cursor is hidden, so there's no line to start from
        const editor = view?.file && view.getMode() === "source" ? view.editor : null;
        if (!view?.file || !editor) { new Notice("Put the cursor on a line of a note in editing view first"); return; }
        if (!plainday.TaskChange.ready()) return;
        const file = view.file;
        const { stops, task } = await this.stops(file, (n) => (n >= 0 && n < editor.lineCount() ? editor.getLine(n) : undefined), editor.getCursor().line);
        if (!stops.length) { new Notice("Nothing to jump to from this line"); return; }
        const choice = await this.pick(stops, task ? "Open a note this task connects to" : "Open a note this line links to");
        if (!choice) return;
        try {
            await this.open(choice.item, choice.split, file);
        } catch (err) {
            console.error("TaskMenu:", err);
            new Notice(`Couldn't open ${choice.item.label}: ${err.message}`);
        }
    }

    // The menu for line `i` of `file` (`lineAt(n)` gives line n, undefined past the end): { stops, task },
    // the entries in order and whether a task's lines were found
    /**
     * @param {TFile} file
     * @param {(n: number) => string | undefined} lineAt
     * @param {number} i
     * @returns {Promise<{ stops: Stop[], task: boolean }>}
     */
    async stops(file, lineAt, i) {
        const report = plainday.TimeReport;
        const top = report.nestTop(lineAt, i);
        // The line, then the checklist lines it's nested under, nearest first, up to the top of its nest
        const chain = [i];
        for (let at = i; at !== top;) {
            const up = report.parentAt(lineAt, at);
            if (up === null || up >= at) break;
            chain.push(up);
            at = up;
        }
        if (chain[chain.length - 1] !== top) chain.push(top);
        /** @type {Stop[]} */
        const stops = [];
        for (const at of chain.slice(0, -1)) stops.push(...this.own(lineAt(at) ?? "", file));
        const lines = await this.taskLines(file, lineAt(top) ?? "");
        if (lines) stops.push(...this.taskStops(lines, file, top));
        else stops.push(...this.own(lineAt(top) ?? "", file));
        return { stops: this.tidy(stops, file, lines ?? []), task: !!lines };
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

    // The entries for a task's lines, in the four groups' order (invoke), before tidy. `file` and `at` are
    // where the cursor's line is, whose links are read first.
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
        const lineStop = (/** @type {TaskLine} */ l, /** @type {string} */ kind) => ({ label: this.nameOf(l.file), kind, file: l.file, line: l.line, link: null, day: null });

        // 1. Where it is now
        const open = lines.filter((l) => periodic(l) && !l.sub && this.isOpen(l));
        const done = lines.filter((l) => periodic(l) && !l.sub && (l.task === "x" || l.task === "-"));
        if (open.length) out.push(...open.map((l) => lineStop(l, "now")));
        else if (done.length) out.push(...done.map((l) => lineStop(l, l.task === "x" ? "done" : "canceled")));
        else {
            for (const l of lines.filter((x) => !periodic(x))) {
                const fwd = T.forwardOf(l.text, read);
                if (fwd) out.push(...this.stopsOf([{ type: "ahead", link: `${fwd.linkpath}${fwd.id ? `#^${fwd.id}` : ""}`, name: fwd.linkpath, mark: "" }], l.file, { now: true }));
            }
        }

        // 2. Its note, its project or area, its deadline and the notes in its text, from every line
        const links = ordered.map((l) => ({ l, links: this.linksOf(l.text) }));
        for (const type of /** @type {LineLinkOf["type"][]} */ (["note", "home", "due", "text"])) {
            for (const { l, links: ls } of links) out.push(...this.stopsOf(ls.filter((x) => x.type === type), l.file));
        }

        // 3. Where it was sent from
        for (const l of lines.filter((x) => !periodic(x))) out.push({ ...lineStop(l, "sent from"), label: `↗ ${this.nameOf(l.file)}` });
        for (const { l, links: ls } of links) out.push(...this.stopsOf(ls.filter((x) => x.type === "from"), l.file));

        // 4. The days it was worked on, newest first
        const dateOf = (/** @type {TaskLine} */ l) => read(l.file.basename)?.date ?? "";
        const past = lines.filter((l) => periodic(l) && l.task === ">").sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
        out.push(...past.map((l) => lineStop(l, plainday.Schedule.isDailyNote(l.file) ? "worked on" : "planned")));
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
    // its forward date (TaskIds.forwardOf) and the links in its text, in this order: its note, its project or
    // area, its deadline, its forward date, the links in its text, and its ↗. Pure but for the reader of
    // periodic note names.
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
        out.push(...run.notes.map((l) => of("note", l)));
        // An older event's title wrapped in its log's link is its log too, and isn't listed again as text
        if (run.title) out.push(of("note", run.title));
        out.push(...run.marks.map((l) => of("home", l)), ...run.due.map((l) => of("due", l)));
        const fwd = T.forwardOf(text, read);
        if (fwd) out.push({ type: "ahead", link: `${fwd.linkpath}${fwd.id ? `#^${fwd.id}` : ""}`, name: fwd.linkpath, mark: "" });
        // The links in the text: before the run that ends the line, an event's wrapped title aside
        const body = T.splitRun(text, read).text;
        for (const m of body.matchAll(/\[\[([^[\]|]+)(?:\|[^[\]]*)?\]\]/g)) {
            const link = m[1].trim(), name = link.split(/[#^]/)[0].trim();
            if (!name || (run.title && name === run.title.target)) continue;
            out.push({ type: "text", link, name, mark: "" });
        }
        out.push(...run.from.map((l) => of("from", l)));
        if (event) for (const l of out) if (l.type === "note") l.mark = "log";
        return out;
    }

    // Links as entries: each resolved from `from`'s path. One to no note is dropped, but a deadline's day,
    // which keeps its date to be made. With `now`, a forward date is where the task is now.
    /**
     * @param {LineLinkOf[]} links
     * @param {TFile} from
     * @param {{ now?: boolean }} [options]
     * @returns {Stop[]}
     */
    stopsOf(links, from, { now = false } = {}) {
        /** @type {Stop[]} */
        const out = [];
        for (const l of links) {
            const file = app.metadataCache.getFirstLinkpathDest(l.name, from.path);
            const period = file ? null : plainday.PeriodicNotes.reader()(l.name);
            if (!file && !(l.type === "due" && period?.unit === "day")) continue;
            const name = file ? this.nameOf(file) : this.dayName(/** @type {string} */ (period?.date));
            const stop = (/** @type {string} */ label, /** @type {string} */ kind) => ({ label, kind, file, line: null, link: file ? l.link : null, day: file ? null : period?.date ?? null });
            if (l.type === "note") out.push(stop(`⋯ ${name}`, l.mark === "log" ? "its log" : "its note"));
            else if (l.type === "home") out.push(l.mark === "🗃" ? stop(`🗃️ ${name}`, "area") : stop(`⭕ ${name}`, "project"));
            else if (l.type === "due") out.push(stop(`🚩 ${name}`, "deadline"));
            else if (l.type === "ahead") out.push(stop(name, now ? "now" : "sent to"));
            else if (l.type === "from") out.push(stop(`↗ ${name}`, "sent from"));
            else out.push(stop(name, "in the text"));
        }
        return out;
    }

    // One entry per note, the first, with the cursor on the task's line in it when it holds one; the note
    // you're in left out
    /**
     * @param {Stop[]} stops
     * @param {TFile} here
     * @param {TaskLine[]} lines
     * @returns {Stop[]}
     */
    tidy(stops, here, lines) {
        const seen = new Set(), out = [];
        for (const s of stops) {
            const key = s.file ? s.file.path : `day:${s.day}`;
            if (s.file?.path === here.path || seen.has(key)) continue;
            seen.add(key);
            const line = s.line ?? lines.find((l) => l.file.path === s.file?.path && !l.sub)?.line ?? lines.find((l) => l.file.path === s.file?.path)?.line ?? null;
            out.push({ ...s, line });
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

    // The type-to-filter list, its kind beside each entry and read as you type too. Resolves to
    // { item, split } (split: chosen with ⌘ Enter), or null.
    /**
     * @param {Stop[]} stops
     * @param {string} placeholder
     * @returns {Promise<{ item: Stop, split: boolean } | null>}
     */
    pick(stops, placeholder) {
        return new Promise((resolve) => {
            let chosen = false;
            const modal = new (class extends FuzzySuggestModal {
                getItems() { return stops; }
                /** @param {Stop} item */
                getItemText(item) { return `${item.label} ${item.kind}`; }
                /**
                 * @param {FuzzyMatch<Stop>} match
                 * @param {HTMLElement} el
                 */
                renderSuggestion(match, el) {
                    const { item } = match, from = item.label.length + 1;
                    const part = (/** @type {boolean} */ kind) => ({ score: match.match.score, matches: match.match.matches.filter(([start]) => (kind ? start >= from : start < from)) });
                    el.addClass("mod-complex");
                    renderResults(el.createDiv({ cls: "suggestion-content" }).createDiv({ cls: "suggestion-title" }), item.label, part(false));
                    renderResults(el.createDiv({ cls: "suggestion-aux" }).createSpan({ cls: "suggestion-flair" }), item.kind, part(true), -from);
                }
                /**
                 * @param {Stop} item
                 * @param {MouseEvent | KeyboardEvent} evt
                 */
                onChooseItem(item, evt) { chosen = true; resolve({ item, split: !!evt && !!Keymap.isModEvent(evt) }); }
                // Obsidian closes the modal before it reports the choice
                onClose() { window.setTimeout(() => { if (!chosen) resolve(null); }, 0); }
            })(app);
            modal.setPlaceholder(placeholder);
            modal.setInstructions([{ command: "↵", purpose: "open" }, { command: "⌘ ↵", purpose: "open to the right" }]);
            modal.scope.register(["Mod"], "Enter", (evt) => { /** @type {typeof modal & { chooser: { useSelectedItem(evt: KeyboardEvent): void } }} */ (modal).chooser.useSelectedItem(evt); return false; });
            modal.open();
        });
    }

    // Opens an entry, in this tab or (`split`) a split to the right: at the task's line, unfolded, when the
    // note holds one; else as a click on its link would; a deadline's day with no note yet after asking, as
    // Jump to date makes one. `from` is the note the menu ran in.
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
        const report = plainday.TimeReport;
        const pos = report.lineCursor(report.lines(await plainday.TaskIds.readNow(file)), stop.line);
        // In a split: open it there first, in editing view, and let a daily note refold as it opens; goTo then
        // finds it in front and only unfolds the line and puts the cursor on it
        if (split) {
            await leaf().openFile(file, { active: true, state: { mode: "source" } });
            await plainday.RefoldDailyNotes?.onOpen(file);
        }
        await plainday.ToggleTimeEntry.goTo(file, pos);
    }
}
