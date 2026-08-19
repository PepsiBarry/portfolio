# 第十四次会话小结：第三个项目详情页（ros2-warehouse）

## 做了什么

新增项目详情页 `/projects/ros2-warehouse`（基于 ROS2 的仓储机器人系统，
本科毕业设计），复用现有详情页模板和路由系统，**组件代码零改动**——只加
了内容 JSON、跑了一次图片脚本、在数据映射表里加了一行。

新增/改动文件：

| 文件 | 作用 |
| --- | --- |
| `config/projects/ros2-warehouse.json` | 内容（人写，17 个 section） |
| `config/projects/manifests/ros2-warehouse.json` | 图片清单（脚本产出） |
| `public/projects/ros2-warehouse/` | 30 个图片文件（10 张 × webp/兜底/缩略图） |
| `scripts/process-images.mjs` | 新增 `ros2-warehouse` 项目条目 |
| `src/projectDetail.ts` | `PROJECT_ID_TO_SLUG` 加一行映射 |

## 跟前两次相比有什么不同

### 1. 第一次真正 photo + flat **同场竞争**，专门验证了 squeeze 隔离性

STM32 那次也混过 photo/flat，但没有专门验证过"squeeze 循环在预算紧张时
是否真的只挪 photo、完全不动 flat"。这次特意做了一次实测：临时把
`totalBudget` 从正常的 900KB 调到 400KB 强行触发挤压，跑完之后：

- squeeze 循环执行了 59 步，全部发生在 6 张 `photo`（hardware-platform /
  warehouse-layout / navigation-path / obstacle-avoidance / yolo-detection /
  grasping-demo）身上，最惨的降到 50% 宽 + webp q76/jpg q70。
- 4 张 `flat`（system-architecture / occupancy-map / task-completion-chart /
  success-rate-chart）在两次跑（400KB 预算 vs 900KB 预算）之间**字节数
  完全相同，一字节没变**。

验证完把 `totalBudget` 改回 900KB 重新生成了最终产物（临时测试会覆盖
`public/projects/ros2-warehouse/` 里的文件，所以最后又跑了一次正常预算
的版本）。这确认了 `kind:'flat'` 的保护线在有 `photo` 同场竞争预算时依然
生效，不会被殃及——这是 csharp-setb 那次没能验证到的场景（那批图全是
flat，没有 photo 可供对照）。

### 2. 实际按用户给的分类分了 kind，没有一刀切

跟前两次不同，这次原图本身就在视觉特性上明显分裂成两类：Gazebo 渲染/
RViz 热力图有真实的光影渐变和连续色彩过渡（`kind:'photo'`），流程图/
栅格地图/matplotlib 图表是硬边+纯色（`kind:'flat'`）。按用户给的分类
表原样落地，没有重新判断或调整。汲取 csharp-setb 那次的教训，4 张
`flat` 图的 `width` 全部设成原图宽度本身，没有缩放。

### 3. 预算压力小得多，没有触发过真实的 squeeze（正式跑那次）

用户给的预算是 900KB，还明确说"可以有一定余量"。实测正式版本（900KB
预算）总体积只有 **705KB**，比预算低了 195KB，squeeze 循环压根没被
触发——6 张 photo 全部停在阶梯第 0 档（webp q85/jpg q82），10 张图单张
体积全部在预算线以内（flat 每张 ≤100KB 的上限里，system-architecture
最大也只有 60.6KB；photo 每张 ≤150KB 的上限里，obstacle-avoidance 的
jpg 兜底最大，76.3KB；hero hardware-platform 放宽到 200KB，实际只用了
34KB）。这次没有重演 csharp-setb 那次"降宽反而让文件变大"的问题——因为
根本没有对任何 flat 图做过缩放尝试，也没必要。

## 验证结果

- `npm run build`、`npm run lint` 都通过。主 bundle 602.43KB / gzip
  188.98KB（构建报出一条"chunk 超过 600KB"的信息性警告，是内容 JSON
  用 `import.meta.glob` eager 引入累积到第三个项目后自然越过这个基准线，
  不是这次引入的新问题，也不影响功能）。
- 三档视口（1920×1080 / 1280×800 / 375×667）下用
  `getComputedStyle().gridTemplateColumns` 核实：3 组 image-pair 在桌面
  两档都是 2 列（524px×2），375px 下全部收成单列（343px×1）；数据条
  metrics 在 375px 是 2 列、桌面两档是 5 列。
