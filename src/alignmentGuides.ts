/**
 * 对齐辅助线（智能参考线）的纯几何计算，不依赖 Konva/React，方便单独推理。
 *
 * 设计取舍：
 * - **移动和缩放都做真正的吸附**。移动是整体平移，一个 x/y 偏移量就够
 *   （computeSnap）；缩放要按用户拖的是哪个把手分别处理——八个把手各自
 *   固定的是对边（拖右边只该动右边、左边纹丝不动），所以吸附时只能调整
 *   "正在动的那条边"，不能像移动那样整体平移，见 computeResizeSnap。
 * - 每根轴（水平/垂直）只取"最贴近的一个"目标做吸附，不是把所有在阈值内
 *   的目标线都拿来平均或叠加——这是大多数设计工具（Figma/PPT）参考线
 *   的实际行为：同一时刻同一轴上一般只会贴住一条线。
 */

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface StageSize {
  width: number
  height: number
}

export interface SnapResult {
  x: number
  y: number
  verticalGuides: number[]
  horizontalGuides: number[]
}

/** 缩放吸附的结果：除了位置，还会改变宽高（拖某条边时对边固定、只有这条边动） */
export interface ResizeSnapResult extends SnapResult {
  width: number
  height: number
}

/** 两个数值距离在这个像素范围内就视为"对齐"，触发吸附/显示参考线 */
export const SNAP_THRESHOLD = 6

interface Candidate {
  /** 该候选点当前的坐标值（比如左边缘的 x，或中心点的 x） */
  value: number
}

function findBestSnap(candidates: Candidate[], targets: number[]): { delta: number; guide: number } | null {
  let best: { delta: number; guide: number; dist: number } | null = null
  for (const candidate of candidates) {
    for (const target of targets) {
      const dist = Math.abs(candidate.value - target)
      if (dist <= SNAP_THRESHOLD && (!best || dist < best.dist)) {
        best = { delta: target - candidate.value, guide: target, dist }
      }
    }
  }
  return best
}

/**
 * 计算某个元素（正在被拖拽/缩放）相对画布和其他元素的对齐吸附结果。
 *
 * targets 同时收集"画布四边+中线"和"其他每个元素的左/中/右、上/中/下"，
 * 每个元素/画布贡献 3 个 X 候选值（左边缘、水平中心、右边缘）和
 * 3 个 Y 候选值（上边缘、垂直中心、下边缘）。
 */
export function computeSnap(
  activeId: string,
  box: Box,
  elements: { id: string; x: number; y: number; width: number; height: number }[],
  stage: StageSize,
): SnapResult {
  const targetsX: number[] = [0, stage.width / 2, stage.width]
  const targetsY: number[] = [0, stage.height / 2, stage.height]

  for (const el of elements) {
    if (el.id === activeId) continue
    targetsX.push(el.x, el.x + el.width / 2, el.x + el.width)
    targetsY.push(el.y, el.y + el.height / 2, el.y + el.height)
  }

  const xCandidates: Candidate[] = [
    { value: box.x },
    { value: box.x + box.width / 2 },
    { value: box.x + box.width },
  ]
  const yCandidates: Candidate[] = [
    { value: box.y },
    { value: box.y + box.height / 2 },
    { value: box.y + box.height },
  ]

  const snapX = findBestSnap(xCandidates, targetsX)
  const snapY = findBestSnap(yCandidates, targetsY)

  return {
    x: box.x + (snapX?.delta ?? 0),
    y: box.y + (snapY?.delta ?? 0),
    verticalGuides: snapX ? [snapX.guide] : [],
    horizontalGuides: snapY ? [snapY.guide] : [],
  }
}

/**
 * Konva Transformer 的八个把手名字。前四个是四角，后四个是四条边中点。
 * Transformer 在缩放过程中可以通过 `getActiveAnchor()` 拿到当前拖的是哪个。
 */
export type ResizeAnchor =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'bottom-center'
  | 'middle-left'
  | 'middle-right'

