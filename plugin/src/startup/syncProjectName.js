import { Notice } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { EventRef, TAbstractFile, TFile, TFolder } from "obsidian" */
/**
 * What to do about a rename: rename `file` to `to`. With `notice`, the name the other one needs is
 * taken, so `file` is the one just renamed, going back to its old path, and `notice` says why.
 * @typedef {{ file: TAbstractFile, to: string, notice: string | null }} Step
 *
 * A community plugin's settings, as this reads them: anything under any name
 * @typedef {{ settings?: Record<string, unknown> }} SomePlugin
 *
 * The window, which holds the listeners so a second run can undo the first
 * @typedef {Window & { syncProjectNameRefs?: EventRef[] | null }} HandleWindow
 */

export default class SyncProjectName {
    // Startup script (OBS-370): a project or area is a folder in Projects with a note of the same
    // name, tagged #project or #area. Rename one of the two where it is, and this renames the other
    // to match, with Obsidian's rename, so links follow:
    //   - its note renamed: its folder takes the note's new name, unless Folder Notes' name sync is
    //     on, which does that itself;
    //   - its folder renamed: its note takes the folder's new name, unless Folder Notes' name sync
    //     or Notebook Navigator's folder notes are on (Navigator's Rename folder renames the note).
    // Covering a direction a plugin already covers would race it. Only in Projects and the archive,
    // below their top, and only a rename in place: a move is SyncArea's.
    // When the name the other one needs is taken (a folder of that name beside it, or another note of
    // that name in it), the one just renamed goes back to its old name, with a notice saying why.
    // Whoever renamed the note (you, a plugin, or this), its timesheet takes its new name (OBS-378).
    // What this can't follow (a rename made outside Obsidian or on another device, or a folder
    // renamed outside Navigator while its folder notes are on) the time report lists as a Problem
    // until the names match (OBS-360). Obsidian Sync delivers a rename made elsewhere as a delete and
    // a new file, not a rename, so each device follows only its own.
    // After its own rename the two names match, so the rename it sets off matches neither rule.

    // How long the vault stays quiet (no rename, no file written) before the other one is renamed,
    // so Obsidian has finished updating the links the first rename changed, and the most it waits
    static SETTLE_MS = 300;
    static MAX_WAIT_MS = 10000;
    // How long after its own rename focus is put back if another pane takes it
    static KEEP_FOCUS_MS = 1000;

    async invoke() {
        // The handles live on window, so a second run undoes the first: one set of listeners,
        // however often it runs
        this.deconstructor();
        // Renames waiting for the vault to settle, with the path each had first
        /** @type {Map<TAbstractFile, string>} */
        this.queue = new Map();
        // This script's own renames, by the path they go to, while they run: their events are left alone
        /** @type {Set<string>} */
        this.own = new Set();
        /** @type {HandleWindow} */ (window).syncProjectNameRefs = [
            app.vault.on("rename", (file, oldPath) => this.onRename(file, oldPath)),
            app.vault.on("modify", () => this.settle()),
        ];
    }

    deconstructor() {
        for (const ref of /** @type {HandleWindow} */ (window).syncProjectNameRefs ?? []) app.vault.offref(ref);
        /** @type {HandleWindow} */ (window).syncProjectNameRefs = null;
        window.clearTimeout(this.timer);
    }

    /**
     * @param {TAbstractFile} file
     * @param {string} oldPath
     */
    onRename(file, oldPath) {
        // A listener left over from an earlier load of Plainday stops here: its `plainday.plugin` is gone
        if (!plainday.plugin) return;
        if (this.own?.has(file.path)) return;
        // Renamed where it is, not moved (a folder's notes fire their own renames, which are moves)
        if (SyncProjectName.folderOf(oldPath) !== file.parent?.path) return;
        const queue = (this.queue ??= /** @type {Map<TAbstractFile, string>} */ (new Map()));
        if (!queue.has(file)) queue.set(file, oldPath);
        this.settle();
    }

    // (Re)starts the wait while a rename is queued: each rename or file written restarts it, up to
    // MAX_WAIT_MS from the first
    settle() {
        if (!this.queue?.size) return;
        this.since ??= Date.now();
        window.clearTimeout(this.timer);
        const wait = Math.max(0, Math.min(SyncProjectName.SETTLE_MS, this.since + SyncProjectName.MAX_WAIT_MS - Date.now()));
        /** @type {number} */
        this.timer = window.setTimeout(() => {
            this.since = null;
            // One batch at a time, so a rename never runs beside another
            /** @type {Promise<void>} */
            this.chain = (this.chain ?? Promise.resolve()).then(() => this.flush());
        }, wait);
    }

