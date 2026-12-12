# 01 Gameplay and meta systems

"What every game ships with" is in `docs/00`. This doc has two halves:

- **§1-3 are a template**: the new game's core gameplay goes here (replace the sample description at kickoff).
- **§4-7 are the scaffold's built-in meta systems**: coins, lives, boosters, stars, chests, daily gift, daily tasks, wheel, collection, daily challenge, combos, level types, ads. Rule code lives in `client/assets/scripts/core/meta/` (pure logic, unit tested), all numbers in `client/assets/resources/config/economy.json`. **New games reuse them and only tune numbers**; to change a rule, change it here first, then code and tests, in the same commit.

## 0. Design principles (genre consensus; the scaffold's choices follow these)

1. **Understood at a glance**: rules fit in one sentence; the first three levels need no reading.
2. **Hard in decisions, not reflexes**: difficulty comes from "which to tap first"; timers only on hard levels.
3. **Clear losses**: on failure tell the player why (tray full / time up) and offer a watch-ad revive.
4. **Juicy**: every tap has feedback (scale, sound, vibration), the higher the combo the busier the screen (§4.10), wins are celebrated. Animations never block input.
5. **Pacing**: all mechanics within the first 20 levels, flat difficulty from level 41, later freshness from collecting; first 5 levels are tutorial, from level 6 difficulty has only 5 tiers (relaxed, normal, hard, very hard, super hard), all 5 appear within levels 5-50, no relaxed after 50, harder tiers more frequent later; later levels are pattern swaps of each tier's templates (`docs/02` §5.9).
6. **No forced spending**: coins are "not enough without ads, doubled with ads" (§6); platforms without ads are still fully playable.

## 1. Core gameplay (template: replace with the new game's)

> Sample gameplay "match-3 tile pick" (`core/demo/`): several layers of pattern tiles; only uncovered tiles can be tapped; tapped tiles go to the bottom holding tray (7 slots), three of a kind clear automatically; clear everything to win, a full tray loses. Hard and super-hard levels add patterns; from level 10 hard levels are timed.

The new game specifies:

| Item | Content |
|---|---|
| One-sentence rule | |
| Win condition | |
| Lose conditions (each needs copy key `UI_LOSE_*` and revive effect `REVIVE_*`) | |
| What one tap does (event list; UI animates by events) | |
| What counts as a "hit" (when the combo counts) | |
| Progress display (what the top-bar left gauge shows: cleared / total, moves left...) | |
| Boosters, each one's effect and when it counts as "no effect" | |
| Obstacles / mechanics (debut level; debut explainer via `tips` in `game_ui.json`) | |
| What revive gives | |

## 2. Levels and difficulty (template)

Lay out per `docs/02` §5 and write this game's layout table here (template in `docs/02` 5.5): which level introduces which mechanic and booster, the first hard and super-hard levels, each chapter's new things, the length of each level type. Level parameters, generation, verification and difficulty measurement: `docs/02`.

## 3. In-level presentation (template)

What moves, how taps / hits / failures look. What the scaffold already has (top bar, holding tray, booster bar, full-screen combo, hard-level banner, win celebration, hint ring, tutorial finger) is in `docs/09` §8; don't rewrite it.

## 4. Meta systems (built into the scaffold)

Each item lists: rules, where the numbers are, where the code is. Player-facing names follow `i18n/strings.csv`.

### 4.1 Coins

