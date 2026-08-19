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
 */
import { useState } from 'react'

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
}

export default function SectionHeader({ label, isEditMode, onAdd, onEdit, onLabelChange }: SectionHeaderProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(label)
  const commit = () => {
    const next = draft.trim()
    if (next) onLabelChange?.(next)
    else setDraft(label)
    setEditing(false)
  }
  return (
    <div className="flex h-full w-full items-center justify-between gap-2 px-1">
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
          className="min-w-0 flex-1 border-b border-accent bg-transparent text-sm font-semibold tracking-wide text-ink outline-none"
          aria-label="编辑区块标题"
        />
      ) : (
        <h2
          className={`grid-drag-handle min-w-0 flex-1 truncate text-sm font-semibold tracking-wide text-ink-soft ${isEditMode ? 'cursor-move' : ''}`}
          onDoubleClick={isEditMode ? () => { setDraft(label); setEditing(true) } : undefined}
          title={isEditMode ? '拖动移动；双击改标题' : undefined}
        >
          {label}
        </h2>
      )}
      {isEditMode && (
        <div className="flex flex-none items-center gap-1">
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
