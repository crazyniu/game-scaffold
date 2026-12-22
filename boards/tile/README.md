# Tile board (format `littlejoy-tile/1`)

One level set and one rule set for every "tap the uncovered tiles of a layered pile, they wait on a tray, three equal ones clear" game (a triple-tile game). A game only chooses the look: what the tiles, their pictures, the tray and the obstacles are. Rules and levels are the same everywhere.

Made in Tile Cove (repo `tilecove`, 2026-12-18), the day after the shelf board, when its fifty levels turned out to have the same fault: tuned to a robot's win rate, no narrow way anywhere. **Read "Difficulty" and "Making levels" before making or changing any level of a game of this kind.**

```
README.md          this file: format, rules, difficulty, how levels are made, checks, copies, reskinning
GAMEPLAY.md        what every piece is for, what the player must see, the boosters
LEVELS.md          the numbers of the 50 designed levels (printed by ./run.sh tile-build table)
CHANGELOG.md       what changed and why
curriculum.json    tiers, copies, lesson levels, the label and tier of each designed level
plans.json         the 50 boards: layer rows, obstacles, number of pictures, the picked seed and its measure
levels/            the levels games read: 1–50 designed, 51–500 copies of 21–50
```

Code, in the scaffold client (pure logic, usable by any game made from the scaffold):

| file | what |
|---|---|
| `core/tile/level.ts` | the level file, the plan (`Plan`, `TileConfig`), `compile` (the cover graph), the copies |
| `core/tile/rules.ts` | the rules engine (`start`, `act`, `openIds`, boosters, continue, events to draw, `verify`) |
| `core/tile/generate.ts` | making a level from a plan and a seed: the deal, the obstacles, the proof |
| `core/tile/solve.ts` | **the ruler of difficulty**: `routeAt`, `peakOf`, `pressure`, `measure` |
| `core/tile/bot.ts` | a robot player, for an in-game demo and for reference numbers only |
| `tools/tile/build.ts` | `./run.sh tile-build`: pick deals, write the level files, check, measure |
| `tests/tile.test.ts` | the rules, the solver, and every level in `levels/` |

```bash
./run.sh tile-build pick 21 30       # a deal in band for levels 21–30 that have no measure yet (--redo: again)
./run.sh tile-build pick 12 12 --redo --kinds=12 --seeds=40 --skip=40   # other pictures, other seeds
./run.sh tile-build gen              # write levels/ from plans.json
./run.sh tile-build verify           # reference routes win, stored measures belong to their deals and sit in band
./run.sh tile-build measure 20 20    # the solver's numbers again (--write stores them)
./run.sh tile-build table            # the table of LEVELS.md
(cd client && npx tsx --test tests/tile.test.ts)   # also part of ./run.sh check
```

## Level file

```json
{"id": 17, "seed": 1921783, "layout": "Scallop", "kind": "normal", "set": "reef", "rules": 2,
 "tiles": [{"id": 0, "x": 0, "y": 0, "z": 0, "face": "clown"},
           {"id": 1, "x": 5, "y": 9, "z": 0, "face": "crab", "back": true},
           {"id": 8, "x": 5, "y": 2, "z": 0, "face": "key"},
           {"id": 22, "x": 6, "y": 8, "z": 0, "face": "crab", "lock": 8},
           {"id": 10, "x": 6, "y": 0, "z": 1, "face": "clown", "ice": 1}, …],
 "ref": [45, 49, 43, …]}
```

| field | meaning |
|---|---|
| `tiles[].x`, `y`, `z` | a tile is 2 x 2 half-cells with its top left at `x`, `y`; greater `z` is higher. Two tiles of one layer never overlap |
| `tiles[].face` | the picture: one of the twelve ids of `level.ts` `faces`, or `key`. Every picture occurs in threes |
| `back`, `pile`, `ice`, `lock` | the obstacles: face-down, part of a blind pile, frozen for 1–3 triples, chained to the key with that id (GAMEPLAY.md) |
| `kind` | `normal`, `hard` or `boss`: a label and a bigger reward, nothing in the rules |
| `rules` | rules version (2 since the obstacles); a client reads only levels of its version |
| `ref` | a reference solution: tile ids in tap order. Replaying it wins without a booster, a continue or the extra seat |
| `seed`, `layout`, `set` | where the deal came from, the name of the silhouette, the picture set |

