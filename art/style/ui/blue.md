# UI style `blue` (the scaffold's own, default)

The code base draws this look; a new game only swaps pictures. References: [`blue/home.jpg`](blue/home.jpg) (home), [`blue/levels.jpg`](blue/levels.jpg) (chapter list, chapter page), both from the web build of 2026-12-22 with the scaffold's placeholder pictures.

## Look

- Background: an AI-painted place, small and simple, in softer colours, always sharp (`ui/bg/home.jpg`, `chapter_<n>.jpg`); the scaffold's placeholder is a sky over a meadow with three houses.
- Boards: cream with a darker lip (`boardPanel` in `ui/parts.ts`), one material for pills, panels, cards, popups and the chapter bar; pale blue cells inside; navy text.
- Keys: blue square Settings and Back keys with a white sign, red Close. Shortcuts: matte colour toys without a plate, name under each.
- Buttons: flat solid colour faces with a darker lip (`tools/art/flat_skin.py`): green forward, gold reward, blue quiet, cream with a blue edge for the second choice, red leave; grey only for what cannot be pressed.
- Titles: chunky white rounded letters with a dark navy outline on the scene, navy on a board; nothing behind them.
- Level keys: flat green discs with a white check (done), an orange disc one size up (current), pale discs with a small padlock (not reached).

| Name | Hex | Used for |
|---|---|---|
| Sky, meadow | `#A0DAFE`, `#A4E08A` → `#8CD070` | Placeholder background |
| Cream | `#FFF4DC` | Boards, pills, chapter bar |
| Navy | `#1C3A66` | Text on boards, a chapter not reached |
| Pale blue | `#D5E9F7` | Cells on boards, keys not reached |
| Orange | `#FF7A3D` | Play, the current level and chapter |
| Green | `#3CC62B` (lip `#268F1B`) | Forward buttons, done keys and checks |
| Gold | `#FFC531` | Rewards, progress fill |
| Blue | `#3F8DFF` (lip `#1E55C4`) | Settings and Back, quiet buttons, edge of the cream key |
| White | `#FFFFFF` | Titles and names on the scene (navy outline) |

## Style block (for new icons, backgrounds and chapter paintings)

```
Bright cheerful casual mobile game art. Soft painted scenery with simple readable shapes, calm and uncluttered in the middle, saturated sky blue, fresh greens and warm sand. Icons: one object each, chunky rounded shapes, no outline, flat matte colour with gentle shading. Matte: NO gloss, NO white highlight band, NO shine spots, NO ribbon banners, NO text unless asked.
```
