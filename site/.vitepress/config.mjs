// plainday.net (OBS-384): VitePress's settings. The pages are written into .pages/ by pages.mjs;
// .github/workflows/site.yml builds the site and deploys it to GitHub Pages on a merge to main.
import path from "node:path";
import { defineConfig } from "vitepress";
import { MANUAL_PATH, readManual, slugify, writeManual } from "../manual.mjs";

// The manual's menu, from its sections (OBS-385)
const { sidebar } = readManual();

// The preview rewrites the manual's pages when the manual is saved, so it follows the manual as
// it's written, wherever it is (PLAINDAY_MANUAL, manual.mjs). A new or renamed section changes the
// menu in place: VitePress's own restart leaves the server down when it runs in the background
let site;
const followManual = {
    name: "plainday-manual",
    configResolved(config) {
        site = config.vitepress?.site;
    },
    configureServer(server) {
        server.watcher.add(MANUAL_PATH);
        server.watcher.on("change", (file) => {
            if (path.resolve(file) !== MANUAL_PATH) return;
            try {
                const { sidebar: menu } = writeManual(server.config.root);
                if (!site || JSON.stringify(menu) === JSON.stringify(site.themeConfig.sidebar)) return;
                site.themeConfig.sidebar = menu;
                const data = server.moduleGraph.getModuleById("/@siteData");
                if (data) server.moduleGraph.invalidateModule(data);
                server.ws.send({ type: "full-reload" });
            } catch (err) {
                server.config.logger.error(`The manual's pages weren't rewritten: ${err.message}`);
            }
        });
    },
};

export default defineConfig({
    srcDir: ".pages",
    lang: "en-US",
    title: "Plainday",
    description: "A Markdown planner for Obsidian: tasks, projects, time tracking, invoices and calendar sync, all in plain Markdown.",
    cleanUrls: true,
    // Heading ids as GitHub makes them, so the manual's anchors on GitHub work here (manual.mjs)
    markdown: { anchor: { slugify } },
    vite: { plugins: [followManual] },
    sitemap: { hostname: "https://plainday.net" },
    head: [
        // A PNG for browsers that don't take an SVG icon, then the SVG, which the rest prefer
        ["link", { rel: "icon", href: "/favicon-32.png", sizes: "32x32", type: "image/png" }],
        ["link", { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
    ],
    themeConfig: {
        logo: { light: "/logo.svg", dark: "/logo-dark.svg", alt: "" },
        socialLinks: [{ icon: "github", link: "https://github.com/frankreporting/plainday" }],
        sidebar,
        outline: { level: [2, 3], label: "On this page" },
        // ⌘K or /, the arrow keys to choose, Enter to open; built into the site, no service
        search: { provider: "local" },
    },
});
