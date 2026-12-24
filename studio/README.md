# Studio splash (Littlejoy Games)

Every game made from the scaffold shows the same studio screen on cold start: dark background, pixel smiley + wordmark "littlejoy games" fade in -> hold (the smiley blinks once) -> the whole screen fades out to the game's loading page. The scaffold has it wired; a new game only keeps two files as they are (step 1 below) and looks at the finished package.

Two parts that look like one: **the fade-in is Cocos's engine splash** (Project Settings -> Splash Setting, default COCOS logo replaced; the engine can only fade a logo in), **hold, blink and fade-out are game code** (`splash.ts`) drawing the same screen at exactly the same position and size. On WeChat Cocos shows no splash, so the code fades in itself. **All games are identical: never change this folder or the files listed below per game.**

![Final](approved.png)

## Final design (owner picked option 1, 2026-12-03)

| Item | Value | Source (website repo littlejoy, https://littlejoy.dev) |
|---|---|---|
| Name | Littlejoy Games | `README.md`, `public/manifest.webmanifest`, header |
| Background | `#0b0817` | `--bg` in `app/site.css` |
| Logo | 11x10 pixel smiley, two frames (normal, blink) | `logo` in `lib/sprites.js` (same as `public/icon-512.png`) |
| Wordmark | `littlejoy` white `#f6f1ff` + `games` yellow `#ffd54b`, Silkscreen, letter spacing -0.04em, 0.3em between words | header `.wordmark` (`app/SiteHeader.jsx`, `app/site.css`) |
| Font | Silkscreen (OFL, `silkscreen.woff2`, `Silkscreen-OFL.txt`) | `public/fonts/silkscreen.woff2` |
| Size | On a 360x640 screen: smiley cell 9 (99x90), 22 gap below, wordmark size 25, group 12 above centre; then everything x0.85 (the engine splash scales the logo by screen height; on tall phones the wordmark would touch the edges otherwise) | final image `approved.png` (1080x1920) |
| Animation | Engine splash 1 s (logo fades in) -> in game hold 0.6 s (eyes close at 0.15 s for 0.24 s) -> whole screen fades out 0.4 s. WeChat: fade in 0.35 s -> hold 1.0 s (blink at 0.4 s) -> fade out 0.4 s | website smiley: 4 s loop, eyes closed 6% |

All parameters live in `studio.json`, the single source. In game everything scales with the visible area's height (like the engine splash), centred, undistorted; safe areas don't matter (everything is in the centre).

## Files

| File | What |
|---|---|
| `studio/studio.json` | Parameters (colours, two smiley frames, layout, timing) |
| `studio/make.py` | Generates the files marked "generated" below from `studio.json` (`python3 studio/make.py`, needs Chrome and Pillow). The wordmark is rendered by Chrome exactly as the final design, then split into blocks; the game and the splash image both draw these blocks |
| `studio/silkscreen.woff2`, `Silkscreen-OFL.txt` | Wordmark font and licence (only used when generating; not shipped) |
| `studio/approved.png` | Final design image, for comparison |
| `client/assets/scripts/studio/splash.ts` | Screen and animation (Cocos, depends only on `cc`; all Graphics, no images) |
| `client/assets/scripts/studio/spec.ts` | Generated: runtime parameters (incl. the wordmark's 50 blocks) |
| `client/settings/splash-logo.png` | Generated: engine splash image (smiley + wordmark, transparent padding on top so it lines up with the in-game drawing, 16-colour palette, ~3 KB) |
| `splash-setting` in `client/settings/v2/packages/builder.json` | Generated: engine splash background, image, display ratio, duration. Don't edit in the editor; the next generation overwrites it |
| `client/native/engine/ios/LaunchScreenBackground*.png`, background of `Base.lproj/LaunchScreen.storyboard` | Generated: iOS launch screen solid colour |
| `client/native/engine/android/res/values/studio_splash.xml` | Generated: colour `studio_splash_bg` |
| `BG` in `client/build-templates/wechatgame/first-screen.js` | Generated: WeChat first-screen background |

## Wiring

The scaffold has it all; a new game only does step 1. For a project not made from the scaffold, follow steps 1-7.

1. **Keep the scaffold's project id and its registration file; fill in no form** (owner 2026-12-24: never the Cocos logo, in no game). Cocos Creator takes our picture only when both are there, else it puts its own logo back **without an error** (one line in `client/temp/logs/project.log`):
   - `uuid` in `client/package.json` stays `f15a5047-0b1e-4c2b-9a6e-5f0c0c7a3e01`. A new game never makes its own; the id is not shown anywhere and is no store identity.
   - `client/settings/v2/packages/information.json` with `customSplash.complete: true`. A repo that is public at first may ignore this file: then it is copied **on the first day** from the scaffold into every checkout that builds (Mac checkout, every new worktree), before the first package.
   - Proof, before every upload: in the unpacked IPA / AAB `src/settings*.json` -> `splashScreen.logo.type` is `custom` and the picture is our `client/settings/splash-logo.png`. `./run.sh release-audit <file>` checks it, `./package.sh` runs that by itself on every store build; `client/tests/packageConfig.test.ts` keeps the id.
2. Copy the whole `studio/` folder and `client/assets/scripts/studio/` (`splash.ts`; `spec.ts` is regenerated in step 3).
3. Run `python3 studio/make.py` at the repo root (needs Chrome and Pillow); commit everything generated.
4. Add `hasEngineSplash()` to the platform layer (`platform/index.ts`): native and web true, WeChat false (Cocos shows no splash on WeChat). It is a standalone function because the platform instance doesn't exist yet at startup.
5. `Boot.ts`: after creating the loading page, call `showStudioSplash(canvas, hasEngineSplash(), reveal)`; `reveal` releases the loading page's progress bar; call `loading.hold()` at the start and `loading.release()` in `reveal`. The splash stays on top of the canvas, blocks taps, and destroys itself after fading out. Called only in `onLoad`, so once per cold start, not when returning from background.
   **The loading page must cooperate** (`ui/loading.ts`): after `hold()` the bar neither moves nor finishes; after `release()` it catches up with real progress. Otherwise the bar is already half or full when the splash fades out and the loading page flashes by.
6. Android theme (the one the game activity uses in `res/values*/styles.xml`, `GameGameTheme` in the scaffold):
   - `values`, `values-v28`: add `<item name="android:windowBackground">@color/studio_splash_bg</item>`
   - `values-v31/styles.xml`: the same theme also gets `android:windowSplashScreenBackground` = `@color/studio_splash_bg` and `android:windowSplashScreenAnimatedIcon` = `@android:color/transparent` (from Android 12 the system splash shows only the colour, no icon). Copy other v28 entries (notch mode) into v31 too, or they are lost on 12+.
7. The iOS storyboard needs the full-screen `LaunchScreenBackground.png` image (in the Cocos template); `make.py` only swaps the image and colour. The build script must keep these three images (Cocos overwrites them from the template; `package.sh` handles it). No other generator may draw iOS launch images, or it overwrites them again. Keep "Enable splash" ticked in build options.

## Engine pitfalls

- **The Cocos logo in a store package** (Tile Cove was live with it, Word Tiles nearly, 2026-12-24): own project id, or `information.json` missing on the machine that builds. On Android it stands there for 2 s; on iOS the duration may be 0, so nobody sees it on the phone while the package is wrong all the same. The web build and `builder.json` look right in both cases: only the unpacked package tells.
- The engine splash logo centre is at 7/12 of the screen height, height = screen height x 0.185 x `displayRatio`; the code continuing the drawing must use the same maths.
- The first scene starts loading only after the splash finishes.
- `Graphics` ignores `UIOpacity`; fades must put alpha into the colour.

Design changes go only into `studio.json`; run `make.py`, commit once in the scaffold and once in each game repo, keep them identical.
