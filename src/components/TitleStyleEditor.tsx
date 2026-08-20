import { useState } from 'react'
import { PopoverShell } from './ModalShell'
import { TITLE_FONT_LABELS, TITLE_FONT_STACKS } from '../titleStyle'
import type { TitleFontFamily, TitleStyle } from '../types'

/**
 * 主标题（"XX 的作品集"）艺术字编辑面板（第二十九轮）。
 *
 * 交互模式跟站内其它可编辑文字元素保持一致：双击目标弹出一个紧贴着它的
 * 编辑面板（这里用 PopoverShell，跟"更换背景"同一个外壳，不新起一套
 * 弹层样式），只在编辑模式下可用。标题本身是 App.tsx 头部的普通 DOM
 * `<h1>`，不属于任何 Konva 画布模块，所以这个面板独立于
 * CanvasToolbar/ModuleEditorPanel 之外，是第三个"编辑器"入口——但复用的
 * 外壳、复用的"颜色选择器 + 跟随默认重置按钮"交互模式跟前两个是一致的。
 * 字体映射表拆到 src/titleStyle.ts，见那边的注释。
 *
 * **文字内容输入框（第三十二轮，第三十三轮改成绑定独立字段）**：第三十二轮
 * 最初把输入框绑定的是 `profileData.name`，标题实际显示成代码拼出来的
 * `${name} 的作品集`，用户改不了"的作品集"这四个字。第三十三轮改成绑定
 * 一个独立的自由文本字段 `profileData.siteTitle`——输入框里的内容就是
 * 标题最终显示的完整文字，不再是拼接的一部分，所以也不需要再在输入框
 * 下面提示"会显示成什么样"。`profileData.name`（"个人信息"模块自己的
 * 名字）保留不变，两处文字本来就是独立的，不需要重新耦合。
 * 放在字体/字号/颜色几组样式控件**之上**——内容优先于样式，理由跟这个
 * 字段本来就该排在最前面一样直白。不新发明持久化逻辑：`siteTitle` 属于
 * `ProfileSeed`，跟 `titleStyle`/`ctaColor` 这些字段一样只是 App.tsx
 * `profileData` state 的一部分，走同一条"编辑态改 state -> 保存并退出写
 * 本机草稿 -> 导出下载 JSON"链路，这个组件不用关心存储细节，只管把新值
 * `onChange` 出去。
 */

const DEFAULT_GRADIENT_FROM = '#3b82f6'
const DEFAULT_GRADIENT_TO = '#ec4899'

interface TitleStyleEditorProps {
  /** 标题的完整自由文本（`profileData.siteTitle`），不是任何拼接模板的一部分 */
  titleText: string
  onTitleTextChange: (titleText: string) => void
  value: TitleStyle | undefined
  onChange: (style: TitleStyle | undefined) => void
  onClose: () => void
}

export default function TitleStyleEditor({
  titleText,
  onTitleTextChange,
  value,
  onChange,
  onClose,
}: TitleStyleEditorProps) {
  const style = value ?? {}
  const hasGradient = !!(style.gradientFrom && style.gradientTo)
  // 渐变开关本地维护一份未提交状态：用户勾选"使用渐变"但还没选颜色时，
  // 不该立刻往 style 里塞两个默认色（那样勾选本身就会产生一次可见的
  // 颜色跳变），先在 UI 上展开两个选择器，选完颜色才真正写入
  const [gradientPending, setGradientPending] = useState(hasGradient)

  const patch = (next: Partial<TitleStyle>) => {
    const merged: TitleStyle = { ...style, ...next }
    const hasAnyValue = Object.values(merged).some((v) => v !== undefined)
    onChange(hasAnyValue ? merged : undefined)
  }

  return (
    <PopoverShell title="标题样式" onClose={onClose} widthClass="w-72">
      <div className="space-y-3">
        <div className="space-y-1.5 border-b border-line pb-3">
          <label className="mb-1.5 block text-xs font-medium text-ink" htmlFor="title-text-input">
            标题文字
          </label>
          <input
            id="title-text-input"
            type="text"
            value={titleText}
            onChange={(e) => onTitleTextChange(e.target.value)}
            placeholder="XX 的作品集"
            className="min-h-9 w-full rounded border border-line bg-surface px-2.5 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-ink">字体</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(TITLE_FONT_LABELS) as TitleFontFamily[]).map((font) => (
              <button
                key={font}
                type="button"
                onClick={() => patch({ fontFamily: font === 'system' ? undefined : font })}
                style={{ fontFamily: TITLE_FONT_STACKS[font] }}
                className={`min-h-9 rounded border px-2.5 text-xs ${
                  (style.fontFamily ?? 'system') === font
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line hover:bg-elevated'
                }`}
              >
                {TITLE_FONT_LABELS[font]}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="flex-none">字号</span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.1}
            value={style.fontSize ?? 1.5}
            onChange={(e) => patch({ fontSize: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-[var(--accent)]"
          />
          <span className="w-10 flex-none text-right tabular-nums">{(style.fontSize ?? 1.5).toFixed(1)}rem</span>
        </label>

        <div className="space-y-1.5 border-t border-line pt-3">
          <label className="flex items-center gap-2 text-xs text-ink-soft">
            <input
              type="checkbox"
              checked={gradientPending}
              onChange={(e) => {
                const checked = e.target.checked
                setGradientPending(checked)
                if (!checked) patch({ gradientFrom: undefined, gradientTo: undefined })
                else if (!style.gradientFrom || !style.gradientTo) {
                  patch({ gradientFrom: DEFAULT_GRADIENT_FROM, gradientTo: DEFAULT_GRADIENT_TO })
                }
              }}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>渐变文字色</span>
          </label>
          {gradientPending ? (
            <div className="flex items-center gap-2 pl-6">
              <input
                type="color"
                value={style.gradientFrom ?? DEFAULT_GRADIENT_FROM}
                onChange={(e) => patch({ gradientFrom: e.target.value })}
                className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
                aria-label="渐变起始色"
              />
              <span className="text-ink-muted">→</span>
              <input
                type="color"
                value={style.gradientTo ?? DEFAULT_GRADIENT_TO}
                onChange={(e) => patch({ gradientTo: e.target.value })}
                className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
                aria-label="渐变结束色"
              />
            </div>
          ) : (
            <label className="flex items-center gap-2 pl-6 text-xs text-ink-soft">
              <span className="flex-none">纯色</span>
              <input
                type="color"
                value={style.color ?? '#1f2937'}
                onChange={(e) => patch({ color: e.target.value })}
                className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
                aria-label="标题文字颜色"
              />
              {style.color && (
                <button
                  type="button"
                  onClick={() => patch({ color: undefined })}
                  className="rounded border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-elevated"
                >
                  ↺ 跟随主题
                </button>
              )}
            </label>
          )}
        </div>

        {value && (
          <button
            type="button"
            onClick={() => { setGradientPending(false); onChange(undefined) }}
            className="w-full rounded border border-line px-3 py-2 text-xs text-ink-soft hover:bg-elevated"
          >
            ↺ 恢复默认标题样式
          </button>
        )}
      </div>
    </PopoverShell>
  )
}
