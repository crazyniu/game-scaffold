# 10 The scaffold: one repo, all platforms, the same path for every new game

This repo (game-scaffold) is the development base for every new game: they are all portrait casual games of similar genres with the same process. This doc covers what belongs to the scaffold (reused across games), what belongs to each game (replaced), how the platforms are built and released, and how languages and the debug pages work. Steps for a new game: `docs/00`.

## 1. One repo, one trunk

Two stores: **Google Play** and **App Store**, outside mainland China only; the web build is for testing and recording. One codebase, one trunk, one package per platform. **No per-platform branches, no project copies**; platform differences live only in these three places:

| Where | What |
|---|---|
| `client/assets/scripts/platform/` | Platform implementations: `platformNative.ts` (shared by Android and iOS), `platformDebug.ts` (browser playtest, screenshots). `index.ts` picks one for the runtime at startup. Business code only knows `PlatformBase` and branches on `hasCapability`, never platform id |
| `client/native/engine/` | Native projects: the Cocos template + our bridge (iOS `ios/game/GameBridge.mm`, Android `android/app/src/com/cocos/game/GameBridge.java`), receiving `game.*` events from script and calling ads, purchases, vibration, cloud save |
| `game.json` (repo root) | The game's identity: name, version, package, AdMob app IDs and ad units. Before building, `tools/native/apply.mjs` rewrites build configs, Info.plist, AndroidManifest and `config/platform.json` from it |

## 2. Scaffold vs game content

| Scaffold (reused across games; only bug fixes and generic features) | Game's own (replaced for a new game) |
|---|---|
| `platform/`, `client/native/engine/`, `tools/native/`, `tools/store/`, `tools/setup/`, `tools/promo/`, `run.sh`, `package.sh` | `game.json` (identity, package, ad units) |
| UI framework `ui/` (widgets, animation, page switching, headers, popups, adaptation, safe areas, copy `tr()`, loading page) | Gameplay `core/demo/`, board `game/board.ts`, `config/levels.json`, `tests/demo.test.ts`, `tools/level/verify.ts` (`docs/02`) |
| Level shell `game/gameView.ts`, `flow.ts`, `result.ts`, `levelKind.ts` (only the spots marked "gameplay" change) | The spots marked "gameplay" in the level shell, `game/labHooks.ts` |
| Pages `pages/` (home, coin store, chapters and levels, daily gift / free gifts / market) | Hero and Play pictures (`ui/home/`), page backgrounds and icons (placeholders in `docs/00` step 5); never the places and sizes (`config/ui_layout.json`) |
| Studio splash `studio/`, IAP delivery `core/meta/iap.ts`, `wallet.ts` and native `GameIap` | Product table `iap.products` in `economy.json` |
| Meta systems `core/meta` (coins, boosters, progress chests, daily gift, free gifts, market, combos, platform boards and achievements, saves) | Numbers in `config/economy.json`, `home.json`, `game_ui.json`, `ads.json` |
| Dev debug tools `devtools/` (difficulty lab) | |
| Coin simulation `tools/economy/sim.ts`, copy and font tools, size compression, `.meta` generation | |
| Doc structure and scaffold parts (`docs/00`, `04`-`06`, `08`-`14`) | Game content in `docs/01`-`03`, `07`; copy and images in `store/`; game entries in `i18n/strings.csv` |

## 3. Making a new game

Follow `docs/00-new-game-checklist.md`: new repo -> checklist issue -> identity -> gameplay (owner confirms) -> gameplay code -> numbers -> art -> copy -> playtest and acceptance -> release.

**Real ids of a public repo**: `game.json` then keeps the test and placeholder values, the real ones lie in **`game.local.json`** beside it on the build machine (not in Git, backed up: `docs/06` §6.1). It holds only what differs and is merged over `game.json` key by key, for the builds and the release audit (`tools/native/game.cjs`) as for the store scripts (`tools/store/game.py`): bundle ids, Team ID, AdMob ids, board ids, `ios.appStoreId`, `store.copyright`, `store.reviewContactFrom`. A private repo needs no second file. Strings that must never get into the repo (the real ids, machine names) go into its `release.forbiddenIdsPrivate`: `./run.sh public-check` looks for them, and for keys, mail and LAN addresses and paths of a drive or home folder, in every tracked file.

## 4. Builds

On a Mac with Cocos Creator 3.8.8 run `./package.sh`, type a number and press Enter. The script uses the current working tree; iOS and Android apply `game.json` before building. 0 in the main menu exits, 0 in a submenu goes back. (1 was the WeChat mini game, taken out on 2026-12-24; the other numbers stayed.)

