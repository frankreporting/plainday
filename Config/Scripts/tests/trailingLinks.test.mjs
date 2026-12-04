// Tests for plugin/src/startup/trailingLinks.js. Run from the vault root:
//   node --test "Config/Scripts/tests/*.test.mjs"
// Only the text rules are pure; the editor extension and its CSS, in styles.css, are checked in a dev vault,
// except the hover on a moved link (OBS-377), tested here with stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { classScript } from "../../../plugin/classShape.mjs";
import { periodicNames } from "./dayNames.mjs";

const here = new URL(".", import.meta.url);
// The layout, in Plainday's styles.css (OBS-200; a style element the script added until then)
const CSS = fs.readFileSync(new URL("../../../styles.css", import.meta.url), "utf8");
const TrailingLinks = vm.runInContext(classScript("trailingLinks.js") + "\n;TrailingLinks", vm.createContext({ plainday: { PeriodicNotes: periodicNames() } }));
// Values made in the script's own context, as plain ones this file can compare
const plain = (x) => JSON.parse(JSON.stringify(x));
const kinds = (line) => plain(TrailingLinks.trail(line)?.links.map((l) => l.kind) ?? null);
const at = (line, s) => line.indexOf(s);

// ---------------------------------------------------------------- trail

test("trail: a task's 🚩 and note link are the run, in line order", () => {
    const line = "- [ ] Draft the proposal [[2026-09-30|🚩 9/30]] [[Draft the proposal|⋯]]";
    const t = TrailingLinks.trail(line);
    assert.deepEqual(plain(t.links.map((l) => [l.kind, l.target])), [["due", "2026-09-30"], ["note", "Draft the proposal"]]);
    assert.equal(t.runFrom, at(line, "[[2026"));
    assert.equal(t.runTo, line.length);
    assert.equal(t.textEnd, at(line, " [[2026"), "the text ends before the space ahead of the run");
    assert.equal(t.bodyFrom, "- [ ] ".length);
    assert.equal(line.slice(t.links[0].from, t.links[0].to), "[[2026-09-30|🚩 9/30]]");
});

test("trail: an event's log and project links, with the ℹ️ left in the text", () => {
    const line = "- [<] 10:00am\tKickoff call ℹ️ [[2026-09-27 Kickoff call|⋯]] [[Kestrel Outfitters 2026|⭕]]";
    const t = TrailingLinks.trail(line);
    assert.deepEqual(plain(t.links.map((l) => l.kind)), ["note", "project"]);
    assert.equal(line.slice(t.bodyFrom, t.textEnd), "10:00am\tKickoff call ℹ️");
});

test("trail: every system symbol, with or without U+FE0F; ⋯ is the line's own note and ↗ the note it was sent from (OBS-208)", () => {
    assert.deepEqual(kinds("- [ ] A [[N|⋯]]"), ["note"]);
    assert.deepEqual(kinds("- [ ] A [[S|↗]]"), ["from"]);
    assert.deepEqual(kinds("- [ ] A [[S|↗\uFE0F]]"), ["from"]);
    // The marks before OBS-208, and a typed …, are ordinary links now: no run
    for (const old of ["🗒️", "🗒", "🔗", "…"]) assert.deepEqual(kinds(`- [ ] A [[N|${old}]]`), null, old);
    // ↗ comes after the ⋯, last in the run, so End goes past it as past the rest
    const sent = "- [ ] A [[P|⭕]] [[N|⋯]] [[S|↗]] ^abc123";
    assert.deepEqual(kinds(sent), ["project", "note", "from"]);
    assert.equal(TrailingLinks.trail(sent).runTo, sent.indexOf(" ^abc123"));
    assert.deepEqual(kinds("- [ ] A [[P|⭕]]"), ["project"]);
    assert.deepEqual(kinds("- [ ] A [[P|⭕️]]"), ["project"]);
    assert.deepEqual(kinds("- [ ] A [[H|🗃️]]"), ["area"]);
    assert.deepEqual(kinds("- [ ] A [[H|🗃]]"), ["area"]);
    assert.deepEqual(kinds("- [ ] A [[2026-12-31|🚩 12/31]] [[P|⭕]] [[N|⋯]]"), ["due", "project", "note"]);
});

test("trail: ordinary links stay in the text, even at the end of a line", () => {
    assert.equal(TrailingLinks.trail("- [ ] Call [[Rafe Oakes]]"), null);
    assert.equal(TrailingLinks.trail("- [ ] Read [[Some note|the brief]]"), null);
    assert.equal(TrailingLinks.trail("- [<] 3:00pm\t[[2026-09-27 Printer call|Printer call]]"), null, "an old event title wrapped in its log link");
    assert.equal(TrailingLinks.trail("- [ ] Flag it [[2026-09-30|🚩]]"), null, "a 🚩 without its date isn't DueDate's");
    const line = "- [ ] Call [[Rafe Oakes]] about it [[Shot list|⋯]]";
    const t = TrailingLinks.trail(line);
    assert.deepEqual(plain(t.links.map((l) => l.kind)), ["note"], "only the note link moves");
    assert.equal(line.slice(t.bodyFrom, t.textEnd), "Call [[Rafe Oakes]] about it");
});

test("trail: a system link in the middle of the text isn't a run", () => {
    assert.equal(TrailingLinks.trail("- [ ] A link [[Kestrel|⭕]] in the middle"), null);
});

test("trail: only task and event lines", () => {
    assert.equal(TrailingLinks.trail("- Plain bullet [[P|⭕]]"), null);
    assert.equal(TrailingLinks.trail("Some text [[P|⭕]]"), null);
    assert.equal(TrailingLinks.trail("## Heading [[P|⭕]]"), null);
    assert.deepEqual(kinds("\t- [ ] Nested [[N|⋯]]"), ["note"]);
    assert.deepEqual(kinds("    * [x] Spaces and a star [[N|⋯]]"), ["note"]);
    assert.deepEqual(kinds("- [>] Forwarded [[N|⋯]]"), ["note"]);
});

test("trail: trailing spaces aren't part of the run, and a heading in the link is kept", () => {
    const line = "- [ ] Pay the invoice [[2026-09-30|🚩 9/30]] ";
    assert.equal(TrailingLinks.trail(line).runTo, line.length - 1);
    assert.equal(TrailingLinks.trail("- [ ] A [[Note#Part|⋯]]").links[0].target, "Note#Part");
});

test("trail: a line that is only a run has no text", () => {
    const t = TrailingLinks.trail("- [ ] [[Note|⋯]]");
    assert.deepEqual(plain(t.links.map((l) => l.kind)), ["note"]);
    assert.ok(t.textEnd <= t.bodyFrom);
});

