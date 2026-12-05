import { ButtonComponent, getFrontMatterInfo, Modal, moment, Notice, Setting, stringifyYaml, TextComponent } from "obsidian";
import { app, plainday } from "../host.js";

/** @import { TFile, TFolder, WorkspaceLeaf } from "obsidian" */
/** @import { MomentFn, NavigatorPlugin, Templater } from "../host.js" */
/**
 * A project, an area or a client (OBS-368)
 * @typedef {"project" | "area" | "client"} Kind
 * Plainday's own properties for a new one (own()), with its alias (none for a client) and its tag first
 * @typedef {{ aliases?: string[], tags: string[] } & Record<string, unknown>} OwnProps
 */

export default class ProjectNotes {
    // Projects and areas, made in one place (OBS-123): New project, New area and Convert to project call make(),
    // and so can a picker or a base later (OBS-141, OBS-173). The Project and Area templates' Templater code did
    // this before; Plainday can't update that code once it's in a vault, and it filed into a fixed `Projects/`.
    // - Where: a folder of the name at the top of the Projects folder (Settings → Plainday → Folders), with the note
    //   inside it named like the folder, where Notebook Navigator and the Folder Notes plugin look for a folder's
    //   note. Move to project files it under an area afterwards.
    // - What it gets, in one write: the properties the scripts read, in the old Project template's order, `id`
    //   aside (no code reads it; the template writes it). The name is only the name: dates typed in it stay in it,
    //   and `start` and `due` start empty (Brian, 11/22: date fields of their own are OBS-315).
    // - Then that kind's template, when it has anything in it, as Add note runs the Task template (OBS-121):
    //   through Templater when it's on; else its text with {{title}}, {{date}} and {{time}} filled in; one with
    //   Templater code while Templater is off isn't used, with a notice. Plainday's own values stay: its alias
    //   first, its tag, and any of its values a template would leave empty.
    // - Then its folder's look in Notebook Navigator, and its pin, as Navigator would give a folder note (OBS-142).
    // A client (OBS-368) is made the same way, with three differences: its note goes straight into a client folder
    // (Settings → Plainday → Folders), the one New client's box chose, with no folder of its own and so no look;
    // it gets `tags: client` and what an invoice reads from it, and no alias; and its template is the Clients one.
    static KINDS = {
        project: { tag: "project", mark: "⭕.", word: "project", title: "New project", placeholder: "Project name" },
        area: { tag: "area", mark: "🗃️.", word: "area", title: "New area", placeholder: "Area name" },
        client: { tag: "client", mark: "", word: "client", title: "New client", placeholder: "Client name" },
    };
    // Characters a file name or a link can't hold
    static BAD = /[\\/:*?"<>|#^[\]\r\n]/g;
    // A cursor marker a template leaves (tp.file.cursor): Templater moves the cursor there only in a note that's
    // open, and these are made closed, so the marker stays in the text until Plainday takes it out
    static CURSOR = /<%\s*tp\.file\.cursor\(\s*(\d*)\s*\)\s*%>/g;
    // The look a project or area folder gets when Navigator gives its tag none (Navigator's icon names)
    static LOOKS = {
        project: { icon: "circle", color: "#ef4444" },
        area: { icon: "archive", color: "#168a42" },
    };
    static PERIODS = { day: "daily", week: "weekly", month: "monthly", year: "yearly" };
    // How long make() waits for the metadata cache to read a new note before opening it anyway
    static READ_MS = 1000;

    constructor() {
        // Where the cursor goes in the note made last: { path, offset }, from a template's cursor marker
        /** @type {{ path: string, offset: number } | null} */
        this.cursorAt = null;
    }

    // ---------------------------------------------------------------- names

    // The name a typed name gives: trimmed, its runs of spaces made one
    /**
     * @param {unknown} typed
     * @returns {string}
     */
    nameOf(typed) {
        return String(typed ?? "").trim().replace(/\s+/g, " ");
    }

    // Why `typed` can't name a new project, area or client, or "" when it can. The note would take over the links
    // of a note that has its name (Obsidian resolves a shared name to the shortest path), and the time on them; a
    // folder of its name in Projects may hold a folder note of its own already. A client goes into `folder`, the
    // client folder chosen (the first one when none is given), which is checked instead of Projects.
    /**
     * @param {string} typed
     * @param {Kind} [kind]
     * @param {string} [folder]
     * @returns {string}
     */
    problem(typed, kind = "project", folder = "") {
        const raw = String(typed ?? "").trim();
        const name = this.nameOf(raw);
        if (!raw) return `Type a name for the ${ProjectNotes.KINDS[kind].word}.`;
        const bad = [...new Set((raw.match(ProjectNotes.BAD) ?? []).map((c) => (c === "\n" || c === "\r" ? "a line break" : `“${c}”`)))];
        if (bad.length) {
            const list = bad.length === 1 ? bad[0] : `${bad.slice(0, -1).join(", ")} or ${bad.at(-1)}`;
            return `A name can't contain ${list}. Files and links can't hold ${bad.length === 1 ? "it" : "them"}.`;
        }
        // A daily, weekly, monthly or yearly note's name ("2026-10-01", "2026"): links to that note would find this one
        const period = plainday.PeriodicNotes.periodOfName(name);
        if (period) return `“${name}” is how ${ProjectNotes.PERIODS[period.unit]} notes are named, so links to it would be mixed up. Give this one another name.`;
        const lower = name.toLowerCase();
        if (app.metadataCache.getFirstLinkpathDest(name, "")) return `A note named “${name}” already exists. Give this one another name.`;
        const into = this.folderFor(kind, folder);
        const named = kind === "client" ? [lower, `${lower}.md`] : [lower];
        const there = /** @type {(TFile | TFolder)[]} */ (app.vault.getFolderByPath(into)?.children ?? []).find((c) => named.includes(c.name.toLowerCase()));
        if (there) return `${"children" in there ? "A folder" : "A file"} named “${there.name}” is already in ${into}. Give this one another name.`;
        return "";
    }

    // The folder a new one goes into: Projects for a project or an area, else the client folder `folder`, or the
    // first one
    /**
     * @param {Kind} kind
     * @param {string} [folder]
     * @returns {string}
     */
    folderFor(kind, folder = "") {
        if (kind !== "client") return plainday.Settings.folders().projects;
        return folder || plainday.Settings.clientFolders()[0] || "";
    }

    // ---------------------------------------------------------------- clients (OBS-368)

    // The clients: every note tagged `client` in the client folders, subfolders included, by name. Notes there
    // without the tag aren't clients.
    /** @returns {TFile[]} */
    clients() {
        /** @type {TFile[]} */
        const out = [];
        /** @param {TFolder} folder */
        const walk = (folder) => {
            for (const child of folder.children) {
                if ("children" in child) walk(/** @type {TFolder} */ (child));
                else if (/** @type {TFile} */ (child).extension === "md" && this.isClient(/** @type {TFile} */ (child))) out.push(/** @type {TFile} */ (child));
            }
        };
        for (const path of plainday.Settings.clientFolders()) {
            const folder = app.vault.getFolderByPath(path);
            if (folder) walk(folder);
        }
        return out.sort((a, b) => a.basename.localeCompare(b.basename));
    }

    // Whether a note is tagged `client`
    /**
     * @param {TFile} file
     * @returns {boolean}
     */
    isClient(file) {
        const cache = app.metadataCache.getFileCache(file);
        return !!cache && plainday.TimeReport.tagsOf(cache).includes("client");
    }

    // ---------------------------------------------------------------- making one

    // Makes the project, area or client `name` (as typed) and resolves to its note, not opened: a client in the
    // client folder `folder`, or the first one. Throws when the name can't be used (problem()), for a caller that
    // didn't ask first.
    /**
     * @param {{ kind?: Kind, name: string, folder?: string }} note
     * @returns {Promise<TFile>}
     */
    async make({ kind = "project", name: typed, folder: into = "" }) {
        if (kind === "client" && !this.folderFor(kind, into)) throw new Error("Set a client folder in Settings → Plainday → Folders first.");
        const why = this.problem(typed, kind, into);
        if (why) throw new Error(why);
        const name = this.nameOf(typed);
        // A client goes straight into its folder; a project or an area into a folder of its own in Projects
        const folder = kind === "client" ? this.folderFor(kind, into) : `${this.folderFor(kind)}/${name}`;
        const path = `${folder}/${name}.md`;
        const own = this.own(kind, name);
        const notes = plainday.PeriodicNotes;
        const tpl = app.vault.getFileByPath(this.templatePath(kind, kind === "client" ? folder : ""));
        const tplText = tpl ? await app.vault.read(tpl) : "";
        const templater = tplText.trim() ? notes.templater() : null;
        // Without Templater, the template's text goes in with Plainday's properties, in the one write
        let text = this.noteText(own), unused = false;
        if (tplText.trim() && !templater) {
            if (tplText.includes("<%")) unused = true;
            else text = this.withTemplate(text, notes.fill(tplText, { name, start: /** @type {MomentFn} */ (moment)().format("YYYY-MM-DD") }), own);
        }
        // Templater's trigger is kept off the note from before its folder appears: another plugin can make the
        // folder's note as the folder appears (Folder Notes), and the trigger would template that one
        notes.hold(path);
        await this.makeFolders(folder);
        /** @type {TFile} */
        let file;
        try {
            file = await app.vault.create(path, text);
        } catch (e) {
            // Another plugin made the folder's note as the folder appeared: Plainday's properties go into it
            file = app.vault.getFileByPath(path);
            if (!file) throw e;
        }
        // A note the command made, for ⌘Z (OBS-391), with its kind for its look when ⇧⌘Z makes it again
        plainday.Undo?.made?.(file, kind === "client" ? null : kind);
        // That plugin's empty write can also land after Plainday's: either way, what's there gets what's missing
        await this.fillIn(file, text);
        notes.hold(file.path);
        if (templater) await this.withTemplater(templater, tpl, file, own);
        if (unused) new Notice(`${tpl.basename} holds Templater code and Templater is off, so the new ${kind} was made without it.`);
        if (kind !== "client") {
            try {
                await this.look(file, kind);
            } catch (e) {
                console.error(`ProjectNotes: couldn't give ${folder} its look in Notebook Navigator`, e);
            }
        }
        // After the look, which Navigator can write into the note's properties
        await this.takeCursor(file);
        return file;
    }

    // The template a project or an area is made with, as Settings → Plainday → Note templates has it, and a
    // client the template of the client folder `folder`, as Settings → Plainday → Folders → Clients has it;
    // blank means Templates/Project.md, Templates/Area.md or Templates/Client.md (OBS-316)
    /**
     * @param {Kind} kind
     * @param {string} [folder]
     * @returns {string}
     */
    templatePath(kind, folder = "") {
        if (kind === "client") return plainday.Settings.clientTemplate(folder);
        return plainday.Settings.get().templates[kind] || plainday.Settings.defaultTemplatePath(kind);
    }

    // Plainday's properties for a new project or area, in the Project template's order: { key: value }. A client's
    // are its tag and what an invoice reads from it, empty, with no alias (OBS-368).
    /**
     * @param {Kind} kind
     * @param {string} name
     * @returns {OwnProps}
     */
    own(kind, name) {
        const k = ProjectNotes.KINDS[kind];
        if (kind === "client") return { tags: [k.tag], billing_name: "", address: "", client_code: "" };
        const props = { aliases: [`${k.mark}${name}`], tags: [k.tag] };
        if (kind !== "project") return props;
        return {
            ...props, status: "To Do", parent: "", start: "", due: "", who: "", client: "", bill_to: "", project_code: "", rate: "", rate_type: "", max_hours: "",
            include_subprojects: false,
        };
    }

    // A note's text from its properties, in their order, and `body`. An empty value is a bare key, as the old
    // templates wrote one, and a date stays bare, as Obsidian writes it.
    /**
     * @param {Record<string, unknown>} props
     * @param {string} [body]
     * @returns {string}
     */
    noteText(props, body = "") {
        const empty = (/** @type {unknown} */ v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
        const lines = ["---"];
        for (const [key, value] of Object.entries(props)) {
            if (empty(value)) lines.push(`${key}:`);
            else if (Array.isArray(value)) lines.push(`${key}:`, ...value.map((v) => `  - ${this.scalar(v)}`));
            else if (typeof value === "object") lines.push(stringifyYaml({ [key]: value }).replace(/\n$/, ""));
            else lines.push(`${key}: ${this.scalar(value)}`);
        }
        return `${lines.join("\n")}\n---\n${body}`;
    }

    /**
     * @param {unknown} value
     * @returns {string}
     */
    scalar(value) {
        if (typeof value !== "string") return String(value);
        return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : plainday.PeriodicNotes.scalar(value);
    }

    // `text` with a template's text, `filled`, added, without Templater: the properties combined as
    // PeriodicNotes.merge combines them (a template's value fills or replaces Plainday's, lists keep both), then
    // Plainday's own values put back (ownValues), in Plainday's order with the template's other properties after
    /**
     * @param {string} text
     * @param {string} filled
     * @param {OwnProps} own
     * @returns {string}
     */
    withTemplate(text, filled, own) {
        const notes = plainday.PeriodicNotes;
        const { props, body } = notes.parts(notes.merge(text, filled));
        const fixed = this.ownValues(props ?? {}, own);
        // A template's `id` first, as every note's (Brian, 11/22), then Plainday's, then the template's others
        /** @type {Record<string, unknown>} */
        const ordered = "id" in fixed ? { id: fixed.id } : {};
        for (const key of Object.keys(own)) ordered[key] = fixed[key];
        for (const [key, value] of Object.entries(fixed)) if (!(key in ordered)) ordered[key] = value;
        return this.noteText(ordered, body);
    }

    // `props` with Plainday's own values kept: its alias first (a client has none), its tag, and any value of
    // Plainday's a template left empty
    /**
     * @param {Record<string, unknown>} props
     * @param {OwnProps} own
     * @returns {Record<string, unknown>}
     */
    ownValues(props, own) {
        const out = { ...props };
        const list = (/** @type {unknown} */ v) => /** @type {unknown[]} */ ([]).concat(v ?? []).filter((x) => x !== null && x !== "").map(String);
        const alias = own.aliases?.[0], tag = own.tags[0];
        if (alias) out.aliases = [alias, ...list(out.aliases).filter((a) => a !== alias)];
        const tags = list(out.tags);
        out.tags = tags.some((t) => t.toLowerCase() === tag) ? tags : [tag, ...tags];
        for (const [key, value] of Object.entries(own)) {
            if (key === "aliases" || key === "tags") continue;
            const blank = out[key] === null || out[key] === undefined || out[key] === "";
            if (blank && value !== "") out[key] = value;
        }
        return out;
    }

    // What's in `file` gets what `wanted` (the text Plainday wrote) has and it lacks: the properties it doesn't
    // have, or has empty, and the body when its own is empty. Nothing there is replaced. A note another plugin made
    // first (Folder Notes, as the folder appeared) gets Plainday's properties this way.
    /**
     * @param {TFile} file
     * @param {string} wanted
     */
    async fillIn(file, wanted) {
        const notes = plainday.PeriodicNotes;
        const now = await app.vault.read(file);
        if (now === wanted) return;
        const have = notes.parts(now), want = notes.parts(wanted);
        const props = { ...(want.props ?? {}) };
        for (const [key, value] of Object.entries(have.props ?? {})) {
            const blank = value === null || value === undefined || value === "";
            if (Array.isArray(props[key]) || Array.isArray(value)) props[key] = [...new Set([.../** @type {unknown[]} */ ([]).concat(props[key] ?? []), .../** @type {unknown[]} */ ([]).concat(value ?? [])].filter((v) => v !== null && v !== ""))];
            else if (!blank || !(key in props)) props[key] = value;
        }
        const body = have.body.trim() ? have.body : want.body;
        const text = this.noteText(props, body);
        if (text !== now) await app.vault.process(file, () => text);
    }

    // The template run on the new note through Templater, which adds the template's properties to Plainday's and its
    // text after them; then Plainday's own values again where the template changed them (ownValues)
    /**
     * @param {Templater} templater
     * @param {TFile} tpl
     * @param {TFile} file
     * @param {OwnProps} own
     */
    async withTemplater(templater, tpl, file, own) {
        const notes = plainday.PeriodicNotes;
        await templater.write_template_to_file(tpl, file);
        // Templater lets go of the note when it's done; the trigger mustn't take it then
        notes.hold(file.path);
        const front = notes.parts(await app.vault.read(file)).props ?? {};
        const fixed = this.ownValues(front, own);
        const same = (/** @type {string} */ key) => JSON.stringify(front[key] ?? null) === JSON.stringify(fixed[key] ?? null);
        const changed = Object.keys(fixed).filter((key) => !same(key));
        if (changed.length) {
            await app.fileManager.processFrontMatter(file, (/** @type {Record<string, unknown>} */ f) => {
                for (const key of changed) f[key] = fixed[key] === "" ? null : fixed[key];
            });
        }
        await this.idFirst(file);
    }

    // Moves a one-line `id` to the top of the note's properties, as every note has it (Brian, 11/22): Templater adds a
    // template's new properties after the note's
    /** @param {TFile} file */
    async idFirst(file) {
        const move = (/** @type {string} */ text) => {
            const info = getFrontMatterInfo(text);
            if (!info.exists) return text;
            const lines = text.slice(info.from, info.to).split("\n");
            const at = lines.findIndex((l) => /^id:\s*\S/.test(l));
            if (at <= 0 || /^\s/.test(lines[at + 1] ?? "")) return text;
            lines.unshift(...lines.splice(at, 1));
            return text.slice(0, info.from) + lines.join("\n") + text.slice(info.to);
        };
        const text = await app.vault.read(file);
        if (move(text) !== text) await app.vault.process(file, move);
    }

    // Takes a template's cursor markers out of the note and remembers where the first one was (the lowest
    // number, then the first in the text), for open()
    /** @param {TFile} file */
    async takeCursor(file) {
        const text = await app.vault.read(file);
        const marks = [...text.matchAll(ProjectNotes.CURSOR)];
        if (!marks.length) return;
        const first = [...marks].sort((a, b) => Number(a[1] || 0) - Number(b[1] || 0) || a.index - b.index)[0];
        const offset = first.index - marks.filter((m) => m.index < first.index).reduce((n, m) => n + m[0].length, 0);
        await app.vault.process(file, (now) => now.replace(ProjectNotes.CURSOR, ""));
        this.cursorAt = { path: file.path, offset };
    }

    // Makes the folders `path` needs, one at a time
    /** @param {string} path */
    async makeFolders(path) {
        let at = "";
        for (const part of path.split("/")) {
            at = at ? `${at}/${part}` : part;
            if (app.vault.getFolderByPath(at)) continue;
            try {
                await app.vault.createFolder(at);
                plainday.Undo?.folderMade?.(at);
            } catch (e) {
                if (!app.vault.getFolderByPath(at)) throw e;
            }
        }
    }

    // ---------------------------------------------------------------- its look in Notebook Navigator (OBS-142)

    // The new folder gets the look Navigator gives the kind's tag, else a red circle for a project or a green
    // archive for an area, unless it has a look already. Navigator keeps it where its settings say: in its own
    // settings, or with "Use frontmatter metadata" on, in the folder note's icon and color. The note is pinned in its
    // folder when Navigator's "Pin created folder notes" is on, as Navigator does for a folder note it makes itself.
    // Without Navigator nothing happens. `navigator` is the Notebook Navigator plugin, if installed.
    /**
     * @param {TFile} file
     * @param {Kind} kind
     * @param {NavigatorPlugin | null} [navigator]
     */
    async look(file, kind, navigator = app.plugins?.getPlugin?.("notebook-navigator")) {
        const metadata = navigator?.api?.metadata;
        const folder = file?.parent;
        const tag = ProjectNotes.KINDS[kind]?.tag ?? kind;
        // Only a folder note: the note named like its folder
        if (!metadata || !folder || folder.path === "/" || file.basename !== folder.name) return;
        if (metadata.setFolderMeta && !metadata.getFolderMeta?.(folder)) {
            // The tag's own look wins; a tag with none gets the system's
            const look = metadata.getTagMeta?.(tag) ?? {};
            /** @type {Record<string, string>} */
            let meta = {};
            for (const key of ["icon", "color", "backgroundColor"]) if (look[key]) meta[key] = look[key];
            if (!Object.keys(meta).length) meta = { ...ProjectNotes.LOOKS[/** @type {"project" | "area"} */ (tag)] };
            if (Object.keys(meta).length) await metadata.setFolderMeta(folder, meta);
        }
        const settings = navigator.settings;
        if (settings?.enableFolderNotes && settings?.pinCreatedFolderNote && metadata.pin && !metadata.isPinned?.(file, "folder")) {
            await metadata.pin(file, "folder");
        }
    }

    // ---------------------------------------------------------------- the commands' side

    // New project, New area and New client: asks for a name (and a client's folder), makes it, and opens its note
    /**
     * @param {Kind} kind
     * @returns {Promise<TFile | null>}
     */
    async create(kind) {
        if (kind === "client" && !this.folderFor(kind)) {
            new Notice("Set a client folder in Settings → Plainday → Folders first.");
            return null;
        }
        const answer = kind === "client" ? await this.askClient() : await this.ask(kind);
        if (answer === null) return null;
        const file = await this.make(typeof answer === "string" ? { kind, name: answer } : { kind, ...answer });
        await this.open(file);
        return file;
    }

    // The name box: resolves to a name that can be used, as typed, or null when it's closed. A name that can't be
    // used keeps the box open with the name in it and a line saying why (problem()). `value` is the name to start
    // with, and `reason` the line to show at once (Convert to project's selection, and why it can't be used).
    /**
     * @param {"project" | "area"} kind
     * @param {string} [value]
     * @param {string} [reason]
     * @returns {Promise<string | null>}
     */
    async ask(kind, value = "", reason = "") {
        return (await this.nameBox(kind, value, reason))?.name ?? null;
    }

    // New client's box (OBS-368): the name box, with a Folder choice when there's more than one client folder (the
    // first one picked). Resolves to { name, folder }, or null when it's closed.
    /**
     * @param {string} [value]
     * @param {string} [reason]
     * @returns {Promise<{ name: string, folder: string } | null>}
     */
    askClient(value = "", reason = "") {
        return this.nameBox("client", value, reason);
    }

    /**
     * @param {Kind} kind
     * @param {string} value
     * @param {string} reason
     * @returns {Promise<{ name: string, folder: string } | null>}
     */
    nameBox(kind, value, reason) {
        const k = ProjectNotes.KINDS[kind];
        const folders = kind === "client" ? plainday.Settings.clientFolders() : [];
        let folder = folders[0] ?? "";
        // Nothing is recorded for ⌘Z while the box waits for you (OBS-391)
        const resume = plainday.Undo?.pause?.();
        return new Promise((resolve) => {
            /** @type {{ name: string, folder: string } | null} */
            let answer = null;
            const modal = new (class extends Modal {
                onClose() { window.setTimeout(() => resolve(answer), 0); }
                // Focused once the modal is open, not straight after open(), so the hotkey's key doesn't land in the
                // note (OBS-50)
                onOpen() { window.requestAnimationFrame(() => { input.inputEl.focus(); input.inputEl.select(); }); }
            })(app);
            modal.titleEl.setText(k.title);
            const input = new TextComponent(modal.contentEl).setPlaceholder(k.placeholder).setValue(value);
            input.inputEl.addClass("plainday-wide-input");
            const why = modal.contentEl.createDiv({ cls: "setting-item-description plainday-caution plainday-name-problem" });
            if (folders.length > 1) {
                new Setting(modal.contentEl).setName("Folder").addDropdown((d) => d
                    .addOptions(Object.fromEntries(folders.map((f) => [f, f]))).setValue(folder)
                    .onChange((f) => { folder = f; why.setText(""); }));
            }
            const accept = () => {
                const typed = input.getValue().trim();
                const problem = this.problem(typed, kind, folder);
                if (problem) {
                    why.setText(problem);
                    input.inputEl.focus();
                    input.inputEl.select();
                    return;
                }
                answer = { name: typed, folder };
                modal.close();
            };
            if (reason) why.setText(reason);
            const row = modal.contentEl.createDiv({ cls: "modal-button-container" });
            new ButtonComponent(row).setButtonText("Cancel").onClick(() => modal.close());
            new ButtonComponent(row).setButtonText(`Make ${k.word}`).setCta().onClick(accept);
            modal.scope.register([], "Enter", () => { accept(); return false; });
            modal.open();
        }).finally(() => resume?.());
    }

    // Opens the new note once the metadata cache has read it, so its properties show (OBS-177), with the cursor
    // where its template's marker was, else at the end of its body, below the properties. In `leaf` when given
    // (Undo opening it again on ⇧⌘Z), else in this tab. ⌘Z in it right after takes the command back (OBS-392).
    /** @param {TFile} file @param {WorkspaceLeaf} [leaf] */
    async open(file, leaf) {
        await this.read(file);
        const tab = leaf ?? app.workspace.getLeaf(false);
        await tab.openFile(file, { state: { mode: "source" }, eState: { focus: true } });
        await plainday.Undo?.opened?.(tab, file, "ProjectNotes");
        const at = this.cursorAt?.path === file.path ? this.cursorAt.offset : null;
        this.cursorAt = null;
        const place = () => {
            const editor = app.workspace.activeEditor?.editor;
            if (!editor || app.workspace.getActiveFile() !== file) return;
            editor.focus();
            if (at !== null) editor.setCursor(editor.offsetToPos(at));
            else {
                const last = editor.lastLine();
                editor.setCursor({ line: last, ch: editor.getLine(last).length });
            }
        };
        place();
        // Obsidian can put the cursor in the title as the note opens
        window.setTimeout(place, 300);
    }

    // Resolves once the metadata cache has the note's properties, or after READ_MS
    /**
     * @param {TFile} file
     * @returns {Promise<void>}
     */
    read(file) {
        if (app.metadataCache.getFileCache(file)?.frontmatter) return Promise.resolve();
        return new Promise((resolve) => {
            const done = () => { app.metadataCache.offref(ref); window.clearTimeout(timer); resolve(); };
            const ref = app.metadataCache.on("changed", (changed) => { if (changed === file || changed?.path === file.path) done(); });
            const timer = window.setTimeout(done, ProjectNotes.READ_MS);
        });
    }
}
