import { moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { TFile } from "obsidian" */
/** @import { MomentFn } from "../host.js" */
/** @import { ChangeLine, Shown } from "./taskChange.js" */
/** @import { CachedLine } from "./taskIds.js" */
/** @import { DayNote, Model, ReadNote, ReportIndex } from "../commands/timeReport.js" */
/**
 * A line as the backfill lists it: its note, its line from 1, and its text.
 * @typedef {{ path: string, line: number, text: string }} ListedLine
 *
 * A line the backfill changes (settle): the line, and what it becomes: its box, its forward date (null for none),
 * the task's ID, and the notes whose 📝 comes off it. `before` and `after` are the line as written now and once it's
 * changed.
 * @typedef {{ l: ChangeLine, box: string, forward: string | null, id: string, drop: TFile[], before: string, after: string }} Filled
 *
 * A task the backfill leaves alone, and why.
 * @typedef {{ reason: string, lines: ListedLine[] }} Left
 *
 * A task note the backfill removes (Brian, 2026-11-28): the note, and the other notes that link it, whose links
 * then point nowhere.
 * @typedef {{ note: TFile, links: string[] }} Removed
 *
 * What a run found: the tasks it changes, each a list of the lines it changes; the task notes it removes; the
 * tasks it leaves alone; the day's [>] lines with no ID and no 📝, only counted; and with a dry run, what the report
 * would read afterwards: the hours that would move, project by project, and the task Problems it would list
 * that it doesn't now. A write adds the notes it couldn't write (`failed`), the lines that changed meanwhile
 * (`missed`), and what a second run found (`again`), whose `tasks` and `removed` are empty once it's all written.
 * @typedef {{ minutes: number, before: number, after: number, project: string }} Hours
 * @typedef {{ path: string, line: number, rule: string, message: string }} NewProblem
 * @typedef {{
 *   tasks: Filled[][], removed: Removed[], left: Left[], unjoined: number,
 *   hours?: Hours[], problems?: NewProblem[], failed?: string[], missed?: ListedLine[], again?: Backfill,
 * }} Backfill
 */
export default class TaskBackfill {
    // The one-time backfill of task IDs (OBS-188), run from the developer console, as the 📝/↗ conversion was
    // (TaskIds.linkBackPass): `await plainday.TaskBackfill.run()` for the dry run, `run({ write: true })` to
    // write. A task's lines are the ones DueDate writes (TaskChange.find without the family): top-level checklist
    // lines joined by the task's ID or by the note their 📝 links. One rule: they end up the way Schedule and
    // CheckOff leave them (Brian, 2026-11-28).
    //   Every line gets the task's ID: the one a line already has, else a new one.
    //   Its lines in daily, weekly, monthly and yearly notes go in date order. The last keeps its box; each earlier
    //   one becomes [>] with a forward date naming the next, as a day's [>] line names the day the task went to
    //   from there (OBS-354).
    //   Its line in any other note becomes [>] while the task is open, or takes the last line's done or canceled
    //   box, with a forward date naming that day, as a sent line names where the task is.
    //   An older date a line carries, in front or ending its text, comes off when the note it names holds a later
    //   line of the task: the forward date takes its place.
    // A task whose lines all carry its ID already only gets the dates its day's [>] lines lack. A task with one
    // line needs no ID and is left alone, and so is anything uncertain, listed with why. Event lines, nested
    // lines and Archive are never written. A task note left with nothing below its properties goes to the trash,
    // its 📝 taken off the task's lines, once those lines share the ID (Brian, 2026-11-28).

    // The box a line takes when its task is finished: done or canceled
    static FINISHED = "xX-";

    // A date as Schedule labels one, as in a forward date (TaskIds.FORWARD): "9/21", "Wk of 9/13", "Oct. 2026", "2027"
    static DATE_LABEL = /^(?:\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4})$/u;

    /**
     * @param {{ write?: boolean }} [options]
     * @returns {Promise<Backfill>}
     */
    async run({ write = false } = {}) {
        // It reads every note, which takes a while in a large vault: say so meanwhile
        const busy = new Notice(write ? "Backfilling task IDs…" : "Reading the vault for the task ID backfill…", 0);
        try {
            const found = await this.find();
            if (!write) return { ...found, ...(await this.reading(found)) };
            const { failed, missed } = await this.write(found);
            return { ...found, failed, missed, again: await this.find() };
        } finally {
            busy?.hide?.();
        }
    }

    // What a run would change, read without writing anything (Backfill, without the report's reading)
    /** @returns {Promise<Backfill>} */
    async find() {
        const tasks = plainday.TaskIds, T = tasks.constructor, change = plainday.TaskChange, tr = plainday.TimeReport;
        const map = tasks.map();
        /** @type {Map<string, Shown>} */
        const memo = new Map();
        /** @type {Backfill} */
        const out = { tasks: [], removed: [], left: [], unjoined: 0 };
        /** @type {{ file: TFile, at: number, id: boolean }[]} */
        const seeds = [];
        // Lines sent before OBS-181, their date in front: on their own, nothing says which line they meant, so they stay
        // as they are and are only listed (Brian, 2026-11-28)
        /** @type {ListedLine[]} */
        const breadcrumbs = [];
        for (const file of tasks.ownNotes()) {
            if (!tasks.inSystem(file)) continue;
            const { visible, hidden } = await change.shown(file, memo);
            const periodic = tasks.kindOf(file) !== "other";
            visible.forEach((text, at) => {
                if (hidden[at] || !T.CHECKBOX.test(text) || !T.isTop(visible, at) || tr.eventKind(text) !== null) return;
                if (!periodic && T.oldForward(text)) breadcrumbs.push({ path: file.path, line: at + 1, text: text.trim() });
                if (T.idOf(text) || T.hasOwnNote(text)) seeds.push({ file, at, id: !!T.idOf(text) });
                // Nothing but its words ties it to a later line, and matching by wording is a guess
                else if (periodic && text.match(T.CHECKBOX)?.[1] === ">") out.unjoined++;
            });
        }
        /** @type {Set<string>} */
        const held = new Set();
        const key = (/** @type {{ file: TFile, at: number }} */ l) => `${l.file.path}:${l.at}`;
        /** @type {Set<string>} */
        const taken = new Set();
        // The lines of each task settled or listed so far
        /** @type {Set<string>} */
        const claimed = new Set();
        // A line with an ID first: the search from a task's ID reaches all its lines, a day's nested [>] line and the 📝
        // it carries included, where one from a 📝 alone finds only the top-level lines that share it, so the order of
        // the notes can't split a task (the sort keeps it otherwise)
        seeds.sort((a, b) => Number(b.id) - Number(a.id));
        for (const seed of seeds) {
            if (held.has(key(seed))) continue;
            const found = await change.find({ file: seed.file, at: seed.at }, { family: false, map });
            // A nested task's line that links the note with its own 📝 isn't a line of the task (OBS-194): only a day's
            // nested [>] line, by the task's ID, is
            const lines = found.lines.filter((l) => tr.eventKind(l.seen) === null && !(l.sub && !T.idOf(l.seen)));
            for (const l of lines) held.add(key(l));
            if (lines.length < 2) continue;
            // A line already in another task's would be written twice
            if (lines.some((l) => claimed.has(key(l)))) {
                out.left.push({ reason: "a line it shares with another task", lines: lines.map((l) => ({ path: l.file.path, line: l.at + 1, text: l.seen.trim() })) });
                continue;
            }
            for (const l of lines) claimed.add(key(l));
            const settled = await this.settle(lines, { map, taken, memo });
            if ("reason" in settled) out.left.push(settled);
            else {
                if (settled.lines.length) out.tasks.push(settled.lines);
                out.removed.push(...settled.removed);
            }
        }
        // Each one once: a task holding one is listed already, or changes
        const listed = new Set([...out.left.flatMap((x) => x.lines.map((l) => `${l.path}:${l.line}`)), ...out.tasks.flat().map((f) => `${f.l.file.path}:${f.l.at + 1}`)]);
        for (const b of breadcrumbs) if (!listed.has(`${b.path}:${b.line}`)) out.left.push({ reason: "an older breadcrumb, its date in front", lines: [b] });
        return out;
    }

    // What one task's lines become: { lines: the lines that change, removed: its task notes that go }, or
    // { reason, lines } for a task left alone
    /**
     * @param {ChangeLine[]} lines
     * @param {{ map: Map<string, CachedLine[]>, taken: Set<string>, memo: Map<string, Shown> }} options
     * @returns {Promise<{ lines: Filled[], removed: Removed[] } | Left>}
     */
    async settle(lines, { map, taken, memo }) {
        const tasks = plainday.TaskIds, T = tasks.constructor, schedule = plainday.Schedule;
        const listed = lines.map((l) => ({ path: l.file.path, line: l.at + 1, text: l.seen.trim() }));
        const leave = (/** @type {string} */ reason) => ({ reason, lines: listed });
        // An older date names where a line went: in front of a line sent from a project note or a log, or ending a
        // line's text. Where that note holds a later line of the task, the date comes off and the rule writes the
        // forward date in its place (Brian, 2026-11-28); otherwise nothing says which line it meant.
        const startOf = (/** @type {ChangeLine} */ l) => (tasks.kindOf(l.file) === "other" ? "" : this.startOf(l.file));
        for (const l of lines) {
            const old = this.oldDate(l);
            if (!old) continue;
            const to = app.metadataCache.getFirstLinkpathDest(old.linkpath, l.file.path);
            const from = startOf(l);
            if (!lines.some((o) => o !== l && o.file.path === to?.path && from !== null && (startOf(o) ?? "") > from)) return leave("an older date on a line that names no note with a later line of its task");
        }
        const dated = lines.some((l) => this.oldDate(l));
        const ids = [...new Map(lines.map((l) => T.idOf(l.seen)).filter(Boolean).map((id) => [id.toLowerCase(), id])).values()];
        if (ids.length > 1) return leave("two task IDs among its lines");
        // A checklist line of another task with the same ID would join it
        const own = new Set(lines.map((l) => `${l.file.path}:${l.at}`));
        if (ids.length && (map.get(ids[0].toLowerCase()) ?? []).some((c) => typeof c.task === "string" && !own.has(`${c.file.path}:${c.line}`))) return leave("its ID is on another checklist line too");
        if (new Set(lines.map((l) => l.file.path)).size < lines.length) return leave("two of its lines in one note");
        const periodic = lines.filter((l) => tasks.kindOf(l.file) !== "other").map((l) => ({ l, start: this.startOf(l.file) }));
        if (periodic.some((p) => !p.start)) return leave("a note whose date can't be read");
        periodic.sort((a, b) => a.start.localeCompare(b.start));
        if (periodic.some((p, i) => i && p.start === periodic[i - 1].start)) return leave("two of its lines in notes that start on the same day");
        const others = lines.filter((l) => tasks.kindOf(l.file) === "other");
        // A task's ID is one that a sent line carries (rule 2): lines that only share a block ID of their own are joined
        // by their 📝, and take the whole rule, keeping that ID
        const carry = lines.filter((l) => T.idOf(l.seen));
        const byId = ids.length === 1 && T.isTask(carry.map((l) => ({ task: l.seen.match(T.CHECKBOX)?.[1], text: l.seen })));
        // An older date comes off, so its task takes the whole rule, which dates every line that was sent
        const joined = byId && carry.length === lines.length && !dated;
        // A line not joined by the task's ID joins by its 📝 only to a task note: a task note is one task, but a log's
        // follow-ups, or the lines that cite a plain note, are tasks of their own (the issue: lines "whose 📝 links the
        // same task note")
        for (const l of lines) {
            if (byId && T.idOf(l.seen)) continue;
            for (const n of this.dotted(l)) if (!(await plainday.TaskChange.isTaskNote(n, memo))) return leave(`lines joined by a ${plainday.AddTaskNote.constructor.NOTE_MARK} to a note that isn't a task note`);
        }
        // One task note at most: lines that link two notes with 📝 may be two tasks
        if (new Set(lines.flatMap((l) => this.dotted(l).map((n) => n.path))).size > 1) return leave(`its lines link two different notes with ${plainday.AddTaskNote.constructor.NOTE_MARK}`);
        const id = ids[0] ?? this.newId(taken);
        taken.add(id.toLowerCase());
        /** @type {Map<ChangeLine, { box: string, forward: string | null }>} */
        const want = new Map();
        const boxOf = (/** @type {ChangeLine} */ l) => /** @type {RegExpMatchArray} */ (l.seen.match(T.CHECKBOX))[1];
        const fwdOf = (/** @type {ChangeLine} */ l) => T.forwardOf(l.seen)?.raw ?? null;
        if (joined) {
            // Joined by its ID already: only a [>] line in a periodic note with no forward date gets one, naming the next
            // note with a line of the task (OBS-354)
            for (const [i, p] of periodic.entries()) {
                if (boxOf(p.l) !== ">" || fwdOf(p.l)) continue;
                const next = periodic[i + 1];
                if (!next) return leave("a day's [>] line with no later line of its task");
                want.set(p.l, { box: ">", forward: schedule.forwardTo(next.l.file, id) });
            }
        } else {
            if (!periodic.length) return leave("no line in a daily, weekly, monthly or yearly note");
            if (new Set(others.map((l) => l.file.path)).size > 1) return leave("lines in two notes outside the periodic notes");
            const last = periodic[periodic.length - 1];
            if (boxOf(last.l) === ">") return leave("its last line is [>], so nothing says where it went");
            const done = TaskBackfill.FINISHED.includes(boxOf(last.l));
            periodic.forEach((p, i) => {
                const next = periodic[i + 1];
                want.set(p.l, next ? { box: ">", forward: schedule.forwardTo(next.l.file, id) } : { box: boxOf(p.l), forward: null });
            });
            for (const l of others) want.set(l, { box: done ? (boxOf(last.l) === "-" ? "-" : "x") : ">", forward: schedule.forwardTo(last.l.file, id) });
        }
        const removed = await this.removable(lines, memo);
        const gone = new Set(removed.map((r) => r.note));
        /** @type {Filled[]} */
        const filled = [];
        for (const l of lines) {
            const w = want.get(l) ?? { box: boxOf(l), forward: fwdOf(l) };
            const drop = this.dotted(l).filter((n) => gone.has(n));
            const f = { l, box: w.box, forward: w.forward, id, drop, before: l.raw, after: "" };
            f.after = this.next(l.raw, f);
            if (f.after === l.raw) continue;
            // A nested line is never written: a task whose nested line would have to change is left alone
            if (l.sub) return leave("a nested line of its would change");
            filled.push(f);
        }
        return { lines: filled, removed };
    }

    // `text`, line `f.l` as it is now, as `f` says it becomes: its box, its forward date, the task's ID, and
    // without the 📝 to each note in `f.drop`. A box, date or ID it has already stays as written.
    /**
     * @param {string} text
     * @param {Filled} f
     * @returns {string}
     */
    next(text, f) {
        const T = plainday.TaskIds.constructor, helper = plainday.AddTaskNote;
        let t = text;
        // Its older date off, while it has no forward date (once written, it has one)
        const old = this.oldDate({ file: f.l.file, seen: t });
        if (old) t = old.line;
        const box = t.match(T.CHECKBOX)?.[1];
        if (box !== undefined && box !== f.box) t = t.replace(/^(\s*[-*+]\s+)\[.\]/, `$1[${f.box}]`);
        if ((T.forwardOf(t)?.raw ?? null) !== f.forward) t = T.withForward(t, f.forward);
        t = T.withId(t, f.id);
        if (f.drop.length) {
            const links = T.splitRun(t).items.filter((i) => T.OWN_NOTE.test(i) && f.drop.some((n) => helper.isSameNote(this.target(i, f.l.file.path), n)));
            if (links.length) t = helper.withHome(t, null, links, { inRun: true });
        }
        return t;
    }

    // The note a link as written leads to, from `from`, or null
    /**
     * @param {string} link
     * @param {string} from
     * @returns {TFile | null}
     */
    target(link, from) {
        const name = link.match(/^\[\[([^\]|#^]*)/)?.[1].trim();
        return name ? app.metadataCache.getFirstLinkpathDest(name, from) : null;
    }

    // A line's older date, from before forward dates linked the task's line: an older breadcrumb in front of a line
    // in a project note or a log (`[>] [[2026-09-08|9/8]] …`), or a plain link to a daily, weekly, monthly or yearly
    // note ending its text, before the links that end the line (`… [[2026-09-21|9/21]]`). { linkpath, line }, the
    // line without it, or null. A line with a forward date has none, and a 🚩 is a deadline.
    /**
     * @param {{ file: TFile, seen: string }} l
     * @returns {{ linkpath: string, line: string } | null}
     */
    oldDate(l) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        if (T.forwardOf(l.seen)) return null;
        const front = tasks.kindOf(l.file) === "other" ? T.oldForward(l.seen) : null;
        if (front) return { linkpath: front.linkpath, line: front.line };
        const { text } = T.splitRun(l.seen);
        // Labeled with a date as Schedule writes one: a link whose label is words, or that has none, is the title's
        const m = text.match(/\s\[\[([^\]|#]+)\|([^\]]*)\]\]$/);
        if (!m || !TaskBackfill.DATE_LABEL.test(m[2].trim()) || !T.reader()(m[1].trim())) return null;
        const rest = text.slice(0, m.index);
        // A line whose words are only that link keeps it: it's the title
        if (!rest.replace(T.CHECKBOX, "").trim()) return null;
        return { linkpath: m[1].trim(), line: rest + l.seen.slice(text.length) };
    }

    // The notes a line's 📝 links
    /**
     * @param {ChangeLine} l
     * @returns {TFile[]}
     */
    dotted(l) {
        const T = plainday.TaskIds.constructor;
        return T.splitRun(l.seen).items.filter((i) => T.OWN_NOTE.test(i)).map((i) => this.target(i, l.file.path)).filter((n) => !!n);
    }

    // The task notes of a task's `lines` that only tied them together (Brian, 2026-11-28): linked by a line's 📝,
    // in Projects or the Inbox, with nothing below their properties but headings and blank lines, and a `due` that's
    // empty or the day every 🚩 on the lines names. Each with the other notes that link it.
    /**
     * @param {ChangeLine[]} lines
     * @param {Map<string, Shown>} memo
     * @returns {Promise<Removed[]>}
     */
    async removable(lines, memo) {
        const tasks = plainday.TaskIds, change = plainday.TaskChange, tr = plainday.TimeReport;
        const read = tr.reader();
        /** @type {Set<string>} */
        const flags = new Set();
        for (const l of lines) for (const d of tr.lineLinks(tr.classify(l.seen).body).due) flags.add(read(d.target)?.date ?? `?${d.target}`);
        /** @type {Removed[]} */
        const out = [];
        for (const note of new Set(lines.flatMap((l) => this.dotted(l)))) {
            if (!tasks.inWorkFolders(note.path) || !(await change.isTaskNote(note, memo))) continue;
            const { raw } = await change.shown(note, memo);
            const end = raw[0]?.trim() === "---" ? raw.findIndex((x, i) => i > 0 && x.trim() === "---") : -1;
            if (raw.slice(end + 1).some((x) => x.trim() && !/^#{1,6}\s/.test(x))) continue;
            const due = tr.dueIn(raw.join("\n"));
            if (flags.size > 1 || (due ? !flags.has(due) : false) || (!due && raw.slice(1, Math.max(end, 1)).some((x) => /^due\s*:\s*\S/.test(x)))) continue;
            // Every other link to it: those of its notes beyond the task's lines' 📝
            const counts = /** @type {Record<string, Record<string, number>>} */ (app.metadataCache.resolvedLinks ?? {});
            /** @type {string[]} */
            const links = [];
            for (const [path, to] of Object.entries(counts)) {
                if (path === note.path || !to?.[note.path]) continue;
                const ours = lines.filter((l) => l.file.path === path && this.dotted(l).includes(note)).length;
                if (to[note.path] > ours) links.push(path);
            }
            out.push({ note, links });
        }
        return out;
    }

    // A periodic note's first day, YYYY-MM-DD, or null when it can't be read
    /**
     * @param {TFile} file
     * @returns {string | null}
     */
    startOf(file) {
        const schedule = plainday.Schedule, M = /** @type {MomentFn} */ (moment);
        if (schedule.isDailyNote(file)) {
            const m = M(file.basename, schedule.dailyOpts().format, true);
            return m.isValid() ? m.format("YYYY-MM-DD") : null;
        }
        const unit = schedule.periodOf(file);
        if (!unit) return null;
        const rules = plainday.DatePrompt.weekRules();
        const m = M(file.basename, rules.format[unit], rules.locale, true);
        return m.isValid() ? m.format("YYYY-MM-DD") : null;
    }

    // A new task ID no block in the vault has, nor one this run has given already
    /**
     * @param {Set<string>} taken
     * @returns {string}
     */
    newId(taken) {
        for (;;) {
            const id = plainday.TaskIds.freshId();
            if (!taken.has(id.toLowerCase())) return id;
        }
    }

    // Writes what `found` says in two passes, each note through its editor when it's open (TaskChange.rewrite, which
    // refreshes a daily note's fold snapshot). First every line's box, forward date and ID, its 📝 kept, so a run cut
    // short leaves lines still tied by their 📝, and the next run finishes. Then, for each task note it removes, once
    // every line of its task went through, the 📝 comes off those lines and the note goes to the trash. Resolves to the
    // notes it couldn't write and the lines that changed meanwhile, which stay as they are for the next run.
    /**
     * @param {Backfill} found
     * @returns {Promise<{ failed: string[], missed: ListedLine[] }>}
     */
    async write(found) {
        /** @type {Set<string>} */
        const failed = new Set();
        /** @type {Set<ChangeLine>} */
        const missed = new Set();
        await this.writeLines(found.tasks.flat(), { drop: false, failed, missed });
        const removing = found.removed.filter(({ note }) => {
            const task = found.tasks.find((t) => t.some((f) => f.drop.includes(note))) ?? [];
            return task.every((f) => !missed.has(f.l));
        });
        const go = new Set(removing.map((r) => r.note));
        await this.writeLines(found.tasks.flat().filter((f) => f.drop.some((n) => go.has(n))), { drop: true, failed, missed });
        for (const { note } of removing) {
            if (found.tasks.flat().some((f) => f.drop.includes(note) && missed.has(f.l))) continue;
            try {
                await app.fileManager.trashFile(note);
            } catch (e) {
                console.error(`TaskBackfill: couldn't remove ${note.path}`, e);
                failed.add(note.path);
            }
        }
        return { failed: [...failed], missed: [...missed].map((l) => ({ path: l.file.path, line: l.at + 1, text: l.raw })) };
    }

    // Writes `list`, note by note: with `drop`, the whole of each line's change, else all but taking its 📝 off. A note
    // that can't be written goes in `failed` with its lines in `missed`, as does a line that changed meanwhile.
    /**
     * @param {Filled[]} list
     * @param {{ drop: boolean, failed: Set<string>, missed: Set<ChangeLine> }} into
     * @returns {Promise<void>}
     */
    async writeLines(list, { drop, failed, missed }) {
        /** @type {Map<string, Filled[]>} */
        const byFile = new Map();
        for (const f of list) {
            if (!byFile.has(f.l.file.path)) byFile.set(f.l.file.path, []);
            byFile.get(f.l.file.path).push(f);
        }
        for (const batch of byFile.values()) {
            const { file } = batch[0].l;
            const of = new Map(batch.map((f) => [f.l, drop ? f : { ...f, drop: [] }]));
            try {
                const done = await plainday.TaskChange.rewrite(file, batch.map((f) => f.l), (text, l) => this.next(text, /** @type {Filled} */ (of.get(l))));
                for (const l of done.missed) missed.add(l);
            } catch (e) {
                console.error(`TaskBackfill: couldn't write ${file.path}`, e);
                failed.add(file.path);
                for (const f of batch) missed.add(f.l);
            }
        }
    }

    // What the report would read once `found` is written, from the notes as they are now with its lines changed and
    // its notes removed: the hours that would move, by project (a line counting nowhere as "nowhere"), and the
    // task Problems it would list that it doesn't now
    /**
     * @param {Backfill} found
     * @returns {Promise<{ hours: Hours[], problems: NewProblem[] }>}
     */
    async reading(found) {
        const tr = plainday.TimeReport, tasks = plainday.TaskIds, index = tr.appIndex();
        const daily = await tr.readDailyNotes(plainday.Schedule);
        const checked = await tr.taskNotes(daily);
        /** @type {Map<string, string>} */
        const texts = new Map();
        for (const f of found.tasks.flat()) {
            const path = f.l.file.path;
            if (!texts.has(path)) texts.set(path, await tasks.readNow(f.l.file));
            const ls = /** @type {string} */ (texts.get(path)).split("\n");
            const cr = ls[f.l.at]?.endsWith("\r") ? "\r" : "";
            ls[f.l.at] = f.after + cr;
            texts.set(path, ls.join("\n"));
        }
        const gone = new Set(found.removed.map((r) => r.note.path));
        const textOf = (/** @type {{ path: string, text: string }} */ n) => texts.get(n.path) ?? n.text;
        const after = checked.filter((n) => !gone.has(n.path)).map((n) => ({ ...n, text: textOf(n) }));
        for (const [path, text] of texts) {
            const file = app.vault.getFileByPath(path);
            if (file && !after.some((n) => n.path === path)) after.push({ path, kind: tasks.kindOf(file), text });
        }
        const days = daily.filter((n) => !gone.has(n.path)).map((n) => ({ ...n, text: textOf(n) }));
        const was = this.readOf(daily, checked, index), is = this.readOf(days, after, index);
        /** @type {Hours[]} */
        const hours = [];
        for (const project of new Set([...was.hours.keys(), ...is.hours.keys()])) {
            const before = was.hours.get(project) ?? 0, a = is.hours.get(project) ?? 0;
            if (before !== a) hours.push({ project, before, after: a, minutes: a - before });
        }
        const problems = [...is.problems].filter(([k]) => !was.problems.has(k)).map(([, p]) => p);
        return { hours, problems };
    }

    // The report's model over `daily` and `checked`: the minutes on each project ("nowhere" for time that counts
    // nowhere), and its task Problems, by rule, note and line
    /**
     * @param {DayNote[]} daily
     * @param {ReadNote[]} checked
     * @param {ReportIndex} index
     * @returns {{ hours: Map<string, number>, problems: Map<string, NewProblem> }}
     */
    readOf(daily, checked, index) {
        const tr = plainday.TimeReport, clock = /** @type {MomentFn} */ (moment)();
        /** @type {Model} */
        const model = tr.build(daily, index, { now: { date: clock.format("YYYY-MM-DD"), minutes: clock.hours() * 60 + clock.minutes() }, checked });
        tr.addTaskProblems(model, index, checked);
        /** @type {Map<string, number>} */
        const hours = new Map();
        for (const e of model.entries) hours.set(e.project ?? "Unassigned", (hours.get(e.project ?? "Unassigned") ?? 0) + e.minutes);
        for (const e of model.disputed ?? []) hours.set("nowhere", (hours.get("nowhere") ?? 0) + e.minutes);
        /** @type {Map<string, NewProblem>} */
        const problems = new Map();
        // A Problem as the report lists it, a project's with what it said of the line (`said`)
        const all = /** @type {{ path?: string, line: number, kind: string, rule?: string, message: string, said?: string }[]} */ (/** @type {unknown} */ ([...model.problems, ...model.projectProblems]));
        for (const p of all) {
            if (!p.path || !["task", "subtask"].includes(p.kind)) continue;
            problems.set(`${p.rule ?? p.kind}|${p.path}|${p.line}`, { path: p.path, line: p.line, rule: p.rule ?? p.kind, message: p.said ?? p.message });
        }
        return { hours, problems };
    }
}
