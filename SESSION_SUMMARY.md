# 第二十九次会话总结 —— 五个新功能点（进行中，逐项 commit）

## 一、毛玻璃透明度/模糊滑杆无实际效果（已修复）

**用户报告的现象**："更换背景→模块毛玻璃"面板里，选中模块后拖动"所选
模块不透明度/模糊"两根滑杆，面板数值确实在变，画布上模块的视觉效果
没有跟着变。用户给的排查方向是怀疑"只写入了选中集合里的第一个/最后
一个模块"。

**排查过程**：先用真实拖拽 + `localStorage` 草稿读值 + `computed style`
逐项核对，确认 3 个模块同时选中时，两根滑杆的每一次变化确实**实时、
同步**写入了全部 3 个模块的 `surfaceOpacity`/`surfaceBlur`，DOM 上
`--module-instance-opacity`/`--module-instance-blur` 内联变量也都正确
更新——用户的原始假设（广播不到全部选中项）**不成立**，写入链路本身
没有问题。

**真实根因**：这两根滑杆的 `onChange`（`handleGlassEditorAppearanceChange`，
`App.tsx`）只写 `surfaceOpacity`/`surfaceBlur`，从来不碰 `surfaceMode`。
而 `index.css` 里只有 `.content-module.surface-glass` 会读这两个变量
算 `background-color`/`backdrop-filter`；`.surface-transparent` 的规则
是单纯的 `background: transparent`，完全不引用它们。选中的模块如果还
没点过"应用毛玻璃"（默认就是 `transparent`），滑杆拖动把新值老老实实
写进了 state 和 DOM，但 CSS 侧没人读这两个变量，画面自然纹丝不动——
复现步骤是"选择模块 → 直接拖滑杆（没有先点'应用毛玻璃'）"，用这个顺序
在浏览器里稳定复现，然后确认 3 个模块的 `surfaceMode` 字段全部是
`undefined`（默认 transparent）。

**修法**：`handleGlassEditorAppearanceChange` 调整时顺带把目标模块/
标题栏的 `surfaceMode` 一并设成 `'glass'`，不再要求用户先点一次
"应用毛玻璃"才能看到滑杆生效——拖动本身就该有即时反馈。单模块浮动
编辑器（双击模块打开的那个"组件背景"面板）不受影响，它的滑杆本来就
只在 `surfaceMode === 'glass'` 时才渲染，不会遇到这个问题。

**验证**：清空草稿 → 选中 3 个模块 → 不点"应用毛玻璃"、直接拖动
不透明度滑杆到 80% → 读取 `localStorage` 草稿 + 3 个模块的
`computed style`，确认全部同步显示 `surfaceMode: "glass"`、
`background-color` alpha 0.8、`backdrop-filter: blur(8px)`。
`npm run build`/`npm run lint` 通过。

### 复查追记：用户实测"模糊"滑杆仍无效果，按 4 个方向重新排查

用户反馈上面这次验证只拖了不透明度滑杆——读到的 `blur(8px)` 其实是
CSS 兜底默认值，不是"拖动后变化了"的证据，模糊这条链路实际没被真正
验证过；用户自己动手测，模糊滑杆确实没有效果。按用户给的 4 个方向
逐条重新排查：

1. **`onChange` 写 `--module-instance-blur` 是否带 `px` 单位**——查
   `GridCanvasModule.tsx`/`SectionHeader.tsx`，`` `${surfaceBlur}px` ``
   模板字符串正确带单位，不是这里。
2. **`index.css` 里 `backdrop-filter` 是否真的引用了变量而不是硬编码
   `8px`**——`.content-module.surface-glass` 那条规则确实是
   `blur(var(--module-instance-blur, var(--module-blur, 8px)))`，不是
   硬编码，不是这里。
3. **`:root[data-module-translucent]` 全局开关和两处 `@supports` 降级
   分支会不会把新的 per-module glass 模式关掉**——通读这几条规则，全部
   只影响已经确认没人再引用的旧 `.module-card`/`.module-card-header`
   class（唯一沾边的例外只加 `text-shadow`，不碰 `backdrop-filter`），
   不是这里。
4. **模块到页面背景之间有没有不透明祖先或建立新合成层的
   `filter`/`transform`/`will-change`**——读 `App.tsx` 网格渲染部分，
   `react-grid-layout` 的 `transform` 落在 `<ResponsiveGridLayout>` 直接
   子节点（`<div key={mod.moduleId}>`）上，`GridCanvasModule` 自己的根
   `div`（真正带 `backdrop-filter` 的那个）是它的子节点，不是同一个
   元素，两者中间也没有额外的不透明包裹层；背景本身直接画在最外层那个
   `<div style={backgroundStyle(...)}>` 上，中间没有其它会建立新
   backdrop root 的祖先，不是这里。

四个方向逐一排除后，改用真实浏览器动手验证而不是继续读代码：把
`config/profile.json` 的 `background` 临时改成一张浅色高细节实景照片
（`type: "image"`，测试完已还原成 `theme`），选中一个项目卡片、点"应用
毛玻璃"，直接拖动面板上的原生 `<input type="range">`（用
`HTMLInputElement.prototype` 的原生 setter 写 value 再派发 `input`
事件，模拟真实拖拽）：

- **模糊 5px → 14px**，两次读 `getComputedStyle(module).backdropFilter`
  分别是 `"blur(5px)"` 和 `"blur(14px)"`，确认不是同一个兜底值，链路
  本身是通的。
- **模糊 0 → 20**，同一视口（1280×900，`document.body.style.zoom` 固定
  为 2.5 放大截图、前后一致）下分别截图对比：0px 时卡片内能清楚看到
  照片里一艘船的航迹和海岸线细节；20px 时同一块区域变成一片没有任何
  可辨细节的平滑渐变色——**视觉效果确认存在，不是"数值变了画面没变"**。

**结论：`.content-module.surface-glass` 这条路径本身没有 bug**，从
JS 状态写入、内联 CSS 变量、`backdrop-filter` 声明到实际渲染像素，四层
全部验证一致。真正会让用户"感觉滑杆没用"的是另一种场景，跟上面 4 个
方向都无关：面板里这两根滑杆在**未选择任何模块**（`已选择 0 个模块`）
时写的是全站默认值 `moduleAppearance`，这个默认值**只会实时影响已经
处于 `glass` 模式的模块**，对仍是默认 `transparent` 模式的模块完全不
生效——这是有意为之的设计（提示文案写的是"作为所有未单独设置的毛
玻璃模块默认值"），不是本次要修的写入链路 bug，但仓库默认配置里没有
任何模块预置成 `glass`，所以"打开面板、不选模块直接拖两根滑杆"这条最
容易想到的操作路径下，用户会看到两根滑杆**都**没有任何视觉反馈，跟
"模糊滑杆无效"的报告现象吻合。

**这次的改动**：不是重新改写入链路（上面已证明它没坏），而是把
`BackgroundPicker.tsx` 里"未选择模块"状态下的说明文字改清楚——原文案
"未选择模块时，这两个值是以后应用毛玻璃时使用的默认值"容易被理解成
"纯粹是给以后存的值、现在肯定看不到效果"，改成明确说清楚两件事：这个
默认值**会**实时影响已经是玻璃模式的模块；对仍是透明模式的模块**不会**
有任何变化，要立刻看到反馈得先选中目标模块再调。

**验证**：浏览器里打开面板、确认新文案正确渲染
（`已选择 0 个模块` 状态下显示新说明文字）。`npm run build`/
`npm run lint` 均通过，`git diff` 确认改动只有 `BackgroundPicker.tsx`
一行说明文字，`config/profile.json` 测试用的背景改动已还原，没有
残留。**未认定为最终版本**，等用户肉眼确认。

## 二、调色能力扩容，整合进"更换背景"面板（已完成）

**新数据字段**：`LayoutModuleConfig`/`SectionHeaderLayout` 都新增
`surfaceTint?: string`（十六进制颜色，只在 `surfaceMode === 'glass'`
时有意义），走 `configSchema.ts` 同一套"存在即用户显式指定过"的
校验/normalize 逻辑。

**玻璃背景变色**：`index.css` 的 `.content-module.surface-glass` 规则
从固定读 `var(--bg-surface)` 改成 `var(--module-instance-tint,
var(--bg-surface))`——有色相覆盖就用它做 `color-mix` 的底色，没有就
回落到原来的中性玻璃，只改了一行，没有新增 CSS 规则。UI 侧按
`firstGlassTarget?.surfaceMode === 'glass'` 禁用/启用这个颜色选择器，
未启用时显示"先开启毛玻璃"提示，符合要求；**这个控件本身不会像
不透明度/模糊滑杆那样自动把目标转成 glass**——一是复用同一套 UI 状态
判断更简单，二是"改一个不透明背景的色相"本身就看不出效果，直接改
文字颜色控制会更符合直觉，索性要求前置条件，不做静默转换。

**批量统一调色**：跟"选择模块"是同一批目标（`glassTargetIds`）、同一次
点击立即生效，没有新建选择流程：
- 玻璃底色的批量设置就是上面那个"玻璃背景色"控件本身（它已经批量写入
  所有选中目标，不需要重复一个入口）。
- 新增"批量文字色"：把所选模块 `canvasElements` 里所有**文字类型**
  元素的 `color` 字段统一改写，标题栏则直接写 `textColor`。限制：只对
  已经保存过内容（`canvasElements` 不是 `null`）的模块生效——还在用
  模板默认内容、从没打开保存过的模块没有素材数组可以批量改，这类模块
  数量本来就少，需要的话单独打开调一次即可，没有为这个边界情况新增
  "materialize 模板默认值"的机制（评估过，成本明显不值）。两个批量色
  控件都带"↺ 恢复默认/跟随主题"的重置按钮，语义跟单个文字元素的
  重置按钮一致。

**验证**：选中 2 个模块 → 应用毛玻璃 → 设置玻璃色为玫红 `#e11d48`，
读取 `computed style` 确认两个模块的 `background-color` 同步变成
玫红调；设置批量文字色为琥珀黄 `#fbbf24`，读取草稿确认两个模块全部
文字元素的 `color` 同步更新，截图确认视觉效果（玫红玻璃卡片配黄字，
一眼可辨）；点击两个"↺"重置按钮，确认分别正确清空 `surfaceTint` 和
全部文字 `color`。`npm run build`/`npm run lint` 均通过。

## 三、按钮统一配色（已完成，方案见下）

**两个方案的取舍**：

- **方案 A：全站一套按钮配色 token，一次改全部生效**。成本低——
  "查看项目详情→"这类按钮全部由 `CanvasModule.tsx` 在创建时统一写一个
  语义关键字（此前是 `chip-soft`），只要新增一个专属令牌、把这一处
  关键字换掉，全站同类按钮自动一起变。使用体验上牺牲了"每个按钮单独
  配色"的自由度，但换来"整站视觉语言统一"。
- **方案 B：按钮可以像模块一样被选中，支持批量/单个调色**。成本明显
  更高——这些按钮的底色（`backgroundColor`）目前只在创建那一刻写一次
  语义关键字，从来没有暴露过"单独改某一个按钮底色"的编辑入口（已有的
  文字颜色选择器只管 `color`，不管 `backgroundColor`）；要做到"选中"，
  还需要一套跟"选择模块应用毛玻璃"平行、但作用在"画布内某个具体元素"
  这个更细粒度上的目标选择机制，且要能跨模块多选——现有选择模型是
  "模块级"的，没有跨模块的元素级选择能力，这条路等于新建一整套选择
  系统。

**选择方案 A**，两个理由：一是这次需求本身叫"按钮**统一**配色"，方案 B
允许每个按钮各配一色，跟"统一"这个出发点是矛盾的；二是成本差距悬殊，
方案 A 只改一行 CSS 语义映射 + 一个全局颜色输入框，方案 B 要新建一整套
跨模块元素级选择系统，对一个"改个按钮颜色"的需求来说明显过度设计。

**实现**：新增 `profileData.ctaColor?: string`（走 configSchema 校验）。
CSS 新增令牌 `--cta-bg: var(--accent-soft-bg)`（只在 `:root` 定义一次，
靠 `var()` 的动态解析自动跟随当前主题/风格的 `--accent-soft-bg`，不需要
在每个主题/风格块里重复）；用户设置自定义色时 App.tsx 用
`document.documentElement.style.setProperty('--cta-bg', color)` 写一条
内联样式覆盖，天然高优先级、无级联冲突。`canvasTheme.ts` 新增
`chipCta` 颜色 + `resolveChipFill` 的 `'chip-cta'` 分支，`CanvasModule.tsx`
里详情入口元素的 `backgroundColor` 从 `'chip-soft'` 换成 `'chip-cta'`——
两者默认视觉完全一样，只是拆开了语义，用户改按钮色不会连带影响其它
用 `chip-soft` 的装饰性标签（项目卡片的技术栈标签）。`useCanvasColors`
的 `MutationObserver` 补充监听 `style` 属性变化，否则切按钮色不会触发
画布重新解析颜色。UI 入口放进"更换背景"面板（属于全局外观设置，
不属于任何一个 tab），带"↺ 跟随主题"重置按钮。

**验证**：设置详情按钮颜色为荧光绿 `#00e6a0`，截图确认"查看成绩详情→"
和"查看项目详情→"（不同模块）同步变色；`computed style` 确认
`--cta-bg` 令牌值正确；本机草稿写入→刷新页面→颜色正确还原；点击
"↺ 跟随主题"确认 `ctaColor` 从草稿里清空、`--cta-bg` 回落到当前主题的
`--accent-soft-bg` 默认值。`npm run build`/`npm run lint` 均通过。

## 四、主标题支持自定义样式（艺术字，已完成）

主标题（"XX 的作品集"）是 `App.tsx` 头部一个普通 DOM `<h1>`，不属于
任何 Konva 画布模块——这点先弄清楚很关键，意味着渐变文字直接用 CSS
`background-clip: text` 就行，成本很低，跟"画布里的名字文字要渐变"是
完全不同量级的问题（那个是 Konva canvas 位图，CSS 管不到，第二十八轮
评估过成本明显更高，跳过了）。

**字体**：项目此前没有引入过任何自定义字体。新增两款 Google Fonts
（`index.html` 加 `<link>`，只为这一个标题元素加载，不影响全站正文）：
`Noto Serif SC`（思源宋体，衬线，更有标题感）、`Ma Shan Zheng`（毛笔
行书，装饰性强）——都特意选了**覆盖中文字形**的字体，因为标题内容
（"赵柏闻 的作品集"）是纯中文，选一个只有拉丁字母好看的"设计感"字体
在这个场景下会是"选了等于没选"（中文部分照样回落默认字体）。

**渐变文字**：`gradientFrom`/`gradientTo` 都有值时用
`linear-gradient` + `background-clip: text` + `color: transparent`；
只设置其中一个字段不生效（要求成对），避免出现"渐变只设了一半、
显示效果不可预期"的中间态。

**数据结构**：`ProfileSeed.titleStyle?: TitleStyle`
（`fontFamily?: TitleFontFamily`/`fontSize?: number`/`color?: string`/
`gradientFrom?`/`gradientTo?`），走 configSchema 校验，`normalizeTitleStyle`
里所有字段全空时整体返回 `undefined`（不在导出的 profile.json 里留
空壳字段）。字体的语义关键字 → CSS font-family 映射表拆到独立的
`src/titleStyle.ts`（不跟组件放一起，遵循项目已有的
`theme.ts`/`stylePreset.ts` 惯例——纯数据模块和 React 组件分开放，
oxlint 的 `only-export-components` 规则会检查这个，混着放会让
Fast Refresh 退化成整页刷新）。

**交互**：双击标题弹出 `TitleStyleEditor.tsx`（`PopoverShell` 外壳，
跟"更换背景"同一套弹层规范），只在编辑模式下可用。面板内容：字体
3 选 1、字号滑杆（1~4rem）、"纯色 / 渐变"切换（渐变模式显示起止两个
颜色选择器）、"↺ 恢复默认标题样式"一键清空。

**验证**：双击标题打开面板 → 选"思源宋体"，`computed style` 确认
`font-family` 变成 `"Noto Serif SC", serif`；勾选"渐变文字色"，
`computed style` 确认 `background-image`/`background-clip: text`/
`color: transparent` 同时生效，截图确认标题从"赵柏"到"作品集"呈现
蓝→粉过渡，视觉清晰可辨；本机草稿写入 → 刷新页面 → 字体和渐变都正确
还原；点击重置按钮确认 `font-family`/`background-image`/`color` 全部
回落到默认（无衬线字体栈、`none`、跟随主题的 `--text-primary`）。
深浅两套主题下都检查过标题依然清晰可读（渐变色是用户自选的固定颜色，
不跟随主题，这是预期行为，跟画布里"用户显式指定过颜色就不再跟随主题"
是同一条既有原则）。`npm run build`/`npm run lint` 均通过（新增文件
零 oxlint 警告）。

## 五、跨模块图片尺寸参考线（已完成，风险最高的一项，过程见下）

**排查过程（用户要求"发现要碰核心逻辑就先停下来报告"，如实记录）**：
图片元素的 resize 全部经过 `CanvasModule.tsx` 里一个**全部元素共用**的
`<Transformer boundBoxFunc={...}>`。排查发现：对于锁定比例的图片
（`lockAspectRatio` 默认就是 `true`），`boundBoxFunc` 直接
`return newBox`，根本不调用现有的 `onInteractionUpdate`——也就是说
锁定比例的图片 resize 时，**现在完全没有任何实时尺寸数据流出来**。若要
拿到这批数据，直觉的做法是往 `boundBoxFunc` 或共用的 `onTransform`
回调里加代码，但那正是用户点名的"核心 resize 处理函数"，改错了会牵连
全部元素（文字/图片/多选）的 resize。

找到一条不需要碰这两处的路径后向用户报告、确认方向再动手：**Konva 的
`Transformer` 节点支持对同一个事件挂多个独立监听器**，用
`transformerRef.current.on('transform', ...)`/`.on('transformend', ...)`
原生 API 另外挂一个监听器，跟 JSX 里那个已有的 `onTransform` 属性
互不知道对方存在、互不干扰——这个功能的监听器从头到尾没有读或写
`boundBoxFunc`/已有 `onTransform` 的一行代码，只是"旁听"同一个事件。
`git diff src/components/CanvasModule.tsx` 确认这次改动**没有删除或
修改任何一行既有代码**，纯增量；`canvasElementHooks.ts`/`alignmentGuides.ts`
两个文件 diff 为空，完全没有触碰。

`'transform'`/`'transformend'` 是 Transformer 专属事件，只在拖拽变换
手柄时触发，跟平移用的 `dragmove`/`dragend`（完全独立的另一套 Konva
事件）天然不会混——"只在 resize、不影响 move"这条限制因此不需要额外
判断，靠 Konva 自己的事件分类就自动成立。

**数据层**：新增 `src/imageSizeRegistry.ts`，一个模块级单例登记表（不是
React Context——七个模块互相没有专门服务这件事的公共祖先，用 Context
会让"任意一个模块的图片尺寸变化"都触发订阅者重渲染；单例 + 手动订阅
只有真正读取的那一刻才有渲染开销）。每个 `CanvasModule` 把自己名下的
图片元素尺寸登记进去，登记的是**乘过当前模块 `scale` 的屏幕尺寸**而不是
设计坐标——不同内容类型/模板的设计画布大小本来就不统一（`profile`
的 compact 模板、`widget` 的几种模板尺寸都跟标准的 `project`/`education`
模板不一样，见 `templates.ts` 的 `getDesignSize`），只有换算到屏幕像素
才是同一个度量单位，才对得上"用户想要的是视觉上看着一样大"这个真实
诉求。尺寸判定：宽高各自独立在 6% 容差内都算"相近"，只判尺寸，不判
位置/坐标，符合这次的范围限定。

**视觉呈现不是字面意义的连线**：改成"高亮目标模块整张卡片 + 在当前
缩放的模块旁边钉一句文字提示"（`ImageSizeHintOverlay.tsx`，`portal`
到 `document.body`，原因跟 `ModalShell.tsx` 那条"backdrop-filter 会
劫持 fixed 元素包含块"的坑一样，这次要跨两个模块卡片，必须相对视口
定位）。放弃字面连线的原因：那需要精确定位另一个模块内部 Stage 子
元素的屏幕坐标，跨两棵独立的 React/Konva 树，还要处理滚动/断点缩放
的实时变化，复杂度和风险明显更高，而"这两张图尺寸接近"这条信息本身
不需要真的画一条线才能让用户看懂。

**验证**：Konva Transformer 的手柄是画在 canvas 上的（不是独立 DOM
节点），精确的像素级拖拽自动化在这次会话的浏览器工具环境里始终没能
稳定复现（多次真实多步拖拽尝试都没能让 Konva 识别成 anchor drag，
怀疑是这个环境合成鼠标事件与 Konva 内部命中测试的已知摩擦，过往
SESSION_SUMMARY 里也记录过同类 canvas 拖拽自动化的不稳定）。改用
更可靠也更贴近"验证代码本身"这个目标的方式：临时在
`transformerRef.current.on('transform', ...)` 旁边挂一个调试用的
`window.__debugFire_<moduleId>`/`__debugTr_<moduleId>`（验证完已删除，
`git diff` 确认不residual），直接调用监听器本身、用真实的 Konva 节点
API（`node.scaleX()`/`node.width()`）模拟缩放数值——这测的正是这次
新写的监听器 + 登记表 + 覆盖层这条链路，Konva 自己怎么把一次真实鼠标
拖拽转成 `transform` 事件是 Konva 库本身的既有行为，不是这次改动的
范围。实测结果：
- 选中"种草机"项目卡片的占位图（默认 90×90，屏幕尺寸跟"个人信息"
  模块头像的 88×88 天然接近）触发一次 `transform`，立刻显示
  "≈ 与「个人信息」的图片尺寸相近（88×88）"，高亮框正确套在个人信息
  模块整张卡片上。
- 把节点缩放到 270（远离 88），确认提示消失。
- 缩放回接近原尺寸，确认提示重新出现——证明这条判定是每次 `transform`
  事件都重新计算，不是只在开始时判一次。
- 触发 `transformend`，确认提示清空（对应用户松手结束缩放）。
- `git diff` 确认这次改动在 `CanvasModule.tsx` 里只有新增代码、零删除
  零修改；`canvasElementHooks.ts`/`alignmentGuides.ts` 两个文件完全
  没有 diff——结构上保证了不会影响现有的模块内对齐吸附功能。

`npm run build`/`npm run lint` 均通过。

---

# 第二十八次会话总结 —— 设计系统改造：项目卡片毛玻璃 / 标题栏样式 / 胶囊流式布局 / 三种外观风格

分四个独立子项，每个子项完成后单独提交了一次 commit（基线提交
`dbf0367` 之后依次是 `d961b08` / `9cb4a71` / `d63ac1b` / `703d2d6`），
方便回退到任意一步。这份小结是四个子项的合并说明；每个 commit message
里也各自记录了对应子项的完整细节，这里侧重"以后要查数值/结构时来这
一份就够"。

## 一、项目卡片支持毛玻璃/透明（commit d961b08）

"选择模块应用毛玻璃"批量流程此前显式排除 `contentKind === 'project'`。
排查发现项目模块其实早就在走跟其它模块相同的"自由画布表面"渲染路径
（`GridCanvasModule.tsx` 的 `isBareModule` 硬编码为 `true`），CSS 层面
`.content-module.surface-glass/.surface-transparent` 也从不区分内容
类型——真正拦住项目卡片的只是 App.tsx 里几处 UI 层判断，移除即可，
不需要新建任何机制。

