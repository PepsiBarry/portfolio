# CanvasModule 架构说明

本文档描述"项目卡片"模块的内部自由编辑功能（[`src/components/CanvasModule.tsx`](src/components/CanvasModule.tsx)）：数据结构设计、与外层 `react-grid-layout` 网格系统的配合方式、已知限制、以及后续可扩展的方向。

> **定位提醒**：这是一个验证性原型，用来确认"Konva 自由拖拽编辑"这条技术路线本身能不能跑通，**不是**按 [CLAUDE.md](CLAUDE.md) 最终架构落地的产物。目前所有数据都在组件内部的 React state 里，没有接入 `/config` 目录下的 `content.json`；`localStorage` 持久化也只是临时验证手段。这些留在"后续扩展方向"一节详细说明。

## 1. 技术选型

- **Konva.js + react-konva**：`konva` 本身是纯 canvas 绘图库，`react-konva` 提供声明式的 React 绑定（`<Stage>` / `<Layer>` / `<Text>` / `<Rect>` / `<Image>` / `<Transformer>`）。
- **版本锁定**：`react-konva` 最新版要求 React 19，而本项目是 React 18.3.1，所以显式锁定了兼容 React 18 的 `react-konva@18.2.16`。
- **react-grid-layout**：外层网格系统。最新的 `2.2.4` 是完全重写的新 API（`gridConfig`/`dragConfig`/`resizeConfig` 等配置对象），生态和文档还没跟上；改用最成熟、文档最全的经典 `1.5.4`（配套单装 `@types/react-grid-layout`，这个版本本身不带类型声明）。

## 2. 数据结构

单个画布元素的类型定义（[`CanvasElement`](src/components/CanvasModule.tsx:31)）：

```ts
interface CanvasElement {
  id: string
  type: 'text' | 'image'
  x: number
  y: number
  width: number
  height: number
  rotation: number
  content: string        // text: 文字内容；image: 'placeholder-image' 或 data URL
  zIndex: number          // 数值越大越靠上层
  fontSize?: number        // 仅 text 使用
  lockAspectRatio?: boolean // 仅 image 使用，默认 true
}
```

设计上的几个取舍：

- **单一扁平数组 + 判别字段（`type`）**，不是每种类型各开一个数组。原型阶段只有两种元素类型，字段重叠度很高（都需要 x/y/width/height/rotation/zIndex），拆开反而增加合并渲染顺序的复杂度。如果以后元素类型显著分化（比如加入形状、连线之类差异很大的类型），可以考虑改成带更严格判别的联合类型，但目前没必要。
- **`content` 字段被 text 和 image 复用**：text 存文字内容，image 存 `'placeholder-image'`（占位标记常量 `PLACEHOLDER_IMAGE_CONTENT`）或选好图片后的 base64 data URL。好处是复用同一个"内容"字段、序列化结构简单；代价是图片一旦选好，`content` 字段会变得很大（几百 KB 到几 MB），这个代价在下面"已知限制"里展开。
- **`zIndex` 独立字段，不用数组顺序表示层级**：数组顺序仍然是"创建顺序"（方便调试时看 diff），渲染前单独 `sort` 一遍。选中元素时把它的 `zIndex` 置为当前最大值 + 1（"点哪个哪个置顶"），不去重排整个数组，逻辑更简单、也避免了重排导致的多余更新。
- **`fontSize`/`lockAspectRatio` 都是可选字段，只对各自类型有意义**，没有为每种类型单独建 interface 再联合起来。原型阶段字段少，这样最省事；字段一旦显著增多、类型分叉变大，应该拆成 `TextElement | ImageElement` 的联合类型，靠 `type` 做区分。

## 3. 交互与状态

组件内部关键的 React state：

| state | 作用 |
|---|---|
| `elements` | 所有画布元素，唯一数据源 |
| `selectedId` | 当前选中的元素 id（决定 Transformer 挂在哪个节点上） |
| `editingId` | 当前正在编辑内容/字号的文字元素 id（非空时该元素的 Konva 节点整个不渲染，改由 HTML 覆盖层接管） |
| `stageSize` | Konva `<Stage>` 的实际像素宽高，由 `ResizeObserver` 测量容器得出 |

几个不那么直观、值得记录原因的实现细节：

