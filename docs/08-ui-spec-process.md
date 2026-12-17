# 08 UI spec process

Goal: no "built it, then found it ugly or awkward". Screens the scaffold already has (`docs/09` §5-9) need no spec as long as they keep the scaffold layout (only background, icon art, theme colour and copy change); **changing their layout needs a mockup like a new screen**. **Screens a new game adds** (new board, new popup, new page) get a spec before code and a checklist review after.

## 1. Flow (every screen)

1. **Mockup / spec**: `docs/ux/<screen>.md` per §2. Claude first studies 3+ games of the genre and writes "reference conclusions" (structure and principles only, never their visuals). **Every page, new or changed, gets a mockup picture** (Codex Luna concept, `docs/03` §5) saved as `docs/ux/img/concept-<screen>.jpg`; new art for it (backgrounds, buttons, pieces, icons) is shown as a labelled sheet of the candidates side by side.
2. **Owner confirms** ("定版") the picture. No UI code, no commit or push of the art before that (owner 2026-12-17: 「所有页面做之前必须先做图确认」). Picking a direction in a question is not approval of the finished pictures.
3. **Shell**: fake data, clickable, animated, following `docs/09`, only `ui/kit.ts` / `ui/glass.ts` parts.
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
9. Same style as the other screens, only kit / glass parts?
10. No hard-coded copy or magic numbers?
11. Features are full pages (tab page or sub-page with a back key), not popups? Popups only for one-shot things (daily gift, confirm, claim).
12. The watch-ad reward button is the biggest, top-most, the only pulsing element? On the win screen "watch ad to double" sits above "Next"?
13. Scroll lists run to the bottom screen edge (visible scrolling behind the tab bar), not cut mid-screen? Wide rows, not tall narrow cards?
14. Balanced: not crowded top half with an empty bottom half?
15. Titles straight (text on a kit plate or no plate), never arched or on ribbons?
16. Selected / in-use state is subtle (green ring + white check badge), no "In use" text, no separate "Use" button; tapping the card equips it?

## 4. Spec index

New screens go in `docs/ux/` and are listed here:

| Screen | File | Status |
|---|---|---|
| (example) board | `docs/ux/board.md` | to confirm |
| Home, tab bar, daily gift / free gift / market, shop, leaderboard, profile (scaffold) | `docs/09` §5-7 | Final (moved from Animal Out 2026-12-10, accepted there page by page on a device); new games change only backgrounds, icons, copy |
