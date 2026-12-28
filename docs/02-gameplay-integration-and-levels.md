# 02 Gameplay integration and levels

The scaffold ships a playable **sample gameplay** (match-3 tile pick) whose job is to exercise the level shell, meta systems and build flow end to end. A new game **replaces only the gameplay part**; the level shell (top bar, holding tray, booster bar, full-screen combo, revive, fail, result, tutorial, hints, demo, robot play) is reused.

## 1. What the gameplay consists of

| File | Layer | What | New game |
|---|---|---|---|
| `client/assets/scripts/core/demo/level.ts` | Pure logic | Level data structure, generation, reference solution | **Replace** |
| `client/assets/scripts/core/demo/rules.ts` | Pure logic | Board `GameState`, tap `tap()`, timer `tick()`, boosters, hint `hint()`, revive `revive()`, returning event lists | **Replace** |
| `client/assets/scripts/game/board.ts` | UI | Board: draws a level, tap callbacks, dims covered pieces, hint ring | **Replace** |
| `client/assets/scripts/game/gameView.ts` | UI | Level shell. Only the spots marked "gameplay" change: `start()` reads the level, board and tray in `layout()`, `doTap()`, `play()` animates by event, robot play in `update()` | A few spots |
| `client/assets/scripts/game/flow.ts` | UI | Level flow. Only spots marked "gameplay" change: booster effects in `hasEffect` / `useSkill`, fail reasons `LOSE_KEY` / `REVIVE_KEY` | A few spots |
| `client/assets/scripts/game/labHooks.ts` | UI | What the difficulty lab's three global tiers change | Change |
| `client/assets/resources/config/levels.json` | Config | Level parameters | **Replace** |
| `client/tests/demo.test.ts` | Test | Gameplay rules and level solvability | **Replace** |
| `client/tools/level/verify.ts` | Tool | `./run.sh level-verify` (run by CI) | **Replace** |
| `client/assets/scripts/core/demo/bot.ts` | Pure logic | Difficulty-measuring robot: screen info only, one-step thinking, occasional slips (§5.8) | **Replace** |
| `client/assets/scripts/core/levelPick.ts` | Pure logic | Candidate picking: generate a dozen candidates, measure, pick closest to target (gameplay-independent) | Reuse |
| `client/tools/level/pick.ts` | Tool | `./run.sh level-pick`, writes `config/level_seeds.json` | Change |
| `client/assets/scripts/services/config.ts` | Service | `loadLevel()`, `kindOf()` | Change |

Put the new gameplay in `core/<gameplay>/`, delete `core/demo/` and fix imports; `tsc` reports every spot that needs changing.

## 2. Interfaces the gameplay must follow

**Pure logic** (`core/`: no `cc` import, no time, storage or `Math.random`; randomness from a seeded `Rng`):

```ts
// Level: same level number generates the same level every time; carries a reference solution (tapping in this order always wins)
generate(cfg, levelNo, ease = 0, traySlotDelta = 0, candidateIndex = 0): Level   // or read from config/levels/level_XXXX.json
kindOf(cfg, levelNo): 'normal' | 'hard' | 'boss'
targetFor(cfg, levelNo): winRateTarget | null       // used for candidate picking (§5.8)

// Difficulty-measuring robot (core/<gameplay>/bot.ts): screen info only, plays one run, won or not
play(level, seed, options): boolean

// Board: mutated in place, returns the events of this step; UI animates only from events, never derives rules itself
class GameState { status; loseReason; revived; clone(); ... }
tap(s, what): GameEvent[]             // returns [] if not tappable
tick(s, dt): GameEvent[]              // timer
hint(s): whatToTap | -1               // shared by the hint booster, idle hints and robot play
revive(s): GameEvent[]                // revive
use<Booster>(s, ...): GameEvent[]
```

Events include at least `win` and `lose` (with reason); others per gameplay (sample: `move` into the tray, `clear` three removed, `shift` tray reorder, `shuffle`).

