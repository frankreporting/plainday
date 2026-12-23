// Changing the note mark (LineMarks, OBS-415) in a note open in an editor, with CodeMirror's own history: ⌘Z takes the
// change back as a step of its own, and undoing the edit that wrote the link never leaves a mark behind. The rest is
// Config/Scripts/tests/changeMark.test.mjs's. Every note here is invented. Run from the repository root, after
// `npm ci`: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { EditorState, Transaction } from "@codemirror/state";
import { history, isolateHistory, redo, undo } from "@codemirror/commands";
import { loadClass } from "../classShape.mjs";
import { standIn, PLANNER } from "../../Config/Scripts/tests/standInVault.mjs";

const DAY = `${PLANNER}/days/2026-09-16.md`;
// The note with `edit` made in its editor, then its mark changed to 💬
async function changed(before, edit) {
    const v = standIn({ notes: { [DAY]: before } });
    v.plainday.plugin = { saveData: async () => {} };
    v.plainday.Settings.get().marks = { note: "📝" };
    let state = EditorState.create({ doc: before, extensions: [history()] });
    const cm = { get state() { return state; }, dispatch(t) { state = (t.state ? t : state.update(t)).state; } };
    cm.dispatch(edit(state));
    const editor = { cm, getValue: () => state.doc.toString(), posToOffset: (p) => state.doc.line(p.line + 1).from + p.ch };
    const view = { file: v.app.vault.getFileByPath(DAY), editor, getMode: () => "source", save: async () => {} };
    v.app.workspace.getLeavesOfType = () => [{ view }];
    const LineMarks = loadClass("lineMarks.js", vm.createContext({ app: v.app, plainday: v.plainday, Transaction, isolateHistory, console }));
    const edited = editor.getValue();
    await new LineMarks().apply("💬");
    return { cm, text: editor.getValue, edited };
}

test("⌘Z after a change takes back the change, then the edit before it, each whole", async () => {
    const cases = [
        ["- [ ] B [[S|⭕]]", (s) => ({ changes: { from: s.doc.length, insert: " [[B|📝]]" }, userEvent: "obsidian-pm" })],
        ["- [ ] B [[S|⭕]] [[B|📝]]", (s) => ({ changes: { from: 0, to: s.doc.length, insert: "- [ ] B [[S|⭕]] [[2026-09-30|🚩 9/30]] [[B|📝]]" }, userEvent: "obsidian-pm" })],
        ["- [ ] B [[S|⭕]] [[B|📝]]", () => ({ changes: { from: 7, insert: "x" }, userEvent: "input" })],
    ];
    for (const [before, edit] of cases) {
        const { cm, text, edited } = await changed(before, edit);
        const after = edited.replace("📝", "💬");
        assert.equal(text(), after);
        undo(cm);
        assert.equal(text(), edited);
        undo(cm);
        assert.equal(text(), before);
        redo(cm);
        redo(cm);
        assert.equal(text(), after);
    }
});
