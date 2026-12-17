// What the mod does to a layout tree, as pure functions: no `herdr` import, so
// `node --test` can check them against layout-shaped fixtures.

export const PANEL = "herdr-nudo-panel";
export const PANEL_ROW = "herdr-nudo-panel-row";
export const BUTTON = "herdr-nudo-button";
export const TABS_ROW = "herdr-nudo-tabs-row";
export const CTRL = "herdr-nudo-ctrl";
const OURS = [PANEL, PANEL_ROW, BUTTON, TABS_ROW];

export const clone = (x) => JSON.parse(JSON.stringify(x));

// The node with this id and its parent.
export function find(node, id, parent = null) {
  if (node?.id === id) return { node, parent };
  for (const child of node?.children ?? []) {
    const found = find(child, id, node);
    if (found) return found;
  }
  return null;
}

// The block that shows the active tab, and its parent.
export function findTab(node, parent = null) {
  if (node?.content?.tab) return { node, parent };
  for (const child of node?.children ?? []) {
    const found = findTab(child, node);
    if (found) return found;
  }
  return null;
}

// The controller is a floating block: floating lists sit on nodes, not in children.
export function ctrlOf(node) {
  const own = (node?.floating ?? []).find((f) => f.id === CTRL);
  if (own) return own;
  for (const child of node?.children ?? []) {
    const found = ctrlOf(child);
    if (found) return found;
  }
  return null;
}

// How the nudo button sits in the tab bar, by the mod that draws it. sheet-tabs (the
// `main` layout) has a 35 px row with its buttons at the foot; the others center theirs.
export function buttonGeometry(root) {
  if (find(root, "tabs")?.node?.content?.mod === "sheet-tabs") {
    return { foot: 35, h: 28, px: 9, gap: 6, radius: 7, text: 12.5 };
  }
  return { foot: null, h: 26, px: 8, gap: 5, radius: 6, text: 12 };
}

export const installed = (root) => Boolean(ctrlOf(root));

// The layout to go back to when nudo leaves the shown one: set only in the mod's own copy
// of one of Herdr's layouts (<name>-nudo).
export function copyToLeave(root, shown) {
  const original = ctrlOf(root)?.content?.props?.footprint?.copyOf;
  return original && shown === `${original}-nudo` ? original : null;
}

// layout.set takes repeated ids without complaint: keep the first of each of ours.
export function dedupe(root) {
  const seen = new Set();
  (function walk(node) {
    if (!node?.children) return;
    node.children = node.children.filter((child) => {
      if (!OURS.includes(child.id)) return true;
      if (seen.has(child.id)) return false;
      seen.add(child.id);
      return true;
    });
    node.children.forEach(walk);
  })(root);
  let ctrl = false;
  (function walk(node) {
    if (!node) return;
    if (node.floating) {
      node.floating = node.floating.filter((f) => f.id !== CTRL || (!ctrl && (ctrl = true)));
      if (!node.floating.length) delete node.floating;
    }
    (node.children ?? []).forEach(walk);
  })(root);
  return root;
}

const contains = (node, target) => node === target || (node?.children ?? []).some((c) => contains(c, target));

// The layout's corner radius: the tab block's pane frame, else the corners of the
// innermost container around it, else none.
export function layoutRadius(root) {
  const tab = findTab(root)?.node;
  if (!tab) return 0;
  if (tab.content.pane?.radius) return tab.content.pane.radius;
  let radius = 0;
  (function walk(node) {
    if (!node || !contains(node, tab)) return;
    if (node.corners?.radii) radius = node.corners.radii[0];
    (node.children ?? []).forEach(walk);
  })(root);
  return radius;
}

export function panelBlock(address, root) {
  const block = {
    id: PANEL, type: "block", size: { px: 420 }, content: { terminal: address },
    border: { width: 1, color: "border" }, focus: { border: { width: 1, color: "accent" } },
  };
  const radius = layoutRadius(root);
  if (radius) block.radius = radius;
  return block;
}

// Beside the active tab's block: after it in a row, or with it in a new row in a column.
export function insertPanel(root, block) {
  const tab = findTab(root);
  if (!tab?.parent) throw new Error("this layout has no tab block to dock beside");
  const kids = tab.parent.children;
  const i = kids.indexOf(tab.node);
  if (tab.parent.type === "row") {
    kids.splice(i + 1, 0, block);
    return;
  }
  const { size, ...rest } = tab.node;
  kids[i] = { id: PANEL_ROW, type: "row", ...(size ? { size } : {}), children: [rest, block] };
}

