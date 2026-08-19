/**
 * 模板系统。
 *
 * 每种内容类型（ContentKind）对应一份"官方模板"：预设该类型的画布模块
 * 首次创建时应该包含哪些 CanvasElement（文字框/图片框），摆放在什么
 * 位置、多大。模板只负责"排版骨架"，具体文字/图片内容来自 config/*.json
 * 里的种子数据（ProfileSeed / ContentItemSeed）。
 *
 * 设计画布尺寸：CANVAS_DESIGN_WIDTH x CANVAS_DESIGN_HEIGHT（见下）——这不是
 * 随手挑的数字，是跟 CanvasModule 实际渲染出来的画布尺寸对齐过的（UX_REVIEW.md
 * F8）：config/layout.json 里每个模块的网格高度（h）、moduleRegistry.ts 的
 * 尺寸约束、这里的设计画布，三者必须保持一致，否则默认元素会被裁到可视区域
 * 外面看不见。当前用 `h: 9`（对应 react-grid-layout 的 rowHeight=40、
 * margin=10）实测能提供约 300px 高的可视画布（选中图片元素时会因为多出
 * "锁定比例"那一行再少约 24px，约 277px），比这里 260px 的设计高度留了
 * 一点余量；宽度上 `w: 6` 实测约 445px 可视宽度，也比这里 440px 的设计宽度
 * 留了余量。如果以后要调整某个模板让内容明显超出这个设计画布，要么同步放宽
 * config/layout.json 里对应模块的 h/w，要么把内容压缩回设计画布内，不要
 * 只改一边。
 */

import {
  PLACEHOLDER_IMAGE_CONTENT,
  type CanvasElement,
  type ContentItemSeed,
  type ContentKind,
  type ContentSeed,
  type ProfileSeed,
} from './types'
import { createElementId } from './utils/uuid'
import { measureTextWidth } from './textMeasure'

/**
 * 模板设计基准的画布宽高，所有模板的坐标都应该落在 [0, CANVAS_DESIGN_WIDTH] x
 * [0, CANVAS_DESIGN_HEIGHT] 范围内（留一点边距，不要贴边）。
 *
 * 导出给 CanvasModule.tsx 直接复用（第四轮响应式改造起，Konva Stage 固定用
 * 这个尺寸渲染，不再跟随容器动态拉伸；容器实际尺寸通过 CSS transform:scale()
 * 整体缩放显示，缩放比例=容器实际宽度/CANVAS_DESIGN_WIDTH，元素坐标本身
 * 永远不变）——两处永远用同一份常量，不允许分别硬编码各自的数字再手动保持
 * 同步，这正是 UX_REVIEW.md F9/F10 想解决的"模板设计画布和实际画布对不上"
 * 问题的根治方案：不是让两个数字凑巧相等，而是从架构上让它们不可能不相等。
 *
 * 这个尺寸只给 profile / project / education / experience 四种"标准模块"
 * 用。小组件（widget）第十六轮起改用自己更小的设计画布，见下面
 * WIDGET_DESIGN_WIDTH/HEIGHT 和 getDesignSize()——理由：小组件默认只占
 * 3 列网格宽度（标准模块占 6 列），如果还共用 440 宽的坐标系，就变成"跟大
 * 卡片用同一份坐标，只是显示的时候整体缩小"，缩小到 3 列宽时文字会小到看
 * 不清。给小组件一份跟它实际网格footprint 匹配的设计画布，内容才是"本来就
 * 设计成这么大"，不是被硬缩小的。
 */
export const CANVAS_DESIGN_WIDTH = 440
export const CANVAS_DESIGN_HEIGHT = 260

/**
 * 小组件的设计画布——两档:
 *   - 标准档（默认 3 列网格宽度）：note/links/skills/stats/timeline/quote/
 *     contact/image/progress/status/location 都用这个。
 *   - 宽档（默认 4 列网格宽度）：collection 一次要并排放 3 个分格，需要
 *     比标准档更宽的横向空间。
 * travel-map 不用这两档——它的可视内容是 TravelRouteWidget 画的 SVG，不是
 * elements[]，自己有一套独立尺寸（见 getDesignSize()）。
 */
export const WIDGET_DESIGN_WIDTH = 200
export const WIDGET_DESIGN_HEIGHT = 170
export const WIDGET_WIDE_DESIGN_WIDTH = 280
export const WIDGET_WIDE_DESIGN_HEIGHT = 170
export const WIDGET_TRAVEL_DESIGN_WIDTH = 400
export const WIDGET_TRAVEL_DESIGN_HEIGHT = 140

