# 项目状态总览

这份文档定位：给"未来某天回来看这个项目"的自己用的，一次性梳理清楚现在
整个项目处在什么状态。历史上每一轮/每一次会话都留了一份自己的总结文档
（`SESSION_SUMMARY*.md`、`CANVAS_ARCHITECTURE.md`、`TEMPLATE_SYSTEM_SUMMARY.md`、
`OVERNIGHT_SUMMARY.md`），信息散落在好几份文件里、还有不少已经过时（比如
`CANVAS_ARCHITECTURE.md` 开头说的"验证性原型""不是最终架构"，现在早就不是
这个状态了）。这份文档尝试把"现在到底是什么样"这一件事讲完整、讲准确，
不重复讲"怎么一步步走到这里的"（那部分历史仍然保留在各个 `SESSION_SUMMARY*.md`
里，感兴趣可以回头翻，但不用当作当前状态的权威来源）。

写这份文档时的最新一次会话完成了七轮任务（GIF 修复、图片裁切、动态背景、
响应式适配、图片压缩细节、编辑体验打磨、代码整理），从
`b0c2559`（上一份 SESSION_SUMMARY.md 提交）到本文档写完时的最新一次
commit，具体提交记录见 `git log`。

## 技术栈

- **构建/框架**：Vite 8 + React 18.3 + TypeScript（`strict: true`，两个
  tsconfig 都开了，`npm run build` 零警告零错误）
- **样式**：Tailwind CSS v4（`@tailwindcss/vite` 插件，`src/index.css`
  里 `@import 'tailwindcss'` 之后追加了自定义 `@keyframes`/工具 class，
  主要是动画背景预设用的）
- **画布**：Konva.js + react-konva（锁定 `react-konva@18.2.16` 以兼容
  React 18；最新版要求 React 19）
- **网格布局**：react-grid-layout `1.5.4`（锁定这个版本，最新的 `2.x`
  是完全重写的新 API，生态还没跟上）。用的是 `Responsive` + `WidthProvider`
  组合（不是普通 `GridLayout`），支持响应式断点
- **Lint**：oxlint（`npm run lint`），当前只有两条无害的
  `react-hooks/exhaustive-deps` 警告（`src/components/canvasElementHooks.ts`
  里 `useTransformable` 的 `extraDeps` 展开写法触发的工具限制，不是真的
  漏依赖——`shapeRef`/`trRef` 是稳定的 ref 对象，语义上不需要在依赖数组里）
- **无任何后端**：纯前端静态站点，`/config` 三个 JSON 文件是唯一的数据源，
  "编辑 -> 导出 -> 手动替换文件 -> git commit" 是唯一的持久化路径

## 已实现功能清单

### 内容与布局

- 三份配置文件驱动全站：`config/profile.json`（身份信息 + 背景设置）、
  `config/content.json`（projects/education/experience 三个数组）、
  `config/layout.json`（7 个模块的网格位置/尺寸清单）。fork 本项目的人
  只需要改这三个文件，不需要碰 `/src`
- 唯一的模块类型——自由画布模块（`CanvasModule`），个人信息/每个项目/
  教育经历/实习经历都是它的实例，区别只是 `contentKind` + 种子数据不同
- 每种内容类型有一份"官方模板"（`src/templates.ts`），`canvasElements`
  为 `null`（该内容第一次出现、没编辑保存过）时用模板生成初始画布元素
- 画布内自由拖拽移动、四角拖拽缩放、双击文字进入编辑（原生 `<textarea>`
  覆盖层，不是在 canvas 里模拟文本输入）、点选层级置顶
- 对齐辅助线：拖拽移动时真吸附（贴齐画布边缘/中线/其他元素边缘/中心），
  缩放只显示参考线不强制吸附（`src/alignmentGuides.ts`，原因见文件顶部
  注释——8 个缩放把手要正确处理"该动哪条边"，实现复杂度明显高于移动）
- 新增元素自动避免完全叠在已有内容上（对角线错开 + 折回画布范围内，
  第七轮修了"错开着错开着跑出画布外"的边界 bug）
