/**
 * 画布元素的历史栈（撤销/重做）。
 *
 * 设计取舍：
 * - **整份快照，不是操作日志（command pattern）**。每一步存一份完整的
 *   `CanvasElement[]`。元素数量是几十个量级、一份快照就是几十个小对象，
 *   内存开销完全可以接受；换来的好处是撤销/重做只是把数组换回去，不需要
 *   为每种操作都写一遍"反操作"，也就不会出现"某个新增的操作类型忘了写
 *   反操作、撤销行为不对"这类 bug。图片的 base64 content 是字符串，快照
 *   之间共享同一个引用（浅拷贝数组），不会因为存历史而把图片数据复制几十份。
 * - **连续的同类微调会被合并**（见 `coalesceKey`）。拖拽一次会产生一串
 *   中间状态、改字号会一个字符一个字符地触发 onChange，如果每次都进历史栈，
 *   按一次 Ctrl+Z 只能退回上一个像素/上一个字符，完全不可用。合并规则是
 *   "同一个元素 + 同一类操作 + 间隔在 COALESCE_WINDOW_MS 内"就覆盖上一条
 *   历史，而不是新增一条。
 * - **历史长度上限 MAX_HISTORY**，超过就丢掉最老的一条，避免长时间编辑
 *   把内存吃掉。
 */

import type { CanvasElement } from './types'

/** 历史栈最多保留多少步（不含当前状态）。超过就丢弃最老的一条 */
export const MAX_HISTORY = 50

/** 连续同类操作在这个时间窗口内会被合并成一条历史 */
const COALESCE_WINDOW_MS = 600

export interface ElementsState {
  /** 当前画布内容 */
  present: CanvasElement[]
  /** 已经发生过的历史状态，越靠后越新 */
  past: CanvasElement[][]
  /** 撤销之后被"推回未来"的状态，越靠前越接近现在 */
  future: CanvasElement[][]
  /** 上一次入栈操作的合并标识 + 时间戳，用于判断这次要不要合并进上一条 */
  lastCommit: { key: string | null; at: number }
}

/**
 * 所有会改变画布内容的操作。
 * `coalesceKey` 非 null 时，连续的同 key 操作会被合并成一条历史记录
 * （比如同一个元素的连续拖拽）；为 null 表示"这一步必须单独成为一条历史"
 * （比如新增/删除元素这类离散操作）。
 */
export type ElementsAction =
  | {
      type: 'set'
      /** 直接给新数组，或者给一个基于上一份内容算出新数组的函数（用法同 useState 的 setter） */
      elements: CanvasElement[] | ((prev: CanvasElement[]) => CanvasElement[])
      coalesceKey?: string | null
    }
  | { type: 'undo' }
  | { type: 'redo' }
  /** 重置整个历史（切换到另一份内容时用），不产生可撤销的历史记录 */
  | { type: 'reset'; elements: CanvasElement[] }

export function createElementsState(elements: CanvasElement[]): ElementsState {
  return { present: elements, past: [], future: [], lastCommit: { key: null, at: 0 } }
}

export function canUndo(state: ElementsState): boolean {
  return state.past.length > 0
}

export function canRedo(state: ElementsState): boolean {
  return state.future.length > 0
}

export function elementsReducer(state: ElementsState, action: ElementsAction): ElementsState {
  switch (action.type) {
    case 'set': {
      const next =
        typeof action.elements === 'function' ? action.elements(state.present) : action.elements
      // 内容没有真的变化就什么都不做——否则像"点击选中元素会把 zIndex 置顶"
      // 这种会调用 setElements 但结果可能跟原来完全一样（updater 直接把 prev
      // 原样返回）的路径，也会污染历史栈
      if (next === state.present) return state

      const now = Date.now()
      const key = action.coalesceKey ?? null
      const shouldCoalesce =
        key !== null &&
        key === state.lastCommit.key &&
        now - state.lastCommit.at < COALESCE_WINDOW_MS &&
        state.past.length > 0

      if (shouldCoalesce) {
        // 合并：不新增历史条目，只把当前状态换掉。past 保持不变，于是一次
        // Ctrl+Z 能退回到这一串连续微调**开始之前**的状态，符合直觉
        return {
          present: next,
          past: state.past,
          future: [],
          lastCommit: { key, at: now },
        }
      }

      const past = [...state.past, state.present]
      if (past.length > MAX_HISTORY) past.shift()
      return {
        present: next,
        past,
        // 产生新操作就切断原来的重做链，这是撤销/重做的通用语义
        future: [],
        lastCommit: { key, at: now },
      }
    }

    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]
      return {
        present: previous,
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
        // 撤销之后清空合并标识：紧接着的下一次编辑必须单独成为一条历史，
        // 不能跟撤销之前那串操作合并
        lastCommit: { key: null, at: 0 },
      }
    }

    case 'redo': {
      if (state.future.length === 0) return state
      const next = state.future[0]
      return {
        present: next,
        past: [...state.past, state.present],
        future: state.future.slice(1),
        lastCommit: { key: null, at: 0 },
      }
    }

    case 'reset':
      return createElementsState(action.elements)
  }
}
