# nudo

nudo's task list in a terminal docked right of the active tab, in whatever layout the person is using, with a **nudo** button beside the tab bar that shows or hides it. The list follows the folder of the focused terminal and wears nudo's theme background.

![nudo](preview.png)

## What you see

- **The panel:** a terminal block 420px wide, right of the block that shows the active tab (the block whose `content.tab` is set), running `nudo --follow <follow file>`. nudo opens the inbox when the directory it starts in (`~`) is no project, and the project followed as soon as the follow file names one. Its content is `{terminal: <address>}`, the address `hc run` returned. It has `border: {width: 1, color: "border"}` and `focus: {border: {width: 1, color: "accent"}}`, and the same corner radius as the layout's tab pane: the tab block's `pane.radius` when it is above 0, else the first of the `corners.radii` of the innermost container around it, else square. With nudo's `tui.background = "theme"` the block's `background` is nudo's theme background (`#` + `nudo theme show --json`'s `background`, e.g. `#24283b` for tokyonight-storm). Otherwise, or when the theme has no background (`null`, as in `default`), it is `"background"`, Herdr's theme color: in a layout whose terminals are already see-through (the shipped `islands` and `win98` have `terminal_opacity: 0`), a panel without one would show the layout's image or color through nudo.
- **The button:** an 84px block right of the block whose id is `tabs`. In it, at the right with 8px padding, sits a button with a 14px icon (a check inside a circle, `nudo.svg`) and the word "nudo". Its geometry follows the `tabs` block's mod (`buttonGeometry`): with `sheet-tabs` (the `main` layout) it is 28px tall, 9px side padding, 7px radius, 12.5px text, 6px gap, at the foot of a 35px row; with any other tab bar it is 26px tall, 8px padding, 6px radius, 12px text, 5px gap, centered vertically. Either way it is level with Herdr's own buttons. Layouts without a `tabs` block get no button.
- **The controller:** a floating block at the bottom end that draws nothing.
- **The install dialog:** `mod.open {name: "nudo"}` opens a 2×2px frameless dialog that does its work and closes. Nothing to see.

## How it behaves

- **`mod.open {name: "nudo"}`** (`cmd-alt-n` / `ctrl-alt-n`, palette **nudo: show or hide the panel**): if the shown layout has no controller, installs nudo into it. If the controller is there but the panel isn't, puts the panel back. Otherwise it toggles the panel's `hidden`.
- **Installing into Herdr's own layouts** (`main`, `terminals`, `win98`) goes through a copy: switch to `<name>-nudo` if it exists, else `layout.clone {name, as: "<name>-nudo"}`, wait until `shared("layout")` is the copy, then install there. Other layouts are changed in place.
- **The button:** nudo's lime (`#bbdd3a`, `#c5e258` under the mouse) with black text and icon while the panel shows; no fill and `muted` text while it's hidden, `hover` background under the mouse. A click toggles the panel, or runs `nudo.repair` when the panel is gone. It stops mouse-down from reaching the draggable tab bar.
- **`q` in nudo:** nudo quits and starts again 0.5s later. The terminal never ends.
- **nudo missing or failing:** if `nudo` isn't on the login shell's `PATH` or in `${CARGO_HOME:-~/.cargo}/bin`, the panel runs the two installer scripts once. If it's still missing afterwards, it shows the exit code and waits for Enter, and each new attempt follows an Enter. The controller never installs: while nudo is missing, it silences the "nudo is not installed yet" error and the theme loop retries every 3s, doubling up to 60s. After three non-zero exits within 2s of starting, it says "nudo keeps failing" and waits for Enter. It never spins.
- **Every 3s** the controller checks that the `herdr-nudo` terminal is live and the panel is in the layout, and repairs whichever is missing. While repairs fail, the wait doubles up to 60s, and each distinct error shows once as an error toast titled "nudo".
- **Theme:** when the controller starts, and on every change in nudo's config folder (which holds `themes/` too), it reads `tui.background`. With `theme`, it sets the panel's `background` and the root's `terminal_opacity: 0`. Otherwise, or when the theme has no background, it sets the panel's `background` to `"background"` and restores the layout's own opacity.
- **Follow:** on every focus change it writes the focused terminal's `cwd` and a newline to `~/.local/state/herdr-nudo/follow`, skipping nudo's own terminal and spaces on other machines. `nudo --follow` switches project to match.
- **`nudo.uninstall`** (palette **nudo: remove from this layout**): in a layout it changed in place, takes out exactly what it added and restores `terminal_opacity`. In its own copy `<name>-nudo`, opens a dialog that switches to `<name>`, then deletes `layouts/<name>-nudo.json`, `layouts/.state/<name>-nudo.json` and `layouts.<name>-nudo` in `settings.json`. In both cases, it kills the `herdr-nudo` terminal when no other layout file still holds the controller (in place, before writing the layout: see Watch out).

