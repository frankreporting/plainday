// Tests for plugin/src/shared/settings.js (OBS-281): Plainday's settings, their defaults, what reads
// and what doesn't, the one-time read of the old settings notes, and the copy for another device.
// Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
// Every name, address and number here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { classScript } from "../../../plugin/classShape.mjs";
import { withDates } from "./standInVault.mjs";

const load = (file, name, context = vm.createContext({ URL })) => vm.runInContext(classScript(file) + `\n;${name}`, context);
const billing = new (load("billing.js", "Billing"))();
const Settings = load("settings.js", "Settings");
const settings = new Settings();
const plain = (x) => JSON.parse(JSON.stringify(x));
// The folders a new vault starts with (OBS-283): the system's three as they always were, the rest blank
const FOLDERS = { projects: "Projects", inbox: "Inbox", archive: "Archive", clients: [{ folder: "Clients", template: "" }], periodic: "", week: "", month: "", year: "", errorLog: "", patterns: true };
const TEMPLATES = { week: "", month: "", year: "", task: "", log: "", project: "", area: "" };
// The templates the demo names (OBS-316): its own, in Config/Templates; a client's is its client folder's (OBS-368)
const DEMO_TEMPLATES = Object.fromEntries(Object.entries(Settings.TEMPLATE_NAMES).filter(([kind]) => kind !== "client").map(([kind, name]) => [kind, `Config/Templates/${name}.md`]));
const DEMO_CLIENTS = [
    { folder: "Reference/Entities", template: "Config/Templates/Client Organization.md" },
    { folder: "Reference/People", template: "Config/Templates/Client Person.md" },
];
const DEFAULTS = {
    invoices: { name: "", address: [], terms: "", paymentNote: "", folder: "", firstNumber: 1001, lastNumber: 1000 },
    editor: { listCursor: true, taskMarkers: true },
    dates: { custom: false, format: "" },
    marks: { note: "📝" },
    calendars: { range: "2 months", list: [], recurring: null },
    folders: FOLDERS,
    templates: TEMPLATES,
};
const JUNIPER = {
    invoices: { name: "Juniper Hale", address: ["418 Larkspur Lane", "Maple Falls, ST 00000"], terms: "Net 30",
        paymentNote: "Please pay by bank transfer within 30 days.", folder: "Reference/Invoices", firstNumber: 1001, lastNumber: 1001 },
    editor: { listCursor: true, taskMarkers: true },
    // The demo's: dates written M/D/YY, whatever the daily notes' names (OBS-309)
    dates: { custom: true, format: "M/D/YY" },
    // And 📝 for a line's own note, as its lines have (OBS-412)
    marks: { note: "📝" },
    calendars: { range: "2 months", list: [], recurring: null },
    folders: FOLDERS,
    templates: TEMPLATES,
};

// ------------------------------------------------------------------ defaults and what reads

test("defaults: a new vault's settings, the first invoice 1001 (OBS-281)", () => {
    assert.deepEqual(plain(settings.defaults()), DEFAULTS);
    assert.deepEqual(plain(new Settings().get()), DEFAULTS, "until they load");
    assert.notEqual(settings.defaults().invoices.address, settings.defaults().invoices.address, "a fresh copy each time");
});

test("normalize: each value that reads, else its default", () => {
    assert.deepEqual(plain(settings.normalize({}, billing)), DEFAULTS);
    assert.deepEqual(plain(settings.normalize(null, billing)), DEFAULTS);
    assert.deepEqual(plain(settings.normalize("not settings", billing)), DEFAULTS);
    assert.deepEqual(plain(settings.normalize(JUNIPER, billing)), JUNIPER);
    const n = settings.normalize({
        invoices: { name: "  Juniper Hale ", address: "418 Larkspur Lane\n\n Maple Falls, ST 00000 ", terms: 30, paymentNote: "\nLine one  \nLine two\n",
            folder: " /Business//Invoices/ ", firstNumber: "1020", lastNumber: "1033" },
        // A file from before OBS-351 has Tables, which is no longer read
        tables: { freezeRows: "2", freezeColumns: 1 },
        editor: { listCursor: false, taskMarkers: false },
    }, billing);
    assert.deepEqual(plain(n), {
        invoices: { name: "Juniper Hale", address: ["418 Larkspur Lane", "Maple Falls, ST 00000"], terms: "30", paymentNote: "Line one\nLine two",
            folder: "Business/Invoices", firstNumber: 1020, lastNumber: 1033 },
        editor: { listCursor: false, taskMarkers: false },
        dates: { custom: false, format: "" },
        marks: { note: "📝" },
        calendars: { range: "2 months", list: [], recurring: null },
        folders: FOLDERS,
        templates: TEMPLATES,
    });
    for (const folder of ["../x", "Archive", ".hidden", "a\nb", 7, ["Invoices"]]) {
        assert.equal(settings.normalize({ invoices: { folder } }, billing).invoices.folder, "", String(folder));
    }
    assert.equal(settings.normalize({ invoices: { folder: "Config/Invoices" } }, billing).invoices.folder, "Config/Invoices", "a folder named Config is like any other (OBS-295)");
    for (const lastNumber of [-1, 1.5, "abc", "1,033", 1000000, true, null, ""]) {
        assert.equal(settings.normalize({ invoices: { lastNumber } }, billing).invoices.lastNumber, 1000, String(lastNumber));
    }
    assert.equal(settings.normalize({ invoices: { lastNumber: 0 } }, billing).invoices.lastNumber, 0);
    assert.equal(settings.normalize({ invoices: { lastNumber: 999999 } }, billing).invoices.lastNumber, 999999);
    // The first invoice number runs from 1: 0 would leave the last number given at -1
    for (const firstNumber of [0, -1, 1.5, "abc", 1000000, true, null, ""]) {
        assert.equal(settings.normalize({ invoices: { firstNumber } }, billing).invoices.firstNumber, 1001, String(firstNumber));
    }
    assert.equal(settings.normalize({ invoices: { firstNumber: "1" } }, billing).invoices.firstNumber, 1);
    assert.deepEqual(plain(settings.firstNumberOf("0")), { number: null, error: "isn't a whole number from 1 to 999999" });
    assert.deepEqual(plain(settings.firstNumberOf("")), { number: null, error: null }, "blank isn't a number, and isn't an error either");
    for (const v of ["no", 0, null]) assert.equal(settings.normalize({ editor: { listCursor: v } }, billing).editor.listCursor, true, String(v));
    // Draw task markers (OBS-140): on unless the file says false, so a file from before it turns it on
    for (const v of ["no", 0, null, undefined]) assert.equal(settings.normalize({ editor: { taskMarkers: v } }, billing).editor.taskMarkers, true, String(v));
    assert.equal(settings.normalize({ editor: { listCursor: false } }, billing).editor.taskMarkers, true, "a file from before the switch");
});

test("the demo's data file reads as it's written, so loading and saving it changes nothing", () => {
    const text = fs.readFileSync(new URL("../../../.obsidian/plugins/plainday/data.json", import.meta.url), "utf8");
    const normalized = settings.normalize(JSON.parse(text), billing);
    // The demo keeps its error log in Config, by naming it (OBS-295), its periodic notes come from
    // Notebook Navigator's calendar, chosen (OBS-336), and it names its own seven templates and one for each client folder, since a blank
    // field means Templates (OBS-316)
    assert.deepEqual(plain(normalized), { ...JUNIPER, folders: { ...FOLDERS, clients: DEMO_CLIENTS, periodic: "notebook-navigator", errorLog: "Config/Error Log.md" }, templates: DEMO_TEMPLATES }, "the demo's invented details");
    for (const [kind, path] of [...Object.entries(DEMO_TEMPLATES), ...DEMO_CLIENTS.map((c) => [c.folder, c.template])]) {
        assert.ok(fs.existsSync(new URL(`../../../${path}`, import.meta.url)), `the demo's ${kind} template is in the vault`);
    }
    // Obsidian's saveData writes JSON.stringify(data, null, 2)
    assert.equal(JSON.stringify(normalized, null, 2), text);
});

// ------------------------------------------------------------------ another device

test("copyText and readCopy: one block, read back whole; anything else isn't a copy", () => {
    const text = settings.copyText(JUNIPER);
    assert.ok(!text.includes("\n"), "one line, so nothing on the way breaks it");
    const read = settings.readCopy(text, billing);
    assert.deepEqual(plain(read.settings), JUNIPER);
    assert.deepEqual(plain(settings.readCopy(`  ${text}\n`, billing).settings), JUNIPER, "spaces around it are fine");
    for (const t of ["{}", '{"invoices":{}}', "[1]", "not json", "null", '"plainday-settings"']) {
        assert.match(settings.readCopy(t, billing).error, /^That isn't a copy of Plainday's settings/, t);
    }
    assert.equal(settings.readCopy("  ", billing).error, "Paste a copy of Plainday's settings here.");
    // a copy is read as any settings are: a bad value becomes its default
    const odd = settings.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "J", folder: "../x" } }), billing);
    assert.deepEqual(plain([odd.settings.invoices.name, odd.settings.invoices.folder]), ["J", ""]);
    // A copy made before OBS-351 has a Tables part: it pastes, without it, and a copy made now has none
    const before = settings.readCopy(JSON.stringify({ "plainday-settings": 1, ...JUNIPER, tables: { freezeRows: 1, freezeColumns: 1 } }), billing);
    assert.deepEqual(plain(before.settings), JUNIPER);
    assert.equal("tables" in JSON.parse(text), false);
});

test("the date format (OBS-309): the daily notes' names' until a custom one is switched on, and only a format Dates takes", () => {
    const own = new (load("settings.js", "Settings", vm.createContext({ URL, plainday: withDates({}) })))();
    const dates = (d) => plain(own.normalize({ dates: d }, billing).dates);
    assert.deepEqual(dates({ custom: true, format: " DD.MM.YYYY " }), { custom: true, format: "DD.MM.YYYY" });
    assert.deepEqual(dates({ custom: true, format: "YYYY-MM-DD" }), { custom: true, format: "YYYY-MM-DD" });
    for (const format of ["D MMM YYYY", "D/M", "D.M.", "D", "DD/DD/YY", "D/M/YYY", "dd/mm/yy", 7, null]) assert.deepEqual(dates({ custom: true, format }), { custom: true, format: "" }, String(format));
    assert.deepEqual(dates({ custom: "no", format: "D/M/YY" }), { custom: false, format: "D/M/YY" }, "a switch that doesn't read is off");
    // A data file saved before the format (OBS-309) keeps M/D/YY; no file, or one that doesn't read, starts with the switch off
    assert.deepEqual(plain(own.upgraded({ invoices: { name: "J" } }).dates), { custom: true, format: "M/D/YY" });
    assert.deepEqual(plain(own.upgraded({ dates: { custom: false, format: "" } }).dates), { custom: false, format: "" });
    assert.equal(own.upgraded(null), null);
    assert.equal(own.upgraded(undefined), undefined);
    // A copy from before the format leaves this device's as it is; one with it brings its own
    own.data = own.normalize({ dates: { custom: true, format: "DD.MM.YYYY" } }, billing);
    const old = own.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "J" }, folders: FOLDERS }), billing).settings;
    assert.deepEqual(plain(old.dates), { custom: true, format: "DD.MM.YYYY" });
    const copy = own.readCopy(JSON.stringify({ "plainday-settings": 1, dates: { custom: false, format: "" }, folders: FOLDERS }), billing).settings;
    assert.deepEqual(plain(copy.dates), { custom: false, format: "" });
});

