# 11 Level mass-production methods: split up, pick what you need

This doc splits "making hundreds or thousands of levels quickly and safely" into independent methods. Each states: how, where it saves effort, its cost, whether it can break solvability, and where it lives in the scaffold.

Two sources: the scaffold's own approach (`docs/02` 5.8, 5.9), and statistics from the level data of a live peer game (2026-11). That game puts items in containers; a tap sends an item to a target, three of a kind make a set. Only methods and numbers are recorded here, never its levels, art or copy (CLAUDE.md rule 1: borrow only genre mechanics).

**Before any of these methods**: they make many levels fast; they do not make levels hard. Where the difficulty is, and the owner-played sample per tier, come first (`docs/02` §6.0). Worked cases with their tools: `boards/tapout/README.md`, `boards/shelf/README.md`, `boards/tile/README.md`. A game on a board that is already there takes its set.

**How to use**: a new game states in `docs/01` §2 which methods it uses and with what parameters. Items marked "big change" are explained to the owner first and done after confirmation (CLAUDE.md "Development flow").

## 1. Terms

Gameplays name things differently; this doc uses:

| Term | Meaning | Examples |
|---|---|---|
| Kind | The attribute the rules group by | Colour, suit, pattern |
| Piece | One tappable thing | A ball, a flower, a tile |
| Container | Holds pieces, disappears when empty | Bubble, rope, stack |
| Target | Wants one kind of piece, leaves when full | Box, flower pot, order |
| Holding tray | Tapped pieces no target wants wait here; full tray = loss | |
| Base layout | A level's skeleton: how many containers, how many pieces each, which pieces share a kind | |
| Reskin | Swap kind IDs wholesale; structure, difficulty and reference solution stay ("swap patterns" in `docs/02` 5.9) | |
| Overlay | Mechanics hung on a base layout: ice, chains and keys, question marks, count locks, stones... | |
| Reference solution | A tap sequence guaranteed to win, stored at generation; `level-verify` replays it | |

## 2. How the peer game mass-produces (2026-11 statistics)

| Aspect | Numbers |
|---|---|
| Level count | 1000; after level 1000 it loops from level 5 |
| What a level file holds | Only containers, which pieces each holds and attached mechanics. **No target order, no coordinates** |
| Base layouts | Of the 980 levels 21-1000, 845 (86%) come from 3 base layouts, one per difficulty: normal 33 containers 123 pieces, hard 44 / 162, super hard 50 / 183. Levels differ only by kinds and mechanics, some with a few empty stones added |
| Levels per base layout | The most-used one produced 265 distinct level files with 104 mechanic combinations |
| How pieces are split into containers | Hard and super hard are statistically indistinguishable from a random shuffle; normal is clearly clumpier: 30 same-kind pairs within containers vs ~18 for a random shuffle |
| Difficulty parameters | After level 51 the whole level table has only 4 rows in a four-level cycle: normal (180 s, 1 hard stretch), hard (240 s, 2 stretches, two variants), super hard (300 s, 3 stretches) |
| Targets | Picked on the fly after start. Normally the kind most present on screen; when progress enters a "hard window", kinds nearly gone or absent from the screen. Windows all lie within 28%-80% progress; the fail page shows "progress xx%" |
| Mechanics | 13, unlocked from level 4 to level 601. One table governs unlocks and also drives the debut explainer popup and the result page's "next new mechanic in" bar |
| A/B | A variant level table lists only changed levels (208 within levels 3-250), falling back to the base table; the mechanic unlock table is also split into groups |
| Late game | 148 of levels 701-1000 are identical to the level four before; 38% of levels 601-1000 carry no mechanic |

It is fast for three reasons:

1. No solvability guarantee; on-the-fly targets act as the safety net;
2. Difficulty mostly comes from a tiny parameter table, not the level files;
3. Very few base layouts; quantity from reskins and mechanics.

Point 1 conflicts with hard rule 7 (levels must be solvable) and is not copied; points 2 and 3 are usable, see §4.

## 3. Methods at a glance