/**
 * "个人信息"紧凑纵向卡片（第十七轮）的设计画布——窄、高，跟标准模块的
 * 440x260（横向）反过来。只有 `templateId === 'compact'` 的 profile 模块
 * 用这个；没写 templateId（老配置）的 profile 仍然回退到原来的横向
 * 440x260，向后兼容，不强迫已经手改过 layout.json 的 fork 跟着变。
 */
export const PROFILE_COMPACT_DESIGN_WIDTH = 300
export const PROFILE_COMPACT_DESIGN_HEIGHT = 320

/**
 * 按内容类型 + 模板 id 决定这个模块该用哪一份设计画布尺寸。CanvasModule.tsx
 * 直接调用这个函数得到 stageSize，不再假设全站只有一个 440x260。
 */
export function getDesignSize(kind: ContentKind, templateId?: string): { width: number; height: number } {
  if (kind === 'profile' && templateId === 'compact') {
    return { width: PROFILE_COMPACT_DESIGN_WIDTH, height: PROFILE_COMPACT_DESIGN_HEIGHT }
  }
  if (kind !== 'widget') return { width: CANVAS_DESIGN_WIDTH, height: CANVAS_DESIGN_HEIGHT }
  if (templateId === 'collection') return { width: WIDGET_WIDE_DESIGN_WIDTH, height: WIDGET_WIDE_DESIGN_HEIGHT }
  if (templateId === 'travel-map') return { width: WIDGET_TRAVEL_DESIGN_WIDTH, height: WIDGET_TRAVEL_DESIGN_HEIGHT }
  return { width: WIDGET_DESIGN_WIDTH, height: WIDGET_DESIGN_HEIGHT }
}

/** 统一的左/上边距，以及从设计画布尺寸推出来的"安全区"，模板里的坐标基本都从这几个值算，
 *  不再各自硬编码一遍——以后要整体调紧/放松间距，改这几个数就行。 */
const MARGIN = 20
/** 占满一行的文字框宽度：画布宽度减去左右两侧各一个 MARGIN */
const CONTENT_WIDTH = CANVAS_DESIGN_WIDTH - MARGIN * 2
/** 内容允许到达的最大下边缘：画布高度减去底部 MARGIN，模板里最后一个元素的 y+height 不应超过它 */
const MAX_BOTTOM = CANVAS_DESIGN_HEIGHT - MARGIN

/** 小组件自己的边距/内容宽度——比标准模块窄得多，所以单独一套，不跟上面
 *  的 MARGIN/CONTENT_WIDTH 混用 */
const WIDGET_MARGIN = 14
const WIDGET_CONTENT_WIDTH = WIDGET_DESIGN_WIDTH - WIDGET_MARGIN * 2
const WIDGET_WIDE_CONTENT_WIDTH = WIDGET_WIDE_DESIGN_WIDTH - WIDGET_MARGIN * 2

/**
 * ⚠️ 这里**不能**直接用 `crypto.randomUUID()`——它是仅安全上下文可用的 API，
 * 手机通过局域网 HTTP 地址（`http://192.168.x.x:4173`）访问时根本不存在，
 * 会抛 `crypto.randomUUID is not a function`。而这个函数在首屏就会被调用
 * （任何 canvasElements 为 null 的模块都要靠模板生成初始元素），一抛就是
 * 整页进错误边界。真机实测踩到过，详见 src/utils/uuid.ts 顶部注释。
 */
function makeId(type: CanvasElement['type']): string {
  return createElementId(type)
}

function textEl(
  partial: Omit<CanvasElement, 'id' | 'type' | 'zIndex' | 'rotation'>,
  zIndex: number,
): CanvasElement {
  return { id: makeId('text'), type: 'text', rotation: 0, zIndex, ...partial }
}

function imageEl(
  partial: Omit<CanvasElement, 'id' | 'type' | 'zIndex' | 'rotation' | 'content' | 'lockAspectRatio'> & {
    content?: string
    lockAspectRatio?: boolean
  },
  zIndex: number,
): CanvasElement {
  return {
    id: makeId('image'),
    type: 'image',
    rotation: 0,
    zIndex,
    ...partial,
    // 放在 spread 之后：即便 seed 里对应字段是空字符串（partial.content === ''），
    // 也要回退到占位图内容，而不是被空字符串覆盖成"看起来有内容但其实是空图"
    content: partial.content || PLACEHOLDER_IMAGE_CONTENT,
    lockAspectRatio: partial.lockAspectRatio ?? true,
  }
}

