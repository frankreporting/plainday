// Schedule on a task nested two deep or more sends just that line, by way of its parent's own note (OBS-264): the
// real scripts on a stand-in vault, in the shapes of the sample notes, with the task checks after each step. Run
// from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { standIn, PLANNER } from "./standInVault.mjs";

const day = (d) => `${PLANNER}/days/${d}.md`;
const KO = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Outfitters 2026.md";
const CAT = "Projects/Freelance/Kestrel Outfitters 2026/Kestrel Fall Catalog/Kestrel Fall Catalog.md";
const PIN = "Projects/Freelance/Pinecrest Library Brochure/Pinecrest Library Brochure.md";
const WIRES = "Projects/Freelance/Kestrel Outfitters 2026/Draft homepage wireframes.md";
const LOG = "Projects/Freelance/Pinecrest Library Brochure/›logs/2026-09-17 Call with Rafe Oakes.md";
const W38 = `${PLANNER}/weeks/2026w38.md`;
const BLURBS = "Projects/Freelance/Kestrel Outfitters 2026/Write the category blurbs.md";
const D17 = [
    "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
    "\t- [ ] Pick a hero image for each category",
    "\t- [ ] Write the category blurbs",
    "\t\t- Imogen sent the tone guide",
    "\t\t- [ ] Draft the outerwear blurb",
    "",
].join("\n");
const NOTES = {
    [KO]: "---\ntags: [project]\n---\n",
    [CAT]: "---\ntags: [project]\n---\n## To Do\n\n- [ ] Shoot day on the 24th\n\t- [ ] Book two store staff to model the jackets\n\t\t- [ ] Ask the store manager\n- [ ] Deliver edited selects\n",
    [PIN]: "---\ntags: [project]\n---\n",
    [WIRES]: "---\ntags: [task]\nparent: \"[[Kestrel Outfitters 2026]]\"\n---\n- [ ] Export PDFs for the sign-off call\n\t- [ ] Check the mobile PDF on a phone\n\t\t- [ ] Try it on a small phone\n",
    [LOG]: "---\ntags: [log]\nparent: \"[[Pinecrest Library Brochure]]\"\n---\n## Follow-ups\n\n- [ ] Confirm the print run\n\t- [ ] Ask about paper stock\n\t\t- [ ] Get two samples\n",
    [W38]: "- [ ] Product list for the catalog shoot\n\t- [ ] Ask Imogen which jackets are in\n\t\t- She's back on Tuesday\n\t\t- [ ] Email her the list\n\t\t\t- Last year's list is in the shared folder\n- [ ] September invoices\n\n## Time Report\n\n%% time:start %%\n%% time:end %%\n",
    [day("2026-09-17")]: D17,
};
const lines = (v, path) => (v.notes()[path] ?? "").split("\n");
const idOf = (line) => line.match(/\^([a-z0-9]+)$/)[1];
const made = (v, notes = NOTES) => Object.keys(v.notes()).filter((p) => !(p in notes)).sort();
// The marks on nested lines the report lists (TimeReport.subTaskProblems), as `path:line`
const nestedMarks = (v) => {
    const tr = v.plainday.TimeReport, tasks = v.plainday.TaskIds;
    const notes = Object.entries(v.notes()).filter(([p]) => tasks.inSystem(v.app.vault.getFileByPath(p))).map(([path, text]) => ({ path, text, kind: tasks.kindOf(v.app.vault.getFileByPath(path)) }));
    return JSON.parse(JSON.stringify(tr.subTaskProblems(notes, tasks.constructor).map((l) => `${l.path}:${l.line}`)));
};
const scenario = (name, fn) => {
    for (const lag of [false, true]) test(`${name}${lag ? " (the cache a command behind)" : ""}`, () => fn({ lag }));
};

