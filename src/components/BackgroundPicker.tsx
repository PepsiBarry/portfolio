import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { processImageFile, formatBytes } from '../imageProcessing'
import { processBackgroundMediaFile } from '../backgroundMedia'
import { ANIMATED_BACKGROUND_PRESETS } from '../backgroundPresets'
import { PopoverShell } from './ModalShell'
import type { UnsplashPhoto } from '../unsplash'
import type { UnsplashFavorite } from '../unsplashFavorites'

/**
 * 裁切面板和在线图库这两块都懒加载（第七轮）：它们只有在用户真的点进
 * "图片 -> 上传"或"图库"tab 时才需要，而绝大多数访问者根本不会打开编辑
 * 模式，更不会走到这两步。放进主包等于让每个访客都为两个他们用不到的
 * 功能付下载和解析的代价。
 */
const ImageCropModal = lazy(() => import('./ImageCropModal'))
const UnsplashPanel = lazy(() => import('./UnsplashPanel'))
import { DEFAULT_PHOTO_DIM, moduleOpacityFloor, type ModuleAppearance, type ProfileBackground } from '../types'

/**
 * "更换背景"面板：编辑模式下点击顶部"更换背景"按钮弹出。五种背景类型
 * 分 5 个 tab 展示（纯色 / 图片 / 动画 / 视频 / 图库），不挤成一坨——每种
 * 类型的可选项数量、交互方式都不一样（点选色块 / 上传+裁切 / 点选预设 /
 * 上传文件 / 在线搜索），放进各自的 tab 里比一次性全部平铺更清楚。
 *
 * 没有做"点击面板外关闭"，只给了一个明确的"关闭"按钮——不需要额外的
 * document 级点击监听，面板本身内容也不算多，够用。
 *
 * 外壳用共用的 PopoverShell（第一轮）：原来是自己写的一个 `absolute` div，
 * 没有任何高度上限，窄屏或矮窗口下"动画"tab 那一格 6 个预设会直接顶出屏幕
 * 底部、又滚不动，跟裁切面板底部按钮被截断是同一类问题。换成 PopoverShell
 * 之后头部固定、内容区自己滚、高度上限由 .popover-panel 统一管。
 */

/** 8 个预设背景色，覆盖浅色/深色/几个常见强调色，不做完整调色板 */
const PRESET_COLORS = [
  '#ffffff',
  '#f5f5f5',
  '#0f172a',
  '#1e3a8a',
  '#166534',
  '#7c2d12',
  '#581c87',
  '#fef3c7',
]

type Tab = 'color' | 'image' | 'animated' | 'video' | 'unsplash'

const TABS: { id: Tab; label: string }[] = [
  { id: 'color', label: '纯色' },
  { id: 'image', label: '图片' },
  { id: 'animated', label: '动画' },
  { id: 'video', label: '视频' },
  { id: 'unsplash', label: '图库' },
]

interface BackgroundPickerProps {
  background: ProfileBackground
  onChange: (background: ProfileBackground) => void
  /** 模块卡片透明度/毛玻璃设置（全局外观，不属于任何一种背景类型） */
  appearance: ModuleAppearance
  onAppearanceChange: (appearance: ModuleAppearance) => void
  isModuleSelectionMode: boolean
  selectedModuleCount: number
  onToggleModuleSelectionMode: () => void
  onClearModuleSelection: () => void
  onApplySelectedSurfaceMode: (mode: 'glass' | 'transparent') => void
  /** 玻璃变色控件是否可用：要求当前命中的第一个选中目标已经是 glass 模式。 */
  isGlassTintEnabled: boolean
  /** 当前命中目标的玻璃色相；undefined 表示跟随主题的中性玻璃。 */
  glassTint: string | undefined
  onGlassTintChange: (tint: string | undefined) => void
  /** 批量把所选模块/标题栏的文字颜色统一设成一个值；undefined 是批量恢复跟随主题。 */
  onApplyBatchTextColor: (color: string | undefined) => void
  /** "查看项目详情→"这类按钮的全站统一强调色；undefined 跟随 --accent-soft-bg。 */
  ctaColor: string | undefined
  onCtaColorChange: (color: string | undefined) => void
  /** 壁纸收藏（App 持有），透传给 UnsplashPanel */
  favorites: UnsplashFavorite[]
  onToggleFavorite: (photo: UnsplashPhoto) => void
  onRemoveFavorite: (id: string) => void
  onSelectFavorite: (favorite: UnsplashFavorite) => void
  favoriteNotice: string | null
  onDismissFavoriteNotice: () => void
  onClose: () => void
}