## 二、区块标题栏支持毛玻璃/透明背景 + 自定义文字颜色（commit 9cb4a71）

**数据结构**（`configSchema.ts` 的 `SectionHeaderLayout`，均可选、缺失
按默认处理）：

```ts
interface SectionHeaderLayout {
  id: string; label: string; x: number; y: number; w: number; h: number
  surfaceMode?: 'transparent' | 'glass'   // 跟模块 surfaceMode 同一个类型
  surfaceOpacity?: number                  // 0..1，缺失继承全局默认
  surfaceBlur?: number                     // px，缺失继承全局默认
  textColor?: string                       // 十六进制颜色；缺失跟随主题
}
```

`SectionHeader.tsx` 根节点从裸 `div` 换成
`content-module surface-${surfaceMode}`，接入跟模块相同的
`isAppearanceSelectionMode/isAppearanceSelected/onAppearanceTargetToggle`
三件套，标题栏和模块因此共用同一套"选择模块应用毛玻璃"目标选择流程
（`glassTargetIds` 现在是模块 id 和标题栏 id 的并集，两套命名空间不
重叠）。文字颜色是一个原生 `<input type="color">` + "↺ 跟随主题"
按钮，直接放进已有的 +/✎ 按钮行。

**没做的**：字号/字重可调。标题栏没有独立的浮动编辑器承载入口，做这个
需要新增一套 UI 或者复用画布工具栏的接线，评估后成本明显高于文字颜色，
这次跳过，等有人反馈真的需要再迭代。

## 三、标签胶囊改自动流式布局，移除自由拖拽定位（commit d63ac1b）

**替换的代码**：`InlineChipWidget.tsx` 里以下这套此前的实现整体删除：
- 归一化坐标存储 `chipPositions: Record<index, {x,y}>` 及其读写
  （`absolutePosition`/`defaultPositions` 换算函数）
- 拖拽事件链路：`startChipDrag`/`moveChip`/`endChipDrag`、
  `dragRef`/`suppressChipClickRef`
- 对齐吸附：`alignmentGuides.computeSnap` 调用和辅助线渲染

改用纯 `flex flex-wrap`（`stacked` 模式是 `flex flex-col`），不存储任何
坐标，换行/换位完全交给浏览器布局引擎。**没删的**：`configSchema.ts`
里 `chipPositions`/`chipOffsets` 两个字段的解析仍然保留，只是当前渲染
完全不读取——单纯为了老配置文件里如果手改/历史导出时带着这两个 key，
`normalizeItem` 不会因为"多出未知字段"报警；新导出的配置不会再写入它们。
`alignmentGuides.ts` 本身没动，它还服务主画布文字/图片元素的拖拽吸附，
跟胶囊是两条独立的线。

## 四、三种外观风格预设（commit 703d2d6）

新维度，跟深浅色主题完全独立，`<html data-style>` 三选一：不设置属性
= `minimal`（简约风，默认），`tech`（科技风），`vibrant`（科技活力风）。
存进 `profileData.stylePreset`，走跟 `moduleAppearance`/`background`
完全相同的持久化路径，"导出配置"整体 `JSON.stringify(profileData)`
自动带上。

### 令牌数值表（`src/index.css`，以后要微调直接改这几行）

| 令牌 | minimal（浅） | minimal（深） | tech（固定深） | vibrant（固定浅） |
| --- | --- | --- | --- | --- |
| `--bg-page` | `#f1f2f4` | `#0e1116` | `#08080a` | `#eaf4ff`（+渐变） |
| `--bg-surface` | `#ffffff` | `#181b21` | `#101013` | `#ffffff` |
| `--bg-elevated` | `#f3f4f6` | `#232830` | `#1a1a1f` | `#f3f8ff` |
| `--text-primary` | `#1f2937` | `#e8eaed` | `#e6e6ea` | `#1e293b` |
| `--border` | `#d5d8dd` | `#333a45` | `#232329` | `rgba(100,130,180,.28)` |
| `--accent`（点缀反差色） | `#1d4ed8` | `#60a5fa` | `#00e6a0` | `#e11d48` |
| `--accent-text` | `#ffffff` | `#0b1220` | `#06120d` | `#ffffff` |
| `--accent-soft-bg` | `#eff6ff` | `#1c2b45` | `#103328` | `#ffe4e8` |
| 卡片/弹层圆角 | Tailwind 默认（`rounded-lg` 等，未覆盖） | 同左 | `6px`（收紧） | `20px`（放大） |
| 弹层投影 | Tailwind 默认 `shadow-xl` | 同左 | `0 0 0 1px border + 极浅黑投影` | `0 20px 48px 蓝调软投影` |
| 标签胶囊 | 单色 `--accent-soft-bg` | 同左 | 单色 `--accent-soft-bg` | 5 色循环（见下） |

vibrant 的标签胶囊 5 色循环（`chip-multi-0..4`，仅 `[data-style='vibrant']`
下有定义）：`#ffe4e8`/`#9f1239`、`#fef3c7`/`#92400e`、`#d1fae5`/`#065f46`、
`#dbeafe`/`#1e40af`、`#ede9fe`/`#5b21b6`（底色/文字色），实测对比度
6.37~7.57:1，全部过 WCAG AA。

### 对比度实测（WCAG 相对亮度公式，浏览器里跑的，不是估的）

| | accent vs 页面底色 | accent-text 压在实心 accent 上 |
| --- | --- | --- |
| minimal | 5.98 | 6.70 |
| tech | 12.22 | 11.66 |
| vibrant | 2.42 | **4.70**（过程见下） |

vibrant 最初选的珊瑚粉 `#fb7185` 配白字实测只有 2.69:1，不过 WCAG AA
的 4.5:1，压深到玫红 `#e11d48`（同一色相家族，只是更饱和）后实测
4.70:1，达标；这张表里的 vibrant 数字是压深之后的最终值。

### 哪些是纯颜色换肤，哪些额外做了结构调整

- **纯颜色换肤**：三套风格的全部文字色/边框色/状态色（danger/success/
  warning）/画布工具色（选中框、辅助线）——只重定义 CSS 变量，组件代码
  零改动，靠 `canvasTheme.ts` 已有的"从 `:root` 读取当前令牌值"机制
  自动生效（这次唯一补的是让它的 `MutationObserver` 也监听 `data-style`
  属性，不然切风格时画布里的内容色不会重新解析）。
- **额外做了结构调整的**：
  1. 卡片/弹层圆角和投影（tech 收紧、vibrant 放大）——`index.css` 里
     针对 `.content-module.surface-glass`/`.overlay-panel`/
     `.popover-panel` 三个稳定 class 名加了 `[data-style='...']` 
     范围的覆盖规则，没有改任何组件的 className，靠"这几条是不带
     `@layer` 的普通 CSS，优先级天然高于 Tailwind utilities"这条
     已有约定（见 `.overlay-panel` 上方注释）实现覆盖，不需要跟
     Tailwind 类选择器拼特异性。
  2. vibrant 的浅蓝渐变背景——只给 `html[data-style='vibrant']` 单独加
     了一条 `background-image` 规则，其它风格/默认状态的 `html` 规则
     完全没动，没有破坏"页面底色只给 html 一层"那条硬性约束。
  3. vibrant 的标签多色循环——`InlineChipWidget.tsx` 按下标挂
     `chip-multi-${index % 5}` class，`chip-multi-N` 只在
     `[data-style='vibrant']` 下有定义，其它风格该 class 空转，胶囊
     照常显示 `bg-accent-soft` 单色，零分支判断。
  4. `ThemeToggle.tsx` 新增 `lockedTheme` 只读态——tech/vibrant 固定
     深浅色时把按钮从"可点击三态循环"换成"不可点的指示器"，防止用户
     点出设计没覆盖过的颜色组合；这是这次投入最大的一处结构改动，
     因为需要同时处理"锁定时跳过 effect、解锁时恢复用户偏好"两个
     方向的状态同步。

### 评估后放弃的两项

1. **姓名/标题渐变文字效果**（vibrant 风格建议项）——姓名是 Konva
   canvas 文字，CSS 的 `background-clip: text` 管不到 canvas 位图，
   要做就得新增一个"标记哪个画布元素是名字"的机制 + 每种风格一套
   Konva `fillLinearGradientColorStops` 渲染分支，一次性投入换一个
   次要视觉细节，性价比低，跳过。
2. **区块标题栏字号/字重可调**——第二部分已经决定跳过，这里不重复。

## 验证

- 每个子项完成后独立跑过 `npm run build`/`npm run lint`，全部通过；
  这份小结写完之后又跑了一次全量 `npm run build` 确认四个子项叠加后
  仍然干净。
- 项目卡片和标题栏的毛玻璃/透明切换：浏览器里进入"选择模块"模式实测
  两者都能被选中、批量应用后 computed style 确认 `background-color`
  带正确 alpha、`backdrop-filter` 生效，深浅两套主题下都核对过。
- 标签胶囊自动换行：注入 10 个长短不一（2~30+ 字符）的标签，读取渲染
  出的 DOM 矩形确认零重叠、`containerScrollWidth === containerClientWidth`
  （零横向溢出）、纵向超出时容器自己出滚动条；新增/重命名/删除三种
  编辑操作逐一验证生效。
- 三种风格逐一在编辑模式和访客模式切换（同一个入口两种模式都可见），
  截图确认视觉效果符合各自的参考风格；对比度数值见上表；风格写入本机
  草稿 → 刷新页面 → `data-style`/`data-theme` 正确还原的完整闭环也
  验证过；"导出配置"的序列化路径确认没有字段白名单会漏掉 `stylePreset`。

---

# 第二十七次会话总结 —— 裁切弹窗点哪都被关闭

## 完成内容

修复"裁切图片弹窗点击任何位置（形状选择、旋转、拖动裁切框、确认裁切）都会
导致弹窗被意外关闭、外置编辑器一并重置"的阻断性 bug——图片导入流程因此完全
无法走完。

根因有两处，两处都是同一类问题："选择模块应用毛玻璃"那轮新增/沿用的画板级
点击判断，没有把 `ImageCropModal`（经 `ModalShell` 的 `createPortal` 挂到
`document.body` 下）算进"点在模块/弹层内部"的范围，误判成"点在画板空白处"：

1. `App.tsx` 里收起单模块外置编辑器的 `closeOnOutsidePointer`
   （`document.addEventListener('pointerdown', ..., true)`）：只排除了当前
   模块编辑器、`#module-editor-tools`、当前激活模块本身三种情况，没有排除
   portal 出去的弹层。
2. **真正导致"点哪都被关闭"的主因**，且比第 1 处更隐蔽：`handleBoardMouseDown`
   （画板空白处 `onMouseDown`，用于发起框选）用 `target.closest(...)` 在
   **真实 DOM 树**上判断"点在模块内部吗"，但 React 的合成事件系统按
   **组件树**冒泡——`ImageCropModal` 在组件树上仍是画板的子孙（挂在某个
   模块的 `CanvasModule` 里），物理 DOM 上却是 `document.body` 的子节点。
   两棵树对不上，导致弹层内部的每一次 `mousedown` 都会冒泡到这个画板级别
   的处理函数，`closest('[data-module-id]')` 在真实 DOM 里找不到匹配（弹层
   物理上不在任何模块元素里面），于是被当成"点在画板空白处"：不仅清空
   `activeModuleId`（连带把裁切弹窗一起卸载——它是 `isEditMode &&
   isActiveEditor` 门控渲染的），还会以弹层内部的屏幕坐标错误起手一次框选。

两处都用同一个判断修：`ModalShell`/`PopoverShell` 的最外层面板 div 上本来就
有 `role="dialog"`（见 `ModalShell.tsx`），在两处 `closest` 链的最前面加
`if (target.closest('[role="dialog"]')) return`，一次性放行所有 portal 弹层，
不需要给每个弹层单独加选择器。

同时排查了用户提到的"教育经历/project 等区块标题栏背景被拉伸成通栏"——
现象与上面第 2 处根因高度吻合（弹层点击误触发框选，用弹层内部的屏幕坐标
起手，产生跟画板毫不相关的框选状态），随第 2 处一并修复；未在独立场景下
复现出这个现象单独存在，判断是同一根因的下游表现。

## 验证

用真实点击流程完整走了一遍（DataTransfer 注入模拟文件选择，绕开这个
沙箱环境里 `<input type=file>.click()` 有时会插入意料之外的自动选择行为
这个环境噪音，不影响验证目标——弹窗是否被误关闭）：

- **个人信息头像**：双击激活模块 → 单击头像开裁切 → 依次点圆形/矩形/
  旋转90°/拖动裁切框 → 确认裁切。全程弹窗和外置编辑器都没有被意外关闭，
  裁切结果正确落地（红色方块头像）。
- **教育经历 logo**：同样流程（正方形），裁切结果正确落地（绿色方块），
  "教育经历"标题栏正常，无通栏拉伸。
- **工作经历 logo**：同样流程，额外测试了"任意形状"模式下描点（含"确认
  裁切"在点数不足 3 个时正确保持禁用，不是 bug），裁切结果正确落地
  （紫色方块），"工作经历"标题栏正常。
- **项目卡片图片**：同样流程（矩形），裁切结果正确落地（橙色方块），
  "project"标题栏正常。
- `npm run build`、`npm run lint` 均通过。

---

# 第二十六次会话总结 —— 胶囊错位、毛玻璃不透明度失效、素材库默认折叠

## 完成内容

- **修复 `InlineChipWidget` 退出编辑态后胶囊错位**：删除按钮此前作为
  胶囊内的 `inline-flex` 子节点，只在“编辑模式 + 当前激活”时渲染，导致
  同一枚胶囊在激活态和非激活态下的实际 `offsetWidth` 不同——而位置换算
  用的是 `归一化比例 × (工作区宽度 - 胶囊宽度)`，宽度基准一变，同一比例
  换算出的绝对像素就变了，表现为退出编辑（或刚拖出来又失焦）后胶囊集体
  跳位。删除按钮改为 `position: absolute` 定位在胶囊右上角，脱离文档流
  不再影响父节点宽度；`chipSize()` 的估算兜底分支也同步去掉了按激活态
  区分宽度的 `actionWidth` 变量。
- **修复毛玻璃不透明度/模糊度调整“看不出效果”**：根因是
  `.content-module.surface-glass` 的 `background-color` 里，`max()`
  函数混用了裸数字和百分比两种类型（`max(0.2, 数值 * 100%)`）——这是
  CSS 规范不允许的类型不匹配，浏览器按“整条声明无效”处理，直接丢弃了
  `background-color`，只有单独一行的 `backdrop-filter`（模糊）还生效。
  这就是为什么模糊看着有反应、透明度滑杆却毫无视觉变化。修复为把
  `* 100%` 换算移到 `max()` 外面；同时去掉了这个位置上已经冗余的下限
  钳制（不透明度已经在全局滑杆写入、`configSchema` 读取归一化、滑杆
  `min` 属性三处分别做过下限保护）。用计算样式对比验证：修复前
  `background-color` 无 alpha 通道（声明确实被丢弃），修复后正确读到
  `alpha 0.6` 等对应数值。
- **“新增与回收”素材库默认折叠为侧边小按钮**：`ModuleEditorPanel.tsx`
  新增 `isLibraryOpen` 状态，默认 `false`。折叠态只显示屏幕右侧一个竖排
  文字的小标签按钮（回收箱非空时带数字角标），点击展开完整素材库面板；
  面板头部新增“×”按钮可再次收起。悬浮编辑器的“安全避让宽度”
  （`LIBRARY_PANEL_RESERVED`）同步按折叠/展开状态在 56px / 368px 间切换，
  避免面板收起后浮层留白过大或展开后被面板遮挡。

## 验证

- `npm run build`、`npm run lint` 均通过，构建产物无新增警告。
- 胶囊错位修复：干净注入（清空 `localStorage` 草稿）测试，给 8 枚胶囊各
  写入 `i/7` 的可区分归一化坐标，激活态与非激活态两侧还原出的绝对像素
  逐一比对完全一致（此前激活态会明显错位）。
- 毛玻璃修复：计算样式直接读取 `background-color`，确认 alpha 通道从
  “无”变为随滑杆变化的正确数值。
- 素材库折叠：浏览器里验证了完整的“默认折叠 → 点击展开 → 点击×收起”
  闭环，三个状态下 DOM 结构（`<aside>` 是否存在 / 折叠按钮是否存在）均
  符合预期。

## 一个需要你决定的问题（未改动，等待确认）

“选择模块”批量毛玻璃模式下，项目卡片点不了——这不是 bug，是既有的
故意设计：`App.tsx` 里 `glassTargetModules`/`isAppearanceSelectionMode`
都显式排除了 `contentKind === 'project'` 的模块，跟 CLAUDE.md/历次会话
小结里“项目卡片保留实体信息卡样式、不参与透明/毛玻璃系统”这条约定一致。
如果现在希望项目卡片也能选中并应用毛玻璃/透明效果，需要你确认一下——
这算是推翻一条用了很多轮的既有设计，我不确定这是不是你这次反馈的本意，
所以先如实报告、没有擅自改。

---

# 第二十五次会话总结 —— 胶囊归一化定位与毛玻璃批量点选

## 完成内容

- `InlineChipWidget` 从“flex 自动换行 + 像素 transform 偏移”改为模块内绝对
  坐标画板。每枚胶囊按真实 DOM 宽高钳制在可用边界内，拖动位移通过当前
  DOM 矩形实测换算，不再依赖可能滞后的外层 scale。
- 胶囊位置改存 `chipPositions: Record<索引, {x,y}>`，x/y 均为 0..1 的
  归一化值；模块放大缩小时按新可用范围还原，因此不会叠加旧排版基准后飞出
  模块。首次写入新位置时会清除旧 `chipOffsets`，配置读取仍兼容历史字段。
- 移除模块右上角逐个切换毛玻璃的悬停按钮。“更换背景”面板新增“选择模块”
  模式：可在画布连续多选个人信息、教育、工作经历及小组件，项目卡片明确
  排除；面板显示选择数量，并可批量设为毛玻璃/透明、统一调整不透明度和
  模糊度。点选期间网格拖拽和缩放暂时锁定，避免选择动作误移动模块。
- RGL 缩放开始时主动清理待处理的框选状态，并继续排除右下缩放手柄，避免
  缩放时残留或新建框选矩形。

## 验证

- `npm run build`、`npm run lint`、`npx tsc --noEmit` 均通过。
- 生产预览 `/edit` 返回 HTTP 200，最终构建产物包含“选择模块/应用毛玻璃”
  流程、选择模式下 `isDraggable/isResizable` 锁定和旧 `chipOffsets` 清理逻辑。
- 数值边界验证覆盖缩小、基准、放大三种胶囊工作区，以及 ±999px 极端拖动：
  还原后胶囊矩形均保持在工作区内，写回比例始终位于 0..1。

---

# 第二十四次会话总结 —— 胶囊边界、逐模块玻璃参数与缩放框选修复

## 完成内容

- 修复 `InlineChipWidget` 拖动位移累积：每次 pointermove 现在始终相对拖拽
  起点的 `baseOffset` 计算，不再把上一帧已写回的 offset 重复加上；已有的
  边界 clamp 与“其它胶囊 / + 添加”避让因此能稳定生效。
- `surfaceOpacity` / `surfaceBlur` 作为可选实例字段加入 `layout.json`，并在
  编辑器的“组件背景 → 毛玻璃”下提供当前模块的独立不透明度、模糊度滑块与
  “使用全局默认”重置入口。未设置的实例继承“更换背景”面板的全局玻璃默认。
- 玻璃底色与 `backdrop-filter` 从 Konva canvas 移到 `.content-module.surface-glass`
  的真实 DOM 外壳，保证模糊滤镜作用于完整模块背后的背景；全局滑块同步改为
  清晰标注的“全局玻璃不透明度 / 模糊”。
- 框选起手排除 `.react-resizable-handle`，拖模块右下缩放控制点不会再同时出现
  框选矩形。

## 验证

- `npm run build`、`npm run lint` 均通过。
- 最终生产 CSS 已核对包含模块外壳玻璃选择器、实例 opacity/blur 变量；源码
  已核对包含缩放手柄框选排除和胶囊冻结起点偏移。

---

# 第二十三次会话总结 —— 胶囊吸附、直接毛玻璃开关与像素尺寸约束

## 完成内容

- `InlineChipWidget` 的编辑态胶囊拖动接入现有 `alignmentGuides.computeSnap`：
  以组件真实 DOM 位置换算进画布坐标，接近标签边缘/中线时显示参考线并轻微
  吸附；其它胶囊与“+ 添加”入口都作为不可重叠区域，拖动后的位置仍写入
  `chipOffsets`，可随草稿与导出配置恢复。
- 非项目模块在编辑模式下增加右上角“毛玻璃”悬停开关。它直接切换该模块的
  `surfaceMode: 'transparent' | 'glass'`，无需先双击打开上下文编辑器；原有
  编辑器内的两档设置保留，并共用同一份实例数据。
- `App.tsx` 的 `toBoardLayout` 与 `buildStackedLayout` 不再使用固定的最小列/行。
  现在从 `getDesignSize()` 和实际画板宽度反推最小网格跨度：标准模块至少
  440×260px、紧凑个人信息至少 300×320px、小组件按各自 200/280/400px
  设计画布约束。编辑画板在窄窗口保留完整 24 列工作宽度并横向查看，避免把
  可编辑画布缩小到设计尺寸以下。

## 验证

- `npm run build`、`npm run lint` 均通过。
- 生产预览下 `/`、`/edit`、`/grades`、`/experience/jingjia-micro` 均返回
  HTTP 200 且入口根节点存在。
- 四个画板宽度的像素换算核对：1024/1280/1600/1840px 下，标准模块反推的
  最小宽度分别为 11/9/7/6 列，对应 454.8/466.2/453.8/447.5px，均不低于
  440px 设计宽度；高度反推为标准模块 6 行、紧凑个人信息 7 行、普通小组件
  4 行、旅行航迹 3 行。
- `SectionHeader` 源码与最终构建 CSS 均不含 uppercase 规则。

---

# 第二十二次会话总结 —— 毛玻璃 bug、整模块框选/复制、若干体检

开始前 `git pull`，发现上一轮（Codex）在我之前的会话之后又做了大量工作：
个人信息紧凑卡改用了自由文字元素、教育/工作经历新增了 logo、"查看详情"
从固定底栏按钮改成了画布内可拖动的文字元素、`InlineChipWidget.tsx`（兴趣
标签/坐标位置的所见即所得胶囊编辑）、`surfaceMode`（逐模块"完全透明/毛
玻璃"背景选择，取代了第八轮那套全局透明度滑杆的适用范围）、`sectionHeaders`
从写死坐标变成可拖拽移动的布局数据。这些都不是我这轮的改动，读代码确认
现状之后才动手，没有凭空覆盖。

## 一、"毛玻璃点了没反应"：找到真根因了

`.content-module.surface-glass .module-surface-bare` 这条规则确实挂了
`backdrop-filter: blur(8px)`，但它的底色不透明度公式是
`color-mix(..., max(var(--module-opacity,1), var(--module-opacity-min)) * 100%, transparent)`
——`--module-opacity` 是"更换背景"面板里那根**全局**"模块透明度"滑杆
（第六轮做的老功能），默认值 1（完全不透明）。逐模块的毛玻璃开关是这轮
新加的，但底色公式还在读这个全局变量：默认情况下 `max(1, 0.3) = 1`，
算出来是 100% 不透明的底色，**滤镜其实生效了，只是完全被一块不透明的
纯色盖住看不见**——backdrop-filter 模糊的是"元素背后的内容"，元素自己
不透明就等于给模糊蒙了层布。不去"更换背景"面板里另外把那根全局滑杆也
拉下来，点了毛玻璃永远看不出效果，这是两套功能没接上导致的体验断层，
不是毛玻璃本身没做出来。

