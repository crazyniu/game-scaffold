# UI styles: pick one of three

Owner 2026-12-18: a new game picks one of three UI looks. **The pages stay the scaffold's** (home with page keys and no tab bar, the chapter level select, store, market, gifts, daily gift, settings, popups; `docs/09`); only the look changes. The two newer looks are kept here as **prompts and reference pictures**, not as code (owner 2026-12-18: 「其他几种 UI 以提示词来描述好 UI 风格就行了」).

| Style | From | Look | What the new game does |
|---|---|---|---|
| [`blue`](blue.md) (default) | the scaffold | blue sky, dark frosted-glass panels, flat bright keys, white outlined titles | Nothing to choose: the code base draws it. Swap backgrounds, icons and chapter paintings only (`docs/03` §2) |
| [`travel`](travel.md) | Travel Goods Sort (2026-12) | soft matte clay; cream, deep teal, navy, mustard, coral; birch-wood rims | Design pictures first, then widget faces as Codex pictures (below) |
| [`cove`](cove.md) | Tile Cove (2026-12) | painted sea scenery; navy, teal, gold, cream; serif titles | Same as `travel` |

Write the choice in `docs/03` §2 ("UI style") at kickoff. If the owner names none, use `blue`.

## Using `travel` or `cove`

1. **Design pictures first** (studio rule: no UI code before the owner confirms pictures). Write one brief per screen under `art/briefs/`: home, chapter list, chapter page, market, store, one popup, the level screen. Each brief = the screen's layout (from `docs/09`, written out) + the style's **style block** pasted unchanged + the new game's theme words. Attach the style's reference pictures with `--image` (Codex Luna low, `docs/03` §5). The reference pictures show another game's subject (a train, a lighthouse, tiles): the brief says to copy their **style only**, never their subject.
2. Show the owner the screens; nothing is built before "定版". The confirmed pictures become the game's spec (`docs/ux/img/`) and replace these references for every later brief.
3. **Widget faces are pictures cut from the confirmed screens** (`docs/03` §5.0): one Codex sheet per set (wide buttons in their colours, round keys, coin pill, panel, card, level keys), cut with `tools/art/sheet_cut.py`, sliced and dropped in as the kit's faces under the same names (`resources/ui/skin/*`). Code draws no widget face.
4. Colours and the title font go to the kit's theme constants; button colours keep their meaning (`docs/09`).

## Rules every style keeps

- Matte: **NO gloss, NO white highlight band, NO shine spots** (studio rule 2026-12-14). The Tile Cove references still show glossy buttons: do not copy that.
- **NO ribbon banners**, no tab bar, no coin pill on the level select (title centred; owner 2026-12-18).
- Original art: a prompt never names another game, brand or character.
