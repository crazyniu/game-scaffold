#!/usr/bin/env bash
# The one entry point of the project. Without arguments: build the web version and serve it.
set -euo pipefail
cd "$(dirname "$0")"
# 原样留一份参数：拉到新代码后用新的 run.sh 重跑一遍
ORIG_ARGS=("$@")

source tools/cocos/creator.sh
# 记下有没有手动指定端口：没指定时，8080 被占就自动往后换一个（web_serve 里的 pick_web_port）
WEB_PORT_SET="${WEB_PORT:+1}"
WEB_PORT="${WEB_PORT:-8080}"
# Debug port of the browser without a window behind ./run.sh cdp and record; found by itself unless given
CDP_PORT_SET="${CDP_PORT:+1}"
export CDP_PORT="${CDP_PORT:-9333}"
GAME_CODE="$(sed -nE 's/^ *"codeName": *"([^"]+)".*/\1/p' game.json | head -1)"

usage() {
  cat <<'EOF'
Usage: ./run.sh [command]
Packaging: ./package.sh (then type a number)

Web build (on a Mac with Cocos Creator 3.8.8): the place to test (CLAUDE.md hard rule 15). No command opens a window: the address is
printed, open it in Orca's browser (docs/05 §9).
  (none)                Build the web version, serve it, print the address. Playtest mode: coins and boosters maxed, all levels open
  level <N>             Same, straight into level N
  auto [from] [to]      Same, robot play: next level after a win, replay after a loss, up to the last level
                        (for watching combos, results, chests); starts at [from] or the current level, stops at [to]
  page <name>           Same, open a page at start (store, market, gift, levels, chapter, adtest, lab)
  real                  Play on the real save progress, no boosts
                        These combine: ./run.sh real level 65 auto
  serve [same args]     Serve the last build without rebuilding
  lan [same args]       Serve on the LAN (0.0.0.0) and print http://<LAN IP>:<port>/ for other devices.
                        lan serve = no rebuild. Serves a copy of the build (client/build/web-lan-<port>), so later
                        builds don't affect it; stop and restart to update
  native-apply          Rewrite platform build configs and native projects from game.json (packaging runs it)
  native-icons          Build app icons and store icons from art/approved/logo/logo_1024.png (run on Linux after
                        changing the icon; commit the result). Launch screen: studio/make.py
  editor                Open client/ in Cocos Creator
  clean                 Clear Cocos caches (client/library, temp, build, local) when asset import breaks
  record <level> [seconds] [lang] [slow] [ads] [serve]
                        Record promo footage: builds, starts a browser without a window (temp profile, fresh save), robot-plays
                        from level N a bit faster than normal, records picture and game audio for [seconds] (default 60)
                        into recordings/ as 1080x1920 mp4 (not committed), then closes itself. lang like es, ja, zh_TW
                        (default en); slow = normal tap speed; ads = show banner and interstitials (off by default);
                        serve = no rebuild. Example: ./run.sh record 12 60 es
  cdp shot <img> | tap <x,y as 0~1> | eval '<expr>' | logs [sec] | reload | burst <dir> <count> <interval ms> '<JS>' | watch
                        Look at and drive the game that ./run.sh or ./run.sh serve is serving, in a browser without a window
                        (it never takes the mouse); it starts by itself. cdp size 375x667 = another screen, cdp open '<url or
                        ?level=5&play=1>' = another page, cdp close = end it (it also ends with the server)
  stroke <out folder> [--cells] [--watch='<JS>'] '<name>[@level or page]: <x,y,ms x,y,ms ... up>' ...
                        Move a finger over the served build with real touch events (x, y as 0~1 like cdp tap, ms from the start):
                        every frame as a picture and in a log, what changed and when, how late the picture follows the finger.
                        For every game with a drag; two fingers, cells of the board: tools/cocos/stroke.mjs
  page-walk [375x667 390x844 768x1024] [de,ar,...] [--only=level,pack]
                        Go through every page and popup in every language while ./run.sh or ./run.sh serve is serving: is anything
                        drawn over a key, does a key leave the screen, does a text not fit, is a line broken inside a word; one
                        picture per language with all pages in client/build/walk/ (two minutes a size; --only = these pages
                        and states, by the beginning of their names; docs/05 §9)
  phone-install [--open|--first|--backup]
                        Put the signed test app (./package.sh 2 -> 5, which only builds) on the owner's iPhone: takes the lock
                        /tmp/owner-iphone.lock, copies the save before and after and compares it (tools/native/phone_install.mjs)

Development (Linux or CI, Node 22+):
  setup-issue [--reskin]  New game: create the checklist issue (every scaffold placeholder + release must-do) in this repo;
                        --reskin: the shorter list for a reskin of a shipped game (docs/16)
  release-start [--submit]  First step of every version update: open PRs and issues, and which still need a decision;
                        --submit = again before the store submission (docs/06 §6); also asks for store-confirm
  public-check          Look for private content in every tracked file: keys, mail and LAN addresses, real ids, paths of a drive or home folder.
                        In a public repo before every push (docs/05 §4)
  store-confirm --video=none|current
                        After looking at the preview video, every store picture, the texts and the review notes of this
                        version: they show the game as it is (docs/06 §6). Commit store/confirmed.json
  release-audit [--placeholder] <aab|apk|ipa|xcarchive>  Audit a built store package before upload (docs/06 §6): level files,
                        release config, AdMob ids, forbidden old ids, version, BILLING, 16 KB pages, Info.plist
  upload-note android|ios [<version> <build>]
                        After a package went to a store: one line in store/uploads.txt, which the next ./package.sh compares
                        with (docs/06 §4). The iOS upload (./package.sh 2 -> 6) does it itself
  setup-tick <issue> <codes...> [--na "<reason>"]
                        Tick checklist items when done (e.g. A1 C3); --na = not done, with the reason
  setup-left <issue>    List the checklist items still open (CLAUDE.md hard rule 16)
  check                 Type check + unit tests + .meta and image compression checks. CI runs once, when the PR is marked
                        ready, and skips what the change can't touch: run check and level-verify here before that
                        (docs/05 §4)
  test                  Unit tests only
  level-verify [from] [to]
                        Every level generates and its reference solution wins (sample gameplay; for a new gameplay
                        change client/tools/level/verify.ts)
  level-pick [from] [to]
                        Generate a dozen candidates per level, measure them with the robot, write the closest to target
                        into config/level_seeds.json (--probe measures only, --dry writes nothing; docs/02 §5.8)
  level-copies [folder] [--gap=30] [--from=51]
                        Which levels are copies of which (mirror, order, colours undone); fails when a board comes back
                        sooner than --gap (docs/02 §6.0.1)
  level-sight shelf|tile <levels> [--deals=N --params='{...}' --key=4 --guess=1 --seconds=60]
                        Where a level is narrow: can the player see the right choice, or is it a guess (docs/02 §6.0.1)
  level-publish [--to N] [--total N] [--dry-run] [--status] [--live V]
                        Online levels (docs/15): run the level checks, then upload the level files to R2 as packs +
                        manifest (only changed packs); --status shows the live version, --live V rolls back or forward
  level-readback [levels] --app=<commit> [--from=V]
                        Read the published levels with the loader and rules of the app in the store: every level is this
                        repo's file and is won by its solution; --from: also on a device that holds version V
  board-build [from] [to] [--tries N] [--missing | --remake | --copies | --failing]
                        Shared tap-out board (boards/tapout): build version-2 levels from curriculum.json and the
                        source layouts; every level passes the board checks (boards/tapout/README.md "Making levels")
  board-steps [from] [to] [--check] [--json] [--dir <levels>]
                        Tap-out board: the key steps of a level: what tempts, what goes wrong later and after how many
                        taps, which piece causes it; --check: which levels have a named fault (boards/tapout/README.md)
  board-mend <levels> [--seconds N] [--take 153,163] [--dry]
                        Tap-out board: mend levels with a fault on their own board (28,35 or 11-50), or put a good
                        level from further on, flipped, in the place (--take)
  board-copies [--to <levels folder> --flip x|y|xy --seed N] [--dry]
                        Tap-out board: write the levels after 50 as looks of the good ones (curriculum.json "copies");
                        --to: the same set with another face for another game
  board-play new <level> <file> | show <file> | tap <file> <piece>...
                        Tap-out board: play a level by hand from what the screen shows, no solution (blind play)
  shelf-build gen|arrange|verify|pick|measure|table|probe [from] [to]
                        Shared shelf board (boards/shelf): write and check the level files, choose the order after 50
  shelf-build fit try|match|write|measure|check [levels]
                        The bases of the shelf set on a game's own shelves, held against their tier by key steps
                        (boards/shelf/README.md "How a game takes the set")
  tile-build gen|verify|pick|measure|table|probe [from] [to]
                        Shared tile board (boards/tile): layered triple tiles and a tray; same commands as shelf-build
                        (boards/tile/README.md "Making levels")
  eco-sim [--from=130]  Coin economy: simulate an active player for some days; coins earned and spent per day, ads
                        watched (options in tools/economy/sim.ts)
  meta                  Add missing .meta files under client/assets (commit the result)
  art-compress          Package size: fix PNG transparent edges, palette-quantise, music to mp3 (after changing art)
  font-subset           Re-cut fonts (needs python3 with fonttools, brotli)

Web build, serve, record and editor first pull the current branch (git pull --ff-only; on the Mac editor changes
under client/ are reverted first). If the pull fails it warns and continues with the current code.

Environment: WEB_PORT (local server port, default 8080, moves on when busy; a busy explicit port is an error),
CDP_PORT (debug port of the browser behind ./run.sh cdp, default: a free one from 9333), CHROME (path of the browser),
COCOS_CREATOR (path to the Cocos Creator executable), NO_PULL=1 (don't pull)
EOF
}

cocos_build() {
  local platform="$1" code=0 try
  need_cocos
  for try in 1 2 3; do
    code=0
    cocos_build_once "$platform" || code=$?
    if [ "$code" -eq 36 ] && ! import_broken; then break; fi
    if [ "$code" -eq 35 ]; then
      # 构建说成功了，产物里却缺场景组件的注册（tools/cocos/check-build.mjs）：和导入坏了一样，还原 .meta、清缓存重来
      echo "! 第 $try 次构建的脚本包不全，还原 .meta 后清缓存重来"
      discard_changes "$CLIENT/assets"
    elif import_broken; then
      echo "! 第 $try 次构建资源导入坏了（importer \"*\"），还原 .meta 后清缓存重来"
      discard_changes "$CLIENT/assets"
      code=1
    fi
  done
  [ "$code" -eq 36 ] || die "Cocos 构建 ${platform} 失败（退出码 ${code}）"
  echo "✓ 已构建 $platform → client/build/$platform"
  # Cocos 可能改写 .meta；Mac 上不提交这些改动，下次拉代码前用 git checkout -- client 还原
  if [ -n "$(git status --porcelain -- client 2>/dev/null)" ]; then
    echo "! Cocos 改动了 client/ 下的文件（多半是 .meta），不要在这台机器上提交："
    # 改动的文件很多时（比如刚生成完关卡还没提交）head 先收工，git 会收到 SIGPIPE；开着 pipefail 整个脚本就退了，服务起不来
    git status --short -- client | head -20 || true
  fi
}

# 试玩参数 → 地址栏参数（client/assets/scripts/services/launch.ts 读）：real、level <N>、auto [起] [止]、page <名字>
web_url() {
  local q=""
  while [ $# -gt 0 ]; do
    case "$1" in
      real) q="${q}&real=1" ;;
      level)
        [[ "${2:-}" =~ ^[0-9]+$ ]] || die "用法: ./run.sh level <关卡号>"
        q="${q}&level=$2&play=1"; shift ;;
      auto)
        q="${q}&autoplay=1"
        if [[ "${2:-}" =~ ^[0-9]+$ ]]; then q="${q}&level=$2"; shift; fi
        if [[ "${2:-}" =~ ^[0-9]+$ ]]; then q="${q}&autoTo=$2"; shift; fi ;;
      page)
        [ -n "${2:-}" ] || die "用法: ./run.sh page <页面名>"
        q="${q}&page=$2"; shift ;;
      *) die "不认识的试玩参数：$1（可用 real、level <N>、auto [起] [止]、page <名字>）" ;;
    esac
    shift
  done
  echo "http://localhost:${WEB_PORT}/${q:+?${q#&}}"
}

