# Game development scaffold (game-scaffold)

> This is the starting point for every new game. **For a new game first read `docs/00-new-game-checklist.md`** (nothing in "What every game ships with" may be missing) and `docs/12-pitfalls.md`, then follow the steps; **read `docs/17` before the theme and name are fixed and before store copy, `docs/13` before store images, and `docs/14` before promo videos or recording**. In a new repo, replace this section with the game's name and one-line gameplay (`docs/00` step 1).
>
> - Game name: TODO (scaffold sample: match-3 tile pick)
> - Codename: `codeName` in `game.json` (scaffold: `mygame`)
> - One-line gameplay: TODO

Portrait casual mobile game. One repo, one trunk, two stores: **Google Play** and **iOS** (outside mainland China only). UI, meta systems, platform layer, builds and docs are final; new games reuse them and swap only gameplay, art, numbers and copy.

**Language**: docs, issues, prompts, code comments and script messages are in English (fewer tokens). Replies to the owner are in Chinese. Code written before 2026-12-10 still has Chinese comments, log lines and test names: write new ones in English and translate the old ones in any code you touch.

## Doc index (read the matching doc before working)

| Doc | Content |
|---|---|
| `docs/00-new-game-checklist.md` | **What every game ships with** and **the steps for a new game**: repo, identity, gameplay, numbers, art, copy, playtest, release; the list of scaffold placeholders to replace |
| `docs/01-gameplay-and-meta-systems.md` | The new game's gameplay goes in the first three sections (template); then the scaffold's meta systems: coins, boosters, progress chests, daily gift, free gifts, market, combos, level types, ad placements; platform boards and achievements (optional), reading a leaderboard without UI |
| `docs/02-gameplay-integration-and-levels.md` | Files of the sample gameplay, the interfaces and steps for a new gameplay, solvable levels; **level pacing and difficulty curve** (all mechanics introduced by level 20, flat from level 41, freshness from collecting, levels generated in batches), measuring difficulty |
| `docs/03-art-guidelines.md` | Originality, asset specs, Codex image flow, 3D models, sharpness |
| `docs/04-architecture.md` | Folders, layers, boot flow, platform layer, saves, package size and loading |
| `docs/05-development-rules.md` | Code, tests, CI, Git, performance, definition of done, Linux dev machine vs Mac test machine |
| `docs/06-platform-release.md` | Paperwork per platform, package size, compliance, pre-submission checks |
| `docs/07-milestones.md` | Development order and acceptance for a new game (template) |
| `docs/08-ui-spec-process.md` | New screens: spec first, code later; review checklist |
| `docs/09-ui-design-system.md` | **Final UI, the fixed layout (§6)**: home, top row, chapter bar, Play, level shell and popups with their numbers and what is checked; colours, fonts, widgets (`ui/kit.ts`, `ui/keys.ts`, `ui/parts.ts`), shell; chapter level select, daily gift / gifts / market / store / result / settings layouts |
| `docs/10-scaffold.md` | Scaffold vs game content, builds for all platforms, `game.json`, ad switch, cloud save, leaderboards and achievements, store image tooling (§6), languages, difficulty lab |
| `docs/11-level-production.md` | **Mass-producing levels**: independent methods (base layout + reskin, mechanic overlays, freeing mechanics by the reference solution, separate generation / runtime parameters, difficulty mid-level, downgrades without layout change, targets picked on the fly...), combined plans, what not to copy |
| `docs/12-pitfalls.md` | **Pitfalls**: level design, builds, store review, ads, IAP and saves, analytics and UA, UI flow, collaboration; §10-11 are the owner's product, design and collaboration rules (from Animal Out). Read before kickoff, builds, submission, ad campaigns and UI changes |
| `docs/17-aso.md` | **ASO** (owner: the most important part): a word must be searched, true and winnable; demand check before theme and name, peers, name, every field, ranks after launch; `tools/store/aso.py` |
| `docs/13-store-images-and-aso.md` | **Store images**: AI (Luna low) draws text-free scenes + per-language headlines, English approved first, sizes, files, checks |
| `docs/14-promo-videos.md` | **Promo videos**: recording (`./run.sh record`, `tools/promo/rec_web.sh`), social short cut styles and duplicate avoidance, copy and short links, R2 upload, Zernio scheduling (`tools/promo/zernio/zn.py`), batches, store videos (pure animation); the promo bot "推广视频" |
| `docs/16-fast-path.md` | **Fast path for reskins and new games**: reskin start, three concept images as the only art sign-off, one agent and four PRs, consoles on day one, what is never done per game (device and payment tests) |
| `docs/15-online-levels.md` | **Online levels** (puzzle games with level files): the package ships levels 1–10, every level and the total come from R2 and are cached; format, client flow, `./run.sh level-publish` |
| `PROMPT.md` | English prompts to give the AI for a new game, a reskin, scaffold changes, backports |
| `store/` | Store image briefs and scripts (`briefs/scenes/`, `gen.sh`; headline sheets `headlines/`, `poster.json`, `docs/13` §2.1), store copy (`listing.md`), achievement and leaderboard lists for games with platform boards (`achievements.csv`, `achievement-names.csv`, `leaderboards.csv`, `game-services.md`), `app-ads.txt` |

