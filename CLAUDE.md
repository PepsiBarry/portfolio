# CLAUDE.md

本文件为在此仓库中工作的 Claude Code 提供上下文说明。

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
- **站主编辑模式与访客浏览模式已分离（已实现）**：访问 `?edit=1` 时是编辑模式，能看到完整工具栏（拖拽/缩放网格模块、拖拽/添加/编辑画布元素、每个模块的"保存"、顶部"导出配置"）；不带这个参数是访客浏览模式，网格模块和画布元素都不可拖拽/缩放，也不显示任何编辑相关 UI，访客只能看、不能拖动任何东西。这是纯前端展示层开关，不是真正的访问控制（没有登录/权限校验，任何人都可以自己在地址栏加上 `?edit=1`）——如果需要真正限制谁能编辑，需要额外的鉴权机制，这不在当前"纯静态站点、无后端"的架构范围内。
- 站点所有者在编辑模式下编辑完成后导出 JSON，再手动提交到仓库以使更改真正生效——**"编辑 -> 导出"这条链路已经实现**，具体操作方式见下一节。

## 编辑与持久化（已实现）

每个模块（个人信息 / 项目 / 教育 / 实习）内部有自己的"保存"按钮，页面顶部有一个全局的"导出配置"按钮，两者配合完成"编辑 -> 导出"：

1. 在任意模块的画布里拖拽/缩放/编辑文字、换图，改完点这个模块自己的"保存"——这一步只是把改动同步进页面当前这次加载的内存状态（`App.tsx` 里的 React state），**不会**自动写文件、也不会自动提交仓库。同时会顺手写一份到 `localStorage` 作为离线缓存，避免中途误刷新页面丢内容。
2. 编辑模式下也可以直接拖拽/缩放某个模块本身在网格里的位置和大小（不是模块内部的元素，是模块整体）——这个改动会实时同步进内存里的 `layoutModules` state，不需要额外点"保存"。
3. 所有想改的模块内容都保存完之后（网格位置/尺寸的调整不需要单独保存这一步），点页面顶部的"导出配置"按钮：会把内存里最新的 `profile.json` / `content.json` / `layout.json` 三份数据分别触发浏览器下载。
4. 下载下来的三个文件手动替换掉仓库 `/config` 目录下的同名文件，`git commit` 提交——这一步是有意留给人工操作的，不在程序里自动化（写仓库文件、执行 git 命令都不是纯前端静态站点该做的事）。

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

编辑模式下（`?edit=1`）页面顶部"导出配置"按钮旁边有一个"🎨 更换背景"入口：点开的面板按类型分 5 个 tab（纯色 / 图片 / 动画 / 视频 / 图库）：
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

## 主题状态管理（已实现，第八次会话）

三态 `'system' | 'light' | 'dark'`，默认 `'system'`，存在 localStorage
（key `portfolio-theme`，见 `src/theme.ts`）。

- **存的是偏好，写到 DOM 上的是解析结果**：`<html data-theme>` 永远是
  `light` / `dark` 之一，不会是 `system`。这样 CSS 只需要处理两种情况，
  不用再写一遍 `prefers-color-scheme` 查询。
- 偏好是 `system` 时监听 `matchMedia` 的 change 事件实时跟随；用户显式选了
  light/dark 就不再受系统设置影响。
- **防刷新闪烁**：`index.html` `<head>` 里有一段**同步内联**脚本，在 React
  挂载前就把 `data-theme` 写上去。它必须内联 + 同步 + 早于 React，所以
  没法 `import` `theme.ts`，逻辑是重复的——**改 `theme.ts` 里的 key /
  属性名 / 默认值时，那段脚本要同步改**，两边注释里都写了这句话。
- 切换入口在编辑模式工具栏和访客模式页面**都有**（深浅色不是编辑功能）。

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

## 响应式适配（已实现）

断点分三档：手机（<768px）、平板（768-1024px）、桌面（>1024px），对应 `App.tsx` 里 `<ResponsiveGridLayout>`（`react-grid-layout` 的 `Responsive` + `WidthProvider`）的列数 12 / 6 / 2。设计原则是"整体等比缩放"而不是"元素级重排"：

- **网格层面**：只有桌面断点（`lg`）的模块位置/尺寸是 `config/layout.json` 里存的、可拖拽调整的真值；平板（两个一排）和手机（纵向堆叠）断点的布局是从桌面布局按顺序算法派生出来的（`App.tsx` 的 `buildStackedLayout`），不单独存一份，也不允许在这两个断点上拖拽——编辑网格位置统一回桌面断点做。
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
