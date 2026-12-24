# 14 Promo videos (recording, social shorts, store videos, Zernio scheduling)

For every game. Written up 2026-12-09/10 after 200+ videos for five games (Bubble Fish Rescue, Flower Sort, Animal Out, Bird Sort Puzzle, Hungry Birds). Scripts: `tools/promo/`.

**Who does it**: the Orca bot "推广视频" (promo video) does this work (lives on the Linux dev machine, drives the Mac through Orca). When the owner asks for videos, hand it over (`orca orchestration send --to bot:推广视频 …`); do it yourself only when the owner asks you directly.

**What it follows**: the manual on the Mac's external drive, `/Volumes/Lexar/游戏素材/_shared/tools/promo/视频推广手册.md` (flow) and `制作经验.md` (pitfalls), re-read for every job. This doc and `tools/promo/` are a copy of the same material moved into the scaffold:
- when the flow changes, change both;
- for scripts the drive copy is the master; the scaffold copy has account details removed (keep it that way, though the repo is private since 2026-12-14).

## 0. Two kinds of video

| | Social shorts | Store videos |
|---|---|---|
| Where | TikTok, Instagram Reels, YouTube Shorts, Facebook Reels | App Store app preview, Google Play promo video |
| Picture | Real robot-play recordings cut together (skins, booster effects, level-clear moments), captions and end card | **Pure animation**: AI-drawn scenes + motion + English voice-over, **no recordings** (owner 2026-12-09) |
| Size | 9:16 only, 1080x1920 | Google Play / YouTube 1080x1920; App Store 886x1920 |
| Length | 15-20 s | 15-30 s (Apple max 30 s) |
| Language | English | English only |
| Count | Owner says each time: which games, how many, how many per day | Whichever game the owner names, one per game (two sizes) |
| Publishing | Zernio scheduled auto-posting (`tools/promo/zernio/zn.py`) | Uploaded to the stores with the next version (manual submission) |

- **No scheduled jobs**: everything is on request. Typical asks:
  - "Make N social videos for game XX, M per day, schedule with Zernio"
  - "Make the store video for game XX"
- **Defaults when unspecified**: start tomorrow, 1 per day; two per day for the same game at least 4 hours apart; all four platforms. Ask once if the game name, count or platforms don't add up.
- **One video goes to all four platforms**: no per-platform versions; only titles and copy differ per platform.

## 1. Where things live (Mac external drive)

```
/Volumes/Lexar/游戏素材/
  <game>/raw/<batch>/        raw recordings (~50 s, 1080x1920, with sound)
  <game>/clips/              picked short clips, names describe content (L120_skin6_winter_clear.mp4)
  <game>/overlays/<batch>/   caption images, end cards
  <game>/audio/              bgm.mp3, pop_1.wav (copied from the game's assets)
  <game>/推广视频/<YYYY-MM-DD>/  final videos <name>_<MMDD>.mp4 (second one gets b) + 发布文案.md (post copy)
  <game>/成片_<date>/         store videos with their scripts, AI images, voice-over
  _shared/tools/promo/       tools (working copy of this doc's scripts), b<N>/ scripts and schedule per batch
  _shared/密钥/              Zernio keys and account config (never in any repo, never printed)
```

- The desktop copy is only for the owner to look at.
- Intermediate files under `/tmp` can be deleted; save reusable ones on the drive first.
- Next time for the same game, check existing material on the drive first; if it's enough, don't re-record or redraw.

## 2. Recording

### 2.1 The game must be recordable by the robot

Built into the scaffold (`services/launch.ts`, `devtools/autoPlay.ts`). URL parameters for test and web builds:

| Parameter | Effect |
|---|---|
| `autoplay=1&level=N` | Enter level N, robot plays, continues after each win |
| `play=1&level=N` | Enter level N without the robot (for booster effects) |
| `lang=en` | Language |
| `real=1` | Use the real save (no maxed resources) |
| `fast=1` | Robot taps faster than normal |

- If the game has skins, themes, scenery or other looks, **add parameters so recordings can switch them directly** (Animal Out `skin=<index|skin id,…>`, `farm=<farm>`), even if not unlocked. The best promo footage is the same level recorded in different looks.
- A new game's robot must reach late levels; if there is no robot play, tell the owner instead of forcing it.

