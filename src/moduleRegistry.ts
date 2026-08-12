/**
 * 组件注册表（最小验证版）。
 *
 * 按 CLAUDE.md 的约定：每种模块类型在这里声明自己的尺寸约束
 * （minW/maxW/minH/maxH/defaultSize），供外层 react-grid-layout 读取，
 * 防止用户把模块拖拽/缩放成不合理的比例。
 *
 * 单位是 react-grid-layout 的网格列/行数，不是像素。
 *
 * 目前只有一种模块类型（本次验证的 project-card-canvas），后续每新增
 * 一种模块类型，都应该在这里补一条对应的约束声明，而不是散落到各处硬编码。
 */

export interface ModuleSizeConstraints {
  minW: number
  maxW: number
  minH: number
  maxH: number
  defaultSize: { w: number; h: number }
}

export const MODULE_REGISTRY = {
  'project-card-canvas': {
    minW: 3,
    maxW: 12,
    minH: 3,
    maxH: 10,
    defaultSize: { w: 6, h: 6 },
  },
} as const satisfies Record<string, ModuleSizeConstraints>

export type ModuleType = keyof typeof MODULE_REGISTRY
