# Changelog

## 2026-12-23: one set for both shelf games (format `littlejoy-shelf/2`)

- **Why**: in nearly all levels 11–50 a wrong pick had no later consequence and the obstacles opened by one tap next to them; Bubble Fish and Travel Goods Sort each had a set of their own for the same rules (owner 2026-12-23, `~/.claude/rules/levels.md`).
- `bases.json`: 41 levels made for Bubble Fish by key steps, and Travel Goods' old levels 11 and 13 without the paper that did nothing.
- `fits.json`, `levels/`: Travel Goods' set. 11–25 and 27–50 stand on bases (none at the number it has in Bubble Fish), 1–10 and 26 are as before. 51–500 are 34 bases (10 hard), mirrored, other items, at least 30 levels apart; the labels are those of the first set.
- Levels are shorter: 23 orders on average in 11–50 instead of 39. Coins are paid per order: fewer per level, about the same per minute.
- Rules: ice melts after a number of finished orders (`thaw`), linked ice is one block with one number, heaps (`pile`). A level without `thaw` still plays by the old rule (saved runs).
- Tools: `tools/shelf/{moments,steps,place,fit}.ts`, `shelf-build fit`, `shelf-build arrange`.

## 2026-12-18: Shuffle replaces the Hammer

The owner, after playing the new levels: the middle booster was the wrong tool. Three candidates were shown as a picture; Shuffle was chosen (Travel Goods Sort PR #44).

- `rules.ts`: `useHammer` is gone; `useShuffle(s, side)` and `canShuffle(s)` are new, with a `shuffle` event (`cells`, `stacks`) for the view and a `shuffles` count in `SavedState`. After a shuffle a cell no longer holds its items in the level's order, so `fitsLevel` then checks cell sizes and the item accounting only.
- No level changes: levels are measured without boosters. The format version stays `littlejoy-shelf/1`.
- A game that shipped the Hammer renames the booster id in its saves (stock, unlock flag, paid boosters); the tutorial is not carried over.
- GAMEPLAY §4 holds the lesson: a booster answers the tray, never only the covers.

## 2026-12-18: the board, from Travel Goods Sort

The owner asked for this kind of game to become a shared board like `boards/tapout/`: 「也把这种三消游戏整理成通用的棋盘以后，就可以复用了。以后三消游戏都这样用，不要再出现一样的问题了」.

- Rules, level making, the solver, the level tool, the tests and the 500 levels were copied from Travel Goods Sort (`yarnsort` PR #43) as they shipped there.
- **Why the levels were re-made there**: the first set was tuned to a robot's win rate on wide shallow shelves. The owner played to level 25 and found no difficulty. Difficulty was then defined (forced parks with few winning choices), measured with the solver (`tight` decisions), and anchored on a level the owner played and accepted (8 tight decisions, rated upper-middle). README "Difficulty" and "Making levels" hold the lesson.
- Tight decisions of the 50 designed levels: 0 0 0 0 0 | 1 1 2 2 **4** | 2 4 4 6 6 **7** 4 5 5 **8** | 5 7 7 7 **10** 5 6 8 7 **12** | 7 8 9 8 **10** 8 9 8 10 **16** | 8 9 8 10 **12** 9 9 10 10 **16**.
- Levels 51–500 copy 21–50 only (owner: 「复制裂变的时候，就不要再去复制那些简单的关卡了」), each pass with another item set, the pictures moved on, and a mirror.
- Not yet played by the owner at the time of writing: every tier except the anchor. Bands may move after that playtest.
