---
name: New game checklist
about: First thing for every new game (./run.sh setup-issue) - every scaffold placeholder to replace and every must-do before release; tick each item when done
title: New game checklist - scaffold replacements and release must-dos
labels: setup
---

<!--
How to use (CLAUDE.md hard rule 16):
- Right after creating the new repo, run `./run.sh setup-issue` and note the issue number.
- Tick an item as soon as it is done (committed / merged / verified), never in batches:
  `./run.sh setup-tick <issue> <codes...>` (e.g. A1 A2). `./run.sh setup-left <issue>` lists what is left.
- Items that are really not done (an optOut the owner approved, no WeChat build):
  `./run.sh setup-tick <issue> <code> --na "<reason>"` ticks it, strikes it through and records the reason.
- Every progress report says how many items are still open. No release build or store submission until every item
  is ticked; close the issue only when all are ticked.
-->

Each item says where to change it and which doc to follow. All items must be ticked before submitting to the stores.

## A. Identity (step 1, docs/00)

- [ ] **A1** Code name: `game.json` `codeName`; `PREFIX` in `platform/platform{Debug,Wechat,Native}.ts`; `name` in `client/package.json` and `client/build-config/*.json`
- [ ] **A2** Game name in 18 languages: `game.json` `name` (local naming, not literal); string `BOOT_NAME`
- [ ] **A3** Package ids: `game.json` `ios.bundleId`, `android.packageName` (no `com.example`)
- [ ] **A4** App Store IAP id prefix: `game.json` `ios.iapPrefix` (`<codename>.`)
- [ ] **A5** Version: `game.json` `version`, `build`, `ios.build`
- [ ] **A6** `CLAUDE.md` top section (name, code name, one-line gameplay) and `README.md` rewritten for the game
- [ ] **A7** `./run.sh native-apply` run and committed

## B. Gameplay and levels (steps 2-4)

- [ ] **B1** Gameplay written in `docs/01` sections 1-3 and **confirmed by the owner**
- [ ] **B2** Gameplay code + unit tests; the scaffold sample gameplay (tile match) fully removed
- [ ] **B3** Levels: plan for the first 50, levels 1-10 generated for launch (the rest published after launch, `docs/15`), `./run.sh level-verify` passes (`docs/02`, `docs/11`)
- [ ] **B6** Online levels (games with level files, `docs/15`): `game.json` `onlineLevels` on (`rules` 1, `bundled` 10), level files loaded through `App.levels`, total from `App.levels.total()`, past-the-total behaviour in `docs/01`; levels published with `./run.sh level-publish` and the live manifest checked (`--status`); web build on a fresh profile shows the published total
- [ ] **B4** Recording URL params work (`autoplay`, `level`, `lang`, `real`, `fast`, `play`), the robot reaches late levels; games with skins/themes have params to put them on (`docs/14` §2.1)
- [ ] **B5** Numbers proposed with `./run.sh eco-sim` and **confirmed by the owner**: `economy.json`, `config/home.json`, `levels.json`, `ads.json`

## C. Art: replace every scaffold placeholder (step 5, docs/03)

