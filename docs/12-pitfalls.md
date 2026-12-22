# 12 Pitfalls (lessons from games already made)

Read it all at kickoff; re-read the relevant sections before release builds, submission and ad campaigns. A new pitfall found in a game that other games would hit too: fix it, backport the code to the scaffold, and add a line here.

Each entry is "symptom / cause -> what to do". Where code already guards against it, the place is named; where only memory helps, follow it. Store and ad platform policies change fast; the console's current messages win.

## 1. Get these right from the start

- **What every game ships with** (home, splash, ads, analytics, cloud save, IAP and Remove Ads, privacy policy, coin doubling, odds disclosure) is listed in `docs/00` "What every game ships with". Release builds missing any stop in `apply.mjs`; don't find out on build day. Track it all in the new-game checklist issue (`./run.sh setup-issue`).
- **Create console items early**: AdMob apps and ad units, the European regulations message, the Firebase project and both config files, cloud save (the seven Play Games Services steps), IAP products in both stores, paid agreements and bank / tax details (only the account holder can fill them; until active IAP can't collect money).
- **Generic bugs fixed in a game go back to the scaffold right away** (with the owner's okay). A scaffold lagging behind its games makes the next game hit the same pitfall.
- Big changes (difficulty, economy, core rules, first-launch flow) are explained first and done after the owner confirms; when feedback arrives, judge whether it's right and answer before changing.

## 2. Level design methods

Production methods in `docs/11`, default pacing and generation in `docs/02` §5-6. This section is the method and pitfalls distilled from several games.

### 2.1 Order

1. **Define what difficulty is**: write down how a loss happens in this game (slots fill up, a dead end, out of moves...); difficulty comes only from the player's decisions; reflexes, timers, poor visibility and random numbers don't count. After a loss it should be visible which move was made too early.
2. **Check the structure can carry difficulty**: generate a few dozen levels and measure with a random robot and a skilled robot. If the two numbers don't separate (random also wins, or skilled also loses), change the level structure first (capacity, colour count, layers, how much is visible at start, colour difference between inside and outside), don't wrestle with ordering. Structures where nearly everything is exposed at start, or models too flat, can't be made hard however you arrange them.
3. **Write the ruler** (robot, `docs/02` §6): sees only what's on screen, thinks one or two moves ahead; a mix of careful play styles drawn at random. Also measure "tap what you see" (a thoughtless player, capped per level) and random. A level's difficulty is judged by the higher of the two careful styles. 3D boards that can rotate must be rotated while playing; difficulty measured from the starting view alone is fake.
4. **Set the target table**: one win-rate target per pacing position. One that was used: the first few levels win however you tap; from level 6 careful play wins and random play doesn't; then ten-level cycles (positions 4 and 7 tight, 0 tightest, 1, 5, 8 loose), slowly tightening overall. Tight levels pay double.
5. **One knob, generate once**: difficulty is tuned by a single number (e.g. how far forward items needed inside are pulled), generated from the knob and measured once or twice. **If a level takes more than a few seconds to generate, mass production fails**: swapping pieces to pinch the win rate takes tens of seconds per level, and with the same parameters a different seed can swing from 0% to 100%, so pinching gets slower and slower. If measuring is too expensive, measure only the first hundred-odd levels and set the knob by tightness tier for the rest.
6. **Downgrades**: after several losses in a row, switch to a pre-generated version measured to be genuinely looser (at least 5 points); if it can't be loosened, keep one tier rather than two equally hard ones. Downgrades add no slots and change no rules.
7. **Store a winning route per level** and replay it with the real rules (spot-checked in CI): after rule changes you know at once which level broke; robot play and route viewing use it too.
8. **Human check**: the owner plays the first ten-odd levels on the Android phone with a normal test build (not `playtest`), without boosters. Playtest builds have maxed coins and boosters, so difficulty isn't felt. When the owner says "too hard / too easy", first ask which boosters were used and on which level.

### 2.2 Pacing

- **Most players never reach level 100**. Two layouts; pick one with the owner at kickoff and write it into `docs/01`:
  - Mechanics early (default in `docs/02` 5.2): all done by level 20, then combinations, flat. For games with few mechanics.
  - Stretched mechanics: with many mechanics, debuts run out to hundreds of levels, only a few in the first 100, freshness from new looks and collecting.
- A mechanic's debut level is a tutorial with a "how to play" card before the level starts, dismissed with OK; no permanent hint bar in level, no circle pointing at what to tap.
- **Whether levels can be won without boosters** is the owner's call: the default floor is every level solvable (CLAUDE.md rule 7). Games monetising via boosters and ads may switch to "later levels aren't guaranteed, but boosters and continues always get you through"; change CLAUDE.md and `docs/02` first, then the generator; verify by playing every level with boosters. **A level you can't beat even after spending boosters makes players uninstall.**

### 2.3 The first levels are a funnel

- A fine-looking difficulty table can still hide **trap levels** at 2 and 3: one wrong move leads to a dead end that's still tappable but no longer winnable. Measure the first ten levels with a simulated beginner (never backtracks, picks the nicest-looking move a share of the time) and set a floor (levels 2-3 at least 70-80%); regenerate if short.
- After launch, look at each level's "started / won" in analytics and fix the level that drops most first. **Change one kind of thing at a time**, shipped separately from big difficulty changes, or you can't tell what worked.
- New players go straight into a level on their very first launch, not the home page (`directStart` in `game_ui.json`); later launches open on home. "First launch" comes from a separate local marker (`Save.recordLaunch()`, key `<save>_opened`), not from writing the save at boot: a boot-time write stamps `savedAt` and can beat a newer cloud save on the same level. No life cost during onboarding.
- The longer boosters are free, the more mindless early levels feel; delete boosters nobody uses.

### 2.4 Measurement pitfalls

| Symptom | Cause -> fix |
|---|---|
| Robot numbers look right, humans win every level | Ruler weaker than humans (random-tapping robot) -> use a skilled ruler |
| Robot says solvable, humans can't see it | The ruler peeked at information not on screen -> give it only what players see |
| After tightening the numbers look good, a new set of runs changes them | Picking and confirming used the same random runs -> re-measure with new seeds |
| Win-rate cliffs (90% at one setting, 10% at the next) | Usually the ruler or structure, not a coarse knob |
| Intuitive difficulty tricks (scattering same colours etc.) do nothing or make it easier | Measure a few dozen levels before using them |
| "Unbeatable" levels | Separate "unwinnable even with thought" (unfair, fix it) from "unwinnable by random taps" (hard, fine) |
| A skilled robot rates levels 30–70%, the owner feels no difficulty at all (Travel Goods Sort, 2026-12-18) | Difficulty was never defined; the robot lost through its own planning -> `docs/02` §6.0: say where the difficulty is, one owner-played sample per tier, then a ruler that measures that |
| Later levels "only have more obstacles", none harder | The lever was whatever was easy to add -> the lever comes from the definition (shelf games: fewer fronts and deeper stacks, not more obstacles on a wide shelf) |
| An obstacle the player opens without thinking | It takes nothing away on that layout -> name what it takes (a front, a view, a free order of moves) or leave it out (`boards/shelf/GAMEPLAY.md` §6) |
| The owner tests sample levels and reports "same as before" | The phone build played the cached online levels, not the samples in the package -> on the playtest branch set `onlineLevels.rules` to an unpublished number (99); tell the owner which level numbers show what and check it on the device |
| All 50 levels made, then rejected in one playtest | The set was made before one level was played -> samples first (`docs/02` §6.0 step 3) |
| One layout, same parameters: deals from trivial to brutal | The deal decides, not the parameters -> pick each level's deal with the ruler (`./run.sh shelf-build pick`), never take the first one |
| The same robot mistake a day later in the next game (Tile Cove, 2026-12-18: clear rates 88% down to 24%, forty of fifty levels with no tight decision) | A lesson written for one board was not applied to the other -> every board of `boards/` is measured with its solver; a new kind of game gets its solver before its level set |
| Levels get longer and fuller but not harder (triple tiles) | Tiles, layers and obstacles were turned up while the game had eight pictures, which caps a board near upper-middle -> the lever is the number of pictures: twelve, eight of them for the opening levels (`boards/tile/README.md` "Difficulty") |
| The generator throws away every deal that needs a plan | It kept only deals a greedy robot could win -> prove deals with the solver (`core/tile/generate.ts`, `routeAt`) |

## 3. Builds

| Symptom / cause -> fix |
|---|
| **PNGs compressed to 256 colours turn full colour again in the build, wasting size** (found 2026-12-08 by unpacking a test APK: 12.6 MB of images in the repo became 17.8 MB in the package, all 333 RGBA) -> Cocos's image `.meta` option "fix alpha transparency artifacts" (`fixAlphaTransparencyArtifacts`) decodes every image at build time and re-saves it full colour after fixing edges. Turning it off means fixing edges yourself, or the palette's transparent colour shows on edges when scaled and filtered (a grey-blue fringe). Now `art-compress` fixes edges itself and marks the image, and `meta.mjs` turns the option off only for marked images (`docs/03` §6); the same test APK went 97.7 -> 92.8 MB. **To investigate size, unpack the build and check image colour types**, not just repo file sizes |
| A second build uploaded with an unchanged version name, so analytics and crashes can't tell the builds apart -> every store upload raises both `version` and `build`, committed before building (`package.sh` checks) |
| Settings switches invert after restart in release builds -> Cocos 3.8.8's minifier miscompiles `!(a ?? b)`, only in release (`./run.sh check` blocks it) |
| R8 optimisation crashes only in release builds -> install the AAB with bundletool on a device and launch once, checking ads, consent popup, analytics, cloud save |
| Android plugin 9 compiles but crashes at runtime -> the two R8 switches in `docs/06` §4; revisit on Cocos or plugin major upgrades |
| Files missing from the iOS archive, so the store build crashes at launch and is rejected -> files copied into the .app must go to `${TARGET_BUILD_DIR}/${WRAPPER_NAME}`; **before submission install the archived app on a real iPhone and launch it once** (`docs/05` §9). Simulators and Test Lab can't show this |
| iOS store build crashes shortly after launch with `-[CFPrefsSource objectForKeyedSubscript:]: unrecognized selector` (dangling pointer, Animal Out 1.0.1 (2), caught by self-check before submission on 2026-12-07) -> the Cocos-generated Xcode project has **ARC off** by default, so code written for ARC stores autoreleased objects in globals or members that get freed shortly after. Add `-fobjc-arc` for our own `.mm` files in `client/native/engine/ios/CMakeLists.txt`; the crash log `.ips` states the cause in `exceptionReason` (list with `xcrun devicectl device info files --domain-type systemCrashLogs`, fetch with `copy from`), symbolicate with the archive's dSYM via `atos -i` |
| iOS "simulator build succeeded" didn't actually compile arm64 -> confirm with the "unsigned device app" option |
| Release build carries the playtest switch, test ad units, debug pages -> `apply.mjs` and the archive self-check stop; `GAME_ALLOW_INCOMPLETE=1` is only for build verification, never for store upload |
| After building release, the working tree holds real ad units with analytics on -> don't commit; run `./run.sh native-apply` once to switch back |
| Self-installed and store-installed builds have different signatures -> uninstall before switching; cloud save needs SHA-1 clients for every signature |
| `package.sh` occasionally stops at "Cocos asset import failed" with hundreds of changed `.meta` files (`importer` becomes `"*"`; plugin reload races the asset DB at editor start) -> `package.sh`, like `run.sh`, restores `.meta` and retries up to 3 times; when building by hand, `git checkout -- client` and rebuild. Never commit those `.meta` files |
| Build exit code and Gradle report success, but the installed app hangs on the logo at cold start, log `JS Error 3817, Arguments: Boot, 0` (a scene component removed by the engine): the script bundle had the `Boot.ts` module but no `_RF.push` uuid registration (issue #2, a build from a clean copy on 2026-12-06) -> after a successful `cocos_build_once`, `tools/cocos/check-build.mjs` verifies every custom component on the scene is registered in `data/assets/*/index.js`; missing ones count as a failed build: restore `.meta`, clear caches, retry up to 3 times. An exit code alone doesn't mean the build succeeded |
| **The test build lacks "coins +1000" or has wrong ad units, or a release build turned into a test build** -> the first Cocos build occasionally breaks (bad import, incomplete script bundle) and `package.sh` restores `client/assets` and retries; the `platform.json` that `tools/native/apply.mjs` just wrote for this build (`release`, `testCheats`, ad units) is also in `client/assets` and got restored to the repo's version, so the retry built with the repo's config. Hit on 2026-12-07 with a test APK: the test popup lost a row and buttons moved, automated taps at the old coordinates all missed, and "didn't tap" nearly passed for "fixed". Restores now keep `platform.json` (`discard_keep_platform`). **If the build log says "build N ... retrying", check after installing that it's the kind of build you wanted** |
| **First AAB of a new game: `package.sh` exits right after choosing AAB, no message, exit code 2** (ShipJam 2026-12-13) -> `key_prop` grepped a `~/keys/<codeName>-upload.properties` that doesn't exist yet; under `set -euo pipefail` that killed the script before it made the key. Fixed in the scaffold (`{ grep ... \|\| true; }`) |
| The AAB was signed with another game's upload key (the Mac-wide `~/.gradle/gradle.properties` held it) -> each game's key in `~/keys/<codeName>-upload.properties`, passed as `-P` options; `package.sh` stops when the AAB's certificate isn't that key (`docs/10` §4) |
| An archive problem (missing file, signing) only shows on a real device, and the owner doesn't want TestFlight -> install the archive's own `.app` with `xcrun devicectl device install app --device <udid> <archive>/Products/Applications/<name>.app`, launch it with `devicectl device process launch`, check after 15-30 s that the process is alive, then reinstall the `./package.sh` 2-5 test build (`docs/05` §9) |

## 4. Store review and consoles

| Symptom / cause -> fix |
|---|
| Google Play screenshots with the headline cut off (Slide Out, Fruit Sort 2026-12-20) -> `export.py` fell back to `sips` on a Mac without Pillow; `sips` ignores `--cropOffset` and crops from the centre, so 9 % of every Play picture's top went, headline included. The App Store sizes (same ratio as the posters) hid it. Now `export.py` re-runs under the Mac's `/usr/bin/python3` (ships Pillow) and never uses `sips`; key content at a poster's bottom is kept with `store/keep.json`. After exporting, check the Google Play set of every language, not only English. |
| Apple 2.1 "more information needed" -> review notes state: no account needed, how to play, how to reach the shop, ads and third-party services, same in all regions; attach a device screen recording (from launch) when asked |
| Apple 2.3.3: screenshots must show the app in use; 2.3.1: the store page matches the binary (booster names too) |
| Apple 5.1.1(i): the privacy policy must open in-app ("Privacy policy" in settings) |
| Apple 3.1.1: IAP products go into the same submission draft as the version, each with a review screenshot; non-consumables (Remove Ads) need "Restore purchases" |
| Apple: currency purchasable with money opens random rewards -> odds visible before purchase ("Odds" button on lottery pages), tick "loot boxes" in the age rating questionnaire; some regions (e.g. Belgium) treat paid loot boxes as gambling; decide regions with the owner |
| The tracking permission description must exist in every language; empty or `undefined` is rejected (tests and the archive self-check verify) |
| The App Store keyword limit is 100 **characters**, not bytes (verified in App Store Connect 2026-12-07: 36 Chinese characters left 64). Limiting by bytes used only a third of the keyword field in CJK, Thai, Russian, Hindi and Arabic; `./run.sh check` counts characters |
| Screenshots, description and keywords of a released version can't be changed -> change them with the next version |
| Play copy rejected for free / discount / No.1 words ("Free the ..." counts) -> use another verb |
| Submitting again while Play review is in progress withdraws and requeues -> version, listing and images in one submission; let a long-waiting version through first |
| Replacing an iOS first version that is still waiting for review (ShipJam 1.0.1 -> 1.0.2 with new screenshots, 2026-12-14): its texts and screenshots can't change and no second version can be made -> by API `PATCH /v1/reviewSubmissions/<id>` `canceled: true` (the version goes to DEVELOPER_REJECTED, the IAPs to READY_TO_SUBMIT); `asc.py setup --apply` moves the same version to the new version string; `asc.py shots --apply --langs=...`; attach the new build (`PATCH /v1/appStoreVersions/<id>/relationships/build`); make the draft by API (`POST /v1/reviewSubmissions` + a `reviewSubmissionItems` for the version). First IAPs can't go in by API (`FIRST_NON_CONSUMABLE_MUST_BE_SUBMITTED_ON_VERSION`): on each IAP page in the console "Add for Review" -> the same draft; then `PATCH` the draft `submitted: true`. The wait starts over |
| Play: everything in one commit (AAB, production release with notes per language, every language's texts and screenshots) -> one edit by API: on Linux open the edit and the AAB upload session, `curl -X PUT` the AAB from the Mac, then on Linux PUT the track and the listings, `DELETE` + upload each language's `phoneScreenshots`, `:validate`, `:commit` |
| `asc.py shots` said "already there" for sets holding older images (new images keep the names 1.jpg...) -> it compares names and MD5 (`sourceFileChecksum`) since 2026-12-14 |
| Play enabled for only some countries; ads still charge, users can't install -> everything except China; check with the `docs/06` §4 command before campaigns |
| Dragging several screenshots at once into Play scrambles the order -> upload one by one, check every language afterwards |
| Text read back from the Play API is "submitted", not live -> check the store page |
| AI-made store images need an honest AI asset declaration |
| WeChat review: network type "online", main package <= 4 MB, no induced sharing, lottery odds disclosed |
| App Store Connect Game Center (leaderboards, achievements) via API: v1 creation is retired; v2 creates with a new version included, names hang under the version and icons under each language (12 achievements x 18 languages = 216 images; upload in parallel by script). Recurring leaderboard duration must be `PT168H` (`P7D` rejected), the rule only accepts forms like `FREQ=DAILY;INTERVAL=7`, the start can't be in the past; names at most 30 characters (`store/game-services.md`) |
| Play Games Services achievements can be imported in bulk (one ZIP: three header-less CSVs + icons), but all languages must be added in the game properties first or translations won't load; leaderboards are created one by one. Unpublished drafts are visible only to test accounts -> publish Play Games Services before releasing a version with leaderboards |
| Passwords, verification codes and identity checks only the account holder can enter; paid agreements, bank and tax need the owner's details |
| Putting an image into a console upload box (Play Games Services icon / feature graphic, any `input[type=file]`) without the file picker and without bringing Chrome to the front (the window sits on another Space; the picker's Open button stays disabled under accessibility clicks) -> the Mac's Chrome has "Allow JavaScript from Apple Events" on: build a JS file on the Mac that holds the image as base64, turns it into `new File([...], name, {type})`, sets `input.files` through a `DataTransfer` and dispatches `input` and `change`, then run it with `osascript -e 'set js to read POSIX file "<file>" as «class utf8»' -e 'tell application "Google Chrome" to execute tab N of window id W javascript js'` (tab and window ids from AppleScript). Read-only JS first to list the inputs; read the result back from the DOM, then click Save the same way. Only in a tab of your own (ShipJam 2026-12-14) |
| A console button does nothing when clicked by JS in a background tab (Play Console "Send N changes for review": no dialog) -> the tab is hidden (`document.visibilityState` is `hidden`) and the page waits for it to show; open a new Chrome window with AppleScript (`make new window`, it is visible) and run the steps there (ShipJam 2026-12-14) |
| Uploading an AAB without the Play Console file picker and without a Google token on the Mac -> on Linux open an edit and a resumable upload session (`POST .../upload/androidpublisher/v3/applications/<pkg>/edits/<edit>/bundles?uploadType=resumable`, header `X-Upload-Content-Length`); on the Mac `curl -X PUT --upload-file <aab> '<session URL>'` (the URL alone authorises this one upload); back on Linux put the version code on the track and commit. A never-published app only takes `status: draft` releases ("Only releases with status draft may be created on draft app"); roll it out in the console |
| Play one-time products by API (ShipJam 2026-12-13, 7 products with their 174 regional prices copied from Animal Out) -> `PATCH .../applications/<pkg>/onetimeproducts/<id>?allowMissing=true&regionsVersion.version=<v>&updateMask=listings,purchaseOptions` (lowercase path); the purchase option comes up `DRAFT`, activate it with `POST .../applications/<pkg>/oneTimeProducts/<id>/purchaseOptions:batchUpdateStates` (camelCase here: the lowercase path is an HTML 404) |
| Play app-signing SHA-1s for the OAuth clients (`docs/06` §4 step 4): the "App integrity" page only says it moved; `.../app/<appId>/keymanagement` still opens App signing. The fingerprints are not in the accessibility tree and copying needs the window in front -> "Download certificate": `certificates.zip` has one `.der` per key (2026-12: classical, post-quantum, deployment), `openssl x509 -inform der -noout -fingerprint -sha1` each |
| App Store: the first IAPs can't be submitted by API (`STATE_ERROR.FIRST_NON_CONSUMABLE_MUST_BE_SUBMITTED_ON_VERSION`) -> in the web UI (2026): on the version page "Add for Review" and pick the open draft; on each IAP's page "Add for Review" into the **same** draft; then "Submit for Review" in the draft panel. A draft review submission can't be cancelled; take items out by deleting them (ShipJam 2026-12-14) |

- **Store names and descriptions must contain words users really search** (Animal Out, 2026-12-07): the Google Play name was "Animal Out: 动物出圈" with a coined translation that had zero search suggestions; the App Store Name used English "Jam Puzzle" in all 18 languages; full descriptions barely contained genre words (puzzle, 脱出, головоломка), while Google Play has no keyword field and relies entirely on name and description. Fix: name = game name + genre words with local suggestions; check every word against store search suggestions first, no suggestion, no use; description mentions them in the first sentence and once at the end; App Store Name per language. Details in `docs/17` and "How the name and keywords were chosen" in `store/listing.md`.

## 5. Ads

| Symptom / cause -> fix |
|---|
| Very few interstitial impressions -> usually the start level is too late and most players never reach it; move the start in `ads.json` against per-level player counts. Read impressions from AdMob's mediation report once mediation is on (single-network reports omit other networks) |
| The ad wasn't loaded when the popup opened, the watch-ad button didn't appear, and the owner thought it was missing -> in builds with ads the entry always shows and stays lit; a tap without a loaded ad spins for `waitSeconds` (`docs/01` §7). New entries must not decide visibility or greying by `adsAvailable()` |
| Tapped watch-ad, went to background, and on return an ad suddenly covers the screen -> background timers are paused; on return first check the time limit, then whether an ad loaded (`waitForAd` in `watchAd`) |
| Every coin reward can be doubled by an ad; the x2 button is on the right, big and bright (result, tasks, collection, wheel, daily challenge; reward popups add it automatically when passed `coins`) |
| Rewarded video watched but no reward -> never put a timeout on "wait for close" (`docs/04` §5) |
| No consent form in Europe, a consent failure on every launch -> no published European regulations message in AdMob, or the new app wasn't ticked in it (UMP error 3) |
| On Android a loaded banner doesn't show until 30-60 s later -> the banner loads hidden (`INVISIBLE`) and showing it didn't relayout, so the "transparent region" above the game's `SurfaceView` wasn't recomputed and the system didn't composite the banner strip; it appeared only after its own refresh (new web view inside, relayout). Call `requestLayout()` after visibility changes (`GameAds.applyBanner`, `docs/10` §5). Diagnose: `AdView` is `V` (visible) in `adb shell dumpsys activity top` but absent from screenshots |
| Banner / interstitial start levels not reached, so they can't be checked on a device -> make a temporary branch with start levels and spacing in `ads.json` set to level 1, build, verify, delete the branch and reinstall the normal build; the ad test page (home settings -> test mode) shows whether native loaded ads |
| Ads never load on a phone, SDK error 0 (JavascriptEngine) -> usually DNS on the network blocking ad domains; change the phone's private DNS and retry |
| AdMob "link to app store" impossible -> the store page must be public first (Play review passed, App Store live); until then run test ads with an unlinked app; after linking, recheck app-ads.txt |
| Low fill -> at launch AdMob alone (owner 2026-12-14); check the developer website is filled in both store consoles with app-ads.txt at the site root and verified; mediation only once ad volume is up and the owner asks (`docs/06` §4 "Ad mediation (later)") |
| One device clicks ads hundreds of times (Hungry Birds, one iPhone, 2026-12-11 to 22: about 216 interstitials, 260 clicks; the same on single iPhones in Flower Sort, Bird Sort and Animal Out, there on rewarded ads) -> invalid traffic, a risk for the whole AdMob account. Mostly bursts: up to 84 clicks within a minute on one ad that did not react or close. The console only caps impressions, so every game ships the click guard (`docs/01` §7.1), the 1 s pause before interstitials (`leadSeconds`) and, on iOS, a sleeping game behind the ad. Find such devices in GA4: `ad_impression` and `ad_click` by `mobileDeviceModel` + `country` + `dateHourMinute`; AdMob alone shows only a high click rate |
| An event of ours called `ad_click` never arrives -> reserved by Firebase; ours is `ad_clicked` (`docs/05` §7) |
| Tapping your own real ads is invalid traffic -> test with test-ad builds, register your phones as test devices; Test Lab robots get only test-ad builds |

## 6. IAP and saves

| Symptom / cause -> fix |
|---|
| Paid but not delivered, or delivered twice -> deliver and **write to the real save** first, finish with the store only after that write succeeded; order IDs are kept in the save, each delivered once; re-deliver at launch and on returning to foreground (scaffold `core/meta/iap.ts`, `Boot.ts`) |
| One-time Remove Ads treated as a consumable -> mark `noAds` in `iap.products`; Android acknowledges without consuming, iOS creates it non-consumable; "Restore purchases" exists |
| The shop shows products that can't be bought -> show only products the store returned prices for; add entries when late prices arrive, re-query on returning to foreground |
| Playtest build's 99999 coins written into the real save -> playtest mode uses its own save key; release builds ignore `playtest` |
| After switching to the cloud save, a fresh purchase vanished or doubled -> each purchase tracks its unspent remainder, spending uses purchased currency first (`core/meta/wallet.ts`), merges carry only the unspent part. **All coin spending and item use goes through `Wallet`** |
| Play Games Services' automatic "highest progress" conflict resolution drops purchases in the other copy -> resolve manually, hand both to the script |
| First launch after reinstall, the local level 1 overwrites cloud progress -> native also picks by progress (`docs/04` §6) |
| Swiping the game away during the win celebration loses the level -> settle and save the win on the spot; animations only change pages (`flow.settleWin`) |
| Cloud save can only be verified on devices -> uninstall / reinstall and two devices, per `docs/06` §6 |
| "Written" isn't "uploaded": writes when Android isn't signed in to Play Games at launch (no network) and iOS writes before the first download after reinstall are lost -> native keeps a pending copy and re-sends on foreground, network return and initial sync, reading the cloud copy first so a better one isn't overwritten (`docs/04` §6) |
| The iCloud key-value store limit is bytes, not characters -> measure save size in UTF-8 bytes |
| After an iCloud account switch, the local save (previous account's) gets pushed wholesale into the new account on the next save -> the local save records its owner; on mismatch uploads stop, the script stores the old save aside, switches to the new account's save, then claims ownership (`docs/04` §6) |
| Restore purchases says "Restored" though the save wasn't written -> check for unwritten saves (`Save.unsaved`); if pending, say not saved, and native doesn't finish that transaction |
| App Store Connect IAP creation fails with "This product ID has already been used": another game on the account used IDs like `coins_s` (Apple's docs say "unique within the app", the console disagrees; Animal Out collided with Hungry Birds 2026-12-07) -> set a prefix in `ios.iapPrefix` in `game.json` (e.g. `animalout.`), create prefix + ID in the App Store, `platformNative` adds / strips it, the game keeps unprefixed IDs |

## 7. Analytics and UA

| Symptom / cause -> fix |
|---|
| A parameter is all (not set) in reports -> send dimension parameters as text; register dimensions and metrics in GA4 before launch; data before registration can't be backfilled (`docs/05` §7) |
| Own tests and robots pollute real data -> only release builds collect analytics |
| Verifying analytics in a test build, no level events at all -> test builds have test mode on by default, and test mode, robot play and level skips don't record `level_start` / `level_end`; turn test mode off first (tap the settings title 10 times), play real progress, turn it back on afterwards (the phone is shared) |
| Checking events arrive without the console -> `adb shell setprop debug.firebase.analytics.app <package>` and relaunch (events upload immediately), then query GA4 Data API `runRealtimeReport` by `eventName`; after Crashlytics receives a crash, the next launch logs an `app_exception`, also queryable. Parameter values are only visible once registered as dimensions or in DebugView |
| No numbers right after a release -> data takes about three days to settle; split by build number |
| After release, install the store build and confirm `first_open`, `level_start` and ad events in the realtime report before widening the rollout |
| Many installs bought on "install" never open -> first look at the drop from first open to level start: Play Games Services' first-launch profile popup (whether to disable it in the manifest), stopping on the home page, startup errors with no way out |
| Want to bid on "real players" later -> before launch derive a level-clear event from `level_end` in GA4, one rule per data stream (`docs/06` §4) |
| Campaigns: test one creative on a small budget, check unit cost, then scale; videos default to 9:16 only |

## 8. UI and flow

| Symptom / cause -> fix |
|---|
| Daily gift / sign-in popup open across midnight grants a different reward than drawn -> draw by the day it was opened, claim only the drawn one, redraw on a new day |
| After ad doubling, a second popup shows the total, looking like a second grant -> show only the extra amount |
| Paid daily challenge retry changed the level -> the day's level is fixed once entered |
| An async return finds the page already on another run (level loading, chest image loading) -> record a generation number at each start and compare on return |
| On WeChat tween callbacks throw after components are destroyed, every frame -> check the node still exists first in callbacks |
| Popups with many buttons nobody reads -> only useful ones (`docs/09` §9) |
| Text doesn't fit after switching language -> shorten it, never shrink fonts (`docs/10` §8) |
| A new sound effect never played (Animal Out's bomb and scissors sounds were made and the code called `sfx('boom')`, unnoticed) -> sounds load at startup from `MAP` / `VARIANTS` in `services/audio.ts`; unregistered ones aren't loaded and `sfx` silently skips them; register when adding and listen on a device |
| Animal Out's in-level coin bar included coins earned this level, and buying boosters credited before spending, so quitting mid-level kept them -> track and display level earnings separately, credit only on win; spend only what's actually owned |
| A button shows a key name (the watch-ad button in "not enough coins" when buying a booster showed `H_WATCH_AD`: used in code, missing from the copy table, already missing in the scaffold) -> literal `tr('KEY')` keys are checked against the copy table by a unit test (`client/tests/config.test.ts`) and `./run.sh check` reports misses; composed keys can't be checked, verify them yourself when adding |
| On Android devices things drawn with `Graphics` in a page's `build` don't show (the page is hidden right after being built; unit tests and type checks can't catch it) -> draw in `show()` |
| The splash doesn't line up / fade-out has no effect -> the engine splash logo centre is at 7/12 of the screen height, WeChat has no engine splash, `Graphics` ignores `UIOpacity` (`studio/README.md`) |
| Unsure about layout or assets -> show a mockup first, don't change code first; store images are full AI-drawn game scenes (one set for all languages) with AI-drawn headlines per language; check each for broken drawing and misspellings |
| A 3D scene with Blender-baked lighting drawn unlit looks washed out and yellowish on device (the road's warm sand turned off-white) -> scenes default to HDR and ACES tone mapping, compressing it again; set `postSettings.toneMappingType` to `LINEAR`, relight lit objects (cows) accordingly |
| Layers lying flat on a 3D board (board colour, pattern, rim, 0.001 apart) flicker with stripes and jagged fragments on the far half on device (new board 2026-12-09) -> insufficient depth precision: the resolvable height difference is about distance² ÷ (near plane × 2²⁴); with the camera 74 units away and near plane 0.5 it's only 0.0007, coarser than the layer gap. **Set the near plane from the camera's closest distance to the board, never the default fraction** (Animal Out `CAM_NEAR` in `world3d.ts` set to 4, resolving 0.0001); keep ground layer gaps several times larger than that |
| A strip of background colour shows at the edge of 3D scenes (large levels, taller phones) -> extend the ground beyond what the game camera sees on a 21:9 phone, and set the camera clear colour to grass as a fallback |
| In a 3D level 1 the tutorial hand doesn't appear at start, only after tapping the first animal -> at start, animal positions were converted to UI coordinates (`Camera.convertToUINode`) in the same frame the camera was placed, but the camera matrix only recomputes when that frame renders, so the old matrix put the hand off screen. Add `camera.update(true)` where the camera is placed (`place()` in `world3d.ts`); the hand image isn't square: show it at its original aspect and measure the fingertip's position in the image (Animal Out `hand()` in `herdPage.ts`), or it's squashed and the fingertip lands a cell off |
| Entering or switching levels first flashes an empty background with only the top bar for a second or two (3D board still loading / building) -> two causes: ① `resources.load` calls back a frame later even when the asset is already in memory; ② taps dispatch during this frame's update, and code after an `await` only continues after this frame has **rendered**: the page has changed but the board isn't built, so that frame renders the empty background, which stays on screen through the long frame that builds the board. So preload what's needed and keep a reference, **build immediately once loaded, with no `await` between switching page and finishing the build** (Animal Out `prepareLevel` in `herdPage.ts`, `buildNow()` in `world3d.ts`); on cold start make the splash wait for the first page's `whenReady()`; if it can't be loaded in time, keep the previous level's picture underneath (`retire()` in `world3d.ts`). Without screen recording on the phone, send stacked screenshot commands every 0.2 s from the computer and tile them to see such transitions (screenshots slow the phone; trust timings measured in logs) |
| Switching or retrying a level freezes the screen for half a second to a second (no empty background, just stuck) -> adding mesh nodes to the scene makes the engine create render objects per mesh, ~2 ms each on Android devices: a cow with three meshes plus a shadow is 9 ms, sixty is over half a second (instantiation is fast; "adding to the scene" is slow). Don't destroy used ones: pool them, still in the scene but on a layer no camera draws (`Layers.Enum.IGNORE_RAYCAST`), keeping their render objects; top up missing ones a few per frame in the background (Animal Out `game/herd/pool3d.ts`). On return, reset each mesh to its freshly built state and clear anything attached later, so one animal's pose never carries to the next |
| **The game freezes on Android** (picture stuck, taps dead, ANR when the screen turns off; the log has two lines `libOpenSLES … AudioPlayer_to_android.cpp:899: pthread_mutex_lock_timeout_np returned 110`, thread `ALooper`) -> the engine stores sounds two ways by file size: mp3 over 160 KB (wav over 1 MB) goes to a system player, one per sound; `AudioSource.stop()`, changing `clip`, or `play()` on a playing one destroys it. After playback starts the system prepares in the background, and the prepared callback needs that player's lock; on destroy the game thread holds the lock and waits for the callback thread to exit: deadlock, and the game thread never moves again. On a device (Huawei VOG-AL00, Android 10), destroying 12.5 ms after play froze it immediately (found on the first pass sweeping from 0 ms in half-millisecond steps); a cold start straight into a level falls right around there (background music just started, swapped to ambience a frame or two later), once in thirty or forty cold starts. **Each long sound gets its own channel, created once and never torn down; switching only pauses** (pausing at the same timing doesn't freeze); two play / pause calls on one channel at least 0.3 s apart (`services/audio.ts`; the scaffold switched to this on 2026-12-10) |
| **After returning home the picture freezes and taps do nothing** (process alive, an `Uncaught Exception` every frame in the engine's `cc.js`, in `destroyRenderData` at `this.renderEntity.clearRenderDrawInfos()`; on Huawei the error text is drowned by a whole line of minified engine source) -> pausing and going home while coins from a cow entering the barn were still flying: the coin-landing callback updated this page's coin bar, already destroyed with the page, and `fit()` called `updateRenderData(true)` on a destroyed `Label`, which throws. **An exception in a tween's `.call()` callback means that action never finishes; it runs and throws again next frame, skipping all rendering after it in the frame**, so the whole game freezes. Hit once on 2026-12-07 when going home during robot play on a device; quick players can hit it too. Three fixes together: `fx.flyArc` skips the landing callback if the flying thing is gone; `textWidth()` and `fit()` in `kit.ts` return early for destroyed labels; the barn callback itself checks the coin bar still exists. **Any "do it later" callback (tween `.call`, `onUpdate`; tweens on plain objects especially, since destroying the page doesn't stop them) first checks that the nodes it touches still exist** |
| **Code-built meshes never render for the whole run** (nodes and data correct, just invisible; on 2026-12-09 all fancy in-level trails vanished) -> after `addComponent(MeshRenderer)`, **setting `enabled` false before setting `mesh`**: the freshly added component already built its render instance for "no mesh", the engine doesn't update it while disabled, and on re-enable it sees an instance exists and doesn't rebuild, so an empty instance without submeshes goes into the scene. For renderers disabled when idle, **set mesh and material before disabling** (Animal Out `Batch` in `game/herd/trailFx3d.ts`); or swap meshes while enabled |
| Art and pages wired in and pushed before the owner saw them (Tile Cove 2026-12-17: six chapter backgrounds, new tile faces, redrawn buttons) -> every page and every new piece of art is first shown as a picture and approved ("定版"); only then code, commit, push (hard rule 17, `docs/08` §1) |
| A screen shown to the owner looked nothing like its approved concept (Yarn Sort 2026-12-14: code-drawn "candy" buttons, glossy yarn, knob on the wrong side, no compartments) -> build to the concept image, every picture from Codex with the concept as reference, compare side by side before showing (`docs/03` §5.0) |

## 9. Dev environment and collaboration

| Symptom / cause -> fix |
|---|
| The Mac checkout is shared by several sessions and tasks -> check `git status` and open terminals before use; never switch others' branches; stop processes by PID, never `pkill -f` |
| Testing on the web build, then finding problems on the device (fonts, notch, native bridge, ads, IAP, splash are invisible on the web) -> test on the web build first (owner 2026-12-10 evening: phone only when necessary), but **check these phone-only parts on the Android phone** before calling them done; if it isn't connected, tell the owner (`docs/05` §9) |
| The phone is shared by several tasks -> check whether another task is using it; touch only your own game's test package |
| In scripts, Chinese text right after `$var` breaks Mac's bash 3.2 -> write `${var}` (`check` blocks it) |
| `git add -A` in a shared checkout committed others' files and test screenshots -> add by path |
| A new `.glb` has no `.meta` and `check` fails; the `.meta` Cocos fills in after import has a long list of sub-items that change every time -> `./run.sh meta` writes only the outer level (`importer: gltf`); Cocos fills the sub-items on import; don't commit them |
| The scaffold and the game repos are private (owner 2026-12-14, ShipJam and the scaffold were public before); still never commit accounts, keys, other games' material or unpacking traces: a repo can be made public or shared again. The LAN transfer address in `docs/05` §9 is there on purpose (owner 2026-12-14) |

## 10. Product and design rules (set one by one by Animal Out's owner; new games follow them)

Each was set after the owner looked at a version on a device and rejected it. Go through them at kickoff, before UI changes and before generating art.

| Rule | Why / how |
|---|---|
| **UI changes start with a mockup; code only after the owner says "定版" (final)** | Code shown first is wasted when rejected. Show mockups next to device screenshots; a changed layout needs re-confirmation |
| **Features are full pages, not popups** | Gifts, market, skins, leaderboard are full pages (tab pages or sub-pages with a back key). Popups only for one-shot things like the daily gift, confirmations, rewards |
| **Scaffold widgets yes, scaffold looks no** | The first version that copied scaffold pages was rejected: background, grouping and layout fit the game's style; widgets (buttons, coin bars, popups) come from the scaffold |
| **No curved titles** | No text along arcs, no ribbons; straight plates with `tr()` text; not in mockups either |
| **The watch-ad button is the most prominent** | The watch-ad / free-coin button is the biggest, top-most and the only one pulsing; on the win page "watch ad to double" sits above "Next" |
| **Lists run to the bottom screen edge** | Scroll lists reach the bottom (visible scrolling under the bottom edge); wide rows, not tall narrow cards; "Restore purchases" is plain text, not a button |
| **Balanced layouts** | Never a crowded top half with an empty bottom half (level layouts, board shapes, mockups alike) |
| **Subtle in-use state** | Green ring + white check badge; no "In use" text, no separate "Use" button; tapping the card equips it |
| **Few planks, icons over text** | Many decorative planks and ropes look messy; clear hierarchy, one style across the game; home's keys have icons only |
| **Don't squeeze two text parts into one row by shrinking** | Two `fit()`-shrunk texts in one row overlap after a language switch -> use two rows |
| **Locked / untappable = grey, not translucent** | Translucency shows what's underneath and looks broken |
| **Names by function** | Boosters are named for what they do, like "Remove / Shuffle / Flip", in every language; never after the icon or animation look ("Tornado", "Claw" were sent back) |
| **The mascot looks at the player** | A blank stare and random head sway look "silly"; face the player, calm motion |
| **Every character distinct at a glance** | This is the top goal: different silhouettes and colours; if one keeps resembling another, swap it, don't fight the model |
| **Characters occupy cells by real size** | A duck is small, 1x1; a cow 1x2; numbers and marks may go on props, never on characters; one guide card per mechanic |
| **Skins: one per character, realistic** | A few realistic coats / patterns per character, one worn at a time; no gaudy recolours |
| **Collection and scene images are AI-drawn** | Skins, album and farm collectibles each get a Codex image; scene images 9:16 with characters, no board or road |
| **Small icons are Codex-drawn too** | Sleep Z, explosion, smoke, impact star, emotes are Codex (Luna, three runs, pick one); number and emote bubble frames are script-drawn |
| **Prop progress uses marks, not number bubbles** | Lock, bomb, timer and fence progress use drawn marks such as a gold ring, three lamps, a dial wedge, fence trim |
| **Common short words are baked into images** | HOT, BEST, GREAT! drawn into the image, not translated; all other text still goes through `tr()` |

## 11. Collaboration rules

| Rule | Why / how |
|---|---|
| **No `git stash` in shared repos** | The stash list is shared across worktrees; `pop` can grab another task's changes (happened in Animal Out 2026-12-08) |
| **Never switch branches in a shared main checkout** | New work always gets its own worktree (Linux `~/orca/workspaces/<repo>/<name>`, Mac `/Volumes/Lexar/projects/orca-workspaces/<repo>/<name>`) |
| **Finished features go straight to trunk and get tested together** | Merge once check and CI pass, no per-feature build for the owner; build a batch together for the device |
| **No robot playthroughs of levels on the phone** | Level checks are code's job (`level-verify`, unit tests); the device is for UI and feel |
| **Rule changes that only make levels easier skip re-verifying all levels** | Changes that only make levels easier (e.g. chain-follow) don't rerun the 200-level verification |
| **Close only finished issues** | "Close the issues once sorted" = close the finished ones; unfinished stay open |
| **Review draft PRs from other AIs yourself** | Read the code and verify on a device before merging; passing `check` isn't enough |
| **Announce before spending shared quotas** | Tripo exports, paid APIs and other quotas shared by tasks: tell the other tasks first |
| **Backport fixed generic pitfalls to the scaffold** | After fixing a generic problem in a game, backport it to the scaffold and record it here; ask the owner before each backport |
| **Docs, issues and prompts in English; replies to the owner in Chinese** | Docs are for AI (fewer tokens); the owner reads Chinese replies (2026-12-10) |
