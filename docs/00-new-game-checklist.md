# 00 New-game checklist (the AI follows this order)

Full steps for making a new game from this scaffold. **Follow the fast path in `docs/16`** (one agent, four PRs, consoles on day one, three concept images as the only art sign-off, no device or payment tests); a reskin of a shipped game uses `docs/16` §1 and `./run.sh setup-issue --reskin` instead of steps 2-4. Run `./run.sh check` after every step. **Finished means every item above "After launch" is done, without being told** (`docs/16` §6). Steps marked "ask the owner" wait for the owner's confirmation; do the rest directly. Before starting, read `docs/12-pitfalls.md` (pitfalls and level design methods).

## What every game ships with (nothing may be missing)

The scaffold has all the code wired; a new game swaps content, fills config and creates things in the consoles. **The base is proven, so a new game doesn't retest it** (owner 2026-12-14: 「以后新游戏都不用测试探测、截图测试以及支付功能，因为底座本身都是没问题的，你只用把参数替换就行了」): no test probes, no screenshot tests and no payment tests of the scaffold's features; replace the parameters and move on (`docs/06` §6). **Ads are AdMob alone at launch**, no mediation until ad volume is up (owner 2026-12-14, `docs/06` §4). When building release packages (IPA, AAB), `tools/native/apply.mjs` checks the items marked ★ and stops if any is missing. If a game really skips one, the owner must agree and the reason goes into `optOut` in `game.json` (`ads`, `analytics`, `cloudSave`, `iap`); without a reason the build still stops.

| Item | Scaffold provides | New game does |
|---|---|---|
| Home | `pages/home.ts`, **the fixed layout of every game** (`docs/09` §6, sizes in `config/ui_layout.json`, checked): coins top left, Settings top right, named shortcuts in two columns, one hero, chapter bar, Play | Replace hero, place, icon pictures, colours and words; never sizes or places. Pictures are replaced by file name: `ui/home/hero.png`, `ui/home/play.png`, `ui/bg/home.jpg`, `ui/clay/ic_*.png` |
| Splash | Studio splash on the engine splash, then the loading page (`studio/README.md`) | Keep `uuid` in `client/package.json` and `client/settings/v2/packages/information.json` as they are, copy the latter to the build machine on day one if the repo ignores it (`studio/README.md` step 1): without them the Cocos logo comes back silently. Replace loading background and logo |
| ★ Ads (AdMob) | Rewarded, interstitial, banner, UMP, ATT, frequency caps, double coin rewards (`docs/01` §7, `docs/10` §5) | Create two apps, six ad units and the EU consent message in AdMob; app-ads.txt. No mediation at launch |
| ★ Analytics and crash reports (Firebase) | Events, highest level, crashes (`docs/05` §7, `docs/10` §5.1) | Create the Firebase project, add both config files; register GA4 dimensions and metrics; add the gameplay's own events |
| ★ Saves and cloud save | Local save, iCloud key-value store, Play Games Services, save-switch rules, purchases never lost (`docs/04` §6) | Play Games Services seven steps, fill `android.playGamesProjectId` (`docs/06` §4); iOS on by default |
| ★ IAP | Coin store, coin packs and bundles, delivery and re-delivery (`docs/10` §5.3) | Define products and prices (`iap.products` in `economy.json`), create them in both consoles (App Store: `tools/store/asc.py setup`, `docs/06` §3; Google Play: `tools/store/play.py products`, §4) |
| ★ Paid Remove Ads | The `noAds` item in `iap.products`: home entry, big card in the coin store, Restore purchases | Set the price; Android one-time product, iOS **non-consumable** |
| ★ Privacy policy | Opened in-app from settings | Write the web page, fill `privacyPolicy` in `game.json` |
| Studio Discord | "Join our Discord" in settings (event `discord_open`) | Nothing: `discord` in `game.json` is always `https://littlejoy.dev/discord`; empty = no button |
| Licences | "Licenses" in settings with the notices of fonts, sounds, SDKs and engine (`docs/09` §9) | Add the notice of every font, sound or library of its own to `client/licenses/` |
| Keys and ids backed up | `./package.sh` copies a new upload key to the owner's drive (`docs/06` §6.1) | Its line in the backup tool's table; run it when the files are made and before the submission |
| Online levels (games with level files) | Package ships levels 1–10; every level and the total from R2, cached on the device (`docs/15`) | Turn on `game.json` `onlineLevels`, load levels through `App.levels`, `./run.sh level-publish` |
| Level difficulty | Rulers and production methods (`docs/02`, `docs/11`, `docs/12` §2) | Write the ruler, set the target table, measure win rates of the first levels |
| Pre-release pass | `docs/06` §6 checklist, `docs/12` | Tick item by item |

