# 04 Architecture

## 1. Stack

| Item | Choice | Note |
|---|---|---|
| Engine | Cocos Creator 3.8.8 | WeChat mini game, Android, iOS and web are official build targets; on the Mac at `/Applications/Cocos/Creator/3.8.8/` |
| Language | Strict TypeScript | |
| Project | `client/` in the repo | |
| UI | All generated in code; one scene `main.scene` holding only `Boot` | No prefabs, so UI can be written on Linux |
| Unit tests | Node's `node --test` + `tsx`, `core/` only | Runs on Linux, no Cocos |
| Static checks | `tsc` (three configs: core, tools, UI) + a few greps in `./run.sh check` | |
| Backend | None | Local save + platform cloud save; leaderboards via platform services |

## 2. Layout

```
game.json                 # identity: name, version, package, ad units, WeChat appid, languages (docs/10)
run.sh  package.sh        # run / check / tools; builds (docs/10 §4)
i18n/strings.csv          # copy source, one column per language
docs/                     # docs (single source of truth)
store/                    # store copy, store image briefs, app-ads.txt
studio/                   # studio splash: parameters and generator (studio/README.md)
art/                      # art briefs/, style samples style/, approved sources approved/ (raw/ not committed)
tools/
  cocos/                  # .meta generation (meta.mjs), browser debugging (cdp.mjs), locate Cocos (creator.sh)
  native/                 # rewrite native projects from game.json (apply.mjs), app icons (icons.py)
  wechat/                 # move WeChat assets online (remote.mjs), lossless PNG recompression, clean old assets (prune.mjs)
  web/serve.mjs           # LAN serving
  art/flat_skin.py        # code-drawn flat UI parts
  store/                  # store image export (export.py), listing check (check_listing.py), achievement icons
  setup/issue.mjs         # new-game checklist issue (setup-issue / setup-tick / setup-left)
  release/start.mjs       # version update: open PRs and issues first (release-start)
  promo/  record/         # promo recording, editing, publishing (docs/14)
client/
  assets/
    scenes/main.scene     # the only scene: holds Boot
    boot/                 # local mini bundle: loading background, logo, fonts, loading copy (in the install package)
    scripts/
      Boot.ts             # startup: canvas, loading page, platform, config, save, copy, fonts, page registration
      core/               # pure logic: no cc import, no time, storage or Math.random
        demo/             #   sample gameplay (replaced by the new game's, docs/02)
        meta/             #   meta systems: lives, coins, wallet, IAP, boosters, chests, daily gift, tasks, wheel, collection, daily challenge, combos, leaderboards, achievements, save structure
        rng/  util.ts  config.ts (config table types)
      services/           # app (global entry), config, save, audio, clock, launch (debug parameters)
      platform/           # platform layer: PlatformBase interface + debug / wechat / native implementations
      ui/                 # UI framework: kit (widgets), fx (animation), shell (pages and headers), popup / popups, screen (adaptation), scroll, i18n, res (assets), loading (loading page), mockAd
      game/               # in level: gameView (shell), board (sample board), flow (level flow), result, levelKind, labHooks, honors; homeShow (home showcase)
      studio/             # studio splash (same in all games)
      pages/              # home, shop, coin store, level select (chapters), tasks, daily challenge, wheel, collection, daily gift / gift / market, profile, leaderboard, lock page, ad test
      devtools/           # test-mode-only difficulty lab and robot play (docs/10 §9)
    resources/            # everything loaded at runtime via resources.load
      config/             #   economy / levels / cards / ads / game_ui / home / platform.json
      i18n/strings.json   #   generated from i18n/strings.csv
      ui/  card/  audio/  font/
  native/engine/          # native projects (Cocos template + our bridge GameBridge, ads GameAds, SceneDelegate)
  build-config/           # command-line build configs per platform (rewritten by apply.mjs)
  build-templates/        # WeChat build templates
  tests/                  # core unit tests
  tools/                  # level verify, coin simulation, copy generation, font subsetting, size compression, audio
```

Dependencies only point down: `pages / game → ui → services → core`, `services → platform`. `core` depends on nothing; `platform` never touches UI (the simulated ad page is injected by `Boot`).

## 3. Boot flow (`Boot.ts`)

