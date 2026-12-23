# Changelog

## 2026-12-23: levels 1–100 checked one by one, the faulty ones made anew

The owner: 「所有游戏，前 100 关都正式生成。」, 「难应该难在哪里，而不是机器人通过的概率。难是让他动脑去选择先放哪个方块，后放哪个方块。」, and then 「难度不要乱改。总之，前50关就要出现所有的玩法，50关以后就不要有那种太简单的玩法了。」

- **A level keeps its number and its tier; only a named fault gets it replaced** (README "Levels 1-100: from key moments"): 9 levels of 1–50 (13, 20, 28, 30, 35, 36, 40, 48, 50) and 42 of 51–100 (all but 55, 58, 62, 65, 71, 80, 86, 93).
- Main fault: a hard level, or one after 50, that somebody wins who taps without thinking. Every one of them had a countdown and a bomb, but they stood where the careless order did not touch them.
- New: a ruler (`core/tapout/players.ts`, `moments.ts`, `./run.sh board-measure`), a maker (`tools/tapout/craft.ts`, `./run.sh board-craft`, `--check`) and `./run.sh board-play` (a level by hand from what the screen shows).
- **Every obstacle asks something** (owner: 「障碍物这一块，一定是要有门槛的，不要让手点一下什么的，就类似情况就没有了」): the twin test (`./run.sh board-twin`, README) plays each level against the same level without one kind. On the old 1–100 no cage of 16 did anything, 1 of 21 turners, 4 of 19 mud patches, 4 of 16 trains, 17 of 46 small animals, 12 of 26 patrols, 37 of 86 bombs. No rule had to change: the pieces stood in the wrong place or were gone too early. `./run.sh board-craft <levels> --obstacles` gives them another place or count on the same board, or leaves them out; the number, the tier and how hard the level is stay.
- The lessons keep their places (countdown 10, bomb 15). The mirror copies 201–1500 follow the new 21–50.

## 2026-12-14 (night, last): ropes retired

The owner: 「我现在能看到的是有绳子拴在一起的动物，这个绳子本身好像是没有什么作用的」, then 「你感觉能增加难度的话，就保留。如果只是增加步数，没增加难度的话，就不要」.

- Why the rope did nothing: the tied unit sits deep inside and its holder was any unit 3–7 cells off that can't leave at once; about 60% of holders (72 of 119 in levels 1–200) went anyway while the tied unit was dug out, so the rope was gone before it could hold. A holder rule (`goneDigging`, `ropeAnchor`, a check) fixed that, but measured after the fix a rope still only adds taps, not losses (GAMEPLAY §3).
- `curriculum.retired` lists the rope; `intro` no longer has it (level 18 teaches nothing new). `board-build --failing` rebuilds only the levels that fail a check or carry a retired mechanic, with the other mechanics they had. The 69 levels with ropes in 1–200 were rebuilt without them (1–50 on the dev machine, 51–200 on the Mac; grades stay near the plan, e.g. 20 is 7 as planned instead of 10); 72 found nothing in 160 tries and is a mirror copy of 42 (grade 8) like 76 and 108; 201–1500 copies rewritten. No level has a rope.

## 2026-12-14 (night, later): levels 51–200 built harder

The owner: 「50关以后难度就要高点了」「50关以后不要生成太简单的关卡」「那你就Mac上面生成51~200」.

- `curriculum.late` from level 51: plan grade 9 (hard 10, 8 after a hard one), 64–72 units, more countdowns, holds and bombs, up to 3 other mechanics (hard 5), `trapMax` 0.75; a try below grade 8 is never taken; fallback rounds leave out one mechanic and 6 units when nothing fits. New flags: `--missing`, `--remake` (copies below `remakeBelow`), `--copies` (whatever is still a copy).
- Levels 51–200 built on the owner's Mac (10 builders, three passes): 148 built, grades 8 ×48, 9 ×48, 10 ×52 (hard levels: 10 ×12, 9 ×3); every one has countdowns and bombs. Levels 76 and 108 stay mirror copies (of 46 and 48, grade 8): nothing fitted in 120 tries.
- Levels 201–1500 stay mirror copies of 21–50; `copies.ts` keeps built levels.

## 2026-12-14 (night): levels 51–1500 as mirror copies

The owner: "after 50 don't generate again; copy them by the mirror convention for now, update later if we want; players don't reach level 50 yet."

- Levels 51–1500 are levels 21–50 flipped (x, then y, then xy; the flip changes every 30 levels): `tools/tapout/copies.ts`, `curriculum.copies`, `copyOf` in each copy. The reference play, `has`, `difficulty` and `tier` carry over; every tenth level copies a hard one.
- A trial of generating 51–1500 with more pressure was dropped (too slow on the dev machine, and not wanted now).
- `write()` moved to `tools/tapout/write.ts` (shared by build and copies). Levels 1–50 unchanged.

