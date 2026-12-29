# 05 Development rules

## 1. Code (TypeScript, Cocos project `client/`)

- **Strict mode**: `tsconfig` has `strict` and `noUnusedLocals`; no `any`; narrow JSON values to concrete types.
- Naming: files and variables `camelCase`, classes and types `PascalCase`, constants `UPPER_SNAKE`; page classes are `XxxPage`.
- In `core/`: **no `cc` import**; no time, storage or `Math.random`. Time is passed in by callers, random numbers come from a passed-in `Rng`.
- UI layers (`ui/`, `game/`, `pages/`) only present and forward input, no rule logic; rules always call `core/`. Consider splitting files over 400 lines.
- All UI generated in code (`box`, `img`, `slice`, `text`, `button`... in `ui/kit.ts`), no prefabs dragged in the editor. Taps use `onTap` (built-in press scaling; drags don't count as taps).
- Check `node.isValid` before touching nodes in async callbacks. It stays true until the end of the frame in which `destroy()` was called: where nodes are kept in a list or a pool and sorted out in the same frame, ask `isValid(node, true)`; stop tweens on old nodes before rebuilding a page.
- **Cocos build pitfalls (all checked by `./run.sh check`)**: no `as X | Y` (narrow with a small function); no spreading `Map` / `Set` / iterators (use `Array.from`); `resources.load` passes `err` as `undefined` on success, so test with `if (err)`.
- Comments explain only "why", in English (older Chinese comments are translated when that code is touched). No premature abstraction: extract on the third repetition.

## 2. Config and copy

- All numbers go into `client/assets/resources/config/`, read via `App.config`; no magic numbers.
- All player-visible text goes through `tr('KEY')`, keys like `UI_HOME_START`, translations in `i18n/strings.csv` (one column per language, all filled; then `node client/tools/i18n.mjs` to generate `strings.json`, then `./run.sh font-subset`). Chapter names are copy too (`CHAPTER_N`).
- Art containing text (e.g. title lettering) comes in Chinese and English versions, or is rendered with fonts instead.

## 3. Tests: only what is worth testing

Principle: tests guard against wrong rules and unsolvable levels, not for numbers or coverage.

**Write**

| Scope | Content |
|---|---|
| Gameplay rules (`core/<gameplay>/rules.ts`) | A few cases per rule, obstacle and booster, focused on chain resolution and win / lose boundaries |
| Level generation | Same seed, same output; every level passes by its reference solution |
| Meta systems (`core/meta`) | A few main paths per system; numbers read from `economy.json`, not hard-coded in tests |
| Config consistency | Every booster and chapter has an image and copy (`client/tests/config.test.ts`) |
| Save migration | One case per migration function |
| Regression | When fixing a rule bug, add a case that reproduces it |

**Don't write**

- Unit tests for UI, animation, scenes, `services`, `platform`.
  These are covered by running on the Android phone and acceptance.
- Tests for code that only forwards calls, reads config or assigns values.
- Coverage metrics, snapshot tests, end-to-end automation, abstraction layers and mocks added for testing.
- Duplicate cases for the same logic: one case per behaviour, one per boundary, enough.

The whole unit suite runs locally within 30 seconds; beyond that, delete slow ones and merge duplicates.

## 4. CI (GitHub Actions): one job, under one minute, few runs

All repos share one account's free minutes a month, and **every run costs at least one full minute** (owner 2026-12-23: 「尽量减少CI的用时，因为每个月有免费的CI」). December 2026: 1,461 runs, about 1,700 minutes, used up on the 23rd. So the number of runs counts first, then the runs just over a minute.

**How to work**

1. Open the PR as a **draft** (`gh pr create --draft`) and push to it as often as needed: a draft runs nothing.
2. Finished: `./run.sh check` and `./run.sh level-verify` on our own machine. What CI skips (below) is checked only here.
3. `gh pr ready` once, at the end: that is the one CI run. A push after it costs another run; for more than a small fix set it back first (`gh pr ready --undo`).
4. Merge after green CI, also in a private repo, where GitHub does not enforce it. One PR per finished piece of work; docs, notes and store pictures go into the next one.

**What runs** (`.github/workflows/ci.yml`, only PRs to `main`, one job because every further job costs its own minute):

- `./run.sh check`: `.meta` and image compression checks, save prefix matching `codeName`, grep checks for Cocos build pitfalls, fixed layout and fonts, type checks, `core/` unit tests (beside the other checks)
- at the same time `./run.sh level-verify`: every level passes by its reference solution. Left out when every changed file is one that no level, rule or level tool reads (pages, `ui/`, pictures, sound, translations, native projects); an unknown file means it runs
- art and store pictures are not checked out, except the achievement and leaderboard icons of a game that has them. A new check that reads others adds its folder to the list in `ci.yml`
- a test that needs many seconds because it goes through every level looks at a sample when `process.env.CI` is set, and at every level on our own machines

**What does not run**: drafts; PRs that change only `docs/`, `*.md`, `store/`, `art/`. For the second kind `main`'s rule would wait for the check "CI" for ever while the repo is public, so `ci-docs.yml` reports "CI" as passed there (free of charge); in a private repo the rule is not enforced and nothing runs: merge it after the local checks. A PR with more than 3,000 changed files may get no run although code changed (GitHub's limit): split it.

