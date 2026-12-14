# LittleJoy universal board (format `littlejoy-board/1`)

One level set shared by every "tap a piece, it moves straight out" game (animals, boats, cars…). The files describe geometry and roles; the rules of every role are fixed below and are **the same in every game**; a game only chooses the look (a `small` unit is a cow, a boat or a car). Games read these files directly: no conversion step.

**Owner's rule (2026-12-14): every tap-out game uses this one set, now and later** (Animal Out, ShipJam, Car Jam and the next ones). New levels come only from mirroring existing ones left↔right and top↔bottom (`tools/board.py mirror`); a rule changes here, for all games at once, never in one game only.

```
levels/level_0001.json … level_1500.json   the levels (1–1140 hand-designed, 1141–1500 mirrored copies)
tools/board.py                              check / show / mirror / prune (Python 3, standard library only)
CHANGELOG.md                                what changed from the earlier version of this folder
GAMEPLAY.md                                 what every piece is for, when it acts, how small and large pieces play (read before reskinning)
```

## Coordinates

- The board is `cols` × `rows` cells (all levels today: 12 × 18).
- `x` is the column, 0 = left. `y` is the row, **0 = top**, growing downward.
- Every item has `x`, `y` (its top-left cell) and `w`, `h` (cells wide and tall). The footprint is always written out; a game never has to work it out from the size or facing.
- `facing` is the direction a unit moves when tapped: `up` (−y), `down` (+y), `left` (−x), `right` (+x). Only one patrol (level 524 and its mirrors) has a diagonal facing (`up-left` etc.).

## Level file

```json
{
  "format": "littlejoy-board/1",
  "level": 41,
  "cols": 12,
  "rows": 18,
  "mirrorOf": {"level": 781, "flip": "xy"},
  "units": [ … ],
  "obstacles": [ … ],
  "overlays": [ … ]
}
```

- `level` equals the number in the file name.
- `mirrorOf` is present only on mirrored copies: which level it was made from and how it was flipped (`x` = left↔right, `y` = top↔bottom, `xy` = both).
- `units` and `obstacles` share the board: no two of them cover the same cell. `overlays` lie on top and may cover units.

### Units (the things the player taps)

| `size` | footprint (facing up/down; swap for left/right) | `role` values |
|---|---|---|
| `small` | 1 × 2 | `plain`, `timer`, `bomb`, `patrol`, `clearer`, `sleeper`, `tethered`, `slow`, `turner` |
| `large` | 2 × 3 | `plain` |
| `tiny` | 1 × 1 | `leader`, `follower` |

Extra fields, only where they apply:

| field | on | meaning |
|---|---|---|
| `alt: true` | `plain` small | second look of the normal unit (another breed / colour / model). Rules are the same. |
| `seconds` | `timer` | countdown in seconds. Always present. |
| `path` | `patrol` | `[[x, y], …]`: the corner cells the patrol's **front cell** visits, in order; it moves in straight (or, in level 524, diagonal) lines between them. |
| `train` | `leader`, `follower` | train number within the level. Each follower faces the unit directly ahead of it in its train; following the arrows from any follower ends at its leader. |

### Obstacles (block cells, never tapped)

| `type` | footprint | extra |
|---|---|---|
| `block` | 1 × 1 | `facing`: `up`, `right`, `down` or `left`, the way it leaves. A small piece that leaves by itself, straight ahead, once its line is clear (duck, buoy, scooter…; rule below) |
| `popup` | 1 × 1 | `startsDown`: `true` = starts lowered, `false` = starts raised |

### Overlays (on top of the board, may cover units)

| `type` | footprint | extra |
|---|---|---|
| `hazard` | 1 × 1 | a bad cell (mud, whirlpool, oil…) |
| `cage` | 1 × 2 or 2 × 2 (`w`, `h` as placed) | `durability`: units still to release before it opens |

## Rules (identical in every game)

A level is won when no units are left. "Tap" = the player taps one unit. A unit **bumps** when it stops against something instead of leaving.