修法（`src/index.css`）：给毛玻璃开关自己加一个默认目标不透明度
`--module-glass-opacity: 0.55`，底色公式改成跟全局滑杆取 `min()`——默认
情况下（全局滑杆=1）新开的毛玻璃立刻按 55% 生效，不依赖用户发现并调整
那根全局滑杆；如果用户确实把全局滑杆调得比 55% 更低，`min()` 会尊重那个
更透明的意图。用像素采样验证过：开启前 `background-color` 是完全不透明
的 `color(srgb ...)`（没有 alpha），开启后精确变成
`color(srgb ... / 0.55)`。

顺带查到：`.module-card`/`.module-card-header` 这两个 class（当初全局
透明度滑杆的应用目标）现在没有任何组件在用了——上一轮把所有模块都迁到
了 `.content-module`/`.module-surface-bare`，老的全局滑杆 UI 没有同步
清理或重连，只通过共享的 `--module-opacity`/`--module-blur` 变量间接
影响毛玻璃开关（上面这条修复用到的 `min()`）。

## 二、Hooks 依赖警告

`canvasElementHooks.ts` 的 `useNodeRegistration` 原来接受
`extraDeps: unknown[] = []`，在 deps 数组里 `...extraDeps` 展开——oxlint
的 exhaustive-deps 规则报"依赖数组里有复杂表达式"，这不是误报：它确实
没法静态确认展开后长度不变。两个调用方（`EditableText`/`EditableImage`）
实际都只传一个值，改成单个 `extraDep?: unknown` 参数，展开消失，警告
跟着消失；顺带把 `shapeRef`（引用稳定的 ref 对象）也补进了依赖数组，
处理掉第二条"缺少依赖"警告。现在 `npm run lint` 零警告。

## 三、"重新加载配置"按钮

`loadLocalDraft()` 优先于 `config/*.json`——这是设计使然（编辑到一半刷新
不该丢草稿），但也意味着手动替换了 JSON 文件、重新部署之后，同一台设备
打开 `/edit` 仍然会看到旧的本机草稿，容易以为"改的文件没生效"。头部新增
"↺ 重新加载配置"按钮（confirm 确认后清空 `portfolio-config-draft-v1`
并整页刷新），验证过：点击后画布上此前测试添加的模块消失，7 个真实
模块精确恢复成 `config/*.json` 里的状态。

## 四、整模块框选 + 复制/粘贴/批量回收（新功能）

用户要的是"鼠标左键拖动框选模块"和"Ctrl+C/Ctrl+V 复制整个模块"，两个
放在一起做，因为框选是复制多个模块的前提。

- **框选**：`App.tsx` 新增 `handleBoardMouseDown`（画板空白处按下左键才
  开始，点在任何 `[data-module-id]` 内部一律放行给模块自己已有的交互）+
  一个挂在 `window` 上的 mousemove/mouseup effect（拖动经常划出画板本身，
  只挂在画板 div 上会在划出的瞬间丢事件）。命中判定用
  `getBoundingClientRect()` 而不是 layoutModules 里的网格坐标——后者是
  24 列逻辑坐标，跟屏幕像素之间还隔着 react-grid-layout 自己的换算，
  直接读渲染结果不容易算错。选框本身是一个 `position:fixed` 的半透明
  虚线框，`pointer-events-none` 避免自己截获鼠标事件。
- **跟"双击进入编辑器"互斥**：开始框选会收起当前打开的单模块编辑器，
  双击进入编辑器会清空框选——两种选中状态不会同时存在，用意是让 Ctrl+C/V
  永远清楚"现在指的是整模块还是画布内的某个元素"。
- **复制/粘贴**：`copySelectedModules`/`pasteModuleClipboard`，目标是
  "当前框选的一批"，没框选时退回"当前双击打开编辑器的那一个"，个人信息
  模块被过滤掉（单例，没有 refId，复制没有意义）。粘贴出来的每个模块换
  一套新 id（moduleId + content 条目 id），坐标整体右下偏移一格，避免跟
  原件完全重叠看不出粘贴生效——跟画布内元素粘贴（`CanvasModule.tsx` 的
  `PASTE_OFFSET`）是同一个理由。
- **触发方式**：Ctrl/Cmd+C/V/Delete 全部**严格限定 `selectedModuleIds.size
  > 0`**（也就是必须先框选）——`CanvasModule.tsx` 内部已经有一套画布元素
  级的 Ctrl+C/V（双击进入编辑器、选中具体元素时生效），两套快捷键用同一组
  按键；不加这条限定的话，双击打开某个模块的编辑器后按 Ctrl+C，会同时
  触发"复制这个元素"和"复制整个模块"，粘贴时变成一次意外的整模块复制。
  框选之外还给了等价的按钮（复制/粘贴/移到回收箱/取消选择），出现在左上角
  一个"已选中 N 个模块"的浮层里，跟右侧"新增与回收"素材库遥相呼应，不是
  只能靠键盘快捷键才能用。
- **批量移到回收箱**：`recycleSelectedModules`，跟单模块的
  `handleRecycleActiveModule` 是并行的两条路径，互不影响。

框选目前只支持"复制/删除一批"，还不支持"拖动一批"——这条以及另外几处
待定方向记在对话记录里，跟用户当面讨论过，不重复写进这份文档。

## 验证结果

- `npm run build`（`tsc -b && vite build`）、`npm run lint`（oxlint）均
  通过，lint **零警告**（之前两条 hooks 警告已修）。
- 毛玻璃：像素采样确认开启前后 `background-color` 的 alpha 从无到 0.55，
  `backdrop-filter` 全程都是 `blur(8px)`（滤镜其实一直有效，只是之前被
  不透明底色盖住）。
- 框选：拖出一个覆盖两张卡片的选框后，两张卡片精确获得
  `outline-dashed` 高亮，左上角"已选中 2 个模块"浮层正确出现；框选状态下
  点击面板"复制"再"粘贴"，新模块以新 id 出现在画布上，标签文字正确复刻
  被复制模块的标题。
- "重新加载配置"：清空草稿并刷新后，画布准确恢复成 `config/*.json` 里的
  7 个真实模块，此前测试新增的模块消失。
- 项目详情页/成绩详情页等既有路由没有回归（build 阶段的类型检查覆盖了
  这些页面引用的公共类型，未见编译错误）。

---

# 第二十一次会话总结 —— 画布交互一致性与静态代码审查

## 本轮修复

1. **详情入口的文字与底衬同步移动**：`EditableText` 的带背景文字会在拖动过程
   实时同步 x/y；此前 Konva Text 先走、React Rect 到拖动结束才更新，才会出现
   “按钮文字离开胶囊底衬”的截图。
2. **文字框缩放不再压扁字体**：Transformer 对文字锁住高度，并在变换过程中
   立即把 `scaleX` 折回 width；缩放文本框只改变可换行宽度，字体不再横竖拉伸。
3. **真正允许收缩**：缩放比例同时受宽与高限制，内容在过窄/过矮模块中整体等比
   缩小而不裁切；标准模块/个人信息/组件最小高度分别进一步降为 3/4/3 行。
4. **项目与毛玻璃**：项目已没有实体卡壳；全局“模块透明度 / 毛玻璃模糊”原来
   只命中 `.module-card`，项目去壳后失效。本轮让 `surface-glass` 使用同一组
   `--module-opacity` / `--module-blur` 变量恢复可调效果。
5. **胶囊**：移除坐标胶囊的 `w-full` 整行拉伸，保持按文本包裹；编辑模式可逐枚
   拖动，偏移存进 `content.json` 的 `chipOffsets`，会随导出/还原保留。空间不足
   时仍显示 `+N`，不让标签溢出模块。

## 审查发现、暂未擅自改动

- `loadInitialElements()` 优先读取浏览器 localStorage，再读取 config JSON。其好处
  是站主刷新不丢编辑，副作用是手动替换 JSON 后当前浏览器可能仍显示旧画布；
  建议下一轮增加“清除本机画布草稿/从配置重新加载”明确入口。
- `canvasElementHooks.ts` 有两条既存的 hooks 依赖 lint warning（节点 ref 注册）。
  这涉及多选 Transformer 与图片占位/替换节点切换，静态修复风险高于收益；建议
  在浏览器可用后以多选、替图、撤销回归为前提再处理。
- 没有发现 TODO/FIXME/HACK 遗留。其他 `console.warn`/`alert` 都位于可恢复失败、
  删除确认或文件处理错误分支，不是无意遗留。

## 验证

- `npx tsc -b`、`npm run build` 通过。
- 浏览器控制运行时仍不可用，未假称已做截图验证。

---

# 第二十次会话总结 —— 真正随模块扩展的自由画板

用户指出第十九轮仍只扩大了网格外框：内部 Konva Stage 固定为原始设计尺寸，
所以新增空白不能放元素、详情入口的文字未居中、时钟仍停在左侧。本轮把这一
层真正改成了随容器尺寸扩展的工作区。

## 一、外框扩大 = 画布扩大

`CanvasModule.tsx` 现在用 `ResizeObserver` 测量完整模块的宽高。小于模板设计
尺寸时仍整体等比缩小，保护文字和图片比例；超过模板尺寸时，`stageSize` 的
宽高扩展到模块边缘。Konva 的选框、对齐辅助线、添加文字/图片、拖动和缩放
全都使用这个实时尺寸——空白区已经是可编辑画布，不是编辑态占位。

## 二、详情入口、项目与组件自适应

- 详情入口作为带 `linkHref` 的画布文字，采用 `align="center"` 和
  `verticalAlign="middle"`，在自己的胶囊底衬中真正居中；仍可任意拖放/缩放。
- 项目模块取消 `.module-card` 实体外壳和标题栏，跟个人、教育、经历及小组件
  一样成为透明/毛玻璃可选的自由画板表面。
- 时钟的圆心/半径本来就由 `width/height` 计算；现在收到的是实时扩展后的
  stage 尺寸，因此拉宽/拉高后保持居中。日历、航迹同样使用实时宽高计算。
- 兴趣/坐标胶囊按当前画布宽高估算可用行数并流式换行；缩小到容不下时显示
  `+N` 而非让 10 个标签溢出到只能放 5 个的模块。扩大画布后容量同步增加。

## 三、验证

- `npx tsc -b`、`npm run build`：通过。
- `npm run lint`：仅有既存的两条 hooks 依赖 warning。
- 浏览器控制运行时仍无法建立，故没有声称完成截图级验证。

---

# 第十九次会话总结 —— 缩放稳定性、浮动分区标题与可移动详情入口

## 一、浏览器缩放后区块标题掉到左下角

根因不是内容模块坐标丢失，而是“教育经历 / project / 工作经历”原先是临时
的 `static` 网格子项：在普通断点它们不渲染，浏览器缩放进入/离开 xl 断点后，
react-grid-layout 会从上一断点为新出现的子项派生兜底坐标，最终把三条标题堆到
左下角。

标题现在改为 `layout.json.sectionHeaders` 中的独立、可导出布局资料：

- 编辑模式下可从标题文字拖动移动；双击文字直接改标题。
- `handleLayoutChange` 单独保存标题的 x/y/w/h，且区块新增导致后续内容下移时，
  后续标题同步下移。
- 浏览器回到 xl 时按当前断点重新挂载网格，强制使用 `sectionHeaders` 真值坐标，
  不再继承其它断点的左下角兜底位置。
- `CONFIG_VERSION` 升为 4；旧布局没有 `sectionHeaders` 时，App 自动使用三条
  默认标题，之后导出即可写入真实位置。

## 二、模块高度与右下缩放

截图中的大块空白来自第十七轮把所有常规模块的最小高度统一设成 9 行：内部
Konva 画布只按**宽度**等比显示，模块高度却不能缩小，右下角控制点因 `minH=9`
看起来像“裁不动”。

`minHeightForModule()` 现在按实际设计画布设置下限：紧凑个人信息 7 行、项目/
教育/经历 6 行、小组件 4 行。迁移 3→4 只收紧恰好等于旧默认值的模块，用户
已经手动放大的高度不改；新建模块也使用同一规则。这样右下角仍可继续扩展，
但能回收到内容所需高度，消除无效空白。

## 三、详情入口进画布

原先固定在 `GridCanvasModule` 底部的 DOM 按钮已移除。任何带详情页的项目、教育
经历、工作经历首次显示时，`CanvasModule` 会加入一个带 `linkHref` 的文本元素。
因此它和普通画布文字一样可选择、拖动和缩放，位置会随 `canvasElements` 保存、
自动草稿、导出与恢复；访客模式点击该元素仍会导航到相应详情页。

## 四、验证

- `npx tsc -b`：通过。
- `npm run lint`：通过，仅有既存的 `canvasElementHooks.ts` 两条 hooks warning。
- `npm run build`：通过（仅有主包体积提示）。
- 浏览器控制运行时仍被受信任 RPC 路径限制，无法实际复现滚轮缩放或截图；没有
  声称完成视觉点击验证。git pull 也因远程网络连接被重置失败，未影响本地代码。

---

# 第十八次会话总结 —— 分区交互与非项目模块去卡壳

本轮修复的是主页重构后实测到的交互问题，并按用户确认把“无实体卡壳”扩展到
**个人信息、教育经历、工作经历和全部小组件**；项目展示卡片明确保持原有实体
卡片视觉与交互不变。

## 一、区块“+”新增的定位规则

`App.tsx` 新增 `appendToSectionGrid()`。区块标题传入自己的 `sectionKind`，
而素材库拖放/双击新增仍保持原有的自由画板逻辑；两条路径不会互相误伤。

- 教育经历、工作经历按单列追加；项目区按 `6` 列卡宽的**两列、行优先**追加。
- 默认四张项目卡之后，新项目精确落在 `(x:6, y:29)`，即项目区第三行左格；
  原工作经历整体下移一张标准卡高度到 `y:39`，不重叠也不脱离右列。
- 若教育或项目新增行碰到后续区块，后续所有区块整体按 9 行高度下推；区块标题
  改为从同类模块的最上沿推导，因此也随分区移动。

## 二、编辑浮层的外部点击关闭

编辑态通过捕获阶段的 `pointerdown` 判断点击目标：当前模块、当前编辑器和它
portal 出去的工具栏保留编辑态；画布空白和其它非模块区域自动关闭。

标签输入有一个顺序保护：外部点击先触发 input 的 blur 提交 chip，再在下一拍
关闭编辑器，避免最后输入的中文/文本被吞掉；若此时已经激活另一张模块，则不会
误关新模块。

## 三、兴趣/坐标组件的内联胶囊编辑

新增 `src/components/InlineChipWidget.tsx`，只接管 `interests` 与 `location`
两种列表型小组件：

- 双击模块进入编辑后，点“+ 添加”直接输入；Enter 或失焦提交为 chip。
- 点击既有 chip 可改字，右侧 `×` 独立删除；兴趣标签横向换行，坐标标签纵向
  排列。数据仍写回该 widget 的 `oneLiner`（兴趣用 `·`，坐标用换行），所以
  自动保存、导出和恢复无需另建数据格式。
- 未做“chip 大小档位”：当前小组件设计画布会整体等比缩放，字号挡位会让同一
  行 chip 的可用长度和换行不可预测，反而损害所见即所得；本轮优先保证新增、
  修改、删除的核心流程稳定。
- 颜色继续复用 `bg-accent-soft + text-ink` 令牌。WCAG 对比度实算为浅色
  `#1f2937 / #eff6ff = 13.49:1`、深色 `#e8eaed / #1c2b45 = 11.77:1`，均高于
  4.5:1。

## 四、方框排查结论与独立背景模式

用户截图里同时有两类东西：蓝色外环、右下控制点、虚线引导线是**仅编辑态**的
选择/缩放辅助 UI，应保留；深色标题栏、实体底色、矩形边框是**访客态也存在**
的常驻卡壳，本轮移除的正是后者。

`LayoutModuleConfig.surfaceMode?: 'transparent' | 'glass'` 存在每个模块实例
的 `layout.json` 中（不是全站开关），`CONFIG_VERSION` 升为 3；旧布局缺字段时
自然按 `transparent` 处理。编辑浮层为每个非项目模块提供“完全透明 / 毛玻璃”
选择；毛玻璃仅使用 `--bg-surface`、`backdrop-filter` 和主题令牌，无硬编码颜色。
导出直接序列化 `layoutModules`，本机草稿和恢复也走同一结构。项目模块不显示该
属性入口，保留 `.module-card`、标题栏、边框和详情按钮的既有外观。

## 五、验证

- `npx tsc -b`：通过。
- `npm run lint`：通过；仅保留改动前已有的 `canvasElementHooks.ts` 两条 hooks
  依赖 warning。
- `npm run build`：通过（Vite 仅报告现有主包超过 600 kB 的体积提示）。
- 分区数值验证：默认布局中新增项目为 `(6,29,6,9)`、工作经历移至 `y:39`；
  新增教育会把项目区移至 `y:20/29`、工作经历移至 `y:39`；新增经历为 `y:39`。
- 本轮浏览器控制运行时无法启动：受信任 RPC 依赖不在浏览器技能允许的代码路径
  内。因此没有假称已做视觉截图或真实点击验证；上述是构建、类型、源码路径和
  数值验证结果，待可用浏览器环境下应补测深浅主题、透明/毛玻璃切换与鼠标交互。

---

# 第十七次会话总结 —— 主页两栏布局重做

目标：默认布局逼近用户提供的参考截图（左窄右宽、区块化），但保留 Konva
自由画布引擎——重新设计**默认排布**和**部分模块结构**，不是切换渲染
技术栈。开始前复用了第十六轮的成果（`resolveChipFill`、圆形头像裁切、
`imageShape:'circle'`、`getDesignSize` 这套"小组件专属设计画布"机制），
没有重新发明。

## 一、个人信息模块：紧凑纵向卡片

`src/templates.ts` 新增 `buildProfileCompactTemplate()`，独立一套坐标
（不复用横向版 `buildProfileTemplate` 的坐标算式）：圆形头像居中
（`imageShape:'circle'`，占位色块而非任何生成的人脸图像——用户要求先占位，
后续自己换真实照片），姓名/英文名/一句话定位居下，位置和联系方式收成一段
文字。原来画在这个模块里的三年成绩图表（`DegreeSection`）**整个移出去**，
见下一节。

配套新增 `PROFILE_COMPACT_DESIGN_WIDTH/HEIGHT = 300x320`（`getDesignSize`
按 `contentKind==='profile' && templateId==='compact'` 分发到这一档，没写
`templateId` 的老配置仍回退到原来的 440x260 横版，向后兼容）。网格占位从
原来的 `w:6` 降到 `w:5`（约 370px，24 列网格粒度下离参考图给的
"300-340px"最近的一档；`toBoardLayout` 里给紧凑档 profile 单独放宽了
`minW:5/maxW:8`，不跟标准模块共用 `minW:6` 下限——那条下限会强迫这张卡
比自己的设计宽度还宽，内容被迫居左、右边空一大块）。

## 二、教育经历/工作经历：保留全部信息，新增 logo + 详情跳转

**不是精简，是在现有字段基础上新增两个元素**——`templates.ts` 的
`buildEducationTemplate`/`buildExperienceTemplate` 都加了一个左侧 logo
（`imageEl` + `imageShape:'circle'`，56x56，裁切/替换逻辑跟头像共用同一个
`EditableImage` 组件，圆形只是占位块的默认视觉提示，真实图片是否圆形取决
于用户上传时选没选圆形裁切），标题/周期/角色三行相应右移让出 logo 位置，
`highlight`/`description` 这些本来就占满整行宽度的字段不受影响。两个模板
一个字段都没删，画布尺寸也没变（还是 440x260，logo 是在已有空间里挤出
位置，不是新增画布高度）。

"查看成绩详情 →" / "查看详情 →" 按钮复用 `GridCanvasModule.tsx` 里项目
卡片已有的"查看项目详情 →"渲染逻辑——把原来项目专属的 `detailSlug: string
| null` 泛化成 `detail: { href, label } | null`，`App.tsx` 新增
`detailFor(mod, profileData)` 按 `contentKind` 分流：项目查
`PROJECT_ID_TO_SLUG`；教育经历只有配了 `profile.degree` 数据才显示
入口（没数据链过去也是空的，不如不显示，跟图片"没有内容不显示"是同一个
原则）；工作经历查新增的 `src/experienceDetail.ts`（`EXPERIENCE_ID_TO_SLUG`，
跟 `projectDetail.ts` 的 `PROJECT_ID_TO_SLUG` 同一个模式）。

## 三、两个新详情页：/grades 与 /experience/:slug

`src/router.ts` 新增 `isGradesRoute()`（固定单页，不用 slug 匹配）和
`matchExperienceSlug()`（结构上跟 `matchProjectSlug` 一致，为以后可能不止
一段实习经历留出扩展空间）。

**"复用 DetailSection 组件"落地成 `src/components/DetailShell.tsx`**：把
`ProjectDetailPage.tsx` 原来的外层"壳"（顶部常驻返回条 + 主题切换 + 编辑
齿轮 + 页脚备案号 + 正文排版宽度常量）拆出来，`SectionHeading`/`Body`/
`MetricsGrid` 三个排版基本件也一起拆出来给三类详情页共用。**没有强迫
成绩/实习详情页套用 `ProjectDetailData` 那套图片清单驱动的数据形状**——
成绩详情页没有首屏大图，实习详情页还没有任何素材，硬套只会创造一堆没用
的字段。`ProjectDetailPage.tsx` 本身重构成基于 `DetailShell` 拼装，验证过
没有回归（`/projects/stm32-outdoor` 照常渲染，标题/meta 正确）。

- **`GradesPage.tsx`**：标题 + `degree.summary` + `MetricsGrid`（学位等级/
  总评分/一等学位线，复用项目详情页同一个数据条组件）+ 图表区（原地搬运
  `DegreeSection.tsx`，这个组件本身一个字段没改——它早就是自包含的独立
  Stage，吃 `degree`+`scale` 两个 prop，不依赖 `CanvasModule` 的
  `elements[]` 系统，搬到普通 DOM 页面里直接能用）+ 学位说明文字。图表
  区域自己起了一个 `ResizeObserver` 算 `scale`（允许放大到 1.5 倍——独立
  页面比小小的模块卡片有更多横向空间，`DegreeSection` 本身的 `scale` 没有
  "只缩小不放大"的限制，那条限制只在 `canvasModuleUtils.ts` 的
  `computeScale` 里，是给自由画布模块用的，这里不适用）。没有 `degree`
  数据时显示"暂无成绩详情"，不是白屏或假数据。
- **`ExperienceDetailPage.tsx`**：只搭架子。标题/职位/时间段是
  content.json 里的真实字段，正文详情区是一句"详情内容正在整理中。"
  的占位说明——**没有编造实习经历的具体内容**，这是任务里明确的约束。
  以后往这填内容时，`experience` prop 就是 content.json 里对应的那条
  记录，直接读它的字段替换掉占位 `Body` 即可；如果要图片/更丰富排版，
  参考 `ProjectDetailPage.tsx` 的 `Section`/`DetailSection` 写法，这个
  文件目前故意没引入图片清单机制（还没有图可放）。

