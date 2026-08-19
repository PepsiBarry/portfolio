import CanvasModule from './CanvasModule'
import type { CSSProperties } from 'react'
import type { CanvasElement, ContentKind, ContentSeed } from '../types'
import type { ModuleSurfaceMode } from '../configSchema'

/**
 * react-grid-layout 网格项里承载 CanvasModule 的外壳。
 *
 * 内外两层拖拽事件隔离的做法：外层 <GridLayout> 配置了
 * draggableHandle=".grid-drag-handle"——这是一个"白名单"选择器，
 * react-grid-layout 只允许从匹配这个选择器的元素上发起拖拽来移动网格项，
 * 别处一律不响应。所以只要把这条手柄做成模块里唯一带有
 * .grid-drag-handle 的元素，下面 CanvasModule 的整片区域（画布、
 * 工具栏按钮、锁定比例勾选框……不管以后内部再加什么新交互）就永远
 * 不需要额外处理，天然不会被外层"抢"走鼠标事件。
 * 比起"黑名单"式的 draggableCancel，这里不用惦记着给每个新增的内部
 * 交互元素都补一个 cancel class，更简单也更不容易漏。
 *
 * 网格项右下角的缩放手柄是 react-grid-layout/react-resizable 自己渲染
 * 的独立 DOM 节点，直接叠在网格项右下角，跟上面的拖拽白名单机制无关，
 * 不需要额外处理。缩放网格项时，CanvasModule 内部的 ResizeObserver 会
 * 测量到新的容器尺寸并同步调整 Konva Stage 的大小。
 */
interface GridCanvasModuleProps {
  moduleId: string
  contentKind: ContentKind
  seed: ContentSeed
  /** 拖拽手柄条上显示的模块标签，由调用方（App.tsx）根据内容类型/种子数据算好传入 */
  label: string
  /** 点击"保存"时把当前画布内容上报给上层（App.tsx），供"导出配置"使用 */
  onSave: (elements: CanvasElement[]) => void
  /** 站主编辑模式（受保护的 `/edit`）还是访客浏览模式，透传给 CanvasModule，也控制这里拖拽手柄条自己的视觉提示 */
  isEditMode: boolean
  /**
   * 是否撑满父容器高度。在 react-grid-layout 的网格项里必须是 true——网格项
   * 的高度由 RGL 按行数算好写在内联样式上，模块要填满它。窄屏纵向堆叠时
   * （第六轮）没有外部给定高度，必须是 false，让模块按内容自然撑开，
   * 否则 `h-full` 在一个高度 auto 的父节点里会解析成 0，模块直接不可见。
   */
  fillHeight?: boolean
  /**
   * 有独立详情页的模块（项目/教育经历的成绩详情/工作经历详情）传
   * `{ href, label }`，卡片底部会出现对应的跳转入口。传 null（或不传）
   * 就完全不渲染——"这个模块该不该显示详情入口、链到哪、按钮上写什么"
   * 全部由调用方（App.tsx）按 contentKind + refId 查表决定，这个组件
   * 不做任何判断，只负责按传入的内容渲染（第十七轮从项目专属的
   * `detailSlug` 泛化成这个通用形状，教育经历/工作经历复用同一套渲染）。
   */
  detail?: { href: string; label: string } | null
  templateId?: string
  /** 非项目模块的独立背景模式；项目始终保留实体信息卡外观。 */
  surfaceMode?: ModuleSurfaceMode
  /** 当前模块的玻璃外观覆盖值；不设置时继承全局默认。 */
  surfaceOpacity?: number
  surfaceBlur?: number
  /** 标签列表型小组件内联编辑后的完整标签序列。 */
  onWidgetChipsChange?: (chips: string[]) => void
  widgetChipPositions?: Record<string, { x: number; y: number }>
  onWidgetChipPositionsChange?: (positions: Record<string, { x: number; y: number }>) => void
  /** 外置编辑器当前选中的模块；只高亮，不改变访客模式的内容呈现 */
  isActiveEditor?: boolean
  /** 框选多选命中的模块（第十八轮新增）；跟 isActiveEditor 是两种独立的
   *  高亮状态——多选是"这些模块要一起复制/删除"，不打开任何一个的编辑器。 */
  isMultiSelected?: boolean
  /** “更换背景”面板发起的外观目标多选，不与复制/删除用的框选状态混用。 */
  isAppearanceSelectionMode?: boolean
  isAppearanceSelected?: boolean
  onAppearanceTargetToggle?: () => void
  /** 双击模块后打开的上下文编辑器锚点（相对视口，供浮层跟随模块）。 */
  onActivate?: (anchor: ModuleEditorAnchor) => void
}

