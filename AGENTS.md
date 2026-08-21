# AGENTS.md

本文件为在此仓库中工作的 Codex 提供上下文说明。

## 项目简介

这是一个开源的模块化作品集网站项目。

## 技术栈

- Vite
- React
- TypeScript
- Tailwind CSS
- react-grid-layout

## 核心设计原则：内容与代码完全分离

所有个人信息集中存放在 `/config` 目录下的三个文件：

- `profile.json` — 身份信息
- `content.json` — 作品与经历
- `layout.json` — 布局

其他人 fork 本项目后，只需要修改这三个文件即可投入使用，**不需要**改动 `/src` 目录下的任何代码。因此在开发时应始终保持这一边界：业务/展示逻辑放在 `/src`，个人数据放在 `/config`，避免把内容硬编码进组件代码。

## 组件系统

每种组件类型都在注册表中声明自身的尺寸约束：

- `minW` / `maxW`
- `minH` / `maxH`
- `defaultSize`

`react-grid-layout` 读取这些约束，使用户在拖拽调整组件大小时无法将其拉伸成不合理的比例。新增组件类型时，需要在注册表中同步声明这些约束。

## 架构

- 整站为纯静态站点，**无后端**。
- **站主编辑模式与访客浏览模式已分离（已实现）**：访客页面右上角的齿轮会跳转到 `/edit`；生产环境由 Nginx Basic Auth 在服务器层验证后才返回编辑页。编辑模式的右侧固定为**新增与回收素材库**，素材可拖放到画板；双击任一模块才打开它右上方的上下文编辑器，浮层会跟随模块拖动。工具包含添加/删除文字和图片、字号、撤销重做、模块新增、14 种小组件、回收箱恢复和彻底删除。`/edit` 永远使用同一张 24 列固定坐标画板，浏览器或窗口缩放只改变显示尺寸，不切换布局、不重排已移动模块；移动、缩放和内容变化会防抖自动保存到本机草稿。访客首页才按宽屏四列、普通桌面双列、平板/手机单列响应式展示。模块从顶部手柄拖拽、从右下角蓝色控制点缩放；最小尺寸避免内部滚动条。前端不保存密码；Nginx 配置见 `docs/DEPLOY.md`。
- 站点所有者在编辑模式下编辑完成后导出 JSON，再手动提交到仓库以使更改真正生效——**"编辑 -> 导出"这条链路已经实现**，具体操作方式见下一节。

## 编辑与持久化（已实现）

每个模块（个人信息 / 项目 / 教育 / 实习）内部有自己的"保存"按钮；页面顶部的"保存并退出"会保存本机预览草稿，并让站主选择是否导出正式配置：

1. 在编辑模式点击一个模块后，使用右下角的外置编辑器添加/删除文字或图片、调整选中元素；画布内容会实时同步进页面当前加载的内存状态（`App.tsx` 里的 React state），因此中央卡片始终就是访客将看到的样子。**不会**自动写文件、也不会自动提交仓库。
2. 编辑模式下也可以直接拖拽/缩放某个模块本身在网格里的位置和大小（不是模块内部的元素，是模块整体）——这个改动会实时同步进内存里的 `layoutModules` state，不需要额外点"保存"。删除模块先进入 `layout.json` 的 `trash` 回收箱，恢复不丢内容；只有在回收箱点击“彻底删除”才移除项目/教育/经历的内容数据（个人信息只允许回收和恢复）。
3. 所有想改的模块内容都保存完之后（网格位置/尺寸的调整不需要单独保存这一步），点页面顶部的"保存并退出"：会把当前三份配置保存到**这台浏览器**的 localStorage 并返回访客首页，所以可立刻检查访客视图。弹层里的"同时下载三份配置文件"默认**不勾选**；勾选后才下载 `profile.json` / `content.json` / `layout.json`。旁边的"导出"则始终立即下载，适合明确想要文件时使用。
4. 本机草稿只影响当前浏览器，不能让其他访客或线上站点更新。要正式发布，勾选下载（或点"导出"）后，将下载的文件手动替换到仓库 `/config` 目录、`git commit` 并重新部署——写仓库文件、执行 git 命令不属于纯前端静态站点。

## 项目详情页（已实现，第十二次会话）

路径 `/projects/:slug`，第一个是 `/projects/stm32-outdoor`。

