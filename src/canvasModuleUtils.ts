/**
 * CanvasModule 的纯逻辑部分（不依赖 React/Konva）：初始内容加载、localStorage
 * 读写、新增元素时的防重叠定位、响应式缩放比例计算。从 CanvasModule.tsx 拆
 * 出来单独成文件（第七轮代码整理），原因两点：一是 CanvasModule.tsx 本身
 * 逻辑已经很长，拆开职责更清楚；二是这些函数都是纯函数，不需要在组件文件里
 * 才能测试/复用。
 */

import { buildTemplate } from './templates'
import type { CanvasElement, ContentKind, ContentSeed } from './types'

/** 缩放比例：容器实际宽度相对设计宽度的比值，封顶 1（只缩小，不放大，
 *  避免宽容器把内容硬拉伸得又大又糊，超出的部分留白就好）。
 *
 * 第十六轮起 designWidth 是调用方按 contentKind/templateId 算好传入的——
 * 小组件用自己更窄的设计画布（见 templates.ts 的 getDesignSize()），不再
 * 跟项目/教育/经历卡片共用同一个 440，这样小组件的文字才不会因为"用大卡片
 * 的坐标系、只是显示时整体缩小"而被缩成看不清的小字。 */
export function computeScale(containerWidth: number, designWidth: number): number {
  if (containerWidth <= 0) return 1
  return Math.min(1, containerWidth / designWidth)
}

/**
 * 按模块 id 存进 localStorage，只影响当前访客的浏览器，不影响仓库内容——
 * 这符合 CLAUDE.md 里"访客拖拽调整保存在 localStorage"的设定，同时也是
 * 站主编辑时的离线缓存（刷新页面不用重头再编一遍）。真正写回仓库的正式
 * 持久化路径是 onSave 回调 -> App.tsx 内存状态 -> "导出配置"下载 JSON ->
 * 手动替换 /config 文件 -> git commit，见 CanvasModule.tsx 顶部注释。
 */
export function storageKey(moduleId: string): string {
  return `canvas-module:${moduleId}`
}

