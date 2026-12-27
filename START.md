# 当前为本地演出返工分支

请先读 PERFORMANCE.md、performance/DIRECTION.md、performance/REFERENCE.md。当前 923 条记录逐句配置，短发乔宁以 performance/actors/short-reference.png 为准。以下为前版存档，不能用其发布授权。

## 本地发行候选交接

本轮工作已合并，V1.0 正式美术以用户指定的 OpenAI 赛璐璐试稿为准。当前 WebP 发行准备以 WEBP-RELEASE.md 和 deploy/README.md 为准。详情见 README.md、art-source/CHARACTERS.md、art-source/direction.json 与 media/CREDITS.md。保留以下早期任务分工、SVG 协议与路由变更记录供追溯。画面实际使用 view.art 和已编译的 illustrations.json，view.bg 只负责逻辑场景与音频。早期 17 张 SVG 没有进入剧情发布包。无权由任何单一 dist 覆盖门户或另一款游戏。

# 下课见 · 本地 V1.0
先读 PLAN.md 与 contract.json、sample.json。只在自己的分支与下列责任目录内写入并本地提交。不要改共享文件、切分支、部署、推送、建远端、碰生产或写 game1。不要存真人资料。若工作区根有 .owner，已有对话负责，先核对 git 状态，禁止同时写入。A 依次合并。
B game2/b → ui/，C game2/c → story/y1/，D game2/d → story/y2/，E game2/e → story/y3/，F game2/f → media/，G game2/g → qa/。主目录 C:\Users\78252\Desktop\编程\game2，A 独占。运行时使用相对路径、原生 ES 模块与 JSON，零外部请求。
## 剧情
每人只交本目录 scenes.json，格式同 sample.json，数组内按计划场号。每场 {id,title,lines}，第一行给 bg。每行 {text,who?,bg?,sfx?,when?,choice?,warning?}，text 纯文本，建议不超过 48 中文字，who 用化名字符串，背景沿用至切换。when 为多键 AND，每键单值或数组 OR，仅能检查已选项。条件分行，不嵌套。选项行只带 choice 编号与提示文案，选项由引擎生成；后接 when 分行实现独立即时反馈、后续回响。特殊 when 键 route 取 original 或 rewrite，限终章使用。P00 最后一行加 seat:true，由引擎生成找座位与隐藏退出。敏感段落首行加 warning:"提示内容"，连续敏感行都加同样 warning，跳过整组后给普通行必要事实，不跳过决定。E7 无选择记录。各结局最后一行后引擎自动收录并呈现片尾。D01–04 在 C02–05，D05–09 在 C07–11，D10–14 在 C12、13、13、14、15。三组目标各 5400–6800 汉字，先原线，确保原创、口语和连贯。
## F
media/<bg>.svg 用 contract.json 全部场景名，16:9 原创精致插画，主体中心偏上，兼容窄屏。desks 为标题及 P00 关键画面。media/sound.js 导出 play(id,volume) 返回 stop 函数，volume 0–1，独立可合成音效，切场由 A 调 stop。media/CREDITS.md 许可清单。无库无外链。
## B 与 G
ui/index.js 导出 render(root,view,act)，ui/style.css 由 A 链入。A 每次操作同步重绘，B 负责弹层、键盘、显示自适应、自动与快进计时、文字速度效果及事件清理。所有文本安全写入。view 如下
    {screen:'title'|'play'|'credits', scene:{id,title}, line:{text,who?,warning?,seat?,choice?}, bg:'./media/desks.svg', choices:[{id,label,memory:boolean}], settings:{volume:0.5,muted:false,hints:false,speed:1}, history:[{scene,title,who,text,index}], slots:[null|{title,scene,time,preview}], album:[{id,title,unlocked,original}], read:boolean, canExit:boolean, notice:string, replay:boolean, original:boolean}
slots 下标 0 自动，1–6 手动，time 毫秒时间戳。speed 0.5/1/2/0 (瞬显)，音量 0–1。history 为当前行之前的记录，index 是可回退目标。album 含 E1–7，原线另标。read 是当前行此前已读。未开局 scene、line 为空对象。act(name,value?) 支持 start、next、seat、exit、choose(optionId)、skipWarning、save(1..6)、load(0..6)、back(index)、settings(部分对象)、title、replay(结局 id)、dismiss。seat 与 exit 由 B 据 line.seat 与 canExit 显示。warning 行 B 提供跳过。replay 禁止保存与回退。自动、已读快进不得代选，弹窗暂停。片尾有返回标题。关键点击元素给 data-action 属性等于上述动作名，参数放 data-value；菜单用 slots、history、album、settings，关闭用 close。G 以此写浏览器验收，A 负责启动本地服务器。G 只交测试脚本与说明，本地证据放 qa/evidence 或由 A 运行。独立包构建 npm run build，预览 npm start。存储键 after-the-bell:v1:slot:0..6、profile。

## A 最新变更 · 《下课见》 After the Bell
项目、页面标题、品牌、说明和验收统一使用《下课见》（After the Bell），独立包根 index.html，统一挂载 /after-the-bell/。剧情、E1 章节名、玩法、决策 ID 不变。存储前缀 after-the-bell:v1:。根 / 由 A 制作，无脚本无导航无按钮无简介。左侧《裂痕档案》冷暗红色悬疑主视觉，右侧《下课见》暖色校园夕阳，整幅点击，直接叠加标题。桌面及横屏左右各半，鼠标悬停时两栏实际宽度以 550ms 过渡至 65/35，移出恢复等分。保持宽高比居中裁切，微推镜头、放大标题、非激活图像变暗。快速换侧连续过渡，触屏单击进入，尊重减少动态效果设置。手机竖屏上下等分。旧首页 /fracture-files/，保留旧深链、账号、API 与存档。只在独立副本本地验证。

## 门户接口 · 追加授权
B 额外独占 hub/index.html、hub/selection.css，完整负责门户视觉与分屏实现。A 已预留主视觉、链接与样式起点，A 负责打包、集成及验收。使用独立 header（简洁品牌顶栏），下方 main（两个整幅链接 a.case、a.bell）。顶栏实际高度由内容决定，main 填满其余可视区，手机竖屏各占余高 50%，桌面和横屏左右等分，悬停保持 550ms 实际宽度 65/35。主视觉 /assets/hero-opening.webp、/sunset.png，保留原路由。不加载游戏脚本。