**四条架构约定，改之前先读：**

1. **不套画布系统。** 详情页是普通 DOM 滚动页面（`src/components/
   ProjectDetailPage.tsx`），跟首页那套 Konva 画布模块完全无关。理由：详情页
   要整幅大图、精确排版节奏、窄屏回流，而画布是"固定设计尺寸 + 整体 scale
   缩放"，图片一缩就糊，也做不到三图并排在窄屏变纵向堆叠。
2. **版式写死在组件里，内容全部来自 JSON。** 新增一个项目 = 加一份
   `config/projects/<slug>.json` + 跑一次图片脚本，**不改任何组件代码**。
3. **真实路由，不是弹层**（`src/router.ts`，自己写的几十行 History API 路由，
   没引 react-router-dom，理由和体积代价见 SESSION_SUMMARY_6）。依赖服务器把
   未知路径回退到 index.html（Nginx `try_files`），否则直接访问会 404。
4. **只用现有颜色令牌**，不另起配色，所以三态主题在详情页天然生效。

**新增一个项目详情页的完整步骤：**

1. 把原图放进 `raw-images/<slug>/`（子目录只是约定，方便按项目归类；脚本用
   `src` 字段里写的相对路径拼 `raw-images/`，子目录要写进 `src`，比如
   `'csharp-setb/uml-class-diagram.png'`），在 `scripts/process-images.mjs`
   的 `PROJECTS` 里加一个以 slug 为 key 的条目（裁剪坐标逐张看图定，不要按
   百分比一刀切）。**先判断这批图是 `kind:'photo'` 还是 `kind:'flat'`**，
   两条路径处理方式和踩坑点都不同，见下面单独一节。
2. 跑 `node scripts/process-images.mjs <slug>`。它产出两样东西：
   `public/project-media/<slug>/` 下的 webp + 兜底 + 缩略图，以及
   `config/projects/manifests/<slug>.json`（每个图片 key 的兜底扩展名和原生
   宽高）。**清单必须由脚本产出**，组件靠它拼路径、靠它阻止小图被拉伸。
   **图片目录故意不叫 `public/projects/`**——那样会跟前端路由
   `/projects/:slug` 撞名：生产环境 Nginx 的 `try_files` 命中同名物理目录后
   会把不带斜杠的详情页链接 301 到带斜杠的目录路径，目录下没有
   `index.html`、`autoindex` 又关着，最终 403，详情页整个打不开（第十五轮
   实测踩过，见 src/projectDetail.ts 里 `imageUrls()` 的注释）。
3. 写 `config/projects/<slug>.json`：`slug`/`title`/`subtitle`/`intro`/
   `heroImage`/`metrics`/`sections`。sections 支持 `text` / `image-single` /
   `image-pair` / `image-triple` / `closing` 五种。**每张图必须写 `alt`。**
   **image-single/pair/triple 这三种类型没有 `heading`/`body` 字段**——图和
   说明文字不是同一个 section：想要"一段说明 + 紧跟着的图"，要拆成两个
   相邻的 section（一个 `text` 带 `heading`，后面紧跟一个不带
   `heading`/`body` 的 image 段），跟 STM32 的"系统构成"+`signal-flow`那对
   写法一致。图自己的说明只用 `caption`（比 `text` 段落短得多，是图注不是
   正文）。
4. 在 `src/projectDetail.ts` 的 `PROJECT_ID_TO_SLUG` 里加一行，把
   content.json 的项目 id 映射到 slug——首页项目卡片据此决定要不要显示
   "查看详情 →" 入口，查不到就不显示。这是唯一需要动代码的地方。

**`kind:'photo'` vs `kind:'flat'`，选错会两头不讨好（第十三轮 csharp-setb
补充）：**

- 手机实拍 / 3D 渲染这类连续调图片用 `'photo'`：兜底 JPEG，参与
  `SQUEEZE_LADDER` 的总量挤压（超预算时自动降宽度、降质量）。
- 软件截图 / UML 图 / 时序图 / 线框图这类"大色块+锐利边缘+文字"用
  `'flat'`：兜底 PNG 无损，WebP 在"无损"和 `FLAT_WEBP_FLOOR`(q92) 之间选
  更小的那个，**受保护、不参与总量挤压**——这条保护线的存在就是为了不让
  总量预算倒逼文字糊掉。
