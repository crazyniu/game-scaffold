# Shelf board (format `littlejoy-shelf/1`)

One level set and one rule set for every "tap the items on a shelf, three of a kind fill an order, the rest wait on a tray" game (a triple-match with orders and stacks). A game only chooses the look: what the items, the orders and the shelf are. Rules and levels are the same everywhere.

Made in Travel Goods Sort (repo `yarnsort`, 2026-12-18), after its first level set had no difficulty for the owner. **Read "Difficulty" and "Making levels" before making or changing any level of a game of this kind**; they record what went wrong and the order of work that fixed it.

```
README.md          this file: format, rules, difficulty, how levels are made, checks, copies, reskinning
GAMEPLAY.md        what every piece is for, what the player must see, and when a piece is pointless
LEVELS.md          the numbers of the 50 designed levels (printed by ./run.sh shelf-build table)
CHANGELOG.md       what changed and why
curriculum.json    the plan the levels are built from: rules, tiers, copies, and per level the shelf, tier, seed and measure
levels/            the levels games read: 1–50 designed, 51–500 copies of 21–50
```

Code, in the scaffold client (pure logic, usable by any game made from the scaffold):

| file | what |
|---|---|
| `core/shelf/types.ts` | the level file, the plan (`LevelParams`, `ShelfLevelsConfig`) |
| `core/shelf/rules.ts` | the rules engine (`GameState`, `tap`, boosters, save and load, events to draw) |
| `core/shelf/level.ts` | making a level from its parameters and a seed; the copies |
| `core/shelf/solve.ts` | **the ruler of difficulty**: `squeeze`, `pressure`, `measure` |
| `core/shelf/bot.ts` | a robot player, for the in-game demo and for reference numbers only |
| `tools/shelf/build.ts` | `./run.sh shelf-build`: pick deals, write the level files, check, measure |
| `tests/shelf.test.ts` | the rules, the solver, and every level in `levels/` |

```bash
./run.sh shelf-build pick 21 30      # find the deal of levels 21–30 (those with a `tight` band and no seed yet)
./run.sh shelf-build gen             # write levels/ from curriculum.json
./run.sh shelf-build verify          # files fit the plan, reference routes win, stored measures are in band
./run.sh shelf-build measure 20 20   # the solver's numbers again (up to 90 s for a hard level)
./run.sh shelf-build table           # the table of LEVELS.md
(cd client && npx tsx --test tests/shelf.test.ts)   # also part of ./run.sh check
```

## Level file

```json
{"id": 20, "kind": "hard", "cols": 5, "rows": 5,
 "cells": [[3, 7, 1, 0, 4], [5, 2], null, …],
 "orders": [4, 0, 9, …],
 "set": "b", "kinds": 12,
 "cover": [0, 4, 12], "frost": [1, 3], "mystery": [6, 8],
 "ref": [2, 7, 7, 11, …]}
```

| field | meaning |
|---|---|
| `cols`, `rows` | shelf size. Cells are numbered row by row from the top left |
| `cells` | one entry per cell: its stack of item kinds, **the front one first**; `null` = no cell there (a gap) |
| `orders` | the kind of each order, in the order they arrive. The shelf holds exactly `orders.length x 3` items |
| `set`, `kinds` | which pictures: kind k is picture k of item set `set`; the level uses kinds 0..`kinds`-1 |
| `kind` | `normal`, `hard` or `boss` (super hard): a label and a bigger reward, nothing in the rules |
| `cover`, `frost`, `mystery` | cells under paper, in ice, with a mystery mark (GAMEPLAY.md) |
| `sides` | `2` = a two-sided shelf: the cells of face B follow those of face A, each face has `rows` rows |
| `rocket`, `magic`, `chainIce` | the cell of the optional starting rocket; orders needed to fire the Magic Box; linked ice |
| `cuts` | columns after which each shelf board is cut (a look only) |
| `ref` | a reference solution: the cells to tap, in order. Replaying it wins and never fills the tray |

## Rules (identical in every game)

Numbers: `curriculum.json` `rules`: 3 orders on screen, 3 items per order, 5 tray places (2 more for rewarded videos, never needed by a level).

1. **Tap** the front item of any uncovered cell. Items never block each other.
2. The item goes to the order that wants its kind (the fuller of two, the leftmost among equals), else to the tray.
3. An order with its third item leaves; the next one of the list arrives and at once takes what waits on the tray. That may complete it too, and so on.
4. **Lose**: an item takes the last tray place. **Win**: every order is done; the shelf and the tray are empty then.
5. A cell is a stack. The player sees the front item and a glimpse of the second; deeper items are hidden.
6. Obstacles, boosters, continue: GAMEPLAY.md.

