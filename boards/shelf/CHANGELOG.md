# Changelog

## 2026-12-18: the board, from Travel Goods Sort

The owner asked for this kind of game to become a shared board like `boards/tapout/`: 「也把这种三消游戏整理成通用的棋盘以后，就可以复用了。以后三消游戏都这样用，不要再出现一样的问题了」.

- Rules, level making, the solver, the level tool, the tests and the 500 levels were copied from Travel Goods Sort (`yarnsort` PR #43) as they shipped there.
- **Why the levels were re-made there**: the first set was tuned to a robot's win rate on wide shallow shelves. The owner played to level 25 and found no difficulty. Difficulty was then defined (forced parks with few winning choices), measured with the solver (`tight` decisions), and anchored on a level the owner played and accepted (8 tight decisions, rated upper-middle). README "Difficulty" and "Making levels" hold the lesson.
- Tight decisions of the 50 designed levels: 0 0 0 0 0 | 1 1 2 2 **4** | 2 4 4 6 6 **7** 4 5 5 **8** | 5 7 7 7 **10** 5 6 8 7 **12** | 7 8 9 8 **10** 8 9 8 10 **16** | 8 9 8 10 **12** 9 9 10 10 **16**.
- Levels 51–500 copy 21–50 only (owner: 「复制裂变的时候，就不要再去复制那些简单的关卡了」), each pass with another item set, the pictures moved on, and a mirror.
- Not yet played by the owner at the time of writing: every tier except the anchor. Bands may move after that playtest.
