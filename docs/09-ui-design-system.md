# 09 UI design system (colours, fonts, widgets, page layouts)

This UI is the scaffold's final version. **Since 2026-12-10 home, tab bar, daily gift / gift / market, shop, leaderboard and profile use the layouts Animal Out accepted page by page on a real phone** (dark frosted panels, blurred background, bottom tab bar, §5-7); level shell, settings, result and popups are unchanged. **New games don't redesign layouts**: follow this doc, changing only the colour theme (optional), backgrounds, icon art and copy. Ask the owner before changing a layout.

**Two UI themes** (owner 2026-12-12): **theme 1** is the frosted / flat look this doc describes (§2-9); **theme 2 (candy, the default)** is a bright glossy casual-game look restyled from a peer game the owner picked: every frame is its own bitmap drawn by `tools/art/candy_skin.py` (cream-rimmed glossy buttons, square switch keys, vivid-blue popup boards with a gold and cream rim, blue title ribbon, red round close key, cream shop cards with coloured strips and corner sashes, orange section heads on a gold line, striped awning over sub-page heads, white coin pill, blue tab bar whose selected tab is a raised tile with its name; text white with a near-black outline). Pages keep naming the theme 1 parts; `kit.skinPath` swaps in the candy bitmap (`THEME` table), and only the layouts that differ branch on `kit.candyUi()` (popup title and close key, settings, page head and coin bar, page background, round keys, tab bar, shop). `config/home.json`: `theme` (1 or 2) is what store builds always use; `themeSwitch: true` adds a row at the bottom of home settings in every non-store build: a yellow "UI theme" button opening the list of all themes (`kit.UI_THEMES`; picking one saves it in `settings.theme` and redraws every page, `onUiTheme` → `ui.rebuild`) and a blue "Result screens" button opening the result screen gallery (below); store builds never show it. A new theme is one more `UI_THEMES` entry (its part table, outline colour and weight) plus branches where its layouts differ. `tabStyle` (optional) forces the bar look regardless of theme. Default tabs: Shop · Main · Map (`store`, `home`, `levels`); leaderboard and achievements are home side keys hidden until their open level (`open.rank`, `open.achievements`).

All UI is **generated in code** (no prefabs, no editor scenes): `ui/kit.ts` provides widgets, `ui/shell.ts` manages pages and headers, `ui/popup.ts` manages popups. Page code only composes widgets, **never draws raw colour blocks or positions title plates itself**.

## 1. Canvas and coordinates

| Item | Value |
|---|---|
| Design resolution | 750 x 1334 portrait, origin at screen centre, y up |
| Fit | Phones fit width (width fixed at 750; each page distributes extra height on tall screens); screens wider than 750:1334 (tablets, foldables, mini game windows on desktop) fit height instead (`Boot.ts` picks by ratio) |
| Safe areas | `Screen.top` / `Screen.bottom` already exclude notch, Dynamic Island, status bar and gesture bar; every page lays out within them. Left and right too (curved screens, landscape windows): the larger of the two (max 80); buttons, top bars, coin bars, board, tray and cards near the edges use `Screen.left` / `Screen.right` / `Screen.innerW`, backgrounds still fill; ordinary phones held upright have 0, layout unchanged |
| Relayout on window change | Foldable open / close, split screen, resizing a desktop window, navigation mode change: `Boot` checks the window size every second, and on change or right after returning to foreground measures safe areas for a few seconds; once stable (two identical seconds), with no popup or overlay and the page idle (`Page.canRelayout`), it re-picks the design resolution, re-measures safe areas, then `ui.relayout`: ordinary pages rebuild at the new size and stay on the same page; the level redraws the current board without restarting |
| WeChat capsule | When `Screen.cap` is set, headers (back key, title, home top bar, level top bar) move onto the capsule row (`Screen.headY`, height `Screen.headH`, right edge up to `Screen.headRight`); pages with headers lay out from `Screen.headTop` down |
| Image scale | All bitmaps are 3x: display size = pixels / 3 (`kit.RES`) |
| Debug | URL `?notch=1` simulates Dynamic Island and gesture bar, `?capsule=1` adds the WeChat capsule |
| Ratios to verify | 16:9 (short, must fit even with the capsule), 19.5:9, 21:9, 4:3 (tablet) |