### 2.2 Recording one game: `./run.sh record`

```bash
./run.sh record <level> [seconds] [lang] [slow] [ads] [serve]   # e.g. ./run.sh record 12 60 es
```

- Starts its own server and a Chrome without a window, muted, with a throwaway profile (fresh save), robot plays from that level, records picture and game audio to a 1080x1920 mp4 under `recordings/` (not committed).
- Afterwards it closes both processes it started and deletes the throwaway profile.
- The script is `tools/record/rec.mjs`; it records the canvas itself through the Chrome debug port, so output is 1080x1920 with sound although no window is there.

### 2.3 Batch recording, several games: `tools/promo/rec_web.sh`

```bash
tools/promo/rec_web.sh <web-mobile build dir> <output dir> "<level list>" <seconds> "<extra params, e.g. real=1&fast=1>"
AUTOPLAY=0 ACTIONS='[[4,270,900],[10,175,900]]' tools/promo/rec_web.sh …   # no robot, tap boosters at set times
```

- Records an already-built web version level by level, output `<output dir>/L<N>_<time>.mp4`.
- `ACTIONS` is `[[seconds, x, y], …]`, coordinates on a 540x960 page. For booster effects; **the final video keeps only the moment the booster takes effect, not the tapping**.
- Booster taps are often refused during robot play (animation running); record boosters with `AUTOPLAY=0`.
- A real save shows new-mechanic cards and first-booster tutorials at the start; dismiss them first, or leave out `real=1`.
- On the Mac record one game at a time, ~1 minute per level, in the background.

### 2.4 This is not testing

Recording uses the web build to produce footage. Testing also starts on the web build; the Android phone only for phone-only checks (`CLAUDE.md` hard rule 15).

### 2.5 Always check the contact sheet

`tools/promo/sheet.sh <video> <output image> [interval seconds]` makes a frame grid. Check each level for:
- error overlays, simulated interstitial ads;
- **a grey "Banner bn_result" ad placeholder bar at the bottom of the result page**: the web build shows it; it must never appear in a final video; crop it or cut before it appears (on 2026-12-10, 7 scheduled videos carried it and were redone);
- the second the level clears, the seconds of the best moments;
- levels not cleared within 50 s are not used for endings. In Animal Out the field stays empty ~2 s after the last animals leave before GREAT appears.

## 3. Social shorts

### 3.1 Structure (15-20 s)

1. **0-3 s hook**: the messiest, fullest level, with a question caption, e.g. "Can you get them all out?".
2. **Gameplay**: tap -> instant feedback.
3. **Selling point**: one is enough (Animal Out: same level, same moment, six farms switching every 0.75 s, "Pick your farm!").
4. **Getting harder**: "Levels get trickier!" over a harder level.
5. **Clear**: the clearing moment plus the win screen, empty field at most 1 s.
6. **End card 3.6 s**: game logo or name (mandatory), Play Now button, `littlejoy.dev` URL bar, **"Link in profile!"** (works on all four platforms; the most important line of the video).

### 3.2 Avoid duplicate detection: new cut style every video (first principle)

Platforms suppress look-alike videos (owner 2026-12-09: no two videos the same, or they get flagged as duplicates).

- Same game, same day: different cut styles; several games on the same day: all different too; a style used twice within two weeks gets a different set of clips.
- Captions, transitions, grading, end-card style and closing line of the copy change too.
- Current styles (`plan2.py`, `plan3.py` of the newest `b<N>/` on the drive rotate by `(day + 3 × game index) mod 7`):

| Code | Style |
|---|---|
| N | Native fast cuts: bold white captions with black outline, hard cuts, punchier grading |
| K | Card picture-in-picture: footage shrunk into a white-bordered card over a blurred copy, slide-up transitions |
| P | Booster close-ups: only the moment boosters take effect, push-in, white-flash transitions |
| T | Ending first: open on the clear, then black to the start "…but how did we get here?" |
| L | Level comparison: Level 12 vs 60 vs 150, a level badge per segment |
| C | Calm slow: two long takes at real speed, soft captions, warm grade, slow dissolves |
| H | Timed challenge: one long take with a countdown bar that ends exactly on the clear, then "Too easy?" (games with skins use S instead: switch skins and scenery) |
| V | Split EASY vs HARD: early level on top, late level below |
| R | TOP 3 countdown: three best moments, horizontal slide transitions |

