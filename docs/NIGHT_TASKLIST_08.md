# 第八次夜间开发任务清单（12 轮）

> **这份文件是进度锚点。** 如果上下文被压缩、忘了做到哪，回来读这个文件，
> 从第一个 `[ ]` 继续。每完成一项立即改成 `[x]` 并提交。

## 基准状态（改动前）

- `npm run build` 通过。产物体积：
  - `dist/assets/index-*.js` **548.05 kB**（gzip 168.39 kB）
  - `dist/assets/index-*.css` **24.69 kB**（gzip 6.27 kB）
  - `dist/index.html` 1.90 kB
- 起始 commit：`8c66ca6`

## 全局规则

1. 每完成一个子项提交一次，commit 信息格式 `[R轮次-子项号] 简述`
2. 提交前跑类型检查；每轮结束额外跑一次 `npm run build`
3. 不声称"在浏览器里验证过"视觉效果——需肉眼确认的写进"待人工验证"
4. 回归保护（已经过真人验证的既有资产，不能破坏）：
   - 画布图片元素里的 GIF 能正常播放动画
   - Ctrl+Z 撤销文字输入时整段回退
   - 编辑模式(`?edit=1`)与访客模式的隔离
   - 导出配置能正确生成 layout.json 并可再次加载还原
5. 范围纪律：清单外的问题记进 PROJECT_STATUS.md「已知限制」，不当场动手
6. 设计分歧按最简单可靠的方式选，理由写进 SESSION_SUMMARY

---

## 准备工作

- [x] P-1 读 CLAUDE.md / SESSION_SUMMARY.md / PROJECT_STATUS.md / CANVAS_ARCHITECTURE.md
- [x] P-2 建 docs/NIGHT_TASKLIST_08.md（本文件）
- [x] P-3 确认 `npm run build` 基准通过

---

## 第一轮：修复裁切面板底部按钮显示不全

- [x] 1-1 定位裁切面板组件，排查 flex `min-height:0` 缺失 / `overflow:hidden` 裁切 / 固定高度或 100vh
- [x] 1-2 重构面板布局：sticky footer 按钮 + 中间区自身滚动 + `min(90dvh, 900px)` 最大高度
- [x] 1-3 全站弹层审计（更换背景面板、导出配置弹窗、其他所有模态框），同类问题一并修掉，commit 里列出改了哪几个
- [x] 1-4 抽出共用弹层布局组件/CSS 类（头部固定 / 内容区滚动 / 底部按钮固定），所有面板统一使用

**待人工验证**：浏览器窗口压到 600px 高，打开裁切面板，确认按钮完整可见且可点击。

---

## 第二轮：星空背景的星球加表面纹理

- [x] 2-1 单侧光照：固定方向光源，受光侧亮背光侧暗，明暗交界柔和过渡
- [x] 2-2 分类型表面纹理（气态巨行星水平条带 / 岩质行星环形坑 / 冰质行星极地冰盖+裂纹）
- [x] 2-3 至少一颗星球带行星环，环有正确的前后遮挡关系
- [x] 2-4 表面叠一层极淡噪点
- [x] 2-5 性能：纹理只在初始化时渲染一次到离屏 canvas，每帧只贴图+位移；在 SESSION_SUMMARY 说明如何保证
- [x] 2-6 纹理生成用固定种子伪随机数，刷新页面星球长得一样
- [x] 2-7 视觉约束：亮度对比度压住，加不透明度参数默认偏低

**待人工验证**：星球质感是否符合预期（主观），页面动画是否依然流畅无卡顿。

---

## 第三轮：接入 Unsplash API 做背景图搜索

- [x] 3-1 密钥配置：`VITE_UNSPLASH_ACCESS_KEY` 环境变量 + `.env.example`（值留空）+ 确认 `.env.local` 在 `.gitignore`
- [x] 3-2 无 key 时降级：正常编译、面板正常打开、不崩溃，搜索区展示友好提示并给出 unsplash.com/developers
- [x] 3-3 搜索功能：`GET /search/photos` + `Authorization: Client-ID` 头 + 500ms 防抖 + `urls.thumb` 缩略图网格 + 翻页/加载更多 + 同关键词内存缓存
- [x] 3-4 五种状态各自的界面反馈：加载中 / 有结果 / 无结果 / 请求失败（429 明确提示）/ 未配置 key
- [x] 3-5 选中后用 `urls.regular`，加载期间 `urls.thumb` 做模糊占位，大图到位再切换
- [x] 3-6 Unsplash 合规四条：(a) 直接 hotlink 不转存 (b) 选定时 GET `links.download_location` (c) 署名含摄影师 + Unsplash 两个链接 (d) 两个链接都带 utm 参数（写工具函数处理 `?`/`&` 边界）
- [x] 3-7 署名在编辑模式和访客模式都显示，小而淡放在页面角落，可读可点
- [x] 3-8 持久化：图片 URL / 缩略图 URL / 摄影师姓名 / 摄影师主页链接 / 图片 ID，导出带出，访客模式还原背景并显示署名
- [x] 3-9 README.md 和 README.zh-CN.md 补一节说明如何申请配置自己的 key + 署名规则提醒