test("the note mark (OBS-412): 📝 in a new vault, ⋯ in one saved before it, and what the settings say from then on", () => {
    const note = (marks) => settings.normalize({ marks }, billing).marks.note;
    assert.equal(note({ note: " 💬 " }), "💬");
    for (const bad of ["", " ", "a|b", "[x", "x]", "two marks", "a", "7", "|", "⭕", "💬💬", null, ["⋯"], {}]) assert.equal(note({ note: bad }), "📝", JSON.stringify(bad));
    // A data file from before the mark; no file, and one that doesn't read, are left as they are, so 📝
    assert.deepEqual(plain(settings.upgraded({ dates: { custom: false, format: "" } })), { dates: { custom: false, format: "" }, marks: { note: "⋯" } }, "and its dates stay");
    assert.deepEqual(plain(settings.upgraded({ marks: { note: "💬" } }).marks), { note: "💬" });
    assert.deepEqual([settings.upgraded(null), settings.upgraded(undefined)], [null, undefined]);
    // A copy carries it, and a copy from before it gives ⋯, whatever this device has
    const copy = JSON.parse(settings.copyText({ ...JUNIPER, marks: { note: "💬" } }));
    assert.deepEqual(copy.marks, { note: "💬" });
    assert.equal(settings.readCopy(JSON.stringify(copy), billing).settings.marks.note, "💬");
    delete copy.marks;
    assert.equal(settings.readCopy(JSON.stringify(copy), billing).settings.marks.note, "⋯");
});

test("what the note mark can and can't be, and why (OBS-415)", () => {
    const why = (mark) => settings.markProblem(mark);
    for (const mark of ["📝", "💬", "⋯", "✏️", "✏", "👩‍💻", "1️⃣", "🇫🇷", "👍🏽", "™️", "§", "→", " 💬 ", ..."!\"#%&'()+,-./:;<=>?@^{}~"]) assert.equal(why(mark), "", mark);
    const ONE = "Use one emoji, symbol or punctuation mark, not a letter, number or space.";
    for (const mark of ["", "  ", "a", "é", "é", "字", "7", "½", "ab", "💬💬", "💬 📝", "--", "\u200B", "\u2800", "\u0301", "\uFE0F"]) assert.equal(why(mark), ONE, JSON.stringify(mark));
    for (const mark of ["[", "]", "|", "\\"]) assert.equal(why(mark), `Obsidian reads ${mark} as part of a link. Use another mark.`);
    for (const mark of ["`", "$", "*", "_"]) assert.equal(why(mark), `Obsidian reads ${mark} as formatting. Use another mark.`);
    // Plainday's other marks, with or without the U+FE0F a phone may add or drop
    const used = { "⭕": "a line's project", "🗃️": "a line's area", "🗃": "a line's area", "⭕\uFE0E": "a line's project", "🚩": "a line's due date", "↗": "the note a line was sent from", "↗️": "the note a line was sent from", "➡️": "a line's forward date", "🆓": "time you don't bill", "ℹ️": "an event you're free during" };
    for (const [mark, what] of Object.entries(used)) assert.equal(why(mark), `${mark} already marks ${what}.`);
    for (const mark of ["🗒️", "🔗"]) assert.match(why(mark), /older version/);
});

test("a note mark that changes draws the open notes' links again, however it came (OBS-415)", async () => {
    let drawn = 0;
    const f = withPlugin({ stored: JUNIPER, more: { TrailingLinks: { invoke: async () => { drawn++; } } } });
    await f.s.load();
    await f.s.setNoteMark("💬");
    assert.deepEqual([f.s.get().marks.note, f.saves.at(-1).marks.note, drawn], ["💬", "💬", 1]);
    await f.s.replaceWith({ ...f.s.get(), marks: { note: "💬" } });
    assert.equal(drawn, 1, "a paste with the same mark");
    await f.s.replaceWith({ ...f.s.get(), marks: { note: "📝" } });
    assert.equal(drawn, 2, "a paste with another");
    f.plugin.loadData = async () => ({ ...JUNIPER, marks: { note: "?" } });
    await f.s.reload();
    assert.deepEqual([f.s.get().marks.note, drawn], ["?", 3], "Sync");
    f.plugin.failSave = true;
    await assert.rejects(f.s.setNoteMark("💬"), /disk full/);
    assert.deepEqual([f.s.get().marks.note, drawn], ["?", 3], "a save that fails keeps the mark");
});

test("the note mark, loaded and saved (OBS-412): ⋯ goes into a file from before it with the next save, never on loading", async () => {
    const { marks: _, ...before } = JUNIPER;
    const old = withPlugin({ stored: before });
    await old.s.load();
    assert.deepEqual([old.s.get().marks.note, old.saves], ["⋯", []]);
    await old.s.set("invoices", { terms: "Net 15" });
    assert.equal(old.saves.at(-1).marks.note, "⋯");
    const fresh = withPlugin();
    await fresh.s.load();
    await fresh.s.set("folders", { periodic: "daily-notes" });
    assert.equal(fresh.saves.at(-1).marks.note, "📝", "a new vault's first save");
});

test("the note mark, when Sync brings a file from a device on a release before it (OBS-412)", async () => {
    const { marks: _, ...before } = JUNIPER;
    // This device has a mark saved: it stays, and goes back into the file, or the next start would read ⋯
    const f = withPlugin({ stored: { ...JUNIPER, marks: { note: "💬" } } });
    await f.s.load();
    f.plugin.loadData = async () => ({ ...before });
    await f.s.reload();
    assert.deepEqual([f.s.get().marks.note, f.saves.length, f.saves.at(-1).marks.note], ["💬", 1, "💬"]);
    f.plugin.loadData = async () => ({ ...before, marks: { note: "📝" } });
    await f.s.reload();
    assert.deepEqual([f.s.get().marks.note, f.saves.length], ["📝", 1], "a file with one brings its own");
    // A device with no settings yet, joining a vault that already used Plainday: its lines have ⋯
    const joining = withPlugin();
    await joining.s.load();
    joining.plugin.loadData = async () => ({ ...before });
    await joining.s.reload();
    assert.deepEqual([joining.s.get().marks.note, joining.saves], ["⋯", []]);
});

test("pasted: the copy's settings, with the higher last invoice number of the two", () => {
    const here = { ...DEFAULTS, invoices: { ...DEFAULTS.invoices, name: "Old name", lastNumber: 1004 } };
    const after = settings.pasted(JUNIPER, here);
    assert.equal(after.invoices.name, "Juniper Hale");
    assert.equal(after.invoices.lastNumber, 1004, "this device's higher number stays");
    assert.equal(settings.pasted({ ...JUNIPER, invoices: { ...JUNIPER.invoices, lastNumber: 1010 } }, here).invoices.lastNumber, 1010, "the copy's higher number wins");
    assert.equal(JUNIPER.invoices.lastNumber, 1001, "the copy itself isn't changed");
    const first = settings.pasted({ ...JUNIPER, invoices: { ...JUNIPER.invoices, firstNumber: 2001, lastNumber: 2000 } }, here).invoices;
    assert.deepEqual(plain([first.firstNumber, first.lastNumber]), [2001, 2000], "the copy's first number, and its last number given when higher");
    // A copy from before the first invoice number: the default, and this device's numbering goes on
    const old = settings.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "J", lastNumber: 1003 } }), billing).settings;
    assert.deepEqual(plain([old.invoices.firstNumber, settings.pasted(old, here).invoices.lastNumber]), [1001, 1004]);
});

// ------------------------------------------------------------------ the data file and the first load

// Settings in a stand-in for Plainday: loadData gives `stored` (null for none, as Obsidian does, and
// undefined with `unreadable`, as Obsidian gives for a file that doesn't parse), saveData records, the
// vault holds `notes` as text, and the notices shown are kept
function withPlugin({ stored = null, notes = {}, unreadable = false, secrets = new Map(), failSave = false, vaultKey = "vault001", plugins = {}, templater = "", dailyNotes = true, more = {} } = {}) {
    const saves = [], notices = [], reads = [];
    let listCursorRuns = 0, taskMarkerRuns = 0;
    const plugin = {
        manifest: { dir: ".obsidian/plugins/plainday" },
        loadData: async () => (unreadable ? undefined : stored === null ? null : JSON.parse(JSON.stringify(stored))),
        saveData: async (d) => {
            if (plugin.failSave) throw new Error("disk full");
            saves.push(plain(d));
        },
        failSave,
    };
    // This vault's local storage, where its key for its secrets' names is kept: "vault001" unless given
    const local = new Map(vaultKey ? [["plainday-calendar-key", vaultKey]] : []);
    const app = {
        // The community plugins Settings asks about: Notebook Navigator for the periodic notes' source. Templater
        // with a template folder set shows that a blank template field doesn't follow it (OBS-316).
        plugins: { plugins, getPlugin: (id) => (id === "templater-obsidian" && templater ? { settings: { templates_folder: templater } } : null) },
        // The Daily notes core plugin, on unless a test turns it off (OBS-336)
        internalPlugins: { plugins: { "daily-notes": { enabled: dailyNotes, instance: { options: {} } } } },
        loadLocalStorage: (k) => local.get(k) ?? null,
        saveLocalStorage: (k, v) => { local.set(k, v); },
        // As Obsidian's: names in lowercase letters, digits and dashes, one string each
        secretStorage: {
            setSecret: (id, v) => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`bad id ${id}`); secrets.set(id, v); },
            getSecret: (id) => secrets.get(id) ?? null,
            listSecrets: () => [...secrets.keys()],
        },
        vault: {
            getFileByPath: (p) => (p in notes ? { path: p } : null),
            getFolderByPath: (p) => (Object.keys(notes).some((n) => n.startsWith(`${p}/`)) ? { path: p } : null),
            read: async (f) => { reads.push(f.path); return notes[f.path]; },
        },
    };
    const context = vm.createContext({
        app,
        URL,
        crypto: globalThis.crypto,
        Notice: class { constructor(text) { notices.push(text); } },
        plainday: { plugin, Billing: billing, ListCursor: { invoke: async () => { listCursorRuns++; } }, TaskMarkers: { invoke: async () => { taskMarkerRuns++; } }, ...more },
    });
    const s = new (load("settings.js", "Settings", context))();
    return { s, plugin, saves, notices, reads, secrets, runs: () => listCursorRuns, markerRuns: () => taskMarkerRuns };
}
// What a device saved before OBS-282: no calendars
const JUNIPER_BEFORE = { invoices: JUNIPER.invoices, tables: { freezeRows: 0, freezeColumns: 0 }, editor: JUNIPER.editor };

test("load: the saved settings, normalized; the defaults on a device with none saved", async () => {
    const none = withPlugin();
    await none.s.load();
    assert.deepEqual(plain(none.s.get()), DEFAULTS);
    assert.equal(none.s.saved, false);
    const some = withPlugin({ stored: { invoices: { name: "Juniper Hale", folder: "../x" } } });
    await some.s.load();
    assert.equal(some.s.saved, true);
    assert.deepEqual(plain([some.s.get().invoices.name, some.s.get().invoices.folder]), ["Juniper Hale", ""]);
    assert.deepEqual(plain(some.s.get().dates), { custom: true, format: "M/D/YY" }, "saved before the date format (OBS-309): M/D/YY, as Plainday wrote then");
    assert.deepEqual(some.saves, [], "loading never writes");
});