**UI interface** (what `gameView.ts` exposes to `flow.ts`; keep it when swapping gameplay): `s`, `lv`, `arg`, `combo`, `used`, `moved`, `ended`, `paused`, `items`, `canUndo`, `cleared` (or your counter), `undo()`, `act(fn)`, `resync()`, `showSkillHint()`, `refreshSkills()`, `showIntro()`, `startTutorial()`.

**Combos**: the gameplay calls `this.hitCombo(x)` on a "hit" (sample: a set cleared); full-screen effects, coins and praise all come from the scaffold.

## 3. Steps to swap the gameplay

1. Write the rules in `docs/01` §1-3 (win / lose, events, booster effects, fail reasons); the owner confirms.
2. Write `core/<gameplay>/level.ts`, `rules.ts` and tests (`client/tests/<gameplay>.test.ts`): one or two cases per rule, booster and win/lose boundary; all levels solvable. **A rule that refuses a move returns the reason**, so the page can say it (5.2.1). `./run.sh test` passes.
3. Change `config/levels.json` (parameters), the `LevelsConfig` type in `core/config.ts`, `loadLevel()` in `services/config.ts`.
4. Write `game/board.ts` (board), change the spots marked "gameplay" in `gameView.ts` and `flow.ts`. If boosters change: `skills.order`, `toolPrice`, `toolStart`, `features.skill_<id>` in `economy.json`, booster icon `icon/skill_<id>.png`, copy `H_SKILL_<ID>`, sounds (`MAP` in `services/audio.ts`).
5. Fail reason copy `UI_LOSE_*`, revive effects `REVIVE_*`, level intro `TIP_*` (hooked via `tips` in `game_ui.json`), loading-page tips `BOOT_TIP_*`.
6. `./run.sh check` and `./run.sh level-verify` pass; then build a test APK on the Mac and play it on the Android phone (`docs/05` §9).

## 4. Levels

- **Shipped levels must be solvable** (CLAUDE.md): generation stores a reference solution; `level-verify` replays every level along it. The sample gameplay "builds from the solution": first lay out a legal pick order, then assign the same pattern to every three in that order, so tapping in order always wins. New gameplays should do the same where possible; it's much faster than solving after generation and never misses.
- **Two level sources**: generated live (sample: `levels.json` holds parameters, the level number is the seed, no level files in the package, smallest size); or offline-generated level files (`config/levels/level_XXXX.json`, picked and tuned per level, for games needing fine difficulty). **Level files are online levels** (`docs/15`): the package ships levels 1–10, every level and the total come from R2 (`./run.sh level-publish`), loaded through `App.levels`.
- **Difficulty curve and pacing**: per §5. Sample: from level `hardFrom` every `hardEvery` levels a hard level (one more set; timed from level 15), every `bossEvery` levels a super-hard level (one more pattern), the level after a hard one is relaxed (`release`), after `easeAfterFails` losses in a row one tier easier. Which candidate each level uses is picked by `./run.sh level-pick` (§5.8).
- **Downgrade variants**: `generate(..., ease)`, each step a bit easier (sample: one pattern fewer).

## 5. Level pacing and difficulty curve (new games follow this)

These are the default pacing principles. A new game writes its own layout table (what appears at which level) in `docs/01` §2 and checks it against this; deviations need a reason and the owner's confirmation.

### 5.1 Direction

- **Mechanics early, difficulty early, then flat**: most players never reach level 80, so anything placed there is unseen. All mechanics appear within the first 20 levels; levels 21-40 combine them and difficulty climbs; from level 41 difficulty is flat, no slow squeeze over hundreds of levels.
- **Later freshness comes from collecting, not ever-rising difficulty**: each chapter brings new characters / cards (new patterns), players keep going to collect; constantly rising difficulty only drives people away.
- **Longer levels are fine; don't cut content to shorten them**: about three minutes per level is acceptable; if a level drags, first check whether it is too hard and players keep losing, rather than removing content.

