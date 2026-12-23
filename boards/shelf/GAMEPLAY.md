# Gameplay guide: what every piece is for

README "Rules" is the law; this file explains it for game makers. For every piece: **what it is for** (why a level has it), **what it does**, **what the player must see**, and **when it is pointless** (the level plan keeps those out). A new shelf game picks a look for each row and renames it; it changes no rule. Travel Goods Sort's look is given as an example.

## 1. The game in one paragraph

A shelf of cells, each a stack of items. Three orders on top, each wants three of one kind. Tap an item: it flies into the order that wants it, or waits on the tray. The tray has five places and the fifth item loses the level. The puzzle is **what to park**: when nothing in view is wanted, something must go to the tray to uncover what lies behind, and the tray only empties when an order of that kind arrives.

**Where the difficulty is** (owner 2026-12-18, 2026-12-23): in being forced to park, and in what a wrong pick does to the steps after it. Not in how many obstacles a level has (README "Difficulty").

## 2. The parts

| part | what it is for | what the player must see | example look |
|---|---|---|---|
| Order | the goal: three of one kind | the wanted item, faded, in each empty place; a counter of orders done / total | suitcases |
| Tray | the only way to lose; the only way to dig | every waiting item; a warning on the last free place | a tray under the suitcases |
| Stack | hides most of the level | the front item, and a smaller shaded glimpse of the second | items on a shelf board |
| Gap | shapes the shelf; fewer fronts | an empty place | a hole in the cabinet |

## 3. Every obstacle

| piece | code | what it is for | what it does | what the player must see | pointless when |
|---|---|---|---|---|---|
| Paper | `cover` | takes fronts away at the start; makes the order of opening matter | the cell is hidden and can't be tapped; an item leaving one of the four cells next to it tears it off | a wrapped parcel, nothing of the item | the shelf is wide: the player never needs that cell soon |
| Ice | `frost`, `thaw` | shows a wanted item that can't be taken yet: the player plans around it or runs out of places | the front is visible, the cell is locked until the number of orders on it is finished; a neighbour never opens it | the item through the ice and the orders still to go, counting down | its item is not wanted before it melts (`fit measure`: "ice causes a key step on N ways") |
| Mystery mark | `mystery` | hides the second item, so a park can't be planned by sight | the glimpse of the second item is replaced by a mark; taking the front shows it | a question mark where the glimpse would be | the stack is 1 deep (the plan refuses it) |
| Two faces | `sides` | more to keep in mind; the wanted item may be on the other face | faces A and B share orders and tray; opening a neighbour never crosses faces | which face is shown and how many items each still holds | used to make a level harder: a second face adds fronts and makes the level **easier** by the solver. Use it for variety, at the low end of a stretch |
| Linked ice | `chainIce` | one thaw opens a region: a planned move pays off | touching ice is one block with one number and melts together | one block of ice over its cells (a rectangle, at most four wide) | no two ice cells touch (the plan refuses it) |
| Magic Box | `magic` | a reward inside the level: relief after three orders | once, after the given number of orders, opens the row with the most paper and ice | the box charging, then firing | the shelf has no paper or ice (the plan refuses it) |
| Rocket | `rocket` | an optional free start: opens a blocked cell | the player may place it on its cell and tap it; the item under it stays | the choice before the level; the rocket on its cell | nothing is covered (the plan refuses it) |

The reference route of every level wins without the Magic Box, linked ice, the rocket or any booster.

## 4. Boosters and the continue

| piece | what it is for | what it does |
|---|---|---|
| Magnet | finish an order now | pulls the items still missing from the leftmost order: open fronts first, then deeper items, then covered cells |
| Shuffle | turn a shelf whose fronts nobody wants into one whose fronts are wanted | deals every open cell again (both sides; not covered cells, not the cell under an armed rocket): each cell keeps its number of items, what the orders on screen still miss comes to the fronts first (the side in view first), the rest is random |
| Bag | empty the tray | moves the waiting items into the bag; they take no place and still go to orders of their kind |
| Extra tray place | one more chance before losing | a rewarded video opens one more place for this run, twice at most |
| Continue | after a full tray | the tray is swept into the bag and play goes on |

**No booster that only opens paper and ice.** The first version had a Hammer that opened the busiest row; the owner asked whether the middle booster was the wrong tool, and it was: a tap next to a cover opens it anyway, and the pressure of this kind of game is the tray, not the covers. A booster must answer the tray: finish an order (Magnet), bring wanted items forward (Shuffle), or empty the tray (Bag). Opening a row stays as the Magic Box's effect inside a level.

A level is never tuned to need a booster: the tiers are measured without them. Hard and super hard levels are where players use them.

## 5. Labels

`kind` `hard` and `boss` (super hard) are labels and rewards. A labelled level stands above the levels around it by its measure; a label is never put on a level to make it look harder.

## 6. No obstacle for its own sake

Before adding an obstacle to a level, say what it takes away from the player: a front, a view, or a free order of moves. If the answer is "nothing on this shelf", leave it out. An obstacle the player opens without thinking is noise (owner: 「我无脑地点它就解开了」). Since 2026-12-23 this is measured: every obstacle of a level causes a key step, or it is not there (README "Key steps").