## 四、区块标题条：静态网格项 + contentKind 现查，不建分组数据模型

"教育经历"/"project"/"工作经历"三条标题（`SectionHeader.tsx`）**没有**
进 `layoutModules`/`content.json`——它们是渲染时按固定网格坐标算出来的
装饰性表头，不参与"导出配置"/回收箱。这是权衡后的取舍，不是漏做：

- 引入一个新的 `contentKind: 'section'` 需要连带改
  `resolveSeed`/`labelFor`/`contentListKey`/回收箱/回复/彻底删除/
  `configSchema.ts` 校验……一整条链路都要为一个纯装饰性表头多分支一次，
  代价跟收益不成比例。
- `App.tsx` 新增 `SECTION_HEADERS` 常量（写死的 x/y/w，对应默认布局里
  三组内容各自的起始行）+ `withSectionHeaders()` 把它们追加进
  `toBoardLayout()` 算出来的坐标数组，渲染成 react-grid-layout 的
  `static: true` 网格项——占着 24 列坐标系里的位置，但不能被拖拽/缩放。
- **"+"按钮**直接调用已有的 `handleAddModule(kind, 'standard')`；
  **"✎"按钮**新增 `activateModuleByKind(kind)`：按 `contentKind` 现查
  `layoutModules`（排序取最靠前的一个），不是记着某个固定 moduleId——
  哪怕用户已经把模块拖得东一个西一个，这个按钮依然能找到"当前真实存在
  的第一个同类模块"并打开它的编辑器。**标题条本身的位置是写死的，不会
  跟着用户后续拖动重新计算**——这是唯一说明书里承认的局限：如果用户把
  某个分组的模块拖得面目全非，标题条可能不再准确贴合，需要自己挪动。
  动态按实际内容分布重算标题位置，需要先解决"归属关系不唯一"这个更难的
  问题（拖散的模块该算哪个分组？），超出这轮任务范围。
- 两个"+"/"✎"图标**只在编辑模式渲染**（不是 CSS 隐藏，是根本不出现在
  DOM/React 树里），复用组件已有的 `isEditMode` prop，没有新开关；标题
  文字本身访客和编辑模式都显示。
- **只在 xl（24 列宽屏）断点生效**：`buildStackedLayout`（lg/md/sm 用的
  那套通用两两配对堆叠算法）不知道"分组"这回事，要让它也支持标题条需要
  把分组语义下沉到那套算法里，成本明显更高。这跟站点已经确立的"xl 是
  唯一的差异化宽屏版式，lg/md/sm 走通用派生堆叠"这条设计语言是一致的，
  不是这轮新引入的不一致（AGENTS.md 里"宽屏(>=1760px)使用24列...普通
  桌面维持12列双栏"那条本来就是这么写的）。

## 五、"列吸附"：跳过，成本明显偏高

任务里给了"成本不高就顺手做"的口子。评估下来跳过：现有对齐吸附
（`alignmentGuides.ts`）针对的是画布内部**元素**互相吸附，网格**模块**
的拖拽是 react-grid-layout 自己接管的（`preventCollision` + 网格量化，
本来就有隐式的"整数列宽"吸附），要做"拖到左列自动对齐到 x:0-4、拖到
右列自动对齐到 x:6-17"这种语义化吸附，得在 `handleLayoutChange` 里加一层
"识别当前是在哪个逻辑列、snap 到那一列的起始 x"的判断——不难但也不是
顺手的事，而且跟第四节"标题条位置写死"是同一类问题的两面（都要先回答
"这个模块属于哪个分组"），决定不在这轮里勉强凑一个简化版本。

## 六、新增两种小组件：日历、时钟

审查过现有 14 种小组件（第十六轮那批），确认"日历"和"时钟"都不存在，
是纯新增。参考用户给的截图**只借鉴"紧凑月视图/指针时钟"这个结构**，配色
和具体 UI 是原创，不照抄那张图（那是另一个网站的资产，截图本身是浅蓝
渐变主题，跟本站深色玻璃拟态主题冲突）。

- **`src/components/CalendarWidget.tsx`**：真实当前月份 + 当前日期高亮
  （`new Date()`，不接真实日程数据，纯展示）。
- **`src/components/ClockWidget.tsx`**：指针式模拟时钟，`setInterval`
  每秒真实走动——成本很低（只驱动这一个小组件自己的 SVG 重绘，不涉及
  Konva/画布重排），比静态展示更有"活的小组件"的观感，用户给的口子里
  "实时或静态由你判断成本后决定"，选了实时版。

两者都跟 `TravelRouteWidget.tsx`（第十六轮）同一个技术选型：纯 SVG，
不是 Konva 自由画布元素——不需要拖拽/缩放这些能力，直接用 `var()` 引用
CSS 令牌。`templates.ts` 的 `buildWidgetTemplate` 给这两种 `templateId`
返回空的 `elements[]`（同 travel-map），`CanvasModule.tsx` 按
`isCalendarWidget`/`isClockWidget` 条件渲染，叠在 Stage 上层，跟旅行
航迹是同一套接线方式。

**用户可配置强调色**，参照的正是用户举例的那个模式（图片形状/透明度是
怎么做成可调的）——`ContentItemSeed` 新增可选字段 `accentColor?: string`
（十六进制颜色值，语义跟 `CanvasElement.color` 完全一致："字段存不存在"
本身就是"用户有没有显式指定过"的标记，不存在就跟随主题的 `--accent`）。
`ModuleEditorPanel.tsx` 的外置编辑器新增"外观颜色"区块（一个
`<input type="color">` + 一个"跟随主题"重置按钮），只在选中日历或时钟
小组件时渲染，走的是跟"航迹数据"表单一模一样的"按 templateId 门控、
门控不过就不渲染"模式（`App.tsx` 新增 `activeAccentColor`/
`handleAccentColorChange`，直接对照 `activeTravelRoute`/
`handleTravelChange` 写的）。`configSchema.ts` 相应补了
`accentColor` 字段的读取/归一化（不校验是不是合法颜色格式——写坏了
浏览器自己会忽略无效 CSS 颜色，不会崩，校验的收益跟复杂度不成比例）。

## 七、一个排查花了较长时间但结论是"测试环境限制"的插曲

访客模式在浏览器自动化里用 `resize_window` 改变视口后直接量坐标，量出来
的是 12 列两两配对堆叠（`buildStackedLayout`）的结果，而不是预期的 24 列
两栏布局，一度怀疑是我新代码的断点判断有 bug。追到
`node_modules/react-grid-layout/build/components/WidthProvider.js` 源码
确认：它的初始 `state.width` **硬编码成 1280**，只有 `ResizeObserver`
真正投递过一次回调才会更新——而这个环境里 `document.hidden` 持续为
`true`（Browser 面板本身没有被显示/合成，这次会话开头 `screenshot` 工具
报错"the Browser pane is not displayed, so the page is not compositing
frames"已经提示过这一点），跟 `CanvasModule.tsx` 顶部注释里记录过的
"RO 在 `document.hidden` 页面里可能 30 秒不投递首帧回调"是同一类环境
限制，不是这次新代码引入的问题。**用编辑模式（`breakpoints={xl:0}`，
唯一阈值 0，任何宽度包括这个陈旧的 1280 都必然大于 0）绕开了这个限制**，
在编辑模式下验证到的两栏布局、区块标题对齐、`+`/`✎` 按钮全部正确
（见"验证结果"）。访客模式下的宽屏两栏布局本身也确认过是对的——用生产
预览（`vite preview`，非 dev/HMR）在视口 1850px+ 时同样测到了正确的
24 列两栏结果，只是需要视口明显宽于我最初以为的 ~1730px 阈值（`gridW`
需要 ≥ 1800px 左右，具体数字受这台自动化环境的 47px 页面内边距+滚动条
换算影响，不是一个需要改代码的发现，只是记录下来避免以后重复排查同一件
事）。

顺带一个真实 bug 是在这个过程中发现并修复的：`activeBreakpoint` 这个
新增的 React state 最初默认值写死成 `'xl'`，只有 `onBreakpointChange`
回调触发后才会纠正——如果访客首屏落在 lg/md/sm 断点、而回调因为上述
环境限制迟迟不来（或者哪怕是正常浏览器里"回调总要等一拍"这件事本身），
区块标题条会在没有对应坐标的断点下被 react-grid-layout 的兜底逻辑摆到
奇怪的位置（实测确认过，见下）。改成用 `window.innerWidth` 现算一次初始
断点（`resolveBreakpointFromWidth`，同一套 `GRID_BREAKPOINTS` 阈值），
首帧就是准的，不需要等回调——这条修复对真实用户也有意义，不只是为了
过自动化测试。

## 验证结果

- `npm run build`（`tsc -b && vite build`）、`npm run lint`（oxlint）均
  通过，lint 只剩两条跟本轮无关的既有警告。
- **编辑模式，生产预览（`vite preview`，规避 dev/HMR 缓存问题）**：清空
  本机草稿后核对 7 个真实模块 + 3 条区块标题的 `react-grid-layout`
  内联 `transform` 原始值（不用 `getBoundingClientRect()`——这台环境
  `document.hidden` 时它不可信，SESSION_SUMMARY_9 的方法论笔记已经记过
  这条，这次沿用）：个人信息 255px 宽（比教育经历/项目卡片的 308px
  明显窄，紧凑纵向卡片生效）；教育经历卡片紧贴在"教育经历"标题正下方
  （y=60 vs 标题 y=10，标题高度 40+margin 10 刚好接上）；4 张项目卡两两
  成对（种草机+ROS2 一排，STM32+C# 一排）；"project"标题紧贴项目行
  上方；工作经历卡片紧贴"工作经历"标题下方。
- **区块标题按钮**：点击"编辑教育经历"（✎）后，教育经历卡片获得
  `ring-accent` 选中框、"移到回收箱"按钮出现——确认 `activateModuleByKind`
  正确定位到当前真实存在的模块并打开了它的外置编辑器；点击"新增project"
  （+）后模块列表从 7 个变成 8 个，新的"项目：新项目"出现——确认走的是
  跟素材库按钮同一条 `handleAddModule` 路径。
- **访客模式，无任何编辑图标**：`get_page_text` 确认三条标题文字（"教育
  经历"/"project"/"工作经历"）本身正常显示，附近没有任何 `+`/`✎`
  相关文本或可点击元素——是根本没渲染，不是 CSS 隐藏（对照编辑模式下
  同一批文本，`+`/`✎` 两个符号确实出现在标题右侧）。
- **Logo 圆形裁切位（教育/工作经历）**：跟头像走同一个 `EditableImage`
  组件，像素采样验证——教育经历模块的 logo 占位块中心采样到实心
  `placeholderFill` 色，56x56 方框左上角（(22,16) 设计坐标）采样到完全
  透明 `rgba(0,0,0,0)`，确认渲染的是真圆形而不是方形贴圆角效果，跟第
  十六轮验证图片小组件头像用的是同一套方法。
- **深浅主题**：个人信息紧凑卡片的圆形头像占位块——深色主题下中心色和
  浅色主题下中心色都精确采样到对应主题的 `--canvas-placeholder-fill`
  值，头像的圆形裁切（四角透明）在两套主题下结论一致。
- **画布尺寸即"个人信息卡片确实变紧凑"**：像素级确认 Konva Stage 精确是
  300x320（`PROFILE_COMPACT_DESIGN_WIDTH/HEIGHT`），不是被压缩显示的
  440x260。
- **375px 窄屏**：`vite preview` 生产模式下访问首页，`get_page_text`
  确认单列纵向堆叠、7 个真实模块内容完整、无控制台报错；窄屏本来就不
  渲染区块标题（第四节最后一条，设计边界内）。
- **`/grades`**：独立访问不白屏，标签页标题正确显示"成绩详情 -
  赵柏闻的作品集"（`applyPageMeta` 生效），数据条（学位等级/总评分/
  一等学位线）、图表（Konva Stage 精确 440x190 原生尺寸）、说明文字
  全部正常渲染，无控制台报错；教育经历卡片上的"查看成绩详情 →"链接
  跳转到这里。
- **`/experience/jingjia-micro`**：独立访问不白屏，标签页标题"景嘉微
  电子 - 赵柏闻的作品集"，标题/职位是 content.json 里的真实字段，正文
  区显示"详情内容正在整理中。"占位说明，无控制台报错；工作经历卡片上的
  "查看详情 →"链接跳转到这里。
- **回归检查**：`/projects/stm32-outdoor`（项目详情页，`DetailShell`
  重构后）照常渲染、标题/SEO meta 正确，确认拆分公共外壳没有破坏原有
  详情页。
- **日历/时钟小组件**：双击素材库对应按钮加到画布后，`aria-label` 精确
  读到"日历：2026 年 8 月，今天是 19 日"（真实当前日期，不是写死的
  占位数据）和"当前时间：17:11:49"（真实当前时间）；日历 `<text>` 元素
  数量（39，标题+7 个星期标签+31 天数字，跟 2026 年 8 月的实际天数对得
  上）、时钟 `<line>` 元素数量（15，12 个刻度+3 根指针）都跟设计吻合。
  外观颜色：打开外置编辑器的"外观颜色"区块，把颜色改成 `#e91e63` 后，
  日历"今天"那个高亮圆点的 `fill` 属性精确变成 `#e91e63`；没有手动设置
  颜色的时钟组件，二级指针和中心圆点的 `stroke`/`fill` 精确是
  `var(--accent)`（字符串本身，因为这是普通 SVG 不是 Konva，浏览器自己
  解析这个 CSS 变量，不需要跟画布内容一样手动 resolve）——跟随主题和
  用户指定两条路径都验证过。

## 没有做的事 / 留给用户的判断

- 没有实现"列吸附"（第五节），保持现有自由拖拽逻辑。
- 没有让区块标题条跟随用户拖动后的实际模块分布动态重新定位（第四节），
  用户大幅调整默认布局后可能需要自己挪动/隐藏标题条。
- 实习经历详情页只有架子和真实的标题/职位字段，没有编造任何详情正文
  （任务明确要求），需要用户后续提供素材。
- 访客模式区块标题的宽屏两栏效果，理论上已经跟第十六轮的小组件体系和
  这一轮的两栏布局共存不冲突，但受限于第七节提到的自动化环境限制，没能
  在真正的访客宽屏视口下用截图确认最终观感——数值验证（DOM 结构、内联
  坐标、像素采样）已经做到位，如实说明这一点，不用截图冒充验证过。

---

# 第十六次会话总结 —— 小组件视觉体系重做

用户对上一轮（Codex）做的"小组件库"不满意，要求审查现状并重做，具体四项：
清理画布上的占位测试卡片、给 14 种小组件各自设计紧凑视觉、把"我的航迹"从
抽象地图改成横向路线时间线、排查并修复"新增与回收"面板的缩放 bug。

## 一、占位卡片清理：没有可清理的东西

`git pull` 之后核对 `config/content.json`/`config/layout.json`（仓库里真正
生效的配置），只有 7 个模块，全部是真实内容（个人信息 + 4 个项目 +
教育经历 + 实习经历），`widgets` 数组是空的，仓库里全文搜索
"新项目"/"在外置编辑器中完善这段摘要"这类模板占位文案也只在
`src/App.tsx`/`src/widgetTemplates.ts` 的代码里（模板本身），不在任何数据
文件里。本地起 `/edit` 复核过一遍，画布上同样只有这 7 个真实模块。

结论：占位卡片只可能存在于用户自己浏览器的本机编辑草稿
（`localStorage`，key `portfolio-config-draft-v1`，见 `src/App.tsx` 的
`loadLocalDraft`/`saveLocalDraft`），这份数据不在仓库里，我这边的沙箱
浏览器看不到。跟用户确认后，由用户自己在自己的浏览器里清掉这份草稿，
本轮不需要改代码。

## 二、14 种小组件的紧凑视觉重做

### 现状问题：不只是"不好看"，是两个真 bug

审查 `src/templates.ts` 的 `buildWidgetTemplate` 时发现，"分组卡片墙"/
"兴趣标签"/"坐标位置"这三种小组件当初写的彩色底色是 **`rgba(59,130,246,
0.18)` 这样的字面颜色值**，直接违反 CLAUDE.md"画布颜色只能走
`canvasTheme.ts` 解析出的令牌"这条规则——深色模式下这三种小组件的底色
不会跟着主题变。更严重的是：**这几个字面颜色值当时根本没有对应的渲染
代码**——`backgroundColor` 字段虽然定义在 `CanvasElement` 里，但
`EditableText.tsx` 里其实是渲染的（`element.backgroundColor && <Rect
fill={element.backgroundColor} cornerRadius={10} />`），所以颜色本身是画
出来了，只是硬编码、不跟随主题。另外"兴趣标签"和"分组卡片墙"两处的具体
标签文字是**代码里硬编码的固定数组**，完全没有读 `seed.oneLiner`——用户
在外置编辑器改了文字，画布上的标签根本不会变，这是一个真实的功能性
bug，不只是视觉问题。

### 设计方向：每种类型一个"formula"，不是共用外壳套文字

参考用户给的截图，只借鉴"结构逻辑"（头像用圆形、标签用彩色胶囊、统计用
可视化图形、链接用图标方块），配色仍然走本站已有的深色玻璃拟态令牌体系，
不引入任何新色相：

- 新增 `resolveChipFill()`（`src/canvasTheme.ts`）：`backgroundColor` 字段
  除了兼容字面颜色值，现在也接受三个语义关键字 `chip-soft`（映射到已有的
  `--accent-soft-bg`）/`chip-neutral`（映射到已有的 `--bg-elevated`）/
  `chip-strong`（映射到 `chartAccent`，也就是 `--accent`）。三个都是复用
  现成令牌，没有新增任何 CSS 颜色值。深浅主题下用像素采样实测过（见下面
  "验证结果"），取值精确对应对应主题的令牌十六进制值。
- `CanvasElement` 新增两个可选字段：`cornerRadius`（文字色块的圆角半径，
  不写时回退到原来的 10，模板可以传 `height/2` 做成两端全圆的胶囊或圆点/
  圆形指示灯）、`imageShape: 'circle'`（图片元素的占位色块按外接圆画）。
  两者都是纯新增的可选字段，历史数据不需要迁移。
- `src/templates.ts` 新增三个可复用的排版基本件：
  - `layoutChipRow()`——量出每条文字的实际像素宽度（复用已有的
    `measureTextWidth`）决定胶囊宽度，超出 maxWidth 自动换行，奇偶交替
    `chip-soft`/`chip-neutral` 两档底色制造节奏感。**技能标签/兴趣标签/
    链接入口/联系方式/坐标位置/分组卡片墙**六种小组件的"一排彩色胶囊"或
    "图标方块阵列"外观都是它铺的，不再各写各的固定坐标。
  - `buildTimelineNodes()`——一根细竖线串起几个圆点，圆点右侧接一行文字，
    "迷你时间线"用它，取代原来夹在一起的整段文字。
  - `parsePercentage()`——从"目标进度"的 `highlight` 文本里提取
    0~100 的数字，"目标进度"现在是**真正按百分比画的圆角进度条**（轨道
    `chip-neutral` + 填充 `chip-strong`，宽度精确等于 `百分比/100 *
    轨道宽度`），不再是用户自己敲对齐的 ASCII 方块字符
    `████████░░`。
  - 便签/引用语加了一条左侧实心色条（"便条/卡片"的视觉身份标记）；数字
    统计加了一条装饰性强调色下划线；当前状态加了一个实心圆点"状态灯"；
    图片卡片改成 `imageShape: 'circle'` 的圆形头像 + 姓名/一句话。

### 小组件默认尺寸真的变小了：给了自己的设计画布，不是共用大卡片的坐标系再缩小

这是本轮最大的架构判断。原来的实现里，**全站只有一个 440x260 的设计
画布常量**（`CANVAS_DESIGN_WIDTH/HEIGHT`），小组件虽然网格占位只有
3 列（远小于标准模块的 6 列），但 Konva Stage 仍然按 440x260 渲染，
只是外层用 `transform: scale()` 整体缩小显示——等于"跟项目卡片用同一份
坐标系，只是显示的时候被压扁"，3 列宽度下 scale 只有约 0.5，20px 的字号
会被压成 10px，这正是用户说的"看起来和项目展示卡片一样，失去了小组件
应有的紧凑感"的根本原因，不只是配色问题。

改法：`src/templates.ts` 新增 `getDesignSize(contentKind, templateId)`，
按内容类型分发到三档设计画布——`profile`/`project`/`education`/
`experience` 四种标准模块继续用原来的 440x260（零改动、零回归风险）；
小组件默认档 `WIDGET_DESIGN_WIDTH/HEIGHT = 200x170`（对应默认 3 列网格
宽度实测出来的可用像素）；"分组卡片墙"宽档 `WIDGET_WIDE_* = 280x170`
（对应默认 4 列）；"旅行航迹"独立一档 `WIDGET_TRAVEL_* = 400x140`（对应
默认 6 列，见下一节）。`CanvasModule.tsx` 原来直接 import 那个全局常量的
地方（`stageSize`、`computeScale()`、`findNonOverlappingPosition()`）全部
改成读这个函数算出来的尺寸；`canvasModuleUtils.ts` 里 `computeScale`/
`wrapWithinCanvas`/`findNonOverlappingPosition` 也相应改成接收
`designWidth/Height` 参数，不再假设全站只有一份画布尺寸。这条链路已经
在浏览器里用像素级采样验证过（见"验证结果"），小组件现在是"本来就设计
成这么小"，不是被硬缩小的。

配套地，`App.tsx` 的 `handleAddModule` 也把小组件默认网格尺寸从"3 或 6
两档"细化成"3/4/6 三档"，跟上面三档设计画布一一对应；`moduleRegistry.ts`
本身不用改（`minW: 6` 是标准模块的下限，小组件的 `minW: 3`/`minH: 4`
本来就是在 `App.tsx` 的 `toBoardLayout()` 里单独覆盖的，第十二轮已经这样
做了）。

### 素材库预览：不再是统一占位外观

`ModuleEditorPanel.tsx` 新增 `WidgetPreview` 组件，14 个小组件按钮各自
渲染一个简化 CSS 图形预览（胶囊行/进度条/时间线圆点/圆形头像/分组色块…），
颜色全部走 `bg-accent-soft`/`bg-elevated`/`bg-accent` 这几个已经映射到
CSS 令牌的 Tailwind class，跟画布内实际渲染用的是同一套色阶逻辑，不是
另起一套装饰色。没有为 14 个按钮各挂一个真实 Konva Stage（太重，没必要）。

## 三、"我的航迹"：从抽象地图改成横向路线时间线

原实现是一张抽象多边形"大陆轮廓"配散点，用户反馈"抽象、不清楚、观感不
佳"。这个组件的信息本质是**一段路线**，不需要地理还原精度，用户已经明确
建议了方向（横向节点时间线），所以没有再单独出两个方案让用户选——直接
按建议重做，理由跟用户给的一致，这里不重复。

`src/components/TravelRouteWidget.tsx` 整个重写：

- 上半部分：一条虚线串起路线节点（`routeStops`），每个节点是"图标（国旗
  emoji，找不到对应的用通用 📍）+ 地点名"，节点之间用 ✈ 示意航段——这是
  用户建议的"时间线的横向变体"。
