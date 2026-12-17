import { test } from "node:test";
import assert from "node:assert/strict";
import * as tree from "../mods/nudo/tree.js";

// Synthetic trees with the shapes that matter of Herdr 0.1.21's layouts: where the
// active tab's block sits, whether there is a "tabs" bar, and where the corners are.
const tab = (extra = {}) => ({ id: "main", type: "block", content: { tab: "active", pane: { ...extra } } });

const shapes = {
  // Tab block in a row, "tabs" bar in a column, corners on the row around the tab.
  main: () => ({
    id: "root", type: "row", children: [
      { id: "sidebar", type: "column", size: { px: 268 }, children: [{ id: "side", type: "block", content: { mod: "sheet-side" } }] },
      { id: "work", type: "column", children: [
        { id: "tabs", type: "block", size: { px: 46 }, content: { mod: "sheet-tabs" }, window_drag: true },
        { id: "sheet", type: "row", corners: { radii: [11, 11, 11, 11], outside: "chrome" }, children: [
          tab(),
          { id: "panel", type: "column", size: { px: 368 }, hidden: true, children: [] },
        ] },
      ] },
    ],
  }),
  // Tab block in a column, under a "tabs" bar.
  terminals: () => ({
    id: "root", type: "column", children: [
      { id: "tabs", type: "block", size: { px: 38 }, content: { mod: "terminals-bar" } },
      tab(),
    ],
  }),
  // Tab block in a row, no "tabs" bar, terminals already see-through.
  win98: () => ({
    id: "root", type: "column", terminal_opacity: 0.5, children: [
      { id: "screen", type: "row", children: [{ id: "desktop", type: "block", size: { px: 120 }, content: { mod: "win98" } }, tab()] },
      { id: "taskbar", type: "block", size: { px: 40 }, content: { mod: "win98" } },
    ],
  }),
  // A personal layout: rounded pane frames, a floating block of its own.
  personal: () => ({
    id: "root", type: "row", floating: [{ id: "board", content: { mod: "board" }, edge: "left" }], children: [
      { id: "work", type: "column", children: [
        { id: "tabs", type: "block", size: { px: 30 }, content: { mod: "my-tabs" } },
        { id: "body", type: "row", children: [tab({ radius: 14 })] },
      ] },
    ],
  }),
};

const ids = (root) => {
  const out = [];
  (function walk(n) {
    out.push(n.id);
    (n.floating ?? []).forEach((f) => out.push(f.id));
    (n.children ?? []).forEach(walk);
  })(root);
  return out;
};

for (const [name, make] of Object.entries(shapes)) {
  test(`${name}: install puts the panel beside the tab, and uninstall takes everything out`, () => {
    const before = make();
    const root = tree.install(make(), { mod: "nudo", address: "t7", background: "#24283b", copyOf: null });
    const panel = tree.find(root, tree.PANEL);
    assert.ok(panel, "panel");
    const tabNode = tree.findTab(root);
    assert.equal(panel.parent, tabNode.parent, "panel and tab share a parent");
    assert.equal(panel.parent.type, "row");
    assert.equal(panel.parent.children.indexOf(panel.node), panel.parent.children.indexOf(tabNode.node) + 1);
    assert.equal(panel.node.content.terminal, "t7");
    assert.equal(panel.node.background, "#24283b");
    assert.equal(root.terminal_opacity, 0);
    assert.ok(tree.installed(root));
    assert.equal(tree.find(root, tree.BUTTON) !== null, name !== "win98", "button only beside a tabs bar");
    assert.equal(new Set(ids(root)).size, ids(root).length, "no repeated ids");

    const footprint = tree.uninstall(root);
    assert.deepEqual(root, before);
    assert.equal(footprint.opacity, before.terminal_opacity ?? null);
  });
}

test("the radius comes from the pane frame, else from the corners around the tab", () => {
  assert.equal(tree.layoutRadius(shapes.personal()), 14);
  assert.equal(tree.layoutRadius(shapes.main()), 11);
  assert.equal(tree.layoutRadius(shapes.terminals()), 0);
  assert.equal(tree.panelBlock("t1", shapes.terminals()).radius, undefined);
});

