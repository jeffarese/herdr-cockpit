#!/usr/bin/env python3
"""Install the cockpit setup into the Herdr app, or undo the last install.

    install.py             fetch every mod in mods.json, add the layout, keys and themes, switch to it
    install.py --restore   undo every install: put back what they replaced, remove what they added

Tools in mods.json (chrome-pane) are cloned into ~/.local/share/herdr-cockpit/<name> and set up
by their own install.sh, which also links them into ~/.local/bin and gives agents their skill.

Each mod comes from the main branch of its own repository, so running this again updates them.
Everything it replaces is kept first in ~/.config/herdr-cockpit-backups/<time>/.

The app's home is ~/.config/herdr-app, or $HERDR_APP_HOME.
"""
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_HOME = Path(os.environ.get("HERDR_APP_HOME", Path.home() / ".config/herdr-app"))
BACKUPS = Path(os.environ.get("HERDR_COCKPIT_BACKUPS", Path.home() / ".config/herdr-cockpit-backups"))
LAYOUT = "cockpit"
TOOLS = Path(os.environ.get("HERDR_COCKPIT_TOOLS", Path.home() / ".local/share/herdr-cockpit"))
PLATFORM = "macos" if sys.platform == "darwin" else "linux"


def runs_here(entry):
    """True unless mods.json names the platforms of this mod or tool and this one isn't among them."""
    return not entry.get("platforms") or PLATFORM in entry["platforms"]


def say(msg):
    print(msg, flush=True)


def app():
    found = shutil.which("herdr-app") or str(Path.home() / ".local/bin/herdr-app")
    return found if os.access(found, os.X_OK) else None


def running(exe):
    return exe and subprocess.run([exe, "status"], capture_output=True).returncode == 0


class Backup:
    """Records what the install replaced (copied here first) and what it created."""

    def __init__(self):
        self.dir = BACKUPS / time.strftime("%Y%m%d-%H%M%S")
        self.log = {"replaced": [], "created": [], "tools": []}

    def before_write(self, path):
        rel = path.relative_to(APP_HOME).as_posix()
        if not path.exists():
            self.log["created"].append(rel)
            return
        dest = self.dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if path.is_dir():
            shutil.copytree(path, dest, symlinks=True)
        else:
            shutil.copy2(path, dest)
        self.log["replaced"].append(rel)

    def save(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        (self.dir / "manifest.json").write_text(json.dumps(self.log, indent=2) + "\n")


def fetch_repo(repo, branch, into):
    url = f"https://github.com/{repo}/archive/refs/heads/{branch}.tar.gz"
    archive = into / "src.tar.gz"
    subprocess.run(["curl", "-fsSL", "-o", str(archive), url], check=True)
    with tarfile.open(archive) as tar:
        kwargs = {"filter": "data"} if hasattr(tarfile, "data_filter") else {}
        tar.extractall(into, **kwargs)
    archive.unlink()
    (top,) = [p for p in into.iterdir() if p.is_dir()]
    return top


def install_mod(mod, backup):
    name, repo, branch = mod["name"], mod["repo"], mod.get("branch", "main")
    with tempfile.TemporaryDirectory() as tmp:
        src = fetch_repo(repo, branch, Path(tmp)) / "mods" / name
        if not (src / "mod.json").exists():
            raise SystemExit(f"{repo} has no mods/{name}/mod.json on {branch}.")
        dest = APP_HOME / "mods" / name
        staged = dest.with_name(f".{name}.new")
        shutil.rmtree(staged, ignore_errors=True)
        shutil.copytree(src, staged, symlinks=True)
        for exe in (staged / "bin").glob("*") if (staged / "bin").is_dir() else []:
            exe.chmod(0o755)
        backup.before_write(dest)
        if dest.exists():
            shutil.rmtree(dest)
        staged.rename(dest)
    say(f"  ✓ {name:<14} {mod.get('what', repo)}")


def node_major():
    node = shutil.which("node")
    if not node:
        return 0
    out = subprocess.run([node, "--version"], capture_output=True, text=True).stdout.strip()
    try:
        return int(out.lstrip("v").split(".")[0])
    except ValueError:
        return 0


def install_tool(tool, backup):
    """A program with its own installer: kept as a clone, which its installer links into PATH."""
    name, repo = tool["name"], tool["repo"]
    if node_major() < 22:
        say(f"  ! {name:<14} skipped: it needs node 22 or newer (install it, then run this again)")
        return
    if not shutil.which("git"):
        say(f"  ! {name:<14} skipped: it needs git")
        return
    clone = TOOLS / name
    if (clone / ".git").is_dir():
        subprocess.run(["git", "-C", str(clone), "pull", "-q", "--ff-only"], check=True)
    else:
        clone.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "-q", f"https://github.com/{repo}.git", str(clone)], check=True)
        backup.log["tools"].append(str(clone))
    for rel in ["programs.json", *(f"mods/{m}" for m in tool["mods"])]:
        backup.before_write(APP_HOME / rel)
    result = subprocess.run(["sh", str(clone / "install.sh")], capture_output=True, text=True,
                            env={**os.environ, "HERDR_APP_HOME": str(APP_HOME)})
    if result.returncode != 0:
        say(f"  ! {name:<14} its installer failed:\n{result.stdout}{result.stderr}")
        return
    say(f"  ✓ {name:<14} {tool.get('what', repo)}")
    for line in result.stdout.splitlines():
        if line.startswith("Add ") and "PATH" in line:
            say(f"    {line}")


