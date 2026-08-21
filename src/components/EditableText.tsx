import { useRef } from 'react'
import { Rect, Text } from 'react-konva'
import type Konva from 'konva'
import type { Box } from '../alignmentGuides'
import type { CanvasElement } from '../types'
import { useNodeRegistration, setStageCursor, useDragTransformHandlers } from './canvasElementHooks'
import { resolveChipFill, resolveTextFill, useCanvasColors } from '../canvasTheme'

/**
 * 画布里的文字元素。从 CanvasModule.tsx 拆出来单独成文件（第七轮代码整理）。
 *
 * 多选（第五轮）之后这里不再渲染自己的 Transformer——整个模块共用一个、
 * 由 CanvasModule 统一渲染和绑定（一个 Transformer 可以同时挂多个节点），
 * 这里只负责把自己的 Konva 节点上报上去（useNodeRegistration）。
 */

export interface EditableElementProps {
  element: CanvasElement
  /** 全部元素（含自身），供对齐辅助线计算目标线时使用 */
  elements: CanvasElement[]
  stageSize: { width: number; height: number }
  isSelected: boolean
  /** false 时（访客浏览模式）元素不可拖拽/缩放/编辑，也不显示选中框 */
  isEditMode: boolean
  /** 点击选中。shiftKey 为真时是"加选/取消选中"，由 CanvasModule 决定具体语义 */
  onSelect: (shiftKey: boolean) => void
  onChange: (patch: Partial<CanvasElement>) => void
  /** 把自己的 Konva 节点上报给 CanvasModule，供共用的 Transformer 绑定 */
  onNodeRef: (id: string, node: Konva.Node | null) => void
  /** 拖拽/缩放过程中实时上报当前包围盒 + 命中的参考线；交互结束时传 (null, null) 清空 */
  onInteractionUpdate: (
    box: Box | null,
    guides: { verticalGuides: number[]; horizontalGuides: number[] } | null,
  ) => void
  /** 当前是否处于多选状态。多选时整组联动由 Konva Transformer 自己完成，
   *  这里只需要跳过单元素的吸附逻辑，并在松手时交给 onGroupDragEnd 统一提交 */
  isMultiSelected: boolean
  onGroupDragEnd: () => void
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
  onNodeRef,
  onInteractionUpdate,
  isMultiSelected,
  onGroupDragEnd,
}: EditableTextProps) {
  const colors = useCanvasColors()
  const shapeRef = useRef<Konva.Text>(null)
  // 编辑中该元素的 Konva 节点整个不渲染，注册表里也要同步清掉（用 isEditing
  // 作为额外依赖），否则共用的 Transformer 会绑到一个已经卸载的节点上
  useNodeRegistration(element.id, shapeRef, onNodeRef, isEditing)
  const { handleDragMove, handleDragEnd, handleTransformEnd } = useDragTransformHandlers(
    element,
    elements,
    stageSize,
    shapeRef,
    onChange,
    onInteractionUpdate,
    !!element.backgroundColor,
  )

  // 编辑中：Konva 节点隐藏，改由 HTML 覆盖层接管显示与交互
  if (isEditing) return null

  /**
   * 文字实际排版宽度钳制在画布边界内（第三十轮，移动端邮箱文字冲出模块）。
   *
   * element.width 是这个文字框自己声明的宽度，用户可以在编辑器里把它拖得
   * 比画布本身还宽——Stage 是一个真实的 <canvas>，绘制坐标一旦超出
   * stageSize，浏览器只会静默裁掉那部分像素，不会自动换行避让（canvas
   * 天生没有"内容溢出"的概念，超界的字直接不画，但 Konva 的自动换行算法
   * 是按 element.width 而不是"画布还剩多少空间"来决定在哪断行的，所以
   * 换行位置本身可能已经在可视区域之外）。用 stageSize.width - element.x
   * （从文字框左边界到画布右边界还剩多少空间）钳一道，保证换行永远发生在
   * 画布实际可见的范围内，跟 element.width 本身设得多宽无关。绝大多数
   * 元素框本来就在画布以内，这个 min 不会变什么；只有框本身画出界的这一种
   * 情况下才会收紧。选中框/Transformer 手柄仍然按 element.width 原样显示，
   * 用户依然能看到、能拖拽调整这个元素真实声明的宽度。
   */
  const effectiveWidth = Math.max(0, Math.min(element.width, stageSize.width - element.x))

  return (
    <>
      {element.backgroundColor && (
        <Rect
          x={element.x}
          y={element.y}
          width={element.width}
          height={element.height}
          rotation={element.rotation}
          fill={resolveChipFill(element.backgroundColor, colors)}
          cornerRadius={element.cornerRadius ?? 10}
          listening={false}
        />
      )}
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
          stroke={colors.textHintStroke}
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
        width={effectiveWidth}
        height={element.height}
        rotation={element.rotation}
        fontSize={element.fontSize ?? 20}
        align={element.linkHref ? 'center' : 'left'}
        verticalAlign={element.linkHref ? 'middle' : 'top'}
        // Konva 默认 wrap='word' 只在空白处断行：邮箱/链接这类没有空格的
        // 长英文数字串会被当成一个不可拆分的"词"，宽度超过 width 时直接
        // 整段越过元素右边界画出去（不会被裁切，Konva 不会静默截断超宽的
        // 单个"词"）。改成 'char' 允许在任意字符间断行，从根上保证渲染
        // 内容永远不会超出 element.width——对中文/短英文词完全零影响（本来
        // 就在空白/字符边界断得开，两种模式渲染结果一致），只在"一整段没有
        // 空格的长文本"这一种情况下从"越界"变成"另起一行"。
        wrap="char"
        // 没写过 color 字段 = 未指定 = 跟随主题；写过就原样用（用户创作意图）。
        // 规则和向后兼容说明见 src/canvasTheme.ts 的 resolveTextFill()
        fill={resolveTextFill(element.color, colors)}
        // 访客浏览模式（isEditMode=false）下不可拖拽，也不响应点击/双击——
        // 只展示内容本身，见 UX_REVIEW.md 之后新增的"站主编辑/访客浏览"分离需求
        draggable={isEditMode}
        onClick={isEditMode
          ? (e) => onSelect(e.evt.shiftKey)
          : element.linkHref ? () => { window.location.assign(element.linkHref!) } : undefined}
        onTap={isEditMode ? () => onSelect(false) : element.linkHref ? () => { window.location.assign(element.linkHref!) } : undefined}
        onDblClick={isEditMode ? onStartEdit : undefined}
        onDblTap={isEditMode ? onStartEdit : undefined}
        onMouseEnter={isEditMode ? (e) => setStageCursor(e, 'move') : element.linkHref ? (e) => setStageCursor(e, 'pointer') : undefined}
        onMouseLeave={(isEditMode || element.linkHref) ? (e) => setStageCursor(e, 'default') : undefined}
        // 多选时整组联动由 Konva Transformer 自己负责（见 CanvasModule 里
        // handleGroupDragEnd 的注释），这里必须什么都不做——自己再动一次会
        // 让非拖拽元素移动两倍距离
        onDragMove={isEditMode && !isMultiSelected ? handleDragMove : undefined}
        onDragEnd={
          isEditMode ? (e) => (isMultiSelected ? onGroupDragEnd() : handleDragEnd(e)) : undefined
        }
        onTransformEnd={isEditMode ? handleTransformEnd : undefined}
      />
    </>
  )
}
