// The manual's pages on plainday.net (OBS-385): splits Config/Manual.md, one file, into a page per
// section at build time, so the site and the manual note in each vault come from the same file.
// - A page per `##` section, in the manual's order, its heading the page's title. A section over
//   SPLIT_LINES lines becomes a group: its text before the first `###` is the group's page, and
//   each `###` a page under it.
// - The text before the first `##` is the first page, Introduction, with an *About* section that
//   follows it; the frontmatter and the H1 go.
// - A group's page ends with a list of the pages under it, and the menu shows the group open, so
//   its pages show without a click; its arrow folds it.
// - Obsidian's own syntax becomes what VitePress draws: `==x==` a <mark>, a `> [!info] Title`
//   callout a custom block, an image in Config/Images/ a file the site serves.
// - Heading ids follow GitHub's, so a link to the manual on GitHub (`Manual.md#calendar-sync`)
//   maps to the page holding that heading (`anchors`), and the README's links can move here.
// Plain Node, no packages: pages.mjs and the config import it, and its tests run in CI's test job.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.dirname(fileURLToPath(import.meta.url));

// The manual the site is built from: PLAINDAY_MANUAL when set (a preview of the docs vault's
// copy, CLAUDE.md "Docs site"), else the repository's
export const MANUAL_PATH = process.env.PLAINDAY_MANUAL
    ? path.resolve(process.env.PLAINDAY_MANUAL)
    : path.join(site, "..", "Config", "Manual.md");

export const SPLIT_LINES = 200;
export const FIRST_PAGE = "/introduction";
// A first section that belongs on the Introduction page rather than a page of its own
const INTRO_SECTION = "About";

// GitHub's heading ids (github-slugger): lower case, anything but letters, marks, digits, `_`,
// spaces and hyphens dropped, then each space a hyphen. Emoji and punctuation go: `Schedule
// (⌘S)` is `schedule-s`. The site's headings use it too (.vitepress/config.mjs).
export function slugify(text) {
    return text.toLowerCase().replace(/[^\p{L}\p{M}\p{Nd}\p{Nl}\p{Pc} -]/gu, "").replace(/ /g, "-");
}

// A page's address from its title: a command's keys in parentheses left off, and the keys
// spelled out where they start it (`⌘Z after a command` is cmd-z-after-a-command)
export function pageSlug(title) {
    const keys = { "⌘": "cmd ", "⇧": "shift ", "⌥": "option ", "⌃": "ctrl " };
    return slugify(title.replace(/\s*\([^)]*\)\s*$/, "").replace(/[⌘⇧⌥⌃]/g, (k) => keys[k]));
}

// A heading's text as it reads: code spans, emphasis and links reduced to their words
export function headingText(markdown) {
    return markdown
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/`+([^`]*)`+/g, "$1")
        .replace(/(\*\*|__|\*|_)(\S(?:.*?\S)?)\1/g, "$2")
        .replace(/\\(.)/g, "$1")
        .trim();
}

// One id per heading in a page or a file: a repeat gets -1, -2, as GitHub and VitePress number them
function slugger() {
    const seen = new Set();
    return (text) => {
        const base = slugify(text);
        let slug = base;
        for (let i = 1; seen.has(slug); i++) slug = `${base}-${i}`;
        seen.add(slug);
        return slug;
    };
}

// Marks each line that's inside a fenced code block (the fences included), where nothing is a
// heading and nothing is converted
function fencedLines(lines) {
    const fenced = new Array(lines.length).fill(false);
    let open = null;
    lines.forEach((line, i) => {
        const m = /^[\s>]*(`{3,}|~{3,})/.exec(line);
        if (open) {
            fenced[i] = true;
            if (m && m[1][0] === open[0] && m[1].length >= open.length && /^[\s>]*[`~]+\s*$/.test(line)) open = null;
        } else if (m) {
            fenced[i] = true;
            open = m[1];
        }
    });
    return fenced;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

// Obsidian's callout types, as VitePress's custom blocks
const CALLOUTS = {
    info: ["note", "info", "todo", "abstract", "summary", "tldr", "example", "quote", "cite"],
    tip: ["tip", "hint", "important", "success", "check", "done", "question", "help", "faq"],
    warning: ["warning", "caution", "attention"],
    danger: ["danger", "error", "failure", "fail", "missing", "bug"],
};
const calloutBlock = (type) => Object.keys(CALLOUTS).find((k) => CALLOUTS[k].includes(type.toLowerCase())) ?? "info";

// A line cut at its code spans: the text between them at even places, each span at an odd one. A
// span closes at the next run of as many backticks as opened it, as Markdown reads it
function codeSpans(line) {
    const parts = [];
    let last = 0;
    for (let i = 0; i < line.length; ) {
        if (line[i] === "\\") {
            i += 2;
            continue;
        }
        if (line[i] !== "`") {
            i++;
            continue;
        }
        const n = /^`+/.exec(line.slice(i))[0].length;
        const close = new RegExp(`(?<!\`)\`{${n}}(?!\`)`, "g");
        close.lastIndex = i + n;
        const m = close.exec(line);
        if (!m) {
            i += n;
            continue;
        }
        parts.push(line.slice(last, i), line.slice(i, m.index + n));
        last = i = m.index + n;
    }
    parts.push(line.slice(last));
    return parts;
}

