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
- 对齐辅助线：拖拽移动**和**缩放都是真吸附（贴齐画布边缘/中线/其他元素
  边缘）。缩放按 Konva Transformer 的八个把手分别处理，只调整正在拖动的
  那条边、对边保持不动（`src/alignmentGuides.ts` 的 `computeResizeSnap`）
- 撤销/重做：`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`，工具栏也有按钮，50 步
  历史（`src/elementsHistory.ts`）。存整份快照而不是操作日志；连续的同类
  微调（逐字符改文字）会合并成一条历史
- 多选/框选：`Shift`+点击加选，画布空白处拖拽框选（相交即选中），整组
  拖拽移动、批量删除；整个模块共用一个 Transformer 同时绑定多个节点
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
- **画布里的 GIF 会真的动**（`src/gifPlayback.ts`）：用 WebCodecs 的
  `ImageDecoder` 把每一帧解成 `ImageBitmap`，自己按帧时长用
  `requestAnimationFrame` 驱动播放。**不能**用"隐藏挂一个 `<img>` 让浏览器
  自己播 + 不断 `drawImage` 到画布"那套办法——实测确认 `drawImage` 拿到的
  永远是第一帧（详见该文件顶部注释）。兼容性和内存预算见已知限制第 6 条
- **裁切工具**（`src/components/ImageCropModal.tsx`）：选图后（GIF 除外）
  先弹裁切面板，圆形/正方形/矩形（拖拽调整）/任意形状（点击描点、已描的
  顶点可拖动微调）四种模式，90° 旋转，实时预览，确认后才走压缩流程。
  被画布图片元素和"更换背景 -> 图片"两处复用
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

### 第八次会话新增（深浅色主题 / 可访问性 / 健壮性 / 快捷键）

- **语义化颜色令牌体系**：全站颜色只有一个来源（`src/index.css` 顶部），
  Tailwind 通过 `@theme inline` 映射成 `bg-surface` / `text-ink` 这类工具类。
  只有两处有意的例外（压在用户任选照片上的元素）
- **三态深浅色主题**（跟随系统 / 浅色 / 深色，`src/theme.ts`），
  `index.html` 里有同步内联脚本防止刷新闪白屏，编辑模式和访客模式都能切
- **对比度是算出来的**：`src/contrast.ts` 实现 WCAG 相对亮度/对比度公式
  （支持半透明前景先做 alpha 合成），17 组关键配色实测通过，修掉了两处
  真实不达标的组合
- **画布内容色策略**：`CanvasElement.color` 字段"存在与否"就是"用户有没有
  显式指定过颜色"的标记，未指定跟随主题、指定过原样保留，老配置零迁移
- **弹层统一外壳**（`ModalShell` / `PopoverShell`）：头部固定 / 内容区滚动 /
  底部按钮固定，附带完整的焦点管理（移入、Esc、Tab 循环、关闭后归还）
- **Unsplash 在线图库**：搜索、翻页、五种状态反馈、无 key 优雅降级、
  合规署名（四条硬性要求全部实现）、可调节遮罩层
- **手机断点改走纯 flex 纵向堆叠**，不再依赖 react-grid-layout 的响应式机制
- **顶层 ErrorBoundary + 配置校验层**（`src/configSchema.ts`）：
  白屏是给 HR 看的作品集里最糟的结果，这两层专门防它
- **`layout.json` 版本号**（当前 1）+ 从无版本老文件的迁移路径
- **完整快捷键体系** + `?` 帮助面板（`src/components/ShortcutHelp.tsx`）
- **代码分割**：裁切面板和在线图库懒加载
- **画布内容的读屏文字替代**：Konva 画出来的模块对读屏软件和搜索引擎本来
  完全空白，现在每个模块会输出一段 `.sr-only` 的文字
- **`docs/DEPLOY.md`**（阿里云 ECS + Nginx 部署全流程）、
  **`docs/MANUAL_TEST_CHECKLIST.md`**（人工验证清单）、
  **`public/og-cover.jpg`**（1200x630 分享预览图）

## 已知限制汇总

