# 03 Art guidelines

Roles: **the AI (Claude) writes art briefs, writes code-drawn parts, slices and imports images; Codex draws all bitmap illustration; the owner sets the style and accepts.** UI colours, fonts, widgets and layouts are in `docs/09`; this doc covers only where images come from and how they get into the build.

## 1. Principle: genre look, original design

Peer games are referenced only for the **genre mood** (bright, rounded, saturated cartoon casual style, big text, chunky buttons). Everything else is original. **Never**:

- draw characters, icons, scenes, title lettering or UI layout from any existing game's screenshots;
- use character or place names from existing games, cartoons or films;
- feed other games' screenshots to Codex as image-to-image input (style references are only our own images).

This is not only a rule: Google Play and the App Store remove apps, even ban accounts, for look-alike art, and copyright / trademark registration fails.

## 2. What a new game decides first (fill in this section at kickoff)

| Aspect | This game's setting |
|---|---|
| Theme and world | TODO (e.g. undersea, forest, sweet shop, space...) |
| Hero / mascot | TODO (cute rules such as chubby proportions, big eyes with highlights, no teeth or spikes may be kept) |
| Scene tone | TODO: background quieter than foreground, scenery on the sides and bottom, middle left for gameplay; muted colours that don't clash with gameplay elements |
| UI style | One of three (owner 2026-12-18), `art/style/ui/README.md`: `blue` (default, drawn by the code base), `travel` (soft matte clay, from Travel Goods Sort) or `cove` (painted sea, navy and gold, from Tile Cove). The pages and layouts stay the scaffold's; `travel` and `cove` are style prompts and reference pictures: design pictures first, then widget faces cut from them (§5.0) |
| UI theme colour (`blue`) | Default is cream boards over an AI-drawn simple place (`docs/09` §2, §6-7): a new theme swaps the background images (`resources/ui/bg/home.jpg` for home and the side pages, 9:16, calm middle), hero and Play key (`ui/home/`) and icon art (home shortcuts, shop, gifts; one icon per image, drawn at 1024 square then scaled, §5); flat parts in the level shell and popups change the colour table in `tools/art/flat_skin.py` and `INK`, `PART_INK` in `ui/kit.ts`, then regenerate the part images |
| Style anchor | `art/style/anchor.png`: the home picture of the three concept images the owner confirmed (`docs/16` §2); every later image carries it as reference |

The scaffold UI is **flat solid colour** (rejected: glossy jelly, full-width dark bottom bar, big-radius pill buttons, full-page white cards with blue text, light translucent glass, thick candy outlines); new games keep it and don't redesign, **unless the owner has approved a concept image for the game's screens: then the concept wins and its parts are Codex pictures (§5.0)**.

## 3. Asset specs

| Kind | Size (px) | Format | Location |
|---|---|---|---|
| Design resolution | 750 x 1334 | - | Portrait; images are 3x (display size = pixels / 3) |
| Gameplay pieces | 360 x 360 (shown ~120) | PNG transparent, 256 colours | `resources/ui/piece/<id>.png` (sample: `p01`-`p16`, listed in `pieces` in `game_ui.json`), same facing, 8 px transparent margin |
| Icons (entries, boosters, coins, chests...) | 288-384 square | PNG transparent, 256 colours | `resources/ui/icon/`; a booster icon set may be drawn in one Codex image (same size, weight, lighting) and sliced, but see §5 "one icon per image" for UI icon sets |
| Home / chapter backgrounds | 1024 x 1536 | JPG quality 85 | `resources/ui/bg/home.jpg`, `chapter_<id>.jpg` |
| Hero of home | 1100 x 1000, its foot on the lower edge | PNG transparent, 256 colours | `resources/ui/home/hero.png` |
| Play key | 1800 x 444 (600 x 148 shown), an object of the game's world without words: the code writes "Level N" | PNG transparent, 256 colours | `resources/ui/home/play.png` (the scaffold's plain one comes from `flat_skin.py`) |
| Home shortcuts, chapter bar's sign | 240-384 square (shown 122), matte toy without a plate | PNG transparent, 256 colours | `resources/ui/clay/ic_*.png`; `ic_levels.png` stands in the chapter bar |
| Loading page, tall and wide (§4.12) | ~9:19.5 and ~3:4, about 100 KB each | JPG | `client/assets/boot/` (ships in the install package; keep small) |
| App icon | 1024 x 1024 | PNG | `art/approved/logo/logo_1024.png` -> `./run.sh native-icons` makes all platform sizes and the store icons. Optional Android adaptive layers `icon_fg_1024.png` / `icon_bg_1024.png` in the same folder (108 dp = 1024 px, keep the subject inside the centre 66 dp circle); `tools/native/icon_layers.py` builds all three from a mascot cut-out `icon_mascot.png`. Without the layers the whole icon fills the launcher's shape: keep the main figure inside the circle, the corners are cut off. The iOS launch screen colour comes from `studio/make.py` |
| Flat UI parts | Code-drawn | PNG | `resources/ui/skin/f_*`, `j_btn_*`, `python3 tools/art/flat_skin.py` |
| Effect bits (glow, rings, stars, confetti) | Code-drawn (SVG) | PNG | `resources/ui/kit/`, `node client/tools/art/kit.mjs` |
| Store images | `docs/13` §3 | JPG / PNG | `store/images/` (`./store/gen.sh` + `tools/store/export.py`) |

