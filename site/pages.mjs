// Writes the site's pages into .pages/, VitePress's source folder (srcDir in .vitepress/config.mjs),
// which git ignores: the home page from home.mjs, the manual's pages and their images from the
// notes in Docs/ (manual.mjs, OBS-385, OBS-407), and the files in .vitepress/public/ (the logo and
// the favicons), which VitePress serves from the source folder's public/. Both are kept in dot
// folders, which Obsidian skips, so the dev and demo vaults show none of the site's files.
// `npm run build` and `npm run dev` run this first; the preview then rewrites the manual's pages
// as their notes change (config.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { home } from "./home.mjs";
import { writeManual } from "./manual.mjs";

const site = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(site, ".pages");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
fs.cpSync(path.join(site, ".vitepress", "public"), path.join(out, "public"), { recursive: true });
const { pages } = writeManual(out);
// The home page, its button to the contents' first page; JSON is YAML, so the frontmatter needs no
// YAML writer
fs.writeFileSync(path.join(out, "index.md"), `---\n${JSON.stringify(home(pages[0].path), null, 2)}\n---\n`);
