# tools/promo：推广视频的脚本

流程和规矩见 `docs/14-推广视频.md`。这里的脚本是 Mac 移动硬盘 `/Volumes/Lexar/游戏素材/_shared/tools/promo/` 那套的副本（2026-12-10 搬进底座），在 Mac 上跑（要 `/opt/homebrew/opt/ffmpeg-full`、Google Chrome、Python 3 + Pillow）。**以硬盘上那份为准**：推广机器人「推广视频」用的是硬盘上的；两边有改动时一起改。

仓库是公开的，这里不放密钥、账号编号、内网地址：Zernio 的配置从硬盘读，局域网共享的地址用环境变量 `LAN_SHARE` 传。

| 文件 | 干什么 |
|---|---|
| `rec_web.sh` | 对构建好的网页版逐关录屏：起本地服务、开临时 Chrome、机器人代打（或 `AUTOPLAY=0` + `ACTIONS` 按时间点点道具），录 1080×1920 带声音。调 `../record/rec.mjs` |
| `../record/rec.mjs` | 通过 Chrome 调试口录画布和游戏声音（`./run.sh record` 也用它） |
| `sheet.sh` | 视频出逐帧缩略图，挑时间点、查报错和广告占位条 |
| `promo_build.py` | 剪辑器：按剪辑单 JSON 出 9:16 成片（格式写在开头） |
| `r2_upload_worker.js` | 传视频到 R2 用的临时 Worker 模板（每次换新令牌，传完删掉） |
| `zernio/zn.py` | Zernio 定时发布：push / status / failed / now / replace / relink |
| `batch/` | 一批视频的脚本（2026-12 五款游戏那批）：`plan2.py`、`plan3.py` 排剪法和片段，`mkpools3.py` + `pools3.json` 片段池，`caps2.py` + `caps2.json` 字幕图，`gen_copy3.py` 文案和排期。新一批复制到硬盘的 `b<N>/` 再改 |
| `examples/` | 录制、成批出片、返工、上传的例子脚本 |
