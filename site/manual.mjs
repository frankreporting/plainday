// The manual's pages on plainday.net (OBS-385, OBS-407): a note per page in the repository's Docs/
// folder, read when the site builds.
// - Docs/Docs.md is the contents: a list of links to the pages, in the site's order, which the menu
//   follows. A link indented under another puts its page in that page's group; a group's page ends
//   with a list of its pages, and the menu shows the group open. Other lines in it are for reading.
// - A page's title is its note's name, or its `title` property. Its address comes from the title
//   (pageSlug), under its group's for a page in a group. The note holds the page's text without its
//   title, its headings at the levels the page shows them (`##` and down).
// - A note is a page once its `publish` property is ticked (`publish: true`); any other note is a
//   draft, which the site leaves out and publish-manual never commits.
// - Every page is in the contents, once, and the contents link only pages: a page left out, a link
//   to a draft or to no note, or a name two notes share stops the build, saying which.
// - Obsidian's own syntax becomes what VitePress draws: `==x==` a <mark>, a `> [!info] Title`
//   callout a custom block, an image in Docs/ (a Markdown link from the note, or an embed) a file
//   the site serves from /images/, and a link to another page its address.
// - Heading ids follow GitHub's (slugify), which the README's links to the pages use.
// Plain Node, no packages: pages.mjs and the config import it, and its tests run in CI's test job.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.dirname(fileURLToPath(import.meta.url));

// The folder the site is built from: PLAINDAY_MANUAL when set (a preview of the docs vault's
// copy, CLAUDE.md "Docs site"), else the repository's
export const DOCS_PATH = process.env.PLAINDAY_MANUAL
    ? path.resolve(process.env.PLAINDAY_MANUAL)
    : path.join(site, "..", "Docs");
// The contents note, in that folder
export const CONTENTS = "Docs.md";

const IMAGE = /\.(png|jpe?g|gif|svg|webp|avif)$/i;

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

// A page's heading from its title: a command's keys in parentheses shown as code, `Schedule (⌘S)`
// as Schedule (`⌘S`)
export function titleHeading(title) {
    return title.replace(/\(([⌘⇧⌥⌃][^()`]*)\)$/, "(`$1`)");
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

// One id per heading in a page: a repeat gets -1, -2, as VitePress numbers them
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
// it as its own, in a code span too), an image a file the site serves, and a link to a page its
// address. `links` resolves the last two: image(target, embed) and page(name, heading), each null
// when it finds nothing, which leaves the link as written
function convertInline(line, links) {
    return codeSpans(line)
        .map((part, i) => {
            if (i % 2) return part.includes("{{") ? `<span v-pre>${part}</span>` : part;
            return part
                .replace(/==(?=\S)(.+?)==/g, "<mark>$1</mark>")
                .replace(/\{\{.*?\}\}/g, "<span v-pre>$&</span>")
                .replace(/(!\[[^\]]*\]\()(?:<([^>]+)>|([^)\s]+))\)/g, (whole, start, angled, plain) => {
                    const served = links.image(angled ?? decodeURI(plain), false);
                    return served ? `${start}${served})` : whole;
                })
                .replace(/(!?)\[\[([^\]|#^]*)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g, (whole, embed, name, heading, text) => {
                    if (embed) {
                        const served = IMAGE.test(name) && links.image(name, true);
                        // `|300` or `|300x200` is a size, not words
                        return served ? `![${text && !/^\d+(x\d+)?$/.test(text) ? text : ""}](${served})` : whole;
                    }
                    const to = links.page(name, heading);
                    return to ? `[${text ?? [name, heading].filter(Boolean).join(" > ")}](${to})` : whole;
                });
        })
        .join("");
}

// A page's lines as the site shows them: callouts as custom blocks, and the inline conversions
// above, with code blocks left exactly as written
function convert(lines, links) {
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
                out.push(fenced[i] ? body : convertInline(body, links));
            }
            out.push(":::");
            i--;
            continue;
        }
        out.push(fenced[i] ? lines[i] : convertInline(lines[i], links));
    }
    return out;
}

// A note's `title` and `publish` properties, and its text after its properties
function frontmatter(text) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    if (!m) return { title: null, publish: false, body: text };
    const title = /^title:[ \t]*(.*?)[ \t]*$/m.exec(m[1])?.[1].replace(/^(["'])(.*)\1$/, "$2") || null;
    const publish = /^publish:[ \t]*(["']?)true\1[ \t]*$/im.test(m[1]);
    return { title, publish, body: text.slice(m[0].length) };
}

// Whether a note is a page: its `publish` property is ticked
export const isPublished = (text) => frontmatter(text).publish;

// The contents' links, as [{ name, line, items }]: a link indented under another is one of its items
function parseContents(text, problems) {
    const top = [];
    let indent = null;
    let itemIndent = null;
    text.split("\n").forEach((line, i) => {
        const m = /^([ \t]*)[-*+]\s+\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/.exec(line);
        if (!m) return;
        const width = m[1].replace(/\t/g, "    ").length;
        const entry = { name: m[2].trim(), line: i + 1, items: [] };
        if (indent === null || width <= indent) {
            indent = width;
            itemIndent = null;
            top.push(entry);
        } else if (itemIndent !== null && width > itemIndent) {
            problems.push(`${CONTENTS}:${i + 1}: [[${entry.name}]] is three levels down; the site's menu has two`);
        } else {
            itemIndent ??= width;
            top.at(-1).items.push(entry);
        }
    });
    return top;
}