| § | Method | In one sentence | Fits | Scaffold status | Can break solvability? |
|---|---|---|---|---|---|
| 4.1 | Base layout + reskin | A few base layouts per tier; each level swaps kinds and arrangement | All gameplays | **Exists** (`docs/02` 5.9) | No |
| 4.2 | Mechanic overlays | The same base layout with different mechanics is a different level | Gameplays with mechanics | New | Not if placed per 4.3 |
| 4.3 | Place mechanics by the reference solution | Mechanics only where the reference solution still works | Gameplays with reference solutions | New (extends "build from the solution" in `docs/02` §4) | No |
| 4.4 | Separate generation and runtime parameters | Two kinds of difficulty knobs: regenerate after change vs only re-measure | All gameplays | Partly (`clock`, tray size) | Not when only loosening |
| 4.5 | Difficulty mid-level | Easy start and finish, hard parts at 30%-80% | All gameplays | New | No |
| 4.6 | Downgrade without changing layout | After repeated losses only loosen runtime parameters, no regeneration | All gameplays | New (current downgrade removes one pattern) | No |
| 4.7 | Clumping | How much same-kind pieces sit together, as a difficulty parameter | All gameplays | New | Guaranteed at generation |
| 4.8 | No coordinates in level files | Code lays pieces out in order | Gameplays where position doesn't affect rules | Depends (sample gameplay tiles carry coordinates) | No |
| 4.9 | One unlock table drives several places | Which mechanic debuts at which level is written once | Gameplays with mechanics | New | N/A |
| 4.10 | Variant table + fallback | A/B difficulty; the variant table lists only changed levels | When running A/B | New | Each variant still verified |
| 4.11 | Targets picked on the fly (big change) | Levels hold no target order; targets picked from the board after start | Gameplays with targets / orders | New (done in another game, with measured numbers) | Needs a different verification |

## 4. How each method works

### 4.1 Base layout + reskin (exists)

See `docs/02` 5.9: a few templates per tier, swap patterns and arrangement, the same template at least `templateGap` levels apart. The peer data adds two points:

- **Fewer base layouts than you think**: it ran hundreds of levels per tier on one base layout, via reskins plus overlays (4.2). The scaffold already has several templates per tier; with overlays the same number of templates yields far more distinct levels.
- **After a reskin, kinds in one level must still be told apart at a glance**: no clashing colours or silhouettes.
- **50 designed levels, the rest are copies: a stopgap** (owner 2026-12-18, Travel Goods Sort and Tile Cove: 500 levels each from 50; since 2026-12-23 the copies are being replaced by levels made from key moments, `docs/02` 6.0.1, through online levels). The first levels teach and are easy, then the curve climbs to the end of the 50 (`docs/02` 6.0 for what "hard" is). Levels past the 50th copy the designed ones **without the easy ones** (both games copy 21-50: no lessons, no easy tier), each copy mirrored and with another set of pictures and the chapter's own background, so the same board is not recognised. A copy keeps its source's tier and reference solution (mirrored); `level-verify` plays every copy. The level select shows them as chapters of 50: a list of chapter cards, then the chapter's page with its picture on top and a scrolling grid of level keys (both games' `pages/levels.ts`).

### 4.2 Mechanic overlays

- A level = base layout x reskin x overlay. An overlay only says "which containers / pieces carry which mechanic with which parameters", stored separately from the base layout.
- **Overlays count as templates**: one base layout with k overlays is k templates, each measured once with `./run.sh level-pick`. Then reskin and rearrange per 5.9, the overlay moving along; difficulty is unchanged, no re-measuring. Fewer base layouts need generating, the template count stays high.
- **What to attach**: only unlocked mechanics (unlock table in 4.9). How many per level follows the pacing in `docs/02` 5.2; the per-level cap goes in `levels.json`.
- **Don't pick overlays per level on the fly**: overlays change difficulty; picking on the fly means measuring every level and losing 5.9's "no re-measuring".

### 4.3 Place mechanics by the reference solution (overlays without breaking solvability)

The mechanic version of "build from the solution" in `docs/02` §4: the reference solution exists first (which piece at which step); mechanics go only where it still works. `level-verify` replaying the reference solution then always passes, no separate solving.

| Mechanic | How it opens | Where it may go |
|---|---|---|
| Count lock | -1 per piece taken anywhere, opens at 0 | A container first used at reference step k, count at most k - 1 |
| Key + lock | Emptying the key's container (or taking the key piece) opens one lock | The key step comes before the locked container's first use in the reference solution |
| Ice | Melts one layer each time a neighbouring container is taken from | Before its first use in the reference solution, neighbours are taken from at least as many times as it has layers. "Neighbour" is stored in the data, not computed from physical position |
| Cover | Revealed after a certain kind is taken | That kind's first take comes before the covered container's first use |
| Linked pieces | Taken two at once | The two are taken consecutively in the reference solution with enough tray space |
| Question piece | First tap reveals, second takes | Doesn't affect solvability, only adds an information cost; anywhere; add the reveal tap to the reference solution |
| Unknown container | Untappable until opened (e.g. reaches the bottom, or revealed when the one above clears) | Like the count lock: its opening condition is met before its first use |
| Stones, count obstacles | Only take space (count obstacles vanish at 0) | Don't affect solvability; but in gameplays where they change layout or covering, re-verify after attaching |

