import { getAllTags, MarkdownView, moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { Editor, TFile } from "obsidian" */
/** @import { Moment } from "moment" */
/** @import { Fold, FoldView, MomentFn } from "../host.js" */
/** @import { DateResult, Unit, WeekRules } from "../shared/datePrompt.js" */
/** @import { TaskLine } from "../shared/taskIds.js" */
/**
 * Where the daily notes are, what names them and what they're made from (dailyOpts).
 * @typedef {{ folder: string, dateFolders: string, format: string, template: string }} DailyOpts
 *
 * Where a date sends a line (destination): its note's path, its unit, its kind ("daily" or a periodic
 * note's), its short name, the forward mark's link text and link, and the note, made if it isn't there.
 * @typedef {{ path: string, unit: Unit, kind: string, label: string, linktext: () => string, link: () => string, ensure: () => Promise<TFile> }} Destination
 *
 * What moving a task did (moveTask): whether it worked, what Schedule says, whether that's only where it went
 * (`quiet`, a notice a line showing its new forward date can leave unsaid), whether a line on the destination was
 * reopened, "moved" or "forwarded" (null when nothing moved), and the note the line came from. `said`: Add note already said why nothing moved
 * (OBS-211), so there's nothing more to say.
 * @typedef {{ ok: boolean, notice: string, quiet?: boolean, said?: boolean, reopened: boolean, moved: "moved" | "forwarded" | null, from: TFile | null }} MoveResult
 *
 * Where the weekly, monthly and yearly notes go (TimeReport.periodPlaces): each one's fixed folder, and
 * its folders by date ("" for none).
 * @typedef {Record<"week" | "month" | "year", { folder: string, dateFolders: string }>} PeriodPlaces
 *
 * A task's line in a periodic note as Schedule treats it (leaveBehind): the note's lines after, the lines
 * that go (indent taken off), "forwarded" or "moved", the nest's last line, what's left in its place, and the notes
 * taken from under it for its note (OBS-211, indent taken off).
 * @typedef {{ lines: string[], outgoing: string[], moved: "moved" | "forwarded", end: number, kept: string[], notes: string[] }} LeftBehind
 *
 * Where the notes under a task go when its line stays on its day as [>] (notesPlace, OBS-211): into `note`, at the
 * end of its `## Notes`, or with `under` under the task's sent line there; `make` when the task needs a note made
 * first; `stays`, with why, when its note is one Schedule doesn't write in.
 * @typedef {{ note?: TFile, under?: boolean, make?: boolean, stays?: string }} NotesPlace
 *
 * Where placeInTopList put lines: the note's new content, the line the insert starts at, how many lines
 * it adds, and the line of the first one moved there. `map`, when nestPlaced moved lines too: where each line of the
 * note before the write is now (-1 for one that's gone).
 * @typedef {{ content: string, at: number, count: number, item: number, map?: (n: number) => number }} Placed
 *
 * A task and the subtasks of it that nestUnder puts under it on a day (OBS-373): its ID, and theirs, lowercased.
 * @typedef {{ task: string, subs: string[] }} Pair
 *
 * A note's folds before a write (captureFolds): whether its properties are folded, and its other folds,
 * or null when the saved record no longer matches the note.
 * @typedef {{ props: boolean, folds: Fold[] | null }} FoldsBefore
 *
 * What reopen did: false when the note had no such line any more, else that day's project when its time
 * now counts toward another one (null when it doesn't).
 * @typedef {false | { counts: string | null }} Reopened
 *
 * What Schedule says once it's done (said): whether a line was reopened, and where that day's time now
 * counts; whether the line was forwarded; the task's name when run from under it; and where it went.
 * @typedef {{ reopened?: boolean | { counts: string | null } | null, forwarded?: boolean, named?: string | null, label: string }} Said
 */

export default class Schedule {
    // A task's link to its own note: 📝 (OBS-208). Schedule reads a line's note link through AddTaskNote
    // (trailingNote), whose NOTE_LINK reads its 📝, else its ↗.
    static get NOTE_MARK() { return plainday?.Settings?.get?.()?.marks?.note ?? "📝"; }
    // The link to the note a line was sent from (rule 13, OBS-208), after the line's own 📝
    static FROM_MARK = "↗";
    // The tag on every write the system makes through an editor (CodeMirror's userEvent), so CheckOff tells it
    // from your own edits and leaves it alone (OBS-232). A write through the vault reaches an editor as "set".
    static ORIGIN = "obsidian-pm";

    async invoke() {
        /** @type {FoldView | null} */
        const view = app.workspace.getActiveViewOfType(MarkdownView);
        const srcFile = app.workspace.getActiveFile();
        if (!view || !srcFile) { new Notice("Need an active editor"); return; }
        if (plainday.TaskIds && !plainday.TaskIds.works(srcFile)) return;
        const editor = view.editor;
        const cursor = editor.getCursor().line;
        const tr = plainday.TimeReport, lineAt = (/** @type {number} */ n) => editor.getLine(n);
        // A nested task, or a plain bullet or time entry under one, is sent on its own, by way of its parent's note
        // (OBS-254): the task line the cursor is on, through the note of the line it's nested under, at any depth
        // (OBS-264): the task at the top of the nest, the event there, or a nested task, whose own note it is. An
        // event nested under a task is against the rules: under one, Schedule acts on the top, as below.
        const top = tr.topOf(lineAt, cursor);
        const at = tr.taskAt(lineAt, cursor);
        const parent = at !== top.at ? tr.parentAt(lineAt, at) : null;
        if (parent !== null && tr.indentWidth(top.line) === 0 && !tr.eventKind(lineAt(at)) && (parent === top.at || !tr.eventKind(lineAt(parent)))) {
            return this.sendNested({ editor, srcFile, at, parent, named: at !== cursor ? this.nameOf(lineAt(at)) : null });
        }
        // Rule 5 (OBS-193): on any other line under a task or event, Schedule acts on the line at the top of the
        // nest, in every note. Events belong to the calendar, in any of their forms (rule 1): moving one here
        // would put the note out of sync with it.
        if (top.event) {
            new Notice(top.event === "canceled" ? "This event was canceled in your calendar" : "Events must be moved in your calendar app");
            return;
        }
        const lineNum = top.at;
        // The line as it was read; Add note's 📝 changes it when its notes need a note made (OBS-211)
        let lineText = top.line;
        const box = lineText.match(/^(\s*)([-*+]\s+)\[(.)\]\s*(.*)$/);
        if (!box) { new Notice("Not on a checklist item"); return; }
        const [, indent, bullet, status] = box;
        const statusCh = indent.length + bullet.length + 1;
        // Run from a line under the task, the notice names the task
        const named = lineNum !== cursor ? this.nameOf(lineText) : null;
        const sourceIsDaily = this.isDailyNote(srcFile);
        // A weekly, monthly or yearly note holds tasks with no day yet: they move out whole
        const sourcePeriod = this.periodOf(srcFile);
        const periodic = sourceIsDaily || !!sourcePeriod;
        // Until Obsidian has indexed the vault at startup, a task's other lines can't be found
        if (app.metadataCache.initialized === false) { new Notice("Obsidian is still indexing the vault; try again in a moment"); return; }
        const tasks = plainday.TaskIds;
        const T = tasks.constructor;
        const id = T.idOf(lineText);
        // The task's lines as they are now, for a line with an ID outside the periodic notes (the first
        // send's guard and the routing below read them)
        const fwd0 = id ? T.forwardOf(lineText) : null;
        const known = id && !periodic ? await tasks.gather(id, [fwd0 ? app.metadataCache.getFirstLinkpathDest(fwd0.linkpath, srcFile.path) : null]) : null;

        // An older sent line (its date in front) whose ID, if it has one of your own, no line in a periodic
        // note has: it's matched to its open line first, so Schedule on it moves the task rather than send
        // a second copy. Matched, it keeps an ID of its own (the task's, spec section 4) unless another
        // task's line has it (foreignId); not matched, it's sent as a first send would be, below.
        const older = status === ">" && !periodic && T.oldForward(lineText) && !known?.some((l) => tasks.kindOf(l.file) !== "other");
        if (older) {
            const foreign = this.foreignId(known, srcFile);
            const adopted = await this.adopt(editor, srcFile, lineNum, lineText, foreign ? null : id);
            if (adopted) {
                if (foreign) new Notice(`This line's block ID ^${id} is also on a line in another note, so the task got a new ID; a link to ^${id} in this note needs the new one`);
                return this.reschedule({ editor, srcFile, lineNum, lineText: editor.getLine(lineNum), id: adopted, named });
            }
        }
        // A line already sent or forwarded (OBS-181): Schedule moves the task's open line, wherever it is
        if (status === ">" && id && !older) return this.reschedule({ editor, srcFile, lineNum, lineText, id, lines: known, named });
        // A sent line clicked back to [ ] (a click turns [>] into [ ]), or ticked done or canceled: while the
        // task still has a line in a periodic note, it's this task, so the line goes back to [>] and the
        // task's line there moves; a finished task reopens (rule 13). Only a line that shows it was sent, by
        // its forward date: one without is a first send, whose own block ID may be another task's (below)
        if (id && status !== ">" && fwd0 && known?.some((l) => l.file.path !== srcFile.path && tasks.kindOf(l.file) !== "other")) {
            // The source goes back to [>] only once the move goes ahead (reschedule's `restore`)
            return this.reschedule({ editor, srcFile, lineNum, lineText, id, lines: known, restore: statusCh, named });
        }

        const foldBefore = view.currentMode.getFoldInfo?.();

        const rules = plainday.DatePrompt.weekRules();
        const jump = plainday.JumpToDate;
        await plainday.DatePrompt.open("Schedule for", async (result, picker) => {
            // Closed once: Add note's question, when the notes need a note made, comes after the date (OBS-211)
            let shut = false;
            const modal = { close: () => { if (!shut) picker.close(); shut = true; } };
            const dest = this.destination(result, rules);
            // Into the note it's already in: nothing to move. A done or canceled line there reopens in place (rule 13).
            if (dest.path === srcFile.path) {
                modal.close();
                if (!"xX-".includes(status) || editor.getLine(lineNum) !== lineText) { new Notice("Already in this note"); return; }
                const found = id ? await tasks.gather(id, this.linkedNotes(lineText, srcFile.path)) : [];
                const others = found.filter((l) => l.file.path !== srcFile.path);
                const started = Schedule.nest(Schedule.editorLines(editor), lineNum).time || await this.started(others);
                if (editor.getLine(lineNum) !== lineText) { new Notice("The line changed before it could be scheduled, so it wasn't"); return; }
                editor.replaceRange(started ? "/" : " ", { line: lineNum, ch: statusCh }, { line: lineNum, ch: statusCh + 1 }, Schedule.ORIGIN);
                tasks.touched(srcFile);
                if (id) {
                    // It stays on this day, so a day's [>] line naming it stays right (OBS-354)
                    await this.followForward(id, dest, this.whereIs(others).sources, { reopen: true });
                    await this.reopenFinished(id, others, [srcFile], T.forwardLink(dest.linktext(), dest.label, id));
                }
                await this.fillDeadline(lineText, srcFile);
                new Notice(Schedule.said({ reopened: true, named, label: dest.label }));
                return;
            }
            const destFile = app.vault.getFileByPath(dest.path);
            // The task's lines, read before anything is written (OBS-181): the forward date on its sent lines
            // outside the periodic notes follows it, and its done or canceled lines elsewhere become [>]
            // (rule 13). Read with the notes its line links (its source among them) and the destination,
            // which the cache may not have caught up with.
            const found = id && periodic ? await tasks.gather(id, [...this.linkedNotes(lineText, srcFile.path), destFile]) : [];
            // A day [>] line of the task in this same note follows too (OBS-254): it's sent back onto its own day
            const others = found.filter((l) => l.file.path !== srcFile.path || l.sub);
            // The task's nest as the note is now: from a day, time logged under it keeps it there, and so does a
            // nested task's day [>] line (OBS-254)
            let now = Schedule.editorLines(editor);
            // What meets on that day, week, month or year (OBS-373, OBS-380): the task's subtasks, read from the nest under
            // its line here and under its other lines, and the task of a subtask
            const here = { lines: now, at: lineNum, kind: tasks.kindOf(srcFile), path: srcFile.path };
            const subs = await this.subtasksOf([here, ...(await this.nestsOf(found.filter((l) => l.file.path !== srcFile.path)))]);
            const parent = destFile && periodic && id ? await this.taskOf(found) : null;
            const weighed = Schedule.nest(now, lineNum);
            const forwarded = sourceIsDaily && status !== ">" && (weighed.time || Schedule.holdsDayLine(now, lineNum, weighed.end));
            // A day line that stays whose block ID is another task's (foreignId) gets a fresh one, so no line
            // with that ID is this task's either
            const foreign = !!id && forwarded && this.foreignId(found, srcFile);
            // Onto a periodic note that has a [>], done or canceled line of this task, that line reopens
            // (rule 13), rather than a second line with the same ID; onto one where it's open, nothing moves,
            // since the task is there already. Read as that note is now, found by the ID among its top lines.
            const there = id && destFile && periodic && !foreign ? await this.taskLineIn(destFile, id) : null;
            if (there && " /".includes(there.task)) {
                modal.close();
                new Notice(`A line on ${dest.label} already ends in this line's block ID ^${id} (a copy of it, or another task's), so nothing was moved; take the ID off one of them first`);
                return;
            }
            // Whether the task has time logged on any of its lines: a finished task reopens as [/] then, else [ ]
            const started = weighed.time || (!foreign && await this.started(others));

            // The notes under a task whose line stays on its day go into its note (OBS-211), made first if it has
            // none and wasn't sent from a note, the way Add note makes one, asking what it asks: stopped there,
            // nothing is scheduled
            /** @type {NotesPlace | null} */
            let place = forwarded && Schedule.notesOf(now, lineNum, weighed.end).text.length ? this.notesPlace(lineText, srcFile, foreign ? [] : this.whereIs(others).sources) : null;
            if (place?.make) {
                modal.close();
                const note = await plainday.AddTaskNote.noteFor(editor, srcFile, lineNum);
                if (!note) return;
                // Its line has the note's 📝 now
                lineText = editor.getLine(lineNum);
                now = Schedule.editorLines(editor);
                // The note Add note linked may be one Schedule doesn't write in: its notes stay then
                place = this.notesPlace(lineText, srcFile, []);
                if (place.make || (place.note && place.note.path !== note.path)) { new Notice("The line changed before it could be scheduled, so it wasn't"); return; }
            }
            const notesStay = place?.stays ?? null;
            if (notesStay) place = null;

            // The note it goes to first, made if need be, so a line is never taken out with nowhere to go
            let file;
            try {
                file = await dest.ensure();
            } catch (err) {
                console.error(err);
                modal.close();
                new Notice(`Couldn't make the ${dest.kind} note, so nothing was scheduled — check console`);
                return;
            }
            if (editor.getLine(lineNum) !== lineText) {
                modal.close();
                new Notice("The line changed before it could be scheduled, so it wasn't");
                return;
            }
            modal.close();

            // `outgoing`: the lines that go; `kept`: what's left in place of lines lineNum to `end`
            let outgoing, kept, end, taskId = id, /** @type {string[]} */ notes = [];
            if (!periodic || status === ">") {
                // A note that isn't a periodic note: the line stays as the trace, [>] with a forward date to where
                // the task went at its end and the task's ID last, and its sub-tasks stay under it; the new line
                // carries the ID too, so every later move can find this line (OBS-181). A block ID of your own
                // that any line in another note also has isn't this task's alone, so the task gets a fresh one
                // (spec section 4, default 10). (A sent line, one with a forward date, whose ID a periodic note
                // has is routed to reschedule above.)
                if (taskId && known.some((l) => l.file.path !== srcFile.path)) {
                    new Notice(`This line's block ID ^${taskId} is also on a line in another note, so the task got a new ID; a link to ^${taskId} in this note needs the new one`);
                    taskId = null;
                }
                taskId ??= tasks.freshId();
                const plainLine = T.oldForward(lineText)?.line ?? lineText;
                const plainBody = plainLine.replace(/^\s*[-*+]\s+\[.\]\s*/, "");
                kept = [T.withForward(`${T.withoutId(plainLine).replace(/^(\s*[-*+]\s+)\[.\]/, "$1[>]")} ^${taskId}`, T.forwardLink(dest.linktext(), dest.label, taskId))];
                const copy = `${bullet}[${status === "/" ? "/" : " "}] ${T.withoutId(T.withForward(plainBody, null))} ^${taskId}`;
                // Its open sub-tasks go with it, so the steps are on the day (Brian, 2026-10-26); finished ones and
                // notes stay under the [>] line. A [>] line with no ID in a periodic note (a hand edit) is never taken
                // out: it gets an ID and the forward date like a first send, and an open copy goes.
                end = Schedule.nest(now, lineNum).end;
                const { go, split } = Schedule.openSteps(now, lineNum, end, periodic ? (sourceIsDaily ? "day" : null) : "other");
                for (let k = lineNum + 1; k <= end; k++) if ((!go.has(k) || split.has(k)) && now[k].replace(/\r$/, "").trim()) kept.push(split.has(k) ? Schedule.leftSent(now[k]) : now[k]);
                const out = (/** @type {string} */ l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()).replace(/\r$/, "");
                outgoing = [periodic ? copy : this.sentLine(copy, srcFile), ...[...go].filter((k) => now[k].replace(/\r$/, "").trim()).map((k) => out(now[k]))];
            } else {
                // A periodic note (leaveBehind): from a day, the line stays [>] with what has to stay (its time,
                // its finished sub-tasks) and an open copy goes, both carrying the task's ID (OBS-181), which
                // ties them together without a task note; with nothing to stay, or from a week, month or year,
                // it moves whole. A hand-made block ID that's another task's (foreignId) gives way to a fresh one.
                if (forwarded) taskId = id && !foreign ? id : tasks.freshId();
                if (id && taskId !== id) new Notice(`This line's block ID ^${id} is also on a line in another note, so the task got a new ID; a link to ^${id} in this note needs the new one`);
                const lines = [...now];
                if (taskId !== id) lines[lineNum] = `${T.withoutId(lineText).replace(/\s+$/, "")} ^${taskId}`;
                // A [>] line left on the day names where the task went from there (OBS-354)
                ({ outgoing, kept, end, notes } = Schedule.leaveBehind(lines, lineNum, { daily: sourceIsDaily, started, forward: T.forwardLink(dest.linktext(), dest.label, taskId), notes: !!place }));
            }
            const lineSurvives = kept.length > 0;

            // Its notes into its note before anything moves, and off the day last, so a write that fails leaves
            // them where they were (OBS-211)
            if (place && notes.length) {
                try {
                    await this.putNotes(place, id, notes);
                } catch (err) {
                    console.error(err);
                    new Notice(`Couldn't write to ${place.note.basename}, so nothing was scheduled — check console`);
                    return;
                }
            }

            // The destination first (rule 13), so a write that fails leaves the line where it was. That day's
            // [>], done or canceled line takes the moving line's place (reopenIn); if it's gone by now, the line
            // goes in as usual, so it can't be lost.
            let reopened;
            // A task and its subtask on that day are one task there (OBS-373). A task given a fresh ID isn't the subtask
            // its old one names.
            const pairs = Schedule.pairs(taskId, subs, taskId === id ? parent : null);
            try {
                reopened = there ? await this.reopen(file, taskId, outgoing, { started, pairs }) : false;
                if (!reopened) {
                    const before = await tasks.readNow(file);
                    const prevFolds = this.captureFolds(file, before.split("\n").length);
                    const { content, at, count, item, map } = await this.appendToTopChecklist(file, outgoing, pairs);
                    tasks.touched(file);
                    await this.semiFold(file, content, prevFolds, at, count, item, map);
                }
            } catch (err) {
                console.error(err);
                new Notice(`Couldn't write to the ${dest.kind} note, so nothing was scheduled — check console`);
                return;
            }

            // Then the source, if it's still as it was read
            const current = Schedule.editorLines(editor);
            // A task moving whole must still end where it did, so nothing typed under it meanwhile is left behind;
            // one that stays here keeps whatever was added under it
            if (current.slice(lineNum, end + 1).join("\n") !== now.slice(lineNum, end + 1).join("\n") || (!kept.length && Schedule.nest(current, lineNum).end !== end)) {
                new Notice(`The task changed while it was scheduled: it's on ${dest.label} now, so ${lineSurvives ? "set its line here to [>]" : "take it out here"} by hand`);
                return;
            }
            if (lineSurvives) {
                editor.replaceRange(kept.join("\n"), { line: lineNum, ch: 0 }, { line: end, ch: editor.getLine(end).length }, Schedule.ORIGIN);
            } else {
                // Moved whole: the line and its sub-bullets come out
                if (end + 1 < editor.lineCount()) {
                    editor.replaceRange("", { line: lineNum, ch: 0 }, { line: end + 1, ch: 0 }, Schedule.ORIGIN);
                } else if (lineNum > 0) {
                    const prev = lineNum - 1;
                    editor.replaceRange("", { line: prev, ch: editor.getLine(prev).length }, { line: end, ch: editor.getLine(end).length }, Schedule.ORIGIN);
                } else {
                    editor.replaceRange("", { line: 0, ch: 0 }, { line: end, ch: editor.getLine(end).length }, Schedule.ORIGIN);
                }
                // Park the cursor after the checkbox (or bullet) of whatever line is now here
                const landing = Math.min(lineNum, editor.lineCount() - 1);
                const after = editor.getLine(landing).match(/^\s*[-*+]\s+(\[.\]\s?)?/)?.[0].length ?? 0;
                editor.setCursor({ line: landing, ch: after });
            }
            // Its editor saves these edits only in a moment, so the next lookup reads the note itself
            tasks.touched(srcFile);

            if (lineSurvives) window.setTimeout(() => {
                const wasFolded = foldBefore?.folds?.some(f => f.from === lineNum);
                const stillFolded = view.currentMode.getFoldInfo?.()?.folds?.some(f => f.from === lineNum);
                if (wasFolded && !stillFolded && view.currentMode.applyFoldInfo) {
                    view.currentMode.applyFoldInfo(foldBefore);
                }
            }, 50);

            try {
                if (taskId && !foreign) {
                    const { sources, kept: days } = this.whereIs(others);
                    await this.followForward(taskId, dest, sources, { reopen: true });
                    // Moved whole, it left this note: a day's [>] line naming it names where it went (OBS-354)
                    if (!lineSurvives) await this.followDay(taskId, dest, srcFile, days);
                    await this.reopenFinished(taskId, others, [file], T.forwardLink(dest.linktext(), dest.label, taskId));
                }
                // Its subtasks under it went along: their lines elsewhere name where they are now (OBS-373, OBS-380)
                if (periodic) await this.followSubtasks(subs, outgoing, dest, srcFile);
            } catch (err) {
                console.error(err);
            }
            await this.fillDeadline(outgoing[0], file);
            // Only when the line leaves this note, or a line reopens there: one that stays shows it was sent (Brian, 11/28)
            if (!lineSurvives || reopened) new Notice(Schedule.said({ reopened, forwarded: lineSurvives, named, label: dest.label }));
            // Notes that couldn't go into the task's note are still on this day, and nothing here says why (OBS-211)
            if (notesStay) new Notice(this.notesStayed(notesStay, srcFile));
        }, {
            // A week, a month or a year is its note, as for JumpToDate (OBS-96); a day, a week or a
            // month without a year is the next one
            periods: true,
            name: (text) => jump.fromName(text, rules, { ahead: true }),
            label: (r) => (r.unit === "week" ? jump.periodName(r, rules) : null),
        })?.settled;
    }

    // A task that has moved shows its deadline (OBS-66): when `lineText`, one of its lines, read from `from`, links a
    // task note with its 📝 and that note has a `due`, every line of the task without a 🚩 gets one (DueDate.fill),
    // the line on its new day and the days before it. A line with a 🚩 keeps it; a subtask sent from its task's
    // note (↗, no 📝 of its own) gets none, since that `due` is the task's. No notice.
    /**
     * @param {string | null | undefined} lineText
     * @param {TFile} from
     * @returns {Promise<void>}
     */
    async fillDeadline(lineText, from) {
        const note = lineText ? plainday.AddTaskNote.ownNoteOf(lineText.replace(/\r$/, ""), from.path) : null;
        if (note) await plainday.DueDate?.fill?.(note);
    }

    // What Schedule says once it's done: "Moved to 9/18", "Forwarded to Wk of 9/20", "Reopened on 9/16", with
    // the task's name in quotes when it was run from a line under the task (OBS-193)
    /** @param {Said} said @returns {string} */
    static said({ reopened, forwarded, named, label }) {
        const what = named ? ` "${named}"` : "";
        const counts = /** @type {{ counts?: string | null } | null | undefined} */ (reopened)?.counts ? `; that day's time now counts toward ${/** @type {{ counts: string }} */ (reopened).counts}` : "";
        return reopened ? `Reopened${what} on ${label}${counts}` : `${forwarded ? "Forwarded" : "Moved"}${what} to ${label}`;
    }

    // Schedule on a nested task, line `at` of `srcFile` open in `editor`, nested under line `parent`, the task or
    // event at the top of its nest (OBS-254) or a nested task (OBS-264): it's sent on its own, and stays tied to
    // its parent.
    //   - In a note that isn't a periodic note (a project, area, task or plain note, or a log), it stays where it is,
    //     under its parent, as [>] with the forward date and its ID, and the new day gets it as any line sent from
    //     that note: the note's ⭕ (or 🗃️) and a ↗ to its line there, or for a project or area note a ⭕ (or 🗃️)
    //     that links its line. No note is made (Brian, 11/28).
    //   - In a periodic note, it goes by way of its parent's note (a nested task's own note, OBS-194, with the 📝 on
    //     that line only), found, or made the way Add note makes one (asking what it asks, and stopping where it
    //     stops), after the date is asked: the note gets it at the left edge,
    //     already sent ([>], the forward date, its ID), and the new day gets it as a line sent from that note. From
    //     a day it stays under its parent as the day's [>] line; from a week, a month or a year it comes out, and
    //     what doesn't go with it moves into the note under its [>] line.
    // Its open nested tasks go to the new day; one whose own nest holds a sent line is forwarded instead (openSteps,
    // OBS-264). Its ID is its own block ID unless another note has it, else a new
    // one. The note first, then the new day, then the line here, so a write that fails can't lose it. A notice only
    // when the line leaves this note. On a nested line Schedule sent already, the subtask's open line moves
    // (reschedule). `named`: the task's name, for a notice, when run from under it.
    /**
     * @param {{ editor: Editor, srcFile: TFile, at: number, parent: number, named: string | null }} send
     * @returns {Promise<void>}
     */
    async sendNested({ editor, srcFile, at, parent, named }) {
        const tasks = plainday.TaskIds, T = tasks.constructor, helper = plainday.AddTaskNote;
        const lineText = editor.getLine(at);
        const box = lineText.match(/^(\s*)([-*+]\s+)\[(.)\]\s*(.*)$/);
        if (!box) { new Notice("Not on a checklist item"); return; }
        const [, indent, bullet, status] = box;
        const statusCh = indent.length + bullet.length + 1;
        const id = T.idOf(lineText);
        const daily = this.isDailyNote(srcFile), periodic = tasks.kindOf(srcFile) !== "other";
        if (app.metadataCache.initialized === false) { new Notice("Obsidian is still indexing the vault; try again in a moment"); return; }
        // A nested line Schedule sent already: one of its subtask's lines, so the subtask's open line moves. Done,
        // canceled or clicked back to [ ] in a note, while the subtask is open or done on a periodic note, it's still
        // that line, and goes back to [>] once the move goes ahead, as a sent line at the left edge does.
        const all = Schedule.editorLines(editor);
        if (id && (periodic ? T.isDayLine(all, at) : T.isNestedSent(all, at) || (" /".includes(status) && T.forwardOf(lineText)))) {
            if (status === ">") return this.reschedule({ editor, srcFile, lineNum: at, lineText, id, named });
            // A subtask's line under its task on its day, finished there (CheckOff, OBS-353) or open there again
            // (OBS-364): scheduled on, a fresh copy goes, as a line sent from its task's note, and this line goes back
            // to [>], naming the day it went to (moveTask). In a week, a month or a year it goes itself, with what's
            // under it (OBS-380). A block ID of your own on a nested line that was never sent is no subtask's, and is
            // sent as any nested task is, below.
            if (periodic) {
                const lines = await tasks.gather(id, []);
                if (T.isTask(lines)) return this.reschedule({ editor, srcFile, lineNum: at, lineText, id, lines, named });
            }
            const fwd = T.forwardOf(lineText);
            const known = periodic ? [] : await tasks.gather(id, [fwd ? app.metadataCache.getFirstLinkpathDest(fwd.linkpath, srcFile.path) : null]);
            if (known.some((l) => l.file.path !== srcFile.path && tasks.kindOf(l.file) !== "other")) return this.reschedule({ editor, srcFile, lineNum: at, lineText, id, lines: known, restore: statusCh, named });
        }
        const parentText = editor.getLine(parent);
        // An event the calendar moved to another day keeps its log on its line there
        if (plainday.TimeReport.eventKind(parentText) === "forwarded") { new Notice("This event moved to another day: link its log from its line there"); return; }
        const had = periodic ? plainday.TaskChange.linked(parentText, srcFile.path)[0] : null;
        if (had && !this.takes(had)) return;
        const rules = plainday.DatePrompt.weekRules();
        const jump = plainday.JumpToDate;
        await plainday.DatePrompt.open("Schedule for", async (result, modal) => {
            const dest = this.destination(result, rules);
            modal.close();
            if (dest.path === srcFile.path) { new Notice("Already in this note"); return; }
            const changed = () => new Notice("The line changed before it could be scheduled, so it wasn't");
            if (editor.getLine(at) !== lineText || editor.getLine(parent) !== parentText) { changed(); return; }
            const note = periodic ? await helper.noteFor(editor, srcFile, parent) : null;
            if (periodic && (!note || !this.takes(note))) return;
            // Making the note can have put a property above the line (a note that moved): found again by its text
            let line = at;
            if (editor.getLine(line) !== lineText) {
                const hits = Schedule.editorLines(editor).map((l, i) => (l === lineText ? i : -1)).filter((i) => i !== -1);
                if (hits.length !== 1) { changed(); return; }
                line = hits[0];
            }
            const now = Schedule.editorLines(editor);
            const { end } = Schedule.nest(now, line);
            const { go, split } = Schedule.openSteps(now, line, end, daily ? "day" : periodic ? null : "other");
            // What meets on that day, week, month or year (OBS-373, OBS-380): its task, open there, and its own subtasks
            const subs = await this.subtasksOf([{ lines: now, at: line, kind: tasks.kindOf(srcFile), path: srcFile.path }]);
            const parentId = T.idOf(parentText)?.toLowerCase() ?? null;
            let taskId = id;
            if (taskId && tasks.linesOf(taskId).some((l) => l.file.path !== srcFile.path)) {
                new Notice(`This line's block ID ^${taskId} is also on a line in another note, so the task got a new ID; a link to ^${taskId} in this note needs the new one`);
                taskId = null;
            }
            taskId ??= tasks.freshId();
            const body = T.withoutId(T.withForward(lineText.replace(/^\s*[-*+]\s+\[.\]\s*/, ""), null));
            const fwd = T.forwardLink(dest.linktext(), dest.label, taskId);
            const out = (/** @type {string} */ l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()).replace(/\r$/, "");
            /** @type {number[]} */
            const under = [];
            for (let k = line + 1; k <= end; k++) if (now[k].replace(/\r$/, "").trim()) under.push(k);
            const staying = under.filter((k) => !go.has(k) || split.has(k));
            const outgoing = [this.sentLine(`- [${status === "/" ? "/" : " "}] ${body} ^${taskId}`, note ?? srcFile), ...under.filter((k) => go.has(k)).map((k) => out(now[k]))];
            const stays = daily || !periodic;
            // From a day, the notes under it leave the day (OBS-211): into its own note when it has one (its 📝),
            // else under its [>] line in its parent's note. Its time, and its finished nested tasks, stay.
            const mine = daily && note ? Schedule.notesOf(now, line, end) : null;
            const own = mine?.text.length && helper.constructor.OWN_NOTE_LINK.test(lineText) ? this.notesPlace(lineText, srcFile, []) : null;
            const notesStay = own?.stays ?? null;
            const moving = mine && !notesStay ? mine.at : new Set();
            const intoNote = note ? [T.withForward(`- [>] ${body} ^${taskId}`, fwd), ...(stays ? (own?.note ? [] : staying.filter((k) => moving.has(k))) : staying).map((k) => out(now[k]))] : [];
            const kept = stays ? [T.withForward(`${indent}${bullet}[>] ${body} ^${taskId}`, fwd), ...staying.filter((k) => !moving.has(k)).map((k) => (split.has(k) ? Schedule.leftSent(now[k]) : now[k]).replace(/\r$/, ""))] : [];

            // Its notes into its own note, then the note, then the new day, then the line here
            if (own?.note && moving.size) {
                try {
                    await this.putNotes(own, taskId, mine.text);
                } catch (err) {
                    console.error(err);
                    new Notice(`Couldn't write to ${own.note.basename}, so nothing was scheduled — check console`);
                    return;
                }
            }
            if (note) {
                try {
                    await this.rewrite(note, (t) => Schedule.intoNote(t, intoNote, { log: helper.isLog(note) }));
                } catch (err) {
                    console.error(err);
                    new Notice(`Couldn't write to ${note.basename}, so nothing was scheduled — check console`);
                    return;
                }
            }
            try {
                const file = await dest.ensure();
                const before = await tasks.readNow(file);
                const prevFolds = this.captureFolds(file, before.split("\n").length);
                const placed = await this.appendToTopChecklist(file, outgoing, Schedule.pairs(taskId, subs, parentId));
                tasks.touched(file);
                await this.semiFold(file, placed.content, prevFolds, placed.at, placed.count, placed.item, placed.map);
            } catch (err) {
                console.error(err);
                new Notice(`Couldn't write to the ${dest.kind} note, so nothing was scheduled${note ? `; ${note.basename}'s line for it says ${dest.label}, which the report lists` : ""} — check console`);
                return;
            }
            const current = Schedule.editorLines(editor);
            if (current.slice(line, end + 1).join("\n") !== now.slice(line, end + 1).join("\n") || (!kept.length && Schedule.nest(current, line).end !== end)) {
                new Notice(`The task changed while it was scheduled: it's on ${dest.label} now, so ${kept.length ? "set its line here to [>]" : "take it out here"} by hand`);
                return;
            }
            if (kept.length) editor.replaceRange(kept.join("\n"), { line, ch: 0 }, { line: end, ch: editor.getLine(end).length }, Schedule.ORIGIN);
            else if (end + 1 < editor.lineCount()) editor.replaceRange("", { line, ch: 0 }, { line: end + 1, ch: 0 }, Schedule.ORIGIN);
            else editor.replaceRange("", { line: line - 1, ch: editor.getLine(line - 1).length }, { line: end, ch: editor.getLine(end).length }, Schedule.ORIGIN);
            tasks.touched(srcFile);
            await this.fillDeadline(outgoing[0], srcFile);
            // Only when the line leaves this note: one that stays shows where it went (Brian, 11/28)
            if (!kept.length) new Notice(`Moved${named ? ` "${named}"` : ""} to ${dest.label}, by way of ${note?.basename}`);
            if (notesStay) new Notice(this.notesStayed(notesStay, srcFile));
        }, {
            periods: true,
            name: (text) => jump.fromName(text, rules, { ahead: true }),
            label: (r) => (r.unit === "week" ? jump.periodName(r, rules) : null),
        })?.settled;
    }

    // Whether `note`, a nested task's parent's note, is one Schedule adds a subtask to (OBS-254): a task note, log
    // or plain note in the system (TaskChange.ours). When not, it says why, naming the note, and nothing moves.
    /** @param {TFile} note @returns {boolean} */
    takes(note) {
        const why = this.whyNot(note);
        if (why) new Notice(`This task's note ${note.basename} ${why}, where Schedule doesn't add subtasks, so nothing was scheduled`);
        return !why;
    }

    // Why Schedule doesn't write in `note`, a task's note, as a notice says it ("is in Archive"), or null when it
    // does: a task note, log or plain note in the system (TaskChange.ours)
    /** @param {TFile} note @returns {string | null} */
    whyNot(note) {
        if (plainday.TaskChange.ours(note)) return null;
        const tasks = plainday.TaskIds, mover = plainday.MoveToProject, { projects, inbox, archive } = tasks.folders();
        return tasks.inArchive(note.path) ? `is in ${archive}`
            : !tasks.inSystem(note) ? `is outside the ${projects} and ${inbox} folders`
            : tasks.kindOf(note) !== "other" ? "is a periodic note"
            : mover.billingNote(note) ? "is an invoice or a timesheet"
            : "is a project's or area's own note";
    }

    // Where the notes under a task go when its line, `lineText` in `from`, stays on its day as [>] (OBS-211):
    //   - its own note, when the line has a 📝: at the end of that note's `## Notes`. A note Schedule doesn't write in
    //     (whyNot), or one that isn't there yet, takes none: they stay on the day (`stays`, why);
    //   - else, for a task sent from a note, or a nested task sent through its parent's note (`sources`, its sent
    //     lines outside the periodic notes, from whereIs): under its line there;
    //   - else a note has to be made first, the way Add note makes one (`make`), unless its text can't name one.
    /** @param {string} lineText @param {TFile} from @param {{ file: TFile }[]} sources @returns {NotesPlace} */
    notesPlace(lineText, from, sources) {
        const helper = plainday.AddTaskNote;
        const link = helper.trailingNote(lineText, helper.constructor.OWN_NOTE_LINK);
        if (link) {
            const note = app.metadataCache.getFirstLinkpathDest(link, from.path);
            if (!note) return { stays: `This task's note ${link} doesn't exist yet` };
            const why = this.whyNot(note);
            return why ? { stays: `This task's note ${note.basename} ${why}, where Schedule doesn't add notes` } : { note };
        }
        const sent = sources.find((s) => s.file.path !== from.path);
        if (sent) return { note: sent.file, under: true };
        // Text that can't name a note (a link, say) gets none: the task still moves, and its notes stay
        const target = helper.target(lineText, helper.afterCheckbox(lineText));
        return target.error || target.mode !== "text" ? { stays: "This task's text can't name a note" } : { make: true };
    }

    // What Schedule says when a task's notes couldn't go into its note (`why`, notesPlace's) and are still on `day`
    /** @param {string} why @param {TFile} day @returns {string} */
    notesStayed(why, day) {
        return `${why}, so its notes stayed on ${this.labelOf(day)}`;
    }

    // Writes `notes` (lines, indent taken off) into `place` (notesPlace): at the end of the note's `## Notes`, or
    // under the line there that ends in task `id`. Throws when that line is gone, so nothing is taken off the day.
    /** @param {NotesPlace} place @param {string} id @param {string[]} notes @returns {Promise<void>} */
    async putNotes(place, id, notes) {
        let gone = false;
        await this.rewrite(place.note, (t) => {
            const next = place.under ? Schedule.underLine(t, id, notes) : Schedule.intoNotes(t, notes);
            gone = next === null;
            return next ?? t;
        });
        if (gone) throw new Error(`Schedule: no line ending in ^${id} in ${place.note.path}`);
    }

    // The notes under line `at` of `lines` (to `end`), which leave the day when the task's line stays there as [>]
    // (OBS-211): every line directly under it that isn't a time entry or a nested task, with everything under it:
    // a bullet, a line of text, a pasted image. One with time logged under it stays, since time never leaves its
    // day. { at, text }: their line indexes, and the lines with the indent taken off. Blank lines don't travel.
    /** @param {string[]} lines @param {number} at @param {number} end @returns {{ at: Set<number>, text: string[] }} */
    static notesOf(lines, at, end) {
        const tr = plainday.TimeReport;
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        const { visible, hidden } = tr.scan(raw.slice(at, end + 1));
        /** @type {Set<number>} */
        const found = new Set();
        /** @type {string[]} */
        const text = [];
        for (let j = at + 1; j <= end;) {
            if (!raw[j].trim()) { j++; continue; }
            const last = Math.min(tr.subtreeEnd(raw, j), end);
            const entry = !hidden[j - at] && ["entry", "open", "rangeish"].includes(tr.classify(visible[j - at]).kind);
            if (!entry && !/^\s*[-*+]\s+\[.\]/.test(raw[j]) && !Schedule.nest(raw.slice(0, last + 1), j).time) {
                const indent = raw[j].match(/^\s*/)[0];
                for (let k = j; k <= last; k++) {
                    if (!raw[k].trim()) continue;
                    found.add(k);
                    text.push(raw[k].startsWith(indent) ? raw[k].slice(indent.length) : raw[k].trimStart());
                }
            }
            j = last + 1;
        }
        return { at: found, text };
    }

    // `content` (a note) with `notes` at the end of its `## Notes`, before the next heading, as one list with what's
    // there (Brian, 11/24: no dates); with no such heading, one is added at the end of the note, a blank line after
    // it. A CRLF note keeps its line endings.
    /** @param {string} content @param {string[]} notes @returns {string} */
    static intoNotes(content, notes) {
        const cr = content.includes("\r\n") ? "\r" : "";
        const lines = content.split("\n");
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        const { hidden } = plainday.TimeReport.scan(raw);
        const start = plainday.CalendarSync.afterFrontmatter(lines);
        const heading = (/** @type {number} */ i) => !hidden[i] && /^#{1,6}\s/.test(raw[i]);
        const block = notes.map((l) => l + cr);
        // The note's lines up to `e`, the last of them with its line break
        const head = (/** @type {number} */ e) => lines.slice(0, e).map((l, i) => (i === e - 1 && cr && !l.endsWith(cr) ? l + cr : l));
        const h = raw.findIndex((l, i) => i >= start && heading(i) && /^#{1,6}\s+notes\s*$/i.test(l));
        if (h === -1) {
            let e = lines.length;
            while (e > start && !raw[e - 1].trim()) e--;
            return [...head(e), ...(e > start ? [cr] : []), `## Notes${cr}`, cr, ...block, ""].join("\n");
        }
        let next = h + 1;
        while (next < raw.length && !heading(next)) next++;
        let e = next;
        while (e > h + 1 && !raw[e - 1].trim()) e--;
        const add = [...(e === h + 1 ? [cr] : []), ...block];
        if (next === raw.length) return [...head(e), ...add, ""].join("\n");
        return [...head(e), ...add, cr, ...lines.slice(next)].join("\n");
    }

    // `content` (a note) with `notes` under its checklist line ending in task `id`, after what's under it already,
    // one level in (as its own nested lines are indented, else a tab). Null when the note has no such line.
    /** @param {string} content @param {string} id @param {string[]} notes @returns {string | null} */
    static underLine(content, id, notes) {
        const T = plainday.TaskIds.constructor, want = id.toLowerCase();
        const lines = content.split("\n");
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        const { hidden } = plainday.TimeReport.scan(raw);
        const at = raw.findIndex((l, i) => !hidden[i] && T.CHECKBOX.test(l) && T.idOf(l)?.toLowerCase() === want);
        if (at === -1) return null;
        const cr = content.includes("\r\n") ? "\r" : "";
        const { end } = Schedule.nest(lines, at);
        const indent = raw[at].match(/^\s*/)[0];
        const child = raw.slice(at + 1, end + 1).find((l) => l.trim())?.match(/^\s*/)[0];
        const inner = child && child.length > indent.length ? child : `${indent}\t`;
        if (cr && !lines[end].endsWith(cr)) lines[end] += cr;
        const last = end === lines.length - 1;
        lines.splice(end + 1, 0, ...notes.map((l, i) => inner + l + (last && i === notes.length - 1 ? "" : cr)));
        return lines.join("\n");
    }

    // Whether the nest under line `at` of `lines` (to `end`) holds a nested task's day [>] line (TaskIds.isDayLine,
    // OBS-254), or one finished there (OBS-353), which keeps its parent on its day. An open nested task ending in
    // an ID doesn't: it goes with its parent, a subtask open under its task again (OBS-364) or a block ID of your own.
    /** @param {string[]} lines @param {number} at @param {number} end @returns {boolean} */
    static holdsDayLine(lines, at, end) {
        const T = plainday.TaskIds.constructor;
        for (let k = at + 1; k <= end; k++) if (!" /".includes(lines[k].match(T.CHECKBOX)?.[1] ?? "?") && T.isDayLine(lines, k)) return true;
        return false;
    }

    // `content` (a note) with `newLines`, a subtask sent through it and what goes with it, at the left edge where
    // its subtasks are (OBS-254). In a log (`log`), at the end of the first list under its `## Follow-ups`, where a
    // log's action items are, or right under that heading when it has none; with no such heading, one is added at
    // the end. In a task note or a plain note, at the end of its first checklist at the left edge; with none, a new
    // one goes just above the first heading after the properties, or at the end. A note with nothing after its
    // properties gets them right under them. A CRLF note keeps its line endings.
    /** @param {string} content @param {string[]} newLines @param {{ log?: boolean }} [options] @returns {string} */
    static intoNote(content, newLines, { log = false } = {}) {
        const cr = content.includes("\r\n") ? "\r" : "";
        const lines = content.split("\n");
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        const { hidden } = plainday.TimeReport.scan(raw);
        const block = newLines.map((l) => l + cr);
        const start = plainday.CalendarSync.afterFrontmatter(lines);
        const heading = (/** @type {number} */ i) => !hidden[i] && /^#{1,6}\s/.test(raw[i]);
        // The last line of the list that starts at line i: list items and the lines nested under them
        const listEnd = (/** @type {number} */ i) => {
            let last = i;
            for (let j = i + 1; j < raw.length && raw[j].trim() && !heading(j) && (/^\s/.test(raw[j]) || /^[-*+]\s/.test(raw[j])); j++) last = j;
            return last;
        };
        const insert = (/** @type {number} */ at, /** @type {string[]} */ add) => {
            if (at === lines.length && at > 0 && cr && !lines[at - 1].endsWith(cr)) lines[at - 1] += cr;
            lines.splice(at, 0, ...add);
            return lines.join("\n");
        };
        // At the end: after a blank line, unless the note has nothing after its properties
        const atEnd = (/** @type {string[]} */ add) => {
            let e = lines.length;
            while (e > start && !raw[e - 1].trim()) e--;
            lines.splice(e);
            const body = e > start;
            if (e > 0 && cr && !lines[e - 1].endsWith(cr)) lines[e - 1] += cr;
            return [...lines, ...(body ? [cr] : []), ...add, ""].join("\n");
        };
        if (log) {
            const h = raw.findIndex((l, i) => i >= start && heading(i) && /^#{1,6}\s+follow-ups\s*$/i.test(l));
            if (h === -1) return atEnd([`## Follow-ups${cr}`, cr, ...block]);
            for (let i = h + 1; i < raw.length && !heading(i); i++) if (!hidden[i] && /^[-*+]\s/.test(raw[i])) return insert(listEnd(i) + 1, block);
            return insert(h + 1, [cr, ...block, ...(raw[h + 1]?.trim() ? [cr] : [])]);
        }
        const first = raw.findIndex((l, i) => i >= start && !hidden[i] && /^[-*+]\s+\[.\]/.test(l));
        if (first !== -1) return insert(listEnd(first) + 1, block);
        const h = raw.findIndex((l, i) => i >= start && heading(i));
        if (h !== -1) return insert(h, [...(h > start && raw[h - 1].trim() ? [cr] : []), ...block, cr]);
        return atEnd(block);
    }

    // A task line's name for a notice: its text, without checkbox, links that end it, or ID
    /** @param {string} line @returns {string} */
    nameOf(line) {
        return plainday.TimeReport.taskText(line.replace(/^\s*[-*+]\s+/, ""));
    }

    // The editor's lines, as an array
    /**
     * @param {Pick<Editor, "lineCount" | "getLine"> & Partial<Pick<Editor, "getValue">>} editor
     * @returns {string[]}
     */
    static editorLines(editor) {
        return editor.getValue ? editor.getValue().split("\n") : Array.from({ length: editor.lineCount() }, (_, n) => editor.getLine(n));
    }

    // Where a date (DatePrompt's result) sends a line: { path, unit, kind, label, link(), ensure() }.
    // A day is its daily note; a week, a month or a year its periodic note, named and filed the way
    // JumpToDate finds it, and made from its template the same way when it doesn't exist yet. `label`
    // is its short name ("10/2", "Wk of 10/4", "Oct. 2026", "2027"), `link()` the forward mark's link.
    /**
     * @param {DateResult} result
     * @param {WeekRules} rules
     * @returns {Destination}
     */
    destination(result, rules) {
        const { unit, m } = result;
        if (unit === "day") {
            const path = this.dailyNotePath(m);
            const label = plainday.Dates.day(m);
            const name = path.split("/").pop().replace(/\.md$/, "");
            // By its path when another note has its name, as for a week or a month
            const linktext = () => plainday.AddTaskNote.linktextFor({ path, basename: name });
            return { path, unit, kind: "daily", label, linktext, link: () => `[[${name}|${label}]]`, ensure: () => this.ensureDailyNote(path) };
        }
        const jump = plainday.JumpToDate;
        // Where PeriodicNotes puts it, as Jump to date's target() says, read here without the check
        // target() makes for CalNav (OBS-339): CheckOff reaches this on its own, which no setting stops
        const target = plainday.PeriodicNotes.where(unit, result.date, rules);
        // An ISO week's note starts on Monday, whatever day the locale starts weeks on
        const label = Schedule.periodLabel(result, { weekStart: jump.isoWeeks(rules) ? 1 : rules.weekStart, ...jump.monthNames(rules) });
        const linktext = () => plainday.AddTaskNote.linktextFor({ path: target.path, basename: target.name });
        return {
            path: target.path, unit, kind: target.kind, label, linktext,
            // By its path when another note has its name, so the link can't land on that one
            link: () => {
                const text = linktext();
                return text === label ? `[[${text}]]` : `[[${text}|${label}]]`;
            },
            ensure: async () => app.vault.getFileByPath(target.path) ?? plainday.PeriodicNotes.ensure(unit, result.date),
        };
    }

    // Whether block ID `id` on a line of `srcFile` belongs to another task (spec section 4, default 10):
    // other lines carry it (`lines`, from gather), and none of them is in a periodic note or is a sent line
    // ([>], [x], [-]), as when a hand-made ID repeats; or, while no sent line carries it, one of them is
    // open in a periodic note, since the line being forwarded is its task's open line and a task has one.
    // A sent line with the ID says it's this task's: a second open line is then a copy (or a click turned
    // a [>] back), which keeps the ID so the checks list it.
    /** @param {TaskLine[] | null} lines @param {TFile} srcFile @returns {boolean} */
    foreignId(lines, srcFile) {
        const tasks = plainday.TaskIds;
        const others = (lines ?? []).filter((l) => l.file.path !== srcFile.path);
        const periodic = (/** @type {TaskLine} */ l) => tasks.kindOf(l.file) !== "other";
        const sent = others.some((l) => ">xX-".includes(l.task));
        return (!sent && others.some((l) => periodic(l) && " /".includes(l.task))) || (others.length > 0 && !others.some((l) => periodic(l) || ">xX-".includes(l.task)));
    }

    // The notes `text` (a line) links, as found from `from`: a moving line's own notes, its source among
    // them, which a lookup reads whatever the cache says (OBS-181)
    /**
     * @param {string | null | undefined} text
     * @param {string} from
     * @returns {(TFile | null)[]}
     */
    linkedNotes(text, from) {
        return [...(text ?? "").matchAll(/\[\[([^\]|#]+)/g)].map((m) => app.metadataCache.getFirstLinkpathDest(m[1].trim(), from));
    }

    // Rewrites `file` with `fn(text) → text`: through its editor when it's open in one, changing only
    // the span that differs so the editor keeps its cursor and folds, else through the vault (OBS-181). Only an
    // editor in editing view: one in reading view still has an editor, but an edit there never reaches the file
    // (as ToggleTimeEntry found, 2026-09-15). Each write is told to Undo, which records it for ⌘Z while a command
    // that keeps a record runs (OBS-390).
    /**
     * @param {TFile} file
     * @param {(text: string) => string} fn
     * @returns {Promise<string>}
     */
    async rewrite(file, fn) {
        const view = app.workspace.getLeavesOfType("markdown").map((l) => /** @type {MarkdownView} */ (l.view)).find((v) => v?.file?.path === file.path && v.editor && (v.getMode?.() ?? "source") === "source");
        plainday.TaskIds?.touched?.(file);
        if (!view) {
            return app.vault.process(file, (text) => {
                const out = fn(text);
                plainday.Undo?.wrote?.(file, text, out);
                return out;
            });
        }
        const before = view.editor.getValue(), after = fn(before);
        if (after === before) return after;
        plainday.Undo?.wrote?.(file, before, after);
        let s = 0;
        while (s < before.length && s < after.length && before[s] === after[s]) s++;
        let e = 0;
        while (e < before.length - s && e < after.length - s && before[before.length - 1 - e] === after[after.length - 1 - e]) e++;
        // Never split an emoji's two halves
        if (s > 0 && /[\uDC00-\uDFFF]/.test(before[s] ?? "")) s--;
        if (e > 0 && /[\uD800-\uDBFF]/.test(before[before.length - e - 1] ?? "")) e--;
        view.editor.replaceRange(after.slice(s, after.length - e), view.editor.offsetToPos(s), view.editor.offsetToPos(before.length - e), Schedule.ORIGIN);
        return after;
    }

    // Points the forward date on a task's source lines (`sources`, from TaskIds.gather), its sent lines in notes
    // that aren't periodic notes, at `dest`, where its open line is now (OBS-181). Only a sent line still ending in
    // the task's ID changes, and an older breadcrumb in front of it comes off (TaskIds.setForwardIn). `reopen` sets
    // a finished one to [>]; `mark` ("x" or "-") finishes each one instead (CheckOff, OBS-232). A periodic note
    // among them is passed by: a day's [>] lines name where the task went from there, and follow only when that day
    // loses the task's line (followDay, OBS-354).
    /**
     * @param {string} id
     * @param {Destination} dest
     * @param {{ file: TFile }[]} sources
     * @param {{ reopen?: boolean, mark?: string | null }} [options]
     * @returns {Promise<void>}
     */
    async followForward(id, dest, sources, { reopen = false, mark = null } = {}) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        const link = T.forwardLink(dest.linktext(), dest.label, id);
        for (const file of new Map(sources.filter((s) => tasks.kindOf(s.file) === "other").map((s) => [s.file.path, s.file])).values()) {
            try {
                await this.rewrite(file, (text) => T.setForwardIn(text, id, link, { reopen, mark }).text);
            } catch (e) {
                console.error(`Schedule: couldn't update the forward date in ${file.path}`, e);
            }
        }
    }

    // The task's [>] lines on days (`kept`, whereIs's) whose forward date names `left`, the periodic note its line
    // has just left whole, pointed at `dest`, where it went from there (OBS-354). A day's date names the day the
    // task went to from that day, so walking the dates from the first day retraces the work; it changes only when
    // the note it names loses the task's line. Every other day's date stays as it is, and its note isn't written.
    /**
     * @param {string} id
     * @param {Destination} dest
     * @param {TFile} left
     * @param {{ file: TFile, text: string }[]} kept
     * @returns {Promise<void>}
     */
    async followDay(id, dest, left, kept) {
        const T = plainday.TaskIds.constructor;
        const link = T.forwardLink(dest.linktext(), dest.label, id);
        const namesLeft = (/** @type {string} */ linkpath, /** @type {string} */ from) => app.metadataCache.getFirstLinkpathDest(linkpath, from)?.path === left.path;
        // Only the days with a line naming it, as the lines were read
        const naming = kept.filter((s) => { const fwd = T.forwardOf(s.text); return !!fwd && this.isDailyNote(s.file) && namesLeft(fwd.linkpath, s.file.path); });
        for (const file of new Map(naming.map((s) => [s.file.path, s.file])).values()) {
            const names = (/** @type {string} */ linkpath) => namesLeft(linkpath, file.path);
            try {
                await this.rewrite(file, (text) => T.setForwardIn(text, id, link, { names }).text);
            } catch (e) {
                console.error(`Schedule: couldn't update the forward date in ${file.path}`, e);
            }
        }
    }

    // An older sent line (its date in front): its open line on that day is the one checklist line there,
    // with no ID, with the same title, that names this note (a ⭕ or 🗃️ for a project or area note,
    // else a 📝). With exactly one, both get the task's ID (`own`, the line's own block ID, else a fresh
    // one) and this line its forward date at the end, and the ID comes back. With none open there, the one [>] line
    // there of that title naming this note, when it ends in an ID already (it was worked on and forwarded
    // since), gives this line its ID instead, unless this line has another of its own, and the forward date points
    // where the task is now (its open line's note, or its done line's): reschedule then finds the task's
    // open line by it. Otherwise null, and the line is sent as a first send would
    // (OBS-181). The upgrade stays even if the date prompt is then dismissed: it only rewrites the line
    // as it is now.
    /**
     * @param {Editor} editor
     * @param {TFile} srcFile
     * @param {number} lineNum
     * @param {string} lineText
     * @param {string | null} [own]
     * @returns {Promise<string | null>}
     */
    async adopt(editor, srcFile, lineNum, lineText, own = null) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        const old = T.oldForward(lineText);
        const day = app.metadataCache.getFirstLinkpathDest(old.linkpath, srcFile.path);
        if (!day) return null;
        const title = T.title(lineText), name = srcFile.basename.toLowerCase();
        if (!title) return null;
        const lines = (await tasks.readNow(day)).split("\n");
        // A line nested under another is a sub-task (rule 5): never the task's line (isTop, below)
        const ours = (/** @type {string} */ l) => T.title(l) === title && [...l.matchAll(/\[\[([^\]|#]+)/g)].some((m) => m[1].split("/").pop().trim().toLowerCase() === name);
        const matches = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => /^\s*[-*+]\s+\[[ /]\]/.test(l) && !T.idOf(l) && ours(l) && T.isTop(lines, i));
        const sent = matches.length ? [] : lines.filter((l, i) => /^\s*[-*+]\s+\[>\]/.test(l) && T.idOf(l) && ours(l) && T.isTop(lines, i));
        let /** @type {string} */ id, link = null;
        if (matches.length === 1) {
            id = own ?? tasks.freshId();
            const { l, i } = matches[0];
            await this.rewrite(day, (t) => { const ls = t.split("\n"); if (ls[i] === l) ls[i] = T.withId(l, id); return ls.join("\n"); });
            if (this.isDailyNote(day)) await plainday.RefoldDailyNotes?.onLeave?.(day);
        } else if (sent.length === 1 && (!own || own.toLowerCase() === T.idOf(sent[0]).toLowerCase())) {
            id = T.idOf(sent[0]);
            const now = (await tasks.gather(id, [day])).filter((l) => tasks.kindOf(l.file) !== "other");
            const at = now.find((l) => l.task === " " || l.task === "/") ?? now.find((l) => "xX-".includes(l.task));
            if (at) link = this.forwardTo(at.file, id);
        } else return null;
        // An ID the line had that isn't the task's comes off first, so the task's is the one it ends in
        const kept = T.withForward(T.withId(T.withoutId(old.line), id), link ?? T.forwardLink(old.linkpath, old.label, id));
        editor.replaceRange(kept, { line: lineNum, ch: 0 }, { line: lineNum, ch: lineText.length }, Schedule.ORIGIN);
        // Its editor saves this edit only in a moment, so the next lookup reads the note itself
        tasks.touched(srcFile);
        return id;
    }

    // Schedule on a line that was already sent or forwarded (OBS-181): the task's line on a periodic note moves
    // to the date picked, as Schedule would move it from its own note, and the forward date on the task's
    // source lines follows. That line is its open line, or, with none, its done or canceled one, which
    // reopens (rule 13). The prompt says where the task is now. A day that already has one of its [>], done or
    // canceled lines gets that line reopened. With no line on a periodic note (deleted by hand), a fresh copy
    // goes. The destination is written first and the line taken out last, so a write that fails can't lose
    // the task. `lines` are the task's lines when the caller has them (gather); `restore` is where the status
    // of a source clicked back to [ ] (or ticked) is, set to [>] again once the move goes ahead, or when it's
    // refused (while the line is as it was). `named`: the task's name, for the notice, when run from under it.
    // A subtask whose only line on a periodic note is the one under its task on its day (whereIs's `under`) is
    // there, open or finished, and goes from there (moveTask).
    /**
     * @param {{ editor: Editor, srcFile: TFile, lineNum: number, lineText: string, id: string, lines?: TaskLine[] | null, restore?: number | null, named?: string | null }} from
     * @returns {Promise<void>}
     */
    async reschedule({ editor, srcFile, lineNum, lineText, id, lines: given = null, restore = null, named = null }) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        const fwd = T.forwardOf(lineText);
        const pointed = fwd ? app.metadataCache.getFirstLinkpathDest(fwd.linkpath, srcFile.path) : null;
        const lines = given ?? await tasks.gather(id, [pointed]);
        const { open: top, done: finished, under } = this.whereIs(lines);
        const open = top ?? (under && " /".includes(under.task) ? under : null), done = finished ?? (open ? null : under);
        const rules = plainday.DatePrompt.weekRules();
        const jump = plainday.JumpToDate;
        const title = open ? `Scheduled for ${this.labelOf(open.file)}. Move it to`
            : done ? `${done.task === "-" ? "Canceled" : "Done"} on ${this.labelOf(done.file)}. Reopen it on` : "Schedule for";
        await plainday.DatePrompt.open(title, async (result, modal) => {
            const dest = this.destination(result, rules);
            modal.close();
            const moved = await this.moveTask({ editor, srcFile, lineNum, lineText, id, lines, restore, named, dest });
            // A line here whose forward date now names the new day shows what happened, so the plain "Moved to" isn't said
            // (Brian, 11/28); a reopened line, a refusal or a failure is. An earlier day's line keeps naming the day the
            // task went to from there (OBS-354), so it's said then.
            const now = editor.getLine(lineNum) ?? "";
            const shown = T.idOf(now)?.toLowerCase() === id.toLowerCase() ? T.forwardOf(now) : null;
            const shows = !!shown && app.metadataCache.getFirstLinkpathDest(shown.linkpath, srcFile.path)?.path === dest.path;
            if (!moved.said && !(moved.quiet && shows)) new Notice(moved.notice);
        }, {
            periods: true,
            name: (text) => jump.fromName(text, rules, { ahead: true }),
            label: (r) => (r.unit === "week" ? jump.periodName(r, rules) : null),
        })?.settled;
    }

    // Where task `id` is, among `lines` (its lines, from gather): { open, done, current, sources, kept }. `open`:
    // its open line in a periodic note; `done`: with none, its done or canceled line there, since scheduling a
    // finished task reopens it (rule 13); `current`: whichever of the two it has; `sources`: its sent lines
    // outside the periodic notes ([>], or done or canceled once finished); `kept`: its [>] lines on days, at the
    // left edge or nested (a day's [>] line, OBS-254), each naming where the task went from there (followDay,
    // OBS-354), and never reopened here; `under`: with no `current`, a subtask's line under its task on its day,
    // open there or else finished there (OBS-353, OBS-364), where the subtask then is. It isn't `current`: it never
    // leaves its task, and becomes its day's [>] line again once the subtask goes on (reopenFinished).
    /**
     * @param {TaskLine[]} lines
     * @returns {{ open: TaskLine | null, done: TaskLine | null, current: TaskLine | null, sources: TaskLine[], kept: TaskLine[], under: TaskLine | null }}
     */
    whereIs(lines) {
        const tasks = plainday.TaskIds;
        const periodic = (/** @type {TaskLine} */ l) => !l.sub && tasks.kindOf(l.file) !== "other";
        const open = lines.find((l) => " /".includes(l.task) && periodic(l)) ?? null;
        const done = open ? null : lines.find((l) => "xX-".includes(l.task) && periodic(l)) ?? null;
        const kept = lines.filter((l) => l.sub || (l.task === ">" && tasks.kindOf(l.file) === "day"));
        const under = open || done ? null : lines.find((l) => l.sub && " /".includes(l.task)) ?? lines.find((l) => l.sub && "xX-".includes(l.task)) ?? null;
        return { open, done, current: open ?? done, sources: lines.filter((l) => !l.sub && !periodic(l) && ">xX-".includes(l.task)), kept, under };
    }

    // Moves task `id`'s open line (or, with none, its done or canceled line, which reopens) to `dest`
    // (destination()), as Schedule does from its prompt, and points its forward dates there: the move reschedule
    // and CheckOff share (OBS-232). The destination is written first and the line taken out last, so a write that
    // fails can't lose the task. With no line on a periodic note (deleted by hand), a fresh copy goes.
    // `lines`: the task's lines (gather), read before the prompt. `restore`, with `editor`, `srcFile`, `lineNum`
    // and `lineText`: a source clicked back to [ ] (reschedule). A subtask open or finished under its task on its day
    // (whereIs's `under`, OBS-353, OBS-364) has no line on a periodic note to take out: a fresh copy goes, as a line
    // sent from its task's note, and that line becomes its day's [>] line again, naming `dest` (reopenFinished). Under
    // its task in a week, a month or a year, that line goes itself, with what's under it, as a line sent from its
    // task's note, since a period keeps nothing of a line that leaves it (OBS-380). Onto that same note, nothing
    // moves: a finished one opens where it is. A refusal writes nothing. Returns { ok, notice, reopened, moved, from }: what Schedule says, whether a line on `dest` was
    // reopened, "moved" or "forwarded" (null when nothing moved), and the note the line came from.
    /**
     * @param {{ editor?: Editor | null, srcFile?: TFile | null, lineNum?: number | null, lineText?: string | null, id: string, lines: TaskLine[], restore?: number | null, named?: string | null, dest: Destination }} move
     * @returns {Promise<MoveResult>}
     */
    async moveTask({ editor = null, srcFile = null, lineNum = null, lineText = null, id, lines, restore = null, named = null, dest }) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        // Its sent lines in notes name where it is now; its [>] lines on days, where it went from each (OBS-354)
        const { open, done, current, sources, kept, under } = this.whereIs(lines);
        const fromSource = !!srcFile && tasks.kindOf(srcFile) === "other";
        const none = { reopened: false, moved: null, from: null };
        // A source clicked back to [ ] is a sent line still when nothing moves: its [>] comes back, while
        // it's the line it was. True when it did.
        const putBack = () => {
            if (restore === null || editor.getLine(lineNum) !== lineText) return false;
            editor.replaceRange(">", { line: lineNum, ch: restore }, { line: lineNum, ch: restore + 1 }, Schedule.ORIGIN);
            tasks.touched(srcFile);
            return true;
        };
        const refuse = (/** @type {string} */ notice) => { putBack(); return { ok: false, notice, ...none }; };
        // A subtask's line under its task in a week, a month or a year leaves it, with what's under it (OBS-380)
        const lifted = !current && !!under && !this.isDailyNote(under.file) ? under : null;
        // A fresh copy needs the line it's made from: the line Schedule ran on, else the subtask's line under its task
        const base = lifted?.text ?? lineText ?? under?.text ?? null;
        if (!current && base === null) return refuse("This task's line is gone, so nothing was moved");
        const started = await this.started(lines);
        const forward = T.forwardLink(dest.linktext(), dest.label, id);
        if (!current && under && dest.path === under.file.path) {
            // A subtask under its task on that day is there already: a finished one opens where it is (OBS-364)
            const back = putBack();
            const sent = back ? [...sources, { file: srcFile }] : sources;
            if (" /".includes(under.task)) {
                await this.followForward(id, dest, sent);
                return { ok: true, notice: `Already on ${dest.label}`, ...none };
            }
            const nested = (/** @type {string[]} */ ls) => (ls[under.line]?.replace(/\r$/, "") === under.text ? under.line : ls.findIndex((l) => l.replace(/\r$/, "") === under.text));
            if (nested((await tasks.readNow(under.file)).split("\n")) === -1) return { ok: false, notice: "The task's line changed before it could be reopened, so it wasn't", ...none };
            await this.rewrite(under.file, (t) => {
                const ls = t.split("\n"), at = nested(ls);
                if (at !== -1) ls[at] = ls[at].replace(/\[(.)\]/, `[${started ? "/" : " "}]`);
                return ls.join("\n");
            });
            await this.followForward(id, dest, sent, { reopen: true });
            return { ok: true, notice: Schedule.said({ reopened: true, named, label: dest.label }), ...none, reopened: true };
        }
        if (current && dest.path === current.file.path) {
            // Its task is on that day. And a forward date that says otherwise (the line moved there by hand)
            // points there now. A done or canceled line there reopens where it is.
            const back = putBack();
            const sent = back ? [...sources, { file: srcFile }] : sources;
            if (done) {
                await this.rewrite(done.file, (t) => {
                    const ls = t.split("\n"), at = Schedule.taskLine(ls, id, "xX-");
                    return at === -1 ? t : Schedule.reopenIn(t, id, [ls[at].trimStart()], { started });
                });
                await this.followForward(id, dest, sent, { reopen: true });
                await this.reopenFinished(id, lines, [done.file], forward);
                await this.fillDeadline(done.text, done.file);
                return { ok: true, notice: Schedule.said({ reopened: true, named, label: dest.label }), ...none, reopened: true };
            }
            await this.followForward(id, dest, sent);
            return { ok: true, notice: `Already on ${dest.label}`, ...none };
        }
        // A source clicked back to [ ] is set to [>] again below, so it must still be the line it was
        if (restore !== null && editor.getLine(lineNum) !== lineText) return { ok: false, notice: "The line changed before it could be scheduled, so it wasn't", ...none };
        // The task's line on that day, read as that note is now and found by the ID among its top lines,
        // since the prompt may have been open a while: a [>], done or canceled line is reopened; an open
        // one means the task is there already
        const destFile = app.vault.getFileByPath(dest.path);
        const there = destFile ? await this.taskLineIn(destFile, id) : null;
        if (there && " /".includes(there.task)) return refuse(`This task is already open on ${dest.label}`);
        // What meets on that day (OBS-373): the task's subtasks, read from the nests under its lines, and the task of a
        // subtask
        const subs = await this.subtasksOf(await this.nestsOf(lines));
        const pairs = Schedule.pairs(id, subs, destFile ? await this.taskOf(lines) : null);
        // A [>] line left on its day names where the task went from there (OBS-354): `forward`. The notes under it
        // go into `place`, once that's known (OBS-211).
        /** @type {NotesPlace | null} */
        let place = null, /** @type {string | null} */ notesStay = null;
        const taken = (/** @type {string} */ text) => {
            const ls = text.split("\n");
            const at = Schedule.taskLine(ls, id, open ? " /" : "xX-");
            return at === -1 ? null : { at, before: ls, ...Schedule.leaveBehind(ls, at, { daily: this.isDailyNote(current.file), started, forward, notes: !!place }) };
        };
        // That line, found again by its text as its note is now, and its nest: the note's lines without them, and the
        // lines under it (indent taken off)
        const lift = (/** @type {string} */ text) => {
            const ls = text.split("\n"), raw = ls.map((l) => l.replace(/\r$/, ""));
            const at = raw[lifted.line] === lifted.text ? lifted.line : raw.indexOf(lifted.text);
            if (at === -1) return null;
            const { end } = Schedule.nest(ls, at), indent = raw[at].match(/^\s*/)[0];
            const under = raw.slice(at + 1, end + 1).filter((l) => l.trim()).map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()));
            return { nest: raw.slice(at, end + 1).join("\n"), lines: [...ls.slice(0, at), ...ls.slice(end + 1)], under };
        };
        const liftPlan = lifted ? lift(await tasks.readNow(lifted.file)) : null;
        if (lifted && !liftPlan) return refuse("The task's line changed before it could be moved, so it wasn't");
        let outgoing, moved = lifted ? "moved" : "forwarded", /** @type {{ at: number, before: string[] } & LeftBehind | null} */ plan = null;
        if (current) {
            plan = taken(await tasks.readNow(current.file));
            if (!plan) return refuse("The task's line changed before it could be moved, so it wasn't");
            // Its line stays on its day with notes under it: they go into its note, made first if it has none and
            // wasn't sent from a note, as Add note makes one, asking what it asks. Stopped there, nothing moves.
            if (plan.moved === "forwarded" && Schedule.notesOf(plan.before, plan.at, plan.end).text.length) {
                // A source clicked back to [ ] is its sent line still (set to [>] again below)
                const sent = restore !== null ? [...sources, { file: srcFile }] : sources;
                place = this.notesPlace(plan.before[plan.at].replace(/\r$/, ""), current.file, sent);
                if (place.make) {
                    const note = await plainday.AddTaskNote.noteForLine(current.file, plan.at);
                    if (!note) return { ...refuse(""), said: true };
                    // Its line has the note's 📝 now; the note Add note linked may be one Schedule doesn't write in
                    const again = taken(await tasks.readNow(current.file));
                    place = again ? this.notesPlace(again.before[again.at].replace(/\r$/, ""), current.file, []) : null;
                    if (!place || place.make || (place.note && place.note.path !== note.path)) return refuse("The task's line changed before it could be moved, so it wasn't");
                }
                notesStay = place.stays ? this.notesStayed(place.stays, current.file) : null;
                if (notesStay) place = null;
                // Planned again either way: with its notes taken out, or its line as Add note left it
                plan = taken(await tasks.readNow(current.file));
                if (!plan) return refuse("The task's line changed before it could be moved, so it wasn't");
            }
            ({ outgoing, moved } = plan);
        } else {
            // A fresh copy: from a note, as a first send makes it; from a day's [>] line, that line, open.
            // An older line's breadcrumb stays behind.
            const body = T.withoutId(T.withForward((T.oldForward(base)?.line ?? base).replace(/^\s*[-*+]\s+\[.\]\s*/, ""), null));
            // From a subtask's line under its task (`under`), which carries no ⭕ or ↗: as a line sent from its task's
            // note, which holds its line. From one of its [>] lines at the left edge of a day, that line as it is.
            const via = under && /^\s/.test(base) ? sources[0]?.file ?? null : null;
            const fresh = `- [${under?.task === "/" ? "/" : " "}] ${body}`;
            // From a week, a month or a year it's that line itself, so what's under it goes too (OBS-380)
            outgoing = [lifted && via ? this.sentLine(`${fresh} ^${id}`, via) : fromSource ? this.sentLine(`${fresh} ^${id}`, srcFile) : via ? this.sentLine(`${fresh} ^${id}`, via) : T.withId(fresh, id), ...(liftPlan?.under ?? [])];
        }
        let file;
        try {
            file = await dest.ensure();
        } catch (err) {
            console.error(err);
            return refuse(`Couldn't make the ${dest.kind} note, so nothing was scheduled — check console`);
        }
        // Its notes into its note before anything moves, and off its day last (OBS-211)
        if (place && plan?.notes.length) {
            try {
                await this.putNotes(place, id, plan.notes);
            } catch (err) {
                console.error(err);
                return refuse(`Couldn't write to ${place.note.basename}, so nothing was scheduled — check console`);
            }
        }
        try {
            // Reopened there (as in invoke), or in as usual when that line is gone by now
            const reopened = there ? await this.reopen(file, id, outgoing, { started, pairs }) : false;
            let said = null;
            if (!reopened) {
                const before = await tasks.readNow(file);
                const prevFolds = this.captureFolds(file, before.split("\n").length);
                const { content, at, count, item, map } = await this.appendToTopChecklist(file, outgoing, pairs);
                await this.semiFold(file, content, prevFolds, at, count, item, map);
                tasks.touched(file);
            }
            if (current) {
                // Only while the task's lines there are as they were read: a sub-task added meanwhile isn't lost
                const nest = (/** @type {{ at: number, before: string[] } & LeftBehind} */ p) => p.before.slice(p.at, p.end + 1).join("\n");
                let changed = false;
                await this.rewrite(current.file, (t) => {
                    const p = taken(t);
                    if (!p || nest(p) !== nest(plan)) { changed = true; return t; }
                    return p.lines.join("\n");
                });
                if (changed) said = `The task changed while it was scheduled: it's on ${dest.label} now, so take it out of ${this.labelOf(current.file)} by hand`;
                else if (this.isDailyNote(current.file)) await plainday.RefoldDailyNotes?.onLeave?.(current.file);
            }
            if (lifted) {
                // Only while its line and what's under it are as they were read
                let changed = false;
                await this.rewrite(lifted.file, (t) => {
                    const p = lift(t);
                    if (!p || p.nest !== liftPlan.nest) { changed = true; return t; }
                    return p.lines.join("\n");
                });
                if (changed) said = `The task changed while it was scheduled: it's on ${dest.label} now, so take it out of ${this.labelOf(lifted.file)} by hand`;
            }
            // The note its line left: a week, a month or a year it was under its task in, or its own line's note
            const left = current?.file ?? lifted?.file ?? null;
            // A source clicked back to [ ] is a sent line again, now that the task has moved, while it's the line it was
            if (restore !== null && editor.getLine(lineNum) === lineText) editor.replaceRange(">", { line: lineNum, ch: restore }, { line: lineNum, ch: restore + 1 }, Schedule.ORIGIN);
            await this.followForward(id, dest, restore !== null ? [...sources, { file: srcFile }] : sources, { reopen: true });
            // The note it left whole has no line of the task now: a day's [>] line naming it names where it went (OBS-354)
            if (left && moved === "moved" && !said) await this.followDay(id, dest, left, kept);
            // Its subtasks under it went along: their lines elsewhere name where they are now (OBS-373, OBS-380)
            if (left && !said) await this.followSubtasks(subs, outgoing, dest, left);
            // A subtask's line under its task is its day's [>] line again, naming where it went (OBS-353, OBS-364)
            await this.reopenFinished(id, lines, [left, file], forward);
            await this.fillDeadline(outgoing[0], file);
            const wasDone = !!done || (!!under && "xX-".includes(under.task));
            // Notes that couldn't go into the task's note are still on that day, which nothing else says
            const went = Schedule.said({ reopened: reopened || wasDone, forwarded: moved !== "moved", named, label: dest.label });
            return { ok: !said, notice: said ?? (notesStay ? `${went}. ${notesStay}` : went), quiet: !said && !reopened && !done && !notesStay, reopened: !!reopened, moved, from: left };
        } catch (err) {
            console.error(err);
            return { ok: false, notice: `Couldn't write to the ${dest.kind} note — check console`, ...none };
        }
    }

    // Where `file`, a periodic note, puts a task, as destination() gives it for that day, week, month or year:
    // how CheckOff moves a task onto a note it has (OBS-232). Null for any other note.
    /** @param {TFile} file @returns {Destination | null} */
    destinationOf(file) {
        const rules = plainday.DatePrompt.weekRules();
        if (this.isDailyNote(file)) return this.destination(plainday.DatePrompt.result(/** @type {MomentFn} */ (moment)(file.basename, this.dailyOpts().format, true).format("YYYY-MM-DD"), "day"), rules);
        const unit = this.periodOf(file);
        if (!unit) return null;
        return this.destination(plainday.DatePrompt.result(/** @type {MomentFn} */ (moment)(file.basename, rules.format[unit], rules.locale, true).format("YYYY-MM-DD"), unit), rules);
    }

    // Reopens the [>], done or canceled line ending in `id` in `file` with `outgoing`, the lines moving there
    // (reopenIn), and refreshes a daily note's fold snapshot. False when `file` has no such line any more, and
    // is left as it was, so the caller puts the lines in as usual rather than lose them. `pairs`: a task and its
    // subtasks that meet there, put together in the same write (nestPlaced, OBS-373).
    /**
     * @param {TFile} file
     * @param {string} id
     * @param {string[]} outgoing
     * @param {{ started?: boolean, pairs?: Pair[] }} [options]
     * @returns {Promise<Reopened>}
     */
    async reopen(file, id, outgoing, { started = false, pairs = [] } = {}) {
        // Where that day's time counts, as the report reads it, before and after: the notice says when it changed
        const tr = plainday.TimeReport, index = tr.appIndex();
        const note = { path: file.path, kind: plainday.TaskIds.kindOf(file) };
        const name = (/** @type {string | null} */ path) => (path ? path.split("/").pop().replace(/\.md$/, "") : "no project");
        /** @type {Reopened} */
        let reopened = false;
        await this.rewrite(file, (t) => {
            const before = t.split("\n"), at = Schedule.taskLine(before, id, ">xX-");
            if (at === -1) return t;
            const opened = Schedule.reopenIn(t, id, outgoing, { started });
            const next = Schedule.nestPlaced({ content: opened, at: 0, count: 0, item: 0 }, plainday.TaskIds.kindOf(file) !== "other" ? pairs : []).content;
            // The line is there and already says what the move would write: it's reopened, so no second line goes in
            if (opened === t) { reopened = { counts: null }; return next; }
            const was = tr.lineProject(note, at, before, index), now = tr.lineProject(note, at, opened.split("\n"), index);
            // Only when that day has time logged under the line is there time whose project changed
            reopened = { counts: now !== was && Schedule.nest(before, at).time ? name(now) : null };
            return next;
        });
        if (reopened && this.isDailyNote(file)) await plainday.RefoldDailyNotes?.onLeave?.(file);
        return reopened;
    }

    // Each done or canceled line of a task among `lines` (from gather) in a periodic note, other than in
    // `skip` (files), set to [>]: the task is open elsewhere now (rule 13). With `forward`, the forward date to
    // where it is now, a subtask's line under its task on a day, open or finished there, becomes its day's [>] line
    // again, with that date (OBS-364): every way of sending the subtask on leaves it so.
    /**
     * @param {string} id
     * @param {TaskLine[]} lines
     * @param {(TFile | null | undefined)[]} [skip]
     * @param {string | null} [forward]
     * @returns {Promise<void>}
     */
    async reopenFinished(id, lines, skip = [], forward = null) {
        const tasks = plainday.TaskIds, T = tasks.constructor;
        // Only a task's ID: a block ID of your own on nested lines that were never sent ties nothing together
        const sent = !!forward && T.isTask(lines);
        const ours = (/** @type {TaskLine} */ l) => (l.sub ? sent && l.task !== ">" : "xX-".includes(l.task));
        const files = new Map(lines.filter((l) => ours(l) && tasks.kindOf(l.file) !== "other" && !skip.some((f) => f?.path === l.file.path)).map((l) => [l.file.path, l.file]));
        for (const f of files.values()) {
            try {
                await this.rewrite(f, (t) => T.reopenIn(t, id, { forward: sent && this.isDailyNote(f) ? forward : null }).text);
            } catch (e) {
                console.error(`Schedule: couldn't reopen the task's line in ${f.path}`, e);
            }
        }
    }

    // Whether the task has time logged under any of `lines` (its lines, from gather) in a daily note
    /** @param {TaskLine[]} lines @returns {Promise<boolean>} */
    async started(lines) {
        for (const l of lines) {
            // Time under a day's [>] line is under a nested task, and counts for nothing (OBS-254)
            if (l.sub || !this.isDailyNote(l.file)) continue;
            if (Schedule.nest((await plainday.TaskIds.readNow(l.file)).split("\n"), l.line).time) return true;
        }
        return false;
    }

    // The nest under line `at` of `lines`: { end, time }, its last line (TimeReport.subtreeEnd: blank lines
    // between are passed over) and whether time is logged anywhere in it, as the report reads a line: an entry,
    // a running clock, or a range it lists as a Problem; not a time in a line's text, or a commented-out one.
    // A line's \r is read past.
    /** @param {string[]} lines @param {number} at @returns {{ end: number, time: boolean }} */
    static nest(lines, at) {
        const tr = plainday.TimeReport;
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        const end = tr.subtreeEnd(raw, at);
        const { visible, hidden } = tr.scan(raw.slice(at, end + 1));
        const time = visible.some((v, k) => k > 0 && !hidden[k] && ["entry", "open", "rangeish"].includes(tr.classify(v).kind));
        return { end, time };
    }

    // The lines under line `at` (to `end`) that go when the task moves on with something left behind (OBS-210):
    // each open sub-task ([ ] or [/]) directly under it, with everything under that one, unless time is logged
    // under it. { go, split }: Sets of line indexes. `where` says what the note is, "day" for a daily note, "other"
    // for a note that isn't a periodic note: there, an open sub-task whose own nest holds a line Schedule sent
    // and left in place (holdsDayLine on a day, holdsSent in a note, OBS-264) doesn't go whole, since that line
    // never leaves its note. It's forwarded like its task: its line is in `go`, as it is, and in `split`, to stay as
    // [>] too (leftSent) with what doesn't go, and the lines under it part by the same rule, at any depth. One
    // ending in an ID (a subtask open under its task again, OBS-364) goes whole, as before.
    /**
     * @param {string[]} lines
     * @param {number} at
     * @param {number} end
     * @param {"day" | "other" | null} [where]
     * @returns {{ go: Set<number>, split: Set<number> }}
     */
    static openSteps(lines, at, end, where = null) {
        const tr = plainday.TimeReport, T = plainday.TaskIds.constructor;
        const raw = lines.map((l) => l.replace(/\r$/, ""));
        /** @type {Set<number>} */
        const go = new Set(), /** @type {Set<number>} */ split = new Set();
        const holds = (/** @type {number} */ j, /** @type {number} */ last) => !T.idOf(raw[j]) && (where === "day" ? Schedule.holdsDayLine(raw, j, last) : where === "other" && Schedule.holdsSent(raw, j, last));
        const walk = (/** @type {number} */ from, /** @type {number} */ to) => {
            for (let j = from + 1; j <= to;) {
                if (!raw[j].trim()) { j++; continue; }
                const last = Math.min(tr.subtreeEnd(raw, j), to);
                if (/^\s*[-*+]\s+\[[ /]\]/.test(raw[j]) && !Schedule.nest(raw.slice(0, last + 1), j).time) {
                    if (holds(j, last)) {
                        go.add(j);
                        split.add(j);
                        walk(j, last);
                    } else for (let k = j; k <= last; k++) go.add(k);
                }
                j = last + 1;
            }
        };
        walk(at, end);
        return { go, split };
    }

    // Whether the nest under line `at` of `lines` (to `end`), in a note that isn't a periodic note, holds a nested
    // task Schedule sent on its own and left there (TaskIds.isNestedSent), which never leaves that note
    /** @param {string[]} lines @param {number} at @param {number} end @returns {boolean} */
    static holdsSent(lines, at, end) {
        const T = plainday.TaskIds.constructor;
        for (let k = at + 1; k <= end; k++) if (T.isNestedSent(lines, k)) return true;
        return false;
    }

    // `line`, an open nested task forwarded with its task (openSteps's `split`), as it stays: [>]
    /** @param {string} line @returns {string} */
    static leftSent(line) {
        return line.replace(/\[(.)\]/, "[>]");
    }

    // Line `at` of `lines`, in a periodic note (`daily`: a daily note), as Schedule treats it. From a day, with
    // time logged under it, it stays as [>] and an open copy goes, as [/] since work was done (OBS-210): each line
    // directly under it goes or stays with everything under that line. An open sub-task ([ ] or [/]) goes, unless
    // time is logged under it; everything else stays with the [>] line: time entries, finished sub-tasks, notes.
    // Blank lines don't travel. Otherwise, and from a week, month or year, it goes whole. A done or canceled line
    // moving whole reopens as [/] when the task has time logged (`started`), else [ ]; an open one keeps its box.
    // The [>] line that stays gets `forward`, the forward date to where the task went from that day (OBS-354), and
    // the line that goes carries none, since a task's open line never has one (one clicked back to [ ] by hand
    // can't pass its date on). With `notes`, the notes under a line that stays (notesOf) come off the day too, for
    // the task's note (OBS-211). { lines, outgoing, moved, end, kept, notes }: the note's lines after, the lines
    // that go (indent taken off), "forwarded" or "moved", the nest's last line, what's left in its place, and the
    // notes taken out (indent taken off; none when the line moves whole, since they go with it).
    /**
     * @param {string[]} lines
     * @param {number} at
     * @param {{ daily: boolean, started?: boolean, forward?: string | null, notes?: boolean }} options
     * @returns {LeftBehind}
     */
    static leaveBehind(lines, at, { daily, started = false, forward = null, notes = false }) {
        const T = plainday.TaskIds.constructor;
        const line = lines[at];
        const indent = line.match(/^\s*/)[0];
        const w = Schedule.nest(lines, at);
        const box = line.match(/\[(.)\]/)[1];
        const finished = "xX-".includes(box);
        const out = (/** @type {string} */ l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()).replace(/\r$/, "");
        // The task's own line as it goes: without a forward date
        const going = (/** @type {string} */ l) => (T.forwardOf(l) ? T.withForward(l, null) : l);
        // A nested task's day [>] line keeps its parent on its day, as time does, but no work was done, so the copy
        // keeps its box, a finished one reopening (OBS-254)
        if (daily && (w.time || Schedule.holdsDayLine(lines, at, w.end))) {
            const raw = lines.map((l) => l.replace(/\r$/, ""));
            const { go, split } = Schedule.openSteps(lines, at, w.end, "day");
            const cr = line.endsWith("\r") ? "\r" : "";
            const stays = raw[at].replace(/\[(.)\]/, "[>]");
            const kept = [(forward ? T.withForward(stays, forward) : stays) + cr];
            const taken = notes ? Schedule.notesOf(lines, at, w.end) : { at: new Set(), text: [] };
            for (let k = at + 1; k <= w.end; k++) if ((!go.has(k) || split.has(k)) && !taken.at.has(k) && raw[k].trim()) kept.push(split.has(k) ? Schedule.leftSent(lines[k]) : lines[k]);
            const copy = w.time ? "/" : finished ? (started ? "/" : " ") : box;
            const outgoing = [going(out(line)).replace(/\[(.)\]/, `[${copy}]`), ...[...go].filter((k) => raw[k].trim()).map((k) => out(lines[k]))];
            return { lines: [...lines.slice(0, at), ...kept, ...lines.slice(w.end + 1)], outgoing, moved: "forwarded", end: w.end, kept, notes: taken.text };
        }
        const reopened = (/** @type {string} */ l) => l.replace(/\[(.)\]/, `[${finished ? (started || w.time ? "/" : " ") : box === ">" ? " " : box}]`);
        const children = lines.slice(at + 1, w.end + 1).filter((l) => l.trim());
        return { lines: [...lines.slice(0, at), ...lines.slice(w.end + 1)], outgoing: [reopened(going(out(line))), ...children.map(out)], moved: "moved", end: w.end, kept: [], notes: [] };
    }

    // `text` with the [>], done or canceled line ending in `id`, at the top of its nest, reopened: the line that
    // moved here, `moved[0]`, takes its place, keeping that day's project, 🆓 and entries (keepLinks), and the
    // moved line's text, 🚩 and note link (OBS-181, OBS-193). Its box is [/] when the moved line was, or the task
    // has time logged (`started`, or time under the line), else [ ]. The old line's sub-bullets stay, and the
    // ones that came with it follow.
    /**
     * @param {string} text
     * @param {string} id
     * @param {string[]} moved
     * @param {{ started?: boolean }} [options]
     * @returns {string}
     */
    static reopenIn(text, id, moved, { started = false } = {}) {
        const lines = text.split("\n");
        const at = Schedule.taskLine(lines, id, ">xX-");
        if (at === -1 || !moved.length) return text;
        const indent = lines[at].match(/^\s*/)[0];
        // A CRLF note keeps its line endings
        const cr = lines[at].endsWith("\r") ? "\r" : "";
        const w = Schedule.nest(lines, at);
        const box = moved[0].match(/\[(.)\]/)?.[1] === "/" || started || w.time ? "/" : " ";
        lines[at] = indent + Schedule.keepLinks(moved[0].trimStart().replace(/\[.\]/, `[${box}]`), lines[at].replace(/\r$/, "")) + cr;
        Schedule.putUnder(lines, at, moved.slice(1), indent, cr);
        return lines.join("\n");
    }

    // Puts `incoming`, the lines that came with a task's line (their indent under it kept), under line `at` of
    // `lines`, after what's under it already, each with `indent` (the line's own) and `cr`. An open nested task
    // that was forwarded with its task from here (openSteps's `split`, OBS-264) comes back to its own line: the
    // [>] line under `at` with the same text, no ID and no forward date is open again, as the incoming line is,
    // rather than a second line beside it, and what came under it goes under that line by the same rule.
    /** @param {string[]} lines @param {number} at @param {string[]} incoming @param {string} indent @param {string} cr @returns {void} */
    static putUnder(lines, at, incoming, indent, cr) {
        const T = plainday.TaskIds.constructor, tr = plainday.TimeReport;
        const width = (/** @type {string} */ l) => tr.indentWidth(l);
        for (let i = 0; i < incoming.length;) {
            let j = i + 1;
            while (j < incoming.length && width(incoming[j]) > width(incoming[i])) j++;
            const head = indent + incoming[i], rest = incoming.slice(i + 1, j);
            const { end } = Schedule.nest(lines, at);
            const left = /^\s*[-*+]\s+\[[ /]\]/.test(head) && !T.idOf(head) ? Schedule.leftSent(head) : null;
            let mine = -1;
            if (left) for (let k = at + 1; k <= end && mine === -1; k++) if (lines[k].replace(/\r$/, "") === left && !T.forwardOf(left)) mine = k;
            if (mine === -1) lines.splice(end + 1, 0, ...incoming.slice(i, j).map((c) => indent + c + cr));
            else {
                lines[mine] = head + cr;
                Schedule.putUnder(lines, mine, rest, indent, cr);
            }
            i = j;
        }
    }

    // `line` (moving onto a day) as it reopens `old`, that day's line (rule 13): it takes everything the moving line
    // says, its text, ⭕ or 🗃️, 🆓, 🚩 and note link, since those are the newer word (Brian, 2026-10-26); only the
    // old note link stays when the moving line has none. That day's entries stay under the line and count where the
    // line now says (the report lists a billed one that changed). The note link stays last before the ID.
    /** @param {string} line @param {string} old @returns {string} */
    static keepLinks(line, old) {
        const T = plainday.TaskIds.constructor;
        // Its own note (its 📝) stays when the moving line has none; the ↗ is the moving line's (OBS-208)
        const note = (/** @type {string} */ i) => T.OWN_NOTE.test(i);
        const from = (/** @type {string} */ i) => /\|\s*↗\uFE0F?\s*\]\]$/u.test(i);
        const { text, items } = T.splitRun(line);
        const oldNote = T.splitRun(old).items.find(note);
        if (oldNote && !items.some(note)) {
            const at = items.findIndex(from);
            items.splice(at === -1 ? items.length : at, 0, oldNote);
        }
        const id = T.idOf(line);
        return [text, ...items].join(" ") + (id ? ` ^${id}` : "");
    }

    // The index in `lines` of the checklist line at the top of its nest ending in block ID `id`, with its box
    // one of `boxes` (" /" open, ">" forwarded; any box when omitted), or -1. A nested line is a sub-task, and
    // its ID counts for nothing (rule 5).
    /**
     * @param {string[]} lines
     * @param {string} id
     * @param {string | null} [boxes]
     * @returns {number}
     */
    static taskLine(lines, id, boxes = null) {
        const T = plainday.TaskIds.constructor, want = id.toLowerCase();
        return lines.findIndex((l, i) => {
            const box = l.match(T.CHECKBOX)?.[1];
            return box !== undefined && (!boxes || boxes.includes(box)) && T.idOf(l)?.toLowerCase() === want && T.isTop(lines, i);
        });
    }

    // Task `id`'s line in `file`, read as the note is now, among its top lines: { at, task, lines } (the note's
    // lines), or null. A note holds one line of a task, but if a hand edit left two, an open one comes first,
    // then a finished one, so a move never reopens a line beside an open one.
    /**
     * @param {TFile} file
     * @param {string} id
     * @returns {Promise<{ at: number, task: string, lines: string[] } | null>}
     */
    async taskLineIn(file, id) {
        const T = plainday.TaskIds.constructor, want = id.toLowerCase();
        const lines = (await plainday.TaskIds.readNow(file)).split("\n");
        const ours = lines.map((l, at) => ({ at, task: l.match(T.CHECKBOX)?.[1] }))
            .filter(({ at, task }) => task !== undefined && T.idOf(lines[at])?.toLowerCase() === want && T.isTop(lines, at));
        const hit = ours.find((l) => " /".includes(l.task)) ?? ours.find((l) => l.task !== ">") ?? ours[0];
        return hit ? { at: hit.at, task: hit.task, lines } : null;
    }

    // The forward date to task `id`'s line in `file`, a periodic note, as Schedule writes one for a date it's given:
    // by name, or by path when another note has it; "10/8", "Wk of 10/4", "Oct. 2026" or "2027"
    /** @param {TFile} file @param {string} id @returns {string} */
    forwardTo(file, id) {
        const label = this.isDailyNote(file) ? plainday.Dates.day(/** @type {MomentFn} */ (moment)(file.basename, this.dailyOpts().format, true)) : this.labelOf(file);
        const linktext = plainday.AddTaskNote.linktextFor(file);
        return plainday.TaskIds.constructor.forwardLink(linktext, label, id);
    }

    // Where a periodic note puts a task, as a prompt says it: "Thu 10/8", "Wk of 10/4", "Oct. 2026", "2027"
    /** @param {TFile} file @returns {string} */
    labelOf(file) {
        if (this.isDailyNote(file)) {
            const day = /** @type {MomentFn} */ (moment)(file.basename, this.dailyOpts().format, true);
            return `${day.format("ddd")} ${plainday.Dates.day(day)}`;
        }
        const unit = this.periodOf(file);
        if (!unit) return file.basename;
        const rules = plainday.DatePrompt.weekRules();
        const jump = plainday.JumpToDate;
        const date = /** @type {MomentFn} */ (moment)(file.basename, rules.format[unit], rules.locale, true).format("YYYY-MM-DD");
        return Schedule.periodLabel({ date, unit }, { weekStart: jump.isoWeeks(rules) ? 1 : rules.weekStart, ...jump.monthNames(rules) });
    }

    // A period's short name, as short as a day's M/D: "Wk of 10/4" (the day the week starts, in the date format, weeks
    // starting on `weekStart`, 0 is Sunday), "Oct. 2026" (the locale's short month name, with a period
    // unless it has one or is the whole name: "May 2026"), "2027"
    /**
     * @param {{ date: string, unit: Unit }} period
     * @param {{ weekStart?: number, months?: string[], short?: string[] }} [names]
     * @returns {string}
     */
    static periodLabel({ date, unit }, { weekStart = 0, months = [], short = [] } = {}) {
        const [y, mo, d] = date.split("-").map(Number);
        if (unit === "year") return String(y);
        if (unit === "month") {
            const name = String(short[mo - 1] ?? months[mo - 1] ?? mo);
            return `${name}${name.endsWith(".") || name === String(months[mo - 1]) ? "" : "."} ${y}`;
        }
        const first = new Date(Date.UTC(y, mo - 1, d));
        first.setUTCDate(d - (first.getUTCDay() - weekStart + 7) % 7);
        return plainday.Dates.week(first.toISOString().slice(0, 10));
    }

    // Where the daily notes are, what names them and what they're made from. With Notebook Navigator's
    // calendar as the periodic notes' source (Settings → Plainday → Folders → Periodic notes, OBS-283),
    // its own day pattern says; otherwise the Daily notes plugin does, as before. A format with folders
    // in it is read as one path (OBS-310): { folder, dateFolders, format, template }, where `folder` is
    // the fixed folder (the setting's, then the format's leading [literal] folders), `dateFolders` the
    // format's folders by date ("YYYY/MM", "" for none) and `format` the name alone, which gives the
    // note's date.
    /** @returns {DailyOpts} */
    dailyOpts() {
        const nn = plainday.Settings?.periodicSource?.() === "notebook-navigator" ? plainday.Settings.navigatorNote("day") : null;
        if (nn) return { folder: nn.folder, dateFolders: nn.dateFolders, format: nn.format || "YYYY-MM-DD", template: nn.template };
        const opts = app.internalPlugins?.plugins?.["daily-notes"]?.instance?.options ?? {};
        // Split as Settings.splitPattern splits Navigator's; a format without folders needs no split
        const whole = String(opts.format || "YYYY-MM-DD");
        const { folder, dateFolders, format } = plainday.Settings?.constructor?.splitPattern?.(whole) ?? { folder: "", dateFolders: "", format: whole };
        const base = (opts.folder ?? "").replace(/\/$/, "");
        return {
            folder: folder && base ? `${base}/${folder}` : folder || base,
            dateFolders,
            format: format || "YYYY-MM-DD",
            template: opts.template ?? ""
        };
    }

    // The folder a periodic note for date `m` sits in: the fixed folder, then its folders by date, as
    // `m` formats them ("Journal" and "YYYY/MM" put 11/21/2026's in "Journal/2026/11"); "" is the top
    /** @param {{ folder: string, dateFolders: string }} place @param {Moment} m @returns {string} */
    static folderFor({ folder, dateFolders }, m) {
        return [folder, dateFolders ? m.format(dateFolders) : ""].filter(Boolean).join("/");
    }

    /** @param {Moment} m @returns {string} */
    dailyNotePath(m) {
        const opts = this.dailyOpts();
        const folder = Schedule.folderFor(opts, m);
        return `${folder ? folder + "/" : ""}${m.format(opts.format)}.md`;
    }

    // A daily note is named by the format and sits in the folder its own date gives (OBS-310): a note
    // of that name anywhere else isn't one
    /** @param {TFile} file @returns {boolean} */
    isDailyNote(file) {
        const opts = this.dailyOpts();
        const parent = file.parent?.path ?? "/";
        if (!opts.dateFolders) return parent === (opts.folder || "/") && /** @type {MomentFn} */ (moment)(file.basename, opts.format, true).isValid();
        if (opts.folder && !parent.startsWith(`${opts.folder}/`)) return false;
        const m = /** @type {MomentFn} */ (moment)(file.basename, opts.format, true);
        return m.isValid() && parent === (Schedule.folderFor(opts, m) || "/");
    }

    // "week", "month" or "year" for a weekly, monthly or yearly note, else null. One is named strictly
    // by its pattern (DatePrompt.weekRules: "2026-09", not "2026-09-07") and lives in the folder its own
    // date gives (TimeReport.periodPlaces, OBS-310), so a note elsewhere with such a name isn't one. A
    // report passes the two in, read when it began, so the whole run uses the same ones.
    /**
     * @param {TFile} file
     * @param {WeekRules} [rules]
     * @param {PeriodPlaces} [places]
     * @returns {"week" | "month" | "year" | null}
     */
    periodOf(file, rules = plainday.DatePrompt.weekRules(), places = plainday.TimeReport.periodPlaces()) {
        // The top of the vault is "/" to Obsidian and "" to the settings
        const folder = !file.parent || file.parent.path === "/" ? "" : file.parent.path;
        for (const unit of /** @type {("week" | "month" | "year")[]} */ (["week", "month", "year"])) {
            const place = places[unit];
            if (!place.dateFolders) {
                if (folder === place.folder && /** @type {MomentFn} */ (moment)(file.basename, rules.format[unit], rules.locale, true).isValid()) return unit;
                continue;
            }
            const m = /** @type {MomentFn} */ (moment)(file.basename, rules.format[unit], rules.locale, true);
            if (m.isValid() && folder === Schedule.folderFor(place, m)) return unit;
        }
        return null;
    }

    // A line sent here from `src`, a note that isn't a daily, weekly, monthly or yearly note (rule 13,
    // OBS-208): its ⭕ (or 🗃️) is its own note's project when it has a 📝 filed in one, else the project
    // of the note it came from, finished or not; a project or area note names itself, its ⭕ (or 🗃️) linking the
    // task's line there by its ID, `[[Project#^id|⭕]]` (Brian, 11/28). A ⭕ it had in that
    // note gives way, since a line outside a periodic note has no project of its own (rule 4), and from a
    // note in no project (the Inbox) nothing takes its place. Then a ↗ to the note it came
    // from, after its own 📝, unless that note is a project or area note, which its ⭕ already names. The
    // ↗ links the task's own line there by its ID, `Source#^id`, the line that keeps the same ID (Brian,
    // 2026-10-28).
    /** @param {string} line @param {TFile} src @returns {string} */
    sentLine(line, src) {
        const helper = plainday.AddTaskNote;
        const tagged = this.isProjectNote(src) || this.isAreaNote(src);
        const own = helper.trailingNote(line, helper.constructor.OWN_NOTE_LINK);
        const ownNote = own ? app.metadataCache.getFirstLinkpathDest(own, src.path) : null;
        const ownHome = ownNote ? helper.filedIn(ownNote) : null;
        const srcHome = tagged ? null : helper.filedIn(src);
        const id = plainday.TaskIds?.constructor.idOf?.(line);
        // From a project or area note, its ⭕ (or 🗃️) links the task's line there, which a ↗ would link too (Brian, 11/28)
        const homeLink = ownHome ? helper.homeLink(ownHome, helper.linktextFor(ownHome))
            : tagged ? `[[${helper.linktextFor(src)}${id ? `#^${id}` : ""}|${this.isProjectNote(src) ? "⭕" : "🗃️"}]]`
            : srcHome ? helper.homeLink(srcHome, helper.linktextFor(srcHome)) : null;
        const sent = helper.withHome(line, homeLink, helper.trailingProjectLinks(line).map((l) => l.raw), { inRun: true });
        return tagged ? sent : helper.withFrom(sent, `[[${helper.linktextFor(src)}${id ? `#^${id}` : ""}|${Schedule.FROM_MARK}]]`);
    }

    /** @param {TFile} file @returns {boolean} */
    isProjectNote(file) {
        const cache = app.metadataCache.getFileCache(file);
        const tags = cache ? (getAllTags(cache) ?? []) : [];
        return tags.some(t => t === "#project" || t.startsWith("#project/"));
    }

    // A line forwarded out of an area note links the area with its own suffix, 🗃️ (OBS-36)
    /** @param {TFile} file @returns {boolean} */
    isAreaNote(file) {
        const cache = app.metadataCache.getFileCache(file);
        const tags = cache ? (getAllTags(cache) ?? []) : [];
        return tags.some(t => t === "#area" || t.startsWith("#area/"));
    }

    // The day's note at `path` (dailyNotePath), made if it isn't there, as every periodic note is made
    // (PeriodicNotes.ensure). EventLog calls it for a log's day.
    /** @param {string} path @returns {Promise<TFile>} */
    async ensureDailyNote(path) {
        const file = app.vault.getFileByPath(path);
        if (file) return file;
        const m = /** @type {MomentFn} */ (moment)(path.split("/").pop().replace(/\.md$/, ""), this.dailyOpts().format, true);
        if (!m.isValid()) throw new Error(`${path} isn't named like a daily note`);
        return plainday.PeriodicNotes.ensure("day", m.format("YYYY-MM-DD"));
    }

    // Puts the lines into a day's, a week's, a month's or a year's note (placeInTopList), and returns the new
    // content plus where the block landed, so the fold pass can find it. Written through the note's editor
    // when it's open (rewrite), so an edit there not yet saved is never merged with this one: a line just
    // taken out in that editor would come back (OBS-232). `pairs`: a task and its subtasks that meet there, put
    // together in the same write (nestPlaced, OBS-373, OBS-380).
    /** @param {TFile} file @param {string[]} newLines @param {Pair[]} [pairs] @returns {Promise<Placed>} */
    async appendToTopChecklist(file, newLines, pairs = []) {
        /** @type {Placed} */
        let out;
        await this.rewrite(file, (content) => {
            out = Schedule.nestPlaced(Schedule.placeInTopList(content, newLines), plainday.TaskIds.kindOf(file) !== "other" ? pairs : []);
            return out.content;
        });
        return out;
    }

    // A task and its subtasks that meet on a day (OBS-373): `task`'s ID with its subtasks' (`subs`, subtasksOf's), and
    // `task` as a subtask of `parent` (its task's ID, taskOf's), in that order, so a subtask that goes under it first
    // goes along when it goes under its own task
    /** @param {string | null} task @param {Map<string, TaskLine[]>} subs @param {string | null} parent @returns {Pair[]} */
    static pairs(task, subs, parent) {
        if (!task) return [];
        const id = task.toLowerCase();
        /** @type {Pair[]} */
        const out = [];
        if (subs.size) out.push({ task: id, subs: [...subs.keys()] });
        if (parent && parent !== id) out.push({ task: parent, subs: [id] });
        return out;
    }

    // `placed` (placeInTopList's) with each pair of `pairs` put together there (nestUnder), and `map` and `item` saying
    // where the note's lines and the first line moved in are now. As it was when nothing moved.
    /** @param {Placed} placed @param {Pair[]} pairs @returns {Placed} */
    static nestPlaced(placed, pairs) {
        let lines = placed.content.split("\n");
        // Where each line of the note after placeInTopList is now
        let where = lines.map((_, i) => i);
        for (const { task, subs } of pairs) {
            for (const step of [Schedule.mergeBack, Schedule.nestUnder]) {
                const done = step(lines, task, subs);
                if (done.lines === lines) continue;
                where = where.map((n) => (n === -1 ? -1 : done.map[n]));
                lines = done.lines;
            }
        }
        if (lines.join("\n") === placed.content) return placed;
        const { at, count } = placed;
        return { content: lines.join("\n"), at, count, item: where[placed.item], map: (n) => where[n >= at ? n + count : n] ?? -1 };
    }

    // `lines` (a day's) with each open line at the left edge ending in one of `subs` (subtask IDs, lowercased), and its
    // nest, moved under `task`'s open line at the top there, after what's under it, one level in: a subtask and its task
    // on the same day are one task there (OBS-373). It loses its ⭕, 🗃️ and ↗, which the task's line has (asNested). The
    // subtask's own nested line already under the task ([>], done or canceled: its day's line) takes it in its place,
    // keeping what's under it, rather than a second line beside it; one whose subtask is open under the task already
    // stays. Time logged directly under it becomes the task's, since time under a nested task doesn't count (Manual,
    // rule 7; Brian, 12/3): moved up to the top of the task's lines, in among the time entries there by start time, so a
    // task's time is in one place (Brian, 12/18), each entry's note starting with the subtask's name (withSubtaskNote,
    // OBS-381); a line whose time would then bill otherwise (its ⭕, 🗃️ or 🆓 isn't the task's, billsAlike) stays where
    // it is. Blank lines in its nest don't travel.
    // { lines, map }: the lines after (`lines` itself when nothing moved), and where each line is now (-1 for a blank
    // line left out). A CRLF note keeps its line endings.
    /** @param {string[]} lines @param {string} task @param {string[]} subs @returns {{ lines: string[], map: number[] }} */
    static nestUnder(lines, task, subs) {
        const T = plainday.TaskIds.constructor, tr = plainday.TimeReport;
        /** @type {{ text: string, i: number }[]} */
        let rows = lines.map((text, i) => ({ text, i }));
        let moved = false;
        for (const sub of subs) {
            const raw = rows.map((r) => r.text.replace(/\r$/, ""));
            const t = Schedule.taskLine(raw, task, " /");
            if (t === -1) break;
            const s = raw.findIndex((l) => /^[-*+]\s+\[[ /]\]/.test(l) && !T.isEvent(l) && T.idOf(l)?.toLowerCase() === sub);
            if (s === -1 || s === t) continue;
            const sEnd = tr.subtreeEnd(raw, s), { end } = Schedule.nest(raw, t);
            if (t > s && t <= sEnd) continue;
            const timed = Schedule.nest(raw, s).time;
            if (timed && !Schedule.billsAlike(raw[s], raw[t])) continue;
            // Its own line under the task already: open, it's there; [>], done or canceled, it takes this one's place
            let own = -1;
            for (let k = t + 1; k <= end && own === -1; k++) if (T.CHECKBOX.test(raw[k]) && T.idOf(raw[k])?.toLowerCase() === sub) own = k;
            if (own !== -1 && " /".includes(raw[own].match(T.CHECKBOX)[1])) continue;
            // One level in from the task: as the lines already under it are indented, else a tab
            const top = raw[t].match(/^\s*/)[0];
            const child = raw.slice(t + 1, end + 1).find((l) => l.trim())?.match(/^\s*/)[0];
            const kid = child && child.length > top.length ? child : `${top}\t`;
            // Its time entries, each with its nest, as the task's, each entry's own line naming it: as the report names
            // it, from what it reads of the line, so never with a comment that's hidden there
            const ranges = timed ? Schedule.entriesUnder(raw, s) : [];
            const timeAt = new Set(ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, k) => a + k)));
            const name = ranges.length ? tr.taskText(tr.classify(tr.scan(raw.slice(s, s + 1)).visible[0]).body) : "";
            // When the entry on line `a` under line `at` starts, in minutes, as the report reads it: null for a range it
            // can't read
            const startOf = (/** @type {number} */ a, /** @type {number} */ at) => {
                const read = tr.classify(tr.scan(raw.slice(at, a + 1)).visible[a - at]);
                return read.entry ? tr.minutes(read.entry[1]) : null;
            };
            const entries = ranges.map(([a, b]) => {
                const from = raw[a].match(/^\s*/)[0];
                const moving = rows.slice(a, b + 1).filter((r) => r.text.replace(/\r$/, "").trim()).map((r, k) => {
                    const text = kid + (r.text.startsWith(from) ? r.text.slice(from.length) : r.text.trimStart());
                    return { text: k ? text : Schedule.withSubtaskNote(text, name), i: r.i };
                });
                return { start: startOf(a, s), rows: moving };
            }).sort((x, y) => (x.start ?? Infinity) - (y.start ?? Infinity) || 0);
            // The task's own time entries at the top of its lines, one after the other: each moved entry goes in before
            // the first of them that starts later, else after them, else right under the task's line. One that can't be
            // read goes after them.
            /** @type {[number, number][]} */
            const ownTime = [];
            for (const [a, b] of Schedule.entriesUnder(raw, t)) {
                let next = ownTime.length ? ownTime[ownTime.length - 1][1] + 1 : t + 1;
                while (next < a && !raw[next].trim()) next++;
                if (a !== next) break;
                ownTime.push([a, b]);
            }
            const ownStarts = ownTime.map(([a]) => startOf(a, t));
            const after = ownTime.length ? ownTime[ownTime.length - 1][1] + 1 : t + 1;
            const placeOf = (/** @type {number | null} */ start) => {
                const k = start === null ? -1 : ownStarts.findIndex((o) => o !== null && o > start);
                return k === -1 ? after : ownTime[k][0];
            };
            const block = rows.slice(s, sEnd + 1).filter((r, k) => r.text.replace(/\r$/, "").trim() && !timeAt.has(s + k));
            const ending = (/** @type {{ text: string }} */ r) => (r.text.endsWith("\r") ? "\r" : "");
            const indent = own !== -1 ? raw[own].match(/^\s*/)[0] : kid;
            const head = own !== -1 ? { text: Schedule.asNested(raw[s], indent) + ending(rows[own]), i: rows[own].i } : { text: Schedule.asNested(raw[s], indent) + ending(block[0]), i: block[0].i };
            const under = block.slice(1).map((r) => ({ text: indent + r.text, i: r.i }));
            // Taken out first, then put in, at places counted as the note is without it: the subtask's line at the end of
            // the task's nest (its own line's nest at that line's end), then the entries, from the last place up, each
            // before what's already at its place
            const rest = [...rows.slice(0, s), ...rows.slice(sEnd + 1)];
            const shift = (/** @type {number} */ n) => (n > sEnd ? n - (sEnd + 1 - s) : n);
            if (own !== -1) {
                rest[shift(own)] = head;
                rest.splice(shift(Schedule.nest(raw, own).end + 1), 0, ...under);
            } else rest.splice(shift(end + 1), 0, head, ...under);
            /** @type {Map<number, { text: string, i: number }[]>} */
            const at = new Map();
            for (const e of entries) at.set(placeOf(e.start), [...(at.get(placeOf(e.start)) ?? []), ...e.rows]);
            for (const p of [...at.keys()].sort((x, y) => y - x)) rest.splice(shift(p), 0, ...(at.get(p) ?? []));
            rows = rest;
            moved = true;
        }
        return moved ? Schedule.rowsOut(lines, rows) : { lines, map: lines.map((_, i) => i) };
    }

    // An entry's line moved up from a subtask's line to its task's (nestUnder), with the subtask's name, `name`, starting
    // its note (OBS-381): after a 🆓 that starts it, so its time stays 🆓, and before the words already there, behind a
    // colon. `- 2:00pm - 2:30pm: 🆓 sizes` under "Pick a hero image" is `- 2:00pm - 2:30pm: 🆓 Pick a hero image: sizes`.
    // A running clock, a range the report can't read, a note that already starts with the name, and a name that's empty
    // or holds a 🆓 (which would then be 🆓 after other text) leave the line as it is.
    /** @param {string} line @param {string} name @returns {string} */
    static withSubtaskNote(line, name) {
        const time = plainday.TimeReport.constructor.TIME, cr = line.endsWith("\r") ? "\r" : "";
        const m = line.replace(/\r$/, "").match(new RegExp(String.raw`^(\s*(?:[-*+]|\d+[.)])\s+${time}\s*[-–—]\s*${time})\s*(?::\s*(.*?))?\s*$`, "iu"));
        if (!m || !name || name.includes("🆓")) return line;
        const [, free, rest] = /** @type {RegExpMatchArray} */ ((m[2] ?? "").match(/^(🆓️?)?\s*(.*)$/u));
        if (rest.startsWith(name) && !/^[\p{L}\p{N}]/u.test(rest.slice(name.length))) return line;
        return `${m[1]}: ${free ? `${free} ` : ""}${name}${rest ? `: ${rest}` : ""}${cr}`;
    }

    // The time entries directly under line `s` of `lines` (the time the report counts there: an entry, a running clock,
    // or a range it lists as a Problem, not commented out), each as [first, last], its line and the end of its nest
    /** @param {string[]} raw @param {number} s @returns {[number, number][]} */
    static entriesUnder(raw, s) {
        const tr = plainday.TimeReport, end = tr.subtreeEnd(raw, s);
        const { visible, hidden } = tr.scan(raw.slice(s, end + 1));
        /** @type {[number, number][]} */
        const out = [];
        for (let k = s + 1; k <= end; k++) {
            if (!raw[k].trim()) continue;
            const kEnd = tr.subtreeEnd(raw, k);
            if (!hidden[k - s] && ["entry", "open", "rangeish"].includes(tr.classify(visible[k - s]).kind)) out.push([k, kEnd]);
            k = kEnd;
        }
        return out;
    }

    // Whether time under line `a` bills as it would under line `b` (OBS-373): the same ⭕ and 🗃️ notes, and 🆓 on both or
    // neither
    /** @param {string} a @param {string} b @returns {boolean} */
    static billsAlike(a, b) {
        const tr = plainday.TimeReport, helper = plainday.AddTaskNote;
        const homes = (/** @type {string} */ l) => helper.trailingProjectLinks(l).map((x) => x.linkpath.toLowerCase()).sort().join("\n");
        return tr.freeLine(a).free === tr.freeLine(b).free && homes(a) === homes(b);
    }

    // `lines` (a day's) where a subtask's open line has come in, under `task`'s line or at the left edge, onto a day that
    // still holds a [>], done or canceled line of that subtask, at the left edge or under the task's line there, in any
    // box (OBS-373): that line opens again where it is, as [/] when time is logged under it or the incoming line was
    // [/], else [ ], with no forward date; what came under the incoming line goes under it, and the incoming line goes.
    // A finished line that came along with its task from a week, a month or a year (OBS-380) takes the place of the
    // subtask's [>] line there the same way, keeping its box. A subtask has one line on a day. nestUnder then takes
    // an open one at the left edge under its task. { lines, map }, as nestUnder gives them.
    /** @param {string[]} lines @param {string} task @param {string[]} subs @returns {{ lines: string[], map: number[] }} */
    static mergeBack(lines, task, subs) {
        const T = plainday.TaskIds.constructor, tr = plainday.TimeReport;
        /** @type {{ text: string, i: number }[]} */
        let rows = lines.map((text, i) => ({ text, i }));
        let moved = false;
        for (const sub of subs) {
            const raw = rows.map((r) => r.text.replace(/\r$/, ""));
            const t = Schedule.taskLine(raw, task);
            if (t === -1) break;
            const { end } = Schedule.nest(raw, t);
            const box = (/** @type {number} */ k) => raw[k].match(T.CHECKBOX)?.[1] ?? "";
            const ours = (/** @type {number} */ k) => !!box(k) && !T.isEvent(raw[k]) && T.idOf(raw[k])?.toLowerCase() === sub && (T.isTop(raw, k) || (k > t && k <= end));
            const open = raw.findIndex((_, k) => ours(k) && " /".includes(box(k)));
            const inc = open !== -1 ? open : raw.findIndex((_, k) => ours(k) && "xX-".includes(box(k)) && raw.some((_, j) => j !== k && ours(j) && box(j) === ">"));
            // A line at the left edge with time under it isn't folded into another: under a nested line its time
            // wouldn't count. nestUnder moves that time up to the task, or leaves the line where it is.
            if (inc === -1 || (T.isTop(raw, inc) && Schedule.nest(raw, inc).time)) continue;
            const incEnd = tr.subtreeEnd(raw, inc);
            const old = raw.findIndex((_, k) => (k < inc || k > incEnd) && ours(k) && (open !== -1 ? ">xX-" : ">").includes(box(k)));
            if (old === -1) continue;
            const mark = open === -1 ? box(inc) : box(inc) === "/" || Schedule.nest(raw, old).time ? "/" : " ";
            const ending = rows[old].text.endsWith("\r") ? "\r" : "";
            const reopened = { text: T.withForward(raw[old].replace(/^(\s*[-*+]\s+)\[.\]/, `$1[${mark}]`), null) + ending, i: rows[old].i };
            // What came under the incoming line, as deep under the old one
            const from = raw[inc].match(/^\s*/)[0], to = raw[old].match(/^\s*/)[0];
            const under = rows.slice(inc + 1, incEnd + 1).filter((r) => r.text.trim()).map((r) => ({ text: to + (r.text.startsWith(from) ? r.text.slice(from.length) : r.text.trimStart()), i: r.i }));
            const at = Schedule.nest(raw, old).end + 1;
            // Taken out first, then put in, at a place counted as the note is without it
            const rest = [...rows.slice(0, inc), ...rows.slice(incEnd + 1)];
            const shift = (/** @type {number} */ n) => (n > incEnd ? n - (incEnd + 1 - inc) : n);
            rest[shift(old)] = reopened;
            rest.splice(shift(at), 0, ...under);
            rows = rest;
            moved = true;
        }
        return moved ? Schedule.rowsOut(lines, rows) : { lines, map: lines.map((_, i) => i) };
    }

    // A note's lines from `rows` (each a line's text and where it was in `lines`), and where each line of `lines` is now
    // (-1 for one left out). A CRLF note keeps its line endings: a line that moved from the note's end to its middle
    // takes the note's, and the note's last line keeps its own.
    /** @param {string[]} lines @param {{ text: string, i: number }[]} rows @returns {{ lines: string[], map: number[] }} */
    static rowsOut(lines, rows) {
        const cr = lines.length > 1 && lines[0].endsWith("\r");
        const out = rows.map((r) => r.text);
        if (cr) for (let k = 0; k < out.length - 1; k++) if (!out[k].endsWith("\r")) out[k] += "\r";
        if (cr && !lines[lines.length - 1].endsWith("\r")) out[out.length - 1] = out[out.length - 1].replace(/\r$/, "");
        const map = lines.map(() => -1);
        rows.forEach((r, n) => { map[r.i] = n; });
        return { lines: out, map };
    }

    // `line`, a subtask's line at a day's left edge, as it sits under its task there (OBS-373): with `indent`, and
    // without its ⭕, 🗃️ and ↗, which count for nothing on a nested line; its 🚩, 📝, 🆓 and ID stay
    /** @param {string} line @param {string} indent @returns {string} */
    static asNested(line, indent) {
        const T = plainday.TaskIds.constructor;
        const { text, items } = T.splitRun(line);
        const id = T.idOf(line);
        const kept = items.filter((i) => !/\|\s*(?:⭕|🗃|↗)️?\s*\]\]$/u.test(i));
        return indent + [text.trimStart(), ...kept].join(" ") + (id ? ` ^${id}` : "");
    }

    // The subtasks under a task's lines (OBS-373): the IDs on the nested lines under each of `nests` ({ lines, at, kind,
    // path }: a note's lines, the task's line there, the note's kind as TaskIds.kindOf says, and its path) that are a
    // subtask's line there (TaskIds.isSubLine: in a daily, weekly, monthly or yearly note its line under its task,
    // OBS-380; elsewhere a nested sent line), of a nested task Schedule sent on its own (isSubtask): Map from the ID,
    // lowercased, to its lines. Nothing is read unless a nested line ends in an ID.
    /** @param {{ lines: string[], at: number, kind: string | null, path: string }[]} nests @returns {Promise<Map<string, TaskLine[]>>} */
    async subtasksOf(nests) {
        const tasks = plainday.TaskIds, T = tasks.constructor, tr = plainday.TimeReport, helper = plainday.AddTaskNote;
        // Each ID, with the notes the lines it's nested under link with their 📝
        /** @type {Map<string, Set<string>>} */
        const ids = new Map();
        for (const { lines, at, kind, path } of nests) {
            if (!kind) continue;
            const { end } = Schedule.nest(lines, at);
            for (let k = at + 1; k <= end; k++) {
                const id = /\^/.test(lines[k]) ? T.idOf(lines[k].replace(/\r$/, ""))?.toLowerCase() : null;
                if (!id || !T.isSubLine(lines, k, kind)) continue;
                if (!ids.has(id)) ids.set(id, new Set());
                const above = lines[tr.parentAt((n) => lines[n]?.replace(/\r$/, ""), k) ?? at].replace(/\r$/, "");
                const own = helper.trailingNote(above, helper.constructor.OWN_NOTE_LINK);
                const note = own ? app.metadataCache.getFirstLinkpathDest(own, path) : null;
                if (note) ids.get(id).add(note.path);
            }
        }
        if (!ids.size) return new Map();
        const found = await tasks.gatherMany([...ids.keys()]);
        for (const [id, lines] of found) if (!Schedule.isSubtask(lines, ids.get(id))) found.delete(id);
        return found;
    }

    // Whether a task's lines (from gather) are a subtask's, one Schedule sent on its own as a nested task (OBS-373): one
    // of them is a nested line it sent, with its forward date (TaskIds.isNestedSent, in a note or on a day), or its line
    // at the left edge of the note its task's 📝 links (`notes`, their paths), where it goes from a day (OBS-254). A
    // task's line nested under another by hand isn't one: its ID counts for nothing there (rule 5).
    /** @param {TaskLine[]} lines @param {Set<string>} [notes] @returns {boolean} */
    static isSubtask(lines, notes = new Set()) {
        const T = plainday.TaskIds.constructor;
        return lines.some((l) => (/^\s/.test(l.text) ? !!T.forwardOf(l.text) : notes.has(l.file.path)));
    }

    // The nests under a task's lines (`lines`, from gather), as subtasksOf reads them: its lines at the top of their
    // nest, in any note (OBS-380), each note read once
    /** @param {TaskLine[]} lines @returns {Promise<{ lines: string[], at: number, kind: string, path: string }[]>} */
    async nestsOf(lines) {
        const tasks = plainday.TaskIds;
        /** @type {Map<string, string[]>} */
        const read = new Map();
        const out = [];
        for (const l of lines) {
            const kind = tasks.kindOf(l.file);
            if (l.sub || /^\s/.test(l.text)) continue;
            if (!read.has(l.file.path)) read.set(l.file.path, (await tasks.readNow(l.file)).split("\n"));
            const ls = read.get(l.file.path);
            if (ls[l.line]?.replace(/\r$/, "") === l.text) out.push({ lines: ls, at: l.line, kind, path: l.file.path });
        }
        return out;
    }

    // The task a subtask is part of (OBS-373): the ID on the checklist line its nested sent line sits under, in a note or
    // on a day (isSubtask), among `lines` (its lines, from gather), lowercased, or null
    /** @param {TaskLine[]} lines @returns {Promise<string | null>} */
    async taskOf(lines) {
        const tasks = plainday.TaskIds, T = tasks.constructor, tr = plainday.TimeReport;
        for (const l of lines) {
            if (!/^\s/.test(l.text) || !T.forwardOf(l.text)) continue;
            const ls = (await tasks.readNow(l.file)).split("\n").map((x) => x.replace(/\r$/, ""));
            if (ls[l.line] !== l.text) continue;
            const p = tr.parentAt((n) => ls[n], l.line);
            const id = p === null || T.isEvent(ls[p]) ? null : T.idOf(ls[p]);
            if (id) return id.toLowerCase();
        }
        return null;
    }

    // A task's subtasks (`subs`, subtasksOf's) whose lines went along with it to `dest`, a day, a week, a month or a year
    // (in `outgoing`, nested), from `left`, which has none of them now: their sent lines in notes, and their [>] lines on
    // other days naming `left`, name `dest` (followForward, followDay), as the task's do (OBS-373, OBS-380). An open one's
    // finished sent line opens again ([>]); a finished one's stays finished, its date following, since it went along
    // finished (from a week, a month or a year, where nothing keeps it behind).
    /**
     * @param {Map<string, TaskLine[]>} subs
     * @param {string[]} outgoing
     * @param {Destination} dest
     * @param {TFile} left
     * @returns {Promise<void>}
     */
    async followSubtasks(subs, outgoing, dest, left) {
        // Only a periodic note holds a subtask's line under its task (TaskIds.isDayLine)
        const to = app.vault.getFileByPath(dest.path);
        if (!subs.size || !to || plainday.TaskIds.kindOf(to) === "other") return;
        const T = plainday.TaskIds.constructor;
        // Each ID that went, whether its line is open
        const went = new Map(outgoing.filter((l) => /^\s+[-*+]\s+\[[ /xX-]\]/.test(l) && T.idOf(l)).map((l) => [T.idOf(l).toLowerCase(), /^\s+[-*+]\s+\[[ /]\]/.test(l)]));
        for (const [id, lines] of subs) {
            if (!went.has(id)) continue;
            const { sources, kept } = this.whereIs(lines);
            await this.followForward(id, dest, sources, { reopen: went.get(id) });
            // Its line on `dest` is the one it went to
            await this.followDay(id, dest, left, kept.filter((k) => k.file.path !== dest.path));
        }
    }

    // Where Schedule puts lines in a note, of any of the four kinds (OBS-280): at the end of the top list,
    // the checklist the note opens with, which is the calendar sync's own (CalendarSync.checklist): the
    // first thing after the properties, blank lines aside, its first line a task or event at the left edge,
    // and ending at the first blank line or heading. A checklist under `## Notes`, one that starts with a
    // plain bullet or comes after a label line, or one inside or below a period note's time report (which
    // starts with its heading or its `%% time:start %%` marker) isn't it. With no top list, the lines start
    // one right under the properties, above whatever the note holds, set off from it by a blank line unless
    // one is there already, as the calendar sync does with an event; a note they end ends with a line break.
    // A note another plugin has just made from a template with Templater code in it still opens with the
    // code (`<%`), which Templater turns into the properties a moment later; above it, the lines would end
    // up above the properties, so they go at the end, after the code, as a new log's line does
    // (EventLog.recordEvent). Plainday's own new notes never hold template code (PeriodicNotes, OBS-120).
    // A CRLF note keeps its line endings. Returns { content, at, count, item }: the new content, the line
    // the insert starts at, how many lines it adds, and the line of the first one moved there.
    /** @param {string} content @param {string[]} newLines @returns {Placed} */
    static placeInTopList(content, newLines) {
        if (/^\s*<%/.test(content)) {
            const eol = content.includes("\r\n") ? "\r\n" : "\n";
            const head = content.replace(/\s+$/, "").split(/\r?\n/);
            return { content: [...head, ...newLines].join(eol) + eol, at: head.length, count: newLines.length, item: head.length };
        }
        const lines = content.split("\n");
        const cr = content.includes("\r\n") ? "\r" : "";
        const sync = plainday.CalendarSync;
        const list = sync.checklist(lines);
        let at, block;
        if (list) {
            at = list.end + 1;
            block = newLines.map((l) => l + cr);
        } else {
            at = sync.afterFrontmatter(lines);
            const tail = lines.slice(at);
            const spacer = tail.some((l) => l.trim() !== "") && tail[0].trim() !== "" ? [cr] : [];
            block = [...newLines.map((l) => l + cr), ...spacer];
        }
        if (at === lines.length) {
            // They end the note: the line above gets its line break, and so does the last of them
            if (at > 0 && cr && !lines[at - 1].endsWith(cr)) lines[at - 1] += cr;
            block.push("");
        }
        lines.splice(at, 0, ...block);
        return { content: lines.join("\n"), at, count: block.length, item: at };
    }

    // Every list item that has children is foldable; headings never get an entry
    /** @param {string} content @returns {Fold[]} */
    foldableRanges(content) {
        const lines = content.split("\n");
        const ranges = [];
        for (let i = 0; i < lines.length; i++) {
            const m = lines[i].match(/^(\s*)(?:[-*+]|\d+[.)])\s+/);
            if (!m) continue;
            const indent = m[1].length;
            let last = i;
            for (let j = i + 1; j < lines.length; j++) {
                const t = lines[j];
                if (t.trim() === "" || t.match(/^\s*/)[0].length <= indent) break;
                last = j;
            }
            if (last > i) ranges.push({ from: i, to: last });
        }
        return ranges;
    }

    // Capture BEFORE the write. Live editor if the note is open, else the saved record —
    // and only trust its line numbers if the saved line count still matches the file.
    /** @param {TFile} file @param {number} lineCount @returns {FoldsBefore} */
    captureFolds(file, lineCount) {
        const view = app.workspace.getLeavesOfType("markdown").map(l => /** @type {FoldView} */ (l.view)).find(v => v?.file === file);
        const info = view ? view.currentMode.getFoldInfo?.() : app.foldManager.load(file);
        const all = info?.folds ?? [];
        const isProps = (/** @type {Fold} */ f) => f.from === 0 && f.to === 0;   // collapsed frontmatter marker
        return {
            props: all.some(isProps),
            folds: info && info.lines === lineCount ? all.filter(f => !isProps(f)) : null
        };
    }

    // Mixed fold state in the destination: keep it, and fold just the item we pasted.
    // Otherwise (all folded, none folded, or no trustworthy record) fold every list item.
    // applyFoldInfo silently no-ops unless `lines` matches the document.
    // `at` and `count` say where lines went in and how many; `item` is the line of the first one moved
    // there, when blank lines came before it. `map`, when lines moved too (nestPlaced): where each line is now.
    /**
     * @param {TFile} file
     * @param {string} content
     * @param {FoldsBefore} prev
     * @param {number} at
     * @param {number} count
     * @param {number} [item]
     * @param {(n: number) => number} [map]
     * @returns {Promise<void>}
     */
    async semiFold(file, content, prev, at, count, item = at, map = (n) => (n >= at ? n + count : n)) {
        const foldable = this.foldableRanges(content);
        const byLine = new Map(foldable.map(r => [r.from, r]));

        const kept = (prev.folds ?? [])
            .map(f => ({ from: map(f.from) }))
            .filter(f => byLine.has(f.from))
            .map(f => byLine.get(f.from));

        const mixed = kept.length > 0 && kept.length < foldable.length;
        const pasted = byLine.get(item);   // only set when sub-bullets came along
        let folds = mixed
            ? (pasted && !kept.some(f => f.from === item) ? [...kept, pasted] : kept)
            : foldable;

        folds = folds.slice().sort((a, b) => a.from - b.from);
        if (prev.props) folds.unshift({ from: 0, to: 0 });

        const info = { folds, lines: content.split("\n").length };
        const view = app.workspace.getLeavesOfType("markdown").map(l => /** @type {FoldView} */ (l.view)).find(v => v?.file === file);
        if (view) window.setTimeout(() => view.currentMode.applyFoldInfo(info), 50);
        await app.foldManager.save(file, info);
    }
}