- 下半部分：`visitedPlaces`（原来地图上的散点数据，18 个"已去过的地点"）
  没有丢弃，改成跟技能标签同一套彩色胶囊行视觉语言的"足迹标签云"，不再
  假装是地理坐标。用简单的流式布局（复用 `measureTextWidth`）按实际宽度
  换行，超出画布高度的直接不放，用一行"还有 N 个地点未显示"如实告知，
  不让 SVG 内容溢出画布。
- 颜色直接写 `var(--accent)`/`var(--accent-soft-bg)`/`var(--bg-elevated)`——
  这是普通 SVG/DOM 元素，不是 Konva，`var()` 本来就能用，不需要走
  `canvasTheme.ts` 那套手动解析（这一点原实现就是对的，延续下来）。
- 组件新增 `width`/`height` props，跟 `CanvasModule.tsx` 传下来的
  `getDesignSize()` 结果（400x140）保持一致，不再是写死的 440x218。

## 四、"面板缩放 bug"：没能复现，但顺带修好了一个真实存在的重叠问题

### 排查过程

先读代码：`ModuleEditorPanel.tsx` 里"新增与回收"素材库是 `position:
fixed` 的 `<aside>`，直接挂在 `App.tsx` 最外层 flex 容器下面，跟画布网格
是兄弟节点——不像 `ModalShell.tsx` 顶部注释记录过的那类问题（`fixed`
元素被祖先的 `backdrop-filter`/`transform` 劫持定位上下文）。逐层检查了
从这个 `<aside>` 到 `<body>` 的每一层祖先的 `transform`/`filter`/
`contain` 计算样式，全部是 `none`，确认它没有被嵌套在任何缩放容器里。

用浏览器工具做了两组实测（起本地 `/edit`，`javascript_tool` 直接读
`getBoundingClientRect()`，不是靠肉眼看截图）：

1. **窗口从 1600px 缩到 900px**（不叠加缩放）：素材库面板宽度全程保持
   352px（22rem），按钮保持 44px 高，没有缩小。
2. **`document.documentElement.style.zoom = '0.5'` 模拟真实浏览器 50%
   缩放**（在 900px 视口下测）：素材库面板从 352px 缩到 176px、按钮从
   44px 缩到 22px——但顶部工具栏按钮**同样**从 44px 缩到 22px，两者缩小
   比例完全一致。物理上"页面缩放"会等比缩放页面里的每一个元素，包括
   `position: fixed` 的节点，不存在"只缩一个不缩另一个"的可能，除非其中
   一个被排除在缩放范围之外——而当前代码里两者都在同一个缩放范围内。

结论：**在当前代码里没有复现出"面板缩小、工具栏不缩小"这个不对称现象**，
用户描述的现象可能来自更早的版本（这次会话本来就是"重做上一轮不满意的
实现"），或者本地浏览器缓存/环境差异，也可能是这次没能覆盖到的某种操作
路径。如实报告，请用户在这次改动部署后如果仍然能复现，补充具体触发步骤
（浏览器/操作系统缩放设置、具体点击顺序）。

### 顺带发现并修复的真实 bug：右侧模块的编辑浮层会盖住素材库

验证过程中发现：双击画布右侧的模块后，跟随模块出现的"正在编辑"浮层
（`ModuleEditorPanel.tsx` 里另一个 `fixed` 元素，宽 336px）计算自己的
`left` 坐标时只跟纯视口宽度比较，没有扣除"新增与回收"素材库占用的右侧
约 368px（`right-4` + `w-[min(22rem,...)]`）。模块靠近右边缘时，算出来的
浮层会直接叠在素材库上面，挡住底下的小组件按钮，双击操作变得点不到。
这是一个真实存在的、跟"面板可操作性"直接相关的 bug（虽然表现形式不是
用户描述的"缩放"），顺手修了：给浮层的 `left` 计算加了一个基于素材库预留
宽度的硬性 clamp，浮层的右边缘永远不会超过素材库左边缘往左 12px，结构性
保证不会重叠（不是针对某个具体场景微调坐标）。

## 验证结果

- `npm run build`（`tsc -b && vite build`）、`npm run lint`（oxlint）均
  通过，lint 只剩两条跟本轮改动无关的既有警告
  （`canvasElementHooks.ts` 的 `exhaustive-deps`）。
- **深浅主题下逐组件核对，用像素采样而不是肉眼看截图**（这次会话的浏览器
  面板没有开启画面合成，截图功能不可用，如实改用数值验证）：本地起
  `/edit`，依次把 13/14 种小组件双击加到画布上，用
  `canvas.getContext('2d').getImageData()` 直接读 Konva 画出来的像素：
  - 技能标签：胶囊行两个色块分别精确采样到 `rgb(28,43,69)`（深色主题
    `--accent-soft-bg`）和 `rgb(35,40,48)`（深色 `--bg-elevated`）；切到
    浅色主题后同一位置精确变成 `rgb(239,246,255)`/`rgb(243,244,246)`，
    正是浅色主题下的同两个令牌值——颜色确实跟着主题切换，不是写死的。
  - 目标进度：轨道全长 172px（design width 减两侧 margin），80% 默认值
    换算出的填充宽度理论值 137.6px；像素采样确认填充色（`rgb(29,78,
    216)` = 浅色 `--accent`）精确延伸到 x≈150-152 才过渡成轨道色
    （`rgb(243,244,246)` = 浅色 `--bg-elevated`），跟理论边界吻合。
  - 图片卡片：头像占位块的正方形四角采样到完全透明
    （`rgba(0,0,0,0)`），中心和上边缘中点采样到实心的
    `placeholderFill` 色——确认渲染的是真圆形，不是方形贴了个圆角文字
    效果。
  - 分组卡片墙：画布尺寸精确读到 280x170（`WIDGET_WIDE_DESIGN_*`），三个
    分格色块采样确认是 soft/neutral/soft 交替。
  - 便签：左侧色条采样到 `rgb(29,78,216)`（浅色 `--accent`）。
  - 旅行航迹：DOM 里读到的 `<svg viewBox>` 精确是 `"0 0 400 140"`
    （`WIDGET_TRAVEL_DESIGN_*`），4 个路线节点（长沙→阿联酋→英国→长沙）
    带国旗/📍图标和 ✈ 连接符全部生成，18 个足迹标签里能放下的部分生成了
    对应的 `<rect>`/`<text>`。
  - 其余小组件（数字统计/迷你时间线/引用语/当前状态/坐标位置/联系我/
    兴趣爱好）逐个双击加到画布确认能正常创建、无渲染报错、模块列表里
    标题正确反映各自的种子数据。
- **画布尺寸即"默认足够小"这条要求**：技能标签等标准小组件的 Konva
  Stage 实测精确是 200x170（不是被压缩显示的结果——canvas 的
  `width`/`height` 属性和 CSS 尺寸完全一致，即 scale=1，原生大小），
  对应的网格占位实测 208x240px（远小于一张标准项目卡片）。
- **面板操作性数值验证**（浏览器面板本身不可用于截图，用
  `getBoundingClientRect()` 数值验证）：见上面第四节，900px 视口/50% 页面
  缩放下素材库面板按钮尺寸跟顶部工具栏按钮尺寸按同一比例变化，浏览器
  真实缩放场景下两者操作性一致下降，不存在其中一个可点、另一个不可点
  的情况。修复重叠 bug 之后，双击右侧模块不再挡住素材库按钮
  （`getBoundingClientRect()` 确认两个 `<aside>` 的矩形不再相交）。
- **占位测试卡片清理**：确认仓库配置文件里没有任何占位卡片需要清理，
  当前 7 个真实模块（个人信息、种草机、ROS2 仓储机器人、STM32 户外安全
  系统、C# 测试数据分析系统、教育经历、实习经历）逐一核对无遗漏。

## 没有做的事 / 留给用户的判断

- 没有清理任何本机 localStorage 草稿——那份数据在用户自己的浏览器里，
  这边看不到也动不了，需要用户自己按第一节的方式清掉。
- 没有强行"复现并修复"用户描述的面板缩放现象——如实报告了排查结论
  （在当前代码里找不到这个不对称行为的成因），而不是随便改一个地方然后
  声称"修好了"。如果部署后仍然能复现，需要用户提供更具体的触发条件。

---

# 第十三次会话总结 —— 跟随模块的编辑器、拖放素材与旅行航迹

- 编辑器改为“右侧素材库 + 模块上下文浮层”：右侧固定保留新增与回收；只有双击模块才打开对应编辑器，浮层取模块真实 DOM 位置并在拖动时跟随。
- 新增/小组件条目可通过 HTML5 拖放精确放到 24 列画板的目标坐标；保留双击素材作为无鼠标拖放时的备用新增方式。
- 在原有 10 种组件外新增分组卡片墙、兴趣标签、坐标位置和旅行航迹，共 14 种。前 3 种使用带蓝/青/紫低饱和色块的可编辑 Konva 文字组件，颜色与现有主题强调色体系协调。
- 旅行航迹为主题适配 SVG，不加载第三方地图服务；默认包含“长沙 → 阿联酋 → 英国 → 长沙”的往返航线，以及用户给出的英国、马来西亚、国内城市、港澳和阿联酋足迹。双击该组件后可编辑路线和地点列表，SVG 即时重绘。
- `npm run build` 通过。浏览器自动控制仍受本机 RPC 策略阻止，未声称完成实际拖放截图验证。

# 第十二次会话总结 —— 固定编辑坐标与 10 种小组件

- 修复编辑页在浏览器缩放跨断点后模块位置“回去”的问题：`/edit` 现在始终使用 24 列固定坐标，不再根据容器宽度切换 xl/lg/md 布局。窗口缩放只缩放显示，已移动模块的 x/y/w/h 不变。
- 编辑状态增加 250ms 防抖自动保存：模块移动、整体缩放、画布文字/图片修改、回收箱和背景变化都会写入本机草稿；刷新或保存退出后仍能恢复。正式上线仍需导出三份配置并重新部署。
- 新增正式 `widget` 内容类型和 `content.json.widgets` 数组，完整接入校验、回收箱、永久删除、导出和恢复。
- 小组件库共 10 种：便签、链接入口、技能标签、数字统计、迷你时间线、引用语、联系方式、图片卡片、目标进度、当前状态。默认宽 3 列、高 5 行，仍使用 Konva 自由画布编辑。
- `npm run build` 通过；本地 `/edit` 返回 HTTP 200，生产 bundle 中已核对包含全部 10 个小组件。浏览器控制仍被本机受信任 RPC 路径策略阻止，未声称完成实际拖拽截图验证。

# 第十一次会话总结 —— 宽屏洞洞板与模块模板扩展

- 首页编辑画板从 960px / 12 列提升为最大 1840px / 24 列；约 1760px 以上可让四张标准模块并排，普通桌面自动保持两列，平板和手机单列，避免缩小画布内容或制造卡片内部滚动。
- `layout.json` 升到版本 2。历史 12 列布局会按阅读顺序一次性迁移到四列洞洞板；新配置已采用 24 列坐标。
- 右下角缩放热区从默认 20px 放大为高对比度蓝色 38px 控制点；模块仍只能从顶部 `⠿` 手柄拖动，以免画布编辑手势与网格移动冲突。
- 新增可选模板：项目标准/展示/极简、教育标准/时间线、经历标准/案例；外置编辑器新增选中文字字号控制。模板只改变初始画布骨架，不改写用户内容。
- `npm run build` 已通过。浏览器自动化连接仍被运行环境的本机 RPC 权限阻断，因此本轮未伪造截图或手感验证；应在实际浏览器以 1920px 以上宽度打开 `/edit` 复核拖拽和缩放。

# 第十次会话总结 —— 外置模块编辑器、回收箱与模板化新增

## 本轮完成

- 编辑工具从每张卡片内部迁出到右下角的统一模块编辑器。中央区域保留访客
  真实预览；点选模块后，外置面板提供添加文字/图片、删除选中元素、撤销/重做。
- 首页模块删除改为回收箱：先仅从布局移除，保留内容与尺寸；可恢复。回收箱的
  “彻底删除”才会移除项目、教育或经历的数据，个人信息模块不可彻底删除。
- 新增模块改为按通用模板创建空白项目/教育/经历；当前提供标准信息卡、项目展示卡、
  教育经历卡、职业经历卡。AI 生成二级文案保留为后续接 API/服务端的扩展点，
  纯静态前端不伪造 AI 能力。
- 桌面模块恢复拖拽与四角缩放，但最小宽高提升至完整内容所需尺寸；移除模块内部
  滚动容器，项目“查看详情”改为卡片底部的明显按钮。

## 验证

- `npm run build` 通过。浏览器连接被当前运行环境的受信任代码路径限制阻止，
  未能生成实际截图；外置面板位置、不同视口是否遮挡内容、拖拽缩放手感仍需在
  本地浏览器按真实屏幕检查。

---

# 第九次会话总结 —— 受保护的编辑入口与访客界面收口

## 本轮完成

### 保存体验补充

- “保存并退出”不再无条件下载三份 JSON：改为先保存当前浏览器的本机预览草稿，
  弹层里的“同时下载三份配置文件”默认不勾选。返回访客页和刷新后，这台设备仍
  会显示刚编辑的背景和内容；勾选下载、替换 `config/` 并重新部署，才会同步给
  所有访客。
- 普通页面文字隐藏浏览器插入符浏览产生的假光标；真正的输入框/文本域仍显示
  光标。响应式网格和画布缩放使用更柔和的 ease-out 过渡，拖拽/手动缩放期间
  不添加滞后。

- 编辑入口从公开的 `?edit=1` 改为 `/edit`。首页与项目详情页均增加齿轮入口；
  齿轮使用正常页面跳转，确保生产环境请求会经过 Nginx Basic Auth，而不是被
  前端 History API 截获。
- 前端不保存、不校验编辑密码。`docs/DEPLOY.md` 给出服务器端密码文件的交互式
  创建步骤；密码或其明文不会进入仓库、前端包和环境文件。
- 编辑页顶部调整为“导出”和“保存并退出”：前者只下载配置，后者下载
  `profile.json`、`content.json`、`layout.json` 后回到访客首页。静态站点没有
  写回仓库的后端，因此下载后仍需人工替换 `config/` 并重新部署。
- 访客页面移除网格与画布的编辑虚线，帮助面板只显示实际可用的浏览操作；
  详情页也提供齿轮入口。同步更新 AGENTS、CLAUDE、双语 README、部署说明和人工
  验证清单。

## 验证结果与边界

- `npm run build` 通过。构建产物主 JS 为 609.51 kB（gzip 191.38 kB）；Vite 仅给出
  大于 600 kB 的常规拆包建议，不是构建失败。
- 生产预览下 `/`、`/edit`、`/projects/ros2-warehouse` 都返回 200，直接访问不会
  因静态路由回退而白屏。
- 本次运行环境的可视化浏览器连接被安全运行时阻止，无法截取真实浏览器画面或模拟
  Nginx 密码提示。因此齿轮点击、不同窗口宽度下的视觉排版、深浅主题对比与真实
  Basic Auth 弹窗仍需在部署服务器上按 `docs/MANUAL_TEST_CHECKLIST.md` 人工确认。
  本地 Vite 预览不会配置 Nginx Basic Auth，这是预期行为。

---

# 第八次会话总结 —— 夜间 12 轮无人值守开发

上一份总结改名保留为 [SESSION_SUMMARY_5.md](SESSION_SUMMARY_5.md)。本轮的
逐条进度锚点在 [docs/NIGHT_TASKLIST_08.md](docs/NIGHT_TASKLIST_08.md)，
项目整体状态见 [PROJECT_STATUS.md](PROJECT_STATUS.md)。

**改动前基准**：`npm run build` 通过，`index.js` 548.05 kB（gzip 168.39 kB），
`index.css` 24.69 kB（gzip 6.27 kB），起始 commit `8c66ca6`。

> **关于"验证"的说明**：本文档里凡是写"已修复/已实现"的，指的是代码层面
> 已处理且类型检查 + 生产构建通过。**视觉效果（颜色对比、布局是否被裁切、
> 动画是否流畅、星球好不好看）我没有眼睛，一律没有验证过**，全部列在每轮
> 的"待人工验证"里，需要你自己打开浏览器确认。

---

## 第一轮：修复裁切面板底部按钮显示不全

### 根因

面板外壳原来是 `flex max-h-[90vh] flex-col overflow-y-auto`——**同一个元素
既当 flex 列容器又当滚动容器**。flex 子项默认 `flex-shrink: 1`，视口一矮，
浏览器会先把各个子项压扁去凑 `max-height`；压完总高度正好等于容器高度，
滚动条根本不出现。而取景区域那个子项写死了内联 `height` 压不动，于是它把
后面的兄弟节点一路顶出面板下边界，底部的确认/取消按钮只剩上半截。

排查清单里预判的三个方向命中了第一个：**不是** `overflow:hidden` 裁掉的，
**也不是**写死了固定高度或 `100vh`，就是缺 `min-height: 0` 的那类经典
flex 坑（flex 子项的 `min-height` 初始值是 `auto` = 内容高度，不显式改成 0
就永远不肯收缩到内容高度以下，`overflow-y:auto` 也就永远不触发）。

### 做法

先做了清单里排在最后的 1-4（抽共用组件），因为它就是 1-1~1-3 的修复机制：
与其在裁切面板里单点改一次 flex 组合，不如把布局规范固化成一处实现。

- `src/index.css` 新增 `.overlay-scrim` / `.overlay-panel` / `.popover-panel` /
  `.overlay-head` / `.overlay-body` / `.overlay-foot`
- `src/components/ModalShell.tsx` 新增 `ModalShell`（居中模态框）+
  `PopoverShell`（锚定下拉面板）
- 底部按钮做成 `flex-shrink:0` 的**兄弟节点**而不是 `position: sticky`——
  它压根不在滚动容器里，天然不会被滚动内容盖住，比 sticky 少一类问题
- 高度上限 `min(90dvh, 900px)`，写了 vh 回退行（但 lightningcss 按
  browserslist 目标判定 dvh 已被支持，把回退行优化掉了，构建产物里只剩
  dvh 一行——2026 年这个支持度可以接受，如实记一笔）

### 全站弹层审计（1-3）结论

| 弹层 | 结论 |
|---|---|
| `ImageCropModal` 裁切面板 | 有问题，已修 |
| `BackgroundPicker` 更换背景面板 | **有同类问题，已修**。原来是裸 `absolute` div，完全没有高度上限和滚动容器，矮窗口下"动画"tab 的 6 个预设网格会顶出屏幕底部且滚不动 |
| 导出配置 | **没有弹窗**。`handleExportConfig` 直接触发三个文件下载，不存在需要修的面板（清单里提到它，这里如实记录结论） |
| `TextEditOverlay` | 贴在画布元素上的就地编辑层，不是模态框，不适用 |
| `window.confirm` / `window.alert` | 浏览器原生对话框，布局不归我们管 |

顺带修的一处：裁切取景框边长固定 360px，窄屏上比面板内容区还宽。加了
横向滚动，对齐用 `[justify-content:safe_center]`——普通 `center` 在内容
溢出时会把超出部分甩到滚动容器左边、滚都滚不回来，`safe` 关键字的含义
正是"放得下就居中，放不下就退回起始对齐"。

### 回归保护

本轮**没有触碰**四项既有资产中的任何一项：改动只在弹层外壳的 DOM 结构和
CSS，没有动 GIF 播放（`gifPlayback.ts` / `EditableImage.tsx`）、撤销重做
（`elementsHistory.ts`）、编辑/访客模式判定（`App.tsx` 的 `isEditMode`）、
导出链路（`handleExportConfig`）。裁切面板的几何计算（`imageCrop.ts`）和
顶点拖动逻辑一行没改，只换了外壳。

### 待人工验证

1. 把浏览器窗口竖着压扁到 600px 高，打开裁切面板（编辑模式 → 任意模块的
   图片元素 → 选一张静态图），确认底部"取消/确认裁切"两个按钮**完整可见
   且可点击**，中间区域出现滚动条。
2. 同样的矮窗口下打开"更换背景"面板，切到"动画"tab，确认 6 个预设能滚到、
   面板没有顶出屏幕。
3. 裁切面板的四种形状、90° 旋转、任意形状描点/拖顶点微调都过一遍，确认
   换外壳没有影响原有交互。

---

## 第二轮：星空背景的星球加表面纹理

新增 [src/planetTexture.ts](src/planetTexture.ts)（纯生成逻辑，跟 UI 解耦，
沿用 `imageCrop.ts` / `alignmentGuides.ts` 的组织方式），
`AnimatedBackground.tsx` 里新增 `PlanetSprite` 组件。星球从三个 CSS
`radial-gradient` 纯色圆改成三张离屏 canvas 贴图。

### 怎么保证"纹理只渲染一次"（2-5，这条单独说明）

三条，缺一不可：

1. **`getPlanetTexture()` 按 `spec.id` 记忆化到模块级 `Map`**。同一个 id
   第二次调用直接返回上次那张离屏 canvas。组件重挂载、React StrictMode 的
   双调用、切走背景再切回来，都不会触发第二次生成。
2. **噪点是一张 64x64 的 tile，模块级只生成一次，三颗星球用
   `createPattern` 平铺复用**。不是每颗星球各自逐像素随机一遍，更不是
   每帧重新生成。
3. **漂移动画仍然是 CSS `transform` 关键帧**（`bg-planet-drift-*`），由
   合成器执行。**没有 `requestAnimationFrame` 循环，每帧 JS 工作量是 0**；
   组件只在 `useEffect` 挂载时调一次 `drawImage` 把离屏 canvas 贴到 DOM
   里的 canvas 上。

也就是说这一轮增加的运行时开销是"一次性几十毫秒的初始化"，**稳态开销跟
改之前的纯 CSS 版本完全一样**。附带的好处是 `prefers-reduced-motion` 降级
和"标签页切后台暂停"不用改一行——它们靠的是 `@media` 查询和
`.bg-anim-paused` 关 CSS 动画，选择器认的是 `.planet` 这个 class，对
canvas 元素一样生效。

### 各项做法

| 项 | 做法 |
|---|---|
| 2-1 单侧光照 | 统一光源方向（左上）。主光照是一个半径 **1.6r** 的径向渐变——故意比星球本身大不少，把"亮 → 中性 → 暗"的过渡拉长，明暗交界是柔和过渡而不是一条线；再叠一层 limb darkening（边缘暗化），这是球体感的主要来源 |
| 2-2 气态巨行星 | 11 条水平条带，深浅交替。每条边界的 y 由**两个不同频率的正弦叠加**扰动（相位振幅取自种子），上下边界还错开相位，不会平行移动 |
| 2-2 岩质行星 | 7 块大尺度明暗斑块打底 + 16 个环形坑。**坑内的明暗方向跟星球整体正好相反**（左上内壁背光、右下内壁受光）——这是"凹"和"凸"在二维图像里唯一的区别，画反了整颗星球会看起来长满疙瘩；另在左上外沿加一小段亮弧模拟隆起的坑缘 |
| 2-2 冰质行星 | 南北极冰盖（边界同样正弦扰动，北大南小不对称，对称会显得假）+ 14 条随机游走细裂纹 |
| 2-3 行星环 | 给气态巨行星。9 条同心带，约三成概率生成近透明的"缝"。遮挡关系：按中心线切一刀，**后半段先画 → 星球本体 → 前半段后画**，不需要额外的深度判断（倾斜椭圆正好在最左最右两点穿过中心线，按 y 切是精确的） |
| 2-4 噪点 | 64x64 tile，alpha 上限只有 22/255 |
| 2-6 固定种子 | 全部随机数来自 LCG，刷新页面星球长得一模一样 |
| 2-7 视觉约束 | 新增单一常量 `PLANET_OPACITY = 0.5` 控制整体不透明度（想调整只改这一处），调色板整体压暗压灰 |

