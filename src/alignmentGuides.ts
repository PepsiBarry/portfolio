/**
 * 对齐辅助线（智能参考线）的纯几何计算，不依赖 Konva/React，方便单独推理。
 *
 * 设计取舍：
 * - 只在"移动"（拖拽）时做真正的吸附（修改元素的 x/y 让它贴齐目标）；
 *   "缩放"（Transformer 拖角）时只计算并显示参考线，不强制吸附几何形状——
 *   缩放时到底应该固定哪条边由用户拖的是哪个把手决定（八个方向的把手，
 *   每个把手固定的边不同），要做对需要在 boundBoxFunc 里识别具体是
 *   哪个把手在动，正确处理"该改宽高还是该改高度不该动的那条边坐标"，
 *   实现复杂度远高于拖拽移动。拖拽移动只有整体平移一种情况，一个
 *   x/y 偏移量就能处理，是这个功能里性价比最高的一半，优先做好；
 *   缩放先只给视觉反馈（参考线），不强吸附，作为一个已知的简化点。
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
