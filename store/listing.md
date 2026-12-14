# Store listing (all platforms)

Rules: `docs/06` §7 and `docs/13` (ASO). Write only what the game really has, never mention other games; numbers follow the config (level count = `total` in `levels.json`, card count from `cards.json`).
Field limits follow each store's current rules; re-check in the console before submitting. The App Store keyword limit is 100 **characters** (a CJK character counts as one). `python3 tools/store/check_listing.py` checks every field (limits, spaces after commas, keywords repeating the name / subtitle, emoji). One section per app language (`languages.app` in `game.json`), written the way local casual games say it, not translated word for word. Console language names: Indonesian Google Play `id` / App Store Indonesian, Bengali `bn-BD` / Bengali, Vietnamese `vi` / Vietnamese, Thai `th` / Thai, Hindi `hi-IN` / Hindi, Arabic `ar` / Arabic.

`store/app-ads.txt`: replace `pub-0000000000000000` with your AdMob publisher ID and put it at the root of the developer website; both store consoles' "developer website" point to that same site.

Format notes for the checker / exporter: each App Store section heading ends with `` · `<lang>` ``; Google Play rows are `| <lang> | <title> | <short description> |`, full descriptions are `**<lang>**（N / 4000）` followed by a code block (keep the full-width brackets, the parser matches them).

---

## App Store (outside mainland China only)

### English (U.S.) · `en`

| Field | Content | Limit |
|---|---|---|
| Name | TODO | 30 |
| Subtitle | TODO | 30 |
| Keywords | TODO (comma separated, no spaces) | 100 |
| Promotional Text | TODO | 170 |

**Description** (limit 4000)

```
TODO: first paragraph = one-sentence hook; HOW TO PLAY 3-4 lines; FEATURES 4-5 lines (level count, collection, daily challenge...); state that the game has ads and in-app purchases (including Remove Ads)
```

(Other languages: one section each in the same format)

---

### In-app purchases (create each product once in each store; IDs equal `iap.products` in `config/economy.json`)

| ID | Type | Price (USD) | Name (per language) | Description (one sentence per language) | Review screenshot |
|---|---|---|---|---|---|
| TODO (one row per `iap.products` entry) | Coin packs, bundles: consumable; `remove_ads`: non-consumable | | | | Shop page |

### Review notes (App Review -> Notes)

In English, inside the block below (`tools/store/asc.py setup` and `export.py` take the fenced block): no account login needed; how to open the shop, which purchases exist, where "Restore purchases" is; where random rewards are and where the "Odds" button is, with screenshots; when ads appear; where the privacy policy and privacy options are; saves sync via iCloud.

```
TODO
```

---

## Google Play

| Language | App name (30) | Short description (80) |
|---|---|---|
| en | TODO | TODO |

**en**（0 / 4000）

```
Same as the App Store Description
```

---

## Release notes (Google Play release notes; App Store "What's New", which a first version doesn't show)

One block per app language; `tools/store/export.py` writes each into `release_notes.txt` (a language without its own uses the English). App Store es-MX uses es.

**en**

```
TODO
```

---

## WeChat mini game (only if the game ships there)

| Field | Content |
|---|---|
| Name | TODO (check for duplicates in the console first) |
| Intro | TODO (120 characters max) |
| Category | Casual games |
