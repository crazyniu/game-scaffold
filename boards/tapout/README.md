# Tap-Out board (format `littlejoy-board/2`)

One level set and one rule set for every "tap a piece, it moves straight out" game (animals, boats, cars…). A game only chooses the look; rules and levels are the same everywhere (owner 2026-12-13 / 14: "every game of the same type uses one board"; "the board lives in the scaffold and is changed there").

```
README.md          this file: format, rules, difficulty, how levels are made, checks
GAMEPLAY.md        what every piece is for and what the player must see (read before reskinning)
CHANGELOG.md       what changed and why
curriculum.json    the plan the levels are built from: size and grade per level, when each mechanic first shows, numbers
levels/            the levels games read (version 2; 1–200 made, 201–1500 mirror copies of 21–50)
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
| `tools/tapout/copies.ts` | writes the mirror copies after the made levels (`curriculum.copies`) |
| `tests/tapout.test.ts` | the rules, and every level in `levels/` |

```bash
./run.sh board-build 41 50                          # build levels 41–50 (never rebuild a level that is already live)
(cd client && npx tsx tools/tapout/copies.ts)       # rewrite the mirror copies after 50 from levels 21–50 (built levels stay)
./run.sh board-build 201 400 --tries 16 --remake     # build anew only the copies graded below late.remakeBelow
./run.sh board-build 1 200 --failing                # build anew only the levels that fail checkLevel or carry a retired mechanic, keeping their other mechanics (only while they are not live)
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
  "has": ["duck", "large", "timer", "bomb", "rope"],
  "difficulty": {"grade": 7, "score": 43.2, "taps": 59, "bumps": 10, "timers": 3, "links": 2, "spare": 0, "trap": 0.13},
  "solution": [12, 40, 3, …],
  "source": {"set": "littlejoy-board/1", "level": 431, "flip": "x", "cut": [0, 0, 11, 17]},
  "units": [ {"size": "small", "role": "bomb", "x": 3, "y": 4, "w": 1, "h": 2, "facing": "up", "bumps": 2}, {"size": "small", "role": "tied", "x": 6, "y": 8, "w": 2, "h": 1, "facing": "left", "rope": 14, "seconds": 45}, … ],
  "obstacles": [ {"type": "block", "x": 5, "y": 9, "w": 1, "h": 1, "facing": "left"}, … ],
  "overlays": [ {"type": "hazard", "x": 2, "y": 7, "w": 1, "h": 1}, {"type": "cage", "x": 6, "y": 3, "w": 2, "h": 2, "durability": 5} ]
}
```

| field | meaning |
|---|---|
| `cols`, `rows` | board size; `x` is the column (0 = left), `y` the row (0 = top). All levels today: 12 × 18 |
| `tier` | `hard` or `normal`. A game labels a hard level "Hard" and gives more coins for clearing it (suggested: double) |
| `teaches` | the mechanic this level shows for the first time (`tap` on level 1, `bump` on the level that first needs a bump) |
| `has` | the mechanics on the level: `duck` (block), `large`, `timer` (any countdown), `bomb` (any bomb), `rope`, `patrol`, `sleeper`, `mud` (hazard + clearer), `turner`, `train`, `cage` |
| `difficulty` | measured, below. `grade` 1 (easiest) … 10 is what to filter on when copying levels by difficulty |
| `solution` | the reference play: unit indices in tap order (one tap every 2 s). It always wins; countdown seconds and bomb bumps are set from it |
| `source` | where the layout came from: source level, flip (`x` left↔right, `y` top↔bottom, `xy`), the window cut out of it (then centred on the board) |

Units: `size` + `role`, top-left `x`, `y`, footprint `w`, `h` (always written out), `facing` (`up`, `right`, `down`, `left`: the way it moves).

| `size` | footprint (facing up / down; swapped for left / right) | roles |
|---|---|---|
| `small` | 1 × 2 | `plain`, `bomb` (`bumps` 1–5), `timer` (`seconds`), `sleeper`, `tied` (`rope`: index of the unit holding its rope), `turner`, `clearer`, `patrol` (`path`: the two ends of its straight road, as cells). A `sleeper` or `tied` unit may also carry a countdown (`seconds`) or a bomb (`bumps`), never both |
| `large` | 2 × 3 | `plain` |
| `tiny` | 1 × 1 | `leader`, `follower` (`train`: train number; each follower faces the one ahead of it) |

Obstacles: `block` 1 × 1 with a `facing` (a duck / buoy / scooter that leaves by itself). Overlays: `hazard` 1 × 1 (mud), `cage` 1 × 2 or 2 × 2 over units, with `durability`. Units and obstacles never share a cell.

## Looks

The file says only the size. Each game has its own looks per size (small: cows, sheep, pigs… / boats / cars; large: bull, elephant… / big ship / bus; tiny: mother and young / tug and little boats / cart tug and carts). The player picks the skins: one per size by default, up to three. On a level the game mixes the player's picks at random, seeded by the level number, so a level always looks the same. Every small look must carry the role marks (bomb with its count, countdown with its seconds, asleep, rope, turner, clearer); a sleeping or tied unit can show a bomb or countdown mark too, and the rope is drawn from it to the unit holding it.

## Rules (identical in every game)

A level is won when no units are left (patrols don't count). It is lost only when a bomb explodes or a timer reaches 0. There is no move limit.

| piece | rule |
|---|---|
| tap | The tapped unit moves straight along its facing. Nothing in the way: it leaves the board. Something in the way (unit, block, hazard, closed cage cell, patrol): it stops in the cell before it, a **bump** (also when it was already touching it: a bump in place). Taps on a unit that can't be tapped do nothing and are not counted |
| `large` | Exactly like `plain`, only bigger: it needs a free lane 2 cells wide |
| chain run-out | When a unit leaves, a `plain` unit right behind it (same lane, same width, same facing) that can now leave leaves in the same tap, and so on down the line (only `plain`: a bomb, a countdown or anything else stays) |
| `bomb` | Each bump it makes and each bump into it takes one off `bumps`; at 0 it explodes and the level is lost |
| `timer` | `seconds` run from the player's first tap (paused while the game is paused or a popup is open); at 0 with the unit still on the board the level is lost |
| `sleeper` | Can't be tapped. It wakes when a unit stops against it. If nothing the player can tap can change the board any more, every sleeper wakes by itself (a level never locks on a sleeper; levels never rely on this) |
| `tied` (rope) | Can't be tapped while the unit holding its rope (`rope`) is on the board. When that unit leaves, the rope comes off (`untie`) and it moves like `plain` |
| carried countdown or bomb | A `sleeper` or `tied` unit with `seconds` has a countdown that runs while it can't move yet; with `bumps` it is a bomb: the bump that wakes a sleeping bomb costs one, and so does every later bump it makes or takes (owner 2026-12-14: "tie the sleeper to a bomb: bump it carelessly and it explodes") |
| `turner` | Like `plain`; after every bump it turns round (same cells) |
| `clearer` + `hazard` | A hazard is a wall for everything except the clearer, which drives over hazards and removes every one its body passes |
| `block` | A wall while anything (unit, block, hazard, cage) stands in its line, the cells from it to the edge along its `facing`. After every tap, a block whose line is free leaves straight that way; one leaving can free the next. Never tapped, never counted |
| `patrol` | Never tapped, never counted, never loses the level. After every tap it steps one cell along its straight road; at the end of the road it walks back; if its next cell is taken it turns back instead (it never waits, so it can't lock a lane) |
| `leader` + `follower` | Tap the leader: it moves like `plain` and the whole train follows its trail, cell by cell, round corners. When the leader leaves, the whole train leaves the same way (each one counts as an out). When it stops, the train stops. Followers can't be tapped |
| `cage` | Units inside can't be tapped and its cells are walls. When `durability` units have left the board (since the start; followers each count) it opens and is gone |

One tap, in order: the unit moves (a clearer first clears its way; a turner turns after its bump) → bombs count → chain run-out → cages that have reached their count open → ropes whose holder has left come off → blocks with a free line leave (repeat) → patrols step → blocks again → sleepers wake by themselves if nothing else can change → win check. Timers run on real time in the background. `Game.stuck()` says when no tap changes anything: the game then offers a booster or a restart (a careless order of taps can lock a level that was solvable; that is part of the puzzle).

## Every piece matters

A piece that changes nothing is clutter (owner 2026-12-14: "a large animal on the outside that one tap sends off does nothing; obstacles must really be in the way"). `core/tapout/matters.ts` holds the rule; the build places pieces by it and the checks test every file:

- a **large** unit can't leave with the first tap, and at the start it is the first thing in front of at least one other unit (not at the edge facing out, not off to the side where nobody runs into it);
- a **countdown**, **bomb** or **large** unit sits **inside**: it needs at least 3 aimed taps to get out (`aimedTaps`: taps on it and on whatever stands first in its way, then in that one's way, with no bump; a unit that needs a bump, or is tied, asleep or caged, counts as deep). Countdowns and bombs go deeper as the levels go on (`pressure.minDig`: 3 from level 8, 4 from 16, 5 from 26) (owner 2026-12-14: "obstacles, small ones too, must sit inside; on the outside they are out at once");
- countdowns, bombs, large units, **ducks**, **mud**, **sleepers**, **tied units** and **train leaders** also sit off the **rim of the herd** (`onRim`: the frame round all units): a piece on the outer ring looks outside even when it takes taps to get out;
- a **turner**, **clearer** or train **leader** can't leave with the first tap (else nothing to turn, the mud gone with one tap, a train that is just a long unit);
- a **duck**, a **patrol** and the **mud** are, at some point of the reference play, the first thing in front of a unit still on the board (somebody really has to wait for them); a duck also passes `pruneBlocks` (in someone's lane, line not free at the start, not only waiting for units that leave on the first tap);
- a **sleeper** stands in someone's way and the reference play wakes it with a bump;
- a **cage** holds at least one unit;
- a **rope** (retired from the levels, `curriculum.retired`; kept for when one comes back) holds: its holder does not go anyway while the tied unit is dug out (`goneDigging` in `core/tapout/focus.ts`: the focused play digs the tied unit out with its rope cut and countdowns and bombs off; the holder must still be on the board when it leaves). Else the player frees the holder on the way without noticing, and the rope has come off by the time the tied unit could go (owner 2026-12-14: 「这个绳子本身好像是没有什么作用的」). The build picks the holder by this rule (`ropeAnchor`).

## Difficulty

The difficulty is the order, the time and the bumps, and the mechanics tied together (owner 2026-12-14: "the real difficulty is the countdowns and the bump counts … the hard part is what to move first and what after, with the mechanics linked; making the layout busier adds little"). Only the reference play has to win; a player who locks the board by careless taps restarts (owner: "we only make sure the board as built can be cleared").

Measured by `core/tapout/metrics.ts` from the reference play and written into every level:

| measure | what |
|---|---|
| `taps` | taps of the reference play (chain run-outs and trains make it shorter than the unit count) |
| `bumps` | taps in it that are bumps: moves that only make room. The first one is taught on level 12 |
| `timers` | countdowns on the level (on timers, sleepers, tied units) |
| `links` | pieces that depend on another one: tied units, sleepers carrying a countdown or bomb, caged countdowns |
| `spare` | bumps the bombs could still take at the end of the reference play, summed (0 = not one to spare) |
| `trap` | share of 24 plays by a casual player that lose or lock themselves. It aims at the countdown closest to going off 3 taps in 4 (the focused play below), else taps something that can leave, else a bump that moves something and keeps away from bombs; 3 s a tap, the pace countdowns are set for |

`score = 40 × trap + 1.5 × bumps + 4 × timers + 4 × links − min(10, spare) + 0.05 × taps`; `grade` 1–10 starts at score 6, 12, 18, 24, 30, 37, 44, 52, 60 (`GRADE_AT`). Copying by difficulty: pick levels of the wanted `grade` (and `has`), or build new ones with the same curriculum row.

## Making levels

`tools/tapout/build.ts` makes `levels/level_N.json` from `curriculum.json` and `source/`. Random choices are seeded by the level number: random once when built, fixed after.

1. **What the level shows.** Levels 1–5: plain units only, no bump needed, grade 1–2 (owner: "the first five are for learning how it plays, easy to pass"). Each mechanic first shows on its `intro` level (duck 6, large 8, timer 10, bomb 15, patrol 22, sleeper 25, mud 28, turner 32, train 35, cage 38; the rope, once 18, is retired: `curriculum.retired`, GAMEPLAY §3). Countdowns and bombs are on every level from their first show (they are the difficulty); of the other mechanics, every level draws at random from the mechanics already shown (each with probability `pick.normal`; on a first-show level `pick.intro`; on a hard level `pick.hard`), at least two of them, and a mechanic missing for more than `pick.forceAfter` levels is always drawn (longest-missing first): what was learned keeps coming back (owner: "everything shown before should keep appearing, flexibly, at random"). At most `pick.max` of these other mechanics on one level (3; 2 on a first-show level, so the new one stands out; 4 on a hard level): more do not fit one board and cannot be read. How many of each: `counts` (hard levels: `hardCounts`); countdowns, bombs and ropes: `pressure`.
2. **Layout.** Each level has its own 20 source layouts (hand-made 1–1140, mirrors left out; past level ~54 they come round again with another window, flip and mechanics). A try: flip at random, cut a window of about the planned unit count, centre it. Before level 12 the window must clear without a bump.
3. **Mechanics onto the layout, no unit moved** (`adders.ts`), one kind at a time; a kind that breaks the level (no longer clears) is put somewhere else, up to 4 places: source pieces the level should not show are taken out, and so are source pieces that would do nothing ("Every piece matters"); missing ones are added: a duck on an empty cell right in front of some unit (heading not free, facing nothing head-on, not next to another duck; of source ducks side by side only one stays); mud as one patch of `counts.mud` empty cells in a row in one unit's lane (2–3, off the rim of the herd), one of them right in front of someone else, that unit becoming the clearer (only a unit that can't leave with the first tap); a cage over one unit or two side by side (`cageDurability`); three small units that exactly fill 2 × 3 merged into a large one, only where the large one is blocked and stands right in front of somebody; a unit with at least two empty cells along its axis made a patrol, its road crossing a lane; a straight line of 2–3 units, nose to tail, made a train whose leader can't leave with the first tap.
4. **The hard part first** (`roles.ts` `design`, numbers in `curriculum.pressure`, rows by level and tier). Turners and plain sleepers are placed (a sleeper only where a unit runs straight into it and it stands in someone's way). Then the countdowns go on units deep inside (`minDig` aimed taps), far apart; some of them are **held** (`hold`): tied to another unit nearby (3–7 cells: a rope across the board is hard to read) that can't leave at once, asleep where a unit can run into them, or caged, by whichever of rope, sleeper and cage the level shows (sleeper and cage after their first show). A countdown is never so deep that its rescue from the start takes more than half the level (`rescueShare` 0.5 of the units): a countdown freed only at the end is a timer for the whole level, not a "this one first". Sleeping bombs (`sleepBombs`) and plain ropes (`ropes`) next. The **reference play** rescues the countdowns one by one, the quickest rescue first (`focus.ts`: free whatever stands first in the countdown's way, then whatever stands in that one's way; untie it by freeing the rope's holder; wake it by running a unit into it; any out for a cage; push forward with a bump when nothing in the way can leave), then the solver clears the rest. From that play: each countdown gets `seconds = tap at which it is out × pace (3 s: a player who knows the order, thinking a little) + slack`, rounded up to 5, no two the same (`slack` 30 s on the timer's first level, 15 normal, 10 hard); `bombs` go on units that bump in it (those on the way to a countdown first, never one that left by following another out: a bomb doesn't follow), deep inside and apart, with `bumps = bumps it makes and takes + margin` (3 on the bomb's first level, 2 normal, 1 hard: not one spare bump); a sleeping bomb gets the same. The reference play must still win with the real seconds and bumps.
5. **Accept.** Ducks nobody runs into in the reference play are lifted and the level is measured again; then every check below must pass (`checkLevel`); levels 1–5 and every level before the bump lesson need no bump, the bump lesson 1–2; a first-show level before 20 locks at most `introTrapMax` of casual plays, any level at most `trapMax` (0.6, hard 0.9: hard, not hopeless). Of the tries (`--tries`, default 24; levels 1–50 needed 48 to 160) the one closest to the planned grade and size is kept (a hard level short of its grade counts as further off).

### Levels 1-100: from key moments (owner 2026-12-23)

The owner: 「所有游戏，前 100 关都正式生成。」 and then: 「难度不要乱改。总之，前50关就要出现所有的玩法，50关以后就不要有那种太简单的玩法了。」

**A level keeps its number and its tier.** teach = 1-9 and the levels that show a piece first; hard = every tenth from 20 (`curriculum.hard`, the tag Hard and the double coins); normal = the others up to 50; late = the others after 50. All pieces show by level 38. A level is made anew only for a named fault, by one of the same tier; `./run.sh board-craft 1-100 --check` names them (`curriculum.first100.stay`):

| fault | when |
|---|---|
| does not do what its tier says | a hard level, or any level after 50, that a thoughtless way of tapping wins in more than 2 of 10 games |
| a lesson that is too hard | a teach level that a player who slips one tap in ten wins in less than 7 of 10 |
| lost by guessing | a bump that lets somebody out at once and loses for sure, with no bomb in it and no ring of up to 6 waiting pieces that shows why |
| an opening that loses | more than 2 first bumps lose for sure, or a piece that leaves first (there are always pieces free to leave, so nobody has to bump at the start) |
| a repeat | a mirror copy inside the first 100 |

"For sure" = a long search at 2 s a tap finds no way either. A normal level up to 50 that is won without thinking is no fault.

**What can be a choice in this game.** Leaving the board never hurts, so there are two: *now or later* (which countdown is dug out while others and all the free pieces wait) and *whose bump is spent* (a bump that makes room costs a bomb a bump it needs, or locks pieces against each other). Countdowns that do not depend on each other are no trap: the lowest number first is always right.

**The ruler** (`core/tapout/players.ts`, `moments.ts`, `./run.sh board-measure`):

| | what |
|---|---|
| thoughtless | four ways of tapping, a tap a second, with the hearts of the games: any piece; any free piece, else any bump; the same but away from bombs; the one nearest to the lowest countdown. The best of the four counts |
| planner | works out the order of the countdowns and whose bump makes room before the first tap (the clocks wait for it), 3 s a tap |
| slip | the planner with one tap in ten going wrong, planning anew after it |
| key moment | a point on the planner's way where the choice that looks best loses: `sweep` (clear away what is free first), `order` (the lowest countdown first), `bomb` (a bump that lets somebody out but spends a bump the bomb needs), `jam` (a bump that lets somebody out but closes a ring of at most 4 pieces). A bomb that shows 1 and goes off with that very bump tempts nobody and does not count |

**What a new one must be** (`first100.kinds`):

| tier | key moments | of them choices of a bump or an order | thoughtless wins at most | a slipping player wins at least |
|---|---|---|---|---|
| teach | 0-2 | - | - | 90 % |
| normal | 0-3 | - | 60 % | 75 % |
| hard | 3-5 | 2 | 20 % | 50 % |
| late | 2-3 | 1 | 20 % | 60 % |

No opening that loses (at most one first bump on a hard one), no guess. On a hard level at least two key moments also lie on every other sensible way through that is tried (free pieces in another order, another bump that makes room as well): moments that lie on one way only are walked past. The rates only check; the key moments decide.

**How one is made** (`tools/tapout/craft.ts`, `./run.sh board-craft <levels>`). First the level's own board is repaired with small changes, one at a time, kept when they come nearer to the lines: a bomb on a piece that a tempting wrong bump would touch while the plan still needs a bump of its own; a countdown deep inside, its seconds from the plan at 3 s a tap plus 10-30 s; a plain piece turned round. Where eight goes at that do not do it, a new layout as in steps 1-3 above (a source no other level up to 200 uses), then the same small changes. Then every check below.

**Before** (measured 2026-12-23): in 1-50 nine levels had a fault: 20, 30, 40 and 50 (won without thinking in 38-55 % of games), 13 and 48 (guesses), 28 and 35 (lessons a slipping player lost in 35-40 %), 36 (four losing first bumps). In 51-100 it was 42: most were won without thinking, 72 and 76 were mirror copies. The old `trap` measure missed it because its casual player takes 3 s a tap: free pieces cost him the time that a quick thoughtless player has.

### The twin test: every obstacle asks something of the player (owner 2026-12-23)

The owner: 「尤其是障碍物这一块，一定是要有门槛的，不要让手点一下什么的，就类似情况就没有了，这是没有任何意义的。」 An obstacle has a threshold when the player has to do or decide something because of it: free a line first, wait with a piece, keep an order, risk a loss. One that is gone by the time anybody needs the way is decoration. It is measured, not felt (`tools/tapout/twin.ts`, `./run.sh board-twin [from] [to]`): for every kind of piece in a level the same level is played without that kind (its **twin**; the piece in it or under it stays as a plain one).

| measured | the obstacle works when |
|---|---|
| `won`: the four thoughtless ways, the same games on both | the level is won at least 8 points less often than its twin, beyond the noise |
| `moments`: key moments on three ways through | the level has at least one more |
| `blind`: five ways through the twin, followed on the level by somebody who does not look at the obstacle and only comes back to a piece that would not go | at least two of the five fail |
| no way through the twin (turner, train) | the level needs the piece |

One of them is enough. Besides, it says how often the obstacle was gone before anybody was stopped by it, and how often it was all that kept the last way out shut.

`./run.sh board-craft <levels> --obstacles` mends a level on its own board (`tools/tapout/mend.ts`): the kind that does nothing gets another place or count, everything else and how hard the level is stay (thoughtless and slip within 20 points, no guess, no opening that loses, a hard level keeps its key moments); what finds no place is left out. Never a countdown more to make up for a weak obstacle.

- **Cage**: over a piece others wait for and the way through wants early; it opens when a third to a half of all have left (`curriculum.cageOpens`), so its opening is awaited. The old count of 3-8 opened it in the first tenth of the level: none of 16 cages did anything.
- **Turner**: faces the way it cannot go, so that only a bump on purpose turns it to its way out.
- **Mud, patrol, small animal**: where somebody needs the way before the clearer is out or the line is free by itself.
- **Bomb**: as many bumps as the way through needs plus one.
- **A lesson and the level after it** (from 11 on): the new piece asks for one thing done on purpose, and it stays easy: a player who slips one tap in ten wins 9 of 10. Old obstacles that do nothing there go. Levels 1-10 stay as they are.

New levels (`board-craft`) pass the same test before they are written.

**After level 100: harder, by grade** (the plan below was made for 51-200)

**After level 50: harder** (owner 2026-12-14: 「50关以后难度就要高点了」「50关以后不要生成太简单的关卡」). `curriculum.late` from level 51: plan grade 9 (10 on the hard level every tenth, 8 right after it), 64–72 units, more countdowns, holds and bombs (pressure rows from 51), up to 3 other mechanics (5 on a hard level), `trapMax` 0.75 on normal levels; a try below `minGrade` (8) is never taken, and one within about a grade of the plan (`goodEnough`) ends the search early. When no try fits, a fallback round leaves out one mechanic (the one the failed tries blame most, else the first of `dropOrder`; never the countdowns or bombs) and asks for 6 units less, then once more. Levels 101–200 (and 51–100 until 2026-12-23) were built this way on the owner's Mac (owner: 「那你就Mac上面生成51~200」, 10 builders in parallel). `--missing` builds only levels without a file; `--remake` only the mirror copies graded below `remakeBelow`; `--copies` every level of the range that is still a copy (the second pass, with more `--tries`).

**A level without a countdown and without a bomb cannot be lost** (at most a careless bump locks it), so its order hardly matters: a level past 50 always carries one (`docs/02` §6.0.1).

**Levels 201–1500 are mirror copies for now** (owner 2026-12-14: "after 50 don't generate again; copy them by the mirror convention, update later if we want"; players don't reach level 50 yet). `tools/tapout/copies.ts` writes level n as level 21 + (n − 51) mod 30 flipped x, then y, then xy (a level built anew, without `copyOf`, stays) (the flip changes every 30 levels; `curriculum.copies`): flipping changes no rule, so the reference play, `has`, `difficulty` and `tier` carry over, and a copy says what it copies in `copyOf`. The 30 copied levels are a multiple of 10 long, so every tenth level copies a hard one (60 ← 30, 70 ← 40, 80 ← 50, 90 ← 30 …). A copy repeats exactly every 90 levels; making the later levels their own (harder, other layouts) is a later step, the owner's call.

More levels: add rows to `curriculum.levels`, build only the new numbers, and move `curriculum.copies.from` past them. A level that is live is never rebuilt or renumbered: players' progress is stored by number; replacing a copy with a made level is fine while players haven't reached it.

## Checks (`core/tapout/check.ts`, run by the tests)

Format and numbering; footprints match size and facing; roles allowed for the size; bombs 1–5 bumps and countdowns only on bomb / timer / sleeper / tied units, never both on one; a tied unit's rope held by another unit that can leave (not a patrol or follower); patrol roads straight along the facing; nothing off the board or overlapping; the reference play clears it (a solver run is not required: owner 2026-12-14); every piece matters (the section above: countdowns, bombs and larges inside, and with ducks, mud, sleepers, tied units and train leaders off the rim); no ducks side by side, no lone mud cell; no bomb nothing can bump; `has` matches the pieces; the grade matches the score; levels 1–5 plain with no bump; each mechanic first shows on its intro level and never before; hard levels marked.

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
