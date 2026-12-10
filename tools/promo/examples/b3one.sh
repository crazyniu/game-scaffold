# b3one.sh <cut names...>: unpack package, rebuild only these cuts
L=${LAN_SHARE:?set LAN_SHARE to the LAN file-share download URL prefix, see docs/14}; G=/Volumes/Lexar/游戏素材; T=$G/_shared/tools/promo; B=$T/b2
cd $B && curl -s "${L}b3pkg.tar" | tar xf - 2>/dev/null
for n in "$@"; do python3 $T/promo_build.py cuts3/$n.json < /dev/null 2>&1 | grep -E "OUT|rror" | cut -c1-200; done; echo B3ONE_DONE
