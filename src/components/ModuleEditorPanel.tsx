import { useState } from 'react'
import type { LayoutModuleConfig, ModuleSurfaceMode } from '../configSchema'
import type { ContentKind } from '../types'
import { WIDGET_TEMPLATES } from '../widgetTemplates'
import type { ModuleEditorAnchor } from './GridCanvasModule'

interface ModuleEditorPanelProps {
  activeLabel: string | null
  activeModule: LayoutModuleConfig | null
  activeAnchor: ModuleEditorAnchor | null
  travelRoute: { route: string; visited: string } | null
  /** 日历/时钟小组件的强调色（第十七轮）；不是这两种小组件时为 null，
   *  面板不渲染"外观颜色"这一块。`color` 是 undefined 代表用户还没手动
   *  选过，跟随主题，不是"没有这个功能"。 */
  accentColor: { color: string | undefined } | null
  /** 非项目模块自己的底衬，不跟项目卡片共用实体卡壳。 */
  surfaceMode: ModuleSurfaceMode | null
  /** 当前模块可选的玻璃覆盖值；undefined 表示继承“更换背景”面板的全局默认。 */
  surfaceAppearance: { opacity?: number; blur?: number } | null
  trash: LayoutModuleConfig[]
  labelForModule: (module: LayoutModuleConfig) => string
  onRecycleActive: () => void
  onTravelChange: (field: 'route' | 'visited', value: string) => void
  onAccentColorChange: (color: string) => void
  onSurfaceModeChange: (mode: ModuleSurfaceMode) => void
  onSurfaceAppearanceChange: (appearance: { opacity?: number; blur?: number } | null) => void
  onAddModule: (kind: Exclude<ContentKind, 'profile'>, templateId: string) => void
  onRestore: (moduleId: string) => void
  onDeleteForever: (moduleId: string) => void
}

/**
 * 小组件条目的紧凑预览（第十六轮"小组件视觉重做"）。
 *
 * 素材库原来 14 个小组件按钮长得一模一样，只有文字不同——用户反馈"视觉上
 * 无法区分组件类型"。这里不渲染真实 Konva 画布（太重，14 个按钮同时挂
 * 14 个 Stage 没有必要），而是用跟 templates.ts 里同一套"formula"对应的
 * 简化 CSS 图形（胶囊行/进度条/时间线圆点/圆形头像……），让人一眼就能
 * 认出"这是哪一类"，不需要先读文字。颜色全部走 `bg-accent-soft` /
 * `bg-elevated` / `bg-accent` 这几个已经映射到 CSS 令牌的 Tailwind class
 * （见 index.css 的 `@theme inline`），没有新引入任何硬编码颜色。
 */