export default function BackgroundPicker({
  background,
  onChange,
  appearance,
  onAppearanceChange,
  isModuleSelectionMode,
  selectedModuleCount,
  onToggleModuleSelectionMode,
  onClearModuleSelection,
  onApplySelectedSurfaceMode,
  isGlassTintEnabled,
  glassTint,
  onGlassTintChange,
  onApplyBatchTextColor,
  ctaColor,
  onCtaColorChange,
  favorites,
  onToggleFavorite,
  onRemoveFavorite,
  onSelectFavorite,
  favoriteNotice,
  onDismissFavoriteNotice,
  onClose,
}: BackgroundPickerProps) {
  // 打开面板时默认停在跟当前背景类型一致的 tab，而不是总是回到"纯色"——
  // 用户来"换背景"多半是想在自己当前用的这一类里继续挑，不用每次都重选 tab。
  // "跟随主题"没有自己的 tab（它是"纯色"tab 里的第一个选项），所以映射到 color
  // 下限按当前主题取：浅色主题需要更高的底色不透明度才能保证深色文字可读
  const opacityFloor = moduleOpacityFloor(document.documentElement.dataset.theme)
  const [tab, setTab] = useState<Tab>(background.type === 'theme' ? 'color' : background.type)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  // 跟 CanvasModule 的图片元素共用同一个裁切面板组件（src/components/ImageCropModal.tsx），
  // 不重复实现；背景图选完先裁切，确认之后才真正写进 background
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [videoError, setVideoError] = useState<string | null>(null)
  // 压缩前后对比提示，跟 CanvasModule 的 compressionToast 是同一个模式
  const [compressionToast, setCompressionToast] = useState<string | null>(null)
  const compressionToastTimeoutRef = useRef<number | undefined>(undefined)
  useEffect(() => {
    return () => window.clearTimeout(compressionToastTimeoutRef.current)
  }, [])

  const applyBackgroundImage = (file: File) => {
    // 复用画布图片元素同一套压缩逻辑：校验大小、等比缩放。背景图不管是否
    // 裁切过都按 'canvas' 用途处理（保留 1200px 上限），跟头像/裁切小图
    // 的 'thumbnail' 用途区分开——背景要铺满整个页面，分辨率太低会糊，
    // 不像头像那样显示尺寸本来就小（第五轮）。GIF 会在内部被识别出来
    // 跳过压缩，原样保留动画
    processImageFile(file, 'canvas')
      .then(({ dataUrl, originalBytes, compressedBytes }) => {
        onChange({ type: 'image', value: dataUrl })
        if (compressedBytes < originalBytes) {
          setCompressionToast(`已优化：${formatBytes(originalBytes)} → ${formatBytes(compressedBytes)}`)
          window.clearTimeout(compressionToastTimeoutRef.current)
          compressionToastTimeoutRef.current = window.setTimeout(() => setCompressionToast(null), 3000)
        }
      })
      .catch((err) => {
        console.warn('[BackgroundPicker] 背景图片处理失败:', err)
        window.alert(err instanceof Error && err.message ? err.message : '背景图片处理失败，请换一张图片试试。')
      })
  }

  const handleImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    // GIF 跳过裁切面板，理由同 CanvasModule：裁切面板内部靠 canvas 画最终结果，
    // 会跟压缩流程一样把动画拍扁成静止的一帧，必须在选择的那一刻就绕开
    if (file.type === 'image/gif') {
      applyBackgroundImage(file)
      return
    }
    setCropFile(file)
  }

  const handleCropConfirm = (croppedFile: File) => {
    setCropFile(null)
    applyBackgroundImage(croppedFile)
  }

  const handleVideoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setVideoError(null)
    processBackgroundMediaFile(file)
      .then((dataUrl) => onChange({ type: 'video', value: dataUrl }))
      .catch((err) => {
        console.warn('[BackgroundPicker] 背景视频处理失败:', err)
        setVideoError(err instanceof Error && err.message ? err.message : '视频处理失败，请换一个文件试试。')
      })
  }

  return (
    <PopoverShell title="更换背景" onClose={onClose} widthClass="w-80">
      {/* min-h-[44px]：触屏最小可点击尺寸（UX_REVIEW.md F7） */}
      <div className="mb-3 flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] flex-1 border-b-2 px-2 py-1.5 text-xs ${
              tab === t.id ? 'border-accent font-medium text-accent' : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/*
        模块透明度放在"更换背景"面板里而不是顶部工具栏：它唯一的用途就是
        "让背景透过卡片显示"，脱离背景单独调没有意义；跟背景放在一起，
        用户调完背景顺手就能调透明度，看到的是同一块预览区域。

        放在 tab 之上、对所有 tab 都可见——它不属于任何一种背景类型。
      */}
      <div className="mb-3 space-y-1.5 border-b border-line pb-3">
        <div className="rounded border border-line bg-elevated/80 p-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-ink">模块毛玻璃</p>
              <p className="mt-0.5 text-[11px] text-ink-soft">已选择 {selectedModuleCount} 个模块</p>
            </div>
            <button
              type="button"
              aria-pressed={isModuleSelectionMode}
              onClick={onToggleModuleSelectionMode}
              className={`min-h-9 rounded border px-3 text-xs ${
                isModuleSelectionMode
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line-strong bg-surface text-ink hover:bg-elevated'
              }`}
            >
              {isModuleSelectionMode ? '完成选择' : '选择模块'}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
            {isModuleSelectionMode
              ? '现在直接点击画布中的模块或区块标题栏，可连续多选或取消。'
              : '先选择要处理的模块，再统一应用毛玻璃、透明背景和参数。'}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={selectedModuleCount === 0}
              onClick={() => onApplySelectedSurfaceMode('glass')}
              className="min-h-9 rounded border border-accent bg-accent-soft px-1 text-[11px] text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              应用毛玻璃
            </button>
            <button
              type="button"
              disabled={selectedModuleCount === 0}
              onClick={() => onApplySelectedSurfaceMode('transparent')}
              className="min-h-9 rounded border border-line-strong bg-surface px-1 text-[11px] text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              设为透明
            </button>
            <button
              type="button"
              disabled={selectedModuleCount === 0}
              onClick={onClearModuleSelection}
              className="min-h-9 rounded border border-line bg-transparent px-1 text-[11px] text-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              清空选择
            </button>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="flex-none">{selectedModuleCount > 0 ? '所选模块不透明度' : '默认玻璃不透明度'}</span>
          <input
            type="range"
            min={opacityFloor}
            max={1}
            step={0.05}
            value={appearance.opacity}
            onChange={(e) => onAppearanceChange({ ...appearance, opacity: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-[var(--accent)]"
            title="作为所有未单独设置的毛玻璃模块默认值；文字和边框始终保持不透明"
          />
          <span className="w-9 flex-none text-right tabular-nums">
            {Math.round(appearance.opacity * 100)}%
          </span>
        </label>
        <label className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="flex-none">{selectedModuleCount > 0 ? '所选模块模糊' : '默认玻璃模糊'}</span>
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={appearance.blur}
            onChange={(e) => onAppearanceChange({ ...appearance, blur: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-[var(--accent)]"
            title="背景越花，模糊调得越大，未单独设置的玻璃模块都会同步变化"
          />
          <span className="w-9 flex-none text-right tabular-nums">{appearance.blur}px</span>
        </label>
        <p className="text-[11px] leading-relaxed text-ink-muted">
          {selectedModuleCount > 0
            ? `滑块会统一写入当前选中的 ${selectedModuleCount} 个模块，并自动开启毛玻璃、实时生效。`
            : '未选择模块时，这两个值只会实时影响已经是毛玻璃模式的模块；对仍是"透明"模式的模块拖动滑杆不会有任何变化——先点上面的"选择模块"选中目标再调，才能立刻看到效果。'}
          当前主题下最低只能调到 {Math.round(opacityFloor * 100)}%，文字和边框始终不透明。
        </p>
        {/* 玻璃变色：只在选中目标已经是玻璃模式时可用——改一块不透明背景的
            色相看不出任何效果，容易让用户以为控件坏了，不如干脆禁用+提示。
            跟不透明度/模糊那两根滑杆不同，这个控件**不会**顺带把目标转成
            glass（见 App.tsx handleGlassTintChange 的注释）。 */}
        <label className={`flex items-center gap-2 text-xs ${isGlassTintEnabled ? 'text-ink-soft' : 'text-ink-muted'}`}>
          <span className="flex-none">玻璃背景色</span>
          <input
            type="color"
            disabled={!isGlassTintEnabled}
            value={glassTint ?? '#8896ab'}
            onChange={(e) => onGlassTintChange(e.target.value)}
            className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            title={isGlassTintEnabled ? '给玻璃底色指定一个色相，不再局限于中性灰半透明' : '先开启毛玻璃才能调玻璃颜色'}
          />
          {isGlassTintEnabled && glassTint && (
            <button
              type="button"
              onClick={() => onGlassTintChange(undefined)}
              className="rounded border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-elevated"
            >
              ↺ 中性玻璃
            </button>
          )}
          {!isGlassTintEnabled && <span className="text-[11px]">先开启毛玻璃</span>}
        </label>
        {/* 批量统一调色：跟"应用毛玻璃/设为透明"同一批选中目标、同一种
            "点一下立即应用到全部所选"的交互，不另建选择流程。只改文字色——
            玻璃底色的批量设置就是上面那个"玻璃背景色"控件本身（它已经是
            批量写入所有选中目标了），这里不重复一个入口。 */}
        <label className={`flex items-center gap-2 text-xs ${selectedModuleCount > 0 ? 'text-ink-soft' : 'text-ink-muted'}`}>
          <span className="flex-none">批量文字色</span>
          <input
            type="color"
            disabled={selectedModuleCount === 0}
            defaultValue="#1f2937"
            onChange={(e) => onApplyBatchTextColor(e.target.value)}
            className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            title={selectedModuleCount > 0 ? '把这个颜色应用到所选模块/标题栏的全部文字' : '先选择模块或标题栏'}
          />
          {selectedModuleCount > 0 && (
            <button
              type="button"
              onClick={() => onApplyBatchTextColor(undefined)}
              className="rounded border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-elevated"
            >
              ↺ 全部跟随主题
            </button>
          )}
          {selectedModuleCount === 0 && <span className="text-[11px]">先选择模块</span>}
        </label>
        {selectedModuleCount > 0 && (
          <p className="text-[11px] leading-relaxed text-ink-muted">
            批量文字色只对已经保存过内容（不是仍在用模板默认内容）的模块生效；标题栏不受此限制。
          </p>
        )}
      </div>

      {/* 按钮统一配色（第二十九轮）：跟上面"模块毛玻璃"同理，属于跟背景
          放在一起顺手调的全局外观设置，不属于任何一个 tab、对所有 tab
          可见。全站所有"查看详情→"入口共用这一个颜色，不是逐个按钮
          单独调——方案取舍见 SESSION_SUMMARY。 */}
      <div className="mb-3 flex items-center gap-2 border-b border-line pb-3 text-xs text-ink-soft">
        <span className="flex-none">详情按钮颜色</span>
        <input
          type="color"
          value={ctaColor ?? '#3b82f6'}
          onChange={(e) => onCtaColorChange(e.target.value)}
          className="h-7 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
          title="全站'查看项目详情→'这类按钮统一使用这个颜色"
        />
        {ctaColor ? (
          <button
            type="button"
            onClick={() => onCtaColorChange(undefined)}
            className="rounded border border-line px-2 py-1 text-[11px] text-ink-soft hover:bg-elevated"
          >
            ↺ 跟随主题
          </button>
        ) : (
          <span className="text-[11px] text-ink-muted">当前跟随主题</span>
        )}
      </div>

      {tab === 'color' && (
        <div className="flex flex-wrap gap-2">
          {/* "跟随主题"排在最前面，是推荐选项也是默认值（第四轮）：选了它
              页面底色才会跟着深/浅色主题切换。下面 8 个固定色块是用户显式
              指定的具体颜色，属于用户内容，**不会**跟着主题反转——这跟
              画布里文字颜色的处理是同一个原则 */}
          <button
            type="button"
            onClick={() => onChange({ type: 'theme', value: '' })}
            title="页面底色跟随深浅色主题自动切换"
            className={`flex h-11 min-w-11 items-center gap-1 rounded border-2 px-2 text-[11px] text-ink ${
              background.type === 'theme' ? 'border-accent' : 'border-line'
            } bg-page`}
          >
            🌗 跟随主题
          </button>
          {/* 选了固定颜色之后给一句明确提示。真机复测踩过这个坑：config 里
              留着早于主题功能的 `#f5f5f5`，切到 dark 模式后卡片全变深色、
              页面底色却还是浅灰，模块间隙全是亮条，看起来像功能坏了。
              固定颜色不跟随主题是有意的（那是用户内容），但**不告诉用户**
              就是设计缺陷——所以这里把代价说清楚 */}
          {background.type === 'color' && (
            <p className="w-full text-[11px] leading-relaxed text-ink-muted">
              固定颜色不会跟随深浅色主题。如果你会用到深色模式，建议选「跟随主题」，
              否则深色模式下页面底色仍是这个颜色。
            </p>
          )}
          {PRESET_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => onChange({ type: 'color', value: color })}
              title={color}
              className={`h-11 w-11 rounded border-2 ${
                background.type === 'color' && background.value === color ? 'border-accent' : 'border-line'
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      )}

      {tab === 'image' && (
        <div>
          <div className="mb-1 text-xs text-ink-soft">静态图片/GIF，铺满页面居中显示</div>
          {compressionToast && <div className="mb-1.5 text-xs text-success">{compressionToast}</div>}
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="min-h-[44px] w-full rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated"
          >
            {background.type === 'image' ? '重新上传图片' : '上传图片'}
          </button>
          <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageSelected} className="hidden" />
        </div>
      )}

      {tab === 'animated' && (
        <div>
          <div className="mb-1.5 text-xs text-ink-soft">代码生成的动画背景，自动遵循系统"减少动态效果"设置</div>
          <div className="grid grid-cols-3 gap-2">
            {ANIMATED_BACKGROUND_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ type: 'animated', value: preset.id })}
                className={`flex min-h-[44px] flex-col items-center gap-1 rounded border-2 p-1 text-[11px] ${
                  background.type === 'animated' && background.value === preset.id
                    ? 'border-accent'
                    : 'border-line hover:border-line-strong'
                }`}
              >
                <span className="h-10 w-full rounded" style={{ background: preset.swatch }} />
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'video' && (
        <div>
          <div className="mb-1 text-xs text-ink-soft">
            上传视频或 GIF 当背景，铺满页面自动循环播放，20MB 以内
          </div>
          {videoError && <div className="mb-1.5 rounded bg-danger-soft px-2 py-1 text-xs text-danger">{videoError}</div>}
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="min-h-[44px] w-full rounded border border-line-strong px-2 py-1 text-xs hover:bg-elevated"
          >
            {background.type === 'video' ? '重新上传视频/GIF' : '上传视频/GIF'}
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*,image/gif"
            onChange={handleVideoSelected}
            className="hidden"
          />
        </div>
      )}

      {tab === 'unsplash' && (
        <>
          {/* 遮罩浓度滑块（第五轮）：选到很亮或很暗的照片时用它保证前景可读。
              只在已经选了 Unsplash 背景时才显示——没选之前调它没有任何反馈 */}
          {background.type === 'unsplash' && background.unsplash && (
            <label className="mb-2 flex items-center gap-2 text-xs text-ink-soft">
              <span className="flex-none">遮罩浓度</span>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={background.unsplash.dim ?? DEFAULT_PHOTO_DIM}
                onChange={(e) =>
                  onChange({
                    ...background,
                    unsplash: { ...background.unsplash!, dim: Number(e.target.value) },
                  })
                }
                className="min-w-0 flex-1 accent-[var(--accent)]"
                title="照片太亮或太暗导致文字不好读时，调大这个值"
              />
              <span className="w-8 flex-none text-right tabular-nums">
                {Math.round((background.unsplash.dim ?? DEFAULT_PHOTO_DIM) * 100)}%
              </span>
            </label>
          )}
          <Suspense fallback={<p className="py-3 text-center text-xs text-ink-soft">正在加载在线图库…</p>}>
          <UnsplashPanel
            favorites={favorites}
            onToggleFavorite={onToggleFavorite}
            onRemoveFavorite={onRemoveFavorite}
            onSelectFavorite={onSelectFavorite}
            favoriteNotice={favoriteNotice}
            onDismissNotice={onDismissFavoriteNotice}
            selectedPhotoId={background.type === 'unsplash' ? background.unsplash?.id : undefined}
            onSelect={(photo) =>
              // 存的是远程 URL 而不是 base64——Unsplash 要求直接 hotlink，
              // 不允许下载转存（见 src/unsplash.ts 顶部注释）
              onChange({
                type: 'unsplash',
                // value 存 regular 地址当兜底；真正显示的尺寸由 rawUrl 按
                // 当前屏幕现拼（见 UnsplashBackground），这样换设备打开时
                // 能重新生成合适的分辨率
                value: photo.regularUrl,
                unsplash: {
                  id: photo.id,
                  rawUrl: photo.rawUrl,
                  thumbUrl: photo.thumbUrl,
                  photographerName: photo.photographerName,
                  photographerUrl: photo.photographerUrl,
                  alt: photo.alt,
                  // 换图时保留用户已经调好的遮罩浓度，没调过就用默认值
                  dim: background.type === 'unsplash' ? background.unsplash?.dim : undefined,
                },
              })
            }
          />
          </Suspense>
        </>
      )}

      {cropFile && (
        <Suspense fallback={null}>
          <ImageCropModal
            file={cropFile}
            defaultShape="rect"
            onCancel={() => setCropFile(null)}
            onConfirm={handleCropConfirm}
          />
        </Suspense>
      )}
    </PopoverShell>
  )
}
