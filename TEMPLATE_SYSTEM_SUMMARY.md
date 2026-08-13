# 模板系统 + 多模块编排 + 对齐辅助线 —— 本轮总结

**完成情况：9 项全部完成**（第 8 项"截图"因环境限制没能拿到真实截图，见下文
"已知限制"）。每完成一项（模板系统、config 种子数据、CanvasModule 改造、
持久化改造、注册表清理、App.tsx 多实例渲染、对齐辅助线）都单独 `tsc -b`
类型检查通过后提交了一次 commit，从 `c52ce4c` 到 `62bcdfc`，共 6 次提交
（第 3、4 步合并成一次提交，理由见下文"跟需求描述不完全一致的地方"）。

## 架构调整背景

上一轮的方向是"自由画布 + 结构化卡片"两种模块类型；这一轮改为只有一种
模块类型——自由画布模块。个人信息、每个项目、教育经历、实习经历都是这一
种模块的实例，区别只是 `contentKind`（内容类型）+ 种子数据不同，从而在
`canvasElements` 为 `null`（该内容第一次出现、从没被编辑保存过）时套用
不同的"官方模板"生成初始画布元素。

## 1. 模板系统怎么设计的

新增两个文件：

- **[`src/types.ts`](src/types.ts)**：共享类型。`CanvasElement`（画布元素，
  和之前 CanvasModule.tsx 里内联定义的结构一样，只是挪到这里让 templates.ts
  也能引用）、`ContentKind = 'profile' | 'project' | 'education' | 'experience'`、
  `ProfileSeed` / `ContentItemSeed`（分别对应 profile.json 和
  content.json 里每一项的种子数据结构，两者都带一个 `canvasElements:
  CanvasElement[] | null` 字段）。
- **[`src/templates.ts`](src/templates.ts)**：每种 `ContentKind` 一份
  "官方模板"函数（`buildProfileTemplate` / `buildProjectTemplate` /
  `buildEducationTemplate` / `buildExperienceTemplate`），输入种子数据，
  输出一份 `CanvasElement[]`——预设该类型模块首次创建时应该有哪些文字框/
  图片框，摆在哪、多大。`buildTemplate(kind, seed)` 按 `kind` 分发到对应
  函数，是外部唯一需要调用的入口。

模板内容的取舍：

| 内容类型 | 需求原文里明确要求的元素 | 实际设计 |
|---|---|---|
| project | 标题（顶部）、图片（右侧）、一句话简介、技术栈、亮点 —— 5 项都写明了 | 照做，5 个元素 |
| profile | 只给了字段列表，没给具体排版 | 自行设计：姓名（大字）+ 英文名（小字）+ 头像图片框（右上）+ 定位一句话 + 位置/邮箱/GitHub/LinkedIn 合并成一个文字块 |
| education | 同上 | 标题 + 周期 + 学位方向说明（role）+ 亮点 + 详细描述，5 个文字框，不含图片 |
| experience | 同上 | 标题 + 周期 + 岗位说明（role）+ 详细描述，4 个文字框，不含图片 |

education/experience 没有配图片框：`content.json` 里这两类的种子数据虽然
也带 `image` 字段（为了和 project 结构统一），但当前没有真实图片素材，
模板就没有为它们预留图片框——以后如果要加，照着 project 模板里 `imageEl`
的写法加一个元素即可，不需要改数据结构。

## 2. content.json 最终结构

```json
{
  "projects": [ { "id", "title", "oneLiner", "role", "techStack": [], "highlight", "period", "description", "links": {}, "image", "canvasElements": null }, ... 4 项 ],
  "education": [ { 同上结构, ... } ... 1 项 ],
  "experience": [ { 同上结构, ... } ... 1 项 ]
}
```

三个数组里的每一项共用同一套字段（`ContentItemSeed`），哪怕某些字段对
某类内容意义不大（比如 education/experience 的 `techStack`/`image` 目前
都是空）。这是照用户给的 content.json 结构原文实现的，好处是模板分发
函数 `buildTemplate` 不需要为每种 kind 单独定义种子数据类型，`education`/
`experience` 复用 `ContentItemSeed` 即可。