No runs on every push, no scheduled runs, no export matrix, no devices or emulators, no UI automation, no coverage gates. Level verification fails only on "unsolvable"; difficulty off target is reported, not blocking. A new check must prove it catches a problem that really happened, and the run stays under one minute.

**Public or private**: the scaffold itself is public for good (owner 2026-12-24: 「直接public就行，这个项目不用私有」): its CI is free, nobody opens or closes it, and nothing private goes in. A new game may start public (CI is free there) and is made private with its first store submission (checklist item L5). A reskin starts private: its first commit is a live game's code. No secrets, mail addresses, addresses in the owner's network, private remarks or income numbers in any repo; in a public one run `./run.sh public-check` before a push (a pattern cannot know everything: read the diff too).

**Free minutes used up** (a private repo's run fails at once with a billing message): `~/.claude/tools/repo-ci.sh empty` once a month, then `repo-ci.sh open <repo> <branch>`, run the CI, merge, `repo-ci.sh close <repo> <branch>`. Private CI always first; never change the visibility by hand, another session may hold the repo open.

Release exports (all-platform builds) are a separate manually triggered workflow, not CI.

## 5. Project management (GitHub)

Repos: one per game (a new repo cloned from the scaffold, `docs/00` step 0).

- **Checklist issue**: the new-game checklist issue (`./run.sh setup-issue`, CLAUDE.md hard rule 16) stays open until every item is ticked.
- **Milestones**: M0-M6 from `docs/07`.
- **Issues**: one per independently acceptable task, using the repo templates (feature / bug / art request). Art request issues index the Codex briefs.
- **Labels**: scope `core` `game` `ui` `platform` `level` `art` `docs`; type `bug` `feat` `chore`; platform `android` `ios`; `blocked` when waiting for the owner or paperwork.
- **Project board**: Todo -> Doing -> Awaiting acceptance -> Done. "Awaiting acceptance" = waiting for the owner to look at UI or art.
- **Branches and PRs**: `main` is protected and always runnable; features in `feat/<short>`, fixes in `fix/<short>`; one PR per issue (`Closes #n`), a draft until it is finished (§4), squash-merged after CI passes.
- **Commit messages**: `type(scope): summary`, type one of `feat / fix / refactor / docs / test / chore / art / level`, summary in English. Example: `feat(core): resolve frozen tiles`.
- **Releases**: tag `vMAJOR.MINOR.PATCH` per submission; release notes list each platform's build number.
- Docs and code for a rule change go in the same PR.
- Never commit: Cocos caches and build output such as `client/library`, `client/temp`, `client/build`, `client/node_modules`, `client/.cc-types/`, `art/raw/`, any keys or signing files. Asset `.meta` files are committed (generated by `./run.sh meta`).

## 6. Performance budget (for low-to-mid Android phones three or four years old)

| Metric | Budget |
|---|---|
| Frame rate | Steady 60 in level, never below 45 |
| Draw calls | <= 40 in level, <= 60 elsewhere |
| Cold start to interactive | Targets for mini game and Android set after M0 measurement |
| On-screen elements | The busiest level doesn't drop frames |

Short-lived, constantly spawned effect bits (sparks, ripples, confetti, bubbles) use the object pool (`kit.fxImg` / `recycleFx`); no allocations in per-frame `update` in level; invisible things (alpha 0, scaled to 0) are hidden so they aren't drawn.

**Pictures leave the memory again** (a full-screen picture is 6-11 MB there, whatever its file size): the loading page's painting when it has faded (`ui/loading.ts`), and once home stands every other page is taken down (`Shell.tidy`) and the pictures only they show go (`HOME_NOT` in `ui/res.ts`: chapter pictures, result page). `dropFrames(dirs)` never touches what a node still shows; whoever needs a picture again reads it again. A game with large pictures of its own (scenes, a set of pieces per chapter) adds their folders there.

Measuring a word costs about 10 ms on a phone, because the engine draws it for that: `fit` keeps the sizes of words it knows. Do not measure in a loop or per frame.

Counting draw calls: walk the page's nodes in render order and count texture switches; it matches the engine's `numDrawCalls` closely. Only optimisations that don't hurt quality (mipmaps don't mix with dynamic atlasing, pre-packed atlases lose palette compression, texture compression is lossy; none of these are done).