If there is no legal position, use another mechanic or another seed; never force it.

### 4.4 Separate generation and runtime parameters

| Kind | Examples | After a change |
|---|---|---|
| Generation | Scale (kinds, pieces, containers or layers), clumping (4.7), overlays | Re-pick the tier's templates (`./run.sh level-pick`) |
| Runtime | Time limit, tray slots, starting target slots, free booster uses, hard windows for on-the-fly targets (4.11) | No regeneration; re-measure with `./run.sh level-pick --probe`, re-pick if off target |

- The peer's difficulty lives mostly in runtime parameters: one base layout per tier, 4 rows of parameters after level 51.
- In the scaffold, write the two groups separately under `tiers` in `levels.json`; change runtime parameters first when tuning.
- **Runtime parameters changed only towards looser** (one more tray slot, more time) never invalidate the reference solution; no re-verify needed.

### 4.5 Difficulty mid-level

- The peer's hard windows all lie at 28%-80% progress: easy start, no nastiness in the last 20%. Players who lose have usually done most of the level, the fail page says "progress xx%", it feels close, and they revive.
- **Gameplays with fixed orders or built from the solution**: when generating the reference solution, put the "deliberately park in the tray" steps (tray at its fullest) in the 30%-80% stretch; the last 20% only has pieces that go straight to targets.
- **Measure**: the robot records at what progress losses happen. Goal: losses cluster mid-to-late, not at the start.
- Showing progress on the fail page is a UI change; ask the owner first (CLAUDE.md rule 11).

### 4.6 Downgrade without changing layout

- The peer enables a seed-drawn number of hard stretches on the same base layout, so one layout has several difficulties. The scaffold can do loss-streak downgrades the same way: no separate "one pattern fewer" version, only looser runtime parameters, e.g. one more tray slot, more time, one hard window off.
- Benefit: the layout is unchanged, the reference solution still passes, no regeneration or re-verify; the player retries the same level, just a bit looser.
- Status: the sample gameplay downgrades via `generate(..., ease)`, one pattern fewer (`docs/02` §4). Switching is a gameplay-layer change each game chooses.

### 4.7 Clumping

- Clumping: how many same-kind pieces share a container (or adjacent reference steps). More clumping = easier, scattered = harder. The exact measure is defined by each gameplay.
- The peer's normal-tier layout has 70% more same-kind pairs than a random shuffle (30 vs 18); hard and super hard match random.
- Use: a generation parameter in `tiers`, higher for relaxed and normal tiers. If measurements come out too hard, tune this first; it's finer than adding / removing kinds.

### 4.8 No coordinates in level files

