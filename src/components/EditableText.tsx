import { useRef } from 'react'
import { Rect, Text, Transformer } from 'react-konva'
import type Konva from 'konva'
import type { Box } from '../alignmentGuides'
import type { CanvasElement } from '../types'
import { useTransformable, setStageCursor, useDragTransformHandlers, snapTransformBox } from './canvasElementHooks'

/**
 * 画布里的文字元素。从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 */

export interface EditableElementProps {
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

export default function EditableText({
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
  const { handleDragMove, handleDragEnd, handleTransformEnd } = useDragTransformHandlers(
    element,
    elements,
    stageSize,
    shapeRef,
    onChange,
    onInteractionUpdate,
  )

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
        onDragMove={isEditMode ? handleDragMove : undefined}
        onDragEnd={isEditMode ? handleDragEnd : undefined}
        onTransformEnd={isEditMode ? handleTransformEnd : undefined}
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
            // 返回吸附后的包围盒，Transformer 会按它缩放——是真吸附，不只是
            // 画一条参考线（见 alignmentGuides.ts 的 computeResizeSnap）
            return snapTransformBox(element.id, newBox, elements, stageSize, trRef.current, onInteractionUpdate)
          }}
        />
      )}
    </>
  )
}
