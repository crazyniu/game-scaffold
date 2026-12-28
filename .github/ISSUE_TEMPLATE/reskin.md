---
name: Reskin checklist
about: First thing for a reskin of a shipped game (./run.sh setup-issue --reskin) - new identity, art, copy, consoles and store; gameplay, levels and numbers are kept
title: Reskin checklist - identity, art, consoles and store
labels: setup
---

<!--
How to use (CLAUDE.md hard rule 16, docs/16):
- Right after the new repo exists, run `./run.sh setup-issue --reskin` and note the issue number.
- Tick an item as soon as it is done: `./run.sh setup-tick <issue> <codes...>`; `./run.sh setup-left <issue>` lists what is left.
- An item the owner agreed to skip: `./run.sh setup-tick <issue> <code> --na "<reason>"`.
- Every progress report says how many items are open. A release build starts when only section L is
  open, a submission when only L5 is ("After launch" is not counted).
- Finished = everything above "After launch" is ticked, by yourself, without being told (docs/16 §6). Only two things are the owner's:
  playing the build on the iPhone (L3) and the yes to submit (L5). Known console boxes are ticked without asking (docs/16 §4).
-->

A reskin keeps the source game's gameplay, levels, level order, economy, ad pacing, IAP products and prices
and analytics events unchanged: none of them is listed here and none is re-confirmed. It changes identity, art, copy,
console accounts and the store listing. Fast path in `docs/16`: one agent does the whole reskin in four PRs, consoles on
day one beside the art, the owner signs off three concept images only.

No item is a device test (owner 2026-12-14, 2026-12-20): no sandbox purchases, cloud-save reinstalls, leaderboard runs,
ATT-decline or iOS-startup checks, no Firebase DebugView. The phone is used for the owner's test build (L3) only.

## A. Identity and start (day 1, first PR)

- [ ] **A1** Code name: `game.json` `codeName`; `PREFIX` in `platform/platform{Debug,Native}.ts`; `name` in `client/package.json` and `client/build-config/*.json`
- [ ] **A2** Demand checked before the name and theme were fixed (`tools/store/aso.py demand`, `docs/17` §2); game name in 18 languages (`game.json` `name`)
- [ ] **A3** Package ids `game.json` `ios.bundleId`, `android.packageName`; IAP prefix `ios.iapPrefix`; version 1.0.0, build 1
- [ ] **A6** `CLAUDE.md` top section and `README.md` rewritten; the one-page reskin brief written (`docs/16` §1)
- [ ] **A7** `./run.sh native-apply` run and committed
- [ ] **A8** Source identity cleared: the source game's package ids, code name, publisher, AdMob / Play / Firebase ids listed in `game.json` `release.forbiddenIds`; its `firebase/` files, signing files, store images and listing removed from the repo
- [ ] **A9** Process docs and rules taken from the scaffold (`docs/16` §1): `CLAUDE.md` hard rules, `docs/00`, `docs/05`, `docs/06`, `docs/12`, `docs/16`, the issue templates; the source game's older copies of these removed
- [ ] **A10** Backup on the owner's external drive as soon as the files exist: upload key and password, Firebase files, `game.local.json`, console notes and ids; the game first gets its line in the backup tool's table (`docs/06` §6.1)
- [ ] **B6** Online levels: the source's level files published to this game's own R2 path (`./run.sh level-publish`, `--status` checked); the package ships levels 1-10

## C. Art (owner signs off C1 only)

- [ ] **C1** Three concept images (home, level screen, result page; Luna, `docs/16` §2) **confirmed by the owner**; home picture = style anchor `art/style/anchor.png`
- [ ] **C2** App icon `art/approved/logo/logo_1024.png` -> `./run.sh native-icons`
- [ ] **C3** Loading page: one painting with hero and title in the scene, `client/assets/boot/bg.jpg`, `bg_wide.jpg`, numbers in `picture.json` (`docs/03` §4.12)
- [ ] **C4** Home and chapter backgrounds (`resources/ui/bg/`)
- [ ] **C5** Home page-key and side-key icons, coin, chest and booster icons (`resources/ui/clay/ic_*`, `resources/ui/icon/*`)
- [ ] **C7** Board pieces drawn from the level-screen concept
- [ ] **C9** Home hero and Play key (`resources/ui/home/`), result-page hero and title art (`resources/ui/win/*`); hero and home background by `docs/03` §4.10 (strong hero alone, small simple sharp place)
- [ ] **C11** Never the Cocos logo: `uuid` in `client/package.json` is still the scaffold's, `client/settings/v2/packages/information.json` lies in the checkout that builds (day one; copied by hand if the repo ignores it); proof in the first package: `./run.sh release-audit <file>` says splash `custom` (`studio/README.md` step 1)
- [ ] **C12** `./run.sh art-compress` and `./run.sh meta`; one web-build screenshot of each page compared with the concepts (self-review, `docs/16` §3); fixed layout walked through (`docs/08` §3, 17-26), level page and its popups included
- [ ] **C14** Full-screen change between levels in the game's own theme, about 1.5 s, and one short fade for every other change of page: rules in `docs/09` §5.1, frame sheet looked at
- [ ] **C15** Notices of the fonts, sounds and libraries that stay from the source or are new, in `client/licenses/`; a bought source's fonts removed (`docs/09` §9)

