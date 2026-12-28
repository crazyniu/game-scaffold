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
- Items that are really not done (an optOut the owner approved, no platform boards):
  `./run.sh setup-tick <issue> <code> --na "<reason>"` ticks it, strikes it through and records the reason.
- Every progress report says how many items are still open. A release build starts when only section L is
  open, a submission when only L5 is (`setup-left` does not count "After launch"); close the issue when the After launch items are done too.
- Finished = everything above "After launch" is ticked, by yourself, without being told (docs/16 §6). Only two things are the owner's:
  playing the build on the iPhone (L3) and the yes to submit (L5). Known console boxes are ticked without asking (docs/16 §4).
- Fast path (docs/16): one agent does the whole game, consoles are set up on day one beside the art, the owner signs off
  three concept images instead of every page.
-->

Each item says where to change it and which doc to follow. Everything above "After launch" must be ticked before submitting to the stores.
The base is proven (owner 2026-12-14): no test probes, screenshot tests or payment tests of the scaffold's features, only parameters replaced (`docs/06` §6); ads are AdMob alone at launch, no mediation.
Not on this list (owner 2026-12-17/18, dropped after two launches): sandbox purchase tests, cloud-save and analytics checks on a device, mediation; the paid apps agreement, banking and tax (account-level, already active); the privacy policy (the studio's one page, already in `game.json`); a store video (made only when the owner asks for it).
No item is a device test (owner 2026-12-20): ATT decline, iOS archive startup, store-installed leaderboard, cloud-save or purchase runs are never per-game work; base features are device-checked only in the scaffold PR that changes them (`docs/06` §6). The phone is used for the owner's test build (L3) only.

## A. Identity (step 1, docs/00)

- [ ] **A1** Code name: `game.json` `codeName`; `PREFIX` in `platform/platform{Debug,Native}.ts`; `name` in `client/package.json` and `client/build-config/*.json`
- [ ] **A2** Demand checked before the name and theme were fixed (`tools/store/aso.py demand`, `docs/17` §2); game name in 18 languages: `game.json` `name` (local naming, not literal)
- [ ] **A3** Package ids: `game.json` `ios.bundleId`, `android.packageName` (no `com.example`)
- [ ] **A4** App Store IAP id prefix: `game.json` `ios.iapPrefix` (`<codename>.`)
- [ ] **A5** Version: `game.json` `version`, `build`, `ios.build`
- [ ] **A6** `CLAUDE.md` top section (name, code name, one-line gameplay) and `README.md` rewritten for the game
- [ ] **A7** `./run.sh native-apply` run and committed
- [ ] **A10** Backup on the owner's external drive as soon as the files exist: upload key and password, Firebase files, `game.local.json`, console notes and ids; the game first gets its line in the backup tool's table (`docs/06` §6.1)

## B. Gameplay and levels (steps 2-4)

- [ ] **B1** Gameplay written in `docs/01` sections 1-3 and **confirmed by the owner**
- [ ] **B2** Gameplay code + unit tests; the scaffold sample gameplay (tile match) fully removed
- [ ] **B3** Levels: plan for the first 50, levels 1-10 generated for launch (the rest published after launch, `docs/15`), `./run.sh level-verify` passes (`docs/02`, `docs/11`)
- [ ] **B6** Online levels (games with level files, `docs/15`): `game.json` `onlineLevels` on (`rules` 1, `bundled` 10), level files loaded through `App.levels`, total from `App.levels.total()`, past-the-total behaviour in `docs/01`; levels published with `./run.sh level-publish` and the live manifest checked (`--status`); web build on a fresh profile shows the published total
- [ ] **B4** Recording URL params work (`autoplay`, `level`, `lang`, `real`, `fast`, `play`), the robot reaches late levels; games with skins/themes have params to put them on (`docs/14` §2.1)
- [ ] **B5** Numbers proposed with `./run.sh eco-sim` and **confirmed by the owner**: `economy.json`, `config/home.json`, `levels.json`, `ads.json`

## C. Art: replace every scaffold placeholder (step 5, docs/03)

- [ ] **C1** Three concept images (home, level screen, result page; Luna, `docs/16` §2) **confirmed by the owner**; the confirmed home picture is the style anchor `art/style/anchor.png`. Every other screen and art set is cut and drawn from them without a separate sign-off
- [ ] **C2** App icon `art/approved/logo/logo_1024.png` -> `./run.sh native-icons`
- [ ] **C3** Loading page: one painting with hero and title in the scene, for phones and for wide screens: `client/assets/boot/bg.jpg`, `bg_wide.jpg`, numbers in `picture.json` (`docs/03` §4.12)
- [ ] **C4** Backgrounds: `resources/ui/bg/home.jpg`, `chapter_<n>.jpg` (the levels' backgrounds and the level select's chapter cards; `game_ui.json` `chapterPictures`)
- [ ] **C5** Home shortcut icons: `resources/ui/clay/ic_*.png` (scaffold ships neutral placeholders)
- [ ] **C7** Board pieces: `resources/ui/piece/p01..p16.png`, listed in `pieces` in `config/game_ui.json`
- [ ] **C8** Coin, chest, gift, heart, skill, level-kind icons: `resources/ui/icon/*` (redraw what does not fit the theme)
- [ ] **C9** Home hero and Play key: `resources/ui/home/hero.png`, `play.png`; result-screen characters (`game_ui.json` `heroes`); hero and home background by `docs/03` §4.10 (strong hero alone, small simple sharp place)
- [ ] **C11** Never the Cocos logo: `uuid` in `client/package.json` is still the scaffold's, `client/settings/v2/packages/information.json` lies in the checkout that builds (day one; copied by hand if the repo ignores it); proof in the first package: `./run.sh release-audit <file>` says splash `custom` (`studio/README.md` step 1)
- [ ] **C12** All packed images ran through `./run.sh art-compress` and `./run.sh meta`; fixed layout walked through (`docs/08` §3, 17-26), level page and its popups included
- [ ] **C13** Result title letters / background `resources/ui/win/*` (scaffold ships Animal Out's farm; keep only if they fit the theme)
- [ ] **C14** Full-screen change between levels in the game's own theme, about 1.5 s, and one short fade for every other change of page: rules in `docs/09` §5.1, frame sheet looked at
- [ ] **C15** Every font, sound or library the game added has its notice in `client/licenses/`; `node client/tools/licenses.mjs` run (`docs/09` §9)

## D. Copy

- [ ] **D1** `i18n/strings.csv` in 18 languages (name, rules, tools) written the local casual-game way; `node client/tools/i18n.mjs`, `./run.sh font-subset`
- [ ] **D2** No scaffold or Animal Out wording left (animals, cows, farm... unless the new game has them)

## E. Ads (required, docs/01 §7, docs/10 §5)

- [ ] **E1** Two AdMob apps (iOS, Android) created; `game.json` `ios.admobAppId`, `android.admobAppId` filled (no `ca-app-pub-3940256099942544`)
- [ ] **E2** Six ad units (rewarded, interstitial, banner per platform) in `game.json` `ads.ios`, `ads.android`; `ads.test` keeps Google's test units
- [ ] **E3** AdMob EU consent (GDPR) message published with the new apps ticked
- [ ] **E5** `app-ads.txt` at the root of `littlejoy.dev` has this publisher's lines; both stores' developer website is `https://littlejoy.dev`
- [ ] **E7** Interstitial pacing in `config/ads.json` tuned to the game's level rhythm; every coin reward can be doubled by an ad

## F. Analytics and crash reports (required)

- [ ] **F1** Firebase project created, both config files in `firebase/` (`docs/10` §5.1)
- [ ] **F2** GA4 dimensions and metrics registered (`docs/05` §7 table); gameplay-specific events added

## G. Save and cloud save (required), platform boards (optional)

- [ ] **G1** Android: Play Games Services seven steps, `game.json` `android.playGamesProjectId` filled (`docs/06` §4)
- [ ] **G2** Optional: only for a game that wants platform boards, never counted as open (leave the ids in `game.json` empty). Leaderboards and achievements created in both consoles per `store/game-services.md`; ids in `game.json` `ios.gameCenter`, `android.playGames`; icons by `tools/store/achievements.py`; `./run.sh native-apply`

## H. IAP (required, incl. paid remove-ads and restore purchases)

- [ ] **H1** Products and prices set (`economy.json` `iap.products`), **confirmed by the owner**
- [ ] **H2** Products created in both stores (remove-ads: Android one-time, iOS non-consumable) with names/descriptions in every language (`store/iap.json`, App Store via `tools/store/asc.py setup`, Google Play via `tools/store/play.py products`, `docs/06` §3-4); listed in `store/listing.md`
- [ ] **H5** `game_ui.json` `playtest` is `false`

## I. Privacy and compliance

- [ ] **I2** Store data-collection / tracking / ads declarations in both consoles match `game.json` (Google Play data safety: `store/data_safety.csv`, `tools/store/play.py data-safety`; read the config and the consoles; no device test)
- [ ] **I3** Anything random that costs coins or money shows its odds (the scaffold has nothing of the kind)
- [ ] **I4** `game.json` `optOut` only holds items the owner agreed to drop, each with a reason; otherwise all empty
- [ ] **I5** Not available in mainland China: both stores exclude mainland China (Google Play production: all countries except China)

## J. Store images (docs/13)

- [ ] **J1** In-game screenshot (web build, `./run.sh cdp shot`) saved as reference `store/refs/ref_game.jpg`
- [ ] **J2** Scene briefs in `store/briefs/scenes/` (common + one per image), `store/gen.sh` run (Luna low), **approved by the owner**
- [ ] **J3** Headlines in `store/captions.csv`, `store/poster.json` filled; the English headline sheets first (`tools/store/headlines.py`, `docs/13` §2.1) and **approved by the owner**; the other 17 languages from the English sheets, every letter read
- [ ] **J4** `python3 tools/store/export.py` exported every size (1206x2622, 1320x2868, 1080x1920, feature graphic 1024x500); `python3 tools/store/sheet.py` and every picture of every language looked at on the sheets (headline complete, its subject in view, nothing important cut), Google Play size included

## K. ASO and store copy (docs/17)

- [ ] **K1** `store/aso.json` has 4-6 searches per market; `tools/store/aso.py peers` read; peers, words used and words left out recorded in `store/listing.md`
- [ ] **K2** Name (genre words first, `docs/17` §3), subtitle, short and full description, App Store keywords in 18 languages; `python3 tools/store/check_listing.py` and `python3 tools/store/aso.py check` pass; texts read back from both stores after the upload
- [ ] **K3** Review notes and release notes written; App Store es-MX and Google Play es-419 / zh-HK filled; `./run.sh store-confirm --video=none|current` after looking at video, pictures, texts and notes against this build
- [ ] **K4** Category, tags (5 on Google Play), developer website and contact filled
- [ ] **K5** Discord: the game's tag added to the studio server's #bug-reports and #suggestions forums; the Settings "Discord" button (base) points to `https://littlejoy.dev/discord`

## L. Build and submit (step 8, docs/06 §6)

- [ ] **L1** `game.json` has no TODO, empty value or Google sample id left (`ios.team`, AdMob, ad units, privacy policy...); the board ids may stay empty
- [ ] **L2** `./package.sh` builds IPA and AAB without a stop: missing items, version against `store/uploads.txt`, signing key, and the release audit it runs on both files (splash `custom`, no test switch, real ad units, no foreign id)
- [ ] **L3** The owner played the test build installed straight on their phone (`./package.sh` iOS 2 -> 5, then `./run.sh phone-install`, or the test APK; no TestFlight) and accepted it
- [ ] **L4** `docs/06` §6 pre-submission list done (config and consoles only, no device tests); `docs/12` §3-6 read
- [ ] **L5** Submitted to both stores, with the first purchases in the same App Store submission (`docs/12` §4); every upload has its line in `store/uploads.txt`; the same day the repo made private: added to `REPOS` in `~/.claude/tools/repo-ci.sh`, then `repo-ci.sh close <repo> <branch>` (`docs/05` §4); the backup of A10 run once more before the submission is reported as done

## After launch (not counted by `setup-left`, never blocks submission)

- [ ] **J5** Public store pages checked (English and one other language): every picture complete, nothing cut
- [ ] **K6** Ranks: `python3 tools/store/aso.py rank --save` on launch day, after two weeks and after six; words changed per `docs/17` §6
- [ ] **L6** Anything saved for the next version is an issue labelled `next-release` with exact steps; every version update starts with `./run.sh release-start` (open PRs and issues first)

- [ ] **E6** Once the listing is public: AdMob app linked to the store, app-ads.txt shows "verified" (AdMob crawls a day or two after linking)
