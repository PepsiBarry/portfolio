import type { ReactNode } from 'react'

/**
 * 全站弹层的共用外壳（第一轮新增）。
 *
 * 存在的理由：裁切面板出过一个实测确认的 bug——底部确认/取消按钮只露出
 * 上半截。根因是"同一个元素既当 flex 列容器又当滚动容器"，视口一矮，
 * 浏览器先把各个 flex 子项压扁去凑 max-height，压完滚动条不出现，而写死
 * 了高度的取景区域压不动，把底部按钮一路顶出面板下边界。这类坑每加一个
 * 新面板就会重犯一次，所以固化成组件 + 一组 CSS class（见 src/index.css
 * 顶部"弹层布局规范"那段注释，布局细节和每个 class 的职责都写在那里）。
 *
 * 约定：任何新增的模态框/弹出面板都走这里，不要再自己手写
 * `fixed inset-0 ... flex flex-col overflow-y-auto` 那一套。
 *
 * 这一版只负责布局。焦点管理（打开时移入焦点、Esc 关闭、焦点回到触发按钮）、
 * `role="dialog"`/`aria-modal` 这些留给第九轮可访问性统一补，补的时候只用
 * 改这一个文件，所有面板一起受益——这也是抽出来的收益之一。
 */

interface ModalShellProps {
  /** 面板标题，显示在固定不动的头部左侧 */
  title: ReactNode
  onClose: () => void
  /** 内容区，超出高度时这一块自己出滚动条，头部和底部不动 */
  children: ReactNode
  /** 底部操作区（确认/取消这类按钮）。钉在面板底部，永远完整可见、不随内容滚动 */
  footer?: ReactNode
  /** 面板宽度，默认 max-w-lg；不同面板内容宽度需求不同，由调用方决定 */
  widthClass?: string
}

export default function ModalShell({ title, onClose, children, footer, widthClass = 'max-w-lg' }: ModalShellProps) {
  return (
    <div className="overlay-scrim">
      <div className={`overlay-panel w-full ${widthClass} rounded-lg bg-white shadow-xl`}>
        <div className="overlay-head flex min-h-[44px] items-center justify-between gap-2 border-b border-gray-200 px-4 py-2">
          <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] px-2 py-2 text-xs text-gray-400 hover:text-gray-600"
          >
            关闭
          </button>
        </div>
        <div className="overlay-body px-4 py-3">{children}</div>
        {footer && (
          <div className="overlay-foot flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 px-4 py-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * 锚定式下拉弹层（挂在某个按钮正下方，比如顶部工具栏的"更换背景"）。
 * 跟 ModalShell 共用同一套 head/body/foot 结构和同一个"内容区自己滚"的
 * 规则，区别是没有遮罩层、位置由外层的 relative 容器决定、高度上限更小
 * （见 index.css 里 .popover-panel 的注释）。
 *
 * 调用方需要在触发按钮外面包一层 `relative`，这个组件自己是 `absolute`。
 */
export function PopoverShell({
  title,
  onClose,
  children,
  widthClass = 'w-72',
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  widthClass?: string
}) {
  return (
    <div
      className={`popover-panel absolute right-0 top-full z-50 mt-2 ${widthClass} max-w-[calc(100vw-1.5rem)] rounded-lg border border-gray-300 bg-white shadow-lg`}
    >
      <div className="overlay-head flex min-h-[44px] items-center justify-between gap-2 border-b border-gray-200 px-3 py-1.5">
        <span className="text-xs font-medium text-gray-700">{title}</span>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] px-2 py-2 text-xs text-gray-400 hover:text-gray-600"
        >
          关闭
        </button>
      </div>
      <div className="overlay-body px-3 py-2.5">{children}</div>
    </div>
  )
}
