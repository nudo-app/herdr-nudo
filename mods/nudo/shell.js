// The shell code the panel's terminal runs before nudo, as plain strings: no `herdr`
// import, so `node --test` can run it against temporary HOMEs. It also finds nudo (in the
// login PATH or in ~/.cargo/bin) and installs it when it is missing.

// nudo comes from the login shell's PATH (Herdr started from the Dock doesn't have it),
// read through `env` so that any login shell works, fish included.
export const LOGIN_PATH = 'P=$("${SHELL:-/bin/sh}" -lc env 2>/dev/null | sed -n "s/^PATH=//p"); [ -n "$P" ] && export PATH="$P"';

// The editor nudo opens for the notes (`n`) comes from the user's rc files, and those
// are only read by an interactive shell: zsh reads .zshrc only with -i, and bash as a
// login shell skips .bashrc even with -i, so a bash whose .bash_profile doesn't source
// it needs a second try with -ic. One shell, not one per variable (-i costs about a
// second with a big rc). `</dev/null` keeps a `read` in the rc from hanging; an rc that
// asks for /dev/tty or runs `exec tmux` is not supported. Run after LOGIN_PATH: it
// leaves the login PATH in `login_path` (nudo is looked up with it) and exports EDITOR,
// VISUAL and the interactive PATH (the editor may need programs that only the rc adds).
//
// An interactive zsh takes the terminal's foreground process group and leaves it to the
// dead shell, so nudo can no longer read keys or enter raw mode. +m (no job control)
// keeps it from doing that, for zsh and bash alike. fish has no such flag and doesn't
// take the terminal that way as far as we know, so it gets plain -i.
export const EDITOR_ENV = `login_path=$PATH
case "\${SHELL:-/bin/sh}" in */fish) jc= ;; *) jc=+m ;; esac
E=$("\${SHELL:-/bin/sh}" $jc -ilc env </dev/null 2>/dev/null)
pick() { printf '%s\\n' "$E" | sed -n "s/^$1=//p" | tail -n 1; }
if [ -z "$(pick EDITOR)$(pick VISUAL)" ]; then E=$("\${SHELL:-/bin/sh}" $jc -ic env </dev/null 2>/dev/null); fi
for v in EDITOR VISUAL PATH; do
  val=$(pick "$v"); [ -n "$val" ] && export "$v=$val"
done`;

// nudo from the login PATH (`login_path` in the panel, where EDITOR_ENV has run; PATH in
// the controller, which only runs LOGIN_PATH), else from where nudo's installers put it.
export const FIND_NUDO = `find_nudo() { (PATH="\${login_path:-$PATH}:\${CARGO_HOME:-$HOME/.cargo}/bin"; command -v nudo); }`;

// nudo's and nudod's installer scripts from nudo's latest release. Each goes to a temporary
// file and then runs with sh, so a failed download is not hidden by the pipe and a
// half-downloaded script never runs.
export const INSTALL_NUDO = `install_nudo() {
  command -v curl >/dev/null 2>&1 || { printf "curl is missing: nudo can't be installed without it.\\n"; return 127; }
  for app in nudo nudod; do
    f=$(mktemp) || return 1
    curl --proto '=https' --tlsv1.2 -LsSf "https://github.com/nudo-app/nudo/releases/latest/download/$app-installer.sh" -o "$f" && sh "$f"
    ic=$?
    rm -f "$f"
    [ "$ic" -eq 0 ] || return "$ic"
  done
}`;

// Leaves nudo's path in n (status 0), or installs nudo once and, if it is still missing,
// waits for Enter (status 1): every install but the first follows an Enter.
export const ENSURE_NUDO = `ensure_nudo() {
  n=$(find_nudo); [ -n "$n" ] && return 0
  printf "nudo isn't installed. Installing nudo and nudod from github.com/nudo-app/nudo…\\n"
  install_nudo; ic=$?
  n=$(find_nudo); [ -n "$n" ] && return 0
  if [ "$ic" -eq 0 ]; then
    printf "\\nnudo was installed, but it isn't on your login shell's PATH or in %s.\\nPress Enter to try again.\\n" "\${CARGO_HOME:-$HOME/.cargo}/bin"
  else
    printf "\\nCouldn't install nudo (exit %s). See https://github.com/nudo-app/nudo/blob/main/docs/install.md,\\nthen press Enter to try again.\\n" "$ic"
  fi
  read -r _
  return 1
}`;

// What the controller's shell says when nudo is not there.
export const NUDO_MISSING = "nudo is not installed yet";
