# 17 ASO: being found, then being installed

Owner 2026-12-22: 「ASO 才是最重要的，关键词搜不到，游戏做得再好也没用。」 This is a step of making the game, not copy written at
the end. It replaces `docs/13` §4 and joins what nine games learned separately on 2026-12-22.

## 1. What ASO means here

A word is worth a place in our listing when all three hold; a word that fails one is out.

| | Question | How it is measured |
|---|---|---|
| **Searched** | Do people type it in this country? | The store's own search suggestions offer it (`aso.py suggest`, `check`). Fewer letters typed before it appears = searched more (`aso.py demand`). Neither store publishes volumes |
| **True** | Does the game have it? | Our mechanic, theme or a real property ("offline", "no timer"). Words of other mechanics are out even when popular (App Review 2.3.7) |
| **Winnable** | Can a new game reach page one? | Size of the first results: `aso.py demand` lists their installs and ratings. `tile match` (100M+ games) is a word to carry; `mahjong match 3` (10K+ games on the first page) is a word to lead with |

And the page has to turn a view into an install: icon, first two pictures, name and subtitle read together say what the
game is in one second (§5).

The name carries the most weight, then the subtitle / short description, then the App Store keywords (hidden) and the Google
Play full description (Google Play has no keyword field).

## 2. The flow

| Step | When | What |
|---|---|---|
| 1. Demand | **Before the theme and name are fixed** (new game: `docs/00` step 2; reskin: before the brief) | `aso.py demand en <4-8 genre and theme words>`. If nobody searches the theme, or page one is only 50M+ games, say so to the owner with the table and offer the nearest theme or word that works |
| 2. Peers | First PR | Write 4-6 searches per market into `store/aso.json`, in the words locals type; `aso.py peers`. Read the names and subtitles: what opens them, what they share |
| 3. Words | Same day | Shared words → `aso.py suggest` in each language → the three questions of §1. Record in `store/listing.md` "How the name and keywords were chosen": peers, words used, words left out and why |
| 4. Name | Before the logo is drawn | §3. `game.json` `name` is the short name under the icon; the store name adds the genre words |
| 5. Texts | PR 3 | §4, all languages |
| 6. Check | Before every upload | `check_listing.py` (limits, repeats, price words) and `aso.py check` (every keyword is searched) both pass |
| 7. Read back | After every upload | Read the texts and pictures back from both stores and compare with `store/listing.md`: words written for Car Jam on 12-14 never reached the stores and nobody noticed for a week |
| 8. Ranks | Launch day, then 2 and 6 weeks later | `aso.py rank --save`, commit the file. §6 |

A launch needs steps 1-7. A live game that is re-checked does 2, 3, 5-8.

## 3. Name

- **New game: genre words first, our unknown name last** (owner 2026-12-22): `Mahjong Match 3: Jade Tiles`,
  `麻將消消樂：三消配對 - Jade Tiles`. Nobody searches a new brand, and the ranking peers open with the genre word or follow one
  short brand word with it.
- **Live game: its name changes only with the owner's yes.** Show a table: current name, its suggestions, proposal, its
  suggestions. (Waddle Out's five proposals were turned down and it keeps its names; subtitle and keywords carry the words.)
- The genre phrase must be suggested **as written** in that country. No coined translations, no slogans, no level counts.
- In the script people search in: zh, ja, ko, ru, ar, th, vi localized; Hindi and Bangla half English.
- Same string on the App Store and Google Play, 30 characters. Apple may refuse a name an unreleased app holds: have a second
  one ready.
- Never a peer's name, whole or close to it.

## 4. Each field

| Field | Limit | Rule |
|---|---|---|
| App Store subtitle | 30 | The second genre phrase, plus "offline" or "puzzle" in the local word when it fits. No word of the name |
| App Store keywords | 100 **characters** (a CJK character is one) | Use them all. Single words, commas without spaces; the store joins name + subtitle + keywords by itself, so no word twice and no "game", "app" or plurals. Common misspellings that are suggested are welcome (`majong`) |
| Google Play short description | 80 | Opens with the genre phrase, then the hook. Not with the rule of the game |
| Descriptions, first sentence | | "<Name> is a <genre phrase of the name>, ..." |
| Descriptions, last paragraph | | "If you like <3-6 genre phrases>, ..." once. The rest is written normally |
| Google Play tags | 5 | The five closest to the gameplay |

- **No price words** ("free", 免费, 無料, gratis...) in the App Store name, subtitle, keywords, promotional text (App Review 2.3.7) or
  the Google Play title and short description, even though the stores suggest them.
- **Regional listings are extra keyword room**: the U.S. App Store also reads Spanish (Mexico), so `en` and `es_MX` share no keyword.
  Most other storefronts read English (U.K.): a section · `en_GB` gives them their own keywords (optional). Fill Google Play es-419 and zh-HK too. Hindi and Bangla fields are half English.
- Written the way local casual games write, not translated. Booster names as in `i18n/strings.csv`.
- No other game's name, no claim the build can't back, no exact counts. Turkish, Indonesian, Bangla, Hindi and Arabic copy doesn't
  name pigs.
- Spelling is part of the word: check variants (ar ماجونغ not ماهجونغ, hi महजोंग not माहजोंग).

## 5. The page

Look at the icons and first pictures of the peers from step 2 beside ours at the size of a search result:

- Icon: one readable subject; does it say the genre, or only show an animal?
- Picture 1: the board, a hand or a move, three to five words that contain the genre phrase.
- Rules for drawing and checking: `docs/13`. Changing pictures or icon needs the owner's "定版".

## 6. After launch

- `aso.py rank --save` on launch day gives the starting line; again after two and six weeks. It prints the change.
- Words where we are on page one: keep. Not found after six weeks: replace with the next word of the list. Words at place 11-30: move
  them up a field (keywords → subtitle).
- One round every six weeks at most, together with a version (App Store texts only change with a version; keep them as an issue labelled
  `next-release`). Google Play texts can change alone: show the owner the preview first.
- Record each round in `store/listing.md`: date, what changed, ranks before.

## 7. Tools

```bash
python3 tools/store/aso.py demand en "tile match" "mahjong match 3"   # searched? winnable?
python3 tools/store/aso.py peers en ja                                 # who ranks, shared words (terms from store/aso.json)
python3 tools/store/aso.py suggest ko "마작 퍼즐"
python3 tools/store/aso.py check                                       # every keyword of listing.md; about 2 minutes for 19 markets
python3 tools/store/aso.py rank --save
python3 tools/store/check_listing.py
```

- No account and no key. Only genre words are sent, never our own name.
- Apple stops answering an address after a few hundred calls. That shows as "?" (unknown), which is not "no": run again later, answers are
  cached for a week. No App Store in Bangladesh: `bn` counts Google Play only.
- Suggestions show that a word is searched, not how often. Ranks are one snapshot from one address and move a little every day.
- The endpoints are the stores' own web and device services, not a published API: when one changes, fix `aso.py` here and copy it to the games.
