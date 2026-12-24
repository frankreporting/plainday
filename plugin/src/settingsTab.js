// Settings → Plainday (OBS-80, OBS-281): the panel that shows Plainday's settings, which
// shared/settings.js keeps, loads and saves. It sits beside main.js, since Plainday makes it with
// itself (addSettingTab), and it isn't one of the classes Plainday makes by name.
//
// The panel is one list of sections, each a heading and its rows (sections()). Obsidian 1.13 and later
// draw it from that list, as setting definitions, and find each row in the settings search
// (getSettingDefinitions); an older Obsidian, down to the manifest's 1.11.4, calls display(), which
// draws the same list itself with Setting and SettingGroup. Each row draws its own control (`render`).
// A row can instead be a page of its own sections (`page`, the calendar list): Obsidian 1.13+ shows it
// as an entry you click through; display(), with no pages to draw, puts its sections after the row's.
//
// Each change is saved as it's made. The invoice folder and the first invoice number are checked as you
// type and saved when you leave the field (or the panel closes), so a value on its way to another one
// (`Ref` on the way to `Reference/Invoices`) is never kept. A value that doesn't read (a folder outside
// the vault or in Archive, a number that isn't one) is refused with a line under the field, and on
// leaving it the field goes back to the saved value.
//
// The sections, in order: Copy and Paste at the top, as links (for a backup, or another device), then
// Folders and Note templates (OBS-283), Dates (OBS-309: the daily notes' names' format, or one typed while the
// switch is on, saved only once Dates takes it), Invoices, Editor, Marks (OBS-415), and Calendars (OBS-282): Add calendar,
// the sync range and the help, then a group for each account with its calendars.
//
// Folders: Projects, the Inbox and the archive, each a real folder, none inside another; the daily
// notes' folder and name, shown from the Daily notes plugin, which keeps them; the weekly, monthly and
// yearly notes' patterns (OBS-349: folders and name in one, each with a sample of the note it makes now,
// as the daily notes' row has), and the error log note, blank for what Plainday did before, which the
// placeholder shows. A periodic notes row whose names don't give a note's whole date says so (OBS-299).
// Who keeps the periodic notes is chosen on their page, and nothing is until you choose: until then, or
// while the chosen plugin is off, an orange line says so there and under the row that opens it (OBS-336).
// The periodic notes' templates: the daily note's, shown the same way, and the weekly, monthly and
// yearly notes', each with a line when the template sets a property Plainday writes itself. Note
// templates: a line saying what Plainday does with a template (OBS-335), then the Task, Log, Project and
// Area templates. A blank template field means Templates/<its name>.md (OBS-316), and only a template
// you named that isn't there says so. Changing a folder moves no notes.
//
// A calendar's link is typed into a masked field, checked by downloading it once (CalendarFeed.check),
// and kept only in this device's secret storage (Settings.storeLink): never in a setting, a notice or
// the console. A link that fails isn't added, and the dialog says why, by the problem alone.
import { AbstractInputSuggest, ButtonComponent, Modal, moment, Notice, PluginSettingTab, requireApiVersion, setIcon, Setting, SettingGroup, TextAreaComponent, TextComponent } from "obsidian";
import { app, plainday } from "./host.js";

/** @typedef {ReturnType<import("./shared/settings.js").default["defaults"]>} Values */
/** @typedef {Values["calendars"]["list"][number]} Calendar */
/** @typedef {import("obsidian").Setting} Setting */
/** @typedef {import("obsidian").TFile} TFile */
/** @typedef {import("./host.js").MomentFn} MomentFn */
/** @typedef {{ name: string, desc: string, render: (setting: Setting) => void | (() => void), visible?: () => boolean, page?: Page }} Row */
/** @typedef {{ heading: string | null, rows: Row[] }} Section */
/** @typedef {{ displayValue: string | (() => string), desc?: string | DocumentFragment, sections: Section[] }} Page */

/** @param {unknown} e */
const messageOf = (e) => (e instanceof Error ? e.message : typeof e === "string" ? e : "something went wrong");

/**
 * A row of the panel: its name, its description, and what draws its control
 * @param {string} name @param {string} desc @param {(setting: Setting) => unknown} draw
 * @returns {Row}
 */
const row = (name, desc, draw) => ({ name, desc, render: (s) => { draw(s); } });

/**
 * A link among a row's controls, as Style Settings draws Import and Export
 * @param {Setting} setting @param {string} text @param {() => void} act
 */
const link = (setting, text, act) => {
    setting.controlEl.createEl("a", { text, href: "#" }, (a) => {
        a.addEventListener("click", (e) => {
            e.preventDefault();
            act();
        });
    });
};

/**
 * A row whose value is saved when you leave the field: `draw` returns what saves a value still waiting.
 * Obsidian 1.13+ runs a row's cleanup both when the panel closes (the row already off the page) and
 * when it draws the row again in place (Sync changed the settings while you typed): only the first
 * saves, so a half-typed value is never kept. display() keeps the save itself, for hide().
 * @param {string} name @param {string} desc @param {(setting: Setting) => () => void} draw
 * @returns {Row}
 */
const field = (name, desc, draw) => ({
    name, desc,
    render: (s) => {
        const save = draw(s);
        return Object.assign(() => { if (!s.settingEl.isConnected) save(); }, { save });
    },
});

/**
 * Folders to choose a folder setting from: the vault's own that the field would take, with `suggested`
 * (`Invoices` for the invoice folder) first while there's none. The folder typed exactly comes first,
 * then those that start with it, then those that hold it. Leaving the field while the list is open takes
 * the folder it highlights.
 * @extends {AbstractInputSuggest<string>}
 */
class FolderSuggest extends AbstractInputSuggest {
    /**
     * @param {import("obsidian").App} app @param {HTMLInputElement} inputEl @param {string} suggested
     * @param {(folder: string) => boolean} takes
     * @param {(() => (folder: string) => boolean) | null} [prepare] what the field takes, made once per
     *   query (OBS-283: its checks read the Planner's folders once, not once per folder)
     */
    constructor(app, inputEl, suggested, takes, prepare = null) {
        super(app, inputEl);
        this.suggested = suggested;
        this.takes = takes;
        this.prepare = prepare;
        // Each folder the list shows, by its row
        /** @type {Map<HTMLElement, string>} */
        this.drawn = new Map();
    }

    /** @param {string} query @returns {string[]} */
    getSuggestions(query) {
        const q = query.trim().toLowerCase();
        const takes = this.prepare ? this.prepare() : this.takes;
        const folders = this.app.vault.getAllFolders(false).map((f) => f.path).filter((f) => takes(f)).sort((a, b) => a.localeCompare(b));
        const all = !this.suggested || !takes(this.suggested) || folders.some((f) => f.toLowerCase() === this.suggested.toLowerCase()) ? folders : [this.suggested, ...folders];
        /** @param {string} f */
        const rank = (f) => { const l = f.toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : 2; };
        this.drawn = new Map();
        return all.filter((f) => f.toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b));
    }

    /** @param {string} folder @param {HTMLElement} el */
    renderSuggestion(folder, el) {
        el.addClass("plainday-folder-suggestion");
        el.createSpan({ cls: "plainday-folder-path", text: folder });
        this.drawn.set(el, folder);
    }

    /** The folder the open list highlights, or null when it's closed @returns {string | null} */
    highlighted() {
        for (const [el, folder] of this.drawn) if (el.isConnected && el.hasClass("is-selected")) return folder;
        return null;
    }

    /**
     * The folder the open list highlights when it's one you chose (OBS-283): you moved the highlight off
     * the first row, which Obsidian highlights by itself, or it starts with what you typed; else null.
     * The list's own ↑ and ↓ never reach the field, so where the highlight is says it.
     * @param {string} typed
     * @returns {string | null}
     */
    chosen(typed) {
        const lit = this.highlighted();
        if (!lit || !typed) return null;
        const first = [...this.drawn].find(([el]) => el.isConnected)?.[1];
        return lit !== first || lit.toLowerCase().startsWith(typed.toLowerCase()) ? lit : null;
    }
}

/**
 * Notes to choose a template from (OBS-283): the vault's own that the field would take, the one typed
 * exactly first, then those whose path starts with it, then those that hold it. Leaving the field while
 * the list is open takes the note it chose (FolderSuggest.chosen).
 * @extends {FolderSuggest}
 */
class NoteSuggest extends FolderSuggest {
    // How many notes the list shows at most
    static MAX = 50;

    /** @param {string} query @returns {string[]} */
    getSuggestions(query) {
        const q = query.trim().toLowerCase();
        /** @param {string} f */
        const rank = (f) => { const l = f.toLowerCase(); return l === q || l === `${q}.md` ? 0 : l.startsWith(q) ? 1 : 2; };
        const takes = this.prepare ? this.prepare() : this.takes;
        this.drawn = new Map();
        return this.app.vault.getMarkdownFiles().map((f) => f.path).filter((f) => f.toLowerCase().includes(q) && takes(f))
            .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).slice(0, NoteSuggest.MAX);
    }
}

// Copy (OBS-340): the copy in a box like Paste's, selected, to copy by hand (⌘C, or Select All and Copy
// on a phone), then Done. Plainday never touches the clipboard, which the community directory's scan
// lists against a plugin. The box stays editable, so a phone's Select All works on it.
class CopyModal extends Modal {
    /** @param {import("obsidian").App} app @param {string} text @param {boolean} withLinks */
    constructor(app, text, withLinks) {
        super(app);
        this.text = text;
        this.withLinks = withLinks;
    }

    onOpen() {
        this.setTitle("Copy settings");
        this.modalEl.addClass("plainday-copy");
        const box = new TextAreaComponent(this.contentEl).setValue(this.text);
        box.inputEl.rows = 6;
        this.contentEl.createEl("p", {
            cls: "setting-item-description",
            text: this.withLinks
                ? "Copy the text above and paste it using the Paste button in another device. Note: The text includes your calendar links, which work like passwords, and your invoice details, so keep it somewhere private."
                : "Copy the text above and paste it using the Paste button in another device. Note: The text includes your invoice details, so keep it somewhere private.",
        });
        const row = this.contentEl.createDiv({ cls: "modal-button-container" });
        new ButtonComponent(row).setButtonText("Done").setCta().onClick(() => this.close());
        window.setTimeout(() => {
            box.inputEl.focus();
            box.inputEl.select();
        }, 0);
    }

