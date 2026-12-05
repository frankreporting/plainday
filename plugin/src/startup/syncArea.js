import { getFrontMatterInfo, Notice, parseYaml } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { EventRef, TAbstractFile, TFile } from "obsidian" */
/**
 * A note's properties, as read from its YAML or as processFrontMatter hands them over: any value under
 * any name.
 * @typedef {Record<string, unknown>} Front
 *
 * What to write (sync's plan): the frontmatter's own spelling of `parent`, the older `area` if it has
 * one, and the value.
 * @typedef {{ key: string, old: string | null, value: unknown }} ParentWrite
 *
 * The window, which holds the listener so a second run can undo the first
 * @typedef {Window & { syncAreaRef?: EventRef | null }} HandleWindow
 */

export default class SyncArea {
    // Startup script: when notes move to another folder (one at a time or as a whole folder),
    // points their `parent` property at the nearest project or area above them, i.e. the first
    // folder note (Folder/Folder.md) tagged #project or #area. A folder note looks from the
    // folder above its own, so a moved project points at its new parent. Notes that land
    // outside any project or area, or anywhere in the archive (Settings → Plainday → Folders,
    // OBS-283), are left untouched, and renaming a folder in place changes nothing (Obsidian updates
    // the links itself).
    // An invoice is never touched either: its `parent` is the project it bills (OBS-114), fixed
    // when it's made, so moving the note mustn't change what it bills.
    // `parent` was called `area` until OBS-175: a moved note that still has `area` gets `parent` in
    // its place, in the same spot in the frontmatter.
    // Runs on every device, and each one only ever sees its own moves: Obsidian Sync delivers
    // a move made elsewhere as a delete plus a new file, not a rename (verified 2026-09-11).
    static DEBOUNCE_MS = 300;
    // Templater moves notes mid-template and rewrites them when it finishes; wait for that.
    static TEMPLATER_WAIT_MS = 120000;

    async invoke() {
        // The handle lives on window, so a second run undoes the first: a single listener, however
        // often it runs.
        this.deconstructor();
        // Moved notes waiting for the next batch, with the path each had first
        /** @type {Map<TFile, string>} */
        this.queue = new Map();
        // Folders just renamed where they are, by their old path: their new path, and when
        /** @type {Map<string, { to: string, at: number }>} */
        this.renamedFolders = new Map();
        /** @type {HandleWindow} */ (window).syncAreaRef = app.vault.on("rename", (file, oldPath) => this.onRename(file, oldPath));
    }

    // Whether a note is in the archive, where nothing moves it
    /**
     * @param {TAbstractFile} file
     * @returns {boolean}
     */
    ignored(file) {
        return file.path.startsWith(`${plainday.Settings.folders().archive}/`);
    }

    deconstructor() {
        if (/** @type {HandleWindow} */ (window).syncAreaRef) app.vault.offref(/** @type {HandleWindow} */ (window).syncAreaRef);
        /** @type {HandleWindow} */ (window).syncAreaRef = null;
        window.clearTimeout(this.timer);
    }

    /**
     * @param {TAbstractFile} file
     * @param {string} oldPath
     */
    onRename(file, oldPath) {
        // A listener left over from an earlier load of Plainday stops here: its `plainday.plugin` is gone
        if (!plainday.plugin) return;

        const oldFolder = oldPath.includes("/") ? oldPath.slice(0, oldPath.lastIndexOf("/")) : "/";
        if (file.children) {
            // A folder renamed where it is: its notes fire their own renames next, which aren't moves
            if (oldFolder === file.parent?.path) this.renamedFolders.set(oldPath + "/", { to: file.path + "/", at: Date.now() });
            return;
        }
        if (file.extension !== "md") return;
        if (oldFolder === file.parent.path) return; // renamed in place, not moved
        if (this.insideRenamedFolder(file, oldPath)) return;
        if (this.ignored(file)) return;

        // Keyed by the TFile so a note moved twice in quick succession is handled once;
        // keeps the first old path, which is the one Templater knows it by.
        if (!this.queue.has(/** @type {TFile} */ (file))) this.queue.set(/** @type {TFile} */ (file), oldPath);
        window.clearTimeout(this.timer);
        /** @type {number} */
        this.timer = window.setTimeout(() => {
            // One batch at a time, so a note is never written by two batches at once
            /** @type {Promise<void>} */
            this.chain = (this.chain ?? Promise.resolve()).then(() => this.flush());
        }, SyncArea.DEBOUNCE_MS);
    }

