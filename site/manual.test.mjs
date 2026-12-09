// Tests for the site's reading of the manual's notes in Docs/ (manual.mjs, OBS-385, OBS-407). Plain
// Node, no packages: run from the repo root with node --test site/*.test.mjs (CI's test job does).
// The small manuals here are invented; the last tests read the repository's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { slugify, pageSlug, titleHeading, headingText, readDocs, readManual, writeManual, CONTENTS } from "./manual.mjs";

test("heading ids follow GitHub's: punctuation and emoji go, spaces become hyphens", () => {
    assert.equal(slugify(headingText("Schedule (`⌘S`)")), "schedule-s");
    assert.equal(slugify("⌘Z after a command"), "z-after-a-command");
    assert.equal(slugify("Links at the start of a line: older sent lines"), "links-at-the-start-of-a-line-older-sent-lines");
    assert.equal(slugify("Areas, projects and task notes"), "areas-projects-and-task-notes");
    assert.equal(slugify("What's billed, and what changed"), "whats-billed-and-what-changed");
    assert.equal(slugify("A - B"), "a---b");
    assert.equal(headingText("The **bold** and *it* [link](https://example.com)"), "The bold and it link");
});

test("a page's address leaves a command's keys off, and spells out the keys that start it; its heading shows the keys as code", () => {
    assert.equal(pageSlug("Schedule (⌘S)"), "schedule");
    assert.equal(pageSlug("Add project link (⌥⌘P)"), "add-project-link");
    assert.equal(pageSlug("⌘Z after a command"), "cmd-z-after-a-command");
    assert.equal(titleHeading("Schedule (⌘S)"), "Schedule (`⌘S`)");
    assert.equal(titleHeading("⌘Z after a command"), "⌘Z after a command");
    assert.equal(titleHeading("Notes (and more)"), "Notes (and more)");
});

// Notes as readDocs takes them, every note but the contents ticked to publish; `drafts` as written
const notes = (files, drafts = {}) => new Map([
    ...Object.entries(files).map(([file, text]) => [file, file === CONTENTS ? text
        : text.startsWith("---\n") ? `---\npublish: true\n${text.slice(4)}` : `---\npublish: true\n---\n${text}`]),
    ...Object.entries(drafts),
]);
const PUBLISH = "---\npublish: true\n---\n";

const sample = notes({
    [CONTENTS]: "The pages, in order.\n\n- [[Introduction]]\n- [[Short one|Short]]\n- [[Long one]]\n\t- [[First part]]\n\t- [[Long one/Second part]]\n- [[Settings]]\n",
    "Introduction.md": "The opening.\n\n## About\n\nWhere it comes from.\n",
    "Short one.md": "---\nid: 1\n---\nIts text.\n\n## A part\n\nMore.\n\n```\n# Not a heading\n```\n",
    "Long one/Long one.md": "The group's own text.\n",
    "Long one/First part.md": "Text.\n\n### Deeper\n\nText.\n",
    "Long one/Second part.md": "Text.\n",
    "Settings.md": "---\ntitle: \"Settings: all of them\"\n---\n## First part\n\nSame words as a page above.\n",
});

