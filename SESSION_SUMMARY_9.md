# 第十五次会话小结：个人信息模块新增学位信息展示

## 做了什么

"个人信息"模块的画布里新增两块内容：学位等级标签（带说明图标 + tooltip）
和三年加权平均分的横向柱状进度图（滚动进入可视区域时补间动画增长一次）。

新增/改动文件：

| 文件 | 作用 |
| --- | --- |
| `src/components/DegreeSection.tsx` | 新组件：Konva 画的标签行 + 图表 + DOM tooltip |
| `src/textMeasure.ts` | Canvas 2D `measureText` 工具，给标签行横排布局用 |
| `src/types.ts` | 新增 `DegreeInfo`/`DegreeScorePoint` 类型，`ProfileSeed` 加 `degree?` 字段 |
| `src/configSchema.ts` | `normalizeDegree`/`normalizeScoreHistory`，接进 `normalizeProfile` |
| `src/canvasTheme.ts` | `CanvasColors` 加 `textSecondary`/`chartAccent` 两个语义化令牌 |
| `src/components/CanvasModule.tsx` | 条件渲染 `DegreeSection`（仅 profile 模块 + 有 degree 数据） |
| `config/profile.json` | 新增 `degree` 数据块 |
| `config/layout.json` | profile/project-1 的 `h` 从 9 调到 13，后续模块 `y` 整体下移 4 行 |
| `src/moduleRegistry.ts` | `maxH` 从 10 调到 14 |

## 关键决策

### 1. 图表：Konva 原生绘制，没有引入图表库

按用户要求复用现有 Konva 技术栈，`<Rect>` 画柱子、`<Line>` 画虚线分数线、
`<Text>` 画所有文字标签，animation 是自己写的 `requestAnimationFrame` +
三次方 ease-out 缓动函数（`1 - (1-t)^3`），不是任何动画库。**没有引入
任何新依赖**——没加 Chart.js/Recharts，也没加图标库（信息图标直接用
Unicode 字符 `ⓘ`，按用户建议的降级方案）。

### 2. 学位区块是独立的第二个 Konva Stage，不是塞进 `elements[]`

这是本轮最大的架构判断，理由写在 `DegreeSection.tsx` 顶部注释里，两条：

- **不是自由编辑内容**。`elements[]` 那套拖拽/缩放/撤销历史栈是给用户自由
  创作用的；这批数据来自 `profile.json` 的 `degree` 字段，版式固定、
  内容随数据变化，用户想改内容应该是改 JSON，不是在画布里拖字框——混进
  同一个数组会把"自由内容"和"数据驱动的固定展示区块"这条边界搅混。
- **不占用主画布的设计高度**。`CANVAS_DESIGN_WIDTH/HEIGHT`
  （`src/templates.ts`）是 profile/project/education/experience 四种
  内容类型共用的一个常量，project 详情页三个项目模块的模板都是按这个
  高度设计的，改它会牵连所有模块。给学位区块单独一份宽高常量
  （`DEGREE_SECTION_WIDTH/HEIGHT`，440×190），只需要单独调整
  `config/layout.json` 里 profile 模块自己的 `h`，不影响任何其它模块。

两个 Stage 共用同一个 `scale`（`CanvasModule.tsx` 里 `ResizeObserver` 算出来
的那一个），缩放步调完全一致。

### 3. 画布高度增长是真实需要，不是随手加的

学位标签行 + 图表（数值标签/柱子/年份标签/分数线）+ 说明文字，实测排下来
需要约 190px 设计高度，现有 profile 模板已经把 260px 的设计画布用到了
`MAX_BOTTOM`（没有可以白嫖的空白区域）。没有办法在不牺牲现有内容可读性
的前提下把这块塞进原有空间，所以选择了"新增一块，向下延伸"而不是"压缩
现有内容腾地方"。

配套改动：`config/layout.json` 里 profile 模块的 `h` 从 9 调到 13
（网格像素高度从 440px 涨到 640px，富余量覆盖了 190 设计高度 + 主画布
260 + 间距/边框等开销）；**同一行的 project-1 模块也同步调到 h:13**，
不然两个模块并排但一高一矮，右边会空出一块难看的留白（`compactType={null}`
不会自动压缩填补这块空隙）；后续所有模块的 `y` 整体下移 4 行，避免跟变
高的 profile 行重叠。`MODULE_REGISTRY` 的 `maxH` 从 10 调到 14，不然这个
新高度会被拖拽缩放的上限约束卡住。这条链路（模板超出设计画布 -> 同步放宽
layout.json 的 h/w）正是 CLAUDE.md 里"新增一个项目详情页"那节早就写明的
调整方式，这次是第一次真正用上。

### 4. tooltip：图标画在 Konva 里，交互命中区和气泡都是 DOM

