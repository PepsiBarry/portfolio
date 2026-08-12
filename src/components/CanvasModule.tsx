import { useEffect, useRef, useState } from 'react'
import { Stage, Layer, Rect, Text, Image as KonvaImage, Transformer } from 'react-konva'
import type Konva from 'konva'

/**
 * CanvasModule 原型
 *
 * 目标：验证"项目卡片"模块内部自由编辑（类简化版 Canva）的核心链路：
 *   拖拽移动 -> 拖拽缩放 -> 层级 -> 文字/图片编辑 -> 导出 JSON / 持久化 ->
 *   接入外层 react-grid-layout
 *
 * 范围限制（原型阶段，故意不做）：
 *   - 不考虑其他模块类型、不考虑真正的整体页面布局/多模块编排
 */

/** 独立使用（不传 width/height）时的默认画布尺寸 */
const DEFAULT_STAGE_WIDTH = 480
const DEFAULT_STAGE_HEIGHT = 320
/** image 元素尚未被赋予真实图片时，content 字段的占位值 */
const PLACEHOLDER_IMAGE_CONTENT = 'placeholder-image'
/**
 * 临时验证方案：直接把画布内容整个存进 localStorage。
 * 这不是最终方案——正式的持久化应该是站点所有者在编辑模式下导出 JSON，
 * 手动提交回仓库的 content.json（见 CLAUDE.md）。这里只是为了在这一步
 * 快速验证"保存后刷新页面，内容能恢复"这条链路，不代表最终数据流向。
 */
const STORAGE_KEY = 'canvas-module-prototype-elements'

type ElementType = 'text' | 'image'

interface CanvasElement {
  id: string
  type: ElementType
  x: number
  y: number
  width: number
  height: number
  rotation: number
  content: string
  /** 层级顺序，数值越大越靠上层；渲染时按此字段从小到大排序 */
  zIndex: number
  /** 仅 text 类型使用；image 上此字段无意义 */
  fontSize?: number
  /** 仅 image 类型使用；缩放时是否强制保持宽高比。text 不提供这个选项 */
  lockAspectRatio?: boolean
}

const initialElements: CanvasElement[] = [
  {
    id: 'text-1',
    type: 'text',
    x: 40,
    y: 40,
    width: 160,
    height: 50,
    rotation: 0,
    content: '种草机',
    zIndex: 1,
    fontSize: 20,
  },
  {
    id: 'image-1',
    type: 'image',
    x: 240,
    y: 120,
    width: 140,
    height: 100,
    rotation: 0,
    content: PLACEHOLDER_IMAGE_CONTENT,
    zIndex: 2,
    lockAspectRatio: true,
  },
]

/** 从 localStorage 恢复上次保存的画布内容；读不到或格式不对就回退到硬编码 demo 数据 */
function loadPersistedElements(): CanvasElement[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialElements
    const parsed = JSON.parse(raw)
    const isValid =
      Array.isArray(parsed) &&
      parsed.every(
        (el) =>
          el &&
          typeof el.id === 'string' &&
          (el.type === 'text' || el.type === 'image'),
      )
    return isValid ? parsed : initialElements
  } catch {
    return initialElements
  }
}