## Difficulty

### What hard means

The only way to lose is a full tray, and an item goes to the tray only when no order wants it. So a level is hard exactly when the player **is forced to park items, and most ways of doing it lose**. What makes that happen:

| lever | why |
|---|---|
| **Few fronts** | With 12 kinds and 3 orders, 9 kinds are unwanted. A wide shelf (30–48 cells) nearly always shows something wanted. A 5x5 shelf often shows nothing wanted, and something must be parked to dig |
| **Deep stacks** | Only the front and a glimpse of the second show. At 4–6 deep most of the level is hidden and wanted items lie under unwanted ones |
| **Obstacles that take fronts away** | Paper and ice cut the fronts at the start; a mystery mark hides the second item. On a wide shallow shelf they cost nothing |
| **Many kinds** | Fewer kinds = more of what is in view is wanted. 8–10 kinds early, 12 from the middle on |

What does **not** make a level hard: more obstacles on a wide shelf, more items on a wide shelf, a second face (more fronts: easier), or a low robot win rate.

### The ruler is the solver, not a robot

`core/shelf/solve.ts` sees every hidden item. It always takes a wanted item at once (that never costs anything) and searches only over what to park.

| number | meaning |
|---|---|
| `parks` | times the planning route has to put an item on the tray |
| **`tight`** | of those decisions, the ones where **at most a third of the choices still lead to a win** (every other choice is tried and searched). **This number is the tier** |
| `forced` | of those, the decisions with a single winning choice |
| `peak` (`squeeze`) | fewest tray places any winning route needs; 4 is the whole tray |

A careless park at a tight decision loses two times in three or more, so k tight decisions leave a careless player about one chance in 3^k.

| tier | `tight` | calibration |
|---|---|---|
| 0 tutorial | 0 | cannot be lost by a careful player (reference route holds at most 1 item) |
| 1 easy | 1–3 | |
| 2 medium | 4–6 | |
| 3 upper-middle | 7–9 | **the owner's anchor**: a 5x5 shelf, 5 deep, 120 items, 12 kinds, 8 tight, 6 forced. Owner after playing it: 「这个第10关的难度可以了」, then 「第10关的难度我认为是中上等」 |
| 4 hard | 10–12 | about one deal in 20 of a deep shelf |
| 5 super hard | 13+ | about one deal in 100; the hardest two levels have 16 |

**A tier means nothing until a person has played a level of it.** The bands above hang on one level the owner played and rated. A new game of this kind may keep them; a new kind of game needs its own anchor.

### What went wrong the first time (do not repeat)

1. **The ruler was a robot's win rate.** Levels were tuned so a "skilled reader" robot won 50–72% of the hard ones and 30–48% of the super hard ones. The owner played to level 25 and found no difficulty at all: 「你用机器人跑通关率这个流程首先都是错的。首先你要搞清楚什么是"难"」. The robot lost through its own poor planning. The solver showed that the "super hard" level 25 never needed the tray (peak 0), and that no level of the 50 needed the whole tray.
2. **Nobody had said where the difficulty is.** The shelves were wide and shallow (30–48 cells, mostly 2 deep, 50–80 items), dealt so that most fronts were wanted at once. Later levels had more obstacles, not fewer fronts: 「只是加了几个障碍物」.
3. **Obstacles were free**: 「冰冻盒子，其实也没有任何影响啊，我无脑地点它就解开了」.
4. **The playtest build did not show the samples.** The phone played the cached online levels, not the sample levels in the package, and the owner judged the old levels a second time.
5. **All levels were made before one was played.** Twice.

### Tight is not the same as "can be worked out" (2026-12-23)

The solver knows every hidden item, the player does not. `./run.sh level-sight shelf <levels>` asks at every tight decision whether the best plan made from what is on show (fronts, glimpses, orders, tray) wins. On eleven upper-middle to super hard levels between 20 and 50, 29% of the tight decisions are **key moments** (the first glance loses, the look at the whole shelf wins) and 47% are **guesses** (even the best look mostly loses; level 50: 13 of 16). For levels past 50 pick deals by key moments (easy 1, medium 2-3, hard 4-6) with at most one guess, on stacks about 4 deep: `./run.sh level-sight shelf 35 --deals=200 --params='{"depth":4,"kinds":12}'`. The method: `docs/02` §6.0.1. The owner's anchor (tiers by `tight`) stands until the owner has played samples made this way.

## Making levels

The order matters. Steps 1–3 come before any level set is made.