按大致优先级/影响面排序，合并了历次会话散落的记录：

1. **没有真正的访问控制**。编辑模式只是 URL 参数触发的展示层开关，任何
   人都能自己加 `?edit=1` 看到编辑工具栏（虽然改动不会自动生效到仓库，
   需要站主手动导出+提交）。如果需要真正限制谁能编辑，需要额外的鉴权
   机制，这不在当前"纯静态站点、无后端"的架构范围内。
2. **完全遮挡的元素点不到**。Konva 命中检测跟随实际绘制像素，一个元素
   被另一个元素严格全部盖住时点不到被压住的那个，只能先移动上层元素
   （或者用框选把它一起框进来）。
3. **localStorage 容量上限**。图片以 base64 存进 `content` 字段，几张
   较大的图会让整份数据逼近浏览器 localStorage 通常 5-10MB 的容量上限，
   写入失败时只在控制台警告 + UI 上显示"保存失败"，不会崩溃。
4. **图片压缩是有损的**。反复"上传-导出-重新上传"同一张已经压缩过的图，
   画质会继续小幅下降（每次都是从头压缩，不检测"是否已经压缩过"）。
   正常使用场景（选一次真实原图）不会碰到这个问题。
5. **视频/GIF 背景不做压缩**，只有硬性大小上限（20MB），文件体积完全
   取决于用户上传的原始文件，`profile.json` 可能因此变得很大。
6. **画布里的 GIF 逐帧播放依赖 WebCodecs 的 `ImageDecoder`**，目前只有
   Chromium 系（Chrome/Edge）支持，Firefox/Safari 会回退到静态首帧。
   这不是可以绕开的实现选择：实测确认 `ctx.drawImage(img)` 拿到的永远
   是第一帧，哪怕那个 `<img>` 正在屏幕上正常播放动画，所以"隐藏挂一个
   `<img>` + 不断重绘"那条路走不通（详见 `src/gifPlayback.ts` 顶部注释）。
   要在全部浏览器上支持，只能自己写或引入 GIF 解码库，跟"不引入第三方
   依赖"的定位冲突。另外解码后的帧是未压缩位图，有帧数（120）和总像素
   （2400 万）双重预算，超预算的大 GIF 会退回静态首帧。
7. **响应式的平板/手机断点布局是算法派生的，不允许拖拽调整**。这是有意
   的简化（config schema 不为响应式加三套坐标，编辑统一回桌面断点做），
   如果未来需要"站主在手机上也能精细调整某个模块的位置"，需要重新设计
   `layout.json` 的 schema。
8. **响应式断点的判定基于网格容器测量宽度、不是严格的 `window.innerWidth`**，
   容器外层的 padding 已经做了补偿（两个断点阈值各减 32px），但仍然是
   近似值，极端场景（比如非常规的自定义 zoom 层级）可能有几十像素的
   断点切换偏差。
9. **`react-grid-layout` 集成本身没有做"多种模块类型共存"的验证**——
   项目从设计上支持未来加入第二种模块类型（`moduleRegistry.ts` 就是
   为这个预留的注册表机制），但目前只有一种，这条路径没有被真正跑过。
10. **多选状态下不做对齐吸附**（缩放和组拖拽都不吸附）。多个元素各有各的
    边缘，同时吸附会互相打架、以哪条边为准没有直观答案，所以有意跳过；
    单选的吸附行为不受影响。同理，图片勾了"锁定比例"时缩放也不吸附
    （吸附要单独改一条边，必然破坏宽高比）。
11. **撤销/重做只覆盖画布元素内容**（`elements`），不覆盖"模块在网格里的
    位置/尺寸"和"网站背景"这两类改动——它们的状态在 App 层而不是
    CanvasModule 层，共用一个历史栈需要把历史提升到 App 级别，牵涉面
    比收益大，暂时没做。
