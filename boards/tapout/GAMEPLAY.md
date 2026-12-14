# Gameplay guide: what every piece is for

README "Rules" is the law; this file explains it for game makers. For every piece: **what it is for** (why a level has it), **when it acts**, **what it does**, **what the player must see**, and **when it is pointless**. A new tap-out game reads this, picks a look for each row and renames it; it changes no rule. Animal Out (AO) is the worked example: where this file says how AO shows something, that is one look, not a rule. **Version 2 is decided (README "Version 2")**: tethered, slow and popup go; followers follow the trail; bombs get `bumps`; hard levels. The tables below describe version 1, which the files and games still use until they are converted. Written 2026-12-14 at the owner's request ("describe what each obstacle is for, when it triggers, what it does; how small and large pieces run; the other games then just rename").

## 1. The game in one paragraph

A board of pieces, each facing one way. Tap a piece: it moves straight ahead. Nothing in the way → it leaves the board (counts as one out). Something in the way → it stops in the cell before it (a **bump**). Pieces never turn (except the turner) and never move sideways, so each piece only ever moves inside its **lane** (the cells from its nose to the edge); lanes are fixed for the whole level. The puzzle is the **order**: free the pieces that block other lanes first. Win = no units left. The only ways to lose are a timer reaching 0 and a bomb's 3rd bump. There is no move limit. Boosters (AO: remove one piece, turn pieces round…) are the game's, not the board's; levels are not required to clear without them (owner 2026-12-13).

### One tap, step by step (how AO runs it; every game should do the same)

1. The tapped unit moves (leaves, or walks to the bump cell). Special roles act here: a clearer first wipes the hazards on its way, a tethered unit is pulled back, a turner turns round after its bump, a slow unit stops after 3 cells.
2. Bumps are counted (the bomb that bumped and the bomb that was bumped each lose one).
3. **Settle**, repeated until nothing changes: every follower and every block whose line to the edge is now free leaves by itself. One leaving can free the next.
4. Every popup switches; every patrol steps one cell.
5. Settle again (a popup going down or a patrol moving can free a line).
6. Win check. Timers run in real seconds in the background, apart from taps.

## 2. Units: small, large, tiny

| size | footprint | what it is for | how it plays |
|---|---|---|---|
| `small` | 1 × 2 (long side along its facing) | the basic piece; carries every special role | needs a free lane 1 cell wide; blocks one row or column of other lanes |
| `large` | 2 × 3 | a **big plug**: one piece that sits across two lanes of others and needs a lane 2 cells wide to get out, so it is usually freed late and frees a lot (6 cells) when it goes | **same rule as small `plain`**: no extra taps, no slower, no special power. Only its size differs |
| `tiny` | 1 × 1 | only for goose trains (leader + followers) | see leader / follower |

How AO shows them (look only):
- **Small** = cows, sheep, pigs and the other farm animals (skins chosen by the player). Tap: it trots straight ahead cell by cell. If it gets out it runs off the field onto the ring road round the field and back into the barn (the ring road is decoration: the rule is over the moment it crosses the edge; the coin is counted then). If it bumps it stops against the thing, jolts, and gets dizzy stars.
- **Large** = the big bull. Same walk, bigger and heavier; nothing else.
- **Tiny** = the white goose and its goslings.

## 3. Every role and obstacle

"Pointless when" is what `tools/board.py check` / `prune` catches (README "Every piece matters"), plus cases it does not catch yet (marked *not checked*).

### Units (tapped)

| piece | what it is for | when it acts | what it does | the player must see | pointless when | AO look |
|---|---|---|---|---|---|---|
| `plain` (`alt`) | the filler; `alt` is only a second look so the board isn't one colour | on tap | moves straight; leaves or bumps | its facing (head / nose) | never | cow; `alt` = another breed / skin |
| `timer` | **time pressure**: the player must get this one out soon, so it has to be planned first | real seconds; AO starts the clock at the first move and pauses it in menus and popups | reaching 0 with the unit still on the board **loses the level** (AO: an ad revive refills the time) | the time left, counting down, warning near the end | the time is far longer than the level takes (*not checked*: 614 of the 730 timers have 180 s, the default filled in where the old data had none) | cow carrying a time bomb with a ticking gauge |
| `bomb` | **punishes careless taps**: every bump costs, so the player looks before tapping | each time it bumps into something **and** each time something bumps into it | 3rd bump explodes: **loses the level** (AO: an ad revive refills) | 3 marks, one goes out per bump | nothing can ever bump it or be bumped by it (checked) | cow carrying dynamite, 3 lamps on the fuse |
| `sleeper` | a piece that **can't be tapped until another piece runs into it**: forces a specific order | another unit stops against it; or, when no tap could wake it any more, it wakes by itself (so it never locks a level) | awake = `plain` | asleep vs awake (Zzz) | it lies in no other unit's lane (checked) | sleeping cow |
| `tethered` | a piece that **must not be tapped early**: a bump doesn't move it, so tapping it before its lane is clear only wastes a tap (and a bomb bump) | on tap | free lane → leaves; otherwise walks to the bump and is pulled back to where it started (the bump counts) | the tether | nothing can ever stand in its lane (checked) | cow tied to a stake |
| `slow` | **costs extra taps**: a long lane takes several taps | on tap | moves at most 3 cells, then stands (not a bump); leaves if the edge is within 3 | that it is slow | it is 3 cells or less from its edge (checked) | donkey |
| `turner` | a piece that **gets a second way out**: after a bump it faces the other way | on tap; turns after each bump | like `plain`; after a bump it reverses (same cells) | its current facing, and that it turns | nothing can stand in its lane (checked) | alpaca |
| `leader` | heads a train | on tap | moves like `plain` | that it leads the followers | — | white goose |
| `follower` | **free outs for clearing a line**: they go by themselves, so the player's job is to clear their line | never tapped; after every change, a follower whose whole line to the edge is free drives out straight along its own facing | leaves; counts as one out; inside a cage it waits for the cage | that it can't be tapped and will go by itself | — | gosling |
| `clearer` | **the only key to hazards**: other pieces are stuck behind the mud until this one has been through | on tap | treats hazard cells as empty and removes every hazard cell it passes | that it clears hazards | no hazard in its lane (checked → made `plain`) | the ram |
| `patrol` | a **moving wall**: a lane that is blocked now may be open after a few taps, and the other way round | after every tap it steps one cell along its route, back and forth | units stop against it like a wall; it never loses the level, never counts | its route (AO: a dirt track with tyre marks) | its route crosses no lane (reported) | tractor |