- **文字编辑用 HTML 覆盖层，不是 Konva 自带能力**：Konva 的 `Text` 节点只能展示文字，不能编辑。双击后隐藏对应的 Konva 节点，在同一坐标位置画一个绝对定位的 `<textarea>` + 字号 `<input>`，直接原生输入。选这个方案是因为原生输入控件在中文输入法（IME）兼容性、光标/选区处理上远比自己在 canvas 上模拟文本编辑简单可靠。
- **"点击空白处保存退出"不需要额外的保存动作**：`<textarea>`/`<input>` 的 `onChange` 直接写回 `elements`（没有单独的编辑态草稿 state），所以退出编辑只是把 `editingId` 设为 `null`，数据早就是最新的了。
- **图片选择复用一个隐藏的 `<input type="file">`**：Konva 画布是纯 canvas，没法弹出系统文件选择框。做法是页面上放一个全局共用、隐藏的文件输入框，点击图片元素时把目标元素 id 记到 `pendingImageTargetId`（一个 ref，不需要触发渲染）上，再程序化调用 `fileInputRef.current.click()`。选中文件后 `FileReader` 转 base64，写回 `pendingImageTargetId` 指向的元素。
- **图片"单击选中 vs 双击换图"的取舍**：需求原文是"点击触发文件选择"，但完全照字面实现意味着图片一旦有内容后，每次单击选中/拖拽都会弹系统对话框，严重打断高频操作。改成：还是占位色块时单击直接弹选择框；已经有真实图片后单击只选中，双击才重新换图（与文字框"双击进入编辑"的手势保持一致）。
- **Transformer 的 `keepRatio`**：文字框固定 `keepRatio={false}`（自由拉宽/压扁比强制保比例更常用，且没有 UI 开关）；图片默认 `keepRatio={true}`，由"锁定比例"勾选框控制，切换会直接改变 Konva Transformer 拖拽时的行为。
- **`useTransformable` 的 `extraDeps` 参数**：图片从占位矩形变成真实图片时，渲染的 Konva 节点类型会变（`Rect` → `Image`），但 `isSelected` 值可能没变化，仅靠 `[isSelected]` 作为 effect 依赖不会触发 Transformer 重新绑定到新节点。加一个 `hasRealImage` 作为额外依赖项来强制重新绑定。

## 4. 与外层 react-grid-layout 的配合

```
App.tsx
 └─ <GridLayout>                      来自 react-grid-layout
     └─ <div key="canvas-module-1">   grid 项（react-grid-layout 注入 width/height/position 样式）
         └─ <GridCanvasModule>        网格项外壳（src/components/GridCanvasModule.tsx）
             ├─ .grid-drag-handle     拖拽手柄条：唯一允许发起"移动网格项"的区域
             └─ <CanvasModule>        完整的画布编辑器，占满剩余空间
```

- **尺寸约束读自注册表**：[`src/moduleRegistry.ts`](src/moduleRegistry.ts) 里 `MODULE_REGISTRY['project-card-canvas']` 声明了 `minW/maxW/minH/maxH/defaultSize`（网格列/行单位），`App.tsx` 组装 `layout` 数组时直接读这个常量，不在组件里各自硬编码一遍。这是延续 [CLAUDE.md](CLAUDE.md) 里"每种模块类型在注册表声明自身尺寸约束"的约定；目前只有这一种模块类型，后续新增类型时应该在这个文件里补一条,而不是散落到各处。

- **两层拖拽事件隔离：用 `draggableHandle` 白名单，不是 `draggableCancel` 黑名单**。`<GridLayout draggableHandle=".grid-drag-handle">` 的意思是"只有匹配这个选择器的元素才能发起网格拖拽"，其他地方（画布、工具栏按钮、锁定比例勾选框，以后可能还有更多）天然不会触发外层拖拽，不需要给每个新增的内部交互元素都手动打一个 cancel class。代价是必须保证 `.grid-drag-handle` 之外、之下的区域此后新增交互控件时不要不小心让它有资格触发外层拖拽（比如给它套上同名 class）——不过这本身也是"白名单"模式的核心优点：默认拒绝,只有显式加白名单才会生效,踩坑概率天然更低。

- **画布尺寸不写死，跟随容器自适应**：`CanvasModule` 内部用 `ResizeObserver` 测量自己所在的 `canvasAreaRef` 容器的实际像素尺寸，写进 `stageSize` state，再传给 `<Stage width height>`。组件自身用 `flex h-full w-full` 撑满父容器，不管是独立使用（比如以后写测试页面单独挂载）还是被塞进网格项，都能正确适配所在容器的大小——**前提是外部必须给它一个有确定尺寸的容器**（网格项由 react-grid-layout 自动提供；独立使用时调用者需要自己包一层带明确 `width`/`height` 的容器,不能让它在一个高度为 `auto` 的祖先节点里,否则 `height: 100%` 会解析成 0）。

- **右下角缩放手柄不需要额外处理**：那是 `react-grid-layout`（内部依赖 `react-resizable`）自己渲染的独立 DOM 节点，直接叠在网格项右下角，跟 `draggableHandle` 的白名单机制完全无关，不会和 Konva 画布的事件产生冲突。

## 5. 已知限制

