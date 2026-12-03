// Tests for plugin/src/startup/syncProjectName.js (OBS-370): renaming a project's or area's note
// renames its folder to match, and renaming its folder renames its note, where no folder-notes plugin
// already does. On the stand-in vault, whose renameFile moves notes and updates links as Obsidian's
// does; a test renames one, then asks what the rename it fired calls for (plan) and does it (take).
// Every note and name here is invented. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { standIn, PLANNER } from "./standInVault.mjs";

const AREA = "Projects/Personal";
const POSTER = `${AREA}/Block Party Poster`;
const PROJECT = "---\ntags: [project]\n---\n";
const DAY = `${PLANNER}/days/2026-09-16.md`;
const notes = () => ({
    [`${AREA}/Personal.md`]: "---\ntags: [area]\n---\n",
    [`${POSTER}/Block Party Poster.md`]: PROJECT,
    [`${POSTER}/Notes.md`]: "---\nparent: \"[[Block Party Poster]]\"\n---\n",
    [`${AREA}/Garden Club/Garden Club.md`]: PROJECT,
    [`${AREA}/Garden Club/Seed swap.md`]: "---\ntags: [task]\nparent: \"[[Garden Club]]\"\n---\n",
    "Projects/Loose note.md": PROJECT,
    "Reference/Recipes/Recipes.md": PROJECT,
    "Archive/Old Fair/Old Fair.md": PROJECT,
    [DAY]: "- [x] Sketch the poster [[Block Party Poster|⭕]] [[Notes|⋯]]\n- [ ] Order seeds [[Garden Club|⭕]]\n",
});

// The vault, with Plainday loaded; `on` lists the community plugins that are on
function vault({ on = [], settings = {}, extra = {} } = {}) {
    const v = standIn({ notes: { ...notes(), ...extra } });
    v.plainday.plugin = {};
    for (const id of on) v.app.plugins.enabledPlugins.add(id);
    Object.assign(v.app.plugins.plugins, settings);
    const sync = v.plainday.SyncProjectName;
    const get = (p) => v.app.vault.getAbstractFileByPath(p);
    // Renames as Obsidian's file explorer does, and returns what the rename event hands over
    const rename = async (from, to) => {
        const file = get(from);
        assert.ok(file, `${from} is there`);
        await v.app.fileManager.renameFile(file, to);
        return [get(to), from];
    };
    // A rename, then what it calls for, done; returns the step
    const follow = async (from, to) => {
        const step = sync.plan(...(await rename(from, to)));
        if (step) await sync.take(step);
        return step;
    };
    return { v, sync, get, rename, follow, paths: () => Object.keys(v.notes()).sort() };
}

test("a project's note renamed where it is: its folder takes the new name, and links follow", async () => {
    const { v, sync, get, rename } = vault();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    const step = sync.plan(note, oldPath);
    assert.equal(step.file, get(POSTER), "the folder");
    assert.equal(step.to, `${AREA}/Poster 2026`);
    assert.equal(step.notice, null);
    assert.equal(await sync.take(step), true);
    assert.ok(get(`${AREA}/Poster 2026/Poster 2026.md`));
    assert.ok(get(`${AREA}/Poster 2026/Notes.md`), "the folder's notes go with it");
    assert.equal(get(POSTER), null);
    assert.match(v.notes()[DAY], /\[\[Poster 2026\|⭕\]\]/, "the line's ⭕ follows");
    assert.match(v.notes()[`${AREA}/Poster 2026/Notes.md`], /parent: "\[\[Poster 2026\]\]"/, "and the note's parent");
    assert.deepEqual(v.notices, [], "no notice when it works");
    // The rename it set off asks for nothing: the names match
    assert.equal(sync.plan(get(`${AREA}/Poster 2026`), POSTER), null);
});