function WidgetPreview({ id }: { id: string }) {
  const base = 'relative h-14 w-full overflow-hidden rounded border border-line bg-page px-2 py-1.5'
  switch (id) {
    case 'skills':
    case 'interests':
      return (
        <div className={`${base} flex flex-wrap content-start items-start gap-1`}>
          <span className="h-3.5 rounded-full bg-accent-soft px-1.5 text-[8px] leading-3 text-ink">Aa</span>
          <span className="h-3.5 rounded-full bg-elevated px-1.5 text-[8px] leading-3 text-ink">Bb</span>
          <span className="h-3.5 rounded-full bg-accent-soft px-1.5 text-[8px] leading-3 text-ink">Cc</span>
        </div>
      )
    case 'links':
    case 'contact':
      return (
        <div className={`${base} flex flex-col justify-center gap-1.5`}>
          <span className="h-3.5 w-3/4 rounded-full bg-accent-soft" />
          <span className="h-3.5 w-2/3 rounded-full bg-elevated" />
        </div>
      )
    case 'location':
      return (
        <div className={`${base} flex items-center`}>
          <span className="rounded-full bg-accent-soft px-2 py-1 text-[9px] text-ink">⌖ 坐标</span>
        </div>
      )
    case 'collection':
      return (
        <div className={`${base} flex items-center gap-1`}>
          <span className="h-9 flex-1 rounded bg-accent-soft" />
          <span className="h-9 flex-1 rounded bg-elevated" />
          <span className="h-9 flex-1 rounded bg-accent-soft" />
        </div>
      )
    case 'stats':
      return (
        <div className={base}>
          <span className="block text-xl font-bold leading-none text-ink">12</span>
          <span className="mt-1.5 block h-0.5 w-6 rounded bg-accent" />
        </div>
      )
    case 'progress':
      return (
        <div className={`${base} flex flex-col justify-center gap-1.5`}>
          <span className="block h-2.5 w-full overflow-hidden rounded-full bg-elevated">
            <span className="block h-full w-2/3 rounded-full bg-accent" />
          </span>
          <span className="text-[9px] text-ink-soft">65%</span>
        </div>
      )
    case 'status':
      return (
        <div className={`${base} flex items-center gap-1.5`}>
          <span className="h-2.5 w-2.5 flex-none rounded-full bg-accent" />
          <span className="text-[9px] text-ink">正在开发</span>
        </div>
      )
    case 'timeline':
      return (
        <div className={`${base} flex flex-col justify-center gap-1.5 pl-1`}>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 flex-none rounded-full bg-accent" />
              <span className="h-1.5 flex-1 rounded bg-elevated" />
            </div>
          ))}
        </div>
      )
    case 'quote':
      return (
        <div className={`${base} flex items-center gap-1.5`}>
          <span className="h-full w-1 flex-none rounded bg-accent" />
          <span className="text-2xl leading-none text-ink-muted">"</span>
        </div>
      )
    case 'image':
      return (
        <div className={`${base} flex items-center gap-2`}>
          <span className="h-8 w-8 flex-none rounded-full bg-elevated ring-2 ring-accent" />
          <div className="flex flex-1 flex-col gap-1">
            <span className="h-1.5 w-2/3 rounded bg-line" />
            <span className="h-1.5 w-1/2 rounded bg-line" />
          </div>
        </div>
      )
    case 'travel-map':
      return (
        <div className={`${base} flex items-center justify-around`}>
          <span className="absolute left-4 right-4 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-line-strong" />
          {[0, 1, 2].map((node) => (
            <span key={node} className="relative h-2.5 w-2.5 rounded-full border-2 border-accent bg-surface" />
          ))}
        </div>
      )
    case 'calendar':
      return (
        <div className={`${base} grid grid-cols-7 items-center justify-items-center gap-0.5`}>
          {Array.from({ length: 14 }, (_, i) => (
            <span
              key={i}
              className={`flex h-3 w-3 items-center justify-center rounded-full text-[6px] ${
                i === 9 ? 'bg-accent text-accent-ink' : 'text-ink-muted'
              }`}
            >
              {i + 1}
            </span>
          ))}
        </div>
      )
    case 'clock':
      return (
        <div className={`${base} flex items-center justify-center`}>
          <span className="relative h-9 w-9 rounded-full border-2 border-line-strong">
            <span className="absolute left-1/2 top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-full origin-bottom rounded bg-ink" style={{ transform: 'translateX(-50%) rotate(35deg)', transformOrigin: 'bottom center' }} />
            <span className="absolute left-1/2 top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-full origin-bottom rounded bg-accent" style={{ transform: 'translateX(-50%) rotate(120deg)', transformOrigin: 'bottom center' }} />
          </span>
        </div>
      )
    case 'note':
    default:
      return (
        <div className={`${base} flex items-center gap-1.5`}>
          <span className="h-full w-1 flex-none rounded bg-accent" />
          <div className="flex flex-1 flex-col gap-1">
            <span className="h-1.5 w-3/4 rounded bg-line" />
            <span className="h-1.5 w-1/2 rounded bg-line" />
          </div>
        </div>
      )
  }
}

