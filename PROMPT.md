# 新游戏提示词

做新游戏时，把下面的英文提示词整段复制给 AI（Claude Code、Codex 等），把 `<...>` 换成这款游戏的。提示词是写给 AI 看的，所以用英文；AI 回复照样用中文。仓库里的文档是唯一事实来源，提示词只告诉 AI 先读什么、哪些规矩不能破。

---

## 1. 做新游戏（复制这一段）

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

Read first, in this order: CLAUDE.md, docs/00 (new-game checklist), docs/12 (pitfalls AND sections 10-11:
product/design and collaboration rules decided by the owner), docs/02, docs/09, docs/01. Read the others when you
touch their area; before any store image or store text read docs/13 (store images + ASO), and before any recording
or promo video read docs/14 (recording, social videos, Zernio publishing, store videos; scripts in tools/promo/). Docs are the single source of truth: change the doc first, then the code, in the same commit.

How to work
1. Clone, set the new remote, run `cd client && npm ci && cd .. && ./run.sh check` to confirm the scaffold is green.
   Then FIRST create the checklist issue: `./run.sh setup-issue` (every placeholder to replace: identity, AdMob app ids
   and ad units, logo/icons/art, store images, ASO, analytics, cloud save, leaderboards, IAP, privacy). Tick each item
   the moment it is done (`./run.sh setup-tick <issue> <codes>`), report the open count every time
   (`./run.sh setup-left <issue>`), and do not build for release or submit while any item is open.
   Write issues, docs and prompts in English (they are for AI; fewer tokens).
2. Change identity first (game.json, code name, save-key prefix, CLAUDE.md, README), then write the gameplay rules
   into docs/01 sections 1-3 and WAIT for my confirmation before replacing the gameplay code.
3. UI: the scaffold UI is the default and was approved screen by screen on a real phone in Animal Out
   (glass dark panels over an AI-painted 9:16 background, bottom tab bar Shop / Home / Levels / Rank, avatar top-left,
   sign-in popup, free-gift / market / profile pages; docs/09 sections 5-7). Keep layouts and widgets; change only
   backgrounds, icons, theme colour and copy. Any layout change: show a mockup first and code it only after I say
   "定版". Feature screens are full pages, not popups. Rewarded-ad buttons are the biggest, top-most, only pulsing
   element. No curved/arched titles. Scroll lists run to the bottom screen edge. Lock states say what is missing
   ("N more levels"). Run the docs/08 review checklist on every new screen.
4. Every game ships with: ads, IAP (incl. paid remove-ads and restore purchases), analytics, cloud save,
   leaderboards + achievements, 18 languages, privacy policy (docs/00 "每个游戏都要带的"). Missing one = packaging
   stops; dropping one needs my OK and a reason in game.json `optOut`. All coin/item spending goes through
   core/meta/wallet.ts.
5. Ads (docs/01 §7, docs/10 §5, docs/06 §4, docs/12 §5): AdMob on iOS/Android. Only release AAB/IPA use the real ad units from
   game.json; every other build uses Google test units. Ad entry points are always visible; if no ad is loaded yet,
   tap shows a spinner and waits. Every place that gives coins offers "watch an ad to double". Interstitial pacing
   lives in config/ads.json. Before launch: app-ads.txt on the developer site, AdMob EU consent message published
   with the new app ticked, mediation set up; link the AdMob app to the store only after the listing is public.
6. Numbers (economy, difficulty) are proposals first: explain, run `./run.sh eco-sim`, wait for my OK. Levels must
   pass `./run.sh level-verify`; follow docs/02 for pacing (all mechanics introduced early, hard level every 5th).
7. Art (docs/03): bitmaps come from Codex with model `gpt-5.6-luna`, reasoning effort low. Luna copies the prompt
   literally and never reviews its output, so the prompt must fix layout, framing, margins and colours; run each
   prompt 2-3 times and pick. One icon per 1024x1024 image, then downscale. Write briefs in art/briefs/, outputs go
   to art/raw/. Replace every placeholder listed in docs/00 step 5. Original art only; never use another game's
   screenshots as reference. Characters must be clearly distinct species/shapes; a mascot looks at the player.