test("a project's folder renamed where it is: its note takes the new name", async () => {
    const { v, sync, get, rename } = vault();
    const [folder, oldPath] = await rename(POSTER, `${AREA}/Poster 2026`);
    const step = sync.plan(folder, oldPath);
    assert.equal(step.file, get(`${AREA}/Poster 2026/Block Party Poster.md`), "its note");
    assert.equal(step.to, `${AREA}/Poster 2026/Poster 2026.md`);
    await sync.take(step);
    assert.ok(get(`${AREA}/Poster 2026/Poster 2026.md`));
    assert.match(v.notes()[DAY], /\[\[Poster 2026\|⭕\]\]/);
    // The note's own rename asks for nothing
    assert.equal(sync.plan(get(`${AREA}/Poster 2026/Poster 2026.md`), `${AREA}/Poster 2026/Block Party Poster.md`), null);
});

test("an area's note and folder, the same way; and back again", async () => {
    const { get, follow, paths } = vault();
    const before = paths();
    await follow(`${AREA}/Personal.md`, `${AREA}/Home.md`);
    assert.ok(get("Projects/Home/Home.md"));
    assert.ok(get("Projects/Home/Block Party Poster/Block Party Poster.md"), "with its projects");
    await follow("Projects/Home", AREA);
    assert.deepEqual(paths(), before);
});

test("a project in the archive is followed too", async () => {
    const { get, follow } = vault();
    await follow("Archive/Old Fair/Old Fair.md", "Archive/Old Fair/Old Fair 2025.md");
    assert.ok(get("Archive/Old Fair 2025/Old Fair 2025.md"));
});

test("a note renamed to a name a folder beside its own already has goes back, with a notice", async () => {
    const { v, sync, get, rename, paths } = vault();
    await v.app.vault.createFolder(`${AREA}/Poster 2027`);
    const before = paths();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/poster 2027.md`);
    const step = sync.plan(note, oldPath);
    assert.equal(step.file, note, "the note itself");
    assert.equal(step.to, oldPath, "back to its old name");
    await sync.take(step);
    assert.deepEqual(paths(), before);
    assert.deepEqual(v.notices, ["A folder named “Poster 2027” is already in Personal, so Block Party Poster keeps its name"], "whatever the name's case");
    assert.equal(sync.plan(get(oldPath), `${POSTER}/poster 2027.md`), null, "going back asks for nothing");
});

test("a folder renamed to a name a note in it already has goes back, with a notice", async () => {
    const { v, sync, get, rename, paths } = vault();
    const before = paths();
    const [folder, oldPath] = await rename(POSTER, `${AREA}/Notes`);
    const step = sync.plan(folder, oldPath);
    assert.equal(step.file, folder);
    assert.equal(step.to, POSTER);
    await sync.take(step);
    assert.deepEqual(paths(), before);
    assert.deepEqual(v.notices, ["A note named “Notes” is already in Block Party Poster, so the folder keeps its name"]);
    assert.equal(sync.plan(get(POSTER), `${AREA}/Notes`), null, "going back asks for nothing");
});

test("left alone: a move, a note that isn't its folder's, an untagged one, the top of Projects, a folder outside Projects", async () => {
    const { sync, get, rename } = vault();
    // Moved to another folder: SyncArea's
    let [file, from] = await rename(`${POSTER}/Block Party Poster.md`, `${AREA}/Garden Club/Block Party Poster.md`);
    assert.equal(sync.plan(file, from), null);
    await rename(`${AREA}/Garden Club/Block Party Poster.md`, `${POSTER}/Block Party Poster.md`);
    // Another note in a project's folder
    [file, from] = await rename(`${POSTER}/Notes.md`, `${POSTER}/Poster notes.md`);
    assert.equal(sync.plan(file, from), null);
    // At the top of Projects, and outside Projects and the archive
    [file, from] = await rename("Projects/Loose note.md", "Projects/Loose.md");
    assert.equal(sync.plan(file, from), null);
    [file, from] = await rename("Reference/Recipes/Recipes.md", "Reference/Recipes/Cooking.md");
    assert.equal(sync.plan(file, from), null);
    [file, from] = await rename("Reference/Recipes", "Reference/Cooking");
    assert.equal(sync.plan(file, from), null);
    assert.ok(get("Reference/Cooking/Cooking.md"));
});

test("an untagged note named as its folder is left alone, and so is its folder", async () => {
    const { v, sync, rename } = vault();
    await v.app.vault.create(`${POSTER}/Sketches/Sketches.md`, "Just sketches\n");
    let [file, from] = await rename(`${POSTER}/Sketches`, `${POSTER}/Drawings`);
    assert.equal(sync.plan(file, from), null);
    [file, from] = await rename(`${POSTER}/Drawings/Sketches.md`, `${POSTER}/Drawings/Pencil.md`);
    assert.equal(sync.plan(file, from), null);
});

test("Folder Notes' name sync on: it renames both ways, so this stands aside; off, this follows", async () => {
    for (const [settings, follows] of [[{}, false], [{ syncFolderName: true }, false], [{ syncFolderName: false }, true]]) {
        const { sync, rename } = vault({ on: ["folder-notes"], settings: { "folder-notes": { settings } } });
        const note = sync.plan(...(await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`)));
        await rename(`${POSTER}/Poster 2026.md`, `${POSTER}/Block Party Poster.md`);
        const folder = sync.plan(...(await rename(POSTER, `${AREA}/Poster 2026`)));
        assert.equal(!!note, follows, JSON.stringify(settings));
        assert.equal(!!folder, follows, JSON.stringify(settings));
    }
    // Installed but off
    const { sync, rename } = vault({ settings: { "folder-notes": { settings: { syncFolderName: true } } } });
    assert.ok(sync.plan(...(await rename(POSTER, `${AREA}/Poster 2026`))));
});

