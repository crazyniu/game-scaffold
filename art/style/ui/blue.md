# UI style `blue` (the scaffold's own, default)

The code base draws this look; a new game only swaps pictures. References: [`blue/home.jpg`](blue/home.jpg) (home, no tab bar), [`blue/levels.jpg`](blue/levels.jpg) (chapter list and chapter page, approved 2026-12-18).

## Look

- Background: an AI-painted scene, calm in the middle (`ui/bg/home.jpg`, `page.jpg`, `chapter_<n>.jpg`); the scaffold's placeholder is a blue sky.
- Panels: dark see-through navy frosted glass (`ui/glass.ts`), rounded corners, no rim.
- Keys: blue square back key with a white arrow; round dark frosted keys with a colour icon for home shortcuts.
- Buttons: flat solid colour faces with a darker lip (`tools/art/flat_skin.py`): green forward, gold reward, blue quiet, red leave, grey off.
- Titles: chunky white rounded letters with a dark navy outline, nothing behind them.
- Level keys: flat green discs with a white check (done), a gold disc one size up with a glow (current), dark navy discs with a small pale lock (locked).

| Name | Hex | Used for |
|---|---|---|
| Sky blue | `#3F8FE0` → `#2B6FD0` | Placeholder background |
| Glass navy | `#14284A` at 70% | Panels, bands on pictures, locked keys |
| Green | `#3CC62B` (lip `#268F1B`) | Forward buttons, done keys and checks |
| Gold | `#FFC531` | Rewards, the current level, progress fill |
| Blue | `#3F8DFF` (lip `#1E55C4`) | Back key, quiet buttons |
| White | `#FFFFFF` | Titles and labels (navy outline) |

## Style block (for new icons, backgrounds and chapter paintings)

```
Bright cheerful casual mobile game art. Soft painted scenery with simple readable shapes, calm and uncluttered in the middle, saturated sky blue, fresh greens and warm sand. Icons: one object each, chunky rounded shapes, a soft dark outline, flat matte colour with gentle shading. Matte: NO gloss, NO white highlight band, NO shine spots, NO ribbon banners, NO text unless asked.
```