- **kind:'flat' 的图不要靠"缩小宽度"去压体积，这条路是反的**：实测把
  csharp-setb 的 4 张线条图从原生宽度降到 ~80% 宽，总体积不降反升（637KB
  → 956KB）。原因是这类图的原生分辨率下线条和文字都是硬边（像素网格对
  齐），lossless 编码器对"大片纯色 + 少量纯黑/纯白硬边"极擅长；一旦缩放，
  边缘被插值成半透明的抗锯齿灰阶，变成"大量互不相同的浅灰色像素"，反而更
  难压缩，字还糊了。这批图想省体积，唯一干净的路是选更少/更小的原图，或者
  在个别 key 上单独放宽 `caps`，**不要**通过降 `width` 去挤 flat 图的预算。
- 每个项目的总量预算可以在自己的配置里加 `totalBudget: N * 1024` 覆盖脚本
  默认的 900KB（`csharp-setb` 用的是 645KB——图更少、原图本身也更小，但因
  为上面那条"flat 图不能靠降宽压"，没能压进最初设的 600KB 目标，如实按
  637KB 实测结果定的预算，不是随手放宽应付报错）。

**几条容易踩的：**

- 图片组件 `ProjectImage.tsx` 里，缩略图占位**必须自己做懒加载**：占位图是
  CSS `background-image`，不受 `loading="lazy"` 管辖，元素一进渲染树就会被
  拉取。实测漏了这一步会导致首屏一次性拉全部 10 张缩略图（约 72KB）。现在
  用 IntersectionObserver（rootMargin 400px）推迟。
- 首页卡片上那条"查看详情"链接是 `.grid-drag-handle` 的子节点，必须
  `stopPropagation` 掉 mousedown/touchstart，否则 react-grid-layout 会把点击
  当成拖拽起手，链接点不动。
- **详情页不做动画**（无滚动渐入/视差/数字滚动）。唯一的 transition 是图片
  从模糊占位淡入清晰图，那是加载状态反馈不是装饰动效。

## 页脚备案号（已实现，第十一次会话）

`profile.json` 里两个可选字段，渲染在 `src/components/BeianFooter.tsx`：

- `icpLicense` —— ICP 备案号（如 `"湘ICP备2026035238号"`），链到工信部备案
  查询系统 `https://beian.miit.gov.cn/`。**这个链接地址是硬性要求，不能改。**
- `policeLicense` —— 公安联网备案号，链到 `https://beian.mps.gov.cn/`。

三条约束，改这个组件前先确认没破坏（组件注释里也写了）：

1. **编辑模式和访客模式都显示**，跟 `UnsplashAttribution` 同理——备案展示是
   监管要求，跟"谁在看"无关，所以**没有** `isEditMode` 判断。
2. **两个字段各自独立地可有可无**（ICP 先下来、公安备案晚几周是常态）：
   只有一个时不出现空链接或孤立分隔符，两个都空时整块 `return null`。
   `configSchema` 里用 `str()` 兜底成空字符串，老配置不需要迁移。
3. **任何背景上都要读得清**：背景不是"跟随主题"时套 `.on-custom-background`
   底衬，跟页面标题 `<h1>` 用的是同一套办法。

## 网站背景（已实现）

`profile.json` 里有一个 `background` 字段控制整站背景：

```json
{ "background": { "type": "color", "value": "#f5f5f5" } }
```

- `type: "theme"` 时跟随深浅色主题（用 `--bg-page`），`value` 不使用。**这是缺省值，也是唯一会跟着 dark 模式变的背景类型**——其余几种都是用户显式指定的具体颜色/图片/视频，属于用户内容，不该被主题反转。
- `type: "color"` 时 `value` 是十六进制颜色值（比如 `"#f5f5f5"`），直接设成页面背景色。
- `type: "image"` 时 `value` 是图片（含 GIF）的 base64 data URL，以 `cover` 方式铺满页面、居中显示、不重复平铺。
- `type: "animated"` 时 `value` 是预设动画背景的 id（渐变流动/几何漂浮/极光/波浪/粒子飘浮/星空宇宙，见 `src/backgroundPresets.ts` 和 `src/components/AnimatedBackground.tsx`），纯代码生成，不存储媒体数据。自动遵循系统 `prefers-reduced-motion`（开启时降级成静止画面）；标签页切到后台时暂停动画，不空耗性能。
- `type: "video"` 时 `value` 是用户上传的视频或 GIF 的 base64 data URL（`src/backgroundMedia.ts` 处理，20MB 硬上限，不做转码压缩），视频用 `<video autoplay loop muted playsInline>` 铺满页面播放，GIF 走 CSS 背景图（浏览器原生动画）。
- `type: "unsplash"` 时 `value` 是 Unsplash `urls.regular` 的**远程 URL**（不是 base64，见上面的合规要求），署名和还原所需的元数据在 `unsplash` 字段里，另有一个可调节的遮罩层浓度 `dim`（light 压白纱 / dark 压黑纱，默认 35%，保证任何亮度的照片上前景都可读）。