export interface ModuleEditorAnchor {
  top: number
  right: number
  bottom: number
  left: number
}

export default function GridCanvasModule({
  moduleId,
  contentKind,
  seed,
  label,
  onSave,
  isEditMode,
  fillHeight = true,
  detail = null,
  templateId,
  surfaceMode = 'transparent',
  surfaceOpacity,
  surfaceBlur,
  onWidgetChipsChange,
  widgetChipPositions,
  onWidgetChipPositionsChange,
  isActiveEditor = false,
  isMultiSelected = false,
  isAppearanceSelectionMode = false,
  isAppearanceSelected = false,
  onAppearanceTargetToggle,
  onActivate,
}: GridCanvasModuleProps) {
  // 项目也采用自由画布表面：实体卡壳已不适合可任意拉伸的模块工作区。
  const isBareModule = true
  const activate = (target: HTMLDivElement) => {
    const rect = target.getBoundingClientRect()
    onActivate?.({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left })
  }

  return (
    <div
      data-module-id={moduleId}
      onClickCapture={isAppearanceSelectionMode ? (event) => {
        event.preventDefault()
        event.stopPropagation()
        onAppearanceTargetToggle?.()
      } : undefined}
      onDoubleClickCapture={isEditMode && !isAppearanceSelectionMode ? (event) => activate(event.currentTarget) : undefined}
      style={{
        '--module-instance-opacity': surfaceOpacity,
        '--module-instance-blur': surfaceBlur === undefined ? undefined : `${surfaceBlur}px`,
      } as CSSProperties}
      className={`content-module surface-${surfaceMode} group relative flex w-full flex-col ${
        fillHeight ? 'h-full' : ''
      } ${isEditMode && isActiveEditor ? 'ring-2 ring-accent ring-offset-2 ring-offset-page' : ''} ${
        isEditMode && isMultiSelected ? 'outline outline-2 outline-dashed outline-offset-2 outline-accent' : ''
      } ${isAppearanceSelectionMode ? 'cursor-pointer outline outline-1 outline-dashed outline-offset-2 outline-line-strong' : ''} ${
        isAppearanceSelected ? 'ring-2 ring-accent ring-offset-2 ring-offset-page' : ''
      }`}
    >
      {isEditMode ? (
        <div className="grid-drag-handle absolute left-1 top-1 z-20 max-w-[calc(100%-0.5rem)] cursor-move select-none rounded bg-elevated/90 px-2 py-1 text-xs text-ink shadow-sm backdrop-blur-sm">
          <span className="block truncate">⠿ {label}</span>
        </div>
      ) : null}
      {isAppearanceSelectionMode ? (
        <span className={`pointer-events-none absolute right-2 top-2 z-40 rounded-full border px-2 py-1 text-[11px] shadow-sm ${
          isAppearanceSelected ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong bg-elevated text-ink'
        }`}>
          {isAppearanceSelected ? '✓ 已选择' : '点击选择'}
        </span>
      ) : null}
      <div className={`min-w-0 ${fillHeight ? 'min-h-0 flex-1' : ''}`}>
        <CanvasModule
          moduleId={moduleId}
          contentKind={contentKind}
          seed={seed}
          onSave={onSave}
          isEditMode={isEditMode}
          isActiveEditor={isActiveEditor}
          templateId={templateId}
          isBareSurface={isBareModule}
          onWidgetChipsChange={onWidgetChipsChange}
          detail={detail}
          fillHeight={fillHeight}
          widgetChipPositions={widgetChipPositions}
          onWidgetChipPositionsChange={onWidgetChipPositionsChange}
        />
      </div>
    </div>
  )
}