// Text outside code spans, converted: `==x==` a highlight, `{{x}}` shown as typed (Vue would read
// it as its own, in a code span too), an image in Config/Images/ served from the site's /images/
function convertInline(line, images) {
    return codeSpans(line)
        .map((part, i) => {
            if (i % 2) return part.includes("{{") ? `<span v-pre>${part}</span>` : part;
            return part
                .replace(/==(?=\S)(.+?)==/g, "<mark>$1</mark>")
                .replace(/\{\{.*?\}\}/g, "<span v-pre>$&</span>")
                .replace(/(!\[[^\]]*\]\()Images\/([^)\s]+)\)/g, (_, start, file) => {
                    images.add(decodeURI(file));
                    return `${start}/images/${file})`;
                });
        })
        .join("");
}

// The manual's lines as the site shows them: callouts as custom blocks, and the inline
// conversions above, with code blocks left exactly as written
function convert(lines, images) {
    const fenced = fencedLines(lines);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const callout = !fenced[i] && /^>\s*\[!(\w+)\]([-+]?)\s*(.*)$/.exec(lines[i]);
        if (callout) {
            const [, type, fold, title] = callout;
            const block = fold === "-" ? "details" : calloutBlock(type);
            out.push(`::: ${block}${title ? ` ${title}` : ""}`);
            for (i++; i < lines.length && /^>/.test(lines[i]); i++) {
                const body = lines[i].replace(/^> ?/, "");
                out.push(fenced[i] ? body : convertInline(body, images));
            }
            out.push(":::");
            i--;
            continue;
        }
        out.push(fenced[i] ? lines[i] : convertInline(lines[i], images));
    }
    return out;
}

