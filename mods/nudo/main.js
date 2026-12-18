// nudo's task list docked beside the terminals, with a button by the tab bar.
// One mod, three roles, chosen by props():
//  - the dialog `mod.open {name: "nudo"}` opens (palette, key): installs nudo into the
//    shown layout, or shows/hides the panel, or puts it back; then closes itself;
//  - "ctrl", a floating block that draws nothing: keeps nudo's terminal and the panel
//    alive, tells nudo the focused folder, follows nudo's theme, and takes the
//    nudo.toggle / nudo.repair / nudo.uninstall commands;
//  - "button", a block right of the tab bar: shows or hides the panel.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  run, theme, layout, layouts, props, shared, nextCommand, exec, hc, home, appHome, checking,
  notify, focused, spaces, terminals, watchFolder, readTextFile, writeTextFile, openOverlay, closeOverlay,
} from "herdr";
import * as tree from "./tree.js";
import { LOGIN_PATH, EDITOR_ENV, FIND_NUDO, INSTALL_NUDO, ENSURE_NUDO, NUDO_MISSING } from "./shell.js";

const MOD = "nudo";
const TERM = "herdr-nudo";
// nudo's accent (the brand color) for the button while the panel shows, and 15% towards white.
const LIME = "#bbdd3a";
const LIME_HOVER = "#c5e258";
// Herdr's own layouts: their structure can't change, so nudo goes into a copy.
const SHIPPED = ["main", "terminals", "win98"];
const stateDir = () => `${home()}/.local/state/herdr-nudo`;
const followFile = () => `${stateDir()}/follow`;
const sleep = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, resolve));

// --- running nudo ---------------------------------------------------------------------

// The controller never installs nudo, it only finds it: the panel's terminal installs it.
async function nudo(...args) {
  const script = `${LOGIN_PATH}\n${FIND_NUDO}\nn=$(find_nudo); [ -n "$n" ] || { echo "${NUDO_MISSING}" >&2; exit 127; }; exec "$n" "$@"`;
  const r = await exec("sh", ["-c", script, "sh", ...args]);
  if (r.code === 127 && r.stderr.trim() === NUDO_MISSING) throw Object.assign(new Error(NUDO_MISSING), { missing: true });
  if (r.code !== 0) throw new Error(r.stderr.trim() || `nudo ${args.join(" ")} exited with ${r.code}`);
  return JSON.parse(r.stdout);
}

// The terminal runs nudo in a loop that never ends: when a terminal ends, Herdr takes
// its block out of the layout. `q` quits nudo and it starts again (a new build after an
// install, too). A nudo that fails at once three times waits for Enter instead of
// spinning. A missing nudo is installed once; if that fails, the loop waits for Enter
// before trying again.
const LOOP = `${LOGIN_PATH}
${EDITOR_ENV}
${FIND_NUDO}
${INSTALL_NUDO}
${ENSURE_NUDO}
fails=0
while :; do
  ensure_nudo || continue
  start=$(date +%s)
  "$n" --follow "$1"; code=$?
  if [ "$code" -ne 0 ] && [ $(( $(date +%s) - start )) -lt 2 ]; then fails=$((fails + 1)); else fails=0; fi
  if [ "$fails" -ge 3 ]; then
    printf "\\nnudo keeps failing (exit %s). Press Enter to try again.\\n" "$code"
    read -r _; fails=0
  fi
  sleep 0.5
done`;

// The live terminal named TERM, as `hc ls` describes it: terminals() leaves out `agent`.
async function findTerminal() {
  const all = JSON.parse((await hc(["ls", "--json"])).stdout || "{}").terminals ?? [];
  return all.find((x) => x.name === TERM && x.state === "live");
}

// The loop runs under sh; another program means herdr-core gave it back as a shell, as it
// does after the computer restarts, under the same name.
const isLoop = (t) => t?.agent === "sh";

async function ensureTerminal() {
  const t = await findTerminal();
  if (isLoop(t)) return t.address;
  if (t) await hc(["kill", t.address]);
  await exec("mkdir", ["-p", stateDir()]);
  const r = await hc(["run", "--json", "--name", TERM, "--keep", "--no-parent", "--outlive-parent",
    "--bg", "--cwd", home(), "--", "sh", "-c", LOOP, "sh", followFile()]);
  return JSON.parse(r.stdout).address;
}

