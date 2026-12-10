# b3build.sh <MMDD...>: unpack the second-daily-video package, install captions + split-capable promo_build.py, build those days
L=${LAN_SHARE:?set LAN_SHARE to the LAN file-share download URL prefix, see docs/14}
G=/Volumes/Lexar/游戏素材; T=$G/_shared/tools/promo; B=$T/b2
mkdir -p $B; cd $B && curl -s "${L}b3pkg.tar" | tar xf - 2>/dev/null
[ -f $T/promo_build_v2.py ] || cp $T/promo_build.py $T/promo_build_v2.py; cp promo_build.py $T/promo_build.py
for g in fishsort flowersort animalout birdsort hungrybirds; do mkdir -p $G/$g/overlays/social03; cp caps/$g/*.png $G/$g/overlays/social03/; done
for f in flowersort/clips/lv02_clover_fill flowersort/clips/lv01_rose_combo flowersort/clips/lv01_sunflower_fill; do
  echo "$f $(ffprobe -v error -show_entries format=duration -of csv=p=0 $G/$f.mp4)"; done
for d in "$@"; do for f in cuts3/*_${d}b.json; do n=$(basename $f .json)
  echo "== $n $(python3 -c "import json;print(json.load(open('meta3.json'))['$n']['style'])")"
  python3 $T/promo_build.py $f < /dev/null 2>&1 | grep -E "OUT|Error|rror" | cut -c1-300
done; done
echo B3BUILD_DONE