The only currency. Sources: level wins (`levelCoins` / hard `challengeCoins` / super hard `bossCoins`), combos (`combo`), progress chests (`milestones`, 4.5), first three stars (`stars.first3`, when on), level chests (when on), daily gift, wheel, tasks, daily challenge, duplicate cards converted to coins (`dupeCoins`), watch-ad coins in the shop (`freeCoin.amount` x `freeCoin.daily` per day), watch an ad for x`winAdTimes` (default 4) of the level's coins on the result page, watch-ad doubling in reward popups, purchases (6.1). Uses: boosters (`toolPrice`), lives (`lives.buyOneCoins` / `refillCoins`), daily challenge retry (`dailyChallenge.retryCoins`), wheel (`wheel.coinCost` / `tenCost`). The top bar shows at most 9999. Code: `core/meta/meta.ts`, `settle.ts`; all coin spending and item use goes through `core/meta/wallet.ts` (tracks how much purchased currency remains, so cloud-save switches don't lose it, `docs/04` §6); UI spending always uses `spend()` in `ui/popups.ts` (opens "not enough coins" automatically; when buying a single item pass `AdItem` so the popup's watch-ad gives that item directly).

Replays of cleared levels pay like a first clear, without a daily limit (`replay.rewardedPerDay: -1`, owner 2026-12-12 as in Animal Out; a positive number caps the paid replays per day, after that the result page says so and offers no ad). Progress chests and boosters unlocks only come with the first clear.

### 4.2 Lives

**Off by default** (`lives.enabled: false`, owner 2026-12-12: the scaffold follows Animal Out): starting a level is free, losing or leaving costs nothing, the fail popup has no "Life −1" row, the shop has no life card, the first win of the day gives no unlimited lives. Set `enabled` to true (or leave it out) to use the rules below.

Starting a run costs a life; losing, or leaving mid-level after moving, costs 1 (not before level `lives.freeUntilLevel`). Cap `lives.max`, 1 life back every `lives.regenSeconds` s, also offline. No cost during unlimited lives (seconds). Refills: buy 1 / refill with coins (`refillCoins`, never dearer than buying the missing ones individually: when only one or two are missing they're priced per life, `Lives.refillPrice`), watch an ad for 1 (`lives.adDaily` per day, then the button greys out). The first win of the day gives `lives.firstWinUnlimitedSeconds` s of unlimited lives. Code `core/meta/lives.ts`, popup `livesPopup()`.

Scaffold defaults: **no life lost in the first 15 levels**, **1 life per 600 s** (most new players never reach a few dozen levels; losing lives and waiting long during onboarding drives them away); new games shift this to their own onboarding length.

### 4.3 Boosters

`skills.order` lists them (sample: undo, hint, shuffle); each unlocks at level `features.skill_<id>` and grants `skills.grantOnUnlock` on unlock. Use order: all free before level `skills.freeAllUntil` (at most `toolMaxFree` per kind per level, per-booster `toolMaxFreeById`) -> first use per level free until level `skills.freeLevelUntil` -> `skills.freeDaily` free per day -> inventory -> otherwise the buy popup (coins `toolPrice` or watch an ad for one). The first time level `skills.gift.after` is passed, a gift (each unlocked booster x `gift.count`). No cost when it has no effect (`flow.hasEffect` returns a hint string). A new booster's forced tutorial use consumes the one granted on unlock: from inventory, not the daily free use; if inventory is empty it's free (`Skills.useForTutorial`; the normal order would burn the daily free use and keep the gift, leaving no free use when the player wants one that day). Code `core/meta/skills.ts`, effects in `useSkill` in `game/flow.ts`.

### 4.4 Stars

**Off by default** (no `stars` block in `economy.json`, owner 2026-12-12, as in Animal Out): nothing is recorded and the result page and level path show no stars. Adding the block (shape in `core/config.ts`) records stars and pays the first-three-stars extra again; showing them is up to the game.

Stars by number of aids used in the level (boosters + revives; the forced tutorial use doesn't count): none ★★★; up to the level type's two-star line `stars.twoStarLine` ★★; more ★. The first three-star clear gives an extra (`stars.first3`: coins, card, booster; with the collection closed or off the card becomes one more random booster). Level select shows each level's best stars. Code `core/meta/stars.ts`.

### 4.5 Progress chests and level chest

**Progress chests** (default since 2026-12-12, from Animal Out): the first clear of each level in `milestones.levels` gives `milestones.coins` (`core/meta/milestones.ts`, paid in `settle.ts`). The result page shows a bar "n/need" to the next chest with "Reward in N levels" ("+coins" on the chest level itself, chest drawn open); the level path puts a chest beside those stops until they are cleared. Past the last listed level there are no more chests.

**Level chest** (off by default: `chest.kinds` is `[]`): only rewarded wins of the level kinds in `chest.kinds` open one (`["hard", "boss"]` was the default from 2026-12-10, meta loop decision, scaffold #31: a chest on every win was the biggest free coin source; normal wins give level coins, doubled by ad on the result page; leave `kinds` out to get a chest on every win). Contents: coins / boosters / collection cards by `chest.normal` weights (hard levels always roll a card); hard levels multiply rare-and-above by `chest.challengeRareBoost`; after `chest.pityAfter` levels without a card, the next guarantees a card not yet owned. While the collection is closed or off, a card becomes a random booster (coins if no booster is unlocked yet). Code `core/meta/levelChest.ts`, `chestFor` in `settle.ts`.

### 4.6 Daily gift, free gift, market (home extras, moved from Animal Out 2026-12-10)

Scaffold default: daily gift and market on; **the free gift page is off** (`side` in `home.json` without `gift`; meta loop decision 2026-12-10, scaffold #31: same job as the daily gift, three more free handouts a day). Games that want it add `gift` back to `side`.

All numbers in `config/home.json`, rules in `core/meta/home.ts` (pure logic, unit tested), UI in `pages/side.ts` (daily gift popup, red dots, unlock state) and `pages/sidePages.ts` (gift and market pages); layouts in `docs/09` §7. **Gift and market are full pages, the daily gift is a popup** (Animal Out owner 2026-12-07: features are full pages; one-shot claims are popups). Rewards show the "You got" popup (`rewardPopup`); lacking coins shows "not enough coins".

- **Unlock**: `open` in `home.json` (sample: daily gift level 3, gift level 5, market level 8, leaderboard level 20, counted by the next level to play in the save). **Test builds (with cheats) unlock everything**, no need to reach the level. Locked entry buttons stay in place, icon greyed, a small lock bottom-right; tapping says "N more levels to unlock" (`H_LOCK_LEFT`; "level N" alone confuses players).
- **Red dots**: when a gift can still be opened today or the market hasn't been viewed today; off the home page, the tab bar's "Home" lights too.
- **Daily gift** (owner 2026-12-10: **replaces the 7-day sign-in in every game**, no sign-in key on home): a popup, no entry key.
  - **When**: pops by itself **at most once per app launch** (owner 2026-12-10 evening: "pop once; claimed, no more popping; closed without the ad, it comes back only on a real app restart, not when going back to home"): the first home arrival of the launch where it is claimable (after unlock; not while another popup is open, during robot play or a new-feature guide, which push it to a later arrival of the same launch). Later home arrivals and returning from background don't pop it again.
  - **No daily limit in builds with ads** (`dailyGiftEveryLaunch`, default on; owner 2026-12-10: "don't limit it, leave the bug on purpose: every app restart pops it again, since it can only be claimed with an ad"): after a claim it does not pop again in that launch, but every app restart makes it claimable again, each claim another rewarded ad, each with its own combo draw. Builds without ads (free claim) and games that turn the switch off: once a day.
  - **Claiming needs a rewarded ad** (`rv_daily_gift`): one yellow video "Claim" button, the only one, breathing. Builds without ads (`hasCapability('ads')` false) show a green "Claim" that gives it directly. Closing with the X claims nothing; it pops again next time home is shown.
  - **Rewards**: a combo of coins + boosters from `home.dailyGift` (each combo `coins`, `tools`, `weight`), picked with the date and the claim number of the day as seed, so reopening the popup shows the same combo and only a new claim gets a new draw. Generous and booster-heavy (meta loop 2026-12-10: rewards feed back into play): the sample combos are 2-6 boosters + 200-800 coins, about 1,000-2,500 coins at market prices (`eco-sim` counts it only for ad watchers). No x2 on top (the ad is already the price).
  - Popup: gift box with a glow, gold card with the combo, a small grey "Once a day" only in once-a-day mode, the button (`docs/09` §7).
- **Free gift**: `home.gift` per day (three in the sample), opened in order, one ad each (`rv_gift`), contents drawn on the card (no lottery); builds without ads claim directly. Coins received can still be doubled with another ad.
- **Market**: each booster in x1, x3, x9 bundles (`home.market.offers`; x3 10% off, x9 20% off), one row per booster; restocks daily at midnight, rotating which cell is on sale (`sale`). Each cell can be bought once a day, then stamped "Sold"; watch an ad to restock (`rv_market_refresh`, `rerolls` per day). Above the goods: watch an ad for coins (`freeCoin`, sharing its count with the "not enough coins" popup). Goods are picked with today's date as seed, so the same day shows the same goods; if the goods list changes, today's selection is redone from the new list.
- **Across midnight**: the daily gift and gifts claim by the date at the moment of tapping (after the ad), and must be the combo / cell drawn on screen (`expect` in `claimDailyGift` / `openGift`); mismatches give nothing and redraw for today; nor after switching to a cloud save. Open popups and pages redraw for the new day across midnight (date checked every second).
- **Save**: `signin: {count, lastDay, claims}` = days the daily gift was claimed (days, not claims), the last day, claims on that day (old key from the sign-in, kept so existing saves and the `signin_7` achievement carry on; old `doubledDay` / `home.signinAsk` fields in saves are ignored), `home: {gift, market, stats, achieved, avatar}` (`core/meta/save.ts`); boosters in `tools`.

### 4.7 Daily tasks

Unlocks at level `features.tasks`. `tasks.count` tasks per day: `tasks.fixed` always, the rest drawn from `tasks.pool` (skipping locked features and capabilities the platform lacks). The day's list is fixed, with two exceptions: a newly unlocked feature fills up a short list; a capability the platform lost (e.g. updated to a build without ads) frees that slot for a replacement, other tasks and progress unchanged. Each completed task gives points; the daily points bar has `tasks.dayTiers` chests, weekly `tasks.weekTiers` (**empty by default**, meta loop 2026-12-10: achievements cover long goals; with no weekly tiers the page has no Today / This week switch). A tier's `card` becomes a random booster while the collection is closed or off. Task progress is recorded in `endRun` in `game/flow.ts` (losses and quits count too); new tasks need copy `TASK_NAME_<ID>` and an icon (`TASK_ICON` in `pages/tasks.ts`). Code `core/meta/tasks.ts`.

### 4.8 Wheel (lucky chest)

**Off by default** (`features.wheel` 0; meta loop 2026-12-10: random, overlaps the daily gift, its coin cost mostly buys coins back). Games that want it set an unlock level. Unlocks at level `features.wheel`. Spins: `wheel.freePerDay` free per day, +`firstWinSpins` after the day's first win, `adPerDay` by ad, coins `coinCost`; ten-spin `tenCost` guarantees at least one `tenMinRarity`. Prizes by `wheel.prizes` weights; after `pityAfter` spins without `pityMinRarity` or better, the next guarantees it. "Odds" at the top right lists every prize's probability, the pity rule and its probability, the ten-spin guarantee, duplicate-to-coins (coins can be bought and open chests, so Apple requires odds visible before purchase; numbers come from the same algorithm as the draw). Code `core/meta/wheel.ts`.

### 4.9 Collection

**Optional, off by default** (`features.album` 0; meta loop 2026-12-10: random drops with no coin / ad link; games whose collection is skins or pictures don't need cards). While it is off, every card reward (chests, stars, task tiers, daily challenge) is a random booster instead, the collection tab is hidden and combos give no cards. Unlocks at level `features.album`. Cards in `config/cards.json` (id, Chinese note, rarity), images `resources/card/<id>.png`, names `CARD_<ID>`. Cards are grouped into books (`album.books`: unlock level, cards, completion prize); completing all gives the final prize (`album.final` + gold avatar frame). Duplicates convert to coins automatically. Cards come from chests, wheel, task chests, daily challenge, first three stars, combos (daily challenge only). Avatars can be set to owned cards. Code `core/meta/album.ts`, `cards.ts`.

### 4.10 Combos

Each "hit" in a level (sample: clearing a set) counts one; hits within `combo.windowSeconds` s chain. Counting starts at `combo.startAt`, four tiers `combo.tiers` (tier copy `UI_COMBO_T1..4`), coins per hit (capped per level at `maxCoinsPerLevel`), and the result adds `bestBonus` for the best combo. In the daily challenge, reaching `cardChance` hits may give a card. Visuals in `docs/09` §8. Code `core/meta/combo.ts`.

### 4.11 Daily challenge

Unlocks at level `features.daily`. One level per day (rotated by date from levels the player has passed, `dailyChallenge.levelStep`); the first try of the day is free (counts once the first move is made), retries cost an ad or `retryCoins`. Once entered, the day's level is fixed (even if the main progress advances). A watched retry ad is stored in the save and consumed only when the level actually starts (no rewatch after load failures or restarts), valid only that day. Winning gives the daily chest `reward` plus a card (a random booster while the collection is off; sample reward: 60 coins + 1 booster); `streakDays` days in a row give the big chest `streakReward`. No life cost, no intro or tutorial. Code `core/meta/dailyChallenge.ts`.

### 4.12 Level types, chapters, feature unlocks

- Normal, hard (every `hardEvery` levels from `hardFrom`), super hard (every `bossEvery`), in `config/levels.json`; looks in `game/levelKind.ts` (top-bar badge, start banner, level-select colour, Play-button badge, result page).
- Chapters (`chapters` in `economy.json`: id, first level): in-level background `bg/chapter_<id>.jpg`, name `CHAPTER_<n>`. (The chapter map page was removed on 2026-12-12; level select is the level path, `docs/09` §7.)
- Past the total level count, the second half loops (`Meta.levelFile`); the level path keeps growing with the level number.
- Feature unlock levels `features`: each booster, level select, collection, wheel, tasks, daily challenge (daily gift, gift, market, leaderboard in `open` in `home.json`). Locked entries are grey + lock, tapping says how many levels are left; entering via `ui.go` from elsewhere shows a lock page.
- After `easeAfterFails` losses in a row on the same level, one tier easier (sample: one pattern fewer). The loss streak only counts the progress level: replaying old levels, won or lost, doesn't touch it (otherwise one old-level game would wipe the earned downgrade on the stuck level); it clears only when that level is passed (`Meta.failProgress`).

### 4.13 Settings and saves

Settings: music, sound, vibration, language (`docs/10` §8), privacy policy, privacy options. Restore purchases is only at the bottom of the shop, not in settings (owner 2026-12-10: rarely used, and the shop already has it). A win is settled and saved the moment the last move lands; the celebration only changes pages afterwards. Save structure `core/meta/save.ts` + `playerData.ts`: key moments (wins, spending, rewards) write locally at once; on load a wrong version starts a new save, missing fields get defaults, wrong-typed fields are fixed (`docs/04` §6; no migrations during development).

### 4.14 Leaderboards, achievements, avatars (moved from Animal Out 2026-12-10)

All data lives on the platform (Play Games Services on Android, Game Center on iOS), no own server; the game only submits scores, reads boards and reports achievements. Rules `core/meta/rank.ts`, `achievements.ts`, `avatar.ts`; submitting scores and achievements `game/honors.ts`; leaderboard page `pages/rank.ts`; profile `pages/sidePages.ts`; settings `rank`, `achievements`, `avatars` in `config/home.json`; console IDs in `ios.gameCenter`, `android.playGames` in `game.json`; console setup in `store/game-services.md`.

| Board | Score | Reset |
|---|---|---|
| Levels `level` | Levels passed (save `level − 1`) | Never |
| This week `week` | Main counter accumulated by wins this week (sample: tiles cleared; Animal Out: animals released; `released` in `Honors.afterWin`) | Weekly |

- **Only wins count** (like coins: quitting doesn't), replays that give no coins don't count; robot play and temporary trial saves neither count nor submit. Save `home.stats`.
- **The week starts Sunday 07:00 UTC** (`rank.weekStartUtcHour`): Play Games' weekly board rolls over at Saturday midnight Pacific; the local rollover may be earlier than the platform's, never later; the iOS weekly board is created in the console as a recurring board starting at this moment, every 7 days.
- **When to submit**: after a win is settled, both boards' current values (with the avatar number); once more on reaching home after launch. Failed submissions are kept natively (highest per board); a weekly score expires after its week.
- **The leaderboard page can start with a simulated board** (`rank.source` = `demo`; Animal Out owner 2026-12-08: use simulated data while players are few, others' scores on the high side): no platform reads, no sign-in; it draws a board computed by `core/meta/rankDemo.ts` (names and score curve in `rank.demo`) with the local score inserted. Scores and achievements still go to the platform. Switch to `platform` in a new version once players grow. Store copy and screenshots never claim "compete with players worldwide".
- **Only release builds talk to the platform**: test and release builds share a package name, so cheat-inflated scores must not reach real boards; with `source` = `platform` the test build draws fixed sample data labelled "Test data" under the tabs.
- **The leaderboard page** opens at level `open.rank`: before that the tab stays lit and tappable, and the page shows a big locked trophy and "N more levels to unlock the leaderboard". No rewards for rank (avoids cheating).
- **Achievements** (`achievements.list`, one list for both platforms): kinds are levels passed `level`, accumulated main counter `released`, flawless win `clean` (counted from level `cleanFrom`), best combo `combo`, collection count `collection`, days the daily gift was claimed `signin`, booster used `tool`. On completion an "Achievement unlocked" toast shows and the platform is notified; measurable ones report progress. Apple achievements can't be deleted after launch: only add, never change IDs. Names `ACH_<ID upper-case>`, console descriptions and points in `store/achievements.csv`, icons `store/achievements/<id>.png` (made by `tools/store/achievements.py`); `client/tests/rank.test.ts` checks they match.
- **In-game achievements page** (scaffold #26, meta loop 2026-12-10): a full page (`pages/achievements.ts`) from a home key (`achievements` in `side`, default on) and from the profile's achievements cell. Each achievement has a `reward` (mostly boosters, small coins; coins get the usual watch-ad x2 in the "You got" popup); done ones show a green "Claim" until claimed (`home.achClaimed` in the save), red dot on the key and on the Home tab while one waits. **Honor tiers** (`kind: "honor"`, `need` = how many other achievements are done, the last one needs all) are `local`: in-game only, not created in the consoles nor reported (adding platform achievements means console work in every game). No "watch N ads" achievements (looks like forcing ads; AdMob policy risk). Descriptions use one string per kind (`ACH_DESC_<KIND>`, `%d` = the need); a game whose `released` is not "pieces" rewrites `ACH_DESC_RELEASED`.
- **Avatars**: AI-drawn round avatars (`resources/ui/avatar/<id>.png`, 192 x 192, front-facing, looking at the player, solid background), picked on the profile page; the player's own row and what others see on real platform boards both use it (the avatar number travels with the score). The order of `avatars.list` is the avatar number; after launch only append. No custom nicknames (no server); names come from the platform account.
- **Profile page**: via the avatar button top-left on home. Card (avatar, name, platform account and level, "Sign in" when signed out), stats (levels, total, this week, best combo, collection, achievements), avatar picker.

### 4.15 Progress pictures (scaffold #28, meta loop #31, owner 2026-12-10)

Every cleared level reveals one piece of a big picture; a finished picture gives a reward and the next one starts (idea from peer sort games; no layout or art copied). It gives every level a visible step towards something bigger and replaced the home milestone bar.

- **Rules** (`core/meta/pictures.ts`, config `pictures` in `home.json`): `cols` x `rows` pieces per picture (4 x 5 = 20 = one chapter). Pieces follow the cleared level count (`level - 1`): replaying old levels adds nothing, cloud saves need no merge. `list` is the picture order (`ui/picture/<id>.jpg`, 4:5); after the last picture the list starts over. Pieces open in a fixed shuffled order per picture (spread over the picture, not row by row).
- **Reward**: `reward` (default 100 coins + 2 random boosters; with 10 levels a day that is about 50 coins + 1 booster a day, `eco-sim` "picture") per finished picture, claimed on the reveal popup (coins x2 by ad in the reward popup like every coin source). Closed with X: the gallery shows a green Claim and home's strip a red dot until claimed.
- **Home strip** (`pages/pictures.ts` `homeStrip`): centred under the coin bar where the milestone bar was: the current picture's thumbnail (72 wide, covered pieces dark) and a green bar "n/20"; tap opens the gallery. Both home layouts (#30).
- **Reveal on the way home** (`revealOnHome`, before the daily gift): when levels were cleared since the last visit, a popup shows the current picture; the new pieces pop open one by one with stars and a sound, the bar counts up; then "Continue". A finished picture fills up, shows "Picture complete!" and a breathing green Claim.
- **Gallery page** (`pictures`): "Finished x / N" with a bar (and Claim when a reward waits), then the pictures two per row on glass cards: finished in colour with a check, the current one with its covered pieces and "n%", later ones grey with a lock.
- **Save** `home.pictures`: `seen` (cleared count home already revealed) and `claimed` (finished pictures rewarded); -1 = not started. Started when the save loads (`services/app.ts`): a new player at 0, so the first win is revealed (a new player first sees home after level 1); an old save at its current progress, no replay of past levels, no reward for pictures "finished" before the update.
- **Art**: Codex Luna, one per chapter, brief `art/briefs/pictures.md`; the scaffold ships 6 samples (640 x 800 JPG, about 190 KB each). Each game draws its own world, same rules (full-bleed, details spread evenly, no text).

## 5. Meta system entry points

| Entry | Where | Unlock |
|---|---|---|
| Market (free gift, daily challenge, wheel, tasks also possible) | Frosted round buttons in the home left column (`side` in `home.json`; grey with a lock before unlock) | `open`, `features` in `home.json` |
| Shop (coins, bundles, Remove Ads, Restore purchases), gallery (progress pictures; collection instead when a game turns the album on), level select, leaderboard | Bottom tab bar, five tabs (`tabs` in `home.json`; no shop without IAP, no leaderboard without platform boards or the simulated board) | Shop from the start, others `features` / `open` |
| Play | Below the home showcase, level number on the button | From the start |
| Progress picture strip (replaced the milestone bar, #28) | Below the coin bar on home; tap opens the gallery | `pictures` in `home.json` (§4.15) |
| Settings | Top right on home and in level | From the start |
| Coins | Right of the avatar top-left on home (tap opens the shop); top right on sub-pages | From the start |
| Profile | Avatar top-left on home | From the start |

**New players go straight into a level**: only on the player's **very first** launch (save `opens` still 0), while progress is within level `directStart` in `game_ui.json` (inclusive) and a life is available, launching skips home and enters the current level. Every later launch opens on home, even if level 1 was not cleared (owner 2026-12-10). `opens` goes up by one before the first page shows; saves from before the field count as opened.

## 6. Economy

Coins are "not enough without ads, doubled with ads": an active player earns enough per day for one or two boosters; to use more, watch ads (shop coins, result doubling, boosters straight from ads). Run before and after changing coins, prices or rewards:

**The loop** (meta loop decision 2026-12-10, scaffold #31): play levels -> get stuck -> use a booster -> boosters cost coins -> coins run short -> watch an ad (x2, ad coins, ad booster, daily gift) or buy. Meta features only make players play more levels (progress picture, achievements, leaderboard, daily tasks) or give coins / ads a reason (market, lives, skins). Rewards are mostly boosters, coin rewards stay small, one free daily handout (the daily gift, itself an ad). Free gift page, wheel, weekly task tiers and the card album are off by default; the level chest is only on hard / super hard levels.

Sample numbers (`./run.sh eco-sim`, 10 wins a day, 2026-12-10): **without ads** ~305 coins a day (levels ~145, tasks ~57, daily challenge ~55, progress pictures ~50), about 2.9 boosters at in-level prices, plus ~5 free boosters (hard-level chests 2.5, daily challenge 1.5, pictures 1); a player who wins half the time and uses two boosters per loss needs ~11 a day and gets ~8, so ads or purchases pay for the rest. **With ads** (16 a day: result x2 every win, 5 ad coins, the daily gift) ~1,090 coins and ~8.5 free boosters: a surplus, paid for in ads. The output lists coins and boosters per source; check that no single free source dominates.

```bash
./run.sh eco-sim                 # daily earn, spend, ads watched
./run.sh eco-sim --no-ads        # platforms without ads (WeChat before ad approval)
./run.sh eco-sim --win=0.5       # a harder game
```

### 6.1 Purchases and Remove Ads (every game)

The product table is `iap.products` in `economy.json`, IDs matching both store consoles; prices use the store's local prices; products the store can't find aren't shown.

| Kind | Example | Type | Rules |
|---|---|---|---|
| Coin packs | `coins_s/m/l/xl` | Consumable | Gives coins; may be tagged "Best value" |
| Bundles | `pack_starter` (once only), `pack_tools` | Consumable | Coins + boosters |
| **Remove Ads** | `remove_ads` (`noAds: true`) | **Non-consumable** | One-time: no more interstitials or banners (the banner hides at once); rewarded video stays (player-initiated for rewards). The home entry and big shop card disappear once bought. "Restore purchases" sits at the bottom of the shop only (not in settings, owner 2026-12-10). Comes back with the cloud save after switching or reinstalling; without cloud save, via Restore purchases. Refunds aren't clawed back |

Delivery order: store reports payment -> delivery written to the **real save** (even while playtest or temporary saves are active) -> only after that is the transaction finished with the store; each order ID delivers once; unfinished transactions re-deliver at launch and on returning to foreground. When switching cloud saves, paid-for and unspent currency from the other save carries over (`docs/04` §6). In playtest builds (`playtest` in `game_ui.json`), if the store isn't connected a tap delivers without paying; release builds ignore this. Code `core/meta/iap.ts`, `wallet.ts`, `pages/store.ts`; wiring `docs/10` §5.3.

## 7. Ads

Master switch `ads.enabled` in `game.json`; buyers of Remove Ads (6.1) get no interstitials or banners, rewarded video stays; the UI decides whether watch-ad entries exist only by `hasCapability('ads')`: **if this build has ads, the entries are always there and always lit**, never hidden or greyed because no ad is loaded right now (if they only appeared once loaded, popups would often open before loading and lose "watch ad for x2"). If tapped before an ad is loaded, dim and spin for up to `waitSeconds` (8) s from `ads.json`; play as soon as it loads, otherwise say "No ad available" and keep the button for another try (`watchAd` in `ui/popups.ts`). Going to background or changing page while waiting voids it, no playback, no message; on return to foreground the time limit is checked first, and if exceeded it counts as a timeout, so nothing suddenly plays. Entries whose daily count is used up still grey out. Placements in `config/ads.json`:

| Placement | Type | Where |
|---|---|---|
| `rv_double_coin` | Rewarded | Result doubling; coin doubling in reward popups for wheel single and ten spins, task chests, daily challenge chests, collection prizes (in popups "Claim" left and smaller, "x2" right, big and bright). **Every coin reward must have it** |
| `rv_revive` | Rewarded | Revive (the revive popup has only this button; to decline tap the X at the top right, `docs/09` §9) |
| `rv_daily_retry` | Rewarded | Daily challenge retry |
| `rv_free_coin` | Rewarded | Shop coins, not enough coins (except when buying a booster, which gives the booster directly) |
| `rv_tool` | Rewarded | A booster for an ad: in the in-level buy popup when out of stock, on shop booster cards ("+1 by ad" beside the coin button, unlimited); when buying with coins but short, the main button of "not enough coins" is also this, giving that booster after the ad (coins that still can't buy it would waste the ad) |
| `rv_wheel` | Rewarded | Extra wheel spin |
| `rv_daily_gift` | Rewarded | Daily gift (claiming needs the ad) |
| `rv_life` | Rewarded | One life from the lives popup |
| `int_level_end` | Interstitial | When "Next" is tapped on the result (never on Home, owner 2026-12-11), capped by `interstitial` in `ads.json`: **from level 10** (before that is onboarding, learning mechanics, first losses, when interstitials drive players away most), at least 90 s and 2 levels apart, not right after a rewarded video (`Meta.shouldShowInterstitial`); counts only when actually shown; if nothing is loaded, move on without a waiting overlay (and nudge a load); if it took too long and later turned out shown, it still counts |
| `bn_result` | Banner | Bottom of the result page and pause popup, **from level 6** (`banner.minLevel` in `ads.json`, `Meta.shouldShowBanner`); only when loaded and it fits, no empty space otherwise (`ui/banner.ts`, `docs/04` §5); never in the in-level play area or on home |

**No ads in the first levels**: levels 1-5 have no automatic ads, banners on the result page and pause popup from level 6, interstitials only from level 10. Rewarded video is player-initiated and always available. Starting too late means most players leave before seeing any ad and early revenue is zero; too early drives them away. All numbers are in `ads.json`; new games shift them to their own onboarding.

Rewarded video always goes through `watchAd(placement)` in `ui/popups.ts`, rewarding only after completion, waiting however long it takes (`docs/04` §5). The debug platform shows a simulated ad page (complete / close early / load failure).
