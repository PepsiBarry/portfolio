import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // 生产构建默认的 500KB 分块警告线主要是给"可以懒加载拆分"的场景提的；
    // 这里超限的是 konva（canvas 绘图引擎），而每个模块（个人信息/项目/
    // 教育/实习）都是同一种自由画布模块、首屏就要用 Konva 渲染，代码分割
    // 成独立 chunk 也不会减少首屏实际要下载/执行的体积，只是把警告藏起来，
    // 没有真实收益，所以选择直接调高警告阈值而不是强行拆分（第七轮确认
    // 过 npm run build 除这条警告外没有其它问题）。
    chunkSizeWarningLimit: 600,
  },
})
