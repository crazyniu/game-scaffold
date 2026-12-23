# 08 UI spec process

Goal: no "built it, then found it ugly or awkward". Screens the scaffold already has (`docs/09` §5-9) need no spec as long as they keep the scaffold layout (only background, icon art, theme colour and copy change); **changing their layout needs a mockup like a new screen**. **Screens a new game adds** (new board, new popup, new page) get a spec before code and a checklist review after.

## 1. Flow (every screen)

1. **Mockup / spec**: `docs/ux/<screen>.md` per §2. Claude first studies 3+ games of the genre and writes "reference conclusions" (structure and principles only, never their visuals). **Every page, new or changed, gets a mockup picture** (Codex Luna concept, `docs/03` §5) saved as `docs/ux/img/concept-<screen>.jpg`; new art for it (backgrounds, buttons, pieces, icons) is shown as a labelled sheet of the candidates side by side.
2. **Owner confirms** ("定版") the picture. No UI code, no commit or push of the art before that (owner 2026-12-17: 「所有页面做之前必须先做图确认」). Picking a direction in a question is not approval of the finished pictures.
   - **A new obstacle, sign or lesson picture is first shown to three fresh agents**, one picture of the level each and no explanation: "What do you see? What is this piece? What would you do?" Write their words down beside the picture. If one of the three reads it wrongly, change the picture, not the lesson text. This comes before the owner sees it and before any code.
3. **Shell**: fake data, clickable, animated, following `docs/09`, only `ui/kit.ts` / `ui/keys.ts` / `ui/parts.ts` parts.
4. **Review**: Claude screenshots on the web build (the Android phone only for safe area / device-specific layout), walks the §3 checklist, writes results in the PR; owner accepts.
5. **Wire logic**: only after acceptance.

## 2. Spec template

- **Player goal**: the one thing the player wants on this screen (only one).
- **Hierarchy**: 1 primary action; at most 3 secondary; the rest is information. Relative size and position of each.
- **Layout**: 750x1334 design, safe areas (notch, gesture bar), thumb zone (lower half).
- **States**: default, locked, red dot, loading, error, empty.
- **Motion**: one line each for enter, idle, tap feedback; skippable.
- **Copy**: keys and every language, written the way casual games in that language say it, not word-for-word (e.g. Lucky Box, booster, Level Failed / Out of moves). Short; buttons say the action or result; one word per concept everywhere (design words like "skill", "tray" become "booster", "slots" for players).
- **Reference conclusions**: how the genre does it, what we take, what we don't.
- **Acceptance**: 3-5 checkable sentences.

## 3. Review checklist

1. Primary action obvious within 3 seconds?
2. Primary button in the thumb zone, big enough (height >= 96), the only strongest button on screen?
3. Same-level elements share size, spacing, alignment (multiples of 8, shared center lines)?
4. Text >= 24, good contrast, not eaten by the background? No italic or rotated CJK?
5. Every tap target >= 88x88?
6. Top and bottom clear of safe areas? Nothing under the WeChat capsule? Fits 16:9 short and 4:3 wide screens (`docs/09` §1)?
7. All states done? Locked items say what is missing ("N more levels"), not just a lock icon?
8. Restrained motion: at most 2 idle animations, none competing with the primary button?
9. Same style as the other screens, only `kit` / `keys` / `parts` widgets?
10. No hard-coded copy or magic numbers?
11. Features are full pages (tab page or sub-page with a back key), not popups? Popups only for one-shot things (daily gift, confirm, claim).
12. The watch-ad reward button is the biggest, top-most, the only pulsing element? On the result page it stands in one row with "Next": Next left, the ad key right, same height, no Home key in the row (checked)?
13. Scroll lists run to the bottom screen edge (visible scrolling under the bottom edge), not cut mid-screen? Wide rows, not tall narrow cards?
14. Balanced: not crowded top half with an empty bottom half?
15. Titles straight (text on a kit plate or no plate), never arched or on ribbons?
16. Selected / in-use state is subtle (green ring + white check badge), no "In use" text, no separate "Use" button; tapping the card equips it?

**The fixed layout** (`docs/09` §6, owner 2026-12-22). Places and sizes are checked by script; these a person must look at, at phone size, beside the approved picture:

17. The hero stands out at the first glance: large, strong colours, alone; the place behind is small, simple, in softer colours, near the middle, and **sharp** (no blur, no fog, no fade, not on one single object either)?
18. Only calm ground (sky, water, plain floor) behind every shortcut icon: no window, stripe, crowd or prop?
19. The chapter bar is clearly weaker than Play (flat, quiet, thin line), and Play is the only big strong key?
20. Every shortcut has its name, readable in every language of the game; no word under Settings, Back or Close?
21. Nothing grey that can be pressed; second choices are cream with a coloured edge or the game's second colour?
22. Settings, Back, Close and the coin pill are the same picture and size on home, level page, side pages and popups?
23. The level page and every popup opened from it are in the home's material too (booster bar, badges, hearts)? With a combo running: the strip directly under the coin pill, "+N" beside the pill, neither over the level number, goals or counters (`docs/09` §8)?
24. The whole scene of a level is visible (road, exits, arrows, both edges) for every board size on the narrowest phone; level 1 looked at too?
25. Notch phone, 375 x 667 and tablet looked at; two games side by side can be told apart at a glance?
26. On an iPhone every changed page opened **twice**: nothing round or drawn is missing the second time (`docs/12` §8)?

27. Lesson and hint hand: at every moment the piece, sign or number the lesson is about can be read, nothing of it under the hand (`docs/03` §4.11)?

**After a correction by the owner**: change exactly what was named, leave approved parts alone, and look for the same fault on the other pages and in the other games.

## 4. Spec index

New screens go in `docs/ux/` and are listed here:

| Screen | File | Status |
|---|---|---|
| (example) board | `docs/ux/board.md` | to confirm |
| Home, daily gift / free gift / market, shop, leaderboard, profile (scaffold) | `docs/09` §5-7 | Final (moved from Animal Out 2026-12-10, accepted there page by page on a device); new games change only backgrounds, icons, copy |
