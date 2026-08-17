import { useEffect, useMemo, useRef, useState } from 'react'
import ModalShell from './ModalShell'
import {
  buildRotatedCanvas,
  clampBox,
  clampSquareBox,
  computeDisplayScale,
  defaultRectBox,
  defaultSquareBox,
  renderCrop,
  type CropBox,
  type CropPolygon,
  type CropShape,
} from '../imageCrop'

/**
 * 图片裁切面板：选择图片后（GIF 除外，见调用方）弹出，裁完确认才继续走
 * 原有的压缩流程。被"画布图片元素"和"更换背景"的图片上传两处复用，是
 * 同一份实现，不重复写——具体复用方式见各自调用处（CanvasModule.tsx /
 * BackgroundPicker.tsx）。
 *
 * 内部坐标系统一说明：交互全部发生在"显示画布"（css px，最长边不超过
 * CROP_DISPLAY_MAX_SIZE，纯粹为了让取景框在小面板里能整个看见），真正
 * 参与裁切计算、渲染最终结果的坐标全部是"旋转后的原图"的原始像素坐标，
 * 两者只靠 displayScale 换算——这样不管原图分辨率多高，裁出来的图都不会
 * 因为交互层缩小显示而跟着变模糊。
 */

interface ImageCropModalProps {
  file: File
  /** 面板打开时默认选中的预设形状，不同入口习惯不同（头像类偏好方形/圆形，
   *  背景图偏好矩形），由调用方按场景传入，用户随时可以在面板里自己切换 */
  defaultShape?: CropShape
  onCancel: () => void
  /**
   * 用户点击"确认裁切"后回调，产出的是裁好的图片文件（PNG，可能带透明通道）
   * 和用户最终选定的形状，调用方拿到后自己决定怎么接入后续的压缩流程——
   * 圆形/正方形/任意形状通常是头像、图标这类小尺寸构图，矩形通常是更大的
   * 项目配图/背景图，第五轮起 processImageFile 会按这个形状粗略判断压缩
   * 用途（'thumbnail' vs 'canvas'，见调用处），不需要调用方自己再猜一遍。
   */
  onConfirm: (file: File, shape: CropShape) => void
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null

const SHAPE_LABELS: Record<CropShape, string> = {
  circle: '圆形',
  square: '正方形',
  rect: '矩形',
  polygon: '任意形状',
}

export default function ImageCropModal({ file, defaultShape = 'square', onCancel, onConfirm }: ImageCropModalProps) {
  const [shape, setShape] = useState<CropShape>(defaultShape)
  const [rotation, setRotation] = useState(0)
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null)
  const [box, setBox] = useState<CropBox | null>(null)
  const [polygon, setPolygon] = useState<CropPolygon>([])
  const [error, setError] = useState<string | null>(null)

  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const displayCanvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ mode: DragMode; startX: number; startY: number; startBox: CropBox } | null>(null)

  // 读取用户选中的原始文件，解出 HTMLImageElement 备用——裁切阶段不经过
  // processImageFile 的压缩逻辑，直接用原图像素，压缩留给裁切确认之后。
  // cancelled 标记是为了扛住 React StrictMode 开发模式下的"挂载->卸载->
  // 再挂载"双调用：第一次调用的 cleanup 会在图片还没加载完时就把 objectURL
  // 撤销掉，如果不加这个判断，第一次那个必然失败的 onerror 会在真正成功
  // 加载的第二次之后才触发，把 setError 写成一条误报的"读取失败"，把已经
  // 显示正常的图片盖上一条多余的错误提示——生产环境没有 StrictMode 不会
  // 触发这个问题，但开发时体验很糟，顺手按 React 官方推荐的写法修一下。
  useEffect(() => {
    let cancelled = false
    const url = URL.createObjectURL(file)
    const img = new window.Image()
    img.onload = () => {
      if (!cancelled) setSourceImg(img)
    }
    img.onerror = () => {
      if (!cancelled) setError('图片读取失败，请换一张图片试试。')
    }
    img.src = url
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file])

  // 旋转后的源图 canvas：0/90/180/270 四个角度都是整图重画一次，不做任意
  // 角度插值。旋转会让坐标系宽高互换，所以旋转变化时下面单独一个 effect
  // 负责把裁切框/多边形重置成新坐标系下的默认值，不尝试保留旧的裁切区域
  // （换算成本高、用户预期也未必是"保留原位置"，重新框一下更直观）。
  const rotatedCanvas = useMemo(() => {
    if (!sourceImg) return null
    return buildRotatedCanvas(sourceImg, rotation)
  }, [sourceImg, rotation])

  const displayScale = rotatedCanvas ? computeDisplayScale(rotatedCanvas.width, rotatedCanvas.height) : 1
  const displayWidth = rotatedCanvas ? Math.round(rotatedCanvas.width * displayScale) : 0
  const displayHeight = rotatedCanvas ? Math.round(rotatedCanvas.height * displayScale) : 0

  // 旋转或形状切换时，裁切区域重置成当前坐标系下的默认值
  useEffect(() => {
    if (!rotatedCanvas) return
    if (shape === 'polygon') {
      setPolygon([])
      return
    }
    setBox(shape === 'rect' ? defaultRectBox(rotatedCanvas.width, rotatedCanvas.height) : defaultSquareBox(rotatedCanvas.width, rotatedCanvas.height))
  }, [rotatedCanvas, shape])

  // 把旋转后的源图画到"显示画布"上，纯背景展示，交互层是叠在它上面的绝对定位 div
  useEffect(() => {
    const canvas = displayCanvasRef.current
    if (!canvas || !rotatedCanvas) return
    canvas.width = displayWidth
    canvas.height = displayHeight
    const ctx = canvas.getContext('2d')
    ctx?.drawImage(rotatedCanvas, 0, 0, displayWidth, displayHeight)
  }, [rotatedCanvas, displayWidth, displayHeight])

  // 预览：每次裁切区域/形状/旋转变化时，重新渲染一遍裁切结果给一个小预览框看
  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!canvas || !rotatedCanvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const cropped = renderCrop(rotatedCanvas, shape, box, polygon)
    if (cropped.width === 0 || cropped.height === 0) return
    // 预览框固定 120x120，按比例居中塞进去，不拉伸变形
    const scale = Math.min(canvas.width / cropped.width, canvas.height / cropped.height)
    const w = cropped.width * scale
    const h = cropped.height * scale
    ctx.drawImage(cropped, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
  }, [rotatedCanvas, shape, box, polygon])

  const toSourceDelta = (dxDisplay: number, dyDisplay: number) => ({
    dx: dxDisplay / displayScale,
    dy: dyDisplay / displayScale,
  })

  const handlePointerDownBox = (mode: DragMode) => (e: React.PointerEvent) => {
    if (!box) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, startBox: box }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag || !rotatedCanvas) return
    const { dx, dy } = toSourceDelta(e.clientX - drag.startX, e.clientY - drag.startY)
    const forceSquare = shape === 'circle' || shape === 'square'
    let next: CropBox = drag.startBox

    if (drag.mode === 'move') {
      next = { ...drag.startBox, x: drag.startBox.x + dx, y: drag.startBox.y + dy }
    } else if (drag.mode) {
      next = resizeFromCorner(drag.startBox, drag.mode, dx, dy, forceSquare)
    }
    // 圆形/正方形要用专门的夹取函数保持宽高相等，普通 clampBox 会在贴边时
    // 把宽高各自夹到不同上限，打破正方形约束（见 imageCrop.ts 里的说明）
    const clamped = forceSquare
      ? clampSquareBox(next, rotatedCanvas.width, rotatedCanvas.height)
      : clampBox(next, rotatedCanvas.width, rotatedCanvas.height)
    setBox(clamped)
  }

  const handlePointerUp = () => {
    dragRef.current = null
  }

  // 任意形状模式：点击取景区域新增一个顶点；离第一个点足够近时视为闭合路径
  const handlePolygonClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (shape !== 'polygon' || !rotatedCanvas) return
    // 正在拖顶点时不加点。主要防线其实是顶点控制柄自己 stopPropagation
    // （按在控制柄上时这个 handler 根本不会被调用，实测确认过拖拽全程不会
    // 多出点来）；这里再判一次是廉价的保险，万一以后有人动了控制柄那边的
    // 事件处理也不至于变成"拖一次顶点多一个点"
    if (draggingVertexRef.current !== null) return
    const rect = e.currentTarget.getBoundingClientRect()
    const displayX = e.clientX - rect.left
    const displayY = e.clientY - rect.top
    const { dx: x, dy: y } = toSourceDelta(displayX, displayY)
    if (polygon.length >= 3) {
      const first = polygon[0]
      const distDisplay = Math.hypot((x - first.x) * displayScale, (y - first.y) * displayScale)
      if (distDisplay < 10) return // 离起点很近就不再重复加点，用"闭合路径"按钮显式闭合
    }
    setPolygon((prev) => [...prev, { x, y }])
  }

  /**
   * 拖动某个已经描好的顶点做微调（第七轮新增）。原来任意形状模式只能"撤销
   * 最后一个点"或"清空重画"，描到第 8 个点才发现第 2 个点偏了就只能全部重来，
   * 对精细调整很不友好。
   *
   * 记录的是"正在拖第几个顶点"的下标而不是坐标：拖动过程中直接按指针当前
   * 位置换算出源图坐标写回该下标，不需要累加位移，也就不存在漂移问题。
   */
  const draggingVertexRef = useRef<number | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  const handleVertexPointerDown = (index: number) => (e: React.PointerEvent) => {
    e.stopPropagation() // 别让它冒泡成"在取景区域点击 = 新增一个顶点"
    // 先记下在拖哪个点，再去抓指针：setPointerCapture 在某些情况下会抛异常
    // （比如指针已经不存在了），抛出来会中断整个 handler。放在后面并 try 住，
    // 即使抓不到指针，后续的 pointermove/pointerup 仍然会冒泡到取景区域那层
    // 的 handler 上，拖拽照样能用，只是拖出元素外面时可能跟丢
    draggingVertexRef.current = index
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 抓不到就算了，不影响拖拽主流程 */
    }
  }

  const handleVertexPointerMove = (e: React.PointerEvent) => {
    const index = draggingVertexRef.current
    if (index === null || !rotatedCanvas || !overlayRef.current) return
    const rect = overlayRef.current.getBoundingClientRect()
    const { dx: x, dy: y } = toSourceDelta(e.clientX - rect.left, e.clientY - rect.top)
    // 夹回源图范围内，避免把顶点拖到图片外面（裁出来会是空白）
    const clampedX = Math.min(Math.max(x, 0), rotatedCanvas.width)
    const clampedY = Math.min(Math.max(y, 0), rotatedCanvas.height)
    setPolygon((prev) => prev.map((p, i) => (i === index ? { x: clampedX, y: clampedY } : p)))
  }

  const handleVertexPointerUp = () => {
    draggingVertexRef.current = null
  }

  const canClosePolygon = shape === 'polygon' && polygon.length >= 3
  const canConfirm = shape === 'polygon' ? canClosePolygon : !!box

  const handleConfirm = () => {
    if (!rotatedCanvas || !canConfirm) return
    const cropped = renderCrop(rotatedCanvas, shape, box, polygon)
    cropped.toBlob((blob) => {
      if (!blob) {
        setError('裁切失败，请重试。')
        return
      }
      onConfirm(new File([blob], file.name.replace(/\.\w+$/, '') + '-cropped.png', { type: 'image/png' }), shape)
    }, 'image/png')
  }

  return (
    <ModalShell
      title="裁切图片"
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded border border-line-strong px-4 py-2 text-sm hover:bg-elevated"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="min-h-[44px] rounded bg-accent px-4 py-2 text-sm text-accent-ink hover:opacity-90 disabled:opacity-40"
          >
            确认裁切
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <div className="rounded bg-danger-soft px-2 py-1 text-xs text-danger">{error}</div>}

        {/* 形状选择 */}
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(SHAPE_LABELS) as CropShape[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShape(s)}
              className={`min-h-[44px] rounded border px-2.5 py-1 text-xs ${
                shape === s ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-elevated'
              }`}
            >
              {SHAPE_LABELS[s]}
            </button>
          ))}
        </div>

        {/* 取景区域 + 交互层。
            取景框边长固定 CROP_DISPLAY_MAX_SIZE（360px），窄屏上会比面板内容
            区还宽，所以这里允许横向滚动；对齐用 `safe center` 而不是普通
            `center`——普通居中在内容溢出时会把超出的部分甩到滚动容器左边、
            滚都滚不回来，`safe` 关键字的含义正是"放得下就居中，放不下就退回
            起始对齐"，恰好避开这个坑。 */}
        <div className="flex overflow-x-auto [justify-content:safe_center]">
          <div
            className="relative flex-none touch-none select-none"
            style={{ width: displayWidth || 200, height: displayHeight || 200 }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <canvas ref={displayCanvasRef} className="absolute left-0 top-0 border border-line" />
            {shape === 'polygon' ? (
              <div
                ref={overlayRef}
                className="absolute left-0 top-0 h-full w-full cursor-crosshair"
                onPointerDown={handlePolygonClick}
                onPointerMove={handleVertexPointerMove}
                onPointerUp={handleVertexPointerUp}
              >
                <PolygonOverlay
                  polygon={polygon}
                  displayScale={displayScale}
                  onVertexPointerDown={handleVertexPointerDown}
                />
              </div>
            ) : (
              box && (
                <BoxOverlay
                  box={box}
                  shape={shape}
                  displayScale={displayScale}
                  onPointerDownBox={handlePointerDownBox}
                />
              )
            )}
          </div>
        </div>

        {shape === 'polygon' && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-soft">
            <span>已描 {polygon.length} 个点，点击取景区域继续描点，拖动圆点可微调位置</span>
            <button
              type="button"
              onClick={() => setPolygon((prev) => prev.slice(0, -1))}
              disabled={polygon.length === 0}
              className="min-h-[44px] rounded border border-line px-2 py-1 hover:bg-elevated disabled:opacity-40"
            >
              撤销上一个点
            </button>
            <button
              type="button"
              onClick={() => setPolygon([])}
              disabled={polygon.length === 0}
              className="min-h-[44px] rounded border border-line px-2 py-1 hover:bg-elevated disabled:opacity-40"
            >
              清空重画
            </button>
          </div>
        )}

        {/* 旋转 + 预览。窄窗口（375px 手机竖屏）下这一行放不下时必须换行往下堆，
            不能横着撑出去——它在内容区里，撑宽会连带触发横向滚动条，而不是
            自己缩窄 */}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="min-h-[44px] rounded border border-line-strong px-3 py-1.5 text-xs hover:bg-elevated"
          >
            ↻ 旋转 90°
          </button>
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-soft">预览</span>
            <canvas
              ref={previewCanvasRef}
              width={72}
              height={72}
              className="rounded border border-line transparency-grid"
            />
          </div>
        </div>
      </div>
    </ModalShell>
  )
}

