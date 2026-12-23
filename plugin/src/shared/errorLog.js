import { moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { Model } from "../commands/timeReport.js" */
/** @import { Invoice } from "./billing.js" */
/** @import { MomentFn } from "../host.js" */
/**
 * One Problem as the log lists it: its kind, the link to the note to start from, and that note's
 * name; a line's worth of them, with how many (`count`) and how many are new (`added`, fresh).
 * @typedef {{ kind: string, link: string, name: string }} ErrorItem
 * @typedef {ErrorItem & { count: number, added?: number }} ErrorGroup
 *
 * A section of the log note: its text, and its lines by key ("Bad formatting · [[2026-09-16]]") with
 * their counts.
 * @typedef {{ body: string, lines: Map<string, number> }} ErrorSection
 */

// The error log (OBS-218): every Problem the system found, in one note (Settings → Plainday →
// Folders → Error log note, OBS-283), one line per kind of Problem per note
// (`- Bad formatting (2) · [[2026-09-16]]`), linking the note to start from. The detail stays in the
// reports' Problems callouts; the log is the index across the system. Each command that finds
// Problems (the time report, the calendar sync) rewrites its own section whole on every run, so a
// fixed Problem leaves the log the next time that command runs; a section is only written when its
// list changed. A run that finds a line the log didn't have, or a higher count, shows one toast
// naming the new lines, with a link to the log (View Error Logs opens it too).
export default class ErrorLog {
    // The sections, in the order the note has them
    static SECTIONS = ["Time report", "Calendar sync"];
    // Every kind, in the order a section lists them: billing first, then time entries, then
    // projects' settings, then tasks (Brian, 2026-10-29); the calendar sync's own at the end
    static get KINDS() { return [
        "Billed entry missing", "Billed times changed", "Billed entry on another project", "Billed entry now 🆓",
        "Billed entry on no project", "Billed entry on a line with two projects", "Billed entry under a nested task", "Entry on two invoices", "Billed entries need fixing",
        "Invoice with no project",
        "Overlapping time entries", "Bad formatting", "No end time", "Ends before it starts", "Starts and ends at the same time",
        "12 hours or more", "Misplaced 🆓", "Time under a nested task",
        "Unmatched time marker", "Unclosed code block or comment",
        "No rate_type", "Rate isn't a number", "Hourly with no rate", "Rate under a non-billable parent",
        "Area with a rate and no rate_type", "Earned date problem", "Projects inside each other",
        "Note's parent differs from its folder", "Project note and folder named differently", "Project setting",
        "Line and note name different projects", "Two project links on one line", "Line's note waits in the Inbox", "Project outside Plainday's folders",
        "Subtask in another project than its note", "Nested task's note in another project", "⭕ outside a periodic note",
        "Mark on a nested task", "Task lines disagree", "Task in two notes", ErrorLog.RULE.ownNotes, "Two deadlines on one task",
        "Day link labeled with another day", "Link stopped working", "Calendar not synced", "Event skipped", "Held back changes", "Skipped lines",
    ]; }
    // An entry Problem's kind (TimeReport.parseNote, build, the task checks)
    static ENTRY = {
        overlap: "Overlapping time entries", format: "Bad formatting", open: "No end time", order: "Ends before it starts",
        zero: "Starts and ends at the same time", long: "12 hours or more", free: "Misplaced 🆓",
        subtime: "Time under a nested task", subtask: "Mark on a nested task", markers: "Unmatched time marker",
        unclosed: "Unclosed code block or comment", task: "Task lines disagree",
    };
    // A task Problem's rule, where it isn't the plain "Task lines disagree" (TaskIds.check, and the report's
    // own checks since OBS-233)
    static get RULE() { return {
        notes: "Task in two notes", ownNotes: `Two ${plainday?.Settings?.get?.()?.marks?.note ?? "📝"} notes on one task`,
        stray: "⭕ outside a periodic note", subtaskProject: "Subtask in another project than its note", deadline: "Two deadlines on one task",
        nestedNote: "Nested task's note in another project", dayLabel: "Day link labeled with another day",
        outside: "Project outside Plainday's folders",
    }; }
    // A billed row's change (Billing.changes)
    static CHANGE = {
        gone: "Billed entry missing", times: "Billed times changed", project: "Billed entry on another project",
        free: "Billed entry now 🆓", unassigned: "Billed entry on no project", disputed: "Billed entry on a line with two projects",
        subtask: "Billed entry under a nested task",
    };
    // A project's own Problem, by how its message starts (TimeReport.build and moneyOf)
    /** @type {[RegExp, string][]} */
    static SETTING = [
        [/^has no `rate_type`/, "No rate_type"],
        [/^has a `rate` that isn't a positive number/, "Rate isn't a number"],
        [/^is hourly but has no `rate`/, "Hourly with no rate"],
        [/^has its own `rate` but inherits `non-billable`/, "Rate under a non-billable parent"],
        [/^has a `rate` and no `rate_type`/, "Area with a rate and no rate_type"],
        [/`earned`/, "Earned date problem"],
    ];

    /**
     * @param {string | null | undefined} path
     * @returns {string}
     */
    basename(path) {
        return String(path ?? "").split("/").pop().replace(/\.md$/, "");
    }

    // The time report's Problems as [{ kind, link, name }], one per Problem. `link(path)` is the
    // report's link to a note. Invoices come from the model's billing, every one that isn't canceled,
    // whether or not it names a project, except that one whose Billed entries can't be read is listed
    // as its project's note lists it; their lines link the project's note, whose Problems callout
    // names the invoice and links the daily note to fix (Brian, 2026-10-29), else the invoice. A task Problem is listed once, at its line's note, not again
    // under each project; time with no project isn't a Problem here: errands have none on purpose.
    /**
     * @param {Model} model
     * @param {(path: string) => string} link
     * @returns {ErrorGroup[]}
     */
    fromModel(model, link) {
        const /** @type {ErrorItem[]} */ out = [];
        const add = (/** @type {string} */ kind, /** @type {string | null | undefined} */ path) => { if (path) out.push({ kind, link: link(path), name: this.basename(path) }); };
        const label = (/** @type {{ rule?: string, kind?: string }} */ p) => /** @type {Record<string, string>} */ (ErrorLog.RULE)[/** @type {string} */ (p.rule)] ?? /** @type {Record<string, string>} */ (ErrorLog.ENTRY)[/** @type {string} */ (p.kind)];
        // A task Problem on a line in a note that isn't a day is copied onto each of its projects, and a
        // line that disagrees, or a `parent`, onto both of its: once, at the note it's in. A Problem about a
        // whole task (`group`, two deadlines) is on each of its days: once, at the first
        const /** @type {Set<string>} */ seen = new Set();
        const once = (/** @type {string} */ kind, /** @type {string | null | undefined} */ path, /** @type {string} */ key) => {
            if (!path || seen.has(key)) return;
            seen.add(key);
            add(kind, path);
        };
        for (const p of model.problems ?? []) {
            if (p.group) once(label(p), p.note ?? p.path, `group:${p.group}`);
            else add(label(p) ?? "Bad formatting", p.about ?? p.note ?? p.path);
        }
        const b = model.billing;
        const home = (/** @type {Invoice} */ invoice) => invoice.project ?? invoice.path;
        for (const invoice of b?.invoices ?? []) {
            if (invoice.status === "canceled") continue;
            // With a project, it's listed as its project's note lists it, which leaves out an archived
            // project's (OBS-359); with none, here
            if (invoice.problem && !invoice.project) add("Billed entries need fixing", invoice.path);
            if (!invoice.project) add("Invoice with no project", invoice.path);
        }
        for (const [invoice, list] of b?.byInvoice ?? []) {
            for (const c of list) if (c.kind !== "wording") add(/** @type {Record<string, string>} */ (ErrorLog.CHANGE)[c.kind] ?? "Billed times changed", home(invoice));
        }
        for (const twice of b?.ledger?.twice ?? []) add("Entry on two invoices", twice.invoices[1].project ?? twice.invoices[0].project ?? twice.invoices[1].path);
        for (const p of model.projectProblems ?? []) {
            if (p.invoice && p.problem) add("Billed entries need fixing", p.project);
            if (p.invoice || p.twice) continue;
            if (p.kind === "task" || p.kind === "subtask") {
                once(label(p), p.path, p.group ? `group:${p.group}` : `${p.path}:${p.line}:${p.message}`);
            } else if (p.kind === "parent") {
                once("Note's parent differs from its folder", p.path, `parent:${p.path}`);
            } else if (p.kind === "folderName") {
                once("Project note and folder named differently", p.path, `folderName:${p.path}`);
            } else if (p.conflict) {
                const { links, inbox, path, line } = p.conflict;
                once(links ? "Two project links on one line" : inbox ? "Line's note waits in the Inbox" : "Line and note name different projects", path, `line:${path}:${line}`);
            } else if (p.message) add(ErrorLog.SETTING.find(([re]) => re.test(p.message))?.[1] ?? "Project setting", p.project);
            else add("Projects inside each other", p.project);
        }
        return this.group(out);
    }

    // [{ kind, link, name }] as one line's worth each, [{ kind, link, name, count }], in the log's order
    /**
     * @param {ErrorItem[]} items
     * @returns {ErrorGroup[]}
     */
    group(items) {
        const /** @type {Map<string, ErrorGroup>} */ byKey = new Map();
        for (const i of items) {
            const k = this.key(i);
            if (byKey.has(k)) byKey.get(k).count++;
            else byKey.set(k, { ...i, count: 1 });
        }
        const kinds = ErrorLog.KINDS;
        const rank = (/** @type {string} */ kind) => { const r = kinds.indexOf(kind); return r === -1 ? kinds.length : r; };
        return [...byKey.values()].sort((a, b) => rank(a.kind) - rank(b.kind) || a.name.localeCompare(b.name) || a.link.localeCompare(b.link));
    }

    /**
     * @param {ErrorItem} g
     * @returns {string}
     */
    key(g) {
        return `${g.kind} · ${g.link}`;
    }

    // A section of the note: its heading, when it last changed and how many are open, and its lines
    /**
     * @param {string} section
     * @param {ErrorGroup[]} groups
     * @param {string} stamp
     * @returns {string}
     */
    render(section, groups, stamp) {
        const open = groups.reduce((n, g) => n + g.count, 0);
        const lines = [`## ${section}`, "", `Updated ${stamp} · ${open ? `${open} open` : "nothing to fix"}`];
        if (groups.length) lines.push("", ...groups.map((g) => `- ${g.kind}${g.count > 1 ? ` (${g.count})` : ""} · ${g.link}`));
        return lines.join("\n");
    }

    // The note's sections as Map(section → { body, lines: Map(key → count) })
    /**
     * @param {string} text
     * @returns {Map<string, ErrorSection>}
     */
    sections(text) {
        const /** @type {Map<string, ErrorSection>} */ out = new Map();
        const body = this.split(text).body;
        const parts = body.split(/^(?=## )/m).filter((p) => p.startsWith("## "));
        for (const part of parts) {
            const name = part.slice(3).split(/\r?\n/)[0].trim();
            const /** @type {Map<string, number>} */ lines = new Map();
            for (const l of part.split(/\r?\n/)) {
                const m = l.match(/^- (.+?)(?: \((\d+)\))? · (.+)$/);
                if (m) lines.set(`${m[1]} · ${m[3]}`, m[2] ? Number(m[2]) : 1);
            }
            out.set(name, { body: part.trimEnd(), lines });
        }
        return out;
    }

    // The note's frontmatter (with its closing ---) and what follows it
    /**
     * @param {string} text
     * @returns {{ front: string, body: string }}
     */
    split(text) {
        const m = String(text ?? "").match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
        return m ? { front: m[0].replace(/\r?\n$/, ""), body: String(text).slice(m[0].length) } : { front: "", body: String(text ?? "") };
    }

    // The whole note with `section` set to `body`, the sections in their order, and anything you wrote
    // above the first section kept
    /**
     * @param {string} text
     * @param {string} section
     * @param {string} body
     * @param {string | null} [id]
     * @returns {string}
     */
    place(text, section, body, id = null) {
        const { front, body: rest } = this.split(text);
        const at = rest.search(/^## /m);
        const top = (at === -1 ? rest : rest.slice(0, at)).trim();
        const have = this.sections(text);
        const parts = ErrorLog.SECTIONS.map((s) => (s === section ? body : have.get(s)?.body)).filter(Boolean);
        for (const [s, v] of have) if (!ErrorLog.SECTIONS.includes(s)) parts.push(v.body);
        const head = front || (id ? `---\nid: ${id}\ntags:\n---` : "");
        return [head, top, parts.join("\n\n")].filter(Boolean).join("\n\n") + "\n";
    }

    // The groups that are new since `text` was written: not in its section, or more of them, each
    // with `added`, how many more
    /**
     * @param {string} text
     * @param {string} section
     * @param {ErrorGroup[]} groups
     * @returns {ErrorGroup[]}
     */
    fresh(text, section, groups) {
        const old = this.sections(text).get(section)?.lines ?? new Map();
        return groups.filter((g) => (old.get(this.key(g)) ?? 0) < g.count).map((g) => ({ ...g, added: g.count - (old.get(this.key(g)) ?? 0) }));
    }

    // Whether `section` already lists exactly `groups`
    /**
     * @param {string} text
     * @param {string} section
     * @param {ErrorGroup[]} groups
     * @returns {boolean}
     */
    same(text, section, groups) {
        const old = this.sections(text).get(section)?.lines;
        if (!old || old.size !== groups.length) return false;
        return groups.every((g) => old.get(this.key(g)) === g.count);
    }

    // The toast's words for a run's new lines
    /**
     * @param {string} source
     * @param {ErrorGroup[]} fresh
     * @returns {string}
     */
    toastText(source, fresh) {
        const count = (/** @type {ErrorGroup[]} */ list) => list.reduce((s, g) => s + (g.added ?? g.count), 0);
        const n = count(fresh);
        const named = fresh.slice(0, 3).map((g) => `${g.kind}${(g.added ?? g.count) > 1 ? ` ×${g.added ?? g.count}` : ""} (${g.name})`);
        const more = fresh.length > 3 ? `, and ${count(fresh.slice(3))} more` : "";
        return `${source}: ${n} new problem${n === 1 ? "" : "s"}: ${named.join(", ")}${more}.`;
    }

    // Writes `section` from this run's groups, when its list changed, and returns the new ones. Only
    // a device that may create the note does when it's missing (the desktop, as for periodic notes).
    /**
     * @param {string} section
     * @param {ErrorGroup[]} groups
     * @param {{ create?: boolean }} [options]
     * @returns {Promise<ErrorGroup[]>}
     */
    async write(section, groups, { create = false } = {}) {
        const path = this.path();
        const file = app.vault.getFileByPath(path);
        if (!file && !create) return [];
        const before = file ? await app.vault.read(file) : "";
        const fresh = this.fresh(before, section, groups);
        if (file && this.same(before, section, groups)) return fresh;
        const stamp = /** @type {MomentFn} */ (moment)();
        const body = this.render(section, groups, `${plainday.Dates.day(stamp)} ${stamp.format("h:mma")}`);
        if (file) {
            await app.vault.process(file, (text) => this.place(text, section, body));
        } else {
            const folder = path.split("/").slice(0, -1).join("/");
            if (folder && !app.vault.getFolderByPath(folder)) await app.vault.createFolder(folder);
            await app.vault.create(path, this.place("", section, body, /** @type {MomentFn} */ (moment)().format("YYYYMMDDHHmmssSS")));
        }
        return fresh;
    }

    // One toast for a run's new lines, with a link to the log
    /**
     * @param {string} source
     * @param {ErrorGroup[]} fresh
     */
    toast(source, fresh) {
        if (!fresh.length) return;
        const words = this.toastText(source, fresh);
        new Notice(createFragment((f) => {
            f.appendText(`${words} `);
            f.createEl("a", { text: "View Error Logs", href: "#" }).addEventListener("click", (e) => {
                e.preventDefault();
                this.open();
            });
        }), 0);
    }

    // The error log note, as Settings → Plainday → Folders has it (OBS-283): Plainday error log.md at
    // the top of the vault, unless you choose another
    path() {
        return plainday.Settings.errorLogPath();
    }

    // Opens the log in the pane you're in
    async open() {
        const file = app.vault.getFileByPath(this.path());
        if (!file) { new Notice("No error log yet: the time report makes it, on the desktop"); return; }
        await app.workspace.getLeaf(false).openFile(file);
    }
}
