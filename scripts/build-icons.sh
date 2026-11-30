#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
icons="$root/extension/icons"

for s in 16 32 48; do
  magick -background none -density 384 "$icons/icon.svg" -resize ${s}x${s} "$icons/icon-${s}.png"
done
magick -background none -density 384 "$icons/icon.svg" -resize 96x96 -gravity center -extent 128x128 "$icons/icon-128.png"

echo "icons: $icons/icon-{16,32,48,128}.png"
