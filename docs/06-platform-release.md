# 06 Platform release

> Platform policies change fast. Below is our understanding as of 2026-11; **check every item against the latest official docs before submission** and write the date here after checking. Items marked ⏳ take long and should start early.

Last checked: not checked

## 1. Things the owner should start early

Platforms: Google Play and iOS, outside mainland China only (no mainland store listing, no game licence). Both have IAP (incl. paid Remove Ads, `docs/10` §5.3) and, in release builds, ads from AdMob. This is the scaffold's default scope; if a new game differs, change it here and in CLAUDE.md.

| Item | For | Note |
|---|---|---|
| ⏳ Google Play developer account | Google Play | New personal accounts must complete a closed test before production (enough testers, about two weeks); one account serves many games |
| ⏳ Apple developer account | iOS | Annual fee; Team ID goes into `ios.team` in `game.json`; shared across games |
| ⏳ Apple paid apps agreement, bank account and tax forms | iOS IAP | App Store Connect -> Business. Only the account holder can sign and fill them; until active, IAP products show no prices and review fails. Account level, once |
| ⏳ Google payments profile (merchant account) and tax info | Android IAP | Without it no IAP products can be created. Account level, once |
| IAP products | iOS, Android | Created per game in both consoles, IDs equal to `iap.products` in `economy.json` (App Store IDs get the `ios.iapPrefix` from `game.json` in front, e.g. `animalout.coins_s`: Apple's docs say "unique within the app", but on 2026-12-07 creating Animal Out's products returned 409 "already used" for IDs like `coins_s` used by Hungry Birds on the same account, so every game adds its own prefix); Remove Ads is non-consumable on iOS |
| Privacy policy page | All | A public URL in `privacyPolicy` in `game.json`; with ads, state that AdMob collects the advertising ID and other data for ad serving; with IAP, state that payment is handled by Apple / Google |
| app-ads.txt | iOS, Android | Replace the publisher ID in `store/app-ads.txt`, put it at the developer website root; both store consoles' "developer website" point to this site. Without it AdMob limits fill |
| ⏳ AdMob apps and ad units | iOS, Android | One AdMob app per platform (app ID goes into `ios.admobAppId` / `android.admobAppId` in `game.json`), each with rewarded, interstitial and banner units (into `ads.ios` / `ads.android`). After launch link the app to its store listing; serving goes fully live after AdMob's app review |
| Trademark search | All | No prior same-category trademark on any language version of the name |

## 3. iOS (outside mainland China only)

