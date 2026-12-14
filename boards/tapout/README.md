# Tap-Out board (format `littlejoy-board/2`)

One level set and one rule set for every "tap a piece, it moves straight out" game (animals, boats, cars…). A game only chooses the look; rules and levels are the same everywhere (owner 2026-12-13 / 14: "every game of the same type uses one board"; "the board lives in the scaffold and is changed there").

```
README.md          this file: format, rules, difficulty, how levels are made, checks
GAMEPLAY.md        what every piece is for and what the player must see (read before reskinning)
CHANGELOG.md       what changed and why
curriculum.json    the plan the levels are built from: size and grade per level, when each mechanic first shows, numbers
levels/            the levels games read (version 2; 1–50 so far)
source/            the 1500 hand-made layouts (version 1) the levels are made from; its own README
tools/board.py     checker / mirror / prune for source/ (version 1)
```

Code, in the scaffold client (pure logic, usable by any game made from the scaffold):

| file | what |
|---|---|
| `core/tapout/board.ts` | the level file types |
| `core/tapout/rules.ts` | the rules engine (`Game`: `tap`, `elapse`, `stuck`, events to draw) |
| `core/tapout/solver.ts` | finds a way to clear a level without boosters |
| `core/tapout/metrics.ts` | difficulty: measures, score, grade |
| `core/tapout/layout.ts`, `adders.ts`, `roles.ts` | making levels from source layouts |
| `core/tapout/matters.ts` | "every piece matters": what each piece must block |
| `core/tapout/check.ts` | the checks every level must pass |
| `tools/tapout/build.ts` | builds `levels/` from `source/` and `curriculum.json` |
| `tests/tapout.test.ts` | the rules, and every level in `levels/` |

```bash
./run.sh board-build 51 60                          # build levels 51–60 (never rebuild a level that is already live)
(cd client && npx tsx --test tests/tapout.test.ts)  # rules + every level passes the checks (also part of ./run.sh check)
```

## Level file

```json
{
  "format": "littlejoy-board/2",
  "level": 20,
  "cols": 12,
  "rows": 18,
  "tier": "hard",
  "has": ["duck", "large", "timer", "bomb"],
  "difficulty": {"grade": 7, "score": 98.7, "taps": 62, "bumps": 7, "depth": 33, "choice": 2.9, "trap": 1},
  "solution": [12, 40, 3, …],
  "source": {"set": "littlejoy-board/1", "level": 431, "flip": "x", "cut": [0, 0, 11, 17]},
  "units": [ {"size": "small", "role": "bomb", "x": 3, "y": 4, "w": 1, "h": 2, "facing": "up", "bumps": 2}, … ],
  "obstacles": [ {"type": "block", "x": 5, "y": 9, "w": 1, "h": 1, "facing": "left"}, … ],
  "overlays": [ {"type": "hazard", "x": 2, "y": 7, "w": 1, "h": 1}, {"type": "cage", "x": 6, "y": 3, "w": 2, "h": 2, "durability": 5} ]
}
```

| field | meaning |
|---|---|
| `cols`, `rows` | board size; `x` is the column (0 = left), `y` the row (0 = top). All levels today: 12 × 18 |
| `tier` | `hard` or `normal`. A game labels a hard level "Hard" and gives more coins for clearing it (suggested: double) |
| `teaches` | the mechanic this level shows for the first time (`tap` on level 1, `bump` on the level that first needs a bump) |
| `has` | the mechanics on the level: `duck` (block), `large`, `timer`, `bomb`, `patrol`, `sleeper`, `mud` (hazard + clearer), `turner`, `train`, `cage` |
| `difficulty` | measured, below. `grade` 1 (easiest) … 10 is what to filter on when copying levels by difficulty |
| `solution` | a way to clear it: unit indices in tap order |
| `source` | where the layout came from: source level, flip (`x` left↔right, `y` top↔bottom, `xy`), the window cut out of it (then centred on the board) |

Units: `size` + `role`, top-left `x`, `y`, footprint `w`, `h` (always written out), `facing` (`up`, `right`, `down`, `left`: the way it moves).

| `size` | footprint (facing up / down; swapped for left / right) | roles |
|---|---|---|
| `small` | 1 × 2 | `plain`, `bomb` (`bumps` 1–3), `timer` (`seconds`), `sleeper`, `turner`, `clearer`, `patrol` (`path`: the two ends of its straight road, as cells) |
| `large` | 2 × 3 | `plain` |
| `tiny` | 1 × 1 | `leader`, `follower` (`train`: train number; each follower faces the one ahead of it) |

Obstacles: `block` 1 × 1 with a `facing` (a duck / buoy / scooter that leaves by itself). Overlays: `hazard` 1 × 1 (mud), `cage` 1 × 2 or 2 × 2 over units, with `durability`. Units and obstacles never share a cell.

## Looks

The file says only the size. Each game has its own looks per size (small: cows, sheep, pigs… / boats / cars; large: bull, elephant… / big ship / bus; tiny: mother and young / tug and little boats / cart tug and carts). The player picks the skins: one per size by default, up to three. On a level the game mixes the player's picks at random, seeded by the level number, so a level always looks the same. Every small look must carry the role marks (bomb, timer, asleep, turner, clearer).