### 一处值得记的坑

行星环的前后两半原本各自用 `makeRandom(seed)` 生成分带，靠"两次调用序列
一致"隐式对齐——只要以后有人调整绘制顺序就会当场露馅（同一圈环在星球
前面和后面的缝对不上）。改成分带只算一次、前后两半共用同一份数组。

### 运行时确认（客观数值，不是视觉判断）

在开发服务器上切到星空背景后实测：

- 3 颗星球 canvas 尺寸正确：294x152（含环）/ 94x94 / 62x62
- 圆内像素 alpha=255 非空白，画布四角 alpha=0 透明
- 只有 planet-1 的环区采样到非零 alpha（74），另两颗为 0——环没有画错地方
- **受光侧 / 背光侧圆盘内平均亮度比：1.25 / 1.38 / 1.47**（沿光方向投影
  分组求平均，避开单点采样落在不同条带上的干扰）——方向性光照确实存在
- 控制台无报错

### 回归保护

本轮**没有触碰**四项既有资产：改动只在背景层
（`planetTexture.ts` / `AnimatedBackground.tsx` / `index.css` 的星空段落）。
GIF 播放、撤销重做、编辑/访客隔离、导出链路都没碰。背景层是
`pointer-events-none fixed -z-10`，跟画布交互完全隔离。

### 待人工验证

1. **星球质感是否符合预期**——这是主观判断，我没有眼睛，只能确认代码
   跑通、像素非空、光照方向有梯度。条带/环形坑/冰盖/行星环好不好看，
   需要你自己开编辑模式 → 更换背景 → 动画 → 星空宇宙看一眼。
2. **动画是否依然流畅无卡顿**。理论上稳态开销跟改之前一样（零逐帧 JS），
   但首次切到星空背景时有一次性的纹理生成，注意有没有肉眼可见的卡顿。
3. **星球是否太抢眼**。`PLANET_OPACITY` 默认 0.5，如果盖住了前景文字或者
   觉得太淡，改 `src/planetTexture.ts` 里那一个常量即可。

---

## 第三轮：接入 Unsplash API 做背景图搜索

新增 [src/unsplash.ts](src/unsplash.ts)（API 客户端，跟 UI 解耦）、
`UnsplashPanel.tsx`（搜索界面）、`UnsplashBackground.tsx`（渲染层）、
`UnsplashAttribution.tsx`（署名），"更换背景"面板加第 5 个 tab。

### 一处偏离清单的决策（必须说明）

清单 3-8 写的是"选中的 Unsplash 背景要能存进 **layout.json**"，实际存进了
**profile.json**。理由：本项目的背景设置从一开始就在 `profile.json` 的
`background` 字段里，`layout.json` 只存模块的网格位置/尺寸。把背景搬去
layout.json 会破坏既有的数据边界和导出链路，收益为零。按"最简单可靠"原则
沿用现有位置——导出、还原、访客模式加载的行为跟其它四种背景完全一致，
需求本身（能持久化、导出带出、访客模式还原并显示署名）一条不少。

### Unsplash 合规四条（3-6，不遵守会被封应用）

| 规则 | 实现 |
|---|---|
| a) 必须 hotlink，不允许下载转存 | `background.value` 存远程 `urls.regular`，这条链路**故意不走** `imageProcessing.ts` 那套"读成 base64 再压缩"的流程。附带好处：profile.json 不会因为一张背景图膨胀几百 KB |
| b) 选定时 GET `links.download_location` | `trackDownload()`，故意不 await、不往外抛——统计失败不该阻止用户换背景 |
| c) 署名含摄影师 + Unsplash 两个链接 | `UnsplashAttribution.tsx`，`Photo by <user.name> on Unsplash`。用 `user.name` 不是 `username` |
| d) 两个链接都带 utm | `withUtm()` |

`withUtm()` 单独写成函数就是为了处理清单点名的边界：摄影师主页链接本身
可能已带查询参数，这时要用 `&` 而不是 `?`。额外处理了 `#hash`——参数必须
拼在 hash 前面，否则会变成 hash 的一部分。**没有**用 `new URL()`，因为它
会顺手做编码归一化（重排参数、转义中文），对一个只拿去展示和点击的链接
是没必要的改动。

### 无 key 降级（3-2，这条最要紧，因为我的运行环境里确实没有 key）

`hasUnsplashKey()` 是所有调用的前置判断。无 key 时：不发任何请求、
连搜索框都不渲染，直接显示一段提示 + `unsplash.com/developers` 申请地址 +
"不配置也不影响其它几种背景的使用"。整站编译、面板打开、其它 tab 全部正常。

### 五种状态（3-4）

未配置 key / 加载中 / 有结果 / 无结果 / 请求失败（429 单独一条"已达每小时
请求上限，请稍后再试"，另区分 401/403 的 key 无效和网络失败）。额外补了
一个"还没输入关键词"的初始态提示，否则空面板看起来像坏了。

### 省额度的两个措施

免费额度只有 50 次/小时，逐字符发请求几秒钟就能烧完：搜索框 500ms 防抖
（翻页不防抖——那是用户的显式动作），结果按"关键词 + 页码"在内存里缓存。
换关键词时用 `AbortController` 取消上一次在途请求，避免慢的那个后到、把
新结果覆盖掉。

### 大图加载不白屏（3-5）

两层叠加：下层 `urls.thumb` 放大 + `blur(24px)` 当模糊占位；上层
`urls.regular` 用一个隐藏的 `Image` 对象**预加载完成之后**才淡入。不预加载
的话浏览器会一边下载一边从上到下刷出图片，比"先糊后清"更难看。故意不用
`urls.full`——原图动辄几 MB，作为背景没有画质收益。

### 实测（客观，不是视觉判断）

- 无 key 环境下：5 个 tab 正常显示，点"图库"面板正常打开不崩溃，提示文案
  和申请链接都在，搜索框按预期不渲染，控制台无报错
- `withUtm()` 四种输入实测正确：无参数用 `?`、已有参数用 `&`、带 hash 的
  两种情况参数都正确拼在 `#` 之前
- 署名组件单独挂载渲染实测：文案 `Photo by Jane Photographer on Unsplash`，
  两个 `<a>` 都存在、href 都带 utm、都是 `target=_blank rel="noopener noreferrer"`

### 回归保护

本轮**没有触碰**四项既有资产。新增的是并列的第五种背景类型，
`backgroundStyle()` / `renderBackgroundLayer()` 只是各加了一个分支，
其它四种背景的代码路径一行没改。导出链路不变（背景一直在 profile.json 里，
本来就跟着导出）。

### 待人工验证

1. **填入真实 key 后搜索是否正常**——我这边没有 key，只验证了降级路径。
   真实链路（发请求、结果网格、翻页、429 提示）全部没跑过。
2. **署名两个链接是否都出现且可点击**，以及在浅色背景图上是否仍然可读
   （垫了半透明深色底 + backdrop-blur，但实际效果没看过）。
3. **选中图片后背景是否先糊后清、没有白屏**。

---

## 第四轮：Dark 模式基础设施

新增 [src/theme.ts](src/theme.ts)、`ThemeToggle.tsx`，`index.css` 顶部加了
颜色令牌层，`index.html` 加了防闪烁内联脚本。

### 令牌体系（4-1）

`:root` 是 light，`:root[data-theme='dark']` 是 dark，两边都设
`color-scheme`（让浏览器原生滚动条、下拉框跟着切换）。除了清单点名的 12 个
令牌，另加了一组状态色：danger / success / warning 各有"文字色 / 浅底色 /
实心按钮底色"三个变量，外加一个 `--on-solid` 统一所有实心状态按钮上的
文字色——light 下是白字，dark 下实心按钮底色变亮，文字必须反过来用深色。

**关键实现**：用 Tailwind v4 的 `@theme inline` 把令牌映射成颜色工具类，
组件里直接写 `bg-surface` / `text-ink` / `border-line`，不用到处写
`bg-[var(--bg-surface)]`。`inline` 这个关键字是重点——它让 Tailwind 直接
引用变量而不是复制当时的值，所以 `data-theme` 一变所有工具类跟着变。
已核对构建产物：20 个语义工具类全部正确解析成 `var(--token)`。

`data-theme` 上永远是 `light` / `dark` 这两个**已解析**的值之一，不会是
`system`——"跟随系统"只是存在 localStorage 里的偏好。这样 CSS 那边不用
再写一遍 `prefers-color-scheme` 查询，少一处会写歪的地方。

### 一个顺带解决的问题（不解决的话 dark 模式看起来像没生效）

`config/profile.json` 里 `background` 钉死的是 `#f5f5f5`，切到 dark 模式
页面底色纹丝不动，只有卡片变深——看起来像功能坏了。新增了 `type: 'theme'`
（跟随主题）背景类型，用 `--bg-page`，作为**缺省值**，并在"纯色"tab 里排
第一个。用户显式选的具体颜色/图片仍然**不**跟随主题——那是用户内容，
跟第五轮画布文字颜色是同一个原则。

> 你现有的 `config/profile.json` 没有改动，还是 `#f5f5f5`。想看到完整的
> dark 效果，去"更换背景 → 纯色 → 🌗 跟随主题"点一下再导出配置。

### 硬编码颜色清理（4-5）

改动的文件：`App.tsx`、`ModalShell.tsx`、`GridCanvasModule.tsx`、
`TextEditOverlay.tsx`、`BackgroundPicker.tsx`、`ImageCropModal.tsx`、
`UnsplashPanel.tsx`、`CanvasToolbar.tsx`、`CanvasModule.tsx`、
`index.css`。共替换 100+ 处 `bg-white` / `text-gray-*` / `border-gray-*` /
`bg-blue-*` / `text-red-*` 等固定调色板 class。裁切预览的透明棋盘格原来是
内联 `conic-gradient(#e5e7eb, white...)`，抽成 `.transparency-grid` 走令牌。

**有意保留的例外，共两处**，理由是同一个：它们压在**用户任选的照片**上，
不是压在主题化的界面底板上，照片可能亮可能暗，跟当前是 light 还是 dark
毫无关系，跟着主题走反而会坏事。

| 位置 | 保留的颜色 | 理由 |
|---|---|---|
| `UnsplashAttribution.tsx` | 半透明黑底 + 白字 | dark 模式配一张雪景照片，深色文字直接消失。固定"深色底 + 白字"在任何照片上都能读 |
| `ImageCropModal.tsx` 多边形顶点圆点 | `border-white` | 白色描边的作用是在任何底图上把圆点跟背景分开，跟着主题走会在深色照片上糊成一团 |

另有几类**不属于 UI 颜色**、本来就该是字面值的，没有动：
`BackgroundPicker` 的 8 个预设色块（那是用户可选的颜色数据）、
`backgroundPresets.ts` 的预览色卡、`AnimatedBackground` 里粒子预设自己的
配色、`planetTexture.ts` 的星球调色板。

画布内部（Konva）的颜色**这一轮没动**，是第五轮的范围。

### 防闪烁（4-3）

`index.html` `<head>` 里的同步内联脚本，必须同时满足三条才有用：内联
（外部文件要多一次网络往返，那段时间页面已经用浅色画出来了）、同步（不带
defer/async）、早于 React 挂载。正因为这三条，它没法 `import` `theme.ts`，
只能把逻辑重写一遍——两边的存储 key / 属性名 / 默认值是重复的，**改一边
要同步改另一边**，两个文件的注释里都写了这句话。`try/catch` 是必须的：
隐私模式下读 `localStorage` 会直接抛异常。

### 切换过渡（4-6）

`.theme-transition` 只在切换的那一刻挂上、250ms 后摘掉。无条件常驻的话，
页面上任何一处 hover 变色都会拖着 200ms 的尾巴，交互明显发黏。
`prefers-reduced-motion` 下整条过渡关掉。

### 实测

三态循环 🖥️跟随系统 → ☀️浅色 → 🌙深色 → 🖥️跟随系统，`data-theme` 与
`color-scheme` 同步切换，localStorage 存的是偏好而不是解析结果。
light 下 `body` 背景 `rgb(241,242,244)`、面板 `rgb(255,255,255)`；
dark 下 `rgb(14,17,22)` / `rgb(24,27,33)`。构建产物里确认了内联脚本、
`.theme-transition` 规则、`prefers-reduced-motion` 覆盖规则都在。

### 回归保护

- **编辑/访客隔离**：动到了 `App.tsx` 的头部结构——主题按钮**有意**放在
  `isEditMode` 判断之外（访客也该能切深浅色），其余编辑控件仍然全部包在
  `isEditMode &&` 里，这一点重新核对过。
- GIF 播放、撤销重做、导出链路：没有触碰。

### 待人工验证

1. **刷新时是否还有白屏闪烁**（dark 模式下按 F5 反复试几次）。
2. **切换过渡是否顺眼**，会不会觉得 200ms 太慢或太快。
3. 三态按钮的文案/图标是否一眼能分清当前状态。

---

## 第五轮：Dark 模式的画布适配与逐面板核对

### 5-1 画布内部颜色策略（本轮最需要动脑的地方）

先说现状：**画布文字元素原先根本没有颜色字段**，`EditableText.tsx` 里写死
`fill="#1f2937"`。也就是说"用户主动改过颜色"这件事在当前数据结构里压根
表达不了。

最终实现：`CanvasElement` 新增一个**可选**字段 `color`，**字段"存不存在"
本身就是那个标记**：

- `color === undefined` → 视为未指定 → 跟随主题的 `--text-primary`
- `color` 有值 → 用户显式指定过 → **原样使用，不做任何主题处理**

**向后兼容不需要写任何迁移代码**：所有历史 `layout.json` / `content.json`
里都没有这个字段，读进来就是 `undefined`，自然落到"跟随主题"那条分支。
老配置加载不会报错，因为根本没有新增必填项。

为什么不用"值等不等于系统默认色"来判断（清单里提的另一种思路）：那样会把
"用户特意选了跟默认色一样的颜色"误判成未指定；而且默认色一旦调整，所有
存量数据的判定结果会集体改变。用字段存在与否是无歧义的。

> 附带说明：目前**没有 UI 可以设置 `color`**，所以今天所有文字元素都走
> "跟随主题"分支。这个字段是为"以后加取色器"预留的正确数据模型，加的时候
> 主题逻辑不用再改。已记进 PROJECT_STATUS 的已知限制。

### 5-2 工具层

选中框 / 缩放控制柄（Transformer 的 `borderStroke`/`anchorStroke`/
`anchorFill`）/ 对齐辅助线 / 间距提示线 / 框选矩形 / 文字元素淡边界 /
图片占位块，全部改成读令牌。Konva 画在 canvas 上不认 `var()`，新增
[src/canvasTheme.ts](src/canvasTheme.ts) 用 `MutationObserver` 盯
`<html>` 的 `data-theme`，变化时把令牌重新解析成具体值。

### 🐛 本轮最重要的一个发现：属性变了但画面不变

**如果只看代码不看像素，这个 bug 完全看不出来。**

切到浅色主题后，读 Konva 节点属性 `node.fill()` 拿到的**已经是**新的浅色值
`#bfdbfe`，一切看起来都对——但画布上的像素纹丝不动，还是深色那一套。
react-konva 18.2.16 + konva 10.3.0 这个组合下，"纯属性变化"不会触发重绘。

平时感觉不到，是因为拖拽/缩放/编辑文字都会走 Konva 自己的事件流程，那些
路径里本来就有重绘；只有"外部状态变了、但用户没碰画布"这一类更新会露出
来，主题切换正好是第一个这样的场景。

修复：`colors` 变化后强制重绘一次。**而且必须用 `draw()` 不能用
`batchDraw()`**——实测 `batchDraw()` 在这个场景下同样不重绘（它只重画被
标记为脏的图层，而 react-konva 写属性这条路径没有标脏）。

实测确认（同一批模块画布的主色采样）：

| 主题 | 图片占位块 | 文字 |
|---|---|---|
| light | `191,219,254` = `#bfdbfe` | `31,41,55` = `#1f2937` |
| dark | `41,65,95` = `#29415f` | `232,234,237` = `#e8eaed` |

### 5-4 对比度实测（不是凭感觉）

新增 [src/contrast.ts](src/contrast.ts)：WCAG 相对亮度 + 对比度公式，
半透明前景会先做 alpha 合成再算（直接拿半透明色套公式得到的数字没有意义）。
`auditContrast()` 可以在控制台直接跑。

**修掉的两处真实不达标**：

| 组合 | 修前 | 修后 |
|---|---|---|
| 警告实心按钮白字（"保存（有未保存的改动）"那个橙色按钮） | 3.56:1 ❌ | **5.18:1** ✅ |
| 控件边框 `--border-strong`（light） | 2.61:1 ❌ | **3.39:1** ✅ |
| 控件边框 `--border-strong`（dark） | 2.70:1 ❌ | **3.79:1** ✅ |

**全部 17 组实测数值**（门槛：正文 4.5:1，非文本 3:1）：

| 组合 | light | dark | 门槛 |
|---|---|---|---|
| 正文（页面底色上） | 13.10 | 15.69 | 4.5 |
| 正文（面板底色上） | 14.68 | 14.31 | 4.5 |
| 正文（抬升层上） | 14.68 | 12.29 | 4.5 |
| 次要文字（面板上） | 7.56 | 7.89 | 4.5 |
| 次要文字（页面上） | 6.75 | 8.65 | 4.5 |
| 强调色文字（面板上） | 6.70 | 6.78 | 4.5 |
| 强调色文字（浅强调底上） | 6.16 | 5.58 | 4.5 |
| 主按钮文字（强调底上） | 6.70 | 7.36 | 4.5 |
| 实心按钮文字（成功） | 5.48 | 7.38 | 4.5 |
| 实心按钮文字（危险） | 4.83 | 4.98 | 4.5 |
| 实心按钮文字（警告） | 5.18 | 6.68 | 4.5 |
| 错误文字（错误浅底上） | 5.91 | 8.20 | 4.5 |
| 成功文字（成功浅底上） | 5.21 | 9.22 | 4.5 |
| 画布文字默认色（画布底板上） | 14.68 | 14.31 | 4.5 |
| 控件边框 | 3.39 | 3.79 | 3 |
| 禁用文字 *(豁免)* | 2.54 | 3.57 | — |
| 装饰性分隔线 *(豁免)* | 1.43 | 1.50 | — |

两项豁免的依据写进了代码：WCAG 2.1 的 1.4.3 原文把"失效控件的文字"排除在
对比度要求之外（硬提到 4.5:1 反而有害——禁用态就该看起来不可用）；
1.4.11 只要求"识别控件所必需"的非文本内容达标，装饰性分隔线不在其列
（真正框控件的 `--border-strong` 按 3:1 严格判定了）。

### 5-3 逐面板核对

核对方式说明：**我没有肉眼看过任何一个面板**。做法是把每个面板用到的
"前景/背景"令牌组合列出来，对照上面那张实测表判定——这比"看一眼觉得还行"
可靠得多，但也确实覆盖不到"元素被挡住了""间距难看"这类问题。

| 面板 / 元素 | 用到的组合 | light | dark |
|---|---|---|---|
| 顶部工具栏按钮（常态） | `text-ink` on `bg-surface` + `border-line-strong` | ✅ 14.68 / 边框 3.39 | ✅ 14.31 / 3.79 |
| 工具栏按钮（悬停） | `text-ink` on `bg-elevated` | ✅ 14.68 | ✅ 12.29 |
| 工具栏按钮（禁用） | `disabled:opacity-40` | 豁免 | 豁免 |
| 主按钮（确认裁切） | `text-accent-ink` on `bg-accent` | ✅ 6.70 | ✅ 7.36 |
| 导出配置按钮 | `text-on-solid` on `bg-success-solid` | ✅ 5.48 | ✅ 7.38 |
| 保存按钮（有改动） | `text-on-solid` on `bg-warning-solid` | ✅ 5.18 | ✅ 6.68 |
| 保存按钮（失败） | `text-on-solid` on `bg-danger-solid` | ✅ 4.83 | ✅ 4.98 |
| 裁切面板（标题/正文/形状按钮） | `text-ink` / `text-ink-soft` on `bg-surface` | ✅ | ✅ |
| 裁切面板选中形状 | `text-accent` on `bg-accent-soft` | ✅ 6.16 | ✅ 5.58 |
| 裁切面板错误提示 | `text-danger` on `bg-danger-soft` | ✅ 5.91 | ✅ 8.20 |
| 裁切透明棋盘格 | `.transparency-grid` 走令牌 | ✅ | ✅ |
| 更换背景面板 tab | `text-ink-soft` / 选中 `text-accent` | ✅ | ✅ |
| 压缩提示"已优化" | `text-success` on `bg-surface` | ✅ | ✅ |
| Unsplash tab（未配置提示） | `text-ink-soft` + `text-accent` 链接 | ✅ | ✅ |
| Unsplash 搜索框 placeholder | `placeholder:text-ink-muted` | 豁免（占位符） | 豁免 |
| Unsplash 加载中 / 无结果 / 初始态 | `text-ink-soft` / `text-ink-muted` | ✅ / 豁免 | ✅ / 豁免 |
| Unsplash 429 错误 | `text-danger` on `bg-danger-soft` | ✅ | ✅ |
| 文字编辑输入框（双击进入） | `text-ink` + 画布文字色 on `bg-surface` | ✅ 14.68 | ✅ 14.31 |
| 模块卡片 / 拖拽手柄条 | `text-ink-soft` on `bg-elevated` | ✅ | ✅ |
| Unsplash 署名 | 固定深底白字（有意例外） | ✅ | ✅ |
| 滚动条 / 原生表单控件 | `color-scheme` 切换 | ✅ | ✅ |
| tooltip（`title` 属性） | 浏览器原生，跟随 `color-scheme` | ✅ | ✅ |

**没有右键菜单和导出配置弹窗**——项目里不存在这两个东西（导出是直接触发
下载）。清单里点名了，这里如实记录。

### 5-5 与动态背景的交叉验证

问题是真实存在的：页面标题直接压在"页面背景"上，而背景可能是星空（很暗）、
波浪（很亮）、或用户挑的任意一张照片，**跟当前是 light 还是 dark 完全无关**。
light 模式 + 星空背景 = 深色文字压深蓝底，直接看不见。

解决思路不是去猜背景亮度（背景还会动，猜不准），而是**让对比度与背景无关**：
背景不是"跟随主题"时，给标题加一层 `.on-custom-background` 半透明底衬
（`color-mix` 到 86% 的 `--bg-surface` + `backdrop-blur`），文字永远站在
`--bg-surface` 上，对比度就永远是实测过的 14.68 / 14.31。

模块卡片本来就是不透明的 `bg-surface`，不受背景影响，所以 6 款动画预设 ×
2 种主题这 12 种组合里，唯一有风险的就是标题那一处，已经覆盖。

Unsplash 背景另加一层**可调节遮罩**：light 压白纱、dark 压黑纱——方向必须
跟主题一致才有意义（light 模式的前景是深色文字，得把照片提亮）。默认 35%，
"更换背景 → 图库"面板里有滑块，换图时保留已调好的值。

### 回归保护

- **导出配置能正确生成 layout.json 并可再次加载还原**：本轮动了数据结构
  （`CanvasElement.color`、`UnsplashBackgroundMeta.dim`），但两个都是**可选
  字段**，老文件缺了它们照常加载。新导出的文件里，没设过颜色的元素不会
  多出 `color` 键（值是 `undefined`，`JSON.stringify` 直接跳过）。