1. **Say where the difficulty is** for this game, in a sentence the owner agrees with. For this board: forced parks with few winning choices (above).
2. **Pick the shelves by it**: few cells, deep stacks. A level's size is its depth, not its width.
3. **One sample per tier, played by the owner.** Three to five levels, not fifty.
   - The playtest build must show them: a phone build plays the cached online levels before the package levels. On the playtest branch set `onlineLevels.rules` in `game.json` to a number nothing is published under (99), so the build plays the package levels only.
   - Tell the owner which level is which tier, and check on the device that those are the levels that show.
   - Keep the level the owner accepts as the anchor: write its numbers next to the tier, with the owner's words.
4. **Plan the curve** in `curriculum.json` `fixed`: per level the shelf (`cols`, `rows`, `map`, `depth`), `kinds`, the `tier` and a `tight` band inside the tier.
   - Tutorial first (5 levels), then the tray matters on every level.
   - Each stretch of ten is harder than the one before. A labelled level every five stands above its neighbours; the level after it steps down, never back to easy.
   - A new mechanic arrives on a level at the low end of the current stretch. After the tutorial a lesson is a real level.
   - A level's coins must not buy a booster: at most 45 orders (135 items) with the scaffold's default prices.
5. **Pick the deals with the solver**: `./run.sh shelf-build pick`. One shelf gives deals from 0 to 16 tight decisions, so a deal is never taken as it comes. The tool tries seed after seed, measures each deal, and writes the first one in the band as `seed` and `got`.
   - Easy and medium bands take seconds. A hard deal takes 60–90 s to measure and 20–50 deals to find; super hard takes 100 or more. Run several ranges at once (`--skip=300 --seeds=300`); the tool locks `curriculum.json` when it writes.
   - If 150 deals of a shelf give nothing in the band, the shelf is wrong for the tier: fewer cells, deeper, more hidden cells, or a single face. Do not widen the band.
6. `./run.sh shelf-build gen`, `verify`, `table` (paste into LEVELS.md), `./run.sh check`.
7. **Look and play on the web build**: every new shelf shape drawn, one hard level played through with its `ref`.
8. Publish (online levels, `docs/15`), then a build for the owner. Say which level numbers show what.

`map` characters: `o` open, `x` paper, `f` ice, `?` mystery stack, `.` gap. `depth`: one number, one per row, or per row one per board. `dig` `{rate, peak}`: how much of the tray the reference route uses; `{0.97, 4}` for every level after the tutorial, the difficulty comes from the pick.

## Checks (run by `shelf-build verify` and the tests)

- Every level file is what its parameters and seed make; its `ref` wins without filling the tray, also with the Magic Box and linked ice turned off.
- Every level after the tutorial has a stored measure that belongs to its deal (`got.sum`) and sits in its `tight` band, inside its tier.
- Labelled levels stand above both neighbours; each stretch of ten is harder than the one before; the last designed level is the hardest.
- Tutorial levels cannot be lost by a careful player; a lesson is easier than the next labelled level.
- Two levels are measured again in the tests, so the stored numbers are what the solver gives.

## Copies

A stopgap until made levels replace them through online levels (`docs/02` §6.0.1).

Only 50 levels are designed. Levels 51–500 are the boards of 21–50 again (`curriculum.copies`, `level.ts` `copyPlan` / `copyLevel`): **the easy levels are never copied**, so nothing after level 50 is easier than "medium, low end", and every stretch of 30 climbs to a super hard level.

A copy plays exactly like its source (stacks, orders and route are moved, not dealt again). What changes is what the player sees:

- **the pictures**: each pass uses the next item set of `copies.sets`, and after every round of the sets the pictures move on by one (`shift`). The same pictures come back on a board only after sets x kinds passes;
- **the mirror**: left-right, upside down, both, none, in turn.

A game with more item sets (one per chapter) lists them in `copies.sets`; repeats are then even harder to notice.

## Reskinning a game

- **Item sets**: 12 kinds per set, at least 2 sets. Kinds of one set must be told apart at a glance at shelf size (colour and outline, not detail).
- Orders (suitcases, boxes, customers…), the tray, the shelf, paper, ice, the mystery mark, the rocket, the three boosters: GAMEPLAY.md says what each must show.
- Copy `levels/` and `curriculum.json` into the game (`config/levels/`, `config/levels.json`) or publish them as its online levels. Change no rule and no level for one game only; change the board here.
- The level kind (`hard`, `boss`) of a level number is also read from the plan in the game's package for labels and rewards, so keep the labelled level numbers where they are once a version is out.

## Versions

- `littlejoy-shelf/1` (2026-12-18): rules as in Travel Goods Sort's rules version 4; 50 designed levels picked with the solver, 450 copies of 21–50.
