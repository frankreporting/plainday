// Tests for the manual's split into the site's pages (manual.mjs, OBS-385). Plain Node, no
// packages: run from the repo root with node --test site/*.test.mjs (CI's test job does).
// The small manuals here are invented; the last tests read the repository's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { slugify, pageSlug, headingText, splitManual, readManual, writeManual, SPLIT_LINES, FIRST_PAGE } from "./manual.mjs";

test("heading ids follow GitHub's: punctuation and emoji go, spaces become hyphens", () => {
    assert.equal(slugify(headingText("Schedule (`⌘S`)")), "schedule-s");
    assert.equal(slugify("⌘Z after a command"), "z-after-a-command");
    assert.equal(slugify("Links at the start of a line: older sent lines"), "links-at-the-start-of-a-line-older-sent-lines");
    assert.equal(slugify("Areas, projects and task notes"), "areas-projects-and-task-notes");
    assert.equal(slugify("What's billed, and what changed"), "whats-billed-and-what-changed");
    assert.equal(slugify("A - B"), "a---b");
    assert.equal(headingText("The **bold** and *it* [link](https://example.com)"), "The bold and it link");
});

test("a page's address leaves a command's keys off, and spells out the keys that start it", () => {
    assert.equal(pageSlug("Schedule (⌘S)"), "schedule");
    assert.equal(pageSlug("Add project link (⌥⌘P)"), "add-project-link");
    assert.equal(pageSlug("⌘Z after a command"), "cmd-z-after-a-command");
});

const long = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of the section.`).join("\n\n");

const sample = `---
id: 1
---
# A manual

The opening, before any section.

## About

Where it comes from.

## Short one

Its text.

### A part

More.

\`\`\`
## Not a heading
\`\`\`

## Long one

The group's own text.

### First part

${long(SPLIT_LINES / 2)}

#### Deeper

Text.

### Second part

${long(SPLIT_LINES / 2)}

## Settings

### First part

Same words as a heading above.
`;