## 2026-12-14 (evening): sleepers, tied units and train leaders off the rim too

Going back over every agreement with the owner ("obstacles, small ones too, must sit inside"): the rim rule covered countdowns, bombs, larges, ducks and mud but not the other small pieces, and level 25 had a sleeper on the outer ring.

- Sleepers, tied units and train leaders stay off the rim of the herd (`check.ts`; the build places sleepers off it). Turners and clearers may stand there: a turner leaves backwards along a lane that is open by design (on the rim it still needs a bump first); a clearer's way out runs through the mud inside the herd.
- Level 25 rebuilt (sleeper inside; grade 5 as planned). The other 49 levels are unchanged.

## 2026-12-14 (late night, second look): off the rim; countdowns not at the very end

Checking the 50 levels by screenshot: some countdowns, bombs, large units, mud patches and ducks sat on the outer ring of the herd (they took taps to get out but looked outside), and some countdowns were only freed at the end of the reference play (180–215 s: a timer for the whole level, not a "this one first").

- `matters.ts` `onRim`: countdowns, bombs, larges, ducks and mud stay off the frame round all units (build, adders, checks).
- A countdown's rescue from the start takes at most half the level (`pressure.rescueShare` 0.5).
- Levels 1–50 rebuilt.

## 2026-12-14 (late night): the difficulty is the order, the time and the bumps; rope

The owner looked at the first 50 levels and found them without difficulty ("a large animal there does nothing, two taps and it is out"; "most levels are like that"; "the real difficulty is the countdowns and the bump counts … limit them with mechanics: some animals must bump to get out, but the bumps are limited"; "put countdowns in cages and on animals that can't move yet; the player will rush to untie them … link all the mechanics; making the layout busier adds little; the hard part is what to move first and what after"; "we only make sure the board as built can be cleared"; "a sleeper needs a bump: tie it to a bomb, a careless bump and it explodes"). The owner agreed to a new mechanic if it is not a duplicate and helps the difficulty.

- New role `tied` (rope, field `rope` = index of the holder): can't be tapped until the holder has left; not the same as the cage (any outs) or the sleeper (a bump): one named piece must go first.
- Countdowns (`seconds`) and bombs (`bumps`) can sit on a `sleeper` or `tied` unit too (never both); a sleeping bomb's waking bump costs one. Bomb bumps 1–5.
- Chain run-out: only `plain` units follow (was already so; now in README).
- Levels: countdowns on every level from 10, bombs on every level from 15 (`curriculum.pressure`), deep inside (3, 4, 5 aimed taps from levels 8, 16, 26), often held by a rope, sleep or a cage; seconds and bumps set from the reference play (focused rescue of the countdowns, `focus.ts`) with little to spare: seconds = out × 3 s + 15 (hard 10, first show 30); bumps = what the play needs + 2 (hard 1, first show 3). Larges also deep inside (3 aimed taps).
- Only the reference play has to win; the solver check is gone (owner). `difficulty` is now `taps, bumps, timers, links, spare, trap` (README "Difficulty"); `trap` uses a player who aims at the most urgent countdown 3 taps in 4.
- Levels 1–50 rebuilt; plan grades of levels 4–11 lowered to 1–2 (nothing there can make them harder before the first countdown).

## 2026-12-14 (night): version 2, the first 50 levels, in the scaffold

The owner moved the board into the scaffold (`boards/tapout/`, "change it there from now on") and asked for the first 50 levels to be redone: "the first five easy, for learning"; "only big and small pieces, the look is the player's skin, up to three"; "everything shown before keeps appearing, flexibly, at random (random when built, fixed after)"; "a Hard level every ten with more coins"; "bombs get a bump count"; "no lone sleeper nobody runs into"; "a difficulty grade in every level file, so levels can be copied by difficulty".

- Folders: `source/` = the 1500 version-1 layouts (was `levels/`; its own README keeps the version-1 rules the three games play); `levels/` = version-2 levels (1–50); `curriculum.json` = the plan they are built from.
- Rules version 2 in README (and the reference engine `client/assets/scripts/core/tapout/rules.ts`): tethered, slow, popup removed; bomb `bumps` 1–3; timer from the first tap; patrol turns back when blocked (decided against "waits": waiting can lock a lane for good); trains follow the leader's trail; chain run-out; every level clears without boosters.
- Difficulty (`metrics.ts`): taps, bumps, depth, choice, trap → score → grade 1–10 in every file.
- Levels 1–50 built by `tools/tapout/build.ts`: windows cut from the hand-made sources and centred, mechanics put on without moving a unit, roles placed where they matter, everything checked with the solver (README "Making levels", "Checks").
- GAMEPLAY.md rewritten for version 2.
- Every piece matters (owner: "a large animal on the outside that one tap sends off does nothing; obstacles must really be in the way"): `matters.ts`; large units blocked at the start and right in front of somebody; bombs, timers, turners, clearers, train leaders never free at the start; ducks, patrols and mud really stop somebody. The first build had such idle pieces on 36 of 47 levels; all rebuilt.
- At most 5 mechanics on a level (4 on a first-show level, 6 on a hard one): 8–9 did not fit one board.
- Looks: mud is one patch of cells in a row (not cells split by a unit); no two ducks side by side (source ducks too).
- The bump lesson (level 12) is gentle like a first-show level.