# 端口有没有被占：0.0.0.0 和 127.0.0.1 都试着占一下，占不上就是有别的服务（常见是别的游戏的试玩服务）用着
port_busy() {
  python3 -c '
import socket, sys
port = int(sys.argv[1])
for host in ("0.0.0.0", "127.0.0.1"):
    s = socket.socket()
    try:
        s.bind((host, port))
    except OSError:
        sys.exit(0)
    finally:
        s.close()
sys.exit(1)
' "$1"
}

# 默认端口被占就往后找 20 个，用第一个空的；手动指定的端口被占直接报错，不偷偷换
pick_web_port() {
  port_busy "$WEB_PORT" || return 0
  [ -z "$WEB_PORT_SET" ] || die "端口 ${WEB_PORT} 已被占用（可能是别的游戏的试玩服务还开着），换一个：WEB_PORT=<端口> ./run.sh …"
  local p
  for p in $(seq $((WEB_PORT + 1)) $((WEB_PORT + 20))); do
    if ! port_busy "$p"; then
      echo "→ 端口 ${WEB_PORT} 被占用（多半是别的游戏的试玩服务），改用 ${p}"
      WEB_PORT="$p"
      return 0
    fi
  done
  die "端口 ${WEB_PORT}–$((WEB_PORT + 20)) 都被占用了，用 WEB_PORT=<端口> 指定一个空的"
}

