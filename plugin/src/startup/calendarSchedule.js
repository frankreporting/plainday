import { app, plainday } from "../host.js";

/** @import { EventRef } from "obsidian" */
/**
 * What a scheduled sync is given (CalendarSync.schedule): `ready` answers once you've stopped typing and
 * have no box or menu open, true to go ahead, or false to leave it for the next time
 * @typedef {{ ready: () => Promise<boolean> }} Gate
 */

export default class CalendarSchedule {
    // Startup script: on the one device that syncs calendars (Settings' syncHere), runs the calendar sync
    // by itself while Obsidian is open (OBS-276): FIRST_MS after it opens, or after the switch is turned
    // on; every EVERY_MS; and on coming back to Obsidian (its window in front again, or the phone's app)
    // when the last sync, the command's included, began more than BACK_MS ago. Failed or not, a sync
    // counts. A phone runs nothing while another app is in front, so there it's the last one that matters.
    //
    // It shows no notice when it works, and it stays out of your way: a new event line could shift the
    // line you're scheduling. So once the calendars are downloaded, it writes only when no box, menu or
    // list of suggestions is open and your last key or click was QUIET_MS ago or more, which also lets a
    // command you just ran finish. After WAIT_MS of waiting it leaves that sync for the next time. Once
    // it writes, it writes everything: a move is a new line on one day and an old one gone from another,
    // and stopping between them would let you type on a line that's about to go.
    static FIRST_MS = 15 * 1000;
    static EVERY_MS = 15 * 60 * 1000;
    static BACK_MS = 5 * 60 * 1000;
    static QUIET_MS = 5 * 1000;
    static WAIT_MS = 2 * 60 * 1000;
    static LOOK_MS = 500;
    // What counts as typing or clicking, in every window
    static TOUCHES = ["keydown", "beforeinput", "pointerdown"];

    timer = /** @type {number | null} */ (null);
    // When you last typed or clicked, in ms
    touched = 0;
    windows = /** @type {Set<Window>} */ (new Set());
    refs = /** @type {EventRef[]} */ ([]);
    // Whether the first sync since it started has come due, even if there was nothing to sync yet
    due = false;
    // Goes up each time the schedule stops, so a sync that's waiting knows it's an old one's
    turn = 0;

    async invoke() {
        this.start();
    }

    deconstructor() {
        this.stop();
    }

    // Starts the schedule afresh, as opening Obsidian does; nothing on a device that doesn't sync
    // calendars. Settings calls it when the switch changes, and when a calendar gets a link here.
    start() {
        this.stop();
        if (!plainday.plugin || !plainday.Settings.syncHere()) return;
        this.listen(window);
        app.workspace.iterateAllLeaves((leaf) => this.listen(leaf.getContainer().win));
        this.refs = [
            app.workspace.on("window-open", (_, win) => this.listen(win)),
            app.workspace.on("window-close", (_, win) => this.unlisten(win)),
        ];
        this.next(CalendarSchedule.FIRST_MS);
    }

    stop() {
        this.turn++;
        this.due = false;
        window.clearTimeout(this.timer ?? undefined);
        this.timer = null;
        for (const ref of this.refs) app.workspace.offref(ref);
        this.refs = [];
        for (const win of [...this.windows]) this.unlisten(win);
    }

    /** @param {number} ms */
    next(ms) {
        window.clearTimeout(this.timer ?? undefined);
        this.timer = window.setTimeout(() => { void this.sync(); }, ms);
    }

    touch = () => { this.touched = this.now(); };

    back = () => {
        if (window.document.visibilityState === "hidden") return;
        // Before the first one, it's about to run anyway
        if (this.due && this.now() - (plainday.CalendarSync?.began ?? 0) > CalendarSchedule.BACK_MS) void this.sync();
    };

    /** @param {Window} win */
    listen(win) {
        if (this.windows.has(win)) return;
        this.windows.add(win);
        for (const type of CalendarSchedule.TOUCHES) win.document.addEventListener(type, this.touch, { capture: true, passive: true });
        win.addEventListener("focus", this.back);
        win.document.addEventListener("visibilitychange", this.back);
    }

    /** @param {Window} win */
    unlisten(win) {
        if (!this.windows.delete(win)) return;
        for (const type of CalendarSchedule.TOUCHES) win.document.removeEventListener(type, this.touch, { capture: true });
        win.removeEventListener("focus", this.back);
        win.document.removeEventListener("visibilitychange", this.back);
    }

    // One scheduled sync, and the next one's time set
    /** @returns {Promise<void>} */
    async sync() {
        if (!plainday.plugin || !plainday.Settings.syncHere()) { this.stop(); return; }
        this.due = true;
        this.next(CalendarSchedule.EVERY_MS);
        // The periodic notes aren't set up: there's nowhere to write yet
        if (plainday.Settings.periodicNotice()) return;
        const turn = this.turn;
        await plainday.CalendarSync.schedule({ ready: () => this.ready(turn) });
    }

    // Waits until you're out of the way (quiet): true once you are; false after WAIT_MS, or once the
    // schedule has stopped. The time is looked at first, so a computer that slept meanwhile doesn't write
    // what it downloaded hours ago.
    /**
     * @param {number} turn
     * @returns {Promise<boolean>}
     */
    async ready(turn) {
        const from = this.now();
        for (;;) {
            if (turn !== this.turn || !plainday.plugin || this.now() - from > CalendarSchedule.WAIT_MS) return false;
            if (this.quiet()) return true;
            await new Promise((resolve) => window.setTimeout(resolve, CalendarSchedule.LOOK_MS));
        }
    }

    // Whether nothing you're doing could be thrown off by a line that moves: no recent key or click, no box,
    // menu or suggestions open in any window (Settings and the sync log aside, which touch no note), and
    // no time report or change of mark being written
    /** @returns {boolean} */
    quiet() {
        if (this.now() - this.touched < CalendarSchedule.QUIET_MS) return false;
        if (window.timeReportRunning || plainday.LineMarks?.running) return false;
        for (const { document: doc } of this.windows) {
            if (doc.querySelector(".menu, .suggestion-container")) return false;
            for (const box of Array.from(doc.querySelectorAll(".modal-container"))) if (!box.querySelector(".mod-settings, .plainday-sync-log")) return false;
        }
        return true;
    }

    // Now, in ms (a test sets it)
    /** @returns {number} */
    now() {
        return Date.now();
    }
}