- 深浅主题分别读取了 `--bg-page` / `--text-primary` 两个令牌解析出的
  颜色（跟前两个项目完全一致，因为是同一套令牌、同一个组件，没有另起
  配色）。
- 首页三张卡片（STM32/csharp-setb/ros2-warehouse）都核实到了"查看详情
  →"链接，点击 ros2-warehouse 那张确认了 SPA 内跳转（title/URL 正确
  切换，不是整页刷新）；另外单独开了一个全新标签页直接访问
  `/projects/ros2-warehouse` URL（带 `force:true` 强制刷新，不复用缓存
  状态），确认页面正常渲染、不白屏、控制台无应用层报错。
- SEO：`document.title` / `og:description` / `og:image` / `og:url` 全部
  读取核实，跟 `intro`/`heroImage`(hardware-platform)/预期路径一致。
- 全部 10 张图片都核实了 `alt` 属性存在。

### 一个诚实的发现：这次"首屏只加载 hero 图"没有严格成立

用干净的新标签页（避免跨视口测试之间的浏览器缓存污染）在 1920/1280/375
三档视口分别做了**真正意义上的首次加载**网络请求检查，结果三档视口下
都**不是**只请求了 hero 图，而是额外请求了 5 张图（system-architecture /
warehouse-layout / occupancy-map / navigation-path / obstacle-avoidance，
都是页面靠前的几个 section），其余 4 张（yolo-detection /
task-completion-chart / success-rate-chart / grasping-demo）确认保持
懒加载未请求（等待 3 秒复查，请求列表没有变化，不是"还没来得及触发"）。

排查后确认这不是代码问题（`ProjectImage.tsx` 这次一行没改），而是浏览器
原生 `loading="lazy"` 的固有特性：Chrome 的懒加载预取距离是**按有效网络
速度自适应**的，不是写死的一个像素值——本地 `localhost` 开发服务器几乎
零延迟，浏览器据此判断为"极快连接"，会用远比生产环境更宽松的预取距离
（这次实测大概在 ~3100px 和 ~3700px 之间划了一条线，刚好把页面靠前的
几张图都划进去了）。CLAUDE.md 里记录的"只有 3 Mbps"是这个项目真实部署
环境的带宽，那种网络条件下浏览器的懒加载预取距离会保守得多，跟本地测的
不是一回事。

之所以标成"发现"而不是简单略过：前两次会话（STM32、csharp-setb）验证
"首屏只加载 hero 图"时，检查动作是在导航后立刻做的，赶在浏览器完成
懒加载判断之前就读了网络面板，凑巧只看到 hero 图——那更像是一次时序上
的巧合，不是这套机制在本地环境下的稳定表现。这次改成等待几秒、换新
标签页避免缓存干扰后，看到的更可能是真实情况。**这不是这次改动引入的
回归**，本质上是同一套没有改过的 `ProjectImage.tsx` 懒加载逻辑，只是
测试方法更严谨之后，把之前没注意到的环境因素照出来了。真正有意义的
结论是：靠后的几张图（yolo-detection 等）确认没有被提前请求，懒加载
机制本身是在正常工作的，只是"多早算早"这件事在本地开发服务器上没什么
参考价值。

## 哪些效果无法自行验证

- 跟前两次一样，这次会话的浏览器工具环境里 `computer{action:"screenshot"}`
  基本不可用——这次甚至比 csharp-setb 那次更明显：调用没有直接报错，
  而是返回了一张"看似成功"但内容错误的截图（页面被压缩进画面左上角约
  125×90px 的一小块，其余是纯黑），`zoom` 想放大看清楚又提示"region
  裁剪暂不支持"。所以这次同样没有拿到真正的视觉截图，三档视口/两套主题
  的验证全部靠 `getComputedStyle`/DOM 结构/CSS 变量这类数值化手段完成，
  不是肉眼确认的。图片有没有裂图、缩略图模糊占位的过渡效果好不好看，
  都没有实际看到。
- 上面提到的"本地环境懒加载预取距离更宽松"这件事本身也提示了一个局限：
  这次没能在一个模拟真实低速网络（比如浏览器工具里限速到 3 Mbps）的
  条件下重新验证一遍懒加载效果——如果这个环境提供网络限速能力会更有
  说服力，但这次没有用到。
- 跟前两次一样，社交平台分享预览（微信/Twitter 等爬虫不执行 JS）拿不到
  这页真正独立的 og 标签，这是路由方案本身的已知局限，不是这次新引入的。
