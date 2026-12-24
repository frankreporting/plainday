import { moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { MomentFn } from "../host.js" */
/**
 * A data file as Obsidian loads it, or a pasted copy as it parses: an object whose values are checked
 * as they're read; null when there's no data file, and undefined when it doesn't read
 * @typedef {Record<string, unknown> | null | undefined} Raw
 *
 * What reads a folder's path from a setting (Billing): `pathOf` any folder, `folderOf` the invoice
 * folder, which can't be inside the archive
 * @typedef {(raw: unknown) => { folder: string, error: string | null }} PathOf
 * @typedef {{ pathOf: PathOf, folderOf: (raw: unknown, archive?: string | null) => { folder: string, error: string | null } }} FolderReader
 *
 * The kinds of periodic note, by their unit: every kind, and the three Plainday or Navigator name by a
 * pattern of their own
 * @typedef {"day" | "week" | "month" | "year"} NoteUnit
 * @typedef {"week" | "month" | "year"} PeriodUnit
 */

export default class Settings {
    // Plainday's settings (OBS-80, OBS-281): what Settings → Plainday shows, kept in Plainday's own data
    // file (.obsidian/plugins/plainday/data.json, through the plugin's loadData and saveData), never in a
    // note. Plainday loads them before anything runs (main.js), and every class reads them from here,
    // from memory: `plainday.Settings.get().invoices.folder`.
    //
    //   - invoices: your name, address, terms and payment note, which head and close each invoice; the
    //     folder new invoices go in (blank until you choose one); the first invoice number, which the
    //     panel shows; and the last number given, which it doesn't: Invoice raises it, so a deleted
    //     invoice's number is never given again, and typing a first number sets it to one less.
    //   - editor: whether ListCursor runs (OBS-221), and whether Plainday draws the task markers
    //     (`taskMarkers`, TaskMarkers, OBS-140).
    //   - dates (OBS-309): the format Plainday writes dates in (Dates): `format` ("DD.MM.YYYY", only ever
    //     one Dates.parse takes, or "") while `custom` is on, else the daily notes' names'. A data file
    //     saved before OBS-309 has none, and loads as { custom: true, format: "M/D/YY" } (upgraded), so a
    //     vault that already used Plainday keeps writing what it did.
    //   - marks (OBS-412): the mark Plainday writes and reads for a line's own note (`note`), 📝 in a new
    //     vault. A data file saved before OBS-412 has none: its vault's lines have ⋯, so it loads as
    //     { note: "⋯" } (upgraded), the next save keeps it, and nothing in its notes changes. A copy without one gives ⋯ too.
    //     Settings → Plainday → Marks changes it, with the lines already written (LineMarks, OBS-415);
    //     markProblem says what it can't be.
    //   - calendars (OBS-282): how far ahead Sync calendars writes events (`range`), and the calendars
    //     added by their private links, each { id, name, account, address, on }: `address` is your email
    //     address on that calendar, by which the calendar reader leaves out an invitation you declined. A calendar's link is never here: it's in this device's secret storage, under
    //     `plainday-calendar-<this vault's key>-<its id>` (link(), storeLink()), so it's never in a note,
    //     Plainday's data file, the console or a notice. The vault's key, random and kept in this vault's
    //     own local storage (vaultKey()), keeps two vaults apart on a phone, where Obsidian keeps one
    //     secret storage for every vault. Sync calendars syncs every calendar that's on and has a link on
    //     this device (OBS-275). `recurring` is recurring events' projects, [{ title, links }]: the ⭕ and
    //     🗃️ links each series' upcoming lines get (recurringOf), null in settings saved before OBS-275,
    //     which reads as none.
    //   - folders (OBS-283): where projects and areas live (`projects`), where Plainday puts a note it
    //     makes before the note has a project (`inbox`, Plainday's own: Obsidian's Default location for
    //     new notes decides where notes you make go), where finished projects go (`archive`), the
    //     weekly, monthly and yearly notes' patterns (`week`, `month`, `year`, OBS-349: folders and name
    //     in one, read as Notebook Navigator reads its own, such as "[Journal]/gggg/gggg[w]ww"; blank is
    //     as before, TimeReport.periodFolders' rule and Plainday's own names), and the error log note
    //     (`errorLog`: blank is errorLogPath's rule). `patterns` says the three are patterns: a file or a
    //     copy without it is from before OBS-349, when each was a plain folder, and normalize() turns each
    //     into the pattern for the same place and names ("Planner/weeks" → "[Planner/weeks]/gggg[w]ww"). Every command reads them from here (folders(), errorLogPath()), so no folder is written
    //     into a command. Changing one moves no notes. The daily notes' folder, name and template are
    //     the Daily notes plugin's, never asked again here.
    //   - folders.clients (OBS-368): the client folders, one or more ("Clients" as it comes), where New client
    //     makes a client note, each with the template its clients are made from ({ folder, template }; blank
    //     is the Clients template's own name, as for the other templates). They can hold notes that aren't
    //     clients: the `client` tag says which are. Each is a folder that isn't Projects, the Inbox or the
    //     archive, inside one or holding one, nor inside or holding another client folder. One that clashes
    //     as Plainday loads is left out, with a notice, and never resets the three (normalize, clientsDropped).
    //   - folders.periodic (OBS-283): who owns the daily, weekly, monthly and yearly notes, which is one
    //     choice rather than a rule per note type: "daily-notes" (Plainday + the Daily Notes plugin: the
    //     plugin keeps the daily notes, Plainday the weekly, monthly and yearly folders and templates) or
    //     "notebook-navigator" (Notebook Navigator's calendar keeps all four, folders and templates, and
    //     Plainday asks for none of them). "" means neither has been chosen yet (OBS-336): Plainday never
    //     picks one itself, since installing Navigator turns its calendar on and would move where the
    //     daily notes are without a word. Until one is chosen, or while the chosen one is off,
    //     periodicProblem() says so: the settings show it, and the commands that need periodic notes
    //     stop (main.js).
    //   - templates (OBS-283): what each kind of note Plainday makes is made from. The weekly, monthly
    //     and yearly ones are used in the "daily-notes" source. `task` and `log` are the Task and Log
    //     templates AddTaskNote runs, `project` and `area` the Project and Area templates ProjectNotes runs
    //     (OBS-123), so no template path is written into a command. Blank means the template's own name
    //     (TEMPLATE_NAMES) in a Templates folder at the top of the vault, in every vault, Templater or not
    //     (defaultTemplatePath, OBS-316); the panel shows it.
    //
    // Whatever comes in, from the data file or a copy from another device, goes through normalize(),
    // so a value that doesn't read becomes its default and the rest can trust what they get.
    //
    // A data file that's there but doesn't read (a write cut off, a sync conflict) isn't "no
    // settings": Plainday says so, uses the defaults, and leaves the file alone until you change a
    // setting or paste your settings.
    //
    // A backup, or another device: plugin settings don't sync unless Obsidian Sync carries community
    // plugins, so copyText() is every setting as one block of text to copy by hand, and readCopy() and
    // replaceWith() take it back, on this device or another. A paste replaces this device's settings
    // but keeps the higher last number given, so no number is given twice. The copy carries each
    // calendar's link from this device's secret storage, beside the settings, and a paste stores them in
    // the other device's.
    // Invoice numbers have at most six digits
    static MAX_NUMBER = 999999;
    // A new vault's first invoice is 1001, and none has been given yet
    static FIRST_NUMBER = 1001;
    static FIRST_LAST_NUMBER = 1000;
    // What a copy is marked with, and its format's version
    static COPY_MARK = "plainday-settings";
    static COPY_VERSION = 1;
    // How far ahead Sync calendars writes events: the choices, and the days each means (OBS-282)
    static RANGES = [["1 week", 7], ["2 weeks", 14], ["3 weeks", 21], ["1 month", 31], ["2 months", 62], ["3 months", 92], ["6 months", 183]];
    static DEFAULT_RANGE = "2 months";
    // The mark for a line's own note: a new vault's, and the one every vault had before OBS-412
    static NOTE_MARK = "📝";
    static NOTE_MARK_BEFORE = "⋯";
    // What the note mark can't be (markProblem, OBS-415), each without its U+FE0F: what Plainday reads at a
    // line's end already, with what each marks; the marks from before OBS-208, which stop the time report
    // (TimeReport.oldMarksNotice); and what Obsidian reads as part of a link, or as formatting
    /** @type {Record<string, string>} */
    static USED_MARKS = { "⭕": "a line's project", "🗃": "a line's area", "🚩": "a line's due date", "↗": "the note a line was sent from", "➡": "a line's forward date", "🆓": "time you don't bill", "ℹ": "an event you're free during" };
    static OLD_MARKS = ["🗒", "🔗"];
    static LINK_SIGNS = ["[", "]", "|", "\\"];
    static FORMAT_SIGNS = ["`", "$", "*", "_"];
    // A calendar's ID, which also names its link in secret storage: lowercase letters and digits, as
    // secret storage's names must be
    static ID = /^[a-z0-9]{1,32}$/;
    static SECRET_PREFIX = "plainday-calendar-";
    // A recurring event's project or area link, as its lines get it: `[[Kestrel Outfitters 2026|⭕]]`
    static SERIES_LINK = /^\[\[[^[\]|]+\|\s*(?:⭕|🗃)\uFE0F?\s*\]\]$/u;
    // An email address, as much as the reader needs: something@something, with no spaces, and no / or
    // : so no link is ever taken for one
    static ADDRESS = /^[^\s@,;<>()"/:]+@[^\s@,;<>()"/:]+$/;
    // Text that holds a link, with its scheme or without (a server's name ending in a top-level domain,
    // then a path): a calendar's link pasted into its name or account is never kept there. "Team 2.0/Ops"
    // isn't one.
    static LINKISH = /:\/\/|^\s*(?:https?|webcals?):|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/\S/i;
    // Where this vault keeps its key for the names of its secrets (app.saveLocalStorage: this vault's,
    // on this device)
    static VAULT_KEY = "plainday-calendar-key";
    // Whether this device syncs calendars (syncHere), in this vault's local storage on this device
    static SYNC_HERE = "plainday-calendar-sync-here";
    // The system's folders in a new vault (OBS-283), which are the folders the system always used, so a
    // vault from before changes nothing. TimeReport keeps a copy for where Plainday isn't loaded (the
    // Raycast timer, the private tests), which settings.test.mjs holds to this one.
    static FOLDERS = { projects: "Projects", inbox: "Inbox", archive: "Archive" };
    // The client folders in a new vault (OBS-368), kept apart from FOLDERS, which TimeReport copies
    static CLIENTS = ["Clients"];
    // What each of the three is called in a message, by its setting's name
    static FOLDER_NAMES = { projects: "Projects", inbox: "Inbox", archive: "Archive" };
    // The weekly, monthly and yearly notes, by their unit
    static PERIODS = ["week", "month", "year"];
    // What Plainday names each when its field is blank, and the folder beside the daily notes it goes in
    /** @type {Record<"week" | "month" | "year", string>} */
    static PERIOD_NAMES = { week: "gggg[w]ww", month: "YYYY-MM", year: "YYYY" };
    /** @type {Record<"week" | "month" | "year", string>} */
    static PERIOD_FOLDERS = { week: "weeks", month: "months", year: "years" };
    // Who owns the periodic notes (folders.periodic): the Daily notes plugin with Plainday, or Notebook
    // Navigator's calendar. "" is neither chosen yet (OBS-336).
    static SOURCES = ["daily-notes", "notebook-navigator"];
    // Where a broken choice is fixed, for the notices that say so
    static PERIODIC_SETTING = "Settings → Plainday → Folders → Periodic notes";
    static SOURCE_NAMES = { "daily-notes": "Plainday + Daily Notes plugin", "notebook-navigator": "Notebook Navigator" };
    // What each template a command makes a note from is called. A blank field means it in this folder,
    // at the top of the vault: the same in every vault, and never a folder of this repository's
    // (Brian, 2026-11-17; Templates rather than Templater's folder, OBS-316, 11/22).
    static TEMPLATE_FOLDER = "Templates";
    static TEMPLATE_NAMES = { task: "Task", log: "Log", project: "Project", area: "Area", client: "Client", week: "Weekly Note", month: "Monthly Note", year: "Yearly Note" };
    // The error log note a blank setting means: at the top of the vault, in every vault (OBS-295)
    static ERROR_LOG = "Plainday error log.md";
    // The properties Plainday writes itself into each kind of note it makes, which a template's own
    // would give way to (Settings → Plainday → Note templates warns). Weekly and monthly notes get their
    // alias (PeriodicNotes, OBS-120), yearly notes nothing, task notes their tag, `parent` and `due`
    // (AddTaskNote.createTaskNote, OBS-121), logs their `parent`, `date`, `time`, `endTime` and `who` (EventLog,
    // OBS-122). List properties are combined with a template's, not replaced, so they never warn. A project's or an
    // area's template may set any of Plainday's other properties (a `rate_type`, a `status`), so they never warn
    // either (ProjectNotes, OBS-123).
    // A client's template may set them too (OBS-368).
    /** @type {Partial<Record<"week" | "month" | "year" | "task" | "log" | "project" | "area" | "client", string[]>>} */
    static WRITES = { week: ["aliases"], month: ["aliases"], year: [], task: ["tags", "parent", "due"], log: ["parent", "date", "time", "endTime", "who"], project: [], area: [], client: [] };
    static COMBINED = ["tags", "aliases"];
    // What loading says when the saved Projects, Inbox or archive didn't read: at the start, and when
    // Sync brings such a file
    static DROPPED_SYNC = "Plainday's settings file, changed by Sync, has Projects, Inbox and Archive folders that don't hold together (one is inside another, or isn't a folder), so it keeps the ones it had. Check them in Settings → Plainday → Folders.";

    constructor() {
        this.data = this.defaults();
        // Whether this device has settings saved
        this.saved = false;
        // Whether the data file is there but doesn't read
        this.unreadable = false;
        // Whether the saved settings have calendars (settings saved before OBS-282 have none)
        this.calendarsSaved = false;
        // Whether the saved settings have folders (settings saved before OBS-283 have none)
        this.foldersSaved = false;
        // Whether the saved settings have the marks (settings saved before OBS-412 have none)
        this.marksSaved = false;
    }

    // ---------------------------------------------------------------- pure

    /** @typedef {{ title: string, links: string[] }} Recurring */

    /**
     * Every setting at its default: what a new vault starts with
     * @returns {{
     *   invoices: { name: string, address: string[], terms: string, paymentNote: string, folder: string, firstNumber: number, lastNumber: number },
     *   editor: { listCursor: boolean, taskMarkers: boolean },
     *   dates: { custom: boolean, format: string },
     *   marks: { note: string, changing?: string[] },
     *   calendars: { range: string, list: Calendar[], recurring: Recurring[] | null },
     *   folders: { projects: string, inbox: string, archive: string, clients: Client[], periodic: string, week: string, month: string, year: string, errorLog: string, patterns: boolean },
     *   templates: { week: string, month: string, year: string, task: string, log: string, project: string, area: string },
     * }}
     * @typedef {{ id: string, name: string, account: string, address: string, on: boolean }} Calendar
     * @typedef {{ folder: string, template: string }} Client
     */
    defaults() {
        return {
            invoices: { name: "", address: [], terms: "", paymentNote: "", folder: "", firstNumber: Settings.FIRST_NUMBER, lastNumber: Settings.FIRST_LAST_NUMBER },
            editor: { listCursor: true, taskMarkers: true },
            dates: { custom: false, format: "" },
            marks: { note: Settings.NOTE_MARK },
            calendars: { range: Settings.DEFAULT_RANGE, list: [], recurring: null },
            folders: { ...Settings.FOLDERS, clients: Settings.CLIENTS.map((folder) => ({ folder, template: "" })), periodic: "", week: "", month: "", year: "", errorLog: "", patterns: true },
            templates: { week: "", month: "", year: "", task: "", log: "", project: "", area: "" },
        };
    }

    /**
     * The settings as they are now
     * @returns {ReturnType<Settings["defaults"]>}
     */
    get() {
        return this.data;
    }

    // One line of text, trimmed; "" for anything else
    /**
     * @param {unknown} v
     * @returns {string}
     */
    text(v) {
        return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
    }

    // A note's text: each line trimmed at its end, blank lines at the start and end dropped
    /**
     * @param {unknown} v
     * @returns {string}
     */
    multiline(v) {
        return typeof v === "string" ? v.split(/\r?\n/).map((l) => l.trimEnd()).join("\n").trim() : "";
    }

    // A list of lines, from a list or from text with one item per line: trimmed, blanks dropped
    /**
     * @param {unknown} v
     * @returns {string[]}
     */
    lines(v) {
        return [].concat(v ?? []).flatMap((x) => (typeof x === "string" || typeof x === "number" ? String(x).split(/\r?\n/) : []))
            .map((x) => x.trim()).filter(Boolean);
    }

    /**
     * A last invoice number: a whole number from 0 to 999999, as a number or as digits. { number, error },
     * with both null when blank.
     * @param {unknown} raw
     * @returns {{ number: number | null, error: string | null }}
     */
    lastNumberOf(raw) {
        if (raw === undefined || raw === null || (typeof raw === "string" && !raw.trim())) return { number: null, error: null };
        const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
        if (Number.isInteger(n) && n >= 0 && n <= Settings.MAX_NUMBER) return { number: n, error: null };
        return { number: null, error: `isn't a whole number from 0 to ${Settings.MAX_NUMBER}` };
    }

    /**
     * A first invoice number, as the panel takes it: a whole number from 1 to 999999. { number, error },
     * with both null when blank.
     * @param {unknown} raw
     * @returns {{ number: number | null, error: string | null }}
     */
    firstNumberOf(raw) {
        const n = this.lastNumberOf(raw);
        if (n.number === 0) return { number: null, error: `isn't a whole number from 1 to ${Settings.MAX_NUMBER}` };
        return n.error ? { number: null, error: `isn't a whole number from 1 to ${Settings.MAX_NUMBER}` } : n;
    }

    /**
     * Why `text` can't be the mark for a line's own note (OBS-415), as the panel says it, or "" when it can:
     * one emoji, symbol or punctuation mark that reads back as a link's label and means nothing else
     * @param {string} text
     * @returns {string}
     */
    markProblem(text) {
        const mark = text.trim(), bare = mark.replace(/[\uFE0E\uFE0F]/g, "");
        const used = Object.hasOwn(Settings.USED_MARKS, bare) ? Settings.USED_MARKS[bare] : null;
        if (used) return `${mark} already marks ${used}.`;
        if (Settings.OLD_MARKS.includes(bare)) return `Plainday reads ${mark} as a mark from an older version. Use another mark.`;
        // One character as you see it, whatever it's made of. A keycap (1️⃣) is an emoji that starts with its digit.
        const one = !!bare && [...new Intl.Segmenter().segment(mark)].length === 1;
        if (!one || (/^[\p{L}\p{N}\p{M}\p{Z}\p{Cc}\p{Cf}\p{Cs}\u2800]/u.test(bare) && !/^\d\u20E3$/.test(bare))) return "Use one emoji, symbol or punctuation mark, not a letter, number or space.";
        if (Settings.LINK_SIGNS.some((c) => bare.includes(c))) return `Obsidian reads ${mark} as part of a link. Use another mark.`;
        if (Settings.FORMAT_SIGNS.some((c) => bare.includes(c))) return `Obsidian reads ${mark} as formatting. Use another mark.`;
        return "";
    }

    /**
     * Settings from whatever was stored or pasted: each value that reads, else its default. The invoice
     * folder follows Billing.folderOf's rules, so it's always a folder in the vault, or "".
     * @param {unknown} raw
     * @param {FolderReader} [billing]
     * @returns {ReturnType<Settings["defaults"]>}
     */
    normalize(raw, billing = plainday.Billing) {
        const out = this.defaults();
        /**
         * @param {unknown} v
         * @returns {Record<string, unknown>}
         */
        const obj = (v) => (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {});
        const r = obj(raw), inv = obj(r.invoices), editor = obj(r.editor);
        // The folders first (OBS-283): the invoice folder can't be inside the archive. The three
        // system folders each read as a folder, or keep their default; three that don't hold together
        // (one inside another) are the defaults, which do.
        const folders = obj(r.folders), templates = obj(r.templates);
        for (const key of /** @type {const} */ (["projects", "inbox", "archive"])) {
            const read = billing.pathOf(typeof folders[key] === "string" ? folders[key] : null);
            if (read.folder && !read.error) out.folders[key] = read.folder;
        }
        if (this.foldersProblem(out.folders, billing)) Object.assign(out.folders, Settings.FOLDERS);
        // The client folders after the three, each on its own: one that clashes is left out, and never
        // resets the three (OBS-368). None left (all clashed, or a list emptied by hand) is "Clients" again,
        // unless that clashes too.
        out.folders.clients = this.clientsOf(folders.clients, out.folders, billing).clients;
        for (const key of /** @type {const} */ (["task", "log", "project", "area"])) out.templates[key] = this.notePathOf(templates[key], billing).path;
        for (const unit of /** @type {("week" | "month" | "year")[]} */ (Settings.PERIODS)) {
            let typed = typeof folders[unit] === "string" ? folders[unit] : null;
            // From before OBS-349, a plain folder: the pattern for the same place and names
            if (folders.patterns !== true && typed !== null) {
                const old = billing.pathOf(typed);
                typed = old.folder && !old.error ? Settings.patternFor(unit, old.folder) : null;
            }
            const read = this.patternOf(typed);
            // A pattern that doesn't read, or whose folder is in Projects, the Inbox or the archive, or
            // holds one, is as before
            out.folders[unit] = read.error || (read.folder && this.overlap(read.folder, out.folders)) ? "" : read.pattern;
            out.templates[unit] = this.notePathOf(templates[unit], billing).path;
        }
        out.folders.periodic = Settings.SOURCES.includes(folders.periodic) ? folders.periodic : "";
        out.folders.errorLog = this.notePathOf(folders.errorLog, billing).path;
        out.invoices.name = this.text(inv.name);
        out.invoices.address = this.lines(inv.address);
        out.invoices.terms = this.text(inv.terms);
        out.invoices.paymentNote = this.multiline(inv.paymentNote);
        out.invoices.folder = billing.folderOf(typeof inv.folder === "string" ? inv.folder : null, out.folders.archive).folder;
        out.invoices.firstNumber = this.firstNumberOf(inv.firstNumber).number ?? Settings.FIRST_NUMBER;
        out.invoices.lastNumber = this.lastNumberOf(inv.lastNumber).number ?? Settings.FIRST_LAST_NUMBER;
        if (typeof editor.listCursor === "boolean") out.editor.listCursor = editor.listCursor;
        if (typeof editor.taskMarkers === "boolean") out.editor.taskMarkers = editor.taskMarkers;
        const dates = obj(r.dates), format = this.text(dates.format), parse = plainday?.Dates?.constructor?.parse;
        if (typeof dates.custom === "boolean") out.dates.custom = dates.custom;
        // Only a format Dates takes (without Dates loaded, as in a test, Dates.format() checks it again)
        out.dates.format = format && (!parse || parse(format)) ? format : "";
        const note = this.text(obj(r.marks).note);
        if (!this.markProblem(note)) out.marks.note = note;
        // The marks of a change that didn't finish (startNoteMark, OBS-415): none once it did, and left out where
        // the file or copy says nothing of them, as one from a release before it (keepChanging)
        const stored = /** @type {unknown} */ (obj(r.marks).changing);
        const changing = (Array.isArray(stored) ? /** @type {unknown[]} */ (stored) : []).map((m) => this.text(m)).filter((m) => m !== out.marks.note && !this.markProblem(m));
        if (Array.isArray(stored)) out.marks.changing = changing;
        const calendars = obj(r.calendars);
        out.calendars.range = this.rangeOf(calendars.range) ?? Settings.DEFAULT_RANGE;
        // Each calendar with an ID that can name its link, once; only the keys a calendar has, so no
        // link in a copy or a hand-edited file ever reaches the data file
        const ids = new Set();
        for (const c of Array.isArray(calendars.list) ? calendars.list : []) {
            const cal = obj(c), id = typeof cal.id === "string" ? cal.id : "";
            if (!Settings.ID.test(id) || ids.has(id)) continue;
            ids.add(id);
            out.calendars.list.push({ id, name: this.linkFree(cal.name), account: this.linkFree(cal.account),
                address: this.addressOf(cal.address).address, on: typeof cal.on === "boolean" ? cal.on : true });
        }
        out.calendars.recurring = this.recurringOf(calendars.recurring);
        return out;
    }

    // ---------------------------------------------------------------- folders (OBS-283)

    /**
     * Who owns the daily, weekly, monthly and yearly notes: the setting, and only the setting (OBS-336).
     * "" while neither has been chosen; what reads a periodic note then reads the Daily notes plugin's,
     * as Schedule.dailyOpts does, so nothing throws, but the commands that need them don't run.
     * @returns {"daily-notes" | "notebook-navigator" | ""}
     */
    periodicSource() {
        const set = this.data.folders.periodic;
        return set === "daily-notes" || set === "notebook-navigator" ? set : "";
    }

    /**
     * What's wrong with the periodic notes' source, or null (OBS-336): nothing chosen ("none"), the Daily
     * notes plugin chosen and off ("daily-notes"), Notebook Navigator chosen and not on ("navigator-off"),
     * or on with its calendar set to the Daily notes plugin's ("navigator-calendar"); or, with the source
     * working, a kind of note that isn't set up ("patterns", periodicGaps, OBS-339). Read each time, so a
     * pattern cleared or changed later stops the commands again until it's fixed.
     * @returns {"none" | "daily-notes" | "navigator-off" | "navigator-calendar" | "patterns" | null}
     */
    periodicCase() {
        const source = this.periodicSource();
        if (!source) return "none";
        if (source === "daily-notes") {
            if (!app.internalPlugins?.plugins?.["daily-notes"]?.enabled) return "daily-notes";
        } else if (!this.navigatorCalendar()) {
            return app.plugins?.plugins?.["notebook-navigator"] ? "navigator-calendar" : "navigator-off";
        }
        const { missing, partial } = this.periodicGaps();
        return missing.length || partial.length ? "patterns" : null;
    }

    /**
     * The kinds of periodic note the chosen source doesn't set up so Plainday can use them (OBS-339):
     * `missing`, Notebook Navigator's weekly, monthly or yearly pattern left blank, which means Navigator
     * keeps no notes of that kind; `partial`, any kind whose names don't give the whole date
     * (periodicWarning), in either source. Navigator's daily pattern can't be blank (Navigator puts its
     * default back), a blank top folder is the top of the vault, and its quarterly notes aren't
     * Plainday's. With the Daily notes plugin, a blank field is Plainday's own pattern, which works.
     * @returns {{ missing: PeriodUnit[], partial: NoteUnit[] }}
     */
    periodicGaps() {
        const navigator = this.periodicSource() === "notebook-navigator";
        /** @type {PeriodUnit[]} */
        const periods = ["week", "month", "year"];
        const missing = navigator ? periods.filter((u) => !this.navigatorNote(u)) : [];
        /** @type {NoteUnit[]} */
        const units = ["day", ...periods.filter((u) => !missing.includes(u))];
        return { missing, partial: units.filter((u) => this.periodicWarning(u)) };
    }

    /**
     * The orange line under Settings → Plainday → Folders → Periodic notes, and under Define periodic
     * notes using, or "" when the chosen source works (OBS-336) and every kind is set up (OBS-339)
     * @returns {string}
     */
    periodicProblem() {
        const c = this.periodicCase();
        if (c === "none") return "Choose who keeps your periodic notes. Until then, Plainday finds none.";
        if (c === "daily-notes") return "The Daily notes plugin is off. Turn it on in Settings → Core plugins.";
        if (c === "patterns") return this.gapWords();
        if (c) return "Notebook Navigator isn't on, or its calendar doesn't make your periodic notes.";
        return "";
    }

    /**
     * What a command that needs periodic notes says instead of acting, or "" when the chosen source works
     * (OBS-336) and every kind is set up (OBS-339): the line's words, with where to fix it
     * @returns {string}
     */
    periodicNotice() {
        const where = Settings.PERIODIC_SETTING;
        const c = this.periodicCase();
        if (c === "none") return `Choose who keeps your periodic notes in ${where}. Until then, Plainday finds none.`;
        if (c === "daily-notes") return `Plainday's periodic notes come from the Daily notes plugin, which is off. Turn it on in Settings → Core plugins, or choose another in ${where}.`;
        if (c === "navigator-off") return `Plainday's periodic notes come from Notebook Navigator, which isn't on. Turn it on, or choose another in ${where}.`;
        if (c === "navigator-calendar") return `Plainday's periodic notes come from Notebook Navigator, but its calendar is set to the Daily notes plugin. Set it to Notebook Navigator, or choose another in ${where}.`;
        if (c === "patterns") {
            const fix = this.periodicSource() === "notebook-navigator" ? "Set the patterns in Settings → Notebook Navigator → Calendar." : `See ${where}.`;
            return `${this.gapWords()} ${fix}`;
        }
        return "";
    }

    /**
     * What periodicGaps finds, in words, naming every kind (OBS-339): "Notebook Navigator has no pattern
     * for weekly notes.", then "Weekly notes are named without their year, which Plainday needs.", or
     * "without their whole date" when the name has its year but leaves out another part
     * @returns {string}
     */
    gapWords() {
        const { missing, partial } = this.periodicGaps();
        const kind = { day: "daily", week: "weekly", month: "monthly", year: "yearly" };
        /** @param {NoteUnit[]} units */
        const list = (units) => {
            const words = units.map((u) => kind[u]);
            return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
        };
        /** @param {string} text */
        const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
        // A name with no year in it at all (Navigator's default week names one `W49`) is named without its year
        const noYear = partial.filter((u) => {
            const format = this.periodicFormat(u)?.format ?? "";
            return !/[YyGg]/.test(format.slice(format.lastIndexOf("/") + 1).replace(/\[[^\]]*\]/g, ""));
        });
        const rest = partial.filter((u) => !noYear.includes(u));
        return [
            missing.length ? `Notebook Navigator has no pattern for ${list(missing)} notes.` : "",
            noYear.length ? `${capital(list(noYear))} notes are named without their year, which Plainday needs.` : "",
            rest.length ? `${capital(list(rest))} notes are named without their whole date, which Plainday needs.` : "",
        ].filter(Boolean).join(" ");
    }

    /**
     * Notebook Navigator's settings when its calendar makes the periodic notes itself, else null. With
     * its integration set to the Daily notes plugin, that plugin owns them, so this is null.
     * @returns {Record<string, unknown> | null}
     */
    navigatorCalendar() {
        const nn = /** @type {Record<string, unknown> | undefined} */ (app.plugins?.plugins?.["notebook-navigator"]?.settings);
        return nn && nn.calendarIntegrationMode === "notebook-navigator" ? nn : null;
    }

    /**
     * Where Notebook Navigator's calendar puts a note of `unit` and what names it, from its pattern under
     * its periodic notes folder, read as one path (OBS-310): { folder, dateFolders, format, template },
     * split as splitPattern splits it ("[days]/YYYY-MM-DD" under "Planner" is the folder
     * "Planner/days" and the name "YYYY-MM-DD"; "YYYY/YYYYMMDD" is the folders "YYYY" and the name
     * "YYYYMMDD"). No periodic notes folder is the top of the vault, as Navigator reads it. Null when
     * its calendar isn't what makes them, or it has no pattern for that unit.
     * @param {"day" | "week" | "month" | "year"} unit
     * @returns {{ folder: string, dateFolders: string, format: string, template: string } | null}
     */
    navigatorNote(unit) {
        const nn = this.navigatorCalendar();
        if (!nn) return null;
        const key = { day: "File", week: "Week", month: "Month", year: "Year" }[unit];
        const pattern = typeof nn[`calendarCustom${key}Pattern`] === "string" ? String(nn[`calendarCustom${key}Pattern`]).trim() : "";
        if (!pattern) return null;
        const base = String(/** @type {{ periodicNotesFolder?: string }[] | undefined} */ (nn.vaultProfiles)?.[0]?.periodicNotesFolder ?? "").replace(/^\/+|\/+$/g, "");
        const { folder, dateFolders, format } = Settings.splitPattern(pattern);
        const template = typeof nn[`calendarCustom${key}Template`] === "string" ? String(nn[`calendarCustom${key}Template`]) : "";
        return { folder: [base, folder].filter(Boolean).join("/"), dateFolders, format, template };
    }

    // A periodic note's pattern as one path (OBS-310), split where Plainday needs it: the leading folders
    // that are all [literals] make the fixed `folder` ("[Journal]/YYYY-MM-DD" → "Journal"); the folders
    // after them, from the first with a date in it, are `dateFolders`, a format of their own ("YYYY/MM"),
    // "" for none; the part after the last `/` is the name's `format`. A `/` inside [brackets] is text,
    // as moment reads it: "[periodic/months]/YYYY-MM" is the folder "periodic/months".
    /**
     * @param {string} pattern
     * @returns {{ folder: string, dateFolders: string, format: string }}
     */
    static splitPattern(pattern) {
        const text = String(pattern ?? "");
        // Most formats have no folders, and this runs for every note in a pass over the vault
        if (!text.includes("/")) return { folder: "", dateFolders: "", format: text };
        const parts = [""];
        let open = false;
        for (const ch of text) {
            if (ch === "/" && !open) { parts.push(""); continue; }
            if (ch === "[") open = true;
            else if (ch === "]") open = false;
            parts[parts.length - 1] += ch;
        }
        const format = parts.pop() ?? "";
        let at = 0;
        const fixed = [];
        while (at < parts.length && parts[at].replace(/\[[^\]]*\]/g, "") === "") fixed.push(parts[at++].replace(/\[([^\]]*)\]/g, "$1"));
        return { folder: fixed.filter(Boolean).join("/"), dateFolders: parts.slice(at).join("/"), format };
    }

    // The pattern for notes in `folder` with Plainday's own names: "[Reference/Planner/weeks]/gggg[w]ww"
    /**
     * @param {"week" | "month" | "year"} unit
     * @param {string} folder
     * @returns {string}
     */
    static patternFor(unit, folder) {
        return `${folder ? `[${folder}]/` : ""}${Settings.PERIOD_NAMES[unit]}`;
    }

    /**
     * A weekly, monthly or yearly notes' pattern as typed (OBS-349), read as Notebook Navigator reads its
     * own: { pattern, folder, dateFolders, format, error }, split as splitPattern splits it, with "" for
     * none. Folder names go in [brackets], and every letter outside them is a date code. Outer and
     * doubled slashes go. Refused: `#` or `^`, which a link can't hold; a bracket that doesn't close; a
     * part that's blank, starts with a dot or has spaces around it; a character no file name holds; and
     * anything that isn't one line of text.
     * @param {unknown} raw
     * @returns {{ pattern: string, folder: string, dateFolders: string, format: string, error: string | null }}
     */
    patternOf(raw) {
        const none = { pattern: "", folder: "", dateFolders: "", format: "" };
        if (raw === undefined || raw === null) return { ...none, error: null };
        const shown = typeof raw === "string" ? raw.trim() : JSON.stringify(raw);
        const bad = { ...none, error: `isn't a folder and a name Plainday can use (${shown})` };
        if (typeof raw !== "string" || [...raw].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return bad;
        const pattern = raw.trim().replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
        if (!pattern) return { ...none, error: null };
        if (/[#^]/.test(pattern)) return { ...none, error: `holds a character Plainday can't link to, # or ^ (${shown})` };
        let open = false;
        for (const ch of pattern) {
            if ((ch === "[") === open && (ch === "[" || ch === "]")) return { ...none, error: `has a bracket that doesn't close (${shown})` };
            if (ch === "[" || ch === "]") open = !open;
        }
        if (open) return { ...none, error: `has a bracket that doesn't close (${shown})` };
        if (/[\\:*?"<>|]/.test(pattern)) return bad;
        const split = Settings.splitPattern(pattern);
        const parts = [...split.folder.split("/"), ...split.dateFolders.split("/"), split.format.replace(/\[([^\]]*)\]/g, "$1")];
        if (!split.format.replace(/\[\]/g, "") || parts.some((p) => p !== p.trim() || p.startsWith("."))) return bad;
        // A `/` in [brackets] is a folder only in the fixed folder: in a folder by date or the name it
        // would file notes where nothing checks, and the name's readers cut at the last `/`
        if (/\[[^\]]*\/[^\]]*\]/.test(`${split.dateFolders}/${split.format}`)) return bad;
        // A blank part between slashes inside the fixed folder's brackets: "[a//b]"
        if (/\/\/|^\/|\/$/.test(split.folder)) return bad;
        return { pattern, ...split, error: null };
    }

    /**
     * Where Plainday's own pattern puts a note of `unit` and what names it (OBS-349), split as
     * splitPattern splits it; null while its field is blank, which is as before
     * @param {"week" | "month" | "year"} unit
     * @returns {{ folder: string, dateFolders: string, format: string } | null}
     */
    ownNote(unit) {
        const pattern = this.data.folders[unit];
        return pattern ? Settings.splitPattern(pattern) : null;
    }

    // ---------------------------------------------------------------- periodic note names (OBS-299)

    /**
     * The format that names `unit`'s notes, as it's set, and whether Notebook Navigator's calendar sets
     * it: its pattern as typed, folders included, when it owns them and has one; otherwise, for the
     * daily notes, the Daily notes plugin's format; for the weekly, monthly and yearly notes, Plainday's
     * own pattern when that source isn't Navigator and the field has one (OBS-349). Null for those
     * Plainday names itself, which work.
     * @param {"day" | "week" | "month" | "year"} unit
     * @returns {{ format: string, navigator: boolean } | null}
     */
    periodicFormat(unit) {
        const nn = this.periodicSource() === "notebook-navigator" ? this.navigatorCalendar() : null;
        const key = { day: "File", week: "Week", month: "Month", year: "Year" }[unit];
        const pattern = typeof nn?.[`calendarCustom${key}Pattern`] === "string" ? String(nn[`calendarCustom${key}Pattern`]).trim() : "";
        if (pattern) return { format: pattern, navigator: true };
        const own = unit !== "day" && this.periodicSource() !== "notebook-navigator" ? this.data.folders[unit] : "";
        if (own) return { format: own, navigator: false };
        return unit === "day" ? { format: String(app.internalPlugins?.plugins?.["daily-notes"]?.instance?.options?.format || "YYYY-MM-DD"), navigator: false } : null;
    }

    /**
     * Whether a format's names give a note's whole date on their own, as Plainday needs while it reads a
     * note's date from its name alone. Only the name is read: the part after the format's last `/`;
     * the folders before it are where the note goes (OBS-310), not what tells its date. 9/30 of 1970 and of 2067, and each day from 12/28 to 1/4 at three
     * year-ends (2026, 1970 and 2067, inside moment's window for two-digit years), is named, then read
     * back strictly: the names work when each reads back as the same day, week (ISO when the name
     * counts by GGGG or WW, Settings.isoName), month or year.
     * @param {"day" | "week" | "month" | "year"} unit
     * @param {string} format
     * @param {string} locale the language the names are in
     * @returns {boolean}
     */
    namesWholeDate(unit, format, locale) {
        const name = format.slice(format.lastIndexOf("/") + 1);
        const same = unit === "week" && Settings.isoName(name) ? "isoWeek" : unit;
        const at = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d) => /** @type {MomentFn} */ (moment)([y, m, d]).locale(locale);
        const dates = [at(1970, 8, 30), at(2067, 8, 30),
            ...[2026, 1970, 2067].flatMap((y) => Array.from({ length: 8 }, (_, i) => at(y, 11, 28).add(i, "days")))];
        return dates.every((date) => {
            const back = /** @type {MomentFn} */ (moment)(date.format(name), name, locale, true);
            return back.isValid() && back.isSame(date, same);
        });
    }

    // Whether a week's name counts ISO weeks: GGGG or WW outside [brackets], as JumpToDate.isoWeeks reads it
    /**
     * @param {string} name
     * @returns {boolean}
     */
    static isoName(name) {
        return /[GW]/.test(name.replace(/\[[^\]]*\]/g, ""));
    }

    /**
     * The red line under a periodic notes folder row, or "" (OBS-299): when the notes' names don't give
     * the whole date (namesWholeDate), what Plainday needs. The row above says what names the notes and
     * where that's set, so the line doesn't repeat it (Brian, 11/20). Days are named in moment's
     * language, as Schedule.dailyNotePath names them; weeks, months and years in the week settings'
     * (DatePrompt.weekRules), as JumpToDate.periodName does. Folders by date need no line: Plainday files
     * and finds the notes in them (OBS-310).
     * @param {"day" | "week" | "month" | "year"} unit
     * @param {string} [locale]
     * @returns {string}
     */
    periodicWarning(unit, locale = unit === "day" ? moment.locale() : plainday.DatePrompt.weekRules().locale) {
        const set = this.periodicFormat(unit);
        return set ? this.nameWarning(unit, set.format, locale) : "";
    }

    /**
     * The same line for any format of `unit`, or "" when its names give the whole date: the panel checks
     * a pattern with it as it's typed (OBS-349)
     * @param {"day" | "week" | "month" | "year"} unit
     * @param {string} format the name, or a pattern whose last part is the name
     * @param {string} locale
     * @returns {string}
     */
    nameWarning(unit, format, locale) {
        if (this.namesWholeDate(unit, format, locale)) return "";
        const iso = Settings.isoName(format.slice(format.lastIndexOf("/") + 1));
        const needs = {
            day: "the year, month, and day, such as `YYYY-MM-DD`",
            week: `the week's year and number, such as \`${iso ? "GGGG-[W]WW" : "gggg[w]ww"}\``,
            month: "the year and month, such as `YYYY-MM`",
            year: "the year, such as `YYYY`",
        }[unit];
        return `Plainday reads a note's date from its name alone, so it needs ${needs}.`;
    }

    /**
     * Projects, the Inbox and the archive, as they're set
     * @returns {{ projects: string, inbox: string, archive: string }}
     */
    folders() {
        const { projects, inbox, archive } = this.data.folders;
        return { projects, inbox, archive };
    }

    /**
     * The client folders, as they're set (OBS-368)
     * @returns {string[]}
     */
    clientFolders() {
        return this.data.folders.clients.map((c) => c.folder);
    }

    /**
     * The template New client makes a client in `folder` from: the folder's own, else the Clients template's
     * own name in Templates
     * @param {string} folder
     * @returns {string}
     */
    clientTemplate(folder) {
        return this.data.folders.clients.find((c) => c.folder === folder)?.template || this.defaultTemplatePath("client");
    }

    /**
     * The client folder `path` is in, subfolders included, or null: what says a note is where a client goes
     * @param {string} path a note's or a folder's
     * @returns {string | null}
     */
    clientFolderOf(path) {
        const p = String(path ?? "").toLowerCase();
        return this.clientFolders().find((f) => p.startsWith(`${f.toLowerCase()}/`)) ?? null;
    }

    /**
     * The client folders a data file or a copy names, read: { clients, dropped }, each that reads and holds
     * together kept in order with its template, and each that doesn't, with why (clientProblem), in
     * `dropped`. Each is { folder, template }, or a folder's path alone, with no template of its own. A
     * missing or empty list is "Clients" as it comes; so is a list none of whose folders is kept, unless
     * "Clients" clashes too, which leaves none.
     * @param {unknown} raw
     * @param {{ projects: string, inbox: string, archive: string }} three
     * @param {{ pathOf: PathOf }} [billing]
     * @returns {{ clients: Client[], dropped: { folder: string, problem: string }[] }}
     */
    clientsOf(raw, three, billing = plainday.Billing) {
        /** @type {unknown[]} */
        const given = Array.isArray(raw) && raw.length ? raw : Settings.CLIENTS;
        /** @type {Client[]} */
        const clients = [];
        /** @type {{ folder: string, problem: string }[]} */
        const dropped = [];
        for (const item of given) {
            const entry = typeof item === "object" && item !== null ? /** @type {Record<string, unknown>} */ (item) : { folder: item };
            const typed = typeof entry.folder === "string" ? entry.folder : null;
            const read = billing.pathOf(typed);
            const shown = typed !== null ? typed.trim() : JSON.stringify(item);
            if (read.error) { dropped.push({ folder: shown, problem: `it ${read.error}` }); continue; }
            if (!read.folder) continue;
            const problem = this.clientProblem(read.folder, three, clients.map((c) => c.folder));
            if (problem) dropped.push({ folder: read.folder, problem });
            else clients.push({ folder: read.folder, template: this.notePathOf(entry.template, billing).path });
        }
        if (!clients.length && given !== Settings.CLIENTS) return { clients: this.clientsOf(Settings.CLIENTS, three, billing).clients, dropped };
        return { clients, dropped };
    }

    /**
     * Why `folder` can't be a client folder beside the three system folders and the other client folders
     * `others`, or "": it's one of them, inside one or holds one ("it's inside Projects")
     * @param {string} folder
     * @param {{ projects: string, inbox: string, archive: string }} three
     * @param {string[]} others
     * @returns {string}
     */
    clientProblem(folder, three, others) {
        const meets = this.overlap(folder, three);
        if (meets) {
            const named = meets.name === meets.folder ? meets.name : `${meets.name} (${meets.folder})`;
            return meets.how === "is" ? `it's the ${meets.name} folder` : meets.how === "in" ? `it's inside ${named}` : `${named} is inside it`;
        }
        return this.meetsClients(folder, others);
    }

    /**
     * Where `folder` meets one of the client folders `clients`, said from the folder's side ("it's inside the
     * client folder Clients"), or "": the check Projects, the Inbox, the archive, a periodic notes folder and
     * another client folder each make against them (OBS-368)
     * @param {string} folder
     * @param {string[]} [clients]
     * @returns {string}
     */
    meetsClients(folder, clients = this.clientFolders()) {
        const a = String(folder).toLowerCase();
        for (const f of clients) {
            const b = f.toLowerCase();
            if (a === b) return `it's the client folder ${f}`;
            if (a.startsWith(`${b}/`)) return `it's inside the client folder ${f}`;
            if (b.startsWith(`${a}/`)) return `the client folder ${f} is inside it`;
        }
        return "";
    }

    /**
     * What's wrong with a set of the three system folders, or null: the first that doesn't read, is the
     * top of the vault, or holds another or sits inside it (or is it), with the one it meets. `first`,
     * the one you're changing, is checked first.
     * @param {{ projects: string, inbox: string, archive: string }} folders
     * @param {{ pathOf: (raw: unknown) => { folder: string, error: string | null } }} [billing]
     * @param {"projects" | "inbox" | "archive" | null} [first]
     * @returns {{ key: "projects" | "inbox" | "archive", problem: string } | null}
     */
    foldersProblem(folders, billing = plainday.Billing, first = null) {
        /** @type {("projects" | "inbox" | "archive")[]} */
        const all = ["projects", "inbox", "archive"];
        const keys = first ? [first, ...all.filter((k) => k !== first)] : all;
        const lower = (f) => String(f).toLowerCase();
        for (const key of keys) {
            const read = billing.pathOf(folders[key]);
            if (read.error) return { key, problem: `it ${read.error}` };
            if (!read.folder) return { key, problem: "a folder is needed: notes can't go at the top of the vault" };
            for (const other of all) {
                if (other === key) continue;
                const a = lower(read.folder), b = lower(folders[other]);
                const name = Settings.FOLDER_NAMES[other] === folders[other] ? Settings.FOLDER_NAMES[other] : `${Settings.FOLDER_NAMES[other]} (${folders[other]})`;
                if (a === b) return { key, problem: `it's the ${Settings.FOLDER_NAMES[other]} folder already` };
                if (a.startsWith(`${b}/`)) return { key, problem: `it's inside ${name}` };
                if (b.startsWith(`${a}/`)) return { key, problem: `${name} is inside it` };
            }
        }
        return null;
    }

    /**
     * Where `folder` meets the system's own folders: the first of Projects, the Inbox and the archive
     * that it's inside, holds, or is, as { name, folder, how: "in" | "holds" | "is" }; else null
     * @param {string} folder
     * @param {{ projects: string, inbox: string, archive: string }} [folders]
     * @returns {{ name: string, folder: string, how: "in" | "holds" | "is" } | null}
     */
    overlap(folder, folders = this.data.folders) {
        const a = String(folder).toLowerCase();
        /** @type {[string, string][]} */
        const named = (/** @type {const} */ (["projects", "inbox", "archive"])).map((k) => /** @type {[string, string]} */ ([Settings.FOLDER_NAMES[k], folders[k]]));
        for (const [name, f] of named) {
            const b = String(f).toLowerCase();
            if (!b) continue;
            if (a === b) return { name, folder: f, how: "is" };
            if (a.startsWith(`${b}/`)) return { name, folder: f, how: "in" };
            if (b.startsWith(`${a}/`)) return { name, folder: f, how: "holds" };
        }
        return null;
    }

    /**
     * A note's path in a setting (the error log note, a template): { path, error }, with ".md" added when
     * it's left off and "" for none; it reads as a folder does
     * @param {unknown} raw
     * @param {{ pathOf: (raw: unknown) => { folder: string, error: string | null } }} [billing]
     * @returns {{ path: string, error: string | null }}
     */
    notePathOf(raw, billing = plainday.Billing) {
        const read = billing.pathOf(typeof raw === "string" ? raw : raw === undefined || raw === null ? null : raw);
        if (read.error) return { path: "", error: read.error.replace("isn't a folder in the vault", "isn't a note in the vault") };
        if (!read.folder) return { path: "", error: null };
        return { path: /\.md$/i.test(read.folder) ? `${read.folder.slice(0, -3)}.md` : `${read.folder}.md`, error: null };
    }

    /**
     * Where a template of `kind` sits when its field is blank: Templates/<its name>.md, in every vault
     * (OBS-316). The panel shows it, and the commands use it.
     * @param {"task" | "log" | "project" | "area" | "client" | "week" | "month" | "year"} kind
     * @returns {string}
     */
    defaultTemplatePath(kind) {
        return `${Settings.TEMPLATE_FOLDER}/${Settings.TEMPLATE_NAMES[kind]}.md`;
    }

    /**
     * The error log note: the setting's, else Plainday error log.md at the top of the vault
     * @returns {string}
     */
    errorLogPath() {
        return this.data.folders.errorLog || this.defaultErrorLogPath();
    }

    // The error log note a blank setting means, which the panel shows
    defaultErrorLogPath() {
        return Settings.ERROR_LOG;
    }

    /**
     * What the Note templates section warns under a template (OBS-80, 11/13): the properties `props`
     * (the template's own, by name) sets that Plainday writes itself into a note of that kind, or ""
     * @param {string[]} props
     * @param {string[]} writes
     * @returns {string}
     */
    templateWarning(props, writes) {
        const ours = new Set(writes.map((w) => w.toLowerCase()).filter((w) => !Settings.COMBINED.includes(w)));
        const both = [...new Set(props.filter((p) => ours.has(String(p).toLowerCase())))];
        if (!both.length) return "";
        const named = both.map((p) => `\`${p}\``);
        const list = named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
        return `Your template also sets ${list}; Plainday writes its own.`;
    }

    // ---------------------------------------------------------------- calendars (OBS-282)

    /**
     * One line of text, or "" when it holds a link, which a calendar's name and account never keep
     * @param {unknown} v
     * @returns {string}
     */
    linkFree(v) {
        const t = this.text(v);
        return Settings.LINKISH.test(t) ? "" : t;
    }

    /**
     * A sync range as the panel writes it ("2 months", in any case), or null
     * @param {unknown} raw
     * @returns {string | null}
     */
    rangeOf(raw) {
        const said = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ").toLowerCase() : "";
        return Settings.RANGES.find(([label]) => label === said)?.[0] ?? null;
    }

    // The ranges the panel offers, shortest first
    rangeLabels() {
        return Settings.RANGES.map(([label]) => label);
    }

    /**
     * How many days ahead a range reaches: the setting's, unless another is given
     * @param {string} [range]
     * @returns {number}
     */
    rangeDays(range = this.data.calendars.range) {
        const label = this.rangeOf(range) ?? Settings.DEFAULT_RANGE;
        return /** @type {[string, number]} */ (Settings.RANGES.find(([l]) => l === label))[1];
    }

    /**
     * Your email address on a calendar: { address }, in lower case without `mailto:`, "" when blank, or
     * { address: "", bad: true } when it isn't one (a link never is: it has a / or :)
     * @param {unknown} raw
     * @returns {{ address: string, bad: boolean }}
     */
    addressOf(raw) {
        const a = typeof raw === "string" ? raw.trim().replace(/^mailto:/i, "").toLowerCase() : "";
        if (!a) return { address: "", bad: false };
        return Settings.ADDRESS.test(a) ? { address: a, bad: false } : { address: "", bad: true };
    }

    /**
     * Recurring events' projects (OBS-275): [{ title, links }], each series by its title, with the ⭕ project
     * and 🗃️ area links its upcoming lines get; one entry a title, the links of two merged. Null when it
     * was never set (settings saved before OBS-275), which reads as none. Only links of that shape are
     * kept, so no calendar link can reach the data file this way.
     * @param {unknown} v
     * @returns {Recurring[] | null}
     */
    recurringOf(v) {
        if (!Array.isArray(v)) return null;
        /** @type {Map<string, string[]>} */
        const byTitle = new Map();
        for (const item of v) {
            const r = typeof item === "object" && item !== null ? /** @type {Record<string, unknown>} */ (item) : {};
            const title = typeof r.title === "string" ? r.title.replace(/\s+/g, " ").trim() : "";
            const links = (Array.isArray(r.links) ? r.links : []).filter((l) => typeof l === "string" && Settings.SERIES_LINK.test(l.trim()) && !Settings.LINKISH.test(l)).map((/** @type {string} */ l) => l.trim());
            if (!title || !links.length) continue;
            byTitle.set(title, [...new Set([...(byTitle.get(title) ?? []), ...links])]);
        }
        return [...byTitle].map(([title, links]) => ({ title, links }));
    }

    /**
     * A calendar in the list, by its ID
     * @param {string} id
     * @returns {Calendar | null}
     */
    calendar(id) {
        return this.data.calendars.list.find((c) => c.id === id) ?? null;
    }

    /**
     * This vault's key in the names of its calendar links: random, made the first time it's needed, and
     * kept in this vault's own local storage on this device
     * @returns {string}
     */
    vaultKey() {
        const kept = app.loadLocalStorage(Settings.VAULT_KEY);
        if (typeof kept === "string" && /^[a-z0-9]{8}$/.test(kept)) return kept;
        const key = this.randomId(8);
        app.saveLocalStorage(Settings.VAULT_KEY, key);
        return key;
    }

    /**
     * Whether this device is the one that syncs calendars (OBS-275): one device writes events into the
     * daily notes, and Sync brings them to the others. Kept in this vault's local storage on this device,
     * so a copy of the settings never carries it. Off until it's turned on, or until a calendar is added
     * here to an empty list.
     * @returns {boolean}
     */
    syncHere() {
        return app.loadLocalStorage?.(Settings.SYNC_HERE) === true;
    }

    /** @param {boolean} on */
    setSyncHere(on) {
        app.saveLocalStorage?.(Settings.SYNC_HERE, on ? true : null);
        // Its schedule starts or stops with it (OBS-276)
        plainday.CalendarSchedule?.start?.();
    }

    // What names a calendar's link in this device's secret storage: this vault's, by its ID
    secretId(id) {
        return `${Settings.SECRET_PREFIX}${this.vaultKey()}-${id}`;
    }

    /**
     * A calendar's link on this device, or null when this device has none
     * @param {string} id
     * @returns {string | null}
     */
    link(id) {
        const secret = app.secretStorage?.getSecret(this.secretId(id));
        return typeof secret === "string" && secret.trim() ? secret.trim() : null;
    }

    /**
     * Keeps a calendar's link in this device's secret storage
     * @param {string} id @param {string} link
     */
    storeLink(id, link) {
        if (!app.secretStorage) throw new Error("This version of Obsidian has no secret storage");
        app.secretStorage.setSecret(this.secretId(id), String(link).trim());
        // A new link isn't the one that stopped working (OBS-275)
        plainday.CalendarSync?.linkChanged?.(id);
        // Its events come in the schedule's first sync, not up to 15 minutes later (OBS-276)
        plainday.CalendarSchedule?.start?.();
    }

    /**
     * Blanks a calendar's link in this device's secret storage (it can't delete one)
     * @param {string} id
     */
    forgetLink(id) {
        if (this.link(id) !== null) app.secretStorage.setSecret(this.secretId(id), "");
    }

    /**
     * Whether a pasted copy's link is one Add calendar would take: https:// or webcal:// to a server, or
     * http:// to this device itself, with no spaces
     * @param {unknown} link
     * @returns {boolean}
     */
    isLink(link) {
        const text = String(link ?? "").trim();
        if (!/^(?:https?|webcals?):\/\/\S+$/i.test(text)) return false;
        try {
            const url = new URL(text.replace(/^webcals?:\/\//i, "https://"));
            if (!url.hostname) return false;
            return url.protocol === "https:" || ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
        } catch {
            return false;
        }
    }

    /**
     * The IDs of every calendar link this vault keeps on this device, whether or not a calendar in the
     * list has it (one removed on another device, which Sync took out of the list, keeps its link here).
     * Another vault's are never among them.
     * @returns {string[]}
     */
    storedIds() {
        const mine = `${Settings.SECRET_PREFIX}${this.vaultKey()}-`;
        return (app.secretStorage?.listSecrets() ?? [])
            .filter((name) => name.startsWith(mine))
            .map((name) => name.slice(mine.length));
    }

    // A link as two links to one calendar compare: trimmed, a webcal:// link as the https:// one it is
    sameLink(a, b) {
        const key = (l) => String(l ?? "").trim().replace(/^webcals?:\/\//i, "https://");
        return !!key(a) && key(a) === key(b);
    }

    /**
     * The calendar whose link on this device is `link`, other than `except`, or null
     * @param {string} link @param {string | null} [except]
     * @returns {Calendar | null}
     */
    calendarWithLink(link, except = null) {
        return this.data.calendars.list.find((c) => c.id !== except && this.sameLink(this.link(c.id), link)) ?? null;
    }

    /**
     * A new calendar's ID: random, and naming no calendar and no link on this device
     * @returns {string}
     */
    newId() {
        for (;;) {
            const id = this.randomId(10);
            if (!this.calendar(id) && this.link(id) === null) return id;
        }
    }

    /**
     * Random lowercase letters and digits, as many as `n`
     * @param {number} n
     * @returns {string}
     */
    randomId(n) {
        const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
        return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => letters[b % letters.length]).join("");
    }

    /**
     * Adds a calendar, switched on, with its link in this device's secret storage, and saves
     * @param {{ name: string, account?: string, address?: string, link: string }} calendar
     * @returns {Promise<Calendar>}
     */
    async addCalendar({ name, account = "", address = "", link }) {
        const first = !this.data.calendars.list.length;
        const id = this.newId();
        this.storeLink(id, link);
        /** @type {Calendar} */
        const calendar = { id, name: this.linkFree(name), account: this.linkFree(account), address: this.addressOf(address).address, on: true };
        this.data.calendars.list.push(calendar);
        try {
            await this.save();
        } catch (e) {
            this.data.calendars.list = this.data.calendars.list.filter((c) => c.id !== id);
            this.forgetLink(id);
            throw e;
        }
        // The device you add your first calendar on is the one that syncs them (OBS-275)
        if (first) this.setSyncHere(true);
        return calendar;
    }

    /**
     * Changes a calendar's name, account, address or switch, and saves; with `link`, keeps that as its
     * link on this device once saved
     * @param {string} id
     * @param {Partial<Omit<Calendar, "id">>} values
     * @param {string | null} [link]
     */
    async editCalendar(id, values, link = null) {
        const calendar = this.calendar(id);
        if (!calendar) throw new Error("That calendar isn't in the list any more");
        const before = { ...calendar };
        if (values.name !== undefined) calendar.name = this.linkFree(values.name);
        if (values.account !== undefined) calendar.account = this.linkFree(values.account);
        if (values.address !== undefined) calendar.address = this.addressOf(values.address).address;
        if (typeof values.on === "boolean") calendar.on = values.on;
        try {
            await this.save();
        } catch (e) {
            Object.assign(calendar, before);
            throw e;
        }
        if (link) this.storeLink(id, link);
    }

    /**
     * Takes a calendar out of the list, saves, and blanks its link on this device. Another device keeps
     * its own until a paste.
     * @param {string} id
     */
    async removeCalendar(id) {
        const list = this.data.calendars.list;
        const i = list.findIndex((c) => c.id === id);
        if (i < 0) return;
        const [gone] = list.splice(i, 1);
        try {
            await this.save();
        } catch (e) {
            list.splice(i, 0, gone);
            throw e;
        }
        this.forgetLink(id);
    }

    /**
     * The links this device has for a list of calendars, by ID: what a copy carries
     * @param {ReturnType<Settings["defaults"]>} [settings]
     * @returns {Record<string, string>}
     */
    links(settings = this.data) {
        /** @type {Record<string, string>} */
        const out = {};
        for (const { id } of settings.calendars?.list ?? []) {
            const link = this.link(id);
            if (link) out[id] = link;
        }
        return out;
    }

    /**
     * Every setting as one block of text, for Copy, with each calendar's link this device has
     * @param {ReturnType<Settings["defaults"]>} [settings]
     * @param {Record<string, string>} [links]
     * @returns {string}
     */
    copyText(settings = this.data, links = this.links(settings)) {
        return JSON.stringify({ [Settings.COPY_MARK]: Settings.COPY_VERSION, ...settings, ...(Object.keys(links).length ? { links } : {}) });
    }

    /**
     * A pasted block: { settings, links, withCalendars }, or { error } when it isn't a copy of
     * Plainday's settings. `links` holds the copy's link for each of its calendars that had one, by the
     * calendar's ID; `withCalendars` is false for a copy made before there were calendars, which a paste
     * leaves this device's as they are. A copy made before there were folders (OBS-283) carries this
     * device's folders and templates, so a paste leaves them as they are too.
     * @param {string} text
     * @param {FolderReader} [billing]
     * @returns {{ settings: ReturnType<Settings["defaults"]>, links: Record<string, string>, withCalendars: boolean, error?: undefined } | { error: string, settings?: undefined, links?: undefined, withCalendars?: undefined }}
     */
    readCopy(text, billing = plainday.Billing) {
        const not = { error: "That isn't a copy of Plainday's settings. Use Copy at the top of Settings → Plainday, then paste here what it copied." };
        const t = String(text ?? "").trim();
        if (!t) return { error: "Paste a copy of Plainday's settings here." };
        /** @type {Raw} */
        let raw;
        try { raw = /** @type {(text: string) => Raw} */ (JSON.parse)(t); } catch { return not; }
        if (typeof raw !== "object" || raw === null || !(Settings.COPY_MARK in raw)) return not;
        const settings = this.normalize(raw, billing);
        /** @type {Record<string, string>} */
        const links = {};
        /** @type {Record<string, unknown>} */
        const given = typeof raw.links === "object" && raw.links !== null ? raw.links : {};
        for (const { id } of settings.calendars.list) {
            const link = given[id];
            if (typeof link === "string" && this.isLink(link)) links[id] = link.trim();
        }
        // A copy from before folders is read with this device's folders and templates, and one whose
        // Projects, Inbox and archive don't hold together with this device's three, so its invoice folder
        // is checked against this device's archive
        const read = !this.hasFolders(raw) ? this.normalize({ ...raw, folders: this.data.folders, templates: this.data.templates }, billing)
            : this.foldersDropped(raw, settings, billing) ? this.normalize(this.withFolders(raw, this.folders()), billing) : settings;
        // A copy from before the date format (OBS-309) leaves this device's as it is
        if (!this.hasDates(raw)) read.dates = { ...this.data.dates };
        // One from before the marks (OBS-412) was made where every line had ⋯
        if (!this.hasMarks(raw)) read.marks = { note: Settings.NOTE_MARK_BEFORE };
        return { settings: read, links, withCalendars: this.hasCalendars(raw) };
    }

    /**
     * The settings a paste leaves: the copy's, with the higher of the two last invoice numbers given
     * @param {ReturnType<Settings["defaults"]>} copy
     * @param {ReturnType<Settings["defaults"]>} [now]
     * @returns {ReturnType<Settings["defaults"]>}
     */
    pasted(copy, now = this.data) {
        const out = /** @type {(text: string) => typeof copy} */ (JSON.parse)(JSON.stringify(copy));
        out.invoices.lastNumber = Math.max(copy.invoices.lastNumber, now.invoices.lastNumber);
        return out;
    }

    // ---------------------------------------------------------------- the data file

    // Reads the saved settings, or the defaults on a device with none saved yet. Obsidian's loadData
    // gives null when there's no data file, and undefined when there is one that doesn't read: then the
    // defaults hold, and a notice says so.
    async load() {
        const plugin = plainday.plugin;
        if (!plugin) return;
        const raw = await /** @type {Promise<Raw>} */ (plugin.loadData());
        this.unreadable = raw === undefined;
        this.saved = raw !== null;
        this.calendarsSaved = this.hasCalendars(raw);
        this.foldersSaved = this.hasFolders(raw);
        this.marksSaved = this.hasMarks(raw);
        this.data = this.normalize(this.upgraded(raw) ?? {});
        if (this.foldersDropped(raw, this.data)) new Notice(this.droppedNotice(), 0);
        const clients = this.clientsDropped(raw, this.data);
        if (clients) new Notice(clients, 0);
        if (this.unreadable) {
            new Notice(`Plainday couldn't read its settings file, ${plugin.manifest.dir}/data.json, so it's using the defaults. It leaves the file as it is until you change a setting in Settings → Plainday or paste your settings again.`, 0);
        }
    }

    // Whether a data file as loaded has calendars, or doesn't read
    /**
     * @param {Raw} raw
     * @returns {boolean}
     */
    hasCalendars(raw) {
        return raw === undefined || (typeof raw === "object" && raw !== null && typeof raw.calendars === "object" && raw.calendars !== null);
    }

    // What loading says when the saved Projects, Inbox or archive didn't read: the folders it uses instead
    droppedNotice() {
        const { projects, inbox, archive } = this.folders();
        return `Plainday's Projects, Inbox and Archive folders in its settings file don't hold together (one is inside another, or isn't a folder), so it's using Projects \`${projects}\`, Inbox \`${inbox}\` and Archive \`${archive}\`. Set them in Settings → Plainday → Folders.`;
    }

    // Whether Projects, the Inbox or the archive a data file names didn't survive normalize(): one that
    // doesn't read, or three that don't hold together, which went back to the defaults
    /**
     * @param {Raw} raw
     * @param {ReturnType<Settings["defaults"]>} settings
     * @param {{ pathOf: PathOf }} [billing]
     * @returns {boolean}
     */
    foldersDropped(raw, settings, billing = plainday.Billing) {
        const f = typeof raw === "object" && raw !== null && typeof raw.folders === "object" && raw.folders !== null ? raw.folders : null;
        if (!f) return false;
        return /** @type {const} */ (["projects", "inbox", "archive"]).some((k) => typeof f[k] === "string" && f[k].trim() !== "" && billing.pathOf(f[k]).folder !== settings.folders[k]);
    }

    /**
     * What loading says when a client folder a data file names was left out (OBS-368), or "": each, and why
     * @param {Raw} raw
     * @param {ReturnType<Settings["defaults"]>} settings
     * @param {{ pathOf: PathOf }} [billing]
     * @returns {string}
     */
    clientsDropped(raw, settings, billing = plainday.Billing) {
        const f = typeof raw === "object" && raw !== null && typeof raw.folders === "object" && raw.folders !== null ? /** @type {Record<string, unknown>} */ (raw.folders) : null;
        if (!f || !Array.isArray(f.clients)) return "";
        const { dropped } = this.clientsOf(f.clients, settings.folders, billing);
        if (!dropped.length) return "";
        const each = dropped.map((d) => `\`${d.folder}\` (${d.problem})`).join("; ");
        return `Plainday left out ${dropped.length === 1 ? "a client folder" : "client folders"} its settings file names: ${each}. Check them in Settings → Plainday → Folders.`;
    }

    // A data file or a copy with `three` (Projects, the Inbox and the archive) in place of its own
    /**
     * @param {Raw} raw
     * @param {{ projects: string, inbox: string, archive: string }} three
     * @returns {Record<string, unknown>}
     */
    withFolders(raw, three) {
        /** @type {Record<string, unknown>} */
        const r = typeof raw === "object" && raw !== null ? raw : {};
        const f = typeof r.folders === "object" && r.folders !== null ? r.folders : {};
        return { ...r, folders: { ...f, ...three } };
    }

    // Whether a data file or a copy has a date format (one from before OBS-309 has none)
    /**
     * @param {Raw} raw
     * @returns {boolean}
     */
    hasDates(raw) {
        return typeof raw === "object" && raw !== null && typeof raw.dates === "object" && raw.dates !== null;
    }

    // Whether a data file or a copy has the marks (one from before OBS-412 has none)
    /**
     * @param {Raw} raw
     * @returns {boolean}
     */
    hasMarks(raw) {
        return typeof raw === "object" && raw !== null && typeof raw.marks === "object" && raw.marks !== null;
    }

    // A data file as loaded, with a date format given when it was saved before OBS-309 had one: the
    // switch on with "M/D/YY", which is what Plainday wrote then; and with ⋯ for a line's own note when it
    // was saved before OBS-412, for the same reason. No file (null) or one that doesn't
    // read (undefined) stays as it is, so a new install starts with the switch off and 📝. load() and the demo
    // render (renderReports.mjs) both read a file through this.
    /**
     * @param {Raw} raw
     * @returns {Raw}
     */
    upgraded(raw) {
        if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
        const out = { ...raw };
        if (!this.hasDates(raw)) out.dates = { custom: true, format: "M/D/YY" };
        if (!this.hasMarks(raw)) out.marks = { note: Settings.NOTE_MARK_BEFORE };
        return out;
    }

    // Whether a data file or a copy has folders (one from before OBS-283 has none), or doesn't read
    /**
     * @param {Raw} raw
     * @returns {boolean}
     */
    hasFolders(raw) {
        return raw === undefined || (typeof raw === "object" && raw !== null && typeof raw.folders === "object" && raw.folders !== null);
    }

    // Writes the settings as they are now, through normalize(), so only the keys a setting has reach
    // the file: never a link, even one something put on a calendar in memory
    async save() {
        const plugin = plainday.plugin;
        if (!plugin) throw new Error("Plainday isn't loaded");
        await plugin.saveData(this.normalize(this.data));
        this.saved = true;
        this.calendarsSaved = true;
        this.foldersSaved = true;
        this.marksSaved = true;
        this.unreadable = false;
    }

    /**
     * Sets one section's values, and saves
     * @template {keyof ReturnType<Settings["defaults"]>} K
     * @param {K} section
     * @param {Partial<ReturnType<Settings["defaults"]>[K]>} values
     */
    async set(section, values) {
        Object.assign(this.data[section], values);
        await this.save();
    }

    // `marks` from Sync or a copy, with this device's change that didn't finish (OBS-415) where they say
    // nothing of one: its lines still have either mark
    /**
     * @param {{ note: string, changing?: string[] }} marks
     * @param {{ note: string, changing?: string[] }} before
     * @returns {{ note: string, changing?: string[] }}
     */
    keepChanging(marks, before) {
        if (marks.changing || !before.changing?.length) return marks;
        return { ...marks, changing: [before.note, ...before.changing].filter((m) => m !== marks.note) };
    }

    /**
     * Remembers, before the first line is changed, that some lines may soon have `note` while the mark is
     * still the one before: should the change not finish, the next one, whatever its mark, finds those too.
     * @param {string} note
     */
    async startNoteMark(note) {
        const before = this.data.marks, changing = before.changing ?? [];
        if (note === before.note || changing.includes(note)) return;
        this.data.marks = { ...before, changing: [...changing, note] };
        try {
            await this.save();
        } catch (e) {
            this.data.marks = before;
            throw e;
        }
    }

    /**
     * Saves the mark for a line's own note, with no change left to finish, and draws the open notes' links again by it. LineMarks.apply calls
     * it once the lines have the new one; a save that fails leaves the old one.
     * @param {string} note
     */
    async setNoteMark(note) {
        const before = this.data.marks;
        this.data.marks = { note, changing: [] };
        try {
            await this.save();
        } catch (e) {
            this.data.marks = before;
            throw e;
        }
        await this.redrawLinks();
    }

    // Draws the open notes' links again by the mark in the settings. One that fails is only logged: the mark
    // is saved by then, and the next note opened is drawn by it.
    async redrawLinks() {
        try {
            await plainday.TrailingLinks?.invoke();
        } catch (e) {
            console.error("Settings: couldn't draw the links again", e);
        }
    }

    /**
     * A folder or note renamed or moved in Obsidian (OBS-344): a setting that names it, or a folder holding
     * it, follows it, as Obsidian updates links, so the settings always name the folders Plainday reads.
     * Projects, the Inbox, the archive, the client folders (OBS-368), the invoice folder, the weekly, monthly
     * and yearly notes' patterns and the error log note; the daily notes' folder is the Daily notes plugin's, and Notebook Navigator's
     * patterns its own. Saves only when one changed. Returns the keys that changed.
     * @param {string} path
     * @param {string} oldPath
     * @returns {Promise<string[]>}
     */
    async followRename(path, oldPath) {
        const to = (/** @type {string} */ was) => (!was ? null : was === oldPath ? path : was.startsWith(`${oldPath}/`) ? `${path}${was.slice(oldPath.length)}` : null);
        const folders = this.data.folders, invoices = this.data.invoices;
        /** @type {string[]} */
        const changed = [];
        for (const key of /** @type {const} */ (["projects", "inbox", "archive"])) {
            const next = to(folders[key]);
            if (next !== null) { folders[key] = next; changed.push(key); }
        }
        // The client folders, each on its own (OBS-368)
        const clients = folders.clients.map((c) => ({ ...c, folder: to(c.folder) ?? c.folder }));
        if (clients.some((c, i) => c.folder !== folders.clients[i].folder)) { folders.clients = clients; changed.push("clients"); }
        for (const unit of /** @type {const} */ (["week", "month", "year"])) {
            const { folder, dateFolders, format } = Settings.splitPattern(folders[unit]);
            const next = to(folder);
            if (next !== null) { folders[unit] = [`[${next}]`, dateFolders, format].filter(Boolean).join("/"); changed.push(unit); }
        }
        // A blank error log setting is the note at the top of the vault, which follows the same way
        const log = to(this.errorLogPath());
        if (log !== null) { folders.errorLog = log; changed.push("errorLog"); }
        const invoice = to(invoices.folder);
        if (invoice !== null) { invoices.folder = invoice; changed.push("invoices"); }
        if (changed.length) await this.save();
        return changed;
    }

    /**
     * Raises the last invoice number to `n`, never lowering it, and saves
     * @param {number} n
     */
    async raiseLastNumber(n) {
        if (n <= this.data.invoices.lastNumber) return;
        await this.set("invoices", { lastNumber: n });
    }

    /**
     * Makes this device's settings the copy's (pasted() keeps the higher invoice number), saves, keeps
     * the copy's links in this device's secret storage, blanks every other calendar link this device
     * keeps, and applies the editor switches. A calendar the copy has without a link keeps the one this
     * device has, if any. A copy from before there were calendars (`withCalendars` false) leaves this
     * device's calendars and links as they are. A save that fails changes nothing.
     * @param {ReturnType<Settings["defaults"]>} copy
     * @param {Record<string, string>} [links]
     * @param {boolean} [withCalendars]
     */
    async replaceWith(copy, links = {}, withCalendars = true) {
        const before = this.data;
        const next = this.pasted(copy);
        if (!withCalendars) next.calendars = /** @type {(text: string) => typeof before.calendars} */ (JSON.parse)(JSON.stringify(before.calendars));
        // A copy from before recurring events were in the settings keeps this device's (OBS-275)
        else if (next.calendars.recurring === null) next.calendars.recurring = before.calendars.recurring;
        next.marks = this.keepChanging(next.marks, before.marks);
        this.data = next;
        try {
            await this.save();
        } catch (e) {
            this.data = before;
            throw e;
        }
        if (withCalendars) {
            const kept = new Set(next.calendars.list.map((c) => c.id));
            for (const [id, link] of Object.entries(links)) if (kept.has(id)) this.storeLink(id, link);
            for (const id of this.storedIds()) if (!kept.has(id)) this.forgetLink(id);
        }
        await plainday.ListCursor?.invoke();
        await plainday.TaskMarkers?.invoke();
        // A note mark changed on the other device (OBS-415): the open notes' links are drawn by it
        if (next.marks.note !== before.marks.note) await this.redrawLinks();
    }

    // Sync changed the data file: read it again, and apply the editor switches. A file caught mid-write (or
    // not downloaded yet) reads as undefined: the settings in memory stay until it reads. The last invoice
    // number stays the higher of the two. A file with no calendars, from a device on a release before
    // them, keeps this device's, and is written again with them, so they're there at the next start;
    // the same for folders and templates (OBS-283).
    async reload() {
        const plugin = plainday.plugin;
        if (!plugin) return;
        const raw = await /** @type {Promise<Raw>} */ (plugin.loadData());
        if (raw === undefined) return;
        this.unreadable = false;
        this.saved = raw !== null;
        const hadCalendars = this.calendarsSaved, hadFolders = this.foldersSaved;
        const nowCalendars = this.hasCalendars(raw), nowFolders = this.hasFolders(raw);
        // The same for folders and templates, from a device on a release before them (OBS-283): read with
        // this device's, so its invoice folder is checked against this device's archive
        const keepFolders = raw !== null && !nowFolders && hadFolders;
        const given = keepFolders ? { ...raw, folders: this.data.folders, templates: this.data.templates } : raw ?? {};
        // As a paste does: an older file from another device never lowers the number given here
        const next = this.pasted(this.normalize(given));
        const keep = raw !== null && !nowCalendars && hadCalendars;
        if (keep) next.calendars = this.data.calendars;
        // Projects, the Inbox and the archive that don't hold together (a file edited by hand, two devices'
        // changes merged) keep this device's, with a notice, rather than going back to the defaults: read
        // again with them, so the other folders and the invoice folder are checked against them, and
        // saved, so the next start doesn't read the file that didn't hold together
        const dropped = this.foldersDropped(given, next);
        const kept = dropped ? this.pasted(this.normalize(this.withFolders(given, this.folders()))) : next;
        if (dropped && keep) kept.calendars = this.data.calendars;
        // The same for recurring events' projects, from a device on the release before them (OBS-275)
        const keepRecurring = raw !== null && kept.calendars.recurring === null && this.data.calendars.recurring !== null;
        if (keepRecurring) kept.calendars.recurring = this.data.calendars.recurring;
        // And the date format, from a device on a release before it (OBS-309), kept in memory until a save
        if (raw !== null && !this.hasDates(raw)) kept.dates = { ...this.data.dates };
        // And the marks (OBS-412): this device's when it has them saved, and ⋯ when it doesn't, since such a
        // file comes from a vault whose lines have it
        const keepMarks = raw !== null && !this.hasMarks(raw);
        if (keepMarks) kept.marks = this.marksSaved ? { ...this.data.marks } : { note: Settings.NOTE_MARK_BEFORE };
        // Saved when they were, or the next start would read such a file as ⋯
        const saveMarks = keepMarks && this.marksSaved;
        const marks = this.keepChanging(kept.marks, this.data.marks), keepChanging = marks !== kept.marks;
        kept.marks = marks;
        const newMark = kept.marks.note !== this.data.marks.note;
        this.data = kept;
        if (dropped) new Notice(Settings.DROPPED_SYNC, 0);
        const clients = this.clientsDropped(given, kept);
        if (clients) new Notice(clients, 0);
        // save() sets both flags once the write lands; until then they stay as they were, so a write
        // that fails can't let the next reload take the defaults over this device's (OBS-283)
        if (keep || keepFolders || dropped || keepRecurring || saveMarks || keepChanging) await this.save();
        else { this.calendarsSaved = nowCalendars; this.foldersSaved = nowFolders; this.marksSaved = this.hasMarks(raw); }
        await plainday.ListCursor?.invoke();
        await plainday.TaskMarkers?.invoke();
        if (newMark) await this.redrawLinks();
    }
}