## 2026-12-14 (evening): version 2 decided

The owner settled the overall rules in Animal Out ("only big and small animals, the player picks the look; useless pieces go; a 'Hard' level every 10 levels with more coins; bombs get a bump count"). Written into README "Version 2"; files and games are still version 1 until converted. Summary: size is the only thing the rules see; `tethered`, `slow`, `popup` removed; `bomb.bumps` 1–3; timers set per level from the solver and start at the first tap; patrol waits when blocked; followers follow the trail; chain run-out for every game; every level must clear without boosters (dead ends opened with a role, no unit moved); `tier: hard` on levels 20, 30, 40, ….

## 2026-12-14 (evening): GAMEPLAY.md

Asked by the owner (in Animal Out): describe for every piece what it is for, when it acts and what it does, and how small and large pieces play, so other games only rename. New `GAMEPLAY.md`; no rule or level changed. Its section 4 lists where the games' code differs from README "Rules" today (chain run-out, patrol waits instead of turning back, timer starts at the first move, block rule rollout) for the owner to settle.

## 2026-12-14 (afternoon): blocks have a heading

Rule change by the owner (asked in Car Jam: "shouldn't the scooter only leave the way it faces?"; chose "drive straight along its heading"). Every game shows the heading (a duck's head, a scooter's front, an arrow by a buoy).

Rule
- That morning a block left along any free path (fewest cells, then fewest turns), round corners. A player can't tell where such a path goes or why one block leaves and another doesn't.
- Now every block has a `facing` and leaves straight that way as soon as its whole line to the edge is free, like a follower (README "Rules").

Levels
- All 5776 blocks got a `facing` (4411 in source levels, mirrors flipped). No other change: no unit, obstacle or overlay moved, appeared or went.
- First `prune` (it now also faces every block without a `facing`): the nearest edge whose line is not free at the start and that faces nothing head-on (a unit in its line facing back at it, other than a turner or patrol, or a block facing back); ties go up, right, down, left.
- Then Car Jam's solver (no boosters) turned 438 blocks in 196 levels where the level stayed stuck: a block left parked was given another heading when that let more of the level clear, also using the headings an any-path play would have cleared for it. None faces anything head-on (`check`).
- Solvability, levels 1–300 with Car Jam's solver: 56 of the 113 levels with blocks clear (65 when blocks could leave along any path, 37 with the nearest-edge headings alone, 0 as walls); 173 of all 300.

Tools
- `check` also needs `facing` on every block (and on no other obstacle), drops a block whose line is free at the start, and reports a block facing something head-on.

## 2026-12-14: blocks leave by themselves; every piece matters; one set for every game

Decided by the owner after a review of all pieces ("no obstacle without any meaning… sort out how these games should change; we can change the universal board… from now on every game uses this one board, only mirrored left-right and top-bottom").

Rules
- `block` was "a wall". A permanent 1 × 1 wall in a game where units only move straight forward either traps the units that face it for good (they can only leave with boosters: with walls, none of the 113 levels with blocks among levels 1–300 cleared without boosters) or does nothing. Now a block is a small piece that leaves by itself once it has a way out (README "Rules"); ShipJam has played it that way (a buoy) since 2026-12-13. Animal Out draws it as a duck, ShipJam as a buoy, Car Jam as a scooter.
- Before that the owner rejected "a unit knocks the block away": a piece one bump removes means nothing.

Levels (`tools/board.py prune`, new; README "Every piece matters")
- 405 source levels changed and their mirrors rebuilt, 529 in all. **No unit moved, turned, appeared or disappeared**; only obstacles, hazards and roles changed.
- Removed 691 blocks (344 levels) that no unit's lane crosses or that had a way out from the start, 67 popups (24 levels) in no lane, and 2032 hazard cells (170 levels) that no clearer can reach (1225) or that lie only in clearers' lanes (807), which held nobody up.
- 29 popups in 15 levels changed `startsDown` so popups sharing a lane switch together (with mixed phases one of them was always up and the lane never opened; levels 211, 236, 275, 285, 399, 579, 680, 723, 747, 795, 807, 863 and mirrors).
- Made `plain`: 260 clearers with no hazard left in their lane (86 levels), 16 slow units 3 cells or less from their edge (11 levels), 37 tethered units nothing can ever stop (29 levels). Level 61 had only such tethered units, so tethered now first appears in level 62.
- Left alone after checking: every sleeper can be woken, every turner and bomb can bump, every patrol crosses a lane, every cage holds units and can open.
- `check` now also fails on any of the above and on a mirror that no longer equals its source flipped.