- **GIF 播放**：`EditableImage` 只改了占位色块的两个颜色属性，GIF 解码/
  播放路径一行没动。新增的 `draw()` 只在主题切换时触发。
- **Ctrl+Z 整段回退**：`elementsHistory.ts` 没有触碰。
- **编辑/访客隔离**：没有改动任何 `isEditMode` 判断。

### 待人工验证

1. **切换主题时画布内容是否立刻跟着变**（这是本轮修的那个 bug，我用像素
   采样验证过，但值得你亲眼确认一次）。
2. **light 模式 + 星空背景**下页面标题是否清晰可读（底衬方案的实际观感）。
3. 各面板在 dark 模式下有没有我这种"只看令牌"的方法覆盖不到的问题——
   比如某个元素被挡住、边框消失、间距变得难看。

---

## 第六轮：访客模式的移动端适配

### ⚠️ 先说环境限制：本轮的"实测"一律不作数

预览面板全程处于隐藏状态：`document.hidden === true`，截图请求被直接拒绝
并提示 *the page is not compositing frames*。这种状态下页面不做合成、
**ResizeObserver 不投递回调**、布局读数自相矛盾——同一个元素内联
`width: 625px` 而 computed width 是 `351px`、内联
`transform: translate(645px,10px)` 而 computed transform 是单位矩阵，
且全站没有任何 `!important` 规则能解释这种覆盖。

所以：我在 375 / 390 / 768 三个宽度上量到的所有几何数字**都不能作为
结论**，包括那条"7 个模块全部重叠在同一位置"的观察——它可能是真的，
也可能只是渲染器停摆的假象，**我无法区分，也不打算假装能**。

本轮的代码改动是按"代码层面能确定的收益"做的，实际效果必须真机确认。
这一轮本来就是清单里唯一明确标注"尤其需要真机确认"的一轮。

### 做了什么

| 项 | 改动 | 为什么这是确定的收益（不依赖测量） |
|---|---|---|
| 6-2 | 窄屏（<768px）不再走 react-grid-layout，改成一个 flex 纵向列表 | 窄屏只需要"一列、按顺序排开"，这是一个 flex 列的事，用不上二维网格算法。少一层抽象 = 少一整类布局 bug，且行为完全可预测 |
| — | `GridCanvasModule` 加 `fillHeight` prop | 网格项里必须 `h-full`（高度由 RGL 写在内联样式上），纵向堆叠时必须 auto——`h-full` 在高度 `auto` 的父节点里会解析成 **0**，模块直接不可见。这是必须的配套改动 |
| 6-3 | 画布缩放测量：`useLayoutEffect` 同步量一次 + RO 跟踪后续变化 | RO 的首帧回调在一帧结束时投递，页面不渲染时可能**一直不来**（本次就实测到 30 秒未投递）。即使在正常前台页面，"首帧按 scale=1 画、下一帧才缩回去"也会闪一下。同步测量把这两种情况一起消掉 |
| 6-3 | viewport meta 加注释，确认没有 `user-scalable=no` / `maximum-scale` | 模板字号 11~14 在 375px 下按 0.75 缩放只剩 8~10px，双指放大是唯一补救手段，禁掉等于把路堵死 |
| 6-4 | 访客模式 Stage `listening={false}` + 容器 `touch-action: pan-y` | 不放行纵向手势的话，手指落在画布上往下滑会被 canvas 吃掉；手机上每个模块占大半屏，等于整页几乎划不动。关掉 listening 之后连事件监听都不挂，也不可能误触发拖拽 |
| 6-5 | 编辑模式窄屏顶部提示"编辑模式建议在桌面端使用" | — |
| 6-6 | viewport meta 已是 `width=device-width, initial-scale=1` | 本来就对，核对确认 |

### 一个必须诚实说明的遗留

`useIsNarrow` 靠 `matchMedia` + `resize` 双订阅同步状态。在隐藏页面里我
观察到它的 React 状态跟真实视口不一致（`matchMedia` 已经返回 false，界面
还停在窄屏布局），但那同样可能是"隐藏页面不投递事件"导致的，正常浏览器
里两条通道任意一条都够用。加双订阅是为了容错，不是因为确认了单订阅有问题。

### 回归保护

- **编辑/访客隔离**：窄屏分支同样传 `isEditMode`，编辑控件仍然全部在
  `isEditMode &&` 里；新增的 `listening={isEditMode}` 反而**强化**了隔离
  （访客模式画布现在连事件监听都不挂）。
- **GIF 播放**：`listening` 只影响命中测试，不影响绘制；GIF 的解码/播放
  循环没有触碰。
- 撤销重做、导出链路：没有触碰。

### 待人工验证（本轮**必须**真机）

1. **用手机真机打开局域网地址**，确认：模块一列纵向排开不重叠、没有横向
   滚动条、每个模块的画布内容完整（不被右侧裁掉）。
2. **手指按在画布上往下滑，页面要能正常滚动**。
3. **双指放大能不能用**（字太小时的补救手段）。
4. 桌面浏览器上把窗口从宽拖到窄再拖回来，确认布局在两套之间正确切换。

---

## 第七轮：首屏加载与运行时性能

| 项 | 做法 |
|---|---|
| 7-1 代码分割 | 裁切面板和在线图库改成 `React.lazy` 动态 import——两者都是"用户不一定会打开"的功能，访客几乎不可能走到 |
| 7-2 图片 | 画布图片加 `decoding='async'`，解码不阻塞主线程；顺带补了 `onerror` 回退 |
| 7-3 Konva 图层 | 已经是两层（元素层 + `listening={false}` 的辅助线层）。**没有**进一步拆"静态 vs 拖动中"：当前每模块元素是个位数，拆分复杂度大于收益，已记进已知限制第 16 条 |
| 7-4 动画背景 | 原来是"rAF 循环照跑、里面判断 `document.hidden` 跳过重绘"，改成 `visibilitychange` 里直接 cancel / 切回来 restart，后台期间连回调都不排队 |
| 7-5 字体 | grep 确认项目**没有使用任何自定义字体**（无 `@font-face` / `font-family` / Google Fonts），`font-display` 无从谈起 |

### 7-6 构建体积对比

| 阶段 | 主包 | gzip | 说明 |
|---|---|---|---|
| 今晚开始前 | 548.05 kB | 168.39 kB | 基准 |
| 第六轮结束 | 567.02 kB | 175.11 kB | 六轮新功能累计 +19 kB |
| 第七轮分割后 | **556.09 kB** | 171.76 kB | 主包 −10.93 kB，另分出 ImageCropModal 9.33 kB + UnsplashPanel 3.73 kB |
| 今晚最终 | 568.56 kB | 176.09 kB | 八~十轮又加了错误边界/配置校验/快捷键 |

主包仍然超过 500 kB 警告线，因为其中约 548 kB 是 Konva——每个模块首屏就要
用它渲染，拆出去不会减少首屏实际要下载执行的体积。这条判断沿用之前的结论，
`vite.config.ts` 里有详细注释。

**回归保护**：本轮没有触碰四项既有资产。懒加载只改了 import 方式，
`Suspense` 包在外面，组件本身一行没动。

---

## 第八轮：健壮性与错误边界

一句话概括这一轮的出发点：**给 HR 看的作品集，白屏是所有结果里最糟的一种**
——比少显示一个模块、比排版难看都糟得多，因为它没有任何补救余地，对方只会
关掉。

| 项 | 做法 |
|---|---|
| 8-1 | `ErrorBoundary` 包在 `main.tsx` 最外层。React 的默认行为**正好就是白屏**（组件渲染抛异常 → 整棵树卸载），换成"页面出了点问题 + 刷新按钮 + 可折叠的技术细节"。必须是 class 组件，这两个生命周期至今没有 hooks 版本 |
| 8-2 | 新增 `src/configSchema.ts`。原则：**能补的补、补不了的跳过、全都不行才回退，永远不抛异常**。某个模块缺 `moduleId` 就跳过这一条——七个坏一个不影响另外六个 |
| 8-3 | `layout.json` 加 `version`（当前 1），配置文件和导出都带上。没有 version 的老文件按 0 处理。0→1 目前只是补版本号本身，它的价值在于**下一次**改结构时有地方可写 |
| 8-4 | localStorage 写失败不再显示"保存失败"——那会让人以为改动没了、进而重编一遍。实际上改动已经通过 `onSave` 进了内存、导出照样完整。改成一条不自动消失的提示，并把 dirty 标记正常清掉 |
| 8-5 | 画布图片加载失败：虚线框 + "图片加载失败"，跟"还没选图的占位块"在视觉上区分开 |
| 8-6 | `checkImportedConfig()` 能识别三种配置并给出明确的不匹配原因 |

**8-6 需要说明**：项目里**没有"导入配置"的界面**（配置是构建时 import 的，
运行时只有导出没有导入）。这个函数是给以后加导入入口用的判定逻辑，同时也是
一份可执行的"什么算合法配置"的说明。没顺手加导入 UI，是因为那是清单之外的
新功能，这一轮的职责是健壮性不是加功能。

**回归保护**：动了配置加载路径，但 `normalizeProfile` / `normalizeContent` /
`normalizeLayout` 对合法输入是恒等变换，导出链路的数据形状没变（只多了
`version`）。GIF、撤销重做、编辑/访客隔离没有触碰。

---

## 第九轮：可访问性

| 项 | 做法 |
|---|---|
| 9-2 | 全局 `:focus-visible` 样式（强调色实线 + offset）。用 `focus-visible` 而不是 `focus`，鼠标点按钮不留框；**没有**用 `outline:none` 去掉默认框而不补替代 |
| 9-3 | 新增 `src/useDialogA11y.ts`：打开时移焦进面板 / Esc 关闭 / Tab 在面板内循环 / **关闭后焦点还给触发按钮** |
| 9-4 | `role="dialog"` + `aria-modal` + `aria-labelledby`；"更换背景"按钮 `aria-expanded`；Unsplash 的加载中/无结果包进 `aria-live`，错误用 `role="alert"` |
| 9-5 | 全局 `prefers-reduced-motion` 规则 |
| 9-6 | `CanvasElement.alt` + 工具栏输入框 + 每个模块一段 `.sr-only` 文字替代 |

### 两个值得记的判断

**焦点管理挂在共用外壳上，全站一次到位。** 第一轮把所有弹层统一到
`ModalShell` / `PopoverShell` 时留的伏笔在这里兑现了——焦点管理写一次，
裁切面板、更换背景面板、以及第十轮才出现的快捷键帮助面板，全都自动具备，
一行都不用重写。

**9-5 用"极短时长"而不是 `animation: none`。** 直接 `none` 会让元素停在
动画之外的初始状态上，而有些效果（星点闪烁）的初始态是"全透明"——关掉动画
反而变成什么都看不见。压到 `0.01ms` 会立即跳到最终帧，画面是完整的，只是
不动。

**9-6 的实际意义比"图片 alt"大得多**：Konva 把整个模块画成一张位图，
**画布里的所有内容对读屏软件和搜索引擎本来是完全空白的**，而作品集恰恰是
最需要被读到的那类内容。生产构建里实测这段文字替代确实输出了真实内容
（"赵柏闻。BAIWEN ZHAO。技术背景扎实的产品/项目型人才。位置：长沙…"）。

**回归保护**：`useDialogA11y` 只在弹层挂载时接管键盘，Esc 之外的按键不拦截；
画布快捷键（含 Ctrl+Z）不受影响。

---

## 第十轮：编辑器快捷键体系与帮助面板

新增：`Ctrl/Cmd + A` 全选、`C` 复制、`V` 粘贴、`D` 原地复制、方向键微移
1px、`Shift`+方向键 10px、`Esc` 取消选中、`Ctrl/Cmd + S` 导出配置、
`?` 打开帮助面板。原有的 `Z` / `Shift+Z` / `Y` 和 `Delete/Backspace` 不动。

### 三个不那么显然的处理

1. **"作用于整个模块"的快捷键要先判断鼠标在哪个模块上。** 页面上七个模块
   各挂一份 `window` keydown，不判断的话按一次 `Ctrl+A` 会七个模块同时全选、
   按一次 `Ctrl+V` 会往七个模块里各粘一份。
2. **剪贴板做成模块级共享变量**，不是每个模块各一份 ref——"在项目 A 里复制
   一个标题、粘到项目 B 里"是这个功能最主要的用途，各存各的话这件事根本
   做不到。没走系统剪贴板（要序列化 + 权限申请 + 处理外部粘贴），收益不值
   那些复杂度。
3. **方向键连按合并成一条历史**，否则按 20 下要 `Ctrl+Z` 二十次才退得回去。

### 10-2 输入态边界

编辑文字时（`editingId` 非空）、焦点在任何 `input`/`textarea`/
`contentEditable` 上时，**整套快捷键一律不响应**——输入框里 `Ctrl+A` 是
"全选这段文字"、`Ctrl+C` 是"复制这段文字"。`Ctrl+S` 尤其要
`preventDefault`，否则浏览器会弹"保存网页"对话框。

### 10-3 帮助面板

用第一轮的 `ModalShell`，所以弹层布局规范、主题适配、焦点管理全部自动
具备。Mac 上快捷键显示成 `⌘`。生产构建里实测：面板能打开、
`role=dialog` + `aria-modal=true`、16 条快捷键条目、Esc 能关闭。

---

## 第十一轮：构建与部署验证

- **11-1** `npm run build` + `npm run preview` 起真正的生产服务实测：
  `index.html` / `og-cover.jpg` / 主包 / 两个懒加载 chunk 全部 200；
  页面确认是生产构建（无 vite client）、7 个模块画布正常渲染、快捷键面板
  能开能关。**访客模式实测只有主题切换一个按钮，编辑类按钮数为 0，拖拽
  手柄没有 `cursor-move`** —— 编辑/访客隔离在生产构建里成立。
- **11-2** 产物扫描：没有硬编码 key、没有本地绝对路径、没有 sourcemap。
  console 调用 16 个 `error` + 12 个 `warn` 全是有意保留的诊断日志；
  唯一一个 `console.log` 来自 **Konva 自己的代码**，不是我们写的。
- **11-3** `vite.config.ts` 的 `base` 改成读 `BASE_PATH` 环境变量，不改代码
  就能在"域名根目录"和"GitHub Pages 子路径"之间切换，结尾斜杠自动补齐。
- **11-4** 新增 [docs/DEPLOY.md](docs/DEPLOY.md)：构建、产物结构、两种 base、
  rsync 上传、完整 Nginx 配置（含 SPA history 回退——注明了当前项目其实
  用不到但为什么还是加）、缓存策略（assets 强缓存 / `index.html` 绝不缓存）、
  HTTPS、部署后必做两件事、发布前自查。
- **11-5** **生成了真实的分享预览图** `public/og-cover.jpg`：1200x630、50KB，
  用浏览器 canvas 画的深蓝星空封面（跟站点"星空宇宙"背景同一套视觉语言），
  补齐了 `og:image` / `og:image:width` / `og:image:height` / `og:url` /
  `twitter:image`，`twitter:card` 升级成 `summary_large_image`。
  ⚠️ **域名部分是占位的 `example.com`**——OG 要求绝对 URL，部署时必须替换。

---

## 第十二轮：文档收尾

- **12-1** 两份 README 对应补上今晚的新增功能 + `BASE_PATH` 用法 + 文档链接
- **12-2** CLAUDE.md 新增四节（颜色令牌体系 / 主题状态管理 / 弹层布局规范 /
  Unsplash 合规要求），并更新背景类型、面板 tab 数、响应式一节。重点写进去
  的是"以后容易踩的坑"
- **12-3** PROJECT_STATUS 补功能清单、**7 条新增已知限制**、文件索引
- **12-4** 新增 [docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md)
- **12-5** 本文档
- **12-6** [docs/NIGHT_TASKLIST_08.md](docs/NIGHT_TASKLIST_08.md) 状态核对

---

---

## 追加：真机实测崩溃修复（`crypto.randomUUID` 与安全上下文）

**这是今晚唯一一个由真机测试发现、而我在本地怎么测都发现不了的 bug。**
单独记一节，因为它代表的是一整类问题，不是一个孤立的疏忽。

### 现象与根因

手机通过局域网地址 `http://192.168.3.214:4173` 打开，**整页直接进错误边界**，
技术细节显示 `crypto.randomUUID is not a function`。

根因：`crypto.randomUUID()` 是**仅安全上下文（secure context）可用**的 API。
安全上下文的定义是 **HTTPS、`localhost`、`127.0.0.1`——局域网 IP 的 HTTP
地址不算**。在开发机上访问 `localhost:5173` 永远是安全上下文，这个 API 永远
存在；手机通过 `192.168.x.x` 访问时它压根不存在。

而且这两处调用**都在首屏路径上**（`templates.ts` 的 `makeId` 会为每个
`canvasElements` 为 null 的模块生成初始元素），所以不是"某个功能用不了"，
是整页打不开。

### 为什么我没能提前发现

这一类问题有一个共同特征：**在 localhost 上无论怎么测都测不出来**。我这一
整晚的所有浏览器验证都跑在 `localhost` 上，那里 `isSecureContext === true`，
所有仅安全上下文可用的 API 都正常存在。**测试环境本身系统性地屏蔽了这类
问题**，测多少遍都一样。

教训写进 `src/utils/uuid.ts` 和 `docs/MANUAL_TEST_CHECKLIST.md` 了：以后写
涉及浏览器 API 的代码，要主动查一下它是不是"仅安全上下文可用"，并且**用真实
局域网 IP 而不是 localhost 过一遍**。

### 修复

新增 `src/utils/uuid.ts`，三级降级，每一级都先检测再调用，**不假设 `crypto`
这个全局对象本身存在**（直接写 `crypto.xxx` 在它未定义时会抛 ReferenceError，
那就又是一个白屏 bug）：

1. `crypto.randomUUID()` —— 有就用
2. `crypto.getRandomValues()` 手动拼 RFC 4122 v4。**关键点：`getRandomValues`
   本身不受安全上下文限制**（受限的只有 `randomUUID` 和 `crypto.subtle`），
   所以局域网 HTTP 下这一级一定命中，随机数质量跟第一级一样
3. `Math.random()` + 时间戳 + 自增计数器（只有 `crypto` 整个不存在才会走到）

三处 id 生成全部收敛到 `createElementId()`：`templates.ts`、
`CanvasModule` 的 `addElement`、以及 `pasteElements`（它原来自己拼
`Date.now()+Math.random()`，格式跟另外两处都不一样，一并统一）。

### 在真实的非安全上下文里实测

**直接用出问题的那个地址验证的**（`vite preview --host`，
`http://192.168.3.214:4180`，`isSecureContext === false`）：

| 检查项 | 结果 |
|---|---|
| `crypto.randomUUID` | `undefined` ← 完全复现了报错条件 |
| `crypto.getRandomValues` | `function` ← 第二级可用，符合预期 |
| 页面是否进错误边界 | **否**，7 个模块画布正常渲染，工具栏 9 个按钮正常 |
| 生成的 id | 8 个全部符合 v4 格式，无重复 |
| 强制走第三级（把 `getRandomValues` 也藏掉） | 连续生成 5 个，全部符合 v4 格式，无重复 |

### 顺带排查的其他仅安全上下文 API（在同一个非安全地址上实测）

| API | 该地址下的可用性 | 项目里的使用情况 |
|---|---|---|
| `crypto.randomUUID` | ❌ undefined | **曾经直接用 → 已修** |
| `crypto.getRandomValues` | ✅ function | 修复后的第二级依赖它 |
| `crypto.subtle` | ❌ undefined | 没有使用 |
| `navigator.clipboard` | ❌ undefined | **没有使用**——第十轮的复制粘贴是模块级共享变量，当时就有意没走系统剪贴板（理由写在 `CanvasModule.tsx` 顶部），现在回头看这个决定顺带躲过了一颗雷 |
| `navigator.mediaDevices` | ❌ undefined | 没有使用 |
| `navigator.serviceWorker` | ❌ undefined | 没有使用 |
| `Notification` | ✅ function | 没有使用 |
| **`ImageDecoder`（WebCodecs）** | ❌ undefined | **有使用，但早就做了可用性检测** |

**关于 `ImageDecoder` 的重要发现**：它跟 `crypto.randomUUID` 一样是仅安全
上下文可用的。也就是说**手机通过局域网 HTTP 访问时，即使用 Chrome，画布里的
GIF 也只会显示第一帧**。`gifPlayback.ts` 里的 `supportsGifDecoding()` 检测的是
"API 存不存在"而不是"浏览器牌子"，所以这种情况本来就被挡住了——不会崩，只会
静默降级。但这个行为差异值得知道，否则真机测 GIF 时会以为功能坏了。
已经写进代码注释、验证清单和已知限制。

### 回归保护

四项既有资产都没有被破坏：id 生成规则变了但**格式和唯一性语义没变**
（还是 `${type}-${uuid}`），历史 layout.json / content.json 里的旧 id 是
纯数据、不参与生成，加载和导出都不受影响。

---

## 追加二：真机复测的两个深色模式问题

### 问题 1：深色模式下页面底色没切换

**排查方向里猜的三种情况全都不是。**实测：

| 检查点 | 实际值（dark） | 结论 |
|---|---|---|
| `--bg-page` 在 `[data-theme="dark"]` 下 | `#0e1116` | ✅ 定义了 |
| `body` 背景 | `rgb(14,17,22)` | ✅ 用的就是它 |
| `#root` 背景 | `rgba(0,0,0,0)` | ✅ 透明，没挡 |
| **最外层应用容器** | **内联 `background-color: rgb(245,245,245)`** | ❌ **元凶** |

真正的原因：那层内联样式来自 `backgroundStyle(profileData.background)`，而
`config/profile.json` 里存的是 `{"type":"color","value":"#f5f5f5"}`——**用户
配置的固定纯色背景，按设计就不跟随主题**（那是用户内容，不该被主题反转）。
于是深色卡片浮在浅灰底上，模块间隙全是亮条。

这不是变量写错了，是**第四轮那个设计决定在默认配置上产生了很糟的结果**。
那一轮我在总结里写过一句"你现有的 config 还是 `#f5f5f5`，想看完整 dark
效果要去手动选『跟随主题』"——但把一个**需要用户手动补救才能正常**的状态
留成默认值，本身就是设计缺陷。真机一测就暴露了。

**修复分两层**：

1. `config/profile.json` 的背景改成 `{"type":"theme","value":""}`。这个值
   是主题功能出现**之前**就写在那里的，从来不是一次知情选择。
2. 更要紧的是让它不会再悄悄发生：在"更换背景 → 纯色"里，一旦当前用的是
   固定颜色就显示一句提示，说明它不跟随主题、建议选「跟随主题」。
   固定颜色不跟随主题仍然是有意的，但**不告诉用户**就是缺陷。

顺带补了 `html` 的背景色（原来只给了 `body`）：移动端橡皮筋回弹时露出的
那一条取的是 `html` 的背景，body 管不到，不设的话往下拽会闪出一条白边。

### 问题 2：模块标签条文字对比度

**实测结果跟报告的现象不完全一致，如实说明**：`text-ink-soft` 压在
`--bg-elevated` 上是 **6.78:1**，本来就已经过了 4.5:1 的线。

那为什么看起来"偏暗不易读"？最可能是**问题 1 导致的同时对比效应**：深色
标签条紧挨着 `#f5f5f5` 的亮色间隙，眼睛适应了周围的亮度之后，标签条上的字
就显得比实际暗得多。修完问题 1 之后这个感受应该会明显改善。