| role / type | rule |
|---|---|
| `plain` (small or large) | Tap: it moves straight in its facing direction. Nothing in the way: it leaves the board. Otherwise it stops in the cell before the first thing in its way (a bump). |
| `timer` | A `plain` unit with a countdown of `seconds`, running from the start of the level. Still on the board at 0: the level is lost. |
| `bomb` | A `plain` unit that explodes on its 3rd bump: it counts when the bomb stops against something and when something stops against the bomb. Exploding loses the level. |
| `sleeper` | Starts asleep: tapping it does nothing. It wakes when another unit stops against it, or by itself when no tap could wake it any more. Awake, it is `plain`. |
| `tethered` | Can leave: it leaves like `plain`. Would bump: it is pulled back to the cell it started the tap from (the bump still counts). |
| `slow` | Moves at most 3 cells per tap, then stands (not a bump). If the edge is within those 3 cells it leaves. |
| `turner` | Like `plain`, but after a bump it turns around (facing reverses, same cells). |
| `leader` + `follower` | Tap the leader: it moves like `plain`. A follower is never tapped (tapping does nothing) and never follows a trail: it drives out by itself, straight along its own facing, as soon as every cell from it to the board's edge in that direction is free. So when the unit ahead of it leaves, it usually follows at once; if its line is still blocked it stays where it is and goes the moment the line clears (check after every change: taps, boosters, patrol steps, popups). Each follower that leaves counts as one unit leaving. A follower inside a cage waits for the cage. |
| `clearer` | Like `plain`, but it treats `hazard` cells as empty and removes every hazard cell it passes through. |
| `patrol` | Never tapped. After every tap it steps one cell along its path and walks the path back when it reaches either end; if the next cell is taken it turns back instead. Units that run into it stop against it like a wall. It never loses the level. |
| `block` | Never tapped, never counted as a unit leaving (win, cages). It has a heading (`facing`); its line is every cell from it to the board's edge in that direction. While anything stands in its line it is a wall: a unit that runs into it stops in front of it (a bump). After every change (a tap and everything it sets off, a booster, a patrol step, popups), a block whose line is free leaves by itself straight along its facing and is gone, like a follower; one leaving can free the next. Free = no unit, obstacle, raised popup, hazard or cage on the cell. A block on the edge facing out leaves at once. (Until 2026-12-14 the rule was "a wall"; that morning briefly "leaves along any free path"; see CHANGELOG.) |
| `popup` | Raised = wall, lowered = empty. All popups switch after every tap; one that would rise under a unit stays lowered until the cell is free. |
| `hazard` | A wall, until a `clearer` passes through it. |
| `cage` | Units inside it cannot be tapped and its cells block like a wall. Every unit that leaves the board takes 1 off `durability`; at 0 the cage opens and is gone. |

## Version 2 (`littlejoy-board/2`): decided 2026-12-14 evening, rolling out

Decided by the owner (in Animal Out) for every tap-out game. **The level files and the games are still version 1** (the rules above) until `tools/board.py` converts the files and each game takes the new rules; this section is the target. Where it differs from "Rules" above, this section wins once a game ships it.