scenario("two deep from a day: through its parent's own new note, the ⋯ on the parent only; moved again; the whole task afterwards forwards the nested task in between; a project change reaches it (test plan 1 to 6)", async ({ lag }) => {
    const v = standIn({ notes: NOTES, open: day("2026-09-17"), at: 4, lag });
    assert.equal(await v.schedule("2026-09-19"), "Schedule for");
    assert.deepEqual(v.notices, [], "no notice: the line stays, and shows where it went");
    assert.deepEqual(v.asked, [], "no question");
    let d17 = lines(v, day("2026-09-17"));
    const id = idOf(d17[4]);
    assert.deepEqual(d17.slice(0, 5), [
        "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]]",
        "\t- [ ] Pick a hero image for each category",
        "\t- [ ] Write the category blurbs [[Write the category blurbs|⋯]]",
        "\t\t- Imogen sent the tone guide",
        `\t\t- [>] Draft the outerwear blurb [[2026-09-19#^${id}|9/19]] ^${id}`,
    ], "the ⋯ on the parent only, its bullet as it was");
    assert.deepEqual(made(v), [BLURBS, day("2026-09-19")].sort(), "one note made: the parent's own");
    assert.match(v.notes()[BLURBS], /parent: "\[\[Kestrel Outfitters 2026\]\]"\ndue:\n---\n/);
    assert.ok(v.notes()[BLURBS].endsWith(`---\n- [>] Draft the outerwear blurb [[2026-09-19#^${id}|9/19]] ^${id}\n`), v.notes()[BLURBS]);
    const open = `- [ ] Draft the outerwear blurb [[Kestrel Outfitters 2026|⭕]] [[Write the category blurbs#^${id}|↗]] ^${id}`;
    assert.equal(v.notes()[day("2026-09-19")].trim(), open);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), [], "the report lists neither the day's [>] line nor the parent's ⋯");

    // Moved again from its day: both its sent lines follow
    v.open(day("2026-09-19"), 0);
    assert.equal(await v.schedule("2026-09-22"), "Schedule for");
    assert.equal(v.notices.at(-1), "Moved to 9/22");
    assert.equal(v.notes()[day("2026-09-22")].trim(), open);
    const sent = `- [>] Draft the outerwear blurb [[2026-09-22#^${id}|9/22]] ^${id}`;
    assert.equal(lines(v, day("2026-09-17"))[4], `\t\t${sent}`);
    assert.ok(v.notes()[BLURBS].endsWith(`---\n${sent}\n`));
    assert.deepEqual(v.check(), []);

    // The whole task afterwards: forwarded, and so is the nested task in between, which keeps its bullet and the
    // day's [>] line under it; an open copy of it goes, with its ⋯
    v.open(day("2026-09-17"), 0);
    const said = v.notices.length;
    await v.schedule("2026-09-18");
    assert.equal(v.notices.length, said, "no notice");
    d17 = lines(v, day("2026-09-17"));
    const task = idOf(d17[0]);
    assert.deepEqual(d17.filter(Boolean), [
        `- [>] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] [[2026-09-18#^${task}|9/18]] ^${task}`,
        "\t- [>] Write the category blurbs [[Write the category blurbs|⋯]]",
        "\t\t- Imogen sent the tone guide",
        `\t\t${sent}`,
    ]);
    assert.deepEqual(lines(v, day("2026-09-18")).filter(Boolean), [
        `- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] ^${task}`,
        "\t- [ ] Pick a hero image for each category",
        "\t- [ ] Write the category blurbs [[Write the category blurbs|⋯]]",
    ]);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);

    // A project change on the task: the nested task's note moves, and the sent line on its day takes the ⭕
    v.open(day("2026-09-18"), 0);
    await v.addProjectLink(CAT);
    assert.equal(v.asked.at(-1)?.title, "Move task?");
    const moved = BLURBS.replace("Kestrel Outfitters 2026/Write", "Kestrel Outfitters 2026/Kestrel Fall Catalog/Write");
    assert.ok(v.notes()[moved] && !v.notes()[BLURBS], "the note moved into Kestrel Fall Catalog");
    assert.ok(lines(v, day("2026-09-17"))[0].endsWith(`[[Kestrel Fall Catalog|⭕]] [[2026-09-18#^${task}|9/18]] ^${task}`), "the ⭕ in its place, ahead of the forward date");
    assert.ok(lines(v, day("2026-09-18"))[0].endsWith(`[[Kestrel Fall Catalog|⭕]] ^${task}`));
    assert.equal(v.notes()[day("2026-09-22")].trim(), `- [ ] Draft the outerwear blurb [[Kestrel Fall Catalog|⭕]] [[Write the category blurbs#^${id}|↗]] ^${id}`);
    assert.ok(![...lines(v, day("2026-09-17")).slice(1), ...lines(v, day("2026-09-18")).slice(1)].some((l) => l.includes("⭕")), "no nested line has a ⭕");
    assert.deepEqual(v.check(), []);
});

