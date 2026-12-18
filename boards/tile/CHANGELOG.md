# Changelog

## 2026-12-18: the board, from Tile Cove

The owner, after the shelf board was redone: 「处理另外一个游戏和底座」. Tile Cove's fifty levels had been tuned to a robot's clear rate (88% down to 24%); the solver found 0 to 3 tight decisions in them, none in forty.

- `core/tile/solve.ts` is new: the planning route, `tight`, `forced`, `calm`, `peakOf`.
- `generate.ts` proves a deal with the solver, no longer with the robot.
- Twelve pictures instead of eight: the number of pictures is the lever (README "Difficulty").
- All fifty levels picked again by tier; copies are of 21–50 only (they were of 6–50).
- Format `littlejoy-tile/1`, rules version 2.
- Open: no level has been played and rated by the owner; the tier bands are the shelf board's.
- Tile Cove itself takes these levels with its branch `levels-squeeze`, once the owner has approved the pictures of the four added tiles; until then its released levels are the old ones.