**Measuring frame rate and memory on a device** (Animal Out measured many rounds on a Huawei VOG-AL00 / Android 10; numbers and process in its `docs/05` §6):

- **Always measure a release build** (re-signed with the debug key, same signature as the test build, installs over it). Debug builds are slow because the engine's GFX validation is on (`cc::gfx::DescriptorSetValidator::update` ~8% of samples, the game thread saturating a core); the same level runs 40 fps debug vs 60 release; debug numbers don't count.
- How: `dumpsys SurfaceFlinger --latency 'SurfaceView - <package>/com.cocos.game.AppActivity#0'` once a second for frame intervals (the layer name needs the `SurfaceView - ` prefix; the bare `#0` layer has only 1 frame); memory `dumpsys meminfo`; busy threads `top -H`; hotspots `simpleperf record --app <package> -t <tid> -e cpu-clock` (`-p` lacks permission). Cold start each run, wait 4 s before sampling; stalls >= 1 s count towards the longest frame.
- The long frame at level switch / level start (100-180 ms) is level loading and model building; players see a transition, not a frame drop.
- Memory line for 3D games: 750 MB. Release other scenes' full-scene textures when switching scenes, or both sets sit in GPU memory; release large card images when leaving a page. Skins share meshes and swap textures, saving much install size and memory.

## 7. Ads and analytics