## Rules (identical in every game)

A level is won when no units are left (patrols don't count). It is lost only when a bomb explodes or a timer reaches 0. There is no move limit.

| piece | rule |
|---|---|
| tap | The tapped unit moves straight along its facing. Nothing in the way: it leaves the board. Something in the way (unit, block, hazard, closed cage cell, patrol): it stops in the cell before it, a **bump** (also when it was already touching it: a bump in place). Taps on a unit that can't be tapped do nothing and are not counted |
| `large` | Exactly like `plain`, only bigger: it needs a free lane 2 cells wide |
| chain run-out | When a unit leaves, a `plain` unit right behind it (same lane, same width, same facing) that can now leave leaves in the same tap, and so on down the line |
| `bomb` | Each bump it makes and each bump into it takes one off `bumps`; at 0 it explodes and the level is lost |
| `timer` | `seconds` run from the player's first tap (paused while the game is paused or a popup is open); at 0 with the unit still on the board the level is lost |
| `sleeper` | Can't be tapped. It wakes when a unit stops against it. If nothing the player can tap can change the board any more, every sleeper wakes by itself (a level never locks on a sleeper; levels never rely on this) |
| `turner` | Like `plain`; after every bump it turns round (same cells) |
| `clearer` + `hazard` | A hazard is a wall for everything except the clearer, which drives over hazards and removes every one its body passes |
| `block` | A wall while anything (unit, block, hazard, cage) stands in its line, the cells from it to the edge along its `facing`. After every tap, a block whose line is free leaves straight that way; one leaving can free the next. Never tapped, never counted |
| `patrol` | Never tapped, never counted, never loses the level. After every tap it steps one cell along its straight road; at the end of the road it walks back; if its next cell is taken it turns back instead (it never waits, so it can't lock a lane) |
| `leader` + `follower` | Tap the leader: it moves like `plain` and the whole train follows its trail, cell by cell, round corners. When the leader leaves, the whole train leaves the same way (each one counts as an out). When it stops, the train stops. Followers can't be tapped |
| `cage` | Units inside can't be tapped and its cells are walls. When `durability` units have left the board (since the start; followers each count) it opens and is gone |

One tap, in order: the unit moves (a clearer first clears its way; a turner turns after its bump) → bombs count → chain run-out → cages that have reached their count open → blocks with a free line leave (repeat) → patrols step → blocks again → sleepers wake by themselves if nothing else can change → win check. Timers run on real time in the background. `Game.stuck()` says when no tap changes anything: the game then offers a booster or a restart (a careless order of taps can lock a level that was solvable; that is part of the puzzle).

## Every piece matters

A piece that changes nothing is clutter (owner 2026-12-14: "a large animal on the outside that one tap sends off does nothing; obstacles must really be in the way"). `core/tapout/matters.ts` holds the rule; the build places pieces by it and the checks test every file:

- a **large** unit can't leave with the first tap, and at the start it is the first thing in front of at least one other unit (not at the edge facing out, not off to the side where nobody runs into it);
- a **bomb**, **timer**, **turner**, **clearer** or train **leader** can't leave with the first tap (else it is simply tapped first: no danger, no hurry, nothing to turn, the mud gone with one tap, a train that is just a long unit);
- a **duck**, a **patrol** and the **mud** are, at some point of the reference play, the first thing in front of a unit still on the board (somebody really has to wait for them); a duck also passes `pruneBlocks` (in someone's lane, line not free at the start, not only waiting for units that leave on the first tap);
- a **sleeper** stands in someone's way and the reference play wakes it with a bump;
- a **cage** holds at least one unit.

## Difficulty

Measured by `core/tapout/metrics.ts` and written into every level:

| measure | what |
|---|---|
| `taps` | taps of the solver's solution (chain run-outs and trains make it shorter than the unit count) |
| `bumps` | taps in that solution that are bumps: moves that only make room. The key skill; the first one is taught on level 12 |
| `depth` | rounds of a peel: each round, every unit that can leave leaves; a round where none can needs a bump |
| `choice` | how many units can leave at once, on average, before each tap of the solution (fewer = harder to spot) |
| `trap` | share of 24 casual playthroughs (they tap a unit that can leave 75 % of the time, else any unit, 3.5 s a tap) that lose or lock themselves |

`score = depth + 3 × bumps + 0.05 × taps + 40 × trap + 6 / choice`; `grade` 1–10 starts at score 10, 20, 35, 50, 70, 90, 115, 145, 180 (`GRADE_AT`). The full-size source layouts span grades 5–10 (median 8); cut-down layouts 1–5. Copying by difficulty: pick levels of the wanted `grade` (and `has`), or build new ones with the same curriculum row.

## Making levels

`tools/tapout/build.ts` makes `levels/level_N.json` from `curriculum.json` and `source/`. Random choices are seeded by the level number: random once when built, fixed after.

1. **What the level shows.** Levels 1–5: plain units only, no bump needed, grade 1–2 (owner: "the first five are for learning how it plays, easy to pass"). Each mechanic first shows on its `intro` level (duck 6, large 8, timer 10, bomb 15, patrol 22, sleeper 25, mud 28, turner 32, train 35, cage 38). After that, every level draws at random from the mechanics already shown (each with probability `pick.normal`; on a first-show level `pick.intro`; on a hard level `pick.hard`), at least two of them, and a mechanic missing for more than `pick.forceAfter` levels is always drawn (longest-missing first): what was learned keeps coming back (owner: "everything shown before should keep appearing, flexibly, at random"). At most `pick.max` mechanics on one level (5; 4 on a first-show level, so the new one stands out; 6 on a hard level): more do not fit one board and cannot be read. How many of each: `counts` (hard levels: `hardCounts`).
2. **Layout.** Each level has its own 20 source layouts (hand-made 1–1140, mirrors left out; past level ~54 they come round again with another window, flip and mechanics). A try: flip at random, cut a window of about the planned unit count, centre it. Before level 12 the window must clear without a bump.
3. **Mechanics onto the layout, no unit moved** (`adders.ts`), one kind at a time; a kind that breaks the level (no longer clears) is put somewhere else, up to 4 places: source pieces the level should not show are taken out, and so are source pieces that would do nothing ("Every piece matters"); missing ones are added: a duck on an empty cell right in front of some unit (heading not free, facing nothing head-on, not next to another duck; of source ducks side by side only one stays); mud as one patch of `counts.mud` empty cells in a row in one unit's lane (2–3, hard 3–4), one of them right in front of someone else, that unit becoming the clearer (only a unit that can't leave with the first tap); a cage over one unit or two side by side (`cageDurability`); three small units that exactly fill 2 × 3 merged into a large one, only where the large one is blocked and stands right in front of somebody; a unit with at least two empty cells along its axis made a patrol, its road crossing a lane; a straight line of 2–3 units, nose to tail, made a train whose leader can't leave with the first tap.
4. **Roles** (`roles.ts`), each checked with the solver, never on a unit that can leave with the first tap: bombs on the units casual players bump most (`bombBumps`: 3 normal, 2 hard, 1 on levels 40 and 50); timers on units that can't be out before `from` of the level, `seconds = taps until out × pace + slack` rounded up to 5 (`timer`: gentle on its first level, tight on hard levels); sleepers only where another unit runs straight into them and they stand in someone's way, and the solution must wake them with a bump (owner: "don't put a lone sleeper where nobody runs into it, it only wastes time"); a turner where the solution has it leave the other way.
5. **Accept.** Ducks nobody runs into in the reference play are lifted and the level is measured again; then every check below must pass (`checkLevel`); the level-1–5 and bump-lesson rules hold; a first-show level before 20 locks at most `introTrapMax` of casual plays. Of up to 32 tries the one closest to the planned grade and size is kept (a hard level must reach its grade).

More levels: add rows to `curriculum.levels`, build only the new numbers. A level that is live is never rebuilt or renumbered: players' progress is stored by number.

## Checks (`core/tapout/check.ts`, run by the tests)

Format and numbering; footprints match size and facing; roles allowed for the size; bombs have 1–3 bumps, timers seconds; patrol roads straight along the facing; nothing off the board or overlapping; the reference solution clears it; the solver clears it without boosters; every piece matters (the section above); no ducks side by side, no lone mud cell; no bomb nothing can bump; `has` matches the pieces; the grade matches the score; levels 1–5 plain with no bump; each mechanic first shows on its intro level and never before; hard levels marked.

## Reskinning a game

One table per game; rules and levels never change per game.

| board | Animal Out | ShipJam | Car Jam |
|---|---|---|---|
| small / large | farm animals / bull, elephant… | boats / big ship | cars / city bus |
| leader + followers | goose and goslings | tug and little boats | cart tug and shopping carts |
| block | duck | marker buoy | scooter |
| hazard / clearer | mud / ram | seaweed / clearer boat | oil spill / street sweeper |
| patrol | tractor | shark | forklift |
| bomb / timer | dynamite / time bomb | sea mine / powder keg | dynamite on the roof / alarm clock |
| sleeper / turner | sleeping cow / alpaca | anchored boat / turning boat | car asleep / car with a turn arrow |
| cage | pen with a counter | buoy boom | boom-gate bay with a counter |

A block must read as something that leaves by itself, with its heading visible at a glance; a hazard lies flat on the ground. GAMEPLAY.md says what each piece is for and what the player must see.

## Versions

- **Version 1** (`source/`, its README): the 1500 layouts and the rules Animal Out, ShipJam and Car Jam play today. Kept as the material new levels are made from.
- **Version 2** (`levels/`, this file; decided by the owner 2026-12-14): tethered, slow and popup removed (no move limit, so they played like plain units); bombs have `bumps`; timers set per level, from the first tap; patrols turn back; trains follow the trail; chain run-out for every game; every level clears without boosters; difficulty grade in every file; hard levels. New games start here; moving the existing games over is the owner's call.
