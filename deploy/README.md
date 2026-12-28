# 双游戏 Pages 正式发布与撤回

> [G4 当前维护说明](../G4.md) · 下文为截至 G3 的版本记录。现行版以 G4 代码、签名清单与发行报告为准。  本轮采用 g4.mjs，沿用线上 1587e5a 对应的 Functions 和已封存的双游戏前端，无需运行历史的旧作重建流程。

## 历史版本说明

本目录只做离线组装。脚本不登录、不部署、不改线上设置，不读生产凭证。正式候选以 `pages/` 为工作目录，`pages/dist/` 为静态根，`pages/functions/` 为同级服务端源码。禁止单传游戏包、静态目录或本地预览。禁止公开整个候选目录，其中含旧站私有代码与配置。

## 基线与边界

- 本轮主会话的只读核对记录为 `game.thewyj.uk` → 现有 Pages 直传项目 `game-thewyj-uk`，生产分支 `main`，部署 `b9ec575a-80f6-4c5c-a9d8-520133d02e89`，提交元数据 `1587e5a88f3624875525ada7b443941492059c47`，Functions 启用，兼容日期 `2026-12-01`，标志 `fetch_redirect_error`，D1 绑定 `DB` 的 ID 和指定旧仓配置一致。以上是核对时的快照，发布前重新确认并记录当时可回滚的生产部署 ID。
- 指定导出 `game1@651d3f7ce2e1bbc40d91dce878e1c481a1fd06b4`。与上述提交比较，只有发布文档、Wrangler 兼容标志及身份服务错误日志变化。后者新增替换客户端密钥后截取前 160 字的错误消息。线上已有该兼容标志，不能据提交元数据断言线上函数逐字节相同。上线前审查该日志差异。账号、云档表结构和认证流程未随这两个提交变化。
- 保留生产构建的中文、HTTPS 原站、同源登录、同源云档和遥测。仅在副本中复用旧首页路径适配。新游戏使用本地进度，不接旧账号或云档。保留旧域、`__Host-cf_game_session`、Origin 校验及原有 API。旧版使用 `/api/auth/session`、`sign-in`、`register`、`sign-out` 和服务端 Aeris `/api/internal/game-identity/v1` 回源，客户端禁跟随身份服务重定向。旧仓路由未定义独立 OAuth 回调页面，不臆造回调或把 API 改写到门户。如现网另有外部回调、规则、代理或白名单，逐项核实保留，无法确认时暂停发布。
- 只核对绑定名称、存在性及获准的非敏感元数据。生产端须保留 `DB`、`GAME_ENV`、`GAME_APP_ORIGIN`、`AERIS_GAME_SSO_ENABLED`、`AERIS_GAME_SSO_ISSUER`、`AERIS_GAME_SSO_CLIENT_ID`、`AERIS_GAME_SSO_CLIENT_SECRET`、`RATE_LIMIT_SALT`、`TELEMETRY_REPORT_TOKEN`，以及身份服务侧既有授权。禁止打印、复制或轮换 Secret，禁止迁移、重建、重置 D1。旧仓 `wrangler.toml` 只在隔离副本中供比较，不能覆盖现网配置。若项目通过 Wrangler 管理并要求保留此管理模式，先核实完整配置来源和管理方式，暂停下述无配置上传。参阅 [Pages 配置来源](https://developers.cloudflare.com/pages/functions/wrangler-configuration/#source-of-truth)。

## 本地组装

在 Windows 从 game2 根目录执行。要求 Node 22.12+、配套 npm、Git、tar、相邻 game1 中指定提交以及锁文件所需的 npm 本地缓存。先完成本轮 `npm run build` 和验收，待 `dist/`、`out/game-manifest.json` 与门户内容固定后执行。依赖缺失时离线失败，禁止借用 `out/legacy/dist`。

~~~powershell
node deploy/assemble.mjs
# 将示例目录名替换为脚本成功输出的实际名称
node deploy/assemble.mjs --verify candidate-ABC123
~~~

每次在被 Git 忽略的 `deploy/.local/candidate-*/` 建立全新副本。旧站用指定提交的公开前端 `.env.production` 和 `npm ci --offline --ignore-scripts`、`npm run build` 构建。不继承外部 VITE 变量或用户 npm 配置。共享合成脚本在副本内运行，其 Local preview only 输出只涉及副本内的中间目录。仅在末尾出现 Offline verification passed 且退出码为 0 时选取候选。失败或旧候选不得混用。用 `receipt.json` 复核所有静态文件和 Functions 的 SHA-256，另存获准版本、清单本身摘要及验收记录。清单可检测意外变化，不能代替来源审查。空环境检查只覆盖函数的匿名未配置响应和未知 API 404。

## 本轮离线验收范围

Wrangler 4.118.0 将旧目标 `/fracture-files/index.html` 的四条尾斜线规则判为循环，且自带 workerd 只支持到 2026-08-06。共享合成器改用规范目录目标 `/fracture-files/` 后，Wrangler 4.170.0 按 2026-12-01 在独立副本编译 Functions，解析 8 条重写和 19 条响应头规则。本地就绪探测后，27 个 HTTP 请求覆盖首页、八种深链、脚本、样式、清单、缓存、匿名空环境会话、API 与缺失资源。两个本机版本均不识别 `fetch_redirect_error`，因此仅在本机路由模拟中省略该标志，未验证生产标志下的回源行为。线上保留原标志，正式发布前必须核对。

## 经单独授权后发布

1. 冻结共享发布时段，确认上一生产部署可撤回，确认当前候选对应验收过的新游戏和门户。重跑上面的 verify，检查无其他操作者更新生产。核对域名、项目、生产分支、Functions、绑定、兼容性、Secret 名称及缓存规则。若漂移，先确认差异再继续。不得将当前生产配置直连 Preview。若另做预发布，先准备隔离的身份服务、测试 DB、可用的预览 Origin 和独立测试构建。
2. 在已获授权的发布机上确认 Wrangler 身份与项目权限。只在该候选的 `pages/` 下执行，确保当前目录和父目录没有会被自动加载的意外 Wrangler 配置或环境文件。确认已有项目，遇到创建项目提示立即退出。将下列目录名和已审核提交替换为真实值。此命令会更新生产，本轮不执行。Wrangler 会从当前目录编译 Functions，控制台拖拽不能完成此操作。[官方直传说明](https://developers.cloudflare.com/pages/get-started/direct-upload/#functions)

~~~powershell
Set-Location deploy/.local/candidate-ABC123/pages
wrangler whoami
wrangler pages project list
wrangler pages deploy ./dist --project-name game-thewyj-uk --branch main --commit-hash 已审核的game2提交
~~~

3. 记录新生产部署 ID、状态及生效域名。重新比对上一版本的函数启用状态、D1 绑定、变量名与兼容参数。逐条从正式域检查以下内容，留存响应状态及脱敏结果。任一关键项失败立即停止放量并撤回。
   - 门户 `/`、旧首页 `/fracture-files/`、新首页 `/after-the-bell/` 可直接访问。旧站 `/play`、`/workbench`、`/prototype`、`/forensics` 含有无尾斜线的八种形式，刷新保留查询参数，返回旧首页 HTML 且页面路由正确。新旧资源缺失返回 404，避免全站 SPA 回退。保留旧 `/assets/`、图标和许可文件。参阅 [重写](https://developers.cloudflare.com/pages/configuration/redirects/)。
   - `_routes.json` 只让 `/api` 与 `/api/*` 进入 Functions。匿名无 Cookie 会话应返回正常游客 JSON，不能为 unconfigured、HTML 或 5xx。未知 API 应返回 JSON 404。检查 `Cache-Control: no-store`、`Referrer-Policy: no-referrer` 和 nosniff。仅在明确获准后使用专用测试账号完成登录、会话续用、旧云档读取、隔离槽写回与退出，验证回源、失败处理与遥测。不得覆盖用户云档。未做的真实链路必须单列待验。参阅 [Functions 路由](https://developers.cloudflare.com/pages/functions/routing/)。
   - 核对旧 CSP、DENY、nosniff、权限与来源策略。静态页、JS、CSS 和清单按规则重新验证，带内容摘要的 WebP 镜头和旧 assets 保持 immutable，封面按短缓存检查。检查门户与标题复用 `/after-the-bell/sunset.webp`，根别名内容一致。检查音视频 Range、旧版未刷新标签页的懒加载、新版存读档和刷新。检查同路径多条规则没有合并出冲突缓存头。Functions 自行设置响应头。[官方响应头说明](https://developers.cloudflare.com/pages/configuration/headers/)

## 回滚

在 Workers & Pages → 现有项目 → Deployments 中找到**本次发布前**存证的成功 Production 部署，选择 Rollback to this deployment，确认生产别名和域名已切回。不能使用 Preview、历史占位页或本地指针代替。按上一版本原有页面结构复验首页、深链、资源、函数、会话、DB 绑定和授权范围内的云档。若上一版仅有旧游戏，新游戏入口会暂时消失。保持浏览器数据和 D1 不动，不能假定部署回滚会恢复数据库或单独更改的配置。记录失败部署、恢复部署、时间和剩余风险。若缓存异常先比对 URL、ETag 和 Cache-Control，仅经授权对受影响 URL 做定向处理。修正后须重新组装与验收。[官方回滚说明](https://developers.cloudflare.com/pages/configuration/rollbacks/)
