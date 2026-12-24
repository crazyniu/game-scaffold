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
| Platforms | iOS, Android (AdMob + UMP + ATT), web build for testing; one repo, one trunk, differences only in the platform layer and `game.json` |
| Every game ships with | Studio splash, AdMob ads, Firebase analytics and crash reports, cloud save, IAP (incl. paid Remove Ads, Restore purchases), privacy policy; release builds stop if any is missing (`docs/00`) |
| UI (`docs/09`) | Design system: colours, fonts, widget library `ui/kit.ts`; home (no tab bar), coin store, chapters and levels, daily gift popup, free gifts, market, settings / pause, not enough coins, reward popup, loading page |
| Level shell | Top bar (progress, level number / timer, settings), holding tray, booster bar (count badge, buy, forced tutorial, rescue hand), full-screen combo effects (glow frame, rays, praise words, fireworks), hard-level banner, hint ring, win celebration, revive, fail, result (coins, progress chest, ad for more), robot autoplay, difficulty lab |
| Meta systems (`docs/01`) | Coins, boosters, progress chests, daily gift popup (ad to claim), free gifts, market, combos, level types, chapters, ad placements and frequency caps, saves; platform leaderboards and achievements (optional, no page in the game) |
| Sample gameplay | Match-3 tile pick (`core/demo/`): guaranteed-solvable level generation, rules, tests; swapping gameplay: `docs/02` |
| Languages | 18 languages, chosen from the system language, switchable in settings; font subsetting |
| Tools | `./run.sh` one-step run, `./package.sh` builds, `./run.sh check`, level verify, coin simulation, `.meta` generation, size compression, app icons, store image export, new-game checklist issue, promo recording / editing / publishing (`tools/promo/`) |

## Quick start

```bash
cd client && npm ci && cd ..
./run.sh check            # Linux / Mac: type check + tests + asset checks
./package.sh              # Mac (with Cocos Creator 3.8.8): build iOS / Android / web
```

**Test on the web build first** (`./run.sh` on the Mac), the phone only for the build handed to the owner (`docs/05` §9).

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
tools/                              # .meta, native project rewrite, icons, store images, setup issue, promo
store/                              # Store copy and store image briefs (templates)
art/                                # Art briefs, style samples, app icon source
```

## Older parts

What no live game used went out on 2026-12-24 (WeChat build, lives, tasks, wheel, daily challenge, card collection, in-game leaderboard and achievements pages, avatars...); the tag `before-cleanup-2026-12-24` has it all. The list: `docs/01`, top.

## Placeholders

Sample pieces, backgrounds, loading page and app icon are generated placeholders, the game name is "My Game", ad units in `game.json` are Google's official test IDs, the package is `com.example.mygame`. A new game replaces all of them (`docs/00` steps 1 and 5; every item is in the checklist issue).

## Licences

The notices of all fonts, sounds, SDKs and the engine lie in `client/licenses/` and show in the game's settings (`docs/09` §9). Fonts: Jingnan Maiyuan, Resource Han Rounded, Baloo 2, Nunito, Mitr, Noto Sans Bengali (all SIL OFL). Sounds: self-synthesised, FluidR3_GM (MIT), Kenney (CC0).
