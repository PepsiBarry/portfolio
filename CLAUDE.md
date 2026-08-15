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

## 网站背景（已实现）

`profile.json` 里有一个 `background` 字段控制整站背景：

```json
{ "background": { "type": "color", "value": "#f5f5f5" } }
```

- `type: "color"` 时 `value` 是十六进制颜色值（比如 `"#f5f5f5"`），直接设成页面背景色。
- `type: "image"` 时 `value` 是图片（含 GIF）的 base64 data URL，以 `cover` 方式铺满页面、居中显示、不重复平铺。
- `type: "animated"` 时 `value` 是预设动画背景的 id（渐变流动/几何漂浮/极光/波浪/粒子飘浮/星空宇宙，见 `src/backgroundPresets.ts` 和 `src/components/AnimatedBackground.tsx`），纯代码生成，不存储媒体数据。自动遵循系统 `prefers-reduced-motion`（开启时降级成静止画面）；标签页切到后台时暂停动画，不空耗性能。
- `type: "video"` 时 `value` 是用户上传的视频或 GIF 的 base64 data URL（`src/backgroundMedia.ts` 处理，20MB 硬上限，不做转码压缩），视频用 `<video autoplay loop muted playsInline>` 铺满页面播放，GIF 走 CSS 背景图（浏览器原生动画）。

编辑模式下（`?edit=1`）页面顶部"导出配置"按钮旁边有一个"🎨 更换背景"入口：点开的面板按类型分 4 个 tab（纯色 / 图片 / 动画 / 视频）：
- **纯色**：点选 8 个预设色块之一。
- **图片**：上传本地图片（GIF 除外）会先弹出裁切面板（`src/components/ImageCropModal.tsx`，跟画布图片元素共用同一个组件——圆形/正方形/矩形/任意形状四种裁切模式 + 90° 旋转 + 实时预览），确认裁切后才走图片压缩流程（复用画布图片元素同一套压缩逻辑：超过 2MB 会提示一下但不阻止，写入前统一按最长边不超过 1200px 等比缩放，PNG 保留 PNG 格式、其他格式转成 JPEG 进一步压缩体积）。GIF 会跳过裁切和压缩，原样读取保留动画（原理见下一节）。
- **动画**：点选一个预设动画背景。
- **视频**：上传本地视频或 GIF 文件（20MB 以内），原样读取不压缩。

选好之后背景立即生效，不需要额外点"保存"，跟着下一次"导出配置"一起写进下载的 `profile.json`。

如果不想用编辑面板，也可以直接手改 `config/profile.json` 里的 `background` 字段（比如一开始 fork 项目时就想定好背景色，不想通过 UI 操作一遍）。

## 响应式适配（已实现）

断点分三档：手机（<768px）、平板（768-1024px）、桌面（>1024px），对应 `App.tsx` 里 `<ResponsiveGridLayout>`（`react-grid-layout` 的 `Responsive` + `WidthProvider`）的列数 12 / 6 / 2。设计原则是"整体等比缩放"而不是"元素级重排"：

- **网格层面**：只有桌面断点（`lg`）的模块位置/尺寸是 `config/layout.json` 里存的、可拖拽调整的真值；平板（两个一排）和手机（纵向堆叠）断点的布局是从桌面布局按顺序算法派生出来的（`App.tsx` 的 `buildStackedLayout`），不单独存一份，也不允许在这两个断点上拖拽——编辑网格位置统一回桌面断点做。
- **模块内部**：`CanvasModule.tsx` 里 Konva Stage 固定按 `templates.ts` 的 `CANVAS_DESIGN_WIDTH`/`CANVAS_DESIGN_HEIGHT` 渲染，元素坐标永远在这个坐标系里，不随容器变化重新计算；外层用 `ResizeObserver` 量容器实际宽度，换算出 `scale = min(1, 容器宽度 / CANVAS_DESIGN_WIDTH)`，用 CSS `transform: scale()` 整体缩小显示（只缩小不放大）。这样任何断点/任何容器宽度拿到的都是内部相对位置不变的同一份"画作"。

全局间距/字号/按钮尺寸用 Tailwind 的 `sm:` 前缀做了基础响应式收紧（页面外边距、标题字号、顶部工具栏按钮），编辑模式工具栏在窄屏下会自动换行，不会被裁切或挤出屏幕。

## 图片处理（已实现）

- **GIF 动图**：`src/imageProcessing.ts` 按 `file.type` 分流——GIF 跳过 canvas 重绘/压缩流程（那条路径只能画出静止单帧），原样读取成 base64；体积控制靠硬性大小上限（画布图片元素 5MB、背景视频/GIF 20MB），超过直接拒绝，不像普通图片那样只提示不阻止。画布里的 GIF 图片元素额外有一个 `requestAnimationFrame` 循环持续重绘 Konva 图层，让画布跟着浏览器里持续播放的 `<img>` 一起动（`src/components/CanvasModule.tsx` 的 `EditableImage`）。
- **裁切工具**：`src/components/ImageCropModal.tsx`，被"画布图片元素"和"更换背景 -> 图片"两处复用。支持圆形/正方形/矩形（拖拽调整）/任意形状（点击描点闭合多边形）四种裁切模式，90° 旋转，实时预览。GIF 全程跳过裁切（原因同上，canvas 会把动画拍扁）。几何计算在 `src/imageCrop.ts`，跟 UI 解耦。
- **按用途区分压缩上限**：`processImageFile(file, purpose)` 的 `purpose` 是 `'thumbnail'`（头像、圆形/正方形/任意形状裁切结果，最长边上限 600px）或 `'canvas'`（画布大图、背景图，矩形裁切结果，上限 1200px，不传时默认这个）。裁切面板按用户选定的形状粗略推断 purpose（矩形 = canvas，其余 = thumbnail），背景图固定用 canvas（要铺满整个页面，分辨率不能太低）。
- **压缩前后对比提示**：`processImageFile` 返回 `{ dataUrl, originalBytes, compressedBytes }`，体积确实降下来时 UI 上会短暂显示"已优化：3.2MB → 420KB"（`formatBytes` 格式化），不是黑箱操作。GIF 原样读取、前后字节数相等时不显示这条提示。
- **WebP 优先**：`processImageFile` 内部会检测浏览器是否支持编码 WebP（用 `canvas.toDataURL('image/webp')` 直接测编码方向，比测试图解码更可靠），支持的话优先输出 WebP（同等画质体积比 JPEG 更小，也原生支持透明通道），不支持时 PNG 保留 PNG、其余转 JPEG。检测结果只测一次、缓存复用。