test("a page per section, a long section a group of pages listing them, the opening and About the first page", () => {
    const { pages, sidebar } = splitManual(sample);
    assert.deepEqual(pages.map((p) => p.path), [FIRST_PAGE, "/short-one", "/long-one", "/long-one/first-part", "/long-one/second-part", "/settings"]);
    assert.deepEqual(sidebar.map((s) => s.text), ["Introduction", "Short one", "Long one", "Settings"]);
    assert.deepEqual(sidebar[2].items.map((s) => s.link), ["/long-one/first-part", "/long-one/second-part"]);
    assert.equal(sidebar[2].collapsed, false, "a group starts open, its pages showing");
    const page = (p) => pages.find((x) => x.path === p).markdown;
    // The frontmatter and the H1 go; the opening gets a title of its own, and About joins it
    assert.equal(page(FIRST_PAGE), "# Introduction\n\nThe opening, before any section.\n\n## About\n\nWhere it comes from.\n");
    // Each page's heading is its title, the headings under it raised to match, code left alone
    assert.match(page("/short-one"), /^# Short one\n\nIts text\.\n\n## A part\n/);
    assert.match(page("/short-one"), /```\n## Not a heading\n```/);
    assert.equal(page("/long-one"), "# Long one\n\nThe group's own text.\n\n- [First part](/long-one/first-part)\n- [Second part](/long-one/second-part)\n");
    assert.match(page("/long-one/first-part"), /^# First part\n[\s\S]*\n## Deeper\n/);
});

test("each heading's GitHub id leads to its page, and to its heading on the page", () => {
    const { anchors } = splitManual(sample);
    assert.equal(anchors.get("a-manual"), FIRST_PAGE);
    assert.equal(anchors.get("about"), `${FIRST_PAGE}#about`);
    assert.equal(anchors.get("short-one"), "/short-one");
    assert.equal(anchors.get("a-part"), "/short-one#a-part");
    assert.equal(anchors.get("deeper"), "/long-one/first-part#deeper");
    // GitHub numbers a repeated heading across the file; on the site it's alone on its page
    assert.equal(anchors.get("first-part"), "/long-one/first-part");
    assert.equal(anchors.get("first-part-1"), "/settings#first-part");
    assert.equal(anchors.has("not-a-heading"), false);
});

test("Obsidian's highlights, callouts, braces and images become what the site shows; code stays as typed", () => {
    const text = [
        "## Notes",
        "",
        "A ==highlight== and `==not one==` and ``a `tick` ==inside==``.",
        "",
        "> [!info] Whose part is whose",
        "> - ==10:00am	Standup== bring notes",
        "> \t- ==10:30am==: the draft",
        "",
        "> [!warning]-",
        "> Folded.",
        "",
        "Fills in {{title}} and `{{date}}`.",
        "",
        "![A picture](Images/some%20shot.png)",
        "",
        "```",
        "==kept== {{kept}}",
        "> [!info] kept",
        "```",
    ].join("\n");
    const { pages, images } = splitManual(text);
    const md = pages[1].markdown;
    assert.match(md, /A <mark>highlight<\/mark> and `==not one==` and ``a `tick` ==inside==``\./);
    assert.match(md, /::: info Whose part is whose\n- <mark>10:00am\tStandup<\/mark> bring notes\n\t- <mark>10:30am<\/mark>: the draft\n:::/);
    assert.match(md, /::: details\nFolded\.\n:::/);
    assert.match(md, /Fills in <span v-pre>\{\{title\}\}<\/span> and <span v-pre>`\{\{date\}\}`<\/span>\./);
    assert.match(md, /!\[A picture\]\(\/images\/some%20shot\.png\)/);
    assert.match(md, /```\n==kept== \{\{kept\}\}\n> \[!info\] kept\n```/);
    assert.deepEqual(images, ["some shot.png"]);
});

test("writeManual writes the pages and the images, returns the menu, and removes a page the manual lost", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manual-"));
    fs.mkdirSync(path.join(dir, "Images"));
    fs.writeFileSync(path.join(dir, "Images", "shot.png"), "png");
    const file = path.join(dir, "Manual.md");
    fs.writeFileSync(file, "## One\n\n![x](Images/shot.png)\n\n## Two\n\nText.\n");
    const out = path.join(dir, "out");
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, "index.md"), "home");
    assert.equal(writeManual(out, file).sidebar.length, 3);
    assert.ok(fs.existsSync(path.join(out, "two.md")));
    assert.equal(fs.readFileSync(path.join(out, "public", "images", "shot.png"), "utf8"), "png");
    fs.writeFileSync(file, "## One\n\nText.\n");
    writeManual(out, file);
    assert.equal(fs.existsSync(path.join(out, "two.md")), false);
    assert.ok(fs.existsSync(path.join(out, "index.md")), "the home page is pages.mjs's and stays");
});

// ------------------------------------------------------------------ the repository's manual

const manual = readManual();

test("the manual: every line of text lands on exactly one page", () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, "..", "Config", "Manual.md"), "utf8").split("\n");
    const end = source.indexOf("---", 1);
    const body = source.slice(end + 1).filter((l) => l.trim() && !/^#{1,6} /.test(l) && !/^> \[!/.test(l));
    const onPages = manual.pages.flatMap((p) => p.markdown.split("\n"));
    const plain = (l) => l.replace(/^> ?/, "").replace(/<mark>|<\/mark>|<span v-pre>|<\/span>/g, "").replace(/==/g, "").replace(/\]\(\/images\//, "](Images/");
    const counts = new Map();
    for (const l of onPages) counts.set(plain(l), (counts.get(plain(l)) ?? 0) + 1);
    const want = new Map();
    for (const l of body) want.set(plain(l), (want.get(plain(l)) ?? 0) + 1);
    for (const [line, n] of want) assert.equal(counts.get(line), n, `on the site ${counts.get(line) ?? 0} times, in the manual ${n}: ${line.slice(0, 100)}`);
});

test("the manual: no page runs much past the split's length, and the README's anchors all have a page", () => {
    for (const page of manual.pages) assert.ok(page.markdown.split("\n").length < SPLIT_LINES * 1.25, `${page.path} runs ${page.markdown.split("\n").length} lines`);
    const readme = fs.readFileSync(path.join(import.meta.dirname, "..", "README.md"), "utf8");
    for (const [, address] of readme.matchAll(/\]\(https:\/\/plainday\.net(\/[^)#]*(?:#[^)]*)?)\)/g)) {
        assert.ok([...manual.anchors.values()].includes(address) || manual.pages.some((p) => p.path === address), `README links ${address}`);
    }
});