## Step 0: new repo (never change the scaffold repo itself)

```bash
git clone https://github.com/crazyniu/game-scaffold.git <codename>
cd <codename>
git remote remove origin
gh repo create <account>/<codename> --public --source=. --push    # public while in development, private from the first submission (docs/05 §4; a reskin: --private); or the owner's repo URL: git remote add origin <url> && git push -u origin main
cd client && npm ci && cd ..
./run.sh check          # the scaffold itself should be all green: type check, tests, level verify
./run.sh setup-issue    # FIRST: create the new-game checklist issue (CLAUDE.md hard rule 16)
```

**Checklist issue (hard rule 16)**: `./run.sh setup-issue` creates an issue listing every scaffold placeholder to replace and every release must-do (template `.github/ISSUE_TEMPLATE/new-game.md`, codes A1-L5). Tick each item right after it is done with `./run.sh setup-tick <issue> <codes>`; items the owner agreed to skip get `--na "<reason>"`. Report the open count (`./run.sh setup-left <issue>`) in every progress report; a release build starts when only section L is open, a submission when only L5 is.

When the scaffold later gets bug fixes or shared features, a game can `git remote add scaffold <scaffold url>` and cherry-pick; generic bugs fixed in a game go back to the scaffold too (with the owner's okay).

## Step 1: identity (do directly)

| What | Where |
|---|---|
| Codename (lower-case letters; used for save-key prefix and key file names) | `codeName` in `game.json`; `const PREFIX = '<codename>.'` in the two platform implementations (`client/assets/scripts/platform/platform{Debug,Native}.ts`; `./run.sh check` verifies they match); `name` in `client/package.json` and `client/build-config/*.json`. **`uuid` in `client/package.json` stays the scaffold's** (`studio/README.md` step 1) |
| Game name (one per language, named the local way, not translated word for word) | `name` in `game.json`; the title is painted into the loading page (step 5) |
| Package name | `ios.bundleId`, `android.packageName` in `game.json` (ask the owner for the domain prefix) |
| Version | `version`, `build`, `ios.build` in `game.json` |
| CLAUDE.md | Game name on the first line, one-line gameplay and platforms in the "this game" section |
| IAP product IDs | `iap.products` in `economy.json` (IDs match both consoles) |
| Privacy policy, `optOut` | `game.json` |
| README.md | Replace with the new game's intro (keep one line linking to the scaffold) |

Then `./run.sh native-apply` (rewrites each platform project from `game.json`) and commit.

## Step 2: gameplay (ask the owner)

0. Check that people search for it: `python3 tools/store/aso.py demand en <genre and theme words>`, and show the owner the table with the gameplay proposal (`docs/17` §1-2).
1. Settle the gameplay with the owner and write it into `docs/01` §1-3 (rules, win / lose, events, boosters, fail reasons, revive effect); lay out the first 50 levels per `docs/02` §5 (which mechanic debuts where, where the hard levels are, flat difficulty from level 41), and generate only levels 1–10 for launch; the rest are published to R2 after launch (`docs/02` 5.7, `docs/15`). **Write code only after the owner confirms.**
2. Borrow only the genre mechanics; names, characters, icons and UI visuals are all original, never built from any existing game's screenshots (CLAUDE.md hard rule 1).

## Step 3: gameplay code (do directly)

Per `docs/02` §3: pure logic + tests -> level parameters -> board -> the places marked "gameplay" in the level shell -> boosters -> fail-reason copy. Write the difficulty-measuring robot (`core/<gameplay>/bot.ts`), set the scale and `targets` in `levels.json`, pick candidates with `./run.sh level-pick` (`docs/02` 5.8; first `--probe` the current state; if all candidates are too easy, adjust the scale first). For hundreds of levels pick methods from `docs/11` (default plan A in §5) and record which ones in `docs/01` §2. `./run.sh check` and `./run.sh level-verify` pass.

## Step 4: meta numbers (explain the plan first, change after the owner confirms)

`economy.json`: booster unlock levels `features`, booster prices, progress chests, combo tiers. `config/home.json`: home's page keys (`pages`; no tab bar, `docs/09` §6), home side buttons, daily gift combos, free gift, market, platform achievements. `levels.json`: level count, hard-level interval, difficulty curve. `ads.json`: interstitial caps. Then run `./run.sh eco-sim` (with ads and with `--no-ads`) and explain to the owner how much is earned, spent and how many ads are watched per day. Defaults follow the meta loop (`docs/01` §6: free gift page off); turn it on only when the game has a reason, and re-run the sim.

## Step 5: art (briefs for Codex, owner accepts)

Per `docs/03`: set the style first (§2), then draw from the list. These are **placeholders in the scaffold and must be replaced**:

| Placeholder | Location | Replace with |
|---|---|---|
| 16 sample pieces (coloured shapes) | `resources/ui/piece/p01..p16.png`, listed in `pieces` in `config/game_ui.json` | The new game's own pieces |
| Home and chapter backgrounds | `resources/ui/bg/home.jpg` (home and side pages), `chapter_<id>.jpg` | The new game's scenes (9:16, AI-drawn); home by `docs/03` §4.10: small, simple, softer colours, one or two objects, calm behind the columns, always sharp |
| Home shortcut icons and the chapter bar's sign (chest, gift, market stall, map) | `resources/ui/clay/ic_*.png` | The new game's matching set: one icon per image, drawn at 1024 square then scaled, one shared style description, compared side by side before shipping (`docs/03` §5) |
| Achievement and leaderboard icons (none in the scaffold) | `store/achievements/*.png`, `store/leaderboards/*.png` (`tools/store/achievements.py`) | Only for a game with platform boards: 512x512, drawn from its own pictures |
| Store image briefs (TODO template) | `store/briefs/scenes/` | The new game's scene descriptions; `store/gen.sh` draws them (`docs/13`) |
| Loading page: two paintings with the name in them | `client/assets/boot/bg.jpg` (phones), `bg_wide.jpg` (short phones, tablets), numbers in `picture.json` | One picture painted as a whole, hero in action with the title in the scene (`docs/03` §4.12) |
| App icon | `art/approved/logo/logo_1024.png` -> `./run.sh native-icons` | The new game's |
| Hero and Play key of home | `resources/ui/home/hero.png` (1100 x 1000, transparent, foot at the lower edge) and `play.png` (1800 x 444, no words: the code writes "Level N"); the scaffold's are neutral placeholders | The game's own hero, and an object of its world as the Play key (`docs/03` §4.10) |
| Coin, chest, gift, heart, booster icons, level-type icons | `resources/ui/icon/*` | Reuse where possible; redraw those that clash with the new theme (replace with the same name) |
| Cheering heroes on the result page | the pictures of `heroes` in `game_ui.json`, drawn by `heroes()` in `game/result.ts` | The mascot (Animal Out: a 3D cow waving with animals of the level) |
| Result page title and background (Animal Out's "GREAT!" letters and warm sky) | `resources/ui/win/{g,r,e,a,t,x}.png`, `bg.jpg` (`LETTERS` widths in `game/winTitle.ts`) | The game's own title letters and background, or keep them if they fit the theme |
| Chapter pictures (scaffold: plain colour gradients) | `resources/ui/bg/chapter_<n>.jpg`, `game_ui.json` `chapterPictures` | The game's own paintings, one per chapter look: the level background and the chapter card (middle strip) of the level select |

Flat UI parts (buttons, panels, icon keys, white icons, progress bars; `resources/ui/skin/f_*`, `j_btn_*`) are code-drawn: for a new theme colour edit the colours in `tools/art/flat_skin.py` and rerun, no Codex. After adding images run `./run.sh art-compress` and `./run.sh meta`.

## Step 6: copy and languages (do directly)

`i18n/strings.csv`: game name, chapter names, gameplay help and hints. Write each language the way local casual games do, not word for word; if it doesn't fit, shorten it, never shrink the font (`docs/10` §8). Then `node client/tools/i18n.mjs` and `./run.sh font-subset` (needs the source fonts; see the top of `client/tools/font_subset.py`). When the pages stand: `./run.sh page-walk` goes through all of them in every language (`docs/05` §9).

## Step 7: playtest and acceptance (web build, owner accepts on the phone)

**Test on the web build first, the phone only when necessary** (`docs/05` §9, owner 2026-12-10 evening): playtest the game's own gameplay and art on the Mac's web build (`./run.sh`). The scaffold's screens and features (ads, IAP, cloud save, platform services, settings, shop...) are not screenshot-reviewed or retested (owner 2026-12-14, `docs/06` §6); a page the game adds or changes itself is reviewed on the web build against `docs/09` §10 and the `docs/08` §3 checklist. For maxed resources and all levels open build the `playtest` package; robot play starts from the test-mode debug page. For the owner's testing install the test build straight on the owner's phone (iPhone: `./package.sh` 2 -> 5, then `./run.sh phone-install`; Android: test APK through `adb`), never through TestFlight or a test track; if the phone is needed and isn't connected, tell the owner.

## Step 8: release (owner handles accounts and paperwork, AI builds)

Against "What every game ships with" above and `docs/06`:

1. app-ads.txt on the developer website. The privacy policy is the studio's one page, already in `game.json`; agreements, banking and tax are account-level and already active (owner 2026-12-17: not a per-game step).
2. Real AdMob app IDs and ad units, iOS Team ID, privacy policy URL in `game.json`.
3. Analytics: both Firebase config files into `firebase/` (`docs/10` §5.1); register GA4 dimensions, metrics and level events.
4. Cloud save: iOS on by default; Android: Play Games Services per the seven steps in `docs/06` §4, fill the project ID (`docs/10` §5.2).
5. IAP: create products in both stores (Remove Ads is non-consumable), record them in `store/listing.md`; turn off `playtest` in `game_ui.json`.
6. Store copy and review notes in `store/listing.md` (`docs/17`); store image briefs in `store/briefs/scenes/`, images via `store/gen.sh` (Luna low, English approved first, `docs/13` §2-3); the store video is pure animation from AI images (`docs/14` §8); leaderboards and achievements only if the game has them (`store/game-services.md`).
7. `./package.sh` (`docs/10` §4); it runs the release audit on the IPA and AAB by itself. After every upload the version is in `store/uploads.txt` (iOS by itself, Android `./run.sh upload-note android`), committed. No device runs of the release builds: the base is proven (`docs/06` §6, owner 2026-12-20).
8. After creating the Google Play app, set the production countries / regions to everything except mainland China (`docs/06` §4); before running ads confirm the target countries can install.
9. Upload key and password, Firebase files, `game.local.json`, console notes and ids on the owner's external drive (`docs/06` §6.1): once when they are made, once more now.
10. Before submission go through the `docs/06` §6 checklist and `docs/12` §3-6; store pictures checked with `tools/store/sheet.py` in every language (`docs/13` §3).
11. With the first store submission the repo becomes private: add it to `REPOS` in `~/.claude/tools/repo-ci.sh`, then `repo-ci.sh close <repo> <branch>` (`docs/05` §4).
12. Work left for the next version goes into an issue labelled `next-release` with exact steps; every version update starts with `./run.sh release-start`: open PRs and issues first (`docs/06` §6).

## Step 9: promo videos (when the owner asks)

Per `docs/14`: only on request, usually handed to the Orca bot "推广视频". Two things must hold from kickoff so footage can be recorded later:

1. Recording parameters work in test and web builds (`autoplay`, `level`, `lang`, `real`, `fast`, `play`, built into the scaffold), and the robot reaches late levels;
2. If the game has skins, themes or similar looks, add URL parameters so recordings can switch them directly (Animal Out `skin=`, `farm=`); `./run.sh record` passes them through.

For the game's first videos, follow `docs/14` §7: create the material folder on the Mac's drive, record footage, make one sample first.

## Don'ts

- Don't "redesign" the UI by changing scaffold layouts and widgets (top of `docs/09`); ask the owner first.
- No per-platform branches, no project copies; platform differences only in `platform/`, `client/native/`, `game.json` (`docs/10` §1).
- No `cc`, time, `Math.random` or storage in `core/`; no native bridge outside `platform/`; no numbers or copy in code.
- No unit tests for UI or the platform layer; one CI job under one minute, draft PRs first (`docs/05` §3-4).