    /**
     * @param {TAbstractFile} file
     * @param {string} oldPath
     * @returns {boolean}
     */
    insideRenamedFolder(file, oldPath) {
        for (const [from, { to, at }] of this.renamedFolders) {
            if (Date.now() - at > 5000) { this.renamedFolders.delete(from); continue; }
            if (oldPath.startsWith(from) && file.path === to + oldPath.slice(from.length)) return true;
        }
        return false;
    }

    /** @returns {Promise<void>} */
    async flush() {
        const batch = [.../** @type {Map<TFile, string>} */ (this.queue)];
        this.queue.clear();
        let updated = 0;
        for (const [file, oldPath] of batch) {
            try {
                const templated = await this.waitForTemplater(file, oldPath);
                if (await this.sync(file, templated)) updated++;
            } catch (e) {
                console.error(`SyncArea: couldn't update ${file.path}`, e);
            }
        }
        if (updated) new Notice(`Updated parent on ${updated} note${updated === 1 ? "" : "s"}`);
    }

    // Returns true if the note was mid-template when it moved
    /**
     * @param {TFile} file
     * @param {string} oldPath
     * @returns {Promise<boolean>}
     */
    async waitForTemplater(file, oldPath) {
        const pending = app.plugins.plugins["templater-obsidian"]?.templater?.files_with_pending_templates;
        const isPending = () => pending?.has(oldPath) || pending?.has(file.path);
        if (!isPending()) return false;
        const deadline = Date.now() + SyncArea.TEMPLATER_WAIT_MS;
        while (isPending() && Date.now() < deadline) {
            await new Promise((r) => window.setTimeout(r, 250));
        }
        return true;
    }

    // Returns true if the note's parent was written
    /** @param {TFile} file @param {boolean} templated @returns {Promise<boolean>} */
    async sync(file, templated) {
        if (app.vault.getAbstractFileByPath(file.path) !== file) return false; // deleted since
        if (this.ignored(file)) return false; // moved again since

        const parent = this.nearestProjectOrArea(file);
        if (!parent) return false;

        const linktext = app.metadataCache.fileToLinktext(parent, file.path, true);
        const alias = /** @type {string[]} */ ([]).concat(/** @type {{ aliases?: string | string[] } | undefined} */ (app.metadataCache.getFileCache(parent)?.frontmatter)?.aliases ?? [])[0];
        const link = alias ? `[[${linktext}|${alias}]]` : `[[${linktext}]]`;

        // What to write, or null if the parent is already right and there's no older `area` to
        // rename. Decided from the frontmatter as written, not the metadata cache, which can lag a
        // template's final write. `parent` counts only when it holds a link, as TimeReport reads it,
        // so an empty or blank one takes the older `area`'s value rather than losing it.
        /** @type {(f: Front) => ParentWrite | null} */
        const plan = (f) => {
            const { key, old } = this.parentKeys(f);
            const current = this.hasText(f[key]) ? f[key] : old && this.hasText(f[old]) ? f[old] : undefined;
            // Keep the parent a template just picked, or one that's already right
            const keep = (templated && current) || this.linksTo(current, file, parent);
            if (keep && !old) return null;
            return { key, old, value: keep ? current : Array.isArray(current) ? [link] : link };
        };
        // processFrontMatter rewrites the whole YAML block even when nothing changes, so check first
        const text = await app.vault.read(file);
        const info = getFrontMatterInfo(text);
        const front = info.exists ? /** @type {(yaml: string) => Front | null} */ (parseYaml)(info.frontmatter) ?? {} : {};
        // An invoice that lost its tag but still has its Billed entries still bills, so it's left alone too
        if (this.isInvoice(front) || plainday.Billing?.hasBilled?.(text) || !plan(front)) return false;

        let wrote = false;
        const recached = this.waitForCache(file);
        /** @type {(f: Front) => void} */
        const write = (f) => {
            if (this.isInvoice(f)) return;
            const p = plan(f);
            if (!p) return;
            this.setParent(f, p);
            wrote = true;
        };
        // Through Undo, which records it for ⌘Z when a command moved the note (OBS-391)
        await (plainday.Undo ? plainday.Undo.frontMatter(file, write) : app.fileManager.processFrontMatter(file, write));
        // Until Obsidian re-reads a note we just wrote, its cached tags read as empty, so a
        // moved project's own notes would skip past it; wait before the next lookup
        if (wrote) await recached;
        return wrote;
    }

