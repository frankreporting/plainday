import { editorInfoField, editorLivePreviewField, Keymap, moment, Platform } from "obsidian";
import { Decoration, EditorView, keymap, ViewPlugin } from "@codemirror/view";
import { EditorSelection, EditorState, Prec, StateEffect, Transaction } from "@codemirror/state";
import { foldedRanges, syntaxTree } from "@codemirror/language";
import { app, plainday } from "../host.js";

/** @import { EventRef, Events, MarkdownFileInfo, TFile, View, WorkspaceLeaf } from "obsidian" */
/** @import { DecorationSet, ViewUpdate } from "@codemirror/view" */
/** @import { Extension, Range, StateEffectType, Text } from "@codemirror/state" */
/** @import { CmEditor, MomentFn } from "../host.js" */
/** @import { NameReader } from "../shared/taskIds.js" */
/**
 * A stretch of a line, as offsets into it: a task's ID from the space before it (blockId), or a line
 * an edit touched, as offsets into the note.
 * @typedef {{ from: number, to: number }} Span
 *
 * A system link's kind, by its alias's symbol (KINDS).
 * @typedef {"due" | "forward" | "note" | "from" | "project" | "area"} LinkKind
 *
 * One system link in the run that ends a line (trail): where it is, its kind, the note it names, and its alias.
 * @typedef {{ from: number, to: number, kind: LinkKind, target: string, alias: string }} TrailLink
 *
 * The run of system links that ends a task or event line (trail).
 * @typedef {{ bodyFrom: number, textEnd: number, runFrom: number, runTo: number, links: TrailLink[] }} Trail
 *
 * One change on a line, as offsets into it, with where it leaves the cursor in the text it puts in, and
 * where keepIdAtEnd puts that text instead.
 * @typedef {{ from: number, to: number, insert: string, cursor: number }} LineEdit
 * @typedef {{ changes: { from: number, insert: string }[], cursor: number }} Moved
 *
 * What the extension draws on the lines it's asked for (build): its two layers, and whether a run's
 * width is still a guess.
 * @typedef {{ outer: DecorationSet, inner: DecorationSet, unmeasured: boolean }} Drawn
 *
 * An event's handle knows what it was registered on, which Obsidian's types leave out.
 * @typedef {EventRef & { e: Events }} OwnRef
 *
 * What a run keeps on the window, so the next run reuses its slot and undoes the rest: the editor
 * extension's slot, the listeners, the measured widths by what the links show, the character size
 * they were measured at, and the two timers. And for the last words' widths (OBS-347): a canvas to
 * measure them on, the editor's font, and the widths by the word's text. And while Plainday's
 * stylesheet isn't in place (OBS-388): the timer to measure again, the editors it measures, and
 * when it gives up.
 * @typedef {{ slot: Extension[], refs: EventRef[], widths: Map<string, number>, size: string | null, timer: number | null, midnight: number | null, ctx: CanvasRenderingContext2D | null, font: string | null, words: Map<string, number>, retry: number | null, waiting: Set<EditorView>, until: number | null }} Handles
 * @typedef {Window & { pmTrailingLinks?: Handles }} HandleWindow
 */
export default class TrailingLinks {
    // Startup script (OBS-84): draws the links that end a task or event line small, at the right
    // of the line's last row, the way Things shows a deadline. Display only, except that it keeps a
    // task's ID at the end of its line (below): notes never change otherwise.
    //   - Only Obsidian PM's links move: a 🚩 due date, forward date, 📝 or ↗ note, ⭕
    //     project or 🗃️ area link at the end of the line, before a task's ID (OBS-181). People, links
    //     in the text and old wrapped event titles stay put.
    //   - On screen: the project or area, drawn as its shortest name (faint, no pill), the due date (faint,
    //     red once it's passed), the forward date (OBS-185, faint), then the note (📝 or ↗). Plainday writes
    //     the links in that order too (OBS-382); the stylesheet keeps a line typed in another order looking the same.
    //   - A task's ID (^ and six letters or digits, ending the line) is hidden until the cursor
    //     reaches the end of the line: a second End shows it. Shown on a line with links, it's drawn
    //     last, after them at the right edge, where the caret then is; ← moves back into the links.
    //   - Typing at the ID's edge never moves it off the end: text typed just after the ID goes in at
    //     the end of the text, ahead of the links (spec default 11). Enter is Obsidian's own, from the
    //     end of the line when the cursor is at the end of the text: End, then Enter, starts a new
    //     task below, and the links and the ID stay on their line (OBS-221).
    //   - Only the text's last word wraps with the links; the other rows keep their full width. When the
    //     word and the links are wider than the line, the word stays with the text and the links take a
    //     row of their own (OBS-347).
    //   - Live Preview only. While a link shows its brackets, the line reads as its markdown.
    //   - In Live Preview, End and Cmd-→ stop at the end of the text, and a second press goes to the
    //     end of the line, after the note link and the ID (OBS-221). By default they'd stop at the far
    //     right of the row, inside the moved links.
    //   - A click on one of them opens that link, and a hover asks Page Preview for that link's note
    //     (OBS-377). Obsidian finds a clicked or hovered link from where the pointer is in the text,
    //     which the moved, reordered links throw off.
    //   - On a phone or tablet, a faint ⋮ in the page's right margin, level with the first row of every
    //     task and event line, opens that line's Task menu (OBS-358, Brian, 12/2): a tap puts the cursor
    //     at the end of the line's text and opens the menu, without bringing up the keyboard first. Only
    //     in notes in Plainday's folders, where the menu's actions work, and not on a line Obsidian shows
    //     as code or a comment. The desktop has none: ⌘Y opens the menu there. Drawn by the CSS, so the
    //     line's text keeps its width and the caret can't reach it.
    // It only draws the lines on screen, and while you type only the edited line and the lines
    // nested under it; a cursor move redraws only the lines it left and reached that have an ID.
    //
    // It needs Obsidian's own CodeMirror, which it imports; the build leaves it out of main.js, as
    // Obsidian gives it to every plugin.
    // Gaps and padding around the links, in px, for a first guess at their width until it's measured
    static PILL_PX = 14;
    static CHAR_PX = 7.5;
    static GAP_PX = 8;
    // The margin before each pill (the CSS's margin-inline-start)
    static PILL_MARGIN_PX = 4;
    // Added to the last word's measured width for each link in it (OBS-347): its padding, as a theme or
    // snippet may draw it as a pill
    static LINK_PAD_PX = 8;
    // Edits bigger than this many lines redraw every line on screen
    static MAX_PIECEMEAL = 40;
    static REDRAW_MS = 250;
    // Links are measured only once Plainday's stylesheet is in place (OBS-388). Obsidian adds it a
    // moment after Plainday loads, and without it a ⭕ link shows only the ⭕. Until then they're
    // measured again this often, for this long at most; after that the guess stays.
    static RETRY_MS = 100;
    static RETRY_FOR_MS = 5000;
    // The Task menu's button (OBS-358): as wide as the page's right margin, within these
    static MENU_MIN_PX = 20;
    static MENU_MAX_PX = 32;
    // A touch that moves further than this is a scroll, not a tap
    static TAP_SLOP_PX = 10;