编辑模式下（`/edit`，生产环境受 Nginx Basic Auth 保护）页面顶部"导出"按钮旁边有一个"🎨 更换背景"入口：点开的面板按类型分 5 个 tab（纯色 / 图片 / 动画 / 视频 / 图库）：
- **纯色**：点选 8 个预设色块之一。
- **图片**：上传本地图片（GIF 除外）会先弹出裁切面板（`src/components/ImageCropModal.tsx`，跟画布图片元素共用同一个组件——圆形/正方形/矩形/任意形状四种裁切模式 + 90° 旋转 + 实时预览），确认裁切后才走图片压缩流程（复用画布图片元素同一套压缩逻辑：超过 2MB 会提示一下但不阻止，写入前统一按最长边不超过 1200px 等比缩放，PNG 保留 PNG 格式、其他格式转成 JPEG 进一步压缩体积）。GIF 会跳过裁切和压缩，原样读取保留动画（原理见下一节）。
- **动画**：点选一个预设动画背景。
- **图库**：搜索 Unsplash 在线图库（需要配置 key，未配置时显示申请提示；合规要求见上文"Unsplash 集成的合规要求"）。
- **视频**：上传本地视频或 GIF 文件（20MB 以内），原样读取不压缩。

选好之后背景立即生效，不需要额外点"保存"，跟着下一次"导出配置"一起写进下载的 `profile.json`。

如果不想用编辑面板，也可以直接手改 `config/profile.json` 里的 `background` 字段（比如一开始 fork 项目时就想定好背景色，不想通过 UI 操作一遍）。

## 颜色令牌体系（已实现，第八次会话）

**全站颜色只有一个来源**：`src/index.css` 顶部的语义化 CSS 变量。组件里
不应该再出现十六进制色值、`rgb()`、或者 `bg-white` / `text-gray-700` 这类
Tailwind 固定调色板 class——它们写死了亮色假设，dark 模式下必然出现"文字
和背景同色看不见"。

- 真值层：`:root` 是 light，`:root[data-theme='dark']` 是 dark。两边都设
  `color-scheme`，让浏览器原生滚动条/下拉框/日期选择器跟着切换。
- 令牌：`--bg-page` / `--bg-surface` / `--bg-elevated` / `--text-primary` /
  `--text-secondary` / `--text-disabled` / `--border` / `--border-strong` /
  `--accent` / `--accent-text` / `--shadow` / `--overlay-scrim`，另有一组
  状态色（danger / success / warning 各"文字色 / 浅底色 / 实心按钮底色"）
  和统一的 `--on-solid`（实心状态按钮上的文字色）。
- 使用层：`@theme inline` 把令牌映射成 Tailwind 颜色，组件里直接写
  `bg-surface` / `text-ink` / `text-ink-soft` / `border-line` /
  `border-line-strong` / `bg-accent` / `text-accent-ink` / `bg-danger-soft`
  等。**`inline` 这个关键字是关键**：它让 Tailwind 引用变量而不是复制当时
  的值，`data-theme` 一变所有工具类跟着变。

**有意的例外只有两处**，都是"压在用户任选的照片上"的元素（Unsplash 署名、
裁切面板的多边形顶点圆点）：照片可能亮可能暗，跟当前主题无关，跟着主题走
反而会在某些照片上完全看不见。新增例外前请先确认是不是同一类情况。

**画布（Konva）不认 `var()`**，颜色必须先解析成具体值——`src/canvasTheme.ts`
负责这件事（`MutationObserver` 盯 `<html>` 的 `data-theme`）。画布内部分两类：
- **工具色**（选中框、缩放控制柄、对齐辅助线、框选矩形、图片占位块）跟随
  主题，没有争议；