- Rewarded video always goes through `watchAd(placement)` in `ui/popups.ts`; interstitial caps read `ads.json` (`shouldShowInterstitial` in `core/meta/meta.ts`). Business code never calls platform implementations directly.
- Rewarded video rewards only on `done`, however long it takes (no time limit in the apps; a player who visits the store and returns to finish still gets the reward, `docs/04` §5); failures (`not_ready` / `show_failed` / `busy`) show a message and don't use up a count.
- Analytics go through `App.platform.track`; iOS and Android send to Firebase Analytics, web playtest prints to the console. Events already in the scaffold (new games add their own, such as revive and booster use):

  | Event | When | Parameters |
  |---|---|---|
  | `level_start` | A run starts (`onLevelStart` in `game/flow.ts`) | `level_name` (level number, as text), `level` (level number), `replay` (1 for replaying an already-cleared level; 0 for uncleared levels, however many tries), `coins` (coins held) |
  | `level_resume` | A half-played level goes on, instead of `level_start` | Same as `level_start` |
  | `level_end` | A run ends (`endRun` in `game/flow.ts`): win, loss or quitting, one per run. A run left half way (killed, or walked to Home) goes on later, so it has no `level_end` yet; it ends with `quit` when another level is started instead, on Retry, or when a cloud save takes its place (`reason` `cloud_switch`) | Same as above, plus `success` (1 win, else 0), `result` (`win` / `lose` / `quit`), `moved`, `seconds` (run length); `coins` is the balance at that moment, before the win reward. A game that can't be lost has no `lose`: take it out here and in the code |
  | `ad_rewarded` | Rewarded video finished (`watchAd` in `ui/popups.ts`) | `placement` |
  | `ad_rewarded_result` | Result of every watch-ad tap | `placement`, `result` (`done` / `skipped` closed early / `not_ready` waited but nothing loaded / `show_failed` loaded but didn't play / `busy` previous one still pending / `cancelled` went to background or changed page while waiting, voided) |
  | `ad_offer` | Impression of a watch-ad entry, one per impression (see below) | `placement`, `available` (1 / 0: whether the entry appeared; almost always 1 in builds with ads), `ready` (1 / 0: whether an ad was loaded at that moment) |
  | `ad_interstitial` | An interstitial passes the caps and is due (a "due opportunity", not an SDK request; fill rate uses the ad console's request count) | `level_name`, `shown` (1 / 0), `result` (`shown` played / `none` nothing loaded, or the player left the game in the second before it / `failed` loaded but didn't play / `timeout` no reply within 45 s, moved on, probably still covering the screen) |
  | `ad_load_fail` | Ad load failed (`platformNative.ts`; once per format and error code per launch) | `format` (`rewarded` / `interstitial` / `banner` / `consent` / `consent_form`), `code` (3 no fill, 2 network, 1 bad request, 0 internal error; for `consent` and `consent_form` UMP's own numbers: Android 1 internal, 2 network, 3 wrong use, 4 timeout; iOS 1 internal, 2 wrong app id, 3 network, 4 set up wrongly, form 5-9) |
  | `ad_consent` | What became of a consent question that failed (`core/consentRetry.ts`); none = it never failed | `result` (`late` answered later in the same launch / `none` still failing when the game first went to the background / `waiting` its form was still waiting for the end of a level then; `none` and `late` can both come, `late` counts), `reason` (`offline` / `online`: had the phone a network when the last try failed; `online` = something keeps Google out of reach, such as an ad-blocking DNS), `ready` (1 = consent from before let ads load all the same), `seconds` (since the first failure) |
  | `iap_result` | Price button tapped, one payment flow completed (`buyProduct` in `ui/popups.ts`) | `product`, `result` (`ok` / `cancel` / `pending` / `fail`), `test` (1 for free test-build delivery) |
  | `iap_done` | A paid purchase delivered (`Boot.ts`, incl. re-delivery and restore) | `product` |
  | `iap_restore` | Restore purchases tapped | `ok` (query succeeded), `found` (Remove Ads now owned), `saved` (0 = delivered but not written to the device yet) |
  | `screen_view` | Page entered (`ui/shell.ts`; refreshing the same page doesn't count) | `screen_name`, `screen_class` |
  | `load_start`, `load_done` | The loading page stands; everything is read (`Boot.ts`). `load_start` without `load_done` or `app_ready` = lost while loading | -; `seconds` since the start |
  | `app_ready` | First page shown (`Boot.ts`) | `seconds`, `page` |
  | `app_error` | An uncaught script error or a step that failed (`services/errorReport.ts`); the same one once a launch, at most 5 | `stage`, `reason`, `at` (file and line of our code; no paths, addresses, long numbers or quoted text) |
  | `cloud_signin` | The player was asked to sign in to Play Games for the cloud save | `level_name`, `result` |
  | `review_prompt` | The store's rating card was asked for (`core/meta/review.ts`; whether it showed, the store never says) | `ask_index`, `level_name` |
  | `discord_open` | "Join our Discord" in Settings | - |

  In-level demos, robot play and test mode record nothing; the four ad events (`ad_rewarded`, `ad_rewarded_result`, `ad_offer`, `ad_interstitial`) go through `trackAd` in `ui/popups.ts` and likewise skip robot play and test mode. "First time reaching level N" uses only `level_start` with `replay` = 0. **Parameters registered as dimensions are always sent as text** (booleans as `'1'` / `'0'` by `platformNative.ts`, error codes as `String(code)`): numeric parameters registered as dimensions show (not set) in reports; numbers are only for metrics.
- **Highest level `max_level`** (user property): highest cleared main level, 0 if none, as text. Reported on launch (from the save's progress), after clearing a main level, and when switching to the cloud save (`App.reportMaxLevel`); once reported, every event of that player carries it, so GA4 can count and segment players by it directly. Only rises: the largest reported value is kept on the device (`services/maxLevel.ts`), so a save with less progress doesn't lower it; an uninstall + reinstall is a new user, restarting from the save (including one restored from the cloud). Demo runs don't touch it; test mode, robot play and playtest mode don't report. Native bridge `game.userprop` (Android `FirebaseAnalytics.setUserProperty`, iOS `setUserPropertyString:forName:`). Future user properties also use `App.platform.setUserProperty`: name at most 24 characters, starting with a letter, only letters, digits and underscores, not starting with `firebase_`, `google_`, `ga_`; value at most 36 characters.
- **Register in Google Analytics** (Admin -> Custom definitions; unregistered parameters don't show in reports, data before registration can't be backfilled, numbers appear a day or two after registration). Register before launch, and add new parameters and user properties to this table:

  | Name | Scope | Type |
  |---|---|---|
  | `level_name`, `success`, `result`, `reason`, `replay`, `placement`, `format`, `code`, `available`, `ready`, `shown`, `product`, `ok`, `found`, `saved`, `test`, `page`, `stage`, `at`, `ask_index`, `build` (below) | Event | Dimension |
  | `seconds`, `coins` | Event | Metric |
  | `max_level` | **User** | Dimension |

- **`ad_offer` is one per impression**: an impression lasts from page open to leave, popup open to close (logging on every redraw would log several per open). If the entry appeared, log `available` 1 (at the moment it appears, together with `ready`); if it never appeared by the end, log 0; redraws and waiting for the next ad after watching one stay within the same impression. Fill: look at `ready` and `not_ready` in `ad_rewarded_result`. No entry at all = no impression: free coins out of today's count. "Watch an ad for this one" in the not-enough-coins popup counts towards the entry that opened it; the double in a reward popup is the same impression as the popup that gave the reward. How: pages use `AdOffer` (ask `on()` when drawing, call `end()` in `show` and `hide`); popups that don't change after opening use `offerAd`.
- **Every event carries `build`** (build number, text): Android versionCode (`GameFirebase.start`), iOS CFBundleVersion (`setup` in `GameBridge.mm`), added as a Firebase default event parameter so automatic events (`session_start`, `screen_view`, ...) carry it too; business code does nothing. Register it in GA4 as an **event-scoped text dimension** (table above). Default parameters are stored on the device and rewritten at launch, so the automatic `first_open` on first launch may lack it, and the first `app_update` / `session_start` after an update may carry the previous number. Split data by `build` first; version names can't tell apart two builds with the same name.
- **Only release builds collect analytics**; test builds and Firebase Test Lab stay out of real-player data; switch in `docs/10` §5.1.

## 8. Definition of done

1. The related docs are updated.
2. CI passes.
3. The relevant flow was actually run on the Android phone (§9; except pure-logic changes covered by unit tests).
4. Platform capabilities were verified in that platform's dev tools or on a device; anything unverified says "not verified on X" in the PR description.
5. No new magic numbers, hard-coded copy or cross-layer calls.
6. For a new game: the matching checklist-issue items are ticked (`./run.sh setup-tick`).

## 9. Dev machine and test machine

- **Linux dev machine (where the AI lives)**: only code, config, docs and level tools; runs Node checks and unit tests (`./run.sh check`, `./run.sh level-verify`, `./run.sh eco-sim`) and `git`. Anything needing Cocos Creator (builds, playtests, screenshots, UI acceptance, packaging) is not done here.
- **Mac test machine (Cocos Creator 3.8.8, Xcode, Android Studio)**: builds, playtests, screenshots and packaging happen here. In the owner's setup it is the Orca environment `Mac-Image-Worker`, driven by the AI with the `orca` CLI, no manual steps for the owner; a new game's repo is first cloned on the Mac and registered with `orca repo add --environment Mac-Image-Worker --path <repo path on the Mac>` (ask the owner where the first time). Mac worktrees live under `/Volumes/<drive>/projects/orca-workspaces/<repo>/<name>`.
- **Sync only through git**: commit and push on Linux; on the Mac `git checkout -- client && git pull --ff-only` (Cocos builds rewrite `.meta`, so restore first). `./run.sh` playtest, `serve` and `editor` do this automatically (`NO_PULL=1` skips). The Mac can't see unpushed changes. A picture tried out there by hand in `resources/` needs `./run.sh meta` before the build: without its `.meta` Cocos imports it as a bare texture, the game finds no picture and says nothing.
- **Test on the web build first; the Android phone only when necessary** (owner 2026-12-10 evening, replaces the 2026-12-04 "phone only" rule): playtests, screenshots, UI checks and regression run first on the web build on the Mac. Type checks, unit tests and level verify still run but don't count as UI testing.
- **Testing on the web build** (on the Mac): `./run.sh` (build, serve, print the address; playtest mode), `./run.sh level <n>`, `./run.sh page <id>`, `./run.sh real` for the real save, `./run.sh serve` to reopen the last build; look and act with `./run.sh cdp shot <file> | tap <x,y> | eval '<expr>' | logs | size 375x667 | open '?page=shop' | burst | watch`, a browser **without a window** that starts by itself and ends with the server, also beside `./run.sh lan` (`docs/10` §9.1 for robot play). **Drags**: `./run.sh stroke <folder> --watch='<JS>' '<name>@<level or page>: 0.5,0.8,0 0.5,0.4,160 up'` moves a finger (or two) with real touch events and leaves every frame on one sheet, the watched value with its times, and how late the picture follows the finger; use it for every gameplay with a stroke and to compare its feel with a recording the owner gave (`tools/cocos/stroke.mjs`). The web build has the test platform: ads, IAP and cloud save are stand-ins there.
- **Every page in every language**: `./run.sh page-walk [375x667 390x844 768x1024] [languages] [--only=level,pack]` while the web build is being served, about two minutes a size (`client/tools/ui/page_walk.mjs`). It looks at what the engine draws: anything over a key, a key outside the screen, a word wider than its key, a text that does not fit, a line broken inside a word or before a closing sign, a font the browser refuses; and leaves one picture per language and the list of all texts of several lines (`lines_<size>.txt`, read it once) in `client/build/walk/`. Before the build for the owner, and after a change of texts, sizes or a page. New pages of `ui.register` come along by themselves; **a game adds the states of its own level to `STATES`** (tray full, lesson, booster chosen, third row opened, every line the game can say; small boards and long texts too): a next card drawn over the lower half of a key was seen on the phone only (2026-12-27), because no picture of a level's start shows it.
- **No Chrome window on the Mac** (owner 2026-12-24: 「以后浏览器都用 Orca 的浏览器，不要用 Chrome 浏览器了，不然抢鼠标」). To play or show the web build use the browser inside Orca: `orca tab create --environment Mac-Image-Worker --worktree path:<checkout on the Mac> --url http://localhost:<port>/ --json`, then `orca viewport --environment Mac-Image-Worker --page <id> --width 390 --height 844 --mobile`; no `--focus`; close your own tab when done. From another device `./run.sh lan`. Console and store pages that need a sign-in: the owner's own Orca tabs, where they are signed in (`orca tab list --environment Mac-Image-Worker --worktree all`), one session at a time, left where they were found, never closed; a page that asks for a password goes to the owner. No `orca computer` and no AppleScript on a Chrome window.
- **When the phone is necessary**: in a game, only the owner's test build and a crash or layout problem the owner reports (owner 2026-12-20, `docs/16` §5). In a scaffold PR that changes these features, what the web build can't show: real ads (load, show, reward, close), IAP and restore, cloud save, platform login, scores and achievements, native bridges and plugins, safe area / notch and device-specific layout or performance, startup and crashes on a real device, release-build checks before submission, and builds handed to the owner to play. Otherwise don't take the phone (it is shared between tasks).
- **A new game doesn't retest the base** (owner 2026-12-14: 「以后新游戏都不用测试探测、截图测试以及支付功能，因为底座本身都是没问题的，你只用把参数替换就行了」): the device checks above for ads, IAP, cloud save, platform services, analytics probes and screenshot review of the scaffold's screens are done when the **scaffold** changes those features, not by each game. A game only replaces parameters; its device time is the owner's test build, nothing else (owner 2026-12-20: no ATT-decline, archive-startup or store-installed runs per game either).
- **Testing on the Android phone** (on the Mac, only for the cases above):
  1. `adb` lives in `~/Library/Android/sdk/platform-tools/` (or `$ANDROID_HOME`, `/Volumes/*/Android/sdk`). First `adb devices -l`: **no phone, not authorised or can't unlock: stop and tell the owner**; never substitute an emulator for a phone-only check. The phone is shared between tasks; check whether another task is using it.
  2. After pushing and `git pull` on the Mac, build a test APK: `printf '3\n1\n' | ./package.sh` (3 Android -> 1 debug APK, test ad units).
  3. Install and launch: `adb install -r <printed apk>`, `adb shell input keyevent KEYCODE_WAKEUP`, `adb shell monkey -p <package> -c android.intent.category.LAUNCHER 1`. If install fails because the phone has the same package with another signature (store-installed), ask the owner first; never uninstall it yourself (the save would be lost).
  4. Look and act: `adb exec-out screencap -p > <file>.png` for screenshots, `adb shell input tap <x> <y>` / `input swipe` to tap (coordinates are screenshot pixels), `adb logcat -d` for logs. To skip levels, watch robot play or add coins: test mode (on by default in test builds, test buttons directly in settings; in release builds tap the settings title 10 times within 10 s, `docs/10` §9); for maxed resources and all levels open: set `playtest` in `game_ui.json` to `true` before building (through git; revert before release). The Huawei test phone keeps app logs below level E out of `logcat`: a debug build's script inspector has them (`adb forward tcp:46086 tcp:43086`, `http://127.0.0.1:46086/json`; `System.entries()` lists the modules, `App.platform.adStatus()` the state of the ads).
  5. Look at one page without tapping there: a native test package takes the web build's flags once from its save, key `launch` (`page=store&lang=ar`, `services/launch.ts`); with `shot=3` it writes the screen 3 s after the first page into its own folder as `shot_<w>x<h>.rgba` (`services/shot.ts`), for an iPhone, which the Mac can neither photograph nor tap.
  6. Finish: `adb shell am force-stop <package>`. Only install, uninstall and clear this game's own test package; never touch other apps or data on the phone.
- What emulators can't replace: IAP, cloud save and ads need a real device with the store's services (`docs/06` §6).
- **Handing over for testing**: install the test build straight on the owner's phone: iPhone `./package.sh` 2 -> 5, which only builds and signs (team, test ad units), then `./run.sh phone-install`: it takes the phone's lock (`/tmp/owner-iphone.lock`), installs, compares the save before and after (copies in `~/.local/state/phone-saves/`; a save that only went on, because somebody played meanwhile, is said to be fine), opens nothing unless told `--open` and gives the lock back. **Building never installs**: the owner may be playing. Locked, not connected or asking for trust: tell the owner, don't work around it. Android the test APK through `adb`. **Never TestFlight or a Play test track for the owner's checks** (owner 2026-12-14: 「直接把测试版装我手机，以后不用testflight」); the App Store upload (2 -> 6) is only the build going to review.
- **Read-only first**: on the Mac, apart from git sync, `./run.sh`, `./package.sh` and `adb`, don't change files, install software or touch other projects.
- **Moving files between machines**: files the repo shouldn't carry (store pictures, builds, recordings, exported zips) go over the owner's own file server instead of base64 through Orca terminals. Address, tools and rules: see the owner's private rules, never a repo. Ask the owner before deleting a folder or files you didn't put there. No secrets through it (keys, `.p8`, keystores, tokens).
- **No phone at hand: real devices via Firebase Test Lab** (free plan 5 physical and 10 virtual runs per day; Google says it shuts down 2027-09-30, check it still exists): Firebase console -> Test Lab -> Run a test -> upload -> pick devices under custom (Android Pixel 5 API 30 is physical; iOS has iPhone 16 Pro) -> duration 10 minutes.
  - **Upload only builds with test ad units**: Android debug APK (`./package.sh` 3-1); to check the release R8 config, after 3-1 run `./gradlew assembleRelease` in `client/build/android/proj`; iOS: the device build from 2-5 (without a connected phone the command errors out after building; put the `.app` into `Payload/`, zip it, rename to `.ipa`). Release builds (AAB, IPA) carry real ad units; the robot would tap ads randomly, which is invalid traffic; never upload them.
  - The robot only recognises system widgets, not canvas buttons, so it can't reach a level on its own: give it a Robo script tapping coordinates: settings -> tap the title 10 times for test mode -> difficulty lab -> enter a level number -> robot play, with a screenshot every few seconds. `ADB_SHELL_COMMAND` in the script isn't run through a shell, so semicolons don't chain; write `sh -c input${IFS}tap${IFS}540${IFS}640;sleep${IFS}0.2;…` (no spaces at all). The test interstitial's close button can't be found by description; close it with `PRESSED_BACK`.
  - Results: the screenshot tab shows each step, the video shows the result page and banner position, the logs tab shows crashes; iOS has no screenshots or video, check `syslog.txt` in the artifacts (how long the process lived, any crash records). Test builds collect no analytics and also turn it off when they detect Test Lab (`docs/10` §5.1), so the robot never reaches GA4.
  - Robot play doesn't save progress; progress-gated things (auto daily gift popup, pause banner, ...) can't be tested this way.
  - After a scaffold change to the engine, an SDK or native code, the archived app must launch once on a real iPhone (`xcrun devicectl device install app` with the app inside `app.xcarchive`, launch, check after a few seconds that the process is alive; afterwards reinstall the 2-5 test-ad build): Test Lab and simulators can't replace this; missing files in the archive show up only this way.
- **Acceptance wording**: "actually run" in §8 means run on the web build, plus the phone for phone-only parts. The PR description says what was tested where (web / phone); anything not tested says "not verified".