主 Stage 访客模式下整体 `listening={false}`（避免触屏滚动被 canvas
吃掉），这个新 Stage 同理——意味着图标本身**画成 Konva 文字是纯装饰**，
真正的悬停/点击交互靠叠在它正上方的一个透明 `<button>`，定位坐标沿用
跟 Stage 相同的设计坐标系（外层容器已经整体 `transform: scale()`，
1:1 对齐，跟 `TextEditOverlay.tsx` 是同一套办法）。

按钮 `onMouseEnter`/`onMouseLeave` 处理桌面悬停，`onClick` 处理移动端
点击切换——不需要额外判断"是不是触屏设备"：真实触屏浏览器上点击一个
交互元素本来就不会触发 `mouseenter`/`mouseleave`（这次会话的浏览器
工具环境也证实了这一点，见下面"验证结果"），两条路径天然不冲突。

tooltip 气泡本身 `createPortal` 到 `document.body`，不是就地渲染——
`.module-card` 在透明度功能打开时会挂 `backdrop-filter`，会让子孙元素的
`position: fixed` 改为相对它定位、还会被它的 `overflow: hidden` 裁掉，
这是 `ModalShell.tsx` 顶部注释里记录过的同一类问题，portal 到 body 是
这个代码库里的统一解法（气泡本身不需要遮罩层，比 `ModalShell` 轻）。

### 5. 柱高分母固定用 100，不用数据最大值归一化

三个百分比数字（54.0/71.3/77.2）本身就有意义——这张图要传达的是"离满分/
离一等学位线还有多远"，按数据里的最大值（77.2）归一化会让最高的那根柱子
显得"跟满分一样高"，制造虚假的进度感。柱高固定按 `percentage/100 *
BAR_MAX_HEIGHT` 计算，分数线同理按 `honoursThreshold/100` 换算成 y 坐标，
不依赖数据范围。

### 6. 颜色令牌新增两个语义化字段，而不是复用现有的 `toolAccent`

`canvasTheme.ts` 原有的"工具色 vs 内容色"区分是专门针对"编辑器 UI 颜色"
和"用户可自定义的文字颜色"这两类。这次新增的柱子颜色属于第三类——
"结构化数据可视化内容，访客也会看到，但不是用户能自定义颜色的自由内容"，
概念上跟这两类都不完全一样。虽然当前取值跟 `toolAccent`（读的都是
`--accent`）完全相同，还是拆出了 `chartAccent` 单独命名，`textSecondary`
（读 `--text-secondary`，给图注/年份标签用）同理——这样以后如果这两类
颜色需要分道扬镳，不会牵连"编辑器选中框用什么颜色"这条完全不相关的逻辑。

## 验证结果

- `npm run build`、`npm run lint` 均通过。主 bundle 从上一轮的 602.43KB
  涨到 608.23KB（新增约 6KB，符合预期——新增一个组件 + 一份 200 行左右
  的数据/布局逻辑）。
- **desktop 悬停**：用 `dispatchEvent(new MouseEvent('mouseover', {
  relatedTarget: outsideNode }))` 模拟真实悬停进入/离开（直接
  `dispatchEvent('mouseenter')` 不会触发 React 的合成 `onMouseEnter`——
  React 底层监听的是 `mouseover`/`mouseout` 自己派生 enter/leave 语义，
  这是这次会话确认到的一个方法论细节），确认了悬停显示、移出隐藏。
- **移动端点击**：`.click()` 确认了点击展开、再次点击收起；额外确认了
  点击气泡和图标以外的地方会关闭（`mousedown` 监听）。
- **375px 移动端**：图标命中区/气泡随整体 `scale`（0.752）等比缩小，
  `document.documentElement.scrollWidth === window.innerWidth`，没有出现
  横向滚动条；气泡定位夹在 `[8, 视口宽度-8]` 区间内，没有溢出视口。
- **深浅主题对比度**：读取气泡实际渲染的 `background-color`/`color`/
  `border-color`，深色主题下背景 `rgb(35,40,48)` 配文字
  `rgb(232,234,237)`（对应 `--bg-elevated`/`--text-primary` 深色值），
  浅色主题下背景 `rgb(243,244,246)` 配文字 `rgb(31,41,55)`——都是深浅
  分明的强对比组合。柱子颜色 `--accent` 两套主题分别是 `#1d4ed8`（蓝）
  和 `#60a5fa`（浅蓝），都不是红色系。
- **图表几何**：详见下一节的说明，用 canvas 像素采样直接验证了柱高、
  分数线位置、颜色都跟数据吻合。
- **网格布局零重叠**：读取 react-grid-layout 写在网格项 `style` 属性上
  的原始 `transform: translate()` 值（不是 `getBoundingClientRect()`，
  原因见下一节），确认 7 个模块的位置从上到下依次衔接、宽高完全匹配
  `h`/`w` 换算出的像素值，没有任何重叠或缝隙异常。