    onClose() {
        this.contentEl.empty();
    }
}

// Paste: a box to paste a copy into, as wide as the window (styles.css), then Cancel or Replace, which
// stays off until the box holds a copy; text that isn't one says so. Plainday never reads the clipboard
// (OBS-340), so the copy is pasted by hand.
class PasteModal extends Modal {
    /** @param {import("obsidian").App} app @param {(copy: Values, links: Record<string, string>, withCalendars: boolean) => Promise<void>} onReplace */
    constructor(app, onReplace) {
        super(app);
        this.onReplace = onReplace;
    }

    onOpen() {
        const settings = plainday.Settings;
        this.setTitle("Paste settings");
        this.modalEl.addClass("plainday-paste");
        const box = new TextAreaComponent(this.contentEl).setPlaceholder("Paste here");
        box.inputEl.rows = 6;
        const said = this.contentEl.createEl("p", { cls: "setting-item-description" });
        /** @type {Values | null} */
        let copy = null;
        /** @type {Record<string, string>} */
        let links = {};
        let withCalendars = true;
        const row = this.contentEl.createDiv({ cls: "modal-button-container" });
        new ButtonComponent(row).setButtonText("Cancel").onClick(() => this.close());
        const replace = new ButtonComponent(row).setButtonText("Replace").setCta().setDisabled(true);
        replace.onClick(() => {
            if (!copy) return;
            const chosen = copy;
            replace.setDisabled(true);
            this.onReplace(chosen, links, withCalendars).then(() => this.close(), (e) => {
                said.setText(`Couldn't save the settings: ${messageOf(e)}`);
                replace.setDisabled(false);
            });
        });
        box.onChange((text) => {
            const read = settings.readCopy(text);
            copy = read.settings ?? null;
            links = read.links ?? {};
            withCalendars = read.withCalendars ?? true;
            said.setText(read.error ?? "");
            replace.setDisabled(!copy);
        });
        window.setTimeout(() => box.inputEl.focus(), 0);
    }

    onClose() {
        this.contentEl.empty();
    }
}

// Marks' Change… (OBS-415): how many lines in how many notes would change, the notes, and what to do on another
// device. Change changes them and saves the mark (LineMarks.apply); Cancel changes nothing. `closed` hears
// that it closed, changed or not.
class MarkModal extends Modal {
    /** @param {import("obsidian").App} app @param {string} mark @param {() => void} closed */
    constructor(app, mark, closed) {
        super(app);
        this.mark = mark;
        this.closed = closed;
        // Closed while it's changing (Esc): the change goes on, and a notice says how it ended
        this.gone = false;
    }

    onOpen() {
        const { note, changing = [] } = plainday.Settings.get().marks, mark = this.mark;
        // The marks it changes: the one in use, and those of a change that didn't finish
        const was = [note, ...changing].filter((m) => m !== mark).join(" and ");
        /** @param {number} n @param {string} what */
        const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
        this.setTitle("Change the note mark");
        const said = this.contentEl.createEl("p", { text: "Counting…" });
        const list = this.contentEl.createDiv({ cls: "plainday-mark-notes" });
        list.hide();
        this.contentEl.createEl("p", { cls: "setting-item-description", text: "Use Plainday on another device without syncing its settings? Afterwards, use Copy settings here and Paste settings there." });
        const wrong = this.contentEl.createEl("p", { cls: "setting-item-description mod-warning" });
        const row = this.contentEl.createDiv({ cls: "modal-button-container" });
        const cancel = new ButtonComponent(row).setButtonText("Cancel").onClick(() => this.close());
        const change = new ButtonComponent(row).setButtonText("Change").setCta().setDisabled(true);
        const show = async () => {
            const notes = await plainday.LineMarks.plan(mark);
            const lines = notes.reduce((n, x) => n + x.lines, 0);
            said.setText(`${lines ? `This changes ${was} to ${mark} in ${count(lines, "line")} in ${count(notes.length, "note")}.` : `No lines have ${was}, so none will change.`} From then on, Plainday reads and writes only ${mark}.`);
            list.empty();
            list.toggle(lines > 0);
            for (const { file, lines: n } of notes) {
                list.createDiv({}, (el) => {
                    el.createSpan({ text: file.basename });
                    el.createSpan({ cls: "plainday-mark-count", text: count(n, "line") });
                });
            }
            change.setDisabled(false);
        };
        /** @param {unknown} e */
        const failed = (e) => wrong.setText(`Couldn't read your notes: ${messageOf(e)}`);
        change.onClick(() => {
            change.setDisabled(true);
            cancel.setDisabled(true);
            wrong.setText("");
            plainday.LineMarks.apply(mark).then((lines) => {
                new Notice(lines ? `Changed ${was} to ${mark} in ${count(lines, "line")}` : `Plainday now marks a line's note with ${mark}`);
                if (this.gone) this.closed();
                else this.close();
            }, async (e) => {
                const said = `Not finished: ${messageOf(e)}. The mark is still ${plainday.Settings.get().marks.note}.`;
                if (this.gone) {
                    new Notice(`${said} Change it again in Settings → Plainday → Marks to finish the rest.`, 0);
                    this.closed();
                    return;
                }
                cancel.setDisabled(false);
                wrong.setText(`${said} Press Change to finish the rest, or Cancel and choose another.`);
                await show().catch(failed);
            });
        });
        show().catch(failed);
    }

    onClose() {
        this.gone = true;
        this.contentEl.empty();
        this.closed();
    }
}

// What Add calendar and Edit say when a link fails, by the problem CalendarFeed gives; never the link
const PROBLEMS = {
    notLink: "That isn't a link. A calendar's private link starts with https:// or webcal://.",
    dead: "That link stopped working: it was reset or unpublished. Copy the calendar's link again.",
    unreachable: "Couldn't reach that link. Check that you're online and that the link is whole, then try again.",
    unreadable: "That link isn't a calendar.",
    slow: "That calendar took too long to read.",
};
/** @param {string} problem */
const problemText = (problem) => PROBLEMS[/** @type {keyof typeof PROBLEMS} */ (problem)] ?? "Couldn't read that link.";

// How to get the links (Add calendar's and Edit's "Where to find it"): that a link works like a
// password, where each provider keeps a calendar's link, and what doesn't work
const LINK_NOTE = "Treat calendar links like a password. If one leaks, reset at the source and get a new link. To sync a calendar that was shared with you, you'll need to ask the owner for the link.";
const HELP = [
    ["Google Calendar", "On the web: Settings, then the calendar under Settings for my calendars, then Integrate calendar. Copy the Secret address in iCal format."],
    ["iCloud", "In Calendar, share the calendar and turn on Public Calendar, then copy its link (it starts with webcal://)."],
    ["Outlook", "On the web: Settings, Calendar, Shared calendars, then Publish a calendar. Choose the calendar and Can view all details, then copy the ICS link."],
    ["A subscribed calendar", "(holidays, a team's schedule) uses the address you subscribed from. Apple publishes its holiday calendars at a public address."],
];
const HELP_LIMITS = "Also note that a Google Workspace or Microsoft 365 admin can disable private links.";

class CalendarHelpModal extends Modal {
    onOpen() {
        this.setTitle("How to get the links");
        this.contentEl.createEl("p", {}, (p) => {
            p.createEl("strong", { text: "NOTE:" });
            p.appendText(` ${LINK_NOTE}`);
        });
        const list = this.contentEl.createEl("ul");
        for (const [what, how] of HELP) {
            list.createEl("li", {}, (li) => {
                li.createEl("strong", { text: what });
                li.appendText(` ${how}`);
            });
        }
        this.contentEl.createEl("p", { text: HELP_LIMITS });
    }

    onClose() {
        this.contentEl.empty();
    }
}

/**
 * Account names to choose from: those the list already has, and the three providers
 * @extends {AbstractInputSuggest<string>}
 */
class AccountSuggest extends AbstractInputSuggest {
    /** @param {string} query @returns {string[]} */
    getSuggestions(query) {
        const q = query.trim().toLowerCase();
        const names = [...new Set([...plainday.Settings.get().calendars.list.map((c) => c.account).filter(Boolean), "Google", "iCloud", "Outlook"])];
        return names.filter((n) => n.toLowerCase().includes(q) && n !== query.trim());
    }

    /** @param {string} name @param {HTMLElement} el */
    renderSuggestion(name, el) {
        el.setText(name);
    }
}

// Add calendar, or Edit one: its link in a masked field, checked by downloading it once; its name,
// account and your address on it. Adding shows the name, account and address once the link reads,
// filled in from it. Editing shows them at once, with the link blank: a link typed there is checked
// and replaces this device's on Save.
class CalendarModal extends Modal {
    /**
     * @param {import("obsidian").App} app
     * @param {Calendar | null} calendar the one to edit, or null to add
     * @param {() => void} done
     */
    constructor(app, calendar, done) {
        super(app);
        this.calendar = calendar;
        this.done = done;
        this.closed = false;
    }