## Built from

- `mods/nudo/mod.json`: `place: "none"`; `overlay: {kind: "dialog", width: 2, height: 2, frame: "none"}`; two palette entries, `mod.open {name: "nudo"}` and `nudo.uninstall`.
- `mods/nudo/main.js`: one view, with a role from `props()`:
  - **dialog** (no `role`, and `props().overlay` set by `mod.open`): install / repair / `layout.toggle {id}`, then `closeOverlay`.
  - **ctrl** (`props().role === "ctrl"`): a `nextCommand()` loop for `toggle` (for keys: `nudo.toggle`), `repair` and `uninstall`; the 3s repair loop; the theme loop on `watchFolder`; follow from `render()`.
  - **button** (`role: "button"`): the button.
  - **leave** (`role: "leave"`, with `copy` and `original`): the uninstall dialog for a copy.
- `mods/nudo/tree.js`: the layout changes as pure functions on a cloned tree (`install`, `uninstall`, `repair`, `applyLook`, `dedupe`, `copyToLeave`), written back with `layout.set {layout}`. Ids: `herdr-nudo-panel`, `herdr-nudo-panel-row`, `herdr-nudo-button`, `herdr-nudo-tabs-row`, `herdr-nudo-ctrl`.
  - **The panel** goes after the tab block when its parent is a row. When the parent is a column, the tab block and the panel go into a new row `herdr-nudo-panel-row` that takes the tab block's `size`.
  - **The button:** the `tabs` block (in a column) becomes a row `herdr-nudo-tabs-row` with the bar's `size`, holding the bar (`size: {weight: 1}`) and the button block (`{px: 84}`, `window_drag: true`).
  - **The controller** goes in the root's `floating` list (`edge: "bottom", align: "end"`). Its `props.footprint` holds `{opacity, copyOf, button}`: the layout's `terminal_opacity` before install (or `null`), the original's name when the layout is the mod's copy, and whether a button was added.
- `herdr` functions: `run`, `layout`, `layouts`, `shared("layout")`, `props`, `nextCommand`, `openOverlay`, `closeOverlay`, `exec`, `hc`, `home`, `appHome`, `checking`, `notify`, `focused`, `spaces`, `terminals`, `theme`, `watchFolder`, `readTextFile`, `writeTextFile`. Commands: `layout.set`, `layout.toggle`, `layout.clone`, `layout.switch`, `nudo.repair`.
- Programs:
  - **The terminal:** after `mkdir -p ~/.local/state/herdr-nudo`, `hc run --json --name herdr-nudo --keep --no-parent --outlive-parent --bg --cwd ~ -- sh -c <loop> sh <follow file>`, which prints `{address, …}`; the loop runs `nudo --follow "$1"`. nudo is found with `find_nudo`: the `PATH` of `"${SHELL:-/bin/sh}" -lc env` (the login shell) plus `${CARGO_HOME:-$HOME/.cargo}/bin`. When it's missing, `ensure_nudo` runs `install_nudo`, which downloads `https://github.com/nudo-app/nudo/releases/latest/download/<app>-installer.sh` (for `nudo`, then `nudod`) with `curl --proto '=https' --tlsv1.2 -LsSf` to a `mktemp` file and runs it with `sh`. The snippets (`FIND_NUDO`, `INSTALL_NUDO`, `ENSURE_NUDO`) live in `mods/nudo/shell.js`. `EDITOR`, `VISUAL` and `PATH` for the editor come from one interactive shell, `-ilc env </dev/null` (with `-ic` as a fallback when it brings neither editor variable, for a bash whose login files don't source `.bashrc`), because zsh only reads `.zshrc` interactively. That way it works with any shell, fish included, and with Herdr started from the Dock. The shell code lives in `mods/nudo/shell.js`.
  - **Reading nudo's settings**, run the same way through `sh -c` (the login `PATH`, then `find_nudo`, which is also how the controller's other nudo commands run): `nudo config get tui.background --json` (`{value}`), `nudo theme show --json` (`{background}`, hex without `#`, or null) and `nudo config --json` (`{path}`, the config file: watch its folder).
  - **Deleting a copy:** `exec("rm", ["-f", …])`; `settings.json` with `readTextFile` and `writeTextFile(path, text, expected)`.
