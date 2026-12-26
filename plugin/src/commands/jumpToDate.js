import { Modal, moment, Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { TFile, WorkspaceLeaf } from "obsidian" */
/** @import { MomentFn } from "../host.js" */
/** @import { Period, WeekRules } from "../shared/datePrompt.js" */
/**
 * The note a date opens (target): where PeriodicNotes puts it, its kind, the date in words, and the
 * date read.
 * @typedef {{ path: string, name: string, kind: string, when: string, result: Period }} JumpTarget
 *
 * A week or a month in words (periodWords): its unit, its year, its week or month number, and whether
 * a year was typed.
 * @typedef {{ unit: "week" | "month", year: number, n: number, withYear: boolean }} PeriodWords
 */

export default class JumpToDate {
    // Set on this device when "Don't ask again" is ticked; Settings → Plainday → Other turns asking back
    // on (OBS-346)
    static SKIP_KEY = "obsidian-pm-jump-create-without-asking";

    // Command: type a date and open its note (OBS-89). A day opens its daily note; this, next or last
    // week, month or year opens the weekly, monthly or yearly note, and so does a note's own name
    // (2026w40, 2026-10). Weeks and names follow the user's settings (DatePrompt.weekRules). ⌘Enter
    // opens it in a split to the right. A note that doesn't exist yet is made after asking, as every
    // periodic note is made (PeriodicNotes.ensure).
    async invoke() {
        const rules = plainday.DatePrompt.weekRules();
        plainday.DatePrompt.open("Jump to", async (result, modal, event) => {
            modal.close();
            let target;
            try {
                target = this.target(result, rules);
                if (!app.vault.getFileByPath(target.path) && !this.skipping() && !(await this.confirm(target))) return;
                await this.openNote(target, { split: event.metaKey || event.ctrlKey, name: "Jump to date" });
            } catch (err) {
                console.error("JumpToDate:", err);
                new Notice(`Couldn't open ${target ? this.title(target) : "that note"}: ${err.message}`);
            }
        }, {
            periods: true,
            // Jumping goes back as often as forward: "9/16" is the closer 9/16, not always the next
            nearest: true,
            name: (text) => this.fromName(text, rules),
            // A week's note name after "Week starting 9/13", so "w38" shows it's 2026w38
            label: (result) => (result.unit === "week" ? this.periodName(result, rules) : null),
        });
    }

    // A week or a month in words, read before the date readers see them: "w38", "wk 38", "week 38", with a
    // year before or after ("2027 w1", "w1 2027"); "sep", "sept", "september", "Sep 2026",
    // "2026 sep", "9/2026". Without a year, this year. `months` and `short` are the locale's month
    // names. Returns { unit, year, n, withYear } (n the week or month number; withYear when a year was
    // typed), or null.
    /**
     * @param {string} text
     * @param {{ months: string[], short: string[], year: number }} names
     * @returns {PeriodWords | null}
     */
    static periodWords(text, { months, short, year }) {
        const t = String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
        const week = t.match(/^(?:(\d{4}) ?)?(?:w|wk|week) ?(\d{1,2})(?: (\d{4}))?$/);
        if (week) return week[1] && week[3] ? null : { unit: "week", year: Number(week[1] ?? week[3] ?? year), n: Number(week[2]), withYear: !!(week[1] ?? week[3]) };
        const numeric = t.match(/^(\d{1,2})\/(\d{4})$/);
        if (numeric) return { unit: "month", year: Number(numeric[2]), n: Number(numeric[1]), withYear: true };
        const named = t.match(/^(?:(\d{4}) )?([\p{L}.]+)(?: (\d{4}))?$/u);
        if (!named || (named[1] && named[3])) return null;
        const word = named[2].replace(/\.$/, "");
        const plain = (/** @type {string[]} */ names) => [].concat(names ?? []).map((n) => String(n).toLowerCase().replace(/\.$/, ""));
        let i = plain(months).indexOf(word);
        if (i < 0) i = plain(short).indexOf(word);
        if (i < 0 && word === "sept") i = 8;
        return i < 0 ? null : { unit: "month", year: Number(named[1] ?? named[3] ?? year), n: i + 1, withYear: !!(named[1] ?? named[3]) };
    }

    // Whether a week or a month ({ date, unit }, `date` its first day) is over by `today`
    /** @param {Period} period @param {string} today @returns {boolean} */
    static over({ date, unit }, today) {
        if (unit === "month") return date.slice(0, 7) < today.slice(0, 7);
        const [y, m, d] = date.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d + 6)).toISOString().slice(0, 10) < today;
    }

    // The locale's month names, full and short (a locale can keep separate forms for "in a date" and
    // "on its own"; the ones on their own are what you'd type)
    /**
     * @param {WeekRules} rules
     * @returns {{ months: string[], short: string[] }}
     */
    monthNames(rules) {
        const data = moment.localeData(rules.locale);
        const list = (/** @type {string[] | { standalone?: string[], format?: string[] }} */ names) => (Array.isArray(names) ? names : names?.standalone ?? names?.format ?? []);
        return { months: list(data.months()), short: list(data.monthsShort()) };
    }

    // A week or a month in words, or a periodic note's own name as typed ("2026w41", "2026-10",
    // "2027"): { date, unit }, or null. With `ahead` (Schedule), words without a year for a week or a
    // month that's over mean next year's: "jan" in October is the coming January.
    /**
     * @param {string} text
     * @param {WeekRules} rules
     * @param {{ ahead?: boolean }} [options]
     * @returns {Period | null}
     */
    fromName(text, rules, { ahead = false } = {}) {
        const words = JumpToDate.periodWords(text, { ...this.monthNames(rules), year: /** @type {MomentFn} */ (moment)().year() });
        if (words) {
            const found = this.fromWords(words, rules);
            if (ahead && found && !words.withYear && JumpToDate.over(found, /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD"))) {
                return this.fromWords({ ...words, year: words.year + 1 }, rules);
            }
            return found;
        }
        for (const unit of /** @type {("week" | "month" | "year")[]} */ (["week", "month", "year"])) {
            const m = /** @type {MomentFn} */ (moment)(text, rules.format[unit], rules.locale, true);
            if (m.isValid() && m.format(rules.format[unit]) === text) {
                // A week's name already reads as its first day; startOf("week") would move that to the
                // locale's first day, which for ISO weeks in English is the Sunday of the week before
                return { date: (unit === "week" ? m : m.clone().startOf(unit)).format("YYYY-MM-DD"), unit };
            }
        }
        return null;
    }

    // A week number counted the way the weekly notes count them (ISO weeks when their pattern uses
    // GGGG or WW, else the locale's), or a month number: { date, unit }, or null if there's no such week
    /**
     * @param {Pick<PeriodWords, "unit" | "year" | "n">} words
     * @param {WeekRules} rules
     * @returns {Period | null}
     */
    fromWords({ unit, year, n }, rules) {
        if (unit === "month") return n >= 1 && n <= 12 ? { date: `${year}-${String(n).padStart(2, "0")}-01`, unit } : null;
        const iso = this.isoWeeks(rules);
        const m = /** @type {MomentFn} */ (moment)().locale(rules.locale);
        if (iso) m.isoWeekYear(year).isoWeek(n).startOf("isoWeek");
        else m.weekYear(year).week(n).startOf("week");
        const same = iso ? m.isoWeekYear() === year && m.isoWeek() === n : m.weekYear() === year && m.week() === n;
        return n >= 1 && same ? { date: m.format("YYYY-MM-DD"), unit: "week" } : null;
    }

    // Whether the weekly notes count ISO weeks, Monday first: their pattern uses GGGG or WW outside [brackets]
    /**
     * @param {WeekRules} rules
     * @returns {boolean}
     */
    isoWeeks(rules) {
        return /[GW]/.test(rules.format.week.replace(/\[[^\]]*\]/g, ""));
    }

    // A week's, month's or year's note name, in the pattern's spelling and the user's locale
    /**
     * @param {{ date: string, unit: "week" | "month" | "year" }} period
     * @param {WeekRules} rules
     * @returns {string}
     */
    periodName({ date, unit }, rules) {
        return /** @type {MomentFn} */ (moment)(date, "YYYY-MM-DD", true).locale(rules.locale).format(rules.format[unit]);
    }

    // Opens the note `target` names in this tab, or in a split to the right, making it first when it isn't there,
    // without asking. One ⌘Z in a note it made puts it in the trash and shows the note you were on (Undo.outside,
    // OBS-422). `name` is what a notice calls it. Raycast's Open Daily, Weekly and Monthly Note call this from
    // outside (RAY-84), so it keeps its arguments and its result: { file, made }.
    /**
     * @param {JumpTarget} target
     * @param {{ split?: boolean, name?: string }} [options]
     * @returns {Promise<{ file: TFile, made: boolean }>}
     */
    async openNote(target, { split = false, name = `Open ${target.kind[0].toUpperCase()}${target.kind.slice(1)} Note` } = {}) {
        JumpToDate.stopUnlessSetUp();
        // This tab, chosen now, so it's the one whose note ⌘Z shows again; a split is new, so it has none
        const tab = split ? null : app.workspace.getLeaf(false);
        const run = async () => {
            const there = app.vault.getFileByPath(target.path), file = there ?? await this.create(target);
            plainday.Undo?.leaving?.();
            const leaf = tab ?? app.workspace.getLeaf("split", "vertical");
            await (there ? leaf.openFile(there) : this.open(file, leaf));
            return { file, made: !there };
        };
        return plainday.Undo?.outside ? plainday.Undo.outside(name, tab, run) : run();
    }

    // `file`, a note just made, opened in `leaf`: by openNote, and by Undo when ⇧⌘Z makes it again. In editing view, as
    // a new log opens, since ⌘Z works only there and a tab in reading view would keep to it.
    /** @param {TFile} file @param {WorkspaceLeaf} leaf @returns {Promise<void>} */
    async open(file, leaf) {
        await leaf.openFile(file, { state: { mode: "source" }, eState: { focus: true } });
        await plainday.Undo?.opened?.(leaf, file, "JumpToDate");
    }

    // The note a date opens: { path, name, kind, when, result }, where PeriodicNotes puts it. CalNav calls
    // this and create() from outside (RAY-68), so both keep their arguments and results. Both throw the
    // command's notice while the periodic notes aren't set up (Settings.periodicNotice, OBS-339), so
    // CalNav, which no command stops, shows it as its error.
    /**
     * @param {Period} result
     * @param {WeekRules} rules
     * @returns {JumpTarget}
     */
    target(result, rules) {
        JumpToDate.stopUnlessSetUp();
        const { unit, date } = result;
        const when = plainday.DatePrompt.spell(result, rules.weekStart);
        const { path, name, kind } = plainday.PeriodicNotes.where(unit, date, rules);
        return { path, name, kind, when, result };
    }

    // Throws what a command says while the periodic notes aren't set up (OBS-336, OBS-339), for CalNav
    static stopUnlessSetUp() {
        const notice = plainday.Settings?.periodicNotice?.() ?? "";
        if (notice) throw new Error(notice);
    }

    // The note as a question or a notice names it: a day in the date format Plainday writes ("9/20/26",
    // "20.9.26"), whatever its file is called (OBS-309); a week, month or year by its note's name, which
    // follows the user's own pattern ("2026w39")
    /** @param {JumpTarget} target @returns {string} */
    title(target) {
        return target.result.unit === "day" ? plainday.Dates.year(target.result.date) : target.name;
    }

    // The note made, as every periodic note is (PeriodicNotes.ensure): in its folder, with its alias, then
    // its template
    /** @param {JumpTarget} target @returns {Promise<TFile>} */
    async create(target) {
        JumpToDate.stopUnlessSetUp();
        const { unit, date } = target.result;
        return plainday.PeriodicNotes.ensure(unit, date);
    }

    // A weekly, monthly or yearly note's template: Notebook Navigator's for that calendar when it's the
    // source, else the one Settings → Plainday → Folders → Periodic notes names (OBS-283), else Weekly
    // Note, Monthly Note or Yearly Note in Templates (OBS-316); null when none is there. `asBefore` leaves
    // the setting out, for the panel to show what blank means.
    /**
     * @param {"week" | "month" | "year"} unit
     * @param {{ asBefore?: boolean }} [options]
     * @returns {TFile | null}
     */
    templateFor(unit, { asBefore = false } = {}) {
        const settings = plainday.Settings;
        // Notebook Navigator's calendar as the source: its own template for that calendar, and nothing
        // else, since it makes the note (OBS-283). Otherwise the setting, else Templates.
        const navigator = !asBefore && settings?.periodicSource?.() === "notebook-navigator";
        const set = asBefore || navigator ? "" : settings?.get().templates[unit] ?? "";
        const candidates = navigator ? [settings.navigatorNote(unit)?.template]
            : [set, settings?.defaultTemplatePath(unit)];
        for (const c of candidates) {
            if (!c) continue;
            const file = app.vault.getFileByPath(c.endsWith(".md") ? c : `${c}.md`);
            if (file) return file;
        }
        return null;
    }

    // Whether this device creates a missing note without asking. Kept in this vault's local storage on this
    // device, never in Plainday's settings file or a copy of it; the settings panel's switch, "Ask before
    // creating a missing note", reads and sets it (OBS-346).
    /** @returns {boolean} */
    skipping() {
        return app.loadLocalStorage(JumpToDate.SKIP_KEY) === true;
    }

    /** @param {boolean} on @returns {void} */
    setSkipping(on) {
        app.saveLocalStorage(JumpToDate.SKIP_KEY, on ? true : null);
    }

    // Asks before creating a note. Enter creates, Escape and Cancel don't. Resolves true to create.
    /** @param {JumpTarget} target @returns {Promise<boolean>} */
    confirm(target) {
        return new Promise((resolve) => {
            const modal = new Modal(app);
            let create = false;
            modal.titleEl.setText(`Create ${this.title(target)}?`);
            modal.contentEl.createEl("p", { text: `There's no ${target.kind} note for ${target.when} yet.` });
            const label = modal.contentEl.createEl("label");
            const box = label.createEl("input", { type: "checkbox" });
            label.appendText(" Don't ask again on this device");
            const buttons = modal.contentEl.createDiv({ cls: "modal-button-container" });
            const no = buttons.createEl("button", { text: "Cancel" });
            no.addEventListener("click", () => modal.close());
            const yes = buttons.createEl("button", { text: "Create", cls: "mod-cta" });
            const accept = () => { create = true; modal.close(); };
            yes.addEventListener("click", accept);
            // Enter creates, from the checkbox too, unless you've tabbed to Cancel
            modal.scope.register([], "Enter", () => { if (document.activeElement === no) modal.close(); else accept(); return false; });
            modal.onClose = () => {
                if (create && box.checked) this.setSkipping(true);
                resolve(create);
            };
            // Focus once the modal is open, a frame later (OBS-50)
            modal.onOpen = () => window.requestAnimationFrame(() => yes.focus());
            modal.open();
        });
    }
}