const TEMPLATE_OPTIONS: { kind: Exclude<ContentKind, 'profile'>; templateId: string; title: string; detail: string }[] = [
  { kind: 'project', templateId: 'standard', title: '项目 · 标准信息卡', detail: '标题、图片、技术栈与亮点' },
  { kind: 'project', templateId: 'showcase', title: '项目 · 展示卡', detail: '更强调配图和项目标题' },
  { kind: 'project', templateId: 'brief', title: '项目 · 极简摘要', detail: '适合链接、实验或短项目' },
  { kind: 'education', templateId: 'standard', title: '教育 · 经历卡', detail: '学校、阶段、方向与说明' },
  { kind: 'education', templateId: 'timeline', title: '教育 · 时间线', detail: '突出学年、阶段与成果' },
  { kind: 'experience', templateId: 'standard', title: '经历 · 职业卡', detail: '公司、周期、岗位与职责' },
  { kind: 'experience', templateId: 'case-study', title: '经历 · 重点案例', detail: '突出职责和一项代表成果' },
]

/** 右侧是素材库；双击模块后的编辑浮层锚在模块旁，且会跟随移动。 */
export default function ModuleEditorPanel({
  activeLabel,
  activeModule,
  activeAnchor,
  travelRoute,
  accentColor,
  surfaceMode,
  surfaceAppearance,
  trash,
  labelForModule,
  onRecycleActive,
  onTravelChange,
  onAccentColorChange,
  onSurfaceModeChange,
  onSurfaceAppearanceChange,
  onAddModule,
  onRestore,
  onDeleteForever,
}: ModuleEditorPanelProps) {
  // 素材库默认收起（第十九轮）：平时不需要新增模块时，它是一个常驻贴在
  // 右侧的大方块，纯占地方——只留一个小标签，点了才展开。纯展示状态，
  // 不需要提升到 App.tsx，也不用持久化，每次进 /edit 都从收起状态开始。
  const [isLibraryOpen, setIsLibraryOpen] = useState(false)
  const panelWidth = 336
  const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight
  // "新增与回收"素材库固定挂在右侧（right-4 + w-[min(22rem,...)]），展开时
  // 大约占掉右边 368px。之前这里只跟纯视口宽度比较，模块靠近右侧时算出来的
  // "正在编辑"浮层会直接叠在素材库上面——浮层是后挂载的 DOM，会盖住底下
  // 的按钮，双击右侧模块之后就点不到小组件库了（验证时实测触发过）。这里
  // 把素材库预留的宽度也算进"安全区"，浮层永远不会跟它重叠；收起状态下
  // 只剩一个窄标签，安全区跟着收窄，浮层能用的空间也更大。
  const LIBRARY_PANEL_RESERVED = isLibraryOpen ? 368 : 56
  const librarySafeRight = Math.max(panelWidth + 24, viewportWidth - LIBRARY_PANEL_RESERVED)
  const left = activeAnchor
    ? Math.min(
        activeAnchor.right + panelWidth + 16 <= librarySafeRight
          ? activeAnchor.right + 12
          : Math.max(12, activeAnchor.left - panelWidth - 12),
        librarySafeRight - panelWidth - 12,
      )
    : 12
  const top = activeAnchor ? Math.min(Math.max(12, activeAnchor.top), Math.max(12, viewportHeight - 420)) : 12
  const beginDrag = (event: React.DragEvent<HTMLButtonElement>, kind: Exclude<ContentKind, 'profile'>, templateId: string) => {
    event.dataTransfer.effectAllowed = 'copy'
    event.dataTransfer.setData('application/x-portfolio-module', JSON.stringify({ kind, templateId }))
  }

  return (
    <>
      {activeModule && activeAnchor && (
        <aside className="fixed z-40 flex max-h-[min(68dvh,420px)] w-[21rem] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl" style={{ left, top }} aria-label="当前模块编辑器">
          <div className="flex-none border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">正在编辑</p>
            <p className="mt-1 truncate text-xs text-ink-soft">{activeLabel}</p>
          </div>
          <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3">
            <p className="text-xs leading-relaxed text-ink-soft">拖顶部 ⠿ 移动模块，拖右下蓝角缩放。双击其它模块可切换编辑对象。</p>
            <div id="module-editor-tools" className="space-y-2" />
            {travelRoute && (
              <section className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-semibold text-ink">航迹数据</p>
                <label className="block text-xs text-ink-soft">路线（用 → 分隔）
                  <input value={travelRoute.route} onChange={(event) => onTravelChange('route', event.target.value)} className="mt-1 w-full rounded border border-line bg-surface px-2 py-1.5 text-xs text-ink" />
                </label>
                <label className="block text-xs text-ink-soft">已去过地点（用顿号或逗号分隔）
                  <textarea value={travelRoute.visited} onChange={(event) => onTravelChange('visited', event.target.value)} className="mt-1 min-h-[62px] w-full resize-y rounded border border-line bg-surface px-2 py-1.5 text-xs text-ink" />
                </label>
              </section>
            )}
            {accentColor && (
              <section className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-semibold text-ink">外观颜色</p>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor.color ?? '#3b82f6'}
                    onChange={(event) => onAccentColorChange(event.target.value)}
                    aria-label="选择强调色"
                    className="h-8 w-12 cursor-pointer rounded border border-line bg-surface p-0.5"
                  />
                  <span className="flex-1 text-xs text-ink-soft">{accentColor.color ?? '跟随主题'}</span>
                  {accentColor.color && (
                    <button
                      type="button"
                      onClick={() => onAccentColorChange('')}
                      className="rounded border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-elevated"
                    >
                      跟随主题
                    </button>
                  )}
                </div>
              </section>
            )}
            {surfaceMode && (
              <section className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-semibold text-ink">组件背景</p>
                <p className="text-xs leading-relaxed text-ink-soft">只影响当前模块；项目卡片保留实体信息卡样式。</p>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['transparent', '完全透明'],
                    ['glass', '毛玻璃'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={surfaceMode === mode}
                      onClick={() => onSurfaceModeChange(mode)}
                      className={`min-h-[36px] rounded border px-2 text-xs transition-colors ${
                        surfaceMode === mode
                          ? 'border-accent bg-accent-soft text-ink'
                          : 'border-line text-ink-soft hover:bg-elevated'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {surfaceMode === 'glass' && (
                  <div className="space-y-2 rounded border border-line bg-elevated/50 p-2">
                    <p className="text-[11px] leading-relaxed text-ink-soft">当前模块单独调整；不设置时继承“更换背景”中的全局默认。</p>
                    <label className="flex items-center gap-2 text-xs text-ink-soft">
                      <span className="flex-none">不透明度</span>
                      <input
                        type="range"
                        min={0.3}
                        max={1}
                        step={0.05}
                        value={surfaceAppearance?.opacity ?? 0.55}
                        onChange={(event) => onSurfaceAppearanceChange({ ...(surfaceAppearance ?? {}), opacity: Number(event.target.value) })}
                        className="min-w-0 flex-1 accent-[var(--accent)]"
                      />
                      <span className="w-8 flex-none text-right tabular-nums">{Math.round((surfaceAppearance?.opacity ?? 0.55) * 100)}%</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-ink-soft">
                      <span className="flex-none">模糊</span>
                      <input
                        type="range"
                        min={0}
                        max={20}
                        step={1}
                        value={surfaceAppearance?.blur ?? 8}
                        onChange={(event) => onSurfaceAppearanceChange({ ...(surfaceAppearance ?? {}), blur: Number(event.target.value) })}
                        className="min-w-0 flex-1 accent-[var(--accent)]"
                      />
                      <span className="w-8 flex-none text-right tabular-nums">{surfaceAppearance?.blur ?? 8}px</span>
                    </label>
                    {(surfaceAppearance?.opacity !== undefined || surfaceAppearance?.blur !== undefined) && (
                      <button type="button" onClick={() => onSurfaceAppearanceChange(null)} className="text-[11px] text-ink-soft underline underline-offset-2 hover:text-ink">
                        使用全局默认
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
            <button type="button" onClick={onRecycleActive} className="min-h-[40px] w-full rounded border border-danger px-3 py-2 text-sm text-danger hover:bg-danger-soft">移到回收箱</button>
          </div>
        </aside>
      )}

      {isLibraryOpen ? (
      <aside className="fixed right-4 top-24 z-30 flex max-h-[min(82dvh,760px)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
        <div className="flex-none border-b border-line px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-ink">新增与回收</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">拖一张卡到画板空白处新增；双击已有模块打开它自己的编辑器。</p>
            </div>
            <button
              type="button"
              onClick={() => setIsLibraryOpen(false)}
              aria-label="收起新增与回收面板"
              title="收起"
              className="flex h-7 w-7 flex-none items-center justify-center rounded border border-line text-ink-soft hover:bg-elevated hover:text-ink"
            >
              ×
            </button>
          </div>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 py-3">
          <section>
            <h2 className="mb-2 text-xs font-semibold text-ink-soft">新增模块</h2>
            <div className="space-y-2">
              {TEMPLATE_OPTIONS.map((option) => (
                <button key={`${option.kind}:${option.templateId}`} type="button" draggable onDragStart={(event) => beginDrag(event, option.kind, option.templateId)} onDoubleClick={() => onAddModule(option.kind, option.templateId)} className="block min-h-[44px] w-full cursor-grab rounded border border-line px-3 py-2 text-left active:cursor-grabbing hover:bg-elevated">
                  <span className="block text-sm font-medium text-ink">{option.title}</span>
                  <span className="block text-xs text-ink-soft">{option.detail}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="border-t border-line pt-4">
            <h2 className="mb-1 text-xs font-semibold text-ink-soft">小组件库（{WIDGET_TEMPLATES.length}）</h2>
            <p className="mb-2 text-xs leading-relaxed text-ink-muted">拖到画板空白处添加；双击这里也可作为备用新增方式。每张预览就是它在画板上的紧凑样式。</p>
            <div className="grid grid-cols-2 gap-2">
              {WIDGET_TEMPLATES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  draggable
                  onDragStart={(event) => beginDrag(event, 'widget', option.id)}
                  onDoubleClick={() => onAddModule('widget', option.id)}
                  className="cursor-grab rounded border border-line p-1.5 text-left active:cursor-grabbing hover:bg-elevated"
                  title={option.detail}
                >
                  <WidgetPreview id={option.id} />
                  <span className="mt-1.5 block text-xs font-medium text-ink">{option.title}</span>
                  <span className="block truncate text-[10px] leading-snug text-ink-soft">{option.detail}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="border-t border-line pt-4">
            <h2 className="mb-2 text-xs font-semibold text-ink-soft">回收箱（{trash.length}）</h2>
            {trash.length === 0 ? <p className="text-xs text-ink-muted">暂时没有已移除的模块。</p> : (
              <div className="space-y-2">
                {trash.map((module) => (
                  <div key={module.moduleId} className="rounded border border-line bg-elevated p-2">
                    <p className="truncate text-xs text-ink">{labelForModule(module)}</p>
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => onRestore(module.moduleId)} className="min-h-[36px] flex-1 rounded border border-line-strong px-2 text-xs text-ink hover:bg-surface">恢复</button>
                      <button type="button" onClick={() => onDeleteForever(module.moduleId)} className="min-h-[36px] flex-1 rounded border border-danger px-2 text-xs text-danger hover:bg-danger-soft">彻底删除</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
      ) : (
        // 收起状态：只留一个贴边小标签，不常驻占地方，点一下再展开。
        // 回收箱里还有东西时在标签上加个数字提示，避免收起来之后忘了里面
        // 还压着可以恢复的模块。
        <button
          type="button"
          onClick={() => setIsLibraryOpen(true)}
          aria-label={`展开新增与回收面板${trash.length > 0 ? `，回收箱里有 ${trash.length} 个模块` : ''}`}
          title="新增与回收"
          className="fixed right-0 top-24 z-30 flex min-h-[44px] items-center gap-1 rounded-l-lg border border-r-0 border-line bg-surface py-2 pl-3 pr-2 text-xs text-ink-soft shadow-lg hover:bg-elevated hover:text-ink"
        >
          <span className="[writing-mode:vertical-rl]">新增与回收</span>
          {trash.length > 0 && (
            <span className="flex h-4 w-4 flex-none items-center justify-center rounded-full bg-accent text-[10px] leading-none text-accent-ink">
              {trash.length}
            </span>
          )}
        </button>
      )}
    </>
  )
}