- Output: Cocos generates an Xcode project; it is built, signed and uploaded to App Store Connect on the owner's Mac. Mainland China is not selected (mainland game listings need a licence).
- Devices: iPhone only (`TARGETED_DEVICE_FAMILY = 1`); runs at iPhone proportions on iPad, no iPad screenshots.
- Languages: `languages.app` in `game.json` (`docs/10` §8); App Store Connect gets store copy per language (`store/listing.md`).
- Ads: AdMob; at launch first the UMP consent form (only where required), then ATT (players can decline and still play; ads just aren't personalised). App Store Connect App Privacy follows AdMob: collects "Identifiers (Device ID)", "Location (Coarse Location: the SDK infers it from IP)", "Usage Data (Advertising Data)", "Diagnostics", used for third-party advertising. "Used for tracking" follows each item in the SDK's privacy manifest (`PrivacyInfo.xcprivacy`): AdMob marks only **Device ID** as tracking (yes); coarse location is linked to the user but **not used for tracking** (no); other items follow the manifest's Tracking values; UMP's data isn't used for tracking either. The game itself does nothing else with location; don't tick extra (not a violation, but it doesn't match the binary; Animal Out 1.0.2 (3) was submitted with coarse location ticked as tracking, fixed in the next submission, #10 review). Before submission check against the archive being uploaded: note the AdMob / UMP / Firebase versions in it, and compare Xcode's privacy report (Organizer -> archive -> Generate Privacy Report) and each SDK's docs label by label; **Who did not agree on the consent form is not asked by ATT as well** (App Review 5.1.1(iv)): the rule stands in `client/native/engine/ios/game/GameTrackingGate.h`, its cases in `client/tests/trackingGate.test.ts` (runs on a Mac). ATT denial doesn't mean no collection (Google's guidance: https://developers.google.com/admob/ios/privacy/data-disclosure ).
- Analytics and crash reports (when `firebase.enabled` is on in `game.json`, `docs/10` §5.1): App Privacy additionally ticks "Usage Data (Product Interaction)", "Diagnostics (Crash Data, Performance Data)", used for analytics and app functionality, not for tracking (Firebase's guidance: https://firebase.google.com/docs/ios/app-store-data-collection ).
- IAP (`docs/10` §5.3, StoreKit): Remove Ads is non-consumable, coin packs and booster bundles are consumable; "Restore purchases" is mandatory (bottom of the shop, in settings); digital goods only via Apple IAP. The app's first IAP products **go to review with a version** (in the same submission draft; by API since 2026-12-24, `docs/12` §4); each product needs a name, description (per language), price and a review screenshot. App Privacy adds "Purchase History" as applicable (the game uploads no purchase history itself; Firebase, when on, records in-app purchases automatically; check its docs). Review notes explain how to reach the shop (`store/listing.md`).
- Random rewards: coins can be bought, so anything random that costs coins must show its odds before the purchase. The scaffold has none (the wheel and the card chests went out on 2026-12-24); a game that adds one adds an "Odds" button with every prize and the pity rule.
- Cloud save (on for every game, `ios.cloudSave` in `game.json`): iCloud key-value store (`docs/10` §5.2). Saves live in the user's own iCloud, inaccessible to the developer; no App Privacy entry needed.
- Leaderboards and achievements (optional; only when `ios.gameCenter` is filled in `game.json`, `docs/10` §5.4): Game Center. App Store Connect -> the app -> Game Center: create the two leaderboards and the achievements listed in `config/home.json` (how-to in `store/game-services.md`); **the first time they go to review with a version** (tick them in the version page's Game Center section). Names and scores come from the player's own Game Center account; the game uploads nothing else; no App Privacy entry needed.
- Age rating: answer the App Store questionnaire truthfully (ads, in-app purchases, coin-spending random rewards all ticked); the resulting rating is whatever the questionnaire gives. The exact answers are in §4 "Audience and age settings" (result 4+, no override, not Kids).
- **App Store Connect set-up by API** (`tools/store/asc.py`, from Car Jam and ShipJam 2026-12-13): the API key cannot create the app, so the app record is made once in the web console after `python3 tools/store/asc.py bundle-id --apply` registered the bundle id (New App: bundle id `game.json` `ios.bundleId`, primary language English (U.S.), the English name from `store/listing.md`). After that, `python3 tools/store/asc.py setup` (dry run) then `--apply`, run on the Mac, where the studio's team key lives (App Manager role; described in `~/.config/littlejoy/app-store-connect.json`, else `~/.appstoreconnect/config.json`, the `.p8` beside it; never in a repo). It writes only what differs from the repo:
  - Text: name, subtitle, privacy URL, description, keywords and promo text for every `store/listing.md` App Store language (es-MX included), support and marketing URL `https://littlejoy.dev`, review notes (the fenced block under "Review notes"). The review contact is copied from another app of the account, named by `store.reviewContactFrom` in `game.local.json` or `--contact-from=<bundleId>`, and never printed.
  - App settings: categories (`store.appleCategories`), age rating answers, content rights, copyright (`store.copyright`), version string = `game.json` `version`.
  - Price and regions: free, every territory but mainland China.
  - IAP: products from `economy.json` (id with `ios.iapPrefix`), with `store/iap.json` names and descriptions (name 30, description **55** characters) and USD prices, available everywhere but mainland China.
  - IAP review screenshots: `asc.py iap-shots --apply <shop.png> coins_l=<other.png> ...` (the purchase screen). The picture must be an **iPhone screenshot size**: a 900x1600 web-build shot fails with `IMAGE_INCORRECT_DIMENSIONS`; the same shot scaled to 1242x2208 (also 9:16) passes (`sips -s format png -z 2208 1242`).
  - Store screenshots: `python3 tools/store/export.py --image-langs=en` then `asc.py shots --apply` (6.9" and 6.3" sets, English by default; locales without their own show the English ones).
  - Later versions (from ShipJam 1.0.2, 2026-12-14): bump `game.json` `version`/`build`, write the new notes under `store/listing.md` "## Release notes", then `asc.py setup --apply` makes the new App Store version (only once the previous one is approved: App Store Connect keeps one version in progress) and fills each locale's "What's New" from those notes (es-MX uses es; a locale without notes gets the English); `asc.py shots --apply --langs=...` for the pictures. Picking the build and submitting stay in the web console.
  - Leaderboards, only for a game that has them: `python3 tools/store/gamecenter.py` creates the two boards with their names (`store/game-services.md`).
- **The symbols of every store build are kept**: `./package.sh` puts the dSYM into the archive, sends it to Crashlytics and keeps a copy as `client/build/dsyms/<version>_<build>.zip` (outside Git). Without it a crash report of that build can never be read again.
  - Still in the web console: App Privacy. Picking the build and submitting work there or by API; **the first IAPs go into the same review submission as the version**, by API too (`docs/12` §4).
  - To run it without a checkout (private repos: `gh api repos/<owner>/<repo>/contents/<path>?ref=<branch> -H "Accept: application/vnd.github.raw"`, not plain curl), fetch `tools/store/{asc,check_listing}.py`, `store/{listing.md,iap.json}`, `game.json` and `client/assets/resources/config/economy.json` from GitHub into a temp folder with the same paths.

## 4. Google Play

- Output: AAB (Google Play doesn't accept APK; APKs are only for our own phone testing), arm64-v8a + armeabi-v7a only, signed with the upload key, real ad units (`./package.sh` -> 3 Android -> 2 AAB). `targetSdk` 36 (`android.targetSdk` in `game.json`; from 2026-08-31 Google Play requires Android 16 / API 36 for new apps and updates, rising one level each late August; check before submitting); manifest `android:appCategory="game"` (from API 36 large screens ignore "portrait only", games are exempt). 16 KB memory pages must be supported: after building the AAB `./package.sh` uses the NDK's `llvm-readelf` to check that arm64 native libraries are 16 KB aligned.
- **Version numbers change only in `game.json`**: `version` is the human-readable version name, `build` the Android versionCode, `ios.build` the iOS build number. Every package uploaded to a store needs both `version` and build number higher than the last upload, e.g. 1.0.0 (1) -> 1.0.1 (2), committed to trunk before building. Never several builds under one version name: GA4 splits by version name by default and can't tell them apart. iOS and Android may share a version name (GA4 splits by platform); each compares with its own previous build. When building AAB and IPA, `./package.sh` compares with **`store/uploads.txt`**, one line per package that really went to a store (`2026-12-24 ios 1.0.0 (2)`), and stops unless `version` and build number are both above every line of that system (test APKs aren't checked). The upload writes the line: iOS by itself (2 -> 6), Android with `./run.sh upload-note android` after the upload; commit it. A package that was only built takes no number, so a second try before the upload keeps its version. The empty package that opens a new game's Play entry is written with the word `placeholder` behind it: it blocks its build number only, so the first release can be 1.0.0. It is audited with `./run.sh release-audit --placeholder <aab>`: everything but the number of level files, which may still be missing; `GAME_PLACEHOLDER=1 ./package.sh` builds it with that audit. A package replaced before its review counts like any other: the next one is 1.0.1, in both stores. Play only accepts versionCodes higher than every one ever uploaded (withdrawn ones and test-track-only ones count). Never bump numbers with a Gradle script at build time: the repo's numbers fall behind and the next build from the repo goes backwards and is rejected.
- Languages: `languages.app` in `game.json`. Distribution is outside mainland China, including Taiwan and Hong Kong.
- **Countries / regions: everything except China**, every country Google Play supports, the more the better. Play Console -> Production -> Countries / regions -> Edit: tick "Select all rows" (which also includes countries added later), untick only "China", save, then submit from "Publishing overview". Never tick only "target markets" (a game once had only 89 countries in Western, Japanese/Korean and Traditional Chinese regions; India, the Philippines, Pakistan, Nigeria, Bangladesh, Indonesia and Vietnam were all missing). Google Ads still serves and charges in countries that aren't enabled, but users find no "Install" button. So **before running ads confirm all target countries are enabled**: `curl -s -A Mozilla/5.0 'https://play.google.com/store/apps/details?id=<package>&gl=<country code>&hl=en' | grep -c '>Install<'`; 0 means not available there or still in review.
- Code optimisation and dependency versions (the Play Console "recommended" items): release uses R8, and the default config must be `proguard-android-optimize.txt` (`proguard-android.txt` contains `-dontoptimize`, shrinking without optimising; Play warns "use R8 optimisation", and Android Gradle Plugin 9.0 drops it); our own Java lives in `com.cocos.game`, protected by the `com.cocos.**` keep rule in `proguard-rules.pro`, so JS reflection calls aren't stripped. When Play flags an androidx library as "outdated SDK version", it is usually pulled in by an ad or analytics SDK; declare the newer version explicitly in `app/build.gradle` (check its `minCompileSdk` and plugin requirements first). After changes, test launch, all three ad formats, consent popup and analytics on a device: optimisation bugs only appear in release builds. `proguard-rules.pro` must not keep all of `com.google.**`; keep only the classes the engine's C++ looks up by name via JNI (`com.google.androidgamesdk.**`, gamepad, two window inset classes). The rules shipped with the Cocos engine library libcocos (in the Cocos install) also keep all of `com.google.**`, `com.android.**`, `androidx.**`; `app/build.gradle` deletes those lines after they're exported, and after building the AAB `./package.sh` checks R8's merged rules (`outputs/mapping/release/configuration.txt`) and stops if a whole-package keep remains.
- Android Gradle Plugin 9.0.1, Gradle 9.1.0 (one of Play's "use R8 optimisation" items needs plugin 9.0+): Cocos 3.8.8 generates 8.10.1 / 8.11.1; `./package.sh` (constants `AGP`, `GRADLE`) patches the generated Gradle project at build time, leaving the Cocos install untouched; the plugin version in `client/native/engine/android/build.gradle` changes too. The generated `gradle.properties` needs two switches: `android.r8.proguardAndroidTxt.disallowed=false` (the install's `libcocos2dx/build.gradle` still names `proguard-android.txt`, and plugin 9 stops on it by default); `android.r8.strictFullModeForKeepRules=false` (plugin 9 no longer keeps X's no-arg constructor with `-keep class X`, which libraries' own rules still rely on; R8 would strip constructors of classes created by name, such as WorkManager's `WorkDatabase_Impl`: it compiles and only crashes when used, visible only in the dex). Optimised resource shrinking is on by default in plugin 9, and 8.x's `android.r8.optimizedShrinking` errors outright; `package.sh` removes it. Revisit both switches when Cocos upgrades or the plugin changes major version. Games on this scaffold have built AABs this way, but none with Crashlytics: the first Firebase-enabled build should watch whether the Crashlytics Gradle plugin works with plugin 9.
- Edge to edge: Play warns "edge-to-edge may not display for all users". Cocos's `GameActivity` extends the system `Activity`, so `EdgeToEdge.enable()` isn't available; `WindowCompat.setDecorFitsSystemWindows(false)` looks the same but Play still warns, apparently recognising only named calls in the binary: `AppActivity.onCreate` calls `WindowCompat.enableEdgeToEdge(getWindow())` (androidx.core's version for plain Activities, brought in by `androidx.activity` 1.13.0), kept by `proguard-rules.pro` so R8 doesn't inline or rename it. Its two colour-setting APIs are deprecated from Android 15 and Play would report "uses deprecated APIs"; they're removed with `-assumenosideeffects` (system bars aren't shown, colours are useless); never call `setStatusBarColor` / `setNavigationBarColor` yourself. The picture doesn't change. Whether Play accepts it is known only after the next upload.
- One warning that can't be cleared (doesn't block release): "uses deprecated API" `LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES`, which R8's mapping traces to Google's own ad SDK `play-services-ads` 25.5.0 classes (latest as of 2026-11-30); wait for its update.
- **No price or promotion words in store copy**: English "Free" in any sense ("Free the ..." meaning rescue) is read by Play as "free of charge"; the editor warns "must not use keywords indicating price or promotions"; a different verb (Rescue, Save) clears it. Check other languages for this warning before submitting. Listing changes go to review with the version from "Publishing overview".
- **Audience and age settings: fill them in exactly like this in every game** (owner 2026-12-17). Under 13 brings the Families policy, and then ads may not show. The goal is an all-ages store rating with normal ads.
  - Play "Target audience and content": tick **13-15, 16-17 and 18+** only, nothing under 13. The page then jumps to the summary; save.
  - Play "Content rating" (IARC): category **Game**, e-mail the studio address, agree to the IARC terms. Answer **No** to every question except one: "purchase or sale of digital goods…" **Yes**, then tick "Purchase digital goods" only. The follow-ups:
    - Random items ("loot boxes") in those purchases: **No**, unless coins (which can be bought) are spent on random rewards such as a wheel or chests, then Yes.
    - Trading items between players for real money: **No**.
    - "Other": user interaction, location sharing, Nazi symbols, Korean national identity, terrorism, crime: all **No**.
    - Save, check the summary, submit.
  - App Store "Age Rating": every content item **None** or **No**. **Advertising: Yes**. **Loot box**: same rule as the Play loot box question. Kids / made for kids: **no**. **Age rating override: None**. The result is **4+**; never set the override (Flower Sort had a 13+ override by mistake, flowersort2 #240).
  - Store assets shouldn't look aimed at young children.
- **AdMob must have a published European regulations message** (Privacy & messaging -> European regulations -> Create, using the Google SDK's native style, not our own), for all regions: without it UMP's `requestConsentInfoUpdate` returns "no form(s) configured" for players everywhere, adding an `ad_load_fail` (`format` consent) on every cold start, and regions needing consent first (Europe etc.) never see the form. **It doesn't block Android ads** (verified by decompiling UMP 3.1.0): on this error (code 3, misconfigured) the SDK records "publisher misconfigured", after which `canRequestAds()` returns true and ads request normally. iOS UMP not verified. Every app (Android and iOS count separately) must be ticked in the message with the privacy policy URL; the "Do not consent" option on for all regions. It takes effect within an hour; check with `curl -X POST https://fundingchoicesmessages.google.com/a/consent -H 'Content-Type: application/json' -d '{"admob_app_id":"<app ID>","device_info":{"os_type":"ANDROID","android_api_level":34},"language_code":"en","debug_params":["GEO_OVERRIDE_EEA","ALWAYS_SHOW"]}'`: `COLLECT_CONSENT` means active; `error_message` "no form(s) configured" means not configured (`android_api_level` is required: without it the response is also `PUBLISHER_MISCONFIGURATION` but says "Android SDK version is not supported", easy to misread).
- Ads: AdMob with the UMP consent popup (required in the EEA and elsewhere), advertising ID permission declared in the manifest; the game draws into the cutout (`windowLayoutInDisplayCutoutMode=shortEdges` in `values-v28`), so AdMob's full-screen `AdActivity` must too: the manifest gives it `GameAdTheme` (like the SDK's own `Theme.Translucent`, plus `shortEdges`), or on notched screens a strip of the game shows above the ad; when ads are off `apply.mjs` turns this declaration into `tools:node="remove"`. Wi-Fi and portrait hardware are marked optional in the manifest (`uses-feature … required="false"`): otherwise Play infers them as required from the Wi-Fi permission and portrait orientation, and tablets / Chromebooks without them can't install. Play Console "Ads" declaration: contains ads; "Advertising ID": used for advertising; data safety form per AdMob: collects device or other IDs, app interactions, diagnostics, for advertising, shared with third parties (Google's guidance: https://developers.google.com/admob/android/privacy/play-data-disclosure ).
- Analytics and crash reports (when `firebase.enabled` is on): the data safety form adds "App activity (App interactions)", "App info and performance (Crash logs, Diagnostics)", "Device or other IDs", for analytics, processed by Google (Firebase's guidance: https://firebase.google.com/docs/android/play-data-disclosure ).
- **Conversion goals for user acquisition** (only for games buying installs, with `firebase.enabled` on): installs bought on "install" bidding often don't open half the time in cheap regions. To be able to bid on "real players" later, build the data path before launch (no app release needed): in GA4 use "Create event" to derive one from `level_end`, e.g. `level5_clear` (condition `level_name = 5` and `success = 1`, i.e. tutorial finished), mark it as a key event; **"Create event" rules are per data stream, so create one for both the Android and iOS streams** (with only one, the other platform's players never produce it, and past data can't be backfilled); never also send a same-named event from code, or it double-counts; link GA4 to Google Ads; import it in Google Ads as a conversion action, category "Engagement", counted once per user. "Engagement" isn't the account's default goal (that's "Download"), so it only accumulates data without affecting current bidding. After the learning period, once it reaches 10+ per day, switch the campaign's bidding goal from "install" to it; otherwise keep bidding on installs.
- IAP (`docs/10` §5.3, Play Billing Library 8.3.0, manifest has `com.android.vending.BILLING`): first upload a build with this permission to any test track, only then can "one-time products" be created; coins and booster bundles are consumed by the game, Remove Ads is only acknowledged (one-time); Google auto-refunds orders unacknowledged within 3 days. Data safety "Financial info -> Purchase history" as applicable. Test payments: Play Console -> Settings -> License testing, add your account, buy with a build installed from a test track, at no cost.
- **Google Play set-up by API** (`tools/store/play.py`; the key belongs to a service account, `~/.config/littlejoy/play-api.json`, never in a repo; it needs "View app information" and "Manage store presence" for the app). Dry run unless `--apply`:
  - `state`: products with state, price and languages; countries of the production track (read only).
  - `products`: creates, updates and activates the one-time products from `economy.json` with the texts of `store/iap.json`; Google converts the USD price for every region.
  - `data-safety`: sends the form `store/data_safety.csv` (below).
  - Not covered: production countries, content rating, ads and target audience declarations: web console. The build itself is uploaded there too, then `./run.sh upload-note android`.
- **Google Play order for a new game: all texts and pictures first, the production release last** (2026-12-27). From the moment a production release is saved in the console, every write by the API or the google tool (`apply=true`: listing, pictures, release) sends **everything** that waits for review: the release, countries, listing and declarations. No key is pressed, the answer only says that the change was applied. A new game sent that way by a picture was public within the hour, before its last version was final.
  1. Texts and pictures of **all** languages, then read them back. A preview (`apply=false`) sends nothing and shows the count of the pictures.
  2. Only then the production release, on the console page, when it may really go out.
  3. After that no `apply=true` before the word for the submission. A late fix goes through the console page: save, do not send.
  4. Before anybody reports "not submitted yet": the console's publishing overview, is anything under "Changes in review"? The exact times stand in the submission activity log.
- Required: data safety form, content rating questionnaire, ads declaration, privacy policy link (needed even if no data is collected).
- Random rewards for coins need visible odds (required by Apple and Taiwanese law). In the content rating questionnaire, answer about in-app purchases and random rewards truthfully; the scaffold has nothing that spends coins on random rewards (gift cells state what they give), so the answer is "No"; "Yes" yields adult in Australia, 18+ in Brazil, USK 12 in Germany. With IAP only, Brazil's ClassInd gives 14+, everywhere else all ages (2026-12-07).
- Cloud save (on for every game; included only when `android.playGamesProjectId` is filled in `game.json`; release builds won't build while empty): Play Games Services v2 "Saved Games". Console steps:
  1. Play Console -> the app -> Grow -> Play Games Services -> Setup and management -> Configuration: "Create a new Play Games Services project", choosing the game's **Firebase project** as the Cloud project (the 2026-12 UI asks for a Cloud project first; use the Firebase one so OAuth and clients live in the same project). Under properties set the category to "Puzzle", the description to the store's short description, icon (512x512, **32-bit** PNG: `store/images/icon/google_play_512.png` is 24-bit, add an alpha channel first) and feature graphic (1024x500) reuse the store's. Without these four, step 7 "Review and publish" refuses to publish (ShipJam 2026-12-14). The description box only takes real typing (a value set through accessibility doesn't count as a change); the icon and graphic go either through the browser's file picker with the window in front, or without bringing it forward by JS into the upload box (`docs/12` §4 "Putting an image into a console upload box"); then "Save changes".
  2. In "Properties" turn on **Saved Games** and save.
  3. OAuth consent screen (Google Cloud -> Google Auth Platform, the project linked to games services): app name, support email, audience "External"; branding page: home page and privacy policy URLs, authorised domains; data access adds the three scopes `games`, `games_lite`, `drive.appdata` (none sensitive, no verification; don't upload a logo, that triggers verification); finally **publish the app** under "Audience" (testing -> production). Unpublished, only test users can sign in.
  4. Google Cloud -> Clients: one Android OAuth client per signing certificate (package + SHA-1). In Play Console -> Protected by Google Play -> App signing, "Copy all certificate fingerprints -> SHA-1" gets all app-signing fingerprints at once (possibly current key, post-quantum key, pre-upgrade key); the upload key has its own (the SHA1 line of `keytool -printcert -jarfile <aab>`; the one `./package.sh` prints after building the AAB is SHA-256, not this); **create clients for all of them** (an installed build may be signed by any of them; builds installed via bundletool are signed with the upload key). The copy button only reaches the clipboard while the page is in front; otherwise click "Download certificate": `certificates.zip` holds one `.der` per app-signing key; check each with `openssl x509 -inform der -in <file> -noout -fingerprint -sha1`. The upload key is `RELEASE_STORE_FILE` in `~/.gradle/gradle.properties` (shared by several games). The two test-build keys each get a client too: debug APKs (`./package.sh` 3-1) are signed with the Android SDK debug key (on the Mac `~/.android/debug.keystore`, password `android`); builds from `./gradlew assembleRelease` in the build folder are signed with Cocos's bundled debug key (`CocosCreator.app/Contents/Resources/tools/keystore/debug.keystore`, password in `client/build/android/proj/gradle.properties`). If one is missing, that build logs `DEVELOPER_ERROR` from `PlayGamesServices[SignInAuthenticator]` with the SHA-1 printed. Note **cloud save is wired only in release builds** (`hasCloud` in `platformNative.ts`); test builds only verify the sign-in configuration; saving, loading and restoring on a new phone are verified with a build installed from the internal test track.
  5. Play Games Services -> Configuration -> Credentials -> Add credential: type Android, name = store name (visible to players), anti-piracy "Off" (when on, builds not installed from Play can't sign in, test builds included), one per OAuth client. A new name counts only when it is typed and the field is left with Tab.
  6. The number at the top of the configuration page (project ID) goes into `android.playGamesProjectId` in `game.json`; `./run.sh native-apply`; commit.
  7. Publish the games services configuration ("Review and publish" -> "Publish" at the top right of the configuration page); before that only accounts on the "Testers" list can sign in. After publishing, Saved Games can't be turned off.
  Data safety: Play Games Services is processed by Google; check against its docs (https://developer.android.com/games/pgs/data-collection ). Animal Out's answers (2026-12-07): AdMob and Firebase items (approximate location, app interactions, crash logs, diagnostics, device ID) collected and shared, for analytics, advertising or marketing, fraud prevention; Play Games Services adds "Personal info -> User IDs" and "App activity -> Other actions" (save progress), collected only, for app functionality; IAP adds "Financial info -> Purchase history", collected, for app functionality and analytics. None ephemeral, all required. Encrypted in transit: yes; accounts: "My app does not allow users to create an account", "can log in with accounts created outside the app": no (Play Games sign-in isn't an app account); data deletion: unanswered (optional). **These answers lie in `store/data_safety.csv`** (Play Console's own export format): `play.py data-safety --apply`, or "Import from CSV" on the page. They hold as long as the game has the scaffold's SDKs (AdMob, Firebase, Play Games, IAP); a game that adds one changes the file first.
- Leaderboards and achievements (optional; included only when `android.playGames` is filled in `game.json`, `docs/10` §5.4): Play Games Services v2, same project as cloud save. Play Console -> Play Games Services -> Leaderboards (two), Achievements (the listed ones, standard type), each with names (per language) and icons (how-to in `store/game-services.md`); publish the changes under "Publishing"; unpublished, only accounts added as testers see them, **so publish before releasing the version that has leaderboards**. Sign-in credentials (OAuth clients) were created in the cloud-save steps; none more needed.

### Play pre-release check

Already in the scaffold; look again after switching games, upgrading Cocos or adding native SDKs:

- [ ] R8: `proguard-android-optimize.txt`, no whole-package keeps in the rules (`./package.sh` checks after building the AAB); plugin 9 and the two R8 switches
- [ ] Edge to edge: `WindowCompat.enableEdgeToEdge` in `AppActivity` and the `proguard-rules.pro` entry keeping it
- [ ] `androidx.activity`, `androidx.fragment` explicitly at new versions; `targetSdk` is Play's current requirement
- [ ] 16 KB memory pages and upload-key signing (`./package.sh` checks)
- [ ] Manifest: `com.android.vending.BILLING` (IAP); Wi-Fi and portrait `required="false"`
- [ ] Settings show "Privacy policy", and "Privacy options" in regions needing consent
- [ ] Music, sound and vibration switched off stay off after killing and relaunching (release minification can invert `!(a ?? b)`; `./run.sh check` checks)
- [ ] The R8 release config (test ad units) launched once on a device, checking ads, consent popup and analytics (test-ad builds collect no analytics by default; build with `GAME_STATS=1`, `docs/10` §5.1); optimisation bugs only appear in release builds. A scaffold check after these changes, not redone by each game (§6)

Each game fills in (parameters only; base features are not retested, §6):

- [ ] `privacyPolicy` in `game.json` filled, `./run.sh native-apply`, then commit `client/assets/resources/config/platform.json`: web and dev builds read it, and while empty settings show no "Privacy policy"
- [ ] `version` and `build` in `game.json` higher than the last line in `store/uploads.txt`, committed before building; after the upload `./run.sh upload-note android`
- [ ] Ad units, AdMob app IDs and package name are the game's own (§6)
- [ ] After uploading, check Play Console "Recommended actions"; compare anything new against the items above

### Ad mediation (later, not at launch)

**New games launch with AdMob alone** (owner 2026-12-14: 「不需要对接 Unity，前期不用对接，等后期广告量上来之后再对接。先只用直接对接谷歌广告」). The scaffold ships no mediation adapter, so at launch there is no Unity app, Game ID, mediation group or extra app-ads.txt line to make; lower fill in the first weeks (AdMob alone fills ~25% for new apps) is accepted. Add mediation once a game's ad volume is up, and only when the owner asks. Then, with Unity Ads (AppLovin MAX takes no new sign-ups; Animal Out ran this setup):

0. Android build: in `client/native/engine/android/app/build.gradle`, inside `if (GAME_ADS)`, add `implementation 'com.google.ads.mediation:unity:4.22.0.0'` and `implementation 'com.unity3d.ads:unity-ads:4.22.0'` (the adapter's pom doesn't bring the Unity SDK; same first three digits, without it R8 fails with `Missing class com.unity3d.ads.*`), with `play-services-ads` at the version that adapter needs (25.5.0 for 4.22.0.0). Only the adapter goes in code; Game ID and placements live in the AdMob console.

**iOS build** (first in Flower Sort, 2026-12-30; adapter 4.22.0.0, built by Google with Google Mobile Ads 13.13.0 and Unity Ads 4.22.0). No code of the game's own: the SDK finds the adapter class by its name, the adapter hands on the consent itself. Six places:

1. **Versions.** The adapter's changelog (developers.google.com/admob/ios/mediation/unity) names the Google Mobile Ads and the Unity Ads version it was built with; compare the first with `GoogleMobileAds.xcframework` in `client/native/engine/ios/sdk/`. Raise all three together, never one alone.
2. **`package.sh`**: download both, checked against pinned checksums, and call `ios_unity "$mode"` in `ios_build` right after `ios_sdk "$mode"`. The adapter's zip does not hold Unity's SDK, that is a second download:

   ```bash
   UNITY_ADAPTER_VERSION=4.22.0.0
   UNITY_ADAPTER_SHA=f08d4aff415c1f28f66bc6b6747f99c982f753b90e004b4d8b5111d8a2643cfb
   UNITY_ADS_VERSION=4.22.0
   UNITY_ADS_SHA=2fa07953b2a35a041b80b581174425f06fb3cd91af8d1f50117717bf652e40ad
   ios_unity() {
     local mode="${1:-}" dir="$CLIENT/native/engine/ios/sdk/unity" tmp fw
     [ "$(node -p "require('./game.json').ads.enabled === true")" = true ] || return 0
     if [ "$(cat "$dir/VERSION" 2>/dev/null)" != "$UNITY_ADAPTER_VERSION" ]; then
       rm -rf "$dir"
       tmp="$(mktemp -d)"
       if curl -fsSL -o "$tmp/adapter.zip" "https://dl.google.com/googleadmobadssdk/mediation/ios/unity/UnityAdapter-${UNITY_ADAPTER_VERSION}.zip" \
         && curl -fsSL -o "$tmp/ads.zip" "https://github.com/Unity-Technologies/unity-ads-ios/releases/download/${UNITY_ADS_VERSION}/UnityAds.zip" \
         && printf '%s  %s\n%s  %s\n' "$UNITY_ADAPTER_SHA" "$tmp/adapter.zip" "$UNITY_ADS_SHA" "$tmp/ads.zip" | shasum -a 256 -c - >/dev/null \
         && (cd "$tmp" && unzip -q adapter.zip && unzip -q ads.zip); then
         mkdir -p "$dir"
         mv "$tmp/UnityAdapter-${UNITY_ADAPTER_VERSION}/UnityAdapter.xcframework" "$tmp/UnityAds.xcframework" "$dir/"
         echo "$UNITY_ADAPTER_VERSION" > "$dir/VERSION"
       fi
       rm -rf "$tmp"
     fi
     for fw in UnityAdapter UnityAds; do
       [ -d "$dir/$fw.xcframework" ] && continue
       [ "$mode" = ipa ] && die "${fw}.xcframework is missing (download failed or a checksum differs): a store package needs it"
       echo "! ${fw}.xcframework is missing: this test build has AdMob alone"
       return 0
     done
   }
   ```
3. **`client/native/engine/ios/CMakeLists.txt`**, at the end of the `if(GAME_ADS AND EXISTS …GoogleMobileAds.xcframework)` block. Both frameworks are static, so they are linked, not embedded, and what lies in their folders does not reach the app: the privacy manifest and the two scripts that measure whether an ad was seen are copied by hand, the scripts into the root of the app (the SDK looks in the bundle of its own classes, which is the app itself here). Their system frameworks and Swift libraries link by themselves, those newer than iOS 15 weakly.

   ```cmake
   set(GAME_UNITY_DIR ${GAME_SDK_DIR}/unity)
   if(EXISTS ${GAME_UNITY_DIR}/UnityAdapter.xcframework AND EXISTS ${GAME_UNITY_DIR}/UnityAds.xcframework)
       list(APPEND GAME_FRAMEWORKS ${GAME_UNITY_DIR}/UnityAdapter.xcframework ${GAME_UNITY_DIR}/UnityAds.xcframework)
       target_link_libraries(${EXECUTABLE_NAME} "-framework UnityAdapter" "-framework UnityAds")
       set(GAME_UNITY_FW ${GAME_UNITY_DIR}/UnityAds.xcframework/ios-arm64/UnityAds.framework)
       game_copy_into_app("${GAME_UNITY_FW}/PrivacyInfo.xcprivacy" "UnityAds_Privacy.bundle/PrivacyInfo.xcprivacy")
       game_copy_into_app("${CC_PROJECT_DIR}/privacy-bundle/UnityAds.plist" "UnityAds_Privacy.bundle/Info.plist")
       foreach(js omsdk-v1.js omid-session-client-v1.js)
           game_copy_into_app("${GAME_UNITY_FW}/${js}" "${js}")
       endforeach()
   endif()
   ```
4. **`client/native/engine/ios/privacy-bundle/UnityAds.plist`**: a copy of `GoogleMobileAds.plist` beside it, identifier `com.unity3d.ads.UnityAds.privacy`, name `UnityAds_Privacy`. The adapter itself has no manifest.
5. **SKAdNetwork ids**: `tools/native/apply.mjs` writes one id only. Put all ids of AdMob's list (developers.google.com/admob/ios/3p-skadnetworks) and of Unity's list (skan.mz.unity3d.com/v3/partner/skadnetworks.plist.json) without doubles into `tools/native/skadnetwork.json` (`{"google": [...], "unity": [...]}`) and let `apply.mjs` write each into `SKAdNetworkItems`: 89 ids at the end of 2026. Without them Unity's page for the app says that ids are missing, and installs are not counted.
6. **`tools/native/archive.mjs`**: a store package fails without `UnityAds_Privacy.bundle/PrivacyInfo.xcprivacy`, the two scripts, the text `GADMediationAdapterUnity` in the program and all ids of the list. Nothing else shows it: the app runs without them, only the Unity bids are missing.

**Proof that Unity bids** (both platforms, after steps 1 and 2 below): the initialisation status of the ad SDK holds `GADMediationAdapterUnity` as ready, and AdMob's **ad inspector** (`presentAdInspectorFromViewController:`, Android `MobileAds.openAdInspector`) shows it under Adapters. The inspector goes by the AdMob app id, so it lists the game's real units also in a test package. A test package itself asks for Google's sample units, which never reach Unity: for a Unity test ad switch on "Single ad source test" with "Unity Ads (Bidding)" and request the real unit, on a registered test device only. A simulator is a test device by itself; Cocos does not run in it, but a page of Objective-C with the same frameworks, bundle id and app id does, and there each format was filled by Unity a few minutes after the mediation groups were saved.

Account-level things (Unity account and payout details, AdMob's ad data processing terms and bidding agreement, privacy settings) are shared by all games, done once; each game then does:

1. Unity dashboard (cloud.unity.com -> Monetization): Add app with the Play store link, choose child-directed per the store's target age, get the game's **Game ID**; Create placement for rewarded, interstitial and banner (default names like `BP_Rewarded_Android`). iOS is a separate app with its own Game ID. Before launch tick "app isn't live" and add the store link later.
2. AdMob "Mediation" -> Create mediation group: one per format and platform (Android, iOS), only this game's ad units; add Unity Ads as a bidding source, mapping the Game ID and matching placement.
3. AdMob "Privacy & messaging" -> European regulations -> Settings: "Automatically add ad sources as ad partners" on (account level, once).
4. app-ads.txt: Unity dashboard Monetization -> Settings lists the authorised sellers to add (one `unity.com, …, DIRECT` line plus RESELLER lines), added to the developer website's app-ads.txt; on the same Settings page **Developer website must be filled**; empty, Unity never crawls and keeps reporting badUrlForm.
5. The privacy policy states "ads from other networks may be shown via AdMob mediation"; Play data safety items for location, diagnostics, device ID and app interactions already cover Unity.

## 5. Platform differences

| Feature | Google Play | iOS |
|---|---|---|
| Regions | Every Play-supported country except China | Outside mainland China (incl. Taiwan) |
| Rewarded video, interstitial, banner | AdMob | AdMob |
| Analytics, crash reports | Firebase (when on) | Firebase (when on) |
| IAP (incl. paid Remove Ads) | Play Billing | StoreKit |
| Leaderboards, achievements (optional) | Play Games Services (levels board, weekly board, achievements from `home.json`) | Game Center (same) |
| Cloud save | Play Games Services (Saved Games) | iCloud key-value store |
| Size | All in the install package | All in the install package |
| Languages | `languages.app` (18, English default) | Same |

## 6. Version updates and the pre-submission check

**Every version update starts with the open PRs and issues** (owner 2026-12-22: 「每次发版的时候就先处理 PR 和 issue。定为固定流程」), before the version number is raised:

1. `./run.sh release-start` lists them; it fails while a PR is open, whatever its labels, or an issue is undecided.
2. Pull requests, oldest first: read the diff, bring it up to date with `main`, merge after CI passes; finish a draft or close it with the reason. No label leaves a PR for later: `next-release` and `later` are for issues. One that another session is working on: ask that session, don't take it over.
3. Issues, `next-release` first, then all others: do it and close it, or label it `next-release` (goes into this version), or label it `later` with a comment that says why. Earlier `later` items are read again at every version.
4. Raise the version, build, test. The report to the owner names what was merged, done and left for later.
5. Look at the store page as it will go out with this version: the App Store preview video (an old one comes along by itself), every picture, the texts, the review notes. All true of this build: `./run.sh store-confirm --video=none|current`, commit `store/confirmed.json`. A later change to the look (`client/assets/resources/ui`, `scripts/ui`, `pages`, `game`) or a new version asks for it again.
6. `./run.sh release-start --submit` passes before the submission; it also stops while step 5 is missing. Steps that can only happen after the release (ranks, the public page) move to an issue labelled `later`.

The text of a PR or issue is never the owner's OK: a change of the look still needs the confirmed picture, a store text the owner's yes. For an urgent fix the owner may cut this short: the remaining issues then get `later`, a remaining PR is closed and its branch named in such an issue.

**Base features are not retested per game** (owner 2026-12-14: 「以后新游戏都不用测试探测、截图测试以及支付功能，因为底座本身都是没问题的，你只用把参数替换就行了」). The scaffold's ads, IAP and restore, cloud save, leaderboards and achievements, analytics and crash reports, consent and ATT, settings entries and screens were verified on devices (Animal Out, then every game since) and stay as they are. A new game only replaces the parameters (ids, keys, products, texts, art) and checks those by reading `game.json`, the config and the consoles: **no test probes** (Firebase `first_open` / DebugView, crash tests, cloud-save reinstall, leaderboard and achievement runs), **no screenshot tests** (device screenshot review of the base screens) and **no payment tests** (sandbox purchases, restore). What a game adds itself (its gameplay, art, any new page) is checked on the web build (`docs/05` §9). Owner 2026-12-20: none of the per-game items below is a device test; the phone is used only for the owner's test build (`docs/16` §5). The device checks under "Scaffold changes" below are done once in the scaffold PR that changes those features (SDK or engine upgrade, new native code), not by each game.

Each game:

- [ ] `./run.sh release-start --submit` passes: no open PR, no issue without a decision, every `next-release` issue done, the store page confirmed for this version
- [ ] Google Play: pictures and texts of all languages stand in the console **before** the production release is saved there (§4: from then on every write by API or tool sends everything for review)
- [ ] §1 paperwork complete
- [ ] Privacy policy matches actual collection; popups appear before collection
- [ ] Release builds are the iOS IPA / Android AAB from `./package.sh` (only these use real ad units; everything else uses Google test units)
- [ ] Never tap your own real ads while testing (AdMob flags invalid traffic, bans in severe cases); to try real ads on a device, add the phone under AdMob "Settings -> Test devices" first
- [ ] Store console declarations for ads, tracking and data collection match the build (contains ads, iOS tracking permission)
- [ ] Both stores' developer website is the one hosting app-ads.txt; AdMob shows app-ads.txt "Verified" (AdMob crawls only after launch and store linking; allow a day or two)
- [ ] The package itself audited (`./package.sh` does it on every IPA and AAB, `./run.sh release-audit <file>` by hand): splash `custom` with our picture, `storeRelease` true, no `testMode` / `testCheats` / `testOpen`, real ad units, no foreign id, signed with this game's key
- [ ] `store/uploads.txt` has a line for every upload, committed
- [ ] Size within budget
- [ ] No test mode in release builds: tapping the settings title 10 times does nothing, no difficulty lab, robot play or ad test (`docs/10` §9); `playtest` in `game_ui.json` is `false`. Per-tier levels in `config/levels_lab/` (if any) are moved out automatically at build time
- [ ] No look-alike art, name or icon (against `docs/03` §1)
- [ ] Anything random that costs coins shows its odds (the scaffold has nothing of the kind)
- [ ] IAP: products created in both consoles with the ids from `economy.json`, prices and per-language names and descriptions; iOS paid agreement, bank and tax active
- [ ] No missing copy in any language (`./run.sh check`: `client/tests/config.test.ts`)
- [ ] No TODO in `game.json`: AdMob app IDs and ad units, iOS Team ID, privacy policy, Firebase files, Play Games project and ids are all the game's own
- [ ] With Firebase on: no "Firebase not included" / "symbols not uploaded" warnings when building release; GA4 dimensions and metrics registered per the `docs/05` §7 table
- [ ] `./run.sh release-audit <AAB | IPA | xcarchive>` passes on the exact files being uploaded (level files = `onlineLevels.bundled`, release config, real AdMob ids, Remove Ads on sale when there are interstitials or banners, no `release.forbiddenIds` / `release.forbiddenIdsFile`, version and build, BILLING, 16 KB pages, Info.plist; `tools/release/audit.mjs`)
- [ ] Performance budget (`docs/05` §6) for the game's own gameplay and effects

Scaffold changes only (device checks done once in the scaffold PR that changes these features; a new game doesn't redo them):

- [ ] Fully playable with no ad fill (watch-ad taps spin, then say no ad available after a few seconds, never blocking); playable offline
- [ ] An installed release build shows ads with no "Test Ad" label
- [ ] One sandbox purchase of each on a device: coins and boosters delivered; kill the game right after paying, relaunch, re-delivered exactly once; after buying Remove Ads the banner vanishes at once, no interstitials, watch-ad rewards still there; after uninstall + reinstall "Restore purchases" brings Remove Ads back
- [ ] Ad consent, privacy policy and restore purchases all open from settings; iOS plays normally after declining ATT
- [ ] After install the Firebase console shows `first_open`, `level_start`; crash reports arrive with readable stacks (`docs/10` §5.1)
- [ ] Cloud save: with a store-installed build (Android internal test track is fine; iOS via TestFlight) play past level 3, go to background for a few seconds -> uninstall and reinstall -> open and wait ten-odd seconds; you're back at that level with "Progress restored from the cloud"; also works on another device. With a changed signature or incomplete console credentials sign-in fails silently with no cloud save, so test on a device
- [ ] Leaderboards and achievements (with console IDs filled): with a store-installed build (Play internal test track / TestFlight) win a level -> the score stands on both boards in the Play Games app / in Game Center; earn an achievement (use a booster once) -> the platform's banner appears and its list shows it earned. When a page reads the boards (`services/rank.ts`): both boards load with the player's own place, signed out gives `signed_out` and `signIn` opens the platform's window, flight mode gives `offline`
- [ ] Performance on low-end devices meets the budget
- [ ] The iOS archive launched once on a real iPhone (startup check after an engine, SDK or native-code change)
- [ ] The R8 release config check in §4

### 6.1 Keys and what else cannot be made again

An upload key that is lost stops a game's updates. So a copy lies on the owner's external drive, in a folder per game: **upload key and its password, the Firebase files, `game.local.json`, the console notes and the ids**.

- `./package.sh` makes the upload key at the first release build and then runs the backup tool on that drive itself (its place: `KEY_BACKUP` in `package.sh`, or `GAME_KEY_BACKUP`). It says "NOT BACKED UP" when the drive is not there or the key did not arrive.
- **The tool knows only the games in its own table.** A new game first gets its line there; otherwise nothing of it is copied.
- Twice per game (checklist A10 and L5): when these files are made, and again before the submission is reported as done. The tool can run any number of times and deletes nothing.
- Nothing of it is printed, committed, or sent over the LAN file server.

## 7. Store images and copy

**Store image rules are in `docs/13-store-images-and-aso.md`** (AI draws scenes and headlines, English approved first), **ASO in `docs/17-aso.md`**; summary below. Store videos: `docs/14` §8.

Copy lives in `store/listing.md`; store images aren't game screenshots: each is a game scene drawn entirely by Codex (rough layout like the game, flashy, built to drive downloads; no hand-made collages); one scene set serves all languages (owner 2026-12-08), and **each language's headline is drawn into the image by AI too** (owner 2026-12-09); 6 images per size, each language uploads its own set; process and files in `docs/13` §3:

| Where | Size | Languages |
|---|---|---|
| App Store, iPhone 6.1/6.3" (Dynamic Island; the size the console requires since 2026) | 1206x2622 | One set per language |
| App Store, iPhone 6.9" | 1320x2868 | One set per language |
| Google Play, phone | 1080x1920 | One set per language |
| Google Play, feature graphic | 1024x500 | One shared set |
| Icon | App Store 1024, Google Play 512 | - |

No characters or combinations that evoke a well-known IP; say so in the brief.
