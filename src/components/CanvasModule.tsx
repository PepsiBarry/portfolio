import { useEffect, useRef, useState } from 'react'
import { Stage, Layer, Line, Rect, Text, Image as KonvaImage, Transformer } from 'react-konva'
import type Konva from 'konva'
import { buildTemplate, CANVAS_DESIGN_WIDTH, CANVAS_DESIGN_HEIGHT } from '../templates'
import { computeEdgeSpacing, computeSnap, type Box } from '../alignmentGuides'
import { processImageFile, formatBytes, type ImagePurpose } from '../imageProcessing'
import ImageCropModal from './ImageCropModal'
import type { CropShape } from '../imageCrop'
import {
  PLACEHOLDER_IMAGE_CONTENT,
  type CanvasElement,
  type ContentKind,
  type ContentSeed,
} from '../types'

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
 * 整体缩小展示（只缩小不放大，见下面 computeScale）。这样手机上窄容器
 * 拿到的是缩小版但内部元素相对位置完全不变的同一份画作，不是"重新排版"。
 */

/** 缩放比例：容器实际宽度相对设计宽度的比值，封顶 1（只缩小，不放大，
 *  避免宽容器把内容硬拉伸得又大又糊，超出的部分留白就好） */
function computeScale(containerWidth: number): number {
  if (containerWidth <= 0) return 1
  return Math.min(1, containerWidth / CANVAS_DESIGN_WIDTH)
}

/**
 * 按模块 id 存进 localStorage，只影响当前访客的浏览器，不影响仓库内容——
 * 这符合 CLAUDE.md 里"访客拖拽调整保存在 localStorage"的设定，同时也是
 * 站主编辑时的离线缓存（刷新页面不用重头再编一遍）。真正写回仓库的正式
 * 持久化路径是 onSave 回调 -> App.tsx 内存状态 -> "导出配置"下载 JSON ->
 * 手动替换 /config 文件 -> git commit，见本文件顶部注释。
 */
function storageKey(moduleId: string): string {
  return `canvas-module:${moduleId}`
}