scenario("a parent with a note already: no second note; Schedule on the day's [>] line two deep moves the subtask's open line; the parent scheduled afterwards keeps that line under it on its day", async ({ lag }) => {
    const notes = { ...NOTES, [BLURBS]: "---\ntags: [task]\nparent: \"[[Kestrel Outfitters 2026]]\"\ndue:\n---\n- [ ] Read the tone guide\n\n## Notes\n", [day("2026-09-17")]: D17.replace("- [ ] Write the category blurbs", "- [ ] Write the category blurbs [[Write the category blurbs|⋯]]") };
    const v = standIn({ notes, open: day("2026-09-17"), at: 4, lag });
    await v.schedule("2026-09-19");
    const id = idOf(lines(v, day("2026-09-17"))[4]);
    assert.deepEqual(made(v, notes), [day("2026-09-19")], "no note made");
    assert.ok(v.notes()[BLURBS].includes(`- [ ] Read the tone guide\n- [>] Draft the outerwear blurb [[2026-09-19#^${id}|9/19]] ^${id}\n\n## Notes\n`), v.notes()[BLURBS]);
    v.open(day("2026-09-17"), 4);
    assert.equal(await v.schedule("2026-09-22"), "Scheduled for Sat 9/19. Move it to");
    assert.equal(lines(v, day("2026-09-17"))[4], `\t\t- [>] Draft the outerwear blurb [[2026-09-22#^${id}|9/22]] ^${id}`);
    assert.ok(v.notes()[day("2026-09-22")].includes(`^${id}`) && !v.notes()[day("2026-09-19")].includes(`^${id}`));
    assert.deepEqual(v.check(), []);

    // The parent itself, one deep: through the top's note, and the day's [>] line stays under it
    v.open(day("2026-09-17"), 2);
    await v.schedule("2026-09-21");
    const d17 = lines(v, day("2026-09-17"));
    const mid = idOf(d17[2]);
    assert.deepEqual(d17.slice(0, 4), [
        "- [ ] Homepage build: category pages [[Kestrel Outfitters 2026|⭕]] [[Homepage build - category pages|⋯]]",
        "\t- [ ] Pick a hero image for each category",
        `\t- [>] Write the category blurbs [[2026-09-21#^${mid}|9/21]] [[Write the category blurbs|⋯]] ^${mid}`,
        `\t\t- [>] Draft the outerwear blurb [[2026-09-22#^${id}|9/22]] ^${id}`,
    ], "its bullet went into its own note (OBS-211); the day's [>] line stays");
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [ ] Write the category blurbs [[Kestrel Outfitters 2026|⭕]] [[Write the category blurbs|⋯]] [[Homepage build - category pages#^${mid}|↗]] ^${mid}`);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
});

scenario("from a week it comes out, through its parent's note in the Inbox, with what's under it; what's under its parent stays", async ({ lag }) => {
    const v = standIn({ notes: NOTES, open: W38, at: 3, lag });
    await v.schedule("2026-09-24");
    const ASK = "Inbox/Ask Imogen which jackets are in.md";
    const id = idOf(lines(v, ASK).find((l) => l.includes("Email her")));
    assert.ok(v.notes()[W38].startsWith("- [ ] Product list for the catalog shoot\n\t- [ ] Ask Imogen which jackets are in [[Ask Imogen which jackets are in|⋯]]\n\t\t- She's back on Tuesday\n- [ ] September invoices\n"), v.notes()[W38]);
    assert.ok(v.notes()[ASK].endsWith(`---\n- [>] Email her the list [[2026-09-24#^${id}|9/24]] ^${id}\n\t- Last year's list is in the shared folder\n`), v.notes()[ASK]);
    assert.equal(v.notes()[day("2026-09-24")].trim(), `- [ ] Email her the list [[Ask Imogen which jackets are in#^${id}|↗]] ^${id}`);
    assert.equal(v.notices.at(-1), "Moved to 9/24, by way of Ask Imogen which jackets are in");
    assert.deepEqual(v.check(), []);
});

scenario("in a project note, a task note and a log it stays under its parent as [>], no note is made, and the day links back; the task scheduled afterwards forwards the nested task in between (test plan 7)", async ({ lag }) => {
    let v = standIn({ notes: NOTES, open: CAT, at: 7, lag });
    await v.schedule("2026-09-23");
    let id = idOf(lines(v, CAT)[7]);
    assert.deepEqual(lines(v, CAT).slice(5, 8), ["- [ ] Shoot day on the 24th", "\t- [ ] Book two store staff to model the jackets", `\t\t- [>] Ask the store manager [[2026-09-23#^${id}|9/23]] ^${id}`]);
    assert.equal(v.notes()[day("2026-09-23")].trim(), `- [ ] Ask the store manager [[Kestrel Fall Catalog#^${id}|⭕]] ^${id}`);
    assert.deepEqual(made(v), [day("2026-09-23")], "no note made");
    assert.deepEqual(v.notices, []);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
    // The task at the top, sent afterwards: the sent line never leaves the note, so its parent is forwarded
    v.open(CAT, 5);
    await v.schedule("2026-09-24");
    const top = idOf(lines(v, CAT)[5]);
    assert.deepEqual(lines(v, CAT).slice(5, 8), [`- [>] Shoot day on the 24th [[2026-09-24#^${top}|9/24]] ^${top}`, "\t- [>] Book two store staff to model the jackets", `\t\t- [>] Ask the store manager [[2026-09-23#^${id}|9/23]] ^${id}`]);
    assert.deepEqual(lines(v, day("2026-09-24")).filter(Boolean), [`- [ ] Shoot day on the 24th [[Kestrel Fall Catalog#^${top}|⭕]] ^${top}`, "\t- [ ] Book two store staff to model the jackets"]);
    assert.equal(v.notes()[day("2026-09-23")].trim(), `- [ ] Ask the store manager [[Kestrel Fall Catalog#^${id}|⭕]] ^${id}`);
    assert.deepEqual(v.check(), []);

    v = standIn({ notes: NOTES, open: WIRES, at: 6, lag });
    await v.schedule("2026-09-23");
    id = idOf(lines(v, WIRES)[6]);
    assert.deepEqual(lines(v, WIRES).slice(4, 7), ["- [ ] Export PDFs for the sign-off call", "\t- [ ] Check the mobile PDF on a phone", `\t\t- [>] Try it on a small phone [[2026-09-23#^${id}|9/23]] ^${id}`]);
    assert.equal(v.notes()[day("2026-09-23")].trim(), `- [ ] Try it on a small phone [[Kestrel Outfitters 2026|⭕]] [[Draft homepage wireframes#^${id}|↗]] ^${id}`);
    assert.deepEqual(made(v), [day("2026-09-23")]);
    assert.deepEqual(v.notices, []);
    assert.deepEqual(v.check(), []);

    v = standIn({ notes: NOTES, open: LOG, at: 8, lag });
    await v.schedule("2026-09-23");
    id = idOf(lines(v, LOG)[8]);
    assert.equal(lines(v, LOG)[8], `\t\t- [>] Get two samples [[2026-09-23#^${id}|9/23]] ^${id}`);
    assert.equal(v.notes()[day("2026-09-23")].trim(), `- [ ] Get two samples [[Pinecrest Library Brochure|⭕]] [[2026-09-17 Call with Rafe Oakes#^${id}|↗]] ^${id}`);
    assert.deepEqual(made(v), [day("2026-09-23")]);
    assert.deepEqual(v.check(), []);
});

scenario("under a task nested under an event: through that task's own note, a task note in the event's project; under an event nested under a task, the whole task moves", async ({ lag }) => {
    const D = day("2026-09-15");
    let notes = { ...NOTES, [D]: "- [<] 1:00pm\tCall with Rafe Oakes [[Pinecrest Library Brochure|⭕]] ^e-ygtclj\n\t- [ ] Confirm the print run\n\t\t- [ ] Ask about paper stock\n" };
    let v = standIn({ notes, open: D, at: 2, lag });
    await v.schedule("2026-09-21");
    const RUN = "Projects/Freelance/Pinecrest Library Brochure/Confirm the print run.md";
    const d15 = lines(v, D);
    const id = idOf(d15[2]);
    assert.deepEqual(d15.slice(0, 3), ["- [<] 1:00pm\tCall with Rafe Oakes [[Pinecrest Library Brochure|⭕]] ^e-ygtclj", "\t- [ ] Confirm the print run [[Confirm the print run|⋯]]", `\t\t- [>] Ask about paper stock [[2026-09-21#^${id}|9/21]] ^${id}`], "the event gets no log");
    assert.deepEqual(made(v, notes), [RUN, day("2026-09-21")].sort());
    assert.match(v.notes()[RUN], /tags:\n {2}- task\nparent: "\[\[Pinecrest Library Brochure\]\]"/);
    assert.equal(v.notes()[day("2026-09-21")].trim(), `- [ ] Ask about paper stock [[Pinecrest Library Brochure|⭕]] [[Confirm the print run#^${id}|↗]] ^${id}`);
    assert.deepEqual(v.check(), []);

    notes = { ...NOTES, [D]: "- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]]\n\t- [<] 2:00pm\tReview call\n\t\t- [ ] Send the notes\n" };
    v = standIn({ notes, open: D, at: 2, lag });
    await v.schedule("2026-09-18");
    assert.equal(v.notes()[D].trim(), "");
    assert.equal(v.notes()[day("2026-09-18")].trim(), "- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]]\n\t- [<] 2:00pm\tReview call\n\t\t- [ ] Send the notes");
    assert.deepEqual(made(v, notes), [day("2026-09-18")], "no note made");
});

scenario("three deep, from a bullet under it: through its direct parent's note, its open nested task along and its notes under its line there; then each task above it is forwarded in turn", async ({ lag }) => {
    const D = day("2026-09-15");
    const notes = { ...NOTES, [D]: "- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]]\n\t- [ ] Lights\n\t\t- [ ] Rent the stands\n\t\t\t- [ ] Call the rental shop\n\t\t\t\t- Ask for the weekend rate\n\t\t\t\t- [ ] Check their hours\n\t\t\t\t- [x] Find their number\n" };
    const v = standIn({ notes, open: D, at: 4, lag });
    await v.schedule("2026-09-18");
    const STANDS = "Projects/Freelance/Kestrel Outfitters 2026/Rent the stands.md";
    let d15 = lines(v, D).filter(Boolean);
    const id = idOf(d15[3]);
    const call = `\t\t\t- [>] Call the rental shop [[2026-09-18#^${id}|9/18]] ^${id}`;
    assert.deepEqual(d15, ["- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]]", "\t- [ ] Lights", "\t\t- [ ] Rent the stands [[Rent the stands|⋯]]", call, "\t\t\t\t- [x] Find their number"]);
    assert.ok(v.notes()[STANDS].endsWith(`---\n${call.trim()}\n\t- Ask for the weekend rate\n`), v.notes()[STANDS]);
    assert.equal(v.notes()[day("2026-09-18")].trim(), `- [ ] Call the rental shop [[Kestrel Outfitters 2026|⭕]] [[Rent the stands#^${id}|↗]] ^${id}\n\t- [ ] Check their hours`);
    assert.deepEqual(made(v, notes), [STANDS, day("2026-09-18")].sort());
    assert.deepEqual(v.check(), []);

    // Lights, one deep: sent through the top's note; Rent the stands under it is forwarded, not carried off
    v.open(D, 1);
    await v.schedule("2026-09-19");
    d15 = lines(v, D).filter(Boolean);
    const lights = idOf(d15[1]);
    assert.deepEqual(d15, ["- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]] [[Shoot prep|⋯]]", `\t- [>] Lights [[2026-09-19#^${lights}|9/19]] ^${lights}`, "\t\t- [>] Rent the stands [[Rent the stands|⋯]]", call, "\t\t\t\t- [x] Find their number"]);
    assert.equal(v.notes()[day("2026-09-19")].trim(), `- [ ] Lights [[Kestrel Outfitters 2026|⭕]] [[Shoot prep#^${lights}|↗]] ^${lights}\n\t- [ ] Rent the stands [[Rent the stands|⋯]]`);
    assert.deepEqual(v.check(), []);

    // The top: forwarded, with every line under it as it is
    v.open(D, 0);
    await v.schedule("2026-09-20");
    d15 = lines(v, D).filter(Boolean);
    const top = idOf(d15[0]);
    assert.deepEqual(d15.slice(1), [`\t- [>] Lights [[2026-09-19#^${lights}|9/19]] ^${lights}`, "\t\t- [>] Rent the stands [[Rent the stands|⋯]]", call, "\t\t\t\t- [x] Find their number"]);
    assert.equal(v.notes()[day("2026-09-20")].trim(), `- [ ] Shoot prep [[Kestrel Outfitters 2026|⭕]] [[Shoot prep|⋯]] ^${top}`);
    assert.deepEqual(v.check(), []);
    assert.deepEqual(nestedMarks(v), []);
});

scenario("a parent's note Schedule doesn't write in, and a name another note has, cancelled: nothing changes", async ({ lag }) => {
    const REF = "Reference/Write the category blurbs.md";
    let notes = { ...NOTES, [REF]: "# Blurbs\n", [day("2026-09-17")]: D17.replace("- [ ] Write the category blurbs", "- [ ] Write the category blurbs [[Write the category blurbs|⋯]]") };
    let v = standIn({ notes, open: day("2026-09-17"), at: 4, lag });
    let before = v.notes();
    assert.equal(await v.schedule("2026-09-19"), null, "no date box");
    assert.match(v.notices.at(-1), /^This task's note Write the category blurbs is outside the Projects and Inbox folders/);
    assert.deepEqual(v.notes(), before);

    notes = { ...NOTES, "Projects/Household/Household.md": "---\ntags: [area]\n---\n", "Projects/Household/Write the category blurbs.md": "---\ntags: [task]\nparent: \"[[Household]]\"\n---\n" };
    v = standIn({ notes, open: day("2026-09-17"), at: 4, lag });
    before = v.notes();
    v.answering(null, null);
    await v.schedule("2026-09-19");
    assert.equal(v.asked.length, 1, "Add note's question");
    assert.equal(v.asked[0].title, "A note with this name already exists");
    assert.deepEqual(v.notes(), before);
});

scenario("a task forwarded with a nested task in between comes back to its day: the nested task is open again on its own line, not twice (review)", async ({ lag }) => {
    for (const back of ["schedule", "done"]) {
        const v = standIn({ notes: NOTES, open: day("2026-09-17"), at: 4, lag });
        await v.schedule("2026-09-19");
        const id = idOf(lines(v, day("2026-09-17"))[4]);
        v.open(day("2026-09-17"), 0);
        await v.schedule("2026-09-18");
        if (back === "schedule") {
            v.open(day("2026-09-18"), 0);
            await v.schedule("2026-09-17");
            assert.equal(v.notices.at(-1), "Reopened on 9/17");
        } else {
            v.open(day("2026-09-17"), 0);
            await v.click({ answer: "Mark done" });
        }
        const d17 = lines(v, day("2026-09-17")).filter(Boolean);
        assert.match(d17[0], back === "schedule" ? /^- \[ \] Homepage build: category pages / : /^- \[x\] Homepage build: category pages /);
        assert.deepEqual(d17.slice(1), [
            "\t- [ ] Write the category blurbs [[Write the category blurbs|⋯]]",
            "\t\t- Imogen sent the tone guide",
            `\t\t- [>] Draft the outerwear blurb [[2026-09-19#^${id}|9/19]] ^${id}`,
            "\t- [ ] Pick a hero image for each category",
        ], back);
        assert.equal(v.notes()[day("2026-09-18")].trim(), "");
        assert.deepEqual(v.check(), []);
    }
});

test("Schedule.putUnder: an incoming open line takes the place of its [>] line with the same text, at any depth; anything else goes after what's there", () => {
    const S = standIn({ notes: NOTES, open: day("2026-09-17"), at: 0 }).plainday.Schedule.constructor;
    const sent = "- [>] Sent [[2026-09-19#^abc123|9/19]] ^abc123";
    const ls = ["- [ ] Top", "\t- [>] A [[A|⋯]]", "\t\t- a note", "\t\t- [>] A1", `\t\t\t${sent}`, "\t- [>] By hand", "- [ ] Next"];
    S.putUnder(ls, 0, ["\t- [/] A [[A|⋯]]", "\t\t- [ ] A1", "\t\t\t- [ ] A1a", "\t\t- [ ] A2", "\t- [ ] B", "\t- [ ] By hand, edited"], "", "");
    assert.deepEqual(ls, ["- [ ] Top", "\t- [/] A [[A|⋯]]", "\t\t- a note", "\t\t- [ ] A1", `\t\t\t${sent}`, "\t\t\t- [ ] A1a", "\t\t- [ ] A2", "\t- [>] By hand", "\t- [ ] B", "\t- [ ] By hand, edited", "- [ ] Next"]);
});

test("Schedule.openSteps: an open nested task whose nest holds a sent line is split, at any depth; with time under it, it stays whole; ending in an ID, or in a week, it goes whole", () => {
    const S = standIn({ notes: NOTES, open: day("2026-09-17"), at: 0 }).plainday.Schedule.constructor;
    const sent = "- [>] Sent [[2026-09-19#^abc123|9/19]] ^abc123";
    const nest = ["- [ ] Top", "\t- [ ] A", "\t\t- a note", "\t\t- [ ] A1", `\t\t\t${sent}`, "\t\t\t- [ ] A1a", "\t\t- [ ] A2", "\t- [ ] B", "\t\t- [ ] B1"];
    const plain = ({ go, split }) => ({ go: [...go], split: [...split] });
    assert.deepEqual(plain(S.openSteps(nest, 0, 8, "day")), { go: [1, 3, 5, 6, 7, 8], split: [1, 3] });
    assert.deepEqual(plain(S.openSteps(nest, 0, 8, "other")), { go: [1, 3, 5, 6, 7, 8], split: [1, 3] });
    assert.deepEqual(plain(S.openSteps(nest, 0, 8)), { go: [1, 2, 3, 4, 5, 6, 7, 8], split: [] }, "a week holds no sent line");
    assert.deepEqual(plain(S.openSteps([...nest.slice(0, 4), "\t\t\t- 9:00am - 9:30am", ...nest.slice(4)], 0, 9, "day")), { go: [8, 9], split: [] }, "time under A keeps all of it");
    const own = nest.map((l, i) => (i === 1 ? "\t- [ ] A ^own123" : l));
    assert.deepEqual(plain(S.openSteps(own, 0, 8, "day")), { go: [1, 2, 3, 4, 5, 6, 7, 8], split: [] }, "a subtask open under its task again goes whole, as before");
    assert.equal(S.holdsSent(nest, 1, 6), true);
    assert.equal(S.holdsSent(["- [ ] A", "\t- [x] done ^abc123", "\t- [>] by hand"], 0, 2), false, "only a line with a forward date and an ID");
    assert.equal(S.leftSent("\t- [/] A [[A|⋯]]\r"), "\t- [>] A [[A|⋯]]\r");
});