export default function CanvasModule() {
  const [elements, setElements] = useState<CanvasElement[]>(loadPersistedElements)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 当前正在编辑内容/字号的文字元素 id；非空时该元素改用 HTML 覆盖层渲染 */
  const [editingId, setEditingId] = useState<string | null>(null)
  const editOverlayRef = useRef<HTMLDivElement>(null)

  // 画布区域的实际像素尺寸不是写死的，而是用 ResizeObserver 量出容器
  // 当前的真实大小。这样不管 CanvasModule 是独立使用还是被塞进
  // react-grid-layout 的网格项里，画布都会跟随它所在容器的尺寸变化——
  // 网格项被拖拽缩放时，Stage 也会跟着变。初始值只是给 ResizeObserver
  // 回调触发前的第一帧兜底，避免画布短暂以 0 尺寸渲染。
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState({
    width: DEFAULT_STAGE_WIDTH,
    height: DEFAULT_STAGE_HEIGHT,
  })

  useEffect(() => {
    const el = canvasAreaRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        setStageSize({ width, height })
      }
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

  const requestImagePick = (id: string) => {
    pendingImageTargetId.current = id
    fileInputRef.current?.click()
  }

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const targetId = pendingImageTargetId.current
    e.target.value = '' // 允许连续两次选择同一个文件都能触发 onChange
    if (!file || !targetId) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleChange(targetId, { content: reader.result })
      }
    }
    reader.readAsDataURL(file)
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
      if (!selectedId || editingId) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const activeTag = document.activeElement?.tagName
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return
      e.preventDefault()
      setElements((prev) => prev.filter((el) => el.id !== selectedId))
      setSelectedId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedId, editingId])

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
    const json = JSON.stringify(elements, null, 2)
    console.log('[CanvasModule] 导出 JSON:', json)
    // 临时验证方案：同步写一份到 localStorage，让"刷新后内容能恢复"这条链路跑通。
    // 真正的持久化仍然是站点所有者手动导出上面这份 JSON、提交进仓库的 content.json。
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(elements))
    } catch (err) {
      // 图片会以 base64 存进 content，几张大图就可能超过 localStorage 的容量上限
      // （一般 5-10MB），这里只做原型验证，暂不处理超限后的降级方案
      console.warn('[CanvasModule] 写入 localStorage 失败（可能超出容量上限）:', err)
    }
  }

  /** 新增元素统一走这里：追加到 elements 末尾、zIndex 设为最大值+1、并直接选中它 */
  const addElement = (partial: Omit<CanvasElement, 'id' | 'zIndex'>) => {
    const id = `${partial.type}-${crypto.randomUUID()}`
    setElements((prev) => {
      const maxZIndex = prev.length ? Math.max(...prev.map((el) => el.zIndex)) : 0
      return [...prev, { ...partial, id, zIndex: maxZIndex + 1 }]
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
      width: 140,
      height: 100,
      rotation: 0,
      content: PLACEHOLDER_IMAGE_CONTENT,
      lockAspectRatio: true,
    })
  }

  const editingElement = elements.find((el) => el.id === editingId) ?? null
  const selectedElement = elements.find((el) => el.id === selectedId) ?? null

  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden rounded-lg border border-gray-300 p-2">
      <div className="flex-none text-xs text-gray-500">
        CanvasModule —— 拖拽移动 / 四角拖拽缩放 / 双击文字进入编辑，然后点击"保存"查看控制台输出
      </div>
      <div className="flex flex-none gap-2">
        <button
          type="button"
          onClick={handleAddText}
          className="rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
        >
          + 添加文字
        </button>
        <button
          type="button"
          onClick={handleAddImage}
          className="rounded border border-gray-400 px-2 py-1 text-xs hover:bg-gray-100"
        >
          + 添加图片
        </button>
      </div>
      {/* 只对当前选中的图片元素生效；文字框不需要这个选项，选中文字时这里不显示任何东西 */}
      {selectedElement?.type === 'image' && (
        <label className="flex flex-none items-center gap-1.5 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={selectedElement.lockAspectRatio ?? true}
            onChange={(e) =>
              handleChange(selectedElement.id, {
                lockAspectRatio: e.target.checked,
              })
            }
          />
          锁定比例（缩放图片时保持宽高比）
        </label>
      )}
      {/*
        flex-1 min-h-0 min-w-0：在 flex 列容器里让画布区域撑满除工具栏/按钮之外的
        剩余空间，min-h-0/min-w-0 是必须的——不加的话 flex 子项默认不能收缩到比
        内容更小，容器变小时画布区域会溢出而不是跟着变小。
        同时这个 div 也是编辑覆盖层的定位参照系，坐标系与 Stage 内部坐标 1:1 对齐。
      */}
      <div ref={canvasAreaRef} className="relative min-h-0 min-w-0 flex-1">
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
                    isSelected={el.id === selectedId}
                    isEditing={el.id === editingId}
                    onSelect={() => handleSelect(el.id)}
                    onStartEdit={() => {
                      handleSelect(el.id)
                      setEditingId(el.id)
                    }}
                    onChange={(patch) => handleChange(el.id, patch)}
                  />
                ) : (
                  <EditableImage
                    key={el.id}
                    element={el}
                    isSelected={el.id === selectedId}
                    onSelect={() => handleSelect(el.id)}
                    onRequestImagePick={() => requestImagePick(el.id)}
                    onChange={(patch) => handleChange(el.id, patch)}
                  />
                ),
              )}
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
        className="flex-none rounded bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700"
      >
        保存
      </button>
    </div>
  )
}

