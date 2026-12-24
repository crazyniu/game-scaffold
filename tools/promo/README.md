# tools/promo: promo video scripts

Flow and rules: `docs/14-promo-videos.md`. These scripts are a copy of the set on the Mac's external drive `/Volumes/Lexar/游戏素材/_shared/tools/promo/` (moved into the scaffold 2026-12-10) and run on the Mac (needs `/opt/homebrew/opt/ffmpeg-full`, Google Chrome, Python 3 + Pillow). **The drive copy is the master**: the promo bot ("推广视频") uses it; change both together.

The repo is public, so no keys, account IDs or LAN addresses here: the Zernio config is read from the drive, and the LAN share address comes from the `LAN_SHARE` environment variable.

| File | Purpose |
|---|---|
| `rec_web.sh` | Records the built web version level by level: local server, throwaway Chrome without a window, robot play (or `AUTOPLAY=0` + `ACTIONS` to tap boosters at set times), 1080x1920 with sound. Calls `../record/rec.mjs` |
| `../record/rec.mjs` | Records the canvas and game audio through the Chrome debug port (also used by `./run.sh record`) |
| `sheet.sh` | Frame contact sheet of a video: pick timestamps, spot errors and ad placeholder bars |
| `promo_build.py` | Editor: renders a 9:16 video from an edit-list JSON (format documented at the top) |
| `r2_upload_worker.js` | Temporary Worker template for uploading videos to R2 (new token each time, delete after upload) |
| `zernio/zn.py` | Zernio scheduled publishing: push / status / failed / now / replace / relink |
| `batch/` | Scripts for one batch (the 2026-12 five-game batch): `plan2.py`, `plan3.py` plan cuts and clips, `mkpools3.py` + `pools3.json` clip pools, `caps2.py` + `caps2.json` caption images, `gen_copy3.py` copy and schedule. For a new batch copy to `b<N>/` on the drive and edit |
| `examples/` | Example scripts for recording, batch rendering, redos, uploads |
