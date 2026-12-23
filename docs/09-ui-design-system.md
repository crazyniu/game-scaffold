# 09 UI design system (colours, fonts, widgets, page layouts)

**The layout is fixed in every game; only the theme changes** (owner 2026-12-22: 「我们的排版都是固定的，突出主题」). Home, the top row, the chapter bar, Play, the level page's top row and booster bar and the popups stand where §6, §8 and §9 say, approved on Animal Out, Ship Jam and Car Jam; Ship Jam is the model where they differ. A game changes its world, hero, icon pictures, colours and words, nothing else. **No tab bar, ever** (owner 2026-12-18): home opens every page, every other page has a Back key. **The level select is a list of chapter cards and a chapter page with a scrolling grid** (owner 2026-12-18; §7). Ask the owner before changing a layout.

All UI is **generated in code** (no prefabs, no editor scenes): `ui/kit.ts` provides widgets, `ui/shell.ts` manages pages and headers, `ui/popup.ts` manages popups. Page code only composes widgets, **never draws raw colour blocks or positions title plates itself**.

## 1. Canvas and coordinates

| Item | Value |
|---|---|
| Design resolution | 750 x 1334 portrait, origin at screen centre, y up |
| Fit | Phones fit width (width fixed at 750; each page distributes extra height on tall screens); screens wider than 750:1334 (tablets, foldables, mini game windows on desktop) fit height instead (`Boot.ts` picks by ratio) |
| Safe areas | `Screen.top` / `Screen.bottom` already exclude notch, Dynamic Island, status bar and gesture bar; every page lays out within them. Left and right too (curved screens, landscape windows): the larger of the two (max 80); buttons, top bars, coin bars, board, tray and cards near the edges use `Screen.left` / `Screen.right` / `Screen.innerW`, backgrounds still fill; ordinary phones held upright have 0, layout unchanged |
| Relayout on window change | Foldable open / close, split screen, resizing a desktop window, navigation mode change: `Boot` checks the window size every second, and on change or right after returning to foreground measures safe areas for a few seconds; once stable (two identical seconds), with no overlay and the page idle (`Page.canRelayout`), it re-picks the design resolution, re-measures safe areas, then `ui.relayout`: ordinary pages rebuild at the new size and stay on the same page; the level redraws the current board without restarting. **The level and the result page do so under open popups too** (pause, revive, lose, buying a booster: `relayoutUnderPopups`, rules in `core/relayout.ts`); other pages wait until their popup is closed |
| WeChat capsule | When `Screen.cap` is set, headers (back key, title, home top bar, level top bar) move onto the capsule row (`Screen.headY`, height `Screen.headH`, right edge up to `Screen.headRight`); pages with headers lay out from `Screen.headTop` down |
| Image scale | All bitmaps are 3x: display size = pixels / 3 (`kit.RES`) |
| Debug | URL `?notch=1` simulates Dynamic Island and gesture bar, `?capsule=1` adds the WeChat capsule |
| Ratios to verify | 16:9 (short, must fit even with the capsule), 19.5:9, 21:9, 4:3 (tablet) |

## 2. Colours

