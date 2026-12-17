import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOGIN_PATH, EDITOR_ENV } from "../mods/nudo/shell.js";

const which = (sh) => spawnSync("sh", ["-c", `command -v ${sh}`]).stdout.toString().trim();

// Runs what the panel's terminal runs before nudo, in a clean environment with a
// temporary HOME holding the given dotfiles; returns what the editor would inherit.
function run(shell, files) {
  const home = mkdtempSync(join(tmpdir(), "herdr-nudo-"));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(home, name), text);
    const code = `${LOGIN_PATH}\n${EDITOR_ENV}\nprintf 'EDITOR=%s\\nVISUAL=%s\\nPATH=%s\\nLOGIN=%s\\n' "$EDITOR" "$VISUAL" "$PATH" "$login_path"`;
    const r = spawnSync("env", ["-i", `HOME=${home}`, "PATH=/usr/bin:/bin", `SHELL=${shell}`, "sh", "-c", code],
      { encoding: "utf8", timeout: 30000 });
    const out = {};
    for (const line of r.stdout.split("\n")) {
      const i = line.indexOf("=");
      if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
    }
    return out;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

const zsh = which("zsh");
const bash = which("bash");
const fish = which("fish");

test("zsh: EDITOR, VISUAL and PATH come from .zshrc", { skip: !zsh }, () => {
  const r = run(zsh, { ".zshrc": 'export EDITOR=code-wait VISUAL=vim PATH="$HOME/bin:$PATH"\n' });
  assert.equal(r.EDITOR, "code-wait");
  assert.equal(r.VISUAL, "vim");
  assert.ok(r.PATH.includes("/herdr-nudo-"), "the rc's PATH is exported");
  assert.ok(!r.LOGIN.includes("herdr-nudo-"), "login_path keeps the login PATH");
});

test("bash: .bashrc only is read by the -ic fallback", { skip: !bash }, () => {
  const r = run(bash, { ".bashrc": "export EDITOR=nano\n" });
  assert.equal(r.EDITOR, "nano");
});

test("bash: .bash_profile is read by the login shell", { skip: !bash }, () => {
  const r = run(bash, { ".bash_profile": "export EDITOR=micro VISUAL=micro\n" });
  assert.equal(r.EDITOR, "micro");
  assert.equal(r.VISUAL, "micro");
});

test("an rc that prints noise and reads stdin does not hang or break the values", { skip: !zsh }, () => {
  const r = run(zsh, {
    ".zshrc": 'printf "\\033[31mwelcome\\033[0m\\n"\nread -r answer\nexport EDITOR=hx\n',
  });
  assert.equal(r.EDITOR, "hx");
});

test("no rc: the variables stay empty", { skip: !zsh }, () => {
  const r = run(zsh, {});
  assert.equal(r.EDITOR, "");
  assert.equal(r.VISUAL, "");
  assert.ok(r.PATH.length > 0);
});

test("fish: EDITOR comes from config.fish", { skip: !fish }, () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-nudo-"));
  try {
    spawnSync("mkdir", ["-p", join(home, ".config", "fish")]);
    writeFileSync(join(home, ".config", "fish", "config.fish"), "set -gx EDITOR hx\n");
    const code = `${LOGIN_PATH}\n${EDITOR_ENV}\nprintf '%s' "$EDITOR"`;
    const r = spawnSync("env", ["-i", `HOME=${home}`, "PATH=/usr/bin:/bin", `SHELL=${fish}`, "sh", "-c", code],
      { encoding: "utf8", timeout: 30000 });
    assert.equal(r.stdout, "hx");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// In a real terminal an interactive zsh takes the foreground process group and doesn't
// give it back, which breaks every later read. The tests above have no controlling
// terminal, so this one runs the fragment in a pty with sh as session leader.
const python = which("python3");
for (const [name, shell] of [["zsh", zsh], ["bash", bash]]) {
  test(`${name}: the terminal still works after the interactive shell (pty)`, { skip: !(python && shell) }, () => {
    const home = mkdtempSync(join(tmpdir(), "herdr-nudo-"));
    try {
      writeFileSync(join(home, ".zshrc"), "export EDITOR=hx\n");
      writeFileSync(join(home, ".bashrc"), "export EDITOR=hx\n");
      const code = `${LOGIN_PATH}\n${EDITOR_ENV}\nstty -echo || exit 3\nread -r line || exit 4\nprintf 'GOT:%s:%s\\n' "$line" "$EDITOR"`;
      const driver = `
import os, pty, sys, time, select
pid, fd = pty.fork()
if pid == 0:
    os.execvpe("env", ["env", "-i", "HOME=" + sys.argv[1], "PATH=/usr/bin:/bin", "SHELL=" + sys.argv[2], "sh", "-c", sys.argv[3]], os.environ)
out = b""
deadline = time.time() + 20
sent = False
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 0.2)
    if r:
        try:
            d = os.read(fd, 4096)
        except OSError:
            break
        if not d: break
        out += d
    elif not sent and time.time() > deadline - 17:
        os.write(fd, b"hello\\n"); sent = True
_, status = os.waitpid(pid, 0)
print(os.waitstatus_to_exitcode(status))
print(out.decode(errors="replace"))
`;
      const r = spawnSync(python, ["-I", "-c", driver, home, shell, code], { encoding: "utf8", timeout: 40000 });
      const [exit, ...rest] = r.stdout.split("\n");
      assert.equal(exit, "0", r.stdout + r.stderr);
      assert.match(rest.join("\n"), /GOT:hello:hx/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}
