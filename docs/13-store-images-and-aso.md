# 13 Store images and ASO (how to make the store page)

Every game follows this. It comes from rules the owner set one by one for Animal Out, 2026-12-06 to 12-09; the templates in `store/` and scripts in `tools/store/` are from that work. Store videos (preview, promo): `docs/14` §8.

**No mainland China**: neither App Store nor Google Play selects mainland China; ignore mainland-only store prompts (licence number, ICP, AIGC filing, ...).

## 1. Who and when

| Task | Who | When |
|---|---|---|
| Scene briefs (`store/briefs/scenes/`), generate images, check them | AI | After gameplay and art are settled |
| Final scenes and English headline images | **Owner** | After the AI has checked every image |
| Name, keywords and copy (`store/listing.md`) | AI, from peers and searches (`docs/17`) | Name before the logo, copy with the images |
| Upload to both consoles | AI prepares the files, **submitted with the next version** | Don't change the store page on its own first |

## 2. Store image rules

1. **Each image is a game scene drawn entirely by AI; no screenshots, no hand-made collages**: keep only the rough layout (the gameplay readable at a glance), make the picture flashy to drive downloads.
2. **No text on scene images**; one scene set serves all languages and both stores.
3. **Headlines are also drawn into the image by AI** (not overlaid by script; scripted text looked poor), one set per language.
   - English first, owner approves;
   - other languages use the English final as reference and change only the words, not the layout;
   - **the headline's top edge sits below 10% of the image height** (higher gets covered by the status bar / camera; Animal Out's first version was rejected for this);
   - headlines state no exact counts (levels, characters), so content additions need no new images.
4. **Luna, like all art** (owner 2026-12-14; Astra ultra was used before and is no longer allowed, the Codex account's quota is low): Codex `gpt-5.6-luna`, reasoning low. Luna copies the brief and never looks at its output, so each scene brief fixes the composition, camera, subject placement and colours; run each 2-3 times and pick the best yourself.
5. **Only our own reference image**: `store/refs/ref_game.jpg`, an in-game screenshot of our own (web build, `./run.sh cdp shot`). Never use other games' images as reference; peer images from the owner are only for ideas.
6. **Check every image**:
   - no text on scene images;
   - no broken characters (extra legs, two stuck together, broken faces);
   - only characters and props that exist in the game;
   - every headline letter correct (AI often misspells other languages; one wrong letter = delete and redo).
7. **Image 1 is the one that best shows the gameplay and grabs the eye**, not necessarily shot_1 (Animal Out: "tap a cow and it dashes out"). Order is `pos` in `store/captions.csv`.
8. No characters or combinations that evoke a well-known IP; say so in the brief.
9. Play feature graphic (1024x500) has no text; upload only for the default language.

## 3. Sizes and files

| Where | Size | Languages |
|---|---|---|
| App Store, iPhone 6.1/6.3" (Dynamic Island; the size the console requires) | 1206x2622 | One set per language |
| App Store, iPhone 6.9" | 1320x2868 | One set per language |
| Google Play, phone | 1080x1920 | One set per language |
| Google Play, feature graphic | 1024x500 | One shared set, no text |
| Icon | App Store 1024, Google Play 512 | - |

| File | Purpose |
|---|---|
| `store/briefs/scenes/README.md` | How to write scene briefs |
| `store/briefs/scenes/common.txt` | Text every image carries: style, rough layout, the only allowed characters and props, no text |
| `store/briefs/scenes/shot_<n>.txt`, `feature.txt` | One per image: what it shows |
| `store/gen.sh` | Codex (Luna low) draws full scenes, raw output to `art/raw/store/scenes/` (not committed), finals saved as JPEG to `store/scenes/`. Skips existing ones; to redraw delete `store/scenes/<name>.jpg` and rerun |
| `store/captions.csv` | Headline per image, one column per language; `pos` = position, `scene` = which scene. Quote values with commas |
| `store/caption.sh <lang> [n...]` | Codex draws the headline onto the final scene without redrawing it; finals in `store/captioned/<lang>/<n>.jpg`, skips existing |
| `tools/store/export.py` | Scales and crops, exports each store size per language to `store/images/<store>/<lang>/` (not committed), and splits `store/listing.md` into per-language text files in the same folder. Headline posters are 2.17:1 and Google Play's 9:16 shows only 82 % of them: the top (headline) is always kept and the bottom cut; a picture whose key content sits at the bottom gets a band in `store/keep.json` (`{"<pos>": [0, bottom]}`: shrinks a little, blurred side margins). Needs Pillow; on a Mac it re-runs under `/usr/bin/python3`, never `sips` (§ pitfall in `docs/12` §4). Then `python3 tools/store/sheet.py` |
| `tools/store/sheet.py` | Check sheets `store/images/<store>/_sheet.jpg` (one row per language, one column per position). Look at every picture of every language before any upload: headline complete with a margin, its subject in view, nothing important cut at the bottom |
| `tools/store/check_listing.py`, `tools/store/aso.py` | Field limits, repeated and price words, emoji; peers, search suggestions and ranks (`docs/17`) |
| `store/achievements/`, `store/leaderboards/` | Achievement and leaderboard icons, only for a game with platform boards (`store/game-services.md`) |

**Before uploading** (owner 2026-12-20, Slide Out went live with every Google Play headline cut): `python3 tools/store/export.py`, then `python3 tools/store/sheet.py`, and look at the Google Play and App Store sheets picture by picture in every language. After the upload, open the public store page (English and one other language) and check the pictures there too.

**Upload**: each language gets its own set. Google Play es-419 and zh-HK use folders `es_419`, `zh_HK` (copies of es, zh_TW); App Store Spanish (Mexico) uses `es_MX`. Delete old images when replacing.

## 4. ASO and store copy

**How words are chosen, the name, every field, ranks: `docs/17`.** It starts before the theme and name are fixed, not with the store images.

### Before submitting

- `python3 tools/store/check_listing.py` and `python3 tools/store/aso.py check` pass; `./run.sh check` checks the App Store 100-character keywords again. Store limits change; re-check in the console before submitting.
- Both consoles' "developer website" is `https://littlejoy.dev`, with `app-ads.txt` at the site root (`store/app-ads.txt`).
- Where social or store copy needs a URL, use the website short links (`littlejoy.dev/tk`, `/ig`, `/yt`, `/fb`, see `docs/14` §4), not a single game's store link.

## 5. Promo video titles and copy

Social video titles and copy use the same keywords: main keyword + real store name + 3-5 hashtags, no stuffing, no competitors. See `docs/14` §4.
