/**
 * 右列区块标题条（第十七轮）："教育经历" / "project" / "工作经历" 三条，
 * 只在宽屏洞洞板（xl 断点，24 列）下渲染——见 App.tsx 里 `SECTION_HEADERS`
 * 的注释，跟站点已经确立的"xl 是唯一的差异化宽屏版式，lg/md/sm 走通用
 * 派生堆叠"这条设计语言一致，不是新引入的不一致。
 *
 * 标题文字本身**访客和编辑模式都显示**——这是内容分区标题，不是编辑
 * 控件。"+"（新增一条同类内容）和"✎"（跳到编辑已有的第一条）这两个按钮
 * 只在编辑模式下渲染，不是用 CSS 隐藏，是根本不出现在访客模式的 DOM/
 * React 树里，跟站点里"编辑模式与访客模式隔离"的既有原则（Konva Stage
 * 的 listening、GridLayout 的 isDraggable 等）保持同一套判断逻辑
 * （`isEditMode` 这个已有的 prop，没有引入新的开关）。
 *
 * 这一条本身是 react-grid-layout 里一个 `static: true` 的网格项——占着
 * 24 列坐标系里的一格位置，好让它在视觉上贴着自己那组卡片的顶部，但不能
 * 被拖拽/缩放（它不是"内容"，挪动它没有意义）。因为不参与 layoutModules
 * 状态，也就不会被"导出配置"写进 layout.json、不会出现在回收箱里——
 * 纯粹是渲染时按固定网格坐标算出来的装饰性表头。
 *
 * 第二十八轮：接入跟模块共用的一套毛玻璃/透明背景系统（`.content-module
 * surface-${surfaceMode}`，见 index.css），以及可选的固定文字颜色。两者
 * 都是"存在与否即用户是否显式指定过"——不存在就跟随主题/默认透明，这跟
 * CanvasElement.color、模块的 surfaceOpacity/surfaceBlur 是同一套约定，
 * 不需要单独的迁移逻辑。
 */
import { useState, type CSSProperties } from 'react'
import type { ModuleSurfaceMode } from '../configSchema'

interface SectionHeaderProps {
  label: string
  isEditMode: boolean
  /** 点击"+"：新增一条同类内容（复用 App.tsx 已有的 handleAddModule） */
  onAdd?: () => void
  /** 点击"✎"：跳去编辑这一组里已有的第一条内容；这一组还没有任何内容时
   *  不传，按钮不渲染（没有可编辑的目标） */
  onEdit?: () => void
  /** 编辑模式下双击标题直接改字，提交后跟随 layout.json 导出。 */
  onLabelChange?: (label: string) => void
  /** 背景模式；缺失按 transparent 处理，跟模块默认值一致。 */
  surfaceMode?: ModuleSurfaceMode
  surfaceOpacity?: number
  surfaceBlur?: number
  /** 玻璃底色的色相；只在 surfaceMode === 'glass' 时有视觉效果。 */
  surfaceTint?: string
  /** 固定文字颜色；不传就跟随主题（text-ink-soft 令牌）。 */
  textColor?: string
  onTextColorChange?: (color: string | undefined) => void
  /** "选择模块应用毛玻璃"批量点选模式：跟 GridCanvasModule 的同名 prop
   *  是同一套状态，标题栏和模块共用一个目标选择流程。 */
  isAppearanceSelectionMode?: boolean
  isAppearanceSelected?: boolean
  onAppearanceTargetToggle?: () => void
}

