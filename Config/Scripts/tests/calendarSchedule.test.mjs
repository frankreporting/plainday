// The calendar sync's schedule (OBS-276), on a clock the tests move: when it syncs, how it waits for you,
// and that nothing it starts is left once it's switched off or Plainday unloads. Then the sync log's window.
//
// Run from the vault root: node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadClass } from "../../../plugin/classShape.mjs";

// moment, for the calls the log's window makes, in local time
function moment(input) {
    const d = !input ? new Date() : /^\d{4}-\d\d-\d\d$/.test(input) ? new Date(`${input}T00:00:00`) : new Date(input);
    const two = (n) => String(n).padStart(2, "0");
    const formats = {
        "YYYY-MM-DD": () => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
        "M/D": () => `${d.getMonth() + 1}/${d.getDate()}`,
        "h:mma": () => `${d.getHours() % 12 || 12}:${two(d.getMinutes())}${d.getHours() < 12 ? "am" : "pm"}`,
    };
    return { format: (f) => formats[f](), subtract: (n) => { d.setDate(d.getDate() - n); return moment(d.toISOString()); } };
}
// The time hour:minute on the day `ago` days before today
const at = (ago, hour, minute) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(hour, minute, 0, 0); return d.toISOString(); };
const S = 1000, MIN = 60 * S;

// A window that counts its listeners, with `open` what querySelector finds in it
function makeWindow() {
    const on = new Map();
    const target = (name) => ({
        addEventListener(type, fn) { on.set(`${name}:${type}`, [...(on.get(`${name}:${type}`) ?? []), fn]); },
        removeEventListener(type, fn) { on.set(`${name}:${type}`, (on.get(`${name}:${type}`) ?? []).filter((f) => f !== fn)); },
    });
    const win = { ...target("win"), open: { menu: false, modals: [] } };
    win.document = {
        ...target("doc"), visibilityState: "visible",
        querySelector: () => (win.open.menu ? {} : null),
        querySelectorAll: () => win.open.modals.map((ours) => ({ querySelector: () => (ours ? {} : null) })),
    };
    win.fire = (what) => { for (const fn of on.get(what) ?? []) fn(); };
    win.listeners = () => [...on.values()].flat().length;
    return win;
}