1. **`localStorage` 持久化只是临时验证手段，不是最终方案**。真正的持久化流程仍然是（见 [CLAUDE.md](CLAUDE.md)）：站点所有者进入编辑模式 → 导出 JSON → 手动提交进仓库的 `config/content.json`。当前 `CanvasModule` 完全不知道 `config/` 目录的存在,这条集成还没有做。
2. **`localStorage` 容量上限**。图片以 base64 存进 `content` 字段，几张较大的图会让整份 JSON 逼近甚至超过浏览器 `localStorage` 通常 5–10MB 的容量上限，写入失败时只在控制台警告，不会崩溃，但也不会告诉用户"这张图实际没保存成功"。
3. **完全遮挡的元素点不到**。Konva 的点击命中检测跟随实际绘制像素，如果一个元素被另一个元素严格地全部盖住（不像半遮挡那样露出一部分），是没法点到被压住的那个的——只能先移动上层元素露出一角，或者以后加一个图层列表/右键菜单之类的辅助入口。
4. **没有撤销/重做**。任何一次拖拽、删除、编辑都是立即写入 state，没有历史栈。
5. **没有对齐/吸附辅助线**。拖拽移动和缩放都是完全自由的像素级操作，没有网格吸附、居中对齐提示线等 Canva 里常见的辅助功能。
6. **单选，没有多选/框选**。一次只能选中一个元素，不能框选多个元素批量移动/删除/改层级。
7. **`react-grid-layout` 集成是最小验证，不是完整的多模块编排系统**。目前 `App.tsx` 里手写了唯一一个网格项，没有响应式断点（`ResponsiveGridLayout`）、没有读取 `config/layout.json`、也没有其他模块类型可以对比验证注册表机制在"多种类型共存"时是否好用。
8. **图片没有文件大小/类型校验**，`accept="image/*"` 只是浏览器文件选择框的一个提示性过滤，用户仍然可以选择超大图片，导致 base64 后的 `content` 字段过大（间接放大上面第 2 条的风险）。
9. **没有旋转交互**，Transformer 统一设置了 `rotateEnabled={false}`；虽然数据结构里保留了 `rotation` 字段（也确实会被 `onTransformEnd` 写回，理论上未来打开 `rotateEnabled` 不需要改数据结构),但当前 UI 没有开放这个能力。

## 6. 后续可扩展方向

按优先级粗略排序（不代表承诺的开发计划，只是相对合理的顺序建议）：

1. **接入 `config/content.json` 的读写**：这是把原型转正的关键一步——把 `loadPersistedElements`/`handleSave` 里的 `localStorage` 换成读取/导出 `content.json` 里对应模块的数据，编辑模式下导出的 JSON 直接对应 CLAUDE.md 描述的"站点所有者手动提交"流程。
2. **补一个真正的组件注册表使用场景**：加入第二种模块类型（比如纯展示型的静态卡片），验证 `moduleRegistry.ts` 的约束机制在多类型共存、`react-grid-layout` 读取 `config/layout.json` 生成多个网格项时是否真的够用。
3. **图片大小限制与压缩**：选择图片时校验文件大小/类型，超限提示或自动压缩（比如用 canvas 转一次降低分辨率再转 base64），缓解 localStorage/content.json 体积问题。
4. **撤销/重做**：给 `elements` 状态包一层历史栈（比如 `useReducer` + undo stack），成本不高，但对"自由编辑"类工具的可用性提升很明显。
5. **对齐辅助线/网格吸附**：拖拽/缩放时展示与其他元素边缘/中心对齐的辅助线，或按固定步长吸附，提升摆放精度。
6. **多选与框选**：Konva 官方文档有多选 Transformer 的示例（`trRef.nodes([...])` 支持传入多个节点），实现上不复杂，但需要重新设计选中态的数据结构（`selectedId: string | null` 需要变成 `selectedIds: string[]`）。
7. **响应式网格**：`react-grid-layout` 换成 `ResponsiveGridLayout`，配合 `config/layout.json` 里可能需要的多断点布局定义。
8. **旋转能力**：把 Transformer 的 `rotateEnabled` 打开，验证 `rotation` 字段在导出/持久化链路里的正确性（数据结构层面已经预留，缺的只是 UI 开放和对应测试）。

## 7. 相关文件索引

| 文件 | 作用 |
|---|---|
| [`src/components/CanvasModule.tsx`](src/components/CanvasModule.tsx) | 核心编辑器：元素数据结构、拖拽/缩放/层级/编辑/持久化的全部逻辑 |
| [`src/components/GridCanvasModule.tsx`](src/components/GridCanvasModule.tsx) | 网格项外壳：拖拽手柄条 + 完整 CanvasModule |
| [`src/moduleRegistry.ts`](src/moduleRegistry.ts) | 模块类型的尺寸约束注册表 |
| [`src/App.tsx`](src/App.tsx) | 最小验证用的 `<GridLayout>` 装配 |
