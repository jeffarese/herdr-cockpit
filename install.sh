#!/bin/sh
# Install the cockpit setup (layout, keys, themes and mods) into the Herdr app.
#
#   curl -fsSL https://raw.githubusercontent.com/jeffarese/herdr-cockpit/main/install.sh | sh
#
#   ./install.sh             install, or update everything to the latest
#   ./install.sh --restore   undo it (every install, back to how Herdr was before)
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd || pwd)

# Run from a pipe, or from a copy of this file alone: fetch the rest.
if [ ! -f "$here/scripts/install.py" ]; then
  tarball=${HERDR_COCKPIT_TARBALL:-https://github.com/jeffarese/herdr-cockpit/archive/refs/heads/main.tar.gz}
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$tarball" | tar -xz -C "$tmp" --strip-components 1
  [ -f "$tmp/scripts/install.py" ] || { echo "Couldn't fetch the setup from $tarball" >&2; exit 1; }
  here=$tmp
fi

command -v python3 >/dev/null 2>&1 || { echo "The installer needs python3." >&2; exit 1; }
python3 "$here/scripts/install.py" "$@"