| Platform | Output | Product |
|---|---|---|
| 2 iOS | 1 | Xcode project `client/build/ios/proj/*.xcodeproj` |
| | 2 | Simulator app (Cocos 3.8.8 + Xcode 27 can't build it on Apple silicon Macs and reports so honestly; see the pitfall table below) |
| | 3 | Unsigned device app |
| | 4 | `client/build/ios/release/*.ipa` |
| | 5 | Signed test app for the phone (development certificate, test ad units). **Only builds**; `./run.sh phone-install` puts it on the iPhone (lock, save compared before and after; `docs/05` §9) |
| | 6 | Upload to App Store Connect: uploads the archive from the last "4" with the account signed in to Xcode, no Transporter, and writes the line in `store/uploads.txt` |
| 3 Android | 1 | Debug APK |
| | 2 | Release AAB |
| | 3 | Gradle project `client/build/android/proj` |
| | 4 | Release-compiled APK for measuring (R8, test ad units, **debug key**): frame rate, memory, start-up time; never for a store |
| 4 Web | - | `client/build/web-mobile` |

**Release build (IPA, AAB) gates**; any failure stops:

- Before building, `tools/native/apply.mjs` (with `GAME_RELEASE=1`) checks: privacy policy URL, `playtest` off in `game_ui.json`, the ★ items in `docs/00` "What every game ships with" (a game skipping one writes the reason in `optOut` in `game.json`), ad units aren't test IDs.
- `version` and build number must both exceed every upload in `store/uploads.txt` (`check_store_version` in `package.sh`, `docs/06` §4).
- The finished package is audited (`tools/release/audit.mjs`, on the archive and the AAB): the splash is ours and not the Cocos logo (`studio/README.md`), `storeRelease` is on and `testMode`, `testCheats`, `testOpen` are off, ids are this game's.
- After building iOS, an archive self-check (`tools/native/archive.mjs`, reading the app inside the archive itself): bundle ID, version, build number, team, the Xcode and iOS SDK used meet Apple's upload floor (currently 26, `MIN_XCODE` / `MIN_IOS_SDK`; "4 IPA" checks local Xcode first too), per-language app names and tracking descriptions, privacy manifest, AdMob, Firebase, iCloud entitlements, release config inside. "6 Upload" repeats it and asks first if the archive wasn't built from the current code.

To build a release-config package only for verification, not for the store, set `GAME_ALLOW_INCOMPLETE=1` (the upload step ignores it).

**Before the first build**:

- **iOS**: Xcode. Sign in to the Apple developer account under Xcode -> Settings -> Accounts; Team ID into `ios.team` in `game.json`. With ads on in `game.json`, the ad SDKs (Google Mobile Ads + UMP) download automatically at build time into `client/native/engine/ios/sdk/` (not committed); if the download fails it still builds, just without ads. With Firebase on (§5.1) the Firebase iOS SDK also downloads automatically into `sdk/firebase/` (~400 MB, once). If the repo moved (another folder or drive), `client/build/ios/proj` still holds old paths and CMake refuses to generate; the build deletes and regenerates it automatically. Xcode 27 requires iOS 15 minimum. Running in the simulator needs the iOS simulator runtime downloaded separately (Xcode -> Settings -> Components).
- **Android**: Android Studio (with SDK, NDK, JDK). No need to fill SDK / NDK paths in Cocos preferences: `./package.sh` looks for the SDK in `ANDROID_HOME` -> `~/Library/Android/sdk` -> external drives `/Volumes/*/Android/sdk`, uses `ANDROID_NDK_HOME` or the newest under the SDK's `ndk/`, and writes them into an uncommitted build parameter file `client/build-config/.android.local.json` for Cocos. Release builds need signing: the game's own upload key (`.jks`, not committed; losing it needs a Google reset) and four entries in **`~/keys/<codeName>-upload.properties`** (one file per game, outside Git): `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`. `./package.sh` hands them to Gradle under names only our `build.gradle` reads (`GAME_KEY_*`), so `RELEASE_*` values in the Mac-wide `~/.gradle/gradle.properties` (one game's key) are never taken; a release built by plain `./gradlew` carries the debug key, which no store accepts. Never put a game's key into `~/.gradle`. If the file is missing when AAB is first chosen, `./package.sh` asks for a password, generates the key (default `~/keys/<codeName>-upload.jks`) and writes the file; back up both files and the password elsewhere. A game whose key still sits in `~/.gradle/gradle.properties` moves its four lines into its own file. Before building an AAB the previous one is cleared and only this build's is accepted; afterwards the signature is checked, the signing certificate must be this game's upload key (else the build stops) and its SHA-256 is printed for comparison with the upload key certificate under Play Console "App integrity".

**Cocos 3.8.8 + Xcode 27 pitfalls** (worked around to get it building; all in `client/native/engine/ios/CMakeLists.txt` and `package.sh`; check here first when changing engine or Xcode versions):

| Symptom | Cause | Workaround |
|---|---|---|
| Deployment target error | Xcode 27's minimum is iOS 15 | `ios.minVersion` 15.0 in `game.json` |
| Engine compile error `'is_floating_point' cannot be specialized` | New libc++ forbids specialising standard templates; the engine's bundled enoki/half.h does | `-Wno-invalid-specialization` on engine targets |
| Link failure, warning libwebp.a "not 8-byte aligned" | Cocos's prebuilt libwebp.a is incompatible with the new linker, and Xcode 27 removed the old linker | WebP off (`USE_WEBP OFF`, forced into the cache); at build time libtool repackages a copy for the engine's `webp` target |
| Simulator build fails | The x86_64 part fails to link as above; the Cocos project also excludes arm64 for the simulator (prebuilt engine libraries have no arm64 simulator slice), so building only arm64 makes xcodebuild compile nothing and still report success | No workaround: `./package.sh` checks whether the simulator build produced an executable and reports failure honestly. Use "3 unsigned device app" to check compilation, install on a phone to check behaviour |
| Link error `__swift_FORCE_LOAD_$_swiftCompatibility51` not found | The ad SDK and Firebase contain Swift; without Swift files in the project the Swift runtime isn't linked automatically, and CMake 3.24 can't enable Swift | Add the Swift library search path and the three compatibility libraries manually |
| Crashes immediately on iPhone (`EXC_BREAKPOINT`, top frame `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`; iOS 27.2) | From iOS 27, apps built with the new SDK must adopt the scene lifecycle (UIScene); the Cocos template has only an AppDelegate | Added `SceneDelegate` (`client/native/engine/ios/SceneDelegate.mm`): on scene connect `AppDelegate startInWindowScene:` creates the window and starts the engine and script bridge; foreground / background transitions are forwarded from the scene to the AppDelegate's original methods; `Info.plist` declares `UIApplicationSceneManifest`; listed as a source in `CMakeLists.txt` |
| After building, the launch image and the project name in `CMakeLists.txt` are changed | Cocos rewrites them from its template at build time | Project name written in advance (`apply.mjs`); launch images restored with `git checkout` after building |

## 5. Ads

**Master switch**: `ads.enabled` in `game.json` (scaffold default `true`: release versions have ads); rebuild after changing. `tools/native/apply.mjs` changes these places from it:

| Switch | `true` | `false` |
|---|---|---|
| `adsEnabled` in `config/platform.json` | Platform layer uses ad units | Platform layer acts as if there are none: `hasCapability('ads')` false, all watch-ad entries hidden (`docs/01` §7) |
| `GAME_ADS` in iOS `CMakeLists.txt` | Links the ad SDKs (`./package.sh` downloads them) | Not downloaded or linked, the bridge compiles without ads, no UMP or ATT |
| iOS `Info.plist`, `InfoPlist.strings` | Contain `GADApplicationIdentifier`, `NSUserTrackingUsageDescription`, `SKAdNetworkItems` | Removed (a tracking description without a tracking prompt draws review questions) |
| `GAME_ADS` in Android `app/build.gradle` | Depends on AdMob and UMP, compiles `GameAds.java` from `app/ads/on/` | No dependency, compiles the empty implementation from `app/ads/off/` |
| Advertising ID permission in Android `AndroidManifest.xml` | Declared | Removed with `tools:node="remove"` |

Browser playtest (`debug` platform) follows the switch too; add `?ads=1` / `?ads=0` to the URL to preview the other variant.

| Platform | SDK | Where ad unit IDs live |
|---|---|---|
| iOS | Google Mobile Ads + UMP (consent) + ATT (tracking permission) | `ios.admobAppId` (app ID), `ads.ios` (ad units) in `game.json` |
| Android | Google Mobile Ads + UMP (AdMob only: no mediation adapter until a game's ad volume is up, `docs/06` §4 "Ad mediation (later)") | `android.admobAppId`, `ads.android` in `game.json` |

`ads.ios` and `ads.android` hold the real ad units created in AdMob (the scaffold ships test IDs, `docs/06` §1); `ads.test` are Google's official test units. **Only release builds use real ones**: when `./package.sh` builds the iOS IPA or Android AAB it runs `tools/native/apply.mjs` with `GAME_RELEASE=1`; every other output (Xcode project, simulator, test app for the phone, APK) and `./run.sh native-apply` write test units, because tapping your own real ads while testing is invalid traffic for AdMob. The AdMob app ID is always the real one (UMP's consent form follows its console settings). After building release, `config/platform.json` holds real ad units and analytics on (§5.1); don't commit it (run `./run.sh native-apply` again to switch back). A new game fills `ads.ios` and `ads.android` with test IDs first and replaces them before release. At launch the UMP consent form shows first (only in regions that need it, such as Europe), then ATT on iOS (players can decline and still play; ads just aren't personalised), then rewarded and interstitial ads load. Load failures (very low fill before and right after launch, offline) retry automatically: from 15 s, doubling each time, at most every 5 minutes, reset on success (`GameBridge.mm`, `GameAds.java`); watch-ad entries are grey until loaded. When the consent check (UMP) itself fails and ads can't be requested yet (no connection to Google on first launch etc.), it also retries later. The ad SDK initialises once per process; when Android initialisation returns it re-checks consent at that moment, and if the user withdrew consent in privacy options meanwhile it still reports `consent: false` and not `started` (otherwise entries would light up again). Interstitials and banners don't depend on whether a rewarded ad is loaded right now: once the ad SDK has started this launch (`game.ads {started: true}`) they request normally; if an interstitial's close callback is lost after it shows, it moves on after at most 45 s, while rewarded waits for close without limit ("How interstitials, rewarded and banners communicate" below). "Privacy options" in settings (`hasCapability('privacy_options')`) changes consent at any time; the entry exists only when UMP says the user needs it (`game.consent`, Europe etc.). When the user hasn't consented (or withdraws), native reports `game.ads {consent: false}`: interstitials and banners stop too, late `ready` replies to earlier requests don't count, and queued retries stop requesting. Ad load and consent failures make native report `game.adfail` (format, error code), and the script logs `ad_load_fail`; the ad test page in test mode (test builds only, §9) shows the SDK, consent and rewarded state and each format's latest error code. Files copied into the iOS .app after building (per-language app names, privacy manifest, Firebase config) go through `copy-into-app.sh` into the app Xcode is currently building, so they end up in the archive; `./package.sh` checks after building the IPA.

**When the consent question fails** (no network at the start, Google out of reach; `core/consentRetry.ts` decides for both platforms, the native side does one question at a time):

- Without an answer no ad may be requested (`canRequestAds` false). With consent from an earlier session it stays true and ads load at once, before the answer and also after a failure (on iOS before the answer only where the tracking question was answered earlier).
- A failed question is asked again, silently, whether the update or the form failed: within a second when the network is back or the app is in front again (at least 5 s between two such tries), otherwise after 15, 30, 60 ... at most 300 s.
- What the player would see waits: a form, or iOS's tracking question, found on a later try is only loaded and comes up when no level, popup or ad is on the screen (`ui.calm`: home, result page, side pages). The question of the start shows its form at once, as ever. After a form, ads loaded under the old consent are dropped.
- The tracking question keeps its rule (`GameTrackingGate.h`): never after a failed try, only after the one that succeeds.
- The same triggers request missing ads at once (`game.adsReload`) instead of after the pause of their last failure (15 s doubling to 5 minutes); one queued retry per kind.
- Events: `ad_load_fail` with `format` `consent` / `consent_form` for the failure, `ad_consent` for what became of it (`docs/05` §7).

**How interstitials, rewarded and banners communicate** (full message table at the top of `platformNative.ts`):

- Interstitial: native reports `game.inter {ready}` when loaded, not loaded, or consumed, and the script's `interstitialReady()` answers from it; if not loaded, no overlay, move on, and send `game.interload` once to nudge (instead of waiting for the retry). After playback it reports `game.interstitial {shown}`: only an actual showing counts towards interstitial count and spacing. The script waits at most 45 s and then moves on; a later `shown` isn't lost and still updates count and spacing (`late` in `platformNative.ts`).
- Rewarded: on close native reports `game.rewarded {result: done | skipped}`, immediately `not_ready` / `show_failed` if not loaded or failed. The script waits for this **without limit**: treating a timeout as not finished would deny rewards to players who visited the store or watched a long ad.
- Banner: the script first sends `game.banner {load: true}` to load in the background (hidden); when loaded native reports `game.banner {space}`, the banner's top edge distance from the screen bottom as a fraction of screen height; the script reserves that much and sends `{show: true}` only if it fits. Without a load there's no `space` and no reserved space. Hiding (`{show: false}`) also stops auto-refresh on Android. A `{load: true}` sent before the ad SDK starts doesn't reach native (as on a cold start straight into a level); `platformNative.ts` remembers it and resends once the SDK starts.
- Banner visibility (Android): hidden uses `INVISIBLE` (still laid out, height measurable), and **every visibility change calls `requestLayout()`** (`GameAds.applyBanner`). The game picture is a `SurfaceView`, and the window keeps a "transparent region" above it that the system doesn't composite; the region is recomputed only on relayout, and `INVISIBLE ↔ VISIBLE` doesn't trigger one; without this call, a banner loaded while hidden is still in a transparent strip when shown, drawn but invisible until its own refresh.
- Banner placement: Android draws edge to edge (`AppActivity`), so the banner avoids the navigation bar, gesture bar and cutout itself (re-placed when window insets change); when the window width changes (foldable open / close, split screen) the old one is dropped and a new one requested at the new width. iOS attaches it to the game's own view on the safe-area bottom (attaching to the top-most layer would put it on a full-screen ad's view while one is showing and lose it with the ad).

