# 下课见 · After the Bell

[在线试玩](https://game.thewyj.uk/after-the-bell/) · [AGPL-3.0-only](LICENSE) · [署名](NOTICE) · [独立内容](ASSET_LICENSE.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

Original software by [WYJ0904](https://www.thewyj.uk) — [https://www.thewyj.uk](https://www.thewyj.uk)

《下课见》是一部可以从十四个选择走向七个结局的中文视觉小说。WYJ0904 有权授权的原创程序代码采用 GNU AGPL 第 3 版。请按 [NOTICE](NOTICE) 保留作者及主页署名。剧情、美术、配音、音乐和品牌等独立内容的授权范围见 [ASSET_LICENSE.md](ASSET_LICENSE.md)。

[当前版本与构建说明](G4.md)


> [G4 当前维护说明](G4.md) · 下文为截至 G3 的版本记录。现行版以 G4 代码、签名清单与发行报告为准。

## 历史版本说明

> 当时的本地候选为 [G3 试玩版](http://127.0.0.1:4182/)，独立包在 `V1.0-G/最新试玩G3`。入口使用独立端口，存档与旧候选分开。下文开发命令以对应副本为准。门户与原工作区保持 G 基线，G3 的构建来源为交付根下 `R5/声画G3/project`。

当前为本地试玩候选。Gemini R5 已接入 405 条人物配音，详见[本轮演出交接](PERFORMANCE.md)。项目方本人试玩并明确批准前禁止上线。此前的 [WebP 维护交接](WEBP-RELEASE.md) 仅供历史参考。简体中文，纯静态、无登录、无联网模型、无云档。剧情与镜头文件包含剧透。请使用本地 HTTP 服务，双击 file 协议下的 HTML 不属于支持的运行方式。

## 本地试玩

旧版对照可使用[统一门户](http://127.0.0.1:4173/)、[门户内的下课见](http://127.0.0.1:4173/after-the-bell/)或 [G 封存独立版](http://127.0.0.1:4178/)。本机交付目录 `下课见-V1.0-全量重制/V1.0-G` 内的 `index.html` 可直接打开验收资料。游戏本身通过回环 HTTP 启动。封存包和后续修订包各有独立的文件清单。

## 隔离开发环境启动

保全当前工作区和既有构建后，在独立开发副本使用 Node.js 22.12 或以上版本和支持 ZIP 的 tar。已测试 Windows、Node 24、系统 tar。构建使用锁文件固定的 sharp 处理 WebP 和相纸合成，Playwright 仅用于浏览器验收。浏览器运行不需要这些依赖。

~~~powershell
npm ci
npm test
npm run build
npm start
~~~

打开 [独立版](http://127.0.0.1:4174/)。构建写入 dist/ 与 out/after-the-bell-v1.0.zip，ZIP 首层为 index.html。独立 ZIP 可解压后在其根目录执行 python -m http.server 4174 --bind 127.0.0.1。适用于支持相对路径的静态子目录。未上传 itch.io。

- 回车或空格显示全文或前进，数字键选择，H 暂时隐藏控件，Esc 恢复或打开设置。手机轻点画面推进。
- 点击章名回顾章节，回看里选择已读句并确认可以回退。改答会清除之后的选择。自动与已读快进在提醒、座位和选择处停下。
- 初次操作后才启动声音。静音、音量、文字速度和沿记忆走提示保存在本机。仅同一浏览器和同一来源共享进度，4173、4174、4178 及独立候选使用不同本机来源。想延续进度，请回到原入口。
- 自动档和六个手动槽使用 after-the-bell:v1:slot:0–6，个人设置、已读记录与相册在独立 profile 中。损坏或版本不符的数据保留，暂用内存。若浏览器禁用存储，关页会丢失暂存。
- 含校园冲突和隐私威胁转述。可跳过提示段落，保留必要事实与选项。

## 双游戏集成与回滚

门户沿用 `out/legacy` 已有本地副本，来源为 `651d3f7ce2e1bbc40d91dce878e1c481a1fd06b4`。保留旧作署名和第三方声明。无需读取或重建旧作源仓。已在运行的服务无需重启。

- 门户服务停止且 4173 空闲时，在项目根运行 `npm run preview`。首页按 `out/active.txt` 选择本地快照。旧入口为 `/fracture-files/`，本作为 `/after-the-bell/`。旧作回归仅限隔离副本，API 采用空测试环境。独立 ZIP 内没有旧作。
- `npm run integrate` 会读取现有构建和旧作副本、生成新快照并更新本地指针。仅在有集成需要时运行，事先记录现行指针。单独的 `dist` 不能替代门户快照。
- 仅在明确需要本地回滚、没有读写任务且目标快照已核验时，使用 `npm run rollback -- out/site-已核实编号`。记录原指针，逐个复核首页、两个游戏、旧深链和缺图 404。该命令不会迁移浏览器存档。具体快照和恢复路径见交付目录的恢复指南。

## 美术与验收

[定妆及连续性](art-source/CHARACTERS.md) · [屏幕交接](art-source/HANDOFF.md) · [素材来源](media/CREDITS.md) · [浏览器测试说明](qa/README.md)

返工构建按 performance/boards 的三个逐句镜头表和角色状态绑定素材，生成 out/cel-manifest.json。镜头跨多句时可复用，情节有变化则转切。正式包仅保留运行字段，原稿、清单、开发文档、旧 SVG 场景不随包发布。G 的 PNG 母版在 performance、art-source 和 hub。独立修订版的增量原画、提示词和构建脚本随交付证据留档。运行包内的 WebP 带内容摘要，引用由构建器生成。历史 Gemini 接收目录仅用于旧方案核查，不能覆盖已批准原图。
