# nudo for Herdr

A [Herdr](https://herdr.dev) mod that docks [nudo](https://github.com/nudo-app/nudo)'s task list beside your terminals, so you can see your agents and your tasks side by side. A button next to the tab bar shows or hides it, and the list follows the folder of the terminal you're in.

![nudo docked on the right of Herdr's terminals layout](preview.png)

## What it needs

- Herdr 0.1.21 or later, on macOS or Linux (Windows isn't supported yet).
- [nudo](https://github.com/nudo-app/nudo), on your login shell's `PATH` or in `~/.cargo/bin`. If it isn't there, the mod installs nudo and nudod with nudo's installer scripts, which needs `curl` and macOS or Linux with glibc. If you prefer Homebrew or cargo, install nudo first, following nudo's [install guide](https://github.com/nudo-app/nudo/blob/main/docs/install.md).

## Install

Ask your agent in Herdr to add the mod from `https://github.com/nudo-app/herdr-nudo`. To add it by hand:

1. Copy `mods/nudo/` to `~/.config/herdr-app/mods/nudo/`.
2. Merge `keys.json` into `~/.config/herdr-app/keys.json`. It binds `cmd-alt-n` (macOS) and `ctrl-alt-n` (Linux) to `mod.open:nudo`.
3. Run `herdr-app check ~/.config/herdr-app/mods/nudo`.

Then press `cmd-alt-n`, or pick **nudo: show or hide the panel** in the command palette. The first time, this adds nudo to the layout you're looking at. After that, the same key or palette entry shows or hides the panel, and so does the **nudo** button beside the tab bar. Layouts without a tab bar get no button: use the key or the palette there.

## Before you install

The mod reaches beyond its own folder:

- **It changes your layout.** It adds three blocks to the layout you install it into: the panel, the button and a hidden controller. **nudo: remove from this layout** takes them out again.
- **Herdr's own layouts get a copy.** `main`, `terminals` and `win98` can't take new blocks, so the mod clones the one you're on as `<name>-nudo` and switches to it. That copy doesn't pick up changes Herdr makes to the original in later versions: remove nudo and install it again after updating Herdr. Removing nudo from the copy switches back to the original and deletes the copy.
- **It installs nudo without asking.** The first time the panel can't find nudo, it downloads and runs `nudo-installer.sh` and `nudod-installer.sh` from the latest release of nudo-app/nudo. Those scripts put the binaries in `~/.cargo/bin` (or `$CARGO_HOME/bin`) and create `~/.cargo/env` and `env.fish` if they're missing. They add `. "$HOME/.cargo/env"` to `.profile`, to whichever of `.bashrc`, `.bash_profile` and `.bash_login` exist, and to `.zshrc` (or `.zshenv`), and create `~/.config/fish/conf.d/nudo.env.fish` and `nudod.env.fish`; none of this happens if `~/.cargo/bin` is already on your `PATH`. They write receipts to `~/.config/nudo/` and `~/.config/nudod/`. If the install fails, the panel shows the exit code and waits for Enter.
- **It runs programs.** `hc` keeps a terminal named `herdr-nudo` running `nudo` in a loop. When you press `q`, nudo starts again. The first time, the panel runs `curl` and `sh` to install nudo. The mod also runs `nudo` to read its config and theme, and `mkdir` and `rm` for its own files.
- **It reads and writes files** outside its folder: the layout files and their saved clicks, `settings.json` (to drop the options of a copy it deletes), and `~/.local/state/herdr-nudo/follow`, where it writes the focused terminal's folder for `nudo --follow`.
- **It makes terminals see-through.** With nudo's `tui.background = "theme"`, the panel gets the theme's background, and the layout's `terminal_opacity` is set to 0 so nudo's own colors show. With `tui.background = "terminal"`, or a nudo theme without a background of its own (such as `default`), the panel gets Herdr's theme background and the layout's own opacity comes back.

## Remove

Pick **nudo: remove from this layout** in the palette on each layout that has it, then delete `~/.config/herdr-app/mods/nudo/` and the keys you merged.

To also remove nudo itself, run `nudo uninstall`. It shows what it will do and asks first, then stops nudod and removes `nudo`, `nudod` and their installer receipts. Your tasks and settings stay; `nudo uninstall --purge` deletes them too. See nudo's [uninstall guide](https://github.com/nudo-app/nudo/blob/main/docs/install.md#uninstalling).

`nudo uninstall` leaves the `PATH` setup the installer scripts added, which rustup uses too. If you don't use Rust, you can also delete `~/.config/fish/conf.d/nudo.env.fish` and `nudod.env.fish`, remove the `. "$HOME/.cargo/env"` line from your shell files, and delete `~/.cargo/env` and `env.fish`.

## Build it yourself

[RECIPE.md](RECIPE.md) describes the mod for an agent that builds it from an empty folder.

## Development

`node --test` runs the tests of `mods/nudo/tree.js`, the layout changes, against trees shaped like Herdr's layouts, and of `mods/nudo/shell.js`, the shell code that finds and installs nudo and finds your editor, against temporary HOMEs.

## License

[MIT](LICENSE)

The nudo name and logo (`art/nudo-logo.svg`) are trademarks and are not covered by the MIT licence: see nudo's [trademark policy](https://github.com/nudo-app/nudo/blob/main/TRADEMARKS.md).
