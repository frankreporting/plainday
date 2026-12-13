// plainday.net's home page (OBS-384): VitePress's home layout, as the page's frontmatter. pages.mjs
// writes it into the generated page, since nothing under site/ is committed as Markdown: Obsidian
// would show it as a note in the dev and demo vaults. The words come from the README's opening.
export const INSTALL = "https://community.obsidian.md/plugins/plainday";
// The repository, for the button below and the header's GitHub icon (config.mjs)
export const REPOSITORY = "https://github.com/frankreporting/plainday";

// The page, with its button to the manual's first page on the site (OBS-385), and one to the
// repository (OBS-409). VitePress opens a button's link to another site in a new tab
export const home = (manual) => ({
    layout: "home",
    hero: {
        name: "Plainday",
        text: "A Markdown planner for Obsidian",
        tagline: "Track tasks, projects and events entirely in Markdown. Plainday turns your plain-text timestamps into timesheets and invoices, and syncs your calendars into your daily notes.",
        // A daily note in the demo vault (OBS-402), tilted with its shadow baked in, at 2x; the
        // logo stays in the header. style.css sizes it, since VitePress's spot is a small square
        image: {
            light: "/screenshot-light.png",
            dark: "/screenshot-dark.png",
            alt: "A daily note in Plainday: the day's events above its tasks, each line ending in its project, due date and note",
        },
        actions: [
            { theme: "brand", text: "Install", link: INSTALL },
            { theme: "alt", text: "Read the manual", link: manual },
            { theme: "alt", text: "View on GitHub", link: REPOSITORY },
        ],
    },
});