// The pages from the folder's files. `notes`: Map(path in the folder, `/` between folders → text)
// for every note; `files`: Set of the folder's other files (images). Returns:
// - pages: { path, title, file, markdown }, in the contents' order
// - sidebar: VitePress's menu, a group for each page with pages under it
// - addresses: every page's address, and each heading's (`/settings#dates`)
// - images: [{ file, name }], each file in the folder a page shows, served at /images/<name>
// - drafts: the notes whose `publish` property isn't ticked
// Throws an Error naming every problem.
export function readDocs(notes, files = new Set()) {
    const problems = [];
    const contents = notes.get(CONTENTS);
    if (contents === undefined) throw new Error(`No contents note: ${CONTENTS} lists the pages, in order`);

    // Notes by name, as Obsidian links them: by name alone, or by their path in the folder
    const byName = new Map();
    for (const file of notes.keys()) {
        if (file === CONTENTS) continue;
        const name = path.posix.basename(file, ".md");
        byName.set(name, [...(byName.get(name) ?? []), file]);
    }
    for (const [name, found] of byName) {
        if (found.length > 1) problems.push(`${found.join(" and ")} share the name ${name}; rename one`);
    }
    const drafts = new Set([...notes].filter(([file, text]) => file !== CONTENTS && !isPublished(text)).map(([file]) => file));
    const find = (name) => {
        const key = name.trim().replace(/\.md$/, "");
        if (`${key}.md` !== CONTENTS && notes.has(`${key}.md`)) return `${key}.md`;
        const found = byName.get(key) ?? [];
        return found.length === 1 ? found[0] : null;
    };

    // The pages and their addresses, in the contents' order
    const listed = new Map();
    const usedPaths = new Set();
    const pagePath = (base) => {
        let p = base;
        for (let i = 1; usedPaths.has(p); i++) p = `${base}-${i}`;
        usedPaths.add(p);
        return p;
    };
    const pages = [];
    const place = (entry, group) => {
        const file = find(entry.name);
        if (!file) {
            if (!((byName.get(entry.name)?.length ?? 0) > 1)) problems.push(`${CONTENTS}:${entry.line}: [[${entry.name}]] isn't a note in the folder`);
            return null;
        }
        if (drafts.has(file)) {
            problems.push(`${CONTENTS}:${entry.line}: [[${entry.name}]] isn't ticked to publish: tick its publish property, or take the link out`);
            return null;
        }
        if (listed.has(file)) {
            problems.push(`${CONTENTS}:${entry.line}: [[${entry.name}]] is listed already, on line ${listed.get(file)}`);
            return null;
        }
        listed.set(file, entry.line);
        const { title: own, body } = frontmatter(notes.get(file));
        const title = own ?? path.posix.basename(file, ".md");
        const page = { path: pagePath(`${group ? group.path : ""}/${pageSlug(title)}`), title, file, body: body.trim() };
        pages.push(page);
        return page;
    };
    const sidebar = [];
    for (const entry of parseContents(contents, problems)) {
        const page = place(entry, null);
        if (!page) continue;
        if (!entry.items.length) {
            sidebar.push({ text: escapeHtml(page.title), link: page.path });
            continue;
        }
        page.items = entry.items.map((item) => place(item, page)).filter(Boolean);
        sidebar.push({ text: escapeHtml(page.title), link: page.path, collapsed: false, items: page.items.map((p) => ({ text: escapeHtml(p.title), link: p.path })) });
    }
    for (const file of notes.keys()) {
        if (file !== CONTENTS && !drafts.has(file) && !listed.has(file)) {
            problems.push(`${file} is ticked to publish but isn't in the contents: add a link to it in ${CONTENTS}, or untick publish`);
        }
    }
    if (!pages.length) problems.push(`${CONTENTS} links no pages: list them as links, \`- [[Introduction]]\`, in order`);

    // Each heading's id on its page, as the site gives it, and the addresses
    const addresses = new Set();
    for (const page of pages) {
        const lines = page.body.split("\n");
        const fenced = fencedLines(lines);
        const local = slugger();
        local(page.title);
        addresses.add(page.path);
        page.ids = new Map();
        lines.forEach((line, i) => {
            const m = !fenced[i] && HEADING.exec(line);
            if (!m) return;
            if (m[1].length === 1) problems.push(`${page.file}: has a # heading (${m[2]}); the note's name is the page's title, so its headings start at ##`);
            const text = headingText(m[2]);
            const id = local(text);
            if (!page.ids.has(text)) page.ids.set(text, id);
            addresses.add(`${page.path}#${id}`);
        });
    }

    // The pages' text, with their images and links resolved
    const pageOf = new Map(pages.map((p) => [p.file, p]));
    const images = new Map();
    for (const page of pages) {
        const dir = path.posix.dirname(page.file);
        const links = {
            image(target, embed) {
                if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("/")) return null;
                // A Markdown link from the note's folder, or a name as Obsidian finds it
                const relative = path.posix.normalize(path.posix.join(dir, target));
                let file = !embed && files.has(relative) ? relative : null;
                if (!file) {
                    const named = [...files].filter((f) => f === target || f.endsWith(`/${target}`));
                    if (named.length === 1) file = named[0];
                }
                if (!file) {
                    problems.push(`${page.file}: shows ${target}, which isn't a file in the folder`);
                    return null;
                }
                const name = path.posix.basename(file);
                if (images.has(name) && images.get(name) !== file) problems.push(`${images.get(name)} and ${file} share the name ${name}; rename one`);
                images.set(name, file);
                return `/images/${encodeURI(name)}`;
            },
            page(name, heading) {
                const file = name && find(name);
                if (file && drafts.has(file)) {
                    problems.push(`${page.file}: links [[${name}]], which isn't ticked to publish`);
                    return null;
                }
                const to = name ? pageOf.get(file) : page;
                if (!to) return null;
                const id = heading && to.ids.get(headingText(heading));
                return id ? `${to.path}#${id}` : to.path;
            },
        };
        const lines = [`# ${titleHeading(page.title)}`, "", ...page.body.split("\n")];
        page.markdown = convert(lines, links).join("\n").trim() + "\n";
        // A group's page lists its pages, as the menu does
        if (page.items) {
            page.markdown += `\n${page.items.map((p) => `- [${escapeHtml(p.title).replace(/[[\]]/g, "\\$&")}](${p.path})`).join("\n")}\n`;
        }
    }

    if (problems.length) throw new Error(`The manual's notes in Docs/ have ${problems.length === 1 ? "a problem" : `${problems.length} problems`}:\n${problems.map((p) => `- ${p}`).join("\n")}`);
    return {
        pages: pages.map(({ path: address, title, file, markdown }) => ({ path: address, title, file, markdown })),
        sidebar,
        addresses,
        images: [...images].map(([name, file]) => ({ file, name })),
        drafts: [...drafts],
    };
}