### 5.2 Default layout

| Item | Default |
|---|---|
| Level count | Any number, but **generated in batches by player progress** (5.7); first the first 50 |
| Tutorial | **First 5 levels** win however you tap: no trap in them, checked by tool (5.2.1); one thing taught per level |
| First possible loss | Difficulty starts at level 6 (no extra grace tier) |
| Mechanics | **All mechanics within the first 20 levels**: at most one new thing per level (pairs may debut together), never debut on a hard level; the debut level is a tutorial (clearly easier than its slot), the next level practises it again |
| Difficulty | **Only 5 tiers**: relaxed, normal, hard, very hard, super hard, each with one fixed win-rate target for the whole game; from level 6 every level belongs to a tier (§5.9). **All 5 tiers appear within levels 5-50**, **no relaxed tier after level 50**; afterwards difficulty rises via the tier mix (more hard and very hard later), not per-level tuning |
| Level length | Each game decides, anything under three minutes; `pace` sets a cap against runaway lengths, no cutting content |
| Hard levels | Four-level cycle ("relaxed or normal, normal, normal, hard or very hard"), a hard level every 4 levels, the first around level 8 (a hard level right after the tutorial is too abrupt); every 20th level's hard level is super hard (chapter finale). One fixed scale per tier: relaxed small, normal medium, hard and very hard large, super hard largest |
| Relax | The level after a hard / super-hard level is relaxed: one size smaller, target 10 points looser |
| Teach then use | The booster unlock level forces a tutorial and gives one; within a level or two a level needs exactly that booster (e.g. booster taught on level 4, first hard level on 5) |
| Feature unlocks | Never two unlocks on one level; boosters, home features and new in-level mechanics are staggered |
| Timers | Only on hard and super-hard levels; the first timed level isn't the first super-hard level |

### 5.2.1 A refusal always says why, and levels 1-5 hold no trap (every puzzle game, owner 2026-12-28)

The owner sat in level 3 of a new game: an earlier move of theirs, allowed by the rules, stood where the next one belonged; the game took the next one back without a word, and they reported a fault (「这个选中不了」). A silent refusal looks like a broken game.

- **Whenever a move is refused, the game says why**: one short line at the place meant for it (not a popup, no second language of signs), and the piece that is in the way moves (a shake, a hop). It names the reason, never the solution. Every reason the rules know has its own line in `i18n/strings.csv`; a refusal the player cannot misread (a tap on a piece that visibly lies under another one) may do with the shake of the piece on top.
- **When nothing goes on any more**, the game shows what is in the way, before the player starts to look for it.
- **Levels 1-5: every move that fits is a right one.** Not "can still be won", but: whatever the rules accept there belongs to a solution. `level-verify` checks it for these levels by trying every move the rules allow from every state a beginner reaches (boards this small allow it).
- **The first trap** (a move that fits and is wrong) comes in a level that also teaches how to take a step back: Undo, a tap that takes the piece away, drawing over it.
- **Beginner check** before a build goes to the owner: a player who always takes the first thing that fits plays levels 1-10; they never sit in a dead end without having been told how to get out.

### 5.3 "Early levels are too easy": check these first

When difficulty isn't felt, the cause is usually not the levels:

- **Free boosters**: if boosters are free and undo unlimited early (`skills.freeAllUntil`, `toolMaxFree` in `economy.json`), players undo every mistake and the intended route's difficulty vanishes. The longer the free period, the more "mindless" early levels feel.
- **Playtest mode**: `./run.sh` maxes resources by default. Judge difficulty with a real-progress build (`real`), without boosters.
- **A ruler weaker than real players**: a random-tapping robot as ruler shows nice win rates while skilled players win every level (example in §6). The ruler must play as well as target players; after setting targets, play the first dozen levels yourself (or ask the owner) without boosters before trusting the robot's numbers.

