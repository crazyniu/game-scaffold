# Shelf board (format `littlejoy-shelf/2`)

One level set and one rule set for every "tap the items on a shelf, three of a kind fill an order, the rest wait on a tray" game (a triple-match with orders and stacks). A game chooses the look: what the items, the orders and the shelf are. **A game of this kind makes no levels: it takes the set** (owner 2026-12-23: 「有几个游戏的棋盘都是通用的。你应该就做一套就行了。」, "How a game takes the set").

Games: Travel Goods Sort (repo `yarnsort`, a shelf) and Bubble Fish (repo `fishsort`, a heap of bubbles).

```
README.md          this file: format, rules, key steps, how a game takes the set, copies, checks, reskinning
GAMEPLAY.md        what every piece is for, what the player must see, and when a piece is pointless
LEVELS.md          the numbers of the 50 levels of levels/ (printed by ./run.sh shelf-build table)
CHANGELOG.md       what changed and why
bases.json         the bases: 41 levels as they were made (10-50 of Bubble Fish) and two of Travel Goods (111, 113)
fits.json          Travel Goods: which base stands at which number, on which shelf, with which pieces of its own
curriculum.json    rules, labels, the levels dealt from a seed (1-10, 26), the order of the bases after 50
levels/            the levels of Travel Goods, all 500: written from the three files above
```

Code, in the scaffold client (pure logic, usable by any game made from the scaffold):

| file | what |
|---|---|
| `core/shelf/types.ts` | the level file, the plan (`LevelParams`, `ShelfLevelsConfig`), who touches whom (`neighbours`, shelf and heap) |
| `core/shelf/rules.ts` | the rules engine (`GameState`, `tap`, boosters, save and load, events to draw) |
| `core/shelf/level.ts` | a level from its parameters and a seed; the copies after 50 (`copyPlan`, `copyLevel`) |
| `core/shelf/solve.ts` | the older ruler: `squeeze`, `pressure`, `measure` |
| `core/shelf/bot.ts` | a robot player, for the in-game demo and for reference numbers only |
| `tools/shelf/moments.ts`, `steps.ts` | **the ruler of difficulty**: key steps, guesses, what each obstacle does |
| `tools/shelf/place.ts`, `fit.ts` | the converter: a base on a game's own shelf |
| `tools/shelf/build.ts` | `./run.sh shelf-build`: level files, order after 50, checks |
| `tests/shelf.test.ts` | the rules, every base, every level in `levels/` |

```bash
./run.sh shelf-build fit try 11-50 > hits.jsonl   # bases that suit each number, on neat shelves, held against the tier (seconds per level)
./run.sh shelf-build fit match hits.jsonl         # one base per level; writes fits.json and the level files (--avoid=<fits.json of another game>)
./run.sh shelf-build fit measure 20-25            # key steps of any level files (--folder=<levels>)
./run.sh shelf-build arrange [--seed=N]           # which base every level after 50 is
./run.sh shelf-build gen 51 500                   # write those levels
./run.sh shelf-build fit check && ./run.sh shelf-build verify
./run.sh shelf-build table                        # the tables of LEVELS.md
(cd client && npx tsx --test tests/shelf.test.ts) # also part of ./run.sh check
```

## Level file