test("load: the settings notes from before, in Config, are left alone: nothing read, saved or said (OBS-295)", async () => {
    const f = withPlugin({ notes: {
        "Config/Invoice Settings.md": "---\nname: Juniper Hale\n---\n", "Config/Table Settings.md": "---\nfreeze_rows: 2\n---\n",
        "Config/Calendar Sync.md": "Sync range: 3 weeks\n",
    } });
    await f.s.load();
    assert.deepEqual(plain(f.s.get()), DEFAULTS);
    assert.deepEqual([f.reads, f.saves, f.notices], [[], [], []]);
});

test("reload: Sync's new data file is read; one caught mid-write keeps what's in memory", async () => {
    const f = withPlugin({ stored: { invoices: { name: "Juniper Hale", lastNumber: 1004 }, editor: { listCursor: false } } });
    await f.s.load();
    f.plugin.loadData = async () => undefined;
    await f.s.reload();
    assert.deepEqual(plain([f.s.get().invoices.name, f.s.get().invoices.lastNumber, f.s.get().editor.listCursor]), ["Juniper Hale", 1004, false]);
    assert.deepEqual([f.notices, f.saves, f.runs(), f.markerRuns()], [[], [], 0, 0], "no notice, nothing written, nothing applied");
    f.plugin.loadData = async () => ({ invoices: { name: "From the phone" } });
    await f.s.reload();
    assert.equal(f.s.get().invoices.name, "From the phone");
    assert.deepEqual([f.runs(), f.markerRuns()], [1, 1], "both editor switches applied");
    f.plugin.loadData = async () => null;
    await f.s.reload();
    assert.deepEqual(plain(f.s.get()), { ...DEFAULTS, invoices: { ...DEFAULTS.invoices, lastNumber: 1004 } }, "the file gone: the defaults, but never a lower number");
    // An older file from another device doesn't lower the number given here
    f.plugin.loadData = async () => ({ invoices: { name: "Juniper Hale", lastNumber: 1001 } });
    await f.s.reload();
    assert.equal(f.s.get().invoices.lastNumber, 1004);
});

test("a data file that doesn't read: the defaults, a notice, and no save over it", async () => {
    const f = withPlugin({ unreadable: true });
    await f.s.load();
    assert.deepEqual(plain(f.s.get()), DEFAULTS);
    assert.equal(f.notices.length, 1);
    assert.match(f.notices[0], /^Plainday couldn't read its settings file, \.obsidian\/plugins\/plainday\/data\.json, so it's using the defaults\. It leaves the file as it is until you change a setting/);
    assert.deepEqual([f.saves, f.notices.length], [[], 1], "nothing is saved");
    // A change you make saves, as you asked
    await f.s.set("invoices", { name: "Juniper Hale" });
    assert.equal(f.saves.length, 1);
    assert.equal(f.s.unreadable, false);
});

test("raiseLastNumber never lowers the number; set saves one section; replaceWith keeps the higher number and applies the editor switches", async () => {
    const f = withPlugin({ stored: JUNIPER });
    await f.s.load();
    await f.s.raiseLastNumber(1000);
    assert.deepEqual(f.saves, [], "lower: nothing written");
    await f.s.raiseLastNumber(1002);
    assert.equal(f.s.get().invoices.lastNumber, 1002);
    assert.equal(f.saves.at(-1).invoices.lastNumber, 1002);
    await f.s.set("invoices", { terms: "Net 15" });
    assert.deepEqual([f.saves.at(-1).invoices.terms, f.saves.at(-1).invoices.lastNumber], ["Net 15", 1002], "the rest of the section stays");
    await f.s.replaceWith({ ...DEFAULTS, invoices: { ...DEFAULTS.invoices, name: "From the phone", lastNumber: 1001 }, editor: { listCursor: false, taskMarkers: false } });
    assert.deepEqual(plain([f.s.get().invoices.name, f.s.get().invoices.lastNumber, f.s.get().editor]), ["From the phone", 1002, { listCursor: false, taskMarkers: false }]);
    assert.deepEqual(f.saves.at(-1), plain(f.s.get()));
    assert.deepEqual([f.runs(), f.markerRuns()], [1, 1], "ListCursor and TaskMarkers follow the pasted switches");
});

// ------------------------------------------------------------------ calendars (OBS-282)

// Every link here is invented
const STUDIO_LINK = "https://calendar.google.com/calendar/ical/studio-owner%40example.com/private-0000invented/basic.ics";
const HOME_LINK = "webcal://p00-caldav.icloud.com/published/2/INVENTEDinvented";
// Nothing that looks like a link: what a saved settings file may never hold
const NO_LINK = /https?:|webcals?:|calendar\.google|caldav|private-0000|invented/i;

test("calendars: the range and the list, as they read; anything else is left out, a link above all", () => {
    assert.deepEqual(plain(settings.defaults().calendars), { range: "2 months", list: [], recurring: null }, "2 months for a new vault");
    const n = settings.normalize({ calendars: {
        range: " 3  Weeks ",
        list: [
            { id: "abc123", name: " Studio ", account: "Work", address: " mailto:Me@Example.com ", on: false, link: STUDIO_LINK, extra: 1 },
            { id: "abc123", name: "Twice" },
            { id: "Has-Caps", name: "Bad ID" },
            { id: "", name: "No ID" },
            { name: "No ID either" },
            "not a calendar",
            { id: "home99", name: "Home", address: "home@example.com, desk@example.org" },
        ],
    } }, billing);
    assert.deepEqual(plain(n.calendars), { range: "3 weeks", list: [
        { id: "abc123", name: "Studio", account: "Work", address: "me@example.com", on: false },
        { id: "home99", name: "Home", account: "", address: "", on: true },
    ], recurring: null });
    assert.doesNotMatch(JSON.stringify(n), NO_LINK, "no link from what came in");
    for (const range of ["5 weeks", 14, null, "", "2 Months!"]) {
        assert.equal(settings.normalize({ calendars: { range } }, billing).calendars.range, "2 months", String(range));
    }
    assert.deepEqual(plain(settings.rangeLabels()), ["1 week", "2 weeks", "3 weeks", "1 month", "2 months", "3 months", "6 months"]);
    assert.deepEqual(["1 week", "2 weeks", "3 weeks", "1 month", "2 months", "3 months", "6 months"].map((r) => settings.rangeDays(r)), [7, 14, 21, 31, 62, 92, 183]);
    assert.equal(settings.rangeDays("nonsense"), 62);
});

test("addressOf: your email address on a calendar, one, in lower case; anything else isn't one", () => {
    assert.deepEqual(plain(settings.addressOf("")), { address: "", bad: false });
    assert.deepEqual(plain(settings.addressOf(" Desk@Example.org ")), { address: "desk@example.org", bad: false });
    assert.deepEqual(plain(settings.addressOf("mailto:A@example.com")), { address: "a@example.com", bad: false });
    for (const v of ["a@example.com, b@example.com", "a@example.com b@example.com", "desk", "x@", "a@b@c"]) {
        assert.deepEqual(plain(settings.addressOf(v)), { address: "", bad: true }, v);
    }
    assert.deepEqual(plain(settings.addressOf(["a@example.com"])), { address: "", bad: false }, "not text: nothing");
});

test("addCalendar, editCalendar, removeCalendar: the link only in secret storage, never in the data file", async () => {
    const f = withPlugin({ stored: JUNIPER });
    await f.s.load();
    const studio = await f.s.addCalendar({ name: " Studio ", account: "Work", address: "studio-owner@example.com", link: ` ${STUDIO_LINK} ` });
    assert.match(studio.id, /^[a-z0-9]{10}$/, "a random ID secret storage takes");
    assert.deepEqual(plain(f.s.get().calendars.list), [{ id: studio.id, name: "Studio", account: "Work", address: "studio-owner@example.com", on: true }]);
    assert.equal(f.secrets.get(`plainday-calendar-vault001-${studio.id}`), STUDIO_LINK, "under plainday-calendar-, the vault's key and its ID, trimmed");
    assert.equal(f.s.link(studio.id), STUDIO_LINK);
    const home = await f.s.addCalendar({ name: "Home", account: "iCloud", link: HOME_LINK });
    assert.notEqual(home.id, studio.id);
    // Which calendar has a link: a webcal:// link is its https:// one
    assert.equal(f.s.calendarWithLink(HOME_LINK.replace("webcal://", "https://"))?.name, "Home");
    assert.equal(f.s.calendarWithLink(STUDIO_LINK, studio.id), null, "not the calendar being edited");
    assert.equal(f.s.calendarWithLink("https://example.org/other.ics"), null);

    await f.s.editCalendar(home.id, { name: "Home", account: "iCloud", address: "Home@Example.com" }, `${HOME_LINK}x`);
    assert.equal(f.s.calendar(home.id)?.address, "home@example.com");
    assert.equal(f.s.link(home.id), `${HOME_LINK}x`, "a new link replaces this device's");
    await f.s.editCalendar(home.id, { on: false });
    assert.equal(f.s.calendar(home.id)?.on, false);
    assert.equal(f.s.link(home.id), `${HOME_LINK}x`, "no new link keeps the old");
    // A long link reads back whole
    const long = `https://calendar.example.org/ical/${"a".repeat(200)}/basic.ics`;
    await f.s.editCalendar(studio.id, {}, long);
    assert.equal(f.s.link(studio.id), long);

    await f.s.removeCalendar(home.id);
    assert.deepEqual(plain(f.s.get().calendars.list.map((c) => c.name)), ["Studio"]);
    assert.equal(f.s.link(home.id), null, "its link blanked on this device");
    assert.equal(f.secrets.get(`plainday-calendar-vault001-${home.id}`), "", "secret storage can't delete, so it's blank");
    await f.s.removeCalendar("nosuch");

    assert.ok(f.saves.length >= 6);
    for (const saved of f.saves) assert.doesNotMatch(JSON.stringify(saved), NO_LINK, "no saved settings file holds a link");
});

test("a calendar that can't be saved isn't added, and leaves no link; an edit that can't be saved changes nothing", async () => {
    const f = withPlugin({ stored: JUNIPER });
    await f.s.load();
    const kept = await f.s.addCalendar({ name: "Studio", link: STUDIO_LINK });
    f.plugin.failSave = true;
    await assert.rejects(f.s.addCalendar({ name: "Home", link: HOME_LINK }), /disk full/);
    assert.deepEqual(plain(f.s.get().calendars.list.map((c) => c.name)), ["Studio"]);
    assert.deepEqual([...f.secrets.values()].filter(Boolean), [STUDIO_LINK], "the new link blanked again");
    await assert.rejects(f.s.editCalendar(kept.id, { name: "Renamed" }, HOME_LINK), /disk full/);
    assert.equal(f.s.calendar(kept.id)?.name, "Studio");
    assert.equal(f.s.link(kept.id), STUDIO_LINK, "the link only changes once the settings are saved");
    await assert.rejects(f.s.removeCalendar(kept.id), /disk full/);
    assert.equal(f.s.calendar(kept.id)?.name, "Studio");
    assert.equal(f.s.link(kept.id), STUDIO_LINK);
});