/** 某个把手在水平/垂直方向上分别在动哪条边（null 表示这个方向不参与缩放） */
function movingEdges(anchor: ResizeAnchor): { x: 'left' | 'right' | null; y: 'top' | 'bottom' | null } {
  switch (anchor) {
    case 'top-left':
      return { x: 'left', y: 'top' }
    case 'top-right':
      return { x: 'right', y: 'top' }
    case 'bottom-left':
      return { x: 'left', y: 'bottom' }
    case 'bottom-right':
      return { x: 'right', y: 'bottom' }
    case 'top-center':
      return { x: null, y: 'top' }
    case 'bottom-center':
      return { x: null, y: 'bottom' }
    case 'middle-left':
      return { x: 'left', y: null }
    case 'middle-right':
      return { x: 'right', y: null }
  }
}

/**
 * 缩放时的吸附计算。和移动（computeSnap）最关键的区别：**只有正在被拖动的
 * 那条边参与吸附，对边必须原地不动**——拖右边把手时如果连左边也跟着平移，
 * 用户会看到整个元素在滑动而不是在拉伸，完全不符合直觉。
 *
 * 所以这里按把手方向分别处理：
 *   - 拖左边（left）：吸附 box.x，右边缘 x+width 保持不变，于是 width 反向补偿
 *   - 拖右边（right）：吸附 x+width，左边缘不动，只改 width
 *   - 上下同理
 *   - 边中点把手（top-center 等）只在一个方向上缩放，另一个方向完全不动
 *
 * 中心线不参与缩放吸附：拉伸时把"元素中心"贴到某条线上，对边就必须跟着动，
 * 跟上面"对边不动"的前提冲突，实际用起来也很别扭。只用边缘对边缘。
 * 最小尺寸兜底跟 Transformer 的 boundBoxFunc 保持一致（20px），吸附结果
 * 小于这个值时放弃这次吸附，避免把元素压成负宽高。
 */
export function computeResizeSnap(
  activeId: string,
  box: Box,
  anchor: ResizeAnchor,
  elements: { id: string; x: number; y: number; width: number; height: number }[],
  stage: StageSize,
  minSize = 20,
): ResizeSnapResult {
  const targetsX: number[] = [0, stage.width / 2, stage.width]
  const targetsY: number[] = [0, stage.height / 2, stage.height]
  for (const el of elements) {
    if (el.id === activeId) continue
    targetsX.push(el.x, el.x + el.width / 2, el.x + el.width)
    targetsY.push(el.y, el.y + el.height / 2, el.y + el.height)
  }

  const edges = movingEdges(anchor)
  let { x, y, width, height } = box
  const verticalGuides: number[] = []
  const horizontalGuides: number[] = []

  if (edges.x === 'left') {
    const right = x + width
    const snap = findBestSnap([{ value: x }], targetsX)
    if (snap && right - (x + snap.delta) >= minSize) {
      x += snap.delta
      width = right - x
      verticalGuides.push(snap.guide)
    }
  } else if (edges.x === 'right') {
    const snap = findBestSnap([{ value: x + width }], targetsX)
    if (snap && width + snap.delta >= minSize) {
      width += snap.delta
      verticalGuides.push(snap.guide)
    }
  }

  if (edges.y === 'top') {
    const bottom = y + height
    const snap = findBestSnap([{ value: y }], targetsY)
    if (snap && bottom - (y + snap.delta) >= minSize) {
      y += snap.delta
      height = bottom - y
      horizontalGuides.push(snap.guide)
    }
  } else if (edges.y === 'bottom') {
    const snap = findBestSnap([{ value: y + height }], targetsY)
    if (snap && height + snap.delta >= minSize) {
      height += snap.delta
      horizontalGuides.push(snap.guide)
    }
  }

  return { x, y, width, height, verticalGuides, horizontalGuides }
}

/** 元素相对画布四边的间距，拖拽/缩放期间始终展示，与是否对齐无关 */
export interface EdgeSpacing {
  left: number
  right: number
  top: number
  bottom: number
}

export function computeEdgeSpacing(box: Box, stage: StageSize): EdgeSpacing {
  return {
    left: box.x,
    right: stage.width - (box.x + box.width),
    top: box.y,
    bottom: stage.height - (box.y + box.height),
  }
}