`config/profile.json` 是单独一个对象（不是数组），结构对应 `ProfileSeed`。

真实数据只填了用户在这轮需求里明确给出的字段（姓名、项目技术栈/亮点、
教育项目周期/学位信息等），联系方式、图片、详细描述、链接这些用户没给的
一律留空字符串，**没有编造内容**。

`config/layout.json` 是这轮新加的第三份 config 文件，`CLAUDE.md` 里本来
就规划了它的存在，但内容一直没写。这轮把它填成 7 个模块的位置/尺寸清单：

```json
{ "modules": [
  { "moduleId": "profile", "contentKind": "profile", "refId": null, "x", "y", "w", "h" },
  { "moduleId": "project-1", "contentKind": "project", "refId": "project-zhongcaoji", ... },
  ... 共 7 条（1 个人信息 + 4 项目 + 1 教育 + 1 实习）
] }
```

`refId` 是 content.json 对应数组里某一项的 `id`；profile 只有一份，
`refId` 恒为 `null`。`App.tsx` 靠 `contentKind + refId` 从 profile.json /
content.json 里查出这个模块该用哪份种子数据。

## 3. 种子数据和 canvasElements 的关系

`CanvasModule` 决定初始画布内容时，优先级从高到低：

1. **当前浏览器 localStorage 里这个模块的本地编辑记录**（访客在自己浏览器
   里拖拽调整过，只影响这个访客自己看到的效果，不影响仓库内容——这是
   CLAUDE.md 原本就设定好的行为）
