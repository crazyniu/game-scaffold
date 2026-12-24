# New-game prompts

For a new game, copy the whole prompt below to the AI (Claude Code, Codex, ...) and replace `<...>` with this game's details. Prompts are for the AI, so they are in English; the AI still replies in Chinese. The repo docs are the single source of truth; the prompt only tells the AI what to read first and which rules must not break.

---

## 1. New game (copy this block)

```text
We are making a new portrait casual mobile game on top of the dev scaffold
https://github.com/crazyniu/game-scaffold. Clone it into a new repo; never edit the scaffold repo itself.

Game
- Name: <English name> / <Chinese name>; store full name: <Name: Subtitle>
- Code name: <lowercase, e.g. candysort>; package / bundle id: <com.xxx.codename>
- One-line gameplay: <e.g. tap a cow and it walks straight ahead; clear the pasture>
- Reference games (genre only, for understanding): <names, or "none">
- Theme and art direction: <e.g. bright cartoon farm, matte clay 3D>
- New repo: <GitHub URL, or "create a private repo under crazyniu">
- Differences from the scaffold: <"none", or e.g. no WeChat build / no wheel>

Read first, in this order: CLAUDE.md, docs/16 (fast path: one agent, four PRs, consoles on day one, three concept
images as my only art sign-off, no device or payment tests), docs/00 (new-game checklist), docs/12 (pitfalls AND sections 10-11:
product/design and collaboration rules decided by the owner), docs/02, docs/09, docs/01. Read the others when you
touch their area; before any store image or store text read docs/13 (store images) and docs/17 (ASO; its first step comes before the theme and name), and before any recording
or promo video read docs/14 (recording, social videos, Zernio publishing, store videos; scripts in tools/promo/). Docs are the single source of truth: change the doc first, then the code, in the same commit.

How to work
1. Clone, set the new remote, run `cd client && npm ci && cd .. && ./run.sh check` to confirm the scaffold is green.
   Then FIRST create the checklist issue: `./run.sh setup-issue` (every placeholder to replace: identity, AdMob app ids
   and ad units, logo/icons/art, store images, ASO, analytics, cloud save, leaderboards, IAP, privacy). Tick each item
   the moment it is done (`./run.sh setup-tick <issue> <codes>`), report the open count every time
   (`./run.sh setup-left <issue>`), and build for release only when nothing but section L is open, submit only when nothing but L5 is.
   Write issues, docs and prompts in English (they are for AI; fewer tokens).
2. Change identity first (game.json, code name, save-key prefix, CLAUDE.md, README), then write the gameplay rules
   into docs/01 sections 1-3 and WAIT for my confirmation before replacing the gameplay code.
3. UI: the layout is fixed in every game, only the theme changes (docs/09 section 6, checked by script): coins top
   left, Settings alone top right, no avatar, no tab bar, named shortcuts left and right on calm ground, one big hero
   before a small, simple, always sharp place, a quiet chapter bar, a big Play key; cream boards on every page; Next and
   the ad key of the result page in one row without a Home key. Keep layouts, sizes and widgets; change only hero,
   backgrounds, icons, theme colour and copy. Any layout change: show a mockup first and code it only after I say
   "定版". Feature screens are full pages, not popups. Rewarded-ad buttons are the biggest, top-most, only pulsing
   element. No curved/arched titles. Scroll lists run to the bottom screen edge. Lock states say what is missing
   ("N more levels"). Run the docs/08 review checklist on every new screen.
4. Every game ships with: ads, IAP (incl. paid remove-ads and restore purchases), analytics, cloud save,
   leaderboards + achievements, 18 languages, privacy policy (docs/00 "What every game ships with"). Missing one = packaging
   stops; dropping one needs my OK and a reason in game.json `optOut`. All coin/item spending goes through
   core/meta/wallet.ts.
5. Ads (docs/01 §7, docs/10 §5, docs/06 §4, docs/12 §5): AdMob on iOS/Android. Only release AAB/IPA use the real ad units from
   game.json; every other build uses Google test units. Ad entry points are always visible; if no ad is loaded yet,
   tap shows a spinner and waits. Every place that gives coins offers "watch an ad to double". Interstitial pacing
   lives in config/ads.json. Before launch: app-ads.txt on the developer site, AdMob EU consent message published
   with the new app ticked; AdMob alone, no mediation (Unity etc.) until ad volume is up and I ask; link the AdMob
   app to the store only after the listing is public.
6. Numbers (economy, difficulty) are proposals first: explain, run `./run.sh eco-sim`, wait for my OK. Levels must
   pass `./run.sh level-verify`; follow docs/02 for pacing (all mechanics introduced early, hard level every 5th).
7. Art (docs/03): bitmaps come from Codex with model `gpt-5.6-luna`, reasoning effort low. Luna copies the prompt
   literally and never reviews its output, so the prompt must fix layout, framing, margins and colours; run each
   prompt 2-3 times and pick. One icon per 1024x1024 image, then downscale. Write briefs in art/briefs/, outputs go
   to art/raw/. Replace every placeholder listed in docs/00 step 5. Original art only; never use another game's
   screenshots as reference. Characters must be clearly distinct species/shapes; a mascot looks at the player.
8. Store images and ASO (docs/13, store/briefs/scenes/README.md): text-free AI scenes drawn with model
   `gpt-5.6-luna`, reasoning effort low like all art (owner 2026-12-14: never Astra; the brief fixes the composition), one set shared by all languages;
   headlines are drawn into the image by AI per language, kept below the top 10%. English first; once approved, the
   other languages use the English final as reference and change only the headline. ASO follows docs/17:
   demand check before the theme and name, peers per market, only words that are searched, true and winnable;
   tools/store/aso.py check and tools/store/check_listing.py pass before the upload. Not available in mainland China; ignore China-only store prompts.
   Store videos are pure animation from AI art + English voice-over, no gameplay recording (docs/14 §8).
9. Copy: every player-visible string goes through tr('KEY'); 18 languages written the way local casual games say
   it, not literal translations; never shrink fonts, shorten instead. Re-run `node client/tools/i18n.mjs` and
   `./run.sh font-subset` after copy changes.
10. Promo videos (docs/14): made on request only, normally by the Orca bot "推广视频". Social clips are 9:16
    1080x1920, 15-20 s, English, cut from robot-played recordings (`./run.sh record`, tools/promo/rec_web.sh); every
    clip uses a different edit style (platforms down-rank near-duplicates); show skins and power-up effects, never the
    tap; no ad placeholders or error overlays in frame. One file goes to TikTok, Instagram, YouTube and Facebook via
    Zernio (tools/promo/zernio/zn.py, keys only on the Mac drive). Links are littlejoy.dev short links
    (/tk /ig /yt /fb, /yt/<video>), never store URLs; TikTok/IG text says "👉 Link in profile! 🎮".
    The game must support the recording URL params (autoplay, level, lang, real, fast, play) and, if it has
    cosmetics, params that put them on for recording.
11. Testing: run `./run.sh check` after every step. Test on the web build FIRST (`./run.sh`, `./run.sh level N`,
    `./run.sh page <id>`, `./run.sh cdp shot|eval|logs`; CLAUDE.md hard rule 15, docs/05 §9). Use the Android
    phone (test APK via ./package.sh, adb) ONLY for what the web build can't show: ads, IAP and restore, cloud
    save, platform login / leaderboards / achievements, native bridges, safe area / device layout, real-device
    startup and release builds, builds handed to me. If the phone is needed and not connected, stop and tell me.
    The phone is shared: only install/uninstall/clear our own test package. Do not robot-play levels on the
    phone; code checks cover levels. Report what was checked where; anything unchecked is "not verified".
    The base is proven: for a new game, no test probes, no screenshot tests of the base screens and no payment
    tests; just replace the parameters (docs/06 §6). Builds for me go straight onto my phone (iPhone:
    ./package.sh 2 -> 5, then ./run.sh phone-install), never TestFlight. No Chrome window on the Mac: ./run.sh prints
    the address for Orca's browser, ./run.sh cdp needs no window. Files between machines: the LAN transfer server (docs/05 §9).
12. Git: never switch branches in a shared main checkout; do new work in its own worktree. Never `git stash` in a
    shared repo. Commit and push by path, not `git add -A`. PRs are drafts until
    finished, marked ready once (one CI run, docs/05 §4). Finished features go to main once check + CI pass.
13. Reply in Chinese. End every report with what is still not done and how many checklist items are open.
```