8. Store images and ASO (docs/13, store/briefs/scenes/README.md): text-free AI scenes drawn with model
   `gpt-6.2-astra`, reasoning effort ultra (let it compose and redo after looking), one set shared by all languages;
   headlines are drawn into the image by AI per language, kept below the top 10%. English first; once approved, the
   other languages use the English final as reference and change only the headline. Store keywords come from what
   peer games in the same genre use in each market (docs/13 §4: collect peers' localized names/subtitles, keep the
   shared genre words, confirm each with store search hints, record peers + words in store/listing.md; App Store
   keyword field = 100 characters, CJK counts 1; tools/store/check_listing.py); never peer game names, never words for
   features the game lacks. Not available in mainland China; ignore China-only store prompts.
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
11. Testing: run `./run.sh check` after every step. UI testing ONLY on the Android phone attached to the Mac
    (test APK via ./package.sh, adb tap/screencap; docs/05 §9). Never use the web build, LAN preview, headless or
    Chrome debugging as a substitute. If the phone is not connected, stop and tell me. The phone is shared: only
    install/uninstall/clear our own test package. Do not robot-play levels on the phone; code checks cover levels.
12. Git: never switch branches in a shared main checkout; do new work in its own worktree. Never `git stash` in a
    shared repo. Commit and push by path, not `git add -A`. Finished features go to main once check + CI pass.
13. Reply in Chinese. End every report with what is still not done and how many checklist items are open.
```

---

## 2. 只换皮（玩法不变）

```text
Make a reskin on top of https://github.com/crazyniu/game-scaffold: keep the scaffold's sample gameplay
(tile match), change theme, art, name and copy only.
Name <...>, code name <...>, theme <...>, new repo <...>, package id <...>.
Follow docs/00 and skip steps 2-3 (gameplay unchanged). Read CLAUDE.md and docs/12 sections 10-11 first.
All rules of the full new-game prompt still apply (UI default, ads, store images, Android-phone-only testing).
Reply in Chinese.
```

## 3. 给底座本身加功能

```text
Change the dev scaffold https://github.com/crazyniu/game-scaffold itself: <generic feature or bug>.
Read CLAUDE.md and docs/10 §2 (what belongs to the scaffold) first. Work in its own worktree.
Update the related docs in the same PR; `./run.sh check` must pass before opening the PR.
If the fix came from a game, also record the pitfall in docs/12. Reply in Chinese.
```

## 4. 把游戏里修好的通用问题回推底座

```text
In <game repo> we fixed <problem> in <commit / PR>. Port the generic part to
https://github.com/crazyniu/game-scaffold: keep game-specific names, art and numbers out, keep the scaffold's
identity (mygame, com.example.mygame). Add the symptom -> cause -> fix line to docs/12, open a PR, and tell me
before merging. Reply in Chinese.
```

---

## AI 拿到提示词后会做什么

| 步骤 | 谁 | 结果 |
|---|---|---|
| 克隆、改身份、`native-apply` | AI 直接做 | 新仓库能跑，名字和包名换好 |
| 写玩法规则 | AI 写、**你确认** | `docs/01` 第 1–3 节 |
| 换玩法代码、测试、关卡校验 | AI 直接做 | `./run.sh check`、`level-verify` 通过 |
| 数值 | AI 讲方案、**你确认** | `economy.json`、`levels.json` |
| 界面 | 照底座的版式；要改的先出效果图、**你定版** | 换背景、图标、主题色 |
| 美术 | AI 写需求、Codex（Luna）出图、**你验收** | 占位图全部换掉 |
| 文案 18 种语言 | AI 直接做 | `i18n/strings.csv` |
| 广告、内购、排行榜和成就 | AI 接好、写后台清单；**你建账号、点发布** | `game.json`、`store/game-services.md` |
| 商店图、商店文案 | AI 出图（Astra ultra）和按同行定关键词、**你定稿** | `store/`、`store/listing.md` |
| 试玩 | AI 打包装到安卓手机，**你测** | 手机上的测试包 |
| 上架 | **你办资质**，AI 打包 | `./package.sh` 出 IPA / AAB |
