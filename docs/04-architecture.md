# 04 Architecture

## 1. Stack

| Item | Choice | Note |
|---|---|---|
| Engine | Cocos Creator 3.8.8 | Android, iOS and web are official build targets; on the Mac at `/Applications/Cocos/Creator/3.8.8/` |
| Language | Strict TypeScript | |
| Project | `client/` in the repo | |
| UI | All generated in code; one scene `main.scene` holding only `Boot` | No prefabs, so UI can be written on Linux |
| Unit tests | Node's `node --test` + `tsx`, `core/` only | Runs on Linux, no Cocos |
| Static checks | `tsc` (three configs: core, tools, UI) + a few greps in `./run.sh check` | |
| Backend | None | Local save + platform cloud save; scores and achievements on the platform's own boards (optional) |

## 2. Layout

```
game.json                 # identity: name, version, package, ad units, languages (docs/10)
run.sh  package.sh        # run / check / tools; builds (docs/10 §4)
i18n/strings.csv          # copy source, one column per language
docs/                     # docs (single source of truth)
store/                    # store copy, store image briefs, app-ads.txt
studio/                   # studio splash: parameters and generator (studio/README.md)
art/                      # art briefs/, style samples style/, approved sources approved/ (raw/ not committed)
tools/
  cocos/                  # .meta generation (meta.mjs), browser debugging (cdp.mjs), locate Cocos (creator.sh)
  native/                 # rewrite native projects from game.json (apply.mjs), app icons (icons.py)
  web/serve.mjs           # LAN serving
  art/flat_skin.py        # code-drawn flat UI parts
  store/                  # store image export (export.py), listing check (check_listing.py), achievement icons
  setup/issue.mjs         # new-game checklist issue (setup-issue / setup-tick / setup-left)
  release/start.mjs       # version update: open PRs and issues first (release-start)
  promo/  record/         # promo recording, editing, publishing (docs/14)
client/
  assets/
    scenes/main.scene     # the only scene: holds Boot
    boot/                 # local mini bundle: loading page paintings, font, loading copy (in the install package)
    scripts/
      Boot.ts             # startup: canvas, loading page, platform, config, save, copy, fonts, page registration
      core/               # pure logic: no cc import, no time, storage or Math.random
        demo/             #   sample gameplay (replaced by the new game's, docs/02)
        meta/             #   meta systems: coins, wallet, IAP, boosters, progress chests, daily gift, free gifts, market, combos, platform boards and achievements, save structure
        rng/  util.ts  config.ts (config table types)
      services/           # app (global entry), config, save, audio, clock, rank (reads the platform's boards, called by nobody yet), launch (debug parameters)
      platform/           # platform layer: PlatformBase interface + debug / native implementations
      ui/                 # UI framework: kit (widgets), fx (animation), shell (pages and headers), popup / popups, screen (adaptation), scroll, i18n, res (assets), loading (loading page), mockAd
      game/               # in level: gameView (shell), board (sample board), flow (level flow), result, levelKind, labHooks, honors; resultKeys (the one key row of every result layout)
      studio/             # studio splash (same in all games)
      pages/              # home, coin store, chapters and levels, daily gift / free gifts / market, ad test
      devtools/           # test-mode-only difficulty lab and robot play (docs/10 §9)
    resources/            # everything loaded at runtime via resources.load
      config/             #   economy / levels / ads / game_ui / ui_layout / home / platform.json
      i18n/strings.json   #   generated from i18n/strings.csv
      ui/  audio/  font/
  native/engine/          # native projects (Cocos template + our bridge GameBridge, ads GameAds, SceneDelegate)
  build-config/           # command-line build configs per platform (rewritten by apply.mjs)
  tests/                  # core unit tests
  tools/                  # level verify, coin simulation, copy generation, font subsetting, size compression, audio
```

Dependencies only point down: `pages / game → ui → services → core`, `services → platform`. `core` depends on nothing; `platform` never touches UI (the simulated ad page is injected by `Boot`).

## 3. Boot flow (`Boot.ts`)

