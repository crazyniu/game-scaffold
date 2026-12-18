# Tile board: the pieces

What each piece is for and what the player must be able to see. Rules in short: README.md "Rules". A game changes pictures, never these.

## 1. The board

- A tile shows its picture whenever nothing covers it. A covered tile is dimmed and still shows its picture unless it is face-down: reading what lies under a tile is the planning the game is about.
- A tap on a covered sliver does nothing but a small nudge: no pick through, no booster spent.
- The tray groups equal tiles next to each other in order of first arrival. The last free seat is flagged once (a soft cue, not an alarm).
- A burst of taps is taken in order; a second tap on a tile already flying is ignored. The view plays the events of `act`, it never decides a rule.

## 2. Obstacles

Each has a first level with a one-line tip and a ring on the piece (`curriculum.json` `intro`). An obstacle is worth having only for what it takes away; that column is the test for any new one.

| Obstacle | Level file | Rule | What it takes | First level |
|---|---|---|---|---:|
| Face-down tile | `back: true` | Shows its back while anything lies on it; turns over the moment it is uncovered. Only covered tiles are face-down | the view of what a pick will bring | 3 |
| Blind pile | `pile: true`, same x and y, z 0 up | Several tiles on one spot, only the top one shown; a badge counts the tiles under it | the view, and reach: one tile at a time | 9 |
| Frozen tile | `ice: 1–3` | Cannot be tapped. Every completed triple, anywhere, cracks one layer off every frozen tile. If nothing else can be tapped, ice thaws a layer at a time until something can: a board never stalls | reach for a while; the player must clear triples elsewhere first | 13 |
| Chained tile and key | `lock: <key id>`, key `face: "key"` | A chained tile cannot be tapped while its key is on the board. A key is tapped like any uncovered tile, opens its chains, takes no seat and counts in no triple. A key is never under a tile chained to it | reach until the key is dug out | 17 |

Ice must show its three states (whole, cracked, about to go) and the chain must show which key it waits for, or the player cannot plan around them.

## 3. Boosters

| Booster | Effect | Not usable when |
|---|---|---|
| Undo | Takes back the last ordinary tap exactly: the tile, a triple it completed, tray order, ice, keys and chains. One step only; a later booster or continue clears it | nothing to undo |
| Magnet | Completes the oldest pair in the tray, else its oldest single, drawing the missing tiles from the board (uncovered first, then fewest blockers), covered, frozen and chained ones included. One triple, resolved at once | tray empty, or the group cannot be completed |
| Shuffle | Deals the pictures of the tiles still on the board again. Geometry, tray, keys, ice and chains stay. Only a deal that changes something and can still be won is taken | no such deal: nothing is spent |

All three answer the tray, the only thing a player loses to. A booster that only removes an obstacle would be bought for nothing (the shelf board's Hammer, `boards/shelf/GAMEPLAY.md` §4).

Levels are measured without boosters. A booster's lesson is free and happens on a level where it matters.

## 4. Extra seat and continue

- **Extra seat**: one rewarded video per attempt makes the tray eight, offered before the tray fills, from the first level that can be lost. The warning moves to seven; a match on the eighth seat leaves five.
- **Continue**: once per attempt, for coins or a video: the last three unmatched picks go back to their places. Offered only if the position can then be won (a hidden re-deal of the remaining pictures is allowed for that); a second full tray is the loss.

## 5. What a level set must show

- Lessons (levels 1–5) cannot be lost: at most three pictures.
- From level 6 on every level has at least one tight decision.
- Every obstacle within the first twenty levels, each on a level at most easy, and again at least eight times after.
- Hard and boss labels on levels that are harder than both neighbours by the solver's number, never by the label alone.