### 5.1 Analytics and crash reports (Firebase)

iOS and Android only: Firebase Analytics + Crashlytics. All code is in the scaffold; **a new game only supplies config**:

1. In the Firebase console create a project, add an Android app (package = `android.packageName` in `game.json`) and an Apple app (Bundle ID = `ios.bundleId`), and enable Crashlytics.
2. Download the two config files into `firebase/` at the repo root: `google-services.json`, `GoogleService-Info.plist` (gitignored, not committed; put them back when building on another machine).
3. Set `firebase.enabled` in `game.json` to `true` and build with `./package.sh` as usual.

`tools/native/apply.mjs` first checks the package names in the config files match `game.json` (mismatch stops with instructions), then copies them into the native projects and turns the switches on:

| Switch | On (`enabled` true and this platform's file present) | Off |
|---|---|---|
| `GAME_FIREBASE` in Android `app/build.gradle` | Applies the google-services and Crashlytics Gradle plugins, depends on Analytics and Crashlytics from the Firebase BoM (with NDK: engine C++ crashes are collected too), compiles `GameFirebase.java` from `app/firebase/on/` | No dependency, compiles the empty implementation from `app/firebase/off/` |
| `GAME_FIREBASE` in iOS `CMakeLists.txt` | Links Analytics and Crashlytics from `sdk/firebase/` (`./package.sh` downloads the official Firebase.zip, version in `FIREBASE_IOS_VERSION`; changing it re-downloads on the next build; if that version can't be fetched, release builds stop, test builds delete the old SDK and compile without Firebase); copies `GoogleService-Info.plist` and each SDK's privacy manifest (`*_Privacy.bundle`) into the .app | Not downloaded or linked, the bridge compiles without Firebase |

Only the platform whose file is present gets Firebase. Enabled without files: test builds still build, just without Firebase; release builds (IPA, AAB) stop. After a release build, symbols upload automatically: iOS sends the archive's dSYM to Crashlytics and keeps a copy (Cocos's project has debug information off; `./package.sh` turns it on for the archive only, `docs/06` §3); Android's mapping file goes with `bundleRelease` and the engine `.so` symbols with `uploadCrashlyticsSymbolFileRelease` (needs network; failure doesn't block release, the retry command is printed).