---

## 2. Reskin only (same gameplay)

```text
Make a reskin of <shipped game repo> (its gameplay, levels and numbers stay unchanged; the source repo stays untouched):
change theme, art, name and copy only. Start from a file snapshot of the source, then take the process docs, rules and
tools from https://github.com/crazyniu/game-scaffold (docs/16 §1).
Name <...>, code name <...>, theme <...>, new repo <...>, package id <...>.
Follow docs/16 (fast path): `./run.sh setup-issue --reskin`, three concept images for my sign-off, consoles on day one,
one agent and four PRs, no device or payment tests. Read CLAUDE.md and docs/12 sections 10-11 first.
All rules of the full new-game prompt still apply (UI default, ads, store images, web build first and the phone only when necessary).
Reply in Chinese.
```

## 3. Add a feature to the scaffold itself

```text
Change the dev scaffold https://github.com/crazyniu/game-scaffold itself: <generic feature or bug>.
Read CLAUDE.md and docs/10 §2 (what belongs to the scaffold) first. Work in its own worktree.
Update the related docs in the same PR; `./run.sh check` must pass before opening the PR.
If the fix came from a game, also record the pitfall in docs/12. Reply in Chinese.
```

## 4. Backport a generic fix from a game to the scaffold

```text
In <game repo> we fixed <problem> in <commit / PR>. Port the generic part to
https://github.com/crazyniu/game-scaffold: keep game-specific names, art and numbers out, keep the scaffold's
identity (mygame, com.example.mygame). Add the symptom -> cause -> fix line to docs/12, open a PR, and tell me
before merging. Reply in Chinese.
```

---

## What the AI does with the prompt

| Step | Who | Result |
|---|---|---|
| Clone, identity, `native-apply`, checklist issue | AI directly | New repo runs with its name and package; checklist issue open |
| Gameplay rules | AI writes, **owner confirms** | `docs/01` §1-3 |
| Gameplay code, tests, level verify | AI directly | `./run.sh check`, `level-verify` pass |
| Numbers | AI proposes, **owner confirms** | `economy.json`, `levels.json` |
| UI | Scaffold layouts; changes get a mockup first, **owner finalises** | New backgrounds, icons, theme colour |
| Art | AI writes briefs, Codex (Luna) draws, **owner accepts** | All placeholders replaced |
| Copy in 18 languages | AI directly | `i18n/strings.csv` |
| Ads, IAP, leaderboards and achievements | AI wires them and writes console checklists; **owner creates accounts and clicks publish** | `game.json`, `store/game-services.md` |
| Store images, store copy | AI draws (Luna low) and picks keywords from peers, **owner finalises** | `store/`, `store/listing.md` |
| Playtest | AI checks on the web build, then installs the test build on the owner's phone, **owner tests** (no other device runs) | Web-build screenshots; test build on the phone |
| Release | **Owner handles paperwork**, AI builds | `./package.sh` produces IPA / AAB |