## D. Copy

- [ ] **D1** Theme words changed in `i18n/strings.csv` (18 languages); `node client/tools/i18n.mjs`, `./run.sh font-subset`
- [ ] **D2** No source-game theme or name left in strings, docs shown to players or store copy

## E-H. Consoles (day 1, beside the art; `docs/16` §4)

- [ ] **E1** Two AdMob apps; `game.json` `ios.admobAppId`, `android.admobAppId`
- [ ] **E2** Six ad units in `game.json` `ads.ios`, `ads.android`
- [ ] **E3** The new apps ticked in the AdMob EU consent message
- [ ] **E5** `app-ads.txt` on `littlejoy.dev` has the publisher line; both stores' developer website `https://littlejoy.dev`
- [ ] **F1** Firebase project, both config files in the build Mac's `firebase/` (never in Git)
- [ ] **F2** GA4 dimensions and metrics registered (`docs/05` §7)
- [ ] **G1** Play Games Services project, `game.json` `android.playGamesProjectId`
- [ ] **H2** The source's IAP products created in both stores with the new prefix and every language (App Store `tools/store/asc.py setup`; Google Play `tools/store/play.py products` once the placeholder AAB of §4 is on internal testing)
- [ ] **H5** `game_ui.json` `playtest` is `false`

## I. Compliance (console forms, read only)

- [ ] **I2** Data-collection / tracking / ads declarations and content rating filled in both consoles to match `game.json` (Google Play data safety: `store/data_safety.csv`, `tools/store/play.py data-safety`)
- [ ] **I5** Mainland China excluded in both stores

## J-K. Store (`docs/scaffold/13` or `docs/13`)

- [ ] **J1** In-game reference shot from the web build `store/refs/ref_game.jpg`
- [ ] **J2** Scene briefs and `store/gen.sh` (Luna low), picked from two or three runs
- [ ] **J3** English headline sheets first (`tools/store/headlines.py`, `docs/13` §2.1), then 17 languages from them, every letter read
- [ ] **J4** `python3 tools/store/export.py` exported every size; `python3 tools/store/sheet.py` and every picture of every language looked at on the sheets (headline complete, its subject in view, nothing important cut), Google Play size included
- [ ] **K1** `store/aso.json` has 4-6 searches per market; `tools/store/aso.py peers` read; peers and words recorded in `store/listing.md` (`docs/17`)
- [ ] **K2** Name (genre words first), subtitle, descriptions, keywords in 18 languages; `check_listing.py` and `aso.py check` (`tools/store/`) pass; texts read back from both stores after the upload
- [ ] **K3** Review notes and release notes; `./run.sh store-confirm --video=none|current` after looking at video, pictures, texts and notes against this build
- [ ] **K4** Category, tags, website and contact
- [ ] **K5** Discord tag added to #bug-reports and #suggestions

## L. Build and submit

- [ ] **L1** `game.json` has no TODO, empty value or Google sample id left
- [ ] **L2** `./package.sh` builds IPA and AAB without a stop: missing items, version against `store/uploads.txt`, signing key, and the release audit it runs on both files (splash `custom`, no test switch, real ad units, no foreign id)
- [ ] **L3** The owner played the test build on their phone (`./package.sh` 2 -> 5, then `./run.sh phone-install`; no TestFlight) and accepted it
- [ ] **L5** Submitted to both stores, with the first purchases in the same App Store submission (`docs/12` §4); every upload has its line in `store/uploads.txt`; the repo is private and listed in `REPOS` in `~/.claude/tools/repo-ci.sh` (`docs/05` §4); the backup of A10 run once more before the submission is reported as done

## After launch (not counted by `setup-left`, never blocks submission)

- [ ] **J5** Public store pages checked (English and one other language): every picture complete, nothing cut
- [ ] **K6** Ranks: `python3 tools/store/aso.py rank --save` on launch day, after two weeks and after six; words changed per `docs/17` §6
- [ ] **L6** Anything saved for the next version is an issue labelled `next-release` with exact steps; every version update starts with `./run.sh release-start` (open PRs and issues first)

- [ ] **E6** Once the listing is public: AdMob app linked to the store, app-ads.txt shows "verified"