### 5.4 Mapping to config (sample gameplay)

`config/levels.json`: `segments` sets the scale of the per-level stretch (first 5 tutorial levels, levels 6-20); `tiers`, `mix`, `templatesFrom` set the 5 tiers and templates (§5.9); `hardEvery` / `hardFrom` / `bossEvery` set level types; `hard` / `boss` how hard they are; `targets` robot win-rate targets, `pick` candidate picking (§5.8); `release` how to relax after hard levels (one pattern fewer); `clock.from` from which level timers start; `pace` the length cap (estimate = taps x `tapSec` + completions x `doneSec`, default three minutes). `./run.sh level-verify` lists over-length levels; `client/tests/demo.test.ts` guards "no over-length", "relax after hard", "flat from level 41".

### 5.5 Layout table template (goes in `docs/01` §2)

| Level | Content | Type | Est. length |
|---|---|---|---|
| 1-3 | Basic controls (tutorial) | Normal | |
| 4 | First booster unlock, forced tutorial + one free | Normal | |
| 8 | First hard level, uses the booster taught earlier | Hard | |
| 9 | Relaxed (one size smaller, looser target) | Relaxed | |
| 10 | Getting harder: normal levels at the flat target | Normal | |
| ... | Each new thing: debut (tutorial) -> practised next level -> combined in 21-40; all done before level 20 | | |
| 41 | Last difficulty step, flat afterwards | | |

### 5.6 References (personal analysis articles, not official data; reference only)

Sources for "teach a booster, need it next level" and "relax after hard levels". The articles' conclusions on level length were not adopted (see 5.1, third point).