The picture ids are the names of the first game's set (`star`, `shell`, `turtle`, `clown`, `puffer`, `horse`, `crab`, `pearl`, then `coral`, `dolphin`, `jelly`, `octopus`). They are ids: a new game maps each to a picture of its own.

## Rules (identical in every game)

Seven tray seats, three equal tiles clear (`rules.ts` `SEATS`).

1. A tile is **covered** while any live tile of a higher layer overlaps it, even by a corner (`|dx| < 2` and `|dy| < 2` in half-cells). Touching edges do not cover. Nothing falls or slides.
2. **Tap** any uncovered tile that is not frozen or chained: it goes to the tray, next to its equals.
3. Three equal tiles in the tray clear at once. A seventh tile that completes a triple leaves four and play goes on: the match is resolved before the tray is checked.
4. **Lose**: seven tiles in the tray after resolving. **Win**: board and tray empty. Neither time nor moves count.
5. One continue per attempt gives the last three unmatched picks back to the board. One rewarded extra seat (eight) per attempt. Neither is ever needed by a level.
6. Obstacles and boosters: GAMEPLAY.md.

## Difficulty

### What hard means

The only way to lose is a full tray. Every tile taken sits there until its third copy arrives, so a level is hard exactly when the player **must take tiles that have no partner yet, while only a few of the tiles in reach still lead to a win**. That is a narrow way through the board, not a low chance.

### The lever is the number of pictures

Measured on one board (51 tiles, 6 layers, 20 deals each):

| pictures | median tight | highest |
|---:|---:|---:|
| 7 | 1 | – |
| 8 | 2 | 8 |
| 10 | 6 | 13 |
| 12 | 10 | 18 |

Seven seats hold three pairs and a single. With eight pictures a pair to finish is nearly always in reach; with twelve it is not, and singles pile up.

What does **not** make a level hard:

- **More tiles and more layers**: a longer level, not a narrower one.
- **Burying the copies of a picture deep** (dealing along a walk that keeps the tray busy): with few pictures the solver, and a player who looks, finds another order. Tried and removed.
- **A wide flat board**: many tiles in reach at once is many ways out. The 114-tile diamond of level 12 reaches only 4 tight decisions with twelve pictures.
- **A low robot win rate.**

Obstacles change what is in reach (ice and chains take tiles away for a while, face-down tiles and piles hide pictures) but they are not the lever: a level's band is reached by its number of pictures.

### The ruler is the solver, not a robot

`core/tile/solve.ts` sees every picture, uses no booster, no continue and no extra seat. It walks the route of a planning player: a key, or the third copy of a pair in the tray, is taken at once (neither is ever worse than waiting). Every other pick takes a seat and is a *decision*; at each one every other tile in reach is tried and searched (3,000 positions each).

| number | meaning |
|---|---|
| `picks` | decisions on the route: picks that take a seat |
| **`tight`** | decisions where **at most a third of the tiles in reach still win**. **This number is the tier** |
| `forced` | of those, the decisions with a single winning tile |
| `calm` | decisions before the first tight one. A deal is taken only if this is at least 4: a trap on the first taps is not difficulty |
| `peakOf` | fewest tiles the tray must hold at once on the best route |

| tier | `tight` | pictures to start from |
|---|---|---|
| 0 lesson | 0 | 2–3: cannot be lost |
| 1 easy | 1–3 | 6–7 |
| 2 medium | 4–6 | 9 |
| 3 upper-middle | 7–9 | 10 |
| 4 hard | 10–12 | 11 |
| 5 super hard | 13+ | 12 |

**The bands are borrowed.** They are the shelf board's, where the owner played a level of 8 tight decisions and called it upper-middle. No person has played a tile level of each tier yet; when one has, write the level and the owner's words next to its tier and move the bands if a tier feels wrong. A tier means nothing until then.

**What the solver does not see**: it knows the picture of a face-down tile and of a pile; the player does not. Levels with many hidden tiles are harder for people than their number, so an obstacle's first level sits at the low end of its stretch.

### What went wrong the first time (do not repeat)

1. **The ruler was a robot's win rate**, the day after the same mistake on the shelf board. The fifty levels were tuned from 88% down to 24%. Measured with the solver they had 0 to 3 tight decisions, forty of them none: whatever the player picked, the board could still be won. The robot lost because it is greedy.
2. **The generator kept only deals the robot could win.** That threw away exactly the deals that need a plan. A deal is now proved by the solver (`routeAt`).
3. **The lever was whatever was easy to add** (tiles, layers, obstacles) while the game had only eight pictures, which caps a board at about upper-middle however it is dealt.

