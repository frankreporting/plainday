import { Modal, moment, Setting } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { MomentFn } from "../host.js" */
/** @import { Change } from "./calendarSync.js" */

export default class ShowSyncLog {
    // Show calendar sync log (OBS-276): a window with this device's last calendar sync and what its syncs
    // changed in the past week, newest first, each event linked to its day's note. Settings → Plainday →
    // Calendars has a button for it too. What it shows is CalendarSync's (lastRun, pastWeek).

    // What each change is called
    /** @type {Record<Change["what"], string>} */
    static WHAT = {
        added: "Added", moved: "Moved", updated: "Updated", canceled: "Canceled", restored: "Back in the calendar",
        removed: "Removed, now past the sync range", merged: "Doubled lines merged",
    };
    // How many of a sync's changes it lists before it says how many more there are
    static MOST = 25;

    async invoke() {
        const draw = (/** @type {Modal} */ modal) => this.draw(modal);
        new (class extends Modal {
            onOpen() { draw(this); }
            onClose() { this.contentEl.empty(); }
        })(app).open();
    }

    /** @param {Modal} modal */
    draw(modal) {
        const sync = plainday.CalendarSync, el = modal.contentEl;
        modal.setTitle("Calendar sync log");
        el.addClass("plainday-sync-log");
        const blocked = sync.blocked();
        if (blocked) el.createEl("p", { text: blocked });
        const last = sync.lastRun();
        if (last) {
            el.createEl("p", {}, (p) => {
                p.createEl("strong", { text: "Last sync:" });
                p.appendText(` ${this.when(last.at, false)}. ${last.said}`);
            });
        } else if (!blocked) el.createEl("p", { text: "No calendar sync on this device yet." });
        const runs = sync.pastWeek();
        if (!last && !runs.length) return;
        new Setting(el).setName("Changes in the past week").setHeading();
        if (!runs.length) el.createEl("p", { text: "None." });
        for (const run of runs) {
            el.createDiv({ cls: "plainday-sync-log-when", text: this.when(run.at, true) });
            const list = el.createEl("ul");
            for (const change of run.changes.slice(0, ShowSyncLog.MOST)) this.line(list.createEl("li"), change, modal);
            const more = run.count - Math.min(run.changes.length, ShowSyncLog.MOST);
            if (more > 0) list.createEl("li", { text: `And ${more} more` });
        }
    }

    // "Added: Planning call, 9/24" or "Moved: Kestrel standup, to 9/23", its title a link to that day's note
    /** @param {HTMLElement} li @param {Change} change @param {Modal} modal */
    line(li, change, modal) {
        li.appendText(`${ShowSyncLog.WHAT[change.what] ?? "Changed"}: `);
        const path = plainday.CalendarSync.dailyPath(change.date);
        if (app.vault.getFileByPath(path)) {
            li.createEl("a", { text: change.title, href: "#", cls: "plainday-link" }).addEventListener("click", (e) => {
                e.preventDefault();
                modal.close();
                void app.workspace.openLinkText(path, "", false);
            });
        } else li.appendText(change.title);
        li.appendText(`, ${change.what === "moved" ? "to " : ""}${plainday.Dates.day(change.date)}`);
    }

    // "Today, 2:15pm", "Yesterday, 4:45pm", "9/18, 9:30am"; `first` when it starts a line
    /** @param {string} at @param {boolean} first @returns {string} */
    when(at, first) {
        const then = /** @type {MomentFn} */ (moment)(at), day = then.format("YYYY-MM-DD");
        const ago = (/** @type {number} */ n) => /** @type {MomentFn} */ (moment)().subtract(n, "days").format("YYYY-MM-DD");
        const name = day === ago(0) ? "Today" : day === ago(1) ? "Yesterday" : plainday.Dates.day(day);
        return `${first ? name : name.toLowerCase()}, ${then.format("h:mma")}`;
    }
}
