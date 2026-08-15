import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * 部署路径（第十一轮 11-3）。
 *
 * 两种部署位置需要不同的 base：
 *   - 部署在域名根目录（阿里云 ECS + Nginx，`https://你的域名/`）：base 是
 *     默认的 `/`，什么都不用做，直接 `npm run build`。
 *   - 部署在 GitHub Pages 的项目子路径（`https://用户名.github.io/仓库名/`）：
 *     base 必须是 `/仓库名/`，否则页面能打开但所有 JS/CSS 都会 404——因为
 *     产物里的资源引用会是 `/assets/xxx.js`，指到了用户主页的根目录而不是
 *     仓库子目录。
 *
 * 切换方式：构建时给一个环境变量，**不用改代码**。
 *   PowerShell:  $env:BASE_PATH='/portfolio/'; npm run build
 *   bash:        BASE_PATH=/portfolio/ npm run build
 *
 * 结尾那个斜杠是必须的，忘了会拼出 `/portfolioassets/...` 这种路径，
 * 所以下面顺手补齐，不指望每次都记得写。
 */
const rawBase = process.env.BASE_PATH ?? '/'
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`

// https://vite.dev/config/
export default defineConfig({
  base,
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