Pieces
- **Only size matters to the rules.** `small` 1 × 2 and `large` 2 × 3 are the pieces; `tiny` 1 × 1 only in trains. The file never says which animal / boat / car: each game picks the look at random from its own set for that size, and the player picks one of three skins for each look. A `large` piece follows exactly the `plain` rule.
- **Kept roles:** `plain`, `bomb`, `timer`, `sleeper`, `turner`, `clearer`, `patrol`, `leader` + `follower`. **Kept obstacles / overlays:** `block`, `hazard`, `cage`.
- **Removed** (no move limit, so "costs extra taps" costs nothing; a player can't tell them from a plain piece): `tethered` → `plain`, `slow` → `plain`, `popup` → deleted (the cell becomes empty).

Rule changes
- `bomb` gets `bumps` (1–3): the bumps it takes before it explodes (counting as before: it bumps, or something bumps into it). Version 1 is always 3.
- `timer`: the clock starts at the player's first tap and stops while the game is paused or a popup is open. `seconds` is set per level from the solver (below), never a default.
- `patrol`: if its next cell is taken it waits that tap (it does not turn back).
- `follower` **follows the trail**: when the unit ahead of it moves k cells, it moves k cells along the cells that unit went through, round corners; when the leader leaves, the whole train runs out the same way, one after another, each counting as one out. When the leader stops, the train stops. Never tapped. (Replaces "drives out straight along its own facing", which broke bent trains apart: 211 of the 313 trains bend.)
- **Chain run-out** (from Animal Out): when a unit leaves, a `plain` unit directly behind it (same lane, same width, same facing) that can now leave runs out in the same tap, and so on down the line. Same outcome as tapping them one by one, fewer taps.

Levels
- **Every level clears without boosters**, checked with the solver. Boosters are for mistakes (bombs, timers), not for broken levels. A dead end (two units nose to nose, a ring of four) is fixed without moving or turning any unit: one of them becomes a `turner` (it reverses after a bump and leaves the other way), or another role that opens it.
- **Hard levels:** `"tier": "hard"` on every 10th level from level 20 (20, 30, 40, …); all others are normal. A game labels a hard level "Hard" and gives more coins for clearing it (suggested: double). Normal levels: bombs with 3 bumps, timers with room to spare. Hard levels: bombs with 1–2 bumps on pieces that get bumped or that tempt an early tap, timers with little slack, and combos (a sleeper that needs a bump next to a bomb; a timer behind hazards; a timer in a patrol's way).
- Difficulty comes only from roles and their numbers on the same layout: no unit moves or turns. A converter picks which units become bombs / timers and sets `bumps` / `seconds` per tier, and checks every level with the solver; mirrors are rebuilt from their sources.
- `timer` `seconds` = the earliest tap at which that unit can leave (solver) × seconds per tap (measured in a game) + slack (normal: generous; hard: small).
- Also pointless now (`check` / `prune`): a `block` that only waits for units that can leave on the first tap (917 of 5776 in the 2026-12-14 files).

Reskinning stays one table: small looks, large looks, the train (leader + little ones), the block (something with a heading that leaves by itself), hazard + clearer, patrol, cage, bomb, timer, sleeper, turner. Rules and levels never change per game.

## Every piece matters

A piece is in a level only if it can change how the level plays (owner 2026-12-14: "no obstacle without any meaning"). `check` reports, and `prune` fixes, every case where it can't. The lane of a unit is every cell from its front to the board's edge (a turner: both ways); units only ever move inside their own lane, so lanes never change during a level.

| piece | must | `prune` |
|---|---|---|
| `block`, `popup` | lie in some unit's lane | deletes it |
| `block` | not have its line free at the start (it would leave after the first tap) | deletes it |
| `block` | not face a unit (other than a turner or patrol) or another block head-on in its line: neither could ever leave | reported; `prune` gives a block with no `facing` the nearest edge that avoids this |
| `popup` | share its phase (`startsDown`) with every other popup in the same lane (otherwise one of them is always raised and the lane never opens) | sets each linked group to its majority phase (a tie: the first popup's) |
| `hazard` | lie in a `clearer`'s lane **and** in another unit's lane (else nobody is held up by it, or nobody can ever clear it) | deletes it |
| `clearer` | have a hazard in its lane | makes it `plain` |
| `slow` | be more than 3 cells from the edge it faces (else it leaves in one tap like `plain`) | makes it `plain` |
| `tethered`, `turner` | have something that can stand in its lane (a unit, obstacle, overlay, patrol route or another unit's lane) | makes it `plain` |
| `bomb` | be able to bump or be bumped | makes it `plain` |
| `sleeper` | lie in another unit's lane (someone can run into it and wake it) | makes it `plain` |
| `patrol` | have a route that crosses some lane | reported only |

`prune` repeats until nothing changes, works on the source levels and then rebuilds every mirrored level from its source, so mirrors always equal their source flipped (`check` verifies that too). Running it twice changes nothing.

## Solvability

Levels are not required to clear without boosters: players have boosters (owner 2026-12-13). Measured 2026-12-14 with Car Jam's solver (`core/herd/solver.ts`, the same rules as this table, no boosters), levels 1–300 after the prune: 173 of 300 clear (56 of the 113 levels with blocks, 117 of the 187 without). When blocks could leave along any free path (the rule that morning) 65 of the 113 cleared; with blocks as walls (the rule before) none. The rest are mostly units locked in a ring by the board itself (two units nose to nose, a loop of four).

## Reskinning a game

Read `GAMEPLAY.md` first: what each piece is for and what the player must see. Make one table per game that maps `size` + `role` and obstacle / overlay `type` to a model. Never change a rule above for one game only: change it here, for all games. Nothing in `levels/` changes. Example:

| board | Animal Out | ShipJam | Car Jam |
|---|---|---|---|
| small / large | cow / bull | boat / big ship | car / city bus |
| block | duck | marker buoy | scooter |
| hazard / clearer | mud / ram | seaweed / clearer boat | oil spill / street sweeper |
| patrol | tractor | shark | forklift |
| timer / bomb | time bomb / bomb | powder keg / sea mine | alarm clock / dynamite on the roof |
| sleeper / tethered / slow / turner | sleeping cow / cow on a stake / donkey / alpaca | anchored boat / moored boat / slow boat / turning boat | car asleep / car chained to a post / road roller / car with a turn arrow |
| leader + followers | goose and goslings | tug and little boats | cart tug and shopping carts |
| popup | mole hole | seal | rising bollard |
| cage | pen with a counter | buoy boom | boom-gate bay with a counter |

A `block` is drawn as something that could plausibly move off by itself once it has room (an animal, a floating buoy, a parked scooter), not as a fixed post, and its heading must show at a glance (a duck's head, a scooter's front, an arrow on a buoy).

## Tools

```bash
python3 tools/board.py check          # validate every level; prints problems, exit 1 if any
python3 tools/board.py show 81        # text picture of level 81
python3 tools/board.py mirror 381 x   # new level = level 381 flipped left↔right, numbered after the last level
python3 tools/board.py prune          # take out pieces that can't matter ("Every piece matters"), rebuild mirrors
```

`check` verifies: format and level number, numbering 1..N without gaps, every cell inside the board, no overlaps among units and obstacles, footprints match size and facing, timers have seconds, patrol paths stay on the board, every follower's arrows reach its train's leader, cages have durability, `mirrorOf` is well formed and equals its source flipped, no two levels have the identical layout, and every piece matters (section above).

## Adding levels

- **Mirror an existing level** (fast, keeps difficulty): `tools/board.py mirror <source> <x|y|xy>`. It numbers the new level after the last one, writes `mirrorOf`, and refuses a flip that equals an existing level. Prefer sources from 1–1140 and spread over different sources rather than three flips of one level in a row. Each source gives at most three new layouts.
- **No new layouts** (owner 2026-12-14): more levels come only from mirrors. If that ever changes, write the same format, run `check` and `prune`, and measure with a game's solver.
- Never renumber or delete levels that are already live in a game: players' progress is stored by level number.