test("Notebook Navigator's folder notes on: its Rename folder renames the note, so this follows only a note's rename", async () => {
    const on = (nn) => vault({ on: ["notebook-navigator"], settings: { "notebook-navigator": { settings: nn } } });
    for (const pattern of ["{{folder}}", "", " {{ folder_name }} ", undefined]) {
        const { sync, rename, get } = on({ enableFolderNotes: true, folderNoteNamePattern: pattern });
        assert.equal(sync.plan(...(await rename(POSTER, `${AREA}/Poster 2026`))), null, `pattern ${pattern}`);
        // Navigator's Rename folder renames the note next: the folder already has the new name, so nothing more
        assert.equal(sync.plan(...(await rename(`${AREA}/Poster 2026/Block Party Poster.md`, `${AREA}/Poster 2026/Poster 2026.md`))), null);
        // A note renamed: Navigator leaves the folder, so this renames it
        const step = sync.plan(...(await rename(`${AREA}/Garden Club/Garden Club.md`, `${AREA}/Garden Club/Gardeners.md`)));
        assert.equal(step?.file, get(`${AREA}/Garden Club`));
    }
    // Its folder notes off, or named otherwise than the folder, or Navigator off: this follows the folder
    for (const [nn, enabled] of [[{ enableFolderNotes: false, folderNoteNamePattern: "{{folder}}" }, true], [{ enableFolderNotes: true, folderNoteNamePattern: "{{folder}} index" }, true], [{ enableFolderNotes: true, folderNoteNamePattern: "{{folder}}" }, false]]) {
        const t = enabled ? on(nn) : vault({ settings: { "notebook-navigator": { settings: nn } } });
        assert.ok(t.sync.plan(...(await t.rename(POSTER, `${AREA}/Poster 2026`))), JSON.stringify(nn));
    }
});

