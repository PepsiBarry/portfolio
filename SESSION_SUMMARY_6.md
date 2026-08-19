# 第十二次会话小结：项目详情页

## 做了什么

新增项目详情页 `/projects/:slug`，第一个是 `/projects/stm32-outdoor`。
版式是**可复用模板**，后面 ROS2 / 种草机 / C# 只加 JSON 不改组件。

新增文件：

| 文件 | 作用 |
| --- | --- |
| `src/router.ts` | 自己写的 History API 路由（~70 行） |
| `src/seo.ts` | 路由切换时改 title / og / twitter meta |
| `src/projectDetail.ts` | 数据层：内容 JSON + 图片清单，glob 全量引入 |
| `src/components/ProjectDetailPage.tsx` | 详情页模板 |
| `src/components/ProjectImage.tsx` | `<picture>` + 缩略图占位 + 懒加载 |
| `config/projects/stm32-outdoor.json` | 内容（人写） |
| `config/projects/manifests/stm32-outdoor.json` | 图片清单（脚本产出） |

改动：`public/projects/xstation/` 更名 `stm32-outdoor/`（与 slug 一致），
`scripts/process-images.mjs` 的项目 key 同步改名并新增清单产出。

## 关键决策

### 1. 路由：自己写，没引 react-router-dom

**决定**：`src/router.ts`，History API + `useSyncExternalStore`，约 70 行。

**理由**：这个站只有两条路由（首页、详情页），没有嵌套路由、没有 loader /
action、没有数据预取、没有路由级代码分割需求。react-router-dom v7 压缩后
约 18KB gzip——为两条静态路由付这个体积，在一台**只有 3 Mbps 带宽**的服务器
上不划算（上一轮为此把 33 张图硬压进 900KB 预算，这里再加 18KB 等于把那份
努力抵掉五分之一）。

**体积代价（实测）**：整个功能（路由 + 详情页模板 + 图片组件 + SEO + 内容
JSON）让主 bundle 从 577.05KB / 178.92KB gzip 涨到 589.99KB / 183.66KB gzip，
即 **+12.9KB raw / +4.7KB gzip**。其中路由本身不到 1KB。换 react-router-dom
的话这个数字大约是 +23KB gzip。

**放弃了什么**：没有嵌套路由、没有路由级 data loading、没有 `<Link>` 的
预取。真需要这些时（比如以后做分类页 + 项目页两级），换成 react-router 的
成本也就是替换 `useRoutePath` / `linkHandler` 两个调用点。

**依赖**：服务器必须把未知路径回退到 index.html。Nginx 的 `try_files` 已配
好；`vite dev` 和 `vite preview` 默认就有 SPA fallback，本地能直接测。

### 2. 详情页不套画布系统

按需求执行，理由也确实成立：画布是"固定设计尺寸 + 整体 scale 缩放"，图片
一缩就糊；而详情页要整幅大图、要三图并排在窄屏变纵向堆叠——后者画布做不到。
所以详情页是纯 DOM 滚动页面，跟首页的 Konva 模块零耦合。路由命中详情页时
**整棵首页组件树都不挂载**，七个 Konva Stage 的初始化开销一并省掉。

### 3. 图片清单由脚本产出，不手写

`scripts/process-images.mjs` 现在额外产出
`config/projects/manifests/<slug>.json`，记录每个图片 key 的**兜底扩展名**
和**原生宽高**。

为什么必须有它：
- 兜底格式**不是统一的**——照片是 `.jpg`、界面截图是 `.png`（上一轮按内容
  类型分的），光看 key 猜不出来，`<picture>` 的 `<img src>` 需要它。
- 原生宽度用来**阻止小图被拉伸**：`pcb-layout` 只有 284px 宽，组件把
  `max-width` 设成原生宽度，容器再宽也只会两侧留白。
- 宽高写进 `<img>` 的 width/height，浏览器提前留版位，图片加载完不顶动下文。