/** 圆形/正方形/矩形共用的裁切框交互层：四角把手缩放，框体拖拽移动 */
function BoxOverlay({
  box,
  shape,
  displayScale,
  onPointerDownBox,
}: {
  box: CropBox
  shape: CropShape
  displayScale: number
  onPointerDownBox: (mode: DragMode) => (e: React.PointerEvent) => void
}) {
  const style: React.CSSProperties = {
    left: box.x * displayScale,
    top: box.y * displayScale,
    width: box.width * displayScale,
    height: box.height * displayScale,
    borderRadius: shape === 'circle' ? '9999px' : 0,
  }
  // 缩放把手是精确拖拽用的小控件，不是普通按钮——真做到 44x44 会互相重叠、
  // 挡住取景区域，反而更难精确拖拽，这里保留视觉小尺寸但比原来稍微放大一点
  // （h-4 w-4 -> h-5 w-5），是 UX_REVIEW.md F7 里有意不套用 44px 通用标准的
  // 一处例外（跟主流图片编辑器的裁切把手大小是同一个量级）
  const handleClass =
    'absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface'
  return (
    <div
      className="absolute cursor-move border-2 border-accent bg-accent/10"
      style={style}
      onPointerDown={onPointerDownBox('move')}
    >
      <div className={handleClass} style={{ left: 0, top: 0, cursor: 'nwse-resize' }} onPointerDown={onPointerDownBox('nw')} />
      <div className={handleClass} style={{ left: '100%', top: 0, cursor: 'nesw-resize' }} onPointerDown={onPointerDownBox('ne')} />
      <div className={handleClass} style={{ left: 0, top: '100%', cursor: 'nesw-resize' }} onPointerDown={onPointerDownBox('sw')} />
      <div className={handleClass} style={{ left: '100%', top: '100%', cursor: 'nwse-resize' }} onPointerDown={onPointerDownBox('se')} />
    </div>
  )
}

