import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Stage, Layer, Rect, Transformer } from 'react-konva'
import type Konva from 'konva'
import { getDesignSize } from '../templates'
import type { Box } from '../alignmentGuides'
import { processImageFile, formatBytes, type ImagePurpose } from '../imageProcessing'
import type { CropShape } from '../imageCrop'
import {
  computeScale,
  storageKey,
  loadInitialElements,
  findNonOverlappingPosition,
  elementsIntersectingBox,
  normalizeMarquee,
} from '../canvasModuleUtils'
import { snapTransformBox } from './canvasElementHooks'
import { useCanvasColors } from '../canvasTheme'
import {
  syncModuleImageSizes,
  clearModuleImageSizes,
  findCloseImageSize,
} from '../imageSizeRegistry'
import { createElementId } from '../utils/uuid'
import { elementsReducer, createElementsState, canUndo, canRedo } from '../elementsHistory'
import EditableText from './EditableText'
import EditableImage from './EditableImage'
import GuideOverlay from './GuideOverlay'
import TextEditOverlay from './TextEditOverlay'
import CanvasToolbar from './CanvasToolbar'
import TravelRouteWidget from './TravelRouteWidget'
import CalendarWidget from './CalendarWidget'
import ClockWidget from './ClockWidget'
import InlineChipWidget from './InlineChipWidget'
import ImageSizeHintOverlay from './ImageSizeHintOverlay'
import {
  PLACEHOLDER_IMAGE_CONTENT,
  type CanvasElement,
  type ContentKind,
  type ContentSeed,
  type ContentItemSeed,
} from '../types'

/** 裁切面板懒加载（第七轮）：只有编辑模式下真的选了一张图才用得到，
 *  访客根本走不到这里，没必要打进主包让所有人都下载 */
const ImageCropModal = lazy(() => import('./ImageCropModal'))

/** 方向键微移的方向向量（第十轮）。步长在使用处决定：1px，按住 Shift 是 10px */
const ARROW_DELTAS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** 粘贴出来的元素相对原位置的偏移量（第十轮 10-4）。完全重叠的话用户看不出
 *  粘贴生效了没有，只会以为按了没反应 */
const PASTE_OFFSET = 10

/**
 * 详情入口只在模块首次装载时补进画布一次。
 *
 * 它随后就是一个普通的 CanvasElement：用户可以移动、改字，也可以删除。
 * 不能用 effect 在每次父级数据同步后检查“缺失就补回”，否则删除动作刚通过
 * onSave 上报，父组件一重渲染就会把它重新生成，表现成“删完又出现”。
 *
 * 已知限制（评估过，暂不修）：`detail` 由 App.tsx 的 detailFor() 算出，教育
 * 经历模块的 detail 取决于 profileData.degree 是否存在。这个 prop 只在
 * useReducer 惰性初始化时读一次；如果站主在同一次编辑会话里（不刷新页面）
 * 先打开教育模块（此时 degree 还没配，detail 为 null），再回个人信息模块
 * 补上学位数据，教育模块的 detail 会从 null 变成非 null，但入口不会补
 * 进画布——因为教育模块没有重新挂载，reducer 不会重新跑初始化。要闭环
 * 需要把“detail 从 null 变为非 null”这个转变本身作为触发条件（而不是
 * “元素当前缺失”），跟这份初始化函数的职责不同，值得单独做但目前没做。
 * 影响范围只有教育模块这一种：项目/实习模块的 detail 由 refId 静态决定，
 * 运行时不会变化，不受这条限制影响；只需要刷新一次页面即可看到入口。
 */
function withInitialDetailLink(
  elements: CanvasElement[],
  moduleId: string,
  detail: { href: string; label: string } | null,
  stageSize: { width: number; height: number },
): CanvasElement[] {
  if (!detail) return elements
  const detailId = `${moduleId}:detail-link`
  if (elements.some((element) => element.id === detailId)) return elements

  return [...elements, {
    id: detailId,
    type: 'text',
    x: Math.max(14, stageSize.width - 172),
    y: Math.max(14, stageSize.height - 34),
    width: 158,
    height: 24,
    rotation: 0,
    content: detail.label,
    fontSize: 13,
    backgroundColor: 'chip-cta',
    cornerRadius: 8,
    linkHref: detail.href,
    zIndex: elements.length ? Math.max(...elements.map((element) => element.zIndex)) + 1 : 1,
  }]
}

/**
 * 跨模块共享的剪贴板（第十轮）。
 *
 * 有意做成模块级变量而不是每个 CanvasModule 各自一份 ref——"在项目 A 里
 * 复制一个标题，粘到项目 B 里"是这个功能最主要的用途，各存各的话这件事
 * 根本做不到，剪贴板就退化成了"只能在原地复制"。
 *
 * 不用系统剪贴板（navigator.clipboard）：那需要把画布元素序列化成文本，
 * 还要处理权限申请和"用户从别处复制了一段文字"的情况，收益不值这些复杂度。
 */
let sharedClipboard: CanvasElement[] = []

/**
 * CanvasModule —— 唯一的模块类型：自由画布模块
 *
 * 个人信息、每个项目、教育经历、实习经历都是这一种模块的实例，区别只是
 * 传入的 contentKind + seed 不同，从而决定：
 *   1. canvasElements 为 null（该内容首次创建、还没有人编辑保存过）时，
 *      用哪份官方模板（src/templates.ts）生成初始画布元素；
 *   2. canvasElements 不为 null（config/*.json 里已经保存过编辑结果）时，
 *      直接加载已保存的内容，不再套用模板。
 *
 * 核心交互链路：拖拽移动 -> 拖拽缩放 -> 层级 -> 文字/图片编辑 -> 保存
 *
 * "保存"按钮做两件事（见 handleSave）：(a) 写一份到 localStorage，纯粹是
 * 离线缓存/视觉反馈，避免误刷新页面丢刚编辑的内容；(b) 调用 onSave 把
 * canvasElements 上报给 App.tsx，App.tsx 会写进内存里的 profileData/
 * contentData，供页面顶部的"导出配置"按钮下载成 profile.json/content.json
 * ——这才是 CLAUDE.md 描述的正式持久化链路里"编辑"这一步，见 App.tsx
 * 顶部注释和 SESSION_SUMMARY.md。
 *
 * 响应式方案（第四轮起）：Konva Stage 固定按 CANVAS_DESIGN_WIDTH x
 * CANVAS_DESIGN_HEIGHT（src/templates.ts）这个"设计基准画布"渲染，元素
 * 坐标永远在这个固定坐标系里，不随容器大小变化而重新计算——整个模块当成
 * 一幅固定比例的"画作"，外层再用 CSS transform: scale() 根据容器实际宽度
 * 整体缩小展示（只缩小不放大，见 canvasModuleUtils.ts 的 computeScale）。
 * 这样手机上窄容器拿到的是缩小版但内部元素相对位置完全不变的同一份画作，
 * 不是"重新排版"。
 *
 * 文件拆分说明（第七轮代码整理）：这个文件曾经超过 1100 行，把跟组件状态
 * 无关的纯逻辑、以及两个可复用的画布元素子组件都拆了出去——
 *   - src/canvasModuleUtils.ts：localStorage 读写、初始内容加载、新增元素
 *     防重叠定位、响应式缩放比例计算，都是不依赖 React 的纯函数。
 *   - src/components/canvasElementHooks.ts：EditableText/EditableImage
 *     共用的拖拽/缩放/光标 hook，这部分逻辑之前在两个组件里各写了一遍。
 *   - src/components/EditableText.tsx / EditableImage.tsx / GuideOverlay.tsx：
 *     画布里的两种元素类型 + 对齐辅助线可视化层，各自独立成文件。
 * 这个文件现在只保留 CanvasModule 组件本身：状态管理、事件处理、JSX 布局。
 */

