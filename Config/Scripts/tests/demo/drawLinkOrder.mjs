// Draws the manual's picture of a task line's links (OBS-382): a demo line as Live Preview shows it on top,
// its markdown underneath, and between them a label for each part, with an arrow up to where it shows and
// one down to where it's written. Run it again when the look changes:
//
//   node "Config/Scripts/tests/demo/drawLinkOrder.mjs" [out.png]      (default Config/Images/link-order.png)
//
// It needs Playwright with its Chromium, and Obsidian installed on this Mac:
//   - Playwright: `import("playwright")` from a worktree that has it (`npm i --no-save playwright`, then
//     `npx playwright install chromium`), or PLAYWRIGHT=<path to playwright's index.mjs>.
//   - Obsidian's own stylesheet, app.css, read from its app file: OBSIDIAN_ASAR=<path>, else the newest
//     ~/Library/Application Support/obsidian/obsidian-*.asar, else the one in /Applications/Obsidian.app.
// The line is drawn with that stylesheet and Plainday's styles.css, in the default theme, as TrailingLinks
// marks a line up; nothing runs in Obsidian. Only the demo's invented notes appear in it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const out = path.resolve(process.argv[2] ?? path.join(root, "Config/Images/link-order.png"));

// The demo line: Draft homepage wireframes on 9/14, as Plainday writes it
const LINE = "- [>] Draft homepage wireframes [[Kestrel Outfitters 2026|⭕]] [[2026-09-18|🚩 9/18]] [[2026-09-15#^w2h5nf|9/15]] [[Draft homepage wireframes|⋯]] ^w2h5nf";
const DAY = path.join(root, "Reference/Planner/days/2026-09-14.md");
if (!fs.readFileSync(DAY, "utf8").split("\n").includes(LINE)) throw new Error(`The demo's line on 9/14 isn't ${LINE}: draw the line it has`);

// Each part: its label, its color, and how it's written; `kind` is TrailingLinks's class for it
const PARTS = [
    { key: "project", label: "project", color: "#7c4dff", kind: "project", target: "Kestrel Outfitters 2026", alias: "⭕", name: "Kestrel Outfitters 2026" },
    { key: "due", label: "due date", color: "#d9480f", kind: "due", target: "2026-09-18", alias: "🚩 9/18" },
    { key: "forward", label: "forward date", color: "#1971c2", kind: "forward", target: "2026-09-15#^w2h5nf", alias: "9/15" },
    { key: "note", label: "task note", color: "#2b8a3e", kind: "note", target: "Draft homepage wireframes", alias: "⋯" },
    { key: "id", label: "task ID", color: "#868e96", id: "w2h5nf" },
];
const written = `- [>] Draft homepage wireframes ${PARTS.map((p) => (p.id ? `^${p.id}` : `[[${p.target}|${p.alias}]]`)).join(" ")}`;
if (written !== LINE) throw new Error("PARTS doesn't spell the demo line");

// Obsidian's app.css, from its app file (an asar: a JSON header of offsets, then the files)
function appCss() {
    const dir = path.join(os.homedir(), "Library/Application Support/obsidian");
    const own = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^obsidian-[\d.]+\.asar$/.test(f))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((f) => path.join(dir, f)) : [];
    const file = process.env.OBSIDIAN_ASAR ?? own.at(-1) ?? "/Applications/Obsidian.app/Contents/Resources/obsidian.asar";
    const buf = fs.readFileSync(file);
    const headerSize = buf.readUInt32LE(4), jsonSize = buf.readUInt32LE(12);
    const header = JSON.parse(buf.subarray(16, 16 + jsonSize).toString("utf8"));
    const entry = header.files["app.css"];
    if (!entry) throw new Error(`No app.css in ${file}`);
    const at = 8 + headerSize + Number(entry.offset);
    return { css: buf.subarray(at, at + entry.size).toString("utf8"), from: path.basename(file) };
}

