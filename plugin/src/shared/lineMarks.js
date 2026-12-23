import { isolateHistory } from "@codemirror/commands";
import { Transaction } from "@codemirror/state";
import { app, plainday } from "../host.js";

/** @import { MarkdownView, TFile } from "obsidian" */
/** @import { NameReader } from "./taskIds.js" */
/**
 * A mark on a line: the line (from 0), and where the mark starts and ends in it
 * @typedef {{ line: number, from: number, to: number }} MarkAt
 *
 * A note with lines to change, and how many
 * @typedef {{ file: TFile, lines: number }} NoteCount
 */
export default class LineMarks {
    // Changing the mark for a line's own note (OBS-415): Settings → Plainday → Marks lists the notes whose
    // lines have the one in the settings (plan), then changes those lines and saves the new mark (apply),
    // since Plainday reads only the mark its settings have (OBS-412).
    //   - Which notes: every one Plainday reads (TaskIds.ownNotes), the archive included.
    //   - Which marks: those the time report reads as a line's own note (TimeReport.lineLinks): on a task or
    //     event line, in the run of links that ends it. A mark in the text, in code or on any other line stays.
    //     A task inside a comment is changed too, so it still reads when the comment comes off.
    //   - The mark is saved last, once every line is changed. Should Obsidian close partway, or a note not
    //     take its change, the settings still have the old mark, and the new one as one being changed to
    //     (Settings.startNoteMark): the next change, to any mark, finds the lines with either.
    //   - One change at a time (running).
    static TASK_LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[.\]/;
    // How many times apply goes through the notes: again while the last pass changed something, for a line that
    // came in meanwhile (Sync, a command still writing)
    static PASSES = 4;
    // Whether a change is going on
    running = false;

    // The marks to find: the settings', and those of a change that didn't finish. With what reads them.
    reading() {
        const { note, changing = [] } = plainday.Settings.get().marks;
        const marks = [note, ...changing], key = marks.join(" ");
        if (this.made?.key !== key) this.made = { key, signs: marks.map((m) => String.fromCodePoint(Number(m.codePointAt(0)))), ...plainday.TimeReport.constructor.markedWith(marks) };
        return this.made;
    }
    /** @type {({ key: string, signs: string[] } & ReturnType<typeof import("../commands/timeReport.js").default.markedWith>) | null} */
    made = null;

    // Where the marks of lines' own notes are in `text`
    /**
     * @param {string} text
     * @param {NameReader} [read]
     * @returns {MarkAt[]}
     */
    marksIn(text, read) {
        const report = plainday.TimeReport, Report = report.constructor;
        const { signs, NOTE, TRAIL_LINK } = this.reading();
        if (!signs.some((s) => text.includes(s))) return [];
        const lines = text.split("\n");
        const { hidden } = report.scan(lines);
        // Which lines are code or properties, and not in a comment: hidden with every comment's marks blanked too
        const code = report.scan(lines.map((l) => l.replace(/%%|<!--|-->/g, (m) => " ".repeat(m.length)))).hidden;
        /** @type {MarkAt[]} */
        const out = [];
        lines.forEach((line, i) => {
            if (!signs.some((s) => line.includes(s)) || (hidden[i] && code[i])) return;
            /** @type {Set<number>} */
            const found = new Set();
            // As it's written, which the commands read, and as it shows, without its comments, which the report
            // reads: with spaces for them, so a link is at the same place in both
            const shown = line.replace(/%%.*?(?:%%|$)|<!--.*?(?:-->|$)/g, (m) => " ".repeat(m.length));
            for (const text of new Set([line, shown])) {
                if (!LineMarks.TASK_LINE.test(text) && report.eventKind(text) !== "meeting") continue;
                let rest = text.trimEnd().replace(Report.BLOCK_ID, "").trimEnd();
                for (;;) {
                    const link = report.trailLink(rest, read, TRAIL_LINK);
                    if (link) {
                        if (NOTE.test(link[2])) {
                            const from = Number(link.index) + link[0].lastIndexOf(link[2]);
                            if (!found.has(from)) out.push({ line: i, from, to: from + link[2].length });
                            found.add(from);
                        }
                        rest = rest.slice(0, link.index).trimEnd();
                        continue;
                    }
                    const mark = rest.match(Report.TRAIL_MARK);
                    if (!mark || !(Number(mark.index) > 0)) break;
                    rest = rest.slice(0, mark.index).trimEnd();
                }
            }
        });
        return out;
    }

    // The marks in `text` that aren't `next` already
    /**
     * @param {string} text
     * @param {string} next
     * @param {NameReader} [read]
     * @returns {MarkAt[]}
     */
    toChange(text, next, read) {
        const marks = this.marksIn(text, read);
        if (!marks.length) return marks;
        const lines = text.split("\n");
        return marks.filter((m) => lines[m.line].slice(m.from, m.to) !== next);
    }

