# 13 Store images and ASO (how to make the store page)

Every game follows this. It comes from rules the owner set one by one for Animal Out, 2026-12-06 to 12-09; the templates in `store/` and scripts in `tools/store/` are from that work. Store videos (preview, promo): `docs/14` §8.

**No mainland China**: neither App Store nor Google Play selects mainland China; ignore mainland-only store prompts (licence number, ICP, AIGC filing, ...).

## 1. Who and when

| Task | Who | When |
|---|---|---|
| Scene briefs (`store/briefs/scenes/`), generate images, check them | AI | After gameplay and art are settled |
| Final scenes and English headline images | **Owner** | After the AI has checked every image |
| Keywords and copy (`store/listing.md`) | AI, from peer games (§4) | Same |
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
| `tools/store/check_listing.py` | Counts each `store/listing.md` field against store limits, checks repeated keywords and emoji |
| `store/achievements/`, `store/leaderboards/` | Achievement and leaderboard icons (`store/game-services.md`) |

**Before uploading** (owner 2026-12-20, Slide Out went live with every Google Play headline cut): `python3 tools/store/export.py`, then `python3 tools/store/sheet.py`, and look at the Google Play and App Store sheets picture by picture in every language. After the upload, open the public store page (English and one other language) and check the pictures there too.

**Upload**: each language gets its own set. Google Play es-419 and zh-HK use folders `es_419`, `zh_HK` (copies of es, zh_TW); App Store Spanish (Mexico) uses `es_MX`. Delete old images when replacing.

## 4. ASO: name and keywords follow peer games

**Owner 2026-12-07**: ASO keywords must follow how peer games set them, never guessed, for every game; the title must carry keywords.

### 4.1 Choosing words (per market)

1. **Find peers**: search the genre's words in that country's store and find same-genre games that rank.
   - App Store: iTunes Search API, games only;
   - Google Play: web search.
2. **Collect their words**: their local-language names and subtitles (`apps.apple.com/<country>/app/id…?l=<lang>`), and which genre words they rank for. Words they share are the genre's keywords.
3. **Pick from those**:
   - drop peer game names;
   - drop words already in our name / subtitle;
   - drop gameplay words our game doesn't have (App Review Guideline 2.3.7; Animal Out removed "bus": peers have a passenger-boarding mechanic, we don't).
4. **Confirm people search it**: check search suggestions for every word in the name and keywords; no suggestion, no use. Send only genre words, never game names.
   - Google Play: the `play.google.com` search suggestion endpoint;
   - App Store: `search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints`.
5. **Record it**: which peers and which words per market, at the top of `store/listing.md` under "How keywords were chosen".
6. **Two weeks after launch** check rankings again, compare, adjust.

If the owner names specific peers, use those (Animal Out was redone from Lamb Dash and Sheep Dash on 2026-12-08).

### 4.2 Writing each field

- **Name** = game name + a stretch of genre words locals really search, e.g. `Animal Out: Farm Jam Puzzle`.
  - App Store Name and Google Play name use the same string, one per language;
  - no coined translations or slogans (zero-suggestion coinages were rejected by the owner);
  - the bare game name often collides with other apps and is not distinctive.
- **Subtitle, short description**: top genre word + selling point + the local word for "offline" (suggestions in many languages carry it).
- **Full description**: Google Play has no keyword field; search relies on name, short and full description.
  - first sentence: "<Game name> is a <genre words from the name>";
  - before the closing call to action add "If you like ..., ..., ..." with 3-6 genre words;
  - the rest written normally, no stuffing.
- **App Store keywords**:
  - **100 characters** (not bytes; a CJK character counts as one), use them all;
  - no words already in Name or subtitle, no generic game / app, no plurals, comma separated without spaces;
  - Spanish: fill both Spain and Mexico; the US store indexes both, so no repeats between them;
  - Hindi and Bengali: each holds half English words (in India almost nobody searches in the local language; both are indexed, no repeats).
- **Google Play**: fill both es-ES and es-419. Pick all 5 tags, the ones closest to the gameplay.
- **Write each language the way local casual games do, not word for word.** Names of boosters and mechanics match the game (`i18n/strings.csv`).
- **No exact counts**: levels are "Hundreds of".
- **Never mention other games**, no claims the game can't back.
- **Local taboos**: Turkish, Indonesian, Bengali, Hindi and Arabic copy doesn't name pigs (the game still has them).

### 4.3 Before submitting

- `python3 tools/store/check_listing.py` counts characters; `./run.sh check` checks the App Store 100-character keywords again. Store limits change; re-check in the console before submitting.
- Both consoles' "developer website" is `https://littlejoy.dev`, with `app-ads.txt` at the site root (`store/app-ads.txt`).
- Where social or store copy needs a URL, use the website short links (`littlejoy.dev/tk`, `/ig`, `/yt`, `/fb`, see `docs/14` §4), not a single game's store link.

## 5. Promo video titles and copy

Social video titles and copy use the same keywords: main keyword + real store name + 3-5 hashtags, no stuffing, no competitors. See `docs/14` §4.