- `mods/nudo/nudo.svg`: 24×24, stroke `currentColor` 2px, round caps: a circle r=9 and a check.
- `keys.json`: `{"global": {"cmd-alt-n": "mod.open:nudo", "ctrl-alt-n": "mod.open:nudo"}}`.
- `package.json` with `"type": "module"` and `test/tree.test.js`: `node --test` on synthetic trees shaped like `main`, `terminals`, `win98` and a personal layout; `test/shell.test.js` runs the terminal's shell fragment under `env -i` with temporary HOMEs (zsh, bash, fish when installed), plus the lookup of nudo and the install with a fake `curl`, and without `curl`.

## Watch out

- **A terminal block leaves the layout when its terminal ends.** That's why nudo runs in a loop that never exits, and why the controller repairs both the terminal and the block.
- **`layout.set` takes repeated ids without complaint.** Run `dedupe` before every write: a controller that looked for itself only in `children` once added four panels.
- **The controller lives in `floating`, not in `children`.** Search both.
- **A copy opened with `mod.open` gets its overlay id from `props()`,** not from the `init` argument.
- **`mod.json`'s overlay `width`/`height` of 1 or less is a share of the window.** Use 2px for the invisible dialog.
- **Herdr's own layouts reject structural `layout.set`.** Clone first.
- **`layout.clone` refuses a name** that still has options in `settings.json` (left behind by a copy deleted by hand). Drop them first.
- **Mods start fresh on another layout,** so the controller dies on `layout.switch`. Uninstalling from a copy needs a dialog, and `layout()` lags just behind `layout.set`.
- **Taking the controller's block out of the layout ends the controller,** right after `layout.set`. So `nudo.uninstall` in place kills the terminal first (when no other layout holds the controller) and only then writes the layout without nudo, with the repair loop paused so it doesn't start the terminal again. Killed after `layout.set`, the terminal stayed alive with nobody to stop it.
- **`layout.set` folds the layout's saved clicks into the file** and deletes `layouts/.state/<name>.json`.
- **The panel's background only shows with the root's `terminal_opacity` below 1,** and that applies to every terminal of the layout. Background and opacity change together.
- **The controller draws an empty `div()` and still counts as shown,** so `nudo.repair` and `nudo.uninstall` reach it.
- **The follow write is async:** read the file first, since `writeTextFile` needs its current text as `expected`.
- **`hc ls --json` reports the loop's terminal with `agent: "sh"`.** Anything else means herdr-core gave it back as a plain shell (it does after every restart of the computer, keeping the name): kill it and start another. The repair loop checks the agent too, not only the name, and reads it from `hc ls`: `terminals()` leaves `agent` out. The loop's children (nudo, the installer) don't change it.
- **The mod's name `nudo` appears in `MOD`,** in the icon path `mods/nudo/nudo.svg`, in `mod.json` and in `keys.json`. Rename all of them together.
- **Limits:** macOS and Linux only; the automatic install needs Linux with glibc. Spaces on other machines don't follow. One nudo terminal is shared by every layout that has the mod.

## Done when

- `herdr-app check mods/nudo` passes and `node --test` passes.
- In `main`, `mod.open {name: "nudo"}` switches to `main-nudo` with the panel right of the tab, the button right of the tab bar, and the theme background.
- Pressing `mod.open` again hides and shows the panel without adding blocks. `q` in nudo restarts it. `hc kill herdr-nudo` is repaired within 5s.
- In `terminals` the tab block and panel share a new row. In `win98` there is a panel and no button.
- Switching `tui.background` between `theme` and `terminal` changes the panel's background and the layout's `terminal_opacity` within seconds.
- With a HOME without nudo, the panel installs nudo and nudod, starts nudo, and the theme applies without a restart. Without network, it shows "Couldn't install nudo (exit N)" and doesn't retry until Enter is pressed.
- Focusing a terminal in another project makes nudo show that project.
- **nudo: remove from this layout** in `main-nudo` shows `main`, and leaves no `main-nudo` file, saved clicks or settings entry. In a personal layout it leaves the tree as it was, apart from saved clicks.