- **内容色**（文字元素的颜色）属于用户创作：`CanvasElement.color` 字段
  **存在与否**就是"用户有没有显式指定过"的标记。不存在 → 跟随
  `--text-primary`；有值 → 原样使用，不做任何主题处理。历史配置文件里没有
  这个字段，读进来是 `undefined`，自然走"跟随主题"，**不需要迁移代码**。

⚠️ **改画布颜色后必须强制重绘**：react-konva 18.2.16 + konva 10.3.0 下，
"纯属性变化"（React 传新颜色下去）会写进 Konva 节点属性但**不触发重绘**，
画面停在旧颜色上。`CanvasModule` 里有一个 `useEffect` 在 colors 变化后调
`stage.draw()`——必须是 `draw()` 不能是 `batchDraw()`（后者只重画被标脏的
图层，这条路径没标脏）。

## 主题状态管理（第三十一轮起：站点强制深色，无切换入口）

**站点整体锁死深色，不提供浅色/跟随系统选项**——之前这里是一套
`'system' | 'light' | 'dark'` 三态偏好系统（localStorage 存偏好、
`ThemeToggle` 三态循环按钮、`watchSystemTheme` 实时跟随系统变化），
站主决定不再需要这个选择。`src/components/ThemeToggle.tsx` 已删除，
访客页面和编辑模式工具栏都不再有深浅色切换按钮。

- `<html data-theme>` 永远是 `dark`：`index.html` `<head>` 里的同步内联
  脚本直接一行 `document.documentElement.dataset.theme = 'dark'`，不再
  读 localStorage、不再查 `prefers-color-scheme`——即使访客浏览器里还
  留着切换入口下线前存的旧 `light` 值，也会被强制覆盖，不是"新访客
  默认深色、老访客旧偏好还生效"这种半吊子锁定。
- 这段内联脚本**仍然是必须的**，不是可以顺手删掉的历史包袱：
  `data-theme` 属性要在 React 挂载前、首帧渲染前就写到 DOM 上，CSS 里
  `:root[data-theme='dark']` 这套颜色令牌才有得选中，晚一步会让首帧
  丢失所有颜色令牌值。
- `src/theme.ts` 保留了下来（没有整个删除），是因为
  `StylePresetToggle.tsx`（科技风/科技活力风的风格切换，见"颜色令牌
  体系"一节）还在用它的 `applyTheme`/`resolveTheme`/
  `readThemePreference`：这两个风格会各自强制一个深浅色基调，切回
  简约风时需要"恢复成用户的深浅色偏好"——现在这个偏好永远是
  `'dark'`，`readThemePreference()` 直接返回写死的值，不再有三态类型/
  localStorage 读写那一整套。
- **`index.css` 里浅色主题的颜色令牌定义没有被删除**，只是不再有入口
  切换过去——纯代码清理层面的存量，不影响访客看到的效果，之后如果要
  连带清掉这部分死 CSS，是另一件事。
- 科技风（固定深色）/科技活力风（固定浅色）两个外观风格预设完全不受
  这次改动影响：它们的深浅色绑定在 `data-style` 这条独立机制上（见
  `src/stylePreset.ts` 的 `forcedThemeForStyle`），跟这次删掉的深浅色
  切换开关没有交集——选科技活力风仍然会看到浅色基调的界面，这是风格
  本身的固定调性，不是"深色锁定失效了"。

## 弹层布局规范（已实现，第八次会话）

所有模态框 / 弹出面板统一用 `src/components/ModalShell.tsx` 里的
`ModalShell`（居中模态框）或 `PopoverShell`（锚定下拉面板），**不要**再
自己手写 `fixed inset-0 ... flex flex-col overflow-y-auto` 那一套。

规范本身是 `src/index.css` 里的 `.overlay-panel` / `.overlay-head` /
`.overlay-body` / `.overlay-foot` 四个 class：头部固定、内容区
`flex:1 + min-height:0` 自己滚动、底部操作区作为 `flex-shrink:0` 的兄弟
节点钉在面板底部。`min-height: 0` 是核心——flex 子项的 `min-height` 初始值
是 `auto`（= 内容高度），不改成 0 就永远不会出现滚动条，"加了
`overflow-y:auto` 却不滚动"基本都是这个原因。高度上限用
`min(90dvh, 900px)`（`dvh` 而不是 `vh`，避免移动端地址栏收起/展开导致的
高度计算问题）。

