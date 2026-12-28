# Store screenshot briefs (scene first, headline second)

How Animal Out made its store images (2026-12-08/09) and how every game does it now. Rules in `docs/10` section 6.

1. **Scenes without text.** `./store/gen.sh [name…]` asks Codex (`gpt-5.6-luna`, effort `low`, like all art; owner 2026-12-14: never Astra) to paint one spectacular in-game moment per file. Luna copies the brief and does not look at its output, so write the composition into the brief, run it 2-3 times (delete the JPEG and rerun) and pick the best yourself. Raw output goes to `art/raw/store/scenes/` (not committed); the chosen picture is saved as JPEG in `store/scenes/` (committed). Files that already exist are skipped; delete one to redraw it.
2. **Headlines drawn by AI, on their own.** `python3 tools/store/headlines.py <folder> en` writes the briefs of the headline sheets from `store/captions.csv`; Luna draws them on a transparent ground, `tools/store/poster.py` puts them onto the scenes. English first; once the owner approves it, the other languages with the English sheet as reference (`docs/13` §2.1). The older way, only for a scene without calm ground at the top: `./store/caption.sh en` paints the English headline from `store/captions.csv` onto each scene. Once the owner approves the English set, `./store/caption.sh <lang>` does every other language using the English picture as a second reference, so only the words change. Output: `store/captioned/<lang>/<pos>.jpg`. Check every picture by eye; AI misspells foreign scripts, so delete and rerun the bad ones.
3. **Export and check.** `python3 tools/store/export.py` crops and scales to each store size into `store/images/` (not committed); then `python3 tools/store/sheet.py` and look at every picture of every language (`docs/13` §3). Google Play's 9:16 shows only the top ~82% of these tall pictures: keep the subject out of the bottom 20%, or list the picture in `store/keep.json`.

For the headline the upper fifth of a scene is plain sky with nothing in it; `store/poster.json` says where it ends.

Files here:
- `common.txt`: added to every brief. What the game looks like (rough layout only), the only characters and props allowed, the art style (push it flashy), and **no text anywhere**.
- `shot_1.txt` … `shot_6.txt`: one portrait screenshot each. One selling point per picture: the core tap, a special mechanic, a big combo or reward moment, collection or skins, a satisfying win.
- `feature.txt`: the Google Play feature graphic (2:1 landscape, no text).

Reference image: only our own `store/refs/ref_game.jpg` (a phone screenshot of a level). Never give Codex another game's picture; peers' screenshots are for ideas only (hard rule 1).
Lessons from Animal Out: text-free scenes plus AI-drawn headlines beat screenshots and hand-placed text; keep the headline below the top 10% (status bar and camera cutout) and inside the central 88%; the first screenshot is the one that explains the game best, not necessarily `shot_1`.