# The browser behind ./run.sh cdp: Chrome WITHOUT a window (--headless=new), so it never takes the owner's mouse or stands in front of his
# work (owner 2026-12-24). One per checkout, with a profile of its own that keeps the save between runs. Files beside the profile:
# .url = what ./run.sh serves now, .port and .pid = the browser that is running
web_profile() {
  echo "${TMPDIR:-/tmp}/${GAME_CODE:-game}-web-$(pwd -P | cksum | cut -d' ' -f1)"
}
find_chrome() {
  local c
  for c in "${CHROME:-}" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$(command -v google-chrome 2>/dev/null || true)" "$(command -v chromium 2>/dev/null || true)"; do
    if [ -n "$c" ] && [ -x "$c" ]; then echo "$c"; return 0; fi
  done
  die "No Chrome found (it runs without a window): set CHROME=<path>"
}
# $1 = debug port, $2 = profile folder, $3 = first page
headless_chrome() {
  local chrome
  chrome="$(find_chrome)" || exit 1
  # srgb: screenshots carry the game's own colours (on a Mac with a P3 screen they came out converted and could not be compared with art).
  # touch-events: a finger for ./run.sh stroke. mute-audio: no music from a browser nobody sees (a recording still gets its sound). The last three: the page keeps its full speed
  exec "$chrome" --headless=new --user-data-dir="$2" --remote-debugging-port="$1" --no-first-run --no-default-browser-check \
    --app="$3" --window-size=390,844 --touch-events=enabled --force-color-profile=srgb --autoplay-policy=no-user-gesture-required --mute-audio \
    --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling
}
# Is the browser of profile $1 running? The number in the file may belong to another process by now
web_alive() {
  local pid
  pid="$(cat "$1.pid" 2>/dev/null || true)"
  [ -n "$pid" ] && ps -p "$pid" -o command= 2>/dev/null | grep -qF -- "--user-data-dir=$1"
}
cdp_close() {
  local prof pid
  prof="$(web_profile)"
  if web_alive "$prof"; then
    pid="$(cat "${prof}.pid")"
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
  fi
  rm -f "${prof}.pid" "${prof}.port"
}
# Makes sure the browser of this checkout is there and sets CDP_PORT; with a port of the caller's own it connects to that
cdp_browser() {
  [ -z "$CDP_PORT_SET" ] || return 0
  local prof url p=9333
  prof="$(web_profile)"
  if web_alive "$prof"; then
    CDP_PORT="$(cat "${prof}.port")"
    return 0
  fi
  url="$(cat "${prof}.url" 2>/dev/null || true)"
  [ -n "$url" ] || die "Nothing is being served from this checkout: ./run.sh serve [level 5] (or ./run.sh to build first), then ./run.sh cdp ..."
  while port_busy "$p" && [ "$p" -lt 9353 ]; do p=$((p + 1)); done
  CDP_PORT="$p"
  headless_chrome "$p" "$prof" "$url" >/dev/null 2>&1 &
  echo $! > "${prof}.pid"
  echo "$p" > "${prof}.port"
  # Its window is a little larger than the page in it: set the page itself to the size of a notch phone
  CDP_PORT="$p" node tools/cocos/cdp.mjs size 390x844 >/dev/null || true
}

