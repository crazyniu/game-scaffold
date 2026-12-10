# 排行榜和成就：两个商店后台要建的东西

规则见 `docs/01` 第 4.14 节，怎么打开见 `docs/10` 第 5.4 节，代码分层见 `docs/04` 第 6.1 节。这份是做法，照 Animal Out 2026-12-08 在两个后台实际建过一遍整理的。每个游戏把自己的编号、现状记在这份文件最后。

**游戏里的榜单页先画模拟榜**（`config/home.json` 的 `rank.source` = `demo`）：分数、成就照常交到平台的榜和成就上，只是游戏里不读；玩家多了以后把它改成 `platform` 发新版。

## 要建的

| 游戏里的编号 | 是什么 | iOS | Android |
|---|---|---|---|
| `level` | 排行榜：通过的关卡数，整数，越大越靠前 | `<iapPrefix>rank.level`，经典排行榜，Best Score，High to Low | 数字、0 位小数、高分靠前、防篡改开着、不设限值 |
| `week` | 排行榜：本周清掉的数量 | `<iapPrefix>rank.week`，**周期性排行榜**（见下面「App Store Connect」） | 同上；读的是它的「本周」，不用另建周榜 |
| `config/home.json` 的 `achievements` 清单 | 成就（底座带 10 个） | `<iapPrefix>ach.<编号>`，不隐藏、不能重复达成 | **普通成就，不要分步的**；初始状态「已显示」 |

- 名字：成就用 `i18n/strings.csv` 的 `ACH_<编号大写>`；说明和点数在 `store/achievements.csv`（改门槛要跟着改，`client/tests/rank.test.ts` 会查编号）；榜的名字在 `store/leaderboards.csv`。
- 图标：`store/achievements/<编号>.png`、`store/leaderboards/<编号>.png`，512×512，`tools/store/achievements.py` 出（底座里是 Animal Out 的图，当占位，新游戏要换）。
- **周榜两边不同名**：iOS 的周期性排行榜每期只有这一周，叫「本周 …」；Play 游戏的界面里同一个榜能切到「全部」（历来最好的一周），叫「一周 …」。
- **苹果的榜名最长 30 个字**，长的语言（意大利语常超）在后台里换短的，游戏里的不变。
- 点数两个平台上限都是 1000，留着以后加。
- 编号填进 `game.json` 的 `ios.gameCenter`、`android.playGames` → `./run.sh native-apply`。

## 上线以后改不了的

- **Play 游戏服务一发布**：成就删不掉、类型和初始状态改不了，榜的排名顺序和限值改不了。以后再加成就、改名字，改完还要再点一次「检查并发布」。发布要用户点头。
- **苹果的榜和成就要跟一个版本一起送审**：版本页里 Game Center 一栏勾上，把榜和成就加进同一次送审。上线以后删不掉，只能归档。周榜第一期开始之前读周榜是空的。
- **验**：用商店装的包（Play 内部测试 / TestFlight），步骤见 `docs/06` 第 6 节「排行榜和成就」。

## 加一个成就

`config/home.json` 的清单 → `ACH_*` 文案 → `store/achievements.csv` → `tools/store/achievements.py` 里配图标 → 两个后台各建一个 → 编号填进 `game.json` → `./run.sh native-apply`。

## App Store Connect

用用户登录着的浏览器调后台自己的接口（`/iris/` 开头，和 App Store Connect API 同一套；浏览器每次用都要用户同意）。Game Center 用 v2 的那组（v1 的建榜、建成就已经停用）。

- App 以前没开过 Game Center 的，先建 `gameCenterDetails`。
- 建榜 `POST /v2/gameCenterLeaderboards`、建成就 `POST /v2/gameCenterAchievements`，请求里要同时带一个新版本（`versions` 关系 + `included` 里一条 `gameCenterLeaderboardVersions` / `gameCenterAchievementVersions`）；名字、说明挂在这个版本下面（`/v2/gameCenter…Localizations`），图标又挂在每种语言下面（`/v2/gameCenter…Images`：建记录 → 按回来的地址 PUT 文件 → 把 `uploaded` 改成 true）。所以 N 个成就 × 18 种语言是 18N 张图，写脚本循环。
- 周期性排行榜的三个值：`recurrenceStartDate` 不能是过去的时间（取下一个周日，和 `home.json` 的 `rank.weekStartUtcHour` 对上）；`recurrenceDuration` 要带时间部分，`PT168H` 收、`P7D` 不收；`recurrenceRule` 只收 `FREQ=MINUTELY|HOURLY|DAILY;INTERVAL=n`，每周重开写成 `FREQ=DAILY;INTERVAL=7`。
- 语言码：`zh-Hans`、`zh-Hant`、`en-US`、`ja`、`ko`、`de-DE`、`fr-FR`、`es-ES`、`pt-BR`、`it`、`ru`、`tr`、`id`、`bn-BD`、`vi`、`th`、`hi`、`ar-SA`，18 种都收。
- 成就每种语言填名字、达成前的说明、达成后的说明（两处可以同一句）和图标。建完逐项读回来核一遍。

## Play 管理中心（Play 游戏服务）

没有公开接口，在网页上操作。

- 先在「配置 → 修改属性 → 管理翻译」里把语言加上、每种语言填显示名称和说明，否则成就、榜填不了别的语言。语言码见 `store/listing.md`。
- 成就用「导入成就」一次传一个 ZIP：`AchievementsMetadata.csv`（名称、说明、是否分步、步数、初始状态、点数、顺序，默认语言）、`AchievementsLocalizations.csv`（名称、译名、译文说明、语言码，不含默认语言）、`AchievementsIconsMappings.csv`（名称、图标文件名）和图标，都放在最外层，**CSV 不带表头**。带逗号的名字和说明用引号包起来能收（官方说明写的是不能带逗号）。传完点「保存为草稿」。
- 排行榜没有导入，逐个建：每种语言填名字、传图标、存草稿。
- Play 游戏服务和云存档是同一个项目、同一个 SDK（`docs/10` 第 5.2 节），先建好云存档的项目再加榜和成就。

## 这个游戏的现状

TODO：建好以后在这里记两边的编号、发布 / 送审状态、还没验的。