async function playwright() {
    if (process.env.PLAYWRIGHT) return import(pathToFileURL(process.env.PLAYWRIGHT).href);
    try { return await import("playwright"); } catch { throw new Error("No Playwright: see the top of this script"); }
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// The line in Live Preview, marked up as Obsidian and TrailingLinks draw it: the box, the text with its last
// word glued to the room the links take, then the run of links (a shown ID last, as at the line's end)
const shown = PARTS.map((p) => {
    if (p.id) return `<span class="pm-trail pm-trail-id" data-part="${p.key}">${p.id}</span>`;
    const text = p.name
        ? `<span class="cm-underline pm-project-name" data-pm-name="${esc(p.name)}">${esc(p.alias)}</span>`
        : `<span class="cm-underline">${esc(p.alias)}</span>`;
    return `<span class="pm-trail pm-trail-${p.kind}" data-part="${p.key}"><span class="cm-hmd-internal-link cm-link-alias">${text}</span></span>`;
}).join(`<span class="cm-list-1"> </span>`);
// (no whitespace between the boxes: CodeMirror's content keeps it, as empty rows)
const livePreview = [
    `<div class="markdown-source-view mod-cm6 is-live-preview"><div class="cm-editor \u037c1"><div class="cm-scroller"><div class="cm-sizer"><div class="cm-contentContainer"><div class="cm-content cm-lineWrapping">`,
    `<div class="HyperMD-list-line HyperMD-list-line-1 HyperMD-task-line cm-line pm-trail-line" data-task=">" style="text-indent: -23px; padding-inline-start: 27px;">`,
    `<label class="task-list-label" contenteditable="false"><input class="task-list-item-checkbox" type="checkbox" data-task=">" checked></label>`,
    `<span class="cm-list-1">Draft homepage </span><span class="cm-list-1 pm-trail-glue">wireframes </span><span class="pm-trail-run">${shown}</span>`,
    `</div></div></div></div></div></div></div>`,
].join("");

// The markdown, as Source mode shows it: brackets and the bar faint, link text in the link color
const source = `<span class="md-text">- [&gt;] Draft homepage wireframes</span> ${PARTS.map((p) => (p.id
    ? `<span data-part="${p.key}"><span class="md-faint">^</span>${p.id}</span>`
    : `<span data-part="${p.key}"><span class="md-faint">[[</span><span class="md-link">${esc(p.target)}</span><span class="md-faint">|</span><span class="md-link">${esc(p.alias)}</span><span class="md-faint">]]</span></span>`)).join(" ")}`;

const labels = PARTS.map((p) => `<div class="label" data-label="${p.key}" style="--c: ${p.color}">${p.label}</div>`).join("");

// CodeMirror's base rules for the boxes drawn here, which it puts in the page at run time, ahead of Obsidian's:
// without them the content is 0 px wide
const CM_BASE = `
.\u037c1.cm-editor { position: relative; box-sizing: border-box; display: flex; flex-direction: column; }
.\u037c1 .cm-scroller { display: flex; align-items: flex-start; font-family: monospace; line-height: 1.4; height: 100%; overflow-x: auto; position: relative; z-index: 0; }
.\u037c1 .cm-content { margin: 0; flex-grow: 2; flex-shrink: 0; display: block; white-space: pre; word-wrap: normal; box-sizing: border-box; min-height: 100%; padding: 4px 0; outline: none; }
.\u037c1 .cm-lineWrapping { white-space: pre-wrap; white-space: break-spaces; word-break: break-word; overflow-wrap: anywhere; flex-shrink: 1; }
.\u037c1 .cm-line { display: block; padding: 0 2px 0 6px; }`;

const page = (css) => `<!doctype html><html><head><meta charset="utf-8">
<style>${CM_BASE}</style>
<style>${css}</style>
<style>${fs.readFileSync(path.join(root, "styles.css"), "utf8")}</style>
<style>
  html, body { margin: 0; padding: 0; height: auto; overflow: visible; contain: none; position: static; background: transparent; }
  .figure { display: inline-block; position: relative; padding: 22px 28px 24px; background: #ffffff; border: 1px solid #dcdcdc; border-radius: 12px; }
  .caption { font-family: var(--font-interface); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: #8a8a8a; margin-bottom: 6px; }
  .markdown-source-view { font-family: var(--font-text); font-size: 16px; line-height: 1.5; color: var(--text-normal); }
  .markdown-source-view .cm-line { padding-inline-end: 0; }
  .lp { width: var(--w, 100%); }
  /* The page's margins, which a note's pane has and a picture doesn't */
  .lp :is(.cm-scroller, .cm-sizer, .cm-contentContainer) { padding: 0 !important; margin: 0 !important; min-height: 0 !important; }
  .labels { position: relative; height: 124px; }
  .label { position: absolute; top: 52px; transform: translateX(-50%); white-space: nowrap; font-family: var(--font-interface); font-size: 13.5px; font-weight: 600; color: var(--c); background: #fff; border: 1.5px solid var(--c); border-radius: 999px; padding: 3px 11px; }
  .src { white-space: nowrap; font-family: var(--font-text); font-size: 15px; line-height: 1.5; color: #222; }
  .md-faint { color: #a0a0a0; }
  .md-link { color: var(--text-accent); }
  svg.arrows { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
</style></head>
<body class="theme-light plainday-task-markers mod-macos">
  <div class="figure">
    <div class="caption">As it shows</div>
    <div class="lp">${livePreview}</div>
    <div class="labels">${labels}</div>
    <div class="caption">As it's written</div>
    <div class="src">${source}</div>
    <svg class="arrows"></svg>
  </div>
</body></html>`;

const { chromium } = await playwright();
const { css, from } = appCss();
const browser = await chromium.launch();
try {
    const tab = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 600 } });
    await tab.setContent(page(css.replace(/@font-face\s*\{[^}]*unicode-range:\s*U\+0[^}]*\}/g, "")), { waitUntil: "load" });
    await tab.evaluate(async () => {
        await document.fonts.ready;
        const figure = document.querySelector(".figure");
        const line = document.querySelector(".pm-trail-line"), run = line.querySelector(".pm-trail-run");
        // What TrailingLinks measures: its last word's width, and the run's
        const glue = line.querySelector(".pm-trail-glue");
        glue.style.paddingInlineEnd = "0";
        line.style.setProperty("--pm-word-w", `${Math.ceil(glue.getBoundingClientRect().width)}px`);
        glue.style.paddingInlineEnd = "";
        run.style.cssText = "float: none; width: auto; display: inline-flex;";
        const runW = Math.ceil(run.getBoundingClientRect().width) + 8;
        line.style.setProperty("--pm-run-w", `${runW}px`);
        run.style.cssText = "";
        const rect = (el) => {
            const box = figure.getBoundingClientRect(), r = el.getBoundingClientRect();
            return { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, x: (r.left + r.right) / 2 - box.left };
        };
        // The Live Preview pane as wide as puts its links over the middle of the markdown's, the way a pane
        // narrower than the markdown line shows them, so the arrows fan out evenly
        const parts = [...document.querySelectorAll(".src [data-part]")].map(rect);
        const middle = (parts[0].l + parts.at(-1).r) / 2;
        figure.style.setProperty("--w", `${Math.round(middle - rect(document.querySelector(".lp")).l + runW / 2)}px`);
        // Each label over its markdown, unless that crowds the one before it or runs past the right edge
        const labels = [...document.querySelectorAll(".label")];
        const xs = labels.map((label) => rect(document.querySelector(`.src [data-part="${label.dataset.label}"]`)).x);
        const ws = labels.map((label) => label.getBoundingClientRect().width);
        const right = rect(document.querySelector(".src")).r;
        for (let i = 0; i < labels.length; i++) if (i) xs[i] = Math.max(xs[i], xs[i - 1] + (ws[i - 1] + ws[i]) / 2 + 14);
        for (let i = labels.length - 1; i >= 0; i--) {
            xs[i] = Math.min(xs[i], i === labels.length - 1 ? right - ws[i] / 2 : xs[i + 1] - (ws[i + 1] + ws[i]) / 2 - 14);
        }
        const row = rect(document.querySelector(".labels")).l;
        labels.forEach((label, i) => { label.style.left = `${xs[i] - row}px`; });
        const svg = document.querySelector("svg.arrows");
        const ns = "http://www.w3.org/2000/svg";
        const add = (tag, attrs) => { const el = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); svg.append(el); return el; };
        // A bracket along an element (under it on the line, over it in the markdown), and an arrow from the
        // label to the bracket's middle
        const draw = (color, from, to, bracketY, l, r, dir) => {
            add("path", { d: `M${l} ${bracketY - 5 * dir} V${bracketY} H${r} V${bracketY - 5 * dir}`, fill: "none", stroke: color, "stroke-width": 1.6, "stroke-linejoin": "round" });
            const a = Math.atan2(to.y - from.y, to.x - from.x), s = 7;
            add("line", { x1: from.x, y1: from.y, x2: to.x - s * Math.cos(a), y2: to.y - s * Math.sin(a), stroke: color, "stroke-width": 1.6 });
            const p = (d) => `${to.x - s * Math.cos(a + d)},${to.y - s * Math.sin(a + d)}`;
            add("polygon", { points: `${to.x},${to.y} ${p(0.45)} ${p(-0.45)}`, fill: color });
        };
        for (const label of labels) {
            const key = label.dataset.label, color = getComputedStyle(label).getPropertyValue("--c").trim();
            const l = rect(label);
            const up = rect(document.querySelector(`.lp [data-part="${key}"]`));
            const down = rect(document.querySelector(`.src [data-part="${key}"]`));
            draw(color, { x: l.x, y: l.t }, { x: up.x, y: up.b + 5 }, up.b + 5, up.l, up.r, 1);
            draw(color, { x: l.x, y: l.b }, { x: down.x, y: down.t - 4 }, down.t - 4, down.l, down.r, -1);
        }
    });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await tab.locator(".figure").screenshot({ path: out, omitBackground: true });
    console.log(`Drew ${path.relative(root, out)} with app.css from ${from}`);
} finally {
    await browser.close();
}
