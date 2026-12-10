#!/bin/bash
# 上架图第一步：整张由 Codex 画成游戏里的一个炫酷场景，图上不写任何字（docs/10 第 6 节；Animal Out 2026-12-08 定下的做法，底座照用）。
# 为什么：截图、自己拼的图在商店里不起眼；每种语言整张重画又太多、字常写错。所以先出一套不带字的场景（18 种语言、两个商店共用），
# 标题另由 store/caption.sh 在定稿场景上画进去（英文先出、定稿后别的语言照它只换字）。
# 版式照同类爆款的路子（整张局内场景、不写字），画面是我们自己的；同类游戏的图只看思路，不当参考图（硬性约束 1）。
# 只守大致布局（游戏的场地、角色、主要道具），画面往炫里做；不用和局内画面一模一样。
# 需求在 store/briefs/scenes/：common.txt（游戏的样子、只许出现的角色和道具、不许有字）+ 每张一份（shot_<n>.txt、feature.txt）。
# 参考图只用我们自己的：store/refs/ref_game.jpg（真机上截的局内画面，角色、道具、大致布局的参照）。
# 用最高档 gpt-6.2-astra（ultra）出（上架图例外，全局 CLAUDE.md）：它自己定构图、画完看图、不合格重画，回一张最好的。
# 出到 art/raw/store/scenes/（原图，不进仓库），定稿存 JPEG 到 store/scenes/（进仓库）；tools/store/export.py 裁成各商店尺寸。
# 已出过的跳过（看 store/scenes/<名字>.jpg 在不在）；要重画就删掉那张 JPEG 再跑。用法：./store/gen.sh [名字…]；并行 7 个
cd "$(dirname "$0")/.."
B=store/briefs/scenes
OUT=art/raw/store/scenes
mkdir -p "$OUT" store/scenes
PRE='You are the lead artist for the app-store screenshots of our own casual mobile puzzle game. Use your image generation tool. Make one picture of an exciting moment of this game: it follows the rough layout described below (see WHAT THE GAME IS), but it does not need to match the exact look of the game. Make it spectacular, flashy and irresistible, the kind of store screenshot that makes people tap install; never a poster with a title. After each generation, look at the image yourself and check: there is no text, letter, number or logo anywhere (badges, clock faces and plates are blank); the shape is right (tall portrait about 9:19.5, or 2:1 landscape for the banner); the rough game layout is there; every character is one of the listed kinds and recognisable, cute and appealing; nothing is malformed (extra or missing limbs, merged characters, broken faces); the main subject sits inside the central 64% of the width and above the bottom 15%; it matches the camera, lighting and subject written under "This picture"; it is genuinely spectacular, not flat or ordinary. If anything fails or it is merely average, regenerate with an improved prompt (up to 4 attempts). Finish by replying with only the saved file path of the best image.

'
run() {
  k="$1"
  [ -s "store/scenes/$k.jpg" ] && [ -z "$tries" ] && { echo "skip $k"; return; }
  codex exec --skip-git-repo-check --sandbox workspace-write -m gpt-6.2-astra -c 'model_reasoning_effort="ultra"' \
    --image=store/refs/ref_game.jpg -- "$PRE$(cat $B/common.txt)

$(cat $B/$k.txt)" < /dev/null > "$OUT/$k.log" 2>&1
  # 路径里不会有空格、括号、反引号、方括号（Codex 有时把路径写成 Markdown 链接）
  p=$(grep -o "/[^][ ()\`]*/generated_images/[^][ ()\`]*\.png" "$OUT/$k.log" | tail -1)
  [ -n "$p" ] && [ ! -f "$p" ] && p=""
  if [ -z "$p" ]; then
    sid=$(grep -o "session id: [0-9a-f-]*" "$OUT/$k.log" | head -1 | cut -d' ' -f3)
    [ -n "$sid" ] && p=$(ls -t "$HOME/.codex/generated_images/$sid/"*.png 2>/dev/null | head -1)
  fi
  [ -n "$p" ] && cp "$p" "$OUT/$k.png"
  # 比例不对（竖图该在 0.42–0.6 之间，导出时等比盖满再居中裁；横幅要宽过 1.8）：删掉重画，最多再试两次
  if [ -s "$OUT/$k.png" ] && ! python3 -c "
import sys; from PIL import Image
w, h = Image.open('$OUT/$k.png').size
sys.exit(0 if ('$k' == 'feature' and w / h > 1.8) or ('$k' != 'feature' and 0.42 < w / h < 0.6) else 1)"; then
    rm -f "$OUT/$k.png"
    tries=$((${tries:-0} + 1))
    [ $tries -le 2 ] && { tries=$tries run "$k"; return; }
  fi
  [ -s "$OUT/$k.png" ] && python3 -c "from PIL import Image; Image.open('$OUT/$k.png').convert('RGB').save('store/scenes/$k.jpg', quality=90, optimize=True)"
  echo "done $k $([ -s $OUT/$k.png ] && echo ok || echo FAIL)"
}
export -f run
export B OUT PRE
if [ $# -gt 0 ]; then names="$*"; else names=$(ls $B/*.txt | xargs -n1 basename | sed 's/\.txt$//' | grep -v '^common$'); fi
echo $names | tr ' ' '\n' | xargs -P 7 -I{} bash -c 'run {}'
