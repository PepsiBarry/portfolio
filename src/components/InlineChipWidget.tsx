import { useEffect, useRef, useState } from 'react'

interface InlineChipWidgetProps {
  title: string
  chips: string[]
  stacked?: boolean
  isEditMode: boolean
  isActiveEditor: boolean
  onChange: (chips: string[]) => void
  width: number
  height: number
}

const PADDING = 12
const HEADER_HEIGHT = 42

/**
 * 标签流式画板（第二十八轮，替换此前的自由拖拽定位）。
 *
 * 早先版本让用户逐个胶囊拖拽摆放，位置存成"可移动范围内的 0..1 比例"——
 * 出发点是模块缩放时不跟着飞出边界，但实际暴露出的问题更根本：胶囊数量
 * 一多、长短不一时，用户手动摆的位置很容易在窄容器下重叠或被挤出可视
 * 区域，拖拽吸附对齐（内部还接了 alignmentGuides.computeSnap）解决的是
 * "摆得整不整齐"，解决不了"根本放不下"这个更基础的问题。
 *
 * 现在改成普通的 flex-wrap：胶囊从左到右排列，一行放不下自动换到下一行，
 * 完全由浏览器的流式布局引擎计算位置，不存储、不换算任何坐标。少了一整类
 * "存的比例值 vs 实测宽度对不上"的 bug（上一轮修的退出编辑态胶囊错位就是
 * 这一类），也不再需要单独的对齐辅助线。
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
}: InlineChipWidgetProps) {
  const [draft, setDraft] = useState('')
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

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

  const commit = () => {
    const value = draft.trim()
    if (editingIndex !== null) {
      if (value) {
        const next = [...chips]
        next[editingIndex] = value
        onChange(next)
      } else {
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
    onChange(chips.filter((_, chipIndex) => chipIndex !== index))
  }

  return (
    <div className="absolute inset-0 z-20 overflow-hidden text-ink" style={{ width }} aria-label={`${title}标签`}>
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

      {/* 流式画板：容器高度不够时自己出滚动条，而不是把内容压扁或溢出裁切——
          胶囊数量是用户自己加的，加多了应该能看到全部内容，不是被截断 */}
      <div
        className={`absolute overflow-y-auto overflow-x-hidden ${stacked ? 'flex flex-col gap-1.5' : 'flex flex-wrap content-start gap-1.5'}`}
        style={{ left: PADDING, right: PADDING, top: HEADER_HEIGHT, bottom: PADDING, maxHeight: workspaceHeight }}
      >
        {chips.map((chip, index) => (
          <span
            key={index}
            // chip-multi-N 只在"科技活力风"下有定义（index.css），循环 5 个
            // 色相——"标签胶囊允许多色"是那个风格特有的调性，其它风格下这个
            // class 不产生任何效果，胶囊照常显示基础的 bg-accent-soft 单色。
            className={`chip-multi-${index % 5} inline-flex max-w-full flex-none select-none items-center gap-1 rounded-full bg-accent-soft text-[12px] text-ink ${stacked ? 'w-fit px-3 py-1.5' : 'px-2.5 py-1'}`}
          >
            {editingIndex === index ? (
              <input
                ref={inputRef}
                value={draft}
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
                onClick={() => startEdit(index)}
                className="min-w-0 truncate text-left"
                disabled={!isEditMode || !isActiveEditor}
              >
                {chip}
              </button>
            )}
            {isEditMode && isActiveEditor && editingIndex !== index && (
              <button
                type="button"
                onClick={() => remove(index)}
                className="flex h-4 w-4 flex-none items-center justify-center rounded-full text-[11px] leading-none text-ink-soft hover:text-danger"
                aria-label={`删除${chip}`}
              >×</button>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