`ModalShell` 的遮罩层通过 `createPortal` 挂到 `<body>` 上，**不是**就地渲染
在调用方所在的 DOM 位置。`position: fixed` 只有在"没有任何祖先创建包含块"
时才相对视口定位；祖先一旦带上 `transform` / `filter` / `backdrop-filter` /
`perspective` / `contain: paint`，fixed 就改为相对那个祖先定位，还会被它的
`overflow: hidden` 裁掉。本项目里这样的祖先有两个，都不是假想风险：模块
透明度给 `.module-card` 挂的 `backdrop-filter`，以及 react-grid-layout 给每个
网格项挂的 `transform: translate()`。裁切面板因此在窄窗口下把底部
"取消 / 确认裁切"甩到了模块卡片外面——portal 到 body 就是这一整类问题的
统一堵法，新增面板走 `ModalShell` 即可，不需要各自处理。（`PopoverShell`
不 portal：它是锚定在触发按钮下方的 `absolute` 元素，定位本来就要依赖
外层那个 `relative` 容器。）

走这两个外壳还会**自动获得**焦点管理（`src/useDialogA11y.ts`）：打开时
移焦进面板、Esc 关闭、Tab 在面板内循环、关闭后焦点还给触发它的按钮，
以及 `role="dialog"` / `aria-modal` / `aria-labelledby`。新增面板不用重写。

## Unsplash 集成的合规要求（已实现，第八次会话）

`src/unsplash.ts` + `src/components/UnsplashPanel.tsx` /
`UnsplashBackground.tsx` / `UnsplashAttribution.tsx`。key 从
`VITE_UNSPLASH_ACCESS_KEY` 读，模板见 `.env.example`，`.env.local` 在
`.gitignore` 里。**无 key 时必须优雅降级**（正常编译、面板正常打开、只在
搜索区提示去哪申请）——fork 本项目的人绝大多数不会配 key。

**下面四条是 Unsplash API 使用条款的硬性要求，违反会被封应用，改代码时
不能破坏：**

1. 图片必须直接 hotlink 到 Unsplash 返回的 URL，**不允许**下载到本地或
   转存——所以这条链路**故意不走** `imageProcessing.ts` 那套压缩流程，
   `background.value` 存的是远程 URL 而不是 base64。
2. 用户选定一张图时必须向 `links.download_location` 发一次 GET
   （`trackDownload()`）。
3. 署名必须同时链接摄影师和 Unsplash 两个地址，格式
   `Photo by <user.name> on Unsplash`（用 `user.name` 不是 `username`），
   **编辑模式和访客模式都要显示**——合规跟"谁在看"无关。
4. 两个链接都要带 `utm_source` / `utm_medium`（`withUtm()`，注意处理
   "链接本身已带查询参数"要用 `&` 拼接的边界情况）。

## CSS 视觉验证规范

凡是涉及 CSS 的视觉或 computed style 变更，必须分别在开发服务器
（`localhost:5173`）和生产预览（`localhost:4173`，读取 `dist/`）各验证一次。
只验证其中一端不足以判定通过：开发环境不会经过与生产构建完全相同的 CSS
压缩链路，生产环境也可能因陈旧 `dist/` 掩盖源码的真实状态。

## 响应式适配（已实现）

断点分三档：手机（<768px）、平板（768-1024px）、桌面（>1024px），对应 `App.tsx` 里 `<ResponsiveGridLayout>`（`react-grid-layout` 的 `Responsive` + `WidthProvider`）的列数 12 / 6 / 2。设计原则是"整体等比缩放"而不是"元素级重排"：

- **网格层面**：编辑页固定使用 24 列真值坐标，不设响应式断点；因此浏览器缩放不会让已移动模块回到派生位置。标准模块最小 6 列，小组件最小 3 列。访客页根据这份真值按阅读顺序派生四列/双列/单列展示，但派生布局永不反写配置。布局版本 2 会把旧版 12 列双栏配置一次性迁移到 24 列洞洞板。
- **模块内部**：`CanvasModule.tsx` 里 Konva Stage 固定按 `templates.ts` 的 `CANVAS_DESIGN_WIDTH`/`CANVAS_DESIGN_HEIGHT` 渲染，元素坐标永远在这个坐标系里，不随容器变化重新计算；外层用 `ResizeObserver` 量容器实际宽度，换算出 `scale = min(1, 容器宽度 / CANVAS_DESIGN_WIDTH)`，用 CSS `transform: scale()` 整体缩小显示（只缩小不放大）。这样任何断点/任何容器宽度拿到的都是内部相对位置不变的同一份"画作"。