但既然读起来费劲，还是做了改动——不是因为它不达标，而是**它本来就该更醒目**：
标签条是模块的标题（访客靠它知道这块是项目还是教育经历），不是辅助说明。
从 `text-ink-soft` 换成 `text-ink`，dark 下 6.78 → **12.29:1**。

### 重算整张对比度表（不只补这一处）

按要求整个重算了一遍，并且**找到了第五轮那张表真正的缺口**：

> 第五轮把 `--bg-elevated` 只跟 `--text-primary` 配了一次就算过了，
> **整个"抬升层 × 次要/禁用/强调色文字"的组合一条都没进表**。
> 不是某一条算错，是有一整层漏了——问题 2 恰好就落在这个缺口里。

补了 4 条，审计从 17 条变成 **21 条，全部通过**：

| 新增组合 | light | dark | 门槛 |
|---|---|---|---|
| 次要文字（抬升层上） | 7.56 | 6.78 | 4.5 |
| 强调色文字（抬升层上） | 6.70 | 5.83 | 4.5 |
| 控件边框（抬升层上） | 3.39 | 3.25 | 3（非文本） |
| 禁用文字（抬升层上） | 2.54 | 3.06 | 豁免（WCAG 1.4.3） |

原有 17 条数值不变（页面底色变量本身没错，所以计算基准是对的——基准错的
是**实际渲染出来的页面**，不是表里的数字）。

### 重算时顺带发现的第三个问题（没报但确实是 bug）

浅色模式下 `--bg-elevated` 跟 `--bg-surface` **都是纯白**，等于"抬升层"在
浅色模式下根本不存在：

- 按钮的 `hover:bg-elevated` 压在白色面板上**完全看不出变化**——浅色模式
  下所有次级按钮的悬停态其实是失效的；
- 模块标签条跟卡片糊成一片，只靠一条下边框分隔。

把浅色的 `--bg-elevated` 改成 `#f3f4f6`，浅色和深色两边才有同样的三层结构。
命名上"elevated"在浅色下其实是"略暗"，这跟主流设计系统一致（浅色靠阴影表达
抬升、靠略深底色表达"另一块区域"）。改完 21 条审计仍然全部通过。

### 修复后四层颜色实测

| 层 | dark | light |
|---|---|---|
| 1 页面底色（html + body） | `rgb(14,17,22)` | `rgb(241,242,244)` |
| 2 模块间隙 | 容器已透明，直接透出页面底色 | 同左 |
| 3 模块卡片 / 标签条 | `rgb(24,27,33)` / `rgb(35,40,48)` | `rgb(255,255,255)` / `rgb(243,244,246)` |
| 4 画布底板 | `rgb(24,27,33)` | `rgb(255,255,255)` |
| 标签文字对比度 | **12.29:1** | **14.68:1** |

亮度递进在两种主题下都是单调的（dark：0.0055 → 0.0109 → 0.0209；
light：0.887 → 1.0，标签条 0.897 介于两者之间），四层结构一致。

> ⚠️ **截图这件事我没做到**：浏览器面板处于隐藏状态，截图请求被拒
> （"the page is not compositing frames"），所以**我没有真的看过修复后的
> 画面**。上面给的是逐层的计算色值和对比度实测，不是视觉确认。
> 观感是否协调仍然需要你自己看一眼。

---

## 追加三：Unsplash 背景不生效（我上一轮改出来的回归）

### 排查结果：怀疑方向 1、2、4、5 全部排除

| 排查项 | 结果 |
|---|---|
| ① 分发逻辑漏了 unsplash 类型 | ❌ 不是。`renderBackgroundLayer` 里 unsplash 分支在、`backgroundStyle` 对它正确返回 `{}`；新增 `theme` 类型也没有改动判断顺序（`theme` 走的是"什么都不返回"的兜底，不拦截任何分支） |
| ② 点击只设了选中态、没调设置背景 | ❌ 不是。`onSelect` 里直接 `onChange({type:'unsplash', value: photo.regularUrl, ...})`，你观察到的 download_location 上报成功也印证了这条链路是通的 |
| ④ 遮罩 0% 时没有全透明 | ❌ 不是。遮罩是独立一层 `opacity: dim`，0% 就是完全透明 |
| ⑤ z-index 层级 | ✅ **就是这条**，但成因比"被某个容器盖住"更隐蔽 |

### 真正的原因：我上一轮加的那行 `html` 背景

上一轮修"深色模式页面底色"时，我把

```css
body { background-color: var(--bg-page); }
```

改成了

```css
html, body { background-color: var(--bg-page); }
```

理由是想让移动端橡皮筋回弹露出的那一条也有颜色。**这一改直接废掉了全部
背景层。**

机制是 CSS 的"背景传播"规则（CSS Backgrounds 3 §2.11.2）：只有当 `html`
的背景是 transparent 时，浏览器才会把 `body` 的背景提升成整个视口的画布
背景；一旦 `html` 自己有了背景，传播停止，**`body` 就变回一个普通块级盒子、
在自己的位置上画背景**。

而按绘制顺序（CSS 2.1 附录 E），根堆叠上下文里是：

```
① html 的背景（画布）
② z-index 为负的子堆叠上下文    ← 动画/视频/Unsplash 背景层都在这里（-z-10 fixed）
③ 常规流里非定位块级元素的背景  ← body 的背景在这里
```

**③ 在 ② 之上**。所以 body 一旦自己画背景，就把所有背景层完全盖住了。

这解释了你观察到的每一个细节：业务流程全通（选中、上报、限流计数下降）、
控制台无报错、遮罩拉到 0% 也没用（整个层叠都在 body 背景**下面**）、
到处都是"纯色"——那个纯色就是 `--bg-page`。

**修复**：背景色只给 `html`，不给 `body`。这样画布背景仍然有颜色（内容不满
一屏、移动端回弹都不会露白），而 body 不画背景、不遮挡背景层。已在
`index.css` 里写了长注释说明为什么这两行不能同时存在。

**时间线**：Unsplash 是第三轮做的，第四~十二轮期间 `html` 一直是透明的、
传播正常，背景层是可见的；是上一轮我加上 `html` 之后才坏的。所以这是一个
**存在了不到一轮**的回归，而不是 Unsplash 功能从来就没通过。

> ⚠️ **这一条我没能做到你要求的"在浏览器里实际验证"**：内嵌预览面板处于
> 隐藏状态、不合成帧（截图请求被拒），Claude in Chrome 扩展也未连接，
> 这一轮我拿不到任何渲染像素。上面给的是机制推导 + 计算样式证据
> （改动前 `html` 是 `rgba(0,0,0,0)`、`body` 是 `rgb(14,17,22)`；改动后两者
> 都是 `rgb(14,17,22)`，正好对应"传播开→传播关"的分界）。
> **选一张图、遮罩拉到 0%、看页面底部空白区能否看到图片，这一步仍然需要
> 你来确认。**

---

## 追加四：内联工具栏展开把"保存"按钮挤出模块（跟第一轮不同成因）

### 成因

模块外层是 `h-full`（高度由 react-grid-layout 写死）+ `overflow-hidden`，
而工具栏是**会变高**的内联 UI：选中图片元素时多出"锁定比例"和"图片描述"
两行（各 `min-h-44px`，合计约 88px），选中文字元素时多出取色器一行。多出来
的高度把下面的内容整体顶下去，超出固定高度的部分被 `overflow-hidden` 裁掉，
排在最后的"保存"按钮首当其冲。

**跟第一轮确实不是一回事**：第一轮修的是模态弹层内部的滚动结构
（`.overlay-*` 那套），作用对象是居中面板；这里是网格模块这个固定高度容器
里的内联 UI 展开，第一轮的修复完全覆盖不到。

### 选了方案 A，理由

- **方案 B**（展开时撑大模块高度）要去改 react-grid-layout 的行高，等于让
  临时的 UI 状态反过来改布局数据，还会牵连 `layout.json` 的语义；
- **方案 C**（工具栏改浮层）会盖住画布顶部，而那儿通常正是标题所在的位置,
  等于用"看不见内容"换"看得见按钮"；
- **方案 A** 只动一层 DOM 结构，`min-h-0` + `overflow-y-auto` 是既有规范里
  已经用熟的组合，改动成本和风险都最低。

实现：把工具栏 + 画布包进一个 `flex-1 min-h-0 overflow-y-auto` 的中间区，
"保存"按钮作为它的**兄弟节点**留在外面。按钮压根不在滚动容器里，所以无论
中间区长多高都推不动它。

**一个必须配套的细节**：画布那层要加 `flex-none`。第一版改完我实测发现滚动
条根本没出现——因为画布层作为 flex 子项默认 `flex-shrink:1`，工具栏一展开
就轮到**它**被压扁，按钮是保住了，代价是用户看不全自己的画。加上 `flex-none`
之后多出来的高度才真正由滚动区吸收。

### 实测

用注入固定高度的方式模拟工具栏展开（比依赖某个具体选中状态更可控）：

| 场景 | 按钮完整可见 | 画布高度 | 滚动区 |
|---|---|---|---|
| 基线（1280x720） | ✅ 底部 539 / 模块底 549 | 260 | 343/343，无滚动 |
| +200px | ✅ 底部仍是 539 | **260 未被压扁** | 546/328，出现滚动 |
| +600px（远超模块高度） | ✅ 底部仍是 539 | **260 未被压扁** | 946/328 |
| 移除注入 | ✅ 恢复基线 | 260 | 343/343 |
| **1366x768**，7 个模块 ×2 层全测 | ✅ 全部通过 | 260 | 全部正常滚动 |
| **1280x600**（压扁到 600px 高） | ✅ 全部通过 | 260 | 正常，且页面无横向滚动 |

### 系统性排查：其他"展开后占额外垂直空间"的内联 UI

| # | UI | 会不会挤出下方内容 | 结论 |
|---|---|---|---|
| 1 | **画布工具栏**（选中图片 +2 行 / 选中文字 +1 行 / 压缩提示 +1 行） | 会 | ✅ **本次修复对象** |
| 2 | **localStorage 失败告警条**（第八轮加的） | 不会 | 它在滚动区**外面**、按钮**上面**，展开时压缩的是滚动区而不是按钮 |
| 3 | **双击文字的编辑覆盖层**（字号输入框 + textarea） | 不会 | `absolute` 定位，不占文档流。实测最靠下的那个文字元素：覆盖层底 534、画布区底 532（越界 2px）、模块底 548 —— **没有超出模块，保存按钮不受影响**。而且现在画布在滚动区内，真越界也能滚到 |
| 4 | 更换背景面板的"遮罩浓度"滑块、动画预设网格、图库结果网格 + 加载更多 | 不会 | 都在 `PopoverShell` 的 `.overlay-body` 里，第一轮已覆盖 |
| 5 | 裁切面板的多边形控制行、错误提示条 | 不会 | 在 `ModalShell` 的 `.overlay-body` 里，底部按钮是固定的兄弟节点，第一轮已覆盖 |
| 6 | 顶部页面工具栏（`flex-wrap` 换行）、窄屏编辑模式提示条 | 不会 | 在页面文档流里，页面整体可滚动，不存在固定高度裁切 |

只有第 1 项是真问题，第 3 项是"目前刚好在边界内"值得记一笔的。

---

## 追加五：背景分辨率自适应 / 模块透明度 / 壁纸收藏

### 需求1：背景图在大屏上发虚

不是压缩画质问题，是**分辨率不够**：`urls.regular` 的尺寸**固定是宽
1080px**，在 2560px 显示器上被拉伸 2.4 倍。

改用 `urls.raw` + Imgix 参数 `w=<档位>&q=80&fm=jpg&fit=max`。

**两个关键决策**：

1. **宽度取档位而不是精确值**（1280/1920/2560/3840）。Imgix 上 `?w=1913` 和
   `?w=1920` 是两个不同的 CDN 缓存条目——每个访客按自己的
   `innerWidth × dpr` 生成独一无二的宽度，等于每个人都要让 CDN 现场缩一张
   新图，首屏明显变慢、命中率归零。
2. **配置里存 `urls.raw` 而不是成品 URL**，尺寸在渲染时现拼。这样同一份配置
   在 1080p 笔记本上取 1920 档、在 4K 上取 3840 档；换设备打开会自动适配。

`resize` 做了两层节流：300ms 防抖 **+ 只在档位真的变化时才换 URL**。缺第二条
的话，在 1920 档内部拖动窗口仍然会反复重设同一个 URL。换档位期间继续显示
上一张已加载好的图，不退回模糊占位（否则每拖一次窗口闪一次糊图）。

复用了第三轮那个参数拼接函数——把 `withUtm` 里的边界处理（该用 `?` 还是
`&`、参数要在 `#hash` 之前）抽成通用的 `appendQuery`。实测拼出来只有一个问号。

向后兼容：老配置没有 `rawUrl`，渲染自动退回 `value` 里的 regular 地址，
不需要迁移代码。

### 需求2：模块透明度（毛玻璃）

**只改卡片背景色的 alpha，不改整个模块的 `opacity`**——用 `opacity` 属性会把
文字、边框、画布一起变半透明，可读性直接崩。实测三档透明度下文字色恒为
`rgb(232,234,237)`，完全不透明。

卡片、模块标签条、画布底板**三层一起透**：只透卡片的话，玻璃卡片中间嵌着
一块不透明的白/黑，等于只有边框透了。

**可读性的三条保障**（这是硬性要求，写清楚处理方式）：

1. **透明度下限 30%**（滑块 `min` 就是 0.3，配置加载时也 clamp）——再低文字
   就压在背景细节上，加什么阴影都救不回来；
2. 默认叠 `backdrop-filter: blur(8px)`，模糊半径 0–20px 可调；
3. **低于 75% 时自动给卡片文字加描边阴影**，颜色用 `--bg-page`，深浅主题
   自动反向。

**性能**：`backdrop-filter` **只在真的调低了透明度时才挂**（`:root` 上的
`data-module-translucent` 开关）。完全不透明时挂上去什么也做不了，却会让
浏览器给每个模块建独立合成层白吃 GPU 内存——所以**保持默认 100% 的人是零
开销的**，实测默认态 `backdropFilter` 为 `none`。另有 `@supports` 降级：
不支持 `backdrop-filter` 的浏览器把底色不透明度抬到至少 72%。

### 需求3：壁纸收藏

**合规上有两条容易做错，都处理了**：

1. 收藏项必存摄影师姓名 + 主页链接；署名字段缺失时**补占位而不是丢弃**
   （实测 `normalizeFavorites` 会补成 `Unsplash contributor` +
   `unsplash.com`，绝不会出现无署名的收藏）。
2. **收藏不触发 `download_location` 上报**——上报的语义是"实际把图用起来"，
   收藏只是"记下来待会儿可能用"。实现上做得更彻底：**收藏项根本不存
   `downloadLocation` 字段**（实测 `photoToFavorite` 产出的 key 里没有它），
   所以从收藏应用背景时**结构上就不可能误报**，不是靠"记得别调"来保证。
   反复从收藏切换背景也不会重复上报、虚增摄影师下载量。

存储用 localStorage（换背景本质是本机偏好，每收一张都走"导出→替换文件→
commit"太重）**同时**跟着 `profile.json` 导出（换电脑不丢），两个来源按 id
做并集。收藏分支**排在"未配置 key"提示之前**——收藏是纯本地数据，没有 key
也该能看。

### 实测（客观部分）

- 档位计算：1440→1920、2560→2560、MacBook 1512×2=3024→3840、
  iPhone 390×3=1170→1280、4K×2 超上限→3840
- URL 拼接：raw 地址用 `&` 追加、只有一个问号；无 rawUrl 时原样返回兜底地址
- 透明度：默认 `backdropFilter: none`；55% / 30% 时卡片+标签条+画布三层
  alpha 同步、文字色始终不透明；滑块 `min=0.3`
- 收藏：50 张上限截断、坏数据逐条跳过、合并去重、存取往返、署名兜底、
  收藏项字段清单（**不含 downloadLocation**）
- 无 key 环境下分段切换和收藏空状态正常显示不崩

### ✅ 后续补做了真正的浏览器截图验证

内嵌预览面板恢复合成之后，五项全部实际看过截图。**看出来三个代码层面看不出
的问题，已修复**：

| # | 问题 | 成因 |
|---|---|---|
| 1 | 每个模块底部多出一条**横向滚动条** | 上一轮加 `overflow-y-auto` 时忽略了 CSS 规则：一个轴是 `visible`、另一个不是时，`visible` 会被计算成 `auto`。画布层是 `absolute` 且布局宽度恒为 440px（只靠 transform 缩放），在窄容器里真溢出 → 补 `overflow-x-hidden` |
| 2 | 深色 + 30% + 亮背景时**次要文字发虚** | 灰色次要文字压在亮天空上。低透明度时把卡片内次要文字提升成主文字色，描边阴影从两层加到三层 |
| 3 | **浅色 + 30% 根本不可读**（比 2 严重） | 浅色卡片是浅底**深字**，30% 白底盖不住照片暗部，深字糊进暗部。**下限改成按主题分开：浅色 50% / 深色 30%** |

第 3 条值得展开：这不是"保守一点"，而是两种主题的文字方向相反、对底色的
需求本来就不一样。两头都挡——UI 上滑块 `min` 跟着主题变并在提示里说明原因，
CSS 里用 `max()` 兜底，这样"深色下调到 30% 再切浅色"和"手改配置文件"都绕不过。

### 实际截图确认的结果

| 项 | 结果 |
|---|---|
| 1 页面渲染 | ✅ 正常 |
| 2 背景分辨率 | ✅ 视口 1570 × dpr 1 → **1920 档**，实际加载 URL 为 `...&ixlib=rb-4.1.0&w=1920&q=80&fm=jpg&fit=max`（一个问号、`&` 拼接）。遮罩拉到 0% 后山脊线、树线、云边都清晰，**没有拉伸糊化** |
| 3 模块透明度 | ✅ 四种组合全过：深色 50%/30%、浅色 50%（浅色 30% 已被下限挡住）。玻璃效果明显，文字清晰 |
| 4 壁纸收藏 | ✅ 收藏后刷新仍在（"收藏（1）"），从收藏应用为背景成功，**署名"Photo by John Lee on Unsplash"两个链接都在** |
| 5 1280×600 | ✅ 保存按钮完整可见（按钮底 549 / 模块底 559）；裁切面板头部固定、内容区滚动、**底部"取消/确认裁切"完整可见** |

### ⚠️ 原先无法自行验证、现已大部分完成（保留记录）

**这一轮我拿不到任何渲染像素**（内嵌预览面板隐藏不合成帧，Claude in Chrome
扩展未连接），而且**我这边没有 Unsplash key**，所以下面这些全部没验证过：

1. **背景到底还糊不糊**——这是这一轮最主要的目标，但我只能证明请求的 URL
   带了正确的 `w=` 参数，证明不了实际观感。请在 2560 屏上看一眼，并在
   Network 里确认请求 URL 的 `w=` 数值跟屏幕匹配。
2. **毛玻璃的实际观感和帧率**——七个模块同时开 `backdrop-filter` 的性能只能
   真机滚动才知道。卡的话把模糊调小或透明度调回 100%（100% 时零开销）。
3. **四种"主题 × 背景明暗"组合下的文字可读性**，尤其是**画布里的文字**——
   它是 Konva 画在 canvas 上的，DOM 的 `text-shadow` 保护**管不到它**，
   只能靠毛玻璃和底色。这是我最没底的一处。
4. **收藏的完整链路**（收藏→切 tab→应用→署名显示）以及"收藏时 Network 里
   没有 download_location 请求"——我只验证了收藏项结构上不带那个地址。
5. 换档位重新加载（把窗口从笔记本屏拖到外接显示器）。

---

# 总结

## 今晚做了什么妥协

1. **移动端（第六轮）的效果完全没有被可信地验证过。** 预览面板全程隐藏，
   测量通道是坏的。代码改动是按"代码层面能确定的收益"做的，但"改之前是不是
   真的重叠了""改之后是不是真的好了"我都答不上来。这是今晚最大的一块不确定性。
2. **3-8 的存储位置偏离了清单**：背景存进 `profile.json` 而不是
   `layout.json`，理由是不破坏既有的数据边界（详见第三轮）。
3. **画布文字的取色 UI 没做**（第五轮）。数据结构和渲染逻辑都就位了，
   但没有控件能设置它，所以今天所有文字都走"跟随主题"。加取色器是清单之外
   的新功能，按范围纪律没做。
4. **"导入配置"的界面没做**（第八轮 8-6），只做了判定函数。
5. **Konva 图层没有进一步拆分**（第七轮 7-3），按清单允许的"成本高就记进
   已知限制"处理了。
6. **画布图片没做视口外延迟解码**（第七轮 7-2），只加了 `decoding='async'`。
7. **og:image 的域名是占位的**，部署时必须替换。

8. **一整晚的浏览器验证全部跑在 `localhost` 上**，而 localhost 恒为安全
   上下文，系统性地屏蔽了"仅安全上下文可用的 API"这一整类问题——
   `crypto.randomUUID` 崩溃就是这么漏出去的（见上一节）。已经补进验证清单，
   但这是本次流程上最实在的一处教训。

## 明早建议优先验证的三件事

> 第 1 条已经被你的真机测试完成了一部分，并且当场逼出了一个必崩 bug
> （`crypto.randomUUID`，已修复并在真实的局域网 HTTP 地址上验证通过）。
> 重新测的时候，除了下面这些，请留意 GIF 在局域网 HTTP 下只显示第一帧
> 属于预期行为而不是 bug。

### 1. 手机真机打开一次（最重要）

这是今晚唯一一块"代码改了但效果完全没验证过"的区域，而且这个网站最终就是
要发给 HR 在手机上看的。照 `docs/MANUAL_TEST_CHECKLIST.md` 第 2 节走：
模块是不是一列纵向排开不重叠、有没有横向滚动条、画布内容右边有没有被裁掉、
手指在画布上能不能正常滚动页面。

**如果只有时间做一件事，做这件。**

### 2. 切换深浅色主题，盯着画布看

第五轮修过一个"Konva 节点属性变了但画面不重绘"的 bug——切到浅色后节点属性
全是浅色值、画布像素却还是深色那一套。我用像素采样验证过修复有效，但这是
那种"代码看着完全正确、实际就是不对"的问题，值得你亲眼确认一次。
顺便看一眼 dark 模式下刷新会不会闪白屏。

### 3. 星空背景的星球，以及矮窗口下的裁切面板

两件事都需要眼睛：

- **星球好不好看**（第二轮）。我只能确认代码跑通、像素非空、光照方向有梯度，
  条带/环形坑/冰盖/行星环的观感只有你说了算。太浓或太淡改
  `src/planetTexture.ts` 的 `PLANET_OPACITY` 一个常量即可。
- **把窗口压到 600px 高再打开裁切面板**（第一轮修的那个 bug）。这是你实测
  报的问题，值得你自己再确认一次底部按钮是否完整可见可点击。

---

## 今晚的构建基准变化

| | 开始前 | 结束时 |
|---|---|---|
| 主包 JS | 548.05 kB（gzip 168.39） | 568.56 kB（gzip 176.09） |
| CSS | 24.69 kB（gzip 6.27） | 33.27 kB（gzip 7.77） |
| 懒加载 chunk | 无 | ImageCropModal 9.33 kB + UnsplashPanel 3.92 kB |
| 静态资源 | favicon.svg | + og-cover.jpg (50 kB) |

12 轮全部完成，每轮结束时 `npm run build` 均通过。
