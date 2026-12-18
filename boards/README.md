# Universal boards

One folder per kind of game. A board is the level set and the rules every game of that kind shares (owner 2026-12-14: "every game of the same type uses one board"); a game only changes the look. The master copy of each board lives here, in the scaffold; games copy the level files they need and never change rules for one game only.

| folder | kind of game | games |
|---|---|---|
| `tapout/` | tap a piece, it moves straight out (animals, boats, cars…) | Animal Out, ShipJam, Car Jam |
| `shelf/` | tap items on a shelf: three of a kind fill an order, the rest wait on a tray (triple-match with orders and stacks) | Travel Goods Sort |
| `tile/` | tap the uncovered tiles of a layered pile: they wait on a seven-seat tray, three equal ones clear (triple tiles) | Tile Cove |

Adding a board: a new folder with `README.md` (format and rules), `CHANGELOG.md`, the levels, and a checker; add a row above.

**Before making levels for any board**: say where the difficulty of that kind of game is, and have the owner play one sample level per tier before the whole set is made (`shelf/README.md` "Making levels" has the full order of work and what went wrong without it). A robot's win rate is never the ruler on its own. Both boards made after that rule measure a level with a solver that counts its tight decisions; the lever differs by kind of game (shelf: few fronts and deep stacks; tile: the number of pictures), so find it by measuring before planning a curve (`tile/README.md` "Difficulty").