/** profile 模板：姓名 + 英文名 + 头像图片框 + 定位一句话 + 联系方式文字框 */
function buildProfileTemplate(seed: ProfileSeed): CanvasElement[] {
  // 96（原来 120）：UX_REVIEW.md F10——图片是画布里体积最大的单个元素，默认
  // 状态下不缩小的话会占掉可视高度太大比例，压缩一点给文字元素留更多空间
  const avatarSize = 96
  const avatarX = CANVAS_DESIGN_WIDTH - avatarSize - MARGIN // 头像贴右边距
  return [
    textEl({ x: MARGIN, y: 16, width: 260, height: 36, content: seed.name, fontSize: 24 }, 1),
    textEl(
      { x: MARGIN, y: 54, width: 260, height: 20, content: seed.englishName, fontSize: 12 },
      2,
    ),
    imageEl({ x: avatarX, y: 16, width: avatarSize, height: avatarSize, content: seed.avatar }, 3),
    // 宽度卡在头像左边界之前，避免跟头像重叠（10px 间隙）
    textEl(
      {
        x: MARGIN,
        y: 82,
        width: avatarX - MARGIN - 10,
        height: 36,
        content: seed.positioning,
        fontSize: 14,
      },
      4,
    ),
    textEl(
      {
        x: MARGIN,
        y: 126,
        width: CONTENT_WIDTH,
        height: MAX_BOTTOM - 126,
        content: [
          `位置：${seed.location}`,
          `邮箱：${seed.contact.email}`,
          `GitHub：${seed.contact.github}`,
          `LinkedIn：${seed.contact.linkedin}`,
        ].join('\n'),
        fontSize: 12,
      },
      5,
    ),
  ]
}

/**
 * profile 紧凑纵向卡片模板（第十七轮，默认布局改用这个）：圆形头像居中，
 * 姓名/英文名/一句话定位居下，位置和联系方式收成一小段文字。跟原来
 * `buildProfileTemplate` 的横向布局（头像贴右、文字占左边大半）是两套
 * 完全不同的坐标，所以没有复用同一份坐标算式，各自独立。
 *
 * 头像默认还是占位色块（`imageShape: 'circle'` 只影响占位块本身画成圆形，
 * 见 `EditableImage.tsx`）——不在这里生成任何人脸图像，用户后续自己双击
 * 换成真实照片；换成用"圆形裁切"上传的照片会天然保持圆形（裁切结果本身
 * 带透明通道），不需要额外代码。
 */
function buildProfileCompactTemplate(seed: ProfileSeed): CanvasElement[] {
  const width = PROFILE_COMPACT_DESIGN_WIDTH
  const margin = 20
  const contentWidth = width - margin * 2
  const avatarSize = 88
  const avatarX = (width - avatarSize) / 2
  const nameY = 20 + avatarSize + 14
  return [
    imageEl({ x: avatarX, y: 20, width: avatarSize, height: avatarSize, content: seed.avatar, imageShape: 'circle' }, 1),
    textEl({ x: margin, y: nameY, width: contentWidth, height: 28, content: seed.name, fontSize: 20 }, 2),
    textEl({ x: margin, y: nameY + 30, width: contentWidth, height: 18, content: seed.englishName, fontSize: 12 }, 3),
    textEl({ x: margin, y: nameY + 52, width: contentWidth, height: 40, content: seed.positioning, fontSize: 13 }, 4),
    textEl(
      {
        x: margin,
        y: nameY + 96,
        width: contentWidth,
        height: PROFILE_COMPACT_DESIGN_HEIGHT - (nameY + 96) - margin,
        content: [
          `位置：${seed.location}`,
          `邮箱：${seed.contact.email}`,
          `GitHub：${seed.contact.github}`,
          `LinkedIn：${seed.contact.linkedin}`,
        ].join('\n'),
        fontSize: 11,
      },
      5,
    ),
  ]
}

/** project 模板：标题（顶部）、图片（右侧）、一句话简介、技术栈、亮点 */
function buildProjectTemplate(seed: ContentItemSeed): CanvasElement[] {
  // 90（原来 110）：同上，UX_REVIEW.md F10
  const imageSize = 90
  const imageX = CANVAS_DESIGN_WIDTH - imageSize - MARGIN
  return [
    textEl({ x: MARGIN, y: 14, width: 280, height: 32, content: seed.title, fontSize: 20 }, 1),
    imageEl({ x: imageX, y: 14, width: imageSize, height: imageSize, content: seed.image }, 2),
    textEl(
      { x: MARGIN, y: 52, width: 280, height: 36, content: seed.oneLiner, fontSize: 13 },
      3,
    ),
    textEl(
      {
        x: MARGIN,
        y: 132,
        width: CONTENT_WIDTH,
        height: 32,
        content: seed.techStack.join(' / '),
        fontSize: 12,
      },
      4,
    ),
    textEl(
      { x: MARGIN, y: 170, width: CONTENT_WIDTH, height: MAX_BOTTOM - 170, content: seed.highlight, fontSize: 12 },
      5,
    ),
  ]
}