test("Copy carries each calendar's link beside the settings; Paste stores them, and blanks the links of calendars it drops", async () => {
    const mac = withPlugin({ stored: JUNIPER });
    await mac.s.load();
    const studio = await mac.s.addCalendar({ name: "Studio", account: "Work", address: "studio-owner@example.com", link: STUDIO_LINK });
    const home = await mac.s.addCalendar({ name: "Home", account: "Work", link: HOME_LINK });
    const text = mac.s.copyText();
    assert.ok(!text.includes("\n"));
    const raw = JSON.parse(text);
    assert.deepEqual(plain(raw.links), { [studio.id]: STUDIO_LINK, [home.id]: HOME_LINK });
    assert.doesNotMatch(JSON.stringify(raw.calendars), NO_LINK, "the links sit beside the calendars, not in them");

    // The phone: one calendar of its own the copy doesn't have, and none of the Mac's links
    const secrets = new Map([["plainday-calendar-vault001-oldcal", "https://example.org/old.ics"]]);
    const phone = withPlugin({ stored: { ...JUNIPER, calendars: { range: "1 week", list: [{ id: "oldcal", name: "Old" }] } }, secrets });
    await phone.s.load();
    const read = phone.s.readCopy(text, billing);
    assert.deepEqual(plain(Object.keys(read.links ?? {}).sort()), [studio.id, home.id].sort());
    await phone.s.replaceWith(read.settings, read.links);
    assert.deepEqual(plain(phone.s.get().calendars.list.map((c) => [c.id, c.name, c.account])), [[studio.id, "Studio", "Work"], [home.id, "Home", "Work"]], "calendars keep their IDs");
    assert.equal(phone.s.get().calendars.list[0].address, "studio-owner@example.com");
    assert.equal(phone.s.get().calendars.range, "2 months");
    assert.equal(phone.s.link(studio.id), STUDIO_LINK);
    assert.equal(phone.s.link(home.id), HOME_LINK);
    assert.equal(phone.s.link("oldcal"), null, "a calendar the paste drops loses its link here");
    for (const saved of phone.saves) assert.doesNotMatch(JSON.stringify(saved), NO_LINK);

    // A copy without a link for a calendar keeps this device's; links for calendars not in the copy are ignored
    const bare = JSON.parse(text);
    delete bare.links[home.id];
    bare.links.nosuch = "https://example.org/stray.ics";
    bare.links[studio.id] = 7;
    const r = phone.s.readCopy(JSON.stringify(bare), billing);
    assert.deepEqual(plain(r.links), {}, "not a string, or not a calendar in the copy");
    await phone.s.replaceWith(r.settings, r.links);
    assert.equal(phone.s.link(home.id), HOME_LINK);
    assert.equal(phone.s.link("nosuch"), null);
    // A copy from before OBS-282: no calendars, and the defaults
    const old = phone.s.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "J" } }), billing);
    assert.deepEqual(plain([old.settings?.calendars, old.links]), [{ range: "2 months", list: [], recurring: null }, {}]);
});

test("the demo's data file holds no calendar, and no link", () => {
    const text = fs.readFileSync(new URL("../../../.obsidian/plugins/plainday/data.json", import.meta.url), "utf8");
    assert.deepEqual(JSON.parse(text).calendars, { range: "2 months", list: [], recurring: null });
    assert.doesNotMatch(text, NO_LINK);
});

// ------------------------------------------------------------------ calendars: what the reviews found (OBS-282)

test("a link pasted into a calendar's name, account or address is never kept, from the panel, a paste or a file", async () => {
    const outlookish = "https://outlook.office365.com/owa/calendar/0000aaaa@example.com/1111bbbb/calendar.ics";
    assert.deepEqual(plain(settings.addressOf(outlookish)), { address: "", bad: true }, "no / or : in an address");
    const n = settings.normalize({ calendars: { list: [{ id: "abc", name: STUDIO_LINK, account: "webcal://x", address: outlookish }] } }, billing);
    assert.deepEqual(plain(n.calendars.list), [{ id: "abc", name: "", account: "", address: "", on: true }]);
    assert.equal(settings.linkFree("Team: planning"), "Team: planning", "a colon alone is fine");
    const f = withPlugin({ stored: JUNIPER });
    await f.s.load();
    const c = await f.s.addCalendar({ name: STUDIO_LINK, account: HOME_LINK, link: STUDIO_LINK });
    await f.s.editCalendar(c.id, { name: ` ${HOME_LINK}` });
    // Something put a link on a calendar in memory: the next save still writes none
    f.s.get().calendars.list[0].link = STUDIO_LINK;
    await f.s.set("calendars", { range: "1 week" });
    for (const saved of f.saves) assert.doesNotMatch(JSON.stringify(saved), NO_LINK);
    assert.deepEqual(Object.keys(f.saves.at(-1).calendars.list[0]).sort(), ["account", "address", "id", "name", "on"]);
});

test("Paste blanks every calendar link this device keeps but the copy's, a removed calendar's too; an older copy leaves the calendars alone; a failed save changes nothing", async () => {
    // A link left from a calendar another device removed, which Sync took out of this device's list
    const secrets = new Map([["plainday-calendar-vault001-gone01", "https://example.org/gone.ics"], ["other-plugin-key", "theirs"]]);
    const f = withPlugin({ stored: JUNIPER, secrets });
    await f.s.load();
    const kept = await f.s.addCalendar({ name: "Studio", link: STUDIO_LINK });
    const copy = f.s.readCopy(f.s.copyText(), billing);
    await f.s.replaceWith(copy.settings, copy.links, copy.withCalendars);
    assert.equal(f.s.link("gone01"), null, "blanked");
    assert.equal(f.s.link(kept.id), STUDIO_LINK);
    assert.equal(secrets.get("other-plugin-key"), "theirs", "another plugin's secret is left alone");

    // A copy from before calendars: this device's calendars, range and links stay
    await f.s.set("calendars", { range: "3 weeks" });
    const old = f.s.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "From the backup" } }), billing);
    assert.equal(old.withCalendars, false);
    await f.s.replaceWith(old.settings, old.links, old.withCalendars);
    assert.deepEqual(plain([f.s.get().invoices.name, f.s.get().calendars.range, f.s.get().calendars.list.map((c) => c.name)]), ["From the backup", "3 weeks", ["Studio"]]);
    assert.equal(f.s.link(kept.id), STUDIO_LINK);

    // A paste whose save fails: nothing changes, in memory or in secret storage
    f.plugin.failSave = true;
    const other = f.s.readCopy(JSON.stringify({ "plainday-settings": 1, invoices: { name: "Elsewhere" }, calendars: { list: [] } }), billing);
    await assert.rejects(f.s.replaceWith(other.settings, other.links, other.withCalendars), /disk full/);
    assert.deepEqual(plain([f.s.get().invoices.name, f.s.get().calendars.list.length]), ["From the backup", 1]);
    assert.equal(f.s.link(kept.id), STUDIO_LINK);
});

test("readCopy: only a link-shaped link for a calendar in the copy is taken", () => {
    const text = JSON.stringify({ "plainday-settings": 1, calendars: { list: [{ id: "abc", name: "A" }, { id: "def", name: "D" }, { id: "ghi", name: "G" }] },
        links: { abc: "javascript:alert(1)", def: " https://example.org/x.ics ", ghi: "not a link", zzz: "https://example.org/stray.ics" } });
    assert.deepEqual(plain(settings.readCopy(text, billing).links), { def: "https://example.org/x.ics" });
});

test("reload: a data file from a device on a release before calendars leaves this device's calendars as they are", async () => {
    const f = withPlugin({ stored: { ...JUNIPER, calendars: { range: "3 weeks", list: [{ id: "abc", name: "Studio" }] } } });
    await f.s.load();
    f.plugin.loadData = async () => JUNIPER_BEFORE;
    await f.s.reload();
    assert.deepEqual(plain([f.s.get().calendars.range, f.s.get().calendars.list.map((c) => c.name)]), ["3 weeks", ["Studio"]]);
    f.plugin.loadData = async () => ({ ...JUNIPER, calendars: { range: "1 week", list: [] } });
    await f.s.reload();
    assert.deepEqual(plain(f.s.get().calendars), { range: "1 week", list: [], recurring: null }, "one that has calendars is taken as it is");
});

// ------------------------------------------------------------------ calendars: the second review (OBS-282)

test("each vault names its links with a key of its own, so two vaults on one phone never touch each other's", async () => {
    // One secret storage for two vaults, as on a phone; each vault its own local storage
    const secrets = new Map();
    const a = withPlugin({ stored: JUNIPER, secrets });
    // b has no key yet: one is made, kept, and used from then on
    const b = withPlugin({ stored: JUNIPER, secrets, vaultKey: null });
    await a.s.load();
    await b.s.load();
    const kept = [];
    const original = b.s.vaultKey.bind(b.s);
    b.s.vaultKey = () => { const k = original(); kept.push(k); return k; };
    const own = await a.s.addCalendar({ name: "Studio", link: STUDIO_LINK });
    // The same copy pasted into both vaults: the same IDs
    const copy = a.s.readCopy(a.s.copyText(), billing);
    await b.s.replaceWith(copy.settings, copy.links, copy.withCalendars);
    assert.equal(b.s.link(own.id), STUDIO_LINK);
    assert.ok(kept.length && kept.every((k) => k === kept[0] && k !== "vault001"), "one key for the vault, not a's");
    // Remove in one, and a paste of nothing in the other: the other vault's link stays
    await b.s.removeCalendar(own.id);
    assert.equal(b.s.link(own.id), null);
    assert.equal(a.s.link(own.id), STUDIO_LINK, "vault a's link is its own");
    const empty = b.s.readCopy(JSON.stringify({ "plainday-settings": 1, calendars: { list: [] } }), billing);
    await b.s.replaceWith(empty.settings, empty.links, empty.withCalendars);
    assert.equal(a.s.link(own.id), STUDIO_LINK, "b's paste sweeps only b's links");
    assert.deepEqual(plain([...secrets.keys()].filter((k) => k.startsWith("plainday-calendar-vault001-"))), [`plainday-calendar-vault001-${own.id}`]);
});

test("a vault with no key makes one, keeps it, and names its links with it", () => {
    const local = new Map();
    const context = vm.createContext({
        crypto: globalThis.crypto,
        app: { loadLocalStorage: (k) => local.get(k) ?? null, saveLocalStorage: (k, v) => { local.set(k, v); } },
        plainday: {},
    });
    const s = new (load("settings.js", "Settings", context))();
    const key = s.vaultKey();
    assert.match(key, /^[a-z0-9]{8}$/);
    assert.equal(local.get("plainday-calendar-key"), key);
    assert.equal(s.vaultKey(), key);
    assert.equal(s.secretId("abc"), `plainday-calendar-${key}-abc`);
    assert.ok(s.secretId("a".repeat(32)).length <= 64, "within secret storage's 64 characters");
    local.set("plainday-calendar-key", "Not A Key!");
    assert.notEqual(s.vaultKey(), "Not A Key!", "one that isn't a key is replaced");
});

test("reload: a file with no calendars from an older device keeps this device's, written back, so they're there at the next start", async () => {
    const f = withPlugin({ stored: { ...JUNIPER, calendars: { range: "1 week", list: [{ id: "abc", name: "Studio" }] } } });
    await f.s.load();
    f.plugin.loadData = async () => ({ ...JUNIPER_BEFORE, invoices: { ...JUNIPER.invoices, lastNumber: 1007 } });
    await f.s.reload();
    assert.deepEqual(plain(f.saves.at(-1).calendars), { range: "1 week", list: [{ id: "abc", name: "Studio", account: "", address: "", on: true }], recurring: null });
    assert.equal(f.saves.at(-1).invoices.lastNumber, 1007, "the rest is the other device's");
    // The next start reads what was written back
    f.plugin.loadData = async () => f.saves.at(-1);
    await f.s.load();
    assert.deepEqual(plain([f.s.get().calendars.range, f.s.get().calendars.list.map((c) => c.name), f.notices]), ["1 week", ["Studio"], []]);
    // A device that never had calendars takes such a file as it is, and writes nothing
    const g = withPlugin({ stored: JUNIPER_BEFORE });
    await g.s.load();
    g.plugin.loadData = async () => JUNIPER_BEFORE;
    await g.s.reload();
    assert.deepEqual(g.saves, []);
});

