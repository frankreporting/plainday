import { moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { MarkdownView, TFile, WorkspaceLeaf } from "obsidian" */
/** @import { Period, WeekRules } from "./datePrompt.js" */
/** @import Schedule from "../commands/schedule.js" */
/** @import { PeriodPlaces } from "../commands/schedule.js" */
/** @import Billing from "./billing.js" */
/** @import { Entry } from "../commands/timeReport.js" */
/** @import { MomentFn, SomeView } from "../host.js" */
/**
 * A task's checklist line as a command reads it now (gather): its note, its line from 0, its
 * checkbox's status (" ", "x", ">", …) and its text; `sub` for a subtask's line under its task in a daily, weekly,
 * monthly or yearly note (isDayLine, OBS-254, OBS-380).
 * @typedef {{ file: TFile, line: number, task: string, text: string, sub?: boolean }} TaskLine
 *
 * A list item with a block ID as Obsidian's cache has it (map, linesOf): `task` is undefined for one
 * that isn't a checklist line, and null for a block that isn't a list item (lineIn).
 * @typedef {{ file: TFile, line: number, task: string | null | undefined }} CachedLine
 *
 * What TaskIds keeps between calls: when a command last wrote each note, by path (touched), and the
 * draw new IDs are made from, which only tests set (freshId).
 * @typedef {TaskIds & { recent?: Map<string, number>, random?: () => number }} Kept
 *
 * A reader of periodic note names (PeriodicNotes.reader): a link's name, or its path's last part, as
 * the period it names, or null for any other note.
 * @typedef {(linktext: string) => Period | null} NameReader
 *
 * A forward date in the run that ends a line (forwardOf): the link as written, the note it names, the
 * task's ID in it (null when it has none) and its label.
 * @typedef {{ raw: string, linkpath: string, id: string | null, label: string }} ForwardDate
 *
 * A note the task check reads (check): its path, its kind as kindOf says, and its text.
 * @typedef {{ path: string, kind: string, text: string }} CheckedNote
 *
 * A line as the check reports it (where), and what the check found: the rule ("project", "open",
 * "finished", "forward", "notes", "ownNotes", "twice" or "trailing"), the task's ID, lowercased, its
 * lines, and the rule's detail: the projects the lines count toward ("project"), which open line a
 * click turned from [>] ("open", -1 for none), whether a line is open ("finished"), and where the
 * forward date points and whether it's missing ("forward").
 * @typedef {{ path: string, line: number, text: string }} CheckedLine
 * @typedef {{ rule: string, id: string, lines: CheckedLine[], detail: { projects?: (string | null)[], clicked?: number, open?: boolean, to?: string | null, missing?: boolean } }} TaskProblem
 *
 * A line the one-time conversion changes (linkBackPass): its note and line (from 1), the line before
 * and after, the mark its old link became and the note a ↗ links back to, whether that was found by
 * the task's title, whether to check it first, the project its ⭕ names, and the time the report
 * would count differently (`moves`, each the minutes and the project before and after, null for
 * none). `dots` is the line as the report reads it before, kept only while the pass runs.
 * @typedef {{ minutes: number, from: string | null, to: string | null }} TimeMove
 * @typedef {{ path: string, line: number, before: string, after: string, dots?: string, mark: string, note: string | null, byText: boolean, review: boolean, home: string | null, moves: TimeMove[] }} LinkBack
 */
/**
 * A task's line as the check finds it (check), in a note of the caller's (`N`): its ID, lowercased,
 * its note's path and kind, its line from 0, its box and its text, the note, the note's lines, and whether
 * it's a subtask's line under its task in a periodic note (isDayLine).
 * @template {CheckedNote} [N=CheckedNote]
 * @typedef {{ id: string, path: string, kind: string, line: number, task: string, text: string, note: N, lines: string[], sub: boolean }} TaskHit
 */

export default class TaskIds {
    // Task identity (OBS-181). Every line of a task carries the same block ID at its end, `^k3x9m2`.
    // Obsidian only needs a block ID to be unique within its note, so one ID on lines in several notes
    // is valid, and [[note#^k3x9m2]] lands on that note's line. This class makes IDs, reads and writes
    // them and the forward date a sent line carries, finds a task's lines through Obsidian's metadata cache
    // without reading files, and checks that a task's lines agree (check). The text rules are static
    // and pure.

    // A block ID ending a line, as Obsidian reads one: a space, then ^ and letters, digits or dashes
    static ID_AT_END = /\s\^([A-Za-z0-9-]+)\s*$/;
    static ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
    static ID_LENGTH = 6;
    // A forward date on its own: [[2026-10-08#^k3x9m2|10/8]], a link to a periodic note (a day, week,
    // month or year, by name or path, as the vault names them: runItem reads the name, OBS-297) and the
    // task's line in it, with a date for its label as Schedule
    // writes one ("10/8", "Wk of 10/4", "Oct. 2026", any locale's short month name as one word, "10月 2026" too, then the year; "2027"). A block
    // link of your own to a day's line, with words for its alias, isn't one: it stays in the text. One
    // written with a ➡️ before its date (before OBS-185's first test round) is read too, the ➡️ left
    // out of its label; a phone may drop the U+FE0F.
    static FORWARD = /^\[\[(?=[^\]|#]+#\^[A-Za-z0-9-]+\|\s*(?:\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4})\s*\]\]|[^\]]*\|\s*➡)([^\]|#]+)(?:#\^([A-Za-z0-9-]+))?\|\s*(?:➡️?\s*)?([^\]]*)\]\]$/u;
    // One item of the run of links that ends a line: a 🚩, ⋯, ↗, ⭕ or
    // 🗃️ link, a forward date (or one written with a ➡️), or the ℹ️ or 🆓 mark. The same pattern as
    // AddTaskNote.TRAIL_ITEM, read with trailItem as AddTaskNote's is; TaskIds' statics must load in an
    // empty vm context, so they can't reach AddTaskNote, and these are copies that taskIds.test.mjs
    // checks against it. The pattern takes a forward date by its shape, its name in group 1: runItem reads
    // the name, and a run is only ever walked with runItem.
    static TRAIL_ITEM = /(?:\[\[[^\]|]+\|\s*(?:🚩️?\s*\d{1,2}[./-]\d{1,2}\.?|➡️?[^\]]*|⋯|↗️?|⭕️?|🗃️?)\s*\]\]|\[\[([^[\]|#]+)#\^[A-Za-z0-9-]+\|\s*(?:\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4})\s*\]\]|(?:ℹ|🆓)️?)$/u;
    /** @param {string} text @returns {RegExpMatchArray | null} */
    static trailItem(text) {
        const item = text.match(TaskIds.TRAIL_ITEM);
        if (!item || (text[item.index] !== "[" && !/\s/.test(text[item.index - 1] ?? ""))) return null;
        while (text[item.index - 1] === " ") item.index--;
        item[0] = text.slice(item.index);
        return item;
    }
    // trailItem's item when it's one, a forward date only when its name is a periodic note's (`read`, a
    // reader of names, PeriodicNotes.reader; Plainday's when none is given). AddTaskNote.runItem is a copy.
    /** @param {string} text @param {NameReader} [read] @returns {RegExpMatchArray | null} */
    static runItem(text, read) {
        const item = TaskIds.trailItem(text);
        return item && (item[1] === undefined || TaskIds.reader(read)(item[1])) ? item : null;
    }
    // `read`, or Plainday's reader of periodic note names when it's not given (PeriodicNotes.reader). Code
    // that runs without Plainday (the time report in the Raycast timer and the demo's render) hands its own
    // in, so a helper with neither throws rather than read a name wrong.
    /** @param {NameReader} [read] @returns {NameReader} */
    static reader(read) {
        if (read) return read;
        const own = plainday?.PeriodicNotes?.reader?.();
        if (!own) throw new Error("TaskIds: no reader of periodic note names, and Plainday's isn't loaded");
        return own;
    }
    // The items a forward date goes before: a line's note links, ⋯ and ↗ (OBS-382: after its ⭕ or 🗃️ and 🚩)
    static NOTE_ITEM = /\|\s*(?:⋯|↗)/u;
    static CHECKBOX = /^\s*[-*+]\s+\[(.)\]/;
    // The breadcrumb a line sent from a note had before OBS-181, in front of its text: a link to a
    // day, week, month or year, by name or path (its name read by oldForward). An event the calendar sync
    // forwarded has a time and a tab after its link, and isn't one.
    static OLD_FORWARD = /^(\s*[-*+]\s+\[>\]\s+)\[\[([^[\]|#]+)(?:\|([^\]]*))?\]\] (?!(?:all day|\d{1,2}:\d{2}\s?[ap]m)\t)/iu;

    // An event line: its checkbox, a forwarded event's date link if it has one, then its start (a time
    // or "All day") and a tab, as the calendar sync writes it. Since OBS-275 an event line ends in its
    // event's ID, which the sync works out from the event: it's never a task's, so every rule here passes
    // an event line by, whatever ID it ends in (isEvent).
    static EVENT_LINE = /^\s*[-*+]\s+\[.\]\s+(?:\[\[[^\]]*\]\]\s+)?(?:all day|\d{1,2}:\d{2}\s?[ap]m)\t/i;

    /** @param {string} line @returns {boolean} */
    static isEvent(line) {
        return TaskIds.EVENT_LINE.test(line);
    }

    // The block ID a line ends with, or null
    /** @param {string} line @returns {string | null} */
    static idOf(line) {
        return line.match(TaskIds.ID_AT_END)?.[1] ?? null;
    }

    // `line` ending in ` ^id`, unless it ends in an ID already: that one is the task's, so a link made
    // with Copy link to block keeps working
    /** @param {string} line @param {string} id @returns {string} */
    static withId(line, id) {
        return TaskIds.idOf(line) ? line : `${line.replace(/\s+$/, "")} ^${id}`;
    }

    // `line` without its block ID at the end
    /** @param {string} line @returns {string} */
    static withoutId(line) {
        return line.replace(TaskIds.ID_AT_END, "");
    }

    // A new ID: ID_LENGTH letters and digits, none of `taken` (IDs in use, lowercased)
    /** @param {Set<string>} taken @param {() => number} [random] @returns {string} */
    static newId(taken, random = Math.random) {
        for (;;) {
            let id = "";
            for (let i = 0; i < TaskIds.ID_LENGTH; i++) id += TaskIds.ID_CHARS[Math.floor(random() * TaskIds.ID_CHARS.length)];
            if (!taken.has(id)) return id;
        }
    }

    // [[2026-10-08#^k3x9m2|10/8]]: `linktext` is the periodic note's name, or its path when another
    // note shares the name; `label` is "10/8", "Wk of 10/4", "Oct. 2026" or "2027". Just the date: the
    // [>] box already says it's where the task went, and a link to a line can't be taken for a 🚩.
    /** @param {string} linktext @param {string} label @param {string} id @returns {string} */
    static forwardLink(linktext, label, id) {
        return `[[${linktext}#^${id}|${label}]]`;
    }

    // The run of links that ends a line, its ID set aside: { text, items }, the text before the run
    // with no trailing spaces, and the run's links and marks in line order. `read` reads a forward date's
    // name (runItem), here and in every helper below that takes one.
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {{ text: string, items: string[] }}
     */
    static splitRun(line, read) {
        const bare = TaskIds.withoutId(line).replace(/\s+$/, "");
        /** @type {string[]} */
        const items = [];
        let at = bare.length;
        for (let /** @type {RegExpMatchArray | null} */ m; (m = TaskIds.runItem(bare.slice(0, at), read));) {
            items.unshift(m[0].trim());
            at = m.index;
        }
        return { text: bare.slice(0, at).replace(/\s+$/, ""), items };
    }

    // The forward date in the run that ends a line: { raw, linkpath, id, label }, or null
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {ForwardDate | null}
     */
    static forwardOf(line, read) {
        for (const raw of TaskIds.splitRun(line, read).items) {
            const m = raw.match(TaskIds.FORWARD);
            if (m) return { raw, linkpath: m[1].trim(), id: m[2] ?? null, label: m[3].trim() };
        }
        return null;
    }

    // `line` with `link` as its forward date (null: none), in the order Plainday shows the links in (OBS-382): in
    // place of one it has, else after the ⭕ or 🗃️ and the 🚩, before the note links (⋯ and ↗) that end the
    // line, the ID last
    /**
     * @param {string} line
     * @param {string | null} link
     * @param {NameReader} [read]
     * @returns {string}
     */
    static withForward(line, link, read) {
        const id = TaskIds.idOf(line);
        const { text, items } = TaskIds.splitRun(line, read);
        const kept = items.filter((i) => !TaskIds.FORWARD.test(i));
        if (link) {
            const at = kept.findIndex((i) => TaskIds.NOTE_ITEM.test(i));
            kept.splice(at === -1 ? kept.length : at, 0, link);
        }
        return [text, ...kept].join(" ") + (id ? ` ^${id}` : "");
    }

    // A line sent before OBS-181, its date in front: { linkpath, label, line } (the line without the
    // breadcrumb), or null
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {{ linkpath: string, label: string, line: string } | null}
     */
    static oldForward(line, read) {
        // A line with a forward date is in the new shape already: a date at its start is its title's
        if (TaskIds.forwardOf(line, read)) return null;
        const m = line.match(TaskIds.OLD_FORWARD);
        if (!m || !TaskIds.reader(read)(m[2])) return null;
        return { linkpath: m[2], label: m[3] ?? m[2].split("/").pop(), line: m[1] + line.slice(m[0].length) };
    }

    // Whether the run that ends a line has a ⋯, wherever it links
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    static hasOwnNote(line, read) {
        return TaskIds.splitRun(line, read).items.some((i) => /\|\s*⋯\s*\]\]$/u.test(i));
    }

    // A task's title, for matching lines written before IDs: its text before the links that end it, any
    // link in it read as its alias (or name), without the checkbox, a breadcrumb, the ID, case or extra
    // spaces
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {string}
     */
    static title(line, read) {
        const body = (TaskIds.oldForward(line, read)?.line ?? line).replace(TaskIds.CHECKBOX, "");
        return TaskIds.splitRun(body, read).text
            .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1")
            .replace(/\s+/g, " ").trim().toLowerCase();
    }

    // Whether line `i` of `lines` is at the top of its nest (rule 5): a line nested under a checklist line
    // is a sub-task, and nothing on it counts, its ID included. TimeReport.nestTop decides, plain bullets
    // skipped; loaded alone (the statics in tests), a line with no indent.
    /** @param {string[]} lines @param {number} i @returns {boolean} */
    static isTop(lines, i) {
        const tr = plainday?.TimeReport;
        return tr ? tr.nestTop((n) => lines[n], i) === i : !/^\s/.test(lines[i]);
    }

    // A day's [>] line (OBS-254): the line Schedule leaves on a day, under its parent, in place of a nested task
    // it sent through the parent's note. A nested [>] checklist line ending in a forward date and an ID; the
    // caller knows the note is a daily note. It's one of its subtask's lines: the search by ID finds it, its
    // forward date names the day the subtask went to from there, as a task's [>] line on a day does (OBS-354), and
    // nothing else on it counts (it never carries a ⭕, 🗃️ or ↗). It's that subtask's line there whatever its box
    // (OBS-364): finished there (CheckOff's Mark done or Cancel it on it, OBS-353), it's done or canceled with no
    // forward date; unticked, it's open there, under its task; scheduled on, it's [>] again. So any nested
    // checklist line ending in an ID passes, and a caller that needs the ID to be a task's checks that (isTask):
    // a block ID of your own on a nested line that was never sent is on no other line. In a week, a month or a year
    // it's the subtask's line there too (OBS-380), open or finished: a task takes it along when it moves, and a
    // subtask that goes on takes it out, so a period never keeps a [>] one. The caller knows the note is periodic.
    /** @param {string[]} lines @param {number} i @param {NameReader} [read] @returns {boolean} */
    static isDayLine(lines, i, read) {
        const text = (lines[i] ?? "").replace(/\r$/, "");
        const box = text.match(TaskIds.CHECKBOX)?.[1];
        if (box === ">") return TaskIds.isNestedSent(lines, i, read);
        if (box === undefined || !" /xX-".includes(box) || !/^\s/.test(text) || !TaskIds.idOf(text) || TaskIds.isEvent(text)) return false;
        return !TaskIds.isTop(lines, i);
    }

    // A nested task Schedule sent on its own (OBS-254): a nested checklist line ending in a forward date and an ID,
    // `[>]`, or done or canceled once its subtask is. In a note that isn't a periodic note it stays where it was,
    // under its task, and is the subtask's sent line there, as a sent line at the left edge is; on a day it's the
    // day's [>] line (isDayLine). The caller knows which kind of note it's in.
    /** @param {string[]} lines @param {number} i @param {NameReader} [read] @returns {boolean} */
    static isNestedSent(lines, i, read) {
        const text = (lines[i] ?? "").replace(/\r$/, "");
        // The cheap tests first: the walk up the nest (isTop) runs only on a line that could be one
        if (!/^\s/.test(text) || !">xX-".includes(text.match(TaskIds.CHECKBOX)?.[1] ?? "?") || !TaskIds.idOf(text) || TaskIds.isEvent(text)) return false;
        return !!TaskIds.forwardOf(text, read) && !TaskIds.isTop(lines, i);
    }

    // Whether line `i` of `lines`, in a note of `kind` (kindOf's), is one of a subtask's lines nested under its task:
    // in a daily, weekly, monthly or yearly note its line there (isDayLine, OBS-380), in any other note its sent line
    // (isNestedSent)
    /** @param {string[]} lines @param {number} i @param {string} kind @param {NameReader} [read] @returns {boolean} */
    static isSubLine(lines, i, kind, read) {
        return kind === "other" ? TaskIds.isNestedSent(lines, i, read) : TaskIds.isDayLine(lines, i, read);
    }

    // `text` (a note) with the forward date on each top-level checklist line ending in `id` set to `link`,
    // and an older breadcrumb in front of it taken off; with `reopen`, a done or canceled one becomes [>]
    // too, since the task is open elsewhere now (rule 13); with `mark` ("x" or "-"), each one is finished
    // instead, since the task was (CheckOff, OBS-232). A nested task sent on its own from the note (isNestedSent) is
    // one of these lines too (OBS-254). With `names`, in a daily note, only its [>] lines there, at the top of their
    // nest or a day's [>] line (isDayLine), whose forward date names a note `names` (a link's name → whether it's
    // that note) says yes to: a day's date changes only when the day it names loses the task's line (OBS-354).
    // Those lines are never finished or reopened, and one a reopen has just opened is passed by. { text, changed }.
    // Line endings are kept.
    /**
     * @param {string} text
     * @param {string} id
     * @param {string | null} link
     * @param {{ reopen?: boolean, mark?: string | null, names?: ((linkpath: string) => boolean) | null, read?: NameReader }} [options]
     * @returns {{ text: string, changed: boolean }}
     */
    static setForwardIn(text, id, link, { reopen = false, mark = null, names = null, read } = {}) {
        let changed = false;
        const all = text.split("\n");
        const lines = all.map((l, i) => {
            const cr = l.endsWith("\r") ? "\r" : "";
            const bare = cr ? l.slice(0, -1) : l;
            if (names) {
                if (bare.match(TaskIds.CHECKBOX)?.[1] !== ">" || TaskIds.isEvent(bare) || TaskIds.idOf(bare)?.toLowerCase() !== id.toLowerCase()) return l;
                if (!TaskIds.isTop(all, i) && !TaskIds.isDayLine(all, i, read)) return l;
                const fwd = TaskIds.forwardOf(bare, read);
                if (!fwd || !names(fwd.linkpath)) return l;
                const next = TaskIds.withForward(bare, link, read);
                if (next === bare) return l;
                changed = true;
                return next + cr;
            }
            // Only a sent line ([>], or [x] or [-] once finished): an open line with the same ID is a copy
            const box = bare.match(TaskIds.CHECKBOX);
            if (!box || !">xX-".includes(box[1]) || TaskIds.isEvent(bare) || TaskIds.idOf(bare)?.toLowerCase() !== id.toLowerCase() || !(TaskIds.isTop(all, i) || TaskIds.isNestedSent(all, i, read))) return l;
            let next = TaskIds.withForward(TaskIds.oldForward(bare, read)?.line ?? bare, link, read);
            if (mark) next = next.replace(/^(\s*[-*+]\s+)\[.\]/, `$1[${mark}]`);
            else if (reopen) next = next.replace(/^(\s*[-*+]\s+)\[[xX-]\]/, "$1[>]");
            if (next === bare) return l;
            changed = true;
            return next + cr;
        });
        return { text: lines.join("\n"), changed };
    }

    // `text` with each top-level done or canceled checklist line ending in `id` set to [>], nothing else on
    // it touched: the task is open elsewhere now (rule 13). With `forward`, in a daily note: a subtask's line
    // under its task there (isDayLine), open or finished, becomes its day's [>] line again, with that forward
    // date, since the subtask went on from there (OBS-364). { text, changed }
    /** @param {string} text @param {string} id @param {{ forward?: string | null, read?: NameReader }} [options] @returns {{ text: string, changed: boolean }} */
    static reopenIn(text, id, { forward = null, read } = {}) {
        let changed = false;
        const all = text.split("\n");
        const lines = all.map((l, i) => {
            const box = l.match(TaskIds.CHECKBOX);
            const cr = l.endsWith("\r") ? "\r" : "";
            const bare = cr ? l.slice(0, -1) : l;
            if (!box || box[1] === ">" || TaskIds.isEvent(l) || TaskIds.idOf(bare)?.toLowerCase() !== id.toLowerCase()) return l;
            if (TaskIds.isTop(all, i)) {
                if (!"xX-".includes(box[1])) return l;
                changed = true;
                return l.replace(/^(\s*[-*+]\s+)\[[xX-]\]/, "$1[>]");
            }
            if (!forward || !TaskIds.isDayLine(all, i, read)) return l;
            changed = true;
            return TaskIds.withForward(bare.replace(/^(\s*[-*+]\s+)\[.\]/, "$1[>]"), forward, read) + cr;
        });
        return { text: lines.join("\n"), changed };
    }

    // How long a note a command just wrote is read by gather whatever the cache says (Obsidian parses a note
    // written through its editor again only once the editor saves, about two seconds later)
    static RECENT_MS = 10000;

    // Marks `file` as just written by a command (Schedule calls it for every note it writes)
    /** @this {Kept} @param {TFile} file */
    touched(file) {
        const now = Date.now();
        (this.recent ??= new Map()).set(file.path, now);
        for (const [path, at] of this.recent) if (now - at > TaskIds.RECENT_MS) this.recent.delete(path);
    }

    // The folders the system works in besides the Planner's periodic notes (rule 12, OBS-208), and the
    // archive: Projects, the Inbox and Archive, as Settings → Plainday → Folders has them (OBS-283).
    // AddTaskNote's staging folder is the Inbox.
    /** @returns {{ projects: string, inbox: string, archive: string }} */
    folders() {
        return plainday.Settings.folders();
    }

    // Plainday's notes, each once (OBS-344): every note in Projects, the Inbox, Archive and the invoice
    // folder, their subfolders included, and the daily, weekly, monthly and yearly notes, each in the
    // folder its own date gives (Schedule.isDailyNote, periodOf). Walked from those folders, never found in
    // a list of the vault, so a note anywhere else is never read. A periodic place at the top of the vault
    // is walked only as deep as its folders by date go. A report run passes the Schedule and Billing it
    // began with, and the places and week rules it read then (OBS-41).
    /**
     * @param {{ schedule?: Schedule, billing?: Billing, places?: PeriodPlaces, rules?: WeekRules }} [run]
     * @returns {TFile[]}
     */
    ownNotes({ schedule = plainday.Schedule, billing = plainday.Billing, places, rules } = {}) {
        /** @type {Map<string, TFile>} */
        const out = new Map();
        /** @typedef {{ path: string, children?: Node[], extension?: string }} Node */
        const kids = (/** @type {Node | null | undefined} */ folder) => folder?.children ?? [];
        const add = (/** @type {Node} */ f) => { if (f.extension === "md") out.set(f.path, /** @type {TFile} */ (/** @type {unknown} */ (f))); };
        const all = (/** @type {Node | null | undefined} */ folder) => { for (const c of kids(folder)) { if (c.children) all(c); else add(c); } };
        const folderAt = (/** @type {string} */ path) => /** @type {Node | null} */ (/** @type {unknown} */ (path ? app.vault.getFolderByPath(path) : app.vault.getRoot()));
        const report = plainday.TimeReport;
        const { projects, inbox, archive } = this.folders();
        for (const f of [projects, inbox, archive, billing && report ? report.invoiceFolder(billing) : ""]) if (f) all(folderAt(f));
        if (!schedule) return [...out.values()];
        const week = rules ?? plainday.DatePrompt?.weekRules?.(), at = places ?? report?.periodPlaces?.();
        const periodic = (/** @type {TFile} */ f) => schedule.isDailyNote(f) || (!!at && !!week && schedule.periodOf(f, week, at) !== null);
        for (const place of [schedule.dailyOpts(), ...(at ? [at.week, at.month, at.year] : [])]) {
            // Down through its folders by date, then the notes that read as periodic notes where they are
            const walk = (/** @type {Node | null | undefined} */ folder, /** @type {number} */ depth) => {
                for (const c of kids(folder)) {
                    if (c.children) { if (depth > 0) walk(c, depth - 1); }
                    else if (depth === 0 && c.extension === "md" && !out.has(c.path) && periodic(/** @type {TFile} */ (/** @type {unknown} */ (c)))) add(c);
                }
            };
            walk(folderAt(place.folder), TaskIds.depthOf(place.dateFolders));
        }
        return [...out.values()];
    }

    // How many folders a format of folders by date makes ("YYYY/MM" two, "" none); a `/` inside
    // [brackets] is text, as moment reads it (Settings.splitPattern)
    /** @param {string} format @returns {number} */
    static depthOf(format) {
        if (!format) return 0;
        let n = 1, open = false;
        for (const ch of format) {
            if (ch === "[") open = true;
            else if (ch === "]") open = false;
            else if (ch === "/" && !open) n++;
        }
        return n;
    }

    // Whether `path` is in Projects or the Inbox, or in the archive
    /** @param {string | null | undefined} path @returns {boolean} */
    inWorkFolders(path) {
        const { projects, inbox } = this.folders();
        return !!path && (path.startsWith(`${projects}/`) || path.startsWith(`${inbox}/`));
    }

    /** @param {string | null | undefined} path @returns {boolean} */
    inArchive(path) {
        return !!path && path.startsWith(`${this.folders().archive}/`);
    }

    // Whether a note is in the system: a daily, weekly, monthly or yearly note, or a note in Projects or
    // the Inbox (rule 12). A line anywhere else is a plain checklist line: no command works on it.
    /** @param {TFile | null | undefined} file @returns {boolean} */
    inSystem(file) {
        return !!file && (this.inWorkFolders(file.path) || this.kindOf(file) !== "other");
    }

    // What a command that works on a line says when its note is outside the system, and does nothing
    // (rule 12), naming the folders as they're set: a note in the archive is in it (OBS-283). Anywhere
    // else, where Plainday works, and what to check when the note should count (OBS-336): a daily note
    // the periodic notes' source doesn't find is a note outside the system too.
    /** @param {TFile} file @returns {string} */
    outside(file) {
        const { projects, inbox, archive } = this.folders();
        if (this.inArchive(file.path)) return `${file.basename} is in ${archive}, where no command works, so nothing changed`;
        return `Plainday only acts on periodic notes or notes in the ${projects} or ${inbox} folders. If you think you're seeing this message in error, check your periodic note and folder settings.`;
    }

    // Whether a command may work on a line of `file`; when not, it says so (rule 12, OBS-208)
    /** @param {TFile} file @returns {boolean} */
    works(file) {
        if (this.inSystem(file)) return true;
        new Notice(this.outside(file));
        return false;
    }

    // A note no command finds a task's lines in: one outside the system (OBS-208)
    /** @param {TFile} file @returns {boolean} */
    ignored(file) {
        return !this.inSystem(file);
    }

    // Every line in Plainday's notes ending in block ID `id`: [{ file, line, task }], line 0-based, task the
    // checkbox's character (undefined for a list item without one, null for a block that isn't a list
    // item). From Obsidian's metadata cache, so no file is read; it finds where a task's lines are, but
    // the cache trails a write by a moment, so decisions read the notes themselves (gather).
    /** @param {string} id @returns {CachedLine[]} */
    linesOf(id) {
        /** @type {CachedLine[]} */
        const out = [];
        // A note's place is asked only of a note holding the ID
        for (const file of this.ownNotes()) {
            const hit = this.lineIn(file, id);
            if (hit && !this.ignored(file)) out.push(hit);
        }
        return out;
    }

    // The line of `file` ending in `id`, as linesOf gives it, or null. Obsidian keys `blocks` by the ID,
    // lowercased (Task 1 recorded which); both are tried.
    /** @param {TFile} file @param {string} id @returns {CachedLine | null} */
    lineIn(file, id) {
        const cache = app.metadataCache.getFileCache(file);
        const block = cache?.blocks?.[id.toLowerCase()] ?? cache?.blocks?.[id];
        if (!block) return null;
        const line = block.position.start.line;
        const item = cache.listItems?.find((li) => li.position.start.line === line);
        return { file, line, task: item ? item.task : null };
    }

    // Every task ID's lines in the notes in the system, in one pass over Obsidian's cache: Map from the ID,
    // lowercased, to its lines, as linesOf gives them. A command builds it once and looks every ID up there
    // (rule 19). Plainday's notes only (ownNotes), and a note's place is asked only of one holding an ID.
    /** @returns {Map<string, CachedLine[]>} */
    map() {
        /** @type {Map<string, CachedLine[]>} */
        const out = new Map();
        for (const file of this.ownNotes()) {
            const items = (app.metadataCache.getFileCache(file)?.listItems ?? []).filter((li) => li.id);
            if (!items.length || this.ignored(file)) continue;
            for (const li of items) {
                const key = li.id.toLowerCase();
                if (!out.has(key)) out.set(key, []);
                out.get(key).push({ file, line: li.position.start.line, task: li.task });
            }
        }
        return out;
    }

    // The notes the cache can't be trusted about: every note open in an editor, and those a command wrote a
    // moment ago, which it may not have read again yet
    /** @this {Kept} @returns {TFile[]} */
    nowFiles() {
        /** @type {Map<string, TFile>} */
        const files = new Map();
        for (const [path, at] of this.recent ?? []) {
            const f = Date.now() - at < TaskIds.RECENT_MS ? app.vault.getFileByPath(path) : null;
            if (f) files.set(path, f);
        }
        // A Markdown tab's view, which is still a placeholder until the tab is first shown
        for (const leaf of /** @type {(WorkspaceLeaf & { view: SomeView })[]} */ (app.workspace.getLeavesOfType("markdown"))) {
            const f = leaf.view?.file;
            if (f && leaf.view.editor) files.set(f.path, f);
        }
        return [...files.values()];
    }

    // Several tasks' checklist lines as they are now, as gather reads them: Map from each of `ids` that is a
    // task's (isTask) to its lines, as gather gives them. `map` is the command's (map()). A block ID of your
    // own on lines that were never sent joins nothing.
    /**
     * @param {string[]} ids
     * @param {Map<string, CachedLine[]>} [map]
     * @returns {Promise<Map<string, TaskLine[]>>}
     */
    async gatherMany(ids, map = this.map()) {
        const want = new Set(ids.map((id) => id.toLowerCase()));
        /** @type {Map<string, TFile>} */
        const files = new Map();
        for (const id of want) for (const l of map.get(id) ?? []) files.set(l.file.path, l.file);
        for (const f of this.nowFiles()) files.set(f.path, f);
        /** @type {Map<string, TaskLine[]>} */
        const out = new Map();
        for (const file of files.values()) {
            if (this.ignored(file) || !app.vault.getFileByPath(file.path)) continue;
            const ls = (await this.readNow(file)).split("\n");
            const kind = this.kindOf(file);
            ls.forEach((raw, line) => {
                const text = raw.replace(/\r$/, "");
                const box = text.match(TaskIds.CHECKBOX);
                const id = box && !TaskIds.isEvent(text) ? TaskIds.idOf(text)?.toLowerCase() : null;
                if (!id || !want.has(id)) return;
                const nested = !TaskIds.isTop(ls, line);
                if (nested && !TaskIds.isSubLine(ls, line, kind)) return;
                if (!out.has(id)) out.set(id, []);
                out.get(id).push({ file, line, task: box[1], text, ...(nested && kind !== "other" ? { sub: true } : {}) });
            });
        }
        for (const [id, lines] of out) if (!TaskIds.isTask(lines)) out.delete(id);
        return out;
    }

    // Whether lines sharing a block ID are a task's: one of them is sent, a [>] line or one with a forward
    // date. Lines that only share a block ID of your own were never one task (rule 2).
    /**
     * @param {{ task?: string | null, text: string }[]} lines
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    static isTask(lines, read) {
        return lines.some((l) => l.task === ">" || TaskIds.forwardOf(l.text, read));
    }

    // A note's text as it is now: from its editor when it's open in one in editing view (ahead of the saved
    // file and the cache while you type), else as the vault has it. Reading view writes the file itself and its
    // editor catches up only later (Schedule.rewrite writes the same way).
    /** @param {TFile} file @returns {Promise<string>} */
    async readNow(file) {
        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {MarkdownView} */ (l.view)).find((v) => v?.file?.path === file.path && v.editor && (v.getMode?.() ?? "source") === "source");
        return view ? view.editor.getValue() : app.vault.cachedRead(file);
    }

    // A task's checklist lines as they are now, top-level lines only (rule 5), its nested sent lines in notes
    // (isNestedSent, OBS-254), and a subtask's lines under its task in a daily, weekly, monthly or yearly note
    // (isDayLine, OBS-380, marked `sub`): [{ file, line, task, text }].
    // The notes the cache names for `id`, every note open in an editor, and `also` (files a caller knows of,
    // such as the note a forward date points at), each read through readNow, so a line written a moment
    // ago isn't missed.
    /**
     * @param {string} id
     * @param {(TFile | null | undefined)[]} [also]
     * @returns {Promise<TaskLine[]>}
     */
    async gather(id, also = []) {
        const want = id.toLowerCase();
        /** @type {Map<string, TFile>} */
        const files = new Map();
        for (const l of this.linesOf(id)) files.set(l.file.path, l.file);
        for (const f of also) if (f) files.set(f.path, f);
        for (const f of this.nowFiles()) files.set(f.path, f);
        /** @type {TaskLine[]} */
        const out = [];
        for (const file of files.values()) {
            if (this.ignored(file) || !app.vault.getFileByPath(file.path)) continue;
            const ls = (await this.readNow(file)).split("\n");
            const kind = this.kindOf(file);
            ls.forEach((raw, line) => {
                const text = raw.replace(/\r$/, "");
                const box = text.match(TaskIds.CHECKBOX);
                if (!box || TaskIds.isEvent(text) || TaskIds.idOf(text)?.toLowerCase() !== want) return;
                if (TaskIds.isTop(ls, line) || (kind === "other" && TaskIds.isNestedSent(ls, line))) out.push({ file, line, task: box[1], text });
                else if (kind !== "other" && TaskIds.isDayLine(ls, line)) out.push({ file, line, task: box[1], text, sub: true });
            });
        }
        return out;
    }

    // Every list item with a block ID: Map from the ID, lowercased, to its lines, as linesOf gives them.
    // For the task checks, which also read `Archive`, as before OBS-208, since an archived project's
    // Problems are listed (Brian, 2026-10-28); no command searches there.
    /** @returns {Map<string, CachedLine[]>} */
    allIds() {
        /** @type {Map<string, CachedLine[]>} */
        const out = new Map();
        for (const file of this.ownNotes()) {
            const items = (app.metadataCache.getFileCache(file)?.listItems ?? []).filter((li) => li.id);
            if (!items.length || (this.ignored(file) && !this.inArchive(file.path))) continue;
            for (const li of items) {
                const key = li.id.toLowerCase();
                if (!out.has(key)) out.set(key, []);
                out.get(key).push({ file, line: li.position.start.line, task: li.task });
            }
        }
        return out;
    }

    // A new ID that no block in Plainday's notes has: one lookup per draw, and the first draw almost
    // always does
    /** @this {Kept} @returns {string} */
    freshId() {
        // Taken in any of Plainday's notes, Archive included (OBS-344): every ID Plainday gives a task is
        // written into a daily, weekly, monthly or yearly note, so they hold every one it made
        const notes = this.ownNotes();
        const taken = (/** @type {string} */ id) => notes.some((f) => this.lineIn(f, id));
        for (;;) {
            const id = TaskIds.newId(new Set(), this.random ?? Math.random);
            if (!taken(id)) return id;
        }
    }

    // The rule, checked over `notes` ([{ path, kind, text }], kind as kindOf says), with
    //   projectOf(note, i, lines): the project or area line i counts toward, or null;
    //   compared(note): whether its lines are compared at all: a line in a task note, log or plain note
    //     isn't (Brian, 2026-10-25), so a subtask's day line can go its own way;
    //   resolve(linkpath, fromPath): the path a link points at, or null;
    //   ownNote(text, path): the notes a line's ⋯ links, in the system (a ↗ is read by nobody).
    // Only top-level lines are a task's: at the left edge, since a line nested under a checklist line is
    // a sub-task (rule 5) and one under nothing but plain bullets isn't defined in the system. A nested task sent
    // on its own (OBS-254) is the one nested line that is, in a note (isNestedSent) or in a daily, weekly, monthly
    // or yearly note (isDayLine, OBS-380): its forward date is checked as a sent line's. In a note it's its
    // subtask's line there, so its project is compared as a line at the left edge's is (OBS-372); a periodic
    // note's carries no project, so its isn't.
    // Returns [{ rule, id, lines: [{ path, line, text }], detail }], in the spec's order: "project" (two
    // projects), "open" (open twice), "finished" (done while open, or done on two days), "forward" (a
    // source's forward date points where the task isn't, or a day's [>] line's at a note with no line of the
    // task, OBS-354), "notes" (lines in two notes outside the periodic
    // notes), "ownNotes" (two different ⋯ notes), "twice" (an ID twice in a note), "trailing" (text after
    // a task's ID, which Obsidian then doesn't read).
    /**
     * @template {CheckedNote} N
     * @param {N[]} notes
     * @param {{
     *   projectOf: (note: N, i: number, lines: string[]) => string | null,
     *   compared?: (note: N) => boolean,
     *   resolve: (linkpath: string, fromPath: string) => string | null,
     *   ownNote?: (text: string, path: string) => string[],
     *   read?: NameReader,
     * }} options
     * @returns {TaskProblem[]}
     */
    static check(notes, { projectOf, compared = () => true, resolve, ownNote = () => [], read }) {
        const /** @type {TaskHit<N>[]} */ found = [], /** @type {TaskProblem[]} */ out = [], /** @type {TaskProblem[]} */ twice = [];
        const topLevel = (/** @type {string} */ text) => TaskIds.CHECKBOX.test(text) && !/^\s/.test(text);
        for (const note of notes) {
            const lines = note.text.split("\n");
            /** @type {Map<string, TaskHit<N>>} */
            const seen = new Map();
            lines.forEach((text, line) => {
                // A subtask's line under its task in a periodic note is one of its lines (OBS-254, OBS-380): its forward
                // date is checked, its project isn't. A nested sent line in a note is its subtask's line there, compared
                // as one (OBS-372)
                const sub = !topLevel(text) && TaskIds.isSubLine(lines, line, note.kind, read);
                const box = (topLevel(text) || sub) && !TaskIds.isEvent(text) ? text.match(TaskIds.CHECKBOX) : null;
                const raw = box ? TaskIds.idOf(text) : null;
                if (!raw) return;
                const hit = { id: raw.toLowerCase(), path: note.path, kind: note.kind, line, task: box[1], text: text.trim(), note, lines, sub };
                found.push(hit);
                if (seen.has(hit.id)) twice.push({ rule: "twice", id: hit.id, lines: [seen.get(hit.id), hit].map(TaskIds.where), detail: {} });
                else seen.set(hit.id, hit);
            });
        }
        /** @type {Map<string, TaskHit<N>[]>} */
        const byId = new Map();
        for (const h of found) {
            if (!byId.has(h.id)) byId.set(h.id, []);
            byId.get(h.id).push(h);
        }
        const isOpen = (/** @type {TaskHit<N>} */ h) => h.task === " " || h.task === "/";
        // Only a task's ID: one a sent line carries (isTask)
        const isTask = (/** @type {TaskHit<N>[]} */ lines) => TaskIds.isTask(lines, read);
        for (const [id, hits] of byId) {
            if (!isTask(hits)) continue;
            const open = hits.filter(isOpen);
            const finished = hits.filter((h) => h.task === "x" || h.task === "-");
            // No line is let off (OBS-233): a project change writes every line of the task and refuses to move
            // billed time, so two projects are always something to fix. A line with a ⋯ and no project is
            // Unassigned and isn't listed (rule 4). A subtask's line under its task in a periodic note names no project
            // (isDayLine), so it isn't compared
            const named = hits.filter((h) => compared(h.note) && !(h.sub && h.kind !== "other")).map((h) => ({ h, project: projectOf(h.note, h.line, h.lines) ?? null })).filter((n) => n.project !== null || !TaskIds.hasOwnNote(n.h.text, read));
            if (new Set(named.map((n) => n.project)).size > 1) out.push({ rule: "project", id, lines: named.map((n) => TaskIds.where(n.h)), detail: { projects: named.map((n) => n.project) } });
            // `clicked`: which of them, if any, is a sent line a click turned from [>] into [ ] (a line outside
            // the periodic notes with a forward date), so the Problem can say to set it back rather than take off its ID
            if (open.length > 1) out.push({ rule: "open", id, lines: open.map(TaskIds.where), detail: { clicked: open.findIndex((h) => h.kind === "other" && TaskIds.forwardOf(h.text, read)) } });
            const doneDays = finished.filter((h) => h.task === "x" && h.kind === "day");
            if (finished.length && open.length) out.push({ rule: "finished", id, lines: [...finished, ...open].map(TaskIds.where), detail: { open: true } });
            else if (doneDays.length > 1) out.push({ rule: "finished", id, lines: doneDays.map(TaskIds.where), detail: { open: false } });
            // Where the task is: its open line in a periodic note, or once it's finished, its done line. A
            // line copied by hand makes it open on several (rule 2 says so): a forward date naming any of them is right.
            const at = open.filter((h) => h.kind !== "other");
            if (!at.length && !open.length) at.push(...finished.filter((h) => h.kind !== "other").slice(0, 1));
            const current = at[0] ?? null;
            // A day's [>] lines, at the left edge or nested (OBS-354): each names the day the task went to from there
            const onDay = (/** @type {TaskHit<N>} */ h) => h.kind === "day" && h.task === ">";
            for (const s of hits.filter((h) => (h.kind === "other" || h.sub || onDay(h)) && !isOpen(h))) {
                const fwd = TaskIds.forwardOf(s.text, read);
                // A [>] line with its date in front is in the old shape, and a day's [>] line written before OBS-354
                // has none: the backfill gives it its forward date
                if (!fwd && (s.task !== ">" || onDay(s) || TaskIds.oldForward(s.text, read))) continue;
                const to = fwd ? resolve(fwd.linkpath, s.path) : null;
                // A day's line is right while the note it names holds a line of the task; a sent line in a note, while
                // the task is there
                const there = onDay(s) ? hits.some((h) => h !== s && h.kind !== "other" && h.path === to) : at.some((h) => h.path === to);
                if (fwd && there && (fwd.id ?? "").toLowerCase() === id) continue;
                out.push({ rule: "forward", id, lines: [s, ...(current ? [current] : [])].map(TaskIds.where), detail: { to, missing: !fwd } });
            }
            const others = hits.filter((h) => h.kind === "other");
            if (new Set(others.map((h) => h.path)).size > 1) out.push({ rule: "notes", id, lines: others.map(TaskIds.where), detail: {} });
            const owned = hits.map((h) => ({ h, notes: ownNote(h.text, h.path) })).filter((o) => o.notes.length);
            if (new Set(owned.flatMap((o) => o.notes)).size > 1) out.push({ rule: "ownNotes", id, lines: owned.map((o) => TaskIds.where(o.h)), detail: {} });
        }
        // Twice in a note counts only for a task's ID
        for (const t of twice) if (isTask(byId.get(t.id))) out.push(t);
        const known = new Set([...byId].filter(([, hits]) => isTask(hits)).map(([id]) => id));
        for (const note of notes) {
            note.text.split("\n").forEach((text, line) => {
                if (!topLevel(text) || TaskIds.isEvent(text) || TaskIds.idOf(text)) return;
                for (const m of text.matchAll(/\s\^([A-Za-z0-9-]+)\s+\S/g)) {
                    if (known.has(m[1].toLowerCase())) out.push({ rule: "trailing", id: m[1].toLowerCase(), lines: [{ path: note.path, line, text: text.trim() }], detail: {} });
                }
            });
        }
        const order = ["project", "open", "finished", "forward", "notes", "ownNotes", "twice", "trailing"];
        return out.sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
    }

    // A line as a check reports it
    /** @param {{ path: string, line: number, text: string }} h @returns {CheckedLine} */
    static where(h) {
        return { path: h.path, line: h.line, text: h.text };
    }

    // ---------------------------------------------------------------- the one-time conversion (OBS-208)

    // A link in the old marks, which mean nothing since OBS-208: 🗒️, a line's note or Schedule's link
    // back to the note it was sent from, and 🔗 before OBS-87. A phone may add or drop the U+FE0F.
    static OLD_ITEM = /[ ]*\[\[([^\]|]+)\|\s*(?:🗒|🔗)️?\s*\]\]$/u;

    // The old-mark links in the run that ends `line`: [{ from, to, target }] in line order, `target`
    // the link's text before its `|`
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {{ from: number, to: number, target: string }[]}
     */
    static oldMarks(line, read) {
        const bare = TaskIds.withoutId(line).replace(/\s+$/, "");
        /** @type {{ from: number, to: number, target: string }[]} */
        const out = [];
        let at = bare.length;
        for (;;) {
            const head = bare.slice(0, at);
            const old = head.match(TaskIds.OLD_ITEM);
            const item = old ?? TaskIds.runItem(head, read);
            if (!item) break;
            if (old) out.unshift({ from: item.index + item[0].indexOf("[["), to: at, target: old[1].trim() });
            at = item.index;
        }
        return out;
    }

    // Replaces every 🗒️ and 🔗 at the end of a line with ⋯ or ↗, once (Brian, 2026-10-26), in every
    // note the system reads: the system's and Archive's, whose lines the task checks read. A link back
    // to the note the line was sent from becomes ↗: one whose note holds a line with the line's task ID,
    // or, from before IDs, a checklist line with its title (`byText`); one found by ID links that line,
    // `[[Note#^id|↗]]`, as Schedule writes it (Brian, 2026-10-28). Every other one becomes ⋯. A
    // checklist line at the left edge of a periodic note whose only project link was that link back
    // gets the linked note's project as its ⭕, finished or archived or not, so its time keeps counting
    // there; time counts only under such a line (Brian, 2026-10-28), so no other line needs one.
    // Returns { changes: [{ path, line (1-based), before, after, mark, note, byText, review, home,
    // moves }] }, the ones to check first first (`review`): text matches, links back by an ID on a line
    // that was never sent, and lines whose time the report would count differently afterwards (`moves`:
    // [{ minutes, from, to }], a project path or null for none, as main read the line and as it will).
    // With `write`, it writes them (each note through its editor when open) and runs again, which must
    // find nothing, and counts any line still ending in 🗒️ or 🔗, as the time report's guard does:
    // { changes, left, old }.
    /**
     * @param {{ write?: boolean }} [options]
     * @returns {Promise<{ changes: LinkBack[], left?: LinkBack[], old?: number }>}
     */
    async linkBackPass({ write = false } = {}) {
        const helper = plainday.AddTaskNote;
        const tr = plainday.TimeReport;
        const index = tr.appIndex();
        /** @type {Map<string, string[]>} */
        const texts = new Map();
        const textOf = async (/** @type {TFile} */ file) => {
            if (!texts.has(file.path)) texts.set(file.path, (await this.readNow(file)).split("\n").map((l) => l.replace(/\r$/, "")));
            return texts.get(file.path);
        };
        const reads = (/** @type {TFile} */ file) => this.inSystem(file) || this.inArchive(file.path);
        // A line a sent task left behind: [>], or a forward date of either form
        const sent = (/** @type {string} */ l) => /^\s*[-*+] \[>\]/.test(l) || !!TaskIds.forwardOf(l) || !!TaskIds.oldForward(l);
        // How the report reads a daily note's entries: entry → its project, or null when disputed
        const readingOf = (/** @type {TFile} */ file, /** @type {string[]} */ lines) => {
            const date = /** @type {MomentFn} */ (moment)(file.basename, plainday.Schedule.dailyOpts().format, true).format("YYYY-MM-DD");
            const model = tr.build([{ date, path: file.path, text: lines.join("\n") }], index, {});
            /** @type {Map<string, { e: Entry, project: string | null }>} */
            const out = new Map();
            for (const e of model.entries) out.set(`${e.line}|${e.start}|${e.end}`, { e, project: e.project ?? null });
            for (const e of model.disputed ?? []) out.set(`${e.line}|${e.start}|${e.end}`, { e, project: null });
            return out;
        };
        /** @type {LinkBack[]} */
        const changes = [];
        for (const file of this.ownNotes()) {
            if (!reads(file)) continue;
            const lines = await textOf(file);
            const periodic = this.kindOf(file) !== "other";
            /** @type {LinkBack[]} */
            const found = [];
            for (let i = 0; i < lines.length; i++) {
                const before = lines[i];
                if (!tr.convertible(before)) continue;
                const marks = TaskIds.oldMarks(before);
                if (!marks.length) continue;
                const id = TaskIds.idOf(before);
                // Its title without the old marks, which no longer read as part of the run that ends it
                const title = TaskIds.title([...marks].reverse().reduce((t, m) => t.slice(0, m.from) + t.slice(m.to), before));
                let after = before, dots = before, /** @type {TFile | null} */ back = null, byText = false, review = false;
                // Right to left, so the spans before stay where they are
                for (const m of [...marks].reverse()) {
                    const dest = app.metadataCache.getFirstLinkpathDest(m.target.split("#")[0].trim(), file.path);
                    const there = dest ? await textOf(dest) : [];
                    const byId = !!id && there.find((l) => TaskIds.idOf(l)?.toLowerCase() === id.toLowerCase());
                    const byTitle = !byId && !!title && there.some((l) => TaskIds.CHECKBOX.test(l) && TaskIds.title(l) === title);
                    const mark = byId || byTitle ? "↗" : "⋯";
                    if (mark === "↗") { back = dest; byText = byTitle; review = byTitle || !sent(byId || ""); }
                    // A link back by ID links the task's line there, as Schedule writes it now
                    const target = byId && !m.target.includes("#") ? `${m.target}#^${TaskIds.idOf(byId)}` : m.target;
                    after = after.slice(0, m.from) + `[[${target}|${mark}]]` + after.slice(m.to);
                    // As the report reads the line with every old mark a ⋯: which gives it no project
                    dots = dots.slice(0, m.from) + `[[${m.target}|⋯]]` + dots.slice(m.to);
                }
                // The ⭕ a link back gave it, on a checklist line at the left edge of a periodic note
                // with no project link of its own and no ⋯ note in a project
                /** @type {TFile | null} */
                let home = null;
                const run = TaskIds.splitRun(after).items;
                const own = run.filter((x) => /\|\s*⋯\s*\]\]$/u.test(x)).map((x) => x.match(/^\[\[([^\]|#]+)/)?.[1].trim());
                // As the report reads a note's project: its folder
                const ownHome = own.some((t) => { const n = t && app.metadataCache.getFirstLinkpathDest(t, file.path); return n && tr.projectOfNote(n.path, index); });
                if (back && periodic && /^[-*+] \[.\]/.test(before) && !run.some((x) => /\|\s*(?:⭕|🗃)/u.test(x)) && !ownHome) {
                    home = helper.filedIn(back);
                    if (home) after = helper.withHome(after, helper.homeLink(home, helper.linktextFor(home)));
                }
                found.push({ path: file.path, line: i + 1, before, after, dots, mark: back ? "↗" : "⋯", note: back?.path ?? null, byText, review, home: home?.path ?? null, moves: [] });
            }
            if (!found.length) continue;
            // Where the report counts this day's time before and after, so a line whose time would count
            // differently is listed with it
            if (plainday.Schedule.isDailyNote(file)) {
                const was = lines.slice(), now = lines.slice();
                for (const c of found) { was[c.line - 1] = c.dots; now[c.line - 1] = c.after; }
                const a = readingOf(file, was), b = readingOf(file, now);
                for (const [key, x] of new Map([...b, ...a])) {
                    const from = a.get(key)?.project ?? null, to = b.get(key)?.project ?? null;
                    if (from === to) continue;
                    const at = new Set(x.e.context.map((c) => c.line));
                    const c = found.find((f) => at.has(f.line));
                    if (c) { c.moves.push({ minutes: x.e.minutes, from, to }); c.review = true; }
                }
            }
            for (const c of found) {
                delete c.dots;
                if (c.after !== c.before) changes.push(c);
            }
        }
        // To check first: time that would count differently, text matches, and links back by an ID on a
        // line that was never sent
        changes.sort((a, b) => (b.review - a.review) || ((b.moves.length > 0) - (a.moves.length > 0)) || (b.byText - a.byText) || a.path.localeCompare(b.path) || a.line - b.line);
        if (!write) return { changes };
        /** @type {Map<string, LinkBack[]>} */
        const byFile = new Map();
        for (const c of changes) {
            if (!byFile.has(c.path)) byFile.set(c.path, []);
            byFile.get(c.path).push(c);
        }
        for (const [path, list] of byFile) {
            const file = app.vault.getFileByPath(path);
            if (!file) continue;
            await plainday.Schedule.rewrite(file, (text) => {
                const ls = text.split("\n");
                for (const c of list) {
                    const cr = ls[c.line - 1]?.endsWith("\r") ? "\r" : "";
                    // Only a line still as it was read: one changed since is left for the next run
                    if (ls[c.line - 1]?.replace(/\r$/, "") === c.before) ls[c.line - 1] = c.after + cr;
                }
                return ls.join("\n");
            });
        }
        const again = await this.linkBackPass();
        // And a plain count, as the time report's guard counts: a line still ending in a 🗒️ or 🔗 link
        let old = 0;
        for (const file of this.ownNotes()) {
            if (!reads(file)) continue;
            for (const l of (await this.readNow(file)).split("\n")) if (tr.convertible(l) && TaskIds.oldMarks(l).length) old++;
        }
        return { changes, left: again.changes, old };
    }

    // ---------------------------------------------------------------- the one-time sweep into the shown order (OBS-383)

    // Each kind of item in the run that ends a line, in the order Plainday shows them (OBS-382): the ℹ️ and 🆓
    // marks, the ⭕ or 🗃️, the 🚩, the forward date (or one written with a ➡️), the ⋯, then the ↗
    static SHOWN_ORDER = [/^(?:ℹ|🆓)/u, /\|\s*(?:⭕|🗃)/u, /\|\s*🚩/u, TaskIds.FORWARD, /\|\s*⋯\s*\]\]$/u, /\|\s*↗/u];

    // `line` with the run that ends it in that order, two items of one kind as they were, the text before the
    // run and the ID as they are; `line` itself when the run is in that order already, or holds an item of no
    // kind there
    /**
     * @param {string} line
     * @param {NameReader} [read]
     * @returns {string}
     */
    static inShownOrder(line, read) {
        const { text, items } = TaskIds.splitRun(line, read);
        const ranks = items.map((i) => TaskIds.SHOWN_ORDER.findIndex((kind) => kind.test(i)));
        if (ranks.includes(-1) || ranks.every((r, k) => k === 0 || ranks[k - 1] <= r)) return line;
        const sorted = items.map((item, k) => ({ item, k, rank: ranks[k] })).sort((a, b) => a.rank - b.rank || a.k - b.k);
        const id = TaskIds.idOf(line);
        return [text, ...sorted.map((s) => s.item)].join(" ") + (id ? ` ^${id}` : "");
    }

    // Puts the run that ends each checklist line in the order Plainday shows it, once (Brian, 2026-12-03), in
    // every note the system reads: the system's and Archive's. Lines written before OBS-382 have the 🚩 and the
    // forward date ahead of the ⭕ or 🗃️. Only the run's links move; a line already in order is left as it is.
    // Returns { changes: [{ path, line (from 1), before, after }] }. With `write`, it writes them, each note
    // through its editor when it's open, a line changed since it was read left for the next run, and runs
    // again, which must find nothing: { changes, left }.
    /**
     * @param {{ write?: boolean }} [options]
     * @returns {Promise<{ changes: { path: string, line: number, before: string, after: string }[], left?: { path: string, line: number, before: string, after: string }[] }>}
     */
    async orderPass({ write = false } = {}) {
        /** @type {{ path: string, line: number, before: string, after: string }[]} */
        const changes = [];
        for (const file of this.ownNotes()) {
            if (!this.inSystem(file) && !this.inArchive(file.path)) continue;
            (await this.readNow(file)).split("\n").forEach((raw, i) => {
                const before = raw.replace(/\r$/, "");
                if (!TaskIds.CHECKBOX.test(before)) return;
                const after = TaskIds.inShownOrder(before);
                if (after !== before) changes.push({ path: file.path, line: i + 1, before, after });
            });
        }
        if (!write) return { changes };
        /** @type {Map<string, typeof changes>} */
        const byFile = new Map();
        for (const c of changes) byFile.set(c.path, [...(byFile.get(c.path) ?? []), c]);
        for (const [path, list] of byFile) {
            const file = app.vault.getFileByPath(path);
            if (!file) continue;
            await plainday.Schedule.rewrite(file, (text) => {
                const ls = text.split("\n");
                for (const c of list) {
                    const cr = ls[c.line - 1]?.endsWith("\r") ? "\r" : "";
                    if (ls[c.line - 1]?.replace(/\r$/, "") === c.before) ls[c.line - 1] = c.after + cr;
                }
                return ls.join("\n");
            });
            // A daily note's fold snapshot holds its lines' text (TaskChange.rewrite)
            if (plainday.Schedule.isDailyNote(file)) await plainday.RefoldDailyNotes?.onLeave?.(file);
        }
        return { changes, left: (await this.orderPass()).changes };
    }

    // "day", "week", "month" or "year" for a periodic note (Schedule's own test), else "other": a note a
    // task is sent from
    /** @param {TFile} file @returns {"day" | "week" | "month" | "year" | "other"} */
    kindOf(file) {
        const schedule = plainday.Schedule;
        return schedule.isDailyNote(file) ? "day" : schedule.periodOf(file) ?? "other";
    }
}
