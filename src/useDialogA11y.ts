import { useEffect, useRef } from 'react'

/**
 * 弹层的焦点管理（第九轮）。
 *
 * 抽成一个 hook 而不是写进某个具体面板，是因为第一轮已经把所有弹层统一到
 * ModalShell / PopoverShell 了——焦点管理挂在那两个外壳上，全站面板一次
 * 性都拿到，以后新加的面板也自动具备。这正是第一轮抽外壳时预留的收益。
 *
 * 做四件事：
 *   1. 打开时把焦点移进面板（优先第一个可聚焦元素，没有就聚焦面板本身）；
 *   2. Esc 关闭；
 *   3. Tab / Shift+Tab 在面板内循环，不会跑到背后的页面元素上；
 *   4. 关闭后把焦点还给打开它的那个按钮。
 *
 * 第 4 条尤其容易被忽略但很关键：焦点如果丢回 `<body>`，键盘用户下一次按
 * Tab 会从页面最开头重新走一遍，等于把刚才的操作位置整个丢了。
 */

/** 能接收焦点的元素。`[tabindex="-1"]` 要排除——那是"能用代码聚焦但不该
 *  出现在 Tab 序列里"的标记，把它算进循环会让 Tab 停在不该停的地方 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useDialogA11y(
  containerRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  /** 是否启用焦点陷阱。锚定式下拉面板（PopoverShell）设为 false——它更像
   *  一个内联展开的区域而不是模态框，把焦点锁死在里面反而不符合预期 */
  trapFocus = true,
) {
  // 打开前的焦点元素，关闭时还回去
  const previouslyFocused = useRef<HTMLElement | null>(null)
  // onClose 每次渲染都是新的函数引用。如果把它放进下面 effect 的依赖数组，
  // effect 会反复重建、每次都把焦点弹回第一个元素（用户刚 Tab 到第三个
  // 输入框就被拽回去）；如果直接闭包捕获又会用到过期的那一份。用 ref 存
  // 最新引用是这两者之外唯一正确的做法。
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null
    const container = containerRef.current
    if (!container) return

    // 移焦到面板里的第一个可聚焦元素；一个都没有就聚焦容器本身
    // （容器带 tabIndex={-1}，见 ModalShell）
    const first = container.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? container).focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !trapFocus) return

      const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        // 隐藏元素不参与循环（offsetParent 为 null 基本等价于"没渲染出来"）
        (el) => el.offsetParent !== null || el === document.activeElement,
      )
      if (focusable.length === 0) {
        e.preventDefault()
        container.focus()
        return
      }
      const firstEl = focusable[0]
      const lastEl = focusable[focusable.length - 1]
      const active = document.activeElement

      // 到头了就绕回另一端。焦点已经跑到面板外面时（理论上不该发生，
      // 但浏览器扩展之类的东西可能造成）也拉回来
      if (!e.shiftKey && (active === lastEl || !container.contains(active))) {
        e.preventDefault()
        firstEl.focus()
      } else if (e.shiftKey && (active === firstEl || !container.contains(active))) {
        e.preventDefault()
        lastEl.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      // 关闭后把焦点还给打开它的那个按钮。元素可能已经不在文档里了
      // （面板连同触发按钮一起卸载），所以要先确认它还在
      const prev = previouslyFocused.current
      if (prev && document.contains(prev)) prev.focus()
    }
    // 依赖里只有 trapFocus：containerRef 是稳定的 ref 对象，onClose 走
    // 上面那个 ref。effect 只该在面板打开/关闭时跑一次
  }, [containerRef, trapFocus])
}