- Delete/Backspace 删除元素有二次确认（没有撤销栈，是有意的简化）
- 未选中文字元素有淡边界提示；有未保存改动时模块边框变橙色、保存按钮
  文案变化；保存成功/失败有 UI 反馈（不是只在控制台看）

### 站主编辑模式 / 访客浏览模式

- URL 带 `?edit=1` 是编辑模式（完整工具栏），不带是访客浏览模式（网格
  模块和画布元素都不可拖拽/缩放，不显示任何编辑 UI）
- 这是纯前端展示层开关，**不是**真正的访问控制，`?edit=1` 谁都能自己加
- "保存"（模块级）+ "导出配置"（全局）两级持久化：保存把改动同步进
  App.tsx 内存 state + 顺手写一份 localStorage 离线缓存；导出配置把内存
  里最新的三份数据触发浏览器下载，下载下来的文件需要手动替换 `/config`
  目录、`git commit`——这条链路是有意留给人工操作的最后一步

### 响应式适配

- 三档断点：手机（<768px）/ 平板（768-1024px）/ 桌面（>1024px），
  `react-grid-layout` 的 `Responsive` 组件按视口宽度切换 12/6/2 列
- 只有桌面断点的位置/尺寸是 `layout.json` 存的、可拖拽调整的真值；
  平板（两个一排）/ 手机（纵向堆叠）断点的布局从桌面布局按顺序算法派生，
  不单独存储也不允许拖拽（`App.tsx` 的 `buildStackedLayout`）
- 每个 `CanvasModule` 内部：Konva Stage 固定按设计尺寸（440x260）渲染，
  元素坐标永远在这个坐标系里，外层用 CSS `transform: scale()` 根据容器
  实际宽度整体缩小显示（只缩小不放大）——"整体等比缩放"而不是"元素级
  重排"，这个机制同时也从架构上让"模板设计画布"和"实际画布尺寸"变成
  同一个常量，不可能再对不上
- 全局间距/字号/按钮尺寸用 Tailwind `sm:` 前缀做了响应式收紧；编辑工具栏
  窄屏下自动换行不会被裁切

### 图片处理

- **GIF 动图**：整条链路（画布图片元素选图、背景图片选图/视频背景上传）
  都会识别 GIF 并跳过 canvas 压缩流程，原样读取保留动画；硬性大小上限
  （画布图片元素 5MB，背景视频/GIF 20MB）代替"只提示不阻止"
- **裁切工具**（`src/components/ImageCropModal.tsx`）：选图后（GIF 除外）
  先弹裁切面板，圆形/正方形/矩形（拖拽调整）/任意形状（点击描点闭合
  多边形）四种模式，90° 旋转，实时预览，确认后才走压缩流程。被画布图片
  元素和"更换背景 -> 图片"两处复用
- **按用途区分压缩上限**：`processImageFile(file, purpose)`，`'thumbnail'`
  （头像、圆形/正方形/任意形状裁切结果）上限 600px，`'canvas'`（画布大图、
  背景图，矩形裁切结果，默认值）上限 1200px
- **压缩前后对比提示**："已优化：3.2MB → 420KB"，体积确实降下来时才展示
- **WebP 优先**：检测浏览器是否支持编码 WebP，支持则优先输出（同等画质
  体积比 JPEG 小，也支持透明通道），不支持时退回 PNG 保留/JPEG 转换的
  旧规则

### 网站背景

`profile.json` 的 `background` 字段支持四种类型：
- `color`：十六进制颜色值
- `image`：图片/GIF 的 base64（`cover` 铺满居中）
- `animated`：预设动画背景 id（渐变流动/几何漂浮/极光/波浪/星空宇宙 纯 CSS
  实现，粒子飘浮用 canvas + `requestAnimationFrame`）。遵循
  `prefers-reduced-motion`（开启时降级成静止画面），标签页切到后台时
  暂停动画