Canvas and camera -> the game's font (boot bundle), then the loading page (covered by the studio splash) -> resources bundle -> platform init, config, save -> copy -> fonts -> images the first page needs -> UI shell, page registration -> home. **The first page is built and drawn once under the loading page**, which goes only when that page stands (if it has `whenReady()`, e.g. a level building its 3D scene first, the bar's last stretch crawls, up to `firstPageWait` s in `game_ui.json`); a level begins when the loading page has faded. Each step takes a share of the progress by weight; a step that fails is tried again silently 3 times, then "Retry" shows while it goes on trying in the background; a step that never comes back (no answer and no progress while in front, `services/stall.ts`) counts as failed too. If building the first page throws, the half-built screen is taken down and the start runs again. After the first page appears, level images and result images keep loading in the background; music is read last. On a player's very first launch, with progress within the first `directStart` levels, the game goes straight into the level; later launches open on home.

A win is settled and saved the moment the last move lands (`flow.settleWin`); animations only change pages afterwards. Level loads carry a generation number: if another run started while waiting, the stale load writes nothing.

Debug builds (from `./run.sh`): console `gsDebug.ui.go('market')`, `gsDebug.Popups` open pages and popups directly; uncaught errors are drawn at the top of the screen; URL parameters `?level=N&play=1`, `?autoplay=1`, `?page=<name>`, `?real=1`, `?open=1`, `?fail=boot|level|hang`, `?notch=1`, `?ads=0/1`, `?cloud=1|fail`, `?account=2`, `?signin=ok|no` (`services/launch.ts`, `platform/platformDebug.ts`). A native test package takes the same flags once from its save (`launch`), and `shot=<seconds>` writes the screen to a file (`docs/05` §9).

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
calm                                     // set by the UI: no level, popup or ad on the screen, a late consent form may come up
submitScore(board, value, until) / reportAchievement(id, percent, banner)   // platform boards and achievements (§6.1)
getRankList(board, top) / rankSignIn()   // read a board, ask the platform to sign in: only through services/rank.ts, called by nobody yet (docs/01 §4.14)
loadData(key) / saveData(key, value)
cloudWatch(onData) / cloudSave(text, progress)   // cloud save (§6): hands the cloud copy to onData when it arrives; no-op when off or unsupported
vibrate(kind) / track(event, params)
setUserProperty(name, value)             // analytics user property (highest level max_level, docs/05 §7)
hasCapability(cap): boolean              // 'ads' | 'iap' | 'leaderboard' | 'ad_test' | 'privacy_options' ...
launchQuery() / systemLanguage() / safeArea()
iapStart(items, got) / purchase(id) / restorePurchases() / iapPrice(id) / iapRefresh() / onIapChange   // IAP (docs/10 §5.3)
isDevBuild() / openPrivacyPolicy() / openPrivacyOptions()
```

| Implementation | Calls | Ads | Save |
|---|---|---|---|
| `debug` (browser playtest) | none | Simulated ad page (finish / close early / load failure); follows `ads.enabled` in `game.json`, `?ads=0/1` overrides, `?banner=0` simulates no banner fill | `localStorage`, key prefix `<codename>.` |
| `native` (iOS and Android share one TS file) | Native bridge (`game.*` events via `jsbBridgeWrapper`) | AdMob + UMP (plus ATT on iOS); `track`, user properties and script errors go to Firebase (when on, `docs/10` §5.1) | Local + cloud save (when on, `docs/10` §5.2: iCloud key-value store on iOS, Play Games Services on Android) |

Rules: native bridges appear only in `platform/`; business code branches on `hasCapability`, never platform id. Every ad path has a fallback: failure to play counts as not watched, and watch-ad entries always remove their overlay, never blocking the flow. **Rewarded has no time limit**; native always answers (immediately when not loaded or failed, on close otherwise); treating a timeout as "not finished" would deny rewards to players who visited the store or watched a long ad. Interstitials move on after 45 s (`timeout`); a later "shown" goes to `late` to update the caps.

**Banners**: UI never calls the platform directly; it goes through `ui/banner.ts`: `bannerTop(level)` returns the banner's top y (null in early levels or when not loaded, and it starts a background load); the UI reserves that space and then calls `showBanner`; if not loaded that time, nothing shows and no space is left (a late banner popping in shifts buttons and causes mis-taps). It hides automatically while another popup or overlay is up (full-screen ads, level loading) and returns after. Placement is the platform layer's job: Android draws edge to edge, so the banner moves up by the window's system bar and cutout insets (`GameAds.applyBanner`) and is discarded and reloaded when the window width changes; iOS sits on the safe-area bottom.

## 6. Saves

- One JSON-serialisable object (`SaveData` in `core/meta/save.ts`, `create` / `load` in `playerData.ts`) with a `version`. No migrations during development: a wrong version starts a new save, missing fields get defaults; migration functions only once the structure changes after launch.
- **A live game that takes a scaffold update keeps its own save fields.** The clean-up of 2026-12-24 took the fields of lives, tasks, wheel, daily challenge, card collection, avatars and claimed achievements out of `SaveData` and `create`. `PlayerData.load` leaves fields it does not know in the save, untouched, so nothing of a player is lost by the update itself; but a game that still has one of these features keeps its own `save.ts`, `playerData.ts` and `create` for it, and never takes the scaffold's file as it is.
- **Wrong-typed fields are fixed before use** (`PlayerData.load`: `coins` stored as text `"60"` plus 30 would become `"6030"`): numbers stored as text are converted back, `null`, negatives and other types get defaults; a broken level is recovered as the highest level in the star records plus 1, not from scratch; fixed fields are logged in one console line.
- Key moments (wins, spending, rewards) write locally at once, then push a copy to the cloud once the local write succeeded (`services/save.ts`; see "Cloud save" below). Write failures aren't thrown to callers: show "progress not saved", retry after 5 s, in-memory progress continues.
- **Only release builds use cloud save**: only IPA and AAB built by `package.sh` (`storeRelease` in `platform.json`) read and write it; test builds (APK, iOS builds installed on a phone, Xcode project) share the package name and the iCloud key / Play Games project with release builds, so progress changed by debug cheats and level skips must neither reach nor be pulled from the real cloud save (`PlatformNative.hasCloud`). Cloud save is verified on TestFlight / Play internal testing.
- **Local saves are separate too**: test builds add `test.` to local save keys (like `mygame.test.save`, `PlatformNative.storeKey`); release builds keep the original keys. On iPhone, app data survives switching between a test build and a TestFlight / App Store build, so the split keeps test data out of the release build and thus out of the real cloud save; old test saves aren't migrated. When editing saves for debugging, remember the `test.` key.
- **Purchases are never lost**: coin spending and item use go through `core/meta/wallet.ts`, which tracks how much of each purchase remains unspent (`paid`, `paidTools`); switching to another save carries over the unspent part of purchases that save hasn't seen, and Remove Ads is taken from whichever side has it (`Iap.carry`). **Delivered order IDs are remembered forever** (issue #7): details (`iap`, `bought`, `paid`, `paidTools`) keep only the latest 60, while every order ID's fingerprint (`Iap.mark`, 53-bit hash) is kept in `iapAll`, and `Iap.has` checks both; previously the 61st purchase evicted the 1st, so a store re-sending the 1st, or an old save still holding it, delivered again. When merging, **fingerprint-only orders from the cloud copy don't merge their fingerprints** (their remainder is unknown, and marking them as received here would block recovery when a copy with details arrives later); **when switching to the cloud copy, every order ID recorded locally merges over** (`own` in `Iap.carry`: received and spent on this device; without it a later old snapshot carrying that order's details would deliver again). Playtest saves use a separate key (`save_playtest`); purchase delivery always writes the real save.
- **Cloud save** (on for every game, `docs/10` §5.2): progress survives uninstall and phone changes. Uses the system's own services, no server, no login button.
  - iOS: iCloud key-value store (`NSUbiquitousKeyValueStore`), available when the user is signed in to iCloud. The whole save in one key (tens of KB, limit 1 MB).
  - Android: Play Games Services v2 "Saved Games", auto sign-in at launch; without a Play Games account or sign-in, only the system auto backup remains (`allowBackup` in the manifest, about daily, not guaranteed). Uploads batch every 10 s, immediately on going to background.
  - **Unsent saves are re-sent** (Animal Out issue #10 items 4-5; each native side keeps a "pending sync" copy):
    - Android (`GameCloud.java`): if Play Games isn't signed in at launch, the latest batched copy is kept; on returning to foreground and when the network comes back, sign-in is checked again (at least 30 s apart). Two kinds of not signed in: **transient** (sign-in check error, no network) retries itself after 1, 2, 4... 10 minutes, and if this phone has signed in before and the network is back, asks Play Games to sign in (`signIn()`, at most 3 times per run; no UI for previously signed-in users); **the player declined** (network fine, explicit "not signed in"): never asks, never shows the sign-in UI. After sign-in, **first read the cloud copy and hand it to the script** (which merges its purchases), and only after a successful read upload the pending copy; if the read fails, retry after a minute. Kept only for this run: if the game is killed before sign-in, the next launch pushes when the script writes the save.
    - iOS (`GameBridge.mm`): writing to the key-value store only reaches the local cache, and the system never says whether it uploaded; writes made after a reinstall and before the first iCloud download completes are discarded wholesale. So the last copy pushed by the script is also saved as a file (`game_cloud_pending.plist` in Application Support, survives kills) and compared with the store's copy at launch, on returning to foreground, after the first download (`InitialSyncChange`), on iCloud account change and on changes from other devices: if the store's is better, drop the pending one (the store's goes to the script as usual), otherwise write again. It is dropped only when superseded by a better cloud copy or the script's next push. On **quota exceeded** notices: don't hand the cache to the script as the cloud copy; keep the pending copy. **Size counts UTF-8 bytes** (limit 900 KB; counting characters undercounted Chinese-heavy saves); oversize isn't uploaded, one console line. **Kept per iCloud account** (Animal Out #10 review item 1): each pending copy records the account signed in when it was pushed (`ubiquityIdentityToken` archived, decoded for comparison) and is only re-sent to that account's store, at most 4 accounts; after an account switch the old account's copy stays out of the new account and can still be sent after switching back. When not signed in to iCloud, or the identity changed but the store's account-change notice hasn't arrived, neither push nor record (local saves are unaffected; the next save after sign-in / switch pushes). **The local save has an owner too** (Animal Out #10 review): the first push while signed in records the account (`game_cloud_owner` in `NSUserDefaults`); afterwards, if pushes or reconciliation find a different account, native doesn't push but sends `game.cloud {data: the new account's cloud copy or empty, switched: true}`. The script (`offerSwitch` in `services/save.ts`, deferred during levels and ads) stores the original local save in `save_other_account` (at most 4, each tagged with its account), switches to the new account's cloud copy (or a new save; settings stay local; the previous account's purchases don't carry over), and only after the local write succeeds sends `game.cloudclaim`, whereupon native changes the owner and resumes uploads. If storing or writing fails, no switch; better not to sync for now. **Switching back to a used account** (A -> B -> A, Animal Out #10): native gives each account a device-local number (`game_cloud_ids` in `NSUserDefaults`, token-to-number map, at most 8) and includes `account` (new) and `from` (the local save's previous owner) on switches; the script compares A's stored copy with A's cloud copy by the same rule, carries over purchases from the other, pushes the stored copy to A if it wins (progress made before leaving A that never uploaded), and deletes A's entry after merging. When the stored list is full the oldest is dropped, but entries for the account being switched back to are read first and neither dropped nor counted (after rotating 5 accounts, switching from E straight back to A finds A's entry oldest), and deleted only after the local write succeeds; if writing fails both stay for the next switch (Animal Out #10 review). Only the same account's stored copies are ever read; other accounts' never come in; entries without a number (stored by old native code) are ignored.
  - Browser playtest has none (a pretended one with `?cloud=1`, see `platform/platformDebug.ts`); playtest mode (maxed coins) doesn't use cloud save.
  - **Asking to sign in** (Android; `services/cloudAsk.ts`, `cloudAsk.afterLevel` in `game_ui.json`): a player who is not signed in to Play Games is asked once, after the win of that level, never at the start.
  - **What lies in the cloud** (`core/meta/cloud.ts` `pack`): the save without the unfinished level, which belongs to its device.
  - **Which copy wins** (`cloudWins`): the higher level; on equal level, the later save (`savedAt`). **A device that has never compared with the cloud** (new install, cleared data; noted beside the save) uploads nothing until the cloud has answered, and takes the cloud copy at the same level too, so a fresh level 1 can't replace a level 1 that holds coins. If the cloud copy wins it is applied (settings, the rating card's count and the number of starts stay with the device; the unfinished level goes with the save it belonged to); if the local one wins it is pushed. **Whichever goes hands over** its unspent purchases (`Iap.carry`) and what only ever goes up: best combo, stars, counts for the boards and achievements (`mergeRecords`; things a game collects for good belong there too). Coins and boosters are never added up. At the start the loading page waits a moment for the first answer (`cloudReady`), so that a new phone opens with the old progress; home pops nothing up while an answer may still come. Missing fields are filled either way. Cloud copies that are not a plain good save (issue #7): **saved by a later version** (`version` greater than this client): not used, not touched, readable after updating; **damaged** (some field of the wrong type): repaired like a local save and used when it is further; **corrupt** (unparseable, no or older version), or damaged and not further: not used, but if its progress looks higher native won't let the local copy overwrite it, so the local backup could never upload; the script first stores the raw text locally (`HOLD_KEY` in `Save`, a string array, each copy stored once, distinct copies never overwrite each other, at most 8; it may contain purchases to recover later), then pushes the local copy with `replace` (that raw text) asking native to replace it; if storing fails, no replace; **read failure** (native couldn't read the body): not handed to the script, native doesn't overwrite, retries later. Once the cloud copy is usable again, pushes stop carrying `replace`.
  - **When to switch**: not during a level, on the result page, while a temporary save is active, or while a rewarded video is playing (`App.save.hold()`: switching mid-ad would deliver the reward to the replaced save); a level half played is counted as left (`level_end`, `reason` `cloud_switch`); switch on reaching another page (`Boot` checks every second); afterwards all pages redraw back to home with "Progress restored from the cloud" (`CLOUD_RESTORED`). A copy that arrives during startup loading is applied directly without a message. If another copy arrives while one is pending, it replaces the pending one only if better.
  - `savedAt` only moves forward: if the phone clock went back, write 1 ms after the previous value, or new saves would be treated as old and swapped back.
  - **Native gatekeeping** (`GameCloud.java`, `GameBridge.mm`, same rule as `cloudWins`; change all three together): when the cloud copy is better, don't overwrite; hand it back to the script. On first launch after reinstall, before the cloud copy arrives, a level-1 save written locally can't wipe cloud progress (iOS also discards writes before the first iCloud download and re-sends after, see "Unsent saves are re-sent" above). **Version first** (issue #7): if the cloud copy was saved by a later version, this old client never overwrites it regardless of level, and ignores `replace` (previously only level was compared, so a newer version's level 8 could be overwritten by an old client's level 12); on equal versions compare level. A cloud copy byte-identical to the script's `replace` is overwritten. On Android an empty cloud body is overwritten (nothing to lose; otherwise a higher level in the metadata would block forever); an unreadable body isn't, retry after a minute. Android resolves conflicts between two devices itself (`RESOLUTION_POLICY_MANUAL`): both copies go to the script first; the cloud keeps the newer version, or on equal versions the higher progress (stored as the slot's `progressValue`); if one body is unreadable, leave it for next time.
  - "Progress" means `level`: if a new game's progress isn't an ever-rising level number (can go back, several tracks), change `core/meta/cloud.ts` and both native sides before enabling.
- **Temporary saves** (`Save.sandbox()` / `leaveSandbox()`): for playtests and robot play in test mode of built test packages (`docs/10` §9). While active, `data` is a copy of the real save; changes stay in memory and aren't written locally; returning home swaps the real save back; a pending retry of a failed real-save write still writes the real save (`tests/save.test.ts`).
- Time-based features (daily gift, daily counts, weeks) use local time and don't guard against clock changes, with one exception: a date going back by up to one day (travelling west across time zones, clock corrections around midnight) counts as the same day, without resetting daily counts, the daily gift or weekly progress (`Daily.isNewDay`); forward, or back further, counts as a new day. Plain "date differs, reset" would let a time-zone flip re-claim everything and wipe the week's score.
- Midnight with a page open: `Boot` checks the date every second and calls the current page's `refresh()` on a new day (market and gift red dots move to the new day).

### 6.1 Platform leaderboards and achievements (optional)

Rules, and how a page would read the boards: `docs/01` §4.14; console setup and enabling: `docs/10` §5.4. All data lives on the platform; the game stores no one else's scores and shows no page for them. Without ids in `game.json` none of this runs.

| Layer | Does |
|---|---|
| `core/meta/rank.ts`, `achievements.ts` | How both boards' scores are computed, when the week starts, whether achievements are earned; the types a reading gives; save `home.stats`, `home.achieved` |
| `game/honors.ts` | Counts on wins, daily gifts and booster use, checks achievements, submits scores, reports achievements; re-submits on first reaching home after launch |
| `services/rank.ts` | Reads a board for a page of the future: `available`, `read`, `signIn`, `own`. No `ui` or page import, called by nobody |
| `platform/` | `submitScore` / `reportAchievement` / `getRankList` / `rankSignIn`; in-game IDs (`level`, `week`, `level_10`...) map to console IDs here (`games` in `platform.json`). `rankReply.ts` turns the native answer into a `RankList`. Message table at the top of `platformNative.ts` |
| Android `app/cloud/on/.../GameRank.java` | Play Games Services v2, same project, SDK and switch as cloud save (`GAME_CLOUD`). Reads the public board (25 rows per call, page after page) + own row |
| iOS `game/GameRank.mm` | Game Center (GameKit, built in; `GAME_CENTER`). The weekly board is a recurring leaderboard created in the console; reads return the current period |

- **Only store builds talk to the platform** (`rankLive` in `PlatformNative`: `storeRelease` and ids configured). Everywhere else `hasCapability('leaderboard')` is false, nothing is sent and a reading answers `none`.
- **Sign-in**: Android signs in to Play Games automatically at launch, silently for a player who has done it before; the game never asks. iOS has no "am I signed in" call; the only way is handing `authenticateHandler` to the system, done when the first score is due (test builds and games without ids never touch Game Center). A login window the system wants to show is held back and appears only through `signIn()` of `services/rank.ts`; after several cancels the system stops offering it and sign-in is only possible in Settings -> Game Center.
- **Unsent submissions are kept**: each native side keeps unsent scores (highest per board) and achievements and resends after sign-in and on returning to foreground. Weekly scores carry `until` (end of that week, `Rank.until`; 0 for the levels board): past that moment unsent ones are discarded, a new week's score replaces an old week's even if smaller, and an old score returned after a failed send never overwrites a new one (Animal Out #74 review: an old week's big number submitted into a new week can't be undone since the platform keeps the highest); kept only in memory; after a kill the script resubmits at next launch (`Honors.sync`).
- **Board reads time out**: after 20 s without a reply the script answers `error`; each read carries a request number, so a late reply never lands on another reading.

## 7. Package size and loading

- PNGs are all quantised to a 256-colour palette with self-fixed transparent edges (`./run.sh art-compress`, checked by `check`; fixed images turn off Cocos's alpha fix in `.meta`, or the build re-saves them full colour, `docs/03` §6); background music mp3; the engine keeps only used modules (2D, UI, mask, graphics, tween, audio).
- Before the first page only its images load (`startupFrames` in `ui/res.ts`), the rest in the background; `img()` shows a placeholder for unloaded images until they arrive; entering a level waits for that level's required images, decorations at most 2 s.
- Short-lived effect bits use the object pool (`fxImg` / `recycleFx`); invisible things are hidden; no allocations in per-frame `update`.
- The package carries all assets; only levels come from the net (`docs/15`).

## 8. Adaptation

See `docs/09` §1: 750x1334 design, fit height on wide screens, safe areas (all sides), relayout on window change, debug parameters.

## 9. Audio

`services/audio.ts`: short sounds load at startup, `sfx(name)` plays; combo hits rise step by step along a pentatonic scale (`hit_0..10`), four tier-up sounds (`tier_1..4`); the frequent `pop` has three pitch variants played at random. Background music can only start after the first touch. Vibration `buzz('light' | 'medium' | 'heavy')`, governed by the settings switch; Android vibrates by duration (light 20, medium 40, heavy 90 ms, `GameBridge.java`; 12 ms isn't felt on Huawei), iOS uses the system's three haptic levels. Background music owns one channel, created once and never torn down; switching pauses rather than stops (on Android stopping a long sound right after it starts can freeze the game, `docs/12` §8). Sound sources and synthesis scripts are in `client/tools/audio/` (synthesised, instrument samples, CC0 packs; licences in the same folder).