**待人工验证**：填入真实 key 后搜索是否正常、署名两个链接是否都出现且可点击。

---

## 第四轮：Dark 模式基础设施（暂不动画布内部）

- [x] 4-1 颜色令牌化：`--bg-page` `--bg-surface` `--bg-elevated` `--text-primary` `--text-secondary` `--text-disabled` `--border` `--border-strong` `--accent` `--accent-text` `--shadow` `--overlay-scrim`，`:root` light / `[data-theme="dark"]` dark，并设 `color-scheme`
- [x] 4-2 主题状态管理：`'system' | 'light' | 'dark'` 三态存 localStorage，默认 system，监听 `matchMedia` 的 change 事件实时跟随
- [x] 4-3 防刷新闪烁：`index.html` `<head>` 内联脚本，React 挂载前写 `data-theme` 到 `<html>`
- [x] 4-4 切换入口：编辑模式工具栏 + 访客模式页面各一个，三态循环，图标/文字区分 + title 提示
- [x] 4-5 清理硬编码颜色：grep 所有 `.tsx`/`.css` 的十六进制、`rgb()`、`white`/`black`，除画布内容色外全替换成变量；SESSION_SUMMARY 列出改了哪些文件和故意保留的例外
- [x] 4-6 切换动画：背景色/文字色 200ms 过渡，`prefers-reduced-motion` 时关掉

---

## 第五轮：Dark 模式的画布适配与逐面板核对

- [x] 5-1 画布内部颜色策略：默认色跟随 `--text-primary`，用户改过的保持原样；需要能区分"默认"和"用户显式设置"，必要时加标记字段 + 向后兼容（老 layout.json 不能报错）
- [x] 5-2 画布工具层（模块底板、边框、选中高亮、对齐辅助线、框选矩形、缩放控制柄、吸附提示线）跟随主题
- [x] 5-3 逐面板核对表（顶部工具栏 / 裁切面板 / 更换背景面板含 Unsplash tab / 文字编辑输入框 / 右键菜单 / 导出弹窗 / 按钮五态 / 提示与错误文字 / 加载中 / 空状态 / placeholder / 滚动条 / tooltip / 署名），结果做成表写进 SESSION_SUMMARY
- [x] 5-4 对比度硬性要求：正文 ≥4.5:1、大标题 ≥3:1，写工具函数实际计算，SESSION_SUMMARY 附实测数值
- [x] 5-5 与动态背景交叉验证：每个动画预设 × 两种主题核对；Unsplash 背景叠可调节遮罩层，默认值保证文字可读

---

## 第六轮：访客模式的移动端适配

- [x] 6-1 现状排查：确认 `transform:scale()` 方案在 375px 宽下的实际表现，把问题写清楚
- [x] 6-2 访客模式窄屏布局：等比缩放 + 模块纵向堆叠，允许纵向滚动，绝不出现横向滚动条
- [x] 6-3 最小可读性：缩放后正文小于 12px 时允许双指缩放（viewport meta 不禁用 user-scalable）
- [x] 6-4 触屏交互：访客模式下不应有任何拖拽/编辑被误触发
- [x] 6-5 编辑模式移动端：打开不崩溃 + 窄屏提示"编辑模式建议在桌面端使用"
- [x] 6-6 viewport meta 检查：`width=device-width, initial-scale=1`
- [x] 6-7 375 / 390 / 768 三个宽度检查硬编码固定像素宽度导致的溢出

**待人工验证**：手机真机打开局域网地址看实际效果。

---

## 第七轮：首屏加载与运行时性能

- [x] 7-1 构建产物体积分析，主包超 500KB 就做代码分割（裁切面板、Unsplash 面板动态 import 懒加载）
- [x] 7-2 图片加载优化：画布图片元素懒加载，视口外不立即解码；背景图加载期间有占位不白屏
- [x] 7-3 Konva 图层优化：静态内容与频繁变动内容分 Layer；成本高就记进已知限制
- [x] 7-4 动画背景空闲处理：页面失焦/切后台暂停 rAF，切回恢复
- [x] 7-5 字体加载：自定义字体加 `font-display: swap`
- [x] 7-6 SESSION_SUMMARY 记录优化前后构建体积对比

