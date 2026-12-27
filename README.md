# 下课见 · After the Bell

当前分支为演出返工试玩版，禁止发布。请先阅读 [本轮演出交接](PERFORMANCE.md)，其中标明未完成的中文配音。此前的 [WebP 维护交接](WEBP-RELEASE.md) 仅供历史参考。简体中文，纯静态、无登录、无联网模型、无云档。剧情与镜头文件包含剧透。请使用本地 HTTP 服务，双击 file 协议下的 HTML 不属于支持的运行方式。

## 启动

在本目录使用 Node.js 22.12 或以上版本和支持 ZIP 的 tar。已测试 Windows、Node 24、系统 tar。构建使用锁文件固定的 sharp 处理 WebP 和相纸合成，Playwright 仅用于浏览器验收。浏览器运行不需要这些依赖。

~~~powershell
npm ci
npm test
npm run build
npm start
~~~

打开 [独立版](http://127.0.0.1:4174/)。构建写入 dist/ 与 out/after-the-bell-v1.0.zip，ZIP 首层为 index.html。独立 ZIP 可解压后在其根目录执行 python -m http.server 4174 --bind 127.0.0.1。适用于支持相对路径的静态子目录。未上传 itch.io。

- 回车或空格显示全文或前进，数字键选择，H 暂时隐藏控件，Esc 恢复或打开设置。手机轻点画面推进。
- 点击章名回顾章节，回看里选择已读句并确认可以回退。改答会清除之后的选择。自动与已读快进在提醒、座位和选择处停下。
- 初次操作后才启动声音。静音、音量、文字速度和沿记忆走提示保存在本机。仅同一浏览器和同一来源共享进度，4173 与 4174 端口的浏览器存档相互独立。
- 自动档和六个手动槽使用 after-the-bell:v1:slot:0–6，个人设置、已读记录与相册在独立 profile 中。损坏或版本不符的数据保留，暂用内存。若浏览器禁用存储，关页会丢失暂存。
- 含校园冲突和隐私威胁转述。可跳过提示段落，保留必要事实与选项。

## 双游戏集成与回滚

只在 out/legacy 中以相邻 game1 的本地 Git 对象 651d3f7ce2e1bbc40d91dce878e1c481a1fd06b4 导出副本。该版本以 React 19、TypeScript 6 和 Vite 8 构建。未复制其登录、云保存、案件数据或生产配置到新游戏。独立引擎借鉴音频释放、恢复入口、资源校验、移动安全区和路线测试做法。

~~~powershell
npm run legacy
npm run integrate
npm run preview
~~~

旧版构建需要本机有 game1 该提交以及 npm 依赖缓存或网络。构建完成打开 [双游戏本地入口](http://127.0.0.1:4173/)。入口只有 HTML、CSS 和两张主视觉。旧首页挂在 /fracture-files/，旧游戏保留根下 /assets/、/play、/workbench、/forensics、/prototype 和 /api/。新游戏仅占 /after-the-bell/。合成目录保留旧版署名和第三方声明；独立构建不会碰另一款游戏。入口和子路径都没有全站 HTML 回退。旧项目的通配重写不得原样带入。服务仅监听本机，旧 API 使用原处理器与空测试环境，不连接生产。

更新时先记录 Get-Content out/active.txt。新游戏更新执行 npm run build，旧游戏更新独立核对并构建旧副本。之后统一运行 npm run integrate。它从两份构建和门户生成新的 out/site-数字 快照，校验新游戏文件和旧首页后更新本地指针。已有预览服务由指针读取，修改 API 代码时需重启。任何一个单独的 dist 都不能直接覆盖共用 Pages 项目。

本地撤回时执行 npm run rollback -- out/site-上个编号，刷新入口和两款游戏，检查旧深链、API 与缺图 404。恢复时以同一命令指向刚才的候选编号。该操作只切本地页面快照，不修改存档、游戏仓库、远端或生产。跨旧处理器版本应使用该版本完整的隔离副本，不能只切网页。历史标签 local-svg-review-v1 保留换画前源码。可用 git worktree add --detach ../worktrees/game2-review local-svg-review-v1 在新目录核对，无需重置现有工程。

## 美术与验收

[定妆及连续性](art-source/CHARACTERS.md) · [屏幕交接](art-source/HANDOFF.md) · [素材来源](media/CREDITS.md) · [浏览器测试说明](qa/README.md)

返工构建按 performance/boards 的三个逐句镜头表和角色状态绑定素材，生成 out/cel-manifest.json。镜头跨多句时可复用，情节有变化则转切。正式包仅保留运行字段，原稿、清单、开发文档、旧 SVG 场景不随包发布。PNG 母版保留在 art-source 和 hub。运行包内的 WebP 带内容摘要，引用由构建器生成。历史 Gemini 接收目录仅用于旧方案核查，不能覆盖已批准原图。
