import { useEffect, useRef, useState } from 'react'
import { Stage, Layer, Rect, Text, Transformer } from 'react-konva'
import type Konva from 'konva'

/**
 * CanvasModule 原型
 *
 * 目标：验证"项目卡片"模块内部自由编辑（类简化版 Canva）的核心链路：
 *   拖拽移动 -> 拖拽缩放 -> 导出 JSON
 *
 * 范围限制（原型阶段，故意不做）：
 *   - 不接入真实文字编辑（内容写死）
 *   - 不接入真实图片（用纯色矩形占位）
 *   - 不做读取/持久化逻辑，刷新后画布应为空
 *   - 不考虑其他模块类型、不考虑整体页面布局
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

  const handleChange = (id: string, patch: Partial<CanvasElement>) => {
    setElements((prev) =>
      prev.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    )
  }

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

  return (
    <div className="inline-flex flex-col items-start gap-3 rounded-lg border border-gray-300 p-4">
      <div className="text-sm text-gray-500">
        CanvasModule 原型 —— 拖拽移动 / 四角拖拽缩放，然后点击"保存"查看控制台输出
      </div>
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
                  onSelect={() => handleSelect(el.id)}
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
  onSelect,
  onChange,
}: EditableElementProps) {
  const shapeRef = useRef<Konva.Text>(null)
  const trRef = useRef<Konva.Transformer>(null)
  useTransformable(isSelected, shapeRef, trRef)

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
        fontSize={20}
        fill="#1f2937"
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
