#!/bin/sh
# Helpers for the cockpit-look mod (macOS and Linux).
#
#   sh look.sh list <backgrounds>      every picture: "<path under backgrounds>\t<thumbnail or empty>"
#   sh look.sh thumbs <backgrounds>    make the missing thumbnails (backgrounds/.thumbs/<path>.jpg)
#   sh look.sh omarchy <backgrounds>   download Omarchy's theme wallpapers to backgrounds/omarchy/<theme>/
set -eu
cmd=${1:-}
bg=${2:-}
[ -n "$cmd" ] && [ -d "$bg" ] || { echo "usage: look.sh list|thumbs|omarchy <backgrounds folder>" >&2; exit 2; }
cd "$bg"

pictures() {
  find . -type f \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \) -not -path '*/.*' | sed 's|^\./||' | sort
}

# A thumbnail counts when it is newer than its picture.
fresh() { [ -s ".thumbs/$1.jpg" ] && [ ! "$1" -nt ".thumbs/$1.jpg" ]; }

# 480x300, cut to fill like the window's "cover".
thumb() {
  src=$1 out=".thumbs/$1.jpg"
  mkdir -p "$(dirname "$out")"
  if command -v sips >/dev/null 2>&1; then
    w=$(sips -g pixelWidth "$src" 2>/dev/null | awk '/pixelWidth/ {print $2}')
    h=$(sips -g pixelHeight "$src" 2>/dev/null | awk '/pixelHeight/ {print $2}')
    [ -n "$w" ] && [ -n "$h" ] && [ "$w" -gt 0 ] && [ "$h" -gt 0 ] || return 0
    if [ $((w * 300)) -gt $((h * 480)) ]; then nh=300; nw=$(((w * 300 + h - 1) / h)); else nw=480; nh=$(((h * 480 + w - 1) / w)); fi
    sips -s format jpeg -s formatOptions 80 -z "$nh" "$nw" "$src" --out "$out.part.jpg" >/dev/null 2>&1 &&
      sips -c 300 480 "$out.part.jpg" --out "$out" >/dev/null 2>&1 || true
    rm -f "$out.part.jpg"
  elif command -v magick >/dev/null 2>&1; then
    magick "$src" -thumbnail 480x300^ -gravity center -extent 480x300 -quality 80 "$out" || true
  elif command -v convert >/dev/null 2>&1; then
    convert "$src" -thumbnail 480x300^ -gravity center -extent 480x300 -quality 80 "$out" || true
  fi
}

case $cmd in
  list)
    pictures | while IFS= read -r p; do
      if fresh "$p"; then printf '%s\t%s\n' "$p" ".thumbs/$p.jpg"; else printf '%s\t\n' "$p"; fi
    done
    ;;
  thumbs)
    pictures | while IFS= read -r p; do fresh "$p" || thumb "$p"; done
    ;;
  omarchy)
    # Every theme's backgrounds/ in basecamp/omarchy, without the small Omarchy logo each theme has.
    repo=https://raw.githubusercontent.com/basecamp/omarchy/master
    curl -fsSL "https://api.github.com/repos/basecamp/omarchy/git/trees/master?recursive=1" |
      grep -o '"path": *"themes/[^"]*/backgrounds/[^"]*"' | sed 's/.*"\(themes\/[^"]*\)"/\1/' |
      while IFS= read -r p; do
        name=${p##*/}
        [ "$name" = omarchy.png ] && continue
        theme=${p#themes/}
        theme=${theme%%/*}
        out="omarchy/$theme/$name"
        [ -s "$out" ] && continue
        mkdir -p "omarchy/$theme"
        # A hidden temporary name: herdr-mod-sync leaves hidden files alone, so a half-done
        # download never travels to another machine.
        part="omarchy/$theme/.$name.part"
        curl -fsSL "$repo/$p" -o "$part" && mv "$part" "$out" || rm -f "$part"
      done
    pictures | grep -c '^omarchy/' || true
    ;;
  *) echo "unknown command: $cmd" >&2; exit 2 ;;
esac