web_serve() {
  local dir="$CLIENT/build/web-mobile" url
  pick_web_port
  url="$(web_url "$@")"
  need_file "$dir/index.html" "请在 ./package.sh 选择 4（网页版）"
  # 内网模式（./run.sh lan）：绑到所有网卡，把本机的内网地址打出来。
  # 给别人试的是构建的一份拷贝：服务开着的时候这台机器再构建（换分支、开别的试玩），别人手上的不变
  local host=127.0.0.1
  if [ "${WEB_LAN:-}" = "1" ]; then
    host=0.0.0.0
    local ip="" snap="$CLIENT/build/web-lan-${WEB_PORT}"
    rm -rf "$snap"
    cp -R "$dir" "$snap"
    dir="$snap"
    if command -v ipconfig >/dev/null 2>&1; then ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"; fi
    if [ -z "$ip" ] && command -v hostname >/dev/null 2>&1; then ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"; fi
    [ -n "$ip" ] || ip="<本机内网 IP>"
    echo "→ 内网地址：${url/localhost/${ip}}（同一个网络里的手机、电脑都能开；Ctrl+C 停止）"
  fi
  # serve.mjs, not Python's http.server: that queues five requests only, another device asks for dozens at once and loses pictures
  # No window is opened: a Chrome window takes the owner's mouse (owner 2026-12-24: only the browser inside Orca)
  # ./run.sh cdp looks at what was served last from this checkout, on the LAN or not
  web_pid=""
  web_now="$url"
  cdp_close
  echo "$web_now" > "$(web_profile).url"
  trap 'if [ "$(cat "$(web_profile).url" 2>/dev/null)" = "$web_now" ]; then cdp_close; rm -f "$(web_profile).url"; fi; [ -z "$web_pid" ] || kill "$web_pid" 2>/dev/null || true' EXIT
  trap 'exit 0' INT TERM HUP
  node tools/web/serve.mjs "$dir" "$WEB_PORT" "$host" &
  web_pid=$!
  printf '%s\n' "→ ${url}  (Ctrl+C stops it)" \
    "  Play it in the browser inside Orca:  orca tab create --worktree \"path:$(pwd -P)\" --url \"${url}\" --json" \
    "                                       orca viewport --page <id> --width 390 --height 844 --mobile" \
    "  Pictures, taps, console:             ./run.sh cdp shot|tap|eval|logs (second terminal; a browser without a window)"
  wait "$web_pid"
}

