// CI: the README's links to the manual land on plainday.net (OBS-385). Each link to a page of
// plainday.net names a page the built site has, and a heading on it when it names one; and no link
// goes to the manual's notes on GitHub (Docs/, OBS-407, or the one file before it), whose pages are
// on the site. A page renamed in Docs/ changes its address, or a heading its id, and this catches
// the link it breaks.
//
// Run from the repo root after building the site (cd site && npm run build):
// node .github/ci/checkSiteLinks.mjs. CI's Site job runs it when the site, the manual's notes or
// the README change. Exits 1 with one line per link that doesn't land.
import fs from "node:fs";
import path from "node:path";

export const DIST = "site/.vitepress/dist";
const SITE = /^https:\/\/plainday\.net(\/[^\s#?)]*)?(?:#([^\s)]*))?$/;
const MANUAL_ON_GITHUB = /^https:\/\/github\.com\/frankreporting\/plainday\/(?:blob|tree)\/[^/]+\/(?:Config\/Manual\.md|Docs(?:\/|$))/;

// Every Markdown link's target in `text`: [{ url, line }]
export function links(text) {
    return text.split("\n").flatMap((line, i) => [...line.matchAll(/\]\(<?([^)\s>]+)>?\)/g)].map((m) => ({ url: m[1], line: i + 1 })));
}

// The built page a plainday.net address serves, as GitHub Pages finds it with clean URLs
function pageFile(dist, address = "/") {
    const p = decodeURIComponent(address).replace(/\/+$/, "");
    const candidates = p === "" ? ["index.html"] : [`${p}.html`, `${p}/index.html`];
    return candidates.map((c) => path.join(dist, c)).find((f) => fs.existsSync(f));
}

// The problems with the README's links, against the site built into `dist`
export function checkReadme(readme, dist) {
    const problems = [];
    for (const { url, line } of links(readme)) {
        if (MANUAL_ON_GITHUB.test(url)) {
            problems.push(`README.md:${line}: links the manual on GitHub (${url}); link its page on plainday.net`);
            continue;
        }
        const m = SITE.exec(url);
        if (!m) continue;
        const file = pageFile(dist, m[1]);
        if (!file) {
            problems.push(`README.md:${line}: ${url}: the site has no page ${m[1] ?? "/"}`);
            continue;
        }
        const id = m[2] && decodeURIComponent(m[2]);
        if (id && !fs.readFileSync(file, "utf8").includes(`id="${id}"`)) {
            problems.push(`README.md:${line}: ${url}: the page has no heading #${id}`);
        }
    }
    return problems;
}

export function checkAll(root = ".") {
    const dist = path.join(root, DIST);
    if (!fs.existsSync(path.join(dist, "index.html"))) return [`${DIST} has no site: build it first (cd site && npm run build)`];
    return checkReadme(fs.readFileSync(path.join(root, "README.md"), "utf8"), dist);
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
    const problems = checkAll();
    for (const p of problems) console.log(`::error::${p}`);
    if (problems.length) process.exit(1);
    console.log("Every README link to plainday.net lands.");
}