test("its own renames' events are left alone, and a rename waits in the queue only when it's in place", async () => {
    const { v, sync, get, rename } = vault();
    sync.queue = new Map();
    sync.own = new Set();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    sync.onRename(note, oldPath);
    assert.deepEqual([...sync.queue.values()], [oldPath]);
    // Two tagged notes in one folder, renamed to the other's name: going back would ask to go back again
    sync.queue.clear();
    const [folder, from] = await rename(`${AREA}/Garden Club`, `${AREA}/Gardeners`);
    sync.own.add(`${AREA}/Gardeners`);
    sync.onRename(folder, from);
    assert.equal(sync.queue.size, 0, "its own rename, while it runs");
    // A folder's notes moving with it are moves
    sync.onRename(get(`${AREA}/Gardeners/Garden Club.md`), `${AREA}/Garden Club/Garden Club.md`);
    assert.equal(sync.queue.size, 0);
    // Plainday unloaded: a listener left over does nothing
    v.plainday.plugin = null;
    sync.onRename(note, oldPath);
    assert.equal(sync.queue.size, 0);
});

test("the queue, once settled: each rename is planned and taken, and one renamed again since is skipped", async () => {
    const { sync, get, rename } = vault();
    sync.queue = new Map();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    sync.onRename(note, oldPath);
    const [gone, was] = await rename(`${AREA}/Garden Club/Garden Club.md`, `${AREA}/Garden Club/Gardeners.md`);
    sync.onRename(gone, was);
    await rename(`${AREA}/Garden Club/Gardeners.md`, `${AREA}/Garden Club/Garden Club.md`);
    await sync.flush();
    assert.ok(get(`${AREA}/Poster 2026/Poster 2026.md`));
    assert.ok(get(`${AREA}/Garden Club/Garden Club.md`), "renamed back before the queue ran: nothing to follow");
    assert.equal(sync.queue.size, 0);
});

test("a rename that fails says so, and changes nothing", async () => {
    const { v, sync, rename, paths } = vault();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    const before = paths();
    v.app.fileManager.renameFile = async () => { throw new Error("invented failure"); };
    assert.equal(await sync.take(sync.plan(note, oldPath)), false);
    assert.deepEqual(paths(), before);
    assert.deepEqual(v.notices, ["Couldn't rename Block Party Poster to Poster 2026: invented failure"]);
    assert.equal(sync.own.size, 0);
});

test("its own rename is known by path while it runs, and forgotten after, whether it worked or not", async () => {
    const { v, sync, rename } = vault();
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    const renameFile = v.app.fileManager.renameFile;
    let during = null;
    v.app.fileManager.renameFile = async (file, to) => { during = sync.own.has(to); return renameFile(file, to); };
    await sync.take(sync.plan(note, oldPath));
    assert.equal(during, true);
    assert.equal(sync.own.size, 0);
});

test("a folder renamed and renamed back before the wait ends asks for nothing", async () => {
    const { sync, get, rename } = vault();
    await rename(POSTER, `${AREA}/Poster 2026`);
    await rename(`${AREA}/Poster 2026`, POSTER);
    assert.equal(sync.plan(get(POSTER), POSTER), null);
});

test("one rename that can't be followed doesn't stop the rest of the queue", async () => {
    const { sync, get, rename } = vault();
    sync.queue = new Map();
    const [gone, was] = await rename(`${AREA}/Garden Club/Garden Club.md`, `${AREA}/Garden Club/Gardeners.md`);
    sync.onRename(gone, was);
    const [note, oldPath] = await rename(`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`);
    sync.onRename(note, oldPath);
    const plan = sync.plan.bind(sync);
    sync.plan = (file, from) => { if (file === gone) throw new Error("invented failure"); return plan(file, from); };
    await sync.flush();
    assert.ok(get(`${AREA}/Poster 2026/Poster 2026.md`));
});