/**
 * 任意形状模式的可视化：已描的点 + 连线。
 * 形状本身（填充 + 连线）用一个 pointer-events:none 的 SVG 画，不参与命中
 * 测试，免得挡住"点击取景区域加点"；顶点控制柄则是一组真实的 DOM 元素叠在
 * 上面，这样才能各自接收 pointer 事件被拖动（第七轮新增的顶点微调能力）。
 * 用 DOM 而不是 SVG <circle> 是因为拖拽需要 setPointerCapture，DOM 元素上
 * 用起来更直接。
 */
function PolygonOverlay({
  polygon,
  displayScale,
  onVertexPointerDown,
}: {
  polygon: CropPolygon
  displayScale: number
  onVertexPointerDown: (index: number) => (e: React.PointerEvent) => void
}) {
  if (polygon.length === 0) return null
  const points = polygon.map((p) => `${p.x * displayScale},${p.y * displayScale}`).join(' ')
  return (
    <>
      <svg className="pointer-events-none absolute left-0 top-0 h-full w-full overflow-visible">
        {/* 跟顶点圆点的 border-white 同理（第四轮注释）：这层压在用户任选的
            照片上，取一个在明暗底图上都看得见的固定蓝，不跟随主题 */}
        <polygon points={points} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth={2} />
      </svg>
      {polygon.map((p, i) => (
        <div
          key={i}
          onPointerDown={onVertexPointerDown(i)}
          title={`拖动可微调第 ${i + 1} 个点`}
          // 视觉上是个 10px 的小圆点（跟裁切框把手一个量级，太大会互相重叠、
          // 挡住取景区域反而更难精确操作）；外面套一圈透明的 padding 把实际
          // 可点区域放大到 20px，兼顾"看着精致"和"拖得中"
          className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full p-[5px] active:cursor-grabbing"
          style={{ left: p.x * displayScale, top: p.y * displayScale }}
        >
          {/* border-white 是"全站颜色走令牌"的有意例外（第四轮）：这个圆点
              压在**用户任选的照片**上，不是压在主题化的界面底板上。白色描边
              的作用是在任何底图上都把圆点跟背景分开，跟当前是 light 还是
              dark 模式无关——跟着主题走反而会在深色照片上糊成一团 */}
          <div className="h-2.5 w-2.5 rounded-full border-2 border-white bg-accent shadow" />
        </div>
      ))}
    </>
  )
}