test("a link without its scheme is a link too; a pasted http:// link is taken only from this device", () => {
    for (const t of ["calendar.google.com/calendar/ical/x/basic.ics", "p00-caldav.icloud.com/published/2/abc", "outlook.office365.com/owa/calendar/x"]) {
        assert.equal(settings.linkFree(t), "", t);
    }
    for (const t of ["Team A/B", "Home", "Q3: planning", "v2.1 release", "Team 2.0/Ops", "v1.2/beta"]) assert.equal(settings.linkFree(t), t, t);
    const links = { a: "http://example.org/x.ics", b: "http://127.0.0.1:8765/x.ics", c: "https://example.org/x.ics", d: "webcal://example.org/x",
        // A user name in front of the server: the server is example.org, not this device
        e: "http://127.0.0.1:80@example.org/private/basic.ics", f: "https://", g: "https://exa mple.org/x.ics" };
    const text = JSON.stringify({ "plainday-settings": 1, calendars: { list: Object.keys(links).map((id) => ({ id, name: id })) }, links });
    assert.deepEqual(Object.keys(settings.readCopy(text, billing).links ?? {}).sort(), ["b", "c", "d"]);
});

// ------------------------------------------------------------------ folders and templates (OBS-283)

test("folders: a new vault's are the folders the system always used, and TimeReport's copy for where Plainday isn't loaded is the same", () => {
    assert.deepEqual(plain(Settings.FOLDERS), { projects: "Projects", inbox: "Inbox", archive: "Archive" });
    const TimeReport = load("timeReport.js", "TimeReport");
    assert.deepEqual(plain(TimeReport.FOLDERS), plain(Settings.FOLDERS));
    assert.deepEqual(plain(new TimeReport().systemFolders()), plain(Settings.FOLDERS), "with no settings loaded, the defaults");
    assert.deepEqual(plain(settings.folders()), plain(Settings.FOLDERS));
});

test("normalize: each folder that reads, a note's path with .md, blank for what was there before; three that don't hold together are the defaults", () => {
    const n = settings.normalize({
        folders: { projects: " Work/ ", inbox: "Waiting", archive: "Old", week: "/Planner//Weeks/", month: "../x", year: 7, errorLog: "Logs/Problems" },
        templates: { week: "Templates/Plain week", month: "Templates/Month.md", year: "a|b" },
    }, billing);
    assert.deepEqual(plain(n.folders), { projects: "Work", inbox: "Waiting", archive: "Old", clients: [{ folder: "Clients", template: "" }], periodic: "", week: "[Planner/Weeks]/gggg[w]ww", month: "", year: "", errorLog: "Logs/Problems.md", patterns: true });
    assert.deepEqual(plain(n.templates), { ...TEMPLATES, week: "Templates/Plain week.md", month: "Templates/Month.md", year: "" });
    // One that doesn't read keeps its default; the others stay
    assert.deepEqual(plain(settings.normalize({ folders: { projects: "../x", inbox: "Waiting" } }, billing).folders).inbox, "Waiting");
    assert.equal(settings.normalize({ folders: { projects: "../x" } }, billing).folders.projects, "Projects");
    // Inside one another or the same twice: all three go back to the defaults
    for (const folders of [{ projects: "Work", inbox: "Work/Inbox" }, { inbox: "Projects" }, { archive: "Projects/Old" }, { inbox: "projects" }]) {
        assert.deepEqual(plain(Object.fromEntries(["projects", "inbox", "archive"].map((k) => [k, settings.normalize({ folders }, billing).folders[k]]))), plain(Settings.FOLDERS), JSON.stringify(folders));
    }
    // The invoice folder can't be in the archive, as it's set
    assert.equal(settings.normalize({ folders: { archive: "Old" }, invoices: { folder: "Old/Invoices" } }, billing).invoices.folder, "");
    assert.equal(settings.normalize({ folders: { archive: "Old" }, invoices: { folder: "Archive/Invoices" } }, billing).invoices.folder, "Archive/Invoices");
    // A folder named Config is like any other (OBS-295)
    assert.deepEqual(plain(settings.normalize({ folders: { projects: "Config/Projects", inbox: "Config/Inbox", archive: "config/old" } }, billing).folders),
        { ...FOLDERS, projects: "Config/Projects", inbox: "Config/Inbox", archive: "config/old" });
});

test("foldersProblem: the one you change, said plainly; the vault's top refused; none for three apart", () => {
    const f = (o) => ({ ...Settings.FOLDERS, ...o });
    assert.equal(settings.foldersProblem(f({}), billing), null);
    assert.equal(settings.foldersProblem(f({ projects: "Work", inbox: "Waiting", archive: "Old" }), billing), null);
    assert.deepEqual(plain(settings.foldersProblem(f({ inbox: "Projects/Freelance" }), billing, "inbox")), { key: "inbox", problem: "it's inside Projects" });
    assert.deepEqual(plain(settings.foldersProblem(f({ projects: "Work", inbox: "Work/Waiting" }), billing, "projects")), { key: "projects", problem: "Inbox (Work/Waiting) is inside it" });
    assert.deepEqual(plain(settings.foldersProblem(f({ archive: "Inbox" }), billing, "archive")), { key: "archive", problem: "it's the Inbox folder already" });
    assert.deepEqual(plain(settings.foldersProblem(f({ inbox: "" }), billing, "inbox")), { key: "inbox", problem: "a folder is needed: notes can't go at the top of the vault" });
    assert.equal(settings.foldersProblem(f({ archive: "config/old" }), billing, "archive"), null, "a folder named Config is like any other (OBS-295)");
    assert.match(settings.foldersProblem(f({ projects: "a/../b" }), billing, "projects").problem, /^it isn't a folder in the vault/);
    assert.equal(settings.foldersProblem(f({ projects: "Work", inbox: "Workshop" }), billing), null, "whole folder names");
});

test("notePathOf: a note's path, with .md added; blank is none; anything else isn't a note", () => {
    assert.deepEqual(plain(settings.notePathOf(" Logs//Problems ", billing)), { path: "Logs/Problems.md", error: null });
    assert.deepEqual(plain(settings.notePathOf("Plainday error log.MD", billing)), { path: "Plainday error log.md", error: null }, "the extension as Obsidian reads a note's");
    assert.deepEqual(plain(settings.notePathOf("", billing)), { path: "", error: null });
    assert.deepEqual(plain(settings.notePathOf(undefined, billing)), { path: "", error: null });
    assert.match(settings.notePathOf("../x", billing).error, /^isn't a note in the vault/);
});

test("errorLogPath: the setting's, else Plainday error log.md at the top, in every vault, whatever a Config folder holds (OBS-295)", async () => {
    for (const notes of [{ "Welcome.md": "" }, { "Config/Error Log.md": "" }, { "Config/Templates/Task.md": "" }, { "Plainday error log.md": "", "Config/Error Log.md": "" }]) {
        const f = withPlugin({ notes });
        assert.equal(f.s.errorLogPath(), "Plainday error log.md", Object.keys(notes).join(", "));
        assert.equal(f.s.defaultErrorLogPath(), "Plainday error log.md", "what blank means, for the panel");
    }
    const chosen = withPlugin({ stored: { folders: { errorLog: "Config/Error Log.md" } }, notes: { "Config/Error Log.md": "" } });
    await chosen.s.load();
    assert.equal(chosen.s.errorLogPath(), "Config/Error Log.md", "named in the setting, as the demo names it");
    assert.equal(chosen.s.defaultErrorLogPath(), "Plainday error log.md");
});

test("templateWarning: the properties a template sets that Plainday writes itself; list properties are combined, never warned about", () => {
    assert.equal(settings.templateWarning(["date", "tags"], ["date", "tags", "aliases"]), "Your template also sets `date`; Plainday writes its own.");
    assert.equal(settings.templateWarning(["Date", "week", "parent"], ["date", "week"]), "Your template also sets `Date` and `week`; Plainday writes its own.");
    assert.equal(settings.templateWarning(["a", "b", "c"], ["a", "b", "c"]), "Your template also sets `a`, `b` and `c`; Plainday writes its own.");
    assert.equal(settings.templateWarning(["tags", "aliases"], ["tags", "aliases"]), "");
    assert.equal(settings.templateWarning(["date"], []), "");
    assert.deepEqual(plain(Settings.WRITES), { week: ["aliases"], month: ["aliases"], year: [], task: ["tags", "parent", "due"], log: ["parent", "date", "time", "endTime", "who"], project: [], area: [], client: [] },
        "the alias PeriodicNotes writes (OBS-120), a list, so no row warns; a task note's tag, parent and due (OBS-121); a log's parent, day, times and who (OBS-122); a project's or area's template may set any of the rest (OBS-123)");
    assert.equal(settings.templateWarning(["aliases", "tags"], Settings.WRITES.week), "");
    // A Task template that sets `parent` or `due` is warned about; its `id`, `status` and tags aren't (OBS-121)
    assert.equal(settings.templateWarning(["id", "tags", "parent", "due", "status"], Settings.WRITES.task), "Your template also sets `parent` and `due`; Plainday writes its own.");
    assert.equal(settings.templateWarning(["id", "tags"], Settings.WRITES.task), "");
    // A Log template that sets `date` is warned about; its `id`, `series`, `topic` and aliases aren't (OBS-122)
    assert.equal(settings.templateWarning(["id", "aliases", "series", "topic", "date"], Settings.WRITES.log), "Your template also sets `date`; Plainday writes its own.");
    assert.equal(settings.templateWarning(["id", "series", "topic"], Settings.WRITES.log), "");
});

test("Paste and Sync: a copy or a data file from before folders leaves this device's folders and templates as they are", async () => {
    const mine = { ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "Waiting" }, templates: { ...TEMPLATES, week: "Templates/Plain week.md" } };
    const f = withPlugin({ stored: mine });
    await f.s.load();
    assert.equal(f.s.foldersSaved, true);
    const { folders, templates, ...older } = mine;
    const read = f.s.readCopy(JSON.stringify({ "plainday-settings": 1, ...older }), billing);
    assert.deepEqual(plain([read.settings.folders, read.settings.templates]), plain([mine.folders, mine.templates]));
    const newer = f.s.readCopy(JSON.stringify({ "plainday-settings": 1, ...older, folders: { projects: "Clients" } }), billing);
    assert.equal(newer.settings.folders.projects, "Clients", "a copy with folders brings them");
    assert.equal(newer.settings.folders.inbox, "Inbox");
    // Sync brings a file from a device on the release before: this device's are kept, and written back
    f.plugin.loadData = async () => JSON.parse(JSON.stringify(older));
    await f.s.reload();
    assert.deepEqual(plain(f.s.get().folders), plain(mine.folders));
    assert.deepEqual(plain(f.saves.at(-1).folders), plain(mine.folders), "written back, so they're there at the next start");
    // A file with folders is read as it is
    f.plugin.loadData = async () => JSON.parse(JSON.stringify({ ...older, folders: { projects: "Clients" } }));
    await f.s.reload();
    assert.equal(f.s.get().folders.projects, "Clients");
});

test("folders: the Inbox is Plainday's own, whatever Obsidian's Default location for new notes says", async () => {
    const f = withPlugin({ stored: JUNIPER });
    // Obsidian's own setting, which Plainday never reads
    let asked = 0;
    const getConfig = () => { asked++; return "Notes"; };
    Object.assign(f.plugin, { app: { vault: { getConfig } } });
    await f.s.load();
    assert.equal(f.s.folders().inbox, "Inbox");
    assert.equal(asked, 0);
    assert.doesNotMatch(fs.readFileSync(new URL("../../../plugin/src/shared/settings.js", import.meta.url), "utf8"), /newFileFolderPath|newFileLocation/);
});

test("normalize: a weekly, monthly or yearly folder in Projects, the Inbox or the archive, or holding one, is as before", () => {
    const n = (folders) => plain(settings.normalize({ folders }, billing).folders);
    assert.equal(n({ week: "Archive/Weeks" }).week, "");
    assert.equal(n({ month: "Config/Months" }).month, "[Config/Months]/YYYY-MM", "a folder named Config is like any other (OBS-295)");
    assert.equal(n({ year: "Projects" }).year, "");
    assert.equal(n({ week: "Planner", projects: "Planner/Projects" }).week, "", "one that holds Projects");
    assert.equal(n({ week: "Old/Weeks", archive: "Old" }).week, "", "the archive as it's set");
    assert.equal(n({ week: "Archive/Weeks", archive: "Old" }).week, "[Archive/Weeks]/gggg[w]ww", "Archive is only a folder once the archive is elsewhere");
    // The same for a pattern's fixed folder (OBS-349); its folders by date are no folder to meet
    assert.equal(n({ patterns: true, week: "[Projects/weeks]/gggg[w]ww" }).week, "");
    assert.equal(n({ patterns: true, week: "[Planner]/gggg/gggg[w]ww", projects: "Planner/Projects" }).week, "");
    assert.equal(n({ patterns: true, week: "[Journal]/gggg/gggg[w]ww" }).week, "[Journal]/gggg/gggg[w]ww");
    assert.deepEqual(plain(settings.overlap("Reference/Planner/weeks")), null);
    assert.deepEqual(plain(settings.overlap("Config/Weeks")), null);
    assert.deepEqual(plain(settings.overlap("Inbox/Weeks")), { name: "Inbox", folder: "Inbox", how: "in" });
});

test("a copy or a Sync file from before folders is read with this device's folders, so its invoice folder is checked against this device's archive", async () => {
    const mine = { ...JUNIPER, folders: { ...FOLDERS, archive: "Billing" } };
    const f = withPlugin({ stored: mine });
    await f.s.load();
    const { folders, templates, ...older } = { ...mine, invoices: { ...mine.invoices, folder: "Billing/2026" } };
    const read = f.s.readCopy(JSON.stringify({ "plainday-settings": 1, ...older }), billing);
    assert.equal(read.settings.folders.archive, "Billing");
    assert.equal(read.settings.invoices.folder, "", "inside this device's archive, so not kept, and Paste shows it");
    f.plugin.loadData = async () => JSON.parse(JSON.stringify(older));
    await f.s.reload();
    assert.equal(f.s.get().folders.archive, "Billing");
    assert.equal(f.s.get().invoices.folder, "");
});

test("Projects, the Inbox and the archive that don't hold together: at the start the defaults, with a notice; from Sync, this device's, with a notice", async () => {
    const f = withPlugin({ stored: { ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "Work/Waiting" } } });
    await f.s.load();
    assert.deepEqual(plain(f.s.folders()), plain(Settings.FOLDERS));
    assert.equal(f.notices.length, 1);
    assert.match(f.notices[0], /don't hold together .* so it's using Projects `Projects`, Inbox `Inbox` and Archive `Archive`\. Set them in Settings → Plainday → Folders\.$/);
    // One that doesn't read keeps the others: the notice names the folders in use
    const h = withPlugin({ stored: { ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "a:b", archive: "Old" } } });
    await h.s.load();
    assert.match(h.notices[0], /using Projects `Work`, Inbox `Inbox` and Archive `Old`\./);
    const g = withPlugin({ stored: { ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "Waiting", archive: "Old" } } });
    await g.s.load();
    assert.deepEqual(g.notices, [], "three that hold together say nothing");
    g.plugin.loadData = async () => ({ ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "Work/Waiting", archive: "Old" } });
    await g.s.reload();
    assert.deepEqual(plain(g.s.folders()), { projects: "Work", inbox: "Waiting", archive: "Old" }, "this device's, not the defaults");
    assert.equal(g.notices.length, 1);
    assert.match(g.notices[0], /changed by Sync, .* so it keeps the ones it had/);
    assert.deepEqual(plain(g.saves.at(-1).folders).projects, "Work", "and saved, so the next start doesn't read the file that didn't hold together");
    // The other folders are checked against the ones kept: a weekly folder in Work is as before
    g.plugin.loadData = async () => ({ ...JUNIPER, folders: { projects: "Work", inbox: "Work/Waiting", archive: "Old", week: "Work/weeks" } });
    await g.s.reload();
    assert.equal(g.s.get().folders.week, "");
    // Folders that read, from Sync, are taken
    g.plugin.loadData = async () => ({ ...JUNIPER, folders: { ...FOLDERS, projects: "Clients", inbox: "Waiting", archive: "Old", clients: ["Customers"] } });
    await g.s.reload();
    assert.equal(g.s.folders().projects, "Clients");
    assert.equal(g.notices.length, 2);
    // A pasted copy whose three don't hold together keeps this device's
    const pasted = g.s.readCopy(JSON.stringify({ "plainday-settings": 1, ...JUNIPER, folders: { projects: "Work", inbox: "Work/In", archive: "Old" } }), billing);
    assert.deepEqual(plain(Object.fromEntries(["projects", "inbox", "archive"].map((k) => [k, pasted.settings.folders[k]]))), { projects: "Clients", inbox: "Waiting", archive: "Old" });
});