    // `text` with those marks changed to `next`, and how many lines that changed
    /**
     * @param {string} text
     * @param {string} next
     * @param {NameReader} [read]
     * @returns {{ text: string, lines: number }}
     */
    changed(text, next, read) {
        const marks = this.toChange(text, next, read);
        const lines = text.split("\n");
        // Right to left in each line, so the places before stay where they are
        for (const m of [...marks].sort((a, b) => b.from - a.from)) lines[m.line] = lines[m.line].slice(0, m.from) + next + lines[m.line].slice(m.to);
        return { text: lines.join("\n"), lines: new Set(marks.map((m) => m.line)).size };
    }

    // The notes whose lines would change to `next`, those with the most lines first. Reads only.
    /**
     * @param {string} next
     * @returns {Promise<NoteCount[]>}
     */
    async plan(next) {
        const read = plainday.TimeReport.reader();
        /** @type {NoteCount[]} */
        const out = [];
        await Promise.all(plainday.TaskIds.ownNotes().map(async (file) => {
            const lines = new Set(this.toChange(await plainday.TaskIds.readNow(file), next, read).map((m) => m.line)).size;
            if (lines) out.push({ file, lines });
        }));
        return out.sort((a, b) => b.lines - a.lines || a.file.basename.localeCompare(b.file.basename, undefined, { numeric: true }) || a.file.path.localeCompare(b.file.path));
    }

    // Changes every line plan finds now, then saves `next` as the mark. Resolves to how many lines it changed;
    // throws, with the old mark still in the settings, when a note or the settings couldn't be written.
    /**
     * @param {string} next
     * @returns {Promise<number>}
     */
    async apply(next) {
        if (this.running) throw new Error("Another change is still going on");
        this.running = true;
        try {
            return await this.change(next);
        } finally {
            this.running = false;
        }
    }

    /**
     * @param {string} next
     * @returns {Promise<number>}
     */
    async change(next) {
        const settings = plainday.Settings, old = settings.get().marks.note;
        let lines = 0;
        for (let pass = 0; pass < LineMarks.PASSES; pass++) {
            const notes = await this.plan(next);
            if (!notes.length) break;
            await settings.startNoteMark(next);
            /** @type {string[]} */
            const failed = [];
            let wrote = 0;
            for (const { file } of notes) {
                // Sync brought other settings meanwhile: the lines left have a mark that isn't read any more
                if (settings.get().marks.note !== old) throw new Error("Plainday's settings changed meanwhile");
                try {
                    wrote += await this.write(file, next);
                } catch (e) {
                    console.error(`LineMarks: couldn't change ${file.path}`, e);
                    failed.push(file.basename);
                }
            }
            lines += wrote;
            if (failed.length) throw new Error(`${failed.slice(0, 3).join(", ")}${failed.length > 3 ? ` and ${failed.length - 3} more` : ""} couldn't be changed`);
            if (!wrote) break;
        }
        if (settings.get().marks.note !== old) throw new Error("Plainday's settings changed meanwhile");
        await settings.setNoteMark(next);
        return lines;
    }

    // Changes one note's lines: through its editor when it's open in one, which has what you typed last, each
    // mark on its own so the cursor and folds stay, then saved at once; else through the vault. Resolves to how
    // many lines changed.
    /**
     * @param {TFile} file
     * @param {string} next
     * @returns {Promise<number>}
     */
    async write(file, next) {
        const read = plainday.TimeReport.reader();
        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {MarkdownView} */ (l.view))
            .find((v) => v?.file?.path === file.path && v.editor && (v.getMode?.() ?? "source") === "source");
        plainday.TaskIds.touched(file);
        if (!view) {
            let lines = 0;
            await app.vault.process(file, (text) => {
                const out = this.changed(text, next, read);
                lines = out.lines;
                return out.text;
            });
            return lines;
        }
        const marks = this.toChange(view.editor.getValue(), next, read);
        if (!marks.length) return 0;
        const changes = marks.map((m) => ({ from: { line: m.line, ch: m.from }, to: { line: m.line, ch: m.to }, text: next }));
        const { editor } = view, origin = plainday.Schedule.constructor.ORIGIN;
        // A step of its own in the note's undo history. Left out of it, undoing an earlier edit that wrote the link
        // would take the link and leave its new mark behind in the line.
        const cm = /** @type {{ cm?: import("@codemirror/view").EditorView }} */ (/** @type {unknown} */ (editor)).cm;
        if (cm) cm.dispatch({ changes: changes.map((c) => ({ from: editor.posToOffset(c.from), to: editor.posToOffset(c.to), insert: next })), annotations: [isolateHistory.of("full"), Transaction.userEvent.of(origin)] });
        else editor.transaction({ changes }, origin);
        await view.save();
        return new Set(marks.map((m) => m.line)).size;
    }
}