    // The layout is in styles.css, keyed to the classes the extension puts on a line:
    //   .pm-trail-line  the line, with --pm-run-w (the links' width) and --pm-word-w (the last word's,
    //                   OBS-347); .pm-trail-folded while it's folded,
    //                   and .pm-trail-open while a link in the run shows its brackets (OBS-341)
    //   .pm-trail-glue  the text's last word, which keeps that much room after it
    //   .pm-trail-run   around the links
    //   .pm-trail       around each link, with .pm-trail-due / -forward / -note / -project / -area,
    //                   and .pm-trail-overdue on a due date that's passed; and around a shown task ID,
    //                   with .pm-trail-id
    //   .pm-project-name  a ⭕/🗃️ link's alias, with data-pm-name, drawn as that name
    //   .pm-menu-line   a line with the Task menu's button (OBS-358), drawn as its ::after; the editor's
    //                   scroller has --pm-menu-w (the button's width) and --pm-menu-pad (the room a line
    //                   gives up for it when the page's margin is narrower than MENU_MIN_PX)

    // A task or event line: a list item with a checkbox
    static TASK_LINE = /^\s*[-*+] \[.\] /;
    // What reads the mark for a line's own note, made from the one in Plainday's settings (`marks.note`,
    // OBS-412) and made again only when that changes; without Plainday's settings it's a new vault's, 📝. A
    // phone may add or drop the U+FE0F. The classes that read it each have a copy (noteLink.test.mjs).
    /** @type {{ mark: string, LINK: RegExp, NOTE: RegExp } | null} */
    static made = null;
    static marked() {
        const mark = plainday?.Settings?.get?.()?.marks?.note ?? "📝";
        if (TrailingLinks.made?.mark === mark) return TrailingLinks.made;
        const note = [...mark.replace(/\uFE0F/g, "")].map((c) => `\\u{${c.codePointAt(0).toString(16)}}\\uFE0F?`).join("");
        TrailingLinks.made = {
            mark,
            LINK: new RegExp(String.raw`\[\[([^\]|]+)\|\s*(🚩️?\s*\d{1,2}[./-]\d{1,2}\.?|➡️?\s*[^\]]+?|${note}|↗️?|⭕️?|🗃️?|(\d{1,2}[./-]\d{1,2}\.?|Wk of \d{1,2}[./-]\d{1,2}\.?|[^\s\]|]+ \d{4}|\d{4}))\s*\]\]$`, "u"),
            NOTE: new RegExp(String.raw`^${note}$`, "u"),
        };
        return TrailingLinks.made;
    }
    // One system link at the end of the text given: [[target|alias]], the alias one of the symbols
    // (DueDate's 🚩 M/D, a line's own note's 📝, the ↗ to the note Schedule sent it from, a project's ⭕,
    // an area's 🗃️; OBS-208); or Schedule's
    // forward date, a periodic note's line with a date for its label (TaskIds.FORWARD), drawn as that
    // date (one written with a ➡️ before its date too). A phone may add or drop the U+FE0F on an emoji.
    // A date label (group 3) counts only on a link to a periodic note's line, which lastLink checks:
    // read the links with it.
    static get LINK() { return TrailingLinks.marked().LINK; }
    // A link's text when it's a periodic note's line: a name or path, then `#^` and an ID,
    // `2026-09-17#^p7d2qe`; periodicLine reads the name
    static PERIODIC_LINE = /^([^#]+)#\^[A-Za-z0-9-]+$/;
    // A link's kind by its alias's symbol, but a note's, whose mark is the settings' (marked); one with none is a forward date (LINK's last alternative)
    /** @type {Record<string, LinkKind>} */
    static KINDS = { "🚩": "due", "➡": "forward", "↗": "from", "⭕": "project", "🗃": "area" };
    // A task's ID ending its line (OBS-181), with the space before it
    static BLOCK_ID = /\s\^[A-Za-z0-9-]+\s*$/;
    // An ID of six letters or digits, the shape Obsidian's and the task IDs have, or an event line's
    // (`e-` and six, OBS-275): the one that's hidden and kept at the end of its line, so a typed "^3"
    // stays plain text
    static HIDDEN_ID = /\s\^(?:[A-Za-z0-9]{6}|e-[a-z0-9]{6})\s*$/;

    // ---------------------------------------------------------------- the text rules (no app)

    // Where a line's ID is: { from (the space before it), to }, or null. `strict`: only the ID that's
    // hidden (HIDDEN_ID)
    /**
     * @param {string} text
     * @param {{ strict?: boolean }} [options]
     * @returns {Span | null}
     */
    static blockId(text, { strict = false } = {}) {
        const m = text.match(strict ? TrailingLinks.HIDDEN_ID : TrailingLinks.BLOCK_ID);
        return m ? { from: m.index, to: m.index + m[0].trimEnd().length } : null;
    }

    // Where a task or event line's text ends, ahead of the links and the hidden ID that end it, or null
    // when nothing does. A task with no text yet ends right after its checkbox, where the cursor rests.
    // `read` reads a forward date's name, here and in each rule below that takes it (periodicLine).
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @returns {number | null}
     */
    static textEnd(text, read) {
        const head = text.match(TrailingLinks.TASK_LINE);
        if (!head) return null;
        const end = TrailingLinks.trail(text, read)?.textEnd ?? TrailingLinks.blockId(text, { strict: true })?.from;
        return end === undefined ? null : Math.max(end, head[0].length);
    }

    // Where End and Cmd-→ go from `ch` on a line with a textEnd: the end of the text, then, from there or
    // past it, the end of the line. Null on any other line, and on an upper row of one that wraps, which
    // ends at `rowEnd`, ahead of the text's end.
    /**
     * @param {string} text
     * @param {number} ch
     * @param {number} [rowEnd]
     * @param {NameReader} [read]
     * @returns {number | null}
     */
    static endStop(text, ch, rowEnd = text.length, read) {
        const end = TrailingLinks.textEnd(text, read);
        if (end === null || Math.max(ch, rowEnd) < end) return null;
        return ch < end ? end : text.length;
    }

    // The system link that ends `text` (LINK's match), or null. A date label counts only on a link to a
    // periodic note's line (periodicLine). Older iPhones can't run that check in the pattern (a
    // lookbehind, OBS-199), and a pattern can't read a name by the vault's formats (OBS-297), so it's made
    // here. When it fails, no link ends the text: one starting later would need a `|` after this one's,
    // and a date label has none. TimeReport.trailLink is the same.
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @returns {RegExpMatchArray | null}
     */
    static lastLink(text, read) {
        const m = text.match(TrailingLinks.LINK);
        return m && (m[3] === undefined || TrailingLinks.periodicLine(m[1], read)) ? m : null;
    }

    // Whether `target`, a link's text before its `|`, is a periodic note's line: after the last `[[` (the
    // link's own, one inside its text, or one made of the link's second `[` and a `[` after it, as the
    // lookbehind read it, OBS-199), a name or path that reads as a day's, week's, month's or year's note
    // (`read`, PeriodicNotes.reader; Plainday's when it's not given), then `#^` and an ID
    /**
     * @param {string} target
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    static periodicLine(target, read) {
        const text = `[[${target}`;
        const m = text.slice(text.lastIndexOf("[[") + 2).match(TrailingLinks.PERIODIC_LINE);
        return !!m && !!TrailingLinks.reader(read)(m[1]);
    }

    // `read`, or Plainday's reader of periodic note names (PeriodicNotes.reader). Code that runs without
    // Plainday hands its own in; with neither, it throws rather than read a name wrong.
    /**
     * @param {NameReader} [read]
     * @returns {NameReader}
     */
    static reader(read) {
        if (read) return read;
        const own = plainday?.PeriodicNotes?.reader?.();
        if (!own) throw new Error("TrailingLinks: no reader of periodic note names, and Plainday's isn't loaded");
        return own;
    }

    // The run of system links that ends a task or event line, before a task's ID: { bodyFrom
    // (where the text starts, after the checkbox), textEnd (where it ends, before the space ahead
    // of the run), runFrom, runTo, links: [{ from, to, kind, target, alias }] in line order }. Null
    // when the line doesn't end in one. Trailing spaces and the ID aren't part of the run.
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @returns {Trail | null}
     */
    static trail(text, read) {
        const head = text.match(TrailingLinks.TASK_LINE);
        if (!head) return null;
        /** @type {TrailLink[]} */
        const links = [];
        let end = TrailingLinks.blockId(text)?.from ?? text.length;
        end = text.slice(0, end).trimEnd().length;
        for (;;) {
            const m = TrailingLinks.lastLink(text.slice(0, end), read);
            if (!m) break;
            const from = end - m[0].length;
            const kind = TrailingLinks.marked().NOTE.test(m[2]) ? "note" : TrailingLinks.KINDS[String.fromCodePoint(m[2].codePointAt(0))] ?? "forward";
            links.unshift({ from, to: end, kind, target: m[1].trim(), alias: m[2] });
            end = text.slice(0, from).trimEnd().length;
        }
        if (!links.length) return null;
        return { bodyFrom: head[0].length, textEnd: end, runFrom: links[0].from, runTo: links[links.length - 1].to, links };
    }

    // Where the text's last word starts (a link ending the text is one word), or -1 when there's
    // no text between `bodyFrom` and `end`. That word wraps with the run.
    // Whether a fold starts at `pos`, a line's end: CodeMirror folds a list item from the end of its
    // line, where Obsidian then draws its "…" (OBS-203: the line's class says so, for styles.css, which
    // would otherwise need :has to see the "…"). `folds` is CodeMirror's foldedRanges.
    /** @param {{ between(from: number, to: number, f: (from: number, to: number) => void | false): void }} folds @param {number} pos @returns {boolean} */
    static folded(folds, pos) {
        let found = false;
        folds.between(pos, pos, (from) => {
            if (from !== pos) return;
            found = true;
            return false;
        });
        return found;
    }

    // The last word as Live Preview shows it (OBS-347): a link as its alias or its note's name, without
    // the marks around bold, italic, struck, highlighted or code text. How many links it holds, and
    // whether it had bold or italic marks, which make it wider than the plain text.
    /**
     * @param {string} raw
     * @returns {{ text: string, links: number, styled: boolean }}
     */
    static shownWord(raw) {
        let links = 0;
        const text = raw.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (/** @type {string} */ _, /** @type {string} */ target, /** @type {string | undefined} */ alias) => {
            links++;
            return alias ?? (target.split("/").pop() ?? "").replace(/#\^?/, " > ");
        });
        const styled = /\*|_/.test(text);
        return { text: text.replace(/\*\*|__|~~|==|[*_`]/g, ""), links, styled };
    }

    // The width CSS reads for the last word (--pm-word-w), from what a canvas measures of its shown
    // text in the editor's font: rounded up, with room for a link's padding, and more for bold or italic
    // text, which the canvas measures in the plain font
    /**
     * @param {string} raw
     * @param {(text: string) => number} measure
     * @returns {number}
     */
    static wordWidth(raw, measure) {
        const { text, links, styled } = TrailingLinks.shownWord(raw);
        return Math.ceil(measure(text) * (styled ? 1.1 : 1) + links * TrailingLinks.LINK_PAD_PX);
    }

    /**
     * @param {string} text
     * @param {number} bodyFrom
     * @param {number} end
     * @returns {number}
     */
    static lastWordStart(text, bodyFrom, end) {
        if (end <= bodyFrom) return -1;
        const before = text.slice(0, end);
        let at = before.search(/\S+$/);
        for (const m of before.matchAll(/\[\[[^\]]*\]\]/g)) {
            if (at > m.index && at < m.index + m[0].length) at = m.index;
        }
        return Math.max(at, bodyFrom);
    }

    // The name a project or area link is shown with: the shortest of the note's name and its
    // aliases, leaving out the ⭕.Area.Project style ones. The name wins a tie.
    /**
     * @param {string} basename
     * @param {unknown} aliases
     * @returns {string}
     */
    static shortestName(basename, aliases) {
        const plain = /** @type {unknown[]} */ ([]).concat(aliases ?? [])
            .filter((a) => a !== null && a !== undefined)
            .map(String)
            .filter((a) => a && !/^(?:⭕|🗃)/u.test(a));
        return plain.reduce((best, a) => (a.length < best.length ? a : best), basename);
    }

    // Whether a due link's target, read as a day's note (`read`, as periodicLine), is before `today`
    // (YYYY-MM-DD). A 🚩 on a link to any other note never is.
    /**
     * @param {string} target
     * @param {string} today
     * @param {NameReader} [read]
     * @returns {boolean}
     */
    static overdue(target, today, read) {
        const period = TrailingLinks.reader(read)(target);
        return period?.unit === "day" && period.date < today;
    }

    // The lines where Obsidian shows a link's brackets inside the run, so the link is open for editing, by
    // where each line starts. Obsidian decides when it shows them, so they're read from what it drew rather
    // than worked out (OBS-341): the line's class says so, for styles.css, which would otherwise need :has.
    /** @param {EditorView} v @returns {Set<number>} */
    static openLines(v) {
        const out = /** @type {Set<number>} */ (new Set());
        for (const el of /** @type {Element[]} */ ([...v.contentDOM.querySelectorAll(".pm-trail-run :is(.cm-formatting-link, .cm-link-alias-pipe)")])) {
            out.add(v.state.doc.lineAt(v.posAtDOM(el)).from);
        }
        return out;
    }

    // The lines in one list of line starts and not the other, each once, in order: the lines a new reading
    // of the open links redraws (openLines)
    /** @param {Iterable<number>} before @param {Iterable<number>} after @returns {number[]} */
    static flipped(before, after) {
        const a = new Set(before), b = new Set(after);
        return [...a].filter((p) => !b.has(p)).concat([...b].filter((p) => !a.has(p))).sort((x, y) => x - y);
    }

    // A line's indent, a tab counting as four spaces (as TimeReport counts it)
    /**
     * @param {string} text
     * @returns {number}
     */
    static indent(text) {
        let w = 0;
        for (const ch of text.match(/^\s*/)[0]) w += ch === "\t" ? 4 : 1;
        return w;
    }

    // The last of the `count` lines that's nested under line `n` (n itself when none is)
    /**
     * @param {(n: number) => string} lineAt
     * @param {number} count
     * @param {number} n
     * @returns {number}
     */
    static subtreeEnd(lineAt, count, n) {
        const base = TrailingLinks.indent(lineAt(n));
        let last = n;
        for (let i = n + 1; i <= count; i++) {
            const text = lineAt(i);
            if (!text.trim()) continue;
            if (TrailingLinks.indent(text) <= base) break;
            last = i;
        }
        return last;
    }

    // Where an edit on a task line goes instead, so its hidden ID stays at the end of the line (spec
    // default 11), or null to leave the edit as it is. `edit` is the one change on line `text`, in
    // offsets into it: { from, to, insert, cursor (where the edit leaves the cursor, an offset into
    // insert) }. The answer: { changes: [{ from, insert }] in offsets into the line, cursor (an
    // offset from the line's start, after the changes) }.
    //   - Text put in after the ID (typed once End or a click right of the line shows it): what comes
    //     before any break goes in at the end of the line's text, ahead of its links, since text between
    //     them and the ID breaks their run; on a line with no links, just before the ID.
    //   - On a task with no text yet (`- [ ] ^id`, the checkbox's space and the ID's are one), text typed
    //     on either side of that space or after the ID gets a space of its own after the checkbox.
    // Enter, and any other text with a line break put in before the ID, is left as it is: Enter is
    // Obsidian's own (fix round 1). The start the old and new text share is left out (an edit may
    // replace the character before the cursor with itself), and an edit that takes text off is left
    // alone.
    /**
     * @param {string} text
     * @param {LineEdit} edit
     * @param {NameReader} [read]
     * @returns {Moved | null}
     */
    static keepIdAtEnd(text, edit, read) {
        if (!TrailingLinks.TASK_LINE.test(text)) return null;
        const id = TrailingLinks.blockId(text, { strict: true });
        if (!id) return null;
        const old = text.slice(edit.from, edit.to);
        let same = 0;
        while (same < old.length && same < edit.insert.length && old[same] === edit.insert[same]) same++;
        const from = edit.from + same, taken = old.slice(same), insert = edit.insert.slice(same);
        if (/\S/.test(taken)) return null;
        const br = insert.indexOf("\n");
        const before = br < 0 ? insert : insert.slice(0, br), after = br < 0 ? "" : insert.slice(br);
        // Whether `before`, put in at `n`, would follow the checkbox straight away: a task with no text yet
        // shares the checkbox's space with what's after it, so the text gets a space of its own there and
        // the box stays a box
        const boxOnly = (/** @type {number} */ n) => /^\s*[-*+]\s+\[.\]$/.test(text.slice(0, n)) && /^\S/.test(before);
        // Where `before` goes; `after` goes at the end of the line
        /** @type {number} */
        let at;
        if (before && !taken && from >= id.to) at = TrailingLinks.trail(text, read)?.textEnd ?? id.from;
        else if (boxOnly(id.from) && !taken && !after && (from === id.from || from === id.from + 1)) at = id.from;
        else return null;
        const pad = boxOnly(at) ? " " : "";
        const cursor = Math.max(0, Math.min(insert.length, edit.cursor - same));
        return {
            changes: [{ from: at, insert: pad + before }, { from: text.length, insert: after }].filter((c) => c.insert),
            cursor: cursor <= before.length ? at + pad.length + cursor : text.length + pad.length + cursor,
        };
    }

    // ---------------------------------------------------------------- the pointer on a moved link

    // A link in the run that shows its brackets: the line reads as its markdown then (OBS-341)
    static OPEN_LINK = ".pm-trail-run :is(.cm-formatting-link, .cm-link-alias-pipe)";

    // ---------------------------------------------------------------- measuring the links

    // The widths of an editor's runs not measured yet (`known` holds the rest), by what their links
    // show, and whether they were left because Plainday's stylesheet isn't in place yet (OBS-388).
    // Only that stylesheet sets --pm-need on a line; without it a ⭕ link shows only the ⭕, and a
    // width read then would stay too narrow. Not a line whose link shows its brackets: its markdown is
    // wider than the pills.
    /**
     * @param {HTMLElement} contentDOM
     * @param {Map<string, number>} known
     * @returns {{ found: [string, number][], unstyled: boolean }}
     */
    static widthsOf(contentDOM, known) {
        const runs = /** @type {HTMLElement[]} */ ([...contentDOM.querySelectorAll(".pm-trail-run[data-pm-sig]")])
            .filter((run) => !known.has(/** @type {string} */ (run.dataset.pmSig)))
            .filter((run) => !run.closest(".pm-trail-line")?.querySelector(TrailingLinks.OPEN_LINK));
        if (!runs.length) return { found: [], unstyled: false };
        // One stylesheet for the whole window, so one line tells
        const line = runs[0].closest(".pm-trail-line");
        const styled = line?.ownerDocument.defaultView?.getComputedStyle(line).getPropertyValue("--pm-need").trim();
        if (!styled) return { found: [], unstyled: true };
        /** @type {[string, number][]} */
        const found = [];
        for (const run of runs) {
            // Only the pills: the space between two links is an element too, and it lays out at the
            // far left
            const pills = /** @type {Element[]} */ ([...run.children]).filter((k) => k.classList.contains("pm-trail"))
                .map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0);
            if (!pills.length) continue;
            const width = Math.max(...pills.map((r) => r.right)) - Math.min(...pills.map((r) => r.left)) + TrailingLinks.PILL_MARGIN_PX;
            found.push([/** @type {string} */ (run.dataset.pmSig), Math.ceil(width)]);
        }
        return { found, unstyled: false };
    }

    // The moved link a pointer event is on, with the pill drawn for it, or null: off the links, on a
    // shown ID, and on a line where a link in the run shows its brackets, which Obsidian handles as
    // any link in the text
    /**
     * @param {EventTarget | null} target
     * @param {EditorView} v
     * @param {NameReader} [read]
     * @returns {{ pill: Element, link: TrailLink } | null}
     */
    static pillAt(target, v, read) {
        const pill = /** @type {Element | null} */ (target)?.closest?.(".pm-trail");
        const lineEl = pill?.closest(".pm-trail-line");
        if (!pill || !lineEl || lineEl.querySelector(TrailingLinks.OPEN_LINK)) return null;
        const pos = v.posAtDOM(pill);
        const line = v.state.doc.lineAt(pos);
        const link = TrailingLinks.trail(line.text, read)?.links.find((l) => pos >= line.from + l.from && pos < line.from + l.to);
        return link ? { pill, link } : null;
    }

    // A mouseover on a moved link (OBS-377): asks Page Preview for that link's note, as Obsidian does for
    // a link in the text, with the pill as the element the preview belongs to. Obsidian's own handler,
    // on the element around the editor, would pick the link from the text under the pointer, so the
    // event stops here. Page Preview's own setting decides whether ⌘ is needed. Moving within a pill asks
    // nothing more, as Obsidian asks only when the pointer comes in from outside the link.
    /**
     * @param {MouseEvent} e
     * @param {EditorView} v
     * @param {NameReader} [read]
     */
    static hover(e, v, read) {
        const owner = v.state.field(editorInfoField, false);
        const hit = owner ? TrailingLinks.pillAt(e.target, v, read) : null;
        if (!owner || !hit) return;
        e.stopPropagation();
        if (hit.pill.contains(/** @type {Node | null} */ (e.relatedTarget))) return;
        app.workspace.trigger("hover-link", {
            event: e, source: "editor", hoverParent: owner, targetEl: hit.pill,
            linktext: hit.link.target, sourcePath: owner.file?.path ?? "",
        });
    }

    // ---------------------------------------------------------------- the Task menu's button (OBS-358)

    // Whether the lines of an editor get the button: on a phone or tablet (`mobile`), in Live Preview
    // (`live`), in a note in Plainday's folders (`owner`, the editor's note), where the menu's actions work
    /**
     * @param {MarkdownFileInfo | null | undefined} owner
     * @param {boolean} live
     * @param {boolean} mobile
     * @returns {boolean}
     */
    static menusFor(owner, live, mobile) {
        return mobile && live && !!owner?.file && !!plainday.TaskIds?.inSystem(owner.file);
    }

    // Whether line `text` gets the button, in an editor whose lines get them: a task or event line (a
    // checkbox), done ones too, but not one Obsidian shows as code or a comment (`hidden`, hiddenAt)
    /**
     * @param {string} text
     * @param {boolean} [hidden]
     * @returns {boolean}
     */
    static menuLine(text, hidden = false) {
        return !hidden && TrailingLinks.TASK_LINE.test(text);
    }

    // Whether Obsidian's syntax tree has the text at `pos` in a code block or a comment, where it's no
    // task line (as the Task menu has no actions there, OBS-356)
    /**
     * @param {{ resolveInner(pos: number, side?: -1 | 0 | 1): { name: string, parent: unknown } }} tree
     * @param {number} pos
     * @returns {boolean}
     */
    static hiddenAt(tree, pos) {
        for (let n = /** @type {{ name: string, parent: unknown } | null} */ (tree.resolveInner(pos, 1)); n; n = /** @type {{ name: string, parent: unknown } | null} */ (n.parent)) {
            if (/codeblock|comment/i.test(n.name)) return true;
        }
        return false;
    }

    // The button's width and the room a line gives up for it, from `gap`, the page's right margin past
    // the lines: the margin, up to MENU_MAX_PX, and when it's narrower than MENU_MIN_PX, that width with
    // the rest taken from the line
    /**
     * @param {number} gap
     * @returns {{ w: number, pad: number }}
     */
    static menuRoom(gap) {
        const T = TrailingLinks;
        const g = Math.max(0, Math.floor(gap));
        return g >= T.MENU_MIN_PX ? { w: Math.min(g, T.MENU_MAX_PX), pad: 0 } : { w: T.MENU_MIN_PX, pad: T.MENU_MIN_PX - g };
    }

    // The page's right margin past the lines, in px: from the lines' right edge to the scroller's, inside
    // its scrollbar
    /** @param {EditorView} v @returns {number} */
    static gapOf(v) {
        const s = v.scrollDOM, c = v.contentDOM;
        const cs = c.ownerDocument.defaultView?.getComputedStyle(c);
        const right = c.getBoundingClientRect().right - (parseFloat(cs?.paddingRight ?? "") || 0) - (parseFloat(cs?.borderRightWidth ?? "") || 0);
        return s.getBoundingClientRect().left + s.clientLeft + s.clientWidth - right;
    }

    // Whether a point is on the button of a line whose box is `rect`: past the line's text (`pad`, the room
    // the line gives up for it), on the line's first row (`h`, the row and the line's top padding)
    /**
     * @param {{ top: number, right: number }} rect
     * @param {number} pad
     * @param {number} h
     * @param {number} x
     * @param {number} y
     * @returns {boolean}
     */
    static onButton(rect, pad, h, x, y) {
        return x >= rect.right - pad && y >= rect.top && y < rect.top + h;
    }

    // The line whose button a press at (x, y) on `target` is on, or null. The button is the line's ::after,
    // so a press on it has the line for its target.
    /**
     * @param {EventTarget | null} target
     * @param {number} x
     * @param {number} y
     * @returns {HTMLElement | null}
     */
    static buttonAt(target, x, y) {
        const line = /** @type {HTMLElement | null | undefined} */ (/** @type {Element | null} */ (target)?.closest?.(".pm-menu-line"));
        if (!line) return null;
        const rect = line.getBoundingClientRect();
        const cs = line.ownerDocument.defaultView?.getComputedStyle(line);
        const pad = parseFloat(cs?.paddingRight ?? "") || 0;
        const top = parseFloat(cs?.paddingTop ?? "") || 0;
        const lh = parseFloat(cs?.lineHeight ?? "") || rect.height;
        return TrailingLinks.onButton(rect, pad, top + lh, x, y) ? line : null;
    }

    // A handler for the editor's pointer, mouse and touch events, caught on the way down: a press on a
    // button runs `act` with its line, and nothing else sees it, so neither CodeMirror nor the phone
    // focuses the note, which would bring up the keyboard first. A touch is a tap only when it ends on the
    // button it started on without moving: one that moves scrolls the page as before. `at` finds the line
    // a press is on (buttonAt).
    /**
     * @param {(line: HTMLElement) => void} act
     * @param {(target: EventTarget | null, x: number, y: number) => HTMLElement | null} [at]
     * @returns {(e: Event) => void}
     */
    static buttonEvents(act, at = TrailingLinks.buttonAt) {
        const T = TrailingLinks;
        /** @type {{ line: HTMLElement, x: number, y: number } | null} */
        let touch = null;
        // When a tap last ran, so the click a phone may still send after it runs nothing
        let tapped = 0;
        return (e) => {
            const te = /** @type {TouchEvent} */ (e);
            const point = e.type.startsWith("touch") ? (te.changedTouches ?? te.touches)?.[0] : /** @type {MouseEvent} */ (e);
            if (!point) return;
            const line = at(e.target, point.clientX, point.clientY);
            if (e.type === "touchstart") {
                touch = line && te.touches.length === 1 ? { line, x: point.clientX, y: point.clientY } : null;
                return;
            }
            if (e.type === "touchcancel") { touch = null; return; }
            if (e.type === "touchend") {
                const start = touch;
                touch = null;
                if (!start || line !== start.line || Math.hypot(point.clientX - start.x, point.clientY - start.y) > T.TAP_SLOP_PX) return;
                e.preventDefault();
                e.stopPropagation();
                tapped = Date.now();
                act(line);
                return;
            }
            if (!line) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.type === "click" && Date.now() - tapped > 800) act(line);
        };
    }

    // A press on a line's button: the line's note becomes the active one, without focus, so the page
    // doesn't jump; the cursor goes to the end of the line's text, as a tap there puts it; then the Task
    // menu opens for the line, as ⌘Y opens it. `pos` is where the line starts.
    /**
     * @param {EditorView} v
     * @param {number} pos
     * @param {NameReader} [read]
     * @returns {Promise<void>}
     */
    static async press(v, pos, read) {
        const owner = /** @type {(MarkdownFileInfo & { leaf?: WorkspaceLeaf }) | undefined} */ (v.state.field(editorInfoField, false));
        if (!owner?.leaf) return;
        app.workspace.setActiveLeaf(owner.leaf, { focus: false });
        const line = v.state.doc.lineAt(pos);
        v.dispatch({ selection: { anchor: line.from + (TrailingLinks.textEnd(line.text, read) ?? line.length) }, userEvent: "select" });
        await plainday.TaskMenu.invoke();
    }

    // ---------------------------------------------------------------- the editor extension

    async invoke() {
        // The handles live on window, so a second run undoes the first: one set of listeners, however
        // often it runs
        this.deconstructor();
        const T = TrailingLinks;
        const ws = app.workspace;
        // A phone or tablet gets the Task menu's button (OBS-358)
        const mobile = Platform.isMobile;

        // One registered slot per load of Plainday; a rerun swaps what's in it
        const kept = /** @type {HandleWindow} */ (window).pmTrailingLinks;
        const slot = kept?.slot && ws.editorExtensions?.includes?.(kept.slot) ? kept.slot : null;
        /** @type {Handles} */
        const handles = { slot: slot ?? [], refs: [], widths: new Map(), size: null, timer: null, midnight: null, ctx: null, font: null, words: new Map(), retry: null, waiting: new Set(), until: null };
        /** @type {HandleWindow} */ (window).pmTrailingLinks = handles;
        if (!slot) plainday.plugin.registerEditorExtension(handles.slot);

        // Redraw every line on screen: a note moved or retagged, or the day changed
        const refresh = StateEffect.define();
        // The lines where a link in the run shows its brackets now (openLines), by where they start
        const opened = /** @type {StateEffectType<number[]>} */ (StateEffect.define());
        const redrawAll = () => ws.iterateAllLeaves((/** @type {WorkspaceLeaf & { view: View & { editor?: CmEditor } }} */ leaf) => leaf.view?.editor?.cm?.dispatch?.({ effects: refresh.of(null) }));

        const sourceOf = (/** @type {EditorView} */ v) => v.state.field(editorInfoField, false)?.file?.path ?? "";
        const noteFor = (/** @type {string} */ linktext, /** @type {string} */ sourcePath) => app.metadataCache.getFirstLinkpathDest(linktext.split(/[#^]/)[0], sourcePath);
        const nameOf = (/** @type {TFile | null} */ file, /** @type {string} */ fallback) => file
            ? T.shortestName(file.basename, app.metadataCache.getFileCache(file)?.frontmatter?.aliases)
            : fallback.split("/").pop();

        // The decorations for the lines in `ranges` (by default, the lines on screen); `open`, the lines
        // where a link shows its brackets, by where they start
        /** @type {(v: EditorView, open: Set<number>, ranges?: readonly Span[]) => Drawn} */
        const build = (v, open, ranges = v.visibleRanges) => {
            const none = { outer: Decoration.none, inner: Decoration.none, unmeasured: false };
            if (!v.state.field(editorLivePreviewField, false)) return none;
            const doc = v.state.doc;
            const sourcePath = sourceOf(v);
            const today = /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD");
            // The names of periodic notes read as the settings are now, once for the lines drawn
            const read = T.reader();
            const folds = foldedRanges(v.state);
            // The Task menu's button (OBS-358), and the syntax tree that says which lines are code or comments
            const menus = T.menusFor(v.state.field(editorInfoField, false), true, mobile);
            const tree = menus ? syntaxTree(v.state) : null;
            const outer = /** @type {Range<Decoration>[]} */ ([]), inner = /** @type {Range<Decoration>[]} */ ([]);
            let unmeasured = false;
            // The last words' widths (OBS-347), measured on a canvas in the editor's font, the first time
            // one is needed, and kept by the word's text
            let measureText = /** @type {((text: string) => number) | null} */ (null);
            const wordPx = (/** @type {string} */ raw) => {
                const known = handles.words.get(raw);
                if (known !== undefined) return known;
                if (!measureText) {
                    const doc = v.dom.ownerDocument;
                    handles.ctx ??= doc.createElement("canvas").getContext("2d");
                    if (handles.font === null) {
                        const cs = doc.defaultView?.getComputedStyle(v.contentDOM);
                        handles.font = cs ? `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` : "";
                    }
                    const ctx = handles.ctx;
                    if (ctx && handles.font) {
                        ctx.font = handles.font;
                        measureText = (text) => ctx.measureText(text).width;
                    } else measureText = () => 0;
                }
                const px = T.wordWidth(raw, measureText);
                if (handles.words.size > 2000) handles.words.clear();
                handles.words.set(raw, px);
                return px;
            };
            for (const { from, to } of ranges) {
                for (let pos = from; pos <= to;) {
                    const line = doc.lineAt(pos);
                    pos = line.to + 1;
                    // A task's ID (OBS-181) is hidden unless the cursor is at it: a second End shows it. The
                    // cursor at the end of the text (just before the space ahead of the ID) keeps it
                    // hidden, so typing there doesn't show it; one past that space, or at the line's
                    // end, shows it
                    const id = T.TASK_LINE.test(line.text) ? T.blockId(line.text, { strict: true }) : null;
                    let idShown = null;
                    if (id) {
                        const head = v.state.selection.main.head;
                        if (head <= line.from + id.from || head > line.to) inner.push(Decoration.replace({}).range(line.from + id.from, line.from + id.to));
                        else idShown = id;
                    }
                    const t = T.trail(line.text, read);
                    const menu = !!tree && T.menuLine(line.text) && !T.hiddenAt(tree, line.from + line.text.length - line.text.trimStart().length);
                    if (!t) {
                        if (menu) outer.push(Decoration.line({ class: "pm-menu-line" }).range(line.from));
                        continue;
                    }
                    // A shown ID (OBS-185) is drawn in the run, last, at the right edge after the links: where
                    // it is in the text, after the room the last word keeps, it lands on top of them
                    const idText = idShown ? line.text.slice(idShown.from + 1, idShown.to) : null;
                    const at = (/** @type {number} */ i) => line.from + i;
                    const shown = t.links.map((l) => {
                        if (l.kind !== "project" && l.kind !== "area") return { l, text: l.alias };
                        return { l, text: nameOf(noteFor(l.target, sourcePath), l.target), name: true };
                    });
                    // What the links show decides their width, so it keys the measured widths
                    const sig = shown.map((s) => `${s.l.kind}:${s.text}`).concat(idText ? [`id:${idText}`] : []).join("\n");
                    if (!handles.widths.has(sig)) unmeasured = true;
                    const guess = shown.reduce((w, s) => w + T.PILL_PX + T.CHAR_PX * s.text.length, 0) + (idText ? T.PILL_PX + T.CHAR_PX * idText.length : 0);
                    const width = Math.ceil((handles.widths.get(sig) ?? guess) + T.GAP_PX);

                    const cls = `pm-trail-line${T.folded(folds, line.to) ? " pm-trail-folded" : ""}${open.has(line.from) ? " pm-trail-open" : ""}${menu ? " pm-menu-line" : ""}`;
                    const word = T.lastWordStart(line.text, t.bodyFrom, t.textEnd);
                    // The last word's width too, for the CSS to tell whether it and the links can ever
                    // share a row (OBS-347)
                    const wordW = word >= 0 ? `; --pm-word-w: ${wordPx(line.text.slice(word, t.runFrom))}px` : "";
                    outer.push(Decoration.line({ class: cls, attributes: { style: `--pm-run-w: ${width}px${wordW}` } }).range(line.from));
                    if (word >= 0) {
                        // The space before the links too, so a struck-through line has no stray dash
                        outer.push(Decoration.mark({ class: "pm-trail-glue" }).range(at(word), at(t.runFrom)));
                    }
                    // inclusive: it sorts outside a link with the same range (a run of one)
                    outer.push(Decoration.mark({ inclusive: true, class: "pm-trail-run", attributes: { "data-pm-sig": sig } }).range(at(t.runFrom), at(idShown ? idShown.to : t.runTo)));
                    // Measured with the links (it has their .pm-trail), so the last word keeps room for it too
                    if (idShown) outer.push(Decoration.mark({ class: "pm-trail pm-trail-id" }).range(at(idShown.from + 1), at(idShown.to)));
                    for (const s of shown) {
                        const overdue = s.l.kind === "due" && T.overdue(s.l.target, today, read) ? " pm-trail-overdue" : "";
                        outer.push(Decoration.mark({ class: `pm-trail pm-trail-${s.l.kind}${overdue}` }).range(at(s.l.from), at(s.l.to)));
                        if (s.name) {
                            // The alias itself, inside Obsidian's link, drawn as the name: the link still works
                            const raw = line.text.slice(s.l.from, s.l.to);
                            inner.push(Decoration.mark({ class: "pm-project-name", attributes: { "data-pm-name": s.text } })
                                .range(at(s.l.from + raw.lastIndexOf("|") + 1), at(s.l.to - 2)));
                        }
                    }
                }
            }
            return { outer: Decoration.set(outer, true), inner: Decoration.set(inner, true), unmeasured };
        };

        // Measures links it hasn't seen yet (the same links are the same width anywhere), then redraws.
        // Before Plainday's stylesheet is in place, it measures them again a moment later (OBS-388).
        /** @type {(v: EditorView) => void} */
        const measure = (v) => v.requestMeasure({
            key: handles,
            read: (rv) => T.widthsOf(rv.contentDOM, handles.widths),
            write: ({ found, unstyled }, wv) => {
                if (unstyled) again(wv);
                if (!found.length) return;
                for (const [sig, w] of found) handles.widths.set(sig, w);
                window.setTimeout(() => wv.dispatch({ effects: refresh.of(null) }));
            },
        });
        // One timer for every editor waiting, until RETRY_FOR_MS after the first wait
        const again = (/** @type {EditorView} */ v) => {
            const now = Date.now();
            handles.until ??= now + T.RETRY_FOR_MS;
            if (now >= handles.until) return;
            handles.waiting.add(v);
            handles.retry ??= window.setTimeout(() => {
                handles.retry = null;
                const views = [...handles.waiting];
                handles.waiting.clear();
                for (const w of views) if (w.dom.isConnected) measure(w);
            }, T.RETRY_MS);
        };

        const span = (/** @type {EditorView} */ v) => v.visibleRanges.map((r) => `${v.state.doc.lineAt(r.from).number}-${v.state.doc.lineAt(r.to).number}`).join(",");

        const plugin = ViewPlugin.fromClass(class {
            /** @param {EditorView} v */
            constructor(v) {
                // The lines where a link shows its brackets, by where they start, as last read (openLines)
                /** @type {Set<number>} */
                this.open = new Set();
                // Whether a reading of them waits to run, and whether the editor has closed since
                this.checking = false;
                this.gone = false;
                Object.assign(this, build(v, this.open));
                this.span = span(v);
                if (this.unmeasured) measure(v);
                this.check(v);
            }

            /** @param {ViewUpdate} u */
            update(u) {
                // CodeMirror calls every edit a viewport change (the positions after it move), so what
                // counts is which lines are on screen
                const now = span(u.view);
                const size = `${u.view.defaultCharacterWidth}/${u.view.defaultLineHeight}`;
                if (size !== handles.size) {
                    handles.widths.clear();
                    handles.words.clear();
                    handles.font = null;
                    handles.size = size;
                }
                // The lines where a link opened or closed since the last reading redraw, for their class
                // (.pm-trail-open)
                if (u.docChanged) this.open = new Set([...this.open].map((p) => u.changes.mapPos(p)));
                const reading = u.transactions.flatMap((tr) => tr.effects.filter((e) => e.is(opened))).pop();
                const flips = reading ? T.flipped(this.open, reading.value) : [];
                if (reading) this.open = new Set(reading.value);
                // A line folded or unfolded redraws too, for its class (.pm-trail-folded). An edit maps the
                // folds, so they're compared only when nothing was typed: an edit redraws its lines anyway
                const full = now !== this.span || u.transactions.some((tr) => tr.effects.some((e) => e.is(refresh)))
                    || u.startState.field(editorLivePreviewField, false) !== u.state.field(editorLivePreviewField, false)
                    || (!u.docChanged && foldedRanges(u.startState) !== foldedRanges(u.state));
                this.span = now;
                const touched = full ? null : u.docChanged ? this.touched(u)
                    // The cursor moved: redraw the lines it left and reached, when they have a hidden ID
                    : u.selectionSet ? this.idLines(u) : [];
                if (!touched) Object.assign(this, build(u.view, this.open));
                else {
                    const doc = u.state.doc;
                    for (const p of flips) {
                        const line = doc.lineAt(Math.min(p, doc.length));
                        if (!touched.some((r) => line.from >= r.from && line.from <= r.to)) touched.push({ from: line.from, to: line.to });
                    }
                    if (touched.length) this.merge(u, build(u.view, this.open, touched), touched);
                }
                if ((!touched || touched.length) && this.unmeasured) measure(u.view);
                this.check(u.view);
            }

            // Once this update is drawn, and before the screen repaints, reads which lines show a link's
            // brackets, and when that's changed redraws them (OBS-341). A microtask runs when the code
            // that changed the editor is done, before the browser lays out and paints: an update can't
            // start inside another, and a timer would let a frame show the markdown over the text. Not while
            // an input method composes text, which a redraw would break: its end is an update too.
            /** @param {EditorView} v */
            check(v) {
                if (this.checking || (!this.open.size && !this.outer.size)) return;
                this.checking = true;
                queueMicrotask(() => {
                    this.checking = false;
                    if (this.gone || v.composing) return;
                    const now = T.openLines(v);
                    if (T.flipped(this.open, now).length) v.dispatch({ effects: opened.of([...now]) });
                });
            }

            destroy() {
                this.gone = true;
            }

            // Swaps the decorations of the lines in `touched` for `part`, what build drew for them;
            // the rest are mapped through the update's changes
            /**
             * @param {ViewUpdate} u
             * @param {Drawn} part
             * @param {Span[]} touched
             */
            merge(u, part, touched) {
                const inside = (/** @type {number} */ pos) => touched.some((r) => pos >= r.from && pos <= r.to);
                const add = (/** @type {DecorationSet} */ set, /** @type {DecorationSet} */ more) => set.map(u.changes).update({ filter: (from) => !inside(from), add: [...T.ranges(more)], sort: true });
                /** @type {DecorationSet} */
                this.outer = add(this.outer, part.outer);
                /** @type {DecorationSet} */
                this.inner = add(this.inner, part.inner);
                /** @type {boolean} */
                this.unmeasured = part.unmeasured;
            }

            // The lines with a hidden ID (OBS-181) that the cursor left and reached, each once: the ID
            // shows only while the cursor is at it. Only the main cursor counts, as in build.
            /**
             * @param {ViewUpdate} u
             * @returns {Span[]}
             */
            idLines(u) {
                const doc = u.state.doc;
                const lines = [u.startState.selection.main.head, u.state.selection.main.head].map((p) => doc.lineAt(Math.min(p, doc.length)));
                // lineAt makes a new Line each call: tell two apart by number, or one line is drawn twice
                return lines
                    .filter((l, i) => T.TASK_LINE.test(l.text) && T.blockId(l.text, { strict: true }) && lines.findIndex((o) => o.number === l.number) === i)
                    .map((l) => ({ from: l.from, to: l.to }));
            }

            // The lines an edit touched, each with the lines nested under it, or null when the edit spans
            // lines or changes an indent: then everything on screen is redrawn
            /**
             * @param {ViewUpdate} u
             * @returns {Span[] | null}
             */
            touched(u) {
                const doc = u.state.doc, old = u.startState.doc, out = /** @type {Span[]} */ ([]);
                let lines = 0, whole = false;
                u.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
                    const before = old.lineAt(fromA), first = doc.lineAt(fromB);
                    if (before.number !== old.lineAt(toA).number || first.number !== doc.lineAt(toB).number
                        || before.text.match(/^\s*/)[0] !== first.text.match(/^\s*/)[0]) {
                        whole = true;
                        return;
                    }
                    const last = doc.line(T.subtreeEnd((n) => doc.line(n).text, doc.lines, first.number));
                    lines += last.number - first.number + 1;
                    out.push({ from: first.from, to: last.to });
                });
                return whole || lines > T.MAX_PIECEMEAL ? null : out;
            }
        }, { decorations: (p) => p.inner });
        // Outer decorations wrap Obsidian's own link spans, so the links are one element and each link
        // is one inside it; ordinary decorations would be split up by them
        const outer = EditorView.outerDecorations.of((v) => v.plugin(plugin)?.outer ?? Decoration.none);

        // End and Cmd-→: where the default would stop in the moved links (or past the text, on the
        // line's last row), go where endStop says, or straight to the end of the line in Source mode.
        // A hidden ID (OBS-181) counts as a link: the default can stop just before it.
        const toEnd = (/** @type {boolean} */ extend) => (/** @type {EditorView} */ v) => {
            const { state: s } = v;
            const live = s.field(editorLivePreviewField, false);
            let hit = false;
            const ranges = s.selection.ranges.map((r) => {
                const line = s.doc.lineAt(r.head);
                let head = v.moveToLineBoundary(r, true, true).head;
                const stop = T.endStop(line.text, r.head - line.from, head - line.from);
                if (stop !== null) {
                    hit = true;
                    head = live ? line.from + stop : line.to;
                }
                // Leaning left, as the default does: on a folded line, it would be drawn beside the "…"
                return extend ? EditorSelection.range(r.anchor, head) : EditorSelection.cursor(head, -1);
            });
            if (!hit) return false;
            v.dispatch({ selection: EditorSelection.create(ranges, s.selection.mainIndex), scrollIntoView: true, userEvent: "select" });
            return true;
        };
        // Enter at the end of the text, where End now stops, acts as at the end of the line, so End, then
        // Enter, still leaves the links and the ID on their line. It only moves the cursor, and returns
        // false: the Enter itself stays Obsidian's own.
        const enter = (/** @type {EditorView} */ v) => {
            const { state: s } = v;
            const { ranges, main } = s.selection;
            if (ranges.length > 1 || !main.empty || !s.field(editorLivePreviewField, false)) return false;
            const line = s.doc.lineAt(main.head);
            const textEnd = T.textEnd(line.text);
            if (textEnd === null || main.head !== line.from + textEnd) return false;
            v.dispatch({ selection: { anchor: line.to }, userEvent: "select" });
            return false;
        };
        const keys = Prec.highest(keymap.of([
            { key: "End", run: toEnd(false), shift: toEnd(true) },
            { mac: "Mod-ArrowRight", run: toEnd(false), shift: toEnd(true) },
            { key: "Enter", run: enter },
        ]));

        // A click on a moved link opens that link. Caught on the way down, before CodeMirror and
        // Obsidian, which would pick the link from where the click lands in the text.
        // A hover (OBS-377) is caught on the way up instead, on the editor's own element: after the
        // pill's own listeners, which a shown preview keeps on it, and before Obsidian's (hover).
        const EVENTS = ["pointerdown", "mousedown", "mouseup", "click", "auxclick"];
        const clicks = ViewPlugin.fromClass(class {
            /** @param {EditorView} v */
            constructor(v) {
                this.v = v;
                this.hover = (/** @type {MouseEvent} */ e) => T.hover(e, v);
                v.dom.addEventListener("mouseover", this.hover);
                this.handler = (/** @type {MouseEvent} */ e) => {
                    if (e.button !== 0 && e.button !== 1) return;
                    const link = T.pillAt(e.target, v)?.link;
                    if (!link) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.type !== "click" && e.type !== "auxclick") return;
                    if (e.type === "auxclick" && e.button !== 1) return;
                    app.workspace.openLinkText(link.target, sourceOf(v), e.button === 1 ? "tab" : Keymap.isModEvent(e));
                };
                for (const type of EVENTS) v.dom.addEventListener(type, this.handler, true);
            }

            destroy() {
                for (const type of EVENTS) this.v.dom.removeEventListener(type, this.handler, true);
                this.v.dom.removeEventListener("mouseover", this.hover);
            }
        });

        // The Task menu's button (OBS-358), on a phone or tablet: its width, from the page's margin, measured
        // when the editor's size changes; and a press on it, caught on the way down as the clicks are
        const BUTTON_EVENTS = ["touchstart", "touchend", "touchcancel", "pointerdown", "pointerup", "mousedown", "mouseup", "click"];
        // The button's width and room, on the editor's scroller: like the links' widths, values only code can
        // know, which styles.css reads ("" takes them off)
        const setRoom = (/** @type {EditorView} */ v, /** @type {string} */ w, /** @type {string} */ pad) => v.scrollDOM.setCssProps({ "--pm-menu-w": w, "--pm-menu-pad": pad });
        const button = ViewPlugin.fromClass(class {
            /** @param {EditorView} v */
            constructor(v) {
                this.v = v;
                // The width and room last set, so an unchanged measure writes nothing
                this.room = "";
                this.handler = T.buttonEvents((line) => {
                    T.press(v, v.posAtDOM(line)).catch((/** @type {Error} */ err) => console.error("TrailingLinks: the Task menu's button:", err));
                });
                for (const type of BUTTON_EVENTS) v.dom.addEventListener(type, this.handler, { capture: true, passive: false });
                this.measure();
            }

            /** @param {ViewUpdate} u */
            update(u) {
                if (u.geometryChanged) this.measure();
            }

            measure() {
                this.v.requestMeasure({
                    key: this,
                    read: (rv) => T.menuRoom(T.gapOf(rv)),
                    write: ({ w, pad }, wv) => {
                        if (this.room === `${w} ${pad}`) return;
                        this.room = `${w} ${pad}`;
                        setRoom(wv, `${w}px`, `${pad}px`);
                    },
                });
            }

            destroy() {
                for (const type of BUTTON_EVENTS) this.v.dom.removeEventListener(type, this.handler, { capture: true });
                setRoom(this.v, "", "");
            }
        });

        // A task's ID stays at the end of its line (OBS-181, spec default 11): text typed or pasted
        // just after a hidden ID goes where keepIdAtEnd says (ahead of the links). Only input (typing,
        // a paste), with one cursor and one change on one line, so commands, Sync, undo, Enter and the
        // scripts' own writes pass through untouched. With two cursors an edit passes through as it is.
        const keepId = EditorState.transactionFilter.of((tr) => {
            // Composed input (an IME, an accent key) is left alone: moving it would break the composition
            if (!tr.docChanged || !tr.isUserEvent("input") || tr.isUserEvent("input.type.compose")) return tr;
            if (tr.startState.selection.ranges.length !== 1) return tr;
            let one = /** @type {{ fromA: number, toA: number, fromB: number, inserted: Text } | null} */ (null), count = 0;
            tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
                count++;
                one = { fromA, toA, fromB, inserted };
            });
            if (count !== 1) return tr;
            const line = tr.startState.doc.lineAt(one.fromA);
            if (one.toA > line.to) return tr;
            const moved = T.keepIdAtEnd(line.text, {
                from: one.fromA - line.from,
                to: one.toA - line.from,
                insert: one.inserted.toString(),
                // Where the edit put the cursor, within the inserted text (an auto-paired bracket leaves it inside)
                cursor: tr.newSelection.main.head - one.fromB,
            });
            if (!moved) return tr;
            return {
                changes: moved.changes.map((c) => ({ from: line.from + c.from, insert: c.insert })),
                selection: { anchor: line.from + moved.cursor },
                userEvent: tr.annotation(Transaction.userEvent),
                scrollIntoView: true,
            };
        });

        handles.slot.length = 0;
        handles.slot.push(Prec.highest(plugin), outer, keys, clicks, keepId, ...(mobile ? [button] : []));
        ws.updateOptions();

        // A note moved, renamed, retagged or given an alias changes a name; a theme or snippet
        // change changes the widths
        const later = () => {
            window.clearTimeout(handles.timer);
            handles.timer = window.setTimeout(redrawAll, T.REDRAW_MS);
        };
        handles.refs.push(
            app.vault.on("rename", later),
            app.vault.on("delete", later),
            app.metadataCache.on("changed", later),
            ws.on("css-change", () => {
                handles.widths.clear();
                later();
            }),
        );
        // A due date turns red at midnight
        const atMidnight = () => {
            const next = /** @type {MomentFn} */ (moment)().add(1, "day").startOf("day").add(1, "second");
            handles.midnight = window.setTimeout(() => {
                redrawAll();
                atMidnight();
            }, next.diff(/** @type {MomentFn} */ (moment)()));
        };
        atMidnight();
    }

    deconstructor() {
        const handles = /** @type {HandleWindow} */ (window).pmTrailingLinks;
        if (!handles) return;
        for (const ref of /** @type {OwnRef[]} */ (handles.refs)) ref.e.offref(ref);
        handles.refs = [];
        window.clearTimeout(handles.timer);
        window.clearTimeout(handles.midnight);
        window.clearTimeout(handles.retry);
        // The slot stays registered for the next run to fill
        handles.slot.length = 0;
        app.workspace.updateOptions();
    }

    // A decoration set's ranges, to add to another set
    /**
     * @param {DecorationSet} set
     * @returns {Generator<Range<Decoration>>}
     */
    static *ranges(set) {
        for (const c = set.iter(); c.value; c.next()) yield c.value.range(c.from, c.to);
    }
}