写到 `config/` 而不是 `public/`：它要被打进 bundle 让组件同步读到，而从
`public/` import 是 Vite 明确不建议的。

### 4. 缩略图占位必须自己做懒加载（实测踩到）

第一版把占位缩略图铺成 CSS `background-image`，结果 **首屏一次性拉了全部
10 张缩略图（约 72KB）**——`background-image` 不受 `loading="lazy"` 管辖，
元素一进渲染树浏览器就去取。改成 IntersectionObserver（rootMargin 400px）
推迟之后，首屏只请求 2 个文件（首图 + 首图缩略图），实测确认。

## 无法自行验证的部分 ⚠️

**这一轮的浏览器工具无法截图**：Browser 面板始终没有显示，页面处于
`document.visibilityState === 'hidden'`，渲染生命周期被挂起。直接后果是
**下面这些必须由人再看一遍**：

1. **所有截图核对**（1920 / 1280 / 375 三个宽度、深浅两个主题）。我用
   `getBoundingClientRect` + `getComputedStyle` 量了布局和对比度（结论见下），
   但"好不好看、图片边框协调不协调"这类只能靠眼睛。
2. **懒加载真的触发**。`loading="lazy"` 和 IntersectionObserver 都依赖渲染
   生命周期，页面不渲染就永远不触发——我只能证明**首屏没有多加载**
   （Performance API 显示只有 2 个图片请求），无法证明**滚动时会按需加载**。
3. **模糊占位 → 清晰大图的切换效果**。同上，没渲染就看不到。
4. **真机触屏**：手机上点"查看详情"会不会被 react-grid-layout 的拖拽抢走。
   我加了 `stopPropagation`（mousedown + touchstart），逻辑上是对的，但没有
   真机验证过。

已经用测量方式确认的（这些是硬数据，不是"读代码判断"）：

- 三个宽度下：数据条 5 列 / 5 列 / 2 列×3 行；两图并排在 375 变 1 列 2 行；
  三图并排在 375 变 1 列 3 行；三个宽度都没有横向滚动条。
- **没有任何图片被拉伸**：`pcb-layout` 原生 284 渲染 282、`case-slicing`
  原生 328 渲染 326，其余都是缩小。
- 浅色 / 深色两主题下 9 处文字对比度全部 ≥ 6.75:1，无一项低于 AA 的 4.5:1。
- 路由：首页只有 STM32 卡片有"查看详情"入口（其余 3 个项目 + 3 个非项目模块
  都没有）；点击是 SPA 跳转不刷新；返回入口能回首页且 meta 还原；
  **生产构建下直接访问 `/projects/stm32-outdoor` 正常渲染不白屏**。
- title / og:title / og:description / og:image / og:url 均随路由更新，
  离开详情页后还原成 index.html 里的主页版本。

## 另一个已知局限：分享预览图

`src/seo.ts` 用 JS 改 meta，**只对执行 JS 的消费者有效**。微信、Twitter、
Facebook 的抓取器只读服务器返回的原始 HTML、不执行 JavaScript，所以把详情页
链接发到微信，预览出来的仍然是 index.html 里那套**主页** meta。

这不是 bug，是纯前端 SPA 的固有限制。要每个详情页有独立分享预览，只能预渲染
（比如 `vite-plugin-prerender` 之类在构建时把每条路由渲染成静态 HTML）或上
SSR，两者都超出当前"纯静态站点、无后端"的架构边界。已在代码注释和验证清单里
如实标注。

## 收尾状态

- `npm run build` 通过；`npx tsc --noEmit` 无错。
- `npm run lint` 只剩两条**改动前就存在**的 `canvasElementHooks.ts` 警告。
- 图片脚本重跑正常：33 个文件、889KB / 900KB 预算。
- `CLAUDE.md` 新增"项目详情页"一节（架构约定 + 新增项目的四步流程）。
- `docs/MANUAL_TEST_CHECKLIST.md` 新增第 13 节（路由、三尺寸排版、主题、
  图片加载、SEO），原"部署后"顺延为第 14 节。
