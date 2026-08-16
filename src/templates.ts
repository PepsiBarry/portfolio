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
 */
export const CANVAS_DESIGN_WIDTH = 440
export const CANVAS_DESIGN_HEIGHT = 260

/** 统一的左/上边距，以及从设计画布尺寸推出来的"安全区"，模板里的坐标基本都从这几个值算，
 *  不再各自硬编码一遍——以后要整体调紧/放松间距，改这几个数就行。 */
const MARGIN = 20
/** 占满一行的文字框宽度：画布宽度减去左右两侧各一个 MARGIN */
const CONTENT_WIDTH = CANVAS_DESIGN_WIDTH - MARGIN * 2
/** 内容允许到达的最大下边缘：画布高度减去底部 MARGIN，模板里最后一个元素的 y+height 不应超过它 */
const MAX_BOTTOM = CANVAS_DESIGN_HEIGHT - MARGIN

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

/** education 模板：标题、周期、学位/方向说明、亮点、详细描述 */
function buildEducationTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    textEl({ x: MARGIN, y: 14, width: CONTENT_WIDTH, height: 34, content: seed.title, fontSize: 18 }, 1),
    textEl({ x: MARGIN, y: 52, width: 180, height: 20, content: seed.period, fontSize: 11 }, 2),
    textEl({ x: MARGIN, y: 76, width: CONTENT_WIDTH, height: 26, content: seed.role, fontSize: 13 }, 3),
    textEl(
      { x: MARGIN, y: 106, width: CONTENT_WIDTH, height: 34, content: seed.highlight, fontSize: 12 },
      4,
    ),
    textEl(
      {
        x: MARGIN,
        y: 144,
        width: CONTENT_WIDTH,
        height: MAX_BOTTOM - 144,
        content: seed.description,
        fontSize: 11,
      },
      5,
    ),
  ]
}

/** experience 模板：标题、周期、岗位说明、详细描述 */
function buildExperienceTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    textEl({ x: MARGIN, y: 14, width: CONTENT_WIDTH, height: 32, content: seed.title, fontSize: 18 }, 1),
    textEl({ x: MARGIN, y: 50, width: 180, height: 20, content: seed.period, fontSize: 11 }, 2),
    textEl({ x: MARGIN, y: 74, width: CONTENT_WIDTH, height: 26, content: seed.role, fontSize: 13 }, 3),
    textEl(
      {
        x: MARGIN,
        y: 104,
        width: CONTENT_WIDTH,
        height: MAX_BOTTOM - 104,
        content: seed.description,
        fontSize: 11,
      },
      4,
    ),
  ]
}

/** 按内容类型分发到对应的官方模板。调用方需保证 seed 的实际形状与 kind 匹配。 */
export function buildTemplate(kind: ContentKind, seed: ContentSeed): CanvasElement[] {
  switch (kind) {
    case 'profile':
      return buildProfileTemplate(seed as ProfileSeed)
    case 'project':
      return buildProjectTemplate(seed as ContentItemSeed)
    case 'education':
      return buildEducationTemplate(seed as ContentItemSeed)
    case 'experience':
      return buildExperienceTemplate(seed as ContentItemSeed)
  }
}
