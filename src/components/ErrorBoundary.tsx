import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * 顶层错误边界（第八轮）。
 *
 * 现实理由很直接：这个网站最终是要发给 HR 的，**HR 点开链接看到一片白屏，
 * 是所有结果里最糟的一种**——比少显示一个模块、比某处排版难看都糟得多，
 * 因为白屏没有任何补救余地，对方只会关掉。
 *
 * React 的默认行为正好就是白屏：任何一个组件在渲染时抛异常，整棵树会被
 * 卸载，页面上什么都不剩。这个组件把它换成一个能看的降级界面。
 *
 * 必须写成 class 组件——`componentDidCatch` / `getDerivedStateFromError`
 * 这两个生命周期到今天也没有 hooks 版本，这是 React 官方的现状，不是选择。
 *
 * 注意它**接不住**的情况：事件回调里的异步异常、`setTimeout` 里抛的错、
 * SSR 期间的错误。这些不走 React 的渲染路径。项目里的异步操作（图片处理、
 * Unsplash 请求）都各自 catch 了，不依赖这一层。
 */

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // 控制台留完整信息给排查用；界面上只给一句人话，不把堆栈甩给访客看
    console.error('[ErrorBoundary] 页面渲染出错:', error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-page px-6 text-center text-ink">
        <p className="text-lg font-semibold">页面出了点问题</p>
        <p className="max-w-md text-sm text-ink-soft">
          内容没能正常加载。刷新一下通常就好了；如果反复出现，可以把浏览器控制台里的报错信息发给我。
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
        >
          刷新页面
        </button>
        {/* 具体错误信息折叠起来：对访客是噪音，对站主自己排查有用 */}
        <details className="max-w-md text-left text-xs text-ink-muted">
          <summary className="cursor-pointer">技术细节</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words">{this.state.message}</pre>
        </details>
      </div>
    )
  }
}