/** 从 localStorage 读取某个模块之前保存过的画布内容；读不到或格式不对返回 null */
function loadFromLocalStorage(moduleId: string): CanvasElement[] | null {
  try {
    const raw = localStorage.getItem(storageKey(moduleId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const isValid =
      Array.isArray(parsed) &&
      parsed.every(
        (el) =>
          el &&
          typeof el.id === 'string' &&
          (el.type === 'text' || el.type === 'image'),
      )
    return isValid ? parsed : null
  } catch {
    return null
  }
}

/**
 * 决定初始画布元素来自哪里，优先级从高到低：
 *   1. 当前浏览器 localStorage 里该模块的本地编辑记录（访客本地体验，不影响仓库）
 *   2. seed.canvasElements（config/*.json 里已保存的内容，若非 null）
 *   3. 按 contentKind 生成的官方模板（该内容第一次出现、从未被保存过）
 */
function loadInitialElements(
  moduleId: string,
  contentKind: ContentKind,
  seed: ContentSeed,
): CanvasElement[] {
  const stored = loadFromLocalStorage(moduleId)
  if (stored) return stored
  if (seed.canvasElements) return seed.canvasElements
  return buildTemplate(contentKind, seed)
}

/** 简单的矩形重叠判定（AABB），不考虑旋转——够用于下面"新增元素避免完全叠在
 *  一起"这个场景，不需要真正的碰撞检测算法 */
function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** 新增元素时每次尝试的固定错开步长（像素） */
const ADD_ELEMENT_OFFSET_STEP = 20
/** 最多尝试错开几次——避免画布极端拥挤时无限找位置，找不到就用最后一次尝试的位置 */
const ADD_ELEMENT_MAX_TRIES = 10

/**
 * 新增元素的默认位置如果跟已有元素明显重叠，按固定步长（ADD_ELEMENT_OFFSET_STEP）
 * 沿对角线级联错开，直到不再重叠或达到尝试次数上限——不做真正的碰撞检测/自动
 * 排版算法，只是避免"点了添加按钮，新元素跟已有内容完全叠在一起、看起来像没
 * 反应"这个问题（UX_REVIEW.md F6）。
 *
 * 级联的起点用 existing.length（已有多少个元素）而不是每次都从 0 开始数——
 * 否则连续点几次"添加"，每次都沿着同一条从 (desired.x, desired.y) 出发、
 * 步长相同的对角线走同样多步，画布比较拥挤时会全部卡在同一个"最后一步仍然
 * 重叠但已经到达尝试上限"的终点，反而集体叠在一起（这是实现时实测出来的真实
 * 问题：连续新增 3 次文字，3 个新元素最后全部落在完全相同的坐标上）。用
 * existing.length 错开起点后，连续新增时每一次的搜索路径都不一样，不会再
 * 收敛到同一个点。
 */
function findNonOverlappingPosition(
  desired: { x: number; y: number; width: number; height: number },
  existing: CanvasElement[],
): { x: number; y: number } {
  // 先原样试一次：画布本来是空的、或者默认位置本来就没跟任何已有元素重叠，
  // 直接用原始位置，不用平白无故偏移
  if (!existing.some((el) => boxesOverlap(desired, el))) {
    return { x: desired.x, y: desired.y }
  }
  const startStep = existing.length
  let lastCandidate = { x: desired.x, y: desired.y }
  for (let i = 0; i < ADD_ELEMENT_MAX_TRIES; i++) {
    const step = startStep + i
    const candidate = {
      x: desired.x + step * ADD_ELEMENT_OFFSET_STEP,
      y: desired.y + step * ADD_ELEMENT_OFFSET_STEP,
      width: desired.width,
      height: desired.height,
    }
    lastCandidate = candidate
    if (!existing.some((el) => boxesOverlap(candidate, el))) {
      return candidate
    }
  }
  // 尝试次数用完还是重叠（画布非常拥挤）：退回最后一次尝试的位置——虽然还是
  // 重叠，但至少跟其他新增的元素、跟默认位置本身都错开了，不会看起来像叠在
  // 同一个点上
  return lastCandidate
}

interface CanvasModuleProps {
  /** 全局唯一的模块实例 id（对应 config/layout.json 里的 moduleId），用作 localStorage key */
  moduleId: string
  contentKind: ContentKind
  seed: ContentSeed
  /** 点击"保存"时把当前 elements 上报给上层，写进 App.tsx 内存里的 profileData/contentData */
  onSave: (elements: CanvasElement[]) => void
  /**
   * 是否处于站主编辑模式（由 App.tsx 按 URL 参数 ?edit=1 判定，见其顶部注释）。
   * false 时是访客浏览模式：隐藏工具栏/保存/Delete 删除/Transformer 选中框，
   * 画布元素也不可拖拽/缩放/编辑，只展示内容本身。
   */
  isEditMode: boolean
}

export default function CanvasModule({ moduleId, contentKind, seed, onSave, isEditMode }: CanvasModuleProps) {
  const [elements, setElements] = useState<CanvasElement[]>(() =>
    loadInitialElements(moduleId, contentKind, seed),
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 当前正在编辑内容/字号的文字元素 id；非空时该元素改用 HTML 覆盖层渲染 */
  const [editingId, setEditingId] = useState<string | null>(null)
  const editOverlayRef = useRef<HTMLDivElement>(null)

  // 未保存改动提示（UX_REVIEW.md F3）：elements 变化就置 true，点"保存"成功
  // 后置回 false（handleSave 里同步更新下面这个基准 ref）。用"当前 elements
  // 是否还是同一个引用"来判断有没有变化，而不是"用没用过一次 useEffect"这种
  // 计数式判断——后者在 React StrictMode 开发模式下会被"挂载->卸载->再挂载"
  // 的双调用坑到（用来跳过首次运行的 ref 本身也会被双调用污染，导致组件
  // 一加载就被误判成"有未保存的改动"，这是实现时真实踩到的问题，不是猜测）。
  // 引用比较不受这个影响：只要没有真正的 setElements 调用产生新数组，
  // effect 两次拿到的 elements 都还是同一个引用，不会误判。
  const savedElementsRef = useRef(elements)
  const [isDirty, setIsDirty] = useState(false)
  useEffect(() => {
    if (elements !== savedElementsRef.current) setIsDirty(true)
  }, [elements])

  // 点击"保存"后短暂反馈成功/失败，2 秒后自动回到默认态（UX_REVIEW.md F12）——
  // 不动 handleSave 里原有的 console.log/localStorage 逻辑，只是叠加一层 UI 状态
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle')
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
  const stageSize = { width: CANVAS_DESIGN_WIDTH, height: CANVAS_DESIGN_HEIGHT }

  // 真正随容器变化的只有"整体显示缩放比例"：用 ResizeObserver 量外层容器
  // 的实际宽度，换算成 scale 之后通过 CSS transform 整体缩放画布内容
  // （不改变任何元素坐标）。不管 CanvasModule 是独立使用还是被塞进
  // react-grid-layout 的网格项里，缩放都会跟随它所在容器的宽度变化。
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = canvasAreaRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      setScale(computeScale(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const handleChange = (id: string, patch: Partial<CanvasElement>) => {
    setElements((prev) =>
      prev.map((el) => (el.id === id ? { ...el, ...patch } : el)),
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

  // 选中元素后按 Delete 删除。同时兼容 Backspace——很多笔记本键盘
  // （尤其 Mac）上标着"delete"的键，浏览器实际报的 e.key 是 'Backspace'，
  // 只处理 Delete 会导致这部分用户删不掉元素。
  // 编辑文字内容/字号时（editingId 非空）以及焦点停留在任何 input/textarea 上时，
  // 这两个键应该是正常的文本编辑操作，必须让它们直接跳过，不能被拦截去删元素。
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 访客浏览模式下不允许删除元素——整个交互面本来就不该让访客碰到，这里
      // 再挡一道防线，即使有人手动往 URL 里拼快捷键也不会生效
      if (!isEditMode) return
      if (!selectedId || editingId) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const activeTag = document.activeElement?.tagName
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return
      e.preventDefault()
      // 删除是不可逆操作（没有撤销栈），用浏览器原生 confirm 挡一下误删
      // （UX_REVIEW.md F4）——不用自定义弹窗，够用且不增加额外的 UI 状态
      if (!window.confirm('确定要删除这个元素吗？此操作无法撤销。')) return
      setElements((prev) => prev.filter((el) => el.id !== selectedId))
      setSelectedId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedId, editingId, isEditMode])

  /** 选中某个元素：置为当前选中项，并把它的 zIndex 置为最大值+1，实现"点哪个哪个置顶" */
  const handleSelect = (id: string) => {
    setSelectedId(id)
    setElements((prev) => {
      const maxZIndex = Math.max(...prev.map((el) => el.zIndex))
      const target = prev.find((el) => el.id === id)
      if (!target || target.zIndex === maxZIndex) return prev
      return prev.map((el) =>
        el.id === id ? { ...el, zIndex: maxZIndex + 1 } : el,
      )
    })
  }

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
      // 图片会以 base64 存进 content，几张大图就可能超过 localStorage 的容量上限
      // （一般 5-10MB），这里只做原型验证，暂不处理超限后的降级方案
      console.warn(`[CanvasModule:${moduleId}] 写入 localStorage 失败（可能超出容量上限）:`, err)
      showSaveStatus('error')
    }
  }

  /**
   * 新增元素统一走这里：默认位置如果跟已有内容明显重叠就稍微错开
   * （见 findNonOverlappingPosition），追加到 elements 末尾、zIndex
   * 设为最大值+1、并直接选中它。
   */
  const addElement = (partial: Omit<CanvasElement, 'id' | 'zIndex'>) => {
    const id = `${partial.type}-${crypto.randomUUID()}`
    setElements((prev) => {
      const maxZIndex = prev.length ? Math.max(...prev.map((el) => el.zIndex)) : 0
      const { x, y } = findNonOverlappingPosition(partial, prev)
      return [...prev, { ...partial, id, x, y, zIndex: maxZIndex + 1 }]
    })
    setSelectedId(id)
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

  return (
    // 编辑模式下有未保存改动时边框变橙色（UX_REVIEW.md F3）——编辑到一半还没点
    // "保存"是很容易发生的中间状态，之前没有任何视觉区分，容易让人误以为已经
    // 存了、刷新/切换页面就会丢掉这次改动（localStorage 兜底不丢，但用户自己
    // 不知道这件事）。访客模式没有编辑能力，不需要这个提示。
    <div
      className={`flex h-full w-full flex-col gap-2 overflow-hidden rounded-lg border p-2 ${
        isEditMode && isDirty ? 'border-orange-400' : 'border-gray-300'
      }`}
    >
      {isEditMode && (
        <>
          <div className="flex-none text-xs text-gray-500">
            拖拽移动 / 四角拖拽缩放 / 双击文字进入编辑，改完点击"保存"
          </div>
          {/* 压缩前后对比提示，选图/裁切确认之后短暂出现——不是黑箱操作，
              让用户知道图片体积发生了什么变化（第五轮） */}
          {compressionToast && (
            <div className="flex-none text-xs text-emerald-600">{compressionToast}</div>
          )}
          {/* flex-wrap：窄屏下按钮排不下一整行时自动换行，而不是被截断或挤出模块边界
              （第四轮响应式要求的"编辑工具栏在窄屏下不被裁切"）；min-h-[44px]
              保证触屏下不小于通用最小可点击尺寸（UX_REVIEW.md F7） */}
          <div className="flex flex-none flex-wrap gap-2">
            <button
              type="button"
              onClick={handleAddText}
              className="min-h-[44px] rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
            >
              + 添加文字
            </button>
            <button
              type="button"
              onClick={handleAddImage}
              className="min-h-[44px] rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
            >
              + 添加图片
            </button>
          </div>
          {/* 只对当前选中的图片元素生效；文字框不需要这个选项，选中文字时这里不显示任何东西。
              min-h-[44px] + 整个 label 可点击（不止原生 checkbox 那一小块）扩大触控区域 */}
          {selectedElement?.type === 'image' && (
            <label className="flex min-h-[44px] flex-none items-center gap-1.5 text-xs text-gray-600">
              <input
                type="checkbox"
                checked={selectedElement.lockAspectRatio ?? true}
                onChange={(e) =>
                  handleChange(selectedElement.id, {
                    lockAspectRatio: e.target.checked,
                  })
                }
                className="h-4 w-4"
              />
              锁定比例（缩放图片时保持宽高比）
            </label>
          )}
        </>
      )}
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
      <div ref={canvasAreaRef} className="relative w-full min-w-0" style={{ height: CANVAS_DESIGN_HEIGHT * scale }}>
        <div
          className="absolute left-0 top-0"
          style={{ width: CANVAS_DESIGN_WIDTH, height: CANVAS_DESIGN_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          <Stage
            width={stageSize.width}
            height={stageSize.height}
            className="border border-dashed border-gray-400 bg-white"
            onMouseDown={(e) => {
              // 点击空白区域取消选中
              if (e.target === e.target.getStage()) {
                setSelectedId(null)
              }
            }}
          >
            <Layer>
              {[...elements]
                .sort((a, b) => a.zIndex - b.zIndex)
                .map((el) =>
                  el.type === 'text' ? (
                    <EditableText
                      key={el.id}
                      element={el}
                      elements={elements}
                      stageSize={stageSize}
                      isSelected={el.id === selectedId}
                      isEditing={el.id === editingId}
                      isEditMode={isEditMode}
                      onSelect={() => handleSelect(el.id)}
                      onStartEdit={() => {
                        handleSelect(el.id)
                        setEditingId(el.id)
                      }}
                      onChange={(patch) => handleChange(el.id, patch)}
                      onInteractionUpdate={handleInteractionUpdate}
                    />
                  ) : (
                    <EditableImage
                      key={el.id}
                      element={el}
                      elements={elements}
                      stageSize={stageSize}
                      isSelected={el.id === selectedId}
                      isEditMode={isEditMode}
                      onSelect={() => handleSelect(el.id)}
                      onRequestImagePick={() => requestImagePick(el.id)}
                      onChange={(patch) => handleChange(el.id, patch)}
                      onInteractionUpdate={handleInteractionUpdate}
                    />
                  ),
                )}
            </Layer>
            {/* 对齐辅助线/间距提示线独立一层，画在所有元素之上；listening=false
                让这一层不参与命中测试，不会挡住底下元素的点击/拖拽 */}
            <Layer listening={false}>
              <GuideOverlay box={activeBox} guides={activeGuides} stageSize={stageSize} />
            </Layer>
          </Stage>
          {editingElement && (
            <div
              ref={editOverlayRef}
              className="absolute flex flex-col gap-1"
              style={{
                left: editingElement.x,
                top: editingElement.y,
                width: Math.max(editingElement.width, 120),
              }}
            >
              <input
                type="number"
                min={8}
                max={96}
                value={editingElement.fontSize ?? 20}
                onChange={(e) =>
                  handleChange(editingElement.id, {
                    fontSize: Number(e.target.value) || 1,
                  })
                }
                className="w-16 rounded border border-blue-400 px-1 text-xs"
                title="字号"
              />
              <textarea
                autoFocus
                value={editingElement.content}
                onChange={(e) =>
                  handleChange(editingElement.id, { content: e.target.value })
                }
                style={{
                  width: Math.max(editingElement.width, 120),
                  height: Math.max(editingElement.height, 40),
                  fontSize: editingElement.fontSize ?? 20,
                }}
                className="resize-none rounded border border-blue-400 bg-white p-1 leading-tight outline-none"
              />
            </div>
          )}
        </div>
      </div>
      {isEditMode && (
        <>
          {/* 隐藏的原生文件选择框，供所有图片元素共用；触发对象由 pendingImageTargetId 记录 */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleSave}
            className={`min-h-[44px] flex-none rounded px-3 py-1.5 text-xs text-white ${
              saveStatus === 'saved'
                ? 'bg-green-600'
                : saveStatus === 'error'
                  ? 'bg-red-600'
                  : isDirty
                    ? 'bg-orange-500 hover:bg-orange-600'
                    : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {saveStatus === 'saved'
              ? '已保存 ✓'
              : saveStatus === 'error'
                ? '保存失败'
                : isDirty
                  ? '保存（有未保存的改动）'
                  : '保存'}
          </button>
          {cropTarget && (
            <ImageCropModal file={cropTarget.file} onCancel={handleCropCancel} onConfirm={handleCropConfirm} />
          )}
        </>
      )}
    </div>
  )
}

interface EditableElementProps {
  element: CanvasElement
  /** 全部元素（含自身），供对齐辅助线计算目标线时使用 */
  elements: CanvasElement[]
  stageSize: { width: number; height: number }
  isSelected: boolean
  /** false 时（访客浏览模式）元素不可拖拽/缩放/编辑，也不显示 Transformer 选中框 */
  isEditMode: boolean
  onSelect: () => void
  onChange: (patch: Partial<CanvasElement>) => void
  /** 拖拽/缩放过程中实时上报当前包围盒 + 命中的参考线；交互结束时传 (null, null) 清空 */
  onInteractionUpdate: (
    box: Box | null,
    guides: { verticalGuides: number[]; horizontalGuides: number[] } | null,
  ) => void
}

interface EditableTextProps extends EditableElementProps {
  isEditing: boolean
  onStartEdit: () => void
}

interface EditableImageProps extends EditableElementProps {
  onRequestImagePick: () => void
}

/**
 * 挂载 Transformer 并处理拖拽/缩放的公共逻辑。
 * extraDeps 用于图片场景：占位矩形加载完真实图片后会切换成另一个 Konva 节点，
 * 仅靠 isSelected 不会触发重新绑定，需要额外把"是否已经是真实图片"这类信号
 * 加进依赖数组，确保 Transformer 重新指向新的节点。
 */
function useTransformable(
  isSelected: boolean,
  shapeRef: React.RefObject<Konva.Node>,
  trRef: React.RefObject<Konva.Transformer>,
  extraDeps: unknown[] = [],
) {
  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current])
      trRef.current.getLayer()?.batchDraw()
    }
  }, [isSelected, ...extraDeps])
}

/**
 * 悬停在可拖拽元素上时把鼠标光标切换成"move"，离开恢复默认箭头——纯视觉
 * 提示，让用户不用先点一下试试才知道"这个东西能拖"（UX_REVIEW.md F2）。
 * 直接改 Konva Stage 容器的 CSS cursor，跟 GridCanvasModule 拖拽手柄条
 * 用的 `cursor-move` class 是同一个视觉语言。
 */
function setStageCursor(e: Konva.KonvaEventObject<Event>, cursor: string) {
  const stage = e.target.getStage()
  if (stage) stage.container().style.cursor = cursor
}

function EditableText({
  element,
  elements,
  stageSize,
  isSelected,
  isEditing,
  isEditMode,
  onSelect,
  onStartEdit,
  onChange,
  onInteractionUpdate,
}: EditableTextProps) {
  const shapeRef = useRef<Konva.Text>(null)
  const trRef = useRef<Konva.Transformer>(null)
  useTransformable(isEditMode && isSelected && !isEditing, shapeRef, trRef)

  // 编辑中：Konva 节点连同它的 Transformer 一起隐藏，改由 HTML 覆盖层接管显示与交互
  if (isEditing) return null

  return (
    <>
      {/* 未选中时的淡边界提示（UX_REVIEW.md F1）：文字元素实际是一个有 width/height
          的矩形可点区域，但 Konva <Text> 本身没有背景/边框，选中前完全看不出这块
          区域有多大、点哪里能选中——加一个很淡的虚线框，让用户不用先点一下试错
          就知道"这里有个可交互元素"。只在编辑模式下显示（访客模式文字本来就不可
          交互，不需要这个提示）；listening=false 让它不参与命中测试，不会抢
          Text 自己的点击/拖拽事件。 */}
      {isEditMode && !isSelected && (
        <Rect
          x={element.x}
          y={element.y}
          width={element.width}
          height={element.height}
          rotation={element.rotation}
          stroke="#e5e7eb"
          strokeWidth={1}
          dash={[3, 3]}
          listening={false}
        />
      )}
      <Text
        ref={shapeRef}
        text={element.content}
        x={element.x}
        y={element.y}
        width={element.width}
        height={element.height}
        rotation={element.rotation}
        fontSize={element.fontSize ?? 20}
        fill="#1f2937"
        // 访客浏览模式（isEditMode=false）下不可拖拽，也不响应点击/双击——
        // 只展示内容本身，见 UX_REVIEW.md 之后新增的"站主编辑/访客浏览"分离需求
        draggable={isEditMode}
        onClick={isEditMode ? onSelect : undefined}
        onTap={isEditMode ? onSelect : undefined}
        onDblClick={isEditMode ? onStartEdit : undefined}
        onDblTap={isEditMode ? onStartEdit : undefined}
        onMouseEnter={isEditMode ? (e) => setStageCursor(e, 'move') : undefined}
        onMouseLeave={isEditMode ? (e) => setStageCursor(e, 'default') : undefined}
        onDragMove={
          isEditMode
            ? (e) => {
                const node = e.target
                const box = { x: node.x(), y: node.y(), width: element.width, height: element.height }
                const snap = computeSnap(element.id, box, elements, stageSize)
                node.x(snap.x)
                node.y(snap.y)
                onInteractionUpdate(
                  { x: snap.x, y: snap.y, width: element.width, height: element.height },
                  { verticalGuides: snap.verticalGuides, horizontalGuides: snap.horizontalGuides },
                )
              }
            : undefined
        }
        onDragEnd={
          isEditMode
            ? (e) => {
                onChange({ x: e.target.x(), y: e.target.y() })
                onInteractionUpdate(null, null)
              }
            : undefined
        }
        onTransformEnd={
          isEditMode
            ? () => {
                const node = shapeRef.current
                if (!node) return
                const scaleX = node.scaleX()
                const scaleY = node.scaleY()
                // 把缩放折算回 width/height，并重置 scale，避免文字被拉伸变形
                node.scaleX(1)
                node.scaleY(1)
                onChange({
                  x: node.x(),
                  y: node.y(),
                  width: Math.max(20, node.width() * scaleX),
                  height: Math.max(20, node.height() * scaleY),
                  rotation: node.rotation(),
                })
                onInteractionUpdate(null, null)
              }
            : undefined
        }
      />
      {isEditMode && isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          // 文字框不提供"锁定比例"选项：拉宽/压扁文本框比强制保持原比例更常用，
          // 所以这里固定为 false，让宽高可以独立调整
          keepRatio={false}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            // 缩放只显示参考线，不强制吸附几何形状（原因见 alignmentGuides.ts 顶部注释）
            const box = { x: newBox.x, y: newBox.y, width: newBox.width, height: newBox.height }
            const snap = computeSnap(element.id, box, elements, stageSize)
            onInteractionUpdate(box, {
              verticalGuides: snap.verticalGuides,
              horizontalGuides: snap.horizontalGuides,
            })
            return newBox
          }}
        />
      )}
    </>
  )
}

function EditableImage({
  element,
  elements,
  stageSize,
  isSelected,
  isEditMode,
  onSelect,
  onRequestImagePick,
  onChange,
  onInteractionUpdate,
}: EditableImageProps) {
  const shapeRef = useRef<Konva.Rect | Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null)
  const hasRealImage = element.content !== PLACEHOLDER_IMAGE_CONTENT
  // GIF 走原样读取（不经 canvas 重编码，见 imageProcessing.ts），data URL 前缀
  // 能可靠反映这一点。用来判断要不要开下面的持续重绘循环。
  const isAnimatedGif = hasRealImage && element.content.startsWith('data:image/gif')

  // extraDeps 必须跟着 loadedImage（是否有真的 <Image> 在渲染），不能用 hasRealImage：
  // hasRealImage 在 element.content 一变成真实图片时就同步变 true，但那一刻
  // <Rect> -> <Image> 的节点类型切换还没发生——切换要等 img.onload 异步完成、
  // loadedImage 变成非 null 才真正触发。如果这里跟着 hasRealImage，等真正切换
  // 节点类型那一次渲染，hasRealImage 早已经是 true、值没有变化，effect 依赖
  // 数组不变，React 就不会重新执行，Transformer 会一直绑定在已经被卸载/销毁的
  // 旧 <Rect> 节点上——这正是"选中框跟图片对不上、像是残留的另一层"这个 bug
  // 的根因。loadedImage !== null 才是跟 Rect/Image 切换时机严格同步的信号。
  useTransformable(isEditMode && isSelected, shapeRef, trRef, [loadedImage !== null])

  useEffect(() => {
    if (!hasRealImage) {
      setLoadedImage(null)
      return
    }
    const img = new window.Image()
    img.onload = () => setLoadedImage(img)
    // GIF 动画能否继续播放，跟这个 <img> 有没有真的挂在文档里持续渲染有关——
    // 保守起见，这里让它挂进 DOM（用 opacity:0 + fixed 定位藏起来，不占布局、
    // 不可见，但仍然算"在正常渲染"，不是 display:none/尺寸退化到 0 那种会被
    // 浏览器判定为"不需要继续播放"而暂停解码的离屏状态），再配合下面的动画
    // 循环 effect 不断把它重新画到 Konva 画布上，两者配合让画布里的 GIF
    // 跟着一起动。非 GIF 的普通图片不需要挂载，一直用脱离文档的 Image 对象
    // 即可，避免无意义地占用 DOM 节点。
    //
    // 验证说明：已经确认过整条链路里"GIF 文件本身没有被压缩流程拍扁、
    // 解码出来的第一帧色值完全正确"（见 imageProcessing.ts 顶部注释）；
    // 完整的"画布上肉眼可见地循环播放后续帧"这一步，在当前开发用的自动化
    // 预览环境里没能拿到确定性的验证结果（这个环境对程序动态插入的 <img>
    // 似乎不会推进动画帧，即便是完全可见、不做任何隐藏处理的最简单 <img>
    // 标签也是一样，但直接整页跳转到同一个 GIF 文件时动画是正常的——这更
    // 像是预览环境本身对嵌入型动图的限制，不是这里的实现有问题）。这里采用
    // 的"挂载 DOM + 持续重绘"是 canvas 播放 GIF 的标准通用做法，建议下载
    // 到真实浏览器里用一张动图再肉眼确认一遍。
    const isGif = element.content.startsWith('data:image/gif')
    if (isGif) {
      img.style.position = 'fixed'
      img.style.left = '0'
      img.style.top = '0'
      img.style.opacity = '0'
      img.style.pointerEvents = 'none'
      img.style.zIndex = '-1'
      document.body.appendChild(img)
    }
    img.src = element.content
    return () => {
      img.onload = null
      if (isGif && img.parentNode === document.body) document.body.removeChild(img)
    }
  }, [hasRealImage, element.content])

  // Konva 把图片画到 <canvas> 上时只是把当时那一帧 blit 上去，不会像
  // <img>/CSS 背景那样自己动——即便上面那个挂在 DOM 里的 <img> 本身仍在
  // 按 GIF 自带的帧间隔持续解码播放，画布上也只会停在第一次绘制的那一帧，
  // 除非有人不断重新 drawImage。这里用 requestAnimationFrame 循环反复触发
  // 所在 Layer 的 batchDraw，让画布跟着已经在播放的 <img> 一起动起来；
  // 只在真的是动图时才开这个循环，避免给普通静态图片、静态背景元素这类
  // 完全不需要持续重绘的场景平白增加渲染开销。切到别的标签页时
  // document.hidden 为 true，跳过重绘节省性能，标签页切回来自动恢复。
  useEffect(() => {
    if (!isAnimatedGif || !loadedImage) return
    const layer = shapeRef.current?.getLayer()
    if (!layer) return
    let rafId: number
    const tick = () => {
      if (!document.hidden) layer.batchDraw()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isAnimatedGif, loadedImage])

  const handleClick = () => {
    // 访客浏览模式下点击图片不做任何事——不选中、更不弹文件选择框
    if (!isEditMode) return
    onSelect()
    // 仅在还是占位色块时，点击才直接弹出文件选择；已经有真实图片后，
    // 单击只做选中，双击才重新换图——避免每次想选中/拖动图片都弹系统对话框
    if (!hasRealImage) onRequestImagePick()
  }

  const handleDblClick = () => {
    if (!isEditMode) return
    onRequestImagePick()
  }

  const commonProps = {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
    // 访客浏览模式（isEditMode=false）下不可拖拽——只展示内容本身
    draggable: isEditMode,
    onClick: handleClick,
    onTap: handleClick,
    onDblClick: handleDblClick,
    onDblTap: handleDblClick,
    onMouseEnter: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'move')
      : undefined,
    onMouseLeave: isEditMode
      ? (e: Konva.KonvaEventObject<MouseEvent>) => setStageCursor(e, 'default')
      : undefined,
    onDragMove: isEditMode
      ? (e: Konva.KonvaEventObject<DragEvent>) => {
          const node = e.target
          const box = { x: node.x(), y: node.y(), width: element.width, height: element.height }
          const snap = computeSnap(element.id, box, elements, stageSize)
          node.x(snap.x)
          node.y(snap.y)
          onInteractionUpdate(
            { x: snap.x, y: snap.y, width: element.width, height: element.height },
            { verticalGuides: snap.verticalGuides, horizontalGuides: snap.horizontalGuides },
          )
        }
      : undefined,
    onDragEnd: isEditMode
      ? (e: Konva.KonvaEventObject<DragEvent>) => {
          onChange({ x: e.target.x(), y: e.target.y() })
          onInteractionUpdate(null, null)
        }
      : undefined,
    onTransformEnd: isEditMode
      ? () => {
          const node = shapeRef.current
          if (!node) return
          const scaleX = node.scaleX()
          const scaleY = node.scaleY()
          node.scaleX(1)
          node.scaleY(1)
          onChange({
            x: node.x(),
            y: node.y(),
            width: Math.max(20, node.width() * scaleX),
            height: Math.max(20, node.height() * scaleY),
            rotation: node.rotation(),
          })
          onInteractionUpdate(null, null)
        }
      : undefined,
  }

  return (
    <>
      {loadedImage ? (
        <KonvaImage ref={shapeRef as React.RefObject<Konva.Image>} image={loadedImage} {...commonProps} />
      ) : (
        <Rect
          ref={shapeRef as React.RefObject<Konva.Rect>}
          fill="#93c5fd"
          stroke="#3b82f6"
          strokeWidth={1}
          {...commonProps}
        />
      )}
      {isEditMode && isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          keepRatio={element.lockAspectRatio ?? true}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            // 缩放只显示参考线，不强制吸附几何形状（原因见 alignmentGuides.ts 顶部注释）
            const box = { x: newBox.x, y: newBox.y, width: newBox.width, height: newBox.height }
            const snap = computeSnap(element.id, box, elements, stageSize)
            onInteractionUpdate(box, {
              verticalGuides: snap.verticalGuides,
              horizontalGuides: snap.horizontalGuides,
            })
            return newBox
          }}
        />
      )}
    </>
  )
}

/**
 * 对齐辅助线的可视化层：红色虚线是对齐参考线（与画布边缘/中线或其他元素
 * 边缘/中心贴齐时出现），橙色虚线+数字是当前元素到画布四边的间距提示，
 * 拖拽/缩放期间始终展示（与是否贴齐无关）。
 */
function GuideOverlay({
  box,
  guides,
  stageSize,
}: {
  box: Box | null
  guides: { verticalGuides: number[]; horizontalGuides: number[] }
  stageSize: { width: number; height: number }
}) {
  if (!box) return null

  const spacing = computeEdgeSpacing(box, stageSize)
  const midX = box.x + box.width / 2
  const midY = box.y + box.height / 2

  return (
    <>
      {/* 间距提示线：元素到画布四边 */}
      <Line points={[0, midY, box.x, midY]} stroke="#f97316" strokeWidth={1} dash={[3, 3]} />
      <Text
        x={Math.max(2, box.x / 2 - 12)}
        y={midY - 14}
        text={`${Math.round(spacing.left)}`}
        fontSize={10}
        fill="#f97316"
      />
      <Line
        points={[box.x + box.width, midY, stageSize.width, midY]}
        stroke="#f97316"
        strokeWidth={1}
        dash={[3, 3]}
      />
      <Text
        x={box.x + box.width + Math.max(2, spacing.right / 2 - 12)}
        y={midY - 14}
        text={`${Math.round(spacing.right)}`}
        fontSize={10}
        fill="#f97316"
      />
      <Line points={[midX, 0, midX, box.y]} stroke="#f97316" strokeWidth={1} dash={[3, 3]} />
      <Text
        x={midX + 4}
        y={Math.max(2, box.y / 2 - 6)}
        text={`${Math.round(spacing.top)}`}
        fontSize={10}
        fill="#f97316"
      />
      <Line
        points={[midX, box.y + box.height, midX, stageSize.height]}
        stroke="#f97316"
        strokeWidth={1}
        dash={[3, 3]}
      />
      <Text
        x={midX + 4}
        y={box.y + box.height + Math.max(2, spacing.bottom / 2 - 6)}
        text={`${Math.round(spacing.bottom)}`}
        fontSize={10}
        fill="#f97316"
      />
      {/* 对齐参考线：命中画布中线/边缘或其他元素边缘/中心时出现 */}
      {guides.verticalGuides.map((x, i) => (
        <Line key={`v-${i}`} points={[x, 0, x, stageSize.height]} stroke="#ef4444" strokeWidth={1} dash={[4, 4]} />
      ))}
      {guides.horizontalGuides.map((y, i) => (
        <Line key={`h-${i}`} points={[0, y, stageSize.width, y]} stroke="#ef4444" strokeWidth={1} dash={[4, 4]} />
      ))}
    </>
  )
}