**What's collected**:

- Analytics: `App.platform.track(event, params)`, native bridge `game.track` into Analytics. The platform layer normalises to Firebase rules (event and param names alphanumeric + underscore, ≤ 40 chars; string values ≤ 100 chars; at most 25 params; booleans as 1 / 0). Events already in the scaffold: `docs/05` §7; each carries build number `build` (default event param); Firebase itself also collects first open, sessions, retention, device, region. To add events call `track` in business code; no native changes. User properties (carried on every later event; currently only highest level `max_level`) use `App.platform.setUserProperty(name, value)`, native bridge `game.userprop`, rules also in `docs/05` §7. Browser playtest doesn't send (it logs to the console).
- Crashes: native crashes (Java, Objective-C, engine C++) are collected by Crashlytics itself; uncaught script errors (including unhandled Promise rejections) reach the global `__errorHandler`, and the platform layer turns them into `game.error`, recorded as "non-fatal" issues grouped by script stack. The same error is reported once per launch, at most 20.

**Privacy**: only analytics and crashes, no advertising ID, so no tracking permission needed (iOS links `GoogleAppMeasurementIdentitySupport` only when ads are on); consent in Europe etc. is asked by the ads' UMP form (Analytics reads the consent UMP writes). Store privacy declarations need the Firebase items: `docs/06` §3, §4.

**Only release builds collect analytics** (your own tests and Test Lab robots mixed in with real players skew retention and fill when players are few):

