# Leaderboards and achievements: what to create in both store consoles (optional)

Only for a game that wants platform boards; a game without them leaves the ids in `game.json` empty and skips this file (checklist G2, optional).

Rules: `docs/01` §4.14; enabling: `docs/10` §5.4; code layers: `docs/04` §6.1. This is the how-to, from Animal Out actually creating everything in both consoles on 2026-12-08. Each game records its own IDs and status at the end of this file.

## What to create

| In-game ID | What | iOS | Android |
|---|---|---|---|
| `level` | Leaderboard: levels passed, integer, higher ranks first | `<iapPrefix>rank.level`, classic leaderboard, Best Score, High to Low | Numeric, 0 decimals, high score first, tamper protection on, no limits |
| `week` | Leaderboard: cleared this week | `<iapPrefix>rank.week`, **recurring leaderboard** (see "App Store Connect" below) | Same as above; the game reads its "this week" view, no separate weekly board |
| `achievements` list in `config/home.json` | Achievements (9 in the scaffold) | `<iapPrefix>ach.<id>`, not hidden, not repeatable | **Standard achievements, not incremental**; initial state "Revealed" |

- Names in 18 languages: achievements in `store/achievement-names.csv`; descriptions and points in `store/achievements.csv` (update when thresholds change; `client/tests/rank.test.ts` checks the IDs); leaderboard names in `store/leaderboards.csv`.
- Icons: `store/achievements/<id>.png`, `store/leaderboards/<id>.png`, 512x512, made by `tools/store/achievements.py` (the scaffold has none: each game draws its own).
- **The weekly board has different names on each side**: an iOS recurring leaderboard holds only this week per period, so "This week ..."; Play Games UI can switch the same board to "All time" (best week ever), so "Weekly ...".
- **Apple leaderboard names are at most 30 characters**; for long languages (Italian often overflows) use a shorter name in the console.
- Points: both platforms cap at 1000; leave room for later.
- IDs go into `ios.gameCenter` and `android.playGames` in `game.json` -> `./run.sh native-apply`.

## Things you cannot change after launch

- **Once Play Games Services is published**: achievements cannot be deleted, their type and initial state cannot change, leaderboard order and limits cannot change. After adding achievements or renaming, click "Review and publish" again. Publishing needs the owner's okay.
- **Apple leaderboards and achievements go to review with a version**: tick Game Center on the version page and add them to the same submission. After launch they cannot be deleted, only archived. Before the first weekly period starts, reading the weekly board returns nothing.
- **Verify** with a store-installed build (Play internal testing / TestFlight); steps in `docs/06` §6 "Leaderboards and achievements".

## Adding an achievement

List in `config/home.json` -> `store/achievement-names.csv` -> `store/achievements.csv` -> icon in `tools/store/achievements.py` -> create in both consoles -> IDs into `game.json` -> `./run.sh native-apply`.

## App Store Connect

**The two leaderboards: `python3 tools/store/gamecenter.py`** (dry run), then `--apply`, on the Mac with the App Store key: it creates the Game Center detail and both boards with their names from `store/leaderboards.csv`, adds missing languages and prints the ids. Icons and achievements are not in it; what follows is for them and for the background.

Use the owner's logged-in browser to call the console's own API (paths starting with `/iris/`, same shape as the App Store Connect API; every browser use needs the owner's okay). Game Center uses the v2 endpoints (v1 leaderboard / achievement creation is retired).

- If the app never had Game Center, create `gameCenterDetails` first.
- Create a leaderboard with `POST /v2/gameCenterLeaderboards`, an achievement with `POST /v2/gameCenterAchievements`; the request must include a new version (`versions` relationship + one `gameCenterLeaderboardVersions` / `gameCenterAchievementVersions` entry in `included`). Names and descriptions hang under that version (`/v2/gameCenter…Localizations`), icons hang under each language (`/v2/gameCenter…Images`: create the record -> PUT the file to the returned URL -> set `uploaded` to true). So N achievements x 18 languages = 18N images; loop in a script.
- Recurring leaderboard values: `recurrenceStartDate` cannot be in the past (take the next Sunday, matching `rank.weekStartUtcHour` in `home.json`); `recurrenceDuration` needs a time part, `PT168H` is accepted, `P7D` is not; `recurrenceRule` accepts only `FREQ=MINUTELY|HOURLY|DAILY;INTERVAL=n`, so weekly reset is `FREQ=DAILY;INTERVAL=7`.
- Language codes: `zh-Hans`, `zh-Hant`, `en-US`, `ja`, `ko`, `de-DE`, `fr-FR`, `es-ES`, `pt-BR`, `it`, `ru`, `tr`, `id`, `bn-BD`, `vi`, `th`, `hi`, `ar-SA`; all 18 accepted.
- Each achievement language needs a name, pre-earned description, earned description (may be the same sentence) and icon. Read everything back afterwards and check item by item.

## Play Console (Play Games Services)

No public API; done in the web UI.

- First add languages under "Configuration -> Edit properties -> Manage translations" and fill each language's display name and description; otherwise achievements and leaderboards cannot take other languages. Language codes: `store/listing.md`.
- Achievements: "Import achievements" takes one ZIP: `AchievementsMetadata.csv` (name, description, incremental, steps, initial state, points, order; default language), `AchievementsLocalizations.csv` (name, localized name, localized description, language code; no default language), `AchievementsIconsMappings.csv` (name, icon file name) and the icons, all at the top level, **CSV without header rows**. Names and descriptions containing commas work when quoted (the official help says commas are not allowed). Then click "Save as draft".
- Leaderboards have no import; create one by one: name per language, icon, save draft.
- Play Games Services and cloud save are the same project and SDK (`docs/10` §5.2); set up the cloud-save project first, then add leaderboards and achievements.

## Status for this game

TODO: after creating, record both sides' IDs, publish / review status, and what is not yet verified.