- One texture at most 2048 x 2048; shipped PNGs are all quantised to a 256-colour palette with fixed transparent edges (`./run.sh art-compress`, checked by `./run.sh check`; flat parts in `ui/skin` have many gradients, stay full colour and only get edge fixes, §6).
- Draw in code whatever UI can be drawn in code (package size): panels, buttons, bars, cells, glows are code-drawn; bitmaps only for characters, pieces, icons, backgrounds and a little key art.
- No text drawn into images (languages change); exceptions: store images, short baked words (§5).
- File names lower-case with underscores.

## 4. Characters and pieces

- **Tiles on screen together must be told apart at a glance**: dedupe by main-colour difference (Lab delta) and silhouette, not colour names. Acceptance: scaled to 64 px and greyscale, any two that can share a level are still distinguishable.
- Names original, two or three syllables / characters, cute and colloquial; one set per language, no clash with existing games or characters, avoid local swear words (`docs/10` §8).
- The list of pieces is written down first; drawing starts after the owner reviews it.

## 5. Codex image flow

```
art/
  briefs/     # AI-written briefs, one per asset (or batch)
  style/      # style anchor: owner-accepted samples, attached as reference to every later image
  raw/        # raw Codex output (not committed)
  approved/   # owner-approved sources (app icon etc.)
```

1. **Style anchor** (once): the AI writes one style brief per §2, Luna draws three full-screen concepts (home, level screen, result page; two or three runs each, pick the best), the owner confirms them once (`docs/16` §2); the home picture is saved as `art/style/anchor.png`. All later art is drawn from the three concepts without another sign-off.
2. **Batches**: AI writes the brief -> Codex draws into `art/raw/` -> AI checks the specs (size, transparency, facing, readability, no text) -> failures are redrawn with the reason attached.
3. **Acceptance**: one overview sheet per batch for the owner, edges checked at 200%.
4. **Import**: slice, scale to spec (Lanczos, linear space, premultiply transparent images first) -> into `client/assets/resources/` -> `./run.sh art-compress` -> `./run.sh meta`.

Invocation:

```bash
cd art/raw/<batch>
codex exec --skip-git-repo-check --sandbox workspace-write -m gpt-5.6-luna -c 'model_reasoning_effort="low"' --image=../../style/anchor.png -- "<English image description>. Use your image generation tool. Reply with only the saved file path."
```

