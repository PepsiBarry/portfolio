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
    // 这是宽画板下的基础下限。App.tsx 会按实际画板像素和 getDesignSize()
    // 进一步抬高 minW/minH，避免窗口变窄时同样的“6 列”被换算成不足设计
    // 宽度的像素值而缩小画布内容。
    minW: 6,
    maxW: 12,
    // 具体的像素最小高度由 App.tsx 反推；注册表保留基础约束与最大可扩展范围。
    minH: 9,
    // 14（原来 10）：第十五轮"个人信息"模块加了学位信息展示区块之后，
    // 这个模块自己在 config/layout.json 里用 h:13（比默认多出的高度专门
    // 留给 DegreeSection.tsx，不影响其它模块），maxH 要跟着放宽一点才
    // 拖得到，不然会被这条约束卡住拖不出去。其它模块仍然默认 h:9，maxH
    // 放宽只是给出更多可调节空间，不强迫任何模块变大。
    maxH: 24,
    // h:9 才能让实际可视画布高度覆盖 src/templates.ts 的设计画布高度
    // （UX_REVIEW.md F8），config/layout.json 里除"个人信息"之外的模块
    // 都用的这个值
    defaultSize: { w: 6, h: 9 },
  },
} as const satisfies Record<string, ModuleSizeConstraints>

export type ModuleType = keyof typeof MODULE_REGISTRY