// A page as far as keepFocus reads it: elements in panes (workspace leaves) or outside them, which
// one has focus, and the listeners; with timers the test runs by hand
function page(v) {
    const listeners = new Map();
    const doc = {
        activeElement: null,
        addEventListener: (type, fn) => listeners.set(`${type}`, fn),
        removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
    };
    doc.body = { ownerDocument: doc };
    const el = (name, leaf) => ({
        name, ownerDocument: doc, isConnected: true,
        closest: (sel) => (sel === ".workspace-leaf" ? leaf : null),
        contains: (n) => n === el,
        focus() { doc.activeElement = this; },
    });
    const timers = [];
    v.globals.setTimeout = (fn, ms) => timers.push({ fn, ms });
    v.globals.clearTimeout = () => {};
    // Focus moves to `to`, as a pane's own focus() does, and the page tells its listeners
    const take = (to) => { doc.activeElement = to; listeners.get("focusin")?.({ type: "focusin" }); for (const t of timers.splice(0).filter((t) => t.ms === 0)) t.fn(); };
    const press = (e) => listeners.get(e.type)?.(e);
    return { doc, el, take, press, listening: () => listeners.size, timers };
}

test("after its own rename, focus taken by another pane goes back to the note; a modal keeps it", async () => {
    const { v, sync } = vault();
    const { doc, el, take, listening } = page(v);
    const note = el("editor", "note pane"), navigator = el("navigator", "side pane"), modal = el("modal", null);
    doc.activeElement = note;
    sync.keepFocus(note);
    take(navigator);
    assert.equal(doc.activeElement, note, "back in the note");
    take(modal);
    assert.equal(doc.activeElement, modal, "a modal or menu keeps it");
    assert.equal(listening(), 3);
});

test("keeping focus stops at a click or a hotkey, but not at typing", async () => {
    for (const [e, stops] of [[{ type: "pointerdown" }, true], [{ type: "keydown", key: "p", metaKey: true }, true], [{ type: "keydown", key: "a" }, false]]) {
        const { v, sync } = vault();
        const { doc, el, take, press, listening } = page(v);
        const note = el("editor", "note pane"), explorer = el("explorer", "side pane");
        doc.activeElement = note;
        sync.keepFocus(note);
        press(e);
        take(explorer);
        assert.equal(doc.activeElement, stops ? explorer : note, JSON.stringify(e));
        assert.equal(listening(), stops ? 0 : 3);
    }
});

test("keeping focus ends after a second, and does nothing when nothing had focus", async () => {
    const { v, sync } = vault();
    const { doc, el, listening, timers } = page(v);
    const note = el("editor", "note pane");
    sync.keepFocus(doc.body);
    sync.keepFocus(null);
    assert.equal(listening(), 0);
    sync.keepFocus(note);
    const end = timers.find((t) => t.ms === 1000);
    end.fn();
    assert.equal(listening(), 0);
});

// A project's timesheet (OBS-378): named after the project, tagged timesheet, linked from its note
const SHEET = "---\ntags: [timesheet]\nparent: \"[[Block Party Poster]]\"\n---\n";
const withSheet = (more = {}) => ({
    [`${POSTER}/Block Party Poster.md`]: `${PROJECT}[[Block Party Poster timesheet|Timesheet]]\n`,
    [`${POSTER}/Block Party Poster timesheet.md`]: SHEET,
    ...more,
});
// Renames, as you or another plugin would, each with its event, then lets the queue run
async function renamed(t, ...pairs) {
    t.sync.queue = new Map();
    t.sync.own = new Set();
    for (const [from, to] of pairs) t.sync.onRename(...(await t.rename(from, to)));
    await t.sync.flush();
}

