import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { computeSnap, type Box } from '../alignmentGuides'

export type ChipPositionMap = Record<string, { x: number; y: number }>

interface InlineChipWidgetProps {
  title: string
  chips: string[]
  stacked?: boolean
  isEditMode: boolean
  isActiveEditor: boolean
  onChange: (chips: string[]) => void
  width: number
  height: number
  positions?: ChipPositionMap
  onPositionsChange: (positions: ChipPositionMap) => void
}

const PADDING = 12
const HEADER_HEIGHT = 42
const GAP = 6
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function positionsAfterDelete(positions: ChipPositionMap, deletedIndex: number): ChipPositionMap {
  const next: ChipPositionMap = {}
  Object.entries(positions).forEach(([key, value]) => {
    const index = Number(key)
    if (!Number.isInteger(index) || index === deletedIndex) return
    next[String(index > deletedIndex ? index - 1 : index)] = value
  })
  return next
}

/**
 * 有边界的标签自由画板。位置保存为当前可移动范围内的 0..1 比例，而不是
 * “flex 自动排版起点 + 像素 transform”，因此模块缩放不会再改变位置基准。
 */
export default function InlineChipWidget({
  title,
  chips,
  stacked = false,
  isEditMode,
  isActiveEditor,
  onChange,
  width,
  height,
  positions = {},
  onPositionsChange,
}: InlineChipWidgetProps) {
  const [draft, setDraft] = useState('')
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [measureVersion, setMeasureVersion] = useState(0)
  const [guides, setGuides] = useState<{ vertical: number[]; horizontal: number[] }>({ vertical: [], horizontal: [] })
  const inputRef = useRef<HTMLInputElement>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const chipRefs = useRef(new Map<string, HTMLSpanElement>())
  const positionsRef = useRef(positions)
  positionsRef.current = positions

  const workspaceWidth = Math.max(1, width - PADDING * 2)
  const workspaceHeight = Math.max(1, height - HEADER_HEIGHT - PADDING)

  useEffect(() => {
    if (editingIndex !== null || isAdding) inputRef.current?.focus()
  }, [editingIndex, isAdding])

  useEffect(() => {
    if (!isActiveEditor) {
      setDraft('')
      setEditingIndex(null)
      setIsAdding(false)
    }
  }, [isActiveEditor])

  const chipMeasureKey = chips.join('\u0000')
  useLayoutEffect(() => {
    setMeasureVersion((value) => value + 1)
  }, [chipMeasureKey, isActiveEditor, editingIndex])

  // 估算宽度不再按 isEditMode/isActiveEditor 区分——删除按钮现在是绝对定位
  // 叠在胶囊角上的（见下面渲染部分的注释），不再撑大胶囊自身的内容宽度，
  // 激活编辑前后胶囊的真实宽度本来就应该一样，估算值也不该再跟着状态变。
  const chipSize = (index: number) => {
    const node = chipRefs.current.get(String(index))
    if (node) return { width: node.offsetWidth, height: node.offsetHeight }
    return {
      width: Math.min(workspaceWidth, Math.max(42, chips[index].length * 8 + 24)),
      height: stacked ? 30 : 26,
    }
  }

  // 未拖动过的胶囊只在这里获得紧凑初始位置；一旦拖动就完全由归一化位置控制。
  const defaultPositions = (() => {
    void measureVersion
    const result: Record<string, { x: number; y: number }> = {}
    let cursorX = 0
    let cursorY = 0
    let rowHeight = 0
    chips.forEach((_, index) => {
      const size = chipSize(index)
      if (stacked) {
        result[String(index)] = { x: 0, y: clamp(cursorY, 0, Math.max(0, workspaceHeight - size.height)) }
        cursorY += size.height + GAP
        return
      }
      if (cursorX > 0 && cursorX + size.width > workspaceWidth) {
        cursorX = 0
        cursorY += rowHeight + GAP
        rowHeight = 0
      }
      result[String(index)] = {
        x: clamp(cursorX, 0, Math.max(0, workspaceWidth - size.width)),
        y: clamp(cursorY, 0, Math.max(0, workspaceHeight - size.height)),
      }
      cursorX += size.width + GAP
      rowHeight = Math.max(rowHeight, size.height)
    })
    return result
  })()

  const absolutePosition = (index: number) => {
    const key = String(index)
    const size = chipSize(index)
    const availableX = Math.max(0, workspaceWidth - size.width)
    const availableY = Math.max(0, workspaceHeight - size.height)
    const saved = positions[key]
    if (!saved) return defaultPositions[key] ?? { x: 0, y: 0 }
    return { x: clamp(saved.x, 0, 1) * availableX, y: clamp(saved.y, 0, 1) * availableY }
  }

  const commit = () => {
    const value = draft.trim()
    if (editingIndex !== null) {
      if (value) {
        const next = [...chips]
        next[editingIndex] = value
        onChange(next)
      } else {
        onPositionsChange(positionsAfterDelete(positionsRef.current, editingIndex))
        onChange(chips.filter((_, index) => index !== editingIndex))
      }
    } else if (isAdding && value) {
      onChange([...chips, value])
    }
    setDraft('')
    setEditingIndex(null)
    setIsAdding(false)
  }

  const startEdit = (index: number) => {
    if (!isEditMode || !isActiveEditor) return
    setEditingIndex(index)
    setIsAdding(false)
    setDraft(chips[index] ?? '')
  }

  const remove = (index: number) => {
    if (!isEditMode || !isActiveEditor) return
    const nextPositions = positionsAfterDelete(positionsRef.current, index)
    positionsRef.current = nextPositions
    onPositionsChange(nextPositions)
    onChange(chips.filter((_, chipIndex) => chipIndex !== index))
  }

  const dragRef = useRef<{
    key: string
    startX: number
    startY: number
    baseX: number
    baseY: number
    width: number
    height: number
    moved: boolean
  } | null>(null)
  const suppressChipClickRef = useRef(false)

  const startChipDrag = (index: number, event: React.PointerEvent<HTMLSpanElement>) => {
    if (!isEditMode || !isActiveEditor || editingIndex !== null) return
    const node = event.currentTarget
    node.setPointerCapture(event.pointerId)
    dragRef.current = {
      key: String(index),
      startX: event.clientX,
      startY: event.clientY,
      baseX: node.offsetLeft,
      baseY: node.offsetTop,
      width: node.offsetWidth,
      height: node.offsetHeight,
      moved: false,
    }
  }

  const moveChip = (event: React.PointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current
    const workspace = workspaceRef.current
    if (!drag || !workspace) return
    const rect = workspace.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    // 用当前 DOM 实测比例换算鼠标位移，页面 zoom 与画板 scale 叠加也不会飞。
    const moveX = (event.clientX - drag.startX) * (workspaceWidth / rect.width)
    const moveY = (event.clientY - drag.startY) * (workspaceHeight / rect.height)
    if (Math.abs(moveX) > 2 || Math.abs(moveY) > 2) drag.moved = true

    const obstacles = Array.from(chipRefs.current.entries())
      .filter(([key]) => key !== drag.key)
      .map(([key, node]) => ({
        id: `chip:${key}`,
        x: node.offsetLeft,
        y: node.offsetTop,
        width: node.offsetWidth,
        height: node.offsetHeight,
      }))
    const raw: Box = {
      x: drag.baseX + moveX,
      y: drag.baseY + moveY,
      width: drag.width,
      height: drag.height,
    }
    const snapped = computeSnap(`chip:${drag.key}`, raw, obstacles, { width: workspaceWidth, height: workspaceHeight })
    const maxX = Math.max(0, workspaceWidth - drag.width)
    const maxY = Math.max(0, workspaceHeight - drag.height)
    const x = clamp(snapped.x, 0, maxX)
    const y = clamp(snapped.y, 0, maxY)
    const nextPositions = {
      ...positionsRef.current,
      [drag.key]: { x: maxX > 0 ? x / maxX : 0, y: maxY > 0 ? y / maxY : 0 },
    }
    positionsRef.current = nextPositions
    onPositionsChange(nextPositions)
    setGuides({ vertical: snapped.verticalGuides, horizontal: snapped.horizontalGuides })
  }

  const endChipDrag = () => {
    suppressChipClickRef.current = Boolean(dragRef.current?.moved)
    dragRef.current = null
    setGuides({ vertical: [], horizontal: [] })
  }

  return (
    <div className="absolute inset-0 z-20 overflow-hidden text-ink" aria-label={`${title}标签`}>
      <div className="absolute left-3 right-3 top-3 flex min-h-7 items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[13px] font-semibold leading-tight">{title}</p>
        {isEditMode && isActiveEditor && editingIndex === null && (isAdding ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
              if (event.key === 'Escape') { setDraft(''); setIsAdding(false) }
            }}
            onBlur={commit}
            className="min-h-7 w-28 rounded-full border border-accent bg-surface px-2.5 text-[12px] text-ink outline-none"
            aria-label="新增标签"
          />
        ) : (
          <button
            type="button"
            onClick={() => { setDraft(''); setIsAdding(true) }}
            className="inline-flex min-h-7 flex-none items-center rounded-full border border-dashed border-line-strong px-2.5 text-[12px] text-ink-soft hover:bg-elevated"
          >
            + 添加
          </button>
        ))}
      </div>

      <div ref={workspaceRef} className="absolute overflow-hidden" style={{ left: PADDING, right: PADDING, top: HEADER_HEIGHT, bottom: PADDING }}>
        {chips.map((chip, index) => {
          const position = absolutePosition(index)
          return (
            <span
              key={index}
              ref={(node) => {
                const key = String(index)
                if (node) chipRefs.current.set(key, node)
                else chipRefs.current.delete(key)
              }}
              onPointerDown={(event) => startChipDrag(index, event)}
              onPointerMove={moveChip}
              onPointerUp={endChipDrag}
              onPointerCancel={endChipDrag}
              className={`absolute inline-flex max-w-full touch-none select-none items-center rounded-full bg-accent-soft text-[12px] text-ink ${stacked ? 'px-3 py-1.5' : 'px-2.5 py-1'} ${isEditMode && isActiveEditor ? 'cursor-grab active:cursor-grabbing' : ''}`}
              style={{ left: position.x, top: position.y }}
            >
              {editingIndex === index ? (
                <input
                  ref={inputRef}
                  value={draft}
                  onPointerDown={(event) => event.stopPropagation()}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
                    if (event.key === 'Escape') { setEditingIndex(null); setDraft('') }
                  }}
                  onBlur={commit}
                  className="min-w-12 max-w-40 flex-1 bg-transparent outline-none"
                  aria-label="编辑标签"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (suppressChipClickRef.current) { suppressChipClickRef.current = false; return }
                    startEdit(index)
                  }}
                  className="min-w-0 truncate text-left"
                  disabled={!isEditMode || !isActiveEditor}
                >
                  {chip}
                </button>
              )}
              {isEditMode && isActiveEditor && editingIndex !== index && (
                // 绝对定位叠在胶囊右上角，而不是塞进 flex 内容流里——放进内容流
                // 会让这个胶囊在"激活编辑"状态下比"未激活/访客"状态下明显更宽
                // （多了这颗按钮的宽度），而胶囊的绝对像素位置是"归一化比例 ×
                // 可移动范围"换算出来的，可移动范围又是拿胶囊实测宽度算的——
                // 同一个归一化比例，激活前后换算出的可移动范围不一样，摆出来
                // 的位置自然对不上，退出编辑模式那一刻就会看到胶囊"跳"到另一个
                // 地方（真实 bug，不是脑内假设：实测过双击激活后再读每个胶囊的
                // 像素位置，数值不再随下标单调递增，说明换算用的宽度确实变了）。
                // 绝对定位之后按钮完全不参与父元素的自身尺寸计算，胶囊的
                // `offsetWidth` 在两种状态下保持一致，这类问题从根上不存在。
                <button
                  type="button"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); remove(index) }}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 flex-none items-center justify-center rounded-full border border-line bg-elevated text-[11px] leading-none text-ink-soft shadow-sm hover:text-danger"
                  aria-label={`删除${chip}`}
                >×</button>
              )}
            </span>
          )
        })}
        {guides.vertical.map((guide) => <span key={`v-${guide}`} className="pointer-events-none absolute top-0 h-full w-px bg-accent/70" style={{ left: guide }} />)}
        {guides.horizontal.map((guide) => <span key={`h-${guide}`} className="pointer-events-none absolute left-0 h-px w-full bg-accent/70" style={{ top: guide }} />)}
      </div>
    </div>
  )
}
