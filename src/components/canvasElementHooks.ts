import { useEffect } from 'react'
import type Konva from 'konva'
import { computeSnap, computeResizeSnap, type Box, type ResizeAnchor } from '../alignmentGuides'
import type { CanvasElement } from '../types'

/**
 * EditableText/EditableImage 共用的拖拽/缩放/光标逻辑，从 CanvasModule.tsx
 * 拆出来单独成文件（第七轮代码整理）——这两个组件里 onDragMove/onDragEnd/
 * onTransformEnd/悬停光标的实现原本几乎一字不差地各写了一遍，抽成公共 hook
 * 之后两边都只需要调一次，改逻辑也只需要改一处。
 */

/**
 * 把自己的 Konva 节点注册/注销到 CanvasModule 维护的节点表里。
 *
 * 多选（第五轮）之后 Transformer 不再由每个元素各自渲染一个，而是整个模块
 * 共用一个、可以同时绑定多个节点（`transformer.nodes([...])`）——父组件要
 * 绑定就必须拿得到每个元素的节点实例，所以由子组件在挂载/节点变化时主动
 * 上报。
 *
 * extraDep 用于图片场景：占位矩形加载完真实图片后渲染的 Konva 节点类型会
 * 变（Rect -> Image），这时必须重新上报新节点，否则父组件的 Transformer 会
 * 一直指着已经被卸载销毁的旧节点（这正是历史上"选中框跟图片对不上、像是
 * 残留的另一层"那个 bug 的根因）。
 *
 * 单个值而不是数组：之前这里是 `extraDeps: unknown[]` 再 `...extraDeps`
 * 展开进 deps 数组，oxlint 的 exhaustive-deps 规则报"依赖数组里有复杂表达式"
 * ——它没法静态确认展开后的长度不变（理论上确实可能变长/变短，是真实的
 * hooks 规则风险，不是误报）。两个调用方实际都只传一个值（`isEditing`/
 * `displayImage !== null`），改成单值参数后既消掉这条警告，也让"这里只允许
 * 传一个额外依赖"这条约束在类型上显式化。
 *
 * shapeRef 本身也补进了依赖数组（另一条 exhaustive-deps 警告）：它是
 * useRef 返回的对象，引用在组件整个生命周期内不变，加进来不会导致 effect
 * 意外重跑，只是让 lint 规则满意。 */
export function useNodeRegistration(
  elementId: string,
  shapeRef: React.RefObject<Konva.Node>,
  onNodeRef: (id: string, node: Konva.Node | null) => void,
  extraDep?: unknown,
) {
  useEffect(() => {
    onNodeRef(elementId, shapeRef.current)
    return () => onNodeRef(elementId, null)
  }, [elementId, onNodeRef, shapeRef, extraDep])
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
  syncDuringDrag = false,
) {
  const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
    const node = e.target
    const box = { x: node.x(), y: node.y(), width: element.width, height: element.height }
    const snap = computeSnap(element.id, box, elements, stageSize)
    node.x(snap.x)
    node.y(snap.y)
    // 带背景的文字（详情入口/标签）背景由 React 坐标渲染。拖动中同步写回
    // 坐标，背景和文字才不会出现“文字走了、色块留在原地”的分裂状态。
    if (syncDuringDrag) onChange({ x: snap.x, y: snap.y })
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

/**
 * 缩放时的吸附 + 参考线上报，在 Transformer 的 boundBoxFunc 里调用。
 * 返回吸附后的包围盒，调用方直接把它作为 boundBoxFunc 的返回值，Transformer
 * 就会按吸附后的几何形状缩放（真吸附，不只是画条线）。
 *
 * 拿当前拖的是哪个把手：Transformer 实例的 `getActiveAnchor()`。按把手方向
 * 只调整正在动的那条边、对边保持不动，具体规则见 alignmentGuides.ts 的
 * computeResizeSnap。拿不到把手名（理论上不会发生，防御一下）时退回"只显示
 * 参考线不吸附"的老行为。
 */
export function snapTransformBox<T extends { x: number; y: number; width: number; height: number }>(
  elementId: string,
  newBox: T,
  elements: CanvasElement[],
  stageSize: { width: number; height: number },
  transformer: Konva.Transformer | null,
  onInteractionUpdate: (
    box: Box,
    guides: { verticalGuides: number[]; horizontalGuides: number[] },
  ) => void,
): T {
  const anchor = transformer?.getActiveAnchor() as ResizeAnchor | undefined
  if (!anchor) {
    const snap = computeSnap(elementId, newBox, elements, stageSize)
    onInteractionUpdate(newBox, {
      verticalGuides: snap.verticalGuides,
      horizontalGuides: snap.horizontalGuides,
    })
    return newBox
  }

  const snapped = computeResizeSnap(elementId, newBox, anchor, elements, stageSize)
  onInteractionUpdate(
    { x: snapped.x, y: snapped.y, width: snapped.width, height: snapped.height },
    { verticalGuides: snapped.verticalGuides, horizontalGuides: snapped.horizontalGuides },
  )
  // 用 spread 保留调用方原始 box 上的其它字段（Konva 的 boundBoxFunc 传进来的
  // box 还带一个 rotation，直接丢掉会导致类型不匹配、也会丢失旋转角度）
  return { ...newBox, x: snapped.x, y: snapped.y, width: snapped.width, height: snapped.height }
}