test("a project's timesheet takes its note's new name, whether its note or its folder was renamed", async () => {
    const t = vault({ extra: withSheet() });
    await renamed(t, [`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`]);
    assert.ok(t.get(`${AREA}/Poster 2026/Poster 2026 timesheet.md`), "the note renamed: the folder follows, and the timesheet");
    assert.equal(t.get(`${AREA}/Poster 2026/Block Party Poster timesheet.md`), null);
    assert.match(t.v.notes()[`${AREA}/Poster 2026/Poster 2026.md`], /\[\[Poster 2026 timesheet\|Timesheet\]\]/, "the note's link to it follows");
    assert.deepEqual(t.v.notices, []);
    await renamed(t, [`${AREA}/Poster 2026`, `${AREA}/Poster 2027`]);
    assert.ok(t.get(`${AREA}/Poster 2027/Poster 2027.md`), "the folder renamed: the note follows");
    assert.ok(t.get(`${AREA}/Poster 2027/Poster 2027 timesheet.md`), "and the timesheet");
    assert.deepEqual(Object.keys(t.v.notes()).filter((p) => p.includes("Poster")).sort(),
        [`${AREA}/Poster 2027/Notes.md`, `${AREA}/Poster 2027/Poster 2027 timesheet.md`, `${AREA}/Poster 2027/Poster 2027.md`]);
});

test("a timesheet follows a note another plugin renamed: Navigator after its folder, or a note whose folder Folder Notes renames", async () => {
    const nav = vault({ extra: withSheet(), on: ["notebook-navigator"], settings: { "notebook-navigator": { settings: { enableFolderNotes: true, folderNoteNamePattern: "{{folder}}" } } } });
    await renamed(nav, [POSTER, `${AREA}/Poster 2026`], [`${AREA}/Poster 2026/Block Party Poster.md`, `${AREA}/Poster 2026/Poster 2026.md`]);
    assert.ok(nav.get(`${AREA}/Poster 2026/Poster 2026 timesheet.md`), "Navigator's Rename folder");
    const fn = vault({ extra: withSheet(), on: ["folder-notes"], settings: { "folder-notes": { settings: { syncFolderName: true } } } });
    await renamed(fn, [`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`], [POSTER, `${AREA}/Poster 2026`]);
    assert.ok(fn.get(`${AREA}/Poster 2026/Poster 2026 timesheet.md`), "Folder Notes' name sync");
});

test("a timesheet keeps its name when the note's rename is undone, when its new name is taken, or when it isn't tagged timesheet", async () => {
    // The note's new name is a folder beside it: the note goes back, and the timesheet stays as it was
    const back = vault({ extra: withSheet({ [`${AREA}/Poster 2027/Sketches.md`]: "" }) });
    await renamed(back, [`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2027.md`]);
    assert.ok(back.get(`${POSTER}/Block Party Poster.md`), "the note went back");
    assert.ok(back.get(`${POSTER}/Block Party Poster timesheet.md`));
    // A note of yours already has the timesheet's new name
    const mine = "my own note\n";
    const taken = vault({ extra: withSheet({ [`${POSTER}/Poster 2026 timesheet.md`]: mine }) });
    await renamed(taken, [`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`]);
    assert.ok(taken.get(`${AREA}/Poster 2026/Poster 2026.md`), "the folder still follows");
    assert.ok(taken.get(`${AREA}/Poster 2026/Block Party Poster timesheet.md`), "the timesheet keeps its name");
    assert.equal(taken.v.notes()[`${AREA}/Poster 2026/Poster 2026 timesheet.md`], mine, "and yours is left as it was");
    // A note named like a timesheet but not tagged one
    const plain = vault({ extra: withSheet({ [`${POSTER}/Block Party Poster timesheet.md`]: "just a note\n" }) });
    await renamed(plain, [`${POSTER}/Block Party Poster.md`, `${POSTER}/Poster 2026.md`]);
    assert.ok(plain.get(`${AREA}/Poster 2026/Block Party Poster timesheet.md`));
    // A note that isn't a project's, renamed: its "timesheet" stays
    const loose = vault({ extra: { [`${POSTER}/Notes timesheet.md`]: SHEET } });
    await renamed(loose, [`${POSTER}/Notes.md`, `${POSTER}/Jottings.md`]);
    assert.ok(loose.get(`${POSTER}/Notes timesheet.md`));
});