test("applyLook: background and opacity go together", () => {
  const root = tree.install(shapes.win98(), { mod: "nudo", address: "t7", background: null });
  const footprint = tree.ctrlOf(root).content.props.footprint;
  assert.equal(tree.find(root, tree.PANEL).node.background, tree.HERDR_BACKGROUND, "Herdr's background when nudo gives none");
  assert.equal(root.terminal_opacity, 0.5, "the layout's own opacity stays without a nudo background");

  assert.ok(tree.applyLook(root, "#112233", footprint));
  assert.equal(root.terminal_opacity, 0);
  assert.equal(tree.find(root, tree.PANEL).node.background, "#112233");
  assert.equal(tree.applyLook(root, "#112233", footprint), false, "no change, no layout.set");

  assert.ok(tree.applyLook(root, null, footprint));
  assert.equal(root.terminal_opacity, 0.5);
  assert.equal(tree.find(root, tree.PANEL).node.background, tree.HERDR_BACKGROUND);
  assert.equal(tree.applyLook(root, null, footprint), false, "no change, no layout.set");
});

test("applyLook drops an opacity the layout didn't have", () => {
  const root = tree.install(shapes.main(), { mod: "nudo", address: "t7", background: "#000000" });
  tree.applyLook(root, null, tree.ctrlOf(root).content.props.footprint);
  assert.equal("terminal_opacity" in root, false);
});

test("repair points the panel at a new terminal or puts it back", () => {
  const root = tree.install(shapes.main(), { mod: "nudo", address: "t7", background: null });
  assert.equal(tree.repair(root, "t7", null), false);
  assert.ok(tree.repair(root, "t9", null));
  assert.equal(tree.find(root, tree.PANEL).node.content.terminal, "t9");

  // Herdr took the block out when its terminal ended.
  const { node, parent } = tree.find(root, tree.PANEL);
  parent.children.splice(parent.children.indexOf(node), 1);
  assert.ok(tree.repair(root, "t10", null));
  assert.equal(tree.find(root, tree.PANEL).node.content.terminal, "t10");
});

test("dedupe keeps one of each of ours and leaves the rest", () => {
  const root = tree.install(shapes.personal(), { mod: "nudo", address: "t7", background: null });
  const { parent } = tree.find(root, tree.PANEL);
  parent.children.push(tree.panelBlock("t7", root), tree.panelBlock("t7", root));
  tree.insertCtrl(root, "nudo", {});
  tree.dedupe(root);
  assert.equal(ids(root).filter((id) => id === tree.PANEL).length, 1);
  assert.equal(ids(root).filter((id) => id === tree.CTRL).length, 1);
  assert.ok(ids(root).includes("board"));
});

test("the footprint keeps the copy's original", () => {
  const root = tree.install(shapes.main(), { mod: "nudo", address: "t7", background: null, copyOf: "main" });
  assert.equal(tree.ctrlOf(root).content.props.footprint.copyOf, "main");
});

test("a layout without a tab block can't take nudo", () => {
  assert.throws(() => tree.install({ id: "root", type: "row", children: [] }, { mod: "nudo", address: "t7" }), /no tab block/);
});

test("copyToLeave: only the mod's own copy goes back to its original", () => {
  const copy = tree.install(shapes.main(), { mod: "nudo", address: "t7", background: null, copyOf: "main" });
  assert.equal(tree.copyToLeave(copy, "main-nudo"), "main");
  assert.equal(tree.copyToLeave(copy, "renamed"), null, "a copy the person renamed stays");
  const personal = tree.install(shapes.personal(), { mod: "nudo", address: "t7", background: null });
  assert.equal(tree.copyToLeave(personal, "mine"), null);
  assert.equal(tree.copyToLeave(shapes.main(), "main-nudo"), null);
});

test("buttonGeometry: foot of a 35 px row in sheet-tabs, centered 26 px elsewhere", () => {
  const foot = { foot: 35, h: 28, px: 9, gap: 6, radius: 7, text: 12.5 };
  const centered = { foot: null, h: 26, px: 8, gap: 5, radius: 6, text: 12 };
  assert.deepEqual(tree.buttonGeometry(shapes.main()), foot);
  assert.deepEqual(tree.buttonGeometry(shapes.terminals()), centered);
  const islands = shapes.main();
  tree.find(islands, "tabs").node.content.mod = "islands-tabs";
  assert.deepEqual(tree.buttonGeometry(islands), centered);
  assert.deepEqual(tree.buttonGeometry(shapes.win98()), centered);
});
