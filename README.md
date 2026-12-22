# game-scaffold: portrait casual mobile game scaffold

Development scaffold for portrait casual mobile games. **Every new game starts as a copy of this repo**: UI, meta systems, platform layer, builds for all platforms and docs are ready; a new game only swaps gameplay, art, numbers and copy.

- **Start a new game**: give the prompt in [`PROMPT.md`](PROMPT.md) to the AI with the game name and gameplay filled in.
- **AI working rules**: [`CLAUDE.md`](CLAUDE.md) (Codex and others read [`AGENTS.md`](AGENTS.md)).
- **Kickoff steps**: [`docs/00-new-game-checklist.md`](docs/00-new-game-checklist.md); first run `./run.sh setup-issue` for the checklist issue.
- **Pitfalls and level design methods**: [`docs/12-pitfalls.md`](docs/12-pitfalls.md).
- **ASO**: [`docs/17-aso.md`](docs/17-aso.md); **store images**: [`docs/13-store-images-and-aso.md`](docs/13-store-images-and-aso.md); **promo videos**: [`docs/14-promo-videos.md`](docs/14-promo-videos.md).

## What is inside

| Part | Content |
|---|---|
| Engine | Cocos Creator 3.8.8 + strict TypeScript, all UI generated in code |
| Platforms | WeChat mini game (assets on cloud storage, downloaded on the loading page), iOS, Android (AdMob + UMP + ATT), web build; one repo, one trunk, differences only in the platform layer and `game.json` |
| Every game ships with | Studio splash, AdMob ads, Firebase analytics and crash reports, cloud save, IAP (incl. paid Remove Ads, Restore purchases), privacy policy, odds disclosure; release builds stop if any is missing (`docs/00`) |
| UI (`docs/09`) | Design system: colours, fonts, widget library `ui/kit.ts`; home (no tab bar), shop, coin store, chapter level select, daily tasks, daily challenge, wheel, collection, daily gift popup, profile, leaderboard, lock pages, settings / pause, lives, not enough coins, reward reveal, new card flip, loading page |
| Level shell | Top bar (progress, level number / timer, settings), holding tray, booster bar (count badge, buy, forced tutorial, rescue hand), full-screen combo effects (glow frame, rays, praise words, fireworks), hard-level banner, hint ring, win celebration, revive, fail, result (stars, chest, double), robot autoplay, difficulty lab |
| Meta systems (`docs/01`) | Coins, lives, boosters, stars, level chests, daily gift popup (ad to claim), daily / weekly tasks, wheel, collection album, daily challenge, combos, level types, chapters, feature unlocks, ad placements and frequency caps, saves, leaderboards and achievements |
| Sample gameplay | Match-3 tile pick (`core/demo/`): guaranteed-solvable level generation, rules, tests; swapping gameplay: `docs/02` |
| Languages | 18 languages (app) / Simplified Chinese + English (WeChat), chosen from the system language, switchable in settings; font subsetting |
| Tools | `./run.sh` one-step run, `./package.sh` builds, `./run.sh check`, level verify, coin simulation, `.meta` generation, size compression, app icons, store image export, WeChat cloud upload, new-game checklist issue, promo recording / editing / publishing (`tools/promo/`) |

## Quick start

```bash
cd client && npm ci && cd ..
./run.sh check            # Linux / Mac: type check + tests + asset checks
./package.sh              # Mac (with Cocos Creator 3.8.8): build WeChat / iOS / Android / web
```

**Test only on an Android phone** (build a test APK and install it, `docs/05` §9), never on the web build.

UI-layer type checking needs Cocos type declarations (not committed): take `cc.d.ts` from Cocos 3.8.8 on the Mac or npm `@cocos/creator-types@3.8.8` and put it in `client/.cc-types/`; `cc.env.d.ts` declares `cc/env` constants such as `DEBUG`; `cc.custom-macro.d.ts` contains `export {}`. Without them `./run.sh check` skips this step.

## Layout

```
CLAUDE.md  AGENTS.md  PROMPT.md     # AI rules, new-game prompts
game.json                           # Game identity (name, package, ad units, app ids, languages)
run.sh  package.sh                  # One-step run / build
docs/                               # 00 new-game checklist ... 14 promo videos
studio/                             # Studio splash (parameters, generator)
i18n/strings.csv                    # Copy (one column per language)
client/                             # Cocos project (scripts: core / services / platform / ui / game / pages / devtools)
tools/                              # .meta, native project rewrite, icons, WeChat cloud upload, store images, setup issue, promo
store/                              # Store copy and store image briefs (templates)
art/                                # Art briefs, style samples, app icon source
```

## Placeholders

Sample cards, backgrounds, logo and app icon are generated placeholders, the game name is "My Game", ad units in `game.json` are Google's official test IDs, the package is `com.example.mygame`. A new game replaces all of them (`docs/00` steps 1 and 5; every item is in the checklist issue).

## Licences

Fonts: Jingnan Maiyuan (SIL OFL, `client/licenses/`); Korean font: Resource Han Rounded (OFL). Sounds: self-synthesised, FluidR3_GM (MIT), Kenney (CC0); licences in `client/tools/audio/`.
