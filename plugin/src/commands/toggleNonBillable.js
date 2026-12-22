import { MarkdownView, Notice } from "obsidian";
import { app, plainday } from "../host.js";
/** @import { ReportEvent } from "./timeReport.js" */

/**
 * What the command does from a line (toggled): the line it marks (`at`), each line it changes, whole (for an
 * event, its end time's may be the only one), and whether it puts a 🆓 on a time entry; or why it changes nothing.
 * @typedef {{ at: number, edits: { line: number, text: string }[], entry?: boolean, notice?: undefined }} Toggled
 * @typedef {{ notice: string, at?: undefined, edits?: undefined, entry?: undefined }} Refused
 */
export default class ToggleNonBillable {
    // The "Toggle non-billable" command (OBS-12): puts a 🆓 where the time report counts it, or takes it off.
    // Which line, from the cursor's (Brian, 12/18):
    //   - a time entry, finished or running: that entry, right after its colon;
    //   - a task line, or anything else under it, a nested task included: the line at the top of the nest
    //     (TimeReport.nestTop), so all the time under it, since time counts only there;
    //   - an event line, or its end time: the event line, where the 🆓 shows with the line folded. A 🆓 typed on
    //     its end time marks it too, while that time is the event's, so taking it off takes both. One that
    //     doesn't count, as with time entries under the event, goes as the event line gets its own.
    // Anywhere else, or on an entry with its format off, it changes nothing and says so. It says nothing when it
    // works: the 🆓 shows it. Only the note you're on changes, in one step of its own history, so ⌘Z is Obsidian's
    // and Undo has no record to keep.
    static NOWHERE = "Put the cursor on a task, an event or a time entry";
    static FORMAT = "This time entry doesn't match `h:mmam - h:mmpm`, so nothing changed";
    static BY_HAND = "Couldn't work out where the 🆓 goes on this line, so nothing changed: type it or take it out by hand";
    // A comment, closed or not
    static COMMENT = /%%.*?(?:%%|$)|<!--.*?(?:-->|$)/g;
    // A 🆓, or several in a row, with the space on each side, alone in brackets or not. A link, a comment or code
    // matches whole, with none of the groups, so a 🆓 in one is passed over (without)
    static MARK = /`[^`]*`|\[\[[^\]]*\]\]|%%.*?(?:%%|$)|<!--.*?(?:-->|$)| ?[([]\s*🆓\uFE0F?\s*[)\]]()|( ?)🆓\uFE0F?(?: ?🆓\uFE0F?)*( ?)/gu;

    async invoke() {
        const view = app.workspace.getActiveViewOfType(MarkdownView);
        // In reading view the cursor is hidden, so there's no line to start from
        const editor = view?.file && view.getMode() === "source" ? view.editor : null;
        if (!view?.file || !editor) { new Notice("Put the cursor on a line of a note in editing view first"); return; }
        if (!plainday.TaskIds.works(view.file)) return;
        const { line, ch } = editor.getCursor(), lines = plainday.TimeReport.lines(editor.getValue());
        const r = this.toggled(lines, line);
        if (r.notice !== undefined) { new Notice(r.notice); return; }
        const changes = r.edits.map((e) => ({ line: e.line, ...this.change(lines[e.line], e.text) }));
        // The smallest change on each line, so folds and the cursor hold, and all of them one step for ⌘Z
        editor.transaction({ changes: changes.map((c) => ({ from: { line: c.line, ch: c.from }, to: { line: c.line, ch: c.to }, text: c.text })) });
        // A cursor right where the 🆓 went in stays before it. On an entry it goes after, to stay with the note,
        // or to type one.
        const [c] = changes;
        if (r.entry && ch >= c.from && !editor.somethingSelected()) editor.setCursor({ line, ch: Math.max(ch, c.to) + c.text.length - (c.to - c.from) });
    }

    // What the command does with the cursor on line `i` of `lines`. Pure.
    /**
     * @param {string[]} lines
     * @param {number} i
     * @returns {Toggled | Refused}
     */
    toggled(lines, i) {
        const report = plainday.TimeReport;
        const { visible, hidden, blocks } = report.scan(lines);
        const nowhere = { notice: ToggleNonBillable.NOWHERE };
        if (hidden[i] || blocks.some((b) => i >= b.start && i <= b.end)) return nowhere;
        const { kind } = report.classify(visible[i]);
        if (kind === "rangeish") return { notice: ToggleNonBillable.FORMAT };
        const entry = kind === "entry" || kind === "open";
        // Through the lines as they show, so a task in a code block or a comment is never the top
        const at = entry ? i : report.nestTop((n) => visible[n], i);
        if (!entry && !/^\s*[-*+]\s+\[.\]/.test(visible[at])) return nowhere;

        const event = entry ? undefined : this.event(lines, at);
        const on = !this.isFree(visible, at, event), kindAt = report.classify(visible[at]).kind;
        /** @type {{ line: number, text: string | null }[]} */
        const edits = entry ? [{ line: at, text: this.timed(lines[at], kind, on) }]
            : [{ line: at, text: this.marked(lines[at], on) }, ...(event?.endFree ? this.freeEnd(visible, at) : []).map((line) => ({ line, text: this.timed(lines[line], "end", false) }))];
        // Read back as the report will read it, so that only the 🆓 is new: a comment among the times, or one that
        // swallows the line's end, leaves it where it wouldn't count
        const after = lines.slice();
        for (const e of edits) if (e.text !== null) after[e.line] = e.text;
        const seen = report.scan(after).visible;
        if (edits.some((e) => e.text === null) || this.isFree(seen, at, this.event(after, at)) !== on || this.times(after) !== this.times(lines)
            || report.classify(seen[at]).kind !== kindAt || report.eventKind(seen[at]) !== report.eventKind(visible[at])) return { notice: ToggleNonBillable.BY_HAND };
        return { at, edits: /** @type {{ line: number, text: string }[]} */ (edits).filter((e) => e.text !== lines[e.line]), entry: entry && on };
    }

    // The timed event on line `at` as the report reads it, or nothing when it reads none there
    /**
     * @param {string[]} lines
     * @param {number} at
     * @returns {ReportEvent | undefined}
     */
    event(lines, at) {
        return plainday.TimeReport.parseNote(lines.join("\n"), "").events.find((e) => e.line === at + 1);
    }

    // Whether line `at`, a time entry's, a task's or an event's, has a 🆓 that counts: an entry's starts its note, a
    // line's is a word of its own (TimeReport.freeLine), and an event's (`event`) may be on its end time instead,
    // unless it has entries of its own, which are its time then. `visible` is the note's lines as TimeReport.scan
    // shows them.
    /**
     * @param {string[]} visible
     * @param {number} at
     * @param {ReportEvent | undefined} event
     * @returns {boolean}
     */
    isFree(visible, at, event) {
        const { entry } = plainday.TimeReport.classify(visible[at]);
        if (entry) return /^🆓/u.test(entry[3] ?? "");
        return plainday.TimeReport.freeLine(visible[at]).free || !!event && event.endFree && !event.ranges;
    }

    // The times the report reads in the note: its entries', and its events' with whether each is ℹ️, not busy
    /** @param {string[]} lines @returns {string} */
    times(lines) {
        const { entries, events } = plainday.TimeReport.parseNote(lines.join("\n"), "");
        return JSON.stringify([entries.map((e) => [e.line, e.start, e.end]), events.map((e) => [e.line, e.start, e.endText, e.ranges, e.free])]);
    }

    // The end time of the event on line `at`, when its note starts with 🆓 (its `endFree`): the first end-time line
    // right under it, since one without a note would be the event's instead. As a list, empty if it isn't found.
    /**
     * @param {string[]} visible
     * @param {number} at
     * @returns {number[]}
     */
    freeEnd(visible, at) {
        const report = plainday.TimeReport, { BULLET, END_LINE } = report.constructor, width = report.indentWidth(visible[at]);
        for (let j = at + 1, least = Infinity; j < visible.length; j++) {
            if (!visible[j].trim()) continue;
            const w = report.indentWidth(visible[j]);
            if (w <= width) break;
            // Deeper than a line before it: under that one, not right under the event
            if (w > least) continue;
            least = w;
            if (/^🆓/u.test(visible[j].match(BULLET)?.[3].trim().match(END_LINE)?.[2] ?? "")) return [j];
        }
        return [];
    }

    // A time entry's line (`kind` "entry", or "open" while it runs), or an event's end time ("end"), with a 🆓 right
    // after its colon or without one; null when its times aren't where they show, with a comment among them. Any
    // other 🆓 in its note goes either way. With no note, the 🆓 gets a space after it, to type one, and the colon
    // goes with the 🆓.
    /**
     * @param {string} raw
     * @param {string} kind
     * @param {boolean} free
     * @returns {string | null}
     */
    timed(raw, kind, free) {
        const { TIME } = plainday.TimeReport.constructor;
        const times = kind === "end" ? TIME : String.raw`${TIME}\s*[-–—]${kind === "entry" ? String.raw`\s*${TIME}` : ""}`;
        const m = raw.match(new RegExp(String.raw`^(\s*(?:[-*+]|\d+[.)])\s+${times})(\s*:)?(.*)$`, "i"));
        if (!m) return null;
        // A running entry keeps one space after its dash
        const head = kind === "open" ? `${m[1]} ` : m[1], colon = (kind === "open" ? m[2]?.trim() : m[2]) ?? "";
        const note = ToggleNonBillable.without(m[3].trimStart());
        const words = note.replace(ToggleNonBillable.COMMENT, "").trim();
        // Words with no colon before them: it's after a comment
        if (words && !colon) return null;
        if (free) return `${head}${colon || ":"} 🆓 ${note}`;
        if (words || (kind === "end" && note)) return `${head}${colon} ${note}`;
        return note ? `${head.trimEnd()} ${note}` : head;
    }

    // A task or event line with a 🆓 after its text and an event's ℹ️, before its links, its ID last
    // (CheckOff.withFree), or without any
    /**
     * @param {string} raw
     * @param {boolean} free
     * @returns {string}
     */
    marked(raw, free) {
        const line = ToggleNonBillable.without(raw);
        return free ? plainday.CheckOff.constructor.withFree(line, true).replace(/🆓 (ℹ\uFE0F?)(?=\s|$)/u, "$1 🆓") : line;
    }

    // `text` without its 🆓s, whether they count or not, the spaces around each closed up. One in a link, a comment
    // or code stays.
    /** @param {string} text @returns {string} */
    static without(text) {
        /** @type {(m: string, bracketed: string | undefined, before: string | undefined, after: string | undefined, at: number, whole: string) => string} */
        const closed = (m, bracketed, before, after, at, whole) => {
            if (bracketed !== undefined) return "";
            if (before === undefined) return m;
            const left = whole[at - 1], right = whole[at + m.length];
            if (before && after) return " ";
            if (before) return right === undefined || /[.,;:!?)\]]/.test(right) ? "" : " ";
            return after && left !== undefined && !/[\s([]/.test(left) ? " " : "";
        };
        return text.replace(ToggleNonBillable.MARK, closed);
    }

    // The smallest change that makes `from` into `to`: what's between their common start and end, never from inside
    // an emoji
    /**
     * @param {string} was
     * @param {string} now
     * @returns {{ from: number, to: number, text: string }}
     */
    change(was, now) {
        const most = Math.min(was.length, now.length);
        let s = 0, e = 0;
        while (s < most && was[s] === now[s]) s++;
        if (s > 0 && /[\uD800-\uDBFF]/.test(was[s - 1])) s--;
        while (e < most - s && was[was.length - 1 - e] === now[now.length - 1 - e]) e++;
        if (e > 0 && /[\uDC00-\uDFFF]/.test(was[was.length - e])) e--;
        return { from: s, to: was.length - e, text: now.slice(s, now.length - e) };
    }
}
