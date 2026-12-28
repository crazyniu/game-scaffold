# 01 Gameplay and meta systems

"What every game ships with" is in `docs/00`. This doc has two halves:

- **§1-3 are a template**: the new game's core gameplay goes here (replace the sample description at kickoff).
- **§4-7 are the scaffold's built-in meta systems**: coins, boosters, progress chests, daily gift, free gifts, market, combos, level types, platform boards, ads. Rule code lives in `client/assets/scripts/core/meta/` (pure logic, unit tested), all numbers in `client/assets/resources/config/economy.json`. **New games reuse them and only tune numbers**; to change a rule, change it here first, then code and tests, in the same commit.
- **Taken out on 2026-12-24** (owner: 「底座里面，我们现在没用的那些代码要删了」, no live game shows them): lives, level chest, daily tasks, wheel, card collection, daily challenge, in-game leaderboard and achievements pages, avatars and the Profile page, the old booster shop, the WeChat build. The last commit that has them is the tag `before-cleanup-2026-12-24`. Their section numbers below are not used again.

## 0. Design principles (genre consensus; the scaffold's choices follow these)

1. **Understood at a glance**: rules fit in one sentence; the first three levels need no reading.
2. **Hard in decisions, not reflexes**: difficulty comes from "which to tap first"; timers only on hard levels.
3. **Clear losses**: on failure tell the player why (tray full / time up) and offer a watch-ad revive.
4. **Juicy**: every tap has feedback (scale, sound, vibration), the higher the combo the busier the screen (§4.10), wins are celebrated. Animations never block input.
5. **Pacing**: all mechanics within the first 20 levels, flat difficulty from level 41; first 5 levels are tutorial, from level 6 difficulty has only 5 tiers (relaxed, normal, hard, very hard, super hard), all 5 appear within levels 5-50, no relaxed after 50, harder tiers more frequent later; later levels are pattern swaps of each tier's templates (`docs/02` §5.9).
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

What moves, how taps / hits / failures look. What the scaffold already has (top row with coins, combo strip and "+N", holding tray, booster bar, full-screen combo, hard-level banner, win celebration, hint ring, tutorial finger) is in `docs/09` §8; don't rewrite it.

## 4. Meta systems (built into the scaffold)

Each item lists: rules, where the numbers are, where the code is. Player-facing names follow `i18n/strings.csv`.

### 4.1 Coins

