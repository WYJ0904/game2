# 下课见 · After the Bell · V1.0 G4

[在线试玩](https://game.thewyj.uk/after-the-bell/) · [下载发行包](https://github.com/WYJ0904/game2/releases) · [双游戏门户](https://game.thewyj.uk/) · [完整源码](https://github.com/WYJ0904/game2) · [贡献](CONTRIBUTING.md) · [安全报告](SECURITY.md)

《下课见》是一部中文校园视觉小说。十四个选择通向七个结局。G4 收录恢复后的剧情、修订后的走廊和毕业合影、446 条 Gemini 人物配音及配乐和环境声。故事、美术和测试包含剧透。

## 直接游玩

解压发行包，进入含 `index.html` 的目录，执行 `python -m http.server 4174 --bind 127.0.0.1` 并打开 [本机游戏](http://127.0.0.1:4174/)。游戏从 HTTP 服务读取资源，不能直接双击 HTML。也可将该目录完整托管到自己的静态站点或子目录。

- 轻点画面，或按回车、空格前进。数字键选择，H 隐藏控件，Esc 恢复或打开设置。首次互动后启动声音。
- 点击章名回顾章节。确认回退并改答后，之后的选择会清除。自动播放和已读快进在选择处暂停。
- 自动档、六个手动槽、设置、已读记录和相册保存在当前浏览器的同源本地存储中。更换协议、域名或端口后无法直接读取原档。禁用浏览器存储时，关闭页面会丢失暂存。
- 故事含校园冲突和隐私威胁转述。可跳过提示段落，保留必要事实与选项。

## 从源码构建

使用 Node.js 24 和支持 ZIP 的 tar。Linux 安装 `libarchive-tools` 以提供 `bsdtar`。在干净副本中执行：

```sh
npm ci
npm test
npm run build
npm start
```

默认打开 [http://127.0.0.1:4174/](http://127.0.0.1:4174/)。构建生成 `dist/`、`out/after-the-bell-v1.0.zip` 和 `out/game-manifest.json`。无需 API 密钥、生成服务、数据库或账号。发布自己的构建时请同时附上本仓库的许可、署名、素材与第三方声明，并提供相应源码。

- [G4 维护与验证](G4.md) 说明了脚本、语音和浏览器检查。完整测试环境还需 FFmpeg 和 Chromium。以 [CI](.github/workflows/) 为准。
- `story/` 保存剧情，`performance/`、`art-source/` 和 `media/` 提供媒体与演出数据。`engine/`、`ui/`、`start.js` 组成应用。分支、存档和图像加载三个模块另在 [独立引擎 1.1.0](https://github.com/WYJ0904/after-the-bell-engine) 维护。构建本作无需额外下载引擎。
- 本作完整独立运行。可选双游戏门户在同级目录放置含提交 `651d3f7` 的 [game1](https://github.com/WYJ0904/game1) 完整 Git 副本。在本作构建后依次执行 `npm run legacy`、`npm run integrate`、`npm run preview`，访问 [本机门户](http://127.0.0.1:4173/)。门户使用独立预览配置，云端账号及存档服务由 game1 提供。历史部署脚本依赖已封存的发布快照，独立构建不依赖它们。
- 旧版设计、镜头表和发布记录仅用于追溯，早期候选的数量、路径和授权说明不代表当前版本。

## 许可与署名

Original software by WYJ0904 — [https://www.thewyj.uk](https://www.thewyj.uk)

原创程序采用 [AGPL-3.0-only](LICENSE)，请遵守 [NOTICE](NOTICE) 的第 7(b) 条署名、第 7(c) 条来源要求和[对应源代码义务](ATTRIBUTION.md)。有权授权的独立原创内容按 [CC BY 4.0](ASSET_LICENSE.md) 开放。参见[视听来源](media/CREDITS.md)及[第三方说明](THIRD_PARTY_NOTICES.md)。