    onOpen() {
        const settings = plainday.Settings, feed = plainday.CalendarFeed;
        const editing = this.calendar;
        this.setTitle(editing ? `Edit ${editing.name || "calendar"}` : "Add calendar");
        this.modalEl.addClass("plainday-calendar");

        const linkSetting = new Setting(this.contentEl).setName(editing ? "New link" : "Private link");
        // Adding: the field's name and placeholder say what to paste, so the description is only the link
        // (Brian, 2026-11-17). Editing says what a blank field would leave alone.
        linkSetting.descEl.appendText(!editing ? ""
            : settings.link(editing.id) !== null ? "This calendar is already linked. Leave blank or paste a new link to replace it. "
                : "This device has no link for it yet. ");
        linkSetting.descEl.createEl("a", { text: "Where to find it", href: "#", cls: "plainday-link" }, (a) => a.addEventListener("click", (e) => {
            e.preventDefault();
            new CalendarHelpModal(this.app).open();
        }));
        // Masked by styles.css rather than as a password, so a phone's password manager doesn't offer to
        // keep it
        const linkInput = new TextComponent(linkSetting.controlEl).setPlaceholder("https://… or webcal://…");
        linkInput.inputEl.addClass("plainday-masked");
        linkInput.inputEl.autocomplete = "off";
        linkInput.inputEl.spellcheck = false;
        linkInput.inputEl.setAttribute("autocapitalize", "off");
        for (const ignore of ["data-1p-ignore", "data-lpignore", "data-bwignore"]) linkInput.inputEl.setAttribute(ignore, "true");
        // The eye shows the link as it was typed or pasted, to check it, and hides it again (Brian, 11/20)
        let shown = false;
        linkSetting.addExtraButton((b) => {
            const draw = () => b.setIcon(shown ? "eye-off" : "eye").setTooltip(shown ? "Hide link" : "Show link");
            draw();
            b.onClick(() => {
                shown = !shown;
                linkInput.inputEl.toggleClass("plainday-masked", !shown);
                draw();
            });
        });
        // What the check says: "Checking the link…", or why the link fails
        const said = this.contentEl.createEl("p", { cls: "setting-item-description plainday-calendar-said" });

        const details = this.contentEl.createDiv();
        const nameInput = new TextComponent(new Setting(details).setName("Name").controlEl);
        const accountInput = new TextComponent(new Setting(details).setName("Account").setDesc("Calendars are grouped under it.").controlEl);
        const accounts = new AccountSuggest(this.app, accountInput.inputEl);
        accounts.onSelect((name) => {
            accountInput.setValue(name);
            accounts.close();
        });
        // The email address you're invited at on this calendar: the sync leaves out invitations it declined
        const addressSetting = new Setting(details).setName("Email address for this calendar");
        const addressInput = new TextComponent(addressSetting.controlEl);
        addressInput.inputEl.autocomplete = "off";
        const addressLine = addressSetting.descEl.createDiv({ cls: "mod-warning" });
        if (editing) {
            nameInput.setValue(editing.name);
            accountInput.setValue(editing.account);
            addressInput.setValue(editing.address);
        } else {
            details.hide();
        }

        const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
        new ButtonComponent(buttons).setButtonText("Cancel").onClick(() => this.close());
        const go = new ButtonComponent(buttons).setCta().setButtonText(editing ? "Save" : "Check link");

        // Adding: the link that read, so a link changed afterwards has to be checked again
        /** @type {string | null} */
        let checked = null;
        let busy = false;
        const link = () => linkInput.getValue().trim();
        const address = () => settings.addressOf(addressInput.getValue());
        // A line under the address when it isn't one
        const showAddresses = () => {
            const { bad } = address();
            addressLine.setText(bad ? "That isn't an email address." : "");
            return !bad;
        };
        addressInput.onChange(showAddresses);

        // The link typed: its feed's name and the link it checked when it reads, or why not: not a link,
        // another calendar already has it, or the check's problem. The field takes no typing meanwhile.
        /** @returns {Promise<{ problem: string, name?: undefined, link?: undefined } | { name: string, link: string, problem?: undefined }>} */
        const check = async () => {
            const typed = link();
            if (!feed.isLink(typed)) return { problem: problemText("notLink") };
            const other = settings.calendarWithLink(typed, editing ? editing.id : null);
            if (other) return { problem: `${other.name || "Another calendar"} already has that link.` };
            said.setText("Checking the link…");
            linkInput.setDisabled(true);
            try {
                const got = await feed.check(typed);
                if (got.problem !== undefined) return { problem: problemText(got.problem) };
                if (link() !== typed) return { problem: "The link changed while it was checked. Check it again." };
                return { name: got.name, link: typed };
            } finally {
                linkInput.setDisabled(false);
            }
        };
        // A link pasted into the name or the account is never kept there
        const linkFree = () => {
            if (settings.linkFree(nameInput.getValue()) === nameInput.getValue().trim() && settings.linkFree(accountInput.getValue()) === accountInput.getValue().trim()) return true;
            said.setText("That's a link: paste it into the link field, not the name or the account.");
            return false;
        };
        // Adding, before the link has read: checks it, and shows its name, account and your address
        const checkNew = async () => {
            const got = await check();
            if (this.closed) return;
            if (got.problem !== undefined) {
                said.setText(got.problem);
                return;
            }
            checked = got.link;
            said.setText("");
            nameInput.setValue(got.name);
            accountInput.setValue(feed.account(got.link));
            addressInput.setValue(feed.address(got.link) ?? "");
            showAddresses();
            details.show();
            go.setButtonText("Add calendar");
            nameInput.inputEl.focus();
        };
        // The name, account and address as typed, when they'll do; else null, with the line that says why
        const values = () => {
            const name = nameInput.getValue().trim();
            if (!name) {
                said.setText("Give the calendar a name.");
                return null;
            }
            if (!linkFree() || !showAddresses()) return null;
            return { name, account: accountInput.getValue(), address: address().address };
        };
        // Adds the calendar, or saves the edit, after checking a new link. What's typed is read again after
        // the check, so a change made while it ran is kept.
        const save = async () => {
            if (!values()) return;
            /** @type {string | null} */
            let newLink = null;
            if (editing && link()) {
                const got = await check();
                if (this.closed) return;
                if (got.problem !== undefined) {
                    said.setText(got.problem);
                    return;
                }
                newLink = got.link;
            }
            const given = values();
            if (!given) return;
            if (!editing) {
                await settings.addCalendar({ ...given, link: checked ?? "" });
            } else {
                // A Google link to a person's calendar names them: your address, when you haven't given one
                const own = newLink ? feed.address(newLink) : null;
                if (!given.address && own) given.address = own;
                await settings.editCalendar(editing.id, given, newLink);
            }
            this.close();
            this.done();
        };
        const run = async () => {
            if (busy) return;
            busy = true;
            go.setDisabled(true);
            try {
                if (!editing && checked === null) await checkNew();
                else await save();
            } catch (e) {
                if (!this.closed) said.setText(`Couldn't save the calendar: ${messageOf(e)}`);
            } finally {
                busy = false;
                go.setDisabled(false);
            }
        };
        go.onClick(() => { void run(); });
        linkInput.inputEl.addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void run();
        });
        // Adding: a link changed after it read has to be checked again
        linkInput.onChange(() => {
            if (editing || checked === null || link() === checked) return;
            checked = null;
            details.hide();
            go.setButtonText("Check link");
        });
        // Adding: a pasted link is checked at once
        if (!editing) {
            linkInput.inputEl.addEventListener("paste", () => window.setTimeout(() => {
                if (checked === null && link()) void run();
            }, 0));
        }
        // Editing a calendar this device has the link for: its name; otherwise the link, which the list
        // says to paste
        window.setTimeout(() => (editing && settings.link(editing.id) !== null ? nameInput : linkInput).inputEl.focus(), 0);
    }

    onClose() {
        this.closed = true;
        this.contentEl.empty();
    }
}

export default class PlaindaySettingTab extends PluginSettingTab {
    // The line at the top of Note templates (Brian, 11/24; his wording from the test round, 11/25, OBS-335). True of all four kinds: Plainday writes
    // its own properties, then adds the template, through Templater when it's on, else with these three
    // filled in by Plainday (a template with Templater code is then left out, with a notice).
    // The line at the top of Folders → Clients (OBS-368; Brian's words, 12/2)
    static CLIENTS_LINE = "You can have more than one folder (e.g. People and Orgs) and an optional template for each to set unique properties.";
    static TEMPLATES_LINE = "Use templates to customize your notes. Plainday adds its own properties in addition to yours. Works with the Templater plugin, or Plainday can fill in {{title}}, {{date}} and {{time}}.";

    // Obsidian 1.13 and later: the sections as setting definitions, drawn and searched by Obsidian
    getSettingDefinitions() {
        /** @param {Section} section @returns {import("obsidian").SettingDefinitionGroup} */
        const group = ({ heading, rows }) => ({
            type: "group",
            ...(heading ? { heading } : {}),
            items: rows.map(({ name, desc, render, visible, page }) => (page
                ? { type: /** @type {const} */ ("page"), name, ...(page.desc || desc ? { desc: page.desc || desc } : {}), displayValue: page.displayValue, items: page.sections.map(group), ...(visible ? { visible } : {}) }
                : { name, ...(desc ? { desc } : {}), render, ...(visible ? { visible } : {}) })),
        });
        return this.sections().map(group);
    }

    // An Obsidian before 1.13: the same sections, drawn here. What a row returns saves a value still
    // waiting when the panel closes (hide), as Obsidian 1.13 runs it when it takes the row down.
    display() {
        this.containerEl.empty();
        /** @type {(() => void)[]} */
        const waiting = [];
        this.waiting = waiting;
        /** @type {{ el: HTMLElement, visible: () => boolean }[]} */
        const shown = [];
        this.shown = shown;
        /** @param {Section[]} sections */
        const draw = (sections) => {
            for (const { heading, rows } of sections) {
                const group = new SettingGroup(this.containerEl);
                if (heading) group.setHeading(heading);
                /** @type {Page[]} */
                const pages = [];
                for (const { name, desc, render, visible, page } of rows) {
                    if (page) {
                        if (!visible || visible()) pages.push(page);
                        continue;
                    }
                    group.addSetting((s) => {
                        s.setName(name);
                        if (desc) s.setDesc(desc);
                        const cleanup = render(s);
                        if (cleanup) waiting.push(/** @type {{ save?: () => void }} */ (cleanup).save ?? cleanup);
                        if (visible) shown.push({ el: s.settingEl, visible });
                    });
                }
                for (const page of pages) draw(page.sections);
            }
        };
        draw(this.sections());
        this.refreshShown();
    }