Canvas and camera -> loading page (boot bundle, covered by the studio splash) -> resources bundle (downloaded online on WeChat) -> platform init, config, save -> copy -> fonts -> images the first page needs -> UI shell, page registration -> home (if the first page has `whenReady()`, e.g. a level building its 3D scene first, the loading page stays and the bar's last stretch crawls, up to `firstPageWait` s in `game_ui.json`). Each step takes a share of the progress by weight; failures retry silently 3 times, then show "Retry" while retrying in the background every so often. After the first page appears, level images, cards and result images keep loading in the background. On a player's very first launch, with progress within the first `directStart` levels, the game goes straight into the level; later launches open on home.

A win is settled and saved the moment the last move lands (`flow.settleWin`); animations only change pages afterwards. Level loads carry a generation number: if another run started while waiting, the stale load writes nothing.

Debug builds (from `./run.sh`): console `gsDebug.ui.go('shop')`, `gsDebug.Popups.livesPopup()` open pages and popups directly; uncaught errors are drawn at the top of the screen; URL parameters `?level=N&play=1`, `?autoplay=1`, `?page=<name>`, `?real=1`, `?notch=1`, `?capsule=1`, `?ads=0/1` (`services/launch.ts`).

## 4. Core logic

- Gameplay rules are deterministic state machines: mutate the board in place and return the step's events; UI only animates events and never derives rules; logic completes instantly while animation catches up, so rapid taps never drop input (`docs/02` §2).
- Meta systems `core/meta/*`: each module is a set of pure functions taking save, config, current time (seconds), date (day number) and random numbers, returning results and mutating the save in place. UI layers get time from `services/clock.ts`.
- Random numbers `core/rng/rng.ts` (mulberry32, seedable, identical across platforms).
- In-level timing (timers, combo window, run duration) follows real time (`tick` in `gameView`, from `game.totalTime`): adding a fixed 1/30 s per frame would stretch time on phones below 30 fps. Background or hitch gaps count at most 0.25 s, never charged all at once.

## 5. Platform layer

`platform/platformBase.ts` defines the interface; `platform/index.ts` picks an implementation for the runtime at startup:

```ts
showRewarded(placement): Promise<'done' | 'skipped' | 'not_ready' | 'show_failed' | 'busy'>  // finished / closed early / not loaded / loaded but didn't play / previous still pending
interstitialReady(): boolean            // interstitial loaded? if not, no waiting overlay
showInterstitial(placement, late): Promise<'shown' | 'none' | 'failed' | 'timeout'>  // shown / nothing loaded / loaded but failed / took too long, moved on (call late if it later turns out shown)
loadBanner() / bannerSpace(): number    // load a banner in the background; once loaded, its top edge's distance from the screen bottom as a fraction of screen height, else 0
showBanner(placement) / hideBanner()
adsAvailable(): boolean                  // can an ad play now; if not, a watch-ad tap spins and waits (docs/01 §7)
onAdsChange                              // ad loaded / consent changed
beforeAds / onAdEvent / setAdsPaused(on) // click guard (docs/01 §7.1): read the state before the first request / an ad was shown or clicked / no ads until false
getProfile()
getRankList(board, top) / submitScore(board, value) / rankSignIn() / rankDemo()   // leaderboards (§6.1): read top N plus own row / submit / ask the platform to sign in / is this build's board sample data
reportAchievement(id, percent) / showAchievements()   // achievements: report progress (100 = earned) / open the platform's own UI
loadData(key) / saveData(key, value)
cloudWatch(onData) / cloudSave(text, progress)   // cloud save (§6): hands the cloud copy to onData when it arrives; no-op when off or unsupported
share(payload) / vibrate(kind) / track(event, params)
setUserProperty(name, value)             // analytics user property (highest level max_level, docs/05 §7)
hasCapability(cap): boolean              // 'ads' | 'share' | 'leaderboard' | 'ad_test' | 'privacy_options' | 'health_notice' ...
launchQuery() / systemLanguage() / safeArea() / menuButton()
iapStart(items, got) / purchase(id) / restorePurchases() / iapPrice(id) / iapRefresh() / onIapChange   // IAP (docs/10 §5.3)
isDevBuild() / openPrivacyPolicy() / openPrivacyOptions()
```

| Implementation | Calls | Ads | Save |
|---|---|---|---|
| `debug` (browser playtest) | none | Simulated ad page (finish / close early / load failure); follows `ads.enabled` in `game.json`, `?ads=0/1` overrides, `?banner=0` simulates no banner fill | `localStorage`, key prefix `<codename>.` |
| `wechat` | `wx` | WeChat ads (rewarded, interstitial, banner; `ads.wechat` in `game.json`, empty = no ads) | Local |
| `native` (iOS and Android share one TS file) | Native bridge (`game.*` events via `jsbBridgeWrapper`) | AdMob + UMP (plus ATT on iOS); `track`, user properties and script errors go to Firebase (when on, `docs/10` §5.1) | Local + cloud save (when on, `docs/10` §5.2: iCloud key-value store on iOS, Play Games Services on Android) |

Rules: `wx` and native bridges appear only in `platform/`; business code branches on `hasCapability`, never platform id. Every ad path has a fallback: failure to play counts as not watched, and watch-ad entries always remove their overlay, never blocking the flow. On WeChat, if `show()` hasn't played within 10 s, stop waiting; once playing, stop waiting for the close callback after 30 s for interstitials and 120 s for rewarded (WeChat occasionally drops callbacks). Native: **rewarded has no time limit**; native always answers (immediately when not loaded or failed, on close otherwise); treating a timeout as "not finished" would deny rewards to players who visited the store or watched a long ad. Interstitials move on after 45 s (`timeout`); a later "shown" goes to `late` to update the caps. **On iOS the game sleeps behind a full-screen ad** (`cover` / `uncover` in `GameBridge.mm`, the same path as going to the background): Android stops it by itself, on iOS it kept running and drawing on the main thread that also handles the ad's taps and its close key; a timer wakes it if the dismiss callback never comes.

**Banners**: UI never calls the platform directly; it goes through `ui/banner.ts`: `bannerTop(level)` returns the banner's top y (null in early levels or when not loaded, and it starts a background load); the UI reserves that space and then calls `showBanner`; if not loaded that time, nothing shows and no space is left (a late banner popping in shifts buttons and causes mis-taps). It hides automatically while another popup or overlay is up (full-screen ads, level loading) and returns after. Placement is the platform layer's job: Android draws edge to edge, so the banner moves up by the window's system bar and cutout insets (`GameAds.applyBanner`) and is discarded and reloaded when the window width changes; iOS sits on the safe-area bottom; WeChat sits on the safe-area bottom using the current window and the banner's real height.

## 6. Saves

- One JSON-serialisable object (`SaveData` in `core/meta/save.ts`, `create` / `load` in `playerData.ts`) with a `version`. No migrations during development: a wrong version starts a new save, missing fields get defaults; migration functions only once the structure changes after launch.
- **Wrong-typed fields are fixed before use** (`PlayerData.load`: `coins` stored as text `"60"` plus 30 would become `"6030"`): numbers stored as text are converted back, `null`, negatives and other types get defaults; a broken level is recovered as the highest level in the star records plus 1, not from scratch; fixed fields are logged in one console line.
- Key moments (wins, spending, rewards) write locally at once, then push a copy to the cloud once the local write succeeded (`services/save.ts`; see "Cloud save" below). Write failures aren't thrown to callers: show "progress not saved", retry after 5 s, in-memory progress continues.
- **Only release builds use cloud save**: only IPA and AAB built by `package.sh` (`release` in `platform.json`) read and write it; test builds (APK, iOS builds installed on a phone, Xcode project) share the package name and the iCloud key / Play Games project with release builds, so progress changed by debug cheats and level skips must neither reach nor be pulled from the real cloud save (`PlatformNative.hasCloud`). Cloud save is verified on TestFlight / Play internal testing.
- **Local saves are separate too**: test builds add `test.` to local save keys (like `mygame.test.save`, `PlatformNative.storeKey`); release builds keep the original keys. On iPhone, app data survives switching between a test build and a TestFlight / App Store build, so the split keeps test data out of the release build and thus out of the real cloud save; old test saves aren't migrated. When editing saves for debugging, remember the `test.` key.
- **Purchases are never lost**: coin spending and item use go through `core/meta/wallet.ts`, which tracks how much of each purchase remains unspent (`paid`, `paidTools`); switching to another save carries over the unspent part of purchases that save hasn't seen, and Remove Ads is taken from whichever side has it (`Iap.carry`). **Delivered order IDs are remembered forever** (issue #7): details (`iap`, `bought`, `paid`, `paidTools`) keep only the latest 60, while every order ID's fingerprint (`Iap.mark`, 53-bit hash) is kept in `iapAll`, and `Iap.has` checks both; previously the 61st purchase evicted the 1st, so a store re-sending the 1st, or an old save still holding it, delivered again. When merging, **fingerprint-only orders from the cloud copy don't merge their fingerprints** (their remainder is unknown, and marking them as received here would block recovery when a copy with details arrives later); **when switching to the cloud copy, every order ID recorded locally merges over** (`own` in `Iap.carry`: received and spent on this device; without it a later old snapshot carrying that order's details would deliver again). Playtest saves use a separate key (`save_playtest`); purchase delivery always writes the real save.
- **Cloud save** (on for every game, `docs/10` §5.2): progress survives uninstall and phone changes. Uses the system's own services, no server, no login button.
  - iOS: iCloud key-value store (`NSUbiquitousKeyValueStore`), available when the user is signed in to iCloud. The whole save in one key (tens of KB, limit 1 MB).
  - Android: Play Games Services v2 "Saved Games", auto sign-in at launch; without a Play Games account or sign-in, only the system auto backup remains (`allowBackup` in the manifest, about daily, not guaranteed). Uploads batch every 10 s, immediately on going to background.
  - **Unsent saves are re-sent** (Animal Out issue #10 items 4-5; each native side keeps a "pending sync" copy):
    - Android (`GameCloud.java`): if Play Games isn't signed in at launch, the latest batched copy is kept; on returning to foreground and when the network comes back, sign-in is checked again (at least 30 s apart). Two kinds of not signed in: **transient** (sign-in check error, no network) retries itself after 1, 2, 4... 10 minutes, and if this phone has signed in before and the network is back, asks Play Games to sign in (`signIn()`, at most 3 times per run; no UI for previously signed-in users); **the player declined** (network fine, explicit "not signed in"): never asks, never shows the sign-in UI. After sign-in, **first read the cloud copy and hand it to the script** (which merges its purchases), and only after a successful read upload the pending copy; if the read fails, retry after a minute. Kept only for this run: if the game is killed before sign-in, the next launch pushes when the script writes the save.
    - iOS (`GameBridge.mm`): writing to the key-value store only reaches the local cache, and the system never says whether it uploaded; writes made after a reinstall and before the first iCloud download completes are discarded wholesale. So the last copy pushed by the script is also saved as a file (`game_cloud_pending.plist` in Application Support, survives kills) and compared with the store's copy at launch, on returning to foreground, after the first download (`InitialSyncChange`), on iCloud account change and on changes from other devices: if the store's is better, drop the pending one (the store's goes to the script as usual), otherwise write again. It is dropped only when superseded by a better cloud copy or the script's next push. On **quota exceeded** notices: don't hand the cache to the script as the cloud copy; keep the pending copy. **Size counts UTF-8 bytes** (limit 900 KB; counting characters undercounted Chinese-heavy saves); oversize isn't uploaded, one console line. **Kept per iCloud account** (Animal Out #10 review item 1): each pending copy records the account signed in when it was pushed (`ubiquityIdentityToken` archived, decoded for comparison) and is only re-sent to that account's store, at most 4 accounts; after an account switch the old account's copy stays out of the new account and can still be sent after switching back. When not signed in to iCloud, or the identity changed but the store's account-change notice hasn't arrived, neither push nor record (local saves are unaffected; the next save after sign-in / switch pushes). **The local save has an owner too** (Animal Out #10 review): the first push while signed in records the account (`game_cloud_owner` in `NSUserDefaults`); afterwards, if pushes or reconciliation find a different account, native doesn't push but sends `game.cloud {data: the new account's cloud copy or empty, switched: true}`. The script (`offerSwitch` in `services/save.ts`, deferred during levels and ads) stores the original local save in `save_other_account` (at most 4, each tagged with its account), switches to the new account's cloud copy (or a new save; settings stay local; the previous account's purchases don't carry over), and only after the local write succeeds sends `game.cloudclaim`, whereupon native changes the owner and resumes uploads. If storing or writing fails, no switch; better not to sync for now. **Switching back to a used account** (A -> B -> A, Animal Out #10): native gives each account a device-local number (`game_cloud_ids` in `NSUserDefaults`, token-to-number map, at most 8) and includes `account` (new) and `from` (the local save's previous owner) on switches; the script compares A's stored copy with A's cloud copy using `compareCloud`, carries over purchases from the other, pushes the stored copy to A if it wins (progress made before leaving A that never uploaded), and deletes A's entry after merging. When the stored list is full the oldest is dropped, but entries for the account being switched back to are read first and neither dropped nor counted (after rotating 5 accounts, switching from E straight back to A finds A's entry oldest), and deleted only after the local write succeeds; if writing fails both stay for the next switch (Animal Out #10 review). Only the same account's stored copies are ever read; other accounts' never come in; entries without a number (stored by old native code) are ignored.
  - WeChat: not done (cloud development's database could serve). Browser playtest has none; playtest mode (maxed coins) doesn't use cloud save.
  - **Which copy wins** (`PlayerData.compareCloud`): the higher level; on equal level, the later save (`savedAt`). If the cloud copy wins it is applied (settings stay local: sound, music, vibration, language belong to the device); if the local one wins it is pushed. Missing fields are filled either way. Unusable cloud copies come in three kinds (issue #7): **saved by a later version** (`version` greater than this client): not used, not touched, readable after updating; **corrupt** (unparseable, no or older version, wrong-typed fields): not used, but if its progress is higher native won't let the local copy overwrite it, so the local backup could never upload; the script first stores the raw text locally (`HOLD_KEY` in `Save`, a string array, each copy stored once, distinct copies never overwrite each other, at most 8; it may contain purchases to recover later), then pushes the local copy with `replace` (that raw text) asking native to replace it; if storing fails, no replace; **read failure** (native couldn't read the body): not handed to the script, native doesn't overwrite, retries later. Once the cloud copy is usable again, pushes stop carrying `replace`.
  - **When to switch**: not during a level, on the result page, while a temporary save is active, or while a rewarded video is playing (`App.save.hold()`: switching mid-ad would deliver the reward to the replaced save); switch on reaching another page (`Boot` checks every second); afterwards all pages redraw back to home with "Progress restored from the cloud" (`CLOUD_RESTORED`). A copy that arrives during startup loading is applied directly without a message. If another copy arrives while one is pending, it replaces the pending one only if better.
  - `savedAt` only moves forward: if the phone clock went back, write 1 ms after the previous value, or new saves would be treated as old and swapped back.
  - **Native gatekeeping** (`GameCloud.java`, `GameBridge.mm`, same rule as `compareCloud`; change all three together): when the cloud copy is better, don't overwrite; hand it back to the script. On first launch after reinstall, before the cloud copy arrives, a level-1 save written locally can't wipe cloud progress (iOS also discards writes before the first iCloud download and re-sends after, see "Unsent saves are re-sent" above). **Version first** (issue #7): if the cloud copy was saved by a later version, this old client never overwrites it regardless of level, and ignores `replace` (previously only level was compared, so a newer version's level 8 could be overwritten by an old client's level 12); on equal versions compare level. A cloud copy byte-identical to the script's `replace` is overwritten. On Android an empty cloud body is overwritten (nothing to lose; otherwise a higher level in the metadata would block forever); an unreadable body isn't, retry after a minute. Android resolves conflicts between two devices itself (`RESOLUTION_POLICY_MANUAL`): both copies go to the script first; the cloud keeps the newer version, or on equal versions the higher progress (stored as the slot's `progressValue`); if one body is unreadable, leave it for next time.
  - "Progress" means `level`: if a new game's progress isn't an ever-rising level number (can go back, several tracks), change `compareCloud` and both native sides before enabling.
- **Temporary saves** (`Save.sandbox()` / `leaveSandbox()`): for playtests and robot play in test mode of built test packages (`docs/10` §9). While active, `data` is a copy of the real save; changes stay in memory and aren't written locally; returning home swaps the real save back; a pending retry of a failed real-save write still writes the real save (`tests/save.test.ts`).
- Time-based features (daily gift, daily counts, weeks) use local time and don't guard against clock changes, with one exception: a date going back by up to one day (travelling west across time zones, clock corrections around midnight) counts as the same day, without resetting daily counts, sign-in, tasks, daily challenge or weekly progress (`Daily.isNewDay`); forward, or back further, counts as a new day. Plain "date differs, reset" would let a time-zone flip re-claim everything and wipe weekly points.
- Midnight with a page open: `Boot` checks the date every second and calls the current page's `refresh()` on a new day (daily challenge, tasks, lottery, gift red dot move to the new day).

### 6.1 Leaderboards and achievements

Rules and pages in `docs/01` §4.14; console setup and enabling in `docs/10` §5.4. All data lives on the platform; the game stores no one else's scores.

| Layer | Does |
|---|---|
| `core/meta/rank.ts`, `achievements.ts` | How both boards' scores are computed, when the week starts, whether achievements are earned; save `home.stats`, `home.achieved` |
| `game/honors.ts` | Counts on wins, collecting, daily gifts and booster use, checks achievements, submits scores, reports achievements, shows toasts; re-submits on first reaching home after launch |
| `platform/` | `getRankList` / `submitScore` / `rankSignIn` / `reportAchievement` / `showAchievements`; in-game IDs (`level`, `week`, `level_10`...) map to console IDs here (`games` in `platform.json`). Message table at the top of `platformNative.ts` |
| Android `app/cloud/on/.../GameRank.java` | Play Games Services v2, same project, SDK and switch as cloud save (`GAME_CLOUD`). Reads the public board (25 rows per call; 50 rows = two pages) + own row; achievements only "unlock" |
| iOS `game/GameRank.mm` | Game Center (GameKit, built in; `GAME_CENTER`). The weekly board is a recurring leaderboard created in the console; reads return the current period |
| `pages/rank.ts` | Leaderboard page (a home key) |

- **The leaderboard page currently draws the simulated board** (`rank.source` = `demo` in `config/home.json`, `core/meta/rankDemo.ts`, `docs/01` §4.14) and doesn't call `getRankList`; score submission and achievements still go to the platform. The points below apply when `source` = `platform`.
- **Only release builds talk to the platform** (`rankLive` in `PlatformNative`: `release` and both board IDs configured). Other builds have `rankDemo()` true; the board is sample data from `platform/rankDemo.ts`, own scores stay in memory and are inserted into the sample board for preview; achievements aren't reported.
- **Sign-in**: Android signs in to Play Games automatically at launch; if not signed in, tapping "Sign in" on the leaderboard page asks (account picker). iOS has no "am I signed in" call; the only way is handing `authenticateHandler` to the system, done on first leaderboard use (test builds never touch Game Center); when the system wants to show its login UI it is held until the player taps "Sign in"; after several cancels the system stops offering UI and sign-in is only possible in Settings -> Game Center, which the page mentions.
- **Unsent submissions are kept**: each native side keeps unsent scores (highest per board) and achievements and resends after sign-in and on returning to foreground. Weekly scores carry `until` (end of that week, `Rank.until`; 0 for the levels board): past that moment unsent ones are discarded, a new week's score replaces an old week's even if smaller, and an old score returned after a failed send never overwrites a new one (Animal Out #74 review: an old week's big number submitted into a new week can't be undone since the platform keeps the highest); kept only in memory; after a kill the script resubmits at next launch (`Honors.sync`).
- **Board reads time out**: after 20 s without a reply the script treats it as failed (the page shows "Retry"); each read carries a request number so late stale replies never draw onto another tab.

## 7. Package size and loading

- PNGs are all quantised to a 256-colour palette with self-fixed transparent edges (`./run.sh art-compress`, checked by `check`; fixed images turn off Cocos's alpha fix in `.meta`, or the build re-saves them full colour, `docs/03` §6); background music mp3; the engine keeps only used modules (2D, UI, mask, graphics, tween, audio).
- **WeChat assets live online**: the mini game main package is <= 4 MB; the install package holds only the engine (WeChat engine plugin, not counted in downloads), scripts and the boot bundle (loading page and fonts); the whole `resources` bundle goes to cloud development static hosting, downloaded on the loading page with progress and retries (`docs/10` §4). Fonts must be in the boot bundle (TTFs downloaded online fail to register on WeChat).
- Before the first page only its images load (`startupFrames` in `ui/res.ts`), the rest in the background; `img()` shows a placeholder for unloaded images until they arrive; entering a level waits for that level's required images, decorations at most 2 s.
- Short-lived effect bits use the object pool (`fxImg` / `recycleFx`); invisible things are hidden; no allocations in per-frame `update`.
- iOS, Android and web carry all assets in the package.

## 8. Adaptation

See `docs/09` §1: 750x1334 design, fit height on wide screens, safe areas (all sides), relayout on window change, WeChat capsule, debug parameters.

## 9. Audio

`services/audio.ts`: short sounds load at startup, `sfx(name)` plays; combo hits rise step by step along a pentatonic scale (`hit_0..10`), four tier-up sounds (`tier_1..4`); frequent sounds (tap, land) have several pitch variants played at random. Background music can only start after the first touch. Vibration `buzz('light' | 'medium' | 'heavy')`, governed by the settings switch; Android vibrates by duration (light 20, medium 40, heavy 90 ms, `GameBridge.java`; 12 ms isn't felt on Huawei), iOS uses the system's three haptic levels. Background music and in-level ambience (`setAmbience`, only if the game provides it, `core/ambience.ts`) each own one channel, created once and never torn down; switching pauses rather than stops (on Android stopping a long sound right after it starts can freeze the game, `docs/12` §8). Sound sources and synthesis scripts are in `client/tools/audio/` (synthesised, instrument samples, CC0 packs; licences in the same folder).