The docs are the single source of truth: when rules or numbers change, update the doc first, then the code, in the same commit.

## Roles

- **AI (Claude)**: all code, config tables, level tools, docs; art briefs. When a game uses 3D, Claude also makes the models by running Blender scripts on the Mac (`docs/03` §5.1).
- **Codex**: all bitmap art (characters, pieces, icons, scenes, store images). **All images use Luna** (`gpt-5.6-luna`, reasoning low; the prompt fixes layout, framing and colours; run two or three times and pick); **store images too, never Astra** (owner 2026-12-14: the Codex account's quota is low). The AI writes briefs in `art/briefs/`, Codex outputs to `art/raw/` (flow in `docs/03` §5).
- **Promo bot "推广视频"** (an Orca bot): social shorts, store videos, Zernio scheduling, only on the owner's request; flow in `docs/14`.
- **Owner**: gameplay and art direction, UI acceptance, platform accounts and paperwork, store submission.

## Hard rules

1. **Original**: borrow only genre mechanics. Names, characters, icons, UI visuals and scenes are all original; never built from any existing game's screenshots, never used as Codex references.
2. **Engine**: Cocos Creator 3.8.8 + strict TypeScript, project in `client/`. All UI generated in code (`ui/kit.ts`), no dragged prefabs.
3. **Layers**: `client/assets/scripts/core/` is pure logic: no `cc` import, no nodes, storage, time or `Math.random` (time passed in by callers, randomness from a seeded `Rng`). Dependencies only point down: `pages / game → ui → services → core`, `services → platform`.
4. **Platform isolation**: native bridges and other platform calls appear only in `client/assets/scripts/platform/`; other code goes through `App.platform` and branches on capabilities (`hasCapability`), never on platform id.
5. **No numbers in code**: levels, economy, ad caps, UI feel all live in JSON under `client/assets/resources/config/`.
6. **No copy in code**: all player-visible text goes through `tr('KEY')`; translations in `i18n/strings.csv` (one column per language), `node client/tools/i18n.mjs` generates `strings.json`; after copy changes run `./run.sh font-subset`.
7. **Levels must be solvable**: every shipped or published level passes `./run.sh level-verify`. Puzzle games with level files launch with levels 1–10 in the package and read every level and the total from R2 (`docs/15`).
8. **No own servers**: local saves + platform cloud save (**on for every game**, `docs/10` §5.2); leaderboards and achievements, if a game wants them, are the platform's own, and the game has no page for them (owner 2026-12-24, `docs/01` §4.14).
9. **Every game ships ads, IAP (incl. paid Remove Ads and Restore purchases), analytics and cloud save** (`docs/00` "What every game ships with"): release builds stop if any is missing; skipping one needs the owner's okay and a reason in `optOut` in `game.json`. Spending coins and using items always goes through `core/meta/wallet.ts`. Master ad switch: `ads.enabled` in `game.json`. iOS and Android use AdMob (real ad units only in release IPA / AAB; all other builds use Google test units). UI shows ad entries by `hasCapability('ads')`; in builds with ads the entries stay lit, and if no ad is loaded a tap shows a spinner and waits (`docs/01` §7). Coins are designed as "not enough without ads, doubled with ads"; **every coin reward can be doubled by watching an ad**.
10. **Languages**: every game ships 18 (English, Simplified Chinese, Traditional Chinese, Japanese, Korean, German, French, Spanish, Portuguese (Brazil), Italian, Russian, Turkish, Indonesian, Bengali, Vietnamese, Thai, Hindi, Arabic); see `languages` in `game.json`. Default from the system language, switchable in settings. **Each language is written the way local casual games say it, not word for word**; never shrink the font size; shorten when it doesn't fit (`docs/10` §8).
11. **The layout is fixed, only the theme changes** (owner 2026-12-22: 「我们的排版都是固定的，突出主题」): coins top left, Settings alone top right, no avatar, named shortcuts left and right on calm ground, one big hero before a small, simple, always sharp place, a quiet chapter bar, a big Play key; the level page and popups in the same material. `docs/09` §6 has the numbers, `config/ui_layout.json` holds them, `./run.sh check` keeps them: a red check means put it back, never widen the rule. All other pages follow `docs/09` too; a game swaps only backgrounds, hero, icon art, colours and copy. Layout changes need a mockup first and the owner's "定版" (final) before code. **Every page, new or changed, and every new piece of art starts as a picture the owner approves** (hard rule 17). New screens pass the `docs/08` checklist (features are full pages, not popups; the watch-ad button is the most prominent; no curved titles; lists run to the bottom edge...).
12. **Minimal tests and CI**: tests only for `core/` rules, level generation, meta systems and config consistency (`client/tests/`); no unit tests for UI, services or the platform layer. One CI job under one minute; every run costs a full minute: draft PR first, marked ready once at the end (`docs/05` §3-4); no build matrix, coverage or UI automation.
13. **Package size**: draw in code whatever UI can be drawn in code; all shipped PNGs are 256-colour palette (`./run.sh art-compress`, checked by `check`).
14. **One repo, one trunk for all platforms**: no per-platform branches or project copies; platform differences only in `platform/`, `client/native/engine/`, `game.json` (`docs/10` §1).
15. **Test on the web build first; the Android phone only when necessary** (owner 2026-12-10 evening, replaces the 2026-12-04 "phone only" rule): playtests, screenshots, UI checks and regression run first on the web build on the Mac (`./run.sh`, `./run.sh level N`, `./run.sh page <id>`, `./run.sh cdp shot|eval|logs`, `docs/05` §9). Use the phone (test APK) only for builds handed to the owner to play and for what the web build can't show in the game's own work (its gameplay's safe area or performance, a crash the owner reports). Base features (ads, IAP and restore, cloud save, platform login and boards, consent and ATT, native bridges) are device-checked only in the scaffold PR that changes them, never per game (hard rule 17b, `docs/16` §5). The phone is shared: only this game's own test package; if it isn't connected when it is really needed, stop and tell the owner. Report what was checked where; anything not checked is reported as not verified.
16. **New game = checklist issue first**: right after creating a new game's repo, run `./run.sh setup-issue` (template `.github/ISSUE_TEMPLATE/new-game.md`; a reskin of a shipped game: `./run.sh setup-issue --reskin`, the shorter `reskin.md`, `docs/16`). It lists every scaffold placeholder to replace and every release must-do: identity, ad units and AdMob app ids, logo/icons/art, store images, ASO, analytics, cloud save, IAP, privacy; platform boards only if the game has them. Tick each item as soon as it is done (`./run.sh setup-tick <issue> <codes>`; not done only with the owner's OK: `--na "<reason>"`). Every progress report states how many are left (`./run.sh setup-left <issue>`). Items above "After launch" gate the release: a release build starts when only section L is open, a submission when only L5 is (`setup-left` counts only those above). The lists hold no device tests.
17. **Mockup first, then code** (owner 2026-12-17: 「所有页面做之前必须先做图确认」): before building or changing any page (home, level screen, result, level list, popups, side pages) and before wiring in any new art (backgrounds, buttons, pieces, icons), make the picture and get the owner's "定版": a Codex Luna concept of the page, or a labelled sheet of the candidate art side by side, with the file paths. No page code, commit or push of the art before that. Choosing a direction in a question approves the direction, not the finished pictures. Code-only work (logic, levels, tools, docs) may go on meanwhile. Scaffold pages (store, market, gifts, daily gift, settings...) keep the `docs/09` layout; changing it needs a mockup like a new page (`docs/08` §1). **New games and reskins (owner 2026-12-20)**: the owner signs off three concept images (home, level screen, result page); every other page and art set is drawn from them and checked by the agent without another sign-off; only a page with a new layout the concepts don't cover gets its own picture, shown in one batch (`docs/16` §2). **Restyle of a live game** (owner 2026-12-22): concept (now | new), code and web check, then the build straight onto the owner's iPhone; the owner approves there, and nothing goes to a store before that.
17b. **The base is proven; new games swap parameters, not retest** (owner 2026-12-14: 「以后新游戏都不用测试探测、截图测试以及支付功能，因为底座本身都是没问题的，你只用把参数替换就行了」): no test probes (Firebase `first_open`, crash tests, cloud-save reinstall, leaderboard runs), no screenshot tests of the scaffold's screens and no payment tests (sandbox purchases, restore) for a new game; device checks of those features happen only in a scaffold PR that changes them (`docs/06` §6). **Ads: AdMob alone at launch**, no Unity or other mediation until the game's ad volume is up and the owner asks (`docs/06` §4). Builds for the owner go straight onto the owner's phone (iPhone `./package.sh` 2 -> 5, then `./run.sh phone-install`), never through TestFlight.
18. **Level difficulty: define it, sample it, then make the set** (owner 2026-12-18, Travel Goods Sort): say where the difficulty of the game is; the owner plays one sample level per tier before the whole set is made; tiers are anchored on the level the owner accepted; a robot's win rate never decides a level on its own; levels past 50 are made from key moments (which one first, visible on the screen), not copied (`docs/02` §6.0.1). `docs/02` §6.0; boards with their rules, levels and rulers: `boards/` (`tapout/`, `shelf/`).
19. **ASO comes first** (owner 2026-12-22: 「ASO 才是最重要的，关键词搜不到，游戏做得再好也没用」): search demand is checked before the theme and name are fixed; every store word is searched, true and winnable (`docs/17`); nothing is uploaded until `tools/store/check_listing.py` and `tools/store/aso.py check` pass; a live game's name changes only with the owner's yes.
19b. **Never the Cocos logo** (owner 2026-12-24: 「Cocos标志去掉才对 我们所有app都没有」, 「以后不要再出现了」): `uuid` in `client/package.json` and `client/settings/v2/packages/information.json` stay the scaffold's in every game and lie in every checkout that builds; the release audit looks for `splashScreen.logo.type` `custom` in the finished package (`studio/README.md` step 1).
19c. **Finished = everything above "After launch" done, without being told** (owner 2026-12-24, `docs/16` §6): consoles, purchases, ads, analytics, store pictures, texts, store builds and audit follow at once beside the owner's play test. Left to the owner: playing the build, and the yes to submit.
19d. **Nothing unused in the scaffold** (owner 2026-12-24: 「我们现在没用的那些代码要删了」): what no live game shows goes out with its tests, config, texts, pictures and docs; the tag `before-cleanup-2026-12-24` has everything of before. A live game that takes a scaffold update keeps its own save fields (`docs/04` §6).
20. **A version update starts with the open PRs and issues** (owner 2026-12-22): `./run.sh release-start` before the version is raised, `./run.sh release-start --submit` before the submission. Merge or close every PR; do every issue, or label it `next-release` (this version) or `later` with the reason (`docs/06` §6).

## Development flow

Follow the fast path (`docs/16`): one agent builds the whole game in four PRs; consoles (App Store Connect, Google Play with a placeholder AAB, AdMob, Firebase, Play Games Services, store forms) start on day one beside the art. New game: gameplay written into `docs/01` and confirmed by the owner -> pure logic and tests -> level shell wiring -> numbers (plan explained first) -> three concept images confirmed -> art and UI -> copy -> web-build review against the concepts -> owner acceptance -> build and release. Reskin: gameplay, levels and numbers kept; identity -> concepts -> art and UI -> store -> release. Brand-new screens get a `docs/ux/` spec first (`docs/08`); scaffold pages don't.

Big changes (difficulty, economy, core rules): think them through, check they make sense, explain to the owner, act only after confirmation. Implementation details such as level generation, verification and tools: decide and do directly. Go through `docs/12` before builds and submission; new generic pitfalls get fixed, backported to the scaffold and recorded in `docs/12`.

## Common commands

```bash
# On the Mac (needs Cocos Creator 3.8.8)
# Testing starts on the web build below (hard rule 15); ./package.sh APK on the Android phone only for phone-only checks (docs/05 §9)
./run.sh                       # pull latest -> build web -> local server -> prints the address for Orca's browser, opens no window (playtest mode: coins, boosters maxed, all levels open)
./run.sh level 12              # same, straight into level 12
./run.sh auto [from] [to]      # robot play: next level after a win, retry after a loss (also "Robot play (from this level)" on the test-mode debug page, docs/10 9.1)
./run.sh record 12 60 es       # promo footage: a Chrome without a window, robot plays from level 12 (faster taps, no ads), records 60 s of Spanish picture and sound to recordings/ (footage only, not testing; docs/14 §2)
tools/promo/rec_web.sh <build> <out> "<levels>" <sec>   # record a web build level by level (several games, booster shots via ACTIONS), docs/14 §2.3
./run.sh page store            # open a page directly after start (store, market, gift, levels, chapter, adtest, lab)
./run.sh real                  # use the real save progress (combinable: ./run.sh real level 3)
./run.sh serve                 # no rebuild, open the last build (same arguments)
./run.sh lan                   # build and serve on the LAN (if 8080 is taken by another game, picks the next free port)
./run.sh editor                # open Cocos Creator
./run.sh cdp shot <file> | tap <x,y> | eval '<expr>' | logs | size 375x667 | open '?page=shop' | burst <dir> <count> <interval ms> | watch | close   # look at and drive the served build in a browser without a window
./run.sh stroke <folder> '<name>@<level or page>: 0.5,0.8,0 0.5,0.4,160 up'   # a finger with real touches, every frame on one sheet; for every game with a drag (docs/05 §9)
./run.sh page-walk [375x667] [de,ar]   # every page and popup of the served build in every language: keys covered, texts too long, one picture per language (docs/05 §9)
./package.sh                   # builds: 2 iOS (Xcode project / simulator / device / IPA / test app for the phone / upload) · 3 Android (APK / AAB / project / measuring APK) · 4 web (docs/10 §4)
./run.sh phone-install         # put that test app on the owner's iPhone: lock, save compared, opens nothing (docs/05 §9)

# Also on Linux (Node 22+)
./run.sh setup-issue           # new game: create the checklist issue first (hard rule 16); setup-tick <issue> <codes> / setup-left <issue>
./run.sh release-start         # version update: open PRs and issues first (hard rule 20); --submit before the submission
./run.sh public-check          # public repo: keys, addresses, real ids, private paths in a tracked file? Before every push (docs/05 §4)
./run.sh upload-note android   # after an Android upload: its line in store/uploads.txt (iOS writes it itself; docs/06 §4)
./run.sh store-confirm --video=none|current   # preview video, store pictures, texts, review notes looked at for this version (docs/06 §6)
./run.sh check                 # type check + .meta / image compression / save prefix / fixed-layout UI checks + unit tests; with level-verify before a PR is marked ready
./run.sh test                  # unit tests only
./run.sh level-verify          # every level passes by its reference solution
./run.sh level-copies [folder] --gap=30   # which levels are copies of which (docs/02 6.0.1)
./run.sh level-sight shelf 21-50   # shelf / tile: can the player see the right choice, or is it a guess (docs/02 6.0.1)
./run.sh board-steps 1 50 --check   # tap-out board: key steps (what a wrong step does later) and which levels have a named fault (boards/tapout/README.md)
./run.sh board-mend 28,35      # tap-out board: mend those levels on their own boards; board-copies: levels after 50 = looks of the good ones, also as another game's set
./run.sh board-play new 30 <file>   # tap-out board: play a level by hand from what the screen shows (blind play)
./run.sh level-publish         # online levels: level checks, then upload changed packs + manifest to R2 (--dry-run, --status, --live V; docs/15)
./run.sh level-readback --app=<commit>   # read the published levels back with that app version's own loader and rules (docs/15 §5)
python3 tools/store/aso.py     # ASO: demand, peers, suggest, check, rank (docs/17)
python3 tools/store/play.py    # Google Play by API: state, products, data-safety (docs/06 §4); App Store: asc.py, boards: gamecenter.py
node client/tools/licenses.mjs # client/licenses -> the text behind "Licenses" in settings (docs/09 §9)
./run.sh level-pick [from] [to] # pick candidates: a dozen per level in the per-level range and per template of the 5 difficulty tiers, measured by the robot, closest to target wins (docs/02 5.8, 5.9; --probe only measures the current state)
./run.sh eco-sim               # coin accounting: daily earn, spend, ads watched (--no-ads, --win=0.5 ...)
./run.sh native-apply          # rewrite platform build configs and native projects from game.json (runs automatically when building)
./run.sh native-icons          # app icons and store icons from art/approved/logo/logo_1024.png (launch screen: studio/make.py)
python3 studio/make.py         # regenerate the studio splash (studio/README.md)
./run.sh meta                  # add .meta for new assets (commit the result)
./run.sh art-compress          # PNG edge fix and quantisation, background music to mp3
./run.sh font-subset           # re-subset fonts from the copy (needs the source fonts, see client/tools/font_subset.py)
node client/tools/i18n.mjs     # strings.csv -> strings.json
```

## Test environment roles

- **The Linux dev machine only writes code**: building, playtesting, screenshots, UI acceptance and packaging all happen on the Mac (Node checks, unit tests, level verify and coin simulation run on Linux). The owner's Mac is the Orca environment `Mac-Image-Worker`, driven by the AI with the `orca` CLI, no manual steps for the owner (`docs/05` §9).
- **Code moves only through git**: commit and push on Linux; on the Mac `git checkout -- client && git pull --ff-only` (`./run.sh` does it). On the Mac, apart from git sync, `./run.sh`, `./package.sh` and `adb` (below), don't change files, install software or touch other projects.
- **Web build first, phone only when necessary** (hard rule 15, owner 2026-12-10 evening): check changes on the Mac's web build (`./run.sh ...`, `./run.sh cdp ...`); build the test APK and use `adb` only for phone-only checks (ads, IAP, cloud save, platform services, native, safe area / device layout, real-device startup) or to hand a build to the owner (`docs/05` §9). On the Mac use `adb` only to install, launch, screenshot and tap this game's own test package.
- **Handing over for testing**: install the test build straight on the owner's phone (iPhone `./package.sh` 2 -> 5, then `./run.sh phone-install`; Android the test APK through `adb`; never TestFlight or a Play test track) and give it to the owner. Afterwards close the terminals and processes you opened.
- **Moving files between machines**: what git should not carry (store pictures, builds, recordings) goes over the owner's own file server; its address and rules stand in the owner's private rules, never in a repo. No secrets through it.