12. **生产构建有一个已知且判断为可接受的体积警告**：Konva 打包进主 chunk
    约 548KB（gzip 后约 168KB），已经调高 `chunkSizeWarningLimit` 而不是
    强行代码分割——因为每个模块首屏就要用 Konva 渲染，分割不会真的减少
    首屏需要下载执行的体积，只是把警告藏起来，没有实际收益。第八次会话
    把裁切面板和在线图库拆成了懒加载 chunk（这两个确实"用户不一定打开"），
    主包降到约 568KB，剩下的仍然主要是 Konva。

### 第八次会话新增/更新的限制

13. **⚠️ 第八次会话的移动端改动没有经过任何可信的实测。** 那次会话里预览
    面板全程处于隐藏状态（`document.hidden === true`，截图被拒绝并提示
    "the page is not compositing frames"），这种状态下页面不做合成、
    `ResizeObserver` 不投递、布局读数自相矛盾（同一元素内联 `width:625px`
    而 computed 是 `351px`，内联 `transform:translate(645px,10px)` 而
    computed 是单位矩阵，且全站没有任何 `!important` 能解释）。所以"改动前
    模块重叠""改动后不重叠"这两个结论**都不作数**，代码改动是按代码层面的
    确定性收益做的。**真机验证是必须的，不是可选的。**
14. ~~**画布文字元素没有"改颜色"的 UI**~~ —— 已补上（第八次会话余量环节）：
    选中文字元素时工具栏出现取色器 + "跟随主题"复位按钮。数据结构（`CanvasElement.color`）和
    渲染逻辑（`resolveTextFill`）本来就已就位，现在控件也有了：「跟随主题」
    按钮做的是**删掉字段**回到"未指定"，不是设成某个默认色。
15. **没有"导入配置"的界面**。配置是构建时 `import` 进来的，运行时只有导出
    没有导入。`configSchema.ts` 里的 `checkImportedConfig()` 是给以后加导入
    入口用的判定逻辑，目前没有调用方。
16. **Konva 只有两个 Layer**（元素层 + 辅助线层），没有把"静态内容"和
    "正在拖动的元素"分层。拖动一个元素会重绘整个元素层。当前每个模块的
    元素数量是个位数，实测没有可感知的卡顿，拆分的复杂度大于收益；
    如果以后单模块元素数量显著上升，这是第一个该优化的点。
17. **画布图片没有做"视口外延迟解码"**。只加了 `decoding='async'` 让解码
    不阻塞主线程。真正的按视口懒加载需要把 Konva 元素跟 DOM 可见性关联
    起来（Konva 节点不是 DOM 节点），成本明显高于收益。
18. **手机上正文字号偏小**。画布按 440px 设计宽度等比缩放，375px 屏幕上
    缩放比约 0.75，模板里 11~14 的设计字号实际只渲染成 8~10px。viewport
    没有禁用缩放，用户可以双指放大，但根治需要一套手机专用的字号方案，
    跟"整体等比缩放"这个架构选择是冲突的。
19. **非安全上下文（局域网 HTTP 地址）下有两处能力降级**。浏览器只把
    HTTPS / `localhost` / `127.0.0.1` 当作安全上下文，`http://192.168.x.x`
    **不算**，一批 Web API 在那里整个属性都不存在。
    - `crypto.randomUUID` 不存在 —— 曾经因此整页崩溃，现已修复：
      `src/utils/uuid.ts` 三级降级（`randomUUID` → `getRandomValues` →
      `Math.random`），三处 id 生成全部走 `createElementId()`。
    - **`ImageDecoder`（WebCodecs）不存在** —— 所以局域网 HTTP 下画布里的
      GIF 只显示第一帧，**即使用的是 Chrome**。这个不会崩（早就有可用性
      检测），但要在手机上看到 GIF 真的动，必须 HTTPS 部署后再测。
    项目里没有使用 `crypto.subtle` / `navigator.clipboard` /
    `navigator.mediaDevices` / ServiceWorker / Notification，不受影响。
20. ~~**`index.html` 里的 og:image / og:url / twitter:image 用的是占位域名**~~
    **已解决（第十一轮）**：三处都已填成真实域名 `https://zhaobaiwen.com`。
    Open Graph 要求绝对 URL，**fork 本项目的人仍然要换成自己的域名**，
    否则分享到微信没有预览图。步骤写在 `docs/DEPLOY.md` 里。

