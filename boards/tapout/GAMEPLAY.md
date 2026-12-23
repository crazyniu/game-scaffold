# Gameplay guide: what every piece is for

README "Rules" is the law; this file explains it for game makers (version 2). For every piece: **what it is for** (why a level has it), **when it acts**, **what it does**, **what the player must see**, and **when it would be pointless** (the build and the checks keep those out). A new tap-out game picks a look for each row and renames it; it changes no rule. Animal Out's look is given as an example only.

## 1. The game in one paragraph

Pieces on a board, each facing one way. Tap one: it moves straight ahead. Nothing in the way → it leaves (one out). Something in the way → it stops in front of it (a **bump**). Pieces never turn (except the turner) and never move sideways, so each one only ever moves inside its **lane**, from its nose to the edge. The puzzle is the **order**: free the pieces that stand in other lanes first, and use bumps to move a piece out of someone's way. Win = no pieces left. The only ways to lose: a bomb's last bump, a countdown at 0. No move limit.

**Where the difficulty is** (owner 2026-12-14): the countdowns and the bump counts, tied together by the other mechanics, not a busier layout. A countdown sits deep inside and is often held (asleep or caged; ropes are retired, below), so the player has to work out which piece to free first, and then which one after that, before the time runs out; the bumps that make room are counted by bombs that have hardly one to spare. Only the level as built has to be clearable: a player who locks it with careless taps restarts. Boosters belong to the game, not the board; every level clears without them.

## 2. Units

| size | what it is for | how it plays |
|---|---|---|
| small 1 × 2 | the basic piece; carries every role | needs a lane 1 cell wide; stands in one row or column of other lanes |
| large 2 × 3 | a **big plug**: sits across two lanes of others, needs a lane 2 cells wide, frees 6 cells when it goes | exactly the plain rule; nothing else is different. Kept out when it can leave with the first tap or, at the start, stands right in front of nobody (owner: a large animal on the outside that one tap sends off is no obstacle) |
| tiny 1 × 1 | trains only | see leader / follower |

**Chain run-out**: plain units nose to tail in one lane leave together when the front one goes (one tap). It saves taps and reads as "the herd follows".

## 3. Every role and obstacle

**Ropes are retired** (owner 2026-12-14: 「你感觉能增加难度的话，就保留。如果只是增加步数，没增加难度的话，就不要」): measured on levels 1–50 after the holder fix, a rope adds 1–21 taps to free its unit, but with the countdown given time for those taps the casual lose rate does not rise (20 ropes: −0.14 to +0.05, within the noise of 96 plays). A rope is drawn to its holder, so it tells the player what to do instead of making them work it out. No level carries one (`curriculum.retired`, checked by the tests); the rule stays in the code and in the tables below.