- `video`：用户上传的视频或 GIF 的 base64，视频用
  `<video autoplay loop muted playsInline>`，GIF 走 CSS 背景图

"更换背景"面板按类型分 4 个 tab（纯色/图片/动画/视频），图片 tab 复用
裁切工具。

### 代码组织

`CanvasModule.tsx` 第七轮从 1121 行拆到 498 行，按职责拆成：
`canvasModuleUtils.ts`（纯函数：localStorage 读写、初始内容加载、新增
元素防重叠定位、缩放比例计算）、`components/canvasElementHooks.ts`
（EditableText/EditableImage 共用的拖拽/缩放/光标 hook）、
`components/EditableText.tsx` / `EditableImage.tsx` / `GuideOverlay.tsx` /
`TextEditOverlay.tsx` / `CanvasToolbar.tsx`（画布元素类型和各个 UI 子块）。

## 已知限制汇总

按大致优先级/影响面排序，合并了历次会话散落的记录：

1. **没有真正的访问控制**。编辑模式只是 URL 参数触发的展示层开关，任何
   人都能自己加 `?edit=1` 看到编辑工具栏（虽然改动不会自动生效到仓库，
   需要站主手动导出+提交）。如果需要真正限制谁能编辑，需要额外的鉴权
   机制，这不在当前"纯静态站点、无后端"的架构范围内。
2. **没有撤销/重做**。删除元素有二次确认挡了最容易误操作的一种场景，
   但拖拽移动、缩放、编辑文字这些操作仍然是立即写入、没有历史栈。
3. **完全遮挡的元素点不到**。Konva 命中检测跟随实际绘制像素，一个元素
   被另一个元素严格全部盖住时点不到被压住的那个，只能先移动上层元素。
4. **单选，没有多选/框选**。一次只能选中一个元素，不能框选批量操作。
5. **localStorage 容量上限**。图片以 base64 存进 `content` 字段，几张
   较大的图会让整份数据逼近浏览器 localStorage 通常 5-10MB 的容量上限，
   写入失败时只在控制台警告 + UI 上显示"保存失败"，不会崩溃。
6. **图片压缩是有损的**。反复"上传-导出-重新上传"同一张已经压缩过的图，
   画质会继续小幅下降（每次都是从头压缩，不检测"是否已经压缩过"）。
   正常使用场景（选一次真实原图）不会碰到这个问题。
7. **视频/GIF 背景不做压缩**，只有硬性大小上限（20MB），文件体积完全
   取决于用户上传的原始文件，`profile.json` 可能因此变得很大。
8. **GIF 动画播放在 Konva 画布里的实现**（`requestAnimationFrame` 持续
   重绘 + 隐藏的 `<img>` 挂载 DOM 保持解码）是业界通用的技术方案，但
   这一轮开发时用的自动化预览环境本身对"程序动态插入的 `<img>`"似乎有
   动画限制（详见 `EditableImage.tsx` 里的验证说明），没能在该环境里
   肉眼确认播放效果，建议找机会在真实浏览器里用一张真动图核对一遍。
9. **响应式的平板/手机断点布局是算法派生的，不允许拖拽调整**。这是有意
   的简化（config schema 不为响应式加三套坐标，编辑统一回桌面断点做），
   如果未来需要"站主在手机上也能精细调整某个模块的位置"，需要重新设计
   `layout.json` 的 schema。
10. **响应式断点的判定基于网格容器测量宽度、不是严格的 `window.innerWidth`**，
    容器外层的 padding 已经做了补偿（两个断点阈值各减 32px），但仍然是
    近似值，极端场景（比如非常规的自定义 zoom 层级）可能有几十像素的
    断点切换偏差。
11. **`react-grid-layout` 集成本身没有做"多种模块类型共存"的验证**——
    项目从设计上支持未来加入第二种模块类型（`moduleRegistry.ts` 就是
    为这个预留的注册表机制），但目前只有一种，这条路径没有被真正跑过。
