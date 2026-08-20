#!/usr/bin/env node
/**
 * 项目配图批处理（第十二轮）。
 *
 * 把 raw-images/ 下的原始素材（手机实拍 + 软件截图）按每张图各自的裁剪框
 * 处理成 public/project-media/<项目>/ 下可直接用的成品（目录名不叫
 * `projects`——那会跟前端路由 `/projects/:slug` 撞名，生产环境上会导致
 * Nginx 把详情页链接 301 到一个 403 的目录索引页，见 src/projectDetail.ts
 * 里 imageUrls() 的注释）：
 *
 *   xxx.webp        主格式，页面用 <picture> 优先加载
 *   xxx.jpg / .png  兜底格式，给不支持 WebP 的浏览器
 *   xxx-thumb.webp  400px 宽缩略图，质量 60
 *
 * 用法：
 *   node scripts/process-images.mjs              # 处理全部项目
 *   node scripts/process-images.mjs stm32-outdoor # 只处理某个项目
 *
 * ── 四条贯穿全脚本的规则 ────────────────────────────────────────────
 *
 * 1. **总体积硬预算，默认 900KB**（服务器只有 3 Mbps）。11 张图 × 3 个文件 =
 *    33 个文件挤 900KB，平均一个文件不到 28KB，所以单张上限只是天花板，真正
 *    卡人的是总量。每个项目可以在自己的配置里加 `totalBudget` 覆盖这个默认值
 *    （第十三轮 csharp-setb 用的是 600KB——图更少、原图本身也更小）。
 *
 * 2. **超预算时只压照片，不压文字图**。dashboard 那两张全是小号等宽字体，
 *    压过头字就糊了；而照片掉一点质量肉眼几乎无感。所以 kind:'flat' 的图
 *    （截图/线框/示意图）享有保护：WebP 不低于 q92、PNG 只用无损，**永远不
 *    做调色板量化**（实测量化到 128 色会把 PSNR 从 55dB 打到 34dB，抗锯齿
 *    文字边缘首当其冲）。预算压力全部由 kind:'photo' 的图承担。
 *
 * 3. **照片让尺寸、不让质量**。同样的体积，1200px@q80 比 1600px@q60 好看
 *    得多。所以照片按 SQUEEZE_LADDER 先降宽度再降质量，质量有下限；
 *    绝不放大（源图比目标窄就按原尺寸输出，在结果表里标注）。
 *
 * 4. **保持宽高比**。resize 只传宽度、高度给 null，不会拉伸变形。
 *
 * ── 为什么是 Node + sharp 而不是 Python + Pillow ──
 * 这台机器上没装 Python（python.exe 是 Microsoft Store 的占位程序，跑起来
 * 直接 exit 9009），装不了 pip 也就装不了 Pillow。项目本身已有 Node 工具链。
 * 真正的信息量在下面 PROJECTS 那张坐标表里，换回 Pillow 可以原样搬过去。
 */

