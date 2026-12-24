#!/bin/bash
# rec_web.sh <web-mobile dir> <out dir> "<levels>" <seconds> [extra query, e.g. "real=1&fast=1"]
# Serves a built Cocos web-mobile folder, starts a throwaway Chrome without a window (it never takes the mouse), lets the game's robot play each level
# (?autoplay=1&level=N&lang=en) and records 1080x1920 with game sound via rec.mjs (same folder). Any game
# whose debug build supports ?autoplay=1 works. AUTOPLAY=0 leaves the robot off (e.g. power-up footage driven by
# ACTIONS taps, see rec.mjs). Files: <out dir>/L<N>_<yyyymmdd-hhmmss>.mp4
set -u
DIR=$1; OUT=$2; LEVELS=$3; SECS=${4:-60}; EXTRA=${5:-}
HERE=$(cd "$(dirname "$0")" && pwd)
FF=/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg
[ -f "$DIR/index.html" ] || { echo "no build in $DIR"; exit 1; }
# AUTOPLAY=0: open the level with ?play=1 (robot off); Bird Sort ignores play and opens ?level directly
[ "${AUTOPLAY:-1}" = 0 ] && Q="play=1" || Q="autoplay=1"
PORT=8191; while lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do PORT=$((PORT+1)); done
CDP=9391; while lsof -iTCP:$CDP -sTCP:LISTEN >/dev/null 2>&1; do CDP=$((CDP+1)); done
PROF=$(mktemp -d /tmp/rec-web.XXXXXX)
python3 -m http.server $PORT --bind 127.0.0.1 --directory "$DIR" >/dev/null 2>&1 & SRV=$!
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$PROF" --no-first-run --no-default-browser-check --remote-debugging-port=$CDP \
  --autoplay-policy=no-user-gesture-required --app=about:blank --window-size=450,832 \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling >/dev/null 2>&1 & CHR=$!
trap 'kill $SRV $CHR 2>/dev/null; sleep 1; rm -rf "$PROF"' EXIT
sleep 2; mkdir -p "$OUT"
for lv in $LEVELS; do
  out="$OUT/L${lv}_$(date +%Y%m%d-%H%M%S)"
  CDP_PORT=$CDP URL="http://localhost:$PORT/?$Q&level=$lv&lang=en${EXTRA:+&$EXTRA}" SECS=$SECS OUT="$out" node "$HERE/../record/rec.mjs"
  f=$(ls "$out".* 2>/dev/null | head -1)
  [ -n "$f" ] && $FF -loglevel error -y -i "$f" -c copy -movflags +faststart "$out.fixed.mp4" && rm -f "$f" && mv "$out.fixed.mp4" "$out.mp4"
done
ls -la "$OUT" | tail -n 8