/** 按拖拽的是哪个角，计算新的裁切框；forceSquare 时宽高强制相等，对角保持锚定不动 */
function resizeFromCorner(start: CropBox, corner: DragMode, dx: number, dy: number, forceSquare: boolean): CropBox {
  const right = start.x + start.width
  const bottom = start.y + start.height

  if (!forceSquare) {
    switch (corner) {
      case 'nw':
        return { x: start.x + dx, y: start.y + dy, width: start.width - dx, height: start.height - dy }
      case 'ne':
        return { x: start.x, y: start.y + dy, width: start.width + dx, height: start.height - dy }
      case 'sw':
        return { x: start.x + dx, y: start.y, width: start.width - dx, height: start.height + dy }
      case 'se':
        return { x: start.x, y: start.y, width: start.width + dx, height: start.height + dy }
      default:
        return start
    }
  }

  // 正方形/圆形：宽高变化取绝对值更大的那个维度作为统一边长，对角角点固定不动
  switch (corner) {
    case 'se': {
      const size = Math.max(start.width + dx, start.height + dy)
      return { x: start.x, y: start.y, width: size, height: size }
    }
    case 'nw': {
      const size = Math.max(start.width - dx, start.height - dy)
      return { x: right - size, y: bottom - size, width: size, height: size }
    }
    case 'ne': {
      const size = Math.max(start.width + dx, start.height - dy)
      return { x: start.x, y: bottom - size, width: size, height: size }
    }
    case 'sw': {
      const size = Math.max(start.width - dx, start.height + dy)
      return { x: right - size, y: start.y, width: size, height: size }
    }
    default:
      return start
  }
}
