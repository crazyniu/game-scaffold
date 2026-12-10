# Shared by run.sh and package.sh after changing to the repository root.
# 找 Cocos Creator：优先用 COCOS_CREATOR 环境变量，其次 macOS 上 3.8.8 的默认安装位置
COCOS_VERSION=3.8.8
find_cocos() {
  if [ -n "${COCOS_CREATOR:-}" ]; then echo "$COCOS_CREATOR"; return; fi
  local bin
  for bin in /Applications/Cocos/Creator/$COCOS_VERSION/CocosCreator.app/Contents/MacOS/CocosCreator \
             "$HOME"/Applications/Cocos/Creator/$COCOS_VERSION/CocosCreator.app/Contents/MacOS/CocosCreator; do
    if [ -x "$bin" ]; then echo "$bin"; return; fi
  done
  echo CocosCreator
}
COCOS="$(find_cocos)"
# macOS 的 /tmp 和其他软链路径会让资源库和脚本编译器看到两个不同的 URL。
# 把真实路径同时给 Cocos 项目和本地构建配置，避免产物里的 Boot 模块漏掉 UUID 注册。
CLIENT="$(pwd -P)/client"

die() { echo "✗ $*" >&2; exit 1; }

need_cocos() {
  [ -x "$COCOS" ] || command -v "$COCOS" >/dev/null || die "找不到 Cocos Creator ${COCOS_VERSION}：装到 /Applications/Cocos/Creator/$COCOS_VERSION/，或用 COCOS_CREATOR 指定路径"
}

# 命令行构建；Cocos 成功时退出码是 36（32 = 参数错误，34 = 构建出错）
cocos_build_once() {
  local platform="$1" code=0
  # Cocos 3.8.8 命令行构建在已有缓存上增量导入时，资源会全被标成 importer "*"、运行黑屏（Mac 上反复遇到）；
  # 每次从空缓存导入最稳。COCOS_KEEP_CACHE=1 可以跳过
  [ "${COCOS_KEEP_CACHE:-}" = "1" ] || rm -rf "$CLIENT/library" "$CLIENT/temp"
  # COCOS_BUILD_CONFIG：换一份构建参数（安卓要带本机的 SDK、NDK 路径，package.sh 生成一份不进仓库的）
  "$COCOS" --project "$CLIENT" --build "configPath=${COCOS_BUILD_CONFIG:-$CLIENT/build-config/$platform.json}" || code=$?
  # 「成功」了也查一遍产物：场景上的组件（Boot）在脚本包里注册了没有，没有的包会停在 Logo（tools/cocos/check-build.mjs，issue #2）
  if [ "$code" -eq 36 ]; then
    node "$CLIENT/../tools/cocos/check-build.mjs" "$CLIENT" "$CLIENT/build/$platform" || code=35
  fi
  # 引擎的文字换行补上孟加拉文（tools/cocos/patch-engine.mjs，docs/10 第 8 节）；微信版不带孟加拉文，不改
  if [ "$code" -eq 36 ] && [ "$platform" != wechatgame ]; then
    node "$CLIENT/../tools/cocos/patch-engine.mjs" "$CLIENT/build/$platform" || code=1
  fi
  # 网页版的窗口标题换成游戏名（Cocos 模板默认是「Cocos Creator | 工程名」），取 game.json 里 App 默认语言的名字
  if [ "$code" -eq 36 ] && [ "$platform" = web-mobile ] && [ -f "$CLIENT/build/web-mobile/index.html" ]; then
    node -e 'const fs=require("fs");const g=require(process.argv[2]);const n=g.name[g.languages.app[0]]||g.codeName;const f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace(/<title>[^<]*<\/title>/,"<title>"+n+"</title>"))' "$CLIENT/build/web-mobile/index.html" "$CLIENT/../game.json" || true
  fi
  return "$code"
}

# 导入坏了：.meta 被改成 importer "*"（编辑器启动时插件重载和资源库启动抢跑，偶发）
import_broken() {
  grep -rlq '"importer": "\*"' "$CLIENT/assets" --include='*.meta'
}

# 还原 path 下没提交的改动。run.sh、package.sh 构建前后用。
# 丢之前先存成补丁（.git/scaffold-discarded/，留最近 20 份）：多半是编辑器写的 .meta，但万一有人在 Mac 上手改了，还能 git apply 找回来
discard_changes() {
  local path="$1" dir patch
  [ -n "$(git status --porcelain --untracked-files=no -- "$path")" ] || return 0
  dir="$(git rev-parse --git-dir)/scaffold-discarded"
  mkdir -p "$dir"
  patch="${dir}/$(date +%Y%m%d-%H%M%S)-$$.patch"
  git diff --binary -- "$path" > "$patch"
  echo "  改动先存了一份：${patch}（要找回：git apply ${patch}）"
  ls -1t "$dir"/*.patch 2>/dev/null | tail -n +21 | while IFS= read -r old; do rm -f "$old"; done
  git checkout -- "$path"
}