- The peer's level files only list container order and contents; code lays them out row by row, then physics settles them. Small files, mirroring and shuffling positions are cheap, and art size changes never break levels.
- Gameplays with covering: covering is either stored as relations (who covers whom) or computed from coordinates; if computed, rearrangement may only use transforms that preserve covering (the sample gameplay's horizontal mirror).
- If positions come from live physics (rolling, squeezing), they must not decide covering or adjacency rules, or the same level plays by different rules each time.

### 4.9 One unlock table drives several places

- Which mechanic debuts at which level is written once: a table in config (CLAUDE.md rule 5, no numbers in code). It drives three things: the debut level's explainer popup, which mechanics overlays may pick, and the result page's "N levels to the next new mechanic" (a UI change if built; ask the owner first).
- The peer stretched 13 mechanics to level 601; the scaffold follows `docs/02` 5.2 and finishes by level 20. Not copied.

### 4.10 Variant table + fallback (level A/B)

- One base level table plus a few variant tables. A variant table lists only changed levels; reading a level checks the variant first and falls back to the base. The peer also split its mechanic unlock table.
- The scaffold has no server: the group is drawn locally at install, stored in the save, and analytics events carry it (`docs/10` 5.1). Every variant passes `level-verify`.
- Off by default; add it when testing. It's a code change; explain the plan first.

### 4.11 Targets picked on the fly (big change; only for gameplays with targets / orders)

**How** (peer): levels hold no target order; each time a target slot frees up, a kind is picked from the current board.

- **Friendly**: after subtracting what on-shelf targets still need, the kind with the most pieces on screen (incl. tray) that isn't already on the shelf.
- **Nasty** (only inside hard windows, also after subtracting what on-shelf targets need), in order: a kind with 2 or fewer pieces left on screen; else a kind with none on screen; else the smallest kind whose count isn't a multiple of 3.
- **Hard windows**: each level has a few progress ranges. At start, a weighted draw decides how many are active this run; the weight fields are literally named "expected 0 / 1 / 2 / 3 ads watched". The seed is the level number, so the same level always draws the same.

**Savings**: any split of pieces is playable as long as each kind is a multiple of 3; no target order, no building from the solution. The same base layout becomes different difficulties by the number of windows.

**Costs**:

- Alone, difficulty comes from luck, not routing: the player can't know what's next and targets change with the board, so planning is impossible, the opposite of "difficulty is in the tap order" (`docs/02` §6). Pair it with a mechanic that makes tap order matter (see "Done once in practice" below).
- "Solvable" needs redefining: targets depend on how you play, so a solution can only be searched under this picking rule.

**If used** (owner confirms first):

- The picking rule is a pure function in `core/`: input board and seed, no `Math.random`, so `level-verify` can replay it.
- At generation, the skilled robot (`docs/02` §6) plays without boosters under this rule; the first winning run is the reference solution (up to 300 tries), stored in the level; if none, move to the next candidate. Difficulty is measured the same way.
- **Gentle use**: only the friendly rule, no nasty windows, as an easing tool (new players, loss-streak downgrade); level data unchanged.

**Done once in practice** (a container-pick, three-of-a-kind game: 150 pieces, 15 kinds, 18 containers on the field, two target slots; "win" below is the skilled robot's no-spend win rate, 24 unpicked arrangements per group, 60 runs each):

| Approach | Result |
|---|---|
| No target order in levels, pieces and containers placed randomly | Every arrangement was winnable; no placing by reference solution or tightening needed |
| Only one target slot can be nasty | Nearly useless: the other slot keeps flowing. **Both slots must be able to be nasty at once**, several orders in a row per stretch |
| One stretch = 3 orders of "2 or fewer left on screen", no other mechanic | 1 stretch 34%, 2 8%, 3 3%, 4 0%: either everyone wins or a wall; skilled vs random taps barely differ (34% vs 44% at 1 stretch) |
| Plus "queue containers" (pieces in a line, only the front tappable) at 60% | 0-4 stretches: 84 / 76 / 55 / 38 / 20%, 8-20 points per stretch, finer steps; skilled 76% vs random 15%, tap order starts to matter |
| Queue containers only, no nasty stretches | Skilled 95% -> 84%, random 95% -> 42%: can't carry difficulty alone, use with stretches |
| One parameter set, no candidate picking | Arrangement win rates spread from 30% to 98%; "one parameter set per tier, ship directly" doesn't hold |

So a level is made like this: per tier set pieces, kinds, nasty stretches, queue container share -> 24 random candidates -> skilled robot plays each 100 times -> take the first within 6 points of the tier target (if none, the closest) -> find the reference solution -> make two easier versions (same arrangement, 1 and 2 stretches fewer, swapped in after loss streaks). 3-4 s per level; 360 levels plus daily challenges in 6-7 minutes in parallel on 4 cores; the old "fixed targets, placing by reference solution, tightening step by step" took hours and restarted from scratch on every rule change. Every level is still replayed by `level-verify` along its reference solution.

## 5. Combined plans

| Plan | Methods | Fits |
|---|---|---|
| A Solvable mass production (default) | 4.1 + 4.2 (overlays as templates) + 4.3 + 4.4 + 4.5 + 4.6 + 4.7 | All gameplays; all hard rules hold |
| B Plus gentle targets | A + 4.11 friendly rule only | Gameplays with targets that need looser early levels or downgrades |
| C Peer style | 4.11 with nasty windows + random fill + a mechanic making tap order matter; candidates picked per level, base layouts optional | Big change, owner decides; solvability and difficulty per 4.11 "If used" and "Done once in practice" |

Plan A capacity: k base layouts x m overlays per tier = k x m templates, each measured once; unlimited levels, `templateFor` schedules by level number.

## 6. Not copied

- **No solvability guarantee**: violates hard rule 7.
- **Mechanics stretched to level 601**: most players never reach level 80 (`docs/02` 5.1).
- **Verbatim late-game repeats, many late levels without mechanics** (38% of the peer's levels 601-1000): scaffold templates schedule endlessly; the same template is at least `templateGap` levels apart and changes at least one of reskin, arrangement or overlay.
- **One base layout per tier**: players recognise it too easily.

## 7. Adoption checklist

- [ ] `docs/01` §2 states which methods, how many base layouts and overlays per tier, and each runtime parameter
- [ ] Overlays use only unlocked mechanics, count per level follows pacing, placement per 4.3
- [ ] After reskins, kinds in a level are told apart at a glance
- [ ] `./run.sh level-verify` passes
- [ ] Runtime parameters changed: re-measure with `./run.sh level-pick --probe`, re-pick the tier if off target
- [ ] Difficulty approach or core rules changed (e.g. 4.11): explain to the owner, act after confirmation
