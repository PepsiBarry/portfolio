/**
 * 模板系统。
 *
 * 每种内容类型（ContentKind）对应一份"官方模板"：预设该类型的画布模块
 * 首次创建时应该包含哪些 CanvasElement（文字框/图片框），摆放在什么
 * 位置、多大。模板只负责"排版骨架"，具体文字/图片内容来自 config/*.json
 * 里的种子数据（ProfileSeed / ContentItemSeed）。
 *
 * 坐标以一个 480x320 的名义画布尺寸设计——这只是初始摆放坐标的参照系，
 * 实际渲染时 CanvasModule 会用 ResizeObserver 让 Stage 跟随真实容器尺寸，
 * 元素的 x/y/width/height 不会因此自动缩放（原型阶段的已知限制，
 * 见 CANVAS_ARCHITECTURE.md 第 5 节），但作为"默认摆放"已经够用。
 */

import {
  PLACEHOLDER_IMAGE_CONTENT,
  type CanvasElement,
  type ContentItemSeed,
  type ContentKind,
  type ContentSeed,
  type ProfileSeed,
} from './types'

function makeId(type: CanvasElement['type']): string {
  return `${type}-${crypto.randomUUID()}`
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
  return [
    textEl({ x: 20, y: 20, width: 220, height: 44, content: seed.name, fontSize: 28 }, 1),
    textEl(
      { x: 20, y: 66, width: 220, height: 24, content: seed.englishName, fontSize: 13 },
      2,
    ),
    imageEl({ x: 320, y: 20, width: 120, height: 120, content: seed.avatar }, 3),
    textEl(
      { x: 20, y: 98, width: 280, height: 44, content: seed.positioning, fontSize: 15 },
      4,
    ),
    textEl(
      {
        x: 20,
        y: 150,
        width: 280,
        height: 100,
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
  return [
    textEl({ x: 20, y: 16, width: 300, height: 36, content: seed.title, fontSize: 22 }, 1),
    imageEl({ x: 340, y: 16, width: 120, height: 120, content: seed.image }, 2),
    textEl(
      { x: 20, y: 60, width: 300, height: 40, content: seed.oneLiner, fontSize: 14 },
      3,
    ),
    textEl(
      {
        x: 20,
        y: 150,
        width: 300,
        height: 40,
        content: seed.techStack.join(' / '),
        fontSize: 12,
      },
      4,
    ),
    textEl(
      { x: 20, y: 200, width: 300, height: 60, content: seed.highlight, fontSize: 13 },
      5,
    ),
  ]
}

/** education 模板：标题、周期、学位/方向说明、亮点、详细描述 */
function buildEducationTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    textEl({ x: 20, y: 16, width: 440, height: 40, content: seed.title, fontSize: 20 }, 1),
    textEl({ x: 20, y: 60, width: 200, height: 24, content: seed.period, fontSize: 12 }, 2),
    textEl({ x: 20, y: 90, width: 440, height: 30, content: seed.role, fontSize: 14 }, 3),
    textEl(
      { x: 20, y: 130, width: 440, height: 40, content: seed.highlight, fontSize: 13 },
      4,
    ),
    textEl(
      { x: 20, y: 180, width: 440, height: 100, content: seed.description, fontSize: 12 },
      5,
    ),
  ]
}

/** experience 模板：标题、周期、岗位说明、详细描述 */
function buildExperienceTemplate(seed: ContentItemSeed): CanvasElement[] {
  return [
    textEl({ x: 20, y: 16, width: 440, height: 36, content: seed.title, fontSize: 20 }, 1),
    textEl({ x: 20, y: 58, width: 200, height: 24, content: seed.period, fontSize: 12 }, 2),
    textEl({ x: 20, y: 88, width: 440, height: 30, content: seed.role, fontSize: 14 }, 3),
    textEl(
      { x: 20, y: 126, width: 440, height: 140, content: seed.description, fontSize: 12 },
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
