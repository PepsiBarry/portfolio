import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'

// ErrorBoundary 包在最外层（第八轮）：任何组件渲染时抛异常都会被它接住，
// 显示一个体面的降级界面而不是白屏。放在 StrictMode 里面，这样开发模式下
// 的双渲染检查照常生效。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
