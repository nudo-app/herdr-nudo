// The shell code the panel's terminal runs before nudo, as plain strings: no `herdr`
// import, so `node --test` can run it against temporary HOMEs.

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
