// plainday.net (OBS-384): VitePress's settings. The pages are written into .pages/ by pages.mjs;
// .github/workflows/site.yml builds the site and deploys it to GitHub Pages on a merge to main.
import { defineConfig } from "vitepress";

export default defineConfig({
    srcDir: ".pages",
    lang: "en-US",
    title: "Plainday",
    description: "A Markdown planner for Obsidian: tasks, projects, time tracking, invoices and calendar sync, all in plain Markdown.",
    cleanUrls: true,
    sitemap: { hostname: "https://plainday.net" },
    head: [
        // A PNG for browsers that don't take an SVG icon, then the SVG, which the rest prefer
        ["link", { rel: "icon", href: "/favicon-32.png", sizes: "32x32", type: "image/png" }],
        ["link", { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
    ],
    themeConfig: {
        logo: { light: "/logo.svg", dark: "/logo-dark.svg", alt: "" },
        socialLinks: [{ icon: "github", link: "https://github.com/frankreporting/plainday" }],
    },
});