export default function SectionHeader({
  label,
  isEditMode,
  onAdd,
  onEdit,
  onLabelChange,
  surfaceMode = 'transparent',
  surfaceOpacity,
  surfaceBlur,
  surfaceTint,
  textColor,
  onTextColorChange,
  isAppearanceSelectionMode = false,
  isAppearanceSelected = false,
  onAppearanceTargetToggle,
}: SectionHeaderProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label)
  const showControls = isEditMode && !isAppearanceSelectionMode
  const commit = () => {
    const next = draft.trim()
    if (next) onLabelChange?.(next)
    else setDraft(label)
    setEditing(false)
  }
  return (
    <div
      // 目标点选模式下整条标题栏本身就是点击目标，不再放行内部按钮/双击改字——
      // 跟 GridCanvasModule 的 onClickCapture 是同一个模式，见那边的注释。
      onClickCapture={isAppearanceSelectionMode ? (event) => {
        event.preventDefault()
        event.stopPropagation()
        onAppearanceTargetToggle?.()
      } : undefined}
      style={{
        '--module-instance-opacity': surfaceOpacity,
        '--module-instance-blur': surfaceBlur === undefined ? undefined : `${surfaceBlur}px`,
        '--module-instance-tint': surfaceTint,
      } as CSSProperties}
      className={`content-module surface-${surfaceMode} relative flex h-full w-full items-center justify-between gap-2 rounded px-2 ${
        isAppearanceSelectionMode ? 'cursor-pointer outline outline-1 outline-dashed outline-offset-2 outline-line-strong' : ''
      } ${isAppearanceSelected ? 'ring-2 ring-accent ring-offset-2 ring-offset-page' : ''}`}
    >
      {isAppearanceSelectionMode && (
        <span className={`pointer-events-none absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full border px-2 py-0.5 text-[11px] shadow-sm ${
          isAppearanceSelected ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong bg-elevated text-ink'
        }`}>
          {isAppearanceSelected ? '✓ 已选择' : '点击选择'}
        </span>
      )}
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
            if (event.key === 'Escape') { setDraft(label); setEditing(false) }
          }}
          onBlur={commit}
          style={{ color: textColor }}
          className="min-w-0 flex-1 border-b border-accent bg-transparent text-sm font-semibold tracking-wide outline-none"
          aria-label="编辑区块标题"
        />
      ) : (
        <h2
          className={`grid-drag-handle min-w-0 flex-1 truncate text-sm font-semibold tracking-wide ${textColor ? '' : 'text-ink-soft'} ${isEditMode ? 'cursor-move' : ''}`}
          style={{ color: textColor }}
          onDoubleClick={showControls ? () => { setDraft(label); setEditing(true) } : undefined}
          title={isEditMode ? '拖动移动；双击改标题' : undefined}
        >
          {label}
        </h2>
      )}
      {showControls && (
        <div className="flex flex-none items-center gap-1">
          <label className="flex h-7 w-7 flex-none cursor-pointer items-center justify-center rounded border border-line text-ink-soft hover:bg-elevated" title="标题文字颜色">
            <input
              type="color"
              value={textColor ?? '#94a3b8'}
              onChange={(event) => onTextColorChange?.(event.target.value)}
              className="h-4 w-4 cursor-pointer border-none bg-transparent p-0"
              aria-label="标题文字颜色"
            />
          </label>
          {textColor && (
            <button
              type="button"
              onClick={() => onTextColorChange?.(undefined)}
              title="标题文字颜色回到跟随主题"
              aria-label="标题文字颜色回到跟随主题"
              className="flex h-7 w-7 flex-none items-center justify-center rounded border border-line text-xs text-ink-soft hover:bg-elevated hover:text-ink"
            >
              ↺
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              title={`编辑${label}`}
              aria-label={`编辑${label}`}
              className="flex h-7 w-7 items-center justify-center rounded border border-line text-xs text-ink-soft hover:bg-elevated hover:text-ink"
            >
              ✎
            </button>
          )}
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              title={`新增${label}`}
              aria-label={`新增${label}`}
              className="flex h-7 w-7 items-center justify-center rounded border border-line text-sm text-ink-soft hover:bg-elevated hover:text-ink"
            >
              +
            </button>
          )}
        </div>
      )}
    </div>
  )
}
