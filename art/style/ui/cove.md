# UI style `cove` (from Tile Cove, 2026-12)

Painted seaside scenery with deep navy panels, teal and gold keys and warm serif titles. References (attach with `--image`): [`cove/home-and-level.jpg`](cove/home-and-level.jpg) (level screen and home), [`cove/levels.jpg`](cove/levels.jpg) (chapter list), [`cove/chapter.jpg`](cove/chapter.jpg) (chapter page), [`cove/popup.jpg`](cove/popup.jpg) (settings popup). They show a lighthouse and sea tiles; copy the style only. **Their buttons and level keys are glossy (white highlight band): the brief asks for the matte version.** Ignore the coin pill on the level pages (none there now).

## Look

- **Scenery**: lush soft painterly 3D-film backgrounds, bright tropical midday, clear turquoise water, white clouds; big simple silhouettes, calm in the middle.
- **Pages**: either full-screen scenery (home, level) or solid deep navy with a faint wave pattern (chapter list, chapter page).
- **Titles**: warm cream serif display letters with a soft dark outline and shadow (the game's own `font/cove`); body text a bold rounded sans.
- **Round keys**: navy face with a white ring and a white symbol (back, settings, pause); booster keys are larger navy discs with the booster's picture and a red count badge.
- **Wide buttons**: big rounded pills: orange-to-gold for the main action (Play, Level N, with a small sailboat icon), teal for the second choice, white bold labels with a dark outline. Matte, flat faces with a darker lip.
- **Chapter cards**: wide paintings with rounded corners and a thin light rim, a dark translucent band across the bottom third (name, "Levels 1–50", progress); the current one has a thick gold rim and a small orange Play button; locked ones are darkened with a white padlock and "Unlocks at level N".
- **Level keys**: teal discs with a cream serif number and a small green check badge (done), an orange disc one size up with a soft glow (current), flat dark navy discs with a dim number and a small padlock (locked).
- **Popups**: a cream panel with a thin gold rim and a navy outer edge, the title in big bold navy letters, a red round close key with a white X at the top right; list rows are cream-white cards with a thin tan border.
- **Coin pill**: dark navy pill, gold star coin at the left, white number, a small gold plus.

| Name | Hex | Used for |
|---|---|---|
| Deep navy | `#0B2B55` | Level pages, panels, locked keys, the tray |
| Night navy | `#06203F` | Bands on pictures, shadows |
| Teal | `#18B5B0` | Done keys, second buttons, settings keys |
| Orange | `#FF8A1E` → gold `#FFC93C` | Main buttons, the current level, current chapter rim |
| Cream | `#FFF0D8` | Titles, popup faces |
| Red | `#E8392A` | Close key, count badges |
| Mint | `#9BF5B4` | "All done" text |

## Style block (paste unchanged into every brief)

```
Art style: premium family casual puzzle game by the sea. Backgrounds are lush soft painterly 3D-animated-film scenery in bright tropical midday light, clear turquoise water and white clouds, big simple readable silhouettes, calm in the middle, no outlines. Level-select pages are solid deep navy #0B2B55 with a very faint wave pattern. Titles are warm cream #FFF0D8 serif display letters with a soft dark outline; other text is a bold rounded sans. Round keys have a navy face, a white ring and a white symbol. The main button is a big rounded pill in orange #FF8A1E to gold #FFC93C with a white bold label; second buttons are teal #18B5B0. Chapter cards are wide paintings with rounded corners and a dark translucent navy band across the bottom third; the current one has a thick gold rim. Level keys: teal discs with a cream number and a small green check (done), a larger orange disc with a soft glow (current), flat dark navy discs with a dim number and a small padlock (locked). Popups are a cream panel with a thin gold rim and a navy title, a red round close key with a white X. All faces flat and matte with a slightly darker lip: NO gloss, NO white highlight band, NO shine spots, NO candy or jelly look, NO ribbon banners, NO tab bar.
```