| piece | what it is for | when it acts | what it does | the player must see | kept out when | Animal Out |
|---|---|---|---|---|---|---|
| `plain` | the filler | on tap | moves straight; leaves or bumps | its facing | — | farm animals (player's skins) |
| `bomb` | **every bump costs**: the bumps the level needs, plus hardly one to spare; pick which bumps to make | each bump it makes or takes | at `bumps` = 0 it explodes: level lost | the bumps left (1–5) | it is not deep inside (3+ aimed taps), the reference play never bumps it, or nothing could ever bump it | animal carrying dynamite |
| `timer` | **time pressure**: dig this one out first | real seconds from the first tap | at 0 still on the board: level lost | the time left, warning near the end | it is not deep inside; seconds come from the reference play, so a level never gives much spare time | animal carrying a time bomb |
| `sleeper` | **forces an order**: someone has to run into it before it can go | a unit stops against it | wakes; then plain | asleep / awake | nobody runs straight into it, or it stands in nobody's way, or only waking by itself would free it (owner: a lone sleeper "only wastes time") | sleeping cow |
| `tied` (rope), **retired** | **forces an order by name**: this one can't go until that one has gone | the holder leaves | the rope comes off; then plain | the rope, from it to its holder | its holder can leave with the first tap, or goes anyway while the tied one is dug out (the rope would come off before it mattered; owner 2026-12-14: "the rope seems to do nothing") | cow on a rope tied to another |
| sleeper or tied unit carrying a countdown or bomb | **mechanics linked**: the countdown runs while it can't even move yet; a sleeping bomb is woken by a bump that already costs one (owner: "put countdowns on animals that can't move yet: the player will rush to untie them") | as the parts | as the parts | both marks at once | as the parts | sleeping or tied animal with dynamite or a time bomb |
| `turner` | **a second way out** after a bump | after every bump | turns round | which way it faces now | it could leave with the first tap, or it would not leave the other way in any solution | alpaca |
| `clearer` + `hazard` | **a locked lane and its key**: others wait until the clearer has driven through | the clearer passes | the hazard cells it passes are gone | which piece is the clearer; the hazard as bad ground | the clearer could leave with the first tap (one tap and the mud is gone), or nobody ever runs into the mud | ram + mud |
| `block` | **a small piece waiting for room**: to open lane A, first clear the block's own line | after every tap | wall until its line to the edge is free, then leaves along its heading | **its heading at a glance**; that it waits, not stands forever | in nobody's lane, line free from the start, facing a unit head-on, waiting only for units that leave on the first tap, or nobody ever runs into it | duck |
| `patrol` | **a moving wall**: a lane open now may be shut after a few taps, and the other way round | after every tap | steps one cell along its road, back and forth; turns back if its next cell is taken | its road | nobody ever runs into it | tractor |
| `leader` + `follower` | **a snake**: one tap moves the whole line round its corners; a lot of outs at once when it goes | tap the leader | the train follows the leader's trail; leaves together | who leads; that the young can't be tapped | the leader could leave with the first tap (then it is just a long unit) | goose and goslings |
| `cage` | **a goal counter**: the pieces inside wait for a number of outs; a caged countdown means "get that many out, fast" | every out | opens at `durability` outs | the number left | it holds nobody | pen with a counter |

Countdowns, bombs, large units, ducks, mud, sleepers, tied units and train leaders never sit on the rim of the herd (the outer ring of units): there they look outside, even when they take taps to get out. Every piece must do its job: the rule, piece by piece, is README "Every piece matters" (`core/tapout/matters.ts`); the build places pieces by it and the checks test every level.

## 4. Tiers and grades

`tier: hard` levels (20, 30, 40, 50, then every tenth level up to 1500; the mirror copies after 200 keep the tier of the level they copy, which is hard on every tenth level too). Levels 1–100 are made by kind (teach, mild, easy, medium, hard) from key moments, not by grade (README "Levels 1-100: from key moments"); 101–200 by grade 9, never below 8 (README "After level 50"). Hard levels use more of the mechanics already shown, more countdowns (more of them held), 10 s of slack instead of 15 and bombs with not one spare bump. Show "Hard" before the level starts and pay more coins. The `difficulty.grade` (1–10) is for the people making levels: to copy a level's difficulty, pick or build levels of the same grade.

## 5. No two pieces do the same job

Each kept piece has its own job, so the player must be able to tell them apart at a glance.

| looks alike | same job? | the difference to show |
|---|---|---|
| `block` and `hazard` | no | both are temporary 1-cell walls, but a block leaves by itself once its line is clear (a small thing with a heading); a hazard goes only when the clearer passes (flat on the ground) |
| `cage`, `sleeper` and `tied` | no | all can't be tapped for now: the cage waits for a count of any outs (show the number), the sleeper for a bump (show it asleep), the tied one for one named piece to leave (draw the rope) |
| `bomb` and `timer` | no | both can lose the level: bumps vs seconds |
| `large` and `small` | no | same rule; the large one blocks two lanes |
| train and a line of plain units | partly | a straight train plays almost like plain units nose to tail with the chain run-out; a bent train is a snake only trains can be. Draw it as one leader with young that go together |
| version 1 `popup`, `tethered`, `slow` | removed | with no move limit they played like a patrol or a plain unit |