test("reload: the saved flags move only once the write lands, so a failed save can't let the defaults replace this device's folders (OBS-283)", async () => {
    const mine = { ...JUNIPER, folders: { ...FOLDERS, projects: "Work", inbox: "Waiting", archive: "Old" } };
    const f = withPlugin({ stored: mine });
    await f.s.load();
    assert.equal(f.s.foldersSaved, true);
    const { folders, templates, ...older } = mine;
    // Sync brings a file from the release before, and the write that keeps this device's folders fails
    f.plugin.loadData = async () => JSON.parse(JSON.stringify(older));
    f.plugin.failSave = true;
    await f.s.reload().catch(() => {});
    assert.deepEqual(plain(f.s.folders()), { projects: "Work", inbox: "Waiting", archive: "Old" }, "kept in memory");
    assert.equal(f.s.foldersSaved, true, "still saved, so the next reload keeps them again");
    f.plugin.failSave = false;
    await f.s.reload();
    assert.deepEqual(plain(f.s.folders()), { projects: "Work", inbox: "Waiting", archive: "Old" }, "and the next one keeps them, not the defaults");
    assert.deepEqual(plain(f.saves.at(-1).folders).projects, "Work");
});

// ------------------------------------------------------------- the periodic notes' source (OBS-283)

// A vault whose Notebook Navigator makes the periodic notes itself, with its own patterns and templates
const NAVIGATOR = {
    calendarIntegrationMode: "notebook-navigator",
    vaultProfiles: [{ periodicNotesFolder: "Planner" }],
    calendarCustomFilePattern: "[days]/YYYY-MM-DD",
    calendarCustomWeekPattern: "[weeks]/gggg[w]ww",
    calendarCustomMonthPattern: "[months]/YYYY-MM",
    calendarCustomYearPattern: "[years]/YYYY",
    calendarCustomFileTemplate: "T/Day.md",
    calendarCustomWeekTemplate: "T/Week.md",
};

test("periodicSource: the setting, and only the setting; Navigator installed with its calendar on moves nothing (OBS-336)", async () => {
    assert.equal(withPlugin({}).s.periodicSource(), "", "nothing chosen in a new vault");
    assert.equal(withPlugin({ plugins: { "notebook-navigator": { settings: NAVIGATOR } } }).s.periodicSource(), "",
        "not even with Navigator's calendar making the notes: installing it moves nothing");
    // The setting wins over what's installed, both ways
    const chosen = withPlugin({ stored: { folders: { periodic: "daily-notes" } }, plugins: { "notebook-navigator": { settings: NAVIGATOR } } });
    await chosen.s.load();
    assert.equal(chosen.s.periodicSource(), "daily-notes");
    const other = withPlugin({ stored: { folders: { periodic: "notebook-navigator" } } });
    await other.s.load();
    assert.equal(other.s.periodicSource(), "notebook-navigator");
    // Loading a vault with nothing chosen chooses nothing, and saves nothing
    const before = withPlugin({ stored: { folders: { projects: "Projects" } }, plugins: { "notebook-navigator": { settings: NAVIGATOR } } });
    await before.s.load();
    assert.equal(before.s.periodicSource(), "");
    assert.deepEqual(before.saves, []);
    // Anything else isn't a source
    assert.equal(settings.normalize({ folders: { periodic: "periodic-notes" } }, billing).folders.periodic, "");
});

// A vault's Settings, loaded with `periodic` as the source. Whether names give the whole date needs the
// real moment, which plain Node hasn't: here `partial` says which kinds' names don't (OBS-339), and
// plugin/test/periodicNames.test.mjs runs the real check.
const periodicVault = async (periodic, { partial = [], ...opts } = {}) => {
    const f = withPlugin({ stored: { folders: { periodic } }, ...opts });
    await f.s.load();
    f.s.periodicWarning = (unit) => (partial.includes(unit) ? "Plainday reads a note's date from its name alone" : "");
    return f;
};

test("periodicProblem and periodicNotice: nothing chosen, or the chosen one off, says so with where to fix it; a working one says nothing (OBS-336)", async () => {
    const at = async (periodic, opts = {}) => {
        const f = await periodicVault(periodic, opts);
        return { line: f.s.periodicProblem(), notice: f.s.periodicNotice() };
    };
    const where = "Settings → Plainday → Folders → Periodic notes";
    assert.deepEqual(await at(""), {
        line: "Choose who keeps your periodic notes. Until then, Plainday finds none.",
        notice: `Choose who keeps your periodic notes in ${where}. Until then, Plainday finds none.`,
    });
    assert.deepEqual(await at("daily-notes"), { line: "", notice: "" }, "the Daily notes plugin on");
    assert.deepEqual(await at("daily-notes", { dailyNotes: false }), {
        line: "The Daily notes plugin is off. Turn it on in Settings → Core plugins.",
        notice: `Plainday's periodic notes come from the Daily notes plugin, which is off. Turn it on in Settings → Core plugins, or choose another in ${where}.`,
    });
    assert.deepEqual(await at("daily-notes", { dailyNotes: false, plugins: { "notebook-navigator": { settings: NAVIGATOR } } }).then((r) => r.line),
        "The Daily notes plugin is off. Turn it on in Settings → Core plugins.", "Navigator on doesn't stand in for it");
    assert.deepEqual(await at("notebook-navigator", { plugins: { "notebook-navigator": { settings: NAVIGATOR } } }), { line: "", notice: "" }, "Navigator's calendar making them");
    assert.deepEqual(await at("notebook-navigator", { plugins: { "notebook-navigator": { settings: NAVIGATOR } }, dailyNotes: false }), { line: "", notice: "" }, "whatever the Daily notes plugin is");
    const navigatorLine = "Notebook Navigator isn't on, or its calendar doesn't make your periodic notes.";
    assert.deepEqual(await at("notebook-navigator"), {
        line: navigatorLine,
        notice: `Plainday's periodic notes come from Notebook Navigator, which isn't on. Turn it on, or choose another in ${where}.`,
    });
    assert.deepEqual(await at("notebook-navigator", { plugins: { "notebook-navigator": { settings: { ...NAVIGATOR, calendarIntegrationMode: "daily-notes" } } } }), {
        line: navigatorLine,
        notice: `Plainday's periodic notes come from Notebook Navigator, but its calendar is set to the Daily notes plugin. Set it to Notebook Navigator, or choose another in ${where}.`,
    });
});

