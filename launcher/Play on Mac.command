#!/bin/bash
# Double-click to play Maqlouba on a Mac (on Linux: run `sh "Play on Mac.command"`).
# Browsers will not run a game opened straight from a file (file://), so this starts a tiny web server
# in this folder, only reachable from this computer, and opens the game in your browser.
# Keep this window open while you play; close it to stop.
cd "$(dirname "$0")" || exit 1
PORT=8642
while lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT + 1)); done
URL="http://localhost:$PORT/"
openurl() { sleep 1; if command -v open >/dev/null; then open "$1"; else xdg-open "$1"; fi; }
echo "Maqlouba is running at $URL"
echo "Keep this window open while you play. Close it to stop."
if command -v python3 >/dev/null 2>&1 && python3 -c 'pass' >/dev/null 2>&1; then
  openurl "$URL" & exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v ruby >/dev/null 2>&1; then
  openurl "$URL" & exec ruby -run -e httpd . -p "$PORT" -b 127.0.0.1
else
  echo "This Mac has no Python to start the game server. Opening the online version instead."
  openurl "https://dragonking2006.github.io/maqloba/"
fi