interface EditableElementProps {
  element: CanvasElement
  isSelected: boolean
  onSelect: () => void
  onChange: (patch: Partial<CanvasElement>) => void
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

function EditableText({
  element,
  isSelected,
  isEditing,
  onSelect,
  onStartEdit,
  onChange,
}: EditableTextProps) {
  const shapeRef = useRef<Konva.Text>(null)
  const trRef = useRef<Konva.Transformer>(null)
  useTransformable(isSelected && !isEditing, shapeRef, trRef)

  // 编辑中：Konva 节点连同它的 Transformer 一起隐藏，改由 HTML 覆盖层接管显示与交互
  if (isEditing) return null

  return (
    <>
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
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDblClick={onStartEdit}
        onDblTap={onStartEdit}
        onDragEnd={(e) => {
          onChange({ x: e.target.x(), y: e.target.y() })
        }}
        onTransformEnd={() => {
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
        }}
      />
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          // 文字框不提供"锁定比例"选项：拉宽/压扁文本框比强制保持原比例更常用，
          // 所以这里固定为 false，让宽高可以独立调整
          keepRatio={false}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            return newBox
          }}
        />
      )}
    </>
  )
}

function EditableImage({
  element,
  isSelected,
  onSelect,
  onRequestImagePick,
  onChange,
}: EditableImageProps) {
  const shapeRef = useRef<Konva.Rect | Konva.Image>(null)
  const trRef = useRef<Konva.Transformer>(null)
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null)
  const hasRealImage = element.content !== PLACEHOLDER_IMAGE_CONTENT

  // extraDeps 里带上 hasRealImage：占位矩形和真实图片是两个不同的 Konva 节点，
  // 图片刚加载完成时（isSelected 没变化）也要强制重新把 Transformer 绑到新节点上
  useTransformable(isSelected, shapeRef, trRef, [hasRealImage])

  useEffect(() => {
    if (!hasRealImage) {
      setLoadedImage(null)
      return
    }
    const img = new window.Image()
    img.onload = () => setLoadedImage(img)
    img.src = element.content
    return () => {
      img.onload = null
    }
  }, [hasRealImage, element.content])

  const handleClick = () => {
    onSelect()
    // 仅在还是占位色块时，点击才直接弹出文件选择；已经有真实图片后，
    // 单击只做选中，双击才重新换图——避免每次想选中/拖动图片都弹系统对话框
    if (!hasRealImage) onRequestImagePick()
  }

  const commonProps = {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
    draggable: true,
    onClick: handleClick,
    onTap: handleClick,
    onDblClick: onRequestImagePick,
    onDblTap: onRequestImagePick,
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      onChange({ x: e.target.x(), y: e.target.y() })
    },
    onTransformEnd: () => {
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
    },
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
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          keepRatio={element.lockAspectRatio ?? true}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            return newBox
          }}
        />
      )}
    </>
  )
}
