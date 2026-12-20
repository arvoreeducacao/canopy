#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
icons="$root/extension/icons"

for s in 16 32 48; do
  rsvg-convert -w "$s" -h "$s" "$icons/icon.svg" | magick - -depth 8 -strip "$icons/icon-${s}.png"
done
rsvg-convert -w 96 -h 96 "$icons/icon.svg" | magick -background none - -gravity center -extent 128x128 -depth 8 -strip "$icons/icon-128.png"

echo "icons: $icons/icon-{16,32,48,128}.png"