// The button goes right of a block with id "tabs" (the tab bar of Herdr's layouts and of
// most others), in a row that takes the bar's place. False when the layout has none.
export function insertButton(root, mod) {
  const tabs = find(root, "tabs");
  if (!tabs?.parent || tabs.parent.type !== "column") return false;
  const kids = tabs.parent.children;
  const { size, ...bar } = tabs.node;
  kids[kids.indexOf(tabs.node)] = {
    id: TABS_ROW, type: "row", ...(size ? { size } : {}), children: [
      { ...bar, size: { weight: 1 } },
      { id: BUTTON, type: "block", size: { px: 84 }, window_drag: true, content: { mod, props: { role: "button" } } },
    ],
  };
  return true;
}

export function insertCtrl(root, mod, footprint) {
  root.floating = [...(root.floating ?? []),
    { id: CTRL, content: { mod, props: { role: "ctrl", footprint } }, edge: "bottom", align: "end" }];
}

// Herdr's theme color behind the panel when nudo gives none of its own.
export const HERDR_BACKGROUND = "background";

// nudo's background and the terminals' opacity go together: with a background the
// terminals must be see-through or they cover it, and without one the layout's own
// opacity comes back. The panel always gets a background, Herdr's when nudo gives none:
// in a layout with see-through terminals, nudo without one would show the layout's
// image or color behind it. True when the tree changed.
export function applyLook(root, background, footprint) {
  const panel = find(root, PANEL)?.node;
  if (!panel) return false;
  const before = JSON.stringify([panel.background, root.terminal_opacity]);
  if (background) {
    panel.background = background;
    root.terminal_opacity = 0;
  } else {
    panel.background = HERDR_BACKGROUND;
    if (footprint?.opacity === null || footprint?.opacity === undefined) delete root.terminal_opacity;
    else root.terminal_opacity = footprint.opacity;
  }
  return before !== JSON.stringify([panel.background, root.terminal_opacity]);
}

// Puts the panel, the button and the controller in. The footprint records what has to
// go back on removal.
export function install(root, { mod, address, background, copyOf = null }) {
  const footprint = { opacity: root.terminal_opacity ?? null, copyOf };
  insertPanel(root, panelBlock(address, root));
  footprint.button = insertButton(root, mod);
  insertCtrl(root, mod, footprint);
  applyLook(root, background, footprint);
  return root;
}

// Takes out exactly what install put in. Returns the footprint it found.
export function uninstall(root) {
  const footprint = ctrlOf(root)?.content?.props?.footprint ?? {};
  (function walk(node) {
    if (!node) return;
    if (node.floating) {
      node.floating = node.floating.filter((f) => f.id !== CTRL);
      if (!node.floating.length) delete node.floating;
    }
    if (!node.children) return;
    node.children = node.children
      .filter((child) => child.id !== PANEL)
      .map((child) => {
        if (child.id === PANEL_ROW) {
          const inner = child.children.find((c) => c.id !== PANEL);
          return { ...inner, ...(child.size ? { size: child.size } : {}) };
        }
        if (child.id === TABS_ROW) {
          const { size: _weight, ...bar } = child.children.find((c) => c.id !== BUTTON);
          return { ...bar, ...(child.size ? { size: child.size } : {}) };
        }
        return child;
      });
    node.children.forEach(walk);
  })(root);
  if (footprint.opacity === null || footprint.opacity === undefined) delete root.terminal_opacity;
  else root.terminal_opacity = footprint.opacity;
  return footprint;
}

// Points the panel at another terminal, or puts it back if Herdr took it out (a terminal
// block leaves the layout when its terminal ends). True when the tree changed.
export function repair(root, address, background) {
  const panel = find(root, PANEL)?.node;
  const footprint = ctrlOf(root)?.content?.props?.footprint ?? {};
  if (panel?.content?.terminal === address) return applyLook(root, background, footprint);
  if (panel) panel.content = { terminal: address };
  else insertPanel(root, panelBlock(address, root));
  applyLook(root, background, footprint);
  return true;
}
