# 15. Online levels

Owner's rule (2026-12-10), for **every puzzle game with level files**:

- A new game launches with **levels 1–10 only**; the rest are made after launch. Players rarely pass level 10 in the first days.
- The package ships levels 1–10 and plays them with no network.
- The game reads **every level, 1–10 included** (so the early ones can be fixed later), and the **level total** from Cloudflare R2 and caches them on the device. Without network it plays what it has.
- **No admin site.** Levels are published and changed by uploading to R2 with `./run.sh level-publish`. A level must pass the game's level checks before it is published.

Games whose levels are generated at runtime from parameters (the scaffold's sample gameplay) don't need any of this; leave `onlineLevels.enabled` false.

## 1. Where the levels live

| What | Where |
|---|---|
| Bucket | R2 `littlejoy-levels`, public at `https://levels.littlejoy.dev` (custom domain; CORS GET/HEAD from any origin) |
| A game's levels | `<game>/r<rules>/` — `game` = `game.json` `codeName`, `rules` = `game.json` `onlineLevels.rules` |
| Live manifest | `<game>/r<rules>/manifest.json`, `Cache-Control: public, max-age=60` |
| Packs | `<game>/r<rules>/v<version>/p<from>.json`, immutable (`max-age=31536000, immutable`) |
| Manifest history | `<game>/r<rules>/manifests/v<version>.json` (one per publish, for rollback) |
| Level files in the repo | `client/assets/resources/config/levels/level_XXXX[_variant].json`, all of them, as before |
| Publish credentials | `~/.config/littlejoy/levels-r2.json` on the Linux dev machine (a token that can only read and write this bucket). **Never commit it, never print it.** |

**Rules version.** `rules` says what a level file may contain. When an app update adds a mechanic or changes the level format, bump `rules` in `game.json` and publish the levels again under the new folder. Old app versions keep reading `r<old>` and never get a level they can't play. Keep publishing fixes to the old folder for as long as old versions matter.

## 2. Format

Manifest:

```json
{
  "game": "animalout", "rules": 1, "version": 3, "total": 500,
  "published": "2026-12-10T12:00:00.000Z",
  "packs": [
    { "from": 1,  "to": 50,  "file": "v3/p0001.json", "sha256": "…", "bytes": 81234 },
    { "from": 51, "to": 100, "file": "v1/p0051.json", "sha256": "…", "bytes": 79012 }
  ]
}
```

- Packs hold `PACK_SIZE` = 50 levels each and run from level 1 with no gaps; only the last may be shorter.
- `total` is the level count the game shows and plays up to. It is at most the highest published level, so levels can be uploaded ahead of being opened (`--total`).
- A pack is `{"files": {"level_0051": {…}, "level_0051_t2": {…}, …}}`: every file of every level in its range, keyed by file name without `.json`, holding the same JSON as the file in the repo. Variants (`_t3`, `_sun`, …) travel with their level.
- A changed pack always gets a new path. An unchanged pack keeps its old path (matched by `sha256`), so a device downloads only what changed.
- Rules live in `core/levels/online.ts` (`manifestProblem`, `parsePack`, `packsToFetch`), shared by the game and the publish tool.

## 3. In the game

`App.levels` (`services/levels.ts`, a `LevelStore`), created in `App.start()`:

- **Device cache, one space per game and rules version** (`levels.<game>.r<rules>.*` through `platform.saveData`; an app update that bumps `rules` never reads the old space, #218):
  - `…manifest`: the committed manifest. Every pack it names is on the device.
  - `….v<n>_p<from>`: one pack, keyed by its immutable R2 path. A new version of a pack goes under a new key; the old one stays until the new manifest is committed.
  - A pack counts as stored only if every level of its range has its base file (`level_NNNN`; variants optional). A broken pack is fetched again, never kept as complete (#219).
- **Startup.** The committed manifest is read from the device. After the save loads, `refresh(<the player's level>)` runs in the background (stored packs are checked one after the other, a frame between them):
  1. Download the manifest.
  2. Download every pack not stored yet, the pack holding the player's current level first.
  3. Commit the manifest **last**, only when every pack was stored, then remove the packs only the old manifest named. A refresh that stops half way keeps the old manifest and all its packs, so a restart never mixes versions (#219); it retries on the next launch.
- **One version at a time.** The session goes on with the version it has until every pack of the new one is on hand (on the device, or in memory when the storage is full), then changes over at once. Only a device with nothing to play otherwise takes the new version pack by pack: no version yet, or the player stands past the total.
- **`App.levels.total(own)`** is the level total: the manifest's, else `bundled` (10). `own` is returned only when the game doesn't read levels online. Use it everywhere the game used its config's level count: map, level select, "all cleared", loops.
- **`App.levels.level<T>(name)`** returns one level file, trying these in order:
  1. The stored pack: the one the manifest in use names, else the committed manifest's (older) one.
  2. The file shipped in the package.
  3. Download its pack now (6 s timeout).
  4. `null`: not available yet. The game handles it like the level past the total.
- **`App.levels.ensure(level, own)`**: await it **before a level is opened**, and before its file is worked out from the total. For a level past the total it asks the server again (at most once a minute) and waits for a download that is already running, as right after the first launch: until the level is there, 6 seconds at most. It resolves to the total afterwards. Without it a player who taps Play at once gets an older level under the new number.
- **`App.levels.onChange(cb)`**: fires when another version is in use (new total, changed levels), and when more packs of the version in use came down. Pages showing the total refresh on their next open; nothing else needs it.
- **Past the total** is each game's own rule, written in its `docs/01`: an "all cleared / more levels soon" state, or replaying earlier levels in a loop. It must work offline. It must not dead-end: the next launch with network brings new levels.
- **HTTP**: `platform.httpGet(url)`: XMLHttpRequest on web and native.
- **Storage**: about 1.5 KB per level minified (500 levels ≈ 750 KB). Native storage has no practical limit. If a web build's storage is full, the levels stay in memory for the session.

## 4. In the package

`./package.sh` (every target) moves level files above `bundled` out of `assets/` before the Cocos build and back after (`client/.levels_online_stash/`, restored at the next run if interrupted). The package therefore holds levels 1–`bundled` plus non-numbered files such as `showcase.json`. The dev web build from `./run.sh` keeps every level, for playtesting.

## 5. Publishing

```bash
./run.sh level-publish --dry-run     # what would change (no checks, nothing uploaded)
./run.sh level-publish               # level checks (./run.sh level-verify), then upload changed packs + manifest
./run.sh level-publish --to 120      # publish levels 1..120 only
./run.sh level-publish --total 100   # upload everything, open only 1..100
./run.sh level-publish --status      # the live version
./run.sh level-publish --live 3      # roll back (or forward) to version 3's manifest
```

- Versions only go up, also after a rollback.
- Upload order: packs, then the history copy, then `manifest.json`, then a read-back check.
- Devices see a new publish within a minute plus their next launch (the manifest is fetched at launch).
- Workflow for a level change:
  1. Edit or generate the level files.
  2. Run the game's level checks.
  3. Commit.
  4. `./run.sh level-publish`.
  5. Spot-check on the web build: a fresh profile against the live bucket, where the level number and the total come from R2.
- **Fixing a level a player is in the middle of**: the device keeps its current board until the level is restarted. Fixed levels never change a save; progress is a level number.

**Read back after every publish** and after a new app version is live:

```bash
./run.sh level-readback --app=<commit>            # every published level, with the loader and the rules of that commit
./run.sh level-readback 1-50 --app=<commit> --from=3   # these levels, also on a device that already holds version 3
```

`<commit>` is the one the app in the store was built from, so an old app that still reads this folder is looked at with its own code. Every level must be the file in the repo and be won by its solution. It only reads the public address: no credentials, no level is changed.

`--out <folder>` publishes into a folder instead of the bucket (no network, no credentials): `client/tests/publish.test.ts` runs publish and readback that way.

## 6. A new puzzle game

1. Set `game.json` `onlineLevels`: `enabled: true`, `rules: 1`, `bundled: 10`. `codeName` is the bucket folder (`a-z0-9-`). Run `./run.sh native-apply`.
2. Load level files through `App.levels.level(name)` instead of `loadJson('config/levels/…')`. Take the total from `App.levels.total(own)`.
3. Give `LevelStore` the game's own look at a level file (4th argument, `LevelCheck`, in `services/app.ts`): right number, every field there, only pieces this app version knows. A pack with one bad file then counts as not downloaded, and the player keeps the version before. Put the game's rules into `client/tools/level/check.ts` (the solution wins); `level-verify` and `level-readback` both use it.
4. Decide what happens past the total (§3) and write it in `docs/01`.
5. Make levels 1–10, pass the level checks, `./run.sh level-publish`, `./run.sh level-readback`.
6. After launch, add levels in batches: generate, check, publish. No app update needed while the rules version stays the same.
