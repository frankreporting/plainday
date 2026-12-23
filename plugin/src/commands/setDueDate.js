import { getFrontMatterInfo, MarkdownView, moment, Notice, parseYaml } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { TFile } from "obsidian" */
/** @import { Moment } from "moment" */
/** @import { FoldView, MomentFn } from "../host.js" */
/** @import { ChangeLine, Found, LineAt, Shown } from "../shared/taskChange.js" */
/** @import { NameReader } from "../shared/taskIds.js" */
/**
 * Where the due link goes on a line, and the text that goes there (placement).
 * @typedef {{ from: number, to: number, text: string }} Placement
 *
 * How setting a task note's `due` went (setDue).
 * @typedef {"set" | "same" | "odd" | "unread"} DueSet
 *
 * What didn't go as you'd expect (said): the lines that changed meanwhile, the notes it couldn't write,
 * and the task notes it left alone.
 * @typedef {{ missed?: ChangeLine[], failed?: TFile[], kept?: TFile[], unread?: TFile[], odd?: TFile[] }} Untold
 */
export default class DueDate {
    // What reads the mark for a line's own note, made from the one in Plainday's settings (`marks.note`,
    // OBS-412) and made again only when that changes; without Plainday's settings it's a new vault's, 📝. A
    // phone may add or drop the U+FE0F. The classes that read it each have a copy (noteLink.test.mjs).
    /** @type {{ mark: string, NOTE_LINK: RegExp } | null} */
    static made = null;
    static marked() {
        const mark = plainday?.Settings?.get?.()?.marks?.note ?? "📝";
        if (DueDate.made?.mark === mark) return DueDate.made;
        const note = [...mark.replace(/\uFE0F/g, "")].map((c) => `\\u{${c.codePointAt(0).toString(16)}}\\uFE0F?`).join("");
        DueDate.made = {
            mark,
            NOTE_LINK: new RegExp(String.raw`\[\[[^\]]*\|\s*(?:${note}|↗|⭕|🗃|➡)\uFE0F?[^\]]*\]\]|\[\[([^[\]|#]+)#\^[A-Za-z0-9-]+\|\s*(?:\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4})\s*\]\]`, "gu"),
        };
        return DueDate.made;
    }
    // Note links end a line (⭕ project, 🗃️ area, 📝 task note or log, ↗ the note it was sent from), so End reaches the note; the
    // due date goes after the ⭕ or 🗃️ and in front of the rest (OBS-36, OBS-382), in front of a sent line's forward date too
    // (OBS-107): a link to a periodic note's line with a date for its label, `[[2026-10-08#^k3x9m2|10/8]]` (its name in
    // group 1, read with the reader of periodic note names, OBS-297), or one written with a ➡️ before its
    // date. A task's ID stays last (OBS-181). A phone may add or drop the U+FE0F on an emoji.
    static get NOTE_LINK() { return DueDate.marked().NOTE_LINK; }
    static BLOCK_ID = /\s\^[A-Za-z0-9-]+\s*$/;
    // A project or area link, which comes first among the links that end a line, ahead of the 🚩 (OBS-382)
    static HOME_LINK = /\|\s*(?:⭕|🗃)/u;
    // A due date, with any whitespace before it: a link with a 🚩 and a month and day for its label, as Due
    // date writes one, told by its label alone (OBS-297), so a 🚩 written with the day's old name, before the
    // daily notes' format changed, is still the one Due date replaces. A link to a day with no 🚩 isn't one,
    // and neither is a 🚩 with words, `[[Launch plan|🚩 launch]]`.
    static DUE_LINK = /(\s*)\[\[[^[\]|]+\|\s*🚩\uFE0F?\s*\d{1,2}[./-]\d{1,2}\.?[^\]]*\]\]/gu;

    // Where the due link goes on `lineText`, and the text to insert there: over the 🚩 the line has, the
    // first one if there are more, which go (OBS-65); else right after the ⭕ or 🗃️ in the links that end
    // the line, or with none, right before those links (with one space either side), else at the end,
    // ahead of an ID (OBS-382: the order Plainday shows them in). `read` reads a forward date's name
    // (Plainday's reader when it's not given).
    /**
     * @param {string} lineText
     * @param {string} dueLink
     * @param {NameReader} [read]
     * @returns {Placement}
     */
    placement(lineText, dueLink, read) {
        const flags = [...lineText.matchAll(DueDate.DUE_LINK)];
        if (flags.length) {
            const [first, last] = [flags[0], flags[flags.length - 1]];
            const from = first.index + first[1].length, to = last.index + last[0].length;
            return { from, to, text: dueLink + lineText.slice(from, to).replace(DueDate.DUE_LINK, "") };
        }
        const id = lineText.match(DueDate.BLOCK_ID);
        const trimmed = lineText.slice(0, id ? id.index : lineText.length).trimEnd();
        let at = trimmed.length, home = false;
        for (;;) {
            const head = trimmed.slice(0, at).trimEnd();
            const last = [...head.matchAll(DueDate.NOTE_LINK)].pop();
            if (!last || last.index + last[0].length !== head.length) break;
            // A date-labelled block link ends the run only when it links a periodic note's line
            if (last[1] !== undefined && !(read ??= DueDate.reader())(last[1])) break;
            // The 🚩 goes after the ⭕ or 🗃️
            if (DueDate.HOME_LINK.test(last[0])) { home = true; break; }
            at = last.index;
        }
        if (at === trimmed.length) {
            if (id) return { from: trimmed.length, to: id.index, text: ` ${dueLink}` };
            if (home) return { from: trimmed.length, to: lineText.length, text: ` ${dueLink}` };
            return { from: lineText.length, to: lineText.length, text: `${lineText.endsWith(" ") || !lineText.length ? "" : " "}${dueLink} ` };
        }
        const before = trimmed.slice(0, at).trimEnd();
        return { from: before.length, to: at, text: ` ${dueLink} ` };
    }

    // Where a cursor at `ch` ends up after that change: on the same words, ahead of a 🚩 added right
    // where it is. One inside a replaced 🚩 goes to the start of the new one.
    /**
     * @param {number} ch
     * @param {Placement} change
     * @returns {number}
     */
    cursorAfter(ch, { from, to, text }) {
        return ch <= from ? ch : ch < to ? from : ch + text.length - (to - from);
    }

    // The due link for a date (a moment), to the day's note by `linktext`: [[2026-09-25|🚩 9/25]], the date as
    // Plainday writes one (Dates, OBS-309)
    /**
     * @param {Moment} m
     * @param {string} linktext
     * @returns {string}
     */
    static link(m, linktext) {
        return `[[${linktext}|🚩 ${plainday.Dates.day(m)}]]`;
    }

    // The due link for a date (a moment), to the day's note by its real name (Schedule.dailyNotePath), or by
    // its path when another note has that name, as Schedule links a day (OBS-297)
    /**
     * @param {Moment} m
     * @returns {string}
     */
    dueLink(m) {
        const path = plainday.Schedule.dailyNotePath(m);
        const name = path.split("/").pop().replace(/\.md$/, "");
        return DueDate.link(m, plainday.AddTaskNote.linktextFor({ path, basename: name }));
    }

    // `read`, or Plainday's reader of periodic note names (PeriodicNotes.reader)
    /**
     * @param {NameReader} [read]
     * @returns {NameReader}
     */
    static reader(read) {
        if (read) return read;
        const own = plainday?.PeriodicNotes?.reader?.();
        if (!own) throw new Error("DueDate: no reader of periodic note names, and Plainday's isn't loaded");
        return own;
    }

    // `lineText` with the due link placed on it (placement)
    /**
     * @param {string} lineText
     * @param {string} dueLink
     * @returns {string}
     */
    placed(lineText, dueLink) {
        const { from, to, text } = this.placement(lineText, dueLink);
        return lineText.slice(0, from) + text + lineText.slice(to);
    }

    async invoke() {
        const view = /** @type {FoldView | null} */ (app.workspace.getActiveViewOfType(MarkdownView));
        if (!view) { new Notice("Need an active editor"); return; }
        if (view.file && plainday.TaskIds && !plainday.TaskIds.works(view.file)) return;

        const editor = view.editor;
        // The deadline is the task line's you're on, a nested task's included, which keeps its own (Brian, 2026-11-09,
        // OBS-194); on a plain bullet or a time entry, the nearest task line above. An event has none (rule 14),
        // whatever its form, though a task nested under one can.
        const cursor = editor.getCursor();
        const tr = plainday.TimeReport, lineAt = (/** @type {number} */ n) => editor.getLine(n);
        const lineNum = tr.taskAt(lineAt, cursor.line);
        const read = editor.getLine(lineNum);
        if (tr.eventKind(read)) {
            new Notice("An event has no deadline, so none was set");
            return;
        }

        // Bail unless the line starts with a checklist box: "- [ ]", "- [x]", "- [>]", etc.
        if (!/^\s*[-*+]\s+\[.\]/.test(read)) {
            new Notice("Not on a checklist item");
            return;
        }
        // Until Obsidian has indexed the vault at startup, the task's other lines can't be found (rule 12)
        if (plainday.TaskChange && !plainday.TaskChange.ready()) return;

        const foldBefore = view.currentMode.getFoldInfo?.();

        const file = view.file;
        await plainday.DatePrompt.open("Due date", async ({ m }, modal) => {
            const lineText = editor.getLine(lineNum);
            // The date box waited on you: don't write into a line that changed meanwhile (rule 12)
            if (lineText !== read) {
                modal.close();
                new Notice("The line changed while the date box was open, so no deadline was set");
                return;
            }
            const change = this.placement(lineText, this.dueLink(m));

            // Insert while the modal is still open — same order NLD uses. Tagged as the system's write, so ⌘Z takes it
            // back with the deadlines it spreads (OBS-390)
            editor.replaceRange(change.text, { line: lineNum, ch: change.from }, { line: lineNum, ch: change.to }, plainday.Schedule.constructor.ORIGIN);
            // The cursor stays where it was, on the line or under it
            editor.setCursor(lineNum !== cursor.line ? cursor : { line: lineNum, ch: this.cursorAfter(cursor.ch, change) });
            modal.close();

            // Safety net: if the fold got dropped anyway, restore the pre-edit fold map
            window.setTimeout(() => {
                const wasFolded = foldBefore?.folds?.some(f => f.from === lineNum);
                const after = view.currentMode.getFoldInfo?.();
                const stillFolded = after?.folds?.some(f => f.from === lineNum);
                if (wasFolded && !stillFolded && view.currentMode.applyFoldInfo) {
                    view.currentMode.applyFoldInfo(foldBefore);
                }
            }, 50);

            // The rest of the task follows, searched only now, so the date box never waits on it (OBS-229)
            if (file && plainday.TaskChange) await this.spread({ file, at: lineNum }, m);
        })?.settled;
    }

    // Every other line of the task on line `start` ({ file, at }, the one just written) gets the same 🚩, and
    // its task note gets the date as its `due` (rule 16: a command writes every copy it finds). A task's lines
    // are TaskChange.find's, with `family: false`: by ID and by 📝, a nested task's by its 📝, never a subtask's or a
    // nested task's under it, which keeps its own deadline. An event line among them gets none. Says nothing when it all went through, only
    // what it couldn't write or left alone (Brian, 2026-11-07: no notice for what you'd expect); never throws into
    // the date box.
    /**
     * @param {LineAt} start
     * @param {Moment} m
     * @returns {Promise<void>}
     */
    async spread(start, m) {
        const change = plainday.TaskChange, tr = plainday.TimeReport;
        const dueLink = this.dueLink(m), date = m.format("YYYY-MM-DD");
        /** @type {Found} */
        let found;
        try {
            found = await change.find(start, { family: false });
        } catch (e) {
            console.error("DueDate: couldn't find the task's other lines", e);
            new Notice("Only this line got the deadline: the task's other lines couldn't be found. Run DueDate again");
            return;
        }
        /** @type {Map<string, ChangeLine[]>} */
        const byFile = new Map();
        for (const l of found.lines) {
            // The line you're on has its 🚩 already, and is written again only to take the task's ID (OBS-188)
            const here = l.file.path === start.file.path && l.at === start.at;
            if (!l.task || tr.eventKind(l.seen) || (here && change.joined(l.seen, l, found) === l.seen)) continue;
            if (!byFile.has(l.file.path)) byFile.set(l.file.path, []);
            byFile.get(l.file.path).push(l);
        }
        const missed = [], failed = [];
        for (const list of byFile.values()) {
            const { file } = list[0];
            try {
                // Each line takes the task's ID if it has none, so a line joined to it only by 📝 carries it from now on
                const done = await change.rewrite(file, list, (text, l) => change.joined(this.placed(text, dueLink), l, found));
                missed.push(...done.missed);
            } catch (e) {
                console.error(`DueDate: couldn't write ${file.path}`, e);
                failed.push(file);
            }
        }
        // The task notes its lines link with 📝; a log, a plain note, and a project's or area's own note have no `due`
        const kept = [], unread = [], odd = [];
        for (const note of found.own) {
            try {
                if (!(await change.isTaskNote(note))) continue;
                const done = await this.setDue(note, date);
                if (done === "unread") unread.push(note);
                else if (done === "odd") odd.push(note);
            } catch (e) {
                console.error(`DueDate: couldn't set the due of ${note.path}`, e);
                if (!failed.includes(note)) failed.push(note);
            }
        }
        // A task note no command works in keeps its `due`, said so (rule 3: warn after, never block)
        for (const note of found.stays) {
            try {
                if (await change.isTaskNote(note)) kept.push(note);
            } catch (e) {
                console.error(`DueDate: couldn't read ${note.path}`, e);
            }
        }
        for (const text of this.said({ missed, failed, kept, unread, odd })) new Notice(text);
    }

    // Whether `lineText` has a 🚩 (DUE_LINK)
    /**
     * @param {string} lineText
     * @returns {boolean}
     */
    static flagged(lineText) {
        return lineText.search(DueDate.DUE_LINK) !== -1;
    }

    // The lines of `note`'s task that have no 🚩 get one for the note's `due`, where placement puts it (OBS-66):
    // how Schedule and Add note give a line the deadline its note holds. `note`: the task note a line links with
    // its 📝, in the system, whose `due` is a day; any other note does nothing. Its task's lines are the lines that
    // link it with their 📝 and the lines that share a task ID with one of those, and nothing further: a second
    // note one of them links ties in no other task's lines, and no line is given an ID. A line with a 🚩 keeps
    // it, and the note's `due` is never written. A task whose deadlines already differ (a 🚩 for another day on
    // one of those lines, or another task note they link due another day) is left as it is, for the time report
    // to list. An event's line gets none. Says nothing when it all went through, and never throws.
    /**
     * @param {TFile | null} note
     * @returns {Promise<void>}
     */
    async fill(note) {
        const change = plainday.TaskChange, tr = plainday.TimeReport, tasks = plainday.TaskIds, T = tasks.constructor;
        const missed = [], failed = [];
        try {
            if (!note || !change.ours(note) || !(await change.isTaskNote(note))) return;
            const dueOf = async (/** @type {TFile} */ n) => tr.dueIn(await tasks.readNow(n));
            const date = await dueOf(note);
            if (!date) return;
            const /** @type {Map<string, Shown>} */ memo = new Map(), /** @type {Map<string, ChangeLine>} */ held = new Map();
            const take = async (/** @type {TFile} */ file, /** @type {number} */ at) => {
                const key = `${file.path}:${at}`;
                if (held.has(key) || tasks.ignored(file) || !tasks.inSystem(file)) return;
                const { raw, visible, hidden } = await change.shown(file, memo);
                if (hidden[at] || visible[at] === undefined || tr.eventKind(visible[at])) return;
                held.set(key, { file, at, raw: raw[at], seen: visible[at], task: true, targets: change.targetsOf(raw[at], file.path) });
            };
            for (const l of await change.linking(note, memo, { self: true })) await take(l.file, l.at);
            const ids = [...new Set([...held.values()].map((l) => T.idOf(l.seen)?.toLowerCase()).filter(Boolean))];
            if (ids.length) for (const got of (await tasks.gatherMany(ids, tasks.map())).values()) for (const l of got ?? []) await take(l.file, l.line);
            const lines = [...held.values()];
            // Deadlines that differ already are the report's to list: no line takes a side
            if (lines.some((l) => DueDate.flagged(l.seen) && plainday.AddTaskNote.flagDay(l.seen) !== date)) return;
            for (const l of lines) {
                for (const other of change.linked(l.seen, l.file.path)) {
                    if (plainday.AddTaskNote.isSameNote(other, note) || !(await change.isTaskNote(other))) continue;
                    const theirs = await dueOf(other);
                    if (theirs && theirs !== date) return;
                }
            }
            const dueLink = this.dueLink(/** @type {MomentFn} */ (moment)(date, "YYYY-MM-DD", true));
            /** @type {Map<string, ChangeLine[]>} */
            const byFile = new Map();
            for (const l of lines) {
                if (DueDate.flagged(l.seen)) continue;
                if (!byFile.has(l.file.path)) byFile.set(l.file.path, []);
                byFile.get(l.file.path).push(l);
            }
            for (const list of byFile.values()) {
                const { file } = list[0];
                try {
                    // Read again as it's written: a line that got a 🚩 meanwhile keeps it
                    const done = await change.rewrite(file, list, (text) => (DueDate.flagged(text) ? text : this.placed(text, dueLink)));
                    missed.push(...done.missed);
                } catch (e) {
                    console.error(`DueDate: couldn't write ${file.path}`, e);
                    failed.push(file);
                }
            }
        } catch (e) {
            console.error("DueDate: couldn't fill in the task's deadline", e);
            return;
        }
        for (const text of this.said({ missed, failed })) new Notice(text);
    }

    // Whether `text` (a note) has no `due` to lose: no `due` key at all, or one plain `due:` line with nothing
    // after it. A `due` that holds anything, a day or not, isn't empty (OBS-66: Add note fills only an empty one).
    /**
     * @param {string} text
     * @returns {boolean}
     */
    static dueEmpty(text) {
        const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
        if (!/^---[ \t]*$/.test((lines[0] ?? "").replace(/^\uFEFF/, ""))) return false;
        const end = lines.findIndex((l, i) => i > 0 && /^---[ \t]*$/.test(l));
        if (end === -1) return false;
        const keys = lines.slice(1, end).filter((l) => /^\s*["']?due["']?\s*:/.test(l));
        return !keys.length || (keys.length === 1 && /^due:\s*$/.test(keys[0]));
    }

    // Sets `note`'s `due` to `date` ("YYYY-MM-DD"), as the Task template writes it: `due: 2026-09-25`. Resolves to
    // "set"; "same", due that day already; "odd", a shape the one-line edit leaves alone (withDue), set by hand;
    // or "unread", properties Obsidian can't read. Only the one line changes, through the editor when the note
    // is open (Schedule.rewrite), so the other properties stay exactly as they are and an edit not yet saved isn't
    // lost; and only when Obsidian reads the result as the same properties with the new `due` (Brian, 2026-11-06:
    // no processFrontMatter, which lays the block out again and works from the saved file).
    /**
     * @param {TFile} note
     * @param {string} date
     * @returns {Promise<DueSet>}
     */
    async setDue(note, date) {
        const props = (/** @type {string} */ text) => {
            try {
                const info = getFrontMatterInfo(text);
                return info.exists ? /** @type {(yaml: string) => Record<string, unknown> | null} */ (parseYaml)(info.frontmatter) ?? {} : {};
            } catch {
                return undefined;
            }
        };
        const others = (/** @type {Record<string, unknown>} */ fm) => { const rest = { ...fm }; delete rest.due; return JSON.stringify(rest); };
        // What the edit makes of `text`, and the result to report
        /** @type {DueSet} */
        let result = "odd";
        const edit = (/** @type {string} */ text) => {
            const before = props(text);
            if (before === undefined) { result = "unread"; return text; }
            const now = DueDate.withDue(text, date);
            if (now?.same) { result = "same"; return text; }
            const after = now?.text ? props(now.text) : undefined;
            if (!after || DueDate.dayOf(after.due) !== date || others(before) !== others(after)) { result = "odd"; return text; }
            result = "set";
            return now.text;
        };
        edit(await plainday.TaskIds.readNow(note));
        if (result !== "set") return result;
        await plainday.Schedule.rewrite(note, edit);
        return result;
    }

    // `text` (a note) with its `due` set to `date`: { text }, or { same: true } when it's due that day already, or
    // null to leave it alone. Only the plain shapes the Task template and Obsidian write are done here: the
    // properties between two `---` at the left edge, and either one `due:` line at the left edge whose value is
    // plain (empty, or a date, quoted or not) followed by another key or the end, which is replaced, or no `due`
    // at all, which is added last. Anything else (a quoted key, a comment, a value over several lines, no
    // properties block) is null, so it can never write YAML that Obsidian can't read: that `due` is set by hand.
    /**
     * @param {string} text
     * @param {string} date
     * @returns {{ text?: string, same?: boolean } | null}
     */
    static withDue(text, date) {
        const lines = text.split("\n");
        const bare = (/** @type {string} */ l) => l.replace(/\r$/, "");
        const fence = (/** @type {string} */ l) => /^---[ \t]*$/.test(bare(l));
        if (!fence((lines[0] ?? "").replace(/^\uFEFF/, ""))) return null;
        const end = lines.findIndex((l, i) => i > 0 && fence(l));
        if (end === -1) return null;
        const props = lines.slice(1, end).map(bare);
        // Any mention of a due key the plain shape doesn't cover: quoted, indented, or more than one
        if (props.filter((l) => /^\s*["']?due["']?\s*:/.test(l)).length !== props.filter((l) => /^due:/.test(l)).length) return null;
        const at = props.map((l, i) => i).filter((i) => /^due:/.test(props[i]));
        if (at.length > 1) return null;
        const cr = lines[0].endsWith("\r") ? "\r" : "";
        if (!at.length) {
            lines.splice(end, 0, `due: ${date}${cr}`);
            return { text: lines.join("\n") };
        }
        const i = at[0], value = props[i].slice("due:".length).trim();
        if (!/^(?:|\d{4}-\d{2}-\d{2}|"\d{4}-\d{2}-\d{2}"|'\d{4}-\d{2}-\d{2}')$/.test(value)) return null;
        // What follows must be another key at the left edge, or the end: nothing carried over from this one
        const next = props.slice(i + 1).find((l) => l.trim());
        if (next !== undefined && !/^[A-Za-z_][\w-]*\s*:/.test(next)) return null;
        if (DueDate.dayOf(value) === date) return { same: true };
        lines[i + 1] = `due: ${date}${lines[i + 1].endsWith("\r") ? "\r" : ""}`;
        return { text: lines.join("\n") };
    }

    // A `due` as "YYYY-MM-DD", whether YAML read it as text or as a date; else null
    /**
     * @param {unknown} value
     * @returns {string | null}
     */
    static dayOf(value) {
        if (typeof /** @type {Date | null | undefined} */ (value)?.toISOString === "function") return /** @type {Date} */ (value).toISOString().slice(0, 10);
        return typeof value === "string" ? value.trim().replace(/^["']|["']$/g, "") || null : null;
    }

    // What spread says, a notice each, only about what didn't go as you'd expect: the notes it couldn't write, the
    // lines that changed meanwhile, then each task note it left alone. Nothing when it all went through. `missed`:
    // the other lines not found as they were; `failed`: notes it couldn't write; `unread`: task notes whose
    // properties Obsidian can't read, so running again wouldn't help; `odd`: task notes whose `due` is written in
    // a way DueDate doesn't change; `kept`: task notes outside where the commands work.
    /**
     * @param {Untold} untold
     * @returns {string[]}
     */
    said({ missed = [], failed = [], kept = [], unread = [], odd = [] }) {
        const out = [];
        const list = (/** @type {string[]} */ names) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
        const where = (/** @type {TFile} */ file) => plainday.TaskChange.dayName(file);
        if (failed.length) out.push(`Couldn't write to ${list(failed.map(where))}; run DueDate again to finish`);
        if (missed.length === 1) out.push(`${where(missed[0].file)}'s line changed meanwhile, so it kept its old deadline. Run DueDate again to finish`);
        else if (missed.length) out.push(`${missed.length} lines (${list([...new Set(missed.map((l) => where(l.file)))])}) changed meanwhile, so they kept their old deadline. Run DueDate again to finish`);
        for (const note of unread) out.push(`${note.basename}'s properties can't be read, so its due wasn't changed. Fix them, then run DueDate again`);
        for (const note of odd) out.push(`${note.basename}'s due is written in a way DueDate doesn't change, so it wasn't changed. Set it by hand`);
        for (const note of kept) {
            // The folders as Settings → Plainday → Folders has them (OBS-283)
            const tasks = plainday.TaskIds, tr = plainday.TimeReport;
            const place = tasks.inArchive(note.path) ? `is in ${tr.archiveWords()}` : `isn't in ${tasks.folders().projects} or ${tr.inboxWords()}`;
            out.push(`${note.basename} ${place}, so its due wasn't changed`);
        }
        return out;
    }
}