**Checked against what the player can see (2026-12-23)**: on seven levels between 12 and 36, 75% of the tight decisions are key moments (the first glance loses, planning three picks ahead with the pictures on show wins) and 9% are guesses. So `tight` is a fair ruler here; still take only deals with at most one guess (`./run.sh level-sight tile <levels> [--deals=N]`, method in `docs/02` §6.0.1).

## Making levels

1. **Say where the difficulty is** (above) and, for a new game, have the owner play one level per tier before a set is made (`docs/02` §6.0). A playtest build must show the package levels, not cached online ones (`boards/shelf/README.md` "Making levels" step 3).
2. **Plan the curve** in `plans.json` and `curriculum.json` `fixed` (both hold `id`, `kind`, `layout`, `tier`; the tool checks they agree): lessons first, a rise inside each stretch of ten, labelled levels above both neighbours, the last level the hardest. Give each level the number of pictures of its tier. A level may narrow its band with `tight: [lo, hi]`.
   - `rows`: `[z, x, y, "…"]`, one character per tile position along x (two half-cells each): `.` a tile dealt by the seed, a space no tile, a letter a pinned picture (lessons), `k` a key.
   - `piles` `[x, y, height]`, `ice` `[count, most layers]`, `keys`, `locks` (tiles chained per key), `back` (share of the covered tiles that are face-down).
   - An obstacle's first level (`curriculum.json` `intro`) has no newer obstacle and is at most easy.
3. **Pick the deals with the solver**: `./run.sh tile-build pick`. One board gives deals from 0 to 20 tight decisions, so a deal is never taken as it comes. The tool tries seed after seed, proves and measures each deal, and writes the first one in band as `seed` and `got`.
   - Easy and medium deals take a second each, hard ones 5–40 s. Forty seeds usually hold one in band. Run ranges at once (`--skip=40 --seeds=40`); the tool locks `plans.json` when it writes. Do not edit the tool or the logic while picks run.
   - **No deal in band: change the number of pictures (`--kinds=N`), not the band.** Levels 12, 31 and 49 took twelve pictures to reach their tier. The last level needed 98 deals for one above every other.
4. `./run.sh tile-build gen`, `verify`, `table` (paste into LEVELS.md), `./run.sh check`.
5. **Look and play on the web build**: every new silhouette drawn, one hard level played through with its `ref`.
6. Publish (online levels, `docs/15`), then a build for the owner. Say which level numbers are which tier.

## Checks (run by `tile-build verify` and the tests)

- Every designed level file is what its plan and seed make (the tests deal all fifty again); every `ref`, copies included, wins on the production rules without help.
- Every designed level has a stored measure that belongs to its deal (`got.hash`) and sits in its band, inside its tier.
- Labelled levels stand above both neighbours; each stretch is harder than the one before; the last designed level is the hardest.
- Lessons have at most three pictures; an obstacle's first level is at most easy; more than eight pictures only from medium up.
- Two levels are measured again in the tests, and the solver is checked on three hand-made boards (open, narrow, unwinnable).

## Copies

A stopgap until made levels replace them through online levels (`docs/02` §6.0.1).

Only 50 levels are designed. Levels 51–500 are the boards of 21–50 again (`curriculum.copies`, `level.ts` `copyPlan` / `copyLevel`): **the easy levels are never copied**. A copy keeps ids and blockers, so it wins by its source's route and keeps its label; what changes is what the player sees:

- **the mirror**: left-right, upside down, both, in turn;
- **the pictures**: every picture moves along the list of twelve, one place further each round.

No two copies are alike. A game with several picture sets (one per chapter) makes repeats even harder to notice.

## Reskinning a game

- **Twelve pictures**, told apart at a glance at tile size by colour and outline, plus a key. The first eight carry the opening levels.
- The tile plate and its back, the tray, ice in three states, the chain and its key, the pile badge, the three boosters: GAMEPLAY.md says what each must show.
- Copy `levels/`, `curriculum.json` and `plans.json` into the game (package levels 1–10, the rest as online levels). Change no rule and no level for one game only; change the board here.
- The label (`hard`, `boss`) of a level number is also read from the plan in the game's package, so keep labelled level numbers where they are once a version is out.

## Versions

- `littlejoy-tile/1` (2026-12-18): rules version 2 of Tile Cove (obstacles); 50 designed levels picked with the solver, 450 copies of 21–50.