test("periodicProblem and periodicNotice: a kind of note Navigator has no pattern for, or whose names leave out part of the date, stops the date commands, naming every kind (OBS-339)", async () => {
    const at = async (periodic, patterns = {}, opts = {}) => {
        const f = await periodicVault(periodic, { plugins: { "notebook-navigator": { settings: { ...NAVIGATOR, ...patterns } } }, ...opts });
        return { line: f.s.periodicProblem(), notice: f.s.periodicNotice(), gaps: plain(f.s.periodicGaps()) };
    };
    const navigatorFix = "Set the patterns in Settings → Notebook Navigator → Calendar.";
    // A blank weekly pattern: Navigator keeps no weekly notes
    const week = await at("notebook-navigator", { calendarCustomWeekPattern: "" });
    assert.deepEqual(week, {
        line: "Notebook Navigator has no pattern for weekly notes.",
        notice: `Notebook Navigator has no pattern for weekly notes. ${navigatorFix}`,
        gaps: { missing: ["week"], partial: [] },
    });
    // All three blank, and spaces count as blank
    assert.equal((await at("notebook-navigator", { calendarCustomWeekPattern: "  ", calendarCustomMonthPattern: "", calendarCustomYearPattern: undefined })).line,
        "Notebook Navigator has no pattern for weekly, monthly and yearly notes.");
    // A name without its year, Navigator's default week (`W49`), and one with its year but not its month
    assert.deepEqual(await at("notebook-navigator", { calendarCustomWeekPattern: "gggg/[W]ww" }, { partial: ["week"] }), {
        line: "Weekly notes are named without their year, which Plainday needs.",
        notice: `Weekly notes are named without their year, which Plainday needs. ${navigatorFix}`,
        gaps: { missing: [], partial: ["week"] },
    });
    assert.equal((await at("notebook-navigator", { calendarCustomMonthPattern: "[months]/YYYY" }, { partial: ["month"] })).line,
        "Monthly notes are named without their whole date, which Plainday needs.");
    // Both at once, each kind named once: a blank pattern isn't also checked for its names
    assert.equal((await at("notebook-navigator", { calendarCustomYearPattern: "", calendarCustomFilePattern: "[days]/MM-DD", calendarCustomWeekPattern: "[W]ww" }, { partial: ["day", "week", "year"] })).line,
        "Notebook Navigator has no pattern for yearly notes. Daily and weekly notes are named without their year, which Plainday needs.");
    // A blank top folder is the top of the vault, which works; so does a quarterly pattern left blank
    assert.deepEqual(await at("notebook-navigator", { vaultProfiles: [{ periodicNotesFolder: "" }], calendarCustomQuarterPattern: "" }),
        { line: "", notice: "", gaps: { missing: [], partial: [] } });
    // The Daily notes plugin with Plainday: a blank field is Plainday's own pattern, which works; only names
    // that leave out part of the date stop the commands, and the fix is on Plainday's own page
    assert.deepEqual(await at("daily-notes"), { line: "", notice: "", gaps: { missing: [], partial: [] } }, "Navigator's blank patterns don't count here");
    assert.deepEqual(await at("daily-notes", {}, { partial: ["week"], stored: { folders: { periodic: "daily-notes", week: "[weeks]/[W]ww" } } }), {
        line: "Weekly notes are named without their year, which Plainday needs.",
        notice: "Weekly notes are named without their year, which Plainday needs. See Settings → Plainday → Folders → Periodic notes.",
        gaps: { missing: [], partial: ["week"] },
    });
    // The source off comes first: there are no patterns to read
    assert.equal((await at("notebook-navigator", { calendarIntegrationMode: "daily-notes", calendarCustomWeekPattern: "" })).line,
        "Notebook Navigator isn't on, or its calendar doesn't make your periodic notes.");
    // Read each time: a pattern put back clears it with no reload
    const nn = { ...NAVIGATOR, calendarCustomWeekPattern: "" };
    const f = await periodicVault("notebook-navigator", { plugins: { "notebook-navigator": { settings: nn } } });
    assert.notEqual(f.s.periodicNotice(), "");
    nn.calendarCustomWeekPattern = "[weeks]/gggg[w]ww";
    assert.equal(f.s.periodicNotice(), "");
});

test("navigatorNote: the folder, name and template Notebook Navigator's pattern says, with its [literals] unwrapped", async () => {
    const f = withPlugin({ plugins: { "notebook-navigator": { settings: NAVIGATOR } } });
    assert.deepEqual(plain(f.s.navigatorNote("day")), { folder: "Planner/days", dateFolders: "", format: "YYYY-MM-DD", template: "T/Day.md" });
    assert.deepEqual(plain(f.s.navigatorNote("week")), { folder: "Planner/weeks", dateFolders: "", format: "gggg[w]ww", template: "T/Week.md" });
    assert.deepEqual(plain(f.s.navigatorNote("month")), { folder: "Planner/months", dateFolders: "", format: "YYYY-MM", template: "" });
    // A pattern with no folder of its own sits at its base; no pattern means nothing to read
    const flat = withPlugin({ plugins: { "notebook-navigator": { settings: { ...NAVIGATOR, calendarCustomYearPattern: "YYYY" } } } });
    assert.deepEqual(plain(flat.s.navigatorNote("year")), { folder: "Planner", dateFolders: "", format: "YYYY", template: "" });
    const none = withPlugin({ plugins: { "notebook-navigator": { settings: { ...NAVIGATOR, calendarCustomWeekPattern: "" } } } });
    assert.equal(none.s.navigatorNote("week"), null);
    // A pattern whose folder part holds dates is read as one path (OBS-310): the leading [literal] folders
    // join the fixed folder, the rest are folders by date, and the name is what's after the last `/`
    const read = (pattern, profile = NAVIGATOR.vaultProfiles) => plain(withPlugin({ plugins: { "notebook-navigator": { settings: { ...NAVIGATOR, vaultProfiles: profile, calendarCustomFilePattern: pattern } } } }).s.navigatorNote("day"));
    assert.deepEqual(read("YYYY/MM/YYYY-MM-DD"), { folder: "Planner", dateFolders: "YYYY/MM", format: "YYYY-MM-DD", template: "T/Day.md" });
    assert.deepEqual(read("[days]/YYYY/YYYY-MM-DD"), { folder: "Planner/days", dateFolders: "YYYY", format: "YYYY-MM-DD", template: "T/Day.md" });
    assert.deepEqual(read("YYYY/[days]/YYYY-MM-DD"), { folder: "Planner", dateFolders: "YYYY/[days]", format: "YYYY-MM-DD", template: "T/Day.md" }, "a [literal] after a date is a folder by date");
    assert.deepEqual(read("[periodic/days]/YYYY-MM-DD"), { folder: "Planner/periodic/days", dateFolders: "", format: "YYYY-MM-DD", template: "T/Day.md" }, "a / in [brackets] is text");
    // No periodic notes folder of its own is the top of the vault, so Navigator's defaults work as they come
    assert.deepEqual(read("YYYY/YYYYMMDD", [{}]), { folder: "", dateFolders: "YYYY", format: "YYYYMMDD", template: "T/Day.md" });
    assert.deepEqual(read("[days]/YYYY-MM-DD", [{ periodicNotesFolder: "/" }]), { folder: "days", dateFolders: "", format: "YYYY-MM-DD", template: "T/Day.md" });
    assert.equal(withPlugin({}).s.navigatorCalendar(), null, "no Navigator installed");
});

test("templates: blank means the template's own name in Templates, in every vault, never a folder of this repository's (OBS-283, OBS-316)", () => {
    const d = settings.defaults().templates;
    assert.deepEqual(plain([d.task, d.log, d.project, d.area, settings.defaults().folders.clients[0].template]), ["", "", "", "", ""], "blank as it comes, a client folder's too");
    assert.deepEqual(plain(Settings.TEMPLATE_NAMES), { task: "Task", log: "Log", project: "Project", area: "Area", client: "Client", week: "Weekly Note", month: "Monthly Note", year: "Yearly Note" });
    // The same with Templater's own template folder set, and without Templater (OBS-316)
    for (const vault of [withPlugin({ templater: "Config/Templates" }), withPlugin({})]) {
        assert.deepEqual(Object.keys(Settings.TEMPLATE_NAMES).map((kind) => vault.s.defaultTemplatePath(kind)),
            ["Templates/Task.md", "Templates/Log.md", "Templates/Project.md", "Templates/Area.md", "Templates/Client.md", "Templates/Weekly Note.md", "Templates/Monthly Note.md", "Templates/Yearly Note.md"]);
    }
    // Nothing writes this repository's own folder in as a default
    assert.doesNotMatch(fs.readFileSync(new URL("../../../plugin/src/shared/settings.js", import.meta.url), "utf8"), /Config\/Templates/);
    const n = settings.normalize({ templates: { task: "Templates/My task", log: "a|b" } }, billing);
    assert.equal(n.templates.task, "Templates/My task.md");
    assert.equal(n.templates.log, "", "a path that doesn't read is blank, so the default holds");
    const pa = settings.normalize({ templates: { project: "Templates/My project", area: 5 } }, billing);
    assert.deepEqual([pa.templates.project, pa.templates.area], ["Templates/My project.md", ""], "the Project and Area rows read the same way (OBS-123)");
});