- Games with skins and boosters show skins and booster effects (effects only, not the tapping); captions never mention anything not on screen.
- The `zoomin` transition flashes a solid frame; don't use it.

### 3.3 Editor `tools/promo/promo_build.py`

```bash
python3 tools/promo/promo_build.py <edit list.json> < /dev/null
```

- The edit-list format is at the top of the script: per segment the source, start, length, speed, caption, transition; optional `zoom` push-in, `layout: card` PiP, `timer` countdown bar, `split` top/bottom, whole-video `grade`, overlays with `x` / `to` / `pop`.
- Output goes to `<game>/推广视频/<today>/`; the check sheet is at `/tmp/promo_build/<game>/<name>/sheet.jpg`. When several games render at once, temp dirs are per game (the script does this).
- Clips without sound get the background music automatically.

### 3.4 Captions and end cards

- **Captions are drawn with PIL** (`caps2.py` in the batch folder, text in `caps2.json`, fonts Lilita One, Inter Black, Nunito), no Codex needed each time; white text on light backgrounds gets a thin dark outline.
- Each game has a fixed caption colour set from its main colour.
- End cards can be drawn by Codex (Luna) after an existing end card: game logo (`art/approved/logo` or the store icon) + Play button + littlejoy.dev.
- When Luna draws transparent images, check they are really transparent (it sometimes draws a fake checkerboard); set alpha >= 248 to 255, then trim the empty border.

### 3.5 Safe areas

- About 320 px at the bottom and 120 px on the right are covered by platform buttons and captions; no text there.
- Caption centres stay between y 300-1500 and avoid the game's top info bar (each game sets a height in `CFG` in `plan2.py`).

### 3.6 Sound

- Use the game sound from the recording; sped-up segments get sped-up sound.
- After rendering, measure loudness second by second (ffmpeg `volumedetect`); no silent stretches like -91 dB; only the last half second may be silent. Normalise the whole video to -14 LUFS.

### 3.7 Checks after rendering (every video)

- 1080x1920, correct length;
- the ending really reaches the win screen;
- no solid-colour flash at transitions;
- no errors, ad overlays or ad placeholder bars;
- no silent stretches.

State truthfully in the delivery note which checks were done; if it was never played on a phone, say so.

## 4. Copy and links

- **Write each platform separately**, always with the real store name (e.g. "Animal Out: Jam Puzzle") and genre words (`docs/17`). No keyword stuffing, no claims the game can't back, no competitors.
  - **TikTok**: one or two sentences + `👉 Link in profile! 🎮` + 3-5 hashtags; post labelled as promoting own brand (brand_organic, added by `zn.py`).
  - **Instagram Reels**: two or three sentences + `👉 Link in profile! 🎮` + 3-5 hashtags.
  - **YouTube Shorts**: title at most 100 characters with `#Shorts`; description contains `▶️ Play free 👉 https://littlejoy.dev/yt/<video name>`.
  - **Facebook Reels**: uses the Instagram copy; `zn.py` replaces "Link in profile!" with `▶️ Play free 👉 https://littlejoy.dev/fb/<video name>`.
- **Links are always website short links** (owner 2026-12-10): they add tracking parameters and redirect to the website download page `/apps/` (which links to the Google Play and App Store developer pages).
  - In posts use the per-video form: `littlejoy.dev/yt/<video name>`, `/fb/<video name>`, video name lower-case (e.g. `animalout_1224b`).
  - Profile (bio) links use the bare form: `littlejoy.dev/tk`, `/ig`, `/yt`, `/fb`, recorded as `bio` in analytics.
  - Never long `littlejoy.dev/apps/?utm_…` URLs, never a single game's store link.