/** 教育经历/工作经历共用的"logo 贴文字左侧"排版参数（第十七轮新增）。
 *  logo 是可裁切、可双击替换的图片元素，跟"个人信息"头像走同一套
 *  EditableImage 逻辑，这里只是给它一个更小的默认尺寸、贴在标题区左侧，
 *  不影响下面 highlight/description 这些本来就占满整行宽度的字段。 */
const LOGO_SIZE = 56
const LOGO_GAP = 14
const HEADER_TEXT_X = MARGIN + LOGO_SIZE + LOGO_GAP
const HEADER_TEXT_WIDTH = CONTENT_WIDTH - LOGO_SIZE - LOGO_GAP

/** education 模板：logo + 标题、周期、学位/方向说明、亮点、详细描述——
 *  除了新增 logo，其余字段跟原来完全一样，一个都没删（第十七轮）。 */
function buildEducationTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    imageEl({ x: MARGIN, y: 14, width: LOGO_SIZE, height: LOGO_SIZE, content: seed.image, imageShape: 'circle' }, 1),
    textEl({ x: HEADER_TEXT_X, y: 14, width: HEADER_TEXT_WIDTH, height: 30, content: seed.title, fontSize: 16 }, 2),
    textEl({ x: HEADER_TEXT_X, y: 46, width: 160, height: 18, content: seed.period, fontSize: 11 }, 3),
    textEl({ x: HEADER_TEXT_X, y: 66, width: HEADER_TEXT_WIDTH, height: 22, content: seed.role, fontSize: 12 }, 4),
    textEl({ x: MARGIN, y: 86, width: CONTENT_WIDTH, height: 32, content: seed.highlight, fontSize: 12 }, 5),
    textEl(
      { x: MARGIN, y: 122, width: CONTENT_WIDTH, height: MAX_BOTTOM - 122, content: seed.description, fontSize: 11 },
      6,
    ),
  ]
}

/** experience 模板：logo + 标题、周期、岗位说明、详细描述——同样只是新增
 *  logo，原有字段不删减（第十七轮）。 */
function buildExperienceTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    imageEl({ x: MARGIN, y: 14, width: LOGO_SIZE, height: LOGO_SIZE, content: seed.image, imageShape: 'circle' }, 1),
    textEl({ x: HEADER_TEXT_X, y: 14, width: HEADER_TEXT_WIDTH, height: 28, content: seed.title, fontSize: 16 }, 2),
    textEl({ x: HEADER_TEXT_X, y: 44, width: 160, height: 18, content: seed.period, fontSize: 11 }, 3),
    textEl({ x: HEADER_TEXT_X, y: 64, width: HEADER_TEXT_WIDTH, height: 22, content: seed.role, fontSize: 12 }, 4),
    textEl(
      { x: MARGIN, y: 82, width: CONTENT_WIDTH, height: MAX_BOTTOM - 82, content: seed.description, fontSize: 11 },
      5,
    ),
  ]
}

/** 按 \n 拆行，去掉空白行——大多数小组件的种子数据用换行分隔"每一条"（一个
 *  链接、一条动态、一个坐标……），拆完就是模板要摆的一个个独立元素。 */
function splitLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/** 按常见的中英文分隔符拆标签——兴趣爱好这类"一串关键词"的种子数据用
 *  顿号/逗号/中点混着写都可能出现，尽量都认。 */