The only currency. Sources: level wins (`levelCoins` / hard `challengeCoins` / super hard `bossCoins`), combos (`combo`), progress chests (`milestones`, 4.5), daily gift, free gifts (when on), watch-ad coins on the market page (`freeCoin.amount` x `freeCoin.daily` per day), watch an ad for x`winAdTimes` (default 4) of the level's coins on the result page, watch-ad doubling in reward popups, purchases (6.1). Uses: boosters (`toolPrice` in the level, bundles on the market page). The top bar shows at most 9999. Code: `core/meta/meta.ts`, `settle.ts`; all coin spending and item use goes through `core/meta/wallet.ts` (tracks how much purchased currency remains, so cloud-save switches don't lose it, `docs/04` §6); UI spending always uses `spend()` in `ui/popups.ts` (opens "not enough coins" automatically; when buying a single item pass `AdItem` so the popup's watch-ad gives that item directly).

Replays of cleared levels pay like a first clear, without a daily limit (`replay.rewardedPerDay: -1`, owner 2026-12-12 as in Animal Out; a positive number caps the paid replays per day, after that the result page says so and offers no ad). Progress chests and boosters unlocks only come with the first clear.

### 4.3 Boosters

`skills.order` lists them (sample: undo, hint, shuffle); each unlocks at level `features.skill_<id>` and grants `skills.grantOnUnlock` on unlock. Use order: all free before level `skills.freeAllUntil` (at most `toolMaxFree` per kind per level, per-booster `toolMaxFreeById`) -> first use per level free until level `skills.freeLevelUntil` -> `skills.freeDaily` free uses per day, all kinds together (1, not one of each) -> inventory -> otherwise the buy popup (coins `toolPrice` or watch an ad for one). The first time level `skills.gift.after` is passed, a gift (each unlocked booster x `gift.count`); its text (`GIFT_LINE`) says what is true from then on: one free use a day, more from the pack, for coins or at the market. No interstitial follows on the same page. No cost when it has no effect (`flow.hasEffect` returns a hint string). A new booster's forced tutorial begins when the pieces of the level have come in (`gameView.moving`), never over a board that nobody has seen yet. Its use consumes the one granted on unlock: from inventory, not the daily free use; if inventory is empty it's free (`Skills.useForTutorial`; the normal order would burn the daily free use and keep the gift, leaving no free use when the player wants one that day). Code `core/meta/skills.ts`, effects in `useSkill` in `game/flow.ts`.

### 4.4 Stars: an option, off by default

The scaffold has none (owner 2026-12-12: "no star rating; coins are the only thing in the whole system"). A game that wants them writes `stars` into `economy.json` (type in `core/config.ts`; rules `core/play/stars.ts`):

```json
"stars": { "wrong": { "three": 2, "two": 6 }, "coins": { "three": 0.5, "two": 0.2 } }
```

Up to `wrong.three` mistakes = 3 stars, up to `wrong.two` = 2, else 1; `coins` = what they add to the level's base coins. What a mistake is, the game says (`Flow.settleWin`; the sample: boosters used). The result page then shows three stars over the title, landing one after the other, and the save keeps the best of every level (`starLine`, one digit a level). Nothing else in the scaffold shows them. Old saves may hold a `stars` table; it is only read to recover a lost level number (`PlayerData.load`).

### 4.5 Progress chests

The first clear of each level in `milestones.levels` gives `milestones.coins` (`core/meta/milestones.ts`, paid in `settle.ts`). The result page shows a bar "n/need" to the next chest with "Reward in N levels" ("+coins" on the chest level itself, chest drawn open); the level path puts a chest beside those stops until they are cleared. Past the last listed level there are no more chests.

### 4.6 Daily gift, free gift, market (home extras, moved from Animal Out 2026-12-10)

Scaffold default: daily gift and market on; **the free gift page is off** (`side` in `home.json` without `gift`; meta loop decision 2026-12-10, scaffold #31: same job as the daily gift, three more free handouts a day). Games that want it add `gift` back to `side`.

All numbers in `config/home.json`; each of the three stands alone, rules and page (pure logic, unit tested): `core/meta/dailyGift.ts` + `pages/dailyGift.ts`, `core/meta/freeGifts.ts` + `pages/gifts.ts`, `core/meta/market.ts` + `pages/market.ts`. What they share (red dots, unlock state, how a reward is drawn, the page's frame) is `core/meta/reward.ts` and `pages/side.ts`; layouts in `docs/09` §7. **Gift and market are full pages, the daily gift is a popup** (Animal Out owner 2026-12-07: features are full pages; one-shot claims are popups). Rewards show the "You got" popup (`rewardPopup`); lacking coins shows "not enough coins".

- **Unlock**: `open` in `home.json` (sample: daily gift level 3, gift level 5, market level 8, counted by the next level to play in the save). **Test builds (with cheats) unlock everything**, no need to reach the level. Locked entry buttons stay in place, icon greyed, a small lock bottom-right; tapping says "N more levels to unlock" (`H_LOCK_LEFT`; "level N" alone confuses players).
- **Red dots**: when a gift can still be opened today or the market hasn't been viewed today; they show on home's keys.
- **Daily gift** (owner 2026-12-10: **replaces the 7-day sign-in in every game**, no sign-in key on home): a popup, no entry key.
  - **When**: pops by itself **at most once per app launch** (owner 2026-12-10 evening: "pop once; claimed, no more popping; closed without the ad, it comes back only on a real app restart, not when going back to home"): the first home arrival of the launch where it is claimable (after unlock; not while another popup is open, during robot play or a new-feature guide, which push it to a later arrival of the same launch). Later home arrivals and returning from background don't pop it again.
  - **No daily limit in builds with ads** (`dailyGiftEveryLaunch`, default on; owner 2026-12-10: "don't limit it, leave the bug on purpose: every app restart pops it again, since it can only be claimed with an ad"): after a claim it does not pop again in that launch, but every app restart makes it claimable again, each claim another rewarded ad, each with its own combo draw. Builds without ads (free claim) and games that turn the switch off: once a day.
  - **Claiming needs a rewarded ad** (`rv_daily_gift`): one yellow video "Claim" button, the only one, breathing. Builds without ads (`hasCapability('ads')` false) show a green "Claim" that gives it directly. Closing with the X claims nothing; it pops again next time home is shown.
  - **Rewards**: rolled from the ranges in `home.dailyGift`: `coins` [least, most] in steps of `coinStep`, `boosters` different ones, `each` [least, most] of each. The date and the claim number of the day are the seed, so reopening the popup shows the same combo and only a new claim gets a new draw. The sample: 200-500 coins and two boosters, 1-2 of each. No x2 on top (the ad is already the price).
  - Popup: gift box with a glow, gold card with the combo, a small grey "Once a day" only in once-a-day mode, the button (`docs/09` §7).
- **Free gifts**: a set of `gift.count` cards (six in the sample), each drawn from the weighted templates `gift.cards` and shown open (no lottery); taken in any order, one ad each (`rv_gift`); builds without ads claim directly. "Refresh" below brings a new set for an ad (`rv_gift_refresh`). Coins received can still be doubled with another ad.
- **Market**: one row per booster, one column per pack (`home.market.packs`: n and its discount `off`; the sample x1, x3 10% off, x9 20% off). **The price is n x `toolPrice` of `economy.json`**, the same booster never costs two prices. Restocks daily at midnight, rotating which cell is on sale (`sale` = share of the price paid). Each cell can be bought once a day, then stamped "Sold"; watch an ad to restock (`rv_market_refresh`, `rerolls` per day). Above the goods: watch an ad for coins (`freeCoin`, sharing its count with the "not enough coins" popup). Goods are picked with today's date as seed, so the same day shows the same goods; if the goods list changes, today's selection is redone from the new list.
- **Across midnight**: the daily gift and gifts claim by the date at the moment of tapping (after the ad), and must be the combo / cell drawn on screen (`expect` in each `claim` / `open` / `buy`); mismatches give nothing and redraw for today; nor after switching to a cloud save. Open popups and pages redraw for the new day across midnight (date checked every second).
- **Save**: `signin: {count, lastDay, claims}` = days the daily gift was claimed (days, not claims), the last day, claims on that day (old key from the sign-in, kept so existing saves and the `signin_7` achievement carry on; old `doubledDay` / `home.signinAsk` fields in saves are ignored), `home: {gift, market, stats, achieved}` (`core/meta/save.ts`); boosters in `tools`.

### 4.10 Combos

Each "hit" in a level (sample: clearing a set) counts one; hits within `combo.windowSeconds` s chain. Counting starts at `combo.startAt`, four tiers `combo.tiers` (tier copy `UI_COMBO_T1..4`), coins per hit (capped per level at `maxCoinsPerLevel`), and the result adds `bestBonus` for the best combo. Shown by the strip under the coin pill and "+N" beside it (`docs/09` §8). Code `core/meta/combo.ts`.

### 4.12 Level types, chapters, feature unlocks

- Normal, hard (every `hardEvery` levels from `hardFrom`), super hard (every `bossEvery`), in `config/levels.json`; looks in `game/levelKind.ts` (top-bar badge, start banner, level-select colour, Play-button badge, result page).
- Chapters of 50 levels (`chapters` in `economy.json`: id, first level 1, 51, 101...): the level select lists them as cards and opens one as a page with its levels in a grid (owner 2026-12-18, `docs/09` §7); the level's background and the card are `bg/chapter_<picture>.jpg`, the pictures taken in turn (`game_ui.json` `chapterPictures`); name `CHAPTER_N` ("Chapter 7").
- Past the total level count, the second half loops (`Meta.levelFile`); the level select keeps adding chapters with the level number.
- Unlock levels: each booster in `features` in `economy.json`; daily gift, free gifts and market in `open` in `home.json`. Locked entries are grey + lock, tapping says how many levels are left.
- After `easeAfterFails` losses in a row on the same level, one tier easier (sample: one pattern fewer). The loss streak only counts the progress level: replaying old levels, won or lost, doesn't touch it (otherwise one old-level game would wipe the earned downgrade on the stuck level); it clears only when that level is passed (`Meta.failProgress`).

### 4.13 Settings and saves

Settings: music, sound, vibration, language (`docs/10` §8), privacy policy, privacy options, and in the last line the version and "Licenses" (`docs/09` §9). Restore purchases is only at the bottom of the shop, not in settings (owner 2026-12-10: rarely used, and the shop already has it). A win is settled and saved the moment the last move lands; the celebration only changes pages afterwards.

**A level half played goes on** where it was, after a kill, a reload or a walk to Home: every move writes the attempt into the save (`save.round`, `core/play/round.ts`), pieces, used boosters, combo and clock with it. Leaving is no failed try; Retry is one, and so is starting another level after moves were made. If the level's content has changed since (an online fix) or its board can't be read, the level starts anew, no failed try, and the boosters used in it come back. Robot play starts every level anew. The game supplies how its board is kept and opened (`core/demo/snapshot.ts` in the sample).

Save structure `core/meta/save.ts` + `playerData.ts`: key moments (wins, spending, rewards) write locally at once; on load a wrong version starts a new save, missing fields get defaults, wrong-typed fields are fixed, fields it does not know stay in the save untouched (`docs/04` §6; no migrations during development).

### 4.14 Platform leaderboards and achievements (optional, no page in the game)

A game without them builds and passes its audit; nothing asks the player to sign in because of them. A game that wants them creates the boards and achievements in both consoles (`store/game-services.md`) and puts the ids into `ios.gameCenter` and `android.playGames` in `game.json`. From then on store builds send scores and achievements by themselves; the players see them in Google's and Apple's own places. The game itself shows no page, no entry, no medal and no toast of its own (owner 2026-12-24: 「排行榜相关的代码可以留着，但是UI就不要保留了」).

All data lives on the platform (Play Games Services, Game Center), no own server. Rules `core/meta/rank.ts`, `achievements.ts`; sending `game/honors.ts`; reading `services/rank.ts`; lists and week in `config/home.json`.

| Board | Score | Reset |
|---|---|---|
| Levels `level` | Levels passed (save `level − 1`) | Never |
| This week `week` | Main counter accumulated by wins this week (sample: tiles cleared; `released` in `Honors.afterWin`) | Weekly |

- **Only wins count** (like coins: quitting doesn't), replays that give no coins don't count; robot play and temporary trial saves neither count nor submit. Save `home.stats`: counted in every game, with or without boards, so a game that gets boards later starts with the real numbers.
- **The week starts Sunday 07:00 UTC** (`rank.weekStartUtcHour`): Play Games' weekly board rolls over at Saturday midnight Pacific; the local rollover may be earlier than the platform's, never later; the iOS weekly board is created in the console as a recurring board starting at this moment, every 7 days.
- **When scores go up**: after a win is settled, both boards' current values; once more on reaching home after launch. Failed submissions are kept natively (highest per board); a weekly score expires after its week.
- **Only store builds talk to the platform**: test and store builds share a package name, so cheat-inflated scores must not reach real boards.
- **Achievements** (`achievements.list`, one list for both platforms): kinds are levels passed `level`, accumulated main counter `released`, flawless win `clean` (counted from level `cleanFrom`), best combo `combo`, days the daily gift was claimed `signin`, booster used `tool`. Measurable ones report progress; a finished one shows the platform's own banner. Apple achievements can't be deleted after launch: only add, never change IDs. Names in 18 languages `store/achievement-names.csv`, console descriptions and points `store/achievements.csv`, icons by `tools/store/achievements.py` (each game draws its own); `client/tests/rank.test.ts` checks that lists and files match.

**Leaderboard without UI** (owner 2026-12-24: 「保留代码的目的是为了以后万一哪个游戏火的话，我们能拿到数据对接UI。」). `services/rank.ts` reads the platform's boards for a page some game may want one day. Nobody calls it today and it does nothing by itself: no reading, no sign-in window.

| Call | Gives |
|---|---|
| `available(App.platform)` | Does this build have boards: a store build of a game with ids. A page and its entry may show only then |
| `read(App.platform, 'level' \| 'week', top)` | `{ status, rows, me, stale }`: up to 100 places from the first down, each `{ rank, name, score, me }`; `me` = the player's own place, also when it is below the rows, `null` = not on the board yet. Never throws |
| `signIn(App.platform)` | The platform's own sign-in window; `true` = signed in. Only from a key the player taps |
| `own(App.save.data, board, Date.now(), App.config.home.rank)` | The score as this device counts it, for the row shown while signed out or offline |

| `status` | Means | A page shows |
|---|---|---|
| `ok` | Read; `rows` may be empty (nobody is on the board yet) | The rows, and `me` below them when it is not among them |
| `signed_out` | No Play Games / Game Center account signed in | A "Sign in" key that calls `signIn`, then `read` again |
| `offline` | No connection | "No connection" and a key to try again |
| `error` | Anything else: wrong id, limit reached, no answer within 20 s | The same as offline |
| `none` | This game or this build has no such board; nothing was asked | No page at all |

- `level` is read as the all-time board. `week` is this week: on Android the platform's weekly view of the same board, on iOS the recurring board's present week (empty before its first period has started).
- `stale: true` (Android only): the rows come from the phone's cache; show them and read again later.
- Names are the players' Play Games / Game Center names as the platform gives them; no pictures of players are read. Whoever hides their profile is missing or nameless.
- Ids needed: `leaderboards.level` and `leaderboards.week` under `ios.gameCenter` and `android.playGames` in `game.json`; on Android also `playGamesProjectId` (cloud save has it already). Test and web builds always answer `none`: a page is laid out against rows of its own test code.
- To connect a page: picture and owner's "定版" first (`docs/08`), then a page in `pages/` that calls `read` when it opens and on its two tabs, an entry that asks `available`, the unlock level in `open` in `home.json`, texts in `i18n/strings.csv`. The old page, its simulated board and avatars are in the tag `before-cleanup-2026-12-24` (`pages/rank.ts`).
- **Not tried on a device** since the page went out: the reading was moved over from the code that Animal Out ships and checked by unit tests and compilers only. The first game that connects a page tries it with a store-installed build of both platforms (`docs/06` §6).

## 5. Meta system entry points

| Entry | Where | Unlock |
|---|---|---|
| Market (free gifts also possible) | Shortcuts in home's left column (`side` in `home.json`; grey with a lock before unlock; `docs/09` §6) | `open` in `home.json` |
| Shop (coins, bundles, Remove Ads, Restore purchases) | Shortcut in home's right column (`pages` in `home.json`; no shop without IAP) | From the start |
| Chapters and levels | The chapter bar over Play; no tab bar (owner 2026-12-18) | From the start |
| Play | Below the home showcase, level number on the button | From the start |
| Settings | Top right on home and in level | From the start |
| Coins | Top left on home (tap opens the shop); top right on sub-pages | From the start |

**New players go straight into a level**: only on the player's **very first** launch (save `opens` still 0), while progress is within level `directStart` in `game_ui.json` (inclusive), launching skips home and enters the current level. Every later launch opens on home, even if level 1 was not cleared (owner 2026-12-10). `opens` goes up by one before the first page shows; saves from before the field count as opened.

## 6. Economy

Coins are "not enough without ads, doubled with ads": an active player earns enough per day for one or two boosters; to use more, watch ads (shop coins, result doubling, boosters straight from ads). Run before and after changing coins, prices or rewards:

**The loop** (meta loop decision 2026-12-10, scaffold #31): play levels -> get stuck -> use a booster -> boosters cost coins -> coins run short -> watch an ad (x2, ad coins, ad booster, daily gift) or buy. Meta features only make players play more levels or give coins / ads a reason (market, skins). Rewards are mostly boosters, coin rewards stay small, one free daily handout (the daily gift, itself an ad). The free gift page is off by default.

Sample numbers (`./run.sh eco-sim`, 10 wins a day, 2026-12-24): **without ads** ~165 coins a day from levels, about 1.5 boosters at in-level prices; a player using ~5 boosters a day is far short, so ads or purchases pay for the rest. **With ads** (16 a day: result x2 every win, 5 ad coins, the daily gift) ~946 coins and ~3.4 free boosters: a surplus, paid for in ads. The output lists coins and boosters per source; check that no single free source dominates.

```bash
./run.sh eco-sim                 # daily earn, spend, ads watched
./run.sh eco-sim --no-ads        # a build without ads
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
| `rv_double_coin` | Rewarded | Result doubling; coin doubling in reward popups (free gifts, market goods in coins) (in popups "Claim" left and smaller, "x2" right, big and bright). **Every coin reward must have it** |
| `rv_revive` | Rewarded | Revive (the revive popup has only this button; to decline tap the X at the top right, `docs/09` §9) |
| `rv_free_coin` | Rewarded | Coins on the market page, not enough coins (except when buying a booster, which gives the booster directly) |
| `rv_tool` | Rewarded | A booster for an ad: in the in-level buy popup when out of stock; when buying with coins but short, the main button of "not enough coins" is also this, giving that booster after the ad (coins that still can't buy it would waste the ad) |
| `rv_daily_gift` | Rewarded | Daily gift (claiming needs the ad) |
| `rv_market_refresh` | Rewarded | Restock of the market, `rerolls` a day |
| `rv_gift`, `rv_gift_refresh` | Rewarded | Free gifts page (off by default): one card, a new set |
| `int_level_end` | Interstitial | When "Next" is tapped on the result (never on the way home, owner 2026-12-11), capped by `interstitial` in `ads.json`: **from level 10** (before that is onboarding, learning mechanics, first losses, when interstitials drive players away most), at least 90 s and 2 levels apart, not right after a rewarded video (`Meta.shouldShowInterstitial`), **not after a level played again** (`Flow.afterResult`); counts only when actually shown; if nothing is loaded, move on without a waiting overlay (and nudge a load); if one is loaded, the result page fades out on a locked screen and the ad comes when it is gone, `leadSeconds` (0.6 s) after the tap, so no finger still tapping "Next" lands on it (no spinner, no words, owner 2026-12-23); going to the background meanwhile = no ad, and the next level starts only when the player is back; if it took too long and later turned out shown, it still counts |
| `bn_result` | Banner | Bottom of the result page and pause popup, **from level 6** (`banner.minLevel` in `ads.json`, `Meta.shouldShowBanner`); only when loaded and it fits, no empty space otherwise (`ui/banner.ts`, `docs/04` §5); never in the in-level play area or on home |

**No ads in the first levels**: levels 1-5 have no automatic ads, banners on the result page and pause popup from level 6, interstitials only from level 10. Rewarded video is player-initiated and always available. Starting too late means most players leave before seeing any ad and early revenue is zero; too early drives them away. All numbers are in `ads.json`; new games shift them to their own onboarding.

Rewarded video always goes through `watchAd(placement)` in `ui/popups.ts`, rewarding only after completion, waiting however long it takes (`docs/04` §5). The debug platform shows a simulated ad page (complete / close early / load failure).