function escapeHtml(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// The folder's notes and its other files, as readDocs takes them; a dot file or folder is
// Obsidian's or the system's, not the manual's
export function folderFiles(folder = DOCS_PATH) {
    const notes = new Map();
    const files = new Set();
    for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const rel = path.relative(folder, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join("/");
        if (rel.split("/").some((part) => part.startsWith("."))) continue;
        if (rel.endsWith(".md")) notes.set(rel, fs.readFileSync(path.join(folder, rel), "utf8"));
        else files.add(rel);
    }
    return { notes, files };
}

export function readManual(folder = DOCS_PATH) {
    const { notes, files } = folderFiles(folder);
    return readDocs(notes, files);
}

// Writes the manual's pages into `out` (VitePress's source folder) and its images into
// out/public/images/, and returns the pages and the menu; a file already right is left alone, so
// a preview reloads only what changed
export function writeManual(out, folder = DOCS_PATH) {
    const { pages, sidebar, images } = readManual(folder);
    const write = (target, content) => {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (fs.existsSync(target) && fs.readFileSync(target).equals(Buffer.from(content))) return;
        fs.writeFileSync(target, content);
    };
    const keep = new Set(pages.map((page) => path.join(out, `${page.path}.md`)));
    for (const file of fs.readdirSync(out, { recursive: true })) {
        const target = path.join(out, file);
        // A page the manual no longer has (the home page is pages.mjs's)
        if (file.endsWith(".md") && file !== "index.md" && !keep.has(target)) fs.rmSync(target);
    }
    for (const page of pages) write(path.join(out, `${page.path}.md`), page.markdown);
    for (const image of images) write(path.join(out, "public", "images", image.name), fs.readFileSync(path.join(folder, image.file)));
    return { pages, sidebar };
}