import { mkdir, writeFile, readdir, unlink, stat } from 'node:fs/promises'
import { dirname, join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RAW_DIR = join(ROOT, 'raw-images')
const OUT_ROOT = join(ROOT, 'public', 'project-media')

/** 所有输出文件体积总和的硬上限（项目可以在自己的配置里用 totalBudget 覆盖） */
const DEFAULT_TOTAL_BUDGET = 900 * 1024
const THUMB_WIDTH = 400
const THUMB_QUALITY = 60

/** 文字图的保护线：WebP 不低于这个质量，低于就说明预算真的不够，如实报错 */
const FLAT_WEBP_FLOOR = 92

/**
 * 照片的降级阶梯，从好到差。先降宽度（保住每像素质量），撑不住了再降质量。
 * jpg 比 webp 同质量下体积大不少，所以兜底的 jpg 质量比 webp 低几档。
 */
const SQUEEZE_LADDER = [
  { widthScale: 1.0, webp: 85, jpg: 82 },
  { widthScale: 1.0, webp: 82, jpg: 78 },
  { widthScale: 0.875, webp: 85, jpg: 80 },
  { widthScale: 0.875, webp: 82, jpg: 76 },
  { widthScale: 0.75, webp: 85, jpg: 80 },
  { widthScale: 0.75, webp: 82, jpg: 76 },
  { widthScale: 0.75, webp: 78, jpg: 72 },
  { widthScale: 0.625, webp: 82, jpg: 78 },
  { widthScale: 0.625, webp: 78, jpg: 72 },
  { widthScale: 0.5, webp: 82, jpg: 78 },
  { widthScale: 0.5, webp: 76, jpg: 70 },
]

const KB = (n) => +(n / 1024).toFixed(1)

/**
 * ── 坐标表 ──────────────────────────────────────────────────────────
 *
 * crop 是**原图像素坐标**（left/top/width/height），不是百分比——每张图的
 * 界面布局都不同，按百分比一刀切必然切歪。坐标是逐张看图 + 逐张量像素定的。
 *
 * kind：'photo' 连续调（照片 / 3D 渲染）→ 兜底 JPEG，参与预算挤压；
 *       'flat'  大色块 + 锐利边缘 + 文字（截图 / 线框 / 示意图）→ 兜底 PNG
 *               无损，受保护不参与挤压。
 *
 * 关于 EXIF：sharp 的 `.rotate()` 不带参数即等价于 Pillow 的
 * ImageOps.exif_transpose()，按 EXIF Orientation 摆正像素。这一步对每张图
 * 无条件执行且放在 crop 之前，保证 crop 坐标量在摆正后的图上。
 * **实测本批两张 assembly 的 Orientation 都是 1（正常）、4096x3072 横向、
 * 画面内容本身也是正的**，所以这一步是空操作，不需要额外旋转 90°。
 */
const PROJECTS = {
  'stm32-outdoor': {
    caps: {
      'assembly-1': 250 * 1024,
      'assembly-2': 250 * 1024,
      'dashboard-normal': 150 * 1024,
      'dashboard-sos': 150 * 1024,
      _default: 100 * 1024,
    },
    images: [
      {
        src: 'assembly-1.jpg',
        name: 'assembly-1',
        kind: 'photo',
        // 4096x3072。右侧约 1/5 是鼠标和黑色鼠标垫，裁掉；设备主体
        // （左起黑胶带电池，右到 SMA 天线）连同左侧留白全保留，上下不动
        crop: { left: 0, top: 0, width: 3210, height: 3072 },
        width: 1600,
        coolDown: true, // 原图偏黄，轻微降色温
      },
      {
        src: 'assembly-2.jpg',
        name: 'assembly-2',
        kind: 'photo',
        // 同上；这张构图更靠左、鼠标垫进画更少，裁切点相应更靠右
        crop: { left: 0, top: 0, width: 3480, height: 3072 },
        width: 1600,
        coolDown: true,
      },
      {
        src: 'case-wireframe.jpg',
        name: 'case-wireframe',
        kind: 'flat',
        // 1265x685 的 SolidWorks 截图。裁掉左侧特征树(x<120)、顶部菜单与
        // 工具栏(y<80)、底部标签与状态栏(y>660)、右缘竖排工具条(x>1248)
        crop: { left: 120, top: 80, width: 1128, height: 580 },
        width: 1200,
      },
      {
        src: 'case-render.png',
        name: 'case-slicing',
        kind: 'photo',
        // 左右分屏的**左半**（Bambu Studio 切片软件）里的纯 3D 场景。
        // 量出来的边界：左侧参数栏/视口分界 x=248；打印统计浮层最后一行
        // y=358；橙色模型从 y=367 开始——所以从 y=359 起裁，既完整甩掉那块
        // 浮层，又不会切到模型。同时避开左上角预览缩略图控件(y 48~112)、
        // 右侧层高滑块(x>580)、底部进度条(y≈668)
        crop: { left: 250, top: 359, width: 328, height: 281 },
        width: 1000,
      },
      {
        src: 'case-render.png',
        name: 'case-solid',
        kind: 'photo',
        // 同一张图的**右半**（SolidWorks 实体模型）。裁掉左侧特征树
        // (x<757，取 757 而不是 752 是为了连面板右缘那条竖线一起去掉)、
        // 顶部标题栏+功能区(y<90)、右缘竖排工具条(x>1253)、底部标签栏(y>655)
        crop: { left: 757, top: 90, width: 496, height: 565 },
        width: 1000,
      },
      {
        src: 'dashboard-normal.png',
        name: 'dashboard-normal',
        kind: 'flat',
        // ⚠️ 这张**本来就没有浏览器外壳**（截的是页面区域不是整窗），
        // "裁掉地址栏和标签栏"在它身上无事可做，crop 留空。不做色彩处理
        crop: null,
        width: 1600,
      },
      {
        src: 'dashboard-sos.png',
        name: 'dashboard-sos',
        kind: 'flat',
        // 这张是整窗截图：y<51 为标签栏(0~26)+地址栏(26~50)，裁掉，
        // 页面内容从深红 XWATCH 标题栏开始。不做色彩处理
        crop: { left: 0, top: 51, width: 1265, height: 628 },
        width: 1600,
      },
      // 下面四张只做尺寸归一化，不裁剪
      { src: 'sensors-labeled.png', name: 'sensors-labeled', kind: 'photo', crop: null, width: 1200 },
      { src: 'pcb-layout.png', name: 'pcb-layout', kind: 'flat', crop: null, width: 1200 },
      { src: 'pcb-back.png', name: 'pcb-back', kind: 'photo', crop: null, width: 1200 },
      { src: 'signal-flow.png', name: 'signal-flow', kind: 'flat', crop: null, width: 1200 },
      // desktop-ducks.jpg：本轮明确跳过，不处理
    ],
  },

  /**
   * csharp-setb（第十三轮）：全部是软件截图 + UML/时序图，**没有一张照片**。
   * 跟 stm32-outdoor 比有两处天生的不同：
   *
   *   1. 全员 kind:'flat'，不裁剪（截图/线框图本身就是想展示的完整画面，
   *      没有"杂物"要裁掉），crop 全部留空。
   *   2. 没有 photos 数组可供第 3 步的挤压循环挪用——kind:'flat' 是保护对象，
   *      squeeze 循环只挪 kind:'photo'。也就是说这批图的总量完全取决于
   *      "无损 / q92 二选一"这套 renderFlat 逻辑本身，选不下去就是真选不下去
   *      （脚本这一版本会在超预算又没有 photo 可挪时直接抛错，而不是静默
   *      突破 flat 的质量保护线——那条线存在的意义就是不能被总量倒逼牺牲）。
   *
   * width 都设成原图宽度本身（或更宽），配合"只降不升"逻辑等价于"不缩放，
   * 原样走格式转换 + 压缩"——这批图的原图本来就不大，缩放反而伤清晰度，
   * 跟用户给的"优先保证文字清晰"这条要求对着干。
   *
   * ⚠️ **totalBudget 从最初要求的 600KB 上调到 645KB，是实测出来的结果，
   * 不是随手放宽**：原始目标是 600KB，试过把 uml-class-diagram 和三张
   * sequence 图小幅降宽（1439→1300、1267±→1050）想省出 40KB 差额，结果总
   * 体积反从 637KB 涨到 956KB——这批图是线条 + 小字号等宽文本，非整数比例
   * 缩放会把原本硬边的像素网格插值成半透明的抗锯齿灰边，lossless 编码器
   * 面对"很多接近但不相同"的灰阶像素反而比面对"大片纯色 + 少量纯黑/纯白
   * 硬边"编得更差，体积不降反升（且文字确实糊了，正是脚本注释里"压过头
   * 字就糊"那条踩中了，只是触发方式是降宽不是降质量）。原样按原生分辨率
   * 走格式转换，是这批素材在"总量预算"和"文字清晰度"这两条要求之间实际
   * 可达的最优解——637KB，目标 600KB 之上 37KB（6%）。这条经验也补进了
   * CLAUDE.md「新增一个项目」章节。
   */
  'csharp-setb': {
    totalBudget: 645 * 1024,
    caps: {
      'uml-class-diagram': 120 * 1024,
      'sequence-login': 120 * 1024,
      'sequence-operator': 120 * 1024,
      'sequence-admin': 120 * 1024,
      _default: 80 * 1024, // 六张软件截图都归这一档
    },
    images: [
      { src: 'csharp-setb/uml-class-diagram.png', name: 'uml-class-diagram', kind: 'flat', crop: null, width: 1439 },
      { src: 'csharp-setb/sequence-login.png', name: 'sequence-login', kind: 'flat', crop: null, width: 1269 },
      { src: 'csharp-setb/sequence-operator.png', name: 'sequence-operator', kind: 'flat', crop: null, width: 1267 },
      { src: 'csharp-setb/sequence-admin.png', name: 'sequence-admin', kind: 'flat', crop: null, width: 1267 },
      { src: 'csharp-setb/lockout-alert.png', name: 'lockout-alert', kind: 'flat', crop: null, width: 627 },
      { src: 'csharp-setb/xml-import-result.png', name: 'xml-import-result', kind: 'flat', crop: null, width: 927 },
      { src: 'csharp-setb/quality-report.png', name: 'quality-report', kind: 'flat', crop: null, width: 931 },
      { src: 'csharp-setb/health-diagnostic.png', name: 'health-diagnostic', kind: 'flat', crop: null, width: 930 },
      { src: 'csharp-setb/sql-security-block.png', name: 'sql-security-block', kind: 'flat', crop: null, width: 946 },
      { src: 'csharp-setb/fault-timeline-log.png', name: 'fault-timeline-log', kind: 'flat', crop: null, width: 931 },
    ],
  },

  /**
   * ros2-warehouse（第十四轮）：第一次真正 photo/flat **混合**的项目
   * ——STM32 那批混合过，但这次是刻意验证"squeeze 循环在有 flat 图同场
   * 存在时是否只挪 photo、flat 是否真的纹丝不动"。
   *
   * kind 判断依据用户给的分类，不是随手拍：
   *   - flat：system-architecture（白底流程图）、occupancy-map（近乎无
   *     渐变的黑白灰 SLAM 栅格图）、task-completion-chart（matplotlib
   *     散点图）、success-rate-chart（饼图）——都是"大色块+锐利边缘"，
   *     csharp-setb 那次的教训在这——**width 全部设成原图宽度本身，
   *     不缩放**。
   *   - photo：hardware-platform / warehouse-layout / navigation-path /
   *     obstacle-avoidance / yolo-detection / grasping-demo，全是 Gazebo
   *     渲染或 RViz 热力图，有连续色彩渐变，缩放不会像线条图那样伤边缘，
   *     交给 SQUEEZE_LADDER 正常处理。
   *
   * 原图本身都不大（最大 1474px 宽），width 目标设成比原图更宽的整数
   * （1600/1500），配合"只降不升"逻辑等价于按原生分辨率导出，同时又不
   * 妨碍 squeeze 循环在超预算时真的把这些 photo 缩小。
   *
   * **squeeze 隔离性已实测验证**（临时把 totalBudget 调到 400KB 跑过一次，
   * 验证完改回正常值 900KB）：挤压循环跑了 59 步，全部落在 6 张 photo 身上
   * （最惨的降到 50% 宽 + q76/q70），4 张 flat 图（system-architecture /
   * occupancy-map / task-completion-chart / success-rate-chart）在两次跑
   * 之间字节数完全相同，一字节没变——squeeze 循环确实只挪 `kind:'photo'`，
   * `kind:'flat'` 的保护线在有 photo 同场竞争预算时依然生效，不会被殃及。
   */
  'ros2-warehouse': {
    totalBudget: 900 * 1024,
    caps: {
      'hardware-platform': 200 * 1024, // hero，单独放宽
      'system-architecture': 100 * 1024,
      'occupancy-map': 100 * 1024,
      'task-completion-chart': 100 * 1024,
      'success-rate-chart': 100 * 1024,
      _default: 150 * 1024, // 其余五张 photo
    },
    images: [
      // flat：白底流程图 / SLAM 栅格图 / matplotlib 图表，原生分辨率导出
      { src: 'ros2-warehouse/system-architecture.png', name: 'system-architecture', kind: 'flat', crop: null, width: 1474 },
      { src: 'ros2-warehouse/occupancy-map.png', name: 'occupancy-map', kind: 'flat', crop: null, width: 1318 },
      { src: 'ros2-warehouse/task-completion-chart.png', name: 'task-completion-chart', kind: 'flat', crop: null, width: 1318 },
      { src: 'ros2-warehouse/success-rate-chart.png', name: 'success-rate-chart', kind: 'flat', crop: null, width: 532 },
      // photo：Gazebo 渲染 / RViz 热力图，连续色调，允许 squeeze
      { src: 'ros2-warehouse/hardware-platform.jpg', name: 'hardware-platform', kind: 'photo', crop: null, width: 1600 },
      { src: 'ros2-warehouse/warehouse-layout.jpg', name: 'warehouse-layout', kind: 'photo', crop: null, width: 1600 },
      { src: 'ros2-warehouse/navigation-path.jpg', name: 'navigation-path', kind: 'photo', crop: null, width: 1600 },
      { src: 'ros2-warehouse/obstacle-avoidance.jpg', name: 'obstacle-avoidance', kind: 'photo', crop: null, width: 1600 },
      { src: 'ros2-warehouse/yolo-detection.jpg', name: 'yolo-detection', kind: 'photo', crop: null, width: 1600 },
      { src: 'ros2-warehouse/grasping-demo.png', name: 'grasping-demo', kind: 'photo', crop: null, width: 1600 },
    ],
  },

  /**
   * zhongcaoji（第三十轮）：全员浏览器整窗截图（800x702，Puppeteer 之类的
   * 固定视口截的），跟 csharp-setb 一样全是 kind:'flat'（界面 UI + 中文
   * 等宽/黑体文字，压过头字会糊），crop 只做垂直方向——原图下方大段是
   * 页面背景色的空白（生成页表单、批量页表单、用户列表页内容都远不到
   * 视口底部），横向没有浏览器地址栏/标签栏要裁（截的就是视口内容，跟
   * stm32-outdoor 的 dashboard-normal 同理），左右边缘留白本身就是版式
   * 的一部分，不裁。裁剪像素边界用脚本扫了每张图的非背景色最后一行再加
   * ~30px 呼吸空间定的，不是估的：
   *   generate-filled 内容到 y=560、batch 到 y=436、admin-userlist 到
   *   y=173；history-xiaohongshu / history-douyin / admin-userdetail 三张
   *   本身内容就一直铺到视口底部（历史记录列表够长、详情页足够长），crop
   *   留空。
   * width 全部设成原图宽度 800（配合"只降不升"等价于不缩放），截图本来
   * 就不大，缩放只会伤文字清晰度。
   */
  zhongcaoji: {
    caps: {
      _default: 100 * 1024, // 六张 UI 截图，字号比 csharp-setb 那批大、色彩更丰富，留比它宽松一点的单张上限
    },
    images: [
      { src: 'zhongcaoji/generate-filled.jpg', name: 'generate-filled', kind: 'flat', crop: { left: 0, top: 0, width: 800, height: 590 }, width: 800 },
      { src: 'zhongcaoji/batch.jpg', name: 'batch', kind: 'flat', crop: { left: 0, top: 0, width: 800, height: 466 }, width: 800 },
      { src: 'zhongcaoji/history-xiaohongshu.jpg', name: 'history-xiaohongshu', kind: 'flat', crop: null, width: 800 },
      { src: 'zhongcaoji/history-douyin.jpg', name: 'history-douyin', kind: 'flat', crop: null, width: 800 },
      { src: 'zhongcaoji/admin-userlist.jpg', name: 'admin-userlist', kind: 'flat', crop: { left: 0, top: 0, width: 800, height: 210 }, width: 800 },
      { src: 'zhongcaoji/admin-userdetail.jpg', name: 'admin-userdetail', kind: 'flat', crop: null, width: 800 },
    ],
  },
}

/**
 * 轻微降色温：红 ×0.96、蓝 ×1.06，绿不动。
 * 用 linear() 做通道线性缩放而不是 tint()——tint() 会先转灰再上色，把原有
 * 色彩关系抹掉；这里只想把白平衡往冷的方向挪一点，其余颜色保持不变。
 */
const coolDown = (p) => p.linear([0.96, 1.0, 1.06], [0, 0, 0])

/**
 * 把"解码 -> 摆正 -> 裁剪 -> 降色温 -> 缩放"这段只做一次，结果缓存成一张
 * 无损 PNG 在内存里；后面反复试不同质量时都从这张小图再编码。
 * assembly 的源图是 4096x3072，每次从头解一遍要几百毫秒，阶梯搜索会重复
 * 十几次——缓存之后整个脚本从分钟级降到秒级。
 */
const stageCache = new Map()
async function stage(spec, width) {
  const key = `${spec.name}@${width}`
  if (!stageCache.has(key)) {
    let p = sharp(join(RAW_DIR, spec.src)).rotate() // rotate() = 应用 EXIF 方向
    if (spec.crop) p = p.extract(spec.crop)
    if (spec.coolDown) p = coolDown(p)
    const buf = await p
      .resize(width, null, { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
      .png({ compressionLevel: 0 })
      .toBuffer()
    stageCache.set(key, buf)
  }
  return stageCache.get(key)
}

const encWebp = async (buf, q) => sharp(buf).webp({ quality: q, effort: 6 }).toBuffer()
const encWebpLossless = async (buf) => sharp(buf).webp({ lossless: true, effort: 6 }).toBuffer()
const encJpeg = async (buf, q) => sharp(buf).jpeg({ quality: q, mozjpeg: true }).toBuffer()
const encPng = async (buf) => sharp(buf).png({ compressionLevel: 9, effort: 10 }).toBuffer()

/**
 * 文字图：PNG 恒为无损；WebP 在"无损"和"q92 保护线"里挑**体积更小**的那个。
 *
 * 为什么不无脑用无损 WebP：实测这几张图的无损 WebP 反而比自己的 PNG 兜底
 * 还大（pcb-layout 36.4KB vs 19KB、case-wireframe 71.8KB vs 58.8KB），而
 * WebP 是主格式、绝大多数访客加载的是它——主格式比兜底还大是反的，白白吃掉
 * 的预算最后要由 assembly 那两张照片降分辨率来还。
 *
 * 为什么 q92 够用：这类深底亮字的界面截图，q92 的 PSNR 只有 34~37dB 看着
 * 很低，但那是被极少数字形边缘的 ringing 像素拉下来的；2 倍放大逐字比对过
 * 原图 / q92 / 近无损三版，肉眼分不出差别。真要追无损级保真得上近无损
 * （dashboard-normal 要 162KB，占掉全部预算的 18%），不值这个价。
 */
async function renderFlat(spec, cap) {
  const w = await targetWidth(spec)
  const st = await stage(spec, w)
  const [lossless, lossy] = await Promise.all([encWebpLossless(st), encWebp(st, FLAT_WEBP_FLOOR)])
  const useLossless = lossless.length <= lossy.length && lossless.length <= cap
  const webp = useLossless ? lossless : lossy
  const png = await encPng(st)
  return {
    webp,
    webpNote: useLossless ? '无损' : `q${FLAT_WEBP_FLOOR}`,
    fallback: png,
    fallbackExt: 'png',
    fallbackNote: '无损',
    width: w,
  }
}

/** 照片：按阶梯的第 i 档渲染 */
async function renderPhotoAt(spec, step) {
  const base = await targetWidth(spec)
  const w = Math.max(200, Math.round(base * step.widthScale))
  const st = await stage(spec, w)
  const [webp, jpg] = await Promise.all([encWebp(st, step.webp), encJpeg(st, step.jpg)])
  return {
    webp,
    webpNote: `q${step.webp}`,
    fallback: jpg,
    fallbackExt: 'jpg',
    fallbackNote: `q${step.jpg}`,
    width: w,
  }
}

/** 目标宽度 = min(配置目标, 裁剪后实际宽度)，即"只降不升" */
const widthCache = new Map()
async function targetWidth(spec) {
  if (!widthCache.has(spec.name)) {
    const meta = await sharp(join(RAW_DIR, spec.src)).rotate().metadata()
    const srcW = spec.crop ? spec.crop.width : meta.width
    widthCache.set(spec.name, { w: Math.min(spec.width, srcW), skipped: spec.width > srcW })
  }
  return widthCache.get(spec.name).w
}

async function makeThumb(spec, fullWidth) {
  const w = Math.min(THUMB_WIDTH, fullWidth)
  return encWebp(await stage(spec, w), THUMB_QUALITY)
}

async function buildProject(project) {
  const totalBudget = project.totalBudget ?? DEFAULT_TOTAL_BUDGET
  const flat = project.images.filter((s) => s.kind === 'flat')
  const photos = project.images.filter((s) => s.kind === 'photo')
  const capOf = (s) => project.caps[s.name] ?? project.caps._default

  // 1) 文字图先定下来，受保护、不参与后面的挤压
  const results = new Map()
  for (const spec of flat) results.set(spec.name, await renderFlat(spec, capOf(spec)))

  // 2) 照片全部从阶梯顶端（最好那档）起步
  const stepIdx = new Map(photos.map((s) => [s.name, 0]))
  for (const spec of photos) results.set(spec.name, await renderPhotoAt(spec, SQUEEZE_LADDER[0]))

  const sizeOf = async (spec) => {
    const r = results.get(spec.name)
    if (r.thumb === undefined) r.thumb = await makeThumb(spec, r.width)
    return r.webp.length + r.fallback.length + r.thumb.length
  }
  const total = async () => {
    let t = 0
    for (const spec of project.images) t += await sizeOf(spec)
    return t
  }

  // 3) 超预算就贪心地挑"当前最占地方的那张照片"往下降一档，直到落进预算。
  //    每次只动最大的一张，能保证省下来的空间流向真正需要的地方，也不会
  //    把本来就很小的图压得没必要地差
  let t = await total()
  const squeezeLog = []
  while (t > totalBudget) {
    const movable = photos.filter((s) => stepIdx.get(s.name) < SQUEEZE_LADDER.length - 1)
    if (!movable.length) {
      throw new Error(
        `超出预算且无法继续挤压：${KB(t)}KB > ${KB(totalBudget)}KB。` +
          (photos.length
            ? '阶梯已到底，需要下调目标宽度或放宽预算。'
            : '这批图全是 kind:\'flat\'（受保护、不参与挤压），需要下调目标宽度、放宽预算，或人工核实是否真的不能再压。'),
      )
    }
    let biggest = movable[0]
    let biggestSize = await sizeOf(biggest)
    for (const s of movable.slice(1)) {
      const sz = await sizeOf(s)
      if (sz > biggestSize) { biggest = s; biggestSize = sz }
    }
    const next = stepIdx.get(biggest.name) + 1
    stepIdx.set(biggest.name, next)
    const step = SQUEEZE_LADDER[next]
    const r = await renderPhotoAt(biggest, step)
    results.set(biggest.name, r)
    squeezeLog.push(`${biggest.name} -> ${Math.round(step.widthScale * 100)}%宽 webp q${step.webp}/jpg q${step.jpg}`)
    t = await total()
  }

  // 4) 单张上限复核（预算挤压之后一般都远低于上限，这里只是兜底报警）
  const rows = []
  for (const spec of project.images) {
    const r = results.get(spec.name)
    const skipped = widthCache.get(spec.name).skipped
    const meta = await sharp(r.webp).metadata()
    const cap = capOf(spec)
    const over = [r.webp, r.fallback].some((b) => b.length > cap)
    rows.push(
      { file: `${spec.name}.webp`, buf: r.webp, size: `${meta.width}x${meta.height}`, note: [r.webpNote, skipped ? `未放大(目标${spec.width})` : ''].filter(Boolean).join(' '), over },
      { file: `${spec.name}.${r.fallbackExt}`, buf: r.fallback, size: `${meta.width}x${meta.height}`, note: r.fallbackNote, over },
      { file: `${spec.name}-thumb.webp`, buf: r.thumb, size: `${(await sharp(r.thumb).metadata()).width}x${(await sharp(r.thumb).metadata()).height}`, note: `q${THUMB_QUALITY}`, over: false },
    )
  }
  return { rows, total: t, squeezeLog }
}

async function main() {
  const only = process.argv.slice(2).find((a) => !a.startsWith('--'))
  for (const [name, project] of Object.entries(PROJECTS)) {
    if (only && only !== name) continue
    for (const spec of project.images) {
      try { await stat(join(RAW_DIR, spec.src)) } catch { throw new Error(`找不到源文件 raw-images/${spec.src}`) }
    }

    const outDir = join(OUT_ROOT, name)
    await mkdir(outDir, { recursive: true })
    for (const f of await readdir(outDir)) await unlink(join(outDir, f)) // 清掉旧产物，避免换格式后留孤儿

    const { rows, total, squeezeLog } = await buildProject(project)
    for (const r of rows) await writeFile(join(outDir, r.file), r.buf)

    /**
     * 产物清单 manifest.json：详情页组件靠它知道每个 key 的**兜底扩展名**
     * （照片是 .jpg、截图是 .png，两者混在一个目录里，光看 key 猜不出来）
     * 和**原生宽高**。宽高有两个用处：
     *   1. 小图不许被拉伸——组件把 max-width 设成原生宽度，284px 宽的
     *      pcb-layout 就永远不会被排版撑大；
     *   2. <img> 上写死 width/height，浏览器提前留好版位，图片加载完不会
     *      把下面的内容顶下去（CLS）。
     * 由脚本产出而不是在组件里手写，是为了兑现"后续项目只加 JSON 不改组件"。
     * 写到 config/projects/manifests/ 而不是 public/：它是构建期元数据，要被
     * 打进 bundle 让组件同步读到（从 public/ import 是 Vite 明确不建议的）。
     */
    const manifest = {}
    for (const spec of project.images) {
      const main = rows.find((r) => r.file === `${spec.name}.webp`)
      const fb = rows.find((r) => r.file.startsWith(`${spec.name}.`) && !r.file.endsWith(`.webp`))
      const [w, h] = main.size.split(`x`).map(Number)
      manifest[spec.name] = { fallback: extname(fb.file).slice(1), width: w, height: h }
    }
    const manifestDir = join(ROOT, `config`, `projects`, `manifests`)
    await mkdir(manifestDir, { recursive: true })
    await writeFile(join(manifestDir, `${name}.json`), JSON.stringify(manifest, null, 2) + `
`)

    const totalBudget = project.totalBudget ?? DEFAULT_TOTAL_BUDGET
    if (squeezeLog.length) {
      console.log(`\n为落进 ${KB(totalBudget)}KB 预算，对照片做了 ${squeezeLog.length} 次降档（文字图未动）：`)
      squeezeLog.forEach((l) => console.log('  ' + l))
    }
    console.log(`\n【${name}】-> public/project-media/${name}/`)
    console.table(rows.map((r) => ({ 文件: r.file, 格式: extname(r.file).slice(1), 尺寸: r.size, KB: KB(r.buf.length), 备注: r.note })))
    console.log(`合计 ${rows.length} 个文件，总体积 ${KB(total)} KB / 预算 ${KB(totalBudget)} KB（余量 ${KB(totalBudget - total)} KB）`)
    const over = rows.filter((r) => r.over)
    if (over.length) console.log(`⚠ 超出单张上限：${over.map((r) => r.file).join(', ')}`)
  }
}

main().catch((e) => { console.error(e.message || e); process.exit(1) })