function splitTags(text: string): string[] {
  return text
    .split(/[·,，、\n]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
}

/** 从形如"...80%..."的文本里提取一个 0~100 的百分比数字，找不到就用兜底值——
 *  "目标进度"小组件的真实进度条按这个数字画，不再是靠用户自己敲对齐的
 *  ASCII 方块字符。 */
function parsePercentage(text: string, fallback: number): number {
  const match = text.match(/(\d{1,3})\s*%/)
  if (!match) return fallback
  return Math.max(0, Math.min(100, Number(match[1])))
}

/**
 * 胶囊标签行的通用排版（第十六轮"小组件视觉重做"引入）——技能标签、兴趣
 * 标签、链接入口、联系方式、坐标位置、分组卡片墙这几种小组件的"一排彩色
 * 小胶囊"外观都是它铺的，不再各写各的固定坐标。
 *
 * 用 measureTextWidth 量出每一条文字的实际像素宽度决定胶囊宽度（而不是猜
 * 一个够用的固定宽度），超出 maxWidth 就自动换到下一行；奇偶交替
 * chip-soft / chip-neutral 两档底色制造节奏感，颜色语义见 canvasTheme.ts
 * 顶部注释——不引入新色相，只在同一个强调色的"浓/淡"之间交替。
 */
function layoutChipRow(
  items: string[],
  opts: {
    x: number
    y: number
    maxWidth: number
    fontSize?: number
    paddingX?: number
    gapX?: number
    gapY?: number
    rowHeight?: number
    zIndexBase?: number
  },
): CanvasElement[] {
  const { x, y, maxWidth, fontSize = 13, paddingX = 12, gapX = 8, gapY = 8, rowHeight = 26, zIndexBase = 10 } = opts
  let cursorX = x
  let cursorY = y
  const elements: CanvasElement[] = []
  items.forEach((text, index) => {
    const pillWidth = Math.min(maxWidth, measureTextWidth(text, fontSize) + paddingX * 2)
    if (cursorX !== x && cursorX + pillWidth > x + maxWidth) {
      cursorX = x
      cursorY += rowHeight + gapY
    }
    elements.push(
      textEl(
        {
          x: cursorX,
          y: cursorY,
          width: pillWidth,
          height: rowHeight,
          content: text,
          fontSize,
          backgroundColor: index % 2 === 0 ? 'chip-soft' : 'chip-neutral',
          cornerRadius: rowHeight / 2,
        },
        zIndexBase + index,
      ),
    )
    cursorX += pillWidth + gapX
  })
  return elements
}

/**
 * 竖排的"时间线节点"：一根细竖线串起几个圆点，每个圆点右侧接一行文字——
 * "迷你时间线"小组件用这个，取代原来一整段夹在一起、靠用户自己换行对齐
 * 的纯文字段落。圆点和竖线都是空内容的圆角色块（cornerRadius 等于自身
 * 宽/高的一半即渲染成正圆或胶囊两端全圆），复用跟胶囊标签同一套底色令牌，
 * 不是新画法。
 */
function buildTimelineNodes(
  items: string[],
  x: number,
  y: number,
  opts: { rowHeight?: number; fontSize?: number; width: number; zIndexBase?: number },
): CanvasElement[] {
  const { rowHeight = 30, fontSize = 11, width, zIndexBase = 10 } = opts
  const dot = 10
  const elements: CanvasElement[] = []
  if (items.length > 1) {
    elements.push(
      textEl(
        {
          x: x + dot / 2 - 1,
          y: y + dot / 2,
          width: 2,
          height: (items.length - 1) * rowHeight,
          content: '',
          backgroundColor: 'chip-neutral',
          cornerRadius: 1,
        },
        zIndexBase,
      ),
    )
  }
  items.forEach((text, index) => {
    const cy = y + index * rowHeight
    elements.push(
      textEl({ x, y: cy, width: dot, height: dot, content: '', backgroundColor: 'chip-strong', cornerRadius: dot / 2 }, zIndexBase + 1 + index * 2),
    )
    elements.push(
      textEl({ x: x + dot + 10, y: cy - 5, width: width - dot - 10, height: rowHeight - 2, content: text, fontSize }, zIndexBase + 2 + index * 2),
    )
  })
  return elements
}

/**
 * 小组件视觉重做（第十六轮）。每种小组件不再共用"标题 + 一段正文"这一套
 * 通用外壳，而是各自有一份专属的紧凑"formula"，让人不用读文字内容就能靠
 * 形状分辨出"这是哪一类"——具体设计思路见 SESSION_SUMMARY 对应小节：
 *
 *   - 便签/引用语：左侧一条实心色条（"便条"/"卡片"的身份标记），quote 额外
 *     配一个大号引号字形。
 *   - 技能标签/兴趣标签/坐标位置：彩色胶囊行（layoutChipRow）。
 *   - 链接入口/联系方式：同样是胶囊行，但内容来自逐行拆开的"图标 + 短标签"，
 *     视觉上是一列小方块阵列。
 *   - 数字统计：大号数字 + 一条装饰性强调色下划线。
 *   - 目标进度：真正按百分比数字画的圆角进度条（parsePercentage 从
 *     highlight 里取数字），不再是手敲的 ASCII 方块字符。
 *   - 当前状态：一个实心圆点"状态灯" + 加粗短标签。
 *   - 迷你时间线：buildTimelineNodes 画的竖排节点。
 *   - 图片卡片：圆形头像（imageShape: 'circle'）+ 姓名/一句话。
 *   - 分组卡片墙：一行三个更大的彩色分格胶囊。
 *   - 旅行航迹：不用 elements[]，见 TravelRouteWidget.tsx（第十六轮改成
 *     横向路线节点，不再是抽象地图）。
 *
 * 坐标全部落在小组件自己的设计画布内（WIDGET_DESIGN_WIDTH/HEIGHT，或
 * collection 用的 WIDGET_WIDE_*——见文件顶部 getDesignSize()），不是标准
 * 模块的 440x260。
 */
function buildWidgetTemplate(seed: ContentItemSeed, templateId: string): CanvasElement[] {
  switch (templateId) {
    case 'links': {
      const items = splitLines(seed.oneLiner)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 20, content: seed.title, fontSize: 14 }, 1),
        ...layoutChipRow(items.length ? items : ['添加一个链接'], {
          x: WIDGET_MARGIN,
          y: 40,
          maxWidth: WIDGET_CONTENT_WIDTH,
          fontSize: 12,
          rowHeight: 26,
          zIndexBase: 2,
        }),
        textEl({ x: WIDGET_MARGIN, y: 142, width: WIDGET_CONTENT_WIDTH, height: 22, content: seed.description, fontSize: 10 }, 20),
      ]
    }
    case 'contact': {
      const items = splitLines(seed.oneLiner)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 20, content: seed.title, fontSize: 14 }, 1),
        ...layoutChipRow(items.length ? items : ['添加联系方式'], {
          x: WIDGET_MARGIN,
          y: 40,
          maxWidth: WIDGET_CONTENT_WIDTH,
          fontSize: 11,
          rowHeight: 24,
          gapY: 6,
          zIndexBase: 2,
        }),
      ]
    }
    case 'skills': {
      const tags = seed.techStack.length ? seed.techStack : ['添加技能']
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 18, content: seed.title, fontSize: 13 }, 1),
        ...layoutChipRow(tags, { x: WIDGET_MARGIN, y: 38, maxWidth: WIDGET_CONTENT_WIDTH, fontSize: 12, rowHeight: 24, zIndexBase: 2 }),
        textEl({ x: WIDGET_MARGIN, y: 142, width: WIDGET_CONTENT_WIDTH, height: 22, content: seed.description, fontSize: 10 }, 20),
      ]
    }
    case 'interests': {
      const tags = splitTags(seed.oneLiner)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 18, content: seed.title, fontSize: 13 }, 1),
        ...layoutChipRow(tags.length ? tags : ['添加标签'], { x: WIDGET_MARGIN, y: 36, maxWidth: WIDGET_CONTENT_WIDTH, fontSize: 12, rowHeight: 24, zIndexBase: 2 }),
      ]
    }
    case 'location': {
      const items = splitLines(seed.oneLiner)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 18, content: seed.title, fontSize: 13 }, 1),
        ...layoutChipRow(items.length ? items : ['添加坐标'], {
          x: WIDGET_MARGIN,
          y: 40,
          maxWidth: WIDGET_CONTENT_WIDTH,
          fontSize: 13,
          rowHeight: 30,
          paddingX: 14,
          zIndexBase: 2,
        }),
        textEl({ x: WIDGET_MARGIN, y: 120, width: WIDGET_CONTENT_WIDTH, height: 36, content: seed.description, fontSize: 11 }, 20),
      ]
    }
    case 'collection': {
      const icons = ['▣', '◇', 'ϟ']
      const lines = splitLines(seed.oneLiner)
      const items = (lines.length ? lines : ['网站', '项目', '技能']).slice(0, 3).map((line, index) => `${icons[index] ?? '◆'} ${line}`)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_WIDE_CONTENT_WIDTH, height: 20, content: seed.title, fontSize: 14 }, 1),
        ...layoutChipRow(items, {
          x: WIDGET_MARGIN,
          y: 44,
          maxWidth: WIDGET_WIDE_CONTENT_WIDTH,
          fontSize: 13,
          rowHeight: 40,
          paddingX: 14,
          gapX: 10,
          zIndexBase: 2,
        }),
        textEl({ x: WIDGET_MARGIN, y: 108, width: WIDGET_WIDE_CONTENT_WIDTH, height: 20, content: seed.description, fontSize: 10 }, 20),
      ]
    }
    case 'stats': {
      const barWidth = 60
      return [
        textEl({ x: WIDGET_MARGIN, y: 10, width: WIDGET_CONTENT_WIDTH, height: 16, content: seed.title, fontSize: 11 }, 1),
        textEl({ x: WIDGET_MARGIN, y: 28, width: 110, height: 54, content: seed.oneLiner, fontSize: 38 }, 2),
        textEl({ x: WIDGET_MARGIN, y: 88, width: barWidth, height: 4, content: '', backgroundColor: 'chip-strong', cornerRadius: 2 }, 3),
        textEl({ x: WIDGET_MARGIN, y: 98, width: WIDGET_CONTENT_WIDTH, height: 30, content: seed.highlight, fontSize: 13 }, 4),
        textEl({ x: WIDGET_MARGIN, y: 134, width: WIDGET_CONTENT_WIDTH, height: 28, content: seed.description, fontSize: 10 }, 5),
      ]
    }
    case 'progress': {
      const pct = parsePercentage(seed.highlight, 50)
      const barHeight = 14
      const fillWidth = Math.max(barHeight, (pct / 100) * WIDGET_CONTENT_WIDTH)
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: WIDGET_CONTENT_WIDTH, height: 20, content: seed.title, fontSize: 14 }, 1),
        textEl({ x: WIDGET_MARGIN, y: 40, width: WIDGET_CONTENT_WIDTH, height: 22, content: seed.oneLiner, fontSize: 13 }, 2),
        textEl({ x: WIDGET_MARGIN, y: 74, width: WIDGET_CONTENT_WIDTH, height: barHeight, content: '', backgroundColor: 'chip-neutral', cornerRadius: barHeight / 2 }, 3),
        textEl({ x: WIDGET_MARGIN, y: 74, width: fillWidth, height: barHeight, content: '', backgroundColor: 'chip-strong', cornerRadius: barHeight / 2 }, 4),
        textEl({ x: WIDGET_MARGIN, y: 96, width: WIDGET_CONTENT_WIDTH, height: 22, content: `${pct}%`, fontSize: 15 }, 5),
        textEl({ x: WIDGET_MARGIN, y: 126, width: WIDGET_CONTENT_WIDTH, height: 34, content: seed.description, fontSize: 11 }, 6),
      ]
    }
    case 'status': {
      const dot = 10
      return [
        textEl({ x: WIDGET_MARGIN, y: 12, width: dot, height: dot, content: '', backgroundColor: 'chip-strong', cornerRadius: dot / 2 }, 1),
        textEl({ x: WIDGET_MARGIN + dot + 8, y: 6, width: WIDGET_CONTENT_WIDTH - dot - 8, height: 20, content: seed.title, fontSize: 12 }, 2),
        textEl({ x: WIDGET_MARGIN, y: 34, width: WIDGET_CONTENT_WIDTH, height: 46, content: seed.oneLiner, fontSize: 15 }, 3),
        textEl({ x: WIDGET_MARGIN, y: 88, width: WIDGET_CONTENT_WIDTH, height: 26, content: seed.highlight, fontSize: 13 }, 4),
        textEl({ x: WIDGET_MARGIN, y: 120, width: WIDGET_CONTENT_WIDTH, height: 24, content: seed.description, fontSize: 10 }, 5),
      ]
    }
    case 'timeline': {
      const items = splitLines(seed.oneLiner)
      return [
        textEl({ x: WIDGET_MARGIN, y: 10, width: WIDGET_CONTENT_WIDTH, height: 16, content: seed.title, fontSize: 12 }, 1),
        ...buildTimelineNodes(items.length ? items : ['添加一条动态'], WIDGET_MARGIN, 40, {
          rowHeight: 30,
          fontSize: 11,
          width: WIDGET_CONTENT_WIDTH,
          zIndexBase: 2,
        }),
      ]
    }
    case 'quote': {
      const spineHeight = WIDGET_DESIGN_HEIGHT - 24
      return [
        textEl({ x: 6, y: 12, width: 5, height: spineHeight, content: '', backgroundColor: 'chip-strong', cornerRadius: 3 }, 1),
        textEl({ x: WIDGET_MARGIN + 8, y: 4, width: 44, height: 46, content: seed.title, fontSize: 40 }, 2),
        textEl({ x: WIDGET_MARGIN + 8, y: 54, width: WIDGET_CONTENT_WIDTH - 8, height: 76, content: seed.oneLiner, fontSize: 13 }, 3),
        textEl({ x: WIDGET_MARGIN + 8, y: 136, width: WIDGET_CONTENT_WIDTH - 8, height: 22, content: seed.highlight, fontSize: 11 }, 4),
      ]
    }
    case 'image': {
      const avatarSize = 76
      const textX = WIDGET_MARGIN + avatarSize + 14
      const textWidth = WIDGET_CONTENT_WIDTH - avatarSize - 14
      return [
        imageEl({ x: WIDGET_MARGIN, y: (WIDGET_DESIGN_HEIGHT - avatarSize) / 2, width: avatarSize, height: avatarSize, content: seed.image, imageShape: 'circle' }, 1),
        textEl({ x: textX, y: 40, width: textWidth, height: 44, content: seed.title, fontSize: 14 }, 2),
        textEl({ x: textX, y: 88, width: textWidth, height: 60, content: seed.oneLiner, fontSize: 11 }, 3),
      ]
    }
    case 'travel-map':
      // 实际路线由 TravelRouteWidget 绘制（第十六轮改成横向路线节点，见该文件
      // 顶部注释），不需要任何 elements[] 兜底——路线/足迹数据走 App.tsx 里
      // 专门的"航迹数据"表单（按 refId 直接改 content.json 对应条目），跟
      // 自由画布元素是两条独立的编辑路径。
      return []
    case 'calendar':
    case 'clock':
      // 实际画面分别由 CalendarWidget/ClockWidget 绘制（第十七轮新增，
      // 跟 TravelRouteWidget 同一个模式：纯 SVG，不进自由画布 elements[]）
      // ——这两种小组件唯一能调的是强调色，走 App.tsx 的"外观颜色"表单
      // 直接改 accentColor 字段，不需要任何画布元素兜底。
      return []
    case 'note':
    default: {
      const spineHeight = WIDGET_DESIGN_HEIGHT - 24
      return [
        textEl({ x: 6, y: 12, width: 5, height: spineHeight, content: '', backgroundColor: 'chip-strong', cornerRadius: 3 }, 1),
        textEl({ x: WIDGET_MARGIN + 8, y: 12, width: WIDGET_CONTENT_WIDTH - 8, height: 24, content: seed.title, fontSize: 15 }, 2),
        textEl({ x: WIDGET_MARGIN + 8, y: 44, width: WIDGET_CONTENT_WIDTH - 8, height: 66, content: seed.oneLiner, fontSize: 12 }, 3),
        textEl({ x: WIDGET_MARGIN + 8, y: 118, width: WIDGET_CONTENT_WIDTH - 8, height: 34, content: seed.description, fontSize: 10 }, 4),
      ]
    }
  }
}

