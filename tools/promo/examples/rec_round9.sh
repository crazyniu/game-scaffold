#!/bin/bash
# fresh footage for the second daily video (2026-12-09 night): new levels per game, Animal Out in other skins / farms
R=/Volumes/Lexar/游戏素材/_shared/tools/promo/rec_web.sh; G=/Volumes/Lexar/游戏素材; W=/Volumes/Lexar/projects/orca-workspaces
export ACTIONS='[]'
bash $R /Volumes/Lexar/projects/fishsort/client/build/web-mobile $G/fishsort/raw/r3 "35 95 175 225 275" 50 "real=1&fast=1"
bash $R /Volumes/Lexar/projects/flowersort/client/build/web-mobile $G/flowersort/raw/r3 "35 70 130 175" 50 "real=1&fast=1"
bash $R $W/game/promo-rec/PerchSort/build/web-mobile $G/birdsort/raw/r3 "20 60 90 120 150" 50 ""
bash $R $W/hungrybirds/promo-rec/client/build/web-mobile $G/hungrybirds/raw/r3 "20 40 90 130 170" 50 "real=1&fast=1"
for p in "25:skin=1&farm=summer" "45:skin=3&farm=ancient" "110:skin=0&farm=modern" "140:skin=8&farm=winter" "160:skin=5&farm=spring" "190:skin=2&farm=autumn"; do
  lv=${p%%:*}; q=${p#*:}
  bash $R $W/animalout/promo-farm/client/build/web-mobile $G/animalout/raw/r3 "$lv" 50 "real=1&fast=1&$q"
  f=$(ls -t $G/animalout/raw/r3/L${lv}_*.mp4 | head -1); mv "$f" "${f%.mp4}_$(echo $q | tr '&=' '__').mp4"
done
echo REC14_DONE