# ./run.sh record：单独起一个服务和一个不开窗口的 Chrome（临时配置目录 = 新存档、不受平时试玩的设置影响），机器人代打录一段，
# 录完关掉自己起的这两个进程、删掉临时配置（docs/10 第 9 节）。录屏脚本在 tools/record/rec.mjs
REC_PIDS=()
REC_PROF=""
rec_cleanup() {
  [ ${#REC_PIDS[@]} -gt 0 ] && { kill "${REC_PIDS[@]}" 2>/dev/null || true; wait "${REC_PIDS[@]}" 2>/dev/null || true; }
  [ -n "$REC_PROF" ] && rm -rf "$REC_PROF"
  return 0
}
record() {
  local lv="" secs=60 lang=en fast=1 ads=0 build=1 a
  for a in "$@"; do
    case "$a" in
      slow) fast=0 ;;
      ads) ads=1 ;;
      serve) build=0 ;;
      *)
        if [[ "$a" =~ ^[0-9]+$ ]]; then
          if [ -z "$lv" ]; then lv="$a"; else secs="$a"; fi
        elif [[ "$a" =~ ^[a-z]{2}(_[A-Z]{2})?$ ]]; then
          lang="$a"
        else
          die "不认识的录屏参数：${a}（用法: ./run.sh record <关卡> [秒数] [语言] [slow] [ads] [serve]）"
        fi ;;
    esac
  done
  [ -n "$lv" ] || die "用法: ./run.sh record <关卡> [秒数] [语言] [slow] [ads] [serve]"
  find_chrome >/dev/null
  [ "$build" = 1 ] && cocos_build web-mobile
  local dir="$CLIENT/build/web-mobile" cdp=9360 out url
  need_file "$dir/index.html" "去掉 serve 重新构建一次"
  pick_web_port
  while port_busy "$cdp" && [ "$cdp" -lt 9380 ]; do cdp=$((cdp + 1)); done
  mkdir -p recordings
  out="recordings/L${lv}_${lang}_$(date +%Y%m%d-%H%M%S)"
  url="http://localhost:${WEB_PORT}/?autoplay=1&level=${lv}&lang=${lang}&ads=${ads}"
  [ "$fast" = 1 ] && url="${url}&fast=1"
  REC_PROF="$(mktemp -d "${TMPDIR:-/tmp}/game-rec.XXXXXX")"
  trap rec_cleanup EXIT
  node tools/web/serve.mjs "$dir" "$WEB_PORT" 127.0.0.1 >/dev/null 2>&1 &
  REC_PIDS+=($!)
  headless_chrome "$cdp" "$REC_PROF" about:blank >/dev/null 2>&1 &
  REC_PIDS+=($!)
  CDP_PORT="$cdp" URL="$url" SECS="$secs" OUT="$out" node tools/record/rec.mjs
  # MediaRecorder 写的 mp4 没有时长索引，有的播放器、剪辑软件拖不动：有 ffmpeg 就原样转封装一遍（不重新压缩）
  if [ -f "$out.mp4" ] && command -v ffmpeg >/dev/null 2>&1; then
    ffmpeg -loglevel error -y -i "$out.mp4" -c copy -movflags +faststart "$out.fixed.mp4" && mv "$out.fixed.mp4" "$out.mp4"
  fi
}