The UI is **flat solid colour**: no gradients, highlights or outlines. Raised parts only get a thick darker same-hue bottom edge (about 11% of the part's height). Colours live in two places, `tools/art/flat_skin.py` (part images) and `ui/kit.ts` (text colours); a new theme changes both and regenerates the part images.

| Use | Face | Bottom / dark | Used for |
|---|---|---|---|
| Primary action (green) | `#3CC62B` | `#268F1B` | The single primary button per screen: Play, Next, Claim, Buy |
| Second action (blue) | `#3F8DFF` | `#1E55C4` | Icon keys (back, settings), Next beside the ad key |
| Second choice (cream) | `#FFF4DC`, edge `#3F8DFF` | cream, darker | `color: 'cream'`: Home, Back, Quit, Restore purchases, on a popup or page. Never grey |
| Reward / ad (amber) | `#FFAA1C` | `#D07C00` | Watch ad, double, claim reward |
| Danger / close (red) | `#F2553E` | `#BC3320` | Close key, count badges, give up |
| Disabled (grey) | `#B4C0CF` | `#8894A8` | Locked, uses exhausted |
| Title and label plates | `#2B7BEF` | `#1A52BE` | Page titles |
| Blue blocks | `#3585F2` | `#1D58C2` | Product cards, task cards, album cards, list rows |
| Gold blocks | `#FFB62E` | `#D98A00` | Today's claimable cell, highlighted rewards |
| Board (cream) | `#FFF4DC` | cream, darker | **The one material of all containers**: popups (`f_popup`), panels and cards of the side pages (`f_board`), pills of the top row (`f_hud`), chapter bar (`f_chapter_bar`), booster disc (`f_tool`) |
| Cells in boards | `#D5E9F7` | - | Settings rows, info cells (pale blue, not raised) |
| Dark board | `#1C3A66` | navy, darker | A chapter not reached yet |
| Progress fill | green `#43CF2F` · yellow `#FFC531` · blue `#4DA3FF` · purple `#A066F5` | track `#D3E1F4` (light) / dark translucent (dark) | |
| Rarity | common ice blue `#7FB6F5` · uncommon grass green `#59CC4A` · rare sky blue `#3F8DFF` · epic purple `#A066F5` · legendary gold `#FFB62E` | | Card frames, name plates, glows |
| Level types | hard orange `#FF7A3D` · super hard purple `#8E5CF7` | | Badges, level-select dots, start banner |
| Combo tiers | blue `(110,215,255)` · gold `(255,214,64)` · red `(255,110,80)` · purple `(214,130,255)` | | Combo frame glow, rays, praise words |

**Text colour is automatic**: each part registers its "ink" when built (`PART_INK` in `kit.ts`); text and white icons take the nearest ancestor's ink, so page code doesn't specify it:

- Directly on the scene: white text + navy outline + a darker hard shadow (`outlined()` in `ui/parts.ts` for titles and names).
- Cream boards, pale cells: navy text `#1C3A66`, no outline; white icons tinted blue `#3F8DFF`.
- Coloured parts (buttons, blue blocks, title plates): white text without outline, a solid shadow in the part's bottom-edge colour.
- In code, `COLOR.white` = the current surface's body colour, `COLOR.yellow` = accent (automatically dark amber `#D98200` on light surfaces).

## 3. Type

| Rule | Value |
|---|---|
| Font | Jingnan Maiyuan (OFL, `client/licenses/`), subset to the characters the copy uses, at `assets/boot/game.ttf` (in the install package; TTFs downloaded online fail to register on WeChat); Korean uses Resource Han Rounded `resources/font/game_ko.ttf`; Latin scripts (English, German, French, Spanish, Portuguese, Italian, Turkish, Indonesian, Vietnamese) use `game_latin.ttf` subset from Baloo 2, Russian `game_ru.ttf` from Nunito (all OFL; Maiyuan's glyphs for these looked poor and missed characters, Animal Out switched). After adding copy run `./run.sh font-subset` |
| Sizes | Home "Play" 66; primary buttons 40-56; page title 43 (title plate 76 high); labels and entries 24-26; body at least 28; minimum 20 |
| Outline | About 1/18 of the font size; shadow about 1/26 |
| Upright | Characters and words never slanted, rotated or italic; only pure digits may tilt ±4° |
| Numbers | No thousands separators; the top-bar coins show at most 9999 (`fmtCoins`) |
| Sharpness | Button text renders at 2x and scales down (`text(..., { sharp: 2 })`; `button()` already does) |
| No overflow | Text never wider than its plate: `button()` and `capsule()` shrink text automatically; single lines use `fit()`, two-part rows `fitPair()`. But **one text class has one fixed size; shorten copy that doesn't fit** (`fit()` is only a safety net; debug builds log every shrink in `gsDebug.fitLog`, which should be empty before committing) |
| Copy | All `tr('KEY')`; buttons at most 4 characters / short words, stating only result and cost ("+1", "x2", "Revive") |

## 4. Widgets (`ui/kit.ts`)

| Widget | Function | Note |
|---|---|---|
| Empty node | `box(name, parent, w, h)`, `at(n, x, y)`, `size()` | Everything starts here |
| Image | `img(parent, key, w?, h?)` | Keys like `icon/coin`, `card/c01`, `kit/ic_gear`; unloaded images show a placeholder until loaded |
| Large image | `lazyImg(parent, key, w, h?)` | Backgrounds: node first, shown when loaded, retries with back-off on failure |
| Nine-slice | `slice(parent, 'kit/panel_glass' \| 'kit/panel_blue' \| 'kit/row' \| 'kit/slot' …, w, h)` | White containers, blue blocks, light cells, tray slots |
| Three-slice plate | `plate(parent, 'skin/f_plate_blue' \| 'skin/f_dock' \| 'skin/f_hud' …, w, h)` | Scales by height, stretches the middle horizontally, corners undistorted |
| Solid block | `tint(parent, w, h, color)` | Only for overlays and dimming |
| Text | `text(parent, s, size, { color, outline, align, width, sharp })` | Colour from the surface automatically |
| Button | `button(parent, { color: 'green'\|'blue'\|'yellow'\|'red', w, h, label, icon, enabled, onTap })` | Returns `Btn`: `setLabel / setColor / setEnabled`. Press scales to 0.96 and darkens. **Grey is no colour to choose**: it is `enabled: false` / `setEnabled(false)`, or `lockPlate()` over a part that is not open |
| Two-line button | `twoLines(btn, main, small, smallIcon)` | e.g. "Buy / coins 100" |
| Small keys (`ui/keys.ts`) | `settingsKey(parent, fn)`, `backKey(parent, fn)`, `closeKey(parent, fn)`, `coinPill(parent, coins, onShop?)`, `hudRow()` | **The only way to these four**: one picture, one size, one place each; no size and no label to give (checked) |
| Icon key | `keyButton(parent, 'blue'\|'green'\|'red', glyph, size, fn)` | Any other key, e.g. the plus |
| Info pill | `capsule(parent, w, h, icon, s, size, skin, widest)` | Lives, progress, timer (coins: `coinPill`); `widest` sizes by the longest form so content changes don't jump |
| Progress bar | `progressBar(parent, w, h, 'green'\|'yellow'\|'blue')` | `set(0..1)` |
| Red dot | `redDot(parent, x, y)` | Something to claim |
| Combo strip, "+N" | `new ComboChip(parent, place, homeY, steps, word)`, `plusChip(parent, place)` | Level page, places from `levelTop()` (§8). The strip slides out from under the coin pill: add it before the pill |
| Page title plate | `pageTitle(parent, s)` | Normally via `pageHead()` |
| Tap | `onTap(node, fn, { press, sound })` | Press scaling, drags don't count, tap sound |
| Effect bits | `fxImg()` / `recycleFx()` | Sparks and glints use the object pool |

Shared parts (`ui/parts.ts`: home, level select, level page, side pages):

| Widget | Function | Note |
|---|---|---|
| Outlined words | `outlined(parent, s, size, maxW, align)` | Titles and names standing on the scene |
| Shortcut | `iconKey(parent, icon, label, fn)` | Icon with its name, red dot, lock (`setOpen`); home's columns |
| Booster key | `boosterKey(parent, icon, label, room, fn)` | Disc, tool, name, count badge; `set`, `lock`, `dim`, `choose` |
| Board / cell | `boardPanel(parent, w, h, name, 'plain'\|'now'\|'dark')`, `boardCell(parent, w, h)` | Cream board (current: orange frame; not reached: navy), pale cell inside (nine-slice) |
| Picture on a board | `roundTopPic(parent, w, h, corner, draw)` | Upper corners look round without a mask (iOS drops drawn masks) |
| Page background | `pageBg(root)` | The home's own picture, sharp (`ui/bg/home.jpg`) |
| Glow, spotlight | `halo(parent, size, rays)`, `spotlight(parent, radius, dim)` | Rotating glow behind things; tutorials dim the screen except one circle |
| Text pill | `textPill(parent, bg, text, size, h, maxW)` | One line of text on a pill (weekly countdown etc.) |
| Bottom padding for scrolling | `bottomPad()` | The last item stops above the safe area |

Icons (white flat icons on keys and buttons): `kit/ic_back` `ic_x` `ic_plus` `ic_gear` `ic_video` `ic_check` `ic_music` `ic_sound` `ic_vibrate` `ic_globe` `ic_timer` `ic_lock`.

Animation (`ui/fx.ts`): `popIn`, `fadeIn`, `breathe`, `wiggle`, `bob`, `shake`, `trauma` (screen shake), `punch`, `squash`, `flyArc`, `countUp`, `cannon` / `confetti`, `sparkle`, `ring` (shockwave), `rayBurst`, `glowPop`, `flash`, `floatUp`, `delay`. Page entry uses `shell.enterStagger(nodes)` (staggered pop-in, total <= 0.8 s).

## 5. Shell (`ui/shell.ts`)

- **No tab bar** (removed 2026-12-18 with `pages/tabs.ts` and the `layout` switch; owner: 「以后底座也不要 tab」). Home is the hub: the pages a game has (shop, level select, collection, leaderboard: `pages` in `config/home.json`) are shortcuts in home's columns (§6); every other page shows the Back key top left (`pageHead`) and its lists run to the bottom screen edge (`bottomPad()`).
- `ui.go(name, arg)` changes page and records history, `ui.back()` goes back through it, and history clears on reaching home. **Level-gated pages** (`PAGE_FEATURE`) turn into the lock page via `go()` while locked; home entry keys don't use the lock page: tapping says "N more levels to unlock" on the spot (state levels remaining, not "level N"; Animal Out's owner found that unclear); the leaderboard can still be entered and draws a big locked trophy.
- **Page classes**: extend `Page` and implement `build(root)` (once), `show(arg)` (each entry), `refresh()` (save changed, midnight passed; redraw numbers and red dots), `adsChanged()` (ad loaded / gone; defaults to a full `refresh`; pages without ad entries override it to do nothing), `canRelayout()` / `relayout()`, `hide()`, `back()`. Register in `Boot.ts` with `ui.register('<name>', () => new XxxPage())`. 
- **Sub-page header** `pageHead(parent, title, { coins?, back?, plate?, title? })`: Back key top left (`backKey`, 104; `back: false` omits it), centred title (`plate: false` = no title plate, white outlined 56 pt text; all new pages do this), coin pill top right (`coins: true`; the one place where it is not top left, because Back is there). **Scrollable pages keep the title fixed and scroll only the content**: `pageScroller(parent, w, fixedNode, top)` creates the scroll area (from `top` to the bottom screen edge, content clipped at that line as it scrolls up; dragging on the title strip scrolls too); pages that redraw their title use `title: false` and `headTitle()` in their own layer. **Lists draw all the way to the bottom screen edge**, cards sliding out from under it, no empty strip at the bottom; scrolled to the end, the last item stops above the safe area (`bottomPad()`).
- **Toast** `ui.toast(text)`, **full-screen input block** `ui.busy(true/false, spinner)`, **popup** `openPopup({ w, h, title, noClose, tapOutside, onClose, onX })`: cream board, the title written in its head, Close beside it (§9; sizes `popup` in `ui_layout.json`). **Features are full pages, not popups**: popups only for rewards (`rewardPopup`), not enough coins (`needCoins`), sign-in, settings and confirmations.

### 5.1 Change of screen: between levels, between pages

No hard cuts (owner 2026-12-23). Model with code, times and tests: Hungry Birds, `docs/ux/level-clouds.md`, `core/levelClouds.ts`, `game/levelClouds.ts`, `Flow.changeLevel`, `Shell.open`. A game swaps only the pictures: what closes over the screen and which figure of its own flies, drives or swims through.

**Between levels** ("Next", a level from the home or the level list, Retry): the whole screen changes, about 1.5 s; Retry takes 0.7 of it. Not at a cold start straight into a level, not for the robot, not on the way home.

1. Close, 0.35-0.45 s: several layers of the game's material come in from both sides at different speeds until nothing of the old page is seen. Not one big picture pushed across, no blur, no fog. Near and far differ by size and shadow, not by colour.
2. Closed, 0.55-0.7 s: the hero crosses with real movement (beating wings, turning wheels), small figures of the level behind it, and "Level N" comes up, in one line in every language, "Level 1000" too.
3. Open, 0.4-0.5 s: the entrance of the level is part of it, it is not waited for a second time.

- The next level is built while everything is covered. Not ready (slow phone, online level): it stays closed and the figures move on; no spinner, nothing half built is seen.
- An interstitial that is due comes when everything is closed **and** the lead time since the tap has passed; after it the number and the new level, the result page is not seen again. None due or none loaded: no waiting.
- No tap counts and Back does nothing meanwhile; several taps on "Next" are one level and one ad.
- Everything is a picture (iOS drops drawn shapes when they are hidden). A long frame moves the picture no further than a short one. One sound each for closing, number and hero.

**Between pages**: the next page fades in over the old one in 0.2 s, from 1.02 to its size, the same everywhere. Hiding the old page first shows an empty screen for a frame or two, most visible from a level to the result page.

**Check**: record the web build and put a frame every 100 ms on one sheet: Next, home to level, Retry, an ad due, a slow level; tap "Next" several times; each change twice in a row; a notch phone, 375x667 and a tablet; 4x CPU throttling.

## 6. Home: the fixed layout (`pages/home.ts`)

<img src="ux/img/home-fixed-layout.jpg" width="280" alt="Ship Jam's home, approved 2026-12-22, the model">

The scaffold's own pages in this layout with its placeholder pictures, on three screens: [`ux/img/scaffold-fixed-layout.jpg`](ux/img/scaffold-fixed-layout.jpg).

Ship Jam's home as the owner approved it (2026-12-22), 393 x 852 pt with a notch. All numbers are design units (750 wide) and live in one file, `client/assets/resources/config/ui_layout.json`; `core/meta/uiLayout.ts` turns them into places for any screen. A game does not touch them.

| Part | Fixed at | Checked |
|---|---|---|
| Top row | middle 80 below the safe area's top (22 less with a notch), ends 37 from the sides; coins and Settings on one line | yes |
| Coin pill, top left | 66 high, tap 88; icon, number, plus; opens the store. Never in the middle, **no avatar beside it**, no dark outline or inner line | place, height, avatar |
| Settings, top right | 96, alone, no name | yes |
| Shortcut columns | icons 122, rows 162 apart, 24 from the edge, at most three a side; first row 249 below the top row (a short screen goes up to 189, then the rows close up); red dot top right | yes |
| Shortcut names | under every icon, 30, light with a dark outline; lowest name 22 clear of the chapter bar | place |
| Hero | one, 540-640 wide, strong colours, in front, standing on the chapter bar (its foot 20 above it) | size, place |
| Place behind | one or two simple objects, small, in softer colours, **always sharp**, near the middle; only sky, water or plain ground behind the columns. Never blurred, fogged or faded to calm it: drawn smaller and simpler (`docs/03` §4.10) | blur: yes; busy: a warning |
| Chapter bar | 525 x 70, tap 88, 24 above Play: small icon 50, chapter name 30, "16/50" 26, chevron 26, progress line 9; flat, quiet. Opens the chapter list | place, size, weaker than Play |
| Play | 600 wide, an object of the game's world with "Level N" (66): the only big strong key. Lower edge 34 above the home indicator's area, 50 above a bare edge | yes |
| Not there | tab bar, avatar, game title, square plates behind icons, extra characters beside the hero, text under Settings, Back or Close | avatar, tab bar |

- **The numbers of the approved games**: Settings 96 / 100 / 95 (Ship Jam / Car Jam / Animal Out), icons 122 / 132 / 132, rows 162 / 178 / 178, chapter bar 70 / 88 / 76 high, Play 600 x 190 / 132 / 148. The scaffold takes Ship Jam's; its Play picture includes the boat's cabins, so a plain key is 148 high and the bar 24 above it (Ship Jam: 12 above the cabins).
- **Same place on every screen**: `client/tests/uiLayout.test.ts` holds each rule on a notch phone, 375 x 667, a long phone and a tablet. A red test means: put the number back. The layout changes only by the owner's word.
- **What a game keeps although a check reports it**: `client/tools/ui/accepted.json`, read by `tools/ui/rules.ts`, `tools/ui/home_picture.ts` and `uiLayout.test.ts`. A game the owner has not asked to restyle sets `look.check` to false with the reason: its pages stay as they are (owner 2026-12-22 on Waddle Out: 「不用改，就用左边的，我没让你改。」). A restyled game whose approved page breaks a number gets one entry for it (`rule`, `file` or `text`, `reason`: who approved it and when). Without a reason, or when an entry matches nothing any more, the check stops. **Faults in any design stay on**: shapes iOS loses, pictures that are not there, a level left at the old window size, boxes in texts (`tools/font_shape.mjs`). A game copies the tools unchanged and writes only this file; the tests of the rules (`uiRules.test.ts`, `homePicture.test.ts`) stay in the scaffold. Here and in a new game it stays empty.
- **Shortcuts**: Gift, Store, Help, Market, Skins... only what the game has (`side` and `pages` in `config/home.json`). Locked: grey icon, small padlock, "Lv. N" in place of the name; a tap says how many levels are left. Toys in the game's material, matte, standing free.
- **Profile**: when that page holds something found nowhere else (platform sign-in, cloud save, data deletion), Settings gets one row "Profile" (§9); otherwise no way there is needed.
- **WeChat**: its own capsule takes the top right corner, so Settings is the first key of the capsule's row (76) and the coins follow it.
- **Play** breathes inside a shell (the button scales itself on press; the two animations can't share a node). Hard and super-hard levels get a small same-colour badge at its top right. A new save goes straight into level 1.
- **Returning home**: dots, locks and coins refresh; newly unlocked shortcuts show the "new feature" guide first; otherwise the daily gift pops if claimable, at most once per app launch (`arriveHome` in `pages/side.ts`).

## 7. Sub-pages

**These pages share one look** (scaffold widgets + their own layouts; Animal Out owner 2026-12-07: "build on the scaffold, not 1:1 with it"):

- **Background** `pageBg`: the home's own picture (`ui/bg/home.jpg`), sharp. The blurred copy `page.jpg` is gone (owner 2026-12-22: no blurred backgrounds).
- **Panels** `boardPanel`: cream boards like the popups (`ui/skin/f_board.png`, nine-slice); small cells inside are pale blue `boardCell`. Drawn by `tools/art/flat_skin.py`; the dark frosted panels are gone (2026-12-22).
- **The current cell is gold** (`kit/cell_gold`): today's daily gift card, your own row. Done gets a green check, not yet reached a small lock, unusable greyed.
- **Text**: white outlined text on the background, navy on boards. No unnecessary small text; whatever an icon, dot or badge can say isn't written. At least 40 between a button and the name above it.
- **Buttons**: green primary action (claim, buy, price), yellow with a video icon for watch-ad, grey when unavailable. **The watch-ad reward button is the most prominent**: next to other buttons it sits on top, one size larger, always breathing (`fx.breathe`); the other is smaller and still.
- **Glow behind things** `halo`: a slowly rotating ray glow behind today's reward and the current gift box.
- **Content width = screen width minus 20 on each side, the same on every outside page, with the store page as the reference** (`ui/parts.ts` `contentW` / `SIDE_M`; Animal Out owner 2026-12-13: "every outside page keeps the same left and right margins, taken from the store page"; pages used to cap at 702 with 24 margins, wider gaps than the store on wide screens; the 702 widths below mean this width); content shorter than a screen shifts down a bit (35% space above, 65% below), and on short screens it scrolls up and down from under the page head instead of scaling down (scaling made the side margins wider than on other pages; Animal Out owner 2026-12-13: "make the left and right margins the same as the other pages"); scrollable pages follow §5. Pages check the date every second and redraw for the new day after midnight.

| Page | Top to bottom |
|---|---|
| Daily gift (popup, `pages/side.ts`; replaces the 7-day sign-in, owner 2026-12-10) | 560 x 640 (owner 2026-12-10: 680 x 820 nearly filled the screen), title "Daily Gift". A gift box 120 with a glow (`icon/gift`, breathing); a gold card 480 x 200 (`kit/cell_gold`, rotating glow) with today's combo: each item an icon (up to 110) and its amount below, side by side (up to 4); a small grey "Once a day" only in once-a-day mode (builds without ads; every-launch mode states no limit); one button 400 x 96: yellow with the video icon "Claim" when the build has ads (breathing, the only button), green "Claim" without ads; grey "Claimed" if it was claimed meanwhile. Rules and numbers in `docs/01` §4.6 |
| Free gift `gift` (off by default, `docs/01` §4.6) | Three equal wide boards (702 x 196): gift box on the left (150), contents in a pale strip in the middle, state on the right (opened: green check; current: yellow "Open" with ad; later: small lock). The current box has a glow behind it and wobbles gently; tapping the box opens it too |
| Market `market` | A small countdown "Restock in xx:xx:xx" right under the title; a board strip for watch-ad coins; 3 x 3 goods (one booster per row, x1, x3, x9 left to right), each a board: image, amount bottom right, green price button; on-sale cells get a red tag top left; sold ones greyed with "Sold" on the button. At the bottom "Restock" (yellow, ad) |
| Shop `store` (home shortcut) | Scrolls vertically. "Remove Ads" wide board (only if not owned), bundles (coins and boosters laid out in a light block on the left, red "HOT" tag top left), coin packs in two columns (pricier = taller pile, green "Best value" tag), and at the very bottom "Restore purchases" as a single line of white text, no button. Prices are the store's local prices; products not found aren't shown (top of `pages/store.ts`) |
| Collection `collect` (home shortcut) | Overview with total progress + final prize chest, album cards in two columns below; cards inside an album in 3 columns (back key top left returns to the overview). A game's own collections (skins, trails, themes...) become tabs on this page; Animal Out's version is its `docs/ux/herd-collection.md` |
| Levels `levels` (chapter bar) and chapter `chapter` | The three games' pages (owner 2026-12-22; before: `docs/ux/img/levels-chapters.jpg`). Sizes `levels` in `ui_layout.json`. **No coin pill on either page, so the title sits centred** (owner 2026-12-18). **Chapter list**: under the fixed title a vertical list of cream cards (272 high, 20 apart), opened with the current chapter in view. A chapter is 50 levels (`economy.json` `chapters`, `levelFrom` 1, 51, 101...). On top of a card the chapter's picture (a strip of `bg/chapter_<picture>`, pictures repeat in turn past the last one, `game_ui.json` `chapterPictures`), under it the chapter name 40 (`CHAPTER_N`, "Chapter 7"; a game that names its places uses its own keys) and "Levels 51–100" 28 on the left; on the right "50/50" with a green check (done), "16/50" over a progress bar (current; orange frame) or a padlock and "Unlocks at level 101" (not reached; navy card, darkened picture). Tapping a card opens its chapter; a locked one says how many levels are left. **Chapter page**: the chapter name as title; under it, scrolling together, a card like the list's (picture, "16/50", bar) and one cream board with the level keys in 5 columns: cleared = green disc with a white check under the number, the current level orange, one size up, breathing, not reached = pale disc with a small padlock. At a key's upper right the flame of a hard level or the booster unlocked there (`features.skill_<id>`), at the lower right the chest of a progress-chest level until cleared. Numbers take at most 0.6 of a key's width, so three digits fit. Opens with the current level's row in the middle. Code `pages/levels.ts`, `pages/chapter.ts`, `ui/chapters.ts`; maths `core/meta/chapters.ts` |
| Leaderboard `rank` (home shortcut) | A medal key top right opens the platform's achievement UI. Tab strip "Levels / This week" (702 x 92, the selected half on a pale cell), a line of small text below (what the board ranks, weekly reset in N days); wide board rows (702 x 108): rank (medals for top three), avatar, name, score (yellow, right-aligned), your own row gold; **your own row is also pinned at the bottom** (above the safe area, on a cream strip). Before unlock: big locked trophy + "N more levels to unlock the leaderboard". Loading / nobody ranked / can't load ("Retry") / signed out ("Sign in") are each one sentence in a panel |
| Profile `profile` | From its row in Settings (§6), with Back key and coin pill. Three boards: card (avatar in a gold cell, name, a pill with platform account and level, a small "Sign in" key on the right when signed out), stats (two rows of three: big yellow number above, small white label below), avatars (title and a grey hint line each on their own line, then a row of 6; the one in use gold with a check; tap to switch at once) |
| Achievements `achievements` | From the home key (trophy) or the profile's achievements cell, back key and coin bar. Title fixed, list scrolls to the bottom edge. Top: summary board "Done n/N" + yellow bar. Then one wide board (176 high) per achievement: icon on a light cell (grey until done), name, grey line of what to do, progress bar with "n/need", reward icons with amounts under it; right side a green breathing "Claim", a check once claimed, or grey "In progress". Claimable rows first, then closest to done, claimed last |
| Daily challenge, wheel, tasks | The scaffold's older pages (`pages/daily.ts`, `wheel.ts`, `tasks.ts`), placeable in home's columns (`side` in `home.json`); a new game using them re-lays them out in this section's style |
| Lock `lock` | Big icon + "Unlocks at level N" + what it gives once unlocked + "Go play" |

## 8. Level shell (`game/gameView.ts`)

```
┌───────────────────────────────┐
│ [🪙 1234][+5]   Level 12     [⚙] │ ← home's top row: same coin pill, same Settings key. "+N" = coins earned in this level; level number (timed levels: the clock)
│ [COMBO ×4 🪙+1] [★ 12/36][Hard]   │ ← combo strip directly under the coins, only while a combo runs; the level's counters and the hard tag beside it
│                                 │
│           ( board )             │ ← play area: all height between the top and the tray, as large as possible
│                                 │
│                                 │
│ [□][□][□][□][□][□][□]           │ ← holding tray: 7 slots (empty slots flash red when 2 remain)
│   (↶)    (💡)    (⇄)             │ ← booster bar: discs of 146, tool 122, name under it, count badge top right
└───────────────────────────────┘
```

- **The level page is part of the home's look**: top row, booster keys, badges, hearts and the popups opened from here are in the same material as home, and a restyle is not finished before they are (Ship Jam 2026-12-22 kept a blue booster bar and another settings key after its home was approved). Pieces are round cartoon figures like the hero, not flat top views.
- **Top left, the same in every game** (owner 2026-12-22 on Waddle Out; model Ship Jam): the coin pill where home has it; the **combo strip directly under it** (236 x 72, its upper 15 behind the pill, left edges in line); the **"+N" chip beside it on its height** (72 x 44, 6 apart). **Neither ever covers the level number, goals or counters.** The strip slides out from under the pill at the second hit and back when the combo breaks: "COMBO ×4" left, what the next hit pays right, a row of steps for the tiers, a thin line for the time left. Coins of a combo fly from the strip into the pill, then "+N" counts them; they are paid out with the win. Goals and counters stand in the second line, 48 high, right of the strip, with the hard tag after them (only its icon where the word has no room). WeChat's capsule takes the right half of the first row, so the level number goes beside the strip and the counters under it. Sizes `level` in `ui_layout.json`, places `levelTop()` in `core/meta/uiLayout.ts`; checked by `uiLayout.test.ts` (places, nothing covered) and `tools/ui/rules.ts` (the level page uses them, no combo counter of its own).
- **The whole scene is visible** (road, exits, arrows, kerbs) for every board size on the narrowest phone: a framing that is right on 9:16 can cut both sides on 9:19.5 (`docs/12` §8). Look at level 1 and one level per board size.
- **Booster keys, the fixed form** (`boosterKey`, Ship Jam's; sizes `boosters` in `ui_layout.json`): a disc of 146 in a rim, the tool 122 on it poking out a little over the top, its name (30) under it, the count on a badge of 54 at the disc's top right; used up = a plus instead of the count; chosen = a lit rim, 1.07 the size.
- **Booster keys, states**: locked = grey + lock + "Level N"; with stock show the count, free shows "Free", out of stock a plus in the badge (tap opens the buy popup: coins / watch an ad for one). When the tray is nearly full, boosters that can help glow and bounce, and the most fitting one gets a small hand. The first time a newly unlocked booster can be used, the screen dims leaving only that key tappable (forced tutorial).
- **Hints**: after a few idle seconds (shorter in the first two levels) a ring lights on the thing to tap; tutorial levels add a finger. **Every pointing hand is palm down**: the player sees the back of the hand, never curled fingers, a palm or paw pads (owner 2026-12-23, all games; `docs/03` §4.11).
- **Full-screen combo** (scaffold; reused when gameplay changes, the gameplay only calls `hitCombo` on a "hit"): the strip under the coins counts (above); from `startAt` on, every hit: tier-coloured soft glow and shockwave, the whole board hitches, the four-edge frame flashes; ongoing: the frame breathes, background rays rotate, glints rise, brighter and faster with higher tiers; tier up: praise word (Chinese uses art images `j_praise_1..4`, other languages text) slams in big + full-screen flash + rays + two shockwaves + screen shake + confetti from both bottom corners, red tier and above add fireworks, then it pauses, shrinks and flies into the strip; chain broken: the strip slides back under the coins (silently).
- **Win celebration**: half-beat pause -> white flash, rays, screen shake, confetti from both corners, three fireworks, about 0.9 s (`win.celebrate` in `game_ui.json`) before the result. **This is the only big moment of a win**; the result page has only small motions: a chain of big moments means no emphasis.
- **Hard-level banner**: hard and super-hard levels open with a banner sliding in from the left, "Hard level! Win 60 coins", which pauses, then shrinks into the tag beside the level's counter; tapping the board dismisses it at once.
- **Pause** (settings key): the same popup as home settings (`settingsPopup('pause')`) with "Home" and "Retry" added; with lives on, leaving after moving asks for confirmation (costs a life).

**Result** (`game/result.ts`, `game/winTitle.ts`; Animal Out's win screen, owner 2026-12-12: "the scaffold matches Animal Out", it replaced the white card with stars, chest and card flips). A whole page over the level:

**Result layouts** (owner 2026-12-12: several to pick from): the result page keeps the rules (coins, the xN ad, banner, cards, leaving; `game/result.ts`) and draws one of the layouts in `game/resultStyles.ts`: `sky` (the page described above, `game/resultSky.ts`) and `board` (page background, a board with its title holding the heroes, coins and chest bar, the buttons under it; `game/resultBoard.ts`). `game_ui.json` `win.style` picks the shipped one. The test-build gallery `resultlab` (home settings in test mode → "结算画面", `pages/resultLab.ts`) shows every layout small with sample data and opens each full screen (nothing paid, no real ad, buttons return). Layouts use kit buttons and `boardFrame`; a new layout is a file with a `ResultStyle` added to `RESULT_STYLES`.

```
[🪙 1234]                         coin bar top left (as on home): the ad's extra coins fly into it
                                 
       G R E A T !                six coloured letter pictures (ui/win/*.png) drop one by one, squash, bounce,
                                  then wave together and hop left to right every few seconds; not translated
    🪙 +36  [COMBO +12]           the level's coins; combo coins also as a small pill (only when there were any)
      ( heroes cheering )         `heroes` pictures (`game_ui.json`) hopping in front of slow rays (placeholder for the mascot;
                                  Animal Out: a 3D cow waving with four animals of the level)
  [▓▓▓▓▓░░░ 3/5]  [chest]         bar to the next progress chest + "Reward in 2 levels" ("+50" and an open chest on a chest level);
                                  no bar past the last chest
    [  NEXT  ] [▶ Get x4 ]        one row, both 284 x 116: Next left, the yellow ad key right, breathing
         [  NEXT  ]               without the ad offer: Next alone in the middle, 360 wide, green, breathing
[             banner             ] bn_result, when loaded; the row stays at least 24 above it
```

- **The two keys stand in one row** (owner 2026-12-22: 「两个按钮放一行」, the same in all games; Ship Jam, Car Jam and Animal Out): Next left, "watch an ad for xN" right, same height; without the offer Next alone in the middle. **A Home key never takes a place in this row** (system back leads home; Home is also in the pause popup). The banner keeps clear distance below it against accidental taps. Every layout draws them with `drawResultKeys` (`game/resultKeys.ts`), places from `resultKeys()` in `core/meta/uiLayout.ts`, sizes `result` in `ui_layout.json`; checked by `uiLayout.test.ts` (places) and `tools/ui/rules.ts` (every layout uses it, no Home key).
- Background: full-screen warm sky picture (`ui/win/bg.jpg`, sky colour until it loads), no in-level scene behind. The title, coins, heroes and bar are one group centred between the coin bar and the buttons, scaled down as a whole on short screens.
- The big moment (flash, confetti cannons, fireworks) is still the in-level celebration (`gameView.celebrate`); the page adds only a little confetti behind the title.
- "Get xN" (`winAdTimes`) always shows when the build has ads and the level paid coins, loaded or not (a tap waits with a spinner); after the ad the coins roll to N times, the button greys out showing "+extra" and the coins fly to the coin bar.
- "Next" goes on to the following level, and is the only way an interstitial can show (`ads.json` `interstitial`, every other level); system back never shows one.
- Cards won in the level (combo cards; chest cards when a game turns level chests on) flip one second in, after the letters land. Window change: drawn again at the new size, no flips.
- Replay over a daily cap (only when `replay.rewardedPerDay` is positive): the coin line says so, no ad button.

**Revive** (popup): image + effect by fail reason ("Undo last three tiles", "+30 seconds") + one amber "Watch ad to revive"; to decline tap the X top right, then the fail popup. Once per level. Without ads, fail directly.

**Fail** (popup 640 x 640): sad image + reason + green "Retry" + cream "Home". With lives on, a "Life −1" row (only if one was lost) and the popup is 60 taller.

## 9. Settings and common popups (`ui/popups.ts`)

**Settings / pause** `settingsPopup('home' | 'pause')`:

```
        ┌────────────────────┐
        │      Settings     (×)│  ← title 66 in the board's head, Close in the same line
        │ 🎵 Music       [●━] │  ← pale blue rows 556x96: icon 48 + name 32 pt + switch 116x55
        │ 🔊 Sound       [●━] │
        │ 📳 Vibration   [●━] │
        │ 🌐 Language English > │  ← opens the language list (this platform's languages, languages in game.json)
        │ 👤 Profile          > │  ← only on home (the page holds sign-in, cloud save and data deletion, §6)
        │ [  Privacy policy   ] │  ← apps only (hasCapability)
        │ [  Privacy options  ] │  ← only when needed (EU UMP)
        │ [     Ad test       ] │  ← test mode (not in release builds, docs/10 §9)
        │ [  Difficulty lab   ] │  ← test mode
        │ [Home]   [ Retry ]   │  ← pause only
        └────────────────────┘
```

**Keys of every popup**: Close is `closeKey` (picture 72, tap 108) at the board's top right, never with a word; the title is large text in the board or a plain header, never a ribbon; one strong button; the second choice (Home, Back, Quit, Restore purchases) is cream with a coloured edge or the game's second colour, **never grey: grey means it cannot be pressed**.

**Popups hold only useful buttons**: one primary button per popup, at most two (option lists such as settings and lives excepted); useless ones don't appear.

- If there is a free way, show only the free one, no coin option, no "Give up": everyone taps the free one and extra buttons only get in the way; such popups have no X either.
- No free way: at most one watch-ad and one coin option, watch-ad as primary; builds without ads have no watch-ad option; in post-fail rescue popups an unaffordable coin option doesn't appear; a single remaining button is centred.
- "Give up", "Cancel", "Later" are never buttons: the X top right is that (`onX` in `openPopup` says where the X leads).

Other common popups: `livesPopup()` lives (four equal options: buy 1 with coins, refill with coins, watch an ad for 1, wait), `needCoins(shortfall)` not enough coins (watch an ad for coins), `rewardPopup(prizes, { coins })` you got (with a coin amount and ads available it adds "x2": "Claim" left and smaller, "x2" right, big and bright; closes only after the reward is delivered; stays open for another try if the ad wasn't finished or failed), `noAdsPopup()` Remove Ads explanation and price, `revealCards(cards)` new collection card flips (gold light, confetti and flash for rare and above), `confirmLeave()` leave confirmation, `giftPopup()` gift, `coinsFly()` coins fly to the top bar and roll, `watchAd(placement)` rewarded video (returns whether finished), `spend(coins)` spending (opens not enough coins automatically).

**Splash**: cold start shows the studio screen first (engine splash fades in -> `studio/splash.ts` continues drawing, blinks, fades out, `studio/README.md`); underneath, the loading page loads with its bar held at 0 (`loading.hold()` / `release()`). The iOS launch screen and Android window background are the same dark colour.

**Loading page** (`ui/loading.ts`): background + logo + progress bar + rotating tips (`BOOT_TIP_*`) + version number; WeChat adds the healthy-gaming notice. Failures retry silently 3 times, then show "Network is poor" and "Retry" while retrying automatically in the background.

## 10. Review checklist

Run after any new page or layout change (screenshot review, `docs/08`):

1. The primary action is clear within 3 seconds; only one visually strongest button on screen, in the lower-half thumb zone, height >= 96.
2. Tap targets >= 88x88; same-level elements share size, spacing and alignment.
3. Text >= 20 (body >= 28); not slanted; no overflow; no hard-coded copy.
4. Top and bottom clear of safe areas; nothing under the WeChat capsule row; fits 16:9 short and 4:3 wide screens.
5. All states exist: default, locked, red dot, loading, error, empty.
6. At most two ongoing animations, none competing with the primary button; entry <= 0.8 s; every tap has feedback.
7. Only `kit` widgets, no frames inside frames.
8. The fixed layout and its eye checks: `docs/08` §3, items 17-26.
