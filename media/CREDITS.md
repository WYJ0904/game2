# 《下课见》 After the Bell · 视听素材来源

## G4 正式发行

G4 使用 423 张剧情 WebP 和一张标题图，人物配音共 446 个文件、457 次绑定，含已验收的 Gemini 补录。另有[十首配乐](../performance/music/README.md)、[七段环境循环和十三个事件声](../performance/audio/README.md)。美术与音频源文件、演出表、压缩及组合脚本在源码仓库中，运行资源由构建清单逐项校验。虚构毕业合影不提供私人参考照片或真实身份对应表。

本版有权许可的原创内容依照 [CC BY 4.0 授权说明](../ASSET_LICENSE.md) 开放。生成工具和第三方材料保留各自条款。以下早期记录保留当时的来源与制作情况。

> [G4 当前维护说明](../G4.md) · 下文为截至 G3 的版本记录。现行版以 G4 代码、签名清单与发行报告为准。  G4 的人物配音来自 Gemini，场景补绘来自 ChatGPT Images。完整露脸的毕业合影采用原图层，保留其他人物的修订。

## 历史版本说明

> G3 的 420 张剧情 WebP 和标题图包含本次独立画面修订。毕业照为项目虚构人物合影，参考照片仅用于站位与视线。V02、E02 局部变更和正式图对应 `V1.0-G/毕业照定稿`，来源及摘要在 `V1.0-G/最新试玩G3/照片与修订来源.json`。G3 的 435 个音频文件与 G 逐一相同。R6 听审摘录只用于返录沟通，未作为游戏配音导入。下文为 G 基线。

## 声画 G 本地候选

在用剧情画面为 419 张 WebP，含 67 张透明角色立绘和 352 张场景或事件图，另有标题图。原创项目美术和修订原画来自项目留存的定妆与生成记录。G 的 143 张图使用过局部校色蒙版。C08-02 由用户从指定 Google Drive 提供，原始 PNG 指纹为 `d854787c974ec71102a99a1a04765d307047d0fd5377cb0845438ed1b43384a3`。标题图来自项目的 sunset.png，旧作门面只在门户引用。源文件与在用版本按构建图片清单和文件指纹查对，原图和过程候选分开保存。

原程序署名保留为 [Original software by WYJ0904](https://www.thewyj.uk)。旧作原程序采用 AGPL-3.0-only 附带署名条款，其独立剧情、影像、品牌另有权利边界。合成预览保留完整 LICENSE、NOTICE、ATTRIBUTION.md、ASSET_LICENSE.md、THIRD_PARTY_NOTICES.md 与 Vite 生成的依赖声明。独立《下课见》ZIP 不含该游戏代码和素材。

G 构建索引为 `out/cel-manifest.json`、`out/compression.json` 与 `out/game-manifest.json`，封存副本见交付根 `R5/声画G`。修订版使用单独的变更记录。班照由 `tools/photo.js` 透视投影到抽屉相纸内框。

## 实际随包声音

- 人物配音来自用户指定的 Gemini R5 正式交付，剧本版次 `44708e055632040f`。35 卷、405 条单声道 48 kHz、16 位 WAV，26 名角色。在用 405 份 MP3 对应 416 个演出状态，其中 5 份为同角色 R5 剪接。原始交付、直编码和实际剪接哈希分别登记。旧试音未另行混入。
- 项目 [10 首原创配乐](../performance/music/README.md) 和 [环境、事件资产记录](../performance/audio/README.md) 保留早期 Sound 制作信息。随包以实际文件为准。01、06、08 来自 music，其余 7 首来自 mix。
- 七段环境循环为 room、yard、dorm、street、restaurant、rain、night。其中 yard、street、restaurant 使用 mix 副本。
- 十三种独立事件录音为 click、page、crack、message、chair、door、plate 以及 mix 内的 bell、desk、glasses、shutter、steps、tap。Web Audio 负责本地调度和混音。早期合成效果及仅含两条音轨的清单留作历史依据。

上文为历史制作记录。本版许可见页首，第三方材料仍须核实各自授权。

## 历史联调资产，仅保留在源码或原始位置

原先的 Gemini 三张 WEBP 保留在用户的 Drive 目录，未替换、未删除也未作为正式资源引用。media/art/ 下的早期横幅不参与本次构建。下列矢量画面均不在候选版 ZIP 中。

本项目 F 组由 Codex 按项目计划原创绘制以下矢量插画，并编写环境音效。所有图形均为本地 SVG 路径、渐变与几何构图。场景与人物为虚构，未采用真人照片、可识别校徽、实景底图、真实聊天记录或外部游戏画面。

| 文件 | 画面 |
| --- | --- |
| desks.svg | 关键画面一，后门观察窗与夕阳下的两张课桌 |
| classroom.svg、window.svg、empty.svg | 开学教室、观察窗与书本、傍晚的空座 |
| yard.svg、corridor.svg、dorm.svg | 操场、走廊、宿舍 |
| street.svg | 江汉路同一机位，默认同行，#later 切换到疏远的站位 |
| hospital.svg、canteen.svg、lab.svg | 探病、食堂、实验室 |
| phone.svg | 关键画面二，手机与书本间的乔宁侧影，默认倾听，#smile 笑眼，#quiet 垂眸 |
| messages.svg | 手机亮屏，图形不含真实私信 |
| steak.svg | 关键画面三，两套餐具旁停住的手 |
| banquet.svg | 聚餐与空椅子 |
| photo.svg | 关键画面四，毕业集体照，#pair 切换为双人合影 |
| reality.svg | 回到现实，桌上的集体照保持不变 |

以下三张横幅使用内置 OpenAI 图像生成工具制作，参考项目自有入口插画 sunset.png 的光色与笔触，均为虚构动画场景，不含真人素材。原始 SVG 保留。

| 文件 | 画面与制作说明 |
| --- | --- |
| art/street.png | 江汉路，树影、红砖拱廊与四个石墩，四位同学迎着午后阳光并肩走远 |
| art/street-later.png | 基于上一张原画编辑，保留镜位与服装，提着小花纸袋的同学独自落后 |
| art/steak.png | 冬日生日午餐，窗边两盏暖灯、两份牛排和放下餐具后停住的手。调整餐盘位置以适配手机竖屏 |