- Switches: `firebase_analytics_collection_enabled` in the Android manifest, `FIREBASE_ANALYTICS_COLLECTION_ENABLED` in iOS `Info.plist`. The repo has `false`; `tools/native/apply.mjs` rewrites before building: release builds (`GAME_RELEASE=1`, `./package.sh` IPA, AAB) write `true`, everything else `false` (SDK still there, just not sending). After a release build (or a `GAME_STATS=1` build below) both are `true` in the repo; like real ad units, don't commit (run `./run.sh native-apply` to switch back).
- **DebugView**: install a release build on a device (Android `adb shell setprop debug.firebase.analytics.app <package>`, off with `.none.`; iOS launch argument `-FIRDebugEnabled`); debug-mode events don't enter reports. With only a test build at hand, build with `GAME_STATS=1 ./package.sh`: that build collects; switch back to a normal test build afterwards.
- Firebase Test Lab (where Play's pre-launch report also runs): Android checks `firebase.test.lab` in `Settings.System` at launch and if set calls `setAnalyticsCollectionEnabled(false)`; a few `first_open`, `session_start` events the SDK logs before that may leak. Normal phones never call this API (calling it persists on the phone and overrides the manifest value). Not done on iOS.
- TestFlight and Play internal testing install release builds and collect: your own team installing them counts as real players.
- Crash reports ignore this switch: test build crashes still reach Crashlytics; filter by version and build number.
- **Testing crash reports** (a scaffold check: crash once on each platform after changing the Firebase wiring or SDKs in the scaffold, confirming the console receives readable stacks; a new game that only adds its own config files doesn't redo it, `docs/06` §6): Android test APK: close the game, then `adb shell am start -n <package>/com.cocos.game.AppActivity --es game_crash java` (Java exception) or `--es game_crash native` (sends itself SIGSEGV, the same path as engine C++ crashes); it crashes 5 s after launch; only debuggable builds honour it (`GameBridge.crashTest`), release builds don't. iOS: launch argument `-GameCrash objc` or `-GameCrash cpp` (`xcrun devicectl device process launch … -- -GameCrash objc`). **Open the game once more after the crash**: reports upload on the next launch; check Firebase console -> Crashlytics a few minutes later.

### 5.2 Cloud save (iCloud, Play Games Services)

iOS and Android only, **on in every game** (`docs/00`; iOS on by default, Android on once the project ID is filled). Uninstall / reinstall or a new phone gets progress back; rules in `docs/04` §6. All code is in the scaffold: script has only `cloudWatch` / `cloudSave` (native bridge `game.cloudload`, `game.cloud`, `game.cloudsave`); which copy wins is decided in `services/save.ts`. The two platforms switch on separately:

| | How to turn on | What `tools/native/apply.mjs` changes |
|---|---|---|
| iOS | `ios.cloudSave` `true` in `game.json`. Identity is `Team ID + Bundle ID`, nothing else to create | `GAME_CLOUD` in `CMakeLists.txt`: on compiles the iCloud part of the bridge (`GameBridge.mm`) with entitlements `app.entitlements`; off compiles neither, and the App ID needs no iCloud capability |
| Android | Set up Play Console and Google Cloud first (`docs/06` §4 "Cloud save", seven steps), put the project ID into `android.playGamesProjectId` in `game.json` | `GAME_CLOUD` in `app/build.gradle`: on depends on `play-services-games-v2`, compiles `GameCloud.java` from `app/cloud/on/`, generates `res/values/game_services.xml`, and the manifest's `com.google.android.gms.games.APP_ID` points to it; empty means no dependency, the empty implementation from `app/cloud/off/`, and that manifest entry marked removed |
| Both | - | `cloudSave` in `config/platform.json`: on a platform without it the script sends no saves (each save write passes the whole save to native) |

- The Play Games SDK initialises itself at startup and reads `APP_ID` from the manifest, so with no project ID it's left out of the package entirely, not merely uncalled.
- iOS signing: `./package.sh` device builds and IPA use automatic signing (`-allowProvisioningUpdates`), and Xcode enables iCloud on the App ID from `app.entitlements`; on iCloud errors, tick iCloud manually under Certificates, Identifiers & Profiles -> Identifiers -> this Bundle ID (Compatible with Xcode 5 or key-value storage only both work) and rebuild. Needs a paid developer account (free personal teams can't have iCloud).
- A version shipped without cloud save via `optOut` can turn it on later: existing players push on their first save after updating. Once on, never turn it off: after that a reinstall can't recover progress.
- Uninstall / reinstall on a real device (`docs/06` §6 "Scaffold changes") is verified when the scaffold changes cloud save, not by each game; web and simulator can't show it.

### 5.3 In-app purchases (Apple IAP, Google Play Billing)

Rules: `docs/01` §6.1. All code is in the scaffold; **a new game only defines products and creates them in both store consoles**:

| Layer | What |
|---|---|
| `iap.products` in `economy.json` | Product table: ID, default price shown in web playtest, what it grants (`coins`, `skills`, `noAds`), badge, one-time-only |
| `core/meta/iap.ts` | What a purchase grants, granting each order ID once, which are still on sale, carry-over across tiers |
| `platform/` | `iapStart` queries prices and redelivers; `purchase`; `restorePurchases`. Message table at the top of `platformNative.ts` |
| Native | Android `GameIap.java` (Play Billing 8.3.0, consumables consumed, no-ads acknowledged); iOS `game/GameIap.mm` (StoreKit, with restore) |
| UI | Coin store `pages/store.ts`, home right column, the entry at the top of the shop, the no-ads popup, restore purchases in settings |

**Verifying before products exist in the consoles**: in cheat-enabled test builds (test APK from `package.sh`, test IPA installed on phone), when the store returns no prices at all, the coin store still lists products at the `economy.json` default prices, and tapping **delivers immediately without payment**, with the notice "Test build: no real payment, delivered" (`storeTest` in `ui/popups.ts`); once the store returns prices the real flow runs. Release builds have no cheats, and products without prices aren't listed.

Consoles: paid agreements, banking and tax active -> create products in both stores (same IDs; no-ads is **non-consumable** on iOS, a one-time product on Android) -> prices and per-language names and descriptions -> on Apple, put the products and the version in the same review submission. Sandbox purchases (each product, kill-process redelivery, restore, uninstall / reinstall) are run only in a scaffold PR that changes IAP, never per game (`docs/06` §6).

### 5.4 Leaderboards and achievements (Game Center, Play Games Services; optional)

Rules, and reading a board without UI: `docs/01` §4.14; code layers: `docs/04` §6.1. iOS and Android only. **They exist only once created in the consoles and their IDs are in `game.json`**; when empty nothing is sent and nobody is asked to sign in (release builds print a note, don't stop; the audit passes).

| | Create in the console | Fill in | What `tools/native/apply.mjs` changes |
|---|---|---|---|
| iOS | App Store Connect -> this app -> Game Center: two leaderboards (the clear board is a classic leaderboard; the weekly board is a **recurring leaderboard** starting on some Sunday 07:00 UTC, 7-day periods, repeating forever), and the achievements listed in `config/home.json`. Choose your own IDs (suggested `<codename>.rank.level`, `<codename>.rank.week`, `<codename>.ach.<achievement id>`) | `leaderboards`, `achievements` under `ios.gameCenter` | `GAME_CENTER` in `CMakeLists.txt` (compiles `GameRank.mm`, links GameKit); `app.entitlements` is generated entirely from it: iCloud key-value storage when cloud save is on, Game Center when boards are filled |
| Android | Play Console -> Play Games Services (the project made for cloud save) -> two leaderboards and the listed achievements (**standard achievements, not incremental**), publish the changes. IDs are assigned by the console (start with `CgkI`) | `leaderboards`, `achievements` under `android.playGames` | No native project changes (same SDK as cloud save); IDs just go into `platform.json` |
| Both | - | - | `games` in `config/platform.json`: each platform's leaderboard and achievement IDs. Both board IDs must be filled together; filling only one stops the build |

- Both boards are "higher is better, integer"; Android needs no separate weekly board: each board has today / this week / all time, and the weekly board reads "this week" of the `week` board.
- Achievement IDs can be filled partially: unfilled ones aren't reported. The list is `achievements` in `config/home.json`; an ID in `game.json` not on that list stops the build. **Apple achievements can't be deleted once live**: the list only grows.
- Every achievement needs per-language name and description and an icon in the console (iOS 512x512 or 1024x1024, Android 512x512); iOS leaderboards can have an image too.
- iOS signing: with automatic signing Xcode enables Game Center on the App ID from `app.entitlements`; `tools/native/archive.mjs` checks the signed entitlements contain it after the IPA build.
- **Only release builds connect to the platforms** (`docs/04` §6.1). Test builds have no boards; real boards and achievements are verified in store-installed builds when the scaffold changes them (`docs/06` §6 "Scaffold changes"), not by each game. While the Play Games project is unpublished, only test accounts added in the console see the boards.

## 6. Store images and listing copy

**Rules: how to draw, headlines, sizes in `docs/13-store-images-and-aso.md`; name, keywords and copy in `docs/17-aso.md`**; this section only lists files. Store and social videos: `docs/14-promo-videos.md`.

| File | What |
|---|---|
| `store/listing.md` | Name, subtitle, keywords, description for both stores (one per app language) |
| `store/briefs/scenes/*.txt` | Store image briefs: `common.txt` (rough layout, the only animals and props allowed, no text) + one per image (`shot_<n>.txt`, `feature.txt`). **No text on scenes**; one scene set shared by all languages |
| `store/gen.sh` | Codex (Luna low) draws each whole game scene into `art/raw/store/scenes/` (originals, not committed); finals saved as JPEG in `store/scenes/`; references are only our own (`store/refs/ref_game.jpg`: an in-level shot of our own, from the web build); existing ones are skipped; to redraw one delete `store/scenes/<name>.jpg` and rerun |
| `store/captions.csv` | Headline per store image, one column per language; `pos` is the position in the store, `scene` which scene image (position 1 is the one that best explains the gameplay and grabs the eye, not necessarily shot_1), `\|` = where the second line begins. No specific counts |
| `tools/store/headlines.py`, `store/headlines/`, `store/poster.json`, `tools/store/poster.py` | Headlines as drawings of their own, up to three on a transparent sheet per language, put onto the one scene (`docs/13` §2.1) |
| `store/caption.sh` | The way before that: `./store/caption.sh <lang> [index…]`: Codex (Luna low) paints the headline onto the final scene without redrawing it; English first, owner approves, other languages use the approved English as reference and change only the text. Finals in `store/captioned/<lang>/<index>.jpg`; existing ones skipped |
| `tools/store/export.py` | Puts scene and headline together or crops the captioned picture, exporting each store size per language -> `store/images/<store>/<lang>/`, and splits `store/listing.md` into per-language text files in the same folder (also `release_notes.txt` and `app_store_6.9/review_notes.txt`); `--image-langs=en` exports images only for those languages (texts still for all) |
| `store/aso.json`, `tools/store/aso.py`, `store/aso-ranks/` | Searches per market; peers, suggestions, keyword check, ranks; saved ranks (`docs/17`) |
| `store/iap.json` | IAP names and descriptions per app language (Animal Out's wording; ids, types and prices come from `economy.json`) |
| `tools/store/game.py` | What the store scripts know about this game: `game.json` with `game.local.json` over it, key files in `~/.config/littlejoy/`; stops with the name of what is missing |
| `tools/store/play.py`, `store/data_safety.csv` | Google Play by API: products, data safety form, state (`docs/06` §4) |
| `tools/store/gamecenter.py` | The two Game Center leaderboards, for a game that has them (`store/game-services.md`) |
| `tools/store/asc.py` | App Store Connect by API, run on the Mac with the studio's key: bundle id, listing texts, categories, age rating, price and regions, IAP products, IAP review shots, store screenshots (`docs/06` §3) |
| `tools/native/icons.py` | App icons, launch screens, store icons |

## 7. Adaptation

Rules for notches, Dynamic Island, gesture bars and wide tablets: `docs/09` §1; the debug platform simulates them with `?notch=1`.

## 8. Languages

Apps (iOS, Google Play) ship outside mainland China in 18 languages: the usual casual-game set (EFIGS + CJK, plus Brazilian Portuguese, Russian, Turkish), plus six big-download markets where players rarely read English (Indonesian, Bengali, Vietnamese, Thai, Hindi, Arabic; added to the scaffold 2026-12-04, every later game has them).

| Code | Language | iOS `.lproj` | Android `values-` | Font |
|---|---|---|---|---|
| `en` | English (app default) | Base, en | (default) | Baloo 2 ExtraBold |
| `zh_CN` | Simplified Chinese | zh-Hans | zh-rCN | Game font |
| `zh_TW` | Traditional Chinese (Taiwan, Hong Kong, Macau) | zh-Hant | zh-rTW, zh-rHK | Game font |
| `ja` | Japanese | ja | ja | Game font |
| `ko` | Korean | ko | ko | Ziyuan Round, Korean edition |
| `de` `fr` `es` `it` `tr` | German, French, Spanish, Italian, Turkish | same as code | same as code | Baloo 2 ExtraBold |
| `ru` | Russian | ru | ru | Nunito Black |
| `pt` | Portuguese (Brazilian spelling) | pt-BR | pt | Baloo 2 ExtraBold |
| `id` | Indonesian | id | in (old Android code; `matchLanguage` also maps a system-reported `in` to Indonesian) | Baloo 2 ExtraBold |
| `bn` | Bengali (Bangladesh, West Bengal) | bn | bn | Noto Sans Bengali Black |
| `vi` | Vietnamese | vi | vi | Baloo 2 ExtraBold |
| `th` | Thai | th | th | Mitr Bold |
| `hi` | Hindi | hi | hi | Baloo 2 ExtraBold |
| `ar` | Arabic (Modern Standard, Gulf and North Africa alike) | ar | ar | Baloo Bhaijaan 2 ExtraBold |

- **Which languages**: `languages.app` in `game.json`; `tools/native/apply.mjs` writes them into `config/platform.json`, read by the platform layer as `App.platform.languages`. It also generates per-language app names (iOS `<lproj>/InfoPlist.strings`, copied into the .app by CMakeLists after building; Android `res/values-*/strings.xml`) and `CFBundleLocalizations` in Info.plist. Adding a language: a line in `LOCALES` in `apply.mjs`, the code in `game.json`, a column in `strings.csv`, a name in `LANGUAGE_NAMES` in `ui/i18n.ts`, and that language in `name` and `ios.trackingText` (the tracking prompt description) in `game.json` (missing ones make `apply.mjs` stop). To drop a language from a new game, remove it from `languages.app`; copy columns and fonts can stay (fonts are in resources and only read when that language is chosen).
- **Text written into native projects is escaped per format** (`tools/native/text.mjs`, guarded by `client/tests/nativeText.test.ts`): app names and iOS tracking descriptions that are missing, empty, or literal `undefined` / `null` stop `apply.mjs` at the start. When writing: `InfoPlist.strings` escapes double quotes, backslashes and newlines, and is read back and compared to the source (mismatch stops); plist and Android resources are XML-escaped, and Android additionally escapes quotes, backslashes and a leading `@` / `?` per aapt rules; replacements always use functions so `$1`, `$&` in the source are written literally.
- **Which one is used**: the choice in settings first; otherwise the system language (`platform.systemLanguage()` -> `matchLanguage` in `ui/i18n.ts`: zh-Hant / TW / HK / MO -> Traditional, other Chinese -> Simplified, others by primary language); unrecognised -> the first language of the list. Missing entries fall back Traditional -> Simplified, others -> English.
- **How to write**: each language in the wording of local casual games, never literal translation (Japanese ログボ, ステージ etc.; in Hindi and Bengali, words like Level, Coin, Booster are transliterated as local games do). Character names get their own set per language, not clashing with other games or characters, and avoiding local profanity (e.g. "Fanny" is vulgar in the UK). Digits are always 0-9 (Arabic and Bengali too); `%d` as usual.
- **Not translated** (Animal Out, owner 2026-12-06): common, instantly understood celebrations and short labels stay the same in all languages: the win screen's "GREAT!" (may be an image with letters dropping in one by one; straight text, no ribbon, no arc), COMBO, ON / OFF on toggles, HOT / BEST in the shop (may be drawn into the image) are written in English in every `strings.csv` column. Level numbers, buttons, titles and hints that must be understood are translated as usual. What to leave untranslated is a judgement call: only what players who don't know English still understand.
- **Shorten, don't shrink**: `fit()` logs every shrink into `fitLog` in DEBUG; after copy changes run `./run.sh page-walk`: it opens every page and popup in every language of the web build, lists the texts that had to shrink or do not fit, and puts all pages of a language into one picture to look at; every language must have 0 shrinks. Vietnamese and Thai are usually longer than English; measure the narrow spots first (names under home's shortcuts, booster names, keys side by side).
- **Fonts**: the game font (boot bundle) covers the characters Chinese and Japanese use (the loading page and language names use it too); Turkish ğ Ğ ş Ş İ are missing from it and `font_subset.py` composes them from the font's letters and diacritics. **Latin-script languages (English, German, French, Spanish, Portuguese, Italian, Turkish, Indonesian, Vietnamese) share one Baloo 2 ExtraBold (`game_latin.ttf`); Russian uses Nunito Black**: the design's lettering is a wide, heavy rounded face, while the game font's Latin letters are thin and rely on outlines (Animal Out 2026-12-06). Other scripts the game font lacks each get their own font (the "Font" column above, all OFL; source fonts aren't committed, they live in `art/raw/fonts/`, download URLs in `LANG_FONTS` in `font_subset.py`): `./run.sh font-subset` cuts each to the characters used into `resources/font/game_<lang>.ttf` (tens to 300 KB), swapped in via `LANG_FONT` in `ui/res.ts` when that language is chosen; `--lang th` re-cuts just one. Digits, signs and Latin letters of all of them come from `game_latin.ttf` (Russian keeps its own letters). Variable fonts get their weight fixed before cutting (each at its heaviest: Hindi, Arabic and Latin 800, Bengali and Russian 900; Thai is Mitr Bold); ligature and mark glyphs are kept with `--layout-features=*`, and their positioning is done by system shaping (Android Canvas, iOS CoreText, web canvas), not by us. Size by sample glyphs: scripts with marks above and below are set a notch smaller (Bengali and Hindi consonants are 0.66 of the font size, Thai 0.59, Arabic letters average 0.71), so a line with marks is about 1.2x the size and doesn't overflow; Latin and Russian by capitals at 0.70. Languages sharing one file are listed with `langs` in `LANG_FONTS` (`--lang latin`). The loading page hasn't loaded the dedicated fonts yet; the system font fills in for those languages there.
- **Right-to-left (Arabic)**: each line is laid out by the system's bidi rules (Arabic right to left, embedded digits and English left to right), line breaks in logical order; no code changes. **Layouts are not mirrored**: buttons, lists and progress bars still start on the left, like most casual games without RTL adaptation; left-aligned multi-line text stays left-aligned in Arabic. Direction symbols such as arrows in copy are placed by display position (an arrow after the words is written before them in Arabic).
- **Store**: one `store/listing.md` section per language; store scenes are shared by all languages, headlines one set per language, painted into the images by AI (§6, `docs/13`).
- **Line breaking**: Cocos 3.8's word wrap only joins Latin, Cyrillic etc. into words; Bengali, Devanagari, Thai and Arabic treat each character as a word, so long lines break mid-word, vowel signs drop to the next line as dotted circles, Arabic joining breaks, and line widths are miscalculated with ends clipped. Korean breaks between two syllables (선 / 물), every language at an apostrophe (gibt’ / s, l’ / autre), Turkish at ğ ş ı İ, Japanese before ー and ッ, French before " !". After every build `tools/cocos/creator.sh` runs `tools/cocos/patch-engine.mjs`, which adds these scripts to the wrap character table in the packaged `cocos-js/cc.js` (Bengali U+0980-09FF, Devanagari U+0900-097F, Thai U+0E00-0E7F, Arabic U+0600-06FF etc. plus ZWJ / ZWNJ, Hangul, all Latin letters with marks, the apostrophe, the opening signs ( ¡ « ¿ „) and the danda "।", ー, small kana, closing signs and the hyphen to the no-line-start set. `./run.sh page-walk` reports a line that is still broken in the wrong place and lists every broken text in `client/build/walk/lines_<size>.txt`. A text of several lines goes through `evenLines` (`ui/kit.ts`): no single word left over in the last line. Thai has no spaces between words: `client/tools/i18n.mjs` segments with `Intl.Segmenter` when generating `strings.json` and inserts a zero-width space (U+200B) between Thai words, where the engine breaks; write `strings.csv` normally, never insert them by hand. After an engine upgrade a patch that no longer matches stops with an error; re-read the new version's `2d/utils/text-utils.ts`.

## 9. Difficulty lab (test mode; reused by every game)

Difficulty must be tunable and testable by ourselves: "our other games can test this way too, reusing this module"; "show it only in dev builds, the code can stay". The scaffold's sample gameplay wires up the three global tiers, demo and cheat buttons; per-tier levels are wired once a new game has its level tool.

- **Test mode** (`devtools/testMode.ts`, works in built test packages too): **tap the "Settings" title of the settings popup 10 times within 10 s** (exactly 10) to turn test mode on (stored on the device, survives restarts); reopened settings then show "Difficulty lab · Robot play" and "Ad test". Another 10 taps turns it off and hides the test buttons (no button, no text: nobody can tell test mode exists, for recordings and streams). The title has no tap sound or scale, so it doesn't look tappable. **On by default in test builds** (Animal Out, owner 2026-12-06: testing, adding coins and robot play must be findable right away; scaffold default since 2026-12-10); turning it off stores `'0'` and it stays off; turn it off before recording or streaming. `./run.sh page lab` and `./run.sh auto` still go straight in.
- **Release builds (IPA, AAB) have no test mode**: with `storeRelease` `true` in `platform.json`, title taps do nothing, a phone that had test mode on ignores the flag with a release build, and the lab, robot play and ad test are unreachable. Store review forbids hidden features, and robot play must not farm impressions on real ad units. To try levels or watch robot play on a device, install a test build (APK, Xcode install on phone).
- **Everything open in a test package**: hold the version line of Settings for a second: all levels, features and boosters open, the version says "all open"; hold again: the real locks. Progress stays as it is, so the owner can look at a late page without playing there (`core/meta/testOpen.ts`; on the web `?real=1&open=1`). Never in a store package: the release audit stops on `testOpen`. `GAME_LOOK=release ./package.sh` builds a test package that otherwise looks and plays like the store's (test ad units, no test mode, real locks; `tools/native/flags.mjs`).
- **Cheat buttons only in dev builds and native test builds**: the lab's "Coins +1000", "Progress to this level" are marked `devOnly` in `LabHooks.extras` and appear only when `PlatformBase.testCheats()` is true (`LabHooks.devBuild`): always in dev builds; also in Android APKs from `./package.sh` and iOS phone installs (packaging runs `tools/native/apply.mjs` with `GAME_CHEATS=1`, writing `testCheats: true` into `platform.json`, honoured only by `PlatformNative`; device tests rely on it to set up scenarios); never in release AAB / IPA (`GAME_RELEASE=1`). Test mode also has view route, try level and robot play; try and robot play use a **sandbox save** (`Save.sandbox()`, `docs/04` §6): progress moved to that level, coins earned only in memory, nothing written to the device; going home switches back to the real save, as does restarting. Dev builds still modify the real save.
- **Dev build**: `PlatformBase.isDevBuild()` = editor preview or debug build (`DEBUG` from `cc/env`, i.e. the web build from `./run.sh`). Packages from `./package.sh` are not. Cheat buttons follow it; with `levelLab` `false` in `game.json`, test builds have no difficulty lab either.
- **Scaffold part** (`client/assets/scripts/devtools/`, unchanged across games):
  - `levelLab.ts`: index of per-tier levels, which tier the player picked (stored on the device; level loading asks `lab.override(level)` first), global tier (-1 / 0 / 1).
  - `labPage.ts`: the page (global tiers, level paging, one row per tier, view route, try, reset, robot play from this level, cheat buttons, "changed" summary), scrolling when it overflows.
- **The game supplies** (`game/labHooks.ts`): `LabHooks`: how to try a level, how to demo (the sample plays the level's reference solution), where robot play starts (`auto`), what the global tiers change (the sample: holding slots ±1 and the combo window, numbers in `labTiers` in `game_ui.json`), cheat buttons (coins, progress). Boot calls `lab.init(platform, onGlobalTierChange)`, registers `new LabPage(labHooks)`, and settings show the entry when `lab.enabled`.
- **Per-tier levels**: the level tool stores one tier per 10% of "normal-play clear rate" in `resources/config/levels_lab/`: `index.json` (level -> which tier the `base` bundle uses, `target` %, each tier's `natural` normal-play clear %, `think` careful-play clear %, `run` longest route combo) and `level_XXXX_p{tier}.json`. Dev only: `./package.sh` moves the whole folder out of `assets/` before building and back afterwards, so packages don't contain it (if interrupted, the next run moves it back first; stashed in `client/.levels_lab_stash/`). A new game with a different level format is fine: the lab stores levels as raw dicts and the game parses them (the sample reads `ease` from the dict, `loadLevel` in `services/config.ts`).

### 9.1 Robot play (test mode only)

- Entry: settings -> "Difficulty lab · Robot play" opens the lab (test mode only, absent in release builds); page to a level (tap the level number for a numeric keypad, no system input box: Cocos's EditBox puts digits outside the box on web), tap "Robot play (from this level)". If playing on real progress and the level isn't unlocked, progress moves to it (same as the `?level=` launch parameter). This is the lab's only robot-play button; "View route" is a single-level demo that returns to the lab.
- Play: in the level it taps the level's reference solution (the route generated with the level) step by step, clearing each level first try; pauses between steps are random (`demo.pause` in `game_ui.json`, occasionally a longer think `demo.slow` with probability `slowChance`), like a person. After a win the result screen plays out and it taps "Next" itself, through `Flow.afterResult` like a person, so packs and interstitials show as usual; if it ever loses (it shouldn't), no revive or fail popup, it replays the level; after the last level it goes home.
- **No text on screen**: no stop button, no "computer playing" notice (it's for recordings and streams); demo results go only to the console (`[demo] level N: …`).
- Ads: shown by the real rules (§5, the caps in `docs/01` §7); the mock ad page (`ui/mockAd.ts`) closes itself after 1.5 s, so the ad rhythm is visible during robot play.
- Stop: pause -> home (`Flow`'s pause-to-home clears `App.flags.autoplay`).
- Launch parameters `?autoplay=1&level=N&autoTo=M` (`./run.sh auto N M`) use the same path. When gameplay changes, robot play taps the new gameplay's reference solution; adjust those few lines in `gameView.ts`.
- **Recording video** (ad material; the full promo video flow and `tools/promo/rec_web.sh` for batch-recording several games: `docs/14` §2): `./run.sh record <level> [seconds] [lang] [slow] [ads] [serve]`, run on the Mac. After building it starts its own local server and a Chrome without a window (temporary profile: fresh save, unaffected by language settings saved during normal playtests), opens `?autoplay=1&level=N&lang=L&ads=0&fast=1`, waits for the picture, then records the canvas and game audio with MediaRecorder (when audio nodes connect to the speakers, a copy goes to a recording output, not via the microphone); default 60 s, saved as `recordings/L<level>_<lang>_<time>.mp4` (1080x1920, not committed); afterwards it closes its server and Chrome and deletes the temporary profile. Script: `tools/record/rec.mjs`. This is for promo footage only, not for testing (`docs/05` §9).
  - `?fast=1`: each robot step pauses only `demo.fastPause` seconds from `game_ui.json`, with no long thinks, like a skilled player; the `slow` argument removes it.
  - Default `ads=0`: no banner, interstitial or watch-ad entries; add `ads` to record the ad version. `serve` = no rebuild.
  - The recording is raw material; editing into finished videos (captions, end card, sizes) is separate, and editing and rendering also happen on the Mac.