// Raises every heading outside the code blocks by `by` levels: a section's `##` becomes its
// page's `#`
function raise(lines, by) {
    const fenced = fencedLines(lines);
    return lines.map((line, i) => {
        const m = !fenced[i] && /^(#{2,6})(\s.*)$/.exec(line);
        return m ? `${"#".repeat(Math.max(1, m[1].length - by))}${m[2]}` : line;
    });
}

// The manual, split. Returns:
// - pages: { path, title, markdown, lines (the manual's line numbers it holds, from 1) }, in order
// - sidebar: VitePress's menu, a group for each section split into pages
// - anchors: GitHub's id for each heading in the manual -> its address on the site, the page alone
//   for a page's own heading
// - images: the files in Config/Images/ the pages show
export function splitManual(text) {
    const all = text.split("\n");
    let start = 0;
    if (all[0] === "---") start = all.indexOf("---", 1) + 1;
    const fenced = fencedLines(all);
    const headings = [];
    for (let i = start; i < all.length; i++) {
        const m = !fenced[i] && HEADING.exec(all[i]);
        if (m) headings.push({ line: i, level: m[1].length, text: headingText(m[2]) });
    }
    const h1 = headings.find((h) => h.level === 1);
    const sections = headings.filter((h) => h.level === 2);
    const end = (h, levels) => headings.find((n) => n.line > h.line && levels.includes(n.level))?.line ?? all.length;

    const images = new Set();
    const pages = [];
    const sidebar = [];
    const usedPaths = new Set();
    const pagePath = (base) => {
        let p = base;
        for (let i = 1; usedPaths.has(p); i++) p = `${base}-${i}`;
        usedPaths.add(p);
        return p;
    };
    const addPage = (title, from, to, by, base, heading) => {
        const page = { path: pagePath(base), title, from, to, heading };
        const body = all.slice(from, to);
        const lines = heading ? raise(body, by) : [`# ${title}`, "", ...body.join("\n").trim().split("\n")];
        page.markdown = convert(lines, images).join("\n").trim() + "\n";
        pages.push(page);
        return page;
    };

    // The text before the first section, less the H1, and the About section after it
    const introFrom = h1 && h1.line < (sections[0]?.line ?? all.length) ? h1.line + 1 : start;
    if (sections[0]?.text === INTRO_SECTION) sections.shift();
    const intro = addPage("Introduction", introFrom, sections[0]?.line ?? all.length, 0, FIRST_PAGE, null);
    sidebar.push({ text: escapeHtml(intro.title), link: intro.path });

    for (const section of sections) {
        const to = end(section, [1, 2]);
        const subs = headings.filter((h) => h.level === 3 && h.line > section.line && h.line < to);
        const base = `/${pageSlug(section.text)}`;
        if (to - section.line <= SPLIT_LINES || subs.length === 0) {
            const page = addPage(section.text, section.line, to, 1, base, section);
            sidebar.push({ text: escapeHtml(page.title), link: page.path });
            continue;
        }
        const group = addPage(section.text, section.line, subs[0].line, 1, base, section);
        const items = subs.map((sub) => {
            const page = addPage(sub.text, sub.line, end(sub, [1, 2, 3]), 2, `${group.path}/${pageSlug(sub.text)}`, sub);
            return { text: escapeHtml(page.title), link: page.path };
        });
        // The group's page lists its pages, as the menu does
        group.markdown += `\n${items.map((item) => `- [${item.text.replace(/[[\]]/g, "\\$&")}](${item.link})`).join("\n")}\n`;
        sidebar.push({ text: escapeHtml(group.title), link: group.path, collapsed: false, items });
    }

    // Each heading's address: GitHub numbers repeats across the whole file, the site within a page
    const github = slugger();
    const anchors = new Map();
    for (const page of pages) {
        const local = slugger();
        if (!page.heading) local(page.title);
        for (const h of headings) {
            if (h.line < page.from || h.line >= page.to) continue;
            const id = local(h.text);
            anchors.set(github(h.text), h === page.heading ? page.path : `${page.path}#${id}`);
        }
    }
    // A heading before the first page (the H1) still takes its id on GitHub
    if (h1 && h1.line < introFrom) anchors.set(github(h1.text), FIRST_PAGE);
    for (const page of pages) page.lines = [page.from + 1, page.to];
    return { pages, sidebar, anchors, images: [...images] };
}

function escapeHtml(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function readManual(file = MANUAL_PATH) {
    return splitManual(fs.readFileSync(file, "utf8"));
}

// Writes the manual's pages into `out` (VitePress's source folder) and its images into
// out/public/images/, and returns the pages and the menu; a file already right is left alone, so
// a preview reloads only what changed
export function writeManual(out, file = MANUAL_PATH) {
    const { pages, sidebar, images } = readManual(file);
    const write = (target, content) => {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (fs.existsSync(target) && fs.readFileSync(target).equals(Buffer.from(content))) return;
        fs.writeFileSync(target, content);
    };
    const keep = new Set(pages.map((page) => path.join(out, `${page.path}.md`)));
    for (const file of fs.readdirSync(out, { recursive: true })) {
        const target = path.join(out, file);
        // A page from a section the manual no longer has (the home page is pages.mjs's)
        if (file.endsWith(".md") && file !== "index.md" && !keep.has(target)) fs.rmSync(target);
    }
    for (const page of pages) write(path.join(out, `${page.path}.md`), page.markdown);
    for (const image of images) write(path.join(out, "public", "images", image), fs.readFileSync(path.join(path.dirname(file), "Images", image)));
    return { pages, sidebar };
}