---

## 第八轮：健壮性与错误边界

- [x] 8-1 顶层 React ErrorBoundary，崩溃时显示体面降级界面（"页面出了点问题"+刷新按钮）
- [x] 8-2 配置文件容错：格式损坏/字段缺失/旧版本结构不崩溃，缺字段补默认值，完全无法解析回退内置默认配置并 console.warn
- [x] 8-3 配置版本号：layout.json 加 `version` 字段 + 从"无 version 老文件"迁移的逻辑
- [x] 8-4 localStorage 异常：写入失败不崩溃，静默降级为仅内存 + 提示"当前环境无法自动保存，请及时导出配置"
- [x] 8-5 图片加载失败：显示占位框而不是破图或空白
- [x] 8-6 导入配置校验：非本项目格式的 JSON 给明确错误提示而不是崩溃

---

## 第九轮：可访问性

- [x] 9-1 键盘导航：所有交互元素 Tab 可达，回车/空格可激活，焦点顺序符合视觉顺序
- [x] 9-2 焦点可见：所有可聚焦元素有清晰 focus 样式，两种主题下都清晰
- [x] 9-3 弹层焦点管理：打开时焦点移入、Esc 关闭、关闭后焦点回到触发按钮、Tab 不跑到背后页面
- [x] 9-4 语义化与 aria：图标按钮 `aria-label`，模态框 `role="dialog"` + `aria-modal`，加载状态 `aria-live`
- [x] 9-5 `prefers-reduced-motion`：关闭动画背景运动、主题切换过渡、其他非必要动画
- [x] 9-6 图片 alt：画布图片元素支持填 alt 文本（编辑面板加输入框），访客模式渲染时带上

---

## 第十轮：编辑器快捷键体系与帮助面板

- [x] 10-1 补全快捷键：Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y / Ctrl+C / Ctrl+V / Ctrl+D / Delete / Ctrl+A / 方向键 1px / Shift+方向键 10px / Esc / Ctrl+S
- [x] 10-2 快捷键在文字编辑状态下自动失效（输入框里 Ctrl+A 应该是全选文本）
- [x] 10-3 快捷键帮助面板（`?` 键或工具栏问号按钮），遵守第一轮弹层规范和第四五轮主题适配
- [x] 10-4 粘贴位置相对原位置偏移（右下各 10px）

---

## 第十一轮：构建与部署验证

- [ ] 11-1 完整 `npm run build` + `npm run preview` 起生产构建本地服务，确认生产环境功能正常
- [ ] 11-2 检查生产构建泄漏：无硬编码 key、无本地绝对路径、无调试 console.log 残留
- [ ] 11-3 路径配置：`vite.config` 的 base 能同时适配域名根目录和 GitHub Pages 子路径，写清楚怎么切换
- [ ] 11-4 写 `docs/DEPLOY.md`：如何构建、产物在哪、如何上传到阿里云 ECS 的 Nginx 目录、Nginx 基础配置（含 SPA history 回退）
- [ ] 11-5 检查 favicon / og:title / og:description / og:image，og:image 确保微信分享有预览图

---

## 第十二轮：文档收尾与状态盘点

- [ ] 12-1 更新 README.md 和 README.zh-CN.md，补进今晚新增功能，两份内容对应
- [ ] 12-2 更新 CLAUDE.md：CSS 变量令牌体系、主题状态管理、弹层布局规范、Unsplash 合规要求
- [ ] 12-3 更新 PROJECT_STATUS.md：功能清单、已知限制（诚实写妥协）、下一步建议
- [ ] 12-4 写 `docs/MANUAL_TEST_CHECKLIST.md`：所有需人工验证的点按功能分组的可勾选清单
- [ ] 12-5 写今晚的 SESSION_SUMMARY.md（旧的按顺序改名保留）：每轮做了什么 / 关键决策及理由 / 问题与解决 / 妥协 / 明早优先验证的三件事
- [ ] 12-6 确认本文件所有条目状态准确，没做的诚实标记未完成并说明原因

---

## 余量（12 轮全部完成后）

- [ ] 回到 PROJECT_STATUS.md「已知限制」，自行判断哪条最值得做，commit 信息里说明为什么选这条。不开新大功能，优先打磨和修复。
