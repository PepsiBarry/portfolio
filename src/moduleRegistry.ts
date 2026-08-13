/**
 * 组件注册表。
 *
 * 架构调整后只保留一种模块类型——自由画布模块（free-canvas）：个人信息、
 * 每个项目、教育经历、实习经历全部是它的实例，用 contentKind + seed
 * 区分内容，不再区分"自由画布"和"结构化卡片"两种模块类型。
 *
 * 按 CLAUDE.md 的约定：每种模块类型在这里声明自己的尺寸约束
 * （minW/maxW/minH/maxH/defaultSize），供外层 react-grid-layout 读取，
 * 防止用户把模块拖拽/缩放成不合理的比例。单位是 react-grid-layout 的
 * 网格列/行数，不是像素。
 *
 * 如果未来真的需要引入第二种模块类型（比如纯展示型、不可自由编辑的
 * 卡片），应该在这里补一条对应的约束声明，而不是散落到各处硬编码。
 */

export interface ModuleSizeConstraints {
  minW: number
  maxW: number
  minH: number
  maxH: number
  defaultSize: { w: number; h: number }
}

export const MODULE_REGISTRY = {
  'free-canvas': {
    minW: 3,
    maxW: 12,
    minH: 3,
    maxH: 10,
    // h:9 才能让实际可视画布高度覆盖 src/templates.ts 的设计画布高度
    // （UX_REVIEW.md F8），config/layout.json 里的模块也都用的这个值
    defaultSize: { w: 6, h: 9 },
  },
} as const satisfies Record<string, ModuleSizeConstraints>

export type ModuleType = keyof typeof MODULE_REGISTRY
