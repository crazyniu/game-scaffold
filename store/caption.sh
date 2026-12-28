#!/bin/bash
# 上架图第二步：在定稿的不带字场景图（store/scenes/）上，让 Codex 把每张的标题画进画面（docs/10 第 6 节）。
# The second way since 2026-12-28: the whole picture is painted again for every language, so numbers and pieces in it can change. The first
# way keeps one scene for all languages and lets the AI draw the headlines alone (docs/13 section 2.1, tools/store/headlines.py).
# 字由 AI 画进图里，不用脚本叠字（Animal Out 用户 2026-12-09：自己拼的字样式不行）；场景不重画，只加标题。
# 英文先出、主人定稿；别的语言把英文定稿当第二张参照，照它的字样、大小、位置只换字。
# 标题在 store/captions.csv（pos 是商店里的第几张，scene 是用哪张场景图；第 1 张放最能说明玩法、最抓眼的那张）。
# 用 gpt-5.6-luna（low），和别的图一样（用户 2026-12-14：不用 Astra）；Luna 不看图，字对不对我们看，错了删掉重跑。
# 原图出到 art/raw/store/captioned/（不进仓库），定稿存 JPEG 到 store/captioned/<语言>/<pos>.jpg（进仓库）；tools/store/export.py 裁成各商店尺寸。
# 出过的跳过（看定稿 JPEG 在不在），要重画就删掉那张再跑。每张出完都要人看一遍字：AI 画外文会写错，错了删掉重跑。
# 用法：./store/caption.sh <语言> [pos…]   例：./store/caption.sh en；./store/caption.sh ja 1 3；并行 6 个
# 某个字老写错：HINT='…' 加一句说明跟在标题后面，例：HINT='The last character is 樁 (U+6A01), not 椿.' ./store/caption.sh zh_TW 4（ShipJam 2026-12-14：Astra、Luna 各三次都把「樁」写成「椿」，HINT 也没救回来，最后换了个词；先试 HINT，不行就改标题措辞）
cd "$(dirname "$0")/.."
lang="$1"; shift
[ -z "$lang" ] && { echo "用法：./store/caption.sh <语言> [pos…]"; exit 1; }
OUT=art/raw/store/captioned
mkdir -p "$OUT" "store/captioned/$lang"
PRE='You are the lead artist for the app-store screenshots of our own casual mobile puzzle game. Use your image generation tool. The first attached image is our approved store screenshot. Make the same picture with a headline added. Keep the scene as it is: the same characters, poses, props, composition, colours, lighting and the same tall portrait shape (about 9:19.5). Only the top part may be reworked a little (the background there slightly darkened or softened) so the headline reads clearly.
'
STYLE='LETTERING: big chunky rounded bold cartoon display letters like the best top-grossing casual puzzle games; cream-white fill with a subtle warm yellow gradient, a thick dark chocolate-brown outline, a soft drop shadow and a slight 3D bevel. Straight horizontal baseline: never arched, curved, slanted or wavy. No ribbon, banner, sign or plate behind it. Centred, set on two lines (break where it reads naturally; a very short headline may stay on one line), the same letter size on every screenshot of the set: capital letters about 5% of the picture height tall, the whole block at most 86% of the picture width. POSITION: the top of the lettering starts no higher than 10% of the picture height from the top and the block ends by about 27% (phones cover the top strip with the status bar and camera cutout, so nothing important may sit in the top 9%); inside the central 88% of the width.
No other text, letters, numbers or logos anywhere in the picture (badges, clock faces and padlock plates stay blank).
Requirements: the headline is spelled exactly as given (every character, accent, mark and punctuation; no extra or missing letters), it follows the lettering rules and position above, the scene is unchanged and nothing is malformed, the shape is a tall portrait. Reply with only the saved file path.'
SCRIPT_NOTE='{"zh_CN":"Simplified Chinese characters","zh_TW":"Traditional Chinese characters","ja":"Japanese (kanji and kana)","ko":"Korean Hangul","ru":"Russian Cyrillic","bn":"Bengali script with correct conjuncts and vowel signs","hi":"Devanagari with correct conjuncts, matras and the headline bar","th":"Thai script with every vowel and tone mark in place","ar":"Arabic script, right to left, letters correctly joined","vi":"Vietnamese with every tone mark","tr":"Turkish letters (ı, ş, ğ, ü, ö, ç as written)"}'
run() {
  pos="$1"
  dst="store/captioned/$lang/$pos.jpg"
  [ -s "$dst" ] && [ -z "$tries" ] && { echo "skip $lang $pos"; return; }
  read -r scene text < <(python3 - "$pos" "$lang" <<'EOF'
import csv, sys
for r in csv.DictReader(open('store/captions.csv', encoding='utf-8')):
    # 标题里有逗号却没加引号时，后面的列会错位：多出来的列落在 None 里，直接停
    if None in r or None in r.values():
        sys.exit(f'captions.csv 第 {r["pos"]} 行列数不对（标题里的逗号要加引号）')
    if r['pos'] == sys.argv[1]:
        # "|" = where the second line begins, for tools/store/headlines.py; here the AI breaks the line itself
        print(r['scene'], r[sys.argv[2]].replace('|', ''))
EOF
)
  [ -z "$text" ] && { echo "缺标题 $lang $pos"; return; }
  refs="--image=store/scenes/$scene.jpg"
  extra=""
  if [ "$lang" != en ]; then
    [ -s "store/captioned/en/$pos.jpg" ] || { echo "先定英文 $pos"; return; }
    refs="$refs --image=store/captioned/en/$pos.jpg"
    note=$(python3 -c "import json,sys; print(json.loads(sys.argv[1]).get(sys.argv[2], 'the Latin alphabet with every accent'))" "$SCRIPT_NOTE" "$lang")
    extra="The second attached image is the approved English version of this screenshot. Copy its lettering style, size, colours and position exactly; only the words change. Write it in $note.
"
  fi
  k="${lang}_$pos"
  codex exec --skip-git-repo-check --sandbox workspace-write -m gpt-5.6-luna -c 'model_reasoning_effort="low"' $refs -- "$PRE$extra
HEADLINE (exact text, nothing else): $text
${HINT:+$HINT
}
$STYLE" < /dev/null > "$OUT/$k.log" 2>&1
  # 路径里不会有空格、括号、反引号、方括号（Codex 有时把路径写成 Markdown 链接）
  p=$(grep -o "/[^][ ()\`]*/generated_images/[^][ ()\`]*\.png" "$OUT/$k.log" | tail -1)
  [ -n "$p" ] && [ ! -f "$p" ] && p=""
  if [ -z "$p" ]; then
    sid=$(grep -o "session id: [0-9a-f-]*" "$OUT/$k.log" | head -1 | cut -d' ' -f3)
    [ -n "$sid" ] && p=$(ls -t "$HOME/.codex/generated_images/$sid/"*.png 2>/dev/null | head -1)
  fi
  [ -n "$p" ] && cp "$p" "$OUT/$k.png"
  # 比例不对（竖图 0.42–0.5）：删掉重画，最多再试两次
  if [ -s "$OUT/$k.png" ] && ! python3 -c "
import sys; from PIL import Image
w, h = Image.open('$OUT/$k.png').size
sys.exit(0 if 0.42 < w / h < 0.5 else 1)"; then
    rm -f "$OUT/$k.png"
    tries=$((${tries:-0} + 1))
    [ $tries -le 2 ] && { tries=$tries run "$pos"; return; }
  fi
  [ -s "$OUT/$k.png" ] && python3 -c "from PIL import Image; Image.open('$OUT/$k.png').convert('RGB').save('$dst', quality=90, optimize=True)"
  echo "done $k $([ -s "$dst" ] && echo ok || echo FAIL)"
}
export -f run
export OUT PRE STYLE SCRIPT_NOTE lang HINT
if [ $# -gt 0 ]; then poss="$*"; else poss="1 2 3 4 5 6"; fi
echo $poss | tr ' ' '\n' | xargs -P 6 -I{} bash -c 'run {}'