    /** @returns {Promise<void>} */
    async flush() {
        const queue = (this.queue ??= /** @type {Map<TAbstractFile, string>} */ (new Map()));
        const batch = [...queue];
        queue.clear();
        for (const [file, oldPath] of batch) {
            try {
                if (app.vault.getAbstractFileByPath(file.path) !== file) continue; // deleted since
                const step = this.plan(file, oldPath);
                // A note this renames to match its folder, and its name before
                const note = step && !step.notice && !("children" in step.file) ? /** @type {TFile} */ (step.file) : null;
                const was = note?.basename;
                if (step) await this.take(step);
                // Its timesheet takes the note's new name, whoever renamed the note: you, another
                // plugin, or this
                if (!("children" in file)) await this.followSheet(/** @type {TFile} */ (file), SyncProjectName.nameOf(oldPath));
                if (note && was) await this.followSheet(note, was);
            } catch (e) {
                console.error(`SyncProjectName: couldn't follow the rename of ${oldPath}`, e);
            }
        }
    }

    // A project's or area's note renamed from `was`: its timesheet, "<was> timesheet" beside it and
    // tagged timesheet, takes the note's new name (OBS-378), unless a note of that name is already
    // there. The time report finds a timesheet by its `parent`, so the name is only for you.
    /**
     * @param {TFile} note
     * @param {string} was
     */
    async followSheet(note, was) {
        const folder = note.parent;
        if (!folder || note.extension !== "md" || note.basename === was) return;
        if (!this.inProjects(folder) || !plainday.SyncArea.isProjectOrArea(note)) return;
        const suffix = `${plainday.TimeReport.constructor.SHEET}.md`;
        const sheet = app.vault.getAbstractFileByPath(`${folder.path}/${was}${suffix}`);
        if (!sheet || "children" in sheet) return;
        const cache = app.metadataCache.getFileCache(/** @type {TFile} */ (sheet));
        if (!cache || !plainday.TimeReport.tagsOf(cache).includes("timesheet")) return;
        const name = `${note.basename}${suffix}`;
        if (this.taken(folder, name, sheet)) {
            console.warn(`SyncProjectName: ${folder.path}/${name} is already there, so ${sheet.path} keeps its name`);
            return;
        }
        await this.take({ file: sheet, to: `${folder.path}/${name}`, notice: null });
    }

    // Renames as `step` says, and says so when it went back or failed
    /**
     * @param {Step} step
     * @returns {Promise<boolean>} whether it renamed
     */
    async take({ file, to, notice }) {
        const from = file.path;
        // Obsidian fires the rename's event while renameFile runs, however long it waits (for the
        // metadata cache, or for an answer to its "Update links?" question)
        const own = (this.own ??= /** @type {Set<string>} */ (new Set()));
        own.add(to);
        // Where you were, to keep you there
        const focused = typeof activeDocument === "undefined" ? null : activeDocument.activeElement;
        try {
            await app.fileManager.renameFile(file, to);
        } catch (e) {
            console.error(`SyncProjectName: couldn't rename ${from} to ${to}`, e);
            const name = (/** @type {string} */ p) => SyncProjectName.nameOf(p);
            const message = /** @type {{ message?: unknown } | null | undefined} */ (e)?.message;
            new Notice(`Couldn't rename ${name(from)} ${notice ? "back " : ""}to ${name(to)}: ${typeof message === "string" ? message : String(e)}`);
            return false;
        } finally {
            own.delete(to);
        }
        this.keepFocus(focused);
        if (notice) new Notice(notice);
        return true;
    }

    // Notebook Navigator focuses its pane when it redraws for a folder renamed under it. So after a
    // rename of its own, this puts focus back where it was when another pane takes it within
    // KEEP_FOCUS_MS, unless you click or press a hotkey meanwhile: a note renamed by its title keeps
    // the cursor in the note, as any rename does. Typing doesn't stop it, and a modal or a menu
    // taking focus is left alone.
    /** @param {Element | null} el */
    keepFocus(el) {
        const doc = el?.ownerDocument;
        if (!el || !doc || el === doc.body) return;
        const pane = (/** @type {Element | null} */ n) => n?.closest(".workspace-leaf") ?? null;
        const back = () => {
            if (!el.isConnected) return stop();
            const now = doc.activeElement;
            if (!now || now === el || el.contains(now) || !pane(now) || pane(now) === pane(el)) return;
            /** @type {HTMLElement} */ (el).focus({ preventScroll: true });
        };
        // After the pane's own focus has finished
        const moved = () => window.setTimeout(back, 0);
        const yours = (/** @type {Event} */ e) => {
            const key = /** @type {KeyboardEvent} */ (e);
            if (e.type === "pointerdown" || key.metaKey || key.ctrlKey || key.altKey) stop();
        };
        const stop = () => {
            doc.removeEventListener("focusin", moved, true);
            doc.removeEventListener("pointerdown", yours, true);
            doc.removeEventListener("keydown", yours, true);
            window.clearTimeout(timer);
        };
        doc.addEventListener("focusin", moved, true);
        doc.addEventListener("pointerdown", yours, true);
        doc.addEventListener("keydown", yours, true);
        const timer = window.setTimeout(stop, SyncProjectName.KEEP_FOCUS_MS);
        back();
    }