function harness({ here = true, notice = "" } = {}) {
    const h = { time: 1_000_000_000, timers: new Map(), syncs: [], refs: [], here, notice, hold: null };
    let id = 0;
    const win = makeWindow(), popout = makeWindow();
    win.setTimeout = (fn, ms) => { h.timers.set(++id, { fn, at: h.time + ms }); return id; };
    win.clearTimeout = (t) => { h.timers.delete(t); };
    // Moves the clock, running what comes due on the way
    h.pass = async (ms) => {
        const end = h.time + ms;
        for (;;) {
            const next = [...h.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            h.timers.delete(next[0]);
            h.time = Math.max(h.time, next[1].at);
            next[1].fn();
            await new Promise((r) => setImmediate(r));
        }
        h.time = end;
        await new Promise((r) => setImmediate(r));
    };
    const sync = {
        began: null,
        async schedule(gate) { sync.began = h.time; const run = { at: h.time }; h.syncs.push(run); run.went = await gate.ready(); run.wrote = h.time; },
    };
    const plainday = { plugin: {}, CalendarSync: sync, LineMarks: { running: false }, Settings: { syncHere: () => h.here, periodicNotice: () => h.notice } };
    const app = { workspace: {
        iterateAllLeaves: (fn) => { for (const w of [win, popout]) fn({ getContainer: () => ({ win: w }) }); },
        on: (name, fn) => { const ref = { name, fn }; h.refs.push(ref); return ref; },
        offref: (ref) => { h.refs = h.refs.filter((r) => r !== ref); },
    } };
    const Schedule = loadClass("calendarSchedule.js", vm.createContext({ window: win, app, plainday, console }));
    const schedule = new Schedule();
    schedule.now = () => h.time;
    return Object.assign(h, { win, popout, plainday, sync, schedule });
}
const starts = (h, from) => h.syncs.map((s) => (s.at - from) / S);

test("it syncs 15 seconds after opening, then every 15 minutes", async () => {
    const h = harness(), from = h.time;
    await h.schedule.invoke();
    await h.pass(31 * MIN);
    assert.deepEqual(starts(h, from), [15, 915, 1815]);
    assert.ok(h.syncs.every((s) => s.went));
});

test("nothing on a device that doesn't sync calendars: no timer and no listener; and no sync while the periodic notes aren't set up", async () => {
    const h = harness({ here: false });
    await h.schedule.invoke();
    assert.deepEqual([h.timers.size, h.win.listeners(), h.refs.length], [0, 0, 0]);
    const none = harness({ notice: "Choose who keeps your periodic notes" });
    await none.schedule.invoke();
    await none.pass(20 * MIN);
    assert.equal(none.syncs.length, 0);
    none.notice = "";
    await none.pass(15 * MIN);
    assert.equal(none.syncs.length, 1, "it starts by itself once they are");
});

test("coming back to Obsidian syncs when the last sync began more than 5 minutes ago, the command's included", async () => {
    const h = harness();
    await h.schedule.invoke();
    h.win.fire("win:focus");
    assert.equal(h.syncs.length, 0, "before the first one, it's about to run anyway");
    await h.pass(15 * S);
    await h.pass(4 * MIN);
    h.win.fire("win:focus");
    assert.equal(h.syncs.length, 1, "too soon");
    await h.pass(2 * MIN);
    h.popout.fire("win:focus");
    await h.pass(0);
    assert.equal(h.syncs.length, 2, "from any window");
    await h.pass(6 * MIN);
    h.sync.began = h.time - MIN;
    h.win.fire("doc:visibilitychange");
    assert.equal(h.syncs.length, 2, "the command synced a minute ago");
    await h.pass(6 * MIN);
    h.win.document.visibilityState = "hidden";
    h.win.fire("doc:visibilitychange");
    assert.equal(h.syncs.length, 2, "leaving isn't coming back");
    h.win.document.visibilityState = "visible";
    h.win.fire("doc:visibilitychange");
    await h.pass(0);
    assert.equal(h.syncs.length, 3);
    const at = h.time;
    await h.pass(15 * MIN);
    assert.equal(h.syncs.at(-1).at - at, 15 * MIN, "the next one is 15 minutes from this one");
});

test("coming back syncs too when the first one came due with nothing to sync yet, such as a calendar with no link here", async () => {
    const h = harness();
    h.sync.schedule = async () => { h.syncs.push({ at: h.time }); };
    await h.schedule.invoke();
    await h.pass(16 * S);
    h.win.fire("doc:visibilitychange");
    await h.pass(0);
    assert.equal(h.syncs.length, 2);
});

test("it waits until you've stopped typing or clicking for 5 seconds, in any window", async () => {
    for (const [where, what] of [["win", "doc:keydown"], ["popout", "doc:beforeinput"], ["win", "doc:pointerdown"]]) {
        const h = harness();
        await h.schedule.invoke();
        await h.pass(14 * S);
        for (let i = 0; i < 10; i++) { h[where].fire(what); await h.pass(S); }
        assert.equal(h.syncs[0].went, undefined, `${what}: waiting`);
        await h.pass(5 * S);
        assert.equal(h.syncs[0].went, true, what);
    }
});

test("it waits while a menu, a dialog, a time report or a change of mark is open or running, but not for Settings or its own log", async () => {
    const waits = {
        menu: (h, on) => { h.win.open.menu = on; }, dialog: (h, on) => { h.popout.open.modals = on ? [false] : []; },
        report: (h, on) => { h.win.timeReportRunning = on; }, mark: (h, on) => { h.plainday.LineMarks.running = on; },
    };
    for (const [name, set] of Object.entries(waits)) {
        const h = harness();
        await h.schedule.invoke();
        set(h, true);
        await h.pass(MIN);
        assert.equal(h.syncs[0].went, undefined, name);
        set(h, false);
        await h.pass(S);
        assert.equal(h.syncs[0].went, true, name);
    }
    const h = harness();
    await h.schedule.invoke();
    h.win.open.modals = [true];
    await h.pass(16 * S);
    assert.equal(h.syncs[0].went, true);
});

test("after 2 minutes of waiting it leaves that sync for the next time; so does a computer that slept while it waited", async () => {
    const h = harness();
    await h.schedule.invoke();
    h.win.open.menu = true;
    await h.pass(15 * S + 2 * MIN + S);
    assert.equal(h.syncs[0].went, false);
    h.win.open.menu = false;
    await h.pass(15 * MIN);
    assert.equal(h.syncs[1].went, true, "the next one goes ahead");
    const slept = harness();
    await slept.schedule.invoke();
    slept.win.open.menu = true;
    await slept.pass(20 * S);
    slept.time += 8 * 60 * MIN;
    slept.win.open.menu = false;
    await slept.pass(S);
    assert.equal(slept.syncs[0].went, false, "what it downloaded last night isn't written");
});

test("switched off, switched on again and unloaded: a waiting sync stops, and no timer or listener is left", async () => {
    const clean = (h) => assert.deepEqual([h.timers.size, h.win.listeners(), h.popout.listeners(), h.refs.length], [0, 0, 0, 0]);
    const h = harness();
    await h.schedule.invoke();
    const [timers, listeners] = [h.timers.size, h.win.listeners()];
    h.schedule.start();
    assert.deepEqual([h.timers.size, h.win.listeners(), h.refs.length], [timers, listeners, 2], "started twice, it's there once");
    h.win.open.menu = true;
    await h.pass(20 * S);
    h.here = false;
    h.schedule.start();
    await h.pass(S);
    assert.equal(h.syncs[0].went, false, "off at once");
    clean(h);
    h.here = true;
    h.win.open.menu = false;
    h.schedule.start();
    const from = h.time;
    await h.pass(16 * S);
    assert.equal(h.syncs[1].at - from, 15 * S, "on starts as opening Obsidian does");
    h.schedule.deconstructor();
    clean(h);
    await h.pass(60 * MIN);
    assert.equal(h.syncs.length, 2);
});

test("a window opened later is listened to, and let go when it closes", async () => {
    const h = harness();
    await h.schedule.invoke();
    const extra = makeWindow();
    h.refs.find((r) => r.name === "window-open").fn(null, extra);
    assert.ok(extra.listeners() > 0);
    h.refs.find((r) => r.name === "window-close").fn(null, extra);
    assert.equal(extra.listeners(), 0);
});

// The sync log's window, drawn into elements that keep their text
function el(tag = "div") {
    const e = {
        tag, kids: [], clicks: [],
        addClass() {}, empty() { e.kids = []; },
        appendText(t) { e.kids.push(t); },
        createEl(t, o = {}, fn) { const k = el(t); if (o.text) k.kids.push(o.text); e.kids.push(k); fn?.(k); return k; },
        createDiv(o) { return e.createEl("div", o); },
        addEventListener(_, fn) { e.clicks.push(fn); },
        text: () => e.kids.map((k) => (typeof k === "string" ? k : k.text())).join(""),
        all: () => [e, ...e.kids.filter((k) => typeof k !== "string").flatMap((k) => k.all())],
    };
    return e;
}
function openLog({ blocked = "", last = null, runs = [], notes = () => true } = {}) {
    const opened = [], modals = [];
    class Modal { constructor() { this.contentEl = el(); } setTitle(t) { this.title = t; } open() { modals.push(this); this.onOpen(); } close() { this.closed = true; } }
    class Setting { constructor(parent) { this.el = parent.createEl("h"); } setName(n) { this.el.appendText(n); return this; } setHeading() { return this; } }
    const ShowSyncLog = loadClass("showSyncLog.js", vm.createContext({
        Modal, Setting, moment, console,
        app: { vault: { getFileByPath: (p) => (notes(p) ? { path: p } : null) }, workspace: { openLinkText: async (p) => { opened.push(p); } } },
        plainday: { Dates: { day: (d) => moment(d).format("M/D") }, CalendarSync: { blocked: () => blocked, lastRun: () => last, pastWeek: () => runs, dailyPath: (d) => `Days/${d}.md` } },
    }));
    void new ShowSyncLog().invoke();
    const modal = modals[0];
    const lines = modal.contentEl.all().filter((e) => ["p", "li", "h"].includes(e.tag) || (e.tag === "div" && e !== modal.contentEl)).map((e) => e.text());
    return { modal, lines, opened };
}

test("the sync log: the last sync, then the past week's changes, each linked to its day", () => {
    const { modal, lines, opened } = openLog({
        last: { at: at(0, 14, 15), said: "Nothing to change." },
        runs: [
            { at: at(0, 9, 30), count: 3, changes: [{ what: "added", date: "2026-09-24", title: "Planning call" }, { what: "moved", date: "2026-09-23", title: "Kestrel standup" }, { what: "canceled", date: "2026-09-22", title: "Vendor demo" }] },
            { at: at(1, 8, 0), count: 40, changes: Array.from({ length: 40 }, (_, i) => ({ what: "added", date: "2026-10-01", title: `Class ${i}` })) },
        ],
        notes: (p) => p !== "Days/2026-09-22.md",
    });
    assert.equal(modal.title, "Calendar sync log");
    assert.deepEqual(lines.slice(0, 7), ["Last sync: today, 2:15pm. Nothing to change.", "Changes in the past week", "Today, 9:30am", "Added: Planning call, 9/24", "Moved: Kestrel standup, to 9/23", "Canceled: Vendor demo, 9/22", "Yesterday, 8:00am"]);
    assert.equal(lines.at(-1), "And 15 more");
    const links = modal.contentEl.all().filter((e) => e.tag === "a");
    assert.equal(links.length, 27, "a day with no note isn't a link");
    links[0].clicks[0]({ preventDefault() {} });
    assert.deepEqual([opened, modal.closed], [["Days/2026-09-24.md"], true]);
});

test("the sync log: before the first sync, with no changes, and on a device that doesn't sync", () => {
    assert.deepEqual(openLog().lines, ["No calendar sync on this device yet."]);
    assert.deepEqual(openLog({ last: { at: new Date().toISOString(), said: "Nothing to change." } }).lines.slice(1), ["Changes in the past week", "None."]);
    assert.deepEqual(openLog({ blocked: "This device doesn't sync calendars." }).lines, ["This device doesn't sync calendars."]);
});