全局间距/字号/按钮尺寸用 Tailwind 的 `sm:` 前缀做了基础响应式收紧（页面外边距、标题字号、顶部工具栏按钮），编辑模式工具栏在窄屏下会自动换行，不会被裁切或挤出屏幕。

**第八次会话的调整**：手机断点（<768px）**不再走 `react-grid-layout`**，
改成 `App.tsx` 里一个纯 flex 纵向列表（`useIsNarrow()` 判定）。窄屏本来
就只需要"一列、按顺序、纵向排开"，一个 flex 列就够，不需要一套二维网格
算法；少一层抽象也就少一整类布局 bug。桌面/平板仍然用 RGL。配套地，
`GridCanvasModule` 有一个 `fillHeight` prop：网格项里必须 `h-full`（高度
由 RGL 写在内联样式上），纵向堆叠时必须是 auto——`h-full` 在一个高度
`auto` 的父节点里会解析成 **0**，模块直接不可见。

画布缩放比例用 `useLayoutEffect` **同步测量一次**再交给 `ResizeObserver`
跟踪后续变化：RO 的首帧回调是在一帧结束时投递的，页面不在渲染状态时可能
一直不来（实测过 30 秒未投递），而且即使正常也会"首帧按 scale=1 画、下一
帧才缩回去"闪一下。

访客模式下 Konva Stage 设 `listening={false}` + 容器 `touch-action: pan-y`：
不放行纵向手势的话，手指落在画布上往下滑会被 canvas 吃掉，手机上每个模块
占大半屏，等于整页几乎划不动。

## 图片处理（已实现）

- **GIF 动图**：`src/imageProcessing.ts` 按 `file.type` 分流——GIF 跳过 canvas 重绘/压缩流程（那条路径只能画出静止单帧），原样读取成 base64；体积控制靠硬性大小上限（画布图片元素 5MB、背景视频/GIF 20MB），超过直接拒绝，不像普通图片那样只提示不阻止。画布里的 GIF 图片元素额外有一个 `requestAnimationFrame` 循环持续重绘 Konva 图层，让画布跟着浏览器里持续播放的 `<img>` 一起动（`src/components/CanvasModule.tsx` 的 `EditableImage`）。
- **裁切工具**：`src/components/ImageCropModal.tsx`，被"画布图片元素"和"更换背景 -> 图片"两处复用。支持圆形/正方形/矩形（拖拽调整）/任意形状（点击描点闭合多边形）四种裁切模式，90° 旋转，实时预览。GIF 全程跳过裁切（原因同上，canvas 会把动画拍扁）。几何计算在 `src/imageCrop.ts`，跟 UI 解耦。
- **按用途区分压缩上限**：`processImageFile(file, purpose)` 的 `purpose` 是 `'thumbnail'`（头像、圆形/正方形/任意形状裁切结果，最长边上限 600px）或 `'canvas'`（画布大图、背景图，矩形裁切结果，上限 1200px，不传时默认这个）。裁切面板按用户选定的形状粗略推断 purpose（矩形 = canvas，其余 = thumbnail），背景图固定用 canvas（要铺满整个页面，分辨率不能太低）。
- **压缩前后对比提示**：`processImageFile` 返回 `{ dataUrl, originalBytes, compressedBytes }`，体积确实降下来时 UI 上会短暂显示"已优化：3.2MB → 420KB"（`formatBytes` 格式化），不是黑箱操作。GIF 原样读取、前后字节数相等时不显示这条提示。
- **WebP 优先**：`processImageFile` 内部会检测浏览器是否支持编码 WebP（用 `canvas.toDataURL('image/webp')` 直接测编码方向，比测试图解码更可靠），支持的话优先输出 WebP（同等画质体积比 JPEG 更小，也原生支持透明通道），不支持时 PNG 保留 PNG、其余转 JPEG。检测结果只测一次、缓存复用。