    // What a rename in place asks for, decided from the vault as it is now: the other one renamed to
    // match, the one renamed going back when that name is taken, or nothing (null)
    /**
     * @param {TAbstractFile} file
     * @param {string} oldPath
     * @returns {Step | null}
     */
    plan(file, oldPath) {
        const parent = file.parent;
        if (!parent || SyncProjectName.folderOf(oldPath) !== parent.path) return null;
        const oldName = oldPath.slice(oldPath.lastIndexOf("/") + 1);
        if ("children" in file) {
            // A folder renamed: its note, named as the folder was, takes the folder's new name
            const folder = /** @type {TFolder} */ (file);
            if (folder.name === oldName || !this.inProjects(folder) || this.standsAside(true)) return null; // renamed back since
            const note = app.vault.getAbstractFileByPath(`${folder.path}/${oldName}.md`);
            if (!note || "children" in note || !plainday.SyncArea.isProjectOrArea(/** @type {TFile} */ (note))) return null;
            const taken = this.taken(folder, `${folder.name}.md`, note);
            if (taken) return { file: folder, to: oldPath, notice: `A note named “${SyncProjectName.nameOf(taken.name)}” is already in ${oldName}, so the folder keeps its name` };
            return { file: note, to: `${folder.path}/${folder.name}.md`, notice: null };
        }
        // A note renamed: its folder, named as the note was, takes the note's new name
        const note = /** @type {TFile} */ (file);
        const above = parent.parent;
        if (note.extension !== "md" || !oldName.endsWith(".md") || !above) return null;
        const was = oldName.slice(0, -".md".length);
        if (was !== parent.name || note.basename === parent.name) return null;
        if (!this.inProjects(parent) || this.standsAside(false) || !plainday.SyncArea.isProjectOrArea(note)) return null;
        const taken = this.taken(above, note.basename, parent);
        if (taken) return { file: note, to: oldPath, notice: `A ${"children" in taken ? "folder" : "file"} named “${taken.name}” is already in ${above.name}, so ${was} keeps its name` };
        return { file: parent, to: `${above.path}/${note.basename}`, notice: null };
    }

    // Whether a folder is a project's or area's: in Projects or the archive, below their top
    /**
     * @param {TFolder} folder
     * @returns {boolean}
     */
    inProjects(folder) {
        const { projects, archive } = plainday.Settings.folders();
        return [projects, archive].some((top) => folder.path.startsWith(`${top}/`));
    }

    // What in `folder` already has `name` (other than `self`), whatever its case, as macOS's disk
    // reads names, or null
    /**
     * @param {TFolder} folder
     * @param {string} name
     * @param {TAbstractFile} self
     * @returns {TAbstractFile | null}
     */
    taken(folder, name, self) {
        return folder.children.find((c) => c !== self && c.name.toLowerCase() === name.toLowerCase()) ?? null;
    }

    // Whether a folder-notes plugin already renames this way, so this stays out of its way: Folder
    // Notes' name sync renames both ways; Notebook Navigator's folder notes rename a folder's note
    // when its own Rename folder renames the folder, if the note is named after the folder
    /**
     * @param {boolean} folder a folder was renamed, rather than a note
     * @returns {boolean}
     */
    standsAside(folder) {
        const on = app.plugins.enabledPlugins;
        const plugin = (/** @type {string} */ id) => /** @type {SomePlugin | undefined} */ (app.plugins.plugins[id])?.settings ?? {};
        if (on.has("folder-notes") && plugin("folder-notes").syncFolderName !== false) return true;
        if (!folder || !on.has("notebook-navigator")) return false;
        const nn = plugin("notebook-navigator");
        const pattern = nn.folderNoteNamePattern;
        return nn.enableFolderNotes === true && (typeof pattern !== "string" || pattern.trim() === "" || /^\{\{\s*folder(?:_name)?\s*\}\}$/i.test(pattern.trim()));
    }

    // The folder a path is in ("/" at the top), as Obsidian writes a file's parent's path
    /**
     * @param {string} path
     * @returns {string}
     */
    static folderOf(path) {
        return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/";
    }

    // A path's last part, without .md
    /**
     * @param {string} path
     * @returns {string}
     */
    static nameOf(path) {
        return path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    }
}