// nudo's background, when nudo paints it (tui.background = theme); else null.
async function nudoBackground() {
  try {
    if ((await nudo("config", "get", "tui.background", "--json")).value !== "theme") return null;
    const bg = (await nudo("theme", "show", "--json")).background;
    return bg ? `#${bg}` : null;
  } catch (e) {
    if (!e.missing) report(e);
    return null;
  }
}

// --- the layout -----------------------------------------------------------------------

function setLayout(root) {
  run("layout.set", { layout: tree.dedupe(root) });
}

async function waitFor(cx, test) {
  for (let i = 0; i < 40; i++) {
    if (test()) return true;
    await sleep(cx, 50);
  }
  return test();
}

// A copy deleted by hand leaves its saved options in settings.json, and layout.clone
// refuses that name until they go.
async function dropStaleOptions(name) {
  const path = `${appHome()}/settings.json`;
  const text = await readTextFile(path);
  const json = text ? JSON.parse(text) : null;
  if (!json?.layouts?.[name]) return;
  delete json.layouts[name];
  await writeTextFile(path, JSON.stringify(json, null, 2) + "\n", text);
}

async function install(cx) {
  let copyOf = null;
  const shown = shared("layout");
  if (SHIPPED.includes(shown)) {
    // <name>-nudo is the mod's copy, made now or before: removing nudo deletes it.
    const copy = `${shown}-nudo`;
    copyOf = shown;
    if (layouts().includes(copy)) run("layout.switch", { name: copy });
    else {
      await dropStaleOptions(copy);
      run("layout.clone", { name: shown, as: copy });
    }
    if (!(await waitFor(cx, () => shared("layout") === copy))) throw new Error(`could not switch to the layout ${copy}`);
    if (tree.installed(layout())) return;
  }
  const [address, background] = await Promise.all([ensureTerminal(), nudoBackground()]);
  setLayout(tree.install(tree.clone(layout()), { mod: MOD, address, background, copyOf }));
}

async function repair() {
  const [address, background] = await Promise.all([ensureTerminal(), nudoBackground()]);
  const root = tree.clone(layout());
  if (tree.repair(root, address, background)) setLayout(root);
}

function toggle(cx) {
  if (tree.find(layout(), tree.PANEL)) run("layout.toggle", { id: tree.PANEL });
  else cx.spawn(async () => repair().catch(report));
}

// Set while uninstall() takes nudo out, so the repair loop doesn't bring back the
// terminal it has just killed.
let leaving = false;

// Out of the shown layout. In the mod's copy of one of Herdr's layouts, back to that
// layout and the copy deleted, by a dialog: switching layouts ends this controller.
// Elsewhere the terminal goes first: this controller runs here, and taking its block out
// of the layout ends it, so nothing after setLayout would run.
async function uninstall() {
  const shown = shared("layout");
  const original = tree.copyToLeave(layout(), shown);
  if (original) {
    openOverlay({ mod: MOD, kind: "dialog", width: 2, height: 2, frame: "none", props: { role: "leave", copy: shown, original } });
    return;
  }
  const root = tree.clone(layout());
  tree.uninstall(root);
  leaving = true;
  try {
    await killIfUnused(shown);
  } finally {
    setLayout(root);
  }
}

async function leaveCopy(cx, copy, original) {
  run("layout.switch", { name: original });
  if (!(await waitFor(cx, () => shared("layout") === original))) throw new Error(`could not switch to the layout ${original}`);
  const home = appHome();
  await exec("rm", ["-f", `${home}/layouts/${copy}.json`, `${home}/layouts/.state/${copy}.json`]);
  await dropStaleOptions(copy);
  await killIfUnused(copy);
}

// The terminal is shared by every layout nudo is in: it goes with the last one.
// `skip`: the layout nudo has just left (layout() lags behind layout.set).
async function killIfUnused(skip) {
  for (const name of layouts()) {
    if (name === skip) continue;
    const text = await readTextFile(`${appHome()}/layouts/${name}.json`);
    if (text?.includes(tree.CTRL)) return;
  }
  await hc(["kill", TERM]).catch(() => {});
}

// Each distinct error once: the controller retries every few seconds.
const reported = new Set();
function report(e) {
  const body = String(e?.message ?? e);
  if (reported.has(body)) return;
  reported.add(body);
  notify({ title: "nudo", body, level: "error" });
}

// --- the views ------------------------------------------------------------------------