/** 从 localStorage 读取某个模块之前保存过的画布内容；读不到或格式不对返回 null */
export function loadFromLocalStorage(moduleId: string): CanvasElement[] | null {
  try {
    const raw = localStorage.getItem(storageKey(moduleId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const isValid =
      Array.isArray(parsed) &&
      parsed.every(
        (el) =>
          el &&
          typeof el.id === 'string' &&
          (el.type === 'text' || el.type === 'image'),
      )
    return isValid ? parsed : null
  } catch {
    return null
  }
}

/**
 * 决定初始画布元素来自哪里，优先级从高到低：
 *   1. seed.canvasElements（App 当前草稿或 config 中已保存的内容，若非 null）
 *   2. 当前浏览器旧版按模块保存的 localStorage 缓存（只作迁移兜底）
 *   3. 按 contentKind 生成的官方模板（该内容第一次出现、从未被保存过）
 *
 * seed 必须排在旧缓存之前：现在所有编辑都会实时回写 App，页面顶部“保存并
 * 退出”再持久化整份草稿；若让历史 `canvas-module:*` 缓存优先，已删除元素会
 * 在刷新或组件重挂载后被旧快照复活。
 */
export function loadInitialElements(
  moduleId: string,
  contentKind: ContentKind,
  seed: ContentSeed,
  templateId?: string,
): CanvasElement[] {
  if (seed.canvasElements !== null) return seed.canvasElements
  const stored = loadFromLocalStorage(moduleId)
  if (stored) return stored
  return buildTemplate(contentKind, seed, templateId)
}

/**
 * 框选：返回所有跟选框矩形有交集的元素 id。
 * 用"有交集"而不是"完全包含在选框内"——后者要求用户把框拉得比目标还大，
 * 对贴边的元素很难选中；主流设计工具（Figma/PPT）默认也是相交即选中。
 * 同样用 AABB 判定，不考虑元素旋转，跟画布里其它几何判定保持一致。
 */
export function elementsIntersectingBox(
  marquee: { x: number; y: number; width: number; height: number },
  elements: CanvasElement[],
): string[] {
  return elements.filter((el) => boxesOverlap(marquee, el)).map((el) => el.id)
}

/** 把拖拽起点/终点两个坐标规范成一个左上角 + 正宽高的矩形（用户可以往任意
 *  方向拉框，起点不一定是左上角） */
export function normalizeMarquee(
  start: { x: number; y: number },
  end: { x: number; y: number },
): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}

/** 简单的矩形重叠判定（AABB），不考虑旋转——够用于"新增元素避免完全叠在
 *  一起"和上面的框选这两个场景，不需要真正的碰撞检测算法 */
function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** 把候选坐标折回 [0, 画布尺寸 - 元素尺寸] 范围内，用取模实现"超出就绕回
 *  画布另一头"，而不是简单夹到边界（简单夹到边界的话，连续好几步会全部
 *  卡在同一条边上，重新变成"新元素叠在一起"的老问题）。元素本身比画布还
 *  大（宽/高上限 <=0）时没有绕回的意义，直接固定在 0。 */
function wrapWithinCanvas(
  x: number,
  y: number,
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number,
): { x: number; y: number } {
  const maxX = canvasWidth - width
  const maxY = canvasHeight - height
  return {
    x: maxX > 0 ? ((x % maxX) + maxX) % maxX : 0,
    y: maxY > 0 ? ((y % maxY) + maxY) % maxY : 0,
  }
}

/** 新增元素时每次尝试的固定错开步长（像素） */
const ADD_ELEMENT_OFFSET_STEP = 20
/** 最多尝试错开几次——避免画布极端拥挤时无限找位置，找不到就用最后一次尝试的位置 */
const ADD_ELEMENT_MAX_TRIES = 10

/**
 * 新增元素的默认位置如果跟已有元素明显重叠，按固定步长（ADD_ELEMENT_OFFSET_STEP）
 * 沿对角线级联错开，直到不再重叠或达到尝试次数上限——不做真正的碰撞检测/自动
 * 排版算法，只是避免"点了添加按钮，新元素跟已有内容完全叠在一起、看起来像没
 * 反应"这个问题（UX_REVIEW.md F6）。
 *
 * 级联的起点用 existing.length（已有多少个元素）而不是每次都从 0 开始数——
 * 否则连续点几次"添加"，每次都沿着同一条从 (desired.x, desired.y) 出发、
 * 步长相同的对角线走同样多步，画布比较拥挤时会全部卡在同一个"最后一步仍然
 * 重叠但已经到达尝试上限"的终点，反而集体叠在一起（这是实现时实测出来的真实
 * 问题：连续新增 3 次文字，3 个新元素最后全部落在完全相同的坐标上）。用
 * existing.length 错开起点后，连续新增时每一次的搜索路径都不一样，不会再
 * 收敛到同一个点。
 *
 * 沿对角线走的每一步都会用 % 折回画布范围内（见下面 wrapWithinCanvas）——
 * 模板元素比较密集的模块（比如项目卡片一次性有 4-5 个元素）里，不折回的话
 * 走个七八步就会把候选位置带出 CANVAS_DESIGN_HEIGHT 之外，新元素会落在
 * 画布可视区域下方，变成"加了但看不见也点不到"，这是实测确认过的真实
 * 问题，不是假设。折回之后新元素无论如何都还在可视区域内。
 */
export function findNonOverlappingPosition(
  desired: { x: number; y: number; width: number; height: number },
  existing: CanvasElement[],
  canvasWidth: number,
  canvasHeight: number,
): { x: number; y: number } {
  // 先原样试一次：画布本来是空的、或者默认位置本来就没跟任何已有元素重叠，
  // 直接用原始位置，不用平白无故偏移
  if (!existing.some((el) => boxesOverlap(desired, el))) {
    return { x: desired.x, y: desired.y }
  }
  const startStep = existing.length
  let lastCandidate = wrapWithinCanvas(desired.x, desired.y, desired.width, desired.height, canvasWidth, canvasHeight)
  for (let i = 0; i < ADD_ELEMENT_MAX_TRIES; i++) {
    const step = startStep + i
    const { x, y } = wrapWithinCanvas(
      desired.x + step * ADD_ELEMENT_OFFSET_STEP,
      desired.y + step * ADD_ELEMENT_OFFSET_STEP,
      desired.width,
      desired.height,
      canvasWidth,
      canvasHeight,
    )
    const candidate = { x, y, width: desired.width, height: desired.height }
    lastCandidate = candidate
    if (!existing.some((el) => boxesOverlap(candidate, el))) {
      return candidate
    }
  }
  // 尝试次数用完还是重叠（画布非常拥挤）：退回最后一次尝试的位置——虽然还是
  // 重叠，但至少跟其他新增的元素、跟默认位置本身都错开了，不会看起来像叠在
  // 同一个点上
  return lastCandidate
}