test("a page per note in the contents' order, a page with pages under it a group listing them, its title its name", () => {
    const { pages, sidebar } = readDocs(sample);
    assert.deepEqual(pages.map((p) => p.path), ["/introduction", "/short-one", "/long-one", "/long-one/first-part", "/long-one/second-part", "/settings-all-of-them"]);
    assert.deepEqual(sidebar.map((s) => s.text), ["Introduction", "Short one", "Long one", "Settings: all of them"]);
    assert.deepEqual(sidebar[2].items.map((s) => s.link), ["/long-one/first-part", "/long-one/second-part"]);
    assert.equal(sidebar[2].collapsed, false, "a group starts open, its pages showing");
    const page = (p) => pages.find((x) => x.path === p).markdown;
    assert.equal(page("/introduction"), "# Introduction\n\nThe opening.\n\n## About\n\nWhere it comes from.\n");
    // The title heads the page, the properties go, and code is left alone
    assert.equal(page("/short-one"), "# Short one\n\nIts text.\n\n## A part\n\nMore.\n\n```\n# Not a heading\n```\n");
    assert.equal(page("/long-one"), "# Long one\n\nThe group's own text.\n\n- [First part](/long-one/first-part)\n- [Second part](/long-one/second-part)\n");
    assert.match(page("/settings-all-of-them"), /^# Settings: all of them\n\n## First part\n/);
    assert.equal(pages[0].file, "Introduction.md");
});

test("a note is a page only when its publish property is ticked; the others are drafts, left out without a word", () => {
    const folder = notes({ [CONTENTS]: "- [[One]]\n", "One.md": "Text.\n" }, {
        "Draft.md": "# Not checked yet\n\n![x](Images/gone.png)\n",
        "Off.md": "---\npublish: false\n---\nText.\n",
        "Later/Idea.md": "---\ntitle: An idea\n---\nText.\n",
    });
    const { pages, drafts } = readDocs(folder);
    assert.deepEqual(pages.map((p) => p.file), ["One.md"]);
    assert.deepEqual(drafts, ["Draft.md", "Off.md", "Later/Idea.md"]);
    for (const ticked of ["publish: true", "publish: \"true\"", "Publish: True  "]) {
        assert.equal(readDocs(new Map([[CONTENTS, "- [[A]]"], ["A.md", `---\n${ticked}\n---\nx`]])).pages.length, 1, ticked);
    }
    const broken = notes({ [CONTENTS]: "- [[One]]\n- [[Draft]]\n", "One.md": "See [[Draft]] and [[Draft#Part|this]].\n", "Ready.md": "x" }, { "Draft.md": "x" });
    assert.throws(() => readDocs(broken), (err) => {
        for (const s of ["Docs.md:2: [[Draft]] isn't ticked to publish: tick its publish property, or take the link out",
            "Ready.md is ticked to publish but isn't in the contents: add a link to it in Docs.md, or untick publish",
            "One.md: links [[Draft]], which isn't ticked to publish"]) {
            assert.ok(err.message.includes(s), `${s}\n${err.message}`);
        }
        return true;
    });
});

test("every page's address and each heading's: a repeat on a page numbered, another page's alone", () => {
    const { addresses } = readDocs(sample);
    for (const a of ["/introduction", "/introduction#about", "/short-one#a-part", "/long-one/first-part#deeper", "/settings-all-of-them#first-part"]) {
        assert.ok(addresses.has(a), a);
    }
    assert.equal([...addresses].some((a) => a.includes("not-a-heading")), false);
    const repeat = readDocs(notes({ [CONTENTS]: "- [[Plan]]", "Plan.md": "## Plan\n\n## Plan\n" })).addresses;
    assert.deepEqual([...repeat], ["/plan", "/plan#plan-1", "/plan#plan-2"]);
});

test("a note left out, a link to no note, a name used twice, a third level and a # heading stop the build, all named", () => {
    const broken = notes({
        [CONTENTS]: "- [[One]]\n- [[Missing]]\n- [[One]]\n- [[Two]]\n\t- [[Three]]\n\t\t- [[Four]]\n- [[Twin]]\n",
        "One.md": "# Its own title\n\nText.\n",
        "Two.md": "x", "Three.md": "x", "Four.md": "x", "Left out.md": "x",
        "A/Twin.md": "x", "B/Twin.md": "x",
    });
    assert.throws(() => readDocs(broken), (err) => {
        for (const s of ["[[Missing]] isn't a note", "[[One]] is listed already, on line 1", "[[Four]] is three levels down",
            "Left out.md is ticked to publish but isn't in the contents", "A/Twin.md and B/Twin.md share the name Twin", "One.md: has a # heading"]) {
            assert.ok(err.message.includes(s), `${s}\n${err.message}`);
        }
        return true;
    });
    assert.throws(() => readDocs(notes({ "One.md": "x" })), /No contents note/);
    assert.throws(() => readDocs(notes({ [CONTENTS]: "Nothing yet.", "One.md": "x" })), /links no pages/);
});

test("Obsidian's highlights, callouts, braces, images and links become what the site shows; code stays as typed", () => {
    const folder = notes({
        [CONTENTS]: "- [[Notes]]\n- [[Other]]\n\t- [[Sub]]",
        "Notes.md": [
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
            "![A picture](Images/some%20shot.png) and ![[pasted.png|300]] and ![[pasted.png|A paste]]",
            "",
            "See [[Other]], [[Sub|its part]], [[Other#Its heading]], [[#Mine]] and [[A sample note|⭕]].",
            "",
            "## Mine",
            "",
            "```",
            "==kept== {{kept}} [[Other]]",
            "> [!info] kept",
            "```",
        ].join("\n"),
        "Other/Other.md": "## Its heading\n\n![Up](../Images/some%20shot.png)\n",
        "Other/Sub.md": "x",
    });
    const { pages, images } = readDocs(folder, new Set(["Images/some shot.png", "Other/attachments/pasted.png"]));
    const md = pages[0].markdown;
    assert.match(md, /A <mark>highlight<\/mark> and `==not one==` and ``a `tick` ==inside==``\./);
    assert.match(md, /::: info Whose part is whose\n- <mark>10:00am\tStandup<\/mark> bring notes\n\t- <mark>10:30am<\/mark>: the draft\n:::/);
    assert.match(md, /::: details\nFolded\.\n:::/);
    assert.match(md, /Fills in <span v-pre>\{\{title\}\}<\/span> and <span v-pre>`\{\{date\}\}`<\/span>\./);
    assert.match(md, /!\[A picture\]\(\/images\/some%20shot\.png\) and !\[\]\(\/images\/pasted\.png\) and !\[A paste\]\(\/images\/pasted\.png\)/);
    assert.match(md, /See \[Other\]\(\/other\), \[its part\]\(\/other\/sub\), \[Other > Its heading\]\(\/other#its-heading\), \[Mine\]\(\/notes#mine\) and \[\[A sample note\|⭕\]\]\./);
    assert.match(md, /```\n==kept== \{\{kept\}\} \[\[Other\]\]\n> \[!info\] kept\n```/);
    assert.match(pages[1].markdown, /!\[Up\]\(\/images\/some%20shot\.png\)/);
    assert.deepEqual(images, [{ name: "some shot.png", file: "Images/some shot.png" }, { name: "pasted.png", file: "Other/attachments/pasted.png" }]);
    assert.throws(() => readDocs(notes({ [CONTENTS]: "- [[A]]", "A.md": "![x](Images/gone.png)" })), /A\.md: shows Images\/gone\.png, which isn't a file in the folder/);
});

test("writeManual writes the pages and the images, returns the menu, and removes a page the manual lost", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "manual-"));
    const dir = path.join(tmp, "Docs");
    fs.mkdirSync(path.join(dir, "Images"), { recursive: true });
    fs.mkdirSync(path.join(dir, ".obsidian"));
    fs.writeFileSync(path.join(dir, ".obsidian", "Not a page.md"), "x");
    fs.writeFileSync(path.join(dir, "Images", "shot.png"), "png");
    fs.writeFileSync(path.join(dir, CONTENTS), "- [[One]]\n- [[Two]]\n");
    fs.writeFileSync(path.join(dir, "One.md"), `${PUBLISH}![x](Images/shot.png)\n`);
    fs.writeFileSync(path.join(dir, "Two.md"), `${PUBLISH}Text.\n`);
    fs.writeFileSync(path.join(dir, "Draft.md"), "Not yet.\n");
    const out = path.join(tmp, "out");
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, "index.md"), "home");
    assert.equal(writeManual(out, dir).sidebar.length, 2);
    assert.ok(fs.existsSync(path.join(out, "two.md")));
    assert.equal(fs.existsSync(path.join(out, "draft.md")), false, "a draft isn't a page");
    assert.equal(fs.readFileSync(path.join(out, "public", "images", "shot.png"), "utf8"), "png");
    fs.writeFileSync(path.join(dir, CONTENTS), "- [[One]]\n");
    fs.rmSync(path.join(dir, "Two.md"));
    writeManual(out, dir);
    assert.equal(fs.existsSync(path.join(out, "two.md")), false);
    assert.ok(fs.existsSync(path.join(out, "index.md")), "the home page is pages.mjs's and stays");
});

// ------------------------------------------------------------------ the repository's manual

const manual = readManual();

test("the manual: its notes make the site's pages, the first one the Introduction", () => {
    assert.equal(manual.pages[0].path, "/introduction");
    assert.ok(manual.pages.length > 40, `${manual.pages.length} pages`);
    assert.deepEqual(manual.drafts, [], "the repository holds only published notes");
});

test("the manual: the README's links to plainday.net all have a page, and a heading on it when they name one", () => {
    const readme = fs.readFileSync(path.join(import.meta.dirname, "..", "README.md"), "utf8");
    for (const [, address] of readme.matchAll(/\]\(https:\/\/plainday\.net(\/[^)#]*(?:#[^)]*)?)\)/g)) {
        assert.ok(manual.addresses.has(address), `README links ${address}`);
    }
});
