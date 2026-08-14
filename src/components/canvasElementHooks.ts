import { useEffect } from 'react'
import type Konva from 'konva'
import { computeSnap, type Box } from '../alignmentGuides'
import type { CanvasElement } from '../types'

/**
 * EditableText/EditableImage 共用的拖拽/缩放/光标逻辑，从 CanvasModule.tsx
 * 拆出来单独成文件（第七轮代码整理）——这两个组件里 onDragMove/onDragEnd/
 * onTransformEnd/悬停光标的实现原本几乎一字不差地各写了一遍，抽成公共 hook
 * 之后两边都只需要调一次，改逻辑也只需要改一处。
 */

/**
 * 挂载 Transformer 并处理选中绑定的公共逻辑。
 * extraDeps 用于图片场景：占位矩形加载完真实图片后会切换成另一个 Konva 节点，
 * 仅靠 isSelected 不会触发重新绑定，需要额外把"是否已经是真实图片"这类信号
 * 加进依赖数组，确保 Transformer 重新指向新的节点。
 */
export function useTransformable(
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
export function setStageCursor(e: Konva.KonvaEventObject<Event>, cursor: string) {
  const stage = e.target.getStage()
  if (stage) stage.container().style.cursor = cursor
}

/**
 * 拖拽移动 + 缩放（Transformer）结束后的统一处理：
 * - 拖拽中：实时吸附对齐、上报当前包围盒给 GuideOverlay 画参考线
 * - 拖拽结束：把最终位置写回 element（onChange）
 * - 缩放结束：把 Konva 内部的 scale 折算回 width/height 再重置 scale
 *   （不这样做的话元素下次渲染会按 Konva 自己保留的 scale 再叠一层，
 *   越缩放越失真），同时写回旋转角度
 *
 * EditableText 和 EditableImage 的这部分逻辑完全一致，只是 shapeRef 的
 * 具体节点类型不同（Text vs Rect|Image），用泛型/Konva.Node 统一处理。
 */
export function useDragTransformHandlers(
  element: CanvasElement,
  elements: CanvasElement[],
  stageSize: { width: number; height: number },
  shapeRef: React.RefObject<Konva.Node>,
  onChange: (patch: Partial<CanvasElement>) => void,
  onInteractionUpdate: (
    box: Box | null,
    guides: { verticalGuides: number[]; horizontalGuides: number[] } | null,
  ) => void,
) {
  const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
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

  const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
    onChange({ x: e.target.x(), y: e.target.y() })
    onInteractionUpdate(null, null)
  }

  const handleTransformEnd = () => {
    const node = shapeRef.current
    if (!node) return
    const scaleX = node.scaleX()
    const scaleY = node.scaleY()
    // 把缩放折算回 width/height，并重置 scale，避免元素被拉伸变形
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

  return { handleDragMove, handleDragEnd, handleTransformEnd }
}

/** 缩放时的对齐参考线计算+上报，Transformer 的 boundBoxFunc 里调用——只显示
 *  参考线，不强制吸附几何形状（原因见 alignmentGuides.ts 顶部注释），跟拖拽
 *  移动时的吸附行为不同，所以单独一个小函数，不并进 useDragTransformHandlers */
export function reportTransformGuides(
  elementId: string,
  newBox: { x: number; y: number; width: number; height: number },
  elements: CanvasElement[],
  stageSize: { width: number; height: number },
  onInteractionUpdate: (
    box: Box,
    guides: { verticalGuides: number[]; horizontalGuides: number[] },
  ) => void,
) {
  const snap = computeSnap(elementId, newBox, elements, stageSize)
  onInteractionUpdate(newBox, { verticalGuides: snap.verticalGuides, horizontalGuides: snap.horizontalGuides })
}