2. **`seed.canvasElements`**（config/*.json 里已经保存过的编辑结果，如果
   不是 `null`）
3. **按 `contentKind` 生成的官方模板**（这个内容第一次出现，`canvasElements`
   还是 `null`，从没被编辑保存过）

也就是说 `canvasElements: null` 是"未初始化"的信号，而不是"空画布"——
它触发模板生成，而不是渲染一个没有任何元素的空白画布。种子数据（`seed`）
除了给模板提供文字内容，本身也会继续存在于 `content.json` 里，即使
`canvasElements` 已经不是 `null`；这是为将来预留的：种子字段（`title`/
`techStack` 等结构化数据）和 `canvasElements`（自由画布的可视化呈现）
是两份并行的数据，前者可以用于将来做 SEO / RSS / 站内搜索之类不依赖
Canvas 渲染的场景，后者才是页面实际展示的内容。这一层关系目前只是预留，
本轮没有需要用到结构化字段的场景。

## 4. 对齐辅助线怎么实现的

新增 [`src/alignmentGuides.ts`](src/alignmentGuides.ts)，纯几何计算，不
依赖 Konva/React：

- `computeSnap(activeId, box, elements, stage)`：把当前元素包围盒的
  左/中/右（X 轴）、上/中/下（Y 轴）三个候选点，分别和"画布左/中/右边"
  + "其他每个元素的左/中/右边"比较，X、Y 轴各自独立找一个距离最近且在
  6px 阈值内的目标，返回吸附后的 `x`/`y` 和命中的参考线位置
  （`verticalGuides`/`horizontalGuides`）。
- `computeEdgeSpacing(box, stage)`：算当前元素到画布四边的距离，不管
  有没有对齐，拖拽/缩放期间都会展示。

接入 `CanvasModule` 的方式，**移动和缩放区别对待**：

- **拖拽移动**（`onDragMove`）：调用 `computeSnap`，直接把 Konva 节点的
  `x()`/`y()` 设成吸附后的值——是真吸附，鼠标松开前元素就已经贴上参考线了，
  不只是画一条线摆样子。
- **缩放**（Transformer 的 `boundBoxFunc`）：只计算并显示参考线，**不**
  强制修改 `newBox`。原因：缩放有 8 个方向的把手，比如拖右下角把手时应该
  固定左上角、只让右下角贴齐；拖左边把手时应该固定右边、只让左边贴齐——
  要做对需要在 `boundBoxFunc` 里识别"这次具体是哪个把手在动"，正确处理
  "该改宽高、不该动的那条边坐标保持不变"，实现复杂度明显高于移动（移动
  只有整体平移一种情况，一个统一的 x/y 偏移量就能处理所有场景）。这是
  按"时间不够优先保证这一项完成，可以适当简化其他项目"的指示做的简化，
  记录在 `alignmentGuides.ts` 顶部注释里。

可视化交给新增的 `GuideOverlay` 组件（在 `CanvasModule.tsx` 里），渲染在
一个独立的、`listening={false}` 的 Konva `Layer`（保证不会挡住底下元素
的点击/拖拽），叠在所有元素之上：

- 红色虚线：命中画布中线/边缘，或者跟其他元素边缘/中心对齐时出现的
  参考线
- 橙色虚线 + 数字：当前元素到画布四边的间距，拖拽/缩放期间**始终**展示，
  跟有没有对齐无关（这是需求里明确要的"同时显示元素距离画布四边的间距
  提示线"）

## 5. 页面现在长什么样

7 个模块用 `react-grid-layout` 排成 2 列（部分模块占满整行）：

```
┌─────────────┬─────────────┐
│  个人信息    │ 项目：种草机  │
├─────────────┼─────────────┤
│ 项目：ROS2   │ 项目：STM32  │
│ 仓储机器人   │ 户外安全系统  │
├─────────────┼─────────────┤
│ 项目：C#测试 │ 教育经历：    │
│ 数据分析系统 │ 北理×兰卡    │
├─────────────┴─────────────┤
│      实习经历：景嘉微电子     │
└────────────────────────────┘
```

每个模块内部都是同一套 CanvasModule UI：顶部拖拽手柄条（显示模块标签，
比如"项目：种草机"）、工具栏（+ 添加文字 / + 添加图片）、Konva 画布区
（按对应模板摆好的文字框/图片框，占位图是浅蓝色矩形）、底部"保存"按钮。

通过浏览器验证过：新开一个干净的浏览器标签页访问 `http://localhost:5173`，
`get_page_text` 能读到全部 7 个模块的拖拽手柄文案（个人信息 / 4 个项目
标题 / 教育经历 / 实习经历），控制台没有报错。还额外验证了对齐吸附的
实际效果：往 profile 模块画布派发一次完整的合成拖拽（`pointerdown` 在
"赵柏闻"文字框原始位置 → 拖到画布水平中线附近 → `pointerup`），点击
"保存"后控制台打印的 JSON 里，该元素的 `x` 精确等于
`240（画布中线）- 220/2（元素宽度一半）= 130`，跟 `computeSnap` 的计算
结果吻合，证明"拖拽中吸附并写回 x/y"这条链路是通的。

## 6. 已知限制

1. **没有拿到"页面整体效果"的真实截图**（第 8 项要求的交付物）。环境里
   Browser 预览面板当前没有展示在界面上，`computer.screenshot` 报错
   "the Browser pane is not displayed, so the page is not compositing
   frames"——这跟 [OVERNIGHT_SUMMARY.md](OVERNIGHT_SUMMARY.md) 上一轮
   记录的限制是同一个问题，这次同样没能绕过去。用户下次打开预览面板后，
   随时可以自己截一张，或者告诉我"面板已经打开了"，我可以再试一次。
2. **对齐吸附的"缩放不强制吸附，只显示参考线"**是本轮主动做的简化（见
   上文第 4 节），如果后续需要缩放也能真吸附，需要在 `boundBoxFunc` 里
   根据 `newBox` 相对 `oldBox` 具体是哪条边在变来决定该调整哪个坐标，
   工作量比这轮已完成的部分更大。
3. **多选/框选批量对齐辅助线没有做**——`computeSnap` 目前只处理"单个
   正在被操作的元素 vs 其余元素"，这本来就不在这轮范围内（CANVAS_
   ARCHITECTURE.md 第 5 节已经记录"单选，没有多选"这条限制，本轮沿用）。
4. **正式的"编辑 -> 导出 -> 手动提交仓库"持久化流程本轮仍然没有实现**，
   这是本轮第 4 步里明确说明"下一轮再做"的部分。当前"保存"按钮做的事：
   - 把当前画布状态打进浏览器控制台（`console.log`），方便肉眼核对
   - 顺手写一份到 `localStorage`（key 是 `canvas-module:{moduleId}`，
     按模块 id 区分，不会互相覆盖），只影响当前访客自己的浏览器
   
   CanvasModule 完全不知道 `config/content.json` 这个文件在磁盘上的
   路径，也没有任何写文件的能力（纯前端静态站点，没有后端）。真正的
   持久化应该是：编辑模式下点"保存"→ 前端把当前 `elements` 导出成
   JSON（这部分代码已经有，就是现在打进控制台那份）→ 站点所有者手动
   把这份 JSON 粘贴进 `config/content.json`（或 `profile.json`）对应
   条目的 `canvasElements` 字段 → 提交到仓库，让改动对所有访客生效。
5. **仍然是固定宽度的网格**，没有 `ResponsiveGridLayout` /断点适配——
   这个限制延续自上一轮的 CANVAS_ARCHITECTURE.md，本轮没有处理。

## 7. 跟需求描述不完全一致的地方（已按"最简单可靠"原则自行决定，未停下等确认）

- **第 3、4 步合并成了一次 commit**：需求把"改造 CanvasModule 用模板生成
  初始元素"（第 3 步）和"持久化改造"（第 4 步）分开描述，但两者都需要
  `CanvasModule` 拿到一个 `moduleId` prop 才能工作（模板生成不需要，但
  持久化按模块区分必须要），拆成两次严格对应步骤编号的半成品改动意义
  不大，就合并处理了，commit message 里写清楚了原因。
- **持久化最终选择了"继续用 localStorage，但按模块 id 区分 key"**，没有
  搭一个 dev-only 的本地文件写入 API。需求原文给了两个选项（"写一个
  临时的 dev-only API"或者"继续用 localStorage"），选择更简单可靠的
  后者：本项目定位是纯静态站点、无后端（CLAUDE.md 里明确写了），临时
  加一个本地写文件的开发态 API 意味着要在 Vite 里插一个自定义中间件，
  引入的复杂度和"下一轮就要被正式方案替换掉"的临时代码不成正比。
- **对齐辅助线：缩放只显示参考线、不强制吸附几何形状**，上面第 4/6 节
  已经详细说明原因，这是"优先保证这一项完成、时间不够简化其他项目"这条
  指示下的产物。

## 8. 下一步该做什么

按优先级粗略排序：

1. **正式的"编辑 -> 导出 -> 手动提交仓库"持久化流程**（本轮明确留到下一轮，
   见上文第 6 节第 4 条）——这是把当前原型转正、真正对接 CLAUDE.md
   架构的关键一步。大致设计：编辑模式（URL 参数触发）下，"保存"按钮
   把所有模块当前的 `elements` 汇总成一份完整的 `content.json`/
   `profile.json`（结构和 `config/` 下现有文件一致，只是 `canvasElements`
   从 `null` 换成真实数组），提供一个"下载 JSON"或"复制到剪贴板"的
   入口，站点所有者手动替换 `config/` 下的文件、提交仓库。
2. **拿到真实截图确认页面效果**——这轮唯一没完成的验收项，需要用户端把
   Browser 预览面板打开后重试。
3. **缩放的真吸附**：把 `boundBoxFunc` 按具体拖动的把手方向做正确处理，
   让缩放和移动一样支持真吸附，不只是显示参考线。
4. **图片大小限制/压缩**、**撤销重做**、**多选框选**、**响应式网格**——
   这些延续自 CANVAS_ARCHITECTURE.md 第 6 节的既有 backlog，本轮没有
   新增改动，优先级判断不变。
