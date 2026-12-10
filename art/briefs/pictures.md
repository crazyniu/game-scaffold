# Progress pictures (scaffold #28)

- Use: progress pictures (`client/assets/resources/ui/picture/<id>.jpg`), 4:5, shipped at 720 x 900 JPG q85, cut into a 4 x 5 grid in the game (one piece per cleared level).
- Model: Codex Luna low (`art/raw/pictures/gen.sh`, two runs each, best picked by eye). No style anchor attached (the scaffold has none yet); a game attaches its `art/style/anchor.png`.
- Rules for the prompt: full-bleed, main subject roughly centred, small details spread over the whole image (no empty tiles), no text, original animals only, one dominant colour family per picture (matches the chapter colours p1 blue/green, p2 green, p3 orange, p4 purple, p5 pink, p6 teal).
- Scenes: p1 sunny meadow picnic with a windmill · p2 forest clearing with mushrooms, fox and hedgehog · p3 sunset beach with lighthouse, crab and seal · p4 purple night hilltop castle, owl and cat stargazing · p5 pink candy garden, bear and piglet baking · p6 teal reef, turtle, octopus, treasure chest.
- Prompt (scene filled in per picture): see `art/raw/pictures/gen.sh` in the worktree that made them; the full text is kept below.

> A cheerful cozy cartoon illustration for a casual mobile puzzle game's collectible picture. Portrait 4:5 framing (1024 wide x 1280 tall). Scene: <scene>. Style: soft rounded shapes, chunky clean outlines, bright saturated colours, gentle soft shading, storybook feel, lots of small charming details spread evenly over the whole image so every part of the picture has something to look at (the picture will be cut into a 4x5 grid of tiles, so no large empty areas and the main subject roughly centred). Full-bleed, edge to edge, no border, no frame. No text, no letters, no numbers, no watermark, no logo, no UI. Do not reference any existing game, film or cartoon characters; all characters are original simple cute animals. Use your image generation tool. Reply with only the saved file path.

Each game replaces these with its own world (same rules), one per chapter.

## Tab icon `ui/clay/ic_pictures.png` (2026-12-10)

Gallery tab of the default five-tab bar. Codex Luna low, three runs with `--image ui/clay/ic_rank.png --image ui/clay/ic_levels.png`
as the style reference, picked run 2; white background cut out by flood fill from the edges, 240 x 240, then `./run.sh art-compress`.
Script and runs in `art/raw/tab_pictures/gen.sh` (gitignored). Prompt: one glossy clay/toy-style icon of a tilted golden wooden
picture frame holding a bright jigsaw landscape (hill, sky, sun) with one piece lifted out at the top right; plain white background,
centred at ~85%, no text.
