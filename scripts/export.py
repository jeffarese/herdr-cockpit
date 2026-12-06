#!/usr/bin/env python3
"""Refresh config/ from the live Herdr app home, ready to share.

    python3 scripts/export.py

Copies the cockpit layout, its preview, keys.json and the personal themes. Anything that only
works on the owner's machines comes out on the way:

- layout blocks, pane headers and floats whose mod is neither one of Herdr's own nor listed in
  mods.json (tfvpn, team-agents, running, ...);
- key bindings that open or command such a mod;
- per-person props, like the pull request sidebar's pinned repository;
- a background picture from the owner's own folder: the window is frosted glass over the
  desktop instead, so the translucent panels still have something to show;
- and, when the owner's top bar (casa) goes, the window would have nothing left to drag it
  by: Herdr's own tab bar, which carries window_drag, is shown in its place.

The app's home is ~/.config/herdr-app, or $HERDR_APP_HOME.
"""
import json
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_HOME = Path(os.environ.get("HERDR_APP_HOME", Path.home() / ".config/herdr-app"))
LAYOUT = "cockpit"
# Props that name the owner's own things; the mods fall back to sensible defaults without them.
PERSONAL_PROPS = {"github-prs": {"repo"}}
EXTRA_KEYS = {"cmd-alt-p": "mod.open:spotify"}
# Mods of the owner's that a shared mod stands in for: chrome-pane's header draws Herdr's own
# header for every pane that isn't Chrome, so it replaces the private pane-head.
STAND_INS = {"pane-head": "chrome-pane"}


def load(path):
    return json.loads(path.read_text())


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def allowed_mods():
    builtin = {k for k in load(APP_HOME / "installed.json") if not k.startswith("layout:")}
    manifest = load(ROOT / "mods.json")
    shared = {m["name"] for m in manifest["mods"]}
    shared |= {mod for tool in manifest.get("tools", []) for mod in tool["mods"]}
    return builtin | shared


def mod_of(content):
    return content.get("mod") if isinstance(content, dict) else None


def clean_node(node, ok, dropped):
    """Return the node without blocks of unshared mods, or None when the node itself goes."""
    content = node.get("content")
    mod = mod_of(content)
    if mod and mod not in ok:
        dropped.add(mod)
        return None
    if mod in PERSONAL_PROPS and isinstance(content.get("props"), dict):
        for prop in PERSONAL_PROPS[mod]:
            content["props"].pop(prop, None)
    pane = content.get("pane") if isinstance(content, dict) else None
    if isinstance(pane, dict) and isinstance(pane.get("header"), dict):
        hmod = mod_of(pane["header"].get("content"))
        if hmod in STAND_INS and STAND_INS[hmod] in ok:
            pane["header"]["content"]["mod"] = STAND_INS[hmod]
        elif hmod and hmod not in ok:
            dropped.add(hmod)
            del pane["header"]
    if "children" in node:
        kept = [c for c in (clean_node(c, ok, dropped) for c in node["children"]) if c is not None]
        if not kept:
            return None
        node["children"] = kept
        if node.get("active") and node["active"] not in {c.get("id") for c in kept}:
            node["active"] = kept[0].get("id")
    return node


def nodes(node):
    yield node
    for child in node.get("children", []):
        yield from nodes(child)


def share_look(layout):
    background = layout.get("background")
    if isinstance(background, dict) and "image" in background:
        layout["background"] = "#00000000"
        layout["window_blur"] = True
    if not any(n.get("window_drag") and not n.get("hidden") for n in nodes(layout)):
        for n in nodes(layout):
            if n.get("window_drag") and n.get("hidden"):
                del n["hidden"]
                break


def export_layout(ok):
    layout = load(APP_HOME / "layouts" / f"{LAYOUT}.json")
    dropped = set()
    layout = clean_node(layout, ok, dropped)
    share_look(layout)
    layout["floating"] = [f for f in layout.get("floating", []) if clean_node(f, ok, dropped)]
    for key in ("terminal_menu", "toast"):
        if layout.get(key) and layout[key] not in ok:
            dropped.add(layout.pop(key))
    if "link_handlers" in layout:
        layout["link_handlers"] = [m for m in layout["link_handlers"] if m in ok]
    write(ROOT / "config/layouts" / f"{LAYOUT}.json", layout)
    preview = APP_HOME / "layouts" / f"{LAYOUT}.svg"
    if preview.exists():
        shutil.copyfile(preview, ROOT / "config/layouts" / f"{LAYOUT}.svg")
    return dropped


def export_keys(ok):
    local = {p.name for p in (APP_HOME / "mods").iterdir() if p.is_dir()}
    unshared = local - ok
    keys = load(APP_HOME / "keys.json")
    dropped = []
    for section, bindings in keys.items():
        if not isinstance(bindings, dict):
            continue
        for key, action in list(bindings.items()):
            target = re.match(r"mod\.open:([\w-]+)|([\w-]+)[.:]", action or "")
            mod = target and (target.group(1) or target.group(2))
            if mod in unshared:
                dropped.append(f"{key} → {action}")
                del bindings[key]
    for key, action in EXTRA_KEYS.items():
        keys.setdefault("global", {}).setdefault(key, action)
    write(ROOT / "config/keys.json", keys)
    return dropped


def export_themes():
    out = ROOT / "config/themes"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    names = []
    for theme in sorted((APP_HOME / "themes").glob("*.json")):
        shutil.copyfile(theme, out / theme.name)
        names.append(theme.stem)
    return names


def main():
    ok = allowed_mods()
    dropped = export_layout(ok)
    keys = export_keys(ok)
    themes = export_themes()
    print(f"Layout {LAYOUT}: left out {', '.join(sorted(dropped)) or 'nothing'}.")
    print(f"Keys left out: {', '.join(keys) or 'none'}.")
    print(f"Themes: {len(themes)}.")


if __name__ == "__main__":
    main()