- [ ] **C1** Style anchor `art/style/anchor.png` (owner picks from samples)
- [ ] **C2** App icon `art/approved/logo/logo_1024.png` -> `./run.sh native-icons`
- [ ] **C3** Loading screen background and logo: `client/assets/boot/bg.jpg`, `logo.png`
- [ ] **C4** Backgrounds: `resources/ui/bg/home.jpg`, `page.jpg`, `chapter_<id>.jpg`
- [ ] **C5** Tab bar and home side-key icons: `resources/ui/clay/ic_*.png` (scaffold ships Animal Out's)
- [ ] **C6** Avatars: `resources/ui/avatar/*.png` + `config/home.json` `avatars` (scaffold ships Animal Out's animals)
- [ ] **C7** Collection cards / board pieces: `resources/card/c01..c30.png` + `config/cards.json` + strings `CARD_*`
- [ ] **C8** Coin, chest, card back, skill, level-kind icons: `resources/ui/icon/*` (redraw what does not fit the theme)
- [ ] **C9** Home showcase: `game/homeShow.ts`, `game_ui.json` `homeDeco`; result-screen characters
- [ ] **C10** Achievement and leaderboard icons: `store/achievements/*.png`, `store/leaderboards/*.png` (scaffold ships Animal Out's)
- [ ] **C11** Studio splash registered as Cocos custom splash (`studio/README.md`)
- [ ] **C12** All packed images ran through `./run.sh art-compress` and `./run.sh meta`
- [ ] **C13** Level path pictures `resources/ui/map/*.png` + `home.json` `map` colours, and the result title letters / background `resources/ui/win/*` (scaffold ships Animal Out's farm; keep only if they fit the theme)

## D. Copy

- [ ] **D1** `i18n/strings.csv` in 18 languages (name, rules, tools, cards, tasks) written the local casual-game way; `node client/tools/i18n.mjs`, `./run.sh font-subset`
- [ ] **D2** No scaffold or Animal Out wording left (animals, cows, farm... unless the new game has them)

## E. Ads (required, docs/01 §7, docs/10 §5)

- [ ] **E1** Two AdMob apps (iOS, Android) created; `game.json` `ios.admobAppId`, `android.admobAppId` filled (no `ca-app-pub-3940256099942544`)
- [ ] **E2** Six ad units (rewarded, interstitial, banner per platform) in `game.json` `ads.ios`, `ads.android`; `ads.test` keeps Google's test units
- [ ] **E3** AdMob EU consent (GDPR) message published with the new apps ticked
- [ ] **E4** Mediation (Unity Ads) set up per `docs/06` §4
- [ ] **E5** `app-ads.txt` at the root of `littlejoy.dev` has this publisher's lines; both stores' developer website is `https://littlejoy.dev`
- [ ] **E6** After the listing is public: AdMob app linked to the store, app-ads.txt shows "verified"
- [ ] **E7** Interstitial pacing in `config/ads.json` tuned to the game's level rhythm; every coin reward can be doubled by an ad

## F. Analytics and crash reports (required)

- [ ] **F1** Firebase project created, both config files in `firebase/` (`docs/10` §5.1)
- [ ] **F2** GA4 dimensions and metrics registered (`docs/05` §7 table); gameplay-specific events added
- [ ] **F3** A store-installed build shows `first_open` and `level_start` in Firebase

## G. Save, cloud save, leaderboards, achievements (required)

- [ ] **G1** Android: Play Games Services seven steps, `game.json` `android.playGamesProjectId` filled (`docs/06` §4)
- [ ] **G2** Leaderboards and achievements created in both consoles per `store/game-services.md`; ids in `game.json` `ios.gameCenter`, `android.playGames`; `./run.sh native-apply`
- [ ] **G3** Cloud save verified on device: uninstall/reinstall restores progress (iOS TestFlight, Android internal testing)
- [ ] **G4** Leaderboards and achievements verified with a store-installed build

## H. IAP (required, incl. paid remove-ads and restore purchases)

- [ ] **H1** Products and prices set (`economy.json` `iap.products`), **confirmed by the owner**
- [ ] **H2** Products created in both stores (remove-ads: Android one-time, iOS non-consumable) with names/descriptions in every language; listed in `store/listing.md`
- [ ] **H3** Paid apps agreement, banking and tax active (owner provides the details)
- [ ] **H4** Sandbox purchase of each: delivered; killed right after paying -> redelivered exactly once; remove-ads takes effect at once; restore works after reinstall
- [ ] **H5** `game_ui.json` `playtest` is `false`

## I. Privacy and compliance

- [ ] **I1** Privacy policy page written, `game.json` `privacyPolicy` filled, matches what is collected
- [ ] **I2** Store data-collection / tracking / ads declarations match the build; game playable after declining ATT on iOS
- [ ] **I3** Every random paid content has an odds ("Probability") page
- [ ] **I4** `game.json` `optOut` only holds items the owner agreed to drop, each with a reason; otherwise all empty
- [ ] **I5** Not available in mainland China: both stores exclude mainland China (Google Play production: all countries except China)

## J. Store images and store video (docs/13, docs/14 §8)

- [ ] **J1** In-game screenshot from the phone saved as reference `store/refs/ref_game.jpg`
- [ ] **J2** Scene briefs in `store/briefs/scenes/` (common + one per image), `store/gen.sh` run (Astra ultra), **approved by the owner**
- [ ] **J3** Headlines in `store/captions.csv`; English `store/caption.sh en` first and **approved by the owner**; the other 17 languages from the English finals, every word checked
- [ ] **J4** `python3 tools/store/export.py` exported every size (1206x2622, 1320x2868, 1080x1920, feature graphic 1024x500)
- [ ] **J5** Store video (pure animation + English voice-over; App Store 886x1920, Google Play 1080x1920 via YouTube) - when the owner asks

## K. ASO and store copy (docs/13 §4)

- [ ] **K1** Per market: peer games found, their names/subtitles collected, shared genre words taken, each word checked against search hints; peers and words recorded in `store/listing.md`
- [ ] **K2** Name (game name + genre words), subtitle, short and full description, App Store keywords in 18 languages; `python3 tools/store/check_listing.py` passes
- [ ] **K3** Review notes and release notes written; App Store es-MX and Google Play es-419 / zh-HK filled
- [ ] **K4** Category, tags (5 on Google Play), developer website and contact filled
- [ ] **K5** Discord: the game's tag added to the studio server's #bug-reports and #suggestions forums; the Settings "Discord" button opens `https://littlejoy.dev/discord` on the Android test phone (hidden on WeChat)

## L. Build and submit (step 8, docs/06 §6)

- [ ] **L1** `game.json` has no TODO, empty value or Google sample id left (`ios.team`, AdMob, ad units, privacy policy...; `wechat.*` may stay empty without a WeChat build)
- [ ] **L2** `./package.sh` builds IPA and AAB without a missing-item stop; iOS archive launched once on a device, AAB installed with bundletool and checked
- [ ] **L3** Every screen reviewed from Android device screenshots (`docs/09` §10, `docs/08` §3), accepted by the owner
- [ ] **L4** `docs/06` §6 pre-submission checklist done; `docs/12` §3-6 read
- [ ] **L5** Submitted to both stores