- **编辑模式**：`?edit=1` 下确认"保存"按钮、学位图标按钮、3 个 canvas
  （主 Stage 两层 + 学位区块一层）都正常存在，控制台无报错。

### 一个绕过环境限制才验证到的点：动画的两条腿分开验证的

这次会话的浏览器工具环境跟前几轮一样，`document.hidden` 全程为 `true`
（`tabs_select` 前台切换、新建标签页都没能改变这一点），这意味着
**`requestAnimationFrame` 被浏览器完全冻结，不只是降频**——等待 5 秒+
反复采样同一个像素点，颜色纹丝不动地停在完全透明。这跟这次会话之前就
在 `CanvasModule.tsx` 的既有注释里读到的"页面 `document.hidden` 时
`ResizeObserver` 首帧 30 秒不投递"是同一类环境限制，不是这次新代码的
问题。

拆成两部分验证：

1. **触发机制**（`IntersectionObserver` 判断进入视口 + 一次性播放）：
   靠代码走查确认——`triggered` 状态只有 `false -> true` 一条路径，
   `IntersectionObserver` 命中后立刻 `disconnect()`，动画 effect 用
   `if (!triggered) return` 门控，这套模式在这个代码库里已经被
   `ProjectImage.tsx` 的懒加载占位验证过是可靠的，这次只是同样的模式
   换了个触发对象。**没有能在这次会话里实测到"滚动进入视口才播放、
   播放一次不重复"这条路径本身**，因为连第一次触发都被 `document.hidden`
   卡住了。
2. **渲染几何**（柱高/分数线位置/颜色是否跟数据吻合）：为了绕开
   `requestAnimationFrame` 被冻结这件事，临时把 `progress` 的初始状态
   从 `useState(0)` 改成 `useState(1)`（跳过动画过程，直接看终态），
   验证完立刻改回去，diff 没有留在最终代码里。这样测出来的结果：
   - `2025/26`（77.2%）柱子在设计坐标 y=90/100 处采样到实心 `--accent`
     色（`rgb(96,165,250)`，当时是深色主题），`2023/24`（54.0%）柱子
     在自己的高度范围内（y=105）是实心色、在超出高度的位置（y=65）是
     全透明——两根柱子的高度差异跟百分比数字的大小关系完全对应。
   - 一等学位分数线（70%）在真正的柱间空隙（x=150，不被任何柱子覆盖）
     采样到 `rgb(168,176,189)`，正是 `--text-secondary` 深色值，位置
     在 y≈70，跟公式算出来的 `112 - 0.70*62 = 68.6` 只差一点点（虚线
     样式加反锯齿导致的正常误差范围）。
   - `2024/25`（71.3%，刚好越过 70% 分数线）在分数线正下方的位置
     （x=220~276, y=69）采样到的是柱子的抗锯齿边缘色而不是虚线本身的
     颜色，说明柱子确实画在分数线之上并且刚好压过了它——跟"71.3% > 70%"
     这个数据关系是一致的。

   这三组像素采样交叉验证下来，柱高计算、分数线换算、颜色令牌解析这几个
   最容易出错的地方都是对的。**没能验证到的是"从 0 补间到目标值、
   ease-out 缓动、800ms 时长"这几个纯时间维度上的细节**，因为这次会话
   里 rAF 完全没有真的跑起来过。

### 方法论笔记：这次会话学到的两件事

1. `getBoundingClientRect()` 在 `document.hidden` 的页面里读到的坐标
   不可信（这次读出来 7 个模块全部重叠在同一个点），改用直接读
   react-grid-layout 写在 `style` 属性上的 `transform: translate()`
   原始值才拿到了准确数据。以后同类环境下的布局验证应该优先读
   inline style/attribute，而不是依赖 `getBoundingClientRect()`。
2. `dispatchEvent(new MouseEvent('mouseenter'))` 触发不了 React 的
   `onMouseEnter`——React 的合成事件系统在底层监听 `mouseover`/
   `mouseout`，自己判断 `relatedTarget` 是否在目标元素外部来派生
   enter/leave 语义。测悬停交互要 dispatch 带 `relatedTarget` 的
   `mouseover`/`mouseout`，不是 `mouseenter`/`mouseleave`。

## 一个不在本轮任务范围内、但发现的问题

抓页面文字验证时看到"教育经历"模块（`config/content.json` 里
`education-bit-uclan` 那一条）已经有一句"一等学位前 3%"——这是**本轮
开始前就已经存在**的内容，不是这次改动引入的。但用户这次任务的约束
第四条明确写了"不要添加'一等学位前3%'或类似排名表述，没有官方数据支撑"，
这句话现在虽然不在我新加的学位展示区块里，但确实还留在教育经历模块里，
跟这条约束的精神直接相关，所以如实报告，是否要一并处理由你决定。