    // Shows or hides each row by its `visible`, after a switch changed it
    refreshShown() {
        if (requireApiVersion("1.13.0")) this.refreshDomState();
        else for (const { el, visible } of this.shown ?? []) el.toggle(visible());
    }

    hide() {
        // A client folder row Add folder made and left empty goes with the panel (OBS-368); one with a folder in it
        // is saved by its own save below
        this.addingClient = false;
        for (const save of this.waiting?.splice(0) ?? []) save();
    }

    // Draws the panel again, after a paste changed every value
    redraw() {
        if (requireApiVersion("1.13.0")) this.update();
        else this.display();
    }

    /** @returns {Section[]} */
    sections() {
        const settings = plainday.Settings;
        const now = () => settings.get();
        // A line under a setting saying what's wrong with what's typed (red), or something to know when
        // `warn` is false (orange), or nothing
        /** @type {WeakMap<Setting, HTMLElement>} */
        const lines = new WeakMap();
        // The settings whose line says a save failed, which the next save that works clears
        /** @type {WeakSet<Setting>} */
        const failed = new WeakSet();
        /** @param {Setting} setting @param {string} text @param {boolean} [warn] */
        const problem = (setting, text, warn = true) => {
            let line = lines.get(setting);
            if (!line) {
                line = setting.descEl.createDiv();
                lines.set(setting, line);
            }
            line.toggleClass("mod-warning", warn);
            line.toggleClass("plainday-caution", !warn);
            line.setText(text);
        };
        /**
         * Saves one section's values, and says so under `setting` when that fails
         * @template {keyof Values} K
         * @param {Setting} setting @param {K} section @param {Partial<Values[K]>} values
         * @returns {Promise<void>}
         */
        const store = (setting, section, values) => settings.set(section, values).then(
            () => { if (failed.delete(setting)) problem(setting, ""); },
            (e) => { failed.add(setting); problem(setting, `Couldn't save: ${messageOf(e)}`); },
        );
        // Folders and Note templates sit near the top; Other, which the same helper builds, goes last
        const [folders, templates, other] = this.folderSections(store, problem);
        // Whether the date format box shows: while a custom display format is on (OBS-309)
        let ownFormat = now().dates.custom;
        const Dates = plainday.Dates.constructor;
        const sample = "2026-09-17";

        return [
            {
                heading: null,
                rows: [
                    row("Backup and transfer", "Copy and paste settings between devices. Use this option when you're not syncing installed plugins. Pasting will overwrite existing settings.", (s) => {
                        link(s, "Copy", () => {
                            const links = settings.links();
                            new CopyModal(this.app, settings.copyText(settings.get(), links), Object.keys(links).length > 0).open();
                        });
                        s.controlEl.createSpan({ text: "|", cls: "plainday-separator" });
                        link(s, "Paste", () => {
                            new PasteModal(this.app, async (copy, links, withCalendars) => {
                                await settings.replaceWith(copy, links, withCalendars);
                                this.redraw();
                            }).open();
                        });
                    }),
                ],
            },
            folders, templates,
            {
                heading: "Dates",
                rows: [
                    row("Use custom display format", "Ex. Set your daily notes to YYYY-MM-DD but display dates in system dialogs and note aliases as M/D/YY.",
                        (s) => s.addToggle((t) => t.setValue(ownFormat).onChange((on) => {
                            ownFormat = on;
                            void store(s, "dates", { custom: on });
                            this.refreshShown();
                        }))),
                    {
                        ...row("Date format", "The day, month and year as numbers (ex. M/D/YY or DD.MM.YYYY). Plainday leaves out the year where it's clear, such as on task lines and in reports.", (s) => {
                            s.addText((t) => {
                                // The faint text is what an empty box gives: the daily notes' names' format
                                t.setPlaceholder(plainday.Dates.names()).setValue(now().dates.format).onChange((v) => {
                                    const format = v.trim();
                                    if (format && !Dates.parse(format)) {
                                        problem(s, `Not used: use numbers for the day, month and year (D or DD, M or MM, YY or YYYY), joined by /, . or -. Plainday keeps writing ${plainday.Dates.year(sample)}.`);
                                        return;
                                    }
                                    problem(s, "");
                                    void store(s, "dates", { format });
                                });
                            });
                        }),
                        visible: () => ownFormat,
                    },
                ],
            },
            {
                heading: "Invoices",
                rows: [
                    row("Your name or company name", "",
                        (s) => s.addText((t) => t.setValue(now().invoices.name).onChange((v) => { void store(s, "invoices", { name: v.trim() }); }))),
                    row("Address", "", (s) => s.addTextArea((t) => {
                        t.inputEl.rows = 3;
                        t.setValue(now().invoices.address.join("\n")).onChange((v) => { void store(s, "invoices", { address: settings.lines(v) }); });
                    })),
                    row("Terms", "e.g. Net 30",
                        (s) => s.addText((t) => t.setPlaceholder("Net 30").setValue(now().invoices.terms).onChange((v) => { void store(s, "invoices", { terms: v.trim() }); }))),
                    row("Note", "An optional message to include at the end of each invoice.", (s) => s.addTextArea((t) => {
                        t.inputEl.rows = 3;
                        t.setValue(now().invoices.paymentNote).onChange((v) => { void store(s, "invoices", { paymentNote: settings.multiline(v) }); });
                    })),
                    field("Invoice folder", "", (s) => {
                        const archive = () => settings.folders().archive;
                        /** @type {string | null} */
                        let waiting = null;
                        /** @type {import("obsidian").TextComponent | null} */
                        let input = null;
                        /** @type {FolderSuggest | null} */
                        let suggest = null;
                        // A folder that isn't in the vault yet: Invoice makes it, as it finds it
                        /** @param {string} folder */
                        const missing = (folder) => !!folder && !this.app.vault.getFolderByPath(String(plainday.Invoice.realFolder(folder)));
                        // Leaving the field: with something typed and the list open, the folder it highlights;
                        // else what's typed when it reads, and the saved folder at once when it doesn't, its
                        // line still saying why. Clearing the field leaves no folder chosen.
                        const save = () => {
                            const typed = input !== null ? input.getValue().trim() : "";
                            const pick = typed !== "" && suggest !== null ? suggest.highlighted() : null;
                            if (pick && input !== null) {
                                input.setValue(pick);
                                check(pick);
                            }
                            const folder = waiting, was = now().invoices.folder;
                            waiting = null;
                            if (folder !== null) problem(s, missing(folder) ? `“${folder}” doesn't exist yet. Invoice will create it.` : "", false);
                            input?.setValue(folder ?? now().invoices.folder);
                            // Plainday reads only the folder set here, so the invoices in the one before move too,
                            // after asking; Cancel puts the field back (OBS-344)
                            if (folder !== null && folder !== was) {
                                void plainday.Invoice.changeFolder(was, folder, async () => {
                                    await store(s, "invoices", { folder });
                                    return now().invoices.folder === folder;
                                }).then((moved) => {
                                    if (moved !== null) return;
                                    input?.setValue(now().invoices.folder);
                                    problem(s, missing(now().invoices.folder) ? `“${now().invoices.folder}” doesn't exist yet. Invoice will create it.` : "", false);
                                }).catch((e) => console.error("Plainday: couldn't move the invoices", e));
                            }
                        };
                        /** @param {string} v */
                        const check = (v) => {
                            const { folder, error, taken } = plainday.Billing.folderOf(v, archive());
                            const was = now().invoices.folder;
                            waiting = error ? null : folder;
                            problem(s, taken ? `${taken} is already used by Plainday. Please choose another location.`
                                : error ? `Not used: it ${error}. The invoice folder stays ${was ? `\`${was}\`` : "unchosen"}.` : "");
                        };
                        s.addText((t) => {
                            input = t;
                            t.setPlaceholder("Invoices").setValue(now().invoices.folder).onChange(check);
                            // Tab leaves before the list closes; a click elsewhere, by the change it makes
                            t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Tab") save(); });
                            t.inputEl.addEventListener("change", save);
                            const list = new FolderSuggest(this.app, t.inputEl, "Invoices", (f) => !plainday.Billing.folderOf(f, archive()).error);
                            suggest = list;
                            list.onSelect((folder) => {
                                t.setValue(folder);
                                check(folder);
                                save();
                                list.close();
                            });
                        });
                        if (missing(now().invoices.folder)) problem(s, `“${now().invoices.folder}” doesn't exist yet. Invoice will create it.`, false);
                        return save;
                    }),
                    // The number the panel shows; Invoice also goes past the last number given, which typing
                    // a first number sets to one less, and past the highest invoice in the vault
                    field("First invoice number", "Plainday will increment up from here, or from the next highest number if you already have a series of invoices in your vault.", (s) => {
                        /** @type {number | null} */
                        let waiting = null;
                        /** @type {import("obsidian").TextComponent | null} */
                        let input = null;
                        const save = () => {
                            const first = waiting;
                            waiting = null;
                            if (first !== null && first !== now().invoices.firstNumber) void store(s, "invoices", { firstNumber: first, lastNumber: first - 1 });
                            input?.setValue(String(first ?? now().invoices.firstNumber));
                        };
                        s.addText((t) => {
                            input = t;
                            t.inputEl.inputMode = "numeric";
                            t.setValue(String(now().invoices.firstNumber)).onChange((v) => {
                                waiting = settings.firstNumberOf(v).number;
                                problem(s, waiting === null ? `Not used: it isn't a whole number from 1 to 999999. The first invoice number stays ${now().invoices.firstNumber}.` : "");
                            });
                            t.inputEl.addEventListener("change", save);
                        });
                        return save;
                    }),
                ],
            },
            {
                heading: "Editor",
                rows: [
                    row("Keep the cursor after a list line's bullet or checkbox", "In Live Preview, prevent the cursor from resting inside the raw markdown for tasks and list items, so they stay rendered. You can still edit the markdown in Source mode or select to copy or delete.",
                        (s) => s.addToggle((t) => t.setValue(now().editor.listCursor).onChange((v) => {
                            void store(s, "editor", { listCursor: v }).then(() => plainday.ListCursor.invoke());
                        }))),
                    // Off, the theme's own look for these markers shows, as without Plainday (OBS-140)
                    row("Draw task markers", "Show events, forwarded, started and canceled tasks, and goals with their own icons. Turn this off if your theme already draws them.",
                        (s) => s.addToggle((t) => t.setValue(now().editor.taskMarkers).onChange((v) => {
                            void store(s, "editor", { taskMarkers: v }).then(() => plainday.TaskMarkers.invoke());
                        }))),
                ],
            },
            {
                heading: "Marks",
                rows: [
                    // Only Change… saves it, with the lines already written (OBS-415): leaving the field any other
                    // way puts the saved mark back
                    row("Note", "Links a task or event to its own note, at the end of its line. Changing it updates the lines already written.", (s) => {
                        const saved = () => now().marks.note;
                        // A press on Change…, which takes the focus from the field before its click comes
                        let pressing = false;
                        const input = new TextComponent(s.controlEl).setValue(saved());
                        input.inputEl.addClass("plainday-mark");
                        input.inputEl.setAttribute("aria-label", "Note mark");
                        const change = new ButtonComponent(s.controlEl).setButtonText("Change…").setDisabled(true);
                        const typed = () => input.getValue().trim();
                        // A change that didn't finish (OBS-415): either mark finishes it, the saved one too
                        const unfinished = () => {
                            const { changing = [] } = now().marks;
                            return changing.length && !plainday.LineMarks.running ? `Changing it to ${changing.join(" and ")} didn't finish, so some lines have that mark. Press Change… to finish, with either mark or another.` : "";
                        };
                        const back = () => {
                            input.setValue(saved());
                            change.setDisabled(!unfinished());
                            problem(s, unfinished());
                        };
                        input.onChange(() => {
                            const wrong = settings.markProblem(typed());
                            problem(s, wrong);
                            change.setDisabled(!!wrong || (typed() === saved() && !unfinished()));
                        });
                        back();
                        change.buttonEl.addEventListener("pointerdown", () => { pressing = true; });
                        s.controlEl.addEventListener("focusout", (e) => {
                            if (pressing || s.controlEl.contains(/** @type {Node | null} */ (e.relatedTarget))) return;
                            back();
                        });
                        input.inputEl.addEventListener("focus", () => { pressing = false; });
                        change.onClick(() => {
                            pressing = false;
                            const mark = typed();
                            if (settings.markProblem(mark) || (mark === saved() && !unfinished())) return back();
                            // While Plainday can't find the periodic notes, their lines would be left with the old mark
                            const missing = plainday.LineMarks.running ? "The last change is still going on." : settings.periodicNotice();
                            if (missing) {
                                back();
                                problem(s, missing);
                                return;
                            }
                            new MarkModal(this.app, mark, back).open();
                        });
                    }),
                ],
            },
            ...this.calendarSections(store),
            // Other comes last, after the calendars (Brian, 2026-11-17)
            other,
        ];
    }

    /**
     * Folders and Note templates (OBS-283). Each folder or note is checked as you type and saved when you
     * leave the field (or the panel closes), as the invoice folder is; one that doesn't read is refused
     * with a line under it, and the field goes back to the saved value. The daily notes' rows only show
     * what the Daily notes plugin has, which is where they're set.
     * @param {(setting: Setting, section: "folders" | "templates", values: Record<string, string>) => Promise<void>} store
     * @param {(setting: Setting, text: string, warn?: boolean) => void} problem
     * @returns {Section[]}
     */
    folderSections(store, problem) {
        const settings = plainday.Settings, billing = plainday.Billing;
        const Settings = /** @type {typeof import("./shared/settings.js").default} */ (settings.constructor);
        const now = () => settings.get();
        // The Daily notes plugin's folder, name format and template, as Schedule reads them
        const daily = () => /** @type {{ folder: string, dateFolders: string, format: string, template: string }} */ (plainday.Schedule.dailyOpts());

        /** @param {string} v */
        const code = (v) => `\`${v}\``;
        // A folder that isn't in the vault yet: the command that files a note there makes it
        /** @param {string} folder */
        const missingFolder = (folder) => !!folder && !this.app.vault.getFolderByPath(folder);
        /** @param {string} path */
        const missingNote = (path) => !!path && !this.app.vault.getFileByPath(path);
        /**
         * A folder or note field: `read(typed)` gives { value } or { error }; `saved()` the saved value;
         * `note(value)` the orange line for a value that reads ("" for none); `list(input)` the list to
         * choose from, which offers only what `read` takes (none for the error log). Leaving the field
         * with the list open takes the row it highlights only when you chose it (FolderSuggest.chosen),
         * so a folder you didn't choose never replaces what you typed. `more(box, typed)`, when given, draws
         * the field's other lines for what's typed, above that line (the periodic notes' sample, OBS-349),
         * and `picked(row)` is what a row chosen from the list puts in the field. `left(value)`, when given, hears
         * what leaving the field took: the value that reads, or null (a client folder row added and left empty
         * goes, OBS-368).
         * @param {string} name @param {string} desc
         * @param {{ saved: () => string, read: (v: string) => { value: string, error?: undefined } | { error: string, value?: undefined }, save: (s: Setting, value: string) => Promise<void>, placeholder: () => string, note: (value: string) => string, list: ((input: HTMLInputElement) => FolderSuggest) | null, was: (value: string) => string, more?: (box: HTMLElement, typed: string) => void, picked?: (row: string) => string, left?: (value: string | null) => void }} how
         * @returns {Row}
         */
        const pathField = (name, desc, how) => field(name, desc, (s) => {
            /** @type {string | null} */
            let waiting = null;
            /** @type {import("obsidian").TextComponent | null} */
            let input = null;
            /** @type {FolderSuggest | null} */
            let suggest = null;
            const box = how.more ? s.descEl.createDiv() : null;
            /** @param {string} v */
            const more = (v) => { if (box) how.more?.(box, v); };
            /** @param {string} row */
            const picked = (row) => how.picked?.(row) ?? row;
            /** @param {string} v */
            const check = (v) => {
                const got = how.read(v);
                waiting = got.error === undefined ? got.value : null;
                if (got.error !== undefined) problem(s, `Not used: ${got.error}. ${how.was(how.saved())}`);
                else problem(s, how.note(got.value), false);
                more(v);
            };
            // Leaving the field: with something typed and the list open, what it highlights; else what's
            // typed when it reads, and the saved value at once when it doesn't, its line still saying why
            const leave = () => {
                const typed = input !== null ? input.getValue().trim() : "";
                const row = suggest !== null ? suggest.chosen(typed) : null;
                const pick = row ? picked(row) : null;
                if (pick && input !== null) {
                    input.setValue(pick);
                    check(pick);
                }
                const value = waiting;
                waiting = null;
                if (value !== null && value !== how.saved()) void how.save(s, value);
                if (value !== null) problem(s, how.note(value), false);
                input?.setValue(value ?? how.saved());
                more(value ?? how.saved());
                how.left?.(value);
            };
            s.addText((t) => {
                input = t;
                t.setPlaceholder(how.placeholder()).setValue(how.saved()).onChange(check);
                t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Tab") leave(); });
                t.inputEl.addEventListener("change", leave);
                if (!how.list) return;
                const list = how.list(t.inputEl);
                suggest = list;
                list.onSelect((row) => {
                    const v = picked(row);
                    t.setValue(v);
                    check(v);
                    leave();
                    list.close();
                });
            });
            problem(s, how.note(how.saved()), false);
            more(how.saved());
            return leave;
        });

        // Projects, the Inbox and the archive carry no description: their names say what they hold, and
        // the manual has the detail (Brian, 2026-11-16)
        /** @type {Record<"projects" | "inbox" | "archive", string>} */
        const system = { projects: "Projects", inbox: "Inbox", archive: "Archive" };
        // A path with each folder the vault has spelled as it is there, in any case: `projects/clients` is
        // `Projects/Clients` (a Mac refuses a folder that differs from one it has only in case)
        /** @param {string} path */
        const spelled = (path) => (path ? String(plainday.Invoice.realFolder(path)) : path);
        // A note's path as the vault spells it: the note it already has in another case, else its folders
        // spelled as the vault spells them, with the name as typed
        /** @param {string} path */
        const spelledNote = (path) => {
            if (!path) return path;
            const there = /** @type {TFile | null} */ (app.vault.getAbstractFileByPathInsensitive?.(path) ?? app.vault.getFileByPath(path));
            if (there?.extension === "md") return there.path;
            const at = path.lastIndexOf("/");
            return at < 0 ? path : `${spelled(path.slice(0, at))}${path.slice(at)}`;
        };
        // The daily notes' folder and the weekly, monthly and yearly notes' folders in use: none of
        // Projects, the Inbox and the archive may be one of them, hold one, or sit inside one
        /** @returns {[string, string][]} */
        const planner = () => {
            const p = plainday.TimeReport.periodFolders();
            return /** @type {[string, string][]} */ ([["the daily notes' folder", daily().folder], ["the weekly notes' folder", p.week], ["the monthly notes' folder", p.month], ["the yearly notes' folder", p.year]]).filter(([, f]) => !!f);
        };
        /** @param {string} folder @param {[string, string][]} plan @returns {string | null} */
        const meetsPlanner = (folder, plan) => {
            const a = folder.toLowerCase();
            for (const [name, f] of plan) {
                const b = f.toLowerCase();
                if (a === b) return `it's ${name}`;
                if (a.startsWith(`${b}/`)) return `it's inside ${name}, ${f}`;
                if (b.startsWith(`${a}/`)) return `${name}, ${f}, is inside it`;
            }
            return null;
        };
        // What Projects, the Inbox or the archive takes: { value } as the vault spells it, or { error }. A
        // list passes the Planner's folders it read once (`plan`), and a folder from the vault (`own`),
        // already spelled as it is there.
        /**
         * @param {"projects" | "inbox" | "archive"} key @param {string} v
         * @param {{ plan?: [string, string][], own?: boolean }} [opts]
         * @returns {{ value: string, error?: undefined } | { error: string, value?: undefined }}
         */
        const systemRead = (key, v, { plan = planner(), own = false } = {}) => {
            const got = billing.pathOf(v);
            if (got.error) return { error: `it ${got.error}` };
            const folder = got.folder && !own ? spelled(got.folder) : got.folder;
            if (folder && this.app.vault.getFileByPath(folder)) return { error: "it's a note, not a folder" };
            const next = { ...settings.folders(), [key]: folder };
            const wrong = settings.foldersProblem(next, billing, key);
            if (wrong) return { error: wrong.problem };
            const planned = meetsPlanner(folder, plan);
            if (planned) return { error: planned };
            // Nor meet a client folder (OBS-368)
            const client = settings.meetsClients(folder);
            if (client) return { error: client };
            // The invoice folder can't be in the archive
            const invoices = now().invoices.folder;
            if (key === "archive" && invoices && billing.folderOf(invoices, folder).taken) return { error: `the invoice folder, ${invoices}, is inside it` };
            return { value: folder };
        };
        /** @param {"projects" | "inbox" | "archive"} key */
        const systemField = (key) => pathField(system[key], "", {
            saved: () => now().folders[key],
            read: (v) => systemRead(key, v),
            save: (s, value) => store(s, "folders", { [key]: value }),
            placeholder: () => Settings.FOLDERS[key],
            note: (value) => (missingFolder(value) ? `“${value}” doesn't exist yet. Plainday will create it when it first files a note there.` : ""),
            list: (input) => new FolderSuggest(this.app, input, Settings.FOLDERS[key], (f) => systemRead(key, f).error === undefined, () => {
                const plan = planner();
                return (f) => systemRead(key, f, { plan, own: true }).error === undefined;
            }),
            was: (value) => `${system[key]} stays ${code(value)}.`,
        });
        // The client folders (OBS-368): Clients, in Folders, opens a page of its own, as Periodic notes does
        // (Brian, 12/2). A line says what they're for, then each client folder has two rows, its Folder and the
        // Template its clients are made from, and a last row has Add folder. A Folder row Add folder makes waits,
        // empty and unsaved, until a folder is typed in it; left empty, it goes. Clearing a saved one takes it
        // and its template out, unless it's the only one. Each follows the rules the three follow, against
        // them, the periodic notes' folders and the other client folders.
        const clientList = () => now().folders.clients.map((c) => ({ ...c }));
        /**
         * @param {number} i the folder's place in the list; a row Add folder made is one past its end
         * @param {string} v
         * @param {{ plan?: [string, string][], own?: boolean }} [opts]
         * @returns {{ value: string, error?: undefined } | { error: string, value?: undefined }}
         */
        const clientRead = (i, v, { plan = planner(), own = false } = {}) => {
            const got = billing.pathOf(v);
            if (got.error) return { error: `it ${got.error}` };
            const list = settings.clientFolders();
            if (!got.folder) return list.length > 1 || i >= list.length ? { value: "" } : { error: "a folder is needed: New client makes clients there" };
            const folder = own ? got.folder : spelled(got.folder);
            if (this.app.vault.getFileByPath(folder)) return { error: "it's a note, not a folder" };
            const wrong = settings.clientProblem(folder, settings.folders(), list.filter((_, j) => j !== i)) || meetsPlanner(folder, plan);
            return wrong ? { error: wrong } : { value: folder };
        };
        /** @param {number} i @param {string} f @param {[string, string][]} [plan] */
        const clientTakes = (i, f, plan) => !!clientRead(i, f, { plan, own: true }).value;
        /** @param {number} i */
        const clientField = (i) => pathField("Folder", "", {
            saved: () => now().folders.clients[i]?.folder ?? "",
            read: (v) => clientRead(i, v),
            save: async (s, value) => {
                const list = clientList();
                // A new folder gets its Template row, and a cleared one loses both rows
                const added = i >= list.length;
                if (value) list[i] = { folder: value, template: list[i]?.template ?? "" };
                else list.splice(i, 1);
                this.addingClient = false;
                await store(s, "folders", { clients: list });
                if (!value || added) this.redraw();
            },
            placeholder: () => (i === 0 ? Settings.CLIENTS[0] : ""),
            note: (value) => (missingFolder(value) ? `“${value}” doesn't exist yet. Plainday will create it when it first makes a client there.` : ""),
            list: (input) => new FolderSuggest(this.app, input, i === 0 ? Settings.CLIENTS[0] : "", (f) => clientTakes(i, f), () => {
                const plan = planner();
                return (f) => clientTakes(i, f, plan);
            }),
            was: (value) => (value ? `The client folder stays ${code(value)}.` : "No folder is added."),
            // A row Add folder made, left empty, goes
            left: (value) => {
                if (value !== "" || i < now().folders.clients.length || !this.addingClient) return;
                this.addingClient = false;
                this.redraw();
            },
        });
        // A client folder's template, read and checked as the Note templates rows are
        /** @param {number} i */
        const clientTemplateField = (i) => pathField("Template", "", {
            saved: () => now().folders.clients[i]?.template ?? "",
            read: (v) => {
                const got = settings.notePathOf(v);
                if (got.error) return { error: `it ${got.error}` };
                return { value: got.path ? spelledNote(got.path) : "" };
            },
            save: async (s, value) => {
                const list = clientList();
                if (!list[i]) return;
                list[i].template = value;
                await store(s, "folders", { clients: list });
            },
            placeholder: () => settings.defaultTemplatePath("client"),
            note: (value) => {
                if (missingNote(value)) return `“${value}” isn't in the vault, so clients here are made without a template.`;
                const file = this.app.vault.getFileByPath(value || settings.defaultTemplatePath("client"));
                const props = Object.keys(file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {});
                return settings.templateWarning(props, Settings.WRITES.client);
            },
            list: (input) => new NoteSuggest(this.app, input, "", (f) => settings.notePathOf(f).error === null),
            was: (value) => `The template stays ${code(value || settings.defaultTemplatePath("client"))}.`,
        });
        /** @returns {Section[]} */
        const clientSections = () => [
            { heading: null, rows: [row("", PlaindaySettingTab.CLIENTS_LINE, () => {})] },
            ...now().folders.clients.map((_, i) => ({ heading: null, rows: [clientField(i), clientTemplateField(i)] })),
            {
                heading: null,
                rows: [
                    ...(this.addingClient ? [clientField(now().folders.clients.length)] : []),
                    row("", "", (s) => {
                        s.addButton((b) => b.setButtonText("Add folder").onClick(() => {
                            this.addingClient = true;
                            this.redraw();
                        }));
                    }),
                ],
            },
        ];
        // What the Clients row in Folders shows: its folder, or how many
        const clientsShown = () => {
            const list = settings.clientFolders();
            return list.length === 1 ? list[0] : `${list.length} folders`;
        };
        /** @type {Record<"week" | "month" | "year", string>} */
        const periods = { week: "Weekly", month: "Monthly", year: "Yearly" };
        const asBefore = () => plainday.TimeReport.periodFolders({ asBefore: true });
        // What a weekly, monthly or yearly notes' field takes (OBS-349): blank (as before), or a pattern,
        // folders and name in one, read as Notebook Navigator reads its own (Settings.patternOf), whose
        // fixed folder, spelled as the vault spells it, isn't Projects, the Inbox or the archive, doesn't
        // hold one and doesn't sit inside one
        /** @param {string} v @returns {{ value: string, error?: undefined } | { error: string, value?: undefined }} */
        const periodRead = (v) => {
            const got = settings.patternOf(v);
            if (got.error) return { error: `it ${got.error}` };
            const folder = got.folder ? spelled(got.folder) : "";
            const meets = folder ? settings.overlap(folder) : null;
            if (meets) {
                const named = meets.name === meets.folder ? meets.name : `${meets.name} (${meets.folder})`;
                return { error: meets.how === "is" ? `it's the ${meets.name} folder` : meets.how === "in" ? `it's inside ${named}` : `${named} is inside it` };
            }
            const client = folder ? settings.meetsClients(folder) : "";
            if (client) return { error: client };
            return { value: folder === got.folder ? got.pattern : [`[${folder}]`, got.dateFolders, got.format].filter(Boolean).join("/") };
        };
        // The weekly, monthly and yearly notes Plainday finds as the page opens, read once: what a
        // pattern being typed is checked against, so its line can say which it would no longer find
        /** @type {Record<"week" | "month" | "year", TFile[]> | null} */
        let found = null;
        const foundNow = () => {
            if (found) return found;
            const rules = plainday.DatePrompt.weekRules(), places = plainday.TimeReport.periodPlaces();
            /** @type {Record<"week" | "month" | "year", TFile[]>} */
            const all = { week: [], month: [], year: [] };
            for (const f of plainday.TaskIds.ownNotes()) {
                const unit = plainday.Schedule.periodOf(f, rules, places);
                if (unit) all[unit].push(f);
            }
            found = all;
            return all;
        };
        /** @type {Record<"week" | "month" | "year", string>} */
        const sampleWords = { week: "This week's note", month: "This month's note", year: "This year's note" };
        // The lines under a weekly, monthly or yearly notes' field, for what's typed: the note it makes
        // for this week, month or year, as PeriodicNotes.where would place it; then what's wrong with its
        // name, a folder that isn't there yet, and the notes it would leave behind. None for a value
        // that's refused, whose own line says why.
        /** @param {"week" | "month" | "year"} unit @param {HTMLElement} box @param {string} typed */
        const periodLines = (unit, box, typed) => {
            box.empty();
            const read = periodRead(typed);
            if (read.error !== undefined) return;
            const place = read.value ? Settings.splitPattern(read.value) : { folder: asBefore()[unit], dateFolders: "", format: Settings.PERIOD_NAMES[unit] };
            const now = /** @type {{ locale: string, weekStart: number, format: Record<string, string> }} */ (plainday.DatePrompt.weekRules());
            const rules = { ...now, format: { ...now.format, [unit]: place.format } };
            const today = /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD");
            const start = /** @type {MomentFn} */ (moment)(String(plainday.PeriodicNotes.start(unit, today, rules)), "YYYY-MM-DD", true).locale(rules.locale);
            const name = String(plainday.JumpToDate.periodName({ date: today, unit }, rules));
            const path = [place.folder, place.dateFolders ? start.format(place.dateFolders) : "", name].filter(Boolean).join("/");
            box.createDiv({ text: `${sampleWords[unit]}: ${code(path)}` });
            const warning = settings.nameWarning(unit, place.format, rules.locale);
            if (warning) box.createDiv({ cls: "mod-warning", text: warning });
            if (read.value && missingFolder(place.folder)) box.createDiv({ cls: "plainday-caution", text: `“${place.folder}” doesn't exist yet. Plainday will create it with the first ${periods[unit].toLowerCase()} note.` });
            const places = { ...plainday.TimeReport.periodPlaces(), [unit]: { folder: place.folder, dateFolders: place.dateFolders } };
            const lost = foundNow()[unit].filter((f) => plainday.Schedule.periodOf(f, rules, places) !== unit).map((f) => f.path.replace(/\.md$/, "")).sort();
            if (!lost.length) return;
            const kind = periods[unit].toLowerCase(), one = code(lost[lost.length - 1]);
            const what = lost.length === 1 ? `the ${kind} note it finds now, ${one},` : `the ${lost.length} ${kind} notes it finds now, such as ${one},`;
            box.createDiv({ cls: "plainday-caution", text: `Plainday won't find ${what} until you move or rename ${lost.length === 1 ? "it" : "them"} to match.` });
        };
        // Each says how a pattern is written and what blank means; its placeholder shows that as a pattern (Brian, 11/25, 11/27)
        /** @param {"week" | "month" | "year"} unit */
        const periodField = (unit) => pathField(`${periods[unit]} notes`, `Folder names in [brackets]. Leave blank to keep them in a ${code(Settings.PERIOD_FOLDERS[unit])} folder next to your daily notes folder.`, {
            saved: () => now().folders[unit],
            read: (v) => periodRead(v),
            save: (s, value) => store(s, "folders", { [unit]: value }),
            // What blank means, as a pattern that would do the same if typed: the folder beside the daily notes' in full
            placeholder: () => Settings.patternFor(unit, asBefore()[unit]),
            note: () => "",
            // A folder chosen from the list goes in as the pattern for it, with Plainday's own names
            list: (input) => new FolderSuggest(this.app, input, "", (f) => periodRead(Settings.patternFor(unit, f)).error === undefined),
            picked: (folder) => Settings.patternFor(unit, folder),
            was: (value) => `${periods[unit]} notes stay ${value ? code(value) : "as before"}.`,
            more: (box, typed) => periodLines(unit, box, typed),
        });
        /** @param {"week" | "month" | "year"} unit */
        const templateField = (unit) => {
            const jump = plainday.JumpToDate;
            const before = () => settings.defaultTemplatePath(unit);
            // The line under a template: it isn't there yet, or it sets a property Plainday writes itself
            /** @param {string} value */
            const note = (value) => {
                if (missingNote(value)) return `“${value}” isn't in the vault, so the template Plainday used before is used until it is.`;
                const file = value ? this.app.vault.getFileByPath(value) : jump.templateFor(unit, { asBefore: true });
                const props = Object.keys(file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {});
                return settings.templateWarning(props, Settings.WRITES[unit] ?? []);
            };
            return pathField(`${periods[unit]} note`, "", {
                saved: () => now().templates[unit],
                read: (v) => {
                    const got = settings.notePathOf(v);
                    return got.error ? { error: `it ${got.error}` } : { value: got.path };
                },
                save: (s, value) => store(s, "templates", { [unit]: value }),
                placeholder: () => before(),
                note,
                list: (input) => new NoteSuggest(this.app, input, "", (f) => settings.notePathOf(f).error === null),
                was: (value) => `The ${periods[unit].toLowerCase()} note's template stays ${value ? code(value) : "as before"}.`,
            });
        };

        // The Task, Log, Project and Area templates a task note, a log, a project and an area are made with
        // (OBS-283, OBS-123). Their names are what they make, and their default is the template's name in
        // Templates (OBS-316). All four are optional (OBS-121, OBS-122, OBS-123); a client folder's template is in Folders → Clients (OBS-368).
        /** @type {Record<"task" | "log" | "project" | "area", string>} */
        // Named for what they make, without "note": the section says Note templates (Brian, 11/22)
        const made = { task: "Tasks", log: "Logs", project: "Projects", area: "Areas" };
        /** @type {Record<"task" | "log" | "project" | "area", string>} */
        const madeWhat = { task: "task notes", log: "logs", project: "projects", area: "areas" };
        /** @param {"task" | "log" | "project" | "area"} kind */
        const madeField = (kind) => pathField(made[kind], "", {
            saved: () => now().templates[kind],
            read: (v) => {
                const got = settings.notePathOf(v);
                if (got.error) return { error: `it ${got.error}` };
                return { value: got.path ? spelledNote(got.path) : "" };
            },
            save: (s, value) => store(s, "templates", { [kind]: value }),
            placeholder: () => settings.defaultTemplatePath(kind),
            note: (value) => {
                // A template you named that isn't there: a task note, a log, a project or an area is made
                // without one (OBS-121, OBS-122, OBS-123). A blank field whose template isn't there means none, and says
                // nothing (OBS-335).
                if (missingNote(value)) return `“${value}” isn't in the vault, so ${madeWhat[kind]} are made without a template.`;
                const path = value || settings.defaultTemplatePath(kind);
                const file = this.app.vault.getFileByPath(path);
                const props = Object.keys(file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {});
                return settings.templateWarning(props, Settings.WRITES[kind] ?? []);
            },
            list: (input) => new NoteSuggest(this.app, input, "", (f) => settings.notePathOf(f).error === null),
            was: (value) => `The template for ${madeWhat[kind]} stays ${code(value || settings.defaultTemplatePath(kind))}.`,
        });

        // Periodic notes: a page of its own under Folders, whose first row is which calendar owns them
        // (Brian, 2026-11-16). With Notebook Navigator's, every row there is what it says, with no field.
        const source = () => settings.periodicSource();
        const navigator = () => source() === "notebook-navigator";
        // A row that only says where a note goes and who decides: used for the daily notes, and for every
        // periodic note in the Notebook Navigator source. A folder row shows the note it makes now, folders
        // by date included, and warns when the notes' names don't give their whole date
        // (Settings.periodicWarning, OBS-299). Navigator with no weekly, monthly or yearly pattern keeps no
        // notes of that kind: the row says "No pattern." where the note would be, and the orange line
        // above says the date commands stop until there is one (Settings.periodicGaps, OBS-339).
        /** @param {string} name @param {"day" | "week" | "month" | "year"} unit @param {"folder" | "template"} part */
        const shown = (name, unit, part) => row(name, "", (s) => {
            const nn = navigator() ? settings.navigatorNote(unit) : null;
            const value = unit === "day" ? daily().template : nn?.template ?? "";
            const none = navigator() && !nn && unit !== "day";
            const where = nn || none ? "Set in Notebook Navigator." : "Set in Settings → Daily notes.";
            s.descEl.empty();
            if (part === "template") {
                s.descEl.appendText(`${value ? code(value.endsWith(".md") ? value : `${value}.md`) : "None"}. ${where}`);
                return;
            }
            // A folder row says only who sets it; the line under it shows the note it makes now, folder
            // and name together, as the lines under Plainday's own fields do (Brian, 11/27, OBS-349)
            s.descEl.appendText(where);
            // Orange, as the line above is: the date commands stop until there's a pattern (Brian, 12/3)
            if (none) {
                s.descEl.createDiv({ cls: "plainday-caution", text: "No pattern." });
                return;
            }
            const today = /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD");
            s.descEl.createDiv({ text: `${unit === "day" ? "Today's note" : sampleWords[unit]}: ${code(String(plainday.PeriodicNotes.where(unit, today).path).replace(/\.md$/, ""))}` });
            // A row whose notes' names don't give their whole date says so in a line of its own
            // (OBS-299). Made here, after empty(), so a redraw never keeps an old one.
            const warning = settings.periodicWarning(unit);
            if (warning) s.descEl.createDiv({ cls: "mod-warning", text: warning });
        });

        // Nothing chosen yet, the chosen one off (OBS-336), or a kind of note not set up (OBS-339): an
        // orange line under the choice, and under the Periodic notes row that opens its page
        const sourceProblem = () => settings.periodicProblem();
        /** @param {string} text */
        const cautionLine = (text) => createFragment((f) => { f.createDiv({ cls: "plainday-caution", text }); });
        /** @returns {Section[]} */
        const periodicRows = () => [
            {
                heading: "Folders",
                rows: [
                    shown("Daily notes", "day", "folder"),
                    ...(navigator()
                        ? [shown("Weekly notes", "week", "folder"), shown("Monthly notes", "month", "folder"), shown("Yearly notes", "year", "folder")]
                        : [periodField("week"), periodField("month"), periodField("year")]),
                ],
            },
            {
                heading: "Templates",
                rows: [
                    shown("Daily note", "day", "template"),
                    ...(navigator()
                        ? [shown("Weekly note", "week", "template"), shown("Monthly note", "month", "template"), shown("Yearly note", "year", "template")]
                        : [templateField("week"), templateField("month"), templateField("year")]),
                ],
            },
        ];
        /** @returns {Section[]} */
        const periodicSections = () => [
            {
                heading: null,
                rows: [
                    row("Define periodic notes using", "", (s) => {
                        // "Choose…" only while nothing is chosen: once one is, there's no going back to none
                        const options = Object.fromEntries(Settings.SOURCES.map((v) => [v, Settings.SOURCE_NAMES[v]]));
                        s.addDropdown((d) => d.addOptions(source() ? options : { "": "Choose…", ...options })
                            .setValue(source()).onChange((v) => {
                                void store(s, "folders", { periodic: v }).then(() => this.redraw());
                            }));
                        if (sourceProblem()) problem(s, sourceProblem(), false);
                    }),
                ],
            },
            // With nothing chosen, the page shows only the choice: the rows below would describe a source
            // Plainday doesn't use
            ...(!source() ? [] : periodicRows()),
        ];

        // The error log note: a note Plainday writes rather than a folder it files into, so it sits in
        // Other at the end rather than among the folders (Brian, 2026-11-17)
        const errorLogField = () =>
                    pathField("Error log note", "", {
                        saved: () => now().folders.errorLog,
                        read: (v) => {
                            const got = settings.notePathOf(v);
                            if (got.error) return { error: `it ${got.error}` };
                            // The note as the vault spells it, so a path in another case can't make a
                            // second log beside the one that's there (a Mac's volume ignores case)
                            const path = spelledNote(got.path);
                            // A note of yours with sections of its own: the log would move them after its own
                            // (its properties and any text above its first heading stay where they are)
                            const there = path ? this.app.vault.getFileByPath(path) : null;
                            const heads = (there && this.app.metadataCache.getFileCache(there)?.headings) ?? [];
                            const ours = /** @type {{ SECTIONS: string[] }} */ (plainday.ErrorLog.constructor).SECTIONS;
                            if (heads.some((h) => h.level === 2 && !ours.includes(h.heading))) return { error: "it's a note of yours with sections of its own, which the error log would move" };
                            return { value: path };
                        },
                        save: (s, value) => store(s, "folders", { errorLog: value }),
                        placeholder: () => settings.defaultErrorLogPath(),
                        note: (value) => (missingNote(value) ? `“${value}” isn't in the vault yet. The next run that finds a Problem makes it.` : ""),
                        list: null,
                        was: (value) => `The error log stays ${code(value || settings.defaultErrorLogPath())}.`,
                    })
;
        // Whether Jump to date asks before it creates a missing note: kept on this device only, as the
        // create prompt's "Don't ask again on this device" box keeps it, which turns this off (OBS-346).
        // The icon before its description, as Sync calendars using this device has.
        const askField = () =>
                    row("Ask before creating a missing note", "This setting is per-device. Jump to date asks before it creates a note that doesn't exist yet.", (s) => {
                        const icon = s.descEl.createSpan({ cls: "plainday-not-synced", attr: { "aria-label": "Not synced between devices" } });
                        setIcon(icon, "refresh-cw-off");
                        s.descEl.prepend(icon);
                        s.addToggle((t) => t.setValue(!plainday.JumpToDate.skipping()).onChange((on) => plainday.JumpToDate.setSkipping(!on)));
                    });
        const chosen = source();
        // Obsidian keeps these definitions until update(), so a source turned off or on since they were
        // made (in Community plugins, with the panel open) would leave the Periodic notes row's line as it
        // was. Obsidian reads the row's value each time it draws the row: when the problem has changed by
        // then, the definitions are made again, before the panel is painted.
        const drawn = sourceProblem();
        const shownValue = () => {
            if (sourceProblem() !== drawn) queueMicrotask(() => this.redraw());
            return chosen ? Settings.SOURCE_NAMES[chosen] : "Not chosen";
        };
        return [
            {
                heading: "Folders",
                rows: [
                    systemField("projects"),
                    systemField("inbox"),
                    systemField("archive"),
                    {
                        ...row("Clients", "", () => {}),
                        page: { displayValue: clientsShown, sections: clientSections() },
                    },
                    {
                        ...row("Periodic notes", "", () => {}),
                        page: { displayValue: shownValue, desc: drawn ? cautionLine(drawn) : "", sections: periodicSections() },
                    },
                ],
            },
            {
                heading: "Note templates",
                // What Plainday does with a template, first in the section: a row with no name and no control,
                // since a section has no description of its own (OBS-335)
                rows: [row("", PlaindaySettingTab.TEMPLATES_LINE, () => {}), madeField("task"), madeField("log"), madeField("project"), madeField("area")],
            },
            {
                heading: "Other",
                rows: [errorLogField(), askField()],
            },
        ];
    }

    /**
     * What a calendar's row says about its link on this device: nothing when it works, else what to do
     * (the last Sync calendars that read it says whether it stopped working, OBS-275)
     * @param {string} id
     * @returns {string}
     */
    linkSaid(id) {
        if (!plainday.Settings.link(id)) return "Add link on this device: Edit, then paste it";
        return plainday.CalendarSync?.deadLink?.(id) ? "Link stopped working on this device: Edit, then paste a new one" : "";
    }

    /**
     * Calendars (OBS-282): Add calendar, whose description links to How to get the links, the sync range,
     * and the calendar list, a page of each account's calendars, accounts and calendars in alphabetical
     * order
     * @param {(setting: Setting, section: "calendars", values: Partial<Values["calendars"]>) => Promise<void>} store
     * @returns {Section[]}
     */
    calendarSections(store) {
        const settings = plainday.Settings;
        const list = settings.get().calendars.list;
        const ranges = Object.fromEntries(settings.rangeLabels().map((label) => [label, label]));
        /** @param {Calendar | null} calendar */
        const dialog = (calendar) => new CalendarModal(this.app, calendar, () => this.redraw()).open();
        // Each account's calendars, in alphabetical order. Obsidian 1.13+ tells rows apart by their names and
        // groups by their headings, so none repeats: a second calendar named alike in an account is
        // "Calendar (2)", and an account named like one of the panel's own sections is "… calendars".
        /** @type {Map<string, Calendar[]>} */
        const accounts = new Map();
        const taken = new Set(["", "folders", "note templates", "invoices", "editor", "calendars"]);
        for (const c of [...list].sort((a, b) => a.name.localeCompare(b.name))) {
            const name = c.account || "No account";
            const account = taken.has(name.toLowerCase()) ? `${name} calendars` : name;
            accounts.set(account, [...(accounts.get(account) ?? []), c]);
        }
        /** @param {Calendar[]} calendars @returns {[Calendar, string][]} */
        const named = (calendars) => {
            /** @type {Set<string>} */
            const used = new Set();
            /** @type {[Calendar, string][]} */
            const out = [];
            for (const c of calendars) {
                const base = c.name || "Untitled calendar";
                let name = base;
                for (let n = 2; used.has(name); n++) name = `${base} (${n})`;
                used.add(name);
                out.push([c, name]);
            }
            return out;
        };
        const help = () => new CalendarHelpModal(this.app).open();
        return [
            {
                heading: "Calendars",
                rows: [
                    // Its description links to How to get the links, drawn with the row, so the link is a
                    // new one each time Obsidian draws it
                    row("Add calendar", "", (s) => {
                        s.descEl.empty();
                        s.descEl.appendText("You'll need to copy its ");
                        s.descEl.createEl("a", { text: "private link", href: "#", cls: "plainday-link" }, (a) => a.addEventListener("click", (e) => {
                            e.preventDefault();
                            help();
                        }));
                        s.addButton((b) => b.setButtonText("Add calendar").onClick(() => dialog(null)));
                    }),
                    row("Sync range", "How far ahead to write events into daily notes.",
                        (s) => s.addDropdown((d) => d.addOptions(ranges).setValue(settings.get().calendars.range).onChange((v) => { void store(s, "calendars", { range: v }); }))),
                    // One device writes the events (OBS-275): kept on this device only, never in a copy, which
                    // the icon before its description says (Brian, 11/19). Obsidian draws the description first.
                    row("Sync calendars using this device", "This setting is per-device. Only one device can be used to sync calendars. It syncs when Obsidian opens, every 15 minutes while it's open, and when you return to it if the last sync was more than 5 minutes ago.", (s) => {
                        const icon = s.descEl.createSpan({ cls: "plainday-not-synced", attr: { "aria-label": "Not synced between devices" } });
                        setIcon(icon, "refresh-cw-off");
                        s.descEl.prepend(icon);
                        s.addToggle((t) => t.setValue(settings.syncHere()).onChange((on) => settings.setSyncHere(on)));
                    }),
                    row("Calendar sync log", "The last sync on this device, and what changed in the past week.",
                        (s) => s.addButton((b) => b.setButtonText("Show log").onClick(() => { void plainday.ShowSyncLog.invoke(); }))),
                    // The calendars, each account's, on a page of their own
                    {
                        ...row("Calendar list", "", () => {}),
                        visible: () => list.length > 0,
                        page: {
                            displayValue: `${list.length} calendar${list.length === 1 ? "" : "s"}`,
                            sections: [...accounts].sort((a, b) => a[0].localeCompare(b[0])).map(([account, calendars]) => ({
                                heading: account,
                                rows: named(calendars).map(([c, name]) => row(name, this.linkSaid(c.id), (s) => {
                                    // Put back when its save fails, which runs onChange again: that turn is ignored
                                    let reverting = false;
                                    s.addToggle((t) => t.setValue(c.on).setTooltip("Sync this calendar").onChange((on) => {
                                        if (reverting) return;
                                        settings.editCalendar(c.id, { on }).catch((e) => {
                                            reverting = true;
                                            t.setValue(!on);
                                            reverting = false;
                                            new Notice(`Couldn't save: ${messageOf(e)}`);
                                            // Gone from the list (Sync brought another device's): draw the panel again
                                            if (!settings.calendar(c.id)) this.redraw();
                                        });
                                    }));
                                    s.addButton((b) => b.setButtonText("Edit").onClick(() => dialog(c)));
                                    s.addButton((b) => b.setButtonText("Remove").setWarning().onClick(() => {
                                        settings.removeCalendar(c.id).then(() => this.redraw(), (e) => new Notice(`Couldn't remove ${c.name}: ${messageOf(e)}`));
                                    }));
                                })),
                            })),
                        },
                    },
                ],
            },
        ];
    }
}