test("client folders (OBS-368): Clients as it comes; each that reads kept in order; one that meets Projects, the Inbox, the archive or another client folder left out, never resetting the three", () => {
    const read = (list, folders = {}) => plain(settings.normalize({ folders: { ...folders, clients: list } }, billing).folders.clients);
    const clients = (list, folders = {}) => read(list, folders).map((c) => c.folder);
    assert.deepEqual(plain(settings.defaults().folders.clients), [{ folder: "Clients", template: "" }]);
    assert.deepEqual(plain(settings.normalize({}, billing).folders.clients), [{ folder: "Clients", template: "" }], "a file from before them");
    // Each with its own template, read as the Note templates are; a folder's path alone has none
    assert.deepEqual(read([{ folder: "Reference/People", template: "Templates/Person client" }, { folder: "Reference/Entities", template: "a|b" }, "Contacts"]),
        [{ folder: "Reference/People", template: "Templates/Person client.md" }, { folder: "Reference/Entities", template: "" }, { folder: "Contacts", template: "" }]);
    assert.deepEqual(clients([{ template: "Templates/Client.md" }, { folder: "Reference/People" }]), ["Reference/People"], "an entry with no folder is left out");
    assert.deepEqual(clients(["Reference/Entities", " Reference/People/ "]), ["Reference/Entities", "Reference/People"]);
    assert.deepEqual(clients([]), ["Clients"], "an empty list is Clients again");
    // Left out: one that meets the three, or one already listed, inside or holding it; the rest stay
    assert.deepEqual(clients(["Projects/Clients", "Reference/Entities", "Archive", "Reference", "reference/entities/Firms", "a:b", 5]), ["Reference/Entities"]);
    const n = settings.normalize({ folders: { projects: "Work", clients: ["Work/Clients", "Contacts"] } }, billing);
    assert.deepEqual([n.folders.projects, plain(n.folders.clients).map((c) => c.folder)], ["Work", ["Contacts"]], "a client folder never resets the three");
    // None left: Clients, unless it clashes too
    assert.deepEqual(clients(["Projects"]), ["Clients"]);
    assert.deepEqual(clients(["Clients/Old"], { projects: "Clients" }), []);
    // clientProblem says why, from the client folder's side; meetsClients from another folder's
    const three = { ...Settings.FOLDERS };
    assert.equal(settings.clientProblem("Projects", three, []), "it's the Projects folder");
    assert.equal(settings.clientProblem("Projects/Clients", three, []), "it's inside Projects");
    assert.equal(settings.clientProblem("Reference", { ...three, archive: "Reference/Old" }, []), "Archive (Reference/Old) is inside it");
    assert.equal(settings.clientProblem("Reference/Entities/Firms", three, ["Reference/Entities"]), "it's inside the client folder Reference/Entities");
    assert.equal(settings.clientProblem("Reference/People", three, ["Reference/Entities"]), "");
    assert.equal(settings.meetsClients("Reference", ["Reference/Entities"]), "the client folder Reference/Entities is inside it");
    assert.equal(settings.meetsClients("reference/entities", ["Reference/Entities"]), "it's the client folder Reference/Entities");
});

test("client folders: loading says which it left out, and why; a rename takes each with it; a copy carries them", async () => {
    const f = withPlugin({ stored: { ...JUNIPER, folders: { ...FOLDERS, clients: ["Projects", "Reference/Entities"] } } });
    await f.s.load();
    assert.deepEqual(plain(f.s.clientFolders()), ["Reference/Entities"]);
    assert.deepEqual(f.notices, ["Plainday left out a client folder its settings file names: `Projects` (it's the Projects folder). Check them in Settings → Plainday → Folders."]);
    // Which client folder a note is in, subfolders included, in any case
    assert.equal(f.s.clientFolderOf("Reference/Entities/Firms/Juniper Press.md"), "Reference/Entities");
    assert.equal(f.s.clientFolderOf("reference/entities/Juniper Press.md"), "Reference/Entities");
    assert.equal(f.s.clientFolderOf("Reference/Entities.md"), null);
    // A folder renamed in Obsidian, or one holding it, keeps its template
    f.s.get().folders.clients = [{ folder: "Reference/Entities", template: "Templates/Firm.md" }, { folder: "Reference/People", template: "" }];
    assert.deepEqual(plain(await f.s.followRename("Reference/Organizations", "Reference/Entities")), ["clients"]);
    assert.deepEqual(plain(f.s.clientFolders()), ["Reference/Organizations", "Reference/People"]);
    // Each client folder's template, else the Clients template's own name in Templates
    assert.deepEqual([f.s.clientTemplate("Reference/Organizations"), f.s.clientTemplate("Reference/People"), f.s.clientTemplate("Elsewhere")], ["Templates/Firm.md", "Templates/Client.md", "Templates/Client.md"]);
    await f.s.followRename("Contacts", "Reference");
    assert.deepEqual(plain(f.s.clientFolders()), ["Contacts/Organizations", "Contacts/People"]);
    assert.deepEqual(plain(await f.s.followRename("Elsewhere", "Unrelated")), []);
    // Copy and paste carry them, with their templates
    const back = f.s.readCopy(f.s.copyText(), billing);
    assert.deepEqual(plain(back.settings.folders.clients), [{ folder: "Contacts/Organizations", template: "Templates/Firm.md" }, { folder: "Contacts/People", template: "" }]);
});

test("recurring events' projects (OBS-275): each title once with its ⭕ and 🗃️ links; null until read; anything else left out", () => {
    assert.equal(settings.normalize({}, billing).calendars.recurring, null, "never read: null");
    assert.deepEqual(plain(settings.normalize({ calendars: { recurring: [] } }, billing).calendars.recurring), [], "read, with none");
    const n = settings.normalize({ calendars: { recurring: [
        { title: " Kestrel  standup ", links: ["[[Kestrel Outfitters 2026|⭕]]", "not a link", STUDIO_LINK, 7] },
        { title: "Kestrel standup", links: ["[[Household|🗃️]]", "[[Kestrel Outfitters 2026|⭕]]"] },
        { title: "No links", links: [] },
        { title: "", links: ["[[A|⭕]]"] },
        { title: "Link text", links: ["[[https://example.com/feed.ics|⭕]]"] },
        "not a series",
    ] } }, billing);
    assert.deepEqual(plain(n.calendars.recurring), [{ title: "Kestrel standup", links: ["[[Kestrel Outfitters 2026|⭕]]", "[[Household|🗃️]]"] }]);
    assert.doesNotMatch(JSON.stringify(n), NO_LINK);
});

test("reload and paste: a file or copy from before recurring events keeps this device's (OBS-275)", async () => {
    const mine = [{ title: "Kestrel standup", links: ["[[Kestrel Outfitters 2026|⭕]]"] }];
    const f = withPlugin({ stored: { ...JUNIPER, calendars: { range: "1 week", list: [], recurring: mine } } });
    await f.s.load();
    f.plugin.loadData = async () => ({ ...JUNIPER, calendars: { range: "3 weeks", list: [] } });
    await f.s.reload();
    assert.deepEqual(plain(f.s.get().calendars), { range: "3 weeks", list: [], recurring: mine });
    assert.deepEqual(plain(f.saves.at(-1).calendars.recurring), mine, "written back, so it's there at the next start");
    await f.s.replaceWith(f.s.normalize({ ...JUNIPER, calendars: { range: "2 weeks", list: [] } }, billing), {}, true);
    assert.deepEqual(plain(f.s.get().calendars.recurring), mine, "a copy from before keeps them too");
});

test("syncHere (OBS-275): off until turned on, on for the device a first calendar is added on, kept on this device only", async () => {
    const f = withPlugin({ stored: JUNIPER });
    await f.s.load();
    assert.equal(f.s.syncHere(), false);
    await f.s.addCalendar({ name: "Studio", link: STUDIO_LINK });
    assert.equal(f.s.syncHere(), true, "the device the first calendar is added on syncs");
    f.s.setSyncHere(false);
    await f.s.addCalendar({ name: "Home", link: HOME_LINK });
    assert.equal(f.s.syncHere(), false, "a second calendar doesn't turn it back on");
    f.s.setSyncHere(true);
    assert.doesNotMatch(f.s.copyText(), /sync-here|syncHere/, "a copy never carries it");
    assert.ok(!JSON.stringify(f.saves).includes("syncHere"), "nor the settings file");
});

// ------------------------------------------------------------------ periodic note patterns (OBS-349)

test("patternOf: folders and name in one, read as Notebook Navigator reads its own", () => {
    const read = (v) => plain(settings.patternOf(v));
    assert.deepEqual(read("[Reference/Planner/weeks]/gggg[w]ww"), { pattern: "[Reference/Planner/weeks]/gggg[w]ww", folder: "Reference/Planner/weeks", dateFolders: "", format: "gggg[w]ww", error: null });
    assert.deepEqual(read(" /[Journal]//gggg/gggg[w]ww/ "), { pattern: "[Journal]/gggg/gggg[w]ww", folder: "Journal", dateFolders: "gggg", format: "gggg[w]ww", error: null }, "outer and doubled slashes go");
    assert.deepEqual(read("[Journal]/YYYY/[W]ww"), { pattern: "[Journal]/YYYY/[W]ww", folder: "Journal", dateFolders: "YYYY", format: "[W]ww", error: null });
    assert.deepEqual(read("YYYY-MM"), { pattern: "YYYY-MM", folder: "", dateFolders: "", format: "YYYY-MM", error: null }, "a name alone is the top of the vault");
    // Folder names without brackets are date codes, as in Navigator: nothing is fixed
    assert.deepEqual(read("Reference/Planner/weeks/gggg[w]ww"), { pattern: "Reference/Planner/weeks/gggg[w]ww", folder: "", dateFolders: "Reference/Planner/weeks", format: "gggg[w]ww", error: null });
    for (const blank of ["", "  ", "/", null, undefined]) assert.deepEqual(read(blank), { pattern: "", folder: "", dateFolders: "", format: "", error: null });
    assert.match(read("[Journal/#weeks]/gggg[w]ww").error, /^holds a character Plainday can't link to, # or \^/);
    assert.match(read("[Journal]/gggg[w").error, /^has a bracket that doesn't close/);
    assert.match(read("[Journal]]/gggg").error, /^has a bracket that doesn't close/);
    assert.match(read("[[Journal]]/gggg").error, /^has a bracket that doesn't close/);
    for (const bad of ["[Journal]/gg:gg", "[.hidden]/YYYY", "[Journal ]/YYYY", "[Journal]/ YYYY", "[/Journal]/YYYY", "[Journal]/gg[x/y]ww", "[Projects/]YYYY/gggg[w]ww", "[Journal]/[]", "[]", 7, "a\nb"]) assert.match(read(bad).error, /^isn't a folder and a name Plainday can use/, String(bad));
});

test("normalize: a folder saved before patterns becomes the pattern for the same place and names, once", () => {
    const n = (folders) => plain(settings.normalize({ folders }, billing).folders);
    const old = n({ week: "Reference/Planner/weeks", month: "Journal/Months/", year: "" });
    assert.deepEqual([old.week, old.month, old.year, old.patterns], ["[Reference/Planner/weeks]/gggg[w]ww", "[Journal/Months]/YYYY-MM", "", true], "blank stays blank");
    // Read again, as a save and the next load do, it stays as it is
    assert.deepEqual(n(old), old);
    // A pattern without brackets isn't taken for an old folder
    assert.equal(n({ patterns: true, month: "YYYY/YYYY-MM" }).month, "YYYY/YYYY-MM");
    assert.equal(n({ patterns: true, week: "[Journal]/gggg[w" }).week, "", "one that doesn't read is as before");
    assert.equal(Settings.patternFor("year", ""), "YYYY");
});

test("periodicFormat and ownNote: Plainday's own pattern, with Plainday + Daily Notes plugin", () => {
    const s = new Settings();
    s.data = s.normalize({ folders: { patterns: true, periodic: "daily-notes", week: "[Journal]/YYYY/[W]ww", month: "[Journal]/YYYY/YYYY-MM" } }, billing);
    assert.deepEqual(plain(s.periodicFormat("week")), { format: "[Journal]/YYYY/[W]ww", navigator: false });
    assert.equal(s.periodicFormat("year"), null, "a blank field is Plainday's own name, which works");
    assert.deepEqual(plain(s.ownNote("month")), { folder: "Journal", dateFolders: "YYYY", format: "YYYY-MM" });
    assert.equal(s.ownNote("year"), null);
});