## 2. Colours

The UI is **flat solid colour**: no gradients, highlights or outlines. Raised parts only get a thick darker same-hue bottom edge (about 11% of the part's height). Colours live in two places, `tools/art/flat_skin.py` (part images) and `ui/kit.ts` (text colours); a new theme changes both and regenerates the part images.

| Use | Face | Bottom / dark | Used for |
|---|---|---|---|
| Primary action (green) | `#3CC62B` | `#268F1B` | The single primary button per screen: Play, Next, Claim, Buy |
| Secondary action (blue) | `#3F8DFF` | `#1E55C4` | Secondary buttons, icon keys (back, settings), level buttons |
| Reward / ad (amber) | `#FFAA1C` | `#D07C00` | Watch ad, double, claim reward |
| Danger / close (red) | `#F2553E` | `#BC3320` | Close key, count badges, give up |
| Disabled (grey) | `#B4C0CF` | `#8894A8` | Locked, uses exhausted |
| Title and label plates | `#2B7BEF` | `#1A52BE` | Page titles, home entry labels |
| Blue blocks | `#3585F2` | `#1D58C2` | Product cards, task cards, album cards, list rows |
| Gold blocks | `#FFB62E` | `#D98A00` | Today's claimable cell, highlighted rewards |
| White container | white | - | Popup boards, panels, home top-bar info pills |
| Cells in containers | `#E4EEFB` | - | Settings rows, info cells (light blue, not raised) |
| In-level info pill | Translucent dark blue (`f_hud`) | - | Level progress and timer; coin pill top right on sub-pages |
| Progress fill | green `#43CF2F` · yellow `#FFC531` · blue `#4DA3FF` · purple `#A066F5` | track `#D3E1F4` (light) / dark translucent (dark) | |
| Rarity | common ice blue `#7FB6F5` · uncommon grass green `#59CC4A` · rare sky blue `#3F8DFF` · epic purple `#A066F5` · legendary gold `#FFB62E` | | Card frames, name plates, glows |
| Level types | hard orange `#FF7A3D` · super hard purple `#8E5CF7` | | Badges, level-select dots, start banner |
| Combo tiers | blue `(110,215,255)` · gold `(255,214,64)` · red `(255,110,80)` · purple `(214,130,255)` | | Combo frame glow, rays, praise words |

**Text colour is automatic**: each part registers its "ink" when built (`PART_INK` in `kit.ts`); text and white icons take the nearest ancestor's ink, so page code doesn't specify it:

- Dark backgrounds / directly on the scene: white text + dark blue outline (`#0B2A73`) + a darker hard shadow.
- White containers, light cells: dark navy text `#1F56B0`, no outline; white icons tinted blue `#3F8DFF`.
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
| Button | `button(parent, { color: 'green'\|'blue'\|'yellow'\|'red'\|'gray', w, h, label, icon, onTap })` | Returns `Btn`: `setLabel / setColor / setEnabled`. Press scales to 0.96 and darkens |
| Two-line button | `twoLines(btn, main, small, smallIcon)` | e.g. "Buy / coins 100" |
| Icon key | `keyButton(parent, 'blue'\|'green'\|'red', glyph, size, fn)`, `iconButton()` | Back, settings, close, plus |
| Info pill | `capsule(parent, w, h, icon, s, size, skin, widest)` | Coins, lives, progress; `widest` sizes by the longest form so content changes don't jump |
| Progress bar | `progressBar(parent, w, h, 'green'\|'yellow'\|'blue')` | `set(0..1)` |
| Red dot | `redDot(parent, x, y)` | Something to claim |
| Art digits | `artNumber(node, '×12', h)` | Combo digits (images `skin/j_dg_*`) |
| Page title plate | `pageTitle(parent, s)` | Normally via `pageHead()` |
| Tap | `onTap(node, fn, { press, sound })` | Press scaling, drags don't count, tap sound |
| Effect bits | `fxImg()` / `recycleFx()` | Sparks and glints use the object pool |

Frosted widgets (`ui/glass.ts`, used by home, tab pages, gift, market, profile):

| Widget | Function | Note |
|---|---|---|
| Frosted round key | `glassKey(parent, icon, diameter, fn)` | Home entry keys, avatar key, leaderboard achievement key; in-level booster keys `propKey` share the same disc (`ui/clay/prop_disc`) |
| Frosted panel / cell | `glassPanel(parent, w, h)`, `glassCell(parent, w, h)` | Dark panel, light cell inside panels (nine-slice) |
| Page background | `pageBg(root)` | Blurred home background `ui/bg/page.jpg` |
| Coin bar | `coinBar(parent, s, onTap)` | On home and in level; sub-pages top right use `pageHead({ coins: true })` |
| Glow, spotlight | `halo(parent, size, rays)`, `spotlight(parent, radius, dim)` | Rotating glow behind things; tutorials dim the screen except one circle |
| Text pill | `textPill(parent, bg, text, size, h, maxW)` | One line of text on a pill (weekly countdown etc.) |
| Bottom padding for scrolling | `bottomPad()`; tab pages use `tabPad()` | The last item stops above the safe area / tab bar |

Icons (white flat icons on keys and buttons): `kit/ic_back` `ic_x` `ic_plus` `ic_gear` `ic_video` `ic_check` `ic_music` `ic_sound` `ic_vibrate` `ic_globe` `ic_timer` `ic_lock`.

Animation (`ui/fx.ts`): `popIn`, `fadeIn`, `breathe`, `wiggle`, `bob`, `shake`, `trauma` (screen shake), `punch`, `squash`, `flyArc`, `countUp`, `cannon` / `confetti`, `sparkle`, `ring` (shockwave), `rayBurst`, `glowPop`, `flash`, `floatUp`, `delay`. Page entry uses `shell.enterStagger(nodes)` (staggered pop-in, total <= 0.8 s).

## 5. Shell (`ui/shell.ts`) and tab bar (`pages/tabs.ts`)

- **Bottom tab bar** (default layout since 2026-12-10, from Animal Out): Shop · Gallery · Home · Levels · Leaderboard (`tabs` in `config/home.json`, left to right; owner 2026-12-10: **always five tabs**; the album is off by default, so the progress-picture gallery `pictures` is the fifth, icon `clay/ic_pictures`; a game with the album on can put `collect` in its place). One dark translucent band rises from the bottom screen edge (150 high, half sunk into the bottom safe area) with a thin light line on top; unselected tabs show only a colour icon, no text; the selected one is a gold cell (`kit/cell_gold`, 140x146) poking up 26, with a larger icon (120) and no name (owner 2026-12-10: the page it opens shows its title). Shop exists only if purchases are possible (`storeOpen()`), Leaderboard only if this build has platform boards or the simulated board, Collection once unlocked; missing ones aren't placed and the rest share the width. Off home, the "Home" tab shows a red dot when something on home is claimable (gift, market). The bar lives in the shell's bars layer (above pages, below popups), so it doesn't fade or flicker on page changes. Every tab tap, the selected one included, plays the bubbly `pop` (random pitch) and a light buzz (none when vibration is off in settings; owner 2026-12-10: the old 0.1 s `tab` tick was hard to hear and there was no vibration).
- **Tab pages**: call `showTabs('<page>')` in `show()` and `hideTabs('<page>')` in `hide()`; no back key in the header (`pageHead(..., { back: !tabsOn() })`: in the simple layout they get one); content lays out above `barClear()`, scrollable lists add `tabPad()` to their content height (the last item stops above the protruding gold cell). Other pages (gift, market, profile, shop, daily challenge...) are entered from home or tabs and have a back key top left.
- `ui.go(name, arg)` changes page and records history, `ui.back()` goes back through it, and history clears on reaching home. **Level-gated pages** (`PAGE_FEATURE`) turn into the lock page via `go()` while locked; tabs and home entry keys don't use the lock page: tapping says "N more levels to unlock" on the spot (state levels remaining, not "level N"; Animal Out's owner found that unclear); the leaderboard can still be entered and draws a big locked trophy.
- **Page classes**: extend `Page` and implement `build(root)` (once), `show(arg)` (each entry), `refresh()` (save changed, midnight passed; redraw numbers and red dots), `adsChanged()` (ad loaded / gone; defaults to a full `refresh`; pages without ad entries override it to do nothing), `canRelayout()` / `relayout()`, `hide()`, `back()`. Register in `Boot.ts` with `ui.register('<name>', () => new XxxPage())`. Home draws its own avatar, coins and settings at the top (not the shell's top bar).
- **Sub-page header** `pageHead(parent, title, { coins?, back?, plate?, title? })`: blue back key top left (`back: false` omits it), centred title (`plate: false` = no title plate, white outlined 50 pt text; all new pages do this), coin bar top right (`coins: true`). **Scrollable pages keep the title fixed and scroll only the content**: `pageScroller(parent, w, fixedNode, top)` creates the scroll area (from `top` to the bottom screen edge, content clipped at that line as it scrolls up; dragging on the title strip scrolls too); pages that redraw their title use `title: false` and `headTitle()` in their own layer. **Lists draw all the way to the bottom screen edge**, cards sliding out from under it, no empty strip at the bottom; scrolled to the end, the last item stops above the safe area (`bottomPad()`) or the tab bar (`tabPad()`).
- **Toast** `ui.toast(text)`, **full-screen input block** `ui.busy(true/false, spinner)`, **popup** `openPopup({ w, h, title, noClose, tapOutside, onClose, onX })`: unchanged (white rounded board, straight blue title plate, red close key top right). **Features are full pages, not popups**: popups only for rewards (`rewardPopup`), not enough coins (`needCoins`), sign-in, settings and confirmations.

## 6. Home (`pages/home.ts`)

```
┌───────────────────────────────┐
│ (avatar) [🪙 9999]          (⚙) │ ← avatar key 88 top left (profile), coin bar to its right (shop), settings key 76 top right
│          [▓▓▓░░ 2/4 🎁]         │ ← progress reward bar: levels to the next chest level; tap opens level select
│ (gift)                          │ ← left column: frosted round entry keys 124, big colour icon only, no names
│ (market)      (showcase)        │    (side in home.json: market by default; gift, daily, wheel, tasks also possible; no sign-in key)
│                                 │
│      ┌────────────────┐        │
│      │    Level 12     │        │ ← green Play button 460x132, level number on the button (60 pt), breathing shell
│      └────────────────┘        │
│ 🛒   🖼  [ 🏠 ]  🗺   🏆         │ ← bottom tab bar, the selected gold cell pokes up
└───────────────────────────────┘
```

- **Background**: `bg/home` fills the screen. No game-name title image; the upper half is background and showcase.
- **Avatar key** (`glassKey` in `ui/glass.ts`, dark translucent frosted round key 88, image `ui/avatar/<avatar>.png`): aligned with the entry column below; the coin bar (`coinBar`) sits to its right and opens the shop (only if purchases are possible). **Settings key top right** is the scaffold's blue icon key 76 and opens the settings popup (in test builds tapping its title opens test mode, `docs/10` §9).
- **Entry keys**: dark translucent frosted round keys 124 (`glassKey`; the disc `ui/clay/prop_disc.png` is computed by `client/tools/clay_shapes.py`) with a big colour icon (`ui/clay/ic_*`, 70% of the key), no names. Stacked top to bottom, 150 apart; on short screens the spacing shrinks when the gap to the Play button falls below 24. Something to claim: red dot top right. Locked: icon greyed (not made transparent: transparency on a translucent key looks grey and dirty) with a small lock bottom right; tapping says how many levels remain. Sign-in opens the sign-in popup, others open full pages.
- **Progress picture strip** (replaced the milestone bar, #28; `docs/01` §4.15): centred below the coin bar: the current picture's thumbnail (72 wide, 4:5, covered pieces dark) and a green bar "n/20" with the count in the middle; red dot on the thumbnail while a finished picture's reward waits; tap opens the gallery page.
- **Showcase** `HomeShow` (`game/homeShow.ts`, written by each game): from below the progress picture strip to above the Play button. Code-drawn, 3D, or characters painted straight into the background (what Animal Out ended up with: the barn and animals on the fence are in the background image; the 3D mascot was removed).
- **Play button**: the scaffold's green primary button reading "Level N" (no separate level line); it breathes inside a shell (the button scales itself on press; the two animations can't share a node). Hard and super-hard levels get a small same-colour badge top right. A new save goes straight into level 1 on first launch.
- **Two layouts** (`layout` in `home.json`, owner 2026-12-10, scaffold #30), same widgets and look in both, pick per game:
  - **`tabs`** (default, the sketch above): bottom tab bar; for games with many features (shop, gallery, level select, leaderboard each a tab).
  - **`simple`**: no tab bar; for games with few features. The tab pages (`tabs` in `home.json` minus home, same filters: shop only with purchases, leaderboard only with boards, collection only when open; the gallery is left out, the home picture strip opens it) become frosted keys in a **right column** under the settings key, same size and spacing as the left column; those pages show a blue back key; the Play button sits lower (no bar to clear). `showTabs` / `hideTabs` do nothing, `barTop()` is the screen bottom.

```
simple                            
┌───────────────────────────────┐
│ (avatar) [🪙 9999]          (⚙) │
│          [▓▓▓░░ 2/4 🎁]         │
│ (market)                 (🛒)   │ ← right column: the tab pages as keys (shop, collection, levels, leaderboard)
│              (showcase)  (🗺)   │
│                          (🏆)   │
│      ┌────────────────┐        │
│      │    Level 12     │        │
│      └────────────────┘        │
└───────────────────────────────┘
```

- **Returning home**: red dots, locks and coins refresh; newly unlocked entries first show the "new feature" guide; otherwise pop the daily gift if claimable, at most once per app launch (owner 2026-12-10 evening; `arriveHome` in `pages/side.ts`).

## 7. Sub-pages

**These pages share one look** (scaffold widgets + their own layouts; Animal Out owner 2026-12-07: "build on the scaffold, not 1:1 with it"):

- **Background** `pageBg`: the home background blurred and darkened, with extra darkening on the lower half (`ui/bg/page.jpg`, computed from `bg/home.jpg` by `client/tools/clay_shapes.py`; rerun after changing the home background).
- **Panels** `glassPanel`: dark frosted (`ui/clay/glass.png`, nine-slice, radius 36); small cells inside are light frosted `glassCell` (`ui/clay/glass_cell.png`, radius 28). Both computed by script from distance fields (cut-outs had jaggies).
- **The current cell is gold** (`kit/cell_gold`): today's daily gift card, your own row. Done gets a green check, not yet reached a small lock, unusable greyed.
- **Text**: white outlined text on backgrounds and frosted panels. No unnecessary small text; whatever an icon, dot or badge can say isn't written. At least 40 between a button and the name above it.
- **Buttons**: green primary action (claim, buy, price), yellow with a video icon for watch-ad, grey when unavailable. **The watch-ad reward button is the most prominent**: next to other buttons it sits on top, one size larger, always breathing (`fx.breathe`); the other is smaller and still.
- **Glow behind things** `halo`: a slowly rotating ray glow behind today's reward and the current gift box.
- Content width 702 (24 margin each side); content shorter than a screen shifts down a bit (35% space above, 65% below), and scales down proportionally on short screens; scrollable pages follow §5. Pages check the date every second and redraw for the new day after midnight.

| Page | Top to bottom |
|---|---|
| Daily gift (popup, `pages/side.ts`; replaces the 7-day sign-in, owner 2026-12-10) | 560 x 640 (owner 2026-12-10: 680 x 820 nearly filled the screen), title "Daily Gift". A gift box 120 with a glow (`icon/gift`, breathing); a gold card 480 x 200 (`kit/cell_gold`, rotating glow) with today's combo: each item an icon (up to 110) and its amount below, side by side (up to 4); a small grey "Once a day" only in once-a-day mode (builds without ads; every-launch mode states no limit); one button 400 x 96: yellow with the video icon "Claim" when the build has ads (breathing, the only button), green "Claim" without ads; grey "Claimed" if it was claimed meanwhile. Rules and numbers in `docs/01` §4.6 |
| Free gift `gift` (off by default, `docs/01` §4.6) | Three equal frosted wide cards (702 x 196): gift box on the left (150), contents in a light frosted strip in the middle, state on the right (opened: green check; current: yellow "Open" with ad; later: small lock). The current box has a glow behind it and wobbles gently; tapping the box opens it too |
| Market `market` | A small countdown "Restock in xx:xx:xx" right under the title; a frosted strip for watch-ad coins; 3 x 3 goods (one booster per row, x1, x3, x9 left to right), each a frosted card: image, amount bottom right, green price button; on-sale cells get a red tag top left; sold ones greyed with "Sold" on the button. At the bottom "Restock" (yellow, ad) |
| Shop `store` (tab) | Scrolls vertically. "Remove Ads" frosted wide card (only if not owned), bundles (coins and boosters laid out in a light block on the left, red "HOT" tag top left), coin packs in two columns (pricier = taller pile, green "Best value" tag), and at the very bottom "Restore purchases" as a single line of white text, no button. Prices are the store's local prices; products not found aren't shown (top of `pages/store.ts`) |
| Collection `collect` (tab) | Overview with total progress + final prize chest, album cards in two columns below; cards inside an album in 3 columns (back key top left returns to the overview). A game's own collections (skins, trails, themes...) become tabs on this page; Animal Out's version is its `docs/ux/herd-collection.md` |
| Levels `levels` (tab) | Animal Out's "pasture path" (owner 2026-12-12; replaced the chapter map and the 4 x 5 grid): a sandy road winds up a top-down lawn, one stop per level, scrolls up and down, opens with the next level a little below the middle. Every `map.every` levels a block in its own season (lawn and road colours, trees, decor; summer, autumn, winter, spring by default), blended into the next. Roadside props (trees, pines, hay, ponds, fences, flowers) and smaller lawn decor from `ui/map/`, patches, grass tufts and flower patches drawn in code. Stops: cleared green disc 104 + check, next level gold 136 breathing with a glow, the rest the dark frosted disc with a lock (tap: shake + "Beat earlier levels first"). Beside a stop: the booster unlocked there (`features.skill_<id>`), a chest on progress-chest levels until cleared. The path ends `map.ahead` stops past the next level (end of that block); past it two faded stops and a sign "N more levels ahead". Head: title without plate over a dark green scrim fading down; no back key (simple layout: back key). Only blocks near the screen are built. Code `pages/levels.ts`, positions `core/meta/levelMap.ts`, numbers `home.json` `map` |
| Leaderboard `rank` (tab) | A frosted round key (medal) top right opens the platform's achievement UI. Tab strip "Levels / This week" (702 x 92, the selected half on light frost), a line of small text below (what the board ranks, weekly reset in N days); frosted wide rows (702 x 108): rank (medals for top three), avatar, name, score (yellow, right-aligned), your own row gold; **your own row is also pinned at the bottom** (above the tab bar, on a dark strip). Before unlock: big locked trophy + "N more levels to unlock the leaderboard". Loading / nobody ranked / can't load ("Retry") / signed out ("Sign in") are each one sentence in a panel |
| Profile `profile` | From the home avatar key, with back key and coin bar. Three frosted panels: card (avatar in a gold cell, name, a pill with platform account and level, a small "Sign in" key on the right when signed out), stats (two rows of three: big yellow number above, small white label below), avatars (title and a grey hint line each on their own line, then a row of 6; the one in use gold with a check; tap to switch at once) |
| Achievements `achievements` | From the home key (trophy) or the profile's achievements cell, back key and coin bar. Title fixed, list scrolls to the bottom edge. Top: frosted summary panel "Done n/N" + yellow bar. Then one wide frosted row (176 high) per achievement: icon on a light cell (grey until done), name, grey line of what to do, progress bar with "n/need", reward icons with amounts under it; right side a green breathing "Claim", a check once claimed, or grey "In progress". Claimable rows first, then closest to done, claimed last |
| Gallery `pictures` (tab) | A tab of the default bar, also opened from the progress picture strip on home; coin bar (back key only when it isn't a tab), red dot on its tab while a finished picture's reward waits; title fixed, the list scrolls. Summary glass panel "Finished x / N" + yellow bar (+ green Claim while a reward waits), then 2 glass cards per row: the picture 4:5 (finished in colour + check under it, current with dark covered pieces + yellow "n%", later grey + lock). Reveal popup on home: picture 440 wide, pieces pop open with stars, bar "n/20", Continue or (finished) "Picture complete!" + breathing Claim (`docs/01` §4.15) |
| Daily challenge, wheel, tasks | The scaffold's older pages (`pages/daily.ts`, `wheel.ts`, `tasks.ts`), placeable in the home left column (`side` in `home.json`); a new game using them re-lays them out in this section's style |
| Lock `lock` | Big icon + "Unlocks at level N" + what it gives once unlocked + "Go play" |

## 8. Level shell (`game/gameView.ts`)

```
┌───────────────────────────────┐
│ [★ 12/36]   Level 12 [Hard]   [⚙] │ ← top bar: progress pill left (translucent dark blue + white), level number centre (timer on timed levels), settings key 74 right
│                                 │    WeChat: settings key leftmost, progress right after, the whole row on the capsule row
│                                 │
│           ( board )             │ ← play area: all height between the top bar and the combo meter, as large as possible
│                                 │
│                                 │
│          Combo x8               │ ← combo meter (art digits without a plate, one row above the tray)
│ [□][□][□][□][□][□][□]           │ ← holding tray: 7 slots (empty slots flash red when 2 remain)
│  [↶]   [💡]   [⇄]               │ ← booster bar: 104 translucent dark blue cells, icon + name, count badge top right
└───────────────────────────────┘
```

- **Booster keys**: locked = grey + lock + "Level N"; with stock show the count, free shows "Free", out of stock a green plus top right (tap opens the buy popup: coins / watch an ad for one). When the tray is nearly full, boosters that can help glow and bounce, and the most fitting one gets a small hand. The first time a newly unlocked booster can be used, the screen dims leaving only that key tappable (forced tutorial).
- **Hints**: after a few idle seconds (shorter in the first two levels) a ring lights on the thing to tap; tutorial levels add a finger.
- **Full-screen combo** (scaffold; reused when gameplay changes, the gameplay only calls `hitCombo` on a "hit"): from `startAt` the combo meter pops up and the number slams in; every hit: tier-coloured soft glow and shockwave, the whole board hitches, the four-edge frame flashes; ongoing: the frame breathes, background rays rotate, glints rise, brighter and faster with higher tiers; tier up: praise word (Chinese uses art images `j_praise_1..4`, other languages text) slams in big + full-screen flash + rays + two shockwaves + screen shake + confetti from both bottom corners, red tier and above add fireworks, then it pauses, shrinks and flies into the meter; chain broken: the number greys, shakes, drops and fades (silently).
- **Win celebration**: half-beat pause -> white flash, rays, screen shake, confetti from both corners, three fireworks, about 0.9 s (`win.celebrate` in `game_ui.json`) before the result. **This is the only big moment of a win**; the result page has only small motions: a chain of big moments means no emphasis.
- **Hard-level banner**: hard and super-hard levels open with a banner sliding in from the left, "Hard level! Win 60 coins", which pauses, then shrinks into the top-bar badge; tapping the board dismisses it at once.
- **Pause** (settings key): the same popup as home settings (`settingsPopup('pause')`) with "Home" and "Retry" added; with lives on, leaving after moving asks for confirmation (costs a life).

**Result** (`game/result.ts`, `game/winTitle.ts`; Animal Out's win screen, owner 2026-12-12: "the scaffold matches Animal Out", it replaced the white card with stars, chest and card flips). A whole page over the level:

**Result layouts** (owner 2026-12-12: several to pick from): the result page keeps the rules (coins, the xN ad, banner, cards, leaving; `game/result.ts`) and draws one of the layouts in `game/resultStyles.ts`: `sky` (the page described above, `game/resultSky.ts`) and `board` (page background, a popup board with the title ribbon holding the heroes, coins and chest bar, the buttons under it; `game/resultBoard.ts`). `game_ui.json` `win.style` picks the shipped one. The test-build gallery `resultlab` (home settings → "Result screens", `pages/resultLab.ts`) shows every layout small with sample data and opens each full screen (nothing paid, no real ad, buttons return). Layouts use kit buttons and `boardFrame`, so they follow the UI theme; a new layout is a file with a `ResultStyle` added to `RESULT_STYLES`.

```
[🪙 1,234]                        coin bar top left (as on home): the ad's extra coins fly into it
                                 
       G R E A T !                six coloured letter pictures (ui/win/*.png) drop one by one, squash, bounce,
                                  then wave together and hop left to right every few seconds; not translated
    🪙 +36  [COMBO +12]           the level's coins; combo coins also as a small pill (only when there were any)
      ( heroes cheering )         homeDeco.hero cards hopping in front of slow rays (placeholder for the mascot;
                                  Animal Out: a 3D cow waving with four animals of the level)
  [▓▓▓▓▓░░░ 3/5]  [chest]         bar to the next progress chest + "Reward in 2 levels" ("+50" and an open chest on a chest level);
                                  no bar past the last chest
     [ ▶ Get x4         ]         big yellow watch-ad button 440 x 116, breathing (only with ads and coins to multiply)
  [🏠] [    NEXT    ]             blue Home key 112 x 92 (icon only) + green Next 314 x 92 (Next breathes when there is no ad button)
[             banner             ] bn_result, when loaded; the buttons move up above it
```

- Background: full-screen warm sky picture (`ui/win/bg.jpg`, sky colour until it loads), no in-level scene behind. The title, coins, heroes and bar are one group centred between the coin bar and the buttons, scaled down as a whole on short screens.
- The big moment (flash, confetti cannons, fireworks) is still the in-level celebration (`gameView.celebrate`); the page adds only a little confetti behind the title.
- "Get xN" (`winAdTimes`) always shows when the build has ads and the level paid coins, loaded or not (a tap waits with a spinner); after the ad the coins roll to N times, the button greys out showing "+extra" and the coins fly to the coin bar.
- "Next" goes on to the following level, and is the only way an interstitial can show (`ads.json` `interstitial`, every other level); Home and system back never show one.
- Cards won in the level (combo cards; chest cards when a game turns level chests on) flip one second in, after the letters land. Window change: drawn again at the new size, no flips.
- Replay over a daily cap (only when `replay.rewardedPerDay` is positive): the coin line says so, no ad button.

**Revive** (popup): image + effect by fail reason ("Undo last three tiles", "+30 seconds") + one amber "Watch ad to revive"; to decline tap the X top right, then the fail popup. Once per level. Without ads, fail directly.

**Fail** (popup 640 x 640): sad image + reason + green "Retry" + blue "Home". With lives on, a "Life −1" row (only if one was lost) and the popup is 60 taller.

## 9. Settings and common popups (`ui/popups.ts`)

**Settings / pause** `settingsPopup('home' | 'pause')`:

```
        ┌───[ Settings ]────┐(×)
        │ 🎵 Music       [●━] │  ← light blue rows 556x96: icon 48 + name 32 pt + switch 116x55
        │ 🔊 Sound       [●━] │
        │ 📳 Vibration   [●━] │
        │ 🌐 Language English > │  ← opens the language list (this platform's languages, languages in game.json)
        │ [  Privacy policy   ] │  ← apps only (hasCapability)
        │ [  Privacy options  ] │  ← only when needed (EU UMP)
        │ [     Ad test       ] │  ← test mode (not in release builds, docs/10 §9)
        │ [  Difficulty lab   ] │  ← test mode
        │ [Home]   [ Retry ]   │  ← pause only
        └────────────────────┘
```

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