need_node_modules() {
  command -v node >/dev/null || die "找不到 node（需要 Node 22 以上）"
  [ -d client/node_modules ] || (cd client && npm ci)
}

need_file() { [ -e "$1" ] || die "还没有 $1：$2"; }

# 试玩、构建、开编辑器之前先拉当前分支的最新代码。NO_PULL=1 ./run.sh … 跳过。
# Mac 上只试玩、不改文件（CLAUDE.md 第 13 条）：client/ 下已跟踪文件的改动是 Cocos 编辑器 / 构建自己写的（.meta、设置），
# 先丢掉再拉，和手动同步的 git checkout -- client && git pull --ff-only 一样；Linux 上不丢任何改动，拉不下来就提示一句照常运行。
# 没网、本地有自己的提交、不在分支上、分支没有远程，都只提示，用当前代码继续
PULLED_NEW=0
pull_latest() {
  [ "${NO_PULL:-}" = "1" ] && return 0
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || return 0
  local branch before after
  branch="$(git symbolic-ref --short -q HEAD)" || { echo "（不在分支上，不拉取）"; return 0; }
  git rev-parse -q --verify '@{u}' >/dev/null 2>&1 || { echo "（$branch 没有对应的远程分支，不拉取）"; return 0; }
  before="$(git rev-parse HEAD)"
  echo "→ 拉取最新代码（${branch}）"
  if [ "$(uname)" = "Darwin" ] && [ -n "$(git status --porcelain --untracked-files=no -- client)" ]; then
    echo "  先还原 client/ 下编辑器写的改动："
    git status --porcelain --untracked-files=no -- client | head -5 | sed 's/^/    /' || true
    discard_changes client
  fi
  # An upload noted on this machine: once the line is on the branch the local copy goes, or it would block the pull
  if [ -f store/uploads.txt ] && [ -n "$(git status --porcelain --untracked-files=no -- store/uploads.txt)" ] && command -v node >/dev/null; then
    git fetch -q 2>/dev/null || true
    node tools/release/uploads.mjs settle || true
  fi
  if ! git pull --ff-only -q; then
    echo "⚠ 拉取失败（没网、或本地有改动 / 自己的提交），用当前代码继续" >&2
    return 0
  fi
  after="$(git rev-parse HEAD)"
  if [ "$before" = "$after" ]; then
    echo "  已经是最新"
  else
    git log --oneline "$before..$after" | head -10 | sed 's/^/  /'
    PULLED_NEW=1
  fi
}

# lan：服务开在内网给别的设备测（见 web_serve）；后面照常跟试玩参数或 serve
if [ "${1:-}" = "lan" ]; then
  export WEB_LAN=1
  shift
fi
cmd="${1:-play}"
case "$cmd" in
  # 试玩参数直接跟在 ./run.sh 后面：整串都交给 play
  real|level|auto|page) cmd=play ;;
  *) if [ $# -gt 0 ]; then shift; fi ;;
esac

case "$cmd" in
  play|serve|editor|record)
    if [ "${RUN_SH_PULLED:-}" != "1" ]; then
      pull_latest
      # 拉到了新代码：用新的 run.sh 重跑（run.sh 自己也可能改了）
      if [ "$PULLED_NEW" = "1" ]; then RUN_SH_PULLED=1 exec ./run.sh ${ORIG_ARGS[@]+"${ORIG_ARGS[@]}"}; fi
    fi
    ;;
esac