    // Resolves once the metadata cache has re-read the note, or after 2 seconds
    /**
     * @param {TFile} file
     * @returns {Promise<void>}
     */
    waitForCache(file) {
        return new Promise((resolve) => {
            const done = () => { app.metadataCache.offref(ref); window.clearTimeout(timer); resolve(); };
            const ref = app.metadataCache.on("changed", (f) => { if (f === file) done(); });
            const timer = window.setTimeout(done, 2000);
        });
    }

    /**
     * @param {TFile} file
     * @returns {TFile | null}
     */
    nearestProjectOrArea(file) {
        let folder = file.parent;
        // A folder note belongs to the folder above its own
        if (folder && file.basename === folder.name) folder = folder.parent;
        while (folder && !folder.isRoot()) {
            const note = app.vault.getAbstractFileByPath(`${folder.path}/${folder.name}.md`);
            if (note && note !== file && this.isProjectOrArea(/** @type {TFile} */ (note))) return /** @type {TFile} */ (note);
            folder = folder.parent;
        }
        return null;
    }

    // Whether frontmatter makes the note an invoice: its tags include `invoice`, as the Invoice
    // command writes them and Billing finds invoices. Pure, so it's tested.
    /**
     * @param {Front | null | undefined} front
     * @returns {boolean}
     */
    isInvoice(front) {
        const raw = front?.tags ?? front?.tag ?? [];
        return (Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/))
            .some((t) => String(t ?? "").replace(/^#/, "").trim().toLowerCase() === "invoice");
    }

    // Exact #project or #area tag, in frontmatter or inline (same rule as AddTaskNote's menus)
    /**
     * @param {TFile} note
     * @returns {boolean}
     */
    isProjectOrArea(note) {
        const c = app.metadataCache.getFileCache(note);
        if (!c) return false;
        const raw = /** @type {Front | undefined} */ (c.frontmatter)?.tags ?? /** @type {Front | undefined} */ (c.frontmatter)?.tag ?? [];
        return (Array.isArray(raw) ? raw : String(raw).split(/[,\s]+/))
            .filter(Boolean)
            .map((t) => String(t).replace(/^#/, ""))
            .concat((c.tags ?? []).map((t) => t.tag.slice(1)))
            .some((t) => ["area", "project"].includes(t.toLowerCase()));
    }

    // The frontmatter's own spelling of `parent` (or "parent" when it has none), and of the older
    // `area` if it still has one. Pure, so it's tested.
    /**
     * @param {Front | null | undefined} front
     * @returns {{ key: string, old: string | null }}
     */
    parentKeys(front) {
        const keys = Object.keys(front ?? {});
        return {
            key: keys.find((k) => k.toLowerCase() === "parent") ?? "parent",
            old: keys.find((k) => k.toLowerCase() === "area") ?? null,
        };
    }

    // Whether a property holds text: the value, or a list's first, not empty or blank (TimeReport's
    // firstLink rule). Pure, so it's tested.
    /**
     * @param {unknown} value
     * @returns {boolean}
     */
    hasText(value) {
        const first = Array.isArray(value) ? /** @type {unknown[]} */ (value)[0] : value;
        return typeof first === "string" && first.trim() !== "";
    }

    // Sets `parent` in a frontmatter object, in place of `area` when there is one, so the property
    // keeps its spot in the note's frontmatter. Pure, so it's tested.
    /**
     * @param {Front} f
     * @param {ParentWrite} write
     * @returns {Front}
     */
    setParent(f, { key, old, value }) {
        if (!old) { f[key] = value; return f; }
        const entries = Object.entries(f);
        const hasKey = entries.some(([k]) => k === key);
        for (const k of Object.keys(f)) delete f[k];
        for (const [k, v] of entries) {
            if (k === old) { if (!hasKey) f[key] = value; } // with both, `parent` stays where it is
            else f[k] = k === key ? value : v;
        }
        return f;
    }

    // Whether an existing parent value (a "[[Link|Alias]]" string, or a list of them) already
    // points at the parent, so an alias or path difference alone doesn't cause a rewrite
    /**
     * @param {unknown} value
     * @param {TFile} file
     * @param {TFile} parent
     * @returns {boolean}
     */
    linksTo(value, file, parent) {
        const first = /** @type {unknown[]} */ ([]).concat(value ?? [])[0];
        const match = typeof first === "string" && first.match(/\[\[([^\]|#]+)/);
        return !!match && app.metadataCache.getFirstLinkpathDest(match[1].trim(), file.path) === parent;
    }
}