12. **裁切工具的"任意形状"模式没有编辑已有顶点的能力**，只能撤销最后一个
    点或者清空重画，不能拖动某个已经描出来的点做微调。
13. **生产构建有一个已知且判断为可接受的体积警告**：Konva 打包进主 chunk
    约 540KB（gzip 后约 166KB），已经调高 `chunkSizeWarningLimit` 而不是
    强行代码分割——因为每个模块首屏就要用 Konva 渲染，分割不会真的减少
    首屏需要下载执行的体积，只是把警告藏起来，没有实际收益。

## 下一步建议方向

按优先级粗略排序（不代表承诺的开发计划，只是相对合理的顺序建议）：

1. **撤销/重做**：给 `elements` 状态包一层历史栈（`useReducer` + undo
   stack），是"自由编辑"类工具里性价比最高的一项缺失能力，之前几轮都
   提到但一直没做。
2. **缩放的真吸附**：把 `boundBoxFunc` 按具体拖动的把手方向做正确处理，
   让缩放和移动一样支持真吸附，不只是显示参考线（`alignmentGuides.ts`
   顶部注释已经写清楚了要处理的具体问题）。
3. **多选/框选**：Konva 官方支持给 Transformer 传多个节点
   （`trRef.nodes([...])`），实现上不复杂，但需要把 `selectedId: string
   | null` 改成 `selectedIds: string[]`，牵涉面比较广。
4. **在真实浏览器里核对一遍 GIF 动画播放效果**（已知限制第 8 条），
   顺手确认一下裁切工具、响应式各断点在真实设备上的手感（当前主要靠
   浏览器窗口宽度模拟，没有在真实手机/平板上测试过）。
5. **补一个真正的第二种模块类型**，验证 `moduleRegistry.ts` 的约束机制
   在多类型共存时是否真的够用（目前这条注册表设计从来没有被"用第二种
   类型"验证过）。
6. **视频背景的体积控制**：至少加一个"建议在上传前自行压缩"的提示强化，
   或者调研纯前端可行的视频转码方案（当前判断是成本不匹配收益，暂不做，
   但如果以后浏览器原生 API——比如 WebCodecs——成熟到可以低成本接入，
   值得重新评估）。
7. **裁切工具补上"拖动已有顶点微调"**，任意形状模式目前只能整体重来，
   对精细调整不够友好。

## 相关文件索引

| 文件 | 作用 |
|---|---|
| `src/App.tsx` | 顶层装配：响应式网格、背景渲染、导出配置、编辑/访客模式判定 |
| `src/components/CanvasModule.tsx` | 单个自由画布模块：状态管理、事件处理、JSX 布局 |
| `src/canvasModuleUtils.ts` | CanvasModule 用到的纯函数逻辑 |
| `src/components/canvasElementHooks.ts` / `EditableText.tsx` / `EditableImage.tsx` / `GuideOverlay.tsx` / `TextEditOverlay.tsx` / `CanvasToolbar.tsx` | 画布元素类型和各 UI 子块 |
| `src/components/GridCanvasModule.tsx` | 网格项外壳：拖拽手柄条 + CanvasModule |
| `src/components/ImageCropModal.tsx` + `src/imageCrop.ts` | 图片裁切面板 + 几何计算 |
| `src/imageProcessing.ts` | 图片压缩/格式转换/WebP 检测 |
| `src/backgroundMedia.ts` + `src/backgroundPresets.ts` + `src/components/AnimatedBackground.tsx` + `src/components/VideoBackground.tsx` | 网站背景四种类型的实现 |
| `src/components/BackgroundPicker.tsx` | "更换背景"面板 |
| `src/templates.ts` | 各内容类型的官方模板（含画布设计尺寸常量） |
| `src/alignmentGuides.ts` | 对齐辅助线的纯几何计算 |
| `src/moduleRegistry.ts` | 模块类型的尺寸约束注册表 |
| `src/types.ts` | 共享类型定义 |
| `config/profile.json` / `content.json` / `layout.json` | 唯一的数据源，fork 本项目只需要改这三个文件 |