interface CanvasModuleProps {
  /** 全局唯一的模块实例 id（对应 config/layout.json 里的 moduleId），用作 localStorage key */
  moduleId: string
  contentKind: ContentKind
  seed: ContentSeed
  /** 点击"保存"时把当前 elements 上报给上层，写进 App.tsx 内存里的 profileData/contentData */
  onSave: (elements: CanvasElement[]) => void
  /**
   * 是否处于站主编辑模式（由 App.tsx 根据受 Nginx Basic Auth 保护的 `/edit`
   * 路径判定，见其顶部注释）。
   * false 时是访客浏览模式：隐藏工具栏/保存/Delete 删除/Transformer 选中框，
   * 画布元素也不可拖拽/缩放/编辑，只展示内容本身。
   */
  isEditMode: boolean
  /** 当前模块是否被外置编辑器选中；未选中时仍按访客样式预览，但不接收画布编辑事件 */
  isActiveEditor?: boolean
  /** 新建模块时选中的视觉模板；已有 canvasElements 不会被模板切换覆盖 */
  templateId?: string
  /** 非项目模块去掉常驻矩形内壳，仅在编辑时显示辅助边界。 */
  isBareSurface?: boolean
  /** 兴趣/坐标标签的内联编辑结果，直接回写小组件种子数据。 */
  onWidgetChipsChange?: (chips: string[]) => void
  /** 详情入口作为可拖动文字元素放进画布，而不是固定在模块底部。 */
  detail?: { href: string; label: string } | null
  /** RGL 固定高度格才允许按高度扩展画布；纵向自然流模式不参与，避免自增高。 */
  fillHeight?: boolean
}