### Obstacles and overlays (never tapped, never counted as an out)

| piece | what it is for | when it acts | what it does | the player must see | pointless when | AO look |
|---|---|---|---|---|---|---|
| `block` | a **small piece that waits for room**: it is a wall in some unit's lane until its own line is clear, then it leaves by itself. Adds a dependency: "to free lane A, first clear the duck's line" | after every change (tap and all it sets off, booster, popup, patrol step) | while anything is in its line (unit, obstacle, raised popup, hazard, cage) it is a wall (units bump on it); when its whole line to the edge is free it leaves straight along its `facing` | **its heading at a glance** (head / front / arrow) and that it is waiting, not fixed | no unit's lane crosses it, its line is free at the start, or it faces something head-on (checked). *Not checked:* 917 of the 5776 blocks wait only for units that can leave on the very first tap, so in practice they are gone before anyone reaches them (like a fence that falls at the first knock) | a duck that waddles off when its way is clear (PR #263; the live game still draws a fence that never goes) |
| `popup` | a **gate on a beat**: its cell is open every other tap, so timing matters (tap something else to let it drop) | after every tap all popups switch; one that would rise under a unit stays down until the cell is free | raised = wall; lowered = empty | up vs down, and that it will switch | in no lane, or popups in one lane out of phase (checked) | mole hole, mole up / down |
| `hazard` | a **locked lane that needs a key**: only the clearer opens it | when the clearer passes | a wall until a clearer passes through; then gone | that it is bad ground only the clearer can cross | no clearer can reach it, or only clearers' lanes cross it (checked) | mud |
| `cage` | a **goal counter**: the pieces inside wait until enough others are out | every out takes one off `durability` | units inside can't be tapped and the cage blocks like a wall; at 0 it opens and is gone | the number left | holds no units or can never open (checked) | pen with a counter |

## 4. Where the three games differ from these rules today (to settle)

ShipJam and Car Jam were started from Animal Out's code (same `core/herd/rules.ts`), so they share AO's habits below. Decided 2026-12-14 evening (README "Version 2"): 1 chain run-out goes into the rules for every game; 2 the patrol waits; 3 the timer starts at the first tap.

1. **Chain run-out** (AO, owner 2026-12-09): when a unit leaves, plain small units right behind it in the same lane, same facing, that can now leave also run out in the same tap (AO `rules.ts` `chain`). Outcome is the same as tapping them one by one, but it is **fewer taps**, so popups switch and patrols step fewer times. Not in README. All three games have it.
2. **Patrol that can't step**: README says it turns back; the games' tractor **waits** a tap instead (AO `rules.ts` `drive`). All three.
3. **Timer start**: README says from the start of the level; the games start at the first move and pause in menus. All three.
4. **Block rule rollout** (2026-12-14): Car Jam has the heading rule (branch `crazyniu/reskin-start`, d53fc074); ShipJam still "leaves along any free path" (heading in progress); Animal Out live (r2) still has blocks as **walls that never go** and the old goose train, with the 12-13 levels before the prune; PR #263 (draft) brings the heading rule and the pruned levels.
5. The games' `docs/17` role tables still list the farm look (mole hole, mud, ram, tractor) for ShipJam and Car Jam; their looks are in README "Reskinning a game".

## 5. No two pieces do the same job (version 2, owner asked 2026-12-14)

Checked pair by pair; each kept piece has its own job, so the player must be able to tell them apart at a glance.

| looks alike | same job? | the difference to show |
|---|---|---|
| `block` and `hazard` | no | both are temporary 1-cell walls, but the key differs: a block leaves by itself once its line is clear (draw a small thing with a visible heading); a hazard goes only when the clearer passes (draw it flat on the ground) |
| `cage` and `sleeper` | no | both can't be tapped for now: the cage waits for a count of outs (show the number), the sleeper for a bump (show it asleep) |
| `bomb` and `timer` | no | both can lose the level: bumps vs seconds |
| `large` and `small` | no | same rule; the large one blocks two lanes and needs a 2-wide way out |
| train and a row of plain units | partly | a straight train plays almost like a row of same-facing plain units with the chain run-out (102 of the 313 trains are straight); a bent train is a snake that only trains can be (211). Draw the train so it reads as "one leader with little ones that go together", never as ordinary pieces |
| `patrol` and `popup` | yes | both were walls that change with taps; `popup` removed |
| `tethered` / `slow` and `plain` | yes | no move limit, so they played like plain; removed |
| `follower` and `block` (version 1) | yes | both "leave straight once the line is clear"; version 2 followers follow the trail instead |
