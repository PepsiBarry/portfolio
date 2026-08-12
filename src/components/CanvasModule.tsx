import { useEffect, useRef, useState } from 'react'
import { Stage, Layer, Rect, Text, Transformer } from 'react-konva'
import type Konva from 'konva'

/**
 * CanvasModule 原型
 *
 * 目标：验证"项目卡片"模块内部自由编辑（类简化版 Canva）的核心链路：
 *   拖拽移动 -> 拖拽缩放 -> 层级 -> 文字/图片编辑 -> 导出 JSON / 持久化
 *
 * 范围限制（原型阶段，故意不做）：
 *   - 不考虑其他模块类型、不考虑整体页面布局（除接入 react-grid-layout 的最小验证外）
 */

const STAGE_WIDTH = 480
const STAGE_HEIGHT = 320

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
    content: 'placeholder-image',
    zIndex: 2,
  },
]

export default function CanvasModule() {
  const [elements, setElements] = useState<CanvasElement[]>(initialElements)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 当前正在编辑内容/字号的文字元素 id；非空时该元素改用 HTML 覆盖层渲染 */
  const [editingId, setEditingId] = useState<string | null>(null)
  const editOverlayRef = useRef<HTMLDivElement>(null)

  const handleChange = (id: string, patch: Partial<CanvasElement>) => {
    setElements((prev) =>
      prev.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    )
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
  }

  const editingElement = elements.find((el) => el.id === editingId) ?? null

  return (
    <div className="inline-flex flex-col items-start gap-3 rounded-lg border border-gray-300 p-4">
      <div className="text-sm text-gray-500">
        CanvasModule 原型 —— 拖拽移动 / 四角拖拽缩放 / 双击文字进入编辑，然后点击"保存"查看控制台输出
      </div>
      {/* position: relative 作为编辑覆盖层的定位参照系，坐标系与 Stage 内部坐标 1:1 对齐 */}
      <div className="relative" style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}>
        <Stage
          width={STAGE_WIDTH}
          height={STAGE_HEIGHT}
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
                  <EditableImagePlaceholder
                    key={el.id}
                    element={el}
                    isSelected={el.id === selectedId}
                    onSelect={() => handleSelect(el.id)}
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
      <button
        type="button"
        onClick={handleSave}
        className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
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

/** 挂载 Transformer 并处理拖拽/缩放的公共逻辑 */
function useTransformable(
  isSelected: boolean,
  shapeRef: React.RefObject<Konva.Rect | Konva.Text>,
  trRef: React.RefObject<Konva.Transformer>,
) {
  useEffect(() => {
    if (isSelected && trRef.current && shapeRef.current) {
      trRef.current.nodes([shapeRef.current])
      trRef.current.getLayer()?.batchDraw()
    }
  }, [isSelected])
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
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            return newBox
          }}
        />
      )}
    </>
  )
}

function EditableImagePlaceholder({
  element,
  isSelected,
  onSelect,
  onChange,
}: EditableElementProps) {
  const shapeRef = useRef<Konva.Rect>(null)
  const trRef = useRef<Konva.Transformer>(null)
  useTransformable(isSelected, shapeRef, trRef)

  return (
    <>
      <Rect
        ref={shapeRef}
        x={element.x}
        y={element.y}
        width={element.width}
        height={element.height}
        rotation={element.rotation}
        fill="#93c5fd"
        stroke="#3b82f6"
        strokeWidth={1}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          onChange({ x: e.target.x(), y: e.target.y() })
        }}
        onTransformEnd={() => {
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
        }}
      />
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled={false}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20 || newBox.height < 20) return oldBox
            return newBox
          }}
        />
      )}
    </>
  )
}