## 下一步建议方向

按优先级粗略排序（不代表承诺的开发计划，只是相对合理的顺序建议）：

1. **⚠️ 真机验证移动端（这一条现在是第一优先级，不是"值得做"而是"必须做"）**：
   第八次会话大改了手机断点的布局方式（从 react-grid-layout 换成纯 flex
   纵向堆叠），但那次会话的浏览器环境不可用（见已知限制第 13 条），改动
   前后的效果**一次都没有被可信地验证过**。照 `docs/MANUAL_TEST_CHECKLIST.md`
   第 2 节走一遍。触屏下的多选、框选、裁切顶点拖动也一并验一下。
2. **把撤销/重做扩展到网格布局和背景**（已知限制第 11 条）：需要把历史栈
   从 CanvasModule 提升到 App 级别，或者给这两类改动各自单独一个历史栈。
3. **补一个真正的第二种模块类型**，验证 `moduleRegistry.ts` 的约束机制
   在多类型共存时是否真的够用（目前这条注册表设计从来没有被"用第二种
   类型"验证过）。
4. **视频背景的体积控制**：至少加一个"建议在上传前自行压缩"的提示强化，
   或者调研纯前端可行的视频转码方案。现在项目里已经在用 WebCodecs 的
   `ImageDecoder` 解 GIF，同一套 API 家族里的 `VideoEncoder`/`VideoDecoder`
   理论上也能做转码，值得重新评估一次可行性。
5. **图层面板**：解决"完全遮挡的元素点不到"（已知限制第 2 条）最直接的
   办法——列出当前模块的所有元素，点列表项即可选中/调整层级。
6. **部署与 og:image**：`index.html` 里 Open Graph 标签已经就位，但
   `og:image` 需要一张可访问的绝对 URL 图片，等有了正式域名再补上，
   分享预览才会有配图。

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
| `src/gifPlayback.ts` | GIF 逐帧解码与播放（画布里的动图） |
| `src/elementsHistory.ts` | 撤销/重做的历史栈 reducer |
| `src/backgroundMedia.ts` + `src/backgroundPresets.ts` + `src/components/AnimatedBackground.tsx` + `src/components/VideoBackground.tsx` | 网站背景四种类型的实现 |
| `src/components/BackgroundPicker.tsx` | "更换背景"面板 |
| `src/templates.ts` | 各内容类型的官方模板（含画布设计尺寸常量） |
| `src/alignmentGuides.ts` | 对齐辅助线的纯几何计算 |
| `src/moduleRegistry.ts` | 模块类型的尺寸约束注册表 |
| `src/types.ts` | 共享类型定义 |
| `src/index.css` | 颜色令牌（全站颜色唯一来源）+ 弹层布局规范 + 动画背景 keyframes |
| `src/theme.ts` + `src/components/ThemeToggle.tsx` | 三态深浅色主题状态管理与切换入口 |
| `src/canvasTheme.ts` | 把 CSS 令牌解析成 Konva 能用的具体颜色；画布内容色/工具色的规则 |
| `src/contrast.ts` | WCAG 对比度计算 + `auditContrast()` 审计工具 |
| `src/components/ModalShell.tsx` + `src/useDialogA11y.ts` | 全站弹层外壳与焦点管理 |
| `src/unsplash.ts` + `components/UnsplashPanel/Background/Attribution.tsx` | Unsplash 图库接入与合规署名 |
| `src/configSchema.ts` | 三份配置的校验/补全/版本迁移，以及导入格式判定 |
| `src/components/ErrorBoundary.tsx` | 顶层错误边界 |
| `src/planetTexture.ts` | 星空背景里星球的纹理生成（离屏渲染，只算一次） |
| `src/components/ShortcutHelp.tsx` | 快捷键帮助面板 |
| `docs/DEPLOY.md` / `docs/MANUAL_TEST_CHECKLIST.md` | 部署步骤 / 人工验证清单 |
| `config/profile.json` / `content.json` / `layout.json` | 唯一的数据源，fork 本项目只需要改这三个文件 |