Policy
- Every tap-out game (Animal Out, ShipJam, Car Jam and later ones) uses this set; more levels only by mirroring. A game that reads these levels must take the 2026-12-14 files (games publish them online, so this is a level update, not an app update, except where the block rule is new to the game).

## 2026-12-13 (evening): followers drive by themselves

Rule change by the owner (said for Car Jam: "the small ones should follow the big one: the big one blocks their way; if there is a way, they follow by themselves"; written here so every game uses it). Levels unchanged.
- Before: tapping the leader moved the whole train along the leader's trail, cell by cell, round corners; the train left or stopped together.
- Now: the leader moves like `plain`. A follower is never tapped; it drives out straight along its own facing as soon as its line to the edge is clear, otherwise it stays put and goes when the line clears. Animal Out and ShipJam still have the old rule until they are updated; Car Jam has the new one.

## 2026-12-13: littlejoy-board/1

Rewrote all 1500 levels into a clear, self-describing format so games can read them directly. **Layouts are unchanged**: every unit, obstacle and overlay is in the same cell with the same facing as before. Checked with `tools/board.py check`: 1500 levels, 0 problems.

Format
- `width` / `height` → `cols` / `rows`; `pieces` split into `units` (tapped) and `obstacles` (never tapped); `areas` → `overlays`.
- `category` + `mechanics` → `size` (`small` / `large` / `tiny`) + `role` (one word). Leaders and followers were `category: small` although they are 1 × 1; they are now `size: tiny`.
- Every item carries its footprint `w`, `h`; no lookup table needed.
- `direction` 1/2/3/4 → `facing` `down` / `right` / `up` / `left` (y = 0 is the top row). 1 × 1 obstacles and hazards had a direction with no meaning; dropped.
- `effects` / `behaviors` (generic buff and AI-script records) replaced by plain fields: timer `cool-down` → `seconds`; patrol `move-by-path` / `movePath` with `"x,y"` strings → `path: [[x, y], …]`; popup `pop-down-up` `downState` (mixed `true` / `1`) → `startsDown: true|false`; cage `size` + direction → `w`, `h`, `params.durability` → `durability`.
- `variant: 2` → `alt: true`. `clearHazard` → `clearer`. `popUp` → `popup`.
- Leader / follower trains were tagged by a `skin` colour that was missing in 44 levels and shared by two or three trains in 16; replaced by `train` numbers worked out from the units' facings (every follower faces the unit ahead of it and the chain always reaches one leader).
- Mirrored levels 1141–1500 now say which level they come from: `mirrorOf: {level, flip}` (all 360 matched: 120 `x`, 120 `y`, 120 `xy`).
- Files renamed `level_N.json` → `levels/level_000N.json` (sorts in order).
- New `tools/board.py` (check / show / mirror); replaces the long hand-written mirroring instructions.

Data fixes
- 710 timers had no duration: set to the default `seconds: 180`.
- 69 patrol paths contained empty `""` placeholder points: removed.
- Level 524: the one diagonal patrol (direction 7) is now `facing: up-left` with a 2 × 2 box and its path; its mirrors likewise.
- Level 727: dropped `rightPieceType` (one-off, meaning unknown, nothing else used it).
- Levels 1056 and 1426 (a mirror of 1056): removed a stray colour tag on a plain unit.
- Dropped `sourceVersion` (no meaning for games).

Rules (same day, decided by Claude at the owner's request)
- The four undefined specials got fixed behaviours and names: `specialA` → `sleeper`, `specialB` → `tethered`, `specialC` → `slow`, `specialD` → `turner`.
- All rules are now written in README "Rules" and hold for every game: patrol = moving wall that never loses the level, popups switch after every tap, hazard = wall until cleared, cage opens after `durability` units leave, bomb explodes on the 3rd bump, timer counts real seconds.
- Dropped the patrol `speed` field (13 patrols): patrols step one cell per tap.

Still open
- No game has checked the levels against these exact rules with a solver yet. (2026-12-14: measured with Car Jam's solver, README "Solvability".)
- Levels 41 / 209 and 164 / 496 are top↔bottom mirror images of each other (not identical, so `check` accepts them).
