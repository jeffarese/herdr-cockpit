# herdr-cockpit

My [Herdr](https://herdr.dev) app setup in one command: the **cockpit** layout, my keys, my
themes, and the mods it uses.

<img src="config/layouts/cockpit.svg" width="480" alt="The cockpit layout: sessions sidebar on the left, terminals in the middle, a files and changes panel, pull requests and stats on the right">

Flat, translucent panels with no gaps over frosted glass: your desktop shows through, blurred.

## Install

You need the Herdr desktop app (opened at least once), `python3` and `curl`. For the Chrome pane
you also need `git` and Node 22 or newer; without them everything else still installs. Then:

```sh
curl -fsSL https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.sh | sh
```

If Herdr is open, it switches to the cockpit layout straight away. Otherwise open it and pick
**cockpit** with ⇧⌘L.

Run the same command again to update every mod to its latest version.

### Windows

In PowerShell, with the Herdr app opened at least once (Windows 10 1803 or newer, for `curl.exe`
and `tar.exe`; no Python needed):

```powershell
irm https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.ps1 | iex
```

Spotify, remote open and the Chrome pane are left out: they only run on macOS for now. The keys
follow Windows Herdr's own style, where plain Ctrl+letter stays with the shell:

| Key | What |
| --- | --- |
| Ctrl+Shift+T | New session (sessions sidebar) |
| Ctrl+Shift+K | Quick switcher |
| Ctrl+Shift+J | Picker |
| Ctrl+Shift+M | Mod hub |
| Ctrl+Shift+S | Stats |
| Ctrl+Shift+Y | Look: wallpapers and opacity |
| Ctrl+Shift+Enter | Zoom the pane |
| Alt+E / Alt+Shift+E | Files and changes panel / sidebar density |

Everything else is Herdr's Windows default (Ctrl+1–9 tabs, Alt+1–9 spaces, Ctrl+Shift+L layouts).

### The Chrome pane: two more steps

1. If the installer says *Add ~/.local/bin to your PATH*, add it in your shell's startup file
   (`export PATH="$HOME/.local/bin:$PATH"` in `~/.zshrc`) and open a new terminal.
2. In Chrome, open `chrome://inspect/#remote-debugging` and switch it on. The first time the
   pane connects, Chrome asks you to allow it.

Then ask an agent to open a page in the browser pane, or run `chrome-pane --pane example.com`
yourself. Read its [security notes](https://github.com/jeffarese/chrome-pane/blob/main/SECURITY.md)
first: whoever drives the pane drives your signed-in Chrome.

### Undo

Everything the installer replaces is copied first to `~/.config/herdr-cockpit-backups/<time>/`.
To put Herdr back as it was before you first installed this (it also removes the Chrome pane's
clone, its `chrome-pane` link and its agent skill):

```sh
curl -fsSL https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.sh | sh -s -- --restore
```

On Windows:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.ps1))) -Restore
```

## What you get

**Mods**, each fetched from its own repository:

| Mod | What it does |
| --- | --- |
| [Sessions sidebar](https://github.com/jeffarese/herdr-agents-sidebar) | Every agent and shell on all your machines, with sub-agents and background work |
| [Agent toasts](https://github.com/jeffarese/herdr-toast) | Notifications that say which task finished and what happened, in one stack |
| [Pull requests](https://github.com/jeffarese/herdr-prs) | Your pull requests and the state of their checks, in the right sidebar |
| [Stats](https://github.com/jeffarese/herdr-stats-mod) | CPU, memory, GPU, network and temperatures, and which agent is using them |
| [Remote open](https://github.com/jeffarese/herdr-remote-open) | Links, sign-ins and images opened on other machines come up on the Mac you're at (macOS) |
| [Quick switcher](https://github.com/jeffarese/herdr-bar-mod) | ⌘K to any agent, tab, pane or space on every machine |
| [Mod hub](https://github.com/jeffarese/herdr-mod-hub) | Browse the gallery, read a mod's code before installing it, manage your mods |
| [Spotify](https://github.com/jeffarese/herdr-spotify) | A player window and a now-playing chip (macOS) |
| [Look](mods/cockpit-look) | Wallpaper gallery (yours, Omarchy's, colors) and one opacity for every panel (⌥⌘W) |
| [Chrome pane](https://github.com/jeffarese/chrome-pane) | Your own signed-in Chrome in a pane, beside the agent that opened it; agents read and drive it with `chrome-pane` commands. Also the pane header (back, forward, reload, address) and a list of Chrome's tabs |

The Chrome pane is a program, not just a mod: it is cloned to `~/.local/share/herdr-cockpit/chrome-pane`
and its own installer links `~/.local/bin/chrome-pane` and gives Claude Code and Codex its skill
(in `~/.claude/skills`, `~/.agents/skills` and `~/.codex/skills`).

**Layout** `cockpit`: sessions on the left, a borderless terminal area whose pane headers draw Chrome's controls on Chrome panes, a Files / Changes
panel (⇧⌘E), pull requests and stats on the right, toasts in the bottom-right corner, and the
*Neon Arcade* theme in dark mode.

**Themes**: 40-odd extra color themes, pick one in Settings (⌘,).

**Look** (⌥⌘W, Ctrl+Shift+Y on Windows, or "Look" in the command palette): a window for the
cockpit's look that leaves the rest visible, so every change shows at once behind it.

- **Panels**: one opacity for every panel (sidebars, top bar, status row, terminals) and the
  lines between them, from 0 to 100% in 1% steps.
- **Behind the text**: how dark the terminal area is, from clear to solid, for reading over a
  bright wallpaper.
- **Wallpapers**: a gallery of your pictures (**Add picture…** copies any image in), the
  frosted desktop, a few colors, and [Omarchy](https://omarchy.org)'s theme wallpapers:
  **Get Omarchy's wallpapers** downloads them from its repository (about 90 MB).

Pictures live in `~/.config/herdr-app/backgrounds/` (Omarchy's in `backgrounds/omarchy/<theme>/`);
the window makes small previews of them in `backgrounds/.thumbs/` with `sips` (macOS) or
ImageMagick (Linux). The look is saved in the layout file, so it is the same on every machine that
shares the layout. While the window is open, `cockpit-look.next` / `.prev` step through the
wallpapers and `.more` / `.less` change the panels by 5%: bind them in `keys.json` if you like.
On Windows the gallery shows the pictures without previews and can't download Omarchy's yet.

**Keys** that matter (merged into your `keys.json`; your other bindings stay):

| Key | Action |
| --- | --- |
| ⌘K | Quick switcher |
| ⌘P | Picker |
| ⌘T | New session from the sidebar |
| ⌘B | Show / hide the sidebar |
| ⇧⌘E | Show / hide the Files / Changes panel |
| ⌥⌘E | Sidebar density |
| ⌘] / ⌘[ | Next / previous agent |
| ⌥⌘] / ⌥⌘[ | Next / previous space |
| ⌘1…9, ⌃1…9 | Tab 1…9, space 1…9 |
| ⌘D / ⇧⌘D | Split right / down |
| ⇧⌘M | Mod hub |
| ⌥⌘S | Stats |
| ⌥⌘P | Spotify |
| ⇧⌘L | Switch layout |

The full set is in [`config/keys.json`](config/keys.json).

## Keeping it up to date (for me)

`config/` is generated from my live Herdr home:

```sh
python3 scripts/export.py
```

It copies the layout, keys and themes, and leaves out what only works on my machines: blocks
and keys of mods not listed in [`mods.json`](mods.json) (Herdr's own mods are kept), and props
that name my own things. My private pane header becomes chrome-pane's, which draws Herdr's own
header on every other pane. My wallpaper is replaced by the frosted desktop. To share another mod,
add it to `mods.json` (its repository needs the mod at `mods/<name>/` on `main`) and export again.
