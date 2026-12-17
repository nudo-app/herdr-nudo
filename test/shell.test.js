import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, chmodSync, symlinkSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOGIN_PATH, EDITOR_ENV, FIND_NUDO, INSTALL_NUDO, ENSURE_NUDO } from "../mods/nudo/shell.js";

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

// --- finding and installing nudo -------------------------------------------------------

const exe = (path, text) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

// Runs `code` under sh in a clean environment with a temporary HOME; `setup` prepares it.
function inHome(code, { setup = () => {}, env = [], path = "/usr/bin:/bin", input } = {}, check) {
  const home = mkdtempSync(join(tmpdir(), "herdr-nudo-"));
  try {
    setup(home);
    const r = spawnSync("env", ["-i", `HOME=${home}`, `PATH=${path.replaceAll("$HOME", home)}`, "SHELL=/bin/sh", ...env.map((e) => e.replaceAll("$HOME", home)), "sh", "-c", code],
      { encoding: "utf8", timeout: 30000, input });
    return check(r, home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

const fakeNudo = (home, dir = ".cargo/bin") => exe(join(home, dir, "nudo"), "#!/bin/sh\n");

// A curl that logs its arguments and either fails with 22 or writes an installer that
// puts an executable nudo into ~/.cargo/bin.
const fakeCurl = (fail) => (home) => {
  const body = fail
    ? "exit 22"
    : `while [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done
printf 'mkdir -p "$HOME/.cargo/bin"\\nprintf "#!/bin/sh\\\\n" > "$HOME/.cargo/bin/nudo"\\nchmod +x "$HOME/.cargo/bin/nudo"\\n' > "$out"`;
  exe(join(home, "fakebin", "curl"), `#!/bin/sh\necho "$@" >> "$HOME/curl.log"\n${body}\n`);
};

test("the panel finds nudo in ~/.cargo/bin", () => {
  inHome(`${LOGIN_PATH}\n${EDITOR_ENV}\n${FIND_NUDO}\nfind_nudo`, { setup: (h) => fakeNudo(h) }, (r, home) => {
    assert.equal(r.stdout.trim(), join(home, ".cargo/bin/nudo"));
  });
});

test("the controller, which has no EDITOR_ENV, finds nudo in ~/.cargo/bin", () => {
  inHome(`${LOGIN_PATH}\n${FIND_NUDO}\nfind_nudo`, { setup: (h) => fakeNudo(h) }, (r, home) => {
    assert.equal(r.stdout.trim(), join(home, ".cargo/bin/nudo"));
  });
});

test("find_nudo honors CARGO_HOME and prints nothing when nudo is missing", () => {
  inHome(`${FIND_NUDO}\nfind_nudo`, { env: ["CARGO_HOME=$HOME/ch"], setup: (h) => fakeNudo(h, "ch/bin") }, (r, home) => {
    assert.equal(r.stdout.trim(), join(home, "ch/bin/nudo"));
  });
  inHome(`${FIND_NUDO}\nfind_nudo`, { env: ["CARGO_HOME=$HOME/ch"] }, (r) => {
    assert.equal(r.stdout.trim(), "");
  });
});

test("ensure_nudo installs nudo and nudod once and leaves nudo's path in n", () => {
  const code = `${FIND_NUDO}\n${INSTALL_NUDO}\n${ENSURE_NUDO}\nensure_nudo; echo "rc=$? n=$n"`;
  inHome(code, { path: "$HOME/fakebin:/usr/bin:/bin", setup: fakeCurl(false), input: "" }, (r, home) => {
    const log = readFileSync(join(home, "curl.log"), "utf8").trim().split("\n");
    assert.equal(log.length, 2);
    assert.ok(log[0].includes("/releases/latest/download/nudo-installer.sh"), log[0]);
    assert.ok(log[1].includes("/releases/latest/download/nudod-installer.sh"), log[1]);
    assert.ok(r.stdout.includes(`rc=0 n=${join(home, ".cargo/bin/nudo")}`), r.stdout);
    assert.ok(!r.stdout.includes("Press Enter"), r.stdout);
  });
});

test("a failed install waits for Enter, and tries once per Enter", () => {
  const code = `${FIND_NUDO}\n${INSTALL_NUDO}\n${ENSURE_NUDO}\nensure_nudo; ensure_nudo`;
  inHome(code, { path: "$HOME/fakebin:/usr/bin:/bin", setup: fakeCurl(true), input: "\n" }, (r, home) => {
    const log = readFileSync(join(home, "curl.log"), "utf8").trim().split("\n");
    assert.equal(log.length, 2, "one attempt per call; nudod isn't tried after nudo fails");
    assert.ok(r.stdout.includes("Couldn't install nudo (exit 22)"), r.stdout);
  });
});

test("without curl, ensure_nudo says so and returns 1", () => {
  const code = `${FIND_NUDO}\n${INSTALL_NUDO}\n${ENSURE_NUDO}\nensure_nudo; echo "rc=$?"`;
  const setup = (home) => {
    mkdirSync(join(home, "bin"));
    for (const c of ["sh", "mktemp", "rm"]) symlinkSync(which(c), join(home, "bin", c));
  };
  inHome(code, { path: "$HOME/bin", setup, input: "" }, (r) => {
    assert.ok(r.stdout.includes("curl is missing"), r.stdout);
    assert.ok(r.stdout.includes("exit 127"), r.stdout);
    assert.ok(r.stdout.includes("rc=1"), r.stdout);
  });
});
