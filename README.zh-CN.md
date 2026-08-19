# 作品集

[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Konva](https://img.shields.io/badge/Konva-画布编辑器-0D83CD)](https://konvajs.org)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-green.svg)](LICENSE)

[English](README.md) · **简体中文**

一个模块化、可自托管的作品集网站，自带可视化画布编辑器。每个模块都是一块可以
自由拖拽排版的画布，而所有个人内容都放在三个 JSON 文件里，与代码完全分离。

**在线预览：** 见下方[部署说明](#部署)——这是纯静态站点，任何静态托管都能跑。

## 为什么做这个

大多数作品集模板要改自己的内容就得去动 React 组件。这个不用。你在**浏览器里**
拖着改，改完导出三个 JSON 文件提交进仓库就行，`/src` 目录一行都不用碰。

## 功能

**编辑**
- 完整的键盘快捷键：撤销/重做、复制/粘贴/原地复制、全选、方向键微移
  （1px，按住 Shift 是 10px）、`Ctrl+S` 导出——按 `?` 查看全部。
  在输入框里打字时这些快捷键全部自动失效
- 每个模块一块自由画布——文字和图片元素可拖拽、缩放、调整层级
- 智能对齐参考线，移动**和**缩放时都是真吸附
- 撤销/重做（`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`），50 步历史
- `Shift` 点击或拖拽框选实现多选，可整组移动、批量删除
- 内置图片裁切：圆形、正方形、矩形、任意多边形，另有 90° 旋转
- 站主编辑模式与访客浏览模式分离——访客看到的是纯展示视图，没有任何编辑 UI

**媒体**
- 图片自动压缩，浏览器支持时优先输出 WebP，否则回退 JPEG/PNG
- 按用途区分压缩上限（头像比通栏大图压得更狠）
- 压缩前后对比提示（`3.2MB → 420KB`），不是黑箱操作
- 画布里的 GIF 真的会动（逐帧解码播放，见[已知限制](#已知限制)）

**呈现**
- 背景支持：跟随主题、纯色、图片、6 款代码生成的动画预设、上传的视频/GIF、从
  Unsplash 搜到的照片（见 [Unsplash 图库接入](#unsplash-图库接入)）
- Unsplash 壁纸按**你屏幕的实际分辨率**加载：用 `urls.raw` 按
  `innerWidth × devicePixelRatio` 取 1280/1920/2560/3840 四档之一拼出地址，
  4K 显示器不会再拿到一张 1080px 拉伸 2.4 倍的糊图。取档位而不是精确值，
  CDN 缓存才有意义
- **壁纸收藏**：喜欢的图收藏起来，之后不用重新搜。存本机的同时跟着配置
  导出，换电脑也不丢
- **模块透明度可调**，配毛玻璃效果，背景能透过卡片显示。文字和边框始终
  完全不透明，并且有 30% 的可读性硬下限
- 动画背景遵循 `prefers-reduced-motion`，标签页切到后台自动暂停
- 手机/平板/桌面响应式：整块画布等比缩放，而不是逐个元素重新排版。手机上
  改用纯 flex 纵向堆叠而不是网格——更简单，也不可能排错
- **Dark 模式**，三态（跟随系统 / 浅色 / 深色），刷新不会闪白屏。全站颜色
  出自同一套语义化 CSS 令牌；对比度是**算出来的不是看出来的**
  （见 `src/contrast.ts`）
- 默认具备可访问性：清晰的焦点框、弹层焦点陷阱与归还、`prefers-reduced-motion`
  支持，以及画布内容的读屏文字替代——canvas 对读屏软件和搜索引擎本来是
  一片空白位图

**健壮性**
- 顶层错误边界：组件崩溃时显示一个体面的页面 + 刷新按钮，而不是白屏
- 配置文件加载时会校验并补全：字段缺失补默认值，单个模块坏了就跳过那一条
  而不是让另外六个一起消失，整份无法解析才回退到内置默认值并在控制台警告
- `layout.json` 带 `version` 字段，老文件有明确的迁移路径

## 技术栈

| | |
|---|---|
| 框架 | React 18.3 + TypeScript（`strict`） |
| 构建 | Vite 8 |
| 样式 | Tailwind CSS 4 |
| 画布 | Konva.js + react-konva |
| 网格布局 | react-grid-layout（`Responsive` + `WidthProvider`） |
| Lint | oxlint |
| 后端 | **无** — 纯静态 |

## 快速开始

```bash
npm install
npm run dev
```

然后打开 <http://localhost:5173>。

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 类型检查 + 生产构建到 `dist/` |
| `npm run preview` | 本地预览生产构建产物 |
| `npm run lint` | 运行 oxlint |

## Unsplash 图库接入

编辑模式 → **🎨 更换背景** → **图库**，可以搜索 Unsplash 并把任意一张照片
设成网站背景。这个功能是可选的：**不配置 key 其它功能完全不受影响**，面板
照常打开，只是搜索区会显示一段提示告诉你去哪儿申请。

### 配置你自己的 key

1. 到 <https://unsplash.com/developers> 免费注册一个应用。
2. 复制它的 **Access Key**（不是 Secret Key）。
3. 在项目根目录新建 `.env.local`：
   ```
   VITE_UNSPLASH_ACCESS_KEY=你的key
   ```
4. 重启 `npm run dev`。

`.env.local` 已经在 `.gitignore` 里——**不要**把真实 key 提交进仓库。模板见
`.env.example`。

> 注意 `VITE_` 前缀的变量会被打进前端产物，也就是说任何打开你网站的人都能
> 看到这个 Access Key。这没问题：Unsplash 的 Access Key 本来就是设计成公开
> 的客户端标识（只能读公开图片、按应用限流）。但**绝对不要**把 Secret Key
> 放进任何 `VITE_` 变量里。

### 不能删掉的署名规则

Unsplash 的 API 使用条款很严格，违反会被封应用。本项目已经全部实现了，
但如果你改动代码，请保持这几条不被破坏：

| 规则 | 实现位置 |
|---|---|
| 图片必须直接 hotlink 到 Unsplash 返回的 URL，不允许下载、转存或转成 base64 | `background.value` 存的是远程 `urls.regular`，这条链路**故意不走**上传图片那套压缩流程 |
| 用户选定一张图时要 ping 一次 `links.download_location` | `src/unsplash.ts` 的 `trackDownload()` |
| 署名必须同时链接摄影师**和** Unsplash | `src/components/UnsplashAttribution.tsx` 渲染 `Photo by <姓名> on Unsplash` 两个链接，编辑模式和访客模式**都**显示 |
| 两个链接都要带 `utm_source` / `utm_medium` | `src/unsplash.ts` 的 `withUtm()` |

免费额度是**每小时 50 次请求**，所以搜索框做了 500ms 防抖，结果按"关键词 +
页码"在内存里缓存。

## Fork 之后怎么改成自己的

你需要动的只有 `/config` 下这三个文件：

| 文件 | 内容 |
|---|---|
| `config/profile.json` | 姓名、一句话定位、联系方式、网站背景 |
| `config/content.json` | 项目、教育经历、实习经历 |
| `config/layout.json` | 每个模块在网格里的位置和大小 |

有两种改法：

**在浏览器里改（推荐）。** 本地开发时打开 <http://localhost:5173/edit>；生产站点从右上角齿轮进入 `/edit`，由 Nginx Basic Auth 验证后进入站主编辑模式。
直接拖元素、改文字、换图片、换背景。每个模块有自己的「保存」按钮；页面顶部的
「保存并退出」会先保存本机预览草稿，弹层里的「同时下载三份配置文件」默认不勾选。
需要正式发布时勾选它（或点旁边的「导出」），用下载到的文件替换 `/config` 下的
同名文件，然后 `git commit` 并重新部署。

> 本机草稿只影响当前浏览器；「写回文件」这一步仍有意留给人工——这是没有后端的
> 纯静态站点，浏览器不能（也不应该）直接往你的仓库里写文件。

**手动改。** 这三个 JSON 文件都很小、可读性也好，直接编辑完全没问题；刚 fork 完
想快速填一遍内容时，往往手改更快。

生产环境的 `/edit` 需要按 [docs/DEPLOY.md](docs/DEPLOY.md) 配置 Nginx Basic Auth；前端不保存编辑密码。

## 部署

`npm run build` 会产出完全静态的 `dist/` 目录，丢到任何能托管静态文件的地方即可
——GitHub Pages、Netlify、Vercel、Cloudflare Pages，或者自己的 nginx，都不需要
任何服务端运行时。

如果部署在子路径下（比如 GitHub Pages 的项目站点），构建时传一个环境变量即可，
**不用改代码**：

```bash
BASE_PATH=/你的仓库名/ npm run build
```

完整的部署说明——Nginx 配置、缓存策略、HTTPS、以及部署后**必须**做的两件事
——见 [docs/DEPLOY.md](docs/DEPLOY.md)。人工验证清单见
[docs/MANUAL_TEST_CHECKLIST.md](docs/MANUAL_TEST_CHECKLIST.md)。

## 已知限制

这些都是有意的取舍，写出来而不是藏起来：

- **`/edit` 的保护由部署层负责。** 本地开发服务器不会替你弹出密码框；生产站点必须按
  [部署说明](docs/DEPLOY.md) 配置 Nginx Basic Auth。即使通过验证，改动仍需导出并手动提交到仓库——静态站点不会直接写入仓库文件。
- **GIF 逐帧播放依赖 `ImageDecoder`**（WebCodecs），目前只有 Chromium 系支持，
  其它浏览器回退到静态首帧。常见的 `<img>` + `drawImage` 那套办法是行不通的：
  实测 `drawImage` 拿到的永远是第一帧，哪怕那个 `<img>` 正在屏幕上正常播放动画。
- **图片以 base64 内嵌进 JSON**，大量使用大图会让 config 文件变大，也可能触到
  浏览器 `localStorage` 的容量上限。
- **视频/GIF 背景不做转码**，只有 20MB 的大小上限。
- **平板和手机的网格布局由桌面布局派生**，不单独可编辑——调整网格本来就是
  桌面优先的操作，这是有意的设计。

更完整的项目状态梳理见 [PROJECT_STATUS.md](PROJECT_STATUS.md)。

## 许可证

**源代码采用 [Apache License 2.0](LICENSE)。** Copyright 2026 Baiwen Zhao（赵柏闻）。

### 代码和个人内容的授权范围不同 —— fork 之前请先看这一节

开源协议只管**代码**，管不到我的个人信息、我对自己作品的描述，以及我的照片。
这两类东西放在同一个仓库里，但授权方式完全不同：

| 内容 | 授权 |
| --- | --- |
| `src/`、`public/`、构建配置、文档等 | Apache License 2.0 —— 可自由使用、修改、商用 |
| `config/` 目录下的 `profile.json`、`content.json` 及其中的个人数据：姓名、简介、联系方式、教育与工作经历、项目描述 | **版权保留**，不在开源协议范围内 |
| 所有个人照片、头像、项目截图 —— 包括以 base64 内嵌在 `config/` JSON 里的图片，以及 `public/` 下的图片文件 | **版权保留**，不在开源协议范围内 |

如果你 fork 了本项目，**请在发布之前把 `config/` 里的内容整体换成你自己的**。
那三个 JSON 文件的设计初衷就是让这件事变得简单，具体做法见
[Fork 之后怎么改成自己的](#fork-之后怎么改成自己的)。把我的个人内容或照片继续
挂在你自己的站点上，不在 Apache 协议的授权范围内，我也没有在这里授予这项权利。

第三方依赖各自沿用它们自己的许可证，详见 `package.json` 和 `node_modules` 里的
元数据。

### 改动代码时 Apache 2.0 对你的要求

Apache 2.0 是宽松协议，但跟 MIT 不同，它有两条容易被忽略的义务：

1. **必须标注你改过哪些文件。** 第 4(b) 条要求被修改的文件带有显著声明，说明该
   文件被你改动过。实际做法：在你改过的源文件顶部加一行，比如
   `// Modified 2026 by <你的名字>：<一句话说明改了什么>`。
2. **必须保留你收到的各项声明。** 第 4(a)、4(d) 条要求你保留 `LICENSE` 文件，
   保留源码中已有的版权、专利、商标和署名声明；如果项目里有 `NOTICE` 文件，
   还要把其中的署名文本带进你的分发物里。本项目目前**没有 `NOTICE` 文件**；
   将来如果加了，这条要求同样适用。

这两条都不妨碍你商用，也不要求你把自己的改动开源。
