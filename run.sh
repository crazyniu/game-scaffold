#!/usr/bin/env bash
# 项目统一入口。不带参数 = 构建网页版并打开试玩。
set -euo pipefail
cd "$(dirname "$0")"
# 原样留一份参数：拉到新代码后用新的 run.sh 重跑一遍
ORIG_ARGS=("$@")

source tools/cocos/creator.sh
# 记下有没有手动指定端口：没指定时，8080 被占就自动往后换一个（web_serve 里的 pick_web_port）
WEB_PORT_SET="${WEB_PORT:+1}"
WEB_PORT="${WEB_PORT:-8080}"
# 试玩 Chrome 的调试端口（./run.sh cdp 连它）；同时试玩两款游戏时各用各的端口，如 WEB_PORT=8081 CDP_PORT=9334
CDP_PORT_SET="${CDP_PORT:+1}"
export CDP_PORT="${CDP_PORT:-9333}"
# 试玩 Chrome 的独立配置目录按游戏代号区分，两款游戏的存档（localStorage）互不干扰
GAME_CODE="$(sed -nE 's/^ *"codeName": *"([^"]+)".*/\1/p' game.json | head -1)"

usage() {
  cat <<'EOF'
Usage: ./run.sh [command]
Packaging: ./package.sh (then type a number)

Web build (on a Mac with Cocos Creator 3.8.8). Not for testing: test on the Android phone (CLAUDE.md hard rule 15).
  (none)                Build the web version and open it in Chrome. Playtest mode: coins and boosters maxed, all levels open
  level <N>             Same, straight into level N
  auto [from] [to]      Same, robot play: next level after a win, replay after a loss, up to the last level
                        (for watching combos, results, chests); starts at [from] or the current level, stops at [to]
  page <name>           Same, open a page at start (levels, shop, wheel, daily, tasks...)
  real                  Play on the real save progress, no boosts
                        These combine: ./run.sh real level 65 auto
  serve [same args]     Open the last build without rebuilding
  lan [same args]       Serve on the LAN (0.0.0.0) and print http://<LAN IP>:<port>/ instead of opening Chrome.
                        lan serve = no rebuild. Serves a copy of the build (client/build/web-lan-<port>), so later
                        builds don't affect it; stop and restart to update
  native-apply          Rewrite platform build configs and native projects from game.json (packaging runs it)
  native-icons          Build app icons and store icons from art/approved/logo/logo_1024.png (run on Linux after
                        changing the icon; commit the result). Launch screen: studio/make.py
  editor                Open client/ in Cocos Creator
  clean                 Clear Cocos caches (client/library, temp, build, local) when asset import breaks
  record <level> [seconds] [lang] [slow] [ads] [serve]
                        Record promo footage: builds, opens a separate Chrome (temp profile, fresh save), robot-plays
                        from level N a bit faster than normal, records picture and game audio for [seconds] (default 60)
                        into recordings/ as 1080x1920 mp4 (not committed), then closes itself. lang like es, ja, zh_TW
                        (default en); slow = normal tap speed; ads = show banner and interstitials (off by default);
                        serve = no rebuild. Example: ./run.sh record 12 60 es
  cdp logs [sec] | eval '<expr>' | shot <img> | tap <x,y as 0~1> | reload | burst <dir> <count> <interval ms> '<JS>'
                        Debug the playtest Chrome: console, evaluate, screenshot, burst shots

Development (Linux or CI, Node 22+):
  setup-issue [--reskin]  New game: create the checklist issue (every scaffold placeholder + release must-do) in this repo;
                        --reskin: the shorter list for a reskin of a shipped game (docs/16)
  release-start [--submit]  First step of every version update: open PRs and issues, and which still need a decision;
                        --submit = again before the store submission (docs/06 §6); also asks for store-confirm
  store-confirm --video=none|current
                        After looking at the preview video, every store picture, the texts and the review notes of this
                        version: they show the game as it is (docs/06 §6). Commit store/confirmed.json
  release-audit <aab|apk|ipa|xcarchive>  Audit a built store package before upload (docs/06 §6): level files,
                        release config, AdMob ids, forbidden old ids, version, BILLING, 16 KB pages, Info.plist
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
CDP_PORT (playtest Chrome debug port, default 9333, moves on when another game holds it; ./run.sh cdp follows it),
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

# 试玩 Chrome 的调试端口：指定了 CDP_PORT 就用它；没指定时，这个游戏的试玩 Chrome 还开着就沿用它的端口
# （同一个配置目录的 Chrome 只会交给原来那个进程，新给的端口不生效），否则从 9333 往后找空的（别的游戏的试玩 Chrome 可能占着 9333）。
# 用的端口记在「配置目录.port」，./run.sh cdp 没指定端口时读它
chrome_profile() {
  echo "${TMPDIR:-/tmp}/${GAME_CODE:-game}-chrome"
}
pick_cdp_port() {
  [ -z "$CDP_PORT_SET" ] || return 0
  local prof p
  prof="$(chrome_profile)"
  if [ -f "${prof}.port" ]; then
    p="$(cat "${prof}.port")"
    if [ -n "$p" ] && ps -Aww -o command 2>/dev/null | grep -F -- "--user-data-dir=${prof}" | grep -qF -- "--remote-debugging-port=${p}"; then
      CDP_PORT="$p"
      return 0
    fi
  fi
  p=9333
  while port_busy "$p" && [ "$p" -lt 9353 ]; do p=$((p + 1)); done
  CDP_PORT="$p"
}

web_serve() {
  local dir="$CLIENT/build/web-mobile" url
  pick_web_port
  url="$(web_url "$@")"
  need_file "$dir/index.html" "请在 ./package.sh 选择 4（网页版）"
  # 内网模式（./run.sh lan）：绑到所有网卡，把本机的内网地址打出来，不开本机浏览器。
  # 给别人试的是构建的一份拷贝：服务开着的时候这台机器再构建（换分支、开别的试玩），别人手上的不变
  if [ "${WEB_LAN:-}" = "1" ]; then
    local ip="" snap="$CLIENT/build/web-lan-${WEB_PORT}"
    rm -rf "$snap"
    cp -R "$dir" "$snap"
    dir="$snap"
    if command -v ipconfig >/dev/null 2>&1; then ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"; fi
    if [ -z "$ip" ] && command -v hostname >/dev/null 2>&1; then ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"; fi
    [ -n "$ip" ] || ip="<本机内网 IP>"
    echo "→ 内网地址：${url/localhost/${ip}}（同一个网络里的手机、电脑都能开；Ctrl+C 停止）"
    # 不用 python 的 http.server：它排队只有 5 个，别的设备一次要几十个文件会被重置连接、缺图
    exec node tools/web/serve.mjs "$dir" "$WEB_PORT" 0.0.0.0
  fi
  echo "→ ${url}（Ctrl+C 停止）"
  # macOS：用独立的临时 Chrome 配置开一个手机大小的应用窗口，不打扰平时用的浏览器，截图也只截到游戏。
  # 后三个参数：窗口被别的窗口挡住时也照常跑（不然远程截图、连拍时画面是停的）
  local chrome=/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome
  if [ -x "$chrome" ]; then
    pick_cdp_port
    echo "$CDP_PORT" > "$(chrome_profile).port"
    echo "→ 调试端口 ${CDP_PORT}（./run.sh cdp 自动连它）"
    # --force-color-profile=srgb: screenshots carry the game's own sRGB colours (on a Mac with a P3 screen they came out
    # converted, saturated greens and blues lifted ~50 and looking washed out, so they could not be compared with art)
    (sleep 1; "$chrome" --user-data-dir="$(chrome_profile)" --no-first-run --remote-debugging-port="${CDP_PORT}" \
      --no-default-browser-check --app="$url" --window-size=450,832 --force-color-profile=srgb \
      --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling >/dev/null 2>&1) &
  elif command -v open >/dev/null; then
    (sleep 1; open "$url") &
  fi
  exec python3 -m http.server "$WEB_PORT" --bind 127.0.0.1 --directory "$dir"
}

# ./run.sh record：单独起一个服务和一个 Chrome（临时配置目录 = 新存档、不受平时试玩的设置影响），机器人代打录一段，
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
  local chrome=/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome
  [ -x "$chrome" ] || die "录屏要用 Mac 上的 Google Chrome"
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
  # 声音不用点一下才响（--autoplay-policy）；窗口被挡住也照常跑（后三个参数）
  "$chrome" --user-data-dir="$REC_PROF" --no-first-run --no-default-browser-check --remote-debugging-port="$cdp" \
    --autoplay-policy=no-user-gesture-required --app=about:blank --window-size=450,832 --force-color-profile=srgb \
    --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling >/dev/null 2>&1 &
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
  store-confirm) node tools/release/store_current.mjs --confirm "$@" ;;
  release-audit) node tools/release/audit.mjs "$@" ;;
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
    # 没指定 CDP_PORT：连这个游戏的试玩 Chrome 记下的端口（pick_cdp_port）
    [ -n "$CDP_PORT_SET" ] || CDP_PORT="$(cat "$(chrome_profile).port" 2>/dev/null || echo 9333)"
    export CDP_PORT
    node tools/cocos/cdp.mjs "$@"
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
    if grep -rLE "const PREFIX = '${code}\\.'" client/assets/scripts/platform/platform{Debug,Wechat,Native}.ts | grep .; then
      die "上面几个文件的存档前缀 PREFIX 不是 '${code}.'（game.json 的 codeName），改成一致"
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