case "$cmd" in
  play)
    # 先把参数检查一遍，写错了不用等构建完才知道
    web_url "$@" >/dev/null
    cocos_build web-mobile
    web_serve "$@"
    ;;
  serve)        web_serve "$@" ;;
  record)       record "$@" ;;
  native-apply) node tools/native/apply.mjs ;;
  setup-issue)  node tools/setup/issue.mjs create "$@" ;;
  release-start) node tools/release/start.mjs "$@" ;;
  public-check) node tools/release/public_check.mjs "$@" ;;
  store-confirm) node tools/release/store_current.mjs --confirm "$@" ;;
  release-audit) node tools/release/audit.mjs "$@" ;;
  upload-note)  node tools/release/uploads.mjs add "$@" ;;
  phone-install) node tools/native/phone_install.mjs "$@" ;;
  setup-tick)   node tools/setup/issue.mjs tick "$@" ;;
  setup-left)   node tools/setup/issue.mjs left "$@" ;;
  native-icons) python3 tools/native/icons.py "$@" ;;
  editor)
    need_cocos
    exec "$COCOS" --project "$CLIENT" "$@"
    ;;
  clean)
    # 都是 Cocos 生成的缓存，不进仓库；导入状态坏了（资源被标成 importer "*"、黑屏）时清掉重来
    rm -rf client/library client/temp client/build client/local
    echo "✓ 已清掉 client/library、temp、build、local"
    ;;
  cdp)
    if [ "${1:-}" = close ]; then cdp_close; exit 0; fi
    cdp_browser
    export CDP_PORT
    node tools/cocos/cdp.mjs "$@"
    ;;
  stroke)
    cdp_browser
    export CDP_PORT
    node tools/cocos/stroke.mjs "$@"
    ;;
  page-walk)
    cdp_browser
    export CDP_PORT
    node client/tools/ui/page_walk.mjs "$@"
    ;;
  check)
    need_node_modules
    # The unit tests run beside all other checks: on the two cores of a CI machine that halves the time (docs/05 §4)
    tests_log="$(mktemp "${TMPDIR:-/tmp}/check-tests.XXXXXX")"
    (cd client && exec node_modules/.bin/tsx --test --test-reporter=spec tests/*.test.ts) >"$tests_log" 2>&1 &
    tests=$!
    trap 'kill "$tests" 2>/dev/null || true; rm -f "$tests_log"' EXIT
    node tools/cocos/meta.mjs --check
    (cd client && node tools/art/compress.mjs --check)
    # Cocos 3.8 构建用的 Babel 不认「as 后面跟联合类型」，打包脚本会失败，Linux 上的 tsc 查不出来
    if grep -rnE '^[^/]*[^/]\bas [^;,)=]*\|' client/assets/scripts --include='*.ts'; then
      die "上面几处是 as X | Y 的写法，Cocos 构建会失败，换成函数收窄"
    fi
    # Cocos 的 Babel（松散模式）把 [...迭代器] 编成 [].concat(迭代器)：Map / Set 展开出来是错的，用 Array.from
    if grep -rnE '\[\.\.\.(new (Set|Map)|[A-Za-z_.]*\.(values|keys|entries)\(\))' client/assets/scripts --include='*.ts'; then
      die "上面几处展开了 Map / Set / 迭代器，Cocos 构建后结果不对，换成 Array.from(...)"
    fi
    # Cocos 正式构建的压缩把 !(a ?? b) 编成 a ?? !b：有值的时候结果是反的，只出在正式包里（开关重启以后变反）
    if grep -rnE '!\([^()]*(\([^()]*\)[^()]*)*\?\?' client/assets/scripts --include='*.ts'; then
      die "上面几处在 ?? 外面加了 !，正式包里结果会反过来，去掉 ! 或先把 ?? 的结果存下来"
    fi
    # macOS 自带的 bash 3.2 会把紧跟在 $变量 后面的中文（全角括号、冒号）当成变量名的一部分，报 unbound variable；要写成 ${变量}
    if git ls-files -z '*.sh' | xargs -0 env LC_ALL=C grep -nE '[$][A-Za-z_][A-Za-z0-9_]*[^ -~[:space:]]'; then
      die "上面几处 \$变量 后面直接跟了中文，Mac 上的 bash 3.2 会报错，写成 \${变量}"
    fi
    # 存档键前缀要和 game.json 的 codeName 一致（同一台设备、同一个网址上两款游戏的存档不串）
    code="$(node -p "require('./game.json').codeName")"
    bad_prefix=0
    for file in client/assets/scripts/platform/platform{Debug,Native}.ts; do
      if ! grep -Fq "const PREFIX = '${code}.'" "$file"; then
        printf '%s\n' "$file"
        bad_prefix=1
      fi
    done
    if [ "$bad_prefix" -eq 1 ]; then
      die "The files above have a save PREFIX other than '${code}.' (game.json codeName); make them consistent"
    fi
    # Fixed layout, small keys, grey, ribbons, shapes iOS loses (docs/09 section 6, docs/12 section 8); backgrounds never blurred; a busy home picture only warns
    (cd client && npx tsx tools/ui/rules.ts && npx tsx tools/ui/home_picture.ts)
    # Every text laid out with the font of its language: no box inside a word (docs/12 section 8)
    (cd client && node tools/font_shape.mjs)
    (cd client && npx tsc -p tsconfig.core.json && npx tsc -p tsconfig.tools.json)
    # Cocos 类型和其他依赖一起安装（@cocos/creator-types，锁定 3.8.8）；缺了就报错，不静默跳过（从 Animal Out 回推）
    (cd client && npx tsc -p tsconfig.client.json)
    tests_ok=1
    wait "$tests" || tests_ok=0
    cat "$tests_log"
    [ "$tests_ok" = 1 ] || die "Unit tests failed (above)"
    [ -n "${CI:-}" ] || echo "✓ check passed. Before the PR is marked ready also run ./run.sh level-verify: CI leaves it out when no level, rule or level tool changed, and runs nothing for docs, *.md, store/, art/ (docs/05 §4)"
    ;;
  test)
    need_node_modules
    (cd client && npx tsx --test tests/*.test.ts "$@")
    ;;
  level-verify)
    need_node_modules
    (cd client && npx tsx tools/level/verify.ts "$@")
    ;;
  level-publish)
    # Online levels (docs/15): the level checks must pass before anything is uploaded (not needed to look or roll back)
    need_node_modules
    case " $* " in
      *" --status "*|*" --live "*|*" --dry-run "*) ;;
      *) "$0" level-verify ;;
    esac
    (cd client && npx tsx tools/level/publish.ts "$@")
    ;;
  level-readback)
    need_node_modules
    (cd client && npx tsx tools/level/readback.ts "$@")
    ;;
  level-copies)
    # Which levels are copies of which, from the files (docs/02 6.0.1); fails with --gap=N when a board comes back sooner
    need_node_modules
    (cd client && npx tsx tools/level/copies.ts "$@")
    ;;
  level-sight)
    # Shelf and tile boards: can the player see the right choice where a level is narrow (docs/02 6.0.1)
    need_node_modules
    (cd client && npx tsx tools/level/sight.ts "$@")
    ;;
  level-pick)
    need_node_modules
    (cd client && npx tsx tools/level/pick.ts "$@")
    ;;
  board-build)
    need_node_modules
    (cd client && npx tsx tools/tapout/build.ts "$@")
    ;;
  board-steps)
    need_node_modules
    (cd client && npx tsx tools/tapout/steps.ts "$@")
    ;;
  board-mend)
    need_node_modules
    (cd client && npx tsx tools/tapout/mend.ts "$@")
    ;;
  board-copies)
    need_node_modules
    (cd client && npx tsx tools/tapout/copies.ts "$@")
    ;;
  board-play)
    need_node_modules
    (cd client && npx tsx tools/tapout/play.ts "$@")
    ;;
  shelf-build)
    need_node_modules
    if [ "${1:-}" = fit ]; then shift; (cd client && npx tsx tools/shelf/fit.ts "$@")
    elif [ "${1:-}" = table ]; then (cd client && npx tsx tools/shelf/fit.ts table && echo && npx tsx tools/shelf/build.ts table)
    else (cd client && npx tsx tools/shelf/build.ts "$@"); fi
    ;;
  tile-build)
    need_node_modules
    (cd client && npx tsx tools/tile/build.ts "$@")
    ;;
  eco-sim)
    need_node_modules
    (cd client && npx tsx tools/economy/sim.ts "$@")
    ;;
  meta)
    node tools/cocos/meta.mjs "$@"
    ;;
  art-compress)
    # 包体：PNG 修透明边、量化成调色板，背景音乐转 mp3；之后补 .meta（修过的图关掉 Cocos 的修透明边）
    need_node_modules
    (cd client && node tools/art/compress.mjs && node tools/audio/bgm_mp3.mjs)
    node tools/cocos/meta.mjs
    ;;
  font-subset)
    python3 client/tools/font_subset.py "$@"
    ;;
  -h|--help|help) usage ;;
  *) usage; exit 1 ;;
esac