- Put eye-catching emoji next to links and calls to action.
- Also save the copy to `推广视频/<date>/发布文案.md` with publish times and platforms.

## 5. Upload and scheduling

### 5.1 Put the video at a public URL (Cloudflare R2)

Zernio needs a public video URL: upload to R2 bucket `littlejoy-media`, URL `https://media.littlejoy.dev/social/<lower-case name>.mp4`.

1. Deploy a temporary upload Worker `media-upload-tmp` with the Cloudflare MCP, template `tools/promo/r2_upload_worker.js`: R2 binding, a **freshly generated** random token in a request header, file names must match `^social/[a-z0-9_-]+\.mp4$`.
2. On the Mac `curl -X PUT` each file (`curl -fsS -X PUT -H "x-token: $TOKEN" --data-binary @<file>.mp4 https://<worker>/social/<name>.mp4`; the header's name is in the Worker template).
3. Check every public URL returns 200; re-upload any missing.
4. **Delete the Worker.**

To replace the file of a scheduled video use a new file name (`<name>_v2.mp4`) to avoid stale caches.

### 5.2 Zernio (https://zernio.com)

Two free accounts, two platforms each:

| Account | Platforms | Note |
|---|---|---|
| 1 | Instagram + Facebook page | FB 3 minutes after IG |
| 2 | TikTok + YouTube | |

- Keys and account IDs are on the drive in `_shared/密钥/`; never commit, print or share them. The scaffold's `tools/promo/zernio/zn.py` reads `$ZERNIO_CONF` (default `_shared/密钥/zernio.json`); format at the top of the script.
- The schedule JSON is generated by `gen_copy3.py` of the batch folder, one entry per platform: `key` (`<video name>/<platform>`), `dueAt` (with +08:00), `video`, `input.text`; YouTube also has `input.metadata.youtube.title`.

```bash
python3 zn.py push <schedule.json> [--dry]       # create posts not yet created (re-runnable; --dry only counts)
python3 zn.py status                            # per account: scheduled / published / failed, last scheduled date
python3 zn.py failed [hours]                    # recently failed posts and the platform's reason
python3 zn.py now <schedule.json> <video name>  # publish one immediately (testing)
python3 zn.py replace <schedule.json> <video name> <new url>   # swap the file of a scheduled video
python3 zn.py relink <schedule.json> [--dry]    # replace long links with short links and recreate the unpublished posts whose text changed
```

State is kept in `zernio_state.json` (`$ZERNIO_STATE_DIR`, default next to the script), log in `zernio.log`.

### 5.3 Timing rules and platform limits

- Posts per game per day as the owner says; same game same day at least 4 hours apart; one video's platforms a few minutes apart.
- Spread between 7:00 and 23:00, with jitter on the minutes.
- TikTok at most 15 per day across all games (TikTok allows 15 per 24 h; extra slides to the next day); Facebook 30 per 24 h.
- The same content cannot go to the same account twice within 24 h (409).
- Zernio: 60 requests per minute and 25 posts per hour per account.
- Platform throttling, bans, exhausted quota: stop and report.
- Buffer is retired (2026-12-10; the free plan held only 10 queued posts).

## 6. Batches (e.g. several games, N videos, M per day from a date)

1. **Current state**: `zn.py status` shows how far the schedule runs; avoid overlapping it.
2. **Record more footage** if short: 4-6 levels per game (early, mid and late; avoid levels used in the last batch) into `<game>/raw/r<N>/`; games with skins use a different set per level. Check contact sheets (§2.5).
3. **Batch folder**: on the drive, copy the newest `_shared/tools/promo/b<N>/` to `b<N+1>/` (plans, clip pools, captions and copy belong to single games and batches, so they live only there, not in the scaffold):
   - `plan2.py`, `plan3.py`: change `DATES`, `ORDER` (this batch's dates and games); a new game gets a `CFG` entry (store name, keywords, hashtags, one-line gameplay, caption height, end-card CTA position);
   - `mkpools3.py` rewrites the clip pool `pools3.json`: source and chosen seconds per clip; ending clips end ~1 s after the win card appears;
   - `caps2.json` gets new captions (6-10 new lines per game, none from the last batch), `python3 caps2.py caps` renders them;
   - `gen_copy3.py`: dates, publish times, closing lines; outputs `schedule_<start date>.json` and each post's copy.
4. **Render**: one `promo_build.py` run per edit list, whole batch under `nohup` in the background (the batch folder's build script), ~15 minutes for 70 videos.
5. **Self-check**: each video per §3.7; redo only that one.
6. **Deliver and upload**: copy texts into each date folder, a desktop copy at `~/Desktop/推广视频_<game>_<from>至<to>/`, upload to R2 (§5.1).
7. **Schedule**: `zn.py push … --dry` first, then for real; `zn.py status` confirms the last day.
8. **Report**: which dates, how many, each video's style, desktop folder, last scheduled day, any redos or skips.

## 7. A new game's first social videos

1. From the game repo's CLAUDE.md and game.json: full store name, package, one-line gameplay, boosters and skins, how to build the web version, recording parameters (§2.1).
2. On the drive create `/Volumes/Lexar/游戏素材/<codename>/` with raw, overlays, audio, 推广视频; put the game's background music and tap sound in `audio/`.
3. Build a web version for recording only (separate worktree, never switch branches in the game's main checkout), record 6-8 levels (early, mid, late, ~50 s each), check contact sheets.
4. Add the game to `CFG` in `plan2.py`, a caption colour set in `caps2.py`, draw the end card.
5. **Make one sample first** on the desktop, check it per §3.7, then batch.

## 8. Store videos (pure animation)

Owner 2026-12-09: store videos contain no recordings; animation showing the game's features (themes, farms, animal skins), images made by AI; Apple gets pure animation too, and a rejection is acceptable (possible under 2.3.4); English version only.

- Reference: Animal Out's `/Volumes/Lexar/游戏素材/animalout/成片_2026-12-09/商店宣传片_动画/` (`AppStore_886x1920_en.mp4`, `GooglePlay_1080x1920_en.mp4`), scripts in `制作脚本/` in the same folder:
  - `anim.py <width> <output>`: width 886 for the App Store preview, 1080 for Google Play / YouTube, height 1920 for both;
  - `make.py`: small frame-based editor (Img / Clip / Fn segments + Ov overlays + Snd sound);
  - `parts.py` logo and buttons, `txt.py` text;
  - `ai/*.png`: Codex storyboard images, prompts in the matching `.txt`, two per shot, pick one;
  - `vo2/*.mp3`: English voice-over.
- **For another game**: copy `制作脚本/` -> Codex draws 5-6 scenes with this game's themes and characters (layout fixed in the prompt) -> edit the shot list and captions in `anim.py` -> regenerate the voice-over -> render both sizes -> save to `<game>/成片_<date>/商店宣传片_动画/`, desktop copy for the owner.
- **Voice-over**: Microsoft TTS `en-US-AvaNeural` female voice. `pip install edge-tts`, then `edge-tts --voice en-US-AvaNeural --text "..." --write-media N.mp3`, one file per line.
- **Specs and upload**:
  - App Store preview 886x1920 (6.9"), 15-30 s;
  - Google Play promo video goes to YouTube first, then the link goes into the store listing;
  - submitted with the next version, no standalone listing change.
- Store screenshots are not covered here; see `docs/13`.

## 9. Measuring

- Google Analytics on littlejoy.dev: source, medium and campaign map to platform and video name; the `store_click` event records which store was clicked.
- Profile-link visits have campaign `bio`.

## 10. Mac pitfalls

- Commands in a Mac terminal must not use `set -e`: one error and the whole terminal exits.
- No `pkill -f` (it kills your own shell too); stop by port or PID.
- ffmpeg in loops always gets `-nostdin` (or `< /dev/null`), or it eats the next queued terminal command.
- Save long scripts as files first (LAN share or the drive) and run them; don't paste long commands into the terminal; jobs over a few minutes use `nohup … > log 2>&1 &`.
- Web consoles such as Google Analytics and Zernio: Orca's browser on the Mac, in the owner's signed-in tab (`docs/05` §9); no Chrome window. A page that asks for a sign-in goes to the owner.