```json
{"id": 20, "kind": "hard", "cols": 5, "rows": 5,
 "cells": [[3, 7, 1, 0, 4], [5, 2], null, …],
 "orders": [4, 0, 9, …],
 "set": "b", "kinds": 12,
 "cover": [0, 4, 12], "frost": [1, 3], "thaw": [5, 7], "mystery": [6, 8],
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
| `thaw` | per cell of `frost`: finished orders, counted from the start of the level, at which its ice melts. Without it (levels before 2026-12-22) ice opens like paper |
| `pile` | the cells lie as a heap: every other row is moved half a cell, a cell touches up to six others. `1` = the first row is moved right, `-1` = left. Not given = a shelf (four neighbours) |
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
6. **Paper** (a clam, a parcel) opens when an item on a cell touching it is taken. **Ice** shows its item and a number: it melts after that many finished orders, on both faces, never because of a neighbour. With nothing left to tap the ice with the lowest number melts at once.
7. The other obstacles, boosters, continue: GAMEPLAY.md.

## Difficulty

### Key steps: what a wrong step does later (owner 2026-12-23, this rules)

「难度应该不是按照机器人的通过率来算」「难在用户走错一步，他以后都不好走」「难在让用户考虑好往后怎么走」「障碍物一定是要有门槛的，不要让手点一下就没有了」

`./run.sh shelf-build fit measure <levels>` walks 24 good ways through a level (the one that always looks best and eleven others, and as many through its mirror image) and asks an exact solver at every choice how many tray places are needed from there on:

- **tempting**: what looks best at first sight: it uncovers a wanted item or finishes an order now;
- **harm**: after it the level needs more places than after the best choice, and then at least three of the four, or it is lost;
- a **key step**: at least half of what tempts does harm, the harm shows two or more steps later, and the reason was on the screen;
- a **guess**: the screen cannot tell and a wrong pick loses. Never on the way that looks best, on two of the 24 ways at most;
- key steps less than two orders apart are one place in the level; the middle of the 24 ways counts;
- **an obstacle has its threshold** when a player who plans as if it were not there walks into harm: on a third of the ways (a sixth in its lesson), on both sides of the mirror. Otherwise it is left out.

| tier | key steps | |
|---|---:|---|
| lesson | 0–1 | a player who slips once in ten choices still wins 90% |
| easy | 0–1 | |
| medium | 2–3 | |
| upper-middle | 2–4 | |
| hard | 4–5 | |
| super hard | 4–6 | |

What the numbers do not say: in hard levels most key steps are "three of the four safe places are taken, the wrong pick loses two steps later"; one or two per level reach five to ten steps ahead. On ways the search never saw, 10 of 40 levels lay one key step lower and 3.6% of the ways held a guess. The counts are guides. No level is accepted, refused or ranked by a robot's win rate.

### Where it comes from (2026-12-18)

The only way to lose is a full tray, and an item goes to the tray only when no order wants it. So a level is hard exactly when the player **is forced to park items, and most ways of doing it lose**. What makes that happen:

| lever | why |
|---|---|
| **Few fronts** | With 12 kinds and 3 orders, 9 kinds are unwanted. A wide shelf (30–48 cells) nearly always shows something wanted. A 5x5 shelf often shows nothing wanted, and something must be parked to dig |
| **Deep stacks** | Only the front and a glimpse of the second show. At 4–6 deep most of the level is hidden and wanted items lie under unwanted ones |
| **Obstacles that take fronts away** | Paper and ice cut the fronts at the start; a mystery mark hides the second item. On a wide shallow shelf they cost nothing |
| **Many kinds** | Fewer kinds = more of what is in view is wanted. 8–10 kinds early, 12 from the middle on |

What does **not** make a level hard: more obstacles on a wide shelf, more items on a wide shelf, a second face (more fronts: easier), or a low robot win rate.

### The older ruler: tight decisions

It still holds the levels dealt from a seed (6–10 and 26). It knows every hidden item, the player does not; key steps took its place.

`core/shelf/solve.ts` sees every hidden item. It always takes a wanted item at once (that never costs anything) and searches only over what to park.

| number | meaning |
|---|---|
| `parks` | times the planning route has to put an item on the tray |
| **`tight`** | of those decisions, the ones where **at most a third of the choices still lead to a win** (every other choice is tried and searched). This number was the tier |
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

## How a game takes the set

Nothing is made or searched. A game holds a copy of the files here (`curriculum.json` as `config/levels.json`, `levels/` as `config/levels/`, `bases.json`, `fits.json` and `tools/shelf/` in its level tools) and changes them by these steps (minutes of computing):

1. **Same board as Travel Goods**: take `levels/` as it is only when no other game on the board has players yet. Otherwise go on: our players come from one game to the next, so the same level never stands at the same number in two games (`match --avoid=<fits.json>`; Bubble Fish shows every base at its own number, that is refused without asking).
2. **Write `SLOTS`** in `fit.ts`: per number the tier and the pieces that are shown there. Every piece comes in on a lesson, all of them by 50; labelled hard levels at 10, then about every fifth, a milder one after each.
3. **`fit try`** puts the bases that suit a number on neat shelves (rows the same from both sides, obstacles in pairs, linked ice as rectangles the pictures cover, a two-sided shelf turned at most once in five items) and holds each against its tier. 0.1–20 s per base; three processes side by side for the whole set take minutes. **`fit match`** gives every number one base.
   - **Stacks may stand anywhere** as long as nothing opens by a neighbour: orders, stacks and numbered ice do not care where a stack is. Such a base is the same level on every shelf and in every heap.
   - **Paper ties a base to its places**: it is measured again on the new neighbours and refused if its threshold is gone.
   - What fits nowhere stays out, or comes in after 50 (`fits.json` ids above the total: 500 + the base).
   - Pieces only one game has (rocket, Magic Box, two faces, split boards, linked ice) are laid over a base. The Magic Box is part of the measure; the rocket is an extra the player may leave out and is not. The reference route wins without either.
   - A number with no hit gets one more round (`--salt=N --tries=N`), then another tier or no obstacle. No longer search.
4. **`arrange --seed=N`** with a seed of the game's own, `gen`, `fit check`, `verify`.
5. Look at one sheet of levels on the web build, then publish (`docs/15`).

A new base is made only with a new mechanic, or when many players really get past level 100. The maker (a board and its obstacles are planned, then a dealt level is changed until its key steps are those of the plan, about ten seconds per level) lives in Bubble Fish: `docs/made-levels.md`, `./run.sh level-plan`, `level-farm`, `level-moments`. A new base goes into `bases.json` here, then into both games.

## Levels after 50

Levels 51–500 are bases again (`curriculum.copies.order`, `level.ts` `copyPlan` / `copyLevel`): the medium and hard ones, no lesson and nothing easy.

- The first time a base comes back it is mirrored left to right, the next time not, and so on; each time it has the other item set, and after every round of the sets the pictures move on by one (`shift`). 2 sides x 2 sets x up to 12 turns: no new pictures are needed.
- At least 30 levels between two of the same base; hard ones at the labelled numbers, a milder one after each. That takes at least 24 bases that are not hard and 7 that are.
- **The order inside a level is never changed**: that is another level, perhaps one that cannot be won.
- **The labels never move** once a version is out: installed apps pay the reward by the list in their own package.

## What went wrong (do not repeat)

1. **The ruler was a robot's win rate** (first set, 2026-12-18). A "skilled reader" robot won 50–72% of the hard levels; the owner played to level 25 and found no difficulty at all: 「你用机器人跑通关率这个流程首先都是错的。首先你要搞清楚什么是"难"」. The robot lost through its own poor planning.
2. **Nobody had said where the difficulty is.** The shelves were wide and shallow; later levels had more obstacles, not fewer fronts: 「只是加了几个障碍物」.
3. **Obstacles were free**: 「冰冻盒子，其实也没有任何影响啊，我无脑地点它就解开了」. The second set still had this fault nearly everywhere: measured on 2026-12-23, most paper and ice of 11–50 opened by one tap next to it and changed nothing.
4. **The solver saw what the player cannot.** In the second set 47% of the "tight" decisions were guesses: 4–6 deep stacks hide half of the items. The bases are 3 to 5 deep.
5. **The playtest build did not show the samples**: a phone build plays the cached online levels before the package levels. On a playtest branch set `onlineLevels.rules` in `game.json` to a number nothing is published under (99).
6. **Each game made its own set.** Two games with the same rules, twice the work.

## Checks (`shelf-build fit check`, `verify` and the tests)

- Every base is won by its own route on the board it was made on.
- Every level on a base is that base on its shelf; its stored measure belongs to its deal and lies in its tier; every obstacle causes a key step; a lesson forgives a slip.
- Every level from a seed is what its parameters make, its measure sits in its band.
- Every `ref` wins without filling the tray, also with the Magic Box and linked ice turned off, and ice never leaves the player with nothing to tap.
- Every level after 50 is a mirrored base with other items, 30 levels away from the last one, with the label of its number.

## Reskinning a game

- **Item sets**: 12 kinds per set, at least 2 sets. Kinds of one set must be told apart at a glance at shelf size (colour and outline, not detail).
- Orders (suitcases, boxes, customers…), the tray, the shelf, paper, ice, the mystery mark, the rocket, the three boosters: GAMEPLAY.md says what each must show.
- The levels: "How a game takes the set". Change no rule and no base for one game only; change the board here, then copy it.
- The level kind (`hard`, `boss`) of a level number is also read from the plan in the game's package for labels and rewards, so keep the labelled level numbers where they are once a version is out.

## Versions

- `littlejoy-shelf/2` (2026-12-23): ice melts by a number (`thaw`; an app that does not know it must not read these levels: a new `onlineLevels.rules` folder), heaps (`pile`), levels 11–500 from the shared bases. Travel Goods Sort's rules version 5, Bubble Fish's 2.
- `littlejoy-shelf/1` (2026-12-18): rules as in Travel Goods Sort's rules version 4; 50 designed levels picked with the solver, 450 copies of 21–50.
