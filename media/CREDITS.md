# 《下课见》 After the Bell · 视听素材来源

## V1.0 WebP 发行准备版

游戏剧情随包提供 72 张场景或事件 CG 与 6 张透明独立人物立绘，均按角色设定和现有剧本创作。C08-02 的源文件是用户从 Google Drive 指定的 1672×941 原始 PNG，完整 SHA-256 为 d854787c974ec71102a99a1a04765d307047d0fd5377cb0845438ed1b43384a3。其他 77 张由内置 imagegen 模型按同一基准生成。现有标题封面和门户右侧使用项目早期生成的 sunset.png，门户左侧只在本地集成预览引用原版《裂痕档案》的 hero-opening.webp。主体软件和其他素材的授权由各自权利人决定，不向第三方另授素材许可。

原程序署名保留为 [Original software by WYJ0904](https://www.thewyj.uk)。旧作原程序采用 AGPL-3.0-only 附带署名条款，其独立剧情、影像、品牌另有权利边界。合成预览保留完整 LICENSE、NOTICE、ATTRIBUTION.md、ASSET_LICENSE.md、THIRD_PARTY_NOTICES.md 与 Vite 生成的依赖声明。独立《下课见》ZIP 不含该游戏代码和素材。

全量清单由 node tools/inventory.js 在构建并集成后输出。out/assets.csv 标明来源、使用场次、尺寸、字节和校验值，out/shots.csv 逐段列出原始行号、条件、画面文件和立绘。bell.svg 仅为网页图标，所有剧情场景运行时均使用 WebP。源 PNG 不变，书桌相纸由 tools/photo.js 对毕业原件做透视贴合，合成中间文件不分发。角色立绘的透明度逐像素保留。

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

## 随包音频

sound.js 通过浏览器 Web Audio 在本地合成 8 种短音效。bell 校铃、desk 桌脚拖动、glasses 镜腿落地、shutter 快门、steps 走廊脚步、tap 按键、crowd 走廊人群底噪、rain 雨声。

以下音轨由 OpenAI Sound 按项目要求原创生成，经 FFmpeg 编码后随游戏本地播放。无商业曲目、外部录音、配音或联网播放依赖。

| 文件 | 内容及处理 |
| --- | --- |
| after-the-bell.mp3 | 48 秒钢琴与吉他器乐。首尾短淡化，用于序幕与部分改写结局。回忆原线最终回答处留白。 |
| open-window.mp3 | 22.5 秒窗外微风、鸟声与远处环境底噪。原始 24 秒素材调整增益、滤除低频，以 1.5 秒等功率交叉淡化衔接。 |

以上素材专为《下课见》制作，供项目方随该游戏使用、修改、打包和分发。未引入第三方素材、字体、采样、商标或额外署名条款。项目整体授权由项目方另行决定。
