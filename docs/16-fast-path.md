# 16 Fast path for reskins and new games

Owner 2026-12-20: reskins took too long and the checklists carried work nobody needed (device tests, payment tests).
This is the order every reskin and every new game follows. Goal: a reskin goes from the first commit to store
submission in one working day; a new game takes its gameplay and level time plus that same day.

| | Reskin of a shipped game | New game |
|---|---|---|
| Checklist | `./run.sh setup-issue --reskin` (`.github/ISSUE_TEMPLATE/reskin.md`) | `./run.sh setup-issue` (`new-game.md`) |
| Gameplay, levels, numbers | Kept from the source, not re-confirmed, no eco-sim | `docs/00` steps 2-4, owner confirms gameplay and numbers |
| Owner sign-offs | Three concept images (§2), the test build (L3) | Gameplay, numbers, three concept images, the test build |
| Who builds | One agent, start to finish | Same |

## 1. Start (first hour, first PR)

Reskin:

1. New private repo (the snapshot is a live game's code, `docs/05` §4) with a file snapshot of the source game (no history). The source repo stays untouched.
2. Take the process docs and rules from the scaffold, replacing the source's older copies: `CLAUDE.md` hard rules and
   "Development flow", `docs/00`, `docs/05`, `docs/06`, `docs/12`, this doc, `.github/ISSUE_TEMPLATE/*`,
   `tools/setup/issue.mjs`, `tools/release/audit.mjs`, `tools/release/start.mjs`. A source game forked before 2026-12-14 still has device and
   payment tests in its `docs/06` §6 and "phone only" rules; those must not survive the copy.
   The page checks come along (`client/tools/ui/`, `client/tools/font_shape.mjs`) with an empty `accepted.json`: a reskin is a new
   look, so nothing of the source's old pages is accepted (`docs/09` §6).
3. Clear the source identity: list its package ids, code name, publisher, AdMob / Play / Firebase ids in
   `game.json` `release.forbiddenIds` (`./run.sh release-audit` fails on any of them; in a **public** repository put them
   into a JSON file in `~/.config/littlejoy/` on the machine that audits and name it in `release.forbiddenIdsFile`: the
   audit fails when the file is missing and never prints what is in it; an old id that is only the beginning of the new one,
   `mygame` in `mygame2`, is no find); delete its `firebase/` files,
   signing files, store images and listing.
4. ASO first (`docs/17` §2, steps 1-4): demand of the theme and genre words, peers, then the name.
   New identity (`game.json`, A1-A3), `./run.sh native-apply`, `./run.sh setup-issue --reskin`.
5. The reskin brief: one page (Slide Out's `docs/19-reskin-brief.md` is the model): theme, hero, palette, what stays, the three concept
   images once they exist. No other design docs, no UX specs for pages the game already has.

6. The build machine, the same day: the checkout on the Mac has `client/settings/v2/packages/information.json` (copied by hand when the repo
   ignores it) and `client/package.json` still has the scaffold's `uuid`. Otherwise every package carries the Cocos logo (`studio/README.md`
   step 1).

New game: demand check (`docs/17` §2 step 1) before the gameplay and theme are settled, `docs/00` step 0-1, then gameplay; the art (§2) and consoles (§4) start the same day as the gameplay code.

## 2. Art: three concept images, one sign-off

1. Luna (low) draws three full-screen concepts from one shared style brief: **home**, **level screen**, **result page**.
   The home concept is drawn in the fixed layout (`docs/09` §6, zones in `docs/03` §4.10): it decides the world, hero,
   icons and colours, never where things stand. Camera, palette and margins are written into the brief; run each two or
   three times and pick. The result concept has Next (left) and the ad key (right) in one row, no Home key.
   Matte, backgrounds sharp (never blurred or hazy), no gloss, no ribbons, no tab bar.
2. Show the three to the owner with their paths. This is the only art sign-off (C1). The home picture becomes
   `art/style/anchor.png`.
3. Everything else comes from these three without another round: backgrounds, buttons, icons, pieces, hero poses,
   loading and win art are drawn with the concepts as `--image` references, then laid out side by side on one sheet
   and checked by the agent against the concepts.
4. Scaffold pages (store, market, gifts, daily gift, settings, language, level select, popups) keep their `docs/09`
   layout and only take the new background, icons, theme colour and copy: no mockup per page.
5. A page with a new layout that none of the three concepts covers still gets its own picture first (CLAUDE.md
   hard rule 17), shown together with any others in one batch, never one at a time.

## 3. Build: one agent, four PRs

One agent does the whole game: no hand-off between a coding agent and a reviewing agent, no PR per page.

| PR | Content |
|---|---|
| 1. Identity | §1, A-items, online levels path |
| 2. Art and UI | All art from §2 wired in, every page restyled; web-build screenshot of each page next to the concept it follows (`./run.sh cdp shot`) |
| 3. Store | Store texts in 18 languages (`docs/17` §4; both checks pass), store images |
| 4. Release | Console ids in `game.json`, `release-audit` fixes, version |

The art is cut from the confirmed concepts before any UI code, so the first build matches them; the review in PR 2
compares the web build with the concepts, not with the source game.

## 4. Consoles on day one, beside the art

Start these right after PR 1, while Luna draws; each takes ids that go into `game.json`. **Boxes and agreements that were
ticked for the last games are ticked without asking**: the list with their words is `~/.claude/rules/console-boxes.md`
on the dev machine; what was pressed goes into the game's console notes. New words, a new policy, anything that costs money or asks for a
password: stop, send the owner the exact words. What was done the same way for the last games (six ad units, products,
countries) is done and reported in one line, not asked.

1. **App Store Connect**: app record, IAP products from `economy.json` via `tools/store/asc.py setup`. The files that cannot be made again (upload key, Firebase files, ids, notes) go onto the owner's drive as soon as they exist (`docs/06` §6.1).
2. **Google Play**: app record; build a placeholder AAB (`./package.sh`, real package id) and upload it to internal
   testing at once (built with `GAME_PLACEHOLDER=1 ./package.sh`: its audit lets missing level files pass; `./run.sh upload-note android` afterwards: Google never takes a version code twice), so the in-app products can be created the same day (`tools/store/play.py products`) instead of after the release build.
3. **AdMob**: two apps, six units, tick both in the EU consent message (E1-E3).
4. **Firebase**: project, both config files to the build Mac's `firebase/`, GA4 dimensions (F1-F2).
5. **Play Games Services**: project on the Firebase Cloud project, Saved Games on, credentials, publish (G1).
6. **Store forms**: data safety (`tools/store/play.py data-safety`), App Privacy, content rating, target audience, countries without mainland China (I2, I5).

## 5. Not done per game

- Device tests of base features: sandbox purchases and restore, cloud-save reinstalls, leaderboard and achievement
  runs, Firebase DebugView or `first_open` checks, ATT-decline runs, an iOS-archive startup run, offline and no-fill
  runs, low-end performance runs. They happen once, in the scaffold PR that changes those features (`docs/06` §6).
  The phone is used for the owner's test build only.
- For a reskin: gameplay or numbers re-confirmation, eco-sim, level re-picking, new UX specs, mascot pose sheets
  and other design documents beyond the one-page brief.
- Items that can only happen after launch (AdMob "verified", the public store page check) sit under "After launch"
  in the checklist and never block submission.

## 6. Always done per game

- **Finished = every item above "After launch" is done, by yourself** (owner 2026-12-24: 「之后都是这流程，自己把上架前的待办处理完，才算完成任务」).
  "Playable" or "installed on the phone" is not the end: consoles, purchases, ads, analytics, store pictures, texts, store builds and the
  release audit follow at once, beside the owner's play test. Two things are left to the owner: playing the build on the iPhone, and the yes to
  submit. So there are two messages that want something: "look at the concept pictures" and "play it; here is the store page: may it be submitted?".
- The package itself is looked into, not only the config: `./package.sh` audits every IPA and AAB (our splash, no test switch, real ad units, no
  foreign id) and stops on a fault; before an upload made any other way run `./run.sh release-audit <file>`.
- Every upload leaves its line in `store/uploads.txt` (`docs/06` §4).
- UI: `docs/08` §3 walked for home **and** the level page with its popups; a restyle of a live game is approved by the
  owner on the iPhone build before any store submission (hard rule 17).
- Store page: preview video, pictures, texts and review notes looked at against this version, then
  `./run.sh store-confirm --video=none|current` (`docs/06` §6).
- Store pictures: `tools/store/export.py` (Pillow only, never `sips`), then `tools/store/sheet.py`; every picture of
  every language looked at before the upload, the public store page after it (`docs/13` §3).
- ASO: `aso.py check` before the upload, texts read back after it, `aso.py rank --save` on launch day (`docs/17`).
- Work saved for the next version: an issue labelled `next-release` with exact steps; every version update starts
  with `./run.sh release-start`: open PRs and issues are dealt with before the version is raised (`docs/06` §6).