export default class Nudo extends View {
  init(_props, cx) {
    // A copy opened with mod.open gets its overlay's id from props(), not this argument.
    const p = props() ?? {};
    this.role = p.role ?? (p.overlay ? "dialog" : null);
    if (checking()) return;
    if (this.role === "dialog") this.runDialog(p.overlay, cx);
    if (this.role === "ctrl") this.runCtrl(cx);
    if (this.role === "leave") {
      cx.spawn(async (cx) => {
        await leaveCopy(cx, p.copy, p.original).catch(report);
        closeOverlay(p.overlay);
      });
    }
  }

  runDialog(overlay, cx) {
    cx.spawn(async (cx) => {
      try {
        const root = layout();
        if (!tree.installed(root)) await install(cx);
        else if (!tree.find(root, tree.PANEL)) await repair();
        else run("layout.toggle", { id: tree.PANEL });
      } catch (e) {
        report(e);
      }
      closeOverlay(overlay);
    });
  }

  runCtrl(cx) {
    // Commands from the palette, keys and the button.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "toggle") toggle(cx);
        if (command === "repair") repair().catch(report);
        if (command === "uninstall") uninstall().catch(report);
      }
    });
    // The terminal and the panel's block, back if they went; slower while it fails.
    cx.spawn(async (cx) => {
      let wait = 3000;
      for (;;) {
        try {
          if (!leaving && (!isLoop(await findTerminal()) || !tree.find(layout(), tree.PANEL))) await repair();
          wait = 3000;
        } catch (e) {
          report(e);
          wait = Math.min(wait * 2, 60000);
        }
        await sleep(cx, wait);
      }
    });
    // nudo's look: now (another layout may have changed it), then on every change of
    // nudo's config folder, which holds its themes too.
    cx.spawn(async (cx) => {
      let folder = null;
      let wait = 3000;
      for (;;) {
        // nudo may not be installed yet (the panel installs it): try again until it is.
        if (!folder) {
          try {
            folder = (await nudo("config", "--json")).path.replace(/\/[^/]*$/, "");
          } catch (e) {
            if (!e.missing) report(e);
          }
        }
        const background = await nudoBackground();
        const root = tree.clone(layout());
        const footprint = tree.ctrlOf(root)?.content?.props?.footprint;
        if (tree.applyLook(root, background, footprint)) setLayout(root);
        if (folder) await watchFolder(folder);
        else {
          await sleep(cx, wait);
          wait = Math.min(wait * 2, 60000);
        }
      }
    });
  }

  // Tells nudo the focused terminal's folder; render runs on every focus change.
  follow() {
    const f = focused();
    if (!f?.terminal || !f.cwd || f.cwd === this.followed) return;
    if (spaces().find((s) => s.id === f.space)?.machine) return;
    if (terminals().find((t) => t.address === f.terminal)?.name === TERM) return;
    this.followed = f.cwd;
    readTextFile(followFile())
      .then((old) => writeTextFile(followFile(), `${f.cwd}\n`, old))
      .catch(report);
  }

  render() {
    if (this.role === "ctrl" && !checking()) this.follow();
    if (this.role !== "button") return div();
    const t = theme();
    const panel = tree.find(layout(), tree.PANEL)?.node;
    const on = Boolean(panel && !panel.hidden);
    const stop = (_e, cx) => cx.stop_propagation();
    // Level with Herdr's own buttons: the geometry depends on the tab bar's mod. Lime
    // while the panel shows, nudo's accent with black text and icon.
    const g = tree.buttonGeometry(layout());
    const btn = h_flex().id("nudo-toggle").h(g.h).px(g.px).gap(g.gap).flex_none().items_center().rounded(g.radius)
      .text_size(g.text).text_color(on ? "#000000" : t.muted).when(on, (el) => el.bg(LIME))
      .hover((s) => s.bg(on ? LIME_HOVER : t.hover)).on_mouse_down("left", stop)
      .on_click(() => (panel ? run("layout.toggle", { id: tree.PANEL }) : run(`${MOD}.repair`)))
      .child(svg(`mods/${MOD}/nudo.svg`).size(14)).child("nudo");
    if (g.foot == null) return h_flex().size_full().items_center().justify_end().pr(8).child(btn);
    return h_flex().size_full().items_end().justify_end().pr(8)
      .child(h_flex().h(g.foot).flex_none().items_center().child(btn));
  }
}