def put_file(src, dest, backup):
    if dest.exists() and dest.read_bytes() == src.read_bytes():
        return
    backup.before_write(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)


def merge_keys(backup):
    ours = json.loads((ROOT / "config/keys.json").read_text())
    path = APP_HOME / "keys.json"
    try:
        theirs = json.loads(path.read_text()) if path.exists() else {}
    except json.JSONDecodeError:
        say("  ! keys.json isn't valid JSON right now; left it alone.")
        return
    merged = json.loads(json.dumps(theirs))
    for section, bindings in ours.items():
        if isinstance(bindings, dict):
            merged.setdefault(section, {}).update(bindings)
    if merged != theirs:
        backup.before_write(path)
        path.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n")
    say("  ✓ keys merged into keys.json (yours kept unless a cockpit key uses the same shortcut)")


def install():
    if not (APP_HOME / "mods").is_dir():
        raise SystemExit(f"No Herdr app home at {APP_HOME}. Open the Herdr app once first.")
    if not shutil.which("curl"):
        raise SystemExit("The installer needs curl.")
    manifest = json.loads((ROOT / "mods.json").read_text())
    mods = [m for m in manifest["mods"] if runs_here(m)]
    tools = [t for t in manifest.get("tools", []) if runs_here(t)]
    for skipped in [e for e in manifest["mods"] + manifest.get("tools", []) if not runs_here(e)]:
        say(f"  - {skipped['name']:<14} skipped: {', '.join(skipped['platforms'])} only")
    backup = Backup()
    try:
        say("Mods:")
        for mod in mods:
            install_mod(mod, backup)
        for tool in tools:
            install_tool(tool, backup)
        say("Layout, themes and keys:")
        for src in (ROOT / "config/layouts").iterdir():
            put_file(src, APP_HOME / "layouts" / src.name, backup)
        themes = list((ROOT / "config/themes").glob("*.json"))
        for src in themes:
            put_file(src, APP_HOME / "themes" / src.name, backup)
        say(f"  ✓ layout '{LAYOUT}' and {len(themes)} themes")
        merge_keys(backup)
    finally:
        backup.save()

    exe = app()
    if exe:
        names = [m["name"] for m in mods] + [m for t in tools for m in t["mods"]]
        for name in names:
            if not (APP_HOME / "mods" / name).is_dir():
                continue
            check = subprocess.run([exe, "check", str(APP_HOME / "mods" / name)], capture_output=True, text=True)
            if check.returncode != 0:
                say(f"  ! {name} didn't pass herdr-app check:\n{check.stdout}{check.stderr}")
    if running(exe):
        time.sleep(1)  # Herdr watches layouts asynchronously; let its catalog see the new file.
        subprocess.run([exe, "do", "layout.switch", "--name", LAYOUT], capture_output=True)
        say(f"\nDone. Herdr is now on the '{LAYOUT}' layout (⇧⌘L switches layouts).")
    else:
        say(f"\nDone. Open Herdr and pick '{LAYOUT}' with ⇧⌘L.")
    say(f"Anything replaced is in {backup.dir}; undo with: install.sh --restore")


def undo(run):
    log = json.loads((run / "manifest.json").read_text())
    for clone in log.get("tools", []):
        # Its own installer takes out what it put elsewhere: the PATH link and the agents' skill.
        if Path(clone, "install.sh").exists():
            subprocess.run(["sh", str(Path(clone, "install.sh")), "--remove"], capture_output=True,
                           env={**os.environ, "HERDR_APP_HOME": str(APP_HOME)})
        shutil.rmtree(clone, ignore_errors=True)
    for rel in log["created"]:
        path = APP_HOME / rel
        shutil.rmtree(path) if path.is_dir() else path.unlink(missing_ok=True)
    for rel in log["replaced"]:
        src, dest = run / rel, APP_HOME / rel
        if dest.is_dir():
            shutil.rmtree(dest)
        elif dest.exists():
            dest.unlink()
        if src.is_dir():
            shutil.copytree(src, dest, symlinks=True)
        else:
            shutil.copy2(src, dest)
    run.rename(run.with_name(run.name + ".restored"))


def restore():
    """Undo every install not undone yet, newest first: back to before the first one."""
    runs = sorted(p for p in BACKUPS.glob("*") if not p.name.endswith(".restored")
                  and (p / "manifest.json").exists()) if BACKUPS.is_dir() else []
    if not runs:
        raise SystemExit(f"Nothing to restore in {BACKUPS}.")
    for run in reversed(runs):
        undo(run)
    say(f"Undid {len(runs)} install{'s' if len(runs) > 1 else ''}: Herdr is back to how it was before {runs[0].name}.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--restore"]:
        restore()
    elif sys.argv[1:]:
        raise SystemExit(__doc__)
    else:
        install()
