#!/bin/bash
# power-up footage with the robot off: only timed taps on the power-up buttons (+ targets), effect is the only motion
R=/Volumes/Lexar/游戏素材/_shared/tools/promo/rec_web.sh; G=/Volumes/Lexar/游戏素材; W=/Volumes/Lexar/projects/orca-workspaces
export AUTOPLAY=0
# fish: Shuffle, Hint, Blow(+bubble), Net(+bubble)
ACTIONS='[[4,270,900],[10,175,900],[16,365,900],[17.5,270,420],[24,460,900],[25.5,200,500]]' $R /Volumes/Lexar/projects/fishsort/client/build/web-mobile $G/fishsort/raw/boost2 "120 60" 32 "real=1"
# flower: Hint, Rope, Fill(+garland)
ACTIONS='[[4,175,905],[10,270,905],[17,365,905],[18.5,270,500]]' $R /Volumes/Lexar/projects/flowersort/client/build/web-mobile $G/flowersort/raw/boost2 "90 50" 26 "real=1"
# hungry birds: +1 Slot, Glove(+box), Gobble(+model), Cannon(+model)
ACTIONS='[[4,80,872],[10,205,872],[11.5,333,720],[18,333,872],[19.5,270,300],[26,460,872],[27.5,270,300]]' $R $W/hungrybirds/promo-rec/client/build/web-mobile $G/hungrybirds/raw/boost2 "30 110" 34 "real=1"
# animal out: Shuffle, Flip, Remove(+animal); skins on
ACTIONS='[[4,270,880],[11,432,880],[18,108,880],[19.5,270,450]]' $R $W/animalout/promo-farm/client/build/web-mobile $G/animalout/raw/boost2 "100 180" 26 "real=1&skin=5"
echo REC8_DONE