/** 按内容类型分发到对应的官方模板。调用方需保证 seed 的实际形状与 kind 匹配。 */
export function buildTemplate(kind: ContentKind, seed: ContentSeed, templateId = 'standard'): CanvasElement[] {
  const base = (() => {
    switch (kind) {
    case 'profile':
      return templateId === 'compact'
        ? buildProfileCompactTemplate(seed as ProfileSeed)
        : buildProfileTemplate(seed as ProfileSeed)
    case 'project':
      return buildProjectTemplate(seed as ContentItemSeed)
    case 'education':
      return buildEducationTemplate(seed as ContentItemSeed)
    case 'experience':
      return buildExperienceTemplate(seed as ContentItemSeed)
    case 'widget':
      return buildWidgetTemplate(seed as ContentItemSeed, templateId)
    }
  })()

  // 展示模板保留同一份内容字段，只调整“骨架”比例，不改写用户文字；以后可以
  // 继续向这里加入更多模板，而无需给每种模块再造一套组件。
  if (templateId === 'showcase' && kind === 'project') {
    return base.map((element) => {
      if (element.type === 'image') return { ...element, x: 20, y: 58, width: 180, height: 150 }
      if (element.zIndex === 1) return { ...element, width: CONTENT_WIDTH, fontSize: 22 }
      if (element.zIndex === 3) return { ...element, x: 220, y: 64, width: 190, height: 62 }
      if (element.zIndex === 4) return { ...element, x: 220, y: 138, width: 190, height: 40 }
      if (element.zIndex === 5) return { ...element, x: 220, y: 186, width: 190, height: 54 }
      return element
    })
  }
  if (templateId === 'brief' && kind === 'project') {
    return base
      .filter((element) => element.type !== 'image')
      .map((element) => {
        if (element.zIndex === 1) return { ...element, y: 42, width: CONTENT_WIDTH, height: 42, fontSize: 26 }
        if (element.zIndex === 3) return { ...element, y: 100, width: CONTENT_WIDTH, height: 40, fontSize: 15 }
        if (element.zIndex === 4) return { ...element, y: 158, width: CONTENT_WIDTH, height: 32 }
        if (element.zIndex === 5) return { ...element, y: 204, width: CONTENT_WIDTH, height: 30 }
        return element
      })
  }
  if (templateId === 'timeline' && kind === 'education') {
    return base.map((element) => {
      if (element.zIndex === 1) return { ...element, x: 54, y: 28, width: 346, fontSize: 20 }
      if (element.zIndex === 2) return { ...element, x: 54, y: 78, width: 346, fontSize: 13 }
      if (element.zIndex === 3) return { ...element, x: 54, y: 108, width: 346, fontSize: 15 }
      if (element.zIndex === 4) return { ...element, x: 54, y: 150, width: 346, height: 36 }
      if (element.zIndex === 5) return { ...element, x: 54, y: 198, width: 346, height: 36 }
      return element
    })
  }
  if (templateId === 'case-study' && kind === 'experience') {
    return base.map((element) => {
      if (element.zIndex === 1) return { ...element, y: 28, fontSize: 22 }
      if (element.zIndex === 2) return { ...element, y: 78, fontSize: 13 }
      if (element.zIndex === 3) return { ...element, y: 108, fontSize: 15 }
      if (element.zIndex === 4) return { ...element, y: 158, height: 70, fontSize: 13 }
      return element
    })
  }
  return base
}
