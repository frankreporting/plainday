// Obsidian's link lookups for the tests' stand-in vaults, as Obsidian 1.15.1's metadata cache has them (OBS-343),
// over `files()`, the vault's files ({ path, basename, extension }; no extension means a note):
//   - getFirstLinkpathDest(linkpath): the note a link finds. A bare name finds a note of that name in any case:
//     the only one, the one at the top of the vault when several share it, else the one closest to the top. A
//     path finds the note at that path, else one whose path ends with it.
//   - fileToLinktext(file, "", true): with the default New link format (`format()` "shortest"), the note's name
//     when a link by its name finds only it, else its path without .md; with "absolute" or "relative" (from the
//     top of the vault, as Plainday asks), its path without .md.
// Notes are told apart by path, since a stand-in may make a new object for a note each time it's asked.

/**
 * @param {() => { path: string, basename: string, extension?: string }[]} files
 * @param {() => "shortest" | "absolute" | "relative"} [format]
 */
export function obsidianLinks(files, format = () => "shortest") {
    const notes = () => files().filter((f) => (f.extension ?? "md") === "md");
    const top = (a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path);
    const dests = (linkpath) => {
        const want = `${linkpath.trim()}.md`.toLowerCase();
        const name = want.split("/").pop();
        const all = notes().filter((f) => `${f.basename}.md`.toLowerCase() === name);
        if (want === name && all.length === 1) return all;
        const exact = all.filter((f) => f.path.toLowerCase() === want);
        if (exact.length) return exact;
        return all.filter((f) => f.path.toLowerCase().endsWith(`/${want}`)).sort(top);
    };
    return {
        getFirstLinkpathDest: (linkpath) => dests(linkpath.split("#")[0])[0] ?? null,
        fileToLinktext: (file, source = "", omitMd = true) => {
            const path = omitMd ? file.path.replace(/\.md$/, "") : file.path;
            if (format() !== "shortest") return path;
            const found = dests(file.basename);
            return found.length === 1 && found[0].path === file.path ? (omitMd ? file.basename : `${file.basename}.md`) : path;
        },
    };
}