- **All images use Luna at the lowest tier** (`gpt-5.6-luna`, reasoning low, owner 2026-12-06; **store images too** since 2026-12-14: never Astra or any other model, the Codex account's quota is low; see `store/gen.sh` and `docs/13` §2). Why: the same prompt through Luna and Astra uses the same drawing tool; the model only rewrites the prompt; Luna takes ~1.5 minutes per image at about half the usage. Luna copies the prompt nearly verbatim, adds no design of its own and never looks at the result, so **layout, framing, whitespace and colours must be fixed in the prompt**; run the same prompt two or three times and pick the best; we check the output.
- The Codex CLI cannot run on the Linux dev machine (sandbox error `bwrap: Failed to make / slave`), so it can't read project files or copy images; the drawing tool still works. Attach references with `--image` and write complete briefs; don't expect it to read project docs.
- Images are saved in `~/.codex/generated_images/<session id>/*.png`, path on the last output line; copy them to `art/raw/` yourself. Run several processes for several images in parallel.
- **One icon per image**, drawn at 1024 square then scaled to its use size (a row of icons in one image makes each small and blurry, often at different sizes); an icon set (home shortcuts, shop) shares one style description and one reference image, and is compared side by side before shipping.
- Common short words understood at a glance (HOT, BEST, GREAT!) may be drawn into the image, bypassing `tr()`; no other text goes into images (Luna often gets digits and long words wrong).
- Descriptions are in English and say "no text, no watermark, do not reference any existing game".
- Transparent background: write "transparent background"; the drawing tool outputs PNG with alpha and soft edges, but the subject's alpha is only 250-254, so set >= 248 to 255 before use. If transparency fails, fall back to a solid background (magenta `#FF00FF`, cut with `tools/art/key_cut.py`, or white) and restore soft edges from the colour mix ratio; **never hard-threshold keying** (jaggies and white fringes). For several elements in one image, state "elements do not touch, no ground shadows", then slice by connected regions.

Brief template:

```markdown
# piece_p01 <name>
- Use: gameplay piece, 360x360 transparent, facing left
- Main colour: <colour>; silhouette class: <round / long / star ...> (distinct from the other pieces of a level)
- Shape: <one or two sentences>
- Style reference: art/style/anchor.png (texture and proportions only)
- Forbidden: text, watermark, background, ground shadows, realistic textures, any existing game's characters
```

## 4.9 Banned look: glossy "jelly" highlights (owner 2026-12-14, all games)

Never use the **glossy jelly / "Web 2.0" glass-highlight look**: a button, key or bar whose face is a top-to-bottom gradient with a **semi-transparent white band (gloss highlight) over its upper third**, and pieces with **white specular shine spots** that make them look like shiny plastic (Yarn Sort's rejected first pass: code-drawn "candy" buttons, yarn balls and stitches with white shine). Neither in code (`flat_skin.py` or any other drawing) nor in Codex pictures: briefs say "matte, NO gloss, NO white highlight band, NO shine spots". Buttons and keys follow the game's approved concept (§5.0) or the scaffold's flat parts.

## 4.10 The home picture: strong hero, quiet place (owner 2026-12-22)

The owner compared two homes side by side and sent Car Jam's car park and Ship Jam's first harbour back: the icons and the hero drowned in what was drawn behind them. Hero and place are **two pictures**; each brief says:

- **Hero** (transparent, its own picture): one figure or vehicle, strong saturated colours, big simple shape, matte, whole, nothing beside it. Shown 540-640 of 750 wide.
- **Place** (background, 9:16 or longer, no hero, no text): "small and simple, clear sunny day, soft but clean solid colours, everything SHARP with crisp edges; one or two small simple objects near the middle; no crowd, no flags, no windows in rows, no small props; NO mist, NO haze, NO blur, NO fade to white, NO depth of field; matte, NO gloss".
- **Three shortcuts a side**: the hero's upper corners stay narrow (no raised hands or wide ears there); on a short phone the third icon stands beside them.
- **Never calm a picture by blurring, fogging or fading it**, neither the whole nor one object in it, neither in the brief nor by script (owner 2026-12-22 on Car Jam: 「模糊效果做得太差劲了，还不如不做呢」). Too busy means: draw it again, smaller, with fewer objects, in softer colours. (A popup dimming the page behind it is something else and stays.)
- **Zones, as fractions of the 9:16 picture**: x 0-0.22 and 0.78-1, over y 0.2-0.65 (behind the shortcut columns): only sky, water or plain ground. Objects of the place: x 0.25-0.75, y 0.2-0.45. Below y 0.45 plain ground or water: hero, chapter bar and Play stand there. Below the 9:16 part the ground just goes on (long phones).
- **Measure it**: `npx tsx tools/ui/home_picture.ts <picture>` (in `client/`; `./run.sh check` runs it on the shipped `bg/home`) does two things. Blurred or fogged pictures in `ui/bg` **stop the check** (share of smeared edges: sharp pictures have 1-4 %, the same ones blurred by 4 px have 68 % and more; one blurred object in a sharp picture passes, look for it). And it counts hard edges behind the hero and warns above 12 %. The approved pictures have 3 and 8 %, the two sent back 19 and 21 % (`docs/ux/img/home_bg_ok_*.jpg`, `home_bg_bad_*.jpg`). It is a warning from four pictures: the eye decides. The strips behind the columns are not measured, because there the numbers of approved and rejected pictures overlap; look at them.

## 4.11 Pointing hands and paws: palm down (owner 2026-12-23, all games)

The hand that shows where to tap (tutorial finger, hint paw, glove, a hand on a store picture) lies as the player's own hand does when tapping a phone: **the palm faces the screen, the player sees the back of the hand** (owner: 「小手都应该是手心朝下」). Several games had it reversed.

- **Right**: a smooth back (knuckles, a finger nail, the three seams of a glove); the other fingers are folded away underneath and only their knuckles show at the upper edge; on a right hand the thumb is on the left.
- **Reversed, redraw it**: curled fingers lying in front of the palm, a visible palm, paw pads.
- **Brief**: "seen from the BACK of the hand, palm facing away from the viewer; the other fingers fold away behind and are hidden; NO curled fingers in front, NO palm, NO paw pads; matte, NO gloss, NO white highlight". Luna often draws the palm side although the brief says "from the back": run it three times and look at each at large size before cutting.
- **Place**: only the fingertip touches the piece, from the side where nothing is to be read (often from the right, level); no sign, number or face the lesson is about lies under it. While the result shows (a tag falls, a cover opens) the hand is gone for about a second.
- The scaffold's glove (`resources/ui/skin/j_finger.png`) lies the right way round. A new game or reskin draws its own hand in its own material and checks it against this list.

## 4.12 The loading page: one painting (owner 2026-12-24)

Owner on a loading page put together from the home background and the word mark: 「启动页面图片是有问题的，现在咱们是拼凑的一张图」. Without the hero that is an empty meadow in three flat bands.

- **One picture painted as a whole for this page**: the hero in action in the game's world, big, with the game's pieces, and the title painted into the same scene (same light, same depth).
- Title and hero stand in the middle part that every screen shows; calm ground only at the lower edge, where the bar and the tip lie.
- Two files, the wide one drawn with the tall one as reference: `client/assets/boot/bg.jpg` (about 9:19.5) and `bg_wide.jpg` (about 3:4), JPEG, about 100 KB each: they are in the first bundle. Then measure `from` and `to` of each and write them into `boot/picture.json` (`docs/09` §9).
- Look at it on a notch phone, 375 x 667 and a tablet before it is wired in. The scaffold's two are neutral placeholders.

## 5.0 Building a screen to an approved concept image (Yarn Sort, owner 2026-12-14)

When the owner has approved a concept image for a screen (`docs/ux/img/concept-*.jpg`), **that image is the spec**. Yarn Sort's first level-screen pass was rejected (「和设计图差距很大……按钮的风格非常丑……都是发光的毛线……需要做图的时候就用 Codex 来生图」) because it reinterpreted the concept instead of copying it. Rules:

1. **Every visible picture comes from Codex with the concept attached** (`--image=<concept>`): pieces, buttons, keys, bars, plaques, frames, header bands. The brief says "copy EXACTLY the <part> in the reference" and names where it is in the reference. **No code-drawn widget faces** (`flat_skin.py` flat or "candy" faces) on a game that has its own concept; code draws only lines, dashes, glows and effects.
2. **Copy the material**: if the concept is matte wool, the brief says "matte, NO shiny highlights, NO white shine spots, NO gloss". Add nothing the concept doesn't show (gloss, colour tints per chapter, extra textures, labels).
3. **Copy the arrangement too**, not just the pictures: what sits left of what (Yarn Sort: the needle's knob first, then the ball), compartments, where the tag sits, header band, how big keys and pieces are relative to the screen width.
4. **Sets in one sheet**: a set of same-kind pieces (16 stitches, 16 balls, a key set) is one Codex image, a strict N x N grid on pure white, then cut with `tools/art/sheet_cut.py` (white touching the cell edge becomes transparent with a soft edge; `--bottom` stands pieces on the bottom). One run per set keeps shape and lighting identical; empty buttons and bars ("no text on it") are cut and three- or nine-sliced; other colours of one button are hue-turned from it.
5. **Before showing the owner**: screenshot the web build at the concept's aspect, put it side by side with the concept at the same height, list every difference (shape, size, position, material, missing parts) and fix them; report what still differs and why (e.g. a functional badge the concept lacks).

## 5.1 3D models (when the game uses 3D)

Animal Out's approach (full process in Animal Out's `docs/03` §5.1, scripts in its `tools/models/`); the scaffold ships no scripts, copy them when needed:

- **Claude runs Blender scripts on the Mac to make models** (headless: `Blender -b --factory-startup --python-exit-code 1 -P tools/models/<script>.py -- <args>`), producing models and previews, and checks the previews before committing. Run in your own worktree; commit and push the output on the Mac, pull on Linux and add `.meta`.
- **No Tripo for what a script can draw**: simple shapes (fences, signs, posts, accessories, scenery bits) are scripted; only organic, detailed forms like animals use Tripo (exports are limited in total and shared between tasks; tell other tasks first). Orientation, size, part splitting, decimation, colours and attach points of Tripo models are still scripted; export only once the generation is satisfying, fix redo work in the script, don't re-export.
- **Tripo animals often have head and body fused**; a cut neck shows gaps and colour patches when the head turns; redraw such animals entirely in Blender (after the Tripo one's look) instead of fixing seams forever.
- **Matte clay, no strong highlights**; models follow the design sheet's proportions (locks and props not too big or shiny). Burning and exploding mechanics need sound and VFX.
- **Every character must be told apart at a glance**: animals on one screen differ in silhouette and colour; if one keeps looking like another, swap the species instead of fighting the model.
- **Budget** (measured for a steady 60 fps on mid-range Android): one character <= 6k triangles and one 512 texture; props 2.5-4.5k; a whole level scene <= 70k. Skins swap only textures on a shared mesh; the install package carries only the base models + one texture per skin.

## 5.2 Gameplay guide card images

- In-game hint images (on mechanic guide cards) are **always drawn by Codex (Luna)**, never model renders or screenshots; they need not match the models exactly.
- Rule cards are four-frame animations: Codex draws a 2x2 grid, all four cells with the same ground and camera, only the action differs, one step per cell: waiting -> moving -> the key moment -> result; the last frame loops to the first (the drawing tool can't output a real GIF, so the grid is sliced into frames). Align the four frames by the ground when slicing (each cell is drawn slightly offset; unaligned frames jitter); with a magenta background restore soft edges only in the ring touching the background.
- A newly introduced character gets one still: standing, looking at the player. No text on the image.

## 6. Sharpness

- Sources are at least 2x the largest display size (UI art 3x); downscale with Lanczos in linear space.
- Transparent edges have soft transitions, never hard thresholds.
- **Transparent edges are fixed by `./run.sh art-compress`**: fully transparent pixels take the colour of nearby visible ones (the adjacent ring is an alpha-weighted average, further out copied, filling everything, so mipmap blending at small sizes picks up the right colour), and the image gets a marker (PNG tEXt `Comment` = `scaffold:bleed-1`; any "<name>:bleed-1" is accepted, so renamed games still match). Palette images reserve 16 palette slots with alpha 0 for these edge colours (visible pixels of palette images are untouched; only when colours overflow are the closest pairs merged); code-drawn flat parts in `ui/skin` stay full colour and only get edge fixes. New folders holding bitmaps must be added to `PALETTE` (or `KEEP_RGBA`) in `client/tools/art/compress.mjs`.
- `.meta` files come from `./run.sh meta`: linear filtering + mipmaps (no jaggies when shown smaller). Marked images turn off Cocos's "fix alpha transparency artifacts" (`fixAlphaTransparencyArtifacts`): it re-saves the image as full-colour RGBA, wasting the 256-colour compression (`docs/12` §3); unmarked images (e.g. new ones before `art-compress`) still let Cocos fix them, and `./run.sh check` catches them.
- Every batch: overview sheet and zoomed check first, then show the owner.

## 7. Animation conventions

Implemented centrally in `client/assets/scripts/ui/fx.ts`; new screens reuse it, no one-off versions (list in `docs/09` §4).

| Situation | Animation |
|---|---|
| Page enter | Parts pop in one after another, total <= 0.8 s |
| Idle | Home showcase always moving; primary button breathes; entries with a red dot wiggle now and then |
| Tap | Press scales to 0.95-0.96 and darkens, springs back on release; untappable things shake + error sound |
| In level | Tap bounce, arced flight, hit glow and sparks; full-screen combo (`docs/09` §8) |
| Rewards | Coins fly to the balance, numbers roll; chests shake and pop open; new cards flip, rare and above add gold light and confetti |
| Fail | Whole screen shakes; popup scales in with a bounce |
