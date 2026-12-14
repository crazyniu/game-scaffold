# Universal boards

One folder per kind of game. A board is the level set and the rules every game of that kind shares (owner 2026-12-14: "every game of the same type uses one board"); a game only changes the look. The master copy of each board lives here, in the scaffold; games copy the level files they need and never change rules for one game only.

| folder | kind of game | games |
|---|---|---|
| `tapout/` | tap a piece, it moves straight out (animals, boats, cars…) | Animal Out, ShipJam, Car Jam |

Adding a board: a new folder with `README.md` (format and rules), `CHANGELOG.md`, the levels, and a checker; add a row above.