test("trail: a block ID after the links doesn't hide them, and isn't part of the run (OBS-185)", () => {
    const line = "- [ ] Book the photographer [[Kestrel|⭕]] [[Book it|⋯]] ^k3x9m2";
    const t = TrailingLinks.trail(line);
    assert.deepEqual(kinds(line), ["project", "note"]);
    assert.equal(t.runTo, at(line, " ^k3x9m2"), "the run ends before the ID");
});

test("trail: a forward date is a link to a periodic note's line, drawn with the run as its date (OBS-185)", () => {
    assert.deepEqual(kinds("- [>] Book it [[2026-10-01|🚩 10/1]] [[2026-10-08#^k3x9m2|10/8]] ^k3x9m2"), ["due", "forward"]);
    assert.deepEqual(kinds("- [>] Book it [[Reference/Planner/months/2026-10#^k3x9m2|Oct. 2026]] ^k3x9m2"), ["forward"]);
    assert.deepEqual(kinds("- [>] Book it [[2026w41#^k3x9m2|Wk of 10/4]] [[Kestrel|⭕]] ^k3x9m2"), ["forward", "project"]);
    assert.deepEqual(plain(TrailingLinks.trail("- [>] Book it [[2026-10-08#^k3x9m2|10/8]] ^k3x9m2").links.map((l) => l.alias)), ["10/8"], "the pill shows just the date");
    assert.deepEqual(kinds("- [>] Book it [[2026-10-08#^k3x9m2|➡️ 10/8]] ^k3x9m2"), ["forward"], "one written with a ➡️ is still one");
    assert.equal(TrailingLinks.trail("- [>] Book it [[Brief#^k3x9m2|see]] ^k3x9m2"), null, "a block link to another note isn't");
    assert.equal(TrailingLinks.trail("- [>] Book it [[2026-10-08|10/8]]"), null, "nor a day link without a line's ID");
    assert.equal(TrailingLinks.trail("- [ ] Follow up on [[2026-09-15#^abc123|the call]] ^q1w2e3"), null, "nor a block link of your own to a day's line, whose alias isn't a date");
});

test("trail: past a hand-made ID too, and an ID with no links before it isn't a run (OBS-185)", () => {
    assert.deepEqual(kinds("- [ ] Book it [[Kestrel|⭕]] ^Ab3-x9"), ["project"]);
    assert.equal(TrailingLinks.trail("- [ ] Book it ^k3x9m2"), null);
    const line = "- [ ] Book it [[Kestrel|⭕]] ^k3x9m2 ";
    assert.equal(TrailingLinks.trail(line).textEnd, at(line, " [["));
});

test("CSS: the forward date sits after the due date, faint (OBS-185)", () => {
    assert.match(CSS, /\.pm-trail-due \{ order: 2; \}/);
    assert.match(CSS, /\.pm-trail-forward \{ order: 3; \}/);
    assert.match(CSS, /\.pm-trail-forward :is\(\.cm-hmd-internal-link, \.cm-underline\) \{ color: var\(--text-faint\); \}/);
});

test("CSS: the ⋯ and then the ↗ are drawn last, at the edge after the due and forward dates (OBS-208, Brian 2026-10-28)", () => {
    assert.match(CSS, /:is\(\.pm-trail-note, \.pm-trail-from\) \{ order: 4; \}/);
});

