/**
 * 跨模块图片尺寸参考线（第二十九轮）的数据层：一个模块级单例登记表，
 * 记录"每个模块里每张图片元素当前的设计尺寸"，供正在缩放某张图片的
 * 模块拿去跟其它模块比较。
 *
 * 为什么是独立的登记表而不是接进现有系统：
 * - 不复用 alignmentGuides：那套是同一个 Stage 内部的坐标系统（吸附/
 *   参考线判定都假设"同一张画布"），这里要跨的是**两个独立的 Konva
 *   Stage**，坐标空间完全不通用，判定逻辑（"尺寸相近"而不是"边缘对齐"）
 *   也是另一回事，强行合并容易两头都改坏。
 * - 不用 React Context：七个 CanvasModule 实例互相之间没有共同的、
 *   专门为这件事服务的祖先节点可以挂 Provider（App.tsx 挂当然可以，
 *   但那样每次任意一个模块的图片尺寸变化都会让 Context 值变化、
 *   触发订阅了它的组件重渲染——这个数据只有"正在 resize 图片"这一刻
 *   才有人真正关心，用一个模块级单例 + 手动订阅，只有真正需要读取的
 *   那个瞬间才会有任何组件重渲染，其它时间纯粹是一个普通的 Map 写入，
 *   零渲染开销）。这个模式也是 canvasTheme.ts 已经在用的风格——模块级
 *   函数 + 极小的自定义订阅，而不是 Context Provider。
 *
 * 只存图片元素：文字/小组件都不参与这个功能，注册表天生就不会收到
 * 其它类型元素的数据（CanvasModule.tsx 只对 type==='image' 的元素调用
 * registerImageSize）。
 */

export interface RegisteredImageSize {
  moduleId: string
  elementId: string
  /** 模块的展示名（拖拽手柄条上那个标签），用于提示文案"≈ 跟《XX》的图片尺寸相近" */
  moduleLabel: string
  /** 设计坐标系下的尺寸（不是屏幕像素）——CanvasModule 内部元素坐标本来
   *  就是这套单位，两个模块各自的 scale 不同，比较"设计尺寸"才是比较
   *  "这张图在设计意图上摆多大"，不受当前窗口宽度、断点缩放影响。 */
  width: number
  height: number
}

const registry = new Map<string, RegisteredImageSize>()
type Listener = () => void
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

function key(moduleId: string, elementId: string): string {
  return `${moduleId}:${elementId}`
}

/**
 * 用当前这一批图片元素整体覆盖某个模块名下的登记——每次调用都是"这就是
 * 我现在全部的图片"，多退少补：不在这批里的旧条目（元素被删除/模板
 * 切换/撤销重做导致的）自动清掉，不需要调用方分别处理增删。跟 React
 * 单个 effect 每次把最新 elements 整体传进来的用法是天然匹配的。
 */
export function syncModuleImageSizes(moduleId: string, entries: Omit<RegisteredImageSize, 'moduleId'>[]): void {
  let changed = false
  const keepKeys = new Set(entries.map((entry) => key(moduleId, entry.elementId)))
  for (const [k, v] of registry) {
    if (v.moduleId === moduleId && !keepKeys.has(k)) { registry.delete(k); changed = true }
  }
  entries.forEach((entry) => {
    const full: RegisteredImageSize = { ...entry, moduleId }
    const k = key(moduleId, entry.elementId)
    const existing = registry.get(k)
    if (existing && existing.width === full.width && existing.height === full.height && existing.moduleLabel === full.moduleLabel) return
    registry.set(k, full)
    changed = true
  })
  if (changed) notify()
}

/** 清空某个模块名下所有已登记的图片尺寸——模块卸载时用，避免残留已经
 *  不存在的模块继续被其它模块拿去比较。 */
export function clearModuleImageSizes(moduleId: string): void {
  let changed = false
  for (const [k, v] of registry) {
    if (v.moduleId === moduleId) { registry.delete(k); changed = true }
  }
  if (changed) notify()
}

/** 找出跟给定尺寸"相近"的其它模块图片（排除自己所在模块）。宽高都在
 *  容差比例内才算相近——只判定尺寸，不判定位置/坐标，符合这次的范围
 *  限定。容差 6%：两个方向各自独立判断，不做欧氏距离之类更复杂的度量，
 *  用户能直觉理解"宽高都差不多"就是"相近"。 */
export function findCloseImageSize(
  excludeModuleId: string,
  width: number,
  height: number,
  tolerance = 0.06,
): RegisteredImageSize | null {
  const closeEnough = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * tolerance
  for (const entry of registry.values()) {
    if (entry.moduleId === excludeModuleId) continue
    if (closeEnough(entry.width, width) && closeEnough(entry.height, height)) return entry
  }
  return null
}

export function subscribeImageSizeRegistry(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