- Pixel Flow: the author played levels 1-20 ten times each; level 18 teaches a power booster and gives one, and level 19's average time jumps from 26 s to 165 s, the only level that reliably causes losses; the author isn't sure it's deliberate. [Gamigion: Interesting Tricks in Pixel Flow](https://www.gamigion.com/interesting-tricks-in-pixel-flow/)
- Later games with the same mechanic: the author played to level 100; on average each level ran ~12 s longer than Pixel Flow; from around level 41 nearly every level of the latecomer took over a minute, with a run of 23 such levels; Pixel Flow keeps inserting sub-40 s levels mid-to-late and gives clear relief after Very Hard. [Gamigion: Why did the latecomers fail](https://www.gamigion.com/why-did-the-latecomers-built-on-essentially-the-same-core-play-fail-to-produce-the-same-result/)

### 5.7 Generate levels in batches by player progress

Don't generate hundreds of levels at once. After changing difficulty or gameplay, regenerate only the stretch players can currently reach (a new game launches with levels 1–10 and publishes the next batches to R2 after launch, `docs/15`; lay out the first 50 on paper); later levels stay as they are or aren't made yet; generate the next batch when players approach it. Each run takes tens of minutes, and changing your mind wastes little. Reports state which stretch uses the new rules and which is still old.

### 5.8 Generating difficulty: pick candidates

**Don't tighten level by level; pick candidates**: for each level generate a dozen candidates with different seeds from that level's parameters (scale, kinds, layers), each solvable by construction; the measuring robot plays each a few dozen times, the closest few are re-measured with a fresh set of 100+ runs, and the one closest to target on the re-measure wins. Picked seeds go into `config/level_seeds.json`; the game generates from them.

- Why: tightening by swapping pieces and patterns takes a minute or two per level, hours for hundreds, and reruns on every parameter change. Picking is about as accurate (measured: ~70% within ±10 of target in a tier, standard deviation 5-10 points, same as tightening) and an order of magnitude faster; thousands of levels are feasible. Picking from a single run set favours "lucky runs", so always re-measure with a fresh set.
- **Scale sets most of the difficulty; picking only fixes small deviations**: with the same parameters candidates differ widely (sample: 20% to 90% within one tier), so there is something to pick from; but if all candidates are much easier than target, the stretch's scale is too small: adjust `segments` (one more pattern, layer or set), don't force tightening. `level-pick` lists levels more than 10 points off target at the end.
- **Robot** (`core/demo/bot.ts`): uses only on-screen information, chooses each step by one-step rules (complete what can be completed, open few new ones, prefer moves that reveal pieces), occasionally slips into a random tap (`pick.bot.slip`), like a careful human who makes mistakes. Never use an all-knowing solver as the ruler, and don't raise `slip` until it becomes a random tapper (§6). New gameplays write their own robot along these lines.
- Command: `./run.sh level-pick [from] [to]` (`--probe` only measures the current seed table without picking; `--dry` writes nothing). Sample gameplay: 120 levels in about a minute on an ordinary computer. For gameplays reading level files, write the picked version as level files; `core/levelPick.ts` is reused.
- Targets (sample, `targets` in `levels.json`): levels 4-9 normal 60%, hard 45%; from level 10 normal 40%, hard 25%, super hard 15%, flat; relaxed levels 10 points higher. These are the sample robot's numbers; new games set their own from their robot and the owner's chosen difficulty.

### 5.9 5 tiers + template reuse (any number of levels, no per-level regeneration on difficulty changes)

- **Why**: per-level generation and tuning takes hours for hundreds of levels and reruns entirely on every difficulty change; and levels of the same tier should be equally hard anyway. Instead: difficulty has only a few tiers, each tier has only a few "templates", and each level is a variation of a template.
- **5 tiers** (`tiers` in `levels.json`): relaxed, normal, hard, very hard, super hard, each with a scale (sample: pattern kinds, sets per kind, layers), a win-rate target and a template count (`count`). Frequent tiers get more templates so the same template is at least `templateGap` levels apart.
- **Tier mix** (`mix`): `[from level, tiers of the four-level cycle (eight entries = two alternating cycles), super-hard tier]`. Before the first row is the tutorial period. Later rows schedule more hard and very hard; raising difficulty only edits this table.
- **Templates**: before level `templatesFrom`, levels are generated individually (tutorial, mechanic debuts, the stretch structured differently), with tier targets; afterwards each level finds its tier from the mix and takes the tier's least recently used template (`core/levelTemplates.ts`, gameplay-independent), **swaps patterns** (IDs swapped wholesale; identical structure and difficulty, the reference solution still passes) and **swaps arrangement** (sample: horizontal mirror, covering preserved; gameplays without covering may shuffle positions), with the level's own seed. Players see different levels with exactly the template's difficulty; no re-measuring.
- **Picking templates**: `./run.sh level-pick` picks both the per-level stretch and every template (a dozen candidates per template, robot-measured, closest to the tier target), written to `seeds` / `templates` in `level_seeds.json`. Sample: 120 levels plus 26 templates in twenty seconds on an ordinary computer.
- **Changing difficulty**: a tier too hard or too loose overall: change its scale or target and re-pick its templates; later chapters too hard or loose: change `mix`. Any level count needs no regeneration; `templateFor` schedules by level number.
- **When swapping gameplay**: copy `core/levelTemplates.ts` (tier lookup, template scheduling) and write two functions: "generate a level from a scale" and "swap patterns and arrangement" (sample: `generateTemplate`, `transform` in `core/demo/level.ts`). Gameplays reading level files store templates as files and write each transformed level as its own file.
- **More production methods**: mechanic overlays (one base layout with different mechanics = different templates), placing mechanics by the reference solution (solvable with mechanics), separate generation and runtime parameters, difficulty mid-level, downgrades without layout change and more: `docs/11`.

## 6. Measuring difficulty (for fine tuning)

### 6.0 First: where is the difficulty, and who has played it (owner 2026-12-18)

Twice a level set was tuned to a robot and had no difficulty for a person: once with a weak robot (below), once with a skilled one. In Travel Goods Sort the "reader" robot won 50–72% of the hard levels and 30–48% of the super hard ones; the owner played to level 25 without effort: 「你用机器人跑通关率这个流程首先都是错的。首先你要搞清楚什么是"难"，应该是在哪里才对」. The robot lost through its own planning; a solver showed those levels never forced the player into anything.

So, before any ruler, in this order:

1. **Say where the difficulty is** in this kind of game, in one sentence: what the player is forced to do, and why most ways of doing it fail. (Shelf games: forced to park items on the tray with few choices that still win. Triple-tile games: forced to take tiles that have no partner yet, with few tiles in reach that still win. Tap-out: countdowns and bump counts tied together.) If the sentence is "more pieces" or "more obstacles", it is not there yet.
2. **Build the levers from that sentence** (shelf: few fronts, deep stacks; triple tiles: the number of pictures), not from what is easy to turn up. **Measure the lever before trusting it**: deal one board a few dozen times at each setting and look at the ruler's numbers. In Tile Cove more tiles, more layers and burying copies deep moved nothing; going from 8 to 12 pictures moved the median from 2 to 10 tight decisions (`boards/tile/README.md` "Difficulty").
3. **One sample level per tier, played by the owner, before the set is made.** 3–5 levels. The owner said it as: 「难度有 5 种或者 3 种，那么你就分别做 5 关或 3 关，去测试一下难度就行了。如果难度可以的话，你再全部做」. Make sure the build shows the samples (`docs/12` §2.4, online levels) and say which level is which tier.
4. **Anchor the tiers on the level the owner accepted**, with its numbers and the owner's words next to the tier.
5. Only then pick a ruler that measures the sentence of step 1, and make the set. For shelf games the ruler is a solver that counts the decisions where most choices lose (`boards/shelf/README.md` "Difficulty", `core/shelf/solve.ts`). Triple-tile games use the same kind of solver (`boards/tile/README.md`, `core/tile/solve.ts`). **A generator must not filter its deals with a robot either**: keeping only the deals a greedy robot wins throws away the ones that need a plan; prove a deal with the solver.

A robot's win rate may be printed for reference. It never decides a level on its own, however skilled the robot.

### 6.0.1 Key moments: how levels past 50 are made (owner 2026-12-23)

「难应该难在哪里，而不是机器人通过的概率。难是让他动脑去选择先放哪个方块，后放哪个方块。」 **Since the same evening `~/.claude/rules/levels.md` rules where it differs**: levels are made for 1-50 only, after 50 stand looks (other items, mirror) of the good ones; difficulty is what a wrong step does to the steps after it, no robot's win rate; an obstacle has to cause a key step. The method for every rule:

**A key moment** is a step where the move that looks best loses and a better one can be worked out from what is on the screen. Where the screen can't tell them apart it is a **guess**: not difficulty, take it out. A level is planned as a short list of key moments, then its pieces are filled in until a solver finds exactly those.

1. **Plan first**: per level one sentence (what it is about), the board, and for each key moment between which goals it comes, its kind, and how far ahead the reason lies. Easy 1, medium 2-3, hard 4-5. None in the first five moves, none once the board is draining (no refills left): in the Flower Sort pilot every plan that asked for a choice two pots before the end failed (40 to 300 deals each) and was reached within minutes with the choice moved forward.
2. **Fill in and search** from front to back: deal, play the best-looking way with an exact solver at the side, note every step where that way loses. Swap pieces at the first stage that differs from the plan. Accept only: every moment as planned, no guess, a slip can be repaired by a booster.
3. **Check, never aim**: a hasty player (first glance) loses the hard ones often; a player who plans with what is on show wins nearly always; one who slips one step in ten mostly still wins. A level that fails the check gets another plan, not a tweak towards a rate.
   - **The rule of thumb has to fail too** (2026-12-23, shelf and tile games). After a few levels every player finds "tap what finishes something now, of the kind that shows most often". The first made set beat all hasty players and still felt easy in blind play: that one rule won 100% of its "hard" levels. Simulate it as a player of its own; at least one key moment of a medium level and two of a hard one must be lost by it.
   - **Which of several equal ones goes is a choice as well.** A solver that silently takes the first of three equal pieces hides moves that lose, and makes the simulated players weaker than people. Let the solver stop there and measure it like any other decision.
   - **Two choices next to each other are one spot to think about.** Count key moments only when at least one more goal lies between them (`APART`), otherwise a "two moment" level has a single one.
   - **Walk the planning player along several routes (six), not one.** A guess often lies beside the reference route, and the key moments must lie on the other ways too: a level with four of them on the measured route was called easy by two fresh players who went another sensible way and met none.
4. **Blind play** of every hard level from the screen only, by somebody who has not seen the plan or the solution. Note the tries, where it was lost and whether the reason was visible. Lost without a visible reason = back to 1.

| Rule family | "Which one first" | What tempts | What on the screen tells | The slip shows / is repaired | Tool |
|---|---|---|---|---|---|
| Sort (flowers, fruit, birds) | which join or which run goes to the empty rope first | the join that makes the longest run; a pot one piece short that can't be finished; the empty rope as a cheap place | the colours above the missing pieces, the sign on a vine, how long ropes are; hidden pieces show as "?" | the pot stays one short and the empty rope is gone, within the same refill; add-rope booster, birds fly back | Flower Sort `level-design`, `level-moments`, `level-play` |
| Shelf (three orders, five waiting places) | which item waits | the item that uncovers one wanted item; one like those already waiting | fronts and glimpses, the three orders, places left | a place filled with a kind nobody asks for; bag, extra place | `shelf-build fit measure` (key steps, what each obstacle does; `boards/shelf/README.md` "Key steps"), `level-sight shelf` |
| Tile (tray of seven) | which picture is opened first | a pair in reach whose third lies deep | covered tiles are dimmed but show their picture; only face-down tiles and piles hide it | singles fill the tray; undo, magnet | `level-sight tile` |
| Tap-out | who leaves first while a clock runs, whose bump is spent | the piece whose way out is a cell shorter; the countdown that is lowest but not the most blocked; a bump on a bomb or into a gap others need | everything: facing, counters, bump numbers | the countdown runs out or the bomb goes; time and hammer boosters | `board-steps` (key steps and faults), `board-mend`, `board-copies` (looks after 50), `board-play` (by hand) |
| Rings / columns | which colour is started | the colour in front that is only half there | the ring still to fill, the heads of the columns, free places | a half-filled place is blocked; extra place | the game's plan tool |

**What the rules allow, measured 2026-12-23** (`./run.sh level-sight`; share of the tight decisions on the reference route of the hard and upper-middle levels between 20 and 50):

| Board | Tight decisions | Key moments | Guesses | Best look wins | So |
|---|---:|---:|---:|---:|---|
| Tile (12, 16, 20, 24, 28, 32, 36) | 67 | 75% | 9% | 85-100% | the count of tight decisions is a fair ruler; pick deals with at most one guess |
| Shelf (20, 22, 25, 28, 30, 33, 35, 40, 44, 45, 50) | 118 | 29% | 47% | 25-88% | half of what the ruler counts can't be seen: 4-6 deep stacks hide about half of the items. Pick by key moments and guesses, with shallower stacks: on level 35's shelf at 4 deep with 12 kinds, 42 of 211 deals held 2-3 key moments and 7 held 4-6, with at most one guess (one per 2 s and per 14 s) |
| Tap-out | all pieces are on show | - | 0 | - | the only ways to lose are a countdown and a bomb, so a level without either cannot be lost and at most a careless bump locks it: past 50 every level needs one. In Waddle Out's files 884 of the 1299 levels after 200 have neither; what else makes its order matter is to be measured with its own rules first Measured on the shared levels 51-100 as they were: 37 of 50 were won by somebody who taps without thinking more than 2 times in 10, although every one had a countdown and a bomb: **a countdown or a bomb by itself is no difficulty**; it counts only where the careless order loses (`boards/tapout/README.md` "Key steps") |

**The curve after 50**: a hard level every fifth (or tenth) as before; **nothing easy any more** (owner 2026-12-23: 「50关以后就不要有那种太简单的玩法了」): the level after a hard one is a mild medium with at least two key moments, no small half-empty boards; the kind of moment changes from level to level; no two alike within 30 (`./run.sh level-copies --gap=30`, and the plan's board and obstacles differ); nothing harder than the hard ones of 21-50 before level 150, then slowly up (one more key moment, reasons further ahead, never more guesses). 

**1-50 stay as they are** (owner 2026-12-23: 「难度不要乱改。总之，前50关就要出现所有的玩法」): every level keeps its number, its tier and its place. Measure all fifty, and replace a level only for a named fault, by one of the same tier: lost by guessing, an opening move that already loses, a repeat, a teaching level that is too hard, a "hard" one won without thinking. A level that another ruler would like better is no fault, and what the owner has accepted is not touched. Every piece, obstacle and booster appears in 1-50; nothing new debuts later, and each comes back several times in 51-100. In a shipped game keep the replaced boards as sources when later levels are copies of them, or 101 and up change as well.

### 6.1 Robots as a ruler (the earlier guidance; read 6.0 first)


- **The ruler uses only on-screen information**: never use an all-knowing solver's slack as the ruler; "the solver finds a solution" doesn't mean players can get through; it knows every future need and finds routes humans never would. This is about "solvable = fair". It does not rule out a solver that counts how narrow the winning way is (6.0 step 5): that measures what the level forces, not whether a route exists.
- **The ruler is a "skilled player", not a "random tapper"**: write the robot like a careful human; the ruler must not be weaker than target players.
  - Counter-example (it happened): a three-of-a-kind game used a random-ish robot (random a quarter of the time) as ruler; it won levels 7-11 at 46-65%, which looked right; a human reached level 11 without using a single booster. Measured with a skilled robot, those levels were 90-100%, only one at 13%. A weak ruler means difficulty exists only for random tappers.
  - How: screen info only; each step scores every tappable spot and picks the best (pieces a target wants first, then ones that empty a container; otherwise dig with the least tray use), no look-ahead search. Scoring is a hundred times faster than searching dozens of positions ahead at similar strength: a run takes 1-2 ms, picking a level's candidates takes seconds.
  - Vary play style per run: scoring randomness, slip probability and willingness to use extra slots are drawn per run from the seed, so difficulty doesn't hold only for one style.
  - Games with continues (revive): when full, continue per the rules and play on; one run measures both "won without spending" and "how many continues". The first sets difficulty, the second informs ad placements and coin accounting.
- **Two other player types are for reference only**: the average player (same style, a random tap 30% of the time when there's no clear good move) for coin accounting; the random tapper only to see the gap. A gap between skilled and random means "difficulty is in the tap order": think and you win, tap randomly and you lose; without a gap there are only two outcomes: everyone wins or nobody does (example in `docs/11` 4.11).
- **Targets flat per chapter, slightly harder chapter by chapter**: see 5.2; hard and super-hard levels have their own targets.
- **Check the robot against humans once**: after changing gameplay or ruler, really play the first dozen levels (real progress, no boosters), note where you get stuck and where nothing is felt, and generate in bulk only when the robot's numbers agree.
- Measure the current state with the robot before changing difficulty, and again after; fundamental changes are explained first and done after the owner confirms.
- Scaffold tools: `core/demo/bot.ts` is the measuring robot (§5.8), `./run.sh level-pick --probe` measures each level's current win rate; `hint()` in `core/<gameplay>/rules.ts` is the simplest greedy player; `./run.sh auto` runs robot play in the browser (a tool, not testing); the difficulty lab (`docs/10` §9) switches each level's tier and shows demos in dev builds.
