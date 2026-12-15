#!/bin/sh
# Renders art/preview.html to preview.png (1280×800) with headless Chrome.
set -e
cd "$(dirname "$0")"
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1280,800 --screenshot="$PWD/../preview.png" "file://$PWD/preview.html" 2>/dev/null