test("CSS: a shown task ID comes last in the run, after the links (OBS-185)", () => {
    assert.match(CSS, /\.pm-trail-run > \.pm-trail-id \{ order: 5;/);
});

test("CSS: the links are positioned, so they take the pointer in front of the room the last word keeps (OBS-330)", () => {
    // A float paints and hit-tests behind its row's text, and the last word's padding reaches under the
    // first links once the text ends past the row's middle. Positioned, the run comes in front; while a
    // link is open for editing the run is inline markdown again, as before.
    assert.match(CSS, /& \.pm-trail-run \{\s*position: relative;\s*float: right;/);
    assert.match(CSS, /& \.cm-line\.pm-trail-line\.pm-trail-open \{[\s\S]*?& \.pm-trail-run \{[^}]*position: static;[^}]*\}/);
    assert.doesNotMatch(CSS, /& \.pm-trail-run \{[^}]*z-index/, "no z-index, so it makes no stacking context of its own");
});

// ---------------------------------------------------------------- blockId

test("blockId: where a task line's ID sits, the space before it included", () => {
    const line = "- [ ] Book it ^k3x9m2";
    assert.deepEqual(plain(TrailingLinks.blockId(line)), { from: at(line, " ^k3x9m2"), to: line.length });
    assert.equal(TrailingLinks.blockId("- [ ] Book it ^k3x9m2 later"), null);
});

test("blockId: strict takes only an ID of six letters or digits, the one that's hidden (OBS-185)", () => {
    assert.ok(TrailingLinks.blockId("- [ ] Book it ^k3x9m2", { strict: true }));
    assert.ok(TrailingLinks.blockId("- [ ] Book it ^K3x9M2", { strict: true }), "either case");
    assert.equal(TrailingLinks.blockId("- [ ] Book it ^3", { strict: true }), null, "a typed ^3 stays text");
    assert.equal(TrailingLinks.blockId("- [ ] Book it ^Ab3-x9", { strict: true }), null, "a hand-made ID with a dash");
    assert.ok(TrailingLinks.blockId("- [<] 9:00am\tStandup [[Kestrel Outfitters 2026|⭕]] ^e-q7m2xk", { strict: true }), "an event line's ID (OBS-275)");
    assert.equal(TrailingLinks.blockId("- [ ] Book it ^e-q7m2", { strict: true }), null, "only with six after the e-");
    assert.ok(TrailingLinks.blockId("- [ ] Book it ^Ab3-x9"), "but any ID ends the search for the run");
    const spaced = "- [ ] Book it ^k3x9m2  ";
    assert.deepEqual(plain(TrailingLinks.blockId(spaced, { strict: true })), { from: at(spaced, " ^"), to: spaced.length - 2 }, "spaces after it aren't part of it");
});

// ---------------------------------------------------------------- textEnd, endStop

test("textEnd: where the text stops, ahead of the links and the ID (OBS-221)", () => {
    const linked = "- [ ] Send final copy [[Pinecrest|⭕]] [[Write copy#^p7d2qe|↗]] ^p7d2qe";
    assert.equal(TrailingLinks.textEnd(linked), at(linked, " [[Pinecrest"));
    const id = "- [ ] Plain task ^p7d2qe";
    assert.equal(TrailingLinks.textEnd(id), at(id, " ^"), "an ID and no links");
    const event = "- [<] 10:00am\tKickoff call ℹ️ [[Kickoff call|⋯]] [[Kestrel|⭕]]";
    assert.equal(TrailingLinks.textEnd(event), at(event, " [[Kickoff"), "an event line");
    // An event line ends in its event's ID since OBS-275: the text ends before the ⭕, the ℹ️ is text
    const synced = "- [<] 9:30am\tKestrel standup ℹ️ [[Kestrel Outfitters 2026|⭕]] ^q7m2xk";
    assert.equal(TrailingLinks.textEnd(synced), at(synced, " [[Kestrel"), "a synced event line, ⭕ and ID");
    const bare = "- [<] 9:30am\tKestrel standup ^q7m2xk";
    assert.equal(TrailingLinks.textEnd(bare), at(bare, " ^"), "a synced event line with only its ID");
});

test("textEnd: a line with nothing trailing has none, so End is left to Obsidian (OBS-221)", () => {
    for (const line of ["", "Plain text", "- Plain bullet", "- Plain bullet [[P|⭕]]", "- [ ] A task", "- [ ] A task [[Rafe Oakes]]", "- [ ] Book it ^3", "- [ ] Book it ^Ab3-x9"]) {
        assert.equal(TrailingLinks.textEnd(line), null, line);
    }
});

test("textEnd: a task with no text yet ends right after its checkbox, where the cursor rests (OBS-221)", () => {
    assert.equal(TrailingLinks.textEnd("- [ ] [[Kestrel|⭕]]"), "- [ ] ".length);
    assert.equal(TrailingLinks.textEnd("- [ ] ^k3x9m2"), "- [ ] ".length);
    assert.equal(TrailingLinks.textEnd("\t- [ ] [[Kestrel|⭕]] ^k3x9m2"), "\t- [ ] ".length);
});

test("endStop: the first press stops at the end of the text, a second goes to the end of the line (OBS-221)", () => {
    const line = "- [ ] Send final copy [[Pinecrest|⭕]] ^p7d2qe";
    const textEnd = at(line, " [[");
    assert.equal(TrailingLinks.endStop(line, at(line, "final")), textEnd, "in the text");
    assert.equal(TrailingLinks.endStop(line, "- [ ] ".length), textEnd, "at the start of the text");
    assert.equal(TrailingLinks.endStop(line, textEnd), line.length, "at the end of the text");
    assert.equal(TrailingLinks.endStop(line, at(line, "⭕")), line.length, "inside the links");
    assert.equal(TrailingLinks.endStop(line, line.length), line.length, "already at the end of the line");
});

test("endStop: a line with an ID and no links stops before the ID (OBS-221)", () => {
    const line = "- [ ] Plain task ^p7d2qe";
    assert.equal(TrailingLinks.endStop(line, at(line, "task")), at(line, " ^"));
    assert.equal(TrailingLinks.endStop(line, at(line, " ^")), line.length);
});

test("endStop: on a task with no text yet the first press goes to the end of the line, with nothing to stop at first (OBS-221)", () => {
    const line = "- [ ] [[Kestrel|⭕]]";
    assert.equal(TrailingLinks.endStop(line, "- [ ] ".length), line.length);
});

test("endStop: no stop on a line with nothing trailing (OBS-221)", () => {
    assert.equal(TrailingLinks.endStop("- [ ] A task", 3), null);
});

test("endStop: on an upper row of a line that wraps, the row's end comes first, so End is left to Obsidian (OBS-221)", () => {
    const line = "- [ ] Send final copy [[Pinecrest|⭕]]";
    assert.equal(TrailingLinks.endStop(line, 8, 14), null, "the row ends before the text does");
    assert.equal(TrailingLinks.endStop(line, 18, at(line, " [[") + 4), at(line, " [["), "the row the text ends on");
});

test("endStop: a cursor at the end of the text is on its last row, wherever the row's end is measured (OBS-221)", () => {
    // A task with no text draws only its checkbox on the row, and the link floats: the row can end before the text starts
    const line = "- [ ] [[Kestrel|⭕]]";
    assert.equal(TrailingLinks.endStop(line, "- [ ] ".length, 5), line.length);
});

// ---------------------------------------------------------------- keepIdAtEnd

// An edit on one line, as the transaction filter sees it ({ from, to, insert, cursor: an offset into
// insert }), applied the way keepIdAtEnd says: the text after it with the cursor drawn as |, or null
// when the edit is left as it is
const kept = (line, edit) => {
    const r = plain(TrailingLinks.keepIdAtEnd(line, edit));
    if (!r) return null;
    let text = line;
    for (const c of [...r.changes].reverse()) text = text.slice(0, c.from) + c.insert + text.slice(c.from);
    return text.slice(0, r.cursor) + "|" + text.slice(r.cursor);
};
// Enter in a list as Obsidian 1.14 sends it (newlineAndIndentContinueMarkdownList): the character
// before the cursor replaced by itself, a line break and the next bullet, and the spaces after the
// cursor taken off, which CodeMirror reports as one change. The cursor ends after the bullet.
const obsidianEnter = (line, c) => ({ from: c - 1, to: c + line.slice(c).match(/^[>\s]*/)[0].length, insert: `${line[c - 1]}\n- [ ] `, cursor: 8 });
// CodeMirror's insertNewlineAndIndent: the spaces after the cursor taken off, a line break put in
const codeMirrorEnter = (c) => ({ from: c, to: c + 1, insert: "\n", cursor: 1 });
const typed = (c, insert, cursor = insert.length) => ({ from: c, to: c, insert, cursor });

test("keepIdAtEnd: Enter anywhere is Obsidian's own: at the end of the text it isn't moved past the ID (fix round 1)", () => {
    const bare = "- [ ] Book it ^k3x9m2";
    assert.equal(kept(bare, obsidianEnter(bare, at(bare, " ^"))), null, "Obsidian's Enter");
    assert.equal(kept(bare, codeMirrorEnter(at(bare, " ^"))), null, "CodeMirror's");
    assert.equal(kept(bare, typed(at(bare, " ^"), "\n- [ ] ")), null, "a plain insert");
    const linked = "- [ ] Book it [[Kestrel|⭕]] ^k3x9m2";
    assert.equal(kept(linked, obsidianEnter(linked, at(linked, " [["))), null, "before the links");
    assert.equal(kept(bare, obsidianEnter(bare, bare.length)), null, "after the ID");
});

test("keepIdAtEnd: text typed just after the ID goes in before it (OBS-185)", () => {
    const bare = "- [ ] Book it ^k3x9m2";
    assert.equal(kept(bare, typed(bare.length, "s")), "- [ ] Book its| ^k3x9m2");
    assert.equal(kept(bare, typed(bare.length, "[]", 1)), "- [ ] Book it[|] ^k3x9m2", "an auto-paired bracket keeps the cursor inside");
    const spaced = "- [ ] Book it ^k3x9m2 ";
    assert.equal(kept(spaced, typed(spaced.length - 1, "s")), "- [ ] Book its| ^k3x9m2 ", "between the ID and a space after it");
    assert.equal(kept(spaced, typed(spaced.length, "s")), "- [ ] Book its| ^k3x9m2 ", "after that space");
});

test("keepIdAtEnd: text typed after the ID of a line with links goes in at the end of its text, before the links, so they're still read (OBS-185)", () => {
    const linked = "- [ ] Book it [[Kestrel|⭕]] ^k3x9m2";
    assert.equal(kept(linked, typed(linked.length, " soon")), "- [ ] Book it soon| [[Kestrel|⭕]] ^k3x9m2", "where a click right of the line puts the cursor");
    assert.equal(kept(linked, typed(linked.length, "s")), "- [ ] Book its| [[Kestrel|⭕]] ^k3x9m2");
    assert.equal(kept(linked, typed(linked.length, "a\nb")), "- [ ] Book ita [[Kestrel|⭕]] ^k3x9m2\nb|", "pasted lines: the rest after the ID");
    // A sent line: its forward date is still the run's, and still read
    const sent = "- [>] Send final copy to Rafe [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe";
    const typedIn = kept(sent, typed(sent.length, " soon"));
    assert.equal(typedIn, "- [>] Send final copy to Rafe soon| [[2026-09-17#^p7d2qe|9/17]] ^p7d2qe");
    assert.deepEqual(plain(TrailingLinks.trail(typedIn.replace("|", "")).links.map((l) => l.kind)), ["forward"]);
    // No text yet, but links: after the checkbox and a space of its own
    const empty = "- [ ] [[Kestrel|⭕]] ^k3x9m2";
    assert.equal(kept(empty, typed(empty.length, "x")), "- [ ] x| [[Kestrel|⭕]] ^k3x9m2");
});

test("keepIdAtEnd: on a task with no text yet, what's typed goes after the checkbox's space, so the box stays a box (OBS-185)", () => {
    const empty = "- [ ] ^k3x9m2";
    assert.equal(kept(empty, typed(empty.length, "x")), "- [ ] x| ^k3x9m2", "typed after the ID");
    assert.equal(kept(empty, typed(at(empty, " ^"), "x")), "- [ ] x| ^k3x9m2", "typed where a click at the end of the visible text puts the cursor");
    assert.equal(kept(empty, typed("- [ ] ".length, "x")), "- [ ] x| ^k3x9m2", "typed where the cursor rests on a list line (OBS-221)");
    assert.equal(kept(empty, typed(empty.length, "a\nb")), "- [ ] a ^k3x9m2\nb|", "pasted lines");
    assert.equal(kept(empty, typed(empty.length, " ")), "- [ ] | ^k3x9m2", "a space needs no other");
    assert.equal(kept(empty, typed(at(empty, " ^"), " ")), null, "nor typed before the ID");
    assert.equal(kept(empty, typed("- [ ] ".length, " ")), null, "nor typed where the cursor rests");
});

test("keepIdAtEnd: lines pasted just after the ID: the first goes where typed text would, the rest after the ID; pasted at the end of the text, as they come (OBS-185)", () => {
    const bare = "- [ ] Book it ^k3x9m2";
    assert.equal(kept(bare, typed(bare.length, "a\nb")), "- [ ] Book ita ^k3x9m2\nb|", "just after the ID");
    assert.equal(kept(bare, typed(at(bare, " ^"), "a\nb")), null, "at the end of the text: a paste there is Obsidian's, like Enter");
});

test("keepIdAtEnd: every other edit is left as it is (OBS-185)", () => {
    const bare = "- [ ] Book it ^k3x9m2";
    assert.equal(kept(bare, obsidianEnter(bare, bare.length)), null, "Enter after the ID already starts after it");
    assert.equal(kept(bare, typed(bare.length, "\n- [ ] ")), null);
    assert.equal(kept(bare, typed(at(bare, " ^"), "s")), null, "typing at the end of the text already goes in before the ID");
    assert.equal(kept(bare, typed(at(bare, " it"), "s")), null, "typing in the text");
    assert.equal(kept(bare, obsidianEnter(bare, at(bare, " it"))), null, "Enter in the text");
    assert.equal(kept(bare, { from: at(bare, "it"), to: at(bare, " ^"), insert: "\n", cursor: 1 }), null, "text replaced");
    assert.equal(kept(bare, typed(at(bare, "^") + 3, "\n")), null, "Enter inside the ID");
    assert.equal(kept("- [ ] Book it ^3", typed(16, "4")), null, "not a task's ID");
    assert.equal(kept("- [ ] Book it ^Ab3-x9", typed(21, "s")), null, "a hand-made ID isn't hidden, so it isn't kept");
    assert.equal(kept("- Book it ^k3x9m2", typed(17, "s")), null, "not a task line");
});

// ---------------------------------------------------------------- shownWord, wordWidth (OBS-347)

test("shownWord: the last word as Live Preview shows it, links by alias or name, marks left out", () => {
    assert.deepEqual(plain(TrailingLinks.shownWord("standup ")), { text: "standup ", links: 0, styled: false });
    assert.deepEqual(plain(TrailingLinks.shownWord("[[People/Rafe Oakes]] ")), { text: "Rafe Oakes ", links: 1, styled: false });
    assert.deepEqual(plain(TrailingLinks.shownWord("[[Some note|the brief]] ")), { text: "the brief ", links: 1, styled: false });
    assert.deepEqual(plain(TrailingLinks.shownWord("[[Brief#Budget]] ")), { text: "Brief > Budget ", links: 1, styled: false });
    assert.deepEqual(plain(TrailingLinks.shownWord("**now** ")), { text: "now ", links: 0, styled: true });
    assert.deepEqual(plain(TrailingLinks.shownWord("`npm` ~~old~~ ==hi== ")), { text: "npm old hi ", links: 0, styled: false });
});

test("wordWidth: the measured width, rounded up, with room for a link's padding and for bold or italic", () => {
    const measure = (text) => text.length * 8;
    const pad = TrailingLinks.LINK_PAD_PX;
    assert.equal(TrailingLinks.wordWidth("standup ", measure), 64);
    assert.equal(TrailingLinks.wordWidth("[[Rafe Oakes]] ", measure), 88 + pad);
    assert.equal(TrailingLinks.wordWidth("**now** ", measure), Math.ceil(32 * 1.1));
    assert.equal(TrailingLinks.wordWidth("a", () => 7.2), 8);
});

test("CSS: the last word keeps room for the links only when the two fit on one row (OBS-347)", () => {
    assert.match(CSS, /--pm-room: clamp\(0px, \(100% \+ 1px - var\(--pm-word-w, 0px\) - var\(--pm-need\)\) \* 10000, var\(--pm-need\)\);/);
    assert.match(CSS, /\.pm-trail-glue \{\s*white-space: nowrap;\s*padding-inline-end: var\(--pm-room\);/);
    assert.doesNotMatch(CSS, /container-type/, "no container: it made every keystroke about 2 ms slower");
});

// ---------------------------------------------------------------- lastWordStart

test("lastWordStart: the text's last word, which wraps with the run", () => {
    const line = "- [ ] Homepage build: category pages [[P|⭕]]";
    const t = TrailingLinks.trail(line);
    assert.equal(TrailingLinks.lastWordStart(line, t.bodyFrom, t.textEnd), at(line, "pages"));
    const event = "- [<] 10:00am\tKickoff call ℹ️ [[L|⋯]]";
    const e = TrailingLinks.trail(event);
    assert.equal(TrailingLinks.lastWordStart(event, e.bodyFrom, e.textEnd), at(event, "ℹ️"));
});

test("lastWordStart: a link ending the text is one word, spaces and all", () => {
    const line = "- [ ] Call [[Rafe Oakes]] [[N|⋯]]";
    const t = TrailingLinks.trail(line);
    assert.equal(TrailingLinks.lastWordStart(line, t.bodyFrom, t.textEnd), at(line, "[[Rafe"));
    const alias = "- [ ] Read [[Some note|the brief]] [[N|⋯]]";
    const a = TrailingLinks.trail(alias);
    assert.equal(TrailingLinks.lastWordStart(alias, a.bodyFrom, a.textEnd), at(alias, "[[Some"));
});

test("lastWordStart: a one-word task, and none when there's no text", () => {
    const line = "- [ ] Mow [[H|🗃️]]";
    const t = TrailingLinks.trail(line);
    assert.equal(TrailingLinks.lastWordStart(line, t.bodyFrom, t.textEnd), at(line, "Mow"));
    const bare = "- [ ] [[Note|⋯]]";
    const b = TrailingLinks.trail(bare);
    assert.equal(TrailingLinks.lastWordStart(bare, b.bodyFrom, b.textEnd), -1);
});

// ---------------------------------------------------------------- shortestName

test("shortestName: the shortest of the note's name and its plain aliases", () => {
    assert.equal(TrailingLinks.shortestName("Kestrel Outfitters 2026", ["⭕.Clients.Kestrel Outfitters 2026", "Kestrel"]), "Kestrel");
    assert.equal(TrailingLinks.shortestName("Kestrel Outfitters 2026", []), "Kestrel Outfitters 2026");
    assert.equal(TrailingLinks.shortestName("Kestrel Outfitters 2026", undefined), "Kestrel Outfitters 2026");
});

test("shortestName: never a ⭕ or 🗃 alias, with or without U+FE0F", () => {
    assert.equal(TrailingLinks.shortestName("Household", ["🗃.H"]), "Household");
    assert.equal(TrailingLinks.shortestName("Household", ["🗃️.H"]), "Household");
    assert.equal(TrailingLinks.shortestName("Pinecrest Library", ["⭕️.P", "⭕.X"]), "Pinecrest Library");
});

test("shortestName: the name wins a tie, and odd aliases are ignored", () => {
    assert.equal(TrailingLinks.shortestName("Abc", ["Xyz"]), "Abc");
    assert.equal(TrailingLinks.shortestName("Kestrel Outfitters", [null, "", 2026]), "2026");
});

// ---------------------------------------------------------------- overdue

test("overdue: a due date before today; today itself isn't overdue", () => {
    assert.equal(TrailingLinks.overdue("2026-09-07", "2026-09-27"), true);
    assert.equal(TrailingLinks.overdue("2026-09-27", "2026-09-27"), false);
    assert.equal(TrailingLinks.overdue("2026-09-30", "2026-09-27"), false);
    assert.equal(TrailingLinks.overdue("Someday", "2026-09-27"), false);
    assert.equal(TrailingLinks.overdue("2026-09", "2026-09-27"), false);
});

// ---------------------------------------------------------------- subtreeEnd

const NOTE = [
    "- [ ] Plan the shoot [[Kestrel|⭕]]",
    "\t- [ ] Gutter quote [[Fix the gutter|⋯]]",
    "\t\t- 9:15am - 9:30am",
    "",
    "    - [ ] Four spaces count as a tab",
    "- [ ] Next task",
];
const lineAt = (n) => NOTE[n - 1];

test("subtreeEnd: the last line nested under a line", () => {
    assert.equal(TrailingLinks.subtreeEnd(lineAt, NOTE.length, 1), 5);
    assert.equal(TrailingLinks.subtreeEnd(lineAt, NOTE.length, 2), 3);
    assert.equal(TrailingLinks.subtreeEnd(lineAt, NOTE.length, 6), 6);
});

// A folded line's class (OBS-203): a fold that starts at the line's end, as CodeMirror folds a list item
const foldsOf = (...ranges) => ({ between: (a, b, f) => { for (const [from, to] of ranges) if (from <= b && to >= a && f(from, to) === false) return; } });
test("folded: a fold starting at the line's end marks the line folded", () => {
    assert.equal(TrailingLinks.folded(foldsOf([388, 407]), 388), true);
    assert.equal(TrailingLinks.folded(foldsOf([200, 250], [388, 407]), 388), true);
});
test("folded: no fold, or one that only ends or passes there, leaves the line as it is", () => {
    assert.equal(TrailingLinks.folded(foldsOf(), 388), false);
    assert.equal(TrailingLinks.folded(foldsOf([300, 388]), 388), false, "the line above's fold, ending here");
    assert.equal(TrailingLinks.folded(foldsOf([300, 420]), 388), false, "inside a fold");
});

// A line with a link open for editing (OBS-341): read from where Obsidian drew the link's brackets, and
// the lines a new reading redraws
test("openLines: each line where a run shows a link's brackets, once, by where it starts", () => {
    const LINES = [[0, 40], [41, 90], [91, 130]];
    const marks = [{ pos: 60 }, { pos: 70 }, { pos: 75 }, { pos: 100 }];
    let asked = "";
    const view = {
        contentDOM: { querySelectorAll: (sel) => { asked = sel; return marks; } },
        posAtDOM: (el) => el.pos,
        state: { doc: { lineAt: (p) => { const [from, to] = LINES.find(([f, t]) => p >= f && p <= t); return { from, to }; } } },
    };
    assert.deepEqual([...TrailingLinks.openLines(view)], [41, 91]);
    assert.equal(asked, ".pm-trail-run :is(.cm-formatting-link, .cm-link-alias-pipe)", "only brackets and pipes inside the run");
    marks.length = 0;
    assert.deepEqual([...TrailingLinks.openLines(view)], []);
});
test("flipped: the lines in one reading and not the other, in order", () => {
    assert.deepEqual(plain(TrailingLinks.flipped([41], [41])), []);
    assert.deepEqual(plain(TrailingLinks.flipped([], [91, 41])), [41, 91], "opened");
    assert.deepEqual(plain(TrailingLinks.flipped(new Set([41]), [])), [41], "closed");
    assert.deepEqual(plain(TrailingLinks.flipped([41, 200], [91, 200])), [41, 91], "moved to another line");
});

// ---------------------------------------------------------------- hover (OBS-377)
// Stand-ins for what the editor draws: a line element, a pill (.pm-trail) per moved link, each holding
// the span the pointer lands on, the shown ID's pill, and a span of the text. posAtDOM gives where an
// element starts in the note, as CodeMirror's does. Every note named here is invented.
const SENT = "- [ ] Send final copy to the printer [[Pinecrest Brochure|⭕]] [[Write brochure copy#^q1w2e3|↗]] [[2026-09-30|🚩 9/30]] [[2026-09-19#^s3nd01|9/19]] [[Send final copy|⋯]] ^s3nd01";
const LINE_FROM = 200;
const hoverSetup = ({ open = false, info = true } = {}) => {
    const triggered = [];
    const owner = { file: { path: "Planner/days/2026-09-17.md" } };
    const context = vm.createContext({
        plainday: { PeriodicNotes: periodicNames() },
        editorInfoField: "editorInfoField",
        app: { workspace: { trigger: (name, data) => triggered.push({ name, data }) } },
    });
    const T = vm.runInContext(classScript("trailingLinks.js") + "\n;TrailingLinks", context);
    const el = (cls, parent, pos) => ({
        cls, parent, pos,
        closest(sel) {
            for (let e = this; e; e = e.parent) if (e.cls.split(" ").includes(sel.slice(1))) return e;
            return null;
        },
        // Only the line is asked, for a link showing its brackets (OPEN_LINK)
        querySelector: (sel) => (sel === T.OPEN_LINK && open ? {} : null),
        contains(other) {
            for (let e = other; e; e = e.parent) if (e === this) return true;
            return false;
        },
    });
    const line = el("pm-trail-line", null, LINE_FROM);
    const text = el("cm-hmd-internal-link", line, LINE_FROM + SENT.indexOf("Send final"));
    const pills = Object.fromEntries(T.trail(SENT).links.map((l) => {
        const pill = el(`pm-trail pm-trail-${l.kind}`, line, LINE_FROM + l.from);
        return [l.kind, { pill, inner: el("cm-hmd-internal-link", pill, LINE_FROM + l.from), target: l.target }];
    }));
    const idPill = el("pm-trail pm-trail-id", line, LINE_FROM + SENT.lastIndexOf("^s3nd01"));
    const view = {
        posAtDOM: (e) => e.pos,
        state: {
            doc: { lineAt: () => ({ from: LINE_FROM, to: LINE_FROM + SENT.length, text: SENT }) },
            field: (f) => (f === "editorInfoField" && info ? owner : undefined),
        },
    };
    const event = (target, relatedTarget = text) => ({ target, relatedTarget, stopped: false, stopPropagation() { this.stopped = true; } });
    const hover = (target, from) => {
        const e = event(target, from);
        T.hover(e, view);
        return e;
    };
    return { T, triggered, owner, pills, idPill, text, view, hover };
};

test("hover: each moved link asks Page Preview for its own note, with its pill as the element, and stops there", () => {
    const { triggered, owner, pills, hover } = hoverSetup();
    for (const [kind, { pill, inner, target }] of Object.entries(pills)) {
        triggered.length = 0;
        const e = hover(inner);
        assert.equal(e.stopped, true, `${kind}: Obsidian's own handler doesn't see it`);
        assert.equal(triggered.length, 1, kind);
        const { name, data } = triggered[0];
        assert.equal(name, "hover-link", kind);
        assert.equal(data.linktext, target, kind);
        assert.equal(data.targetEl, pill, `${kind}: the pill, not the span under the pointer`);
        assert.equal(data.event, e, kind);
        assert.equal(data.source, "editor", kind);
        assert.equal(data.hoverParent, owner, kind);
        assert.equal(data.sourcePath, "Planner/days/2026-09-17.md", kind);
    }
    assert.deepEqual(Object.keys(pills), ["project", "from", "due", "forward", "note"], "every kind was asked");
});

test("hover: moving within a pill asks nothing more; coming from the next pill asks again", () => {
    const { triggered, pills, hover } = hoverSetup();
    const { pill, inner } = pills.project;
    const within = hover(pill, inner);
    assert.equal(within.stopped, true, "still kept from Obsidian, which would ask for the wrong link");
    assert.equal(triggered.length, 0);
    hover(inner, pills.note.inner);
    assert.equal(triggered.length, 1);
    assert.equal(triggered[0].data.linktext, "Pinecrest Brochure");
});

test("hover: the text, a shown ID and a line with a link open for editing are left to Obsidian", () => {
    const { triggered, text, idPill, hover } = hoverSetup();
    for (const [what, target] of [["a link in the text", text], ["the shown ID", idPill]]) {
        const e = hover(target, null);
        assert.equal(e.stopped, false, what);
    }
    const open = hoverSetup({ open: true });
    assert.equal(open.hover(open.pills.project.inner, null).stopped, false, "a link open for editing");
    assert.equal(triggered.length + open.triggered.length, 0);
});

test("hover: an editor outside a note's view is left alone", () => {
    const { triggered, pills, hover } = hoverSetup({ info: false });
    assert.equal(hover(pills.due.inner, null).stopped, false);
    assert.equal(triggered.length, 0);
});

test("pillAt: a click finds the same link a hover does", () => {
    const { T, pills, text, view } = hoverSetup();
    assert.equal(T.pillAt(pills.forward.inner, view).link.target, "2026-09-19#^s3nd01");
    assert.equal(T.pillAt(pills.forward.inner, view).pill, pills.forward.pill);
    assert.equal(T.pillAt(text, view), null);
    assert.equal(T.pillAt(null, view), null);
});

// ---------------------------------------------------------------- measuring (OBS-388)
// Stand-ins for an editor's runs: each on its own line, its pills with their left and right edges.
// `styled` says whether Plainday's stylesheet applies, which alone sets --pm-need on a line.
const runsIn = (runs, { styled = true } = {}) => {
    const view = { getComputedStyle: (line) => ({ getPropertyValue: (name) => (name === "--pm-need" && styled ? `${line.need}px` : "") }) };
    const els = runs.map(({ sig, pills, open = false }) => {
        const line = { need: 42, ownerDocument: { defaultView: view }, querySelector: (sel) => (sel === TrailingLinks.OPEN_LINK && open ? {} : null) };
        const pill = ([left, right]) => ({ classList: { contains: (c) => c === "pm-trail" }, getBoundingClientRect: () => ({ left, right, width: right - left }) });
        // The space between two links is an element of the run too, laid out at the far left
        const space = { classList: { contains: () => false }, getBoundingClientRect: () => ({ left: 0, right: 4, width: 4 }) };
        return { dataset: { pmSig: sig }, children: [space, ...pills.map(pill)], closest: (sel) => (sel === ".pm-trail-line" ? line : null) };
    });
    return { querySelectorAll: () => els };
};

test("widthsOf: with the stylesheet in place, each new run's pills, edge to edge, with the margin before the first", () => {
    const dom = runsIn([
        { sig: "project:Pinecrest Brochure", pills: [[500, 620], [626, 660]] },
        { sig: "due:🚩 9/30", pills: [[600, 640]] },
    ]);
    const got = TrailingLinks.widthsOf(dom, new Map());
    assert.equal(got.unstyled, false);
    assert.deepEqual(plain(got.found), [["project:Pinecrest Brochure", 160 + TrailingLinks.PILL_MARGIN_PX], ["due:🚩 9/30", 40 + TrailingLinks.PILL_MARGIN_PX]]);
});

test("widthsOf: before the stylesheet is in place, nothing is measured, and it says so", () => {
    // A ⭕ link without the stylesheet shows only the ⭕: the width it lays out at is too narrow to keep
    const dom = runsIn([{ sig: "project:Pinecrest Brochure", pills: [[600, 618]] }], { styled: false });
    assert.deepEqual(plain(TrailingLinks.widthsOf(dom, new Map())), { found: [], unstyled: true });
});

test("widthsOf: runs measured before, a line with a link open for editing, and pills not laid out are left", () => {
    const known = new Map([["due:🚩 9/30", 44]]);
    const dom = runsIn([
        { sig: "due:🚩 9/30", pills: [[600, 640]] },
        { sig: "project:Kestrel Outfitters", pills: [[500, 640]], open: true },
        { sig: "note:⋯", pills: [[0, 0]] },
    ]);
    assert.deepEqual(plain(TrailingLinks.widthsOf(dom, known)), { found: [], unstyled: false });
    // Nothing new to measure: the stylesheet isn't asked about, and nothing waits for it
    assert.deepEqual(plain(TrailingLinks.widthsOf(runsIn([{ sig: "due:🚩 9/30", pills: [[600, 640]] }], { styled: false }), known)), { found: [], unstyled: false });
});

// ---------------------------------------------------------------- the Task menu's button (OBS-358)

test("menuLine: every task and event line gets the button, nested and done ones too", () => {
    for (const box of [" ", "x", "X", ">", "<", "/", "-", "w"]) assert.equal(TrailingLinks.menuLine(`- [${box}] A task`), true, `[${box}]`);
    assert.equal(TrailingLinks.menuLine("\t- [ ] Pick a hero image for each category"), true, "nested with a tab");
    assert.equal(TrailingLinks.menuLine("    * [x] Nested with spaces and a star"), true);
    assert.equal(TrailingLinks.menuLine("- [<] 10:00am\tKickoff call [[2026-09-27 Kickoff call|⋯]] [[Kestrel Outfitters 2026|⭕]] ^e-k1ck0f"), true, "an event");
});

test("menuLine: no button on a plain bullet, a time entry, a heading or text, or a line shown as code or a comment", () => {
    for (const text of ["- The printer sent a proof", "\t- 9:20am - 10:00am", "## Tasks", "Some text", "", "- [ ]"]) {
        assert.equal(TrailingLinks.menuLine(text), false, JSON.stringify(text));
    }
    assert.equal(TrailingLinks.menuLine("- [ ] In a code block", true), false);
});

test("menusFor: only on a phone or tablet, in Live Preview, in a note in Plainday's folders", () => {
    const inside = { file: { path: "Planner/days/2026-09-17.md" } }, outside = { file: { path: "Welcome.md" } };
    const T = vm.runInContext(classScript("trailingLinks.js") + "\n;TrailingLinks", vm.createContext({
        plainday: { PeriodicNotes: periodicNames(), TaskIds: { inSystem: (file) => file.path.startsWith("Planner/") } },
    }));
    assert.equal(T.menusFor(inside, true, true), true);
    assert.equal(T.menusFor(inside, true, false), false, "the desktop");
    assert.equal(T.menusFor(inside, false, true), false, "Source mode");
    assert.equal(T.menusFor(outside, true, true), false, "a note outside Plainday's folders");
    assert.equal(T.menusFor({ file: null }, true, true), false, "an editor with no note");
    assert.equal(T.menusFor(undefined, true, true), false, "an editor outside a note's view");
});

test("hiddenAt: a line Obsidian shows as code or a comment, by any node around it", () => {
    const tree = (...names) => ({
        resolveInner: () => names.reduceRight((parent, name) => ({ name, parent }), null),
    });
    assert.equal(TrailingLinks.hiddenAt(tree("hmd-codeblock"), 0), true);
    assert.equal(TrailingLinks.hiddenAt(tree("comment_hmd-comment"), 0), true);
    assert.equal(TrailingLinks.hiddenAt(tree("list-1", "HyperMD-codeblock"), 0), true, "a parent counts");
    assert.equal(TrailingLinks.hiddenAt(tree("formatting_formatting-list_formatting-list-ul_list-1"), 0), false);
    assert.equal(TrailingLinks.hiddenAt(tree("Document"), 0), false);
});

test("menuRoom: as wide as the page's margin up to 32 px; a margin under 20 px takes the rest from the line", () => {
    assert.deepEqual(plain(TrailingLinks.menuRoom(24)), { w: 24, pad: 0 }, "a phone's margin");
    assert.deepEqual(plain(TrailingLinks.menuRoom(23.7)), { w: 23, pad: 0 });
    assert.deepEqual(plain(TrailingLinks.menuRoom(200)), { w: 32, pad: 0 }, "a tablet's readable line width");
    assert.deepEqual(plain(TrailingLinks.menuRoom(20)), { w: 20, pad: 0 });
    assert.deepEqual(plain(TrailingLinks.menuRoom(12)), { w: 20, pad: 8 });
    assert.deepEqual(plain(TrailingLinks.menuRoom(0)), { w: 20, pad: 20 });
    assert.deepEqual(plain(TrailingLinks.menuRoom(-3)), { w: 20, pad: 20 });
});

test("onButton: past the line's text, on its first row", () => {
    const rect = { top: 100, right: 300 };
    assert.equal(TrailingLinks.onButton(rect, 0, 24, 300, 100), true);
    assert.equal(TrailingLinks.onButton(rect, 0, 24, 315, 123), true);
    assert.equal(TrailingLinks.onButton(rect, 0, 24, 299, 110), false, "on the text");
    assert.equal(TrailingLinks.onButton(rect, 0, 24, 310, 124), false, "beside the second row");
    assert.equal(TrailingLinks.onButton(rect, 8, 24, 292, 110), true, "in the room the line gave up");
    assert.equal(TrailingLinks.onButton(rect, 8, 24, 291, 110), false);
});

// Stand-ins for the events on the editor: `at` finds a button only on the target "button"
const buttonSetup = () => {
    const acted = [];
    const LINE = { line: "Renew car registration" };
    const handle = TrailingLinks.buttonEvents((line) => acted.push(line), (target) => (target === "button" ? LINE : null));
    const send = (type, target, x = 310, y = 110, fingers = 1) => {
        const point = { clientX: x, clientY: y };
        const e = {
            type, target, ...point, prevented: false, stopped: false,
            touches: type === "touchend" ? [] : Array(fingers).fill(point), changedTouches: [point],
            preventDefault() { this.prevented = true; },
            stopPropagation() { this.stopped = true; },
        };
        if (!type.startsWith("touch")) { delete e.touches; delete e.changedTouches; }
        handle(e);
        return e;
    };
    return { acted, LINE, send };
};

test("buttonEvents: a tap on the button opens its line's menu, and nothing else sees the tap's end", () => {
    const { acted, LINE, send } = buttonSetup();
    const start = send("touchstart", "button");
    assert.equal(start.prevented, false, "a touch may still scroll the page");
    const end = send("touchend", "button", 313, 112);
    assert.equal(end.prevented, true, "so the phone doesn't focus the note");
    assert.equal(end.stopped, true);
    assert.deepEqual(acted, [LINE]);
    const click = send("click", "button");
    assert.equal(click.prevented, true);
    assert.equal(acted.length, 1, "a click after the tap runs nothing more");
});

test("buttonEvents: a touch that scrolls, ends elsewhere or uses two fingers isn't a tap", () => {
    const { acted, send } = buttonSetup();
    send("touchstart", "button");
    assert.equal(send("touchend", "button", 310, 140).prevented, false, "moved 30 px: a scroll");
    send("touchstart", "text");
    assert.equal(send("touchend", "button").prevented, false, "started on the text");
    send("touchstart", "button");
    assert.equal(send("touchend", "text").prevented, false, "ended on the text");
    send("touchstart", "button", 310, 110, 2);
    assert.equal(send("touchend", "button").prevented, false, "two fingers");
    send("touchstart", "button");
    send("touchcancel", "button");
    assert.equal(send("touchend", "button").prevented, false, "canceled");
    assert.equal(acted.length, 0);
});

test("buttonEvents: a mouse or trackpad press on the button is kept from the editor, and its click opens the menu", () => {
    const { acted, LINE, send } = buttonSetup();
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
        const e = send(type, "button");
        assert.equal(e.prevented && e.stopped, true, type);
    }
    assert.equal(acted.length, 0);
    send("click", "button");
    assert.deepEqual(acted, [LINE]);
    for (const type of ["pointerdown", "mousedown", "click"]) {
        const e = send(type, "text");
        assert.equal(e.prevented || e.stopped, false, `${type} on the text`);
    }
    assert.equal(acted.length, 1);
});

test("press: the line's note becomes active without focus, the cursor goes to the end of its text, then the Task menu opens", () => {
    const calls = [];
    const leaf = { id: "leaf" };
    const RENEW = "- [ ] Renew car registration [[2026-09-30|🚩 9/30]] [[Car|🗃️]] ^r3n3w1";
    const PLAIN = "- [ ] Call the printer";
    const lines = [{ from: 100, text: RENEW }, { from: 200, text: PLAIN }];
    const context = vm.createContext({
        plainday: { PeriodicNotes: periodicNames(), TaskMenu: { invoke: async () => calls.push(["menu"]) } },
        editorInfoField: "editorInfoField",
        app: { workspace: { setActiveLeaf: (l, params) => calls.push(["active", l, plain(params)]) } },
    });
    const T = vm.runInContext(classScript("trailingLinks.js") + "\n;TrailingLinks", context);
    const view = (owner) => ({
        state: {
            field: (f) => (f === "editorInfoField" ? owner : undefined),
            doc: { lineAt: (pos) => { const l = lines.find((x) => x.from === pos); return { ...l, to: l.from + l.text.length, length: l.text.length }; } },
        },
        dispatch: (spec) => calls.push(["cursor", spec.selection.anchor, spec.userEvent]),
    });
    const v = view({ leaf, file: { path: "Planner/days/2026-09-17.md" } });
    return (async () => {
        await T.press(v, 100);
        assert.deepEqual(calls, [["active", leaf, { focus: false }], ["cursor", 100 + RENEW.indexOf(" [[2026"), "select"], ["menu"]]);
        calls.length = 0;
        await T.press(v, 200);
        assert.deepEqual(calls[1], ["cursor", 200 + PLAIN.length, "select"], "a line with nothing after its text: the line's end");
        calls.length = 0;
        await T.press(view(undefined), 100);
        assert.deepEqual(calls, [], "an editor outside a note's view does nothing");
    })();
});