export default function CanvasModule({ moduleId, contentKind, seed, onSave, isEditMode, isActiveEditor = false, templateId, isBareSurface = false, onWidgetChipsChange, detail = null, fillHeight = true }: CanvasModuleProps) {
  // 画布工具层的颜色（选中框/控制柄/框选矩形）。Konva 画在 canvas 上，
  // 不认 CSS 变量，得先解析成具体值——见 src/canvasTheme.ts
  const colors = useCanvasColors()
  const stageRef = useRef<Konva.Stage>(null)

  /**
   * 切换主题之后强制重绘一次画布。
   *
   * **这一步不是保险，是必需的**，实测踩到的坑：react-konva 确实会把新的
   * 颜色写到 Konva 节点属性上（读 `node.fill()` 拿到的已经是新值），但在
   * 当前的 react-konva 18.2.16 + konva 10.3.0 组合下，**这种"纯属性变化"
   * 不会触发画面重绘**——切到浅色主题后，节点属性全是浅色值，画布上像素
   * 却还是深色的那一套，手动 draw() 一次才更新。
   *
   * 平时感觉不到这个问题，是因为拖拽/缩放/编辑文字都会经过 Konva 自己的
   * 事件流程，那些路径里本来就有重绘；只有"外部状态变了、但用户没碰画布"
   * 这一类更新会露出来，主题切换正好是第一个这样的场景。
   *
   * ⚠️ 必须用 `draw()` 而**不是** `batchDraw()`：实测 konva 10.3.0 上
   * `batchDraw()` 在这个场景下不重绘（像素纹丝不动），`draw()` 才行——
   * batchDraw 只会重画被标记为脏的图层，而 react-konva 直接写属性的这条
   * 路径没有把图层标脏。主题切换是低频操作，全量重绘的开销无所谓。
   */
  useEffect(() => {
    stageRef.current?.draw()
  }, [colors])

  // 设计尺寸参与 reducer 的首次初始化：详情入口从第一帧起就是普通画布元素，
  // 无需在挂载后再通过 effect 强行补入。
  const baseStageSize = getDesignSize(contentKind, templateId)
  // 画布内容走带历史栈的 reducer（见 src/elementsHistory.ts），支持撤销/重做。
  // 对组件其余部分来说，`elements` 和下面这个 setElements 的用法跟原来的
  // useState 完全一样，只是多了一个可选的 coalesceKey 参数用来控制"连续的
  // 同类微调要不要合并成一条历史"——不传就是"这一步单独成为一条历史"。
  const [history, dispatch] = useReducer(
    elementsReducer,
    undefined,
    () => createElementsState(withInitialDetailLink(
      loadInitialElements(moduleId, contentKind, seed, templateId),
      moduleId,
      detail,
      baseStageSize,
    )),
  )
  const elements = history.present

  /**
   * 替换画布内容。用法跟 useState 的 setter 一致（支持传函数），额外的
   * coalesceKey 用来把一串连续的同类微调（拖拽过程中的每一帧、逐字符改文字）
   * 合并成一条历史记录，否则按一次 Ctrl+Z 只能退回一个像素/一个字符。
   */
  const setElements = useCallback(
    (updater: CanvasElement[] | ((prev: CanvasElement[]) => CanvasElement[]), coalesceKey?: string | null) => {
      dispatch({ type: 'set', elements: updater, coalesceKey })
    },
    [],
  )

  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  const undoAvailable = canUndo(history)
  const redoAvailable = canRedo(history)

  /**
   * 当前选中的元素 id 集合。单选就是长度为 1 的数组——多选是在单选之上的
   * 扩展，不是另一套并行状态，这样所有"当前选中了什么"的判断只有一个来源。
   */
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  /** 只选中一个元素时的那个 id，供"锁定比例"这类只对单个元素有意义的 UI 使用 */
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null
  const isMultiSelect = selectedIds.length > 1
  /** 当前正在编辑内容/字号的文字元素 id；非空时该元素改用 HTML 覆盖层渲染 */
  const [editingId, setEditingId] = useState<string | null>(null)
  const editOverlayRef = useRef<HTMLDivElement>(null)

  // 画布元素的变化实时同步给 App。此前要点每张卡片里的“保存”，会让编辑
  // 界面和访客预览脱节；现在编辑器在卡片外，所有改变立即进入全局草稿，
  // 最终由页面顶部“保存并退出”统一持久化。
  const onSaveRef = useRef(onSave)
  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])
  useEffect(() => {
    onSaveRef.current(elements)
  }, [elements])

  // 未保存改动提示（UX_REVIEW.md F3）：elements 变化就置 true，点"保存"成功
  // 后置回 false（handleSave 里同步更新下面这个基准 ref）。用"当前 elements
  // 是否还是同一个引用"来判断有没有变化，而不是"用没用过一次 useEffect"这种
  // 计数式判断——后者在 React StrictMode 开发模式下会被"挂载->卸载->再挂载"
  // 的双调用坑到（用来跳过首次运行的 ref 本身也会被双调用污染，导致组件
  // 一加载就被误判成"有未保存的改动"，这是实现时真实踩到的问题，不是猜测）。
  // 引用比较不受这个影响：只要没有真正的 setElements 调用产生新数组，
  // effect 两次拿到的 elements 都还是同一个引用，不会误判。
  // 判断改成双向的（等于基准就清掉 dirty）而不是只会置 true：有了撤销功能之后，
  // "改一笔又 Ctrl+Z 撤回去"是很常见的操作，撤回之后画布内容跟上次保存时**是
  // 同一个数组引用**（历史栈存的就是引用），这时候还继续显示"有未保存的改动"
  // 就是误报了。
  const savedElementsRef = useRef(elements)
  const [isDirty, setIsDirty] = useState(false)
  useEffect(() => {
    setIsDirty(elements !== savedElementsRef.current)
  }, [elements])

  // 点击"保存"后短暂反馈成功/失败，2 秒后自动回到默认态（UX_REVIEW.md F12）——
  // 不动 handleSave 里原有的 console.log/localStorage 逻辑，只是叠加一层 UI 状态
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  // 统一编辑器改为自动同步；保留旧的本机缓存函数以兼容后续“手动保存草稿”入口。
  void saveStatus
  /** localStorage 不可用时的提示（第八轮 8-4）。不自动消失——这是需要用户
   *  真正采取行动（去导出配置）的信息，闪一下就没了等于没说 */
  const [storageWarning, setStorageWarning] = useState<string | null>(null)
  const saveStatusTimeoutRef = useRef<number | undefined>(undefined)
  const showSaveStatus = (status: 'saved' | 'error') => {
    setSaveStatus(status)
    window.clearTimeout(saveStatusTimeoutRef.current)
    saveStatusTimeoutRef.current = window.setTimeout(() => setSaveStatus('idle'), 2000)
  }
  useEffect(() => {
    return () => window.clearTimeout(saveStatusTimeoutRef.current)
  }, [])

  // Stage 本身固定用设计尺寸渲染，元素坐标永远在这个坐标系里，不随容器
  // 变化——所有依赖"画布尺寸"做计算的地方（对齐辅助线、间距提示线）继续
  // 传这个常量就行，语义上等同于以前的"当前画布尺寸"，只是现在它不再变化。
  //
  // 第十六轮起这个尺寸不再是全站唯一一个 440x260：小组件按自己的
  // templateId 用更小的设计画布（见 templates.ts 的 getDesignSize()），
  // 这样小组件的文字是"本来就设计成这么大"，不是"跟项目卡片共用同一套
  // 坐标系、只是显示时被整体缩小"——后者会让小组件在默认的窄网格宽度下
  // 缩得太小，字看不清。contentKind/templateId 在一个模块实例的生命周期
  // 内不会变，这里不需要用 useMemo。
  // 真正随容器变化的只有"整体显示缩放比例"：用 ResizeObserver 量外层容器
  // 的实际宽度，换算成 scale 之后通过 CSS transform 整体缩放画布内容
  // （不改变任何元素坐标）。不管 CanvasModule 是独立使用还是被塞进
  // react-grid-layout 的网格项里，缩放都会跟随它所在容器的宽度变化。
  const moduleFrameRef = useRef<HTMLDivElement>(null)
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const [frameSize, setFrameSize] = useState({ width: baseStageSize.width, height: baseStageSize.height })
  const scale = Math.min(
    computeScale(frameSize.width, baseStageSize.width),
    fillHeight ? computeScale(frameSize.height, baseStageSize.height) : 1,
  )
  // 宽/高任一方向扩展时都把可编辑坐标系扩到外框边缘。缩小仍按设计画布
  // 等比缩放，防止内容被压扁或裁掉；放大后新增的区域是真实可放文字/图片的
  // 画布，不是只有蓝框变大的占位空白。
  /**
   * 跨模块图片尺寸参考线（第二十九轮）：把这个模块当前的图片元素尺寸
   * 登记进 src/imageSizeRegistry.ts，供其它模块在 resize 图片时比较。
   * 登记的是**屏幕尺寸**（乘了 scale）不是设计坐标——不同内容类型/模板
   * 的设计画布大小本来就不统一（见 templates.ts 的 getDesignSize），
   * 用户想要的是"看着一样大"，只有换算到屏幕像素之后比较才是同一个
   * 度量单位。这个 effect 只负责数据同步，不涉及任何拖拽/缩放交互逻辑，
   * 卸载时清空自己名下的登记，避免残留幽灵数据被其它模块拿去比较。
   */
  const moduleDisplayLabel = contentKind === 'profile' ? '个人信息' : (seed as ContentItemSeed).title
  useEffect(() => {
    syncModuleImageSizes(
      moduleId,
      elements
        .filter((el) => el.type === 'image')
        .map((el) => ({ elementId: el.id, moduleLabel: moduleDisplayLabel, width: el.width * scale, height: el.height * scale })),
    )
  }, [elements, moduleId, moduleDisplayLabel, scale])
  useEffect(() => {
    return () => clearModuleImageSizes(moduleId)
  }, [moduleId])

  const stageSize = {
    width: Math.max(baseStageSize.width, frameSize.width / scale),
    height: Math.max(baseStageSize.height, fillHeight ? frameSize.height / scale : baseStageSize.height),
  }

  /**
   * 先同步量一次，再交给 ResizeObserver 跟踪后续变化。
   *
   * 为什么不只用 ResizeObserver（第六轮补的）：它的首帧回调是在一帧结束时
   * 投递的，页面不在渲染状态时（标签页在后台、窗口被遮住）**可能一直不
   * 投递**——实测在一个 `document.hidden === true` 的页面里，RO 的初始回调
   * 30 秒都没来，scale 一直停在初始值 1，画布按 440px 渲染却只有 331px 的
   * 位置，右边四分之一直接被裁掉。即使在正常前台页面，"首帧按 scale=1 画、
   * 下一帧才缩回去"也会闪一下。
   *
   * useLayoutEffect + clientWidth 是同步的：布局一算完就拿到真实宽度，
   * 浏览器还没绘制第一帧，不依赖任何异步投递。
   */
  useLayoutEffect(() => {
    const el = moduleFrameRef.current
    if (!el) return
    const syncFrame = () => setFrameSize({ width: el.clientWidth || baseStageSize.width, height: el.clientHeight || baseStageSize.height })
    syncFrame()
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      setFrameSize({ width: entry.contentRect.width || baseStageSize.width, height: entry.contentRect.height || baseStageSize.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
    // stageSize.width 由 contentKind/templateId 决定，在一个模块实例的
    // 生命周期内不会变，仍然把它列进依赖数组只是让 exhaustive-deps 静音，
    // 不会引入真正的重新订阅。
  }, [baseStageSize.height, baseStageSize.width])

  /**
   * 修改某个元素的若干字段。第三个参数是历史栈的合并标识（见
   * src/elementsHistory.ts）：拖拽/缩放/改文字这类会连续触发很多次的操作，
   * 传一个"元素 id + 操作种类"的 key 进来，短时间内的连续调用会被合并成
   * 一条历史，这样一次 Ctrl+Z 能整体退回这次拖拽/这段输入之前，而不是只
   * 退回一个像素或一个字符。不传则每次调用都单独成为一条历史。
   */
  const handleChange = (id: string, patch: Partial<CanvasElement>, coalesceKey?: string) => {
    setElements(
      (prev) => prev.map((el) => (el.id === id ? { ...el, ...patch } : el)),
      coalesceKey,
    )
  }

  // 图片选择：Konva 画布本身不能弹出系统文件选择框，用一个隐藏的原生
  // <input type="file"> 来承接，pendingImageTargetId 记录选择结果要写回哪个元素
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingImageTargetId = useRef<string | null>(null)
  // 非 GIF 图片选择后，先弹裁切面板，确认裁切之后才真正写回元素——
  // 记录"正在裁切哪个文件、结果要写回哪个元素"，面板关闭（取消/确认完）后清空
  const [cropTarget, setCropTarget] = useState<{ file: File; elementId: string } | null>(null)

  const requestImagePick = (id: string) => {
    pendingImageTargetId.current = id
    fileInputRef.current?.click()
  }

  // 压缩前后对比提示（"已优化：3.2MB → 420KB"），选图/裁切确认之后短暂出现，
  // 3 秒后自动消失——跟 saveStatus 是同一个"短暂反馈"模式，见 showSaveStatus
  const [compressionToast, setCompressionToast] = useState<string | null>(null)
  const compressionToastTimeoutRef = useRef<number | undefined>(undefined)
  const showCompressionToast = (text: string) => {
    setCompressionToast(text)
    window.clearTimeout(compressionToastTimeoutRef.current)
    compressionToastTimeoutRef.current = window.setTimeout(() => setCompressionToast(null), 3000)
  }
  useEffect(() => {
    return () => window.clearTimeout(compressionToastTimeoutRef.current)
  }, [])

  /** processImageFile 之后统一的落地逻辑：写回元素内容、展示压缩前后对比、失败弹提示——
   *  直接选图（GIF）和裁切确认之后（其余格式）两条路径共用，不重复写 */
  const applyProcessedImage = (targetId: string, file: File, purpose: ImagePurpose = 'canvas') => {
    // processImageFile 负责校验大小（超过 2MB 弹提示）、按 purpose 等比缩放到
    // 对应上限、转 base64——图片体积控制，见 src/imageProcessing.ts；GIF 会在
    // 其内部被识别出来直接跳过压缩，不受这里传的 purpose 影响
    processImageFile(file, purpose)
      .then(({ dataUrl, originalBytes, compressedBytes }) => {
        handleChange(targetId, { content: dataUrl })
        // GIF 原样读取，压缩前后字节数相等，展示"已优化"没有信息量，跳过——
        // 只在体积确实降下来时才提示，不是黑箱操作但也不无意义地刷屏
        if (compressedBytes < originalBytes) {
          showCompressionToast(`已优化：${formatBytes(originalBytes)} → ${formatBytes(compressedBytes)}`)
        }
      })
      .catch((err) => {
        console.warn('[CanvasModule] 图片处理失败:', err)
        // GIF 过大会 reject 一条明确的中文提示（processImageFile），直接透出给用户；
        // 其余未预期的错误退回通用文案
        window.alert(err instanceof Error && err.message ? err.message : '图片处理失败，请换一张图片试试。')
      })
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const targetId = pendingImageTargetId.current
    e.target.value = '' // 允许连续两次选择同一个文件都能触发 onChange
    if (!file || !targetId) return
    // GIF 走原有逻辑直接处理，不经过裁切面板——裁切面板内部基于 canvas 画
    // 最终结果（renderCrop 会把图片拍扁成一张 PNG），跟 processImageFile
    // 里"GIF 必须原样读取、不能碰 canvas"是同一个道理，裁切这一步一样会
    // 杀死动画，所以 GIF 从选择的那一刻就要绕开整条裁切链路，直接沿用
    // 第一轮的处理方式
    if (file.type === 'image/gif') {
      applyProcessedImage(targetId, file)
      return
    }
    setCropTarget({ file, elementId: targetId })
  }

  const handleCropCancel = () => setCropTarget(null)

  const handleCropConfirm = (croppedFile: File, shape: CropShape) => {
    const targetId = cropTarget?.elementId
    setCropTarget(null)
    if (!targetId) return
    // 圆形/正方形/任意形状通常是头像、图标这类小尺寸构图，矩形通常是更大的
    // 项目配图，按用户选定的裁切形状粗略判断压缩用途，见 ImageCropModal 的注释
    const purpose: ImagePurpose = shape === 'rect' ? 'canvas' : 'thumbnail'
    applyProcessedImage(targetId, croppedFile, purpose)
  }

  // 编辑态下，点击覆盖层以外的任何地方都视为"点击空白处退出并保存"。
  // 状态在输入过程中已经实时写入 elements，这里只需要关闭覆盖层。
  useEffect(() => {
    if (!editingId) return
    const handlePointerDown = (e: MouseEvent) => {
      if (
        editOverlayRef.current &&
        e.target instanceof Node &&
        !editOverlayRef.current.contains(e.target)
      ) {
        setEditingId(null)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [editingId])

  /**
   * 鼠标指针当前是否停在这个模块上（第十轮）。
   *
   * 页面上有七个模块，每个都在 window 上挂了一份 keydown 监听。对"作用于
   * 整个模块"的快捷键（Ctrl+A 全选、Ctrl+V 粘贴）必须判断指针在哪个模块
   * 上，否则按一次 Ctrl+A 会让七个模块同时全选、按一次 Ctrl+V 会往七个
   * 模块里各粘一份。用 ref 而不是 state：它只在事件回调里被读，不影响渲染。
   */
  const isPointerInsideRef = useRef(false)

  /**
   * 粘贴/原地复制：给每个元素换一套新 id、位置右下各偏移 10px，然后追加到
   * 画布上并选中新元素。
   *
   * 偏移是必要的（第十轮 10-4）：完全重叠的话用户看不出粘贴生效了没有，
   * 只会觉得"按了没反应"，然后再按几次，结果叠了一摞不知道有几个的元素。
   * zIndex 一并置顶，新粘出来的东西应该在最上面。
   */
  const pasteElements = useCallback(
    (source: CanvasElement[]) => {
      if (source.length === 0) return
      setElements((prev) => {
        const maxZ = prev.reduce((max, el) => Math.max(max, el.zIndex), 0)
        const copies = source.map((el, index) => ({
          ...el,
          // 原来这里是自己拼的 `Date.now()-index-Math.random()`，跟另外两处
          // 造 id 的方式各不相同。统一收敛到 createElementId，格式一致，
          // 以后改 id 规则也只有一个地方要动
          id: createElementId(el.type),
          x: el.x + PASTE_OFFSET,
          y: el.y + PASTE_OFFSET,
          zIndex: maxZ + 1 + index,
        }))
        pastedIdsRef.current = copies.map((c) => c.id)
        return [...prev, ...copies]
      })
    },
    [setElements],
  )
  /** pasteElements 在 setElements 的 updater 里才知道新 id，用 ref 把它带出来
   *  给下面的 effect 用来选中新元素——updater 里不能直接调 setSelectedIds */
  const pastedIdsRef = useRef<string[]>([])
  useEffect(() => {
    if (pastedIdsRef.current.length === 0) return
    setSelectedIds(pastedIdsRef.current)
    pastedIdsRef.current = []
  }, [elements])

  // 画布快捷键：Delete/Backspace 删除选中元素，Ctrl/Cmd+Z 撤销，
  // Ctrl/Cmd+Shift+Z 或 Ctrl/Cmd+Y 重做，Ctrl/Cmd+A 全选，
  // Ctrl/Cmd+C / V / D 复制粘贴、原地复制，方向键微移，Esc 取消选中。
  // Delete 同时兼容 Backspace——很多笔记本键盘（尤其 Mac）上标着"delete"的键，
  // 浏览器实际报的 e.key 是 'Backspace'，只处理 Delete 会导致这部分用户删不掉元素。
  //
  // 【10-2 边界】编辑文字内容/字号时（editingId 非空）以及焦点停留在任何
  // input/textarea 上时，这些键都必须是正常的文本编辑操作——用户在输入框里
  // 按 Ctrl+A 期望的是"全选这段文字"，不是"全选画布元素"；按 Ctrl+C 是复制
  // 选中的文字，不是复制画布元素。所以下面两行的提前返回是整套快捷键的
  // 前提条件，不能因为新增快捷键而绕过。
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 访客浏览模式下不响应任何编辑快捷键——整个交互面本来就不该让访客碰到，
      // 这里再挡一道防线，即使有人手动往 URL 里拼快捷键也不会生效
      if (!isEditMode) return
      if (editingId) return
      const activeTag = document.activeElement?.tagName
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return

      const modifier = e.ctrlKey || e.metaKey
      if (modifier && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (modifier && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault()
        redo()
        return
      }

      // Ctrl+A 全选当前模块内的元素。只有鼠标指针停在这个模块上时才响应——
      // 页面上有七个模块，每个都监听全局 keydown，不加这个判断按一次
      // Ctrl+A 会让七个模块同时全选，那不是任何人想要的结果
      if (modifier && (e.key === 'a' || e.key === 'A')) {
        if (!isPointerInsideRef.current) return
        e.preventDefault()
        setSelectedIds(elements.map((el) => el.id))
        return
      }

      // Ctrl+C / Ctrl+V / Ctrl+D：复制、粘贴、原地复制
      if (modifier && (e.key === 'c' || e.key === 'C')) {
        if (selectedIds.length === 0) return
        e.preventDefault()
        sharedClipboard = elements.filter((el) => selectedIds.includes(el.id))
        return
      }
      if (modifier && (e.key === 'v' || e.key === 'V')) {
        if (!isPointerInsideRef.current || sharedClipboard.length === 0) return
        e.preventDefault()
        pasteElements(sharedClipboard)
        return
      }
      if (modifier && (e.key === 'd' || e.key === 'D')) {
        if (selectedIds.length === 0) return
        e.preventDefault()
        pasteElements(elements.filter((el) => selectedIds.includes(el.id)))
        return
      }

      // Esc 取消选中（关闭面板由各面板自己的 useDialogA11y 处理，第九轮）
      if (e.key === 'Escape') {
        if (selectedIds.length === 0) return
        setSelectedIds([])
        return
      }

      // 方向键微移：1px，按住 Shift 是 10px
      if (ARROW_DELTAS[e.key]) {
        if (selectedIds.length === 0) return
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const [dx, dy] = ARROW_DELTAS[e.key]
        const moving = new Set(selectedIds)
        setElements(
          (prev) =>
            prev.map((el) => (moving.has(el.id) ? { ...el, x: el.x + dx * step, y: el.y + dy * step } : el)),
          // 连按方向键合并成一条历史，否则按 20 下要 Ctrl+Z 二十次才退得回去
          `nudge:${selectedIds.join(',')}`,
        )
        return
      }

      if (selectedIds.length === 0) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      e.preventDefault()
      // 删错了现在可以 Ctrl+Z 撤回来，但删除仍然是破坏性最强的一步操作，
      // confirm 保留着当第一道防线（UX_REVIEW.md F4）。多选时文案带上数量，
      // 免得用户以为只删了当前那一个
      const message =
        selectedIds.length > 1
          ? `确定要删除选中的 ${selectedIds.length} 个元素吗？（删除后可以按 Ctrl+Z 撤销）`
          : '确定要删除这个元素吗？（删除后可以按 Ctrl+Z 撤销）'
      if (!window.confirm(message)) return
      const doomed = new Set(selectedIds)
      setElements((prev) => prev.filter((el) => !doomed.has(el.id)))
      setSelectedIds([])
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedIds, editingId, isEditMode, setElements, undo, redo, elements, pasteElements])

  /**
   * 点击元素时的选中逻辑。
   * - 普通点击：单选这一个，并把它的 zIndex 置为最大值+1（"点哪个哪个置顶"）
   * - Shift+点击：把它加进/移出当前选中集合（多选），**不**改 zIndex——多选
   *   时逐个置顶会把用户精心排好的层级顺序打乱，而且加选的目的是批量操作
   *   位置，不是调整层级
   */
  const handleSelect = (id: string, shiftKey: boolean) => {
    if (shiftKey) {
      setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
      return
    }
    setSelectedIds([id])
    setElements((prev) => {
      const maxZIndex = Math.max(...prev.map((el) => el.zIndex))
      const target = prev.find((el) => el.id === id)
      if (!target || target.zIndex === maxZIndex) return prev
      return prev.map((el) =>
        el.id === id ? { ...el, zIndex: maxZIndex + 1 } : el,
      )
    })
  }

  /**
   * 共用的 Transformer 需要拿到每个元素的 Konva 节点实例，子组件在挂载/
   * 节点类型切换时通过这个回调上报（见 canvasElementHooks 的 useNodeRegistration）。
   * 用 ref 存表而不是 state：节点注册是渲染的副产物，放进 state 会在渲染
   * 过程中再触发一轮渲染。
   */
  const nodeRegistry = useRef(new Map<string, Konva.Node>())
  const transformerRef = useRef<Konva.Transformer>(null)
  // 组拖拽结束时要读"当前选中了哪些"，但那个回调是 useCallback 缓存的，
  // 直接闭包捕获 selectedIds 会拿到过期值；用 ref 同步一份最新的
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const handleNodeRef = useCallback((id: string, node: Konva.Node | null) => {
    if (node) nodeRegistry.current.set(id, node)
    else nodeRegistry.current.delete(id)
  }, [])

  // 选中集合变化（或元素增删改导致节点重建）时，把 Transformer 重新绑到
  // 当前选中的那些节点上。elements 也作为依赖：图片从占位 Rect 换成真实
  // Image 时节点实例会变，必须重新绑定，否则选中框会留在已经销毁的旧节点上
  useEffect(() => {
    const tr = transformerRef.current
    if (!tr) return
    const nodes = selectedIds
      .map((id) => nodeRegistry.current.get(id))
      .filter((n): n is Konva.Node => Boolean(n))
    tr.nodes(nodes)
    tr.getLayer()?.batchDraw()
  }, [selectedIds, elements, editingId])

  /**
   * 多选状态下拖动其中任意一个元素，整组一起移动——这件事**不需要我们自己
   * 实现**：Konva 的 Transformer 只要挂了多个节点，拖其中任何一个时就会把
   * 其余节点按同样的位移一起带走。这里只需要在松手时把所有选中节点的最终
   * 位置一次性写回 React state（整组算一条历史记录，一次 Ctrl+Z 整体撤销）。
   *
   * 实现时踩过的坑，记录下来免得以后又"补"一遍：一开始自己写了一套组拖拽，
   * 在 dragmove 里把其余节点设成"起始位置 + 位移"。结果实测每个非拖拽元素
   * 都移动了两倍距离——因为我们先把它们设到了 start+dx（绝对位置），紧接着
   * Konva 自己的多节点联动又在此基础上叠加了一次 +dx。删掉自己那套之后行为
   * 才正确。
   *
   * 组拖拽期间不做对齐吸附：多个元素各有各的边缘，同时吸附会互相打架，
   * 到底以哪个元素的哪条边为准没有直观答案。单个元素拖拽的吸附完全不受影响。
   */
  const handleGroupDragEnd = useCallback(() => {
    const ids = selectedIdsRef.current
    if (ids.length === 0) return
    const finals = new Map<string, { x: number; y: number }>()
    for (const id of ids) {
      const node = nodeRegistry.current.get(id)
      if (node) finals.set(id, { x: node.x(), y: node.y() })
    }
    setElements((prev) =>
      prev.map((el) => {
        const pos = finals.get(el.id)
        return pos ? { ...el, x: pos.x, y: pos.y } : el
      }),
    )
  }, [setElements])

  const handleSave = () => {
    // 真正的持久化：把当前 elements 上报给 App.tsx，写进内存里的
    // profileData/contentData，供"导出配置"按钮下载成 JSON 文件
    onSave(elements)
    // 只要 onSave 执行了就算"这次改动已经保存"，不依赖下面 localStorage
    // 这个离线缓存是否写入成功——localStorage 失败只是丢了刷新兜底，不影响
    // 已经上报给 App.tsx 的正式持久化路径，不应该继续显示"有未保存的改动"。
    // 同步把基准 ref 更新成当前这份 elements，后续再变化才会重新判定 dirty
    savedElementsRef.current = elements
    setIsDirty(false)
    try {
      // 顺手写一份到 localStorage，作为这个模块的离线缓存——刷新页面时
      // loadInitialElements 优先读这里，避免刷新丢刚编辑但还没导出的内容
      localStorage.setItem(storageKey(moduleId), JSON.stringify(elements))
      showSaveStatus('saved')
    } catch (err) {
      /**
       * localStorage 写不进去的两种常见原因（第八轮）：
       *   1. 容量超限——图片以 base64 存进 content，几张大图就能顶到浏览器
       *      通常 5~10MB 的上限；
       *   2. 浏览器隐私模式 / 站点存储被禁用，`setItem` 直接抛异常。
       *
       * **这两种情况都不该影响正式的持久化链路**：改动已经通过上面的
       * onSave 上报给 App.tsx 了，"导出配置"照样能导出完整内容，丢的只是
       * "刷新页面自动恢复"这个便利。所以这里不再显示"保存失败"（那会让人
       * 以为改动没了、进而重编一遍），而是明确告诉用户发生了什么、该做什么。
       */
      console.warn(`[CanvasModule:${moduleId}] 写入 localStorage 失败（容量超限或存储被禁用）:`, err)
      savedElementsRef.current = elements
      setIsDirty(false)
      setStorageWarning('当前环境无法自动保存（存储已满或被浏览器禁用）。改动仍在页面里，请及时点"导出配置"。')
    }
  }
  void handleSave

  /**
   * 新增元素统一走这里：默认位置如果跟已有内容明显重叠就稍微错开
   * （见 findNonOverlappingPosition），追加到 elements 末尾、zIndex
   * 设为最大值+1、并直接选中它。
   */
  const addElement = (partial: Omit<CanvasElement, 'id' | 'zIndex'>) => {
    // 不直接用 crypto.randomUUID()：它仅在安全上下文可用，局域网 HTTP 地址
    // 下不存在（见 src/utils/uuid.ts）
    const id = createElementId(partial.type)
    setElements((prev) => {
      const maxZIndex = prev.length ? Math.max(...prev.map((el) => el.zIndex)) : 0
      const { x, y } = findNonOverlappingPosition(partial, prev, stageSize.width, stageSize.height)
      return [...prev, { ...partial, id, x, y, zIndex: maxZIndex + 1 }]
    })
    setSelectedIds([id])
  }

  const handleAddText = () => {
    addElement({
      type: 'text',
      x: 20,
      y: 20,
      width: 160,
      height: 50,
      rotation: 0,
      content: '新文本',
      fontSize: 20,
    })
  }

  const handleAddImage = () => {
    addElement({
      type: 'image',
      x: 20,
      y: 20,
      // 120x90（原来 140x100）：默认状态下不要占太大比例，UX_REVIEW.md F10
      width: 120,
      height: 90,
      rotation: 0,
      content: PLACEHOLDER_IMAGE_CONTENT,
      lockAspectRatio: true,
    })
  }

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return
    const message =
      selectedIds.length > 1
        ? `确定要删除选中的 ${selectedIds.length} 个元素吗？（可用 Ctrl+Z 撤销）`
        : '确定要删除这个元素吗？（可用 Ctrl+Z 撤销）'
    if (!window.confirm(message)) return
    const doomed = new Set(selectedIds)
    setElements((prev) => prev.filter((el) => !doomed.has(el.id)))
    setSelectedIds([])
  }

  const editingElement = elements.find((el) => el.id === editingId) ?? null
  const selectedElement = elements.find((el) => el.id === selectedId) ?? null

  // 对齐辅助线：拖拽/缩放期间，正在操作的元素当前包围盒（用于画间距提示线），
  // 以及命中的对齐参考线位置（用于画贴齐提示线）。两者都只在交互进行中非空，
  // 交互结束（onDragEnd/onTransformEnd）时清空。
  const [activeBox, setActiveBox] = useState<Box | null>(null)
  const [activeGuides, setActiveGuides] = useState<{
    verticalGuides: number[]
    horizontalGuides: number[]
  }>({ verticalGuides: [], horizontalGuides: [] })

  const handleInteractionUpdate = (
    box: Box | null,
    guides: { verticalGuides: number[]; horizontalGuides: number[] } | null,
  ) => {
    setActiveBox(box)
    setActiveGuides(guides ?? { verticalGuides: [], horizontalGuides: [] })
  }

  /**
   * 跨模块图片尺寸参考线（第二十九轮）：只在"单选一张图片并且正在用
   * Transformer 的手柄缩放"时命中。
   *
   * ⚠️ 特意**不**改 boundBoxFunc、也**不**改上面共用 `<Transformer>` 已有的
   * `onTransform` 属性——那两处是全部元素（文字/图片/多选）resize 都要
   * 经过的核心路径，改动风险面大。Konva 的节点对同一个事件支持挂多个
   * 独立监听器，这里改用 `transformerRef.current.on('transform', ...)`
   * 原生 API 另外挂一个监听器，跟 JSX 那个 `onTransform` 属性互不干扰、
   * 互不知道对方存在——这个 effect 从头到尾不读也不写 boundBoxFunc/
   * 已有 onTransform 的任何一行代码，只是从旁边"偷听"同一个事件。
   *
   * 'transform'/'transformend' 是 Konva Transformer 专属事件，只在用户
   * 拖拽变换手柄时触发，跟平移（dragmove/dragend，完全独立的另一套事件）
   * 天然不会混——这就是"只在 resize、不影响 move"这条限制不需要额外
   * 判断就自动成立的原因。
   */
  const [imageSizeHint, setImageSizeHint] = useState<{
    targetModuleId: string
    targetLabel: string
    width: number
    height: number
  } | null>(null)
  useEffect(() => {
    const tr = transformerRef.current
    if (!tr || !isEditMode || !isActiveEditor) return
    const handleTransform = () => {
      if (isMultiSelect || selectedElement?.type !== 'image') return
      const node = tr.nodes()[0]
      if (!node) { setImageSizeHint(null); return }
      // Konva 缩放过程中先拉伸 scaleX/scaleY，真正的 width/height 折算发生在
      // onTransformEnd（见 canvasElementHooks.ts 的 useDragTransformHandlers）
      // ——这里只是读取当前值做比较，不写回，不会跟那条已有逻辑打架。
      const widthPx = node.width() * node.scaleX() * scale
      const heightPx = node.height() * node.scaleY() * scale
      const match = findCloseImageSize(moduleId, widthPx, heightPx)
      setImageSizeHint(match ? { targetModuleId: match.moduleId, targetLabel: match.moduleLabel, width: match.width, height: match.height } : null)
    }
    const handleTransformEnd = () => setImageSizeHint(null)
    tr.on('transform', handleTransform)
    tr.on('transformend', handleTransformEnd)
    return () => {
      tr.off('transform', handleTransform)
      tr.off('transformend', handleTransformEnd)
      setImageSizeHint(null)
    }
  }, [isEditMode, isActiveEditor, isMultiSelect, selectedElement?.id, selectedElement?.type, moduleId, scale])

  /**
   * 框选：在画布空白处按下并拖动，拉出一个矩形，松手时把跟这个矩形有交集的
   * 元素全部选中。marquee 为 null 表示当前没在框选。
   * 起点用 Stage 内部坐标（getPointerPosition 已经是相对 Stage 的坐标，且
   * 不受外层 CSS transform: scale() 影响，跟元素坐标在同一个坐标系里）。
   */
  const [marquee, setMarquee] = useState<{ startX: number; startY: number; x: number; y: number } | null>(null)

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    // 只有点在空白处（事件目标就是 Stage 本身）才开始框选/取消选中；点在
    // 元素上时交给元素自己的 onClick 处理
    if (e.target !== e.target.getStage()) return
    if (!isEditMode) {
      setSelectedIds([])
      return
    }
    const pos = e.target.getStage()?.getPointerPosition()
    if (!pos) return
    setSelectedIds([])
    setMarquee({ startX: pos.x, startY: pos.y, x: pos.x, y: pos.y })
  }

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!marquee) return
    const pos = e.target.getStage()?.getPointerPosition()
    if (!pos) return
    setMarquee({ ...marquee, x: pos.x, y: pos.y })
  }

  const handleStageMouseUp = () => {
    if (!marquee) return
    const rect = normalizeMarquee(
      { x: marquee.startX, y: marquee.startY },
      { x: marquee.x, y: marquee.y },
    )
    setMarquee(null)
    // 几乎没有拖动距离时当成"点击空白处取消选中"，不要因为手抖的几像素就
    // 触发一次意料之外的框选
    if (rect.width < 3 && rect.height < 3) return
    setSelectedIds(elementsIntersectingBox(rect, elements))
  }

  const marqueeRect = marquee
    ? normalizeMarquee({ x: marquee.startX, y: marquee.startY }, { x: marquee.x, y: marquee.y })
    : null

  // 上下文编辑器是双击后才插入 DOM 的。不能只在 render 当下 document.getElementById：
  // 那一刻浮层可能尚未 commit，首次双击会找不到工具栏宿主。用 layout effect 在
  // 同一帧 DOM 提交后再连接，切换模块时也会自动迁到新的浮层。
  const [editorToolsHost, setEditorToolsHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!isEditMode || !isActiveEditor) {
      setEditorToolsHost(null)
      return
    }
    setEditorToolsHost(document.getElementById('module-editor-tools'))
  }, [isEditMode, isActiveEditor])
  const isTravelRouteWidget = contentKind === 'widget' && templateId === 'travel-map'
  const travelSeed = isTravelRouteWidget ? (seed as ContentItemSeed) : null
  // 日历/时钟小组件（第十七轮）：跟旅行航迹同一个模式——实际画面是叠在
  // Stage 上面的纯 SVG 组件，不是 elements[] 里的自由画布元素
  const isCalendarWidget = contentKind === 'widget' && templateId === 'calendar'
  const isClockWidget = contentKind === 'widget' && templateId === 'clock'
  const isInlineChipWidget = contentKind === 'widget' && (templateId === 'interests' || templateId === 'location')
  const widgetAccentColor = (isCalendarWidget || isClockWidget) ? (seed as ContentItemSeed).accentColor : undefined
  const inlineChips = isInlineChipWidget
    ? (templateId === 'location'
      ? (seed as ContentItemSeed).oneLiner.split('\n').map((item) => item.trim()).filter(Boolean)
      : (seed as ContentItemSeed).oneLiner.split(/[·,，、\n]/).map((item) => item.trim()).filter(Boolean))
    : []

  return (
    // 编辑模式下有未保存改动时边框变橙色（UX_REVIEW.md F3）——编辑到一半还没点
    // "保存"是很容易发生的中间状态，之前没有任何视觉区分，容易让人误以为已经
    // 存了、刷新/切换页面就会丢掉这次改动（localStorage 兜底不丢，但用户自己
    // 不知道这件事）。访客模式没有编辑能力，不需要这个提示。
    <div
      ref={moduleFrameRef}
      // 记录指针是否停在这个模块上，供 Ctrl+A / Ctrl+V 判断"作用于哪个模块"
      // （第十轮）。页面上有七个模块，不判断的话按一次会七个一起响应
      onMouseEnter={() => (isPointerInsideRef.current = true)}
      onMouseLeave={() => (isPointerInsideRef.current = false)}
      className={`flex h-full w-full flex-col gap-2 overflow-visible ${isBareSurface ? 'p-0' : 'rounded-lg border p-2'} ${
        isBareSurface
          ? isEditMode && isActiveEditor && isDirty ? 'outline outline-1 outline-warning' : ''
          : isEditMode && isActiveEditor && isDirty ? 'border-warning' : 'border-line'
      }`}
    >
      {/* localStorage 不可用的提示（8-4）。不自动消失，也给一个手动关闭的
          入口——它要求用户去做一件事（导出配置），闪一下就没了等于没说 */}
      {isEditMode && storageWarning && (
        <div
          role="alert"
          className="flex flex-none items-start gap-2 rounded bg-danger-soft px-2 py-1.5 text-xs text-danger"
        >
          <span className="flex-1">{storageWarning}</span>
          <button
            type="button"
            onClick={() => setStorageWarning(null)}
            className="flex-none px-1 underline"
            aria-label="关闭这条提示"
          >
            知道了
          </button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
      {editorToolsHost && createPortal(
        <CanvasToolbar
          compressionToast={compressionToast}
          onAddText={handleAddText}
          onAddImage={handleAddImage}
          selectedElement={selectedElement}
          currentThemeTextColor={colors.textDefault}
          onChangeColor={(color) =>
            // 传 undefined 会把 color 设成 undefined，也就是回到"未指定"——
            // 导出时 JSON.stringify 会直接丢掉值为 undefined 的键，存量文件
            // 里不会留下一个空的 color 字段（见 canvasTheme.ts 的 resolveTextFill）
            selectedElement && handleChange(selectedElement.id, { color })
          }
          onChangeFontSize={(fontSize) => {
            if (!selectedElement || !Number.isFinite(fontSize)) return
            handleChange(selectedElement.id, { fontSize: Math.max(10, Math.min(72, fontSize)) })
          }}
          onChangeAlt={(alt) =>
            // 逐字符输入合并成一条历史，跟改文字内容是同一个处理方式
            selectedElement && handleChange(selectedElement.id, { alt }, `edit-alt:${selectedElement.id}`)
          }
          onChangeLockAspectRatio={(locked) =>
            selectedElement && handleChange(selectedElement.id, { lockAspectRatio: locked })
          }
          onUndo={undo}
          onRedo={redo}
          canUndo={undoAvailable}
          canRedo={redoAvailable}
          onDeleteSelected={handleDeleteSelected}
          selectedCount={selectedIds.length}
        />
      , editorToolsHost)}
      {/*
        canvasAreaRef 这层是纯粹的"宽度测量 + 占位"容器：w-full 让它跟着所在
        flex 列的实际宽度变化（ResizeObserver 量的就是它），高度按当前 scale
        换算成 CANVAS_DESIGN_HEIGHT*scale，撑开跟内部缩放内容一致的空间，
        避免布局塌陷或者跟下面的保存按钮重叠。

        里面这层固定尺寸 CANVAS_DESIGN_WIDTH x CANVAS_DESIGN_HEIGHT 的 div 才是
        真正的"画作"——Stage 永远按这个固定尺寸渲染，元素坐标不随容器变化，
        只用 CSS transform: scale() 把整体画面缩小显示到实际容器宽度，内部
        元素的相对位置关系完全不变（第四轮响应式改造的核心机制，见文件顶部
        注释）。编辑覆盖层也放在这层里面，坐标系继续跟 Stage 内部坐标 1:1
        对齐，缩放会跟着父级一起生效，不需要额外换算。
      */}
      {/*
        画布内容的文字替代（第九轮 9-6）。

        Konva 把整个模块画成一张位图——对读屏软件、搜索引擎、以及任何不
        执行 canvas 的抓取器来说，这里是**完全空白**的。作品集恰恰是最需要
        被读到的那类内容（HR 可能用读屏工具，搜索引擎收录也全靠这个），
        所以把画布里的文字元素内容和图片的 alt 依次输出成一段视觉上不可见、
        但读屏软件能正常读到的文本。

        按 zIndex 之外的**视觉顺序**（先上后下、同高再从左到右）排列，
        读出来的顺序才跟看到的一致；用 zIndex 排会变成"按层级"读，跟阅读
        顺序没有关系。
      */}
      <div className="sr-only">
        {[...elements]
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((el) => (el.type === 'text' ? el.content : el.alt))
          .filter((text): text is string => !!text && text.trim().length > 0)
          .join('。')}
      </div>
      <div
        ref={canvasAreaRef}
        // flex-none 是必须的：这一层的高度是按 scale 算好的（
        // CANVAS_DESIGN_HEIGHT * scale），它必须**保持**这个高度。不加的话
        // 它作为 flex 子项默认 flex-shrink:1，工具栏一展开就轮到它被压扁，
        // 于是滚动条不出现、画布内容反而被裁掉一截——按钮是保住了，代价是
        // 用户看不全自己的画。加上之后多出来的高度由外层滚动区吸收，
        // 画布始终完整，滚一下就能看到。
        className="relative w-full min-w-0 flex-none"
        style={{
          height: stageSize.height * scale,
          // 访客模式下画布纯展示。触屏上如果不显式放行纵向手势，手指落在
          // 画布上往下滑会被 canvas 吃掉、页面滚不动——手机上每个模块都占
          // 大半屏，等于整页几乎划不动（第六轮 6-4）
          touchAction: isEditMode ? undefined : 'pan-y',
        }}
      >
        <div
          className="canvas-scale-layer absolute left-0 top-0"
          style={{ width: stageSize.width, height: stageSize.height, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          {travelSeed && (
            <div className="pointer-events-none absolute left-0 top-0 z-10">
              <TravelRouteWidget
                routeStops={travelSeed.routeStops ?? []}
                visitedPlaces={travelSeed.visitedPlaces ?? []}
                width={stageSize.width}
                height={stageSize.height}
              />
            </div>
          )}
          {isCalendarWidget && (
            // 日历内容固定（月视图网格），不会随容器变大而"有更多东西可画"，
            // 但容器比设计尺寸大时应该整体放大铺满，而不是维持原大小晾在
            // 中间留白——CalendarWidget 内部把网格坐标钉死在设计尺寸的
            // viewBox 里、只用外面这个 width/height 控制 <svg> 标签本身的
            // 显示大小，靠 SVG 原生的 viewBox 缩放把整份日历（数字、格子、
            // 今天圆点全部一起）等比放大铺满，不是"留白变多"也不是"只有
            // 外框变大、内容还是那么小"。
            <div className="pointer-events-none absolute left-0 top-0 z-10">
              <CalendarWidget accentColor={widgetAccentColor} width={stageSize.width} height={stageSize.height} />
            </div>
          )}
          {isClockWidget && (
            <div className="pointer-events-none absolute left-0 top-0 z-10">
              <ClockWidget accentColor={widgetAccentColor} width={stageSize.width} height={stageSize.height} />
            </div>
          )}
          <Stage
            ref={stageRef}
            width={stageSize.width}
            height={stageSize.height}
            className={isBareSurface ? (isEditMode && isActiveEditor ? 'module-surface-bare border border-dashed border-line-strong' : 'module-surface-bare') : (
              isEditMode ? 'module-surface border border-dashed border-line-strong' : 'module-surface border border-line'
            )}
            // 访客模式整个 Stage 不参与命中测试：元素本来就不可拖拽/编辑，
            // 关掉 listening 之后连事件监听都不挂，触屏上不可能误触发任何
            // 交互，滚动/缩放手势也不会被 canvas 截走
            listening={isEditMode ? isActiveEditor : elements.some((element) => !!element.linkHref)}
            onMouseDown={isEditMode && isActiveEditor ? handleStageMouseDown : undefined}
            onMouseMove={isEditMode && isActiveEditor ? handleStageMouseMove : undefined}
            onMouseUp={isEditMode && isActiveEditor ? handleStageMouseUp : undefined}
            // 鼠标拖到画布外面松开时也要结束框选，否则选框会一直挂在那里
            onMouseLeave={isEditMode && isActiveEditor ? handleStageMouseUp : undefined}
          >
            <Layer>
              {(isInlineChipWidget ? [] : [...elements])
                .sort((a, b) => a.zIndex - b.zIndex)
                .map((el) =>
                  el.type === 'text' ? (
                    <EditableText
                      key={el.id}
                      element={el}
                      elements={elements}
                      stageSize={stageSize}
                      isSelected={selectedIds.includes(el.id)}
                      isEditing={el.id === editingId}
                      isEditMode={isEditMode}
                      onSelect={(shiftKey) => handleSelect(el.id, shiftKey)}
                      onStartEdit={() => {
                        handleSelect(el.id, false)
                        setEditingId(el.id)
                      }}
                      onChange={(patch) => handleChange(el.id, patch, `interaction:${el.id}`)}
                      onNodeRef={handleNodeRef}
                      onInteractionUpdate={handleInteractionUpdate}
                      isMultiSelected={isMultiSelect && selectedIds.includes(el.id)}
                      onGroupDragEnd={handleGroupDragEnd}
              />
                  ) : (
                    <EditableImage
                      key={el.id}
                      element={el}
                      elements={elements}
                      stageSize={stageSize}
                      isSelected={selectedIds.includes(el.id)}
                      isEditMode={isEditMode}
                      onSelect={(shiftKey) => handleSelect(el.id, shiftKey)}
                      onRequestImagePick={() => requestImagePick(el.id)}
                      onChange={(patch) => handleChange(el.id, patch, `interaction:${el.id}`)}
                      onNodeRef={handleNodeRef}
                      onInteractionUpdate={handleInteractionUpdate}
                      isMultiSelected={isMultiSelect && selectedIds.includes(el.id)}
                      onGroupDragEnd={handleGroupDragEnd}
                    />
                  ),
                )}
              {/* 整个模块共用一个 Transformer，可以同时绑定多个节点（多选）。
                  绑定关系由上面那个 effect 按 selectedIds 维护，这里只声明外观。 */}
              {isEditMode && isActiveEditor && (
                <Transformer
                  ref={transformerRef}
                  rotateEnabled={false}
                  // 只有"单选一张图片且它勾了锁定比例"时才保持宽高比：文字框
                  // 拉宽/压扁比强制保比例更常用；多选时各元素比例互不相同，
                  // 统一锁比例没有合理答案
                  keepRatio={!isMultiSelect && selectedElement?.type === 'image' && (selectedElement.lockAspectRatio ?? true)}
                  boundBoxFunc={(oldBox, newBox) => {
                    if (newBox.width < 20 || newBox.height < 20) return oldBox
                    // 文字的字号属于内容而不是盒子尺寸。只允许拉宽文字框来
                    // 改换行范围，锁定高度避免 Transformer 用 scaleY 把字压扁。
                    if (!isMultiSelect && selectedElement?.type === 'text') return { ...newBox, height: oldBox.height }
                    // 多选时不做吸附：多个元素各有各的边缘，同时吸附会互相打架
                    if (isMultiSelect || !selectedElement) return newBox
                    // 锁定比例时也不吸附：吸附要单独改动某一条边，必然破坏宽高比，
                    // 跟用户明确打开的"锁定比例"开关冲突，以用户的显式选择为准
                    if (selectedElement.type === 'image' && (selectedElement.lockAspectRatio ?? true)) return newBox
                    return snapTransformBox(
                      selectedElement.id,
                      newBox,
                      elements,
                      stageSize,
                      transformerRef.current,
                      handleInteractionUpdate,
                    )
                  }}
                  // 选中框和缩放控制柄属于工具层，跟着主题走没有争议（第五轮）。
                  // Konva 不认 var()，颜色由 useCanvasColors 解析后传进来
                  borderStroke={colors.toolAccent}
                  anchorStroke={colors.toolAccent}
                  anchorFill={colors.handleFill}
                  onTransform={() => {
                    if (isMultiSelect || selectedElement?.type !== 'text') return
                    const node = transformerRef.current?.nodes()[0]
                    if (!node) return
                    node.width(Math.max(20, node.width() * node.scaleX()))
                    node.scaleX(1)
                    node.scaleY(1)
                  }}
                />
              )}
            </Layer>
            {/* 对齐辅助线/间距提示线独立一层，画在所有元素之上；listening=false
                让这一层不参与命中测试，不会挡住底下元素的点击/拖拽 */}
            <Layer listening={false}>
              <GuideOverlay box={activeBox} guides={activeGuides} stageSize={stageSize} />
              {marqueeRect && (
                <Rect
                  x={marqueeRect.x}
                  y={marqueeRect.y}
                  width={marqueeRect.width}
                  height={marqueeRect.height}
                  fill={colors.marqueeFill}
                  stroke={colors.toolAccent}
                  strokeWidth={1}
                  dash={[4, 4]}
                />
              )}
            </Layer>
          </Stage>
          {isInlineChipWidget && onWidgetChipsChange && (
            <InlineChipWidget
              title={(seed as ContentItemSeed).title}
              chips={inlineChips}
              stacked={templateId === 'location'}
              isEditMode={isEditMode}
              isActiveEditor={isActiveEditor}
              onChange={onWidgetChipsChange}
              width={stageSize.width}
              height={stageSize.height}
            />
          )}
          {editingElement && (
            <TextEditOverlay
              editingElement={editingElement}
              overlayRef={editOverlayRef}
              // 文字内容/字号是逐字符触发的，按"元素 id + 改的是哪个字段"合并
              // 历史：连续打字算一条，改完字号再改内容则分成两条
              onChange={(patch) =>
                handleChange(
                  editingElement.id,
                  patch,
                  `edit-text:${editingElement.id}:${Object.keys(patch).join(',')}`,
                )
              }
            />
          )}
        </div>
      </div>
      </div>
      {isEditMode && isActiveEditor && (
        <>
          {/* 隐藏的原生文件选择框，供所有图片元素共用；触发对象由 pendingImageTargetId 记录 */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelected}
            className="hidden"
          />
          {cropTarget && (
            <Suspense fallback={null}>
              <ImageCropModal file={cropTarget.file} onCancel={handleCropCancel} onConfirm={handleCropConfirm} />
            </Suspense>
          )}
          {imageSizeHint && (
            <ImageSizeHintOverlay
              sourceModuleId={moduleId}
              targetModuleId={imageSizeHint.targetModuleId}
              targetLabel={imageSizeHint.targetLabel}
              width={imageSizeHint.width}
              height={imageSizeHint.height}
            />
          )}
        </>
      )}
    </div>
  )
}
