import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Stage, Layer, Group, Text, Rect, Line } from 'react-konva'
import type { DegreeInfo } from '../types'
import { useCanvasColors } from '../canvasTheme'
import { measureTextWidth } from '../textMeasure'

/**
 * "个人信息"模块里的学位信息展示（第十五轮）：一行学位等级标签 + 说明
 * 图标 + 总评分，下面跟一个三年成绩进度条形图。
 *
 * ── 为什么是独立的第二个 Stage，不是塞进 CanvasModule 现有那个 ──────
 *
 * 1. **不是自由编辑内容**。`elements[]` 那套拖拽/缩放/历史栈系统是给用户
 *    自由创作用的；这里的数据来自 `profile.json` 的 `degree` 字段，版式
 *    固定、内容随数据变化，不需要也不应该能被拖拽移动——用户想改内容，
 *    改 JSON，不是在画布里拖字框。跟主 Stage 混在同一个 elements 数组里，
 *    会把"哪些是用户自由内容、哪些是站点固定展示区块"这条边界搅混。
 * 2. **不占用主画布的设计高度**。`CANVAS_DESIGN_WIDTH/HEIGHT`
 *    （src/templates.ts）是四种内容类型共用的一个常量，牵一发动全身——
 *    project/education/experience 的模板都是按这个高度设计的。这个区块
 *    只有"个人信息"模块才有，给它单独的宽高常量，只需要单独调整
 *    `config/layout.json` 里 profile 模块自己的 `h`，不会影响其它模块。
 *
 * 宽度仍然用 440（跟 `CANVAS_DESIGN_WIDTH` 相同的数值，两者概念独立，
 * 不共用同一个常量是因为这个组件不应该反向依赖 templates.ts 的模板系统），
 * 这样跟主画布左右对齐，视觉上像是同一块内容的延续，用的也是外面传进来的
 * 同一个 `scale`（同一个 `container.clientWidth / 440` 的比例），两个
 * Stage 缩放步调一致。
 *
 * ── 图标 tooltip：为什么是 DOM 悬浮层，不是 Konva 节点自带交互 ──────
 *
 * 主 Stage 在访客模式下整体 `listening={false}`（CanvasModule.tsx 里有
 * 说明：避免触屏纵向滚动被 canvas 吃掉，也避免访客误触发任何编辑交互）。
 * 这个区块的 Stage 同样 `listening={false}`，图标本身画成 Konva Text
 * 纯装饰，真正的悬停/点击交互靠叠在它正上方的一个透明 `<button>`——
 * 定位坐标沿用跟 Stage 相同的设计坐标系（外层容器已经整体
 * `transform: scale()` 过，1:1 对齐，不需要换算，跟 TextEditOverlay.tsx
 * 用的是同一套办法）。
 *
 * tooltip 气泡本身 `createPortal` 到 `<body>`，不是就地渲染：模块卡片
 * （`.module-card`）在透明度功能打开时会挂 `backdrop-filter`，这会让
 * 子孙元素里的 `position: fixed` 改为相对它定位、还会被它的
 * `overflow: hidden` 裁掉——跟 `ModalShell.tsx` 顶部注释描述的是同一类
 * 问题，portal 到 body 是这个代码库里对这类问题的统一解法。
 */

export const DEGREE_SECTION_WIDTH = 440
export const DEGREE_SECTION_HEIGHT = 190

const MARGIN = 20
const CONTENT_WIDTH = DEGREE_SECTION_WIDTH - MARGIN * 2

const BADGE_Y = 8
const BADGE_FONT_SIZE = 13
const OVERALL_FONT_SIZE = 11
const ICON_FONT_SIZE = 13
/** 信息图标的 DOM 命中区域边长（设计坐标系像素），比视觉字形本身大一圈，
 *  缩放到手机宽度后也还能点/戳得到 */
const ICON_HIT_SIZE = 24

const CHART_TOP = 36
const VALUE_LABEL_HEIGHT = 16
const BAR_MAX_HEIGHT = 62
const BAR_GAP = 20
const YEAR_LABEL_GAP = 6
const YEAR_LABEL_FONT_SIZE = 10
/** 柱子顶端到百分比数字之间的垂直间距 */
const VALUE_LABEL_OFFSET = 15

const BASELINE_Y = CHART_TOP + VALUE_LABEL_HEIGHT + BAR_MAX_HEIGHT

const CAPTION_Y = BASELINE_Y + YEAR_LABEL_GAP + YEAR_LABEL_FONT_SIZE + 14
const CAPTION_FONT_SIZE = 11

/** 柱子从 0 长到目标值的动画时长（ms），缓动用三次方 ease-out——增长
 *  后期明显减速，不是匀速直线 */
const ANIMATION_DURATION = 800
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

interface DegreeSectionProps {
  degree: DegreeInfo
  /** 跟主画布共用的整体缩放比例（容器宽度 / 设计宽度，封顶 1） */
  scale: number
}

export default function DegreeSection({ degree, scale }: DegreeSectionProps) {
  const colors = useCanvasColors()
  const wrapperRef = useRef<HTMLDivElement>(null)

  /**
   * 滚动触发一次性动画：进入可视区域（30% 可见即算）就播放，播放过的
   * 不会因为再次滚入而重播——`triggered` 只会 false -> true 一次，
   * IntersectionObserver 命中后立刻 disconnect，之后即使这块区域反复进出
   * 视口也不会再收到通知。
   */
  const [triggered, setTriggered] = useState(false)
  useEffect(() => {
    if (triggered) return
    const el = wrapperRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      // 老浏览器没有 IntersectionObserver：放弃"滚入才播放"这个效果，
      // 直接显示最终状态，比什么都不显示更好（跟 ProjectImage.tsx 的
      // 懒加载占位同一个降级思路）
      setTriggered(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setTriggered(true)
          io.disconnect()
        }
      },
      { threshold: 0.3 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [triggered])

  const [progress, setProgress] = useState(0)
  useEffect(() => {
    if (!triggered) return
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      setProgress(1)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ANIMATION_DURATION)
      setProgress(easeOutCubic(t))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [triggered])

  // 学位标签这一行是"标签 + 图标 + 总分"横排接龙，图标和总分的起始 x 坐标
  // 要跟着标签实际渲染宽度走，量出来的宽度用的字体（Arial）要跟 Konva
  // Text 没显式设置 fontFamily 时的默认字体一致，见 src/textMeasure.ts
  const levelLabelWidth = measureTextWidth(degree.levelLabel, BADGE_FONT_SIZE, true)
  const iconWidth = measureTextWidth('ⓘ', ICON_FONT_SIZE)
  const iconX = MARGIN + levelLabelWidth + 8
  const overallX = iconX + iconWidth + 10

  const barCount = degree.scoreHistory.length
  const barWidth = (CONTENT_WIDTH - BAR_GAP * (barCount - 1)) / barCount
  const barX = (index: number) => MARGIN + index * (barWidth + BAR_GAP)
  // 分母固定用 100（百分制满分），不用数据里的最大值归一化——这张图表要
  // 传达的是"离满分/离一等学位线还有多远"，如果三个数字本身都偏高，用
  // 数据最大值当分母会把柱子拉得跟满分一样高，制造虚假的印象
  const barHeight = (percentage: number) => (percentage / 100) * BAR_MAX_HEIGHT * progress
  const thresholdY = BASELINE_Y - (degree.honoursThreshold / 100) * BAR_MAX_HEIGHT

  const [tooltipOpen, setTooltipOpen] = useState(false)
  const iconButtonRef = useRef<HTMLButtonElement>(null)

  return (
    <div
      ref={wrapperRef}
      className="relative w-full min-w-0 flex-none"
      style={{
        height: DEGREE_SECTION_HEIGHT * scale,
        // 跟主画布同一个道理：访客手指落在这块区域上下滑必须能带动整页滚动，
        // 不能被这里当成横向/自由手势吃掉
        touchAction: 'pan-y',
      }}
    >
      {/* 这一整块是 Konva 画出来的位图，读屏软件看到的是空白——跟
          CanvasModule.tsx 里 elements[] 那段 sr-only 文字替代同一个道理，
          按视觉阅读顺序（标签 -> 总分 -> 图表数据 -> 分数线 -> 说明）拼一段
          文字替代。图标的说明文字通过它自己的 aria-label 单独暴露，不重复
          放进这里 */}
      <div className="sr-only">
        {[
          degree.levelLabel,
          degree.overallLabel,
          degree.scoreHistory.map((p) => `${p.year} ${p.percentage.toFixed(1)}%`).join('，'),
          `${degree.thresholdLabel}：${degree.honoursThreshold}%`,
          degree.summary,
        ]
          .filter(Boolean)
          .join('。')}
      </div>
      <div
        className="absolute left-0 top-0"
        style={{
          width: DEGREE_SECTION_WIDTH,
          height: DEGREE_SECTION_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <Stage width={DEGREE_SECTION_WIDTH} height={DEGREE_SECTION_HEIGHT} listening={false}>
          <Layer>
            {/* 学位标签行 */}
            <Text
              x={MARGIN}
              y={BADGE_Y}
              text={degree.levelLabel}
              fontSize={BADGE_FONT_SIZE}
              fontStyle="bold"
              fill={colors.textDefault}
            />
            <Text x={iconX} y={BADGE_Y} text="ⓘ" fontSize={ICON_FONT_SIZE} fill={colors.chartAccent} />
            <Text
              x={overallX}
              y={BADGE_Y + 1}
              text={degree.overallLabel}
              fontSize={OVERALL_FONT_SIZE}
              fill={colors.textSecondary}
            />

            {/* 一等学位分数线：先画虚线，柱子后画，柱子超过分数线的部分
                会自然盖在虚线上方，是常见图表画法，不需要额外裁切逻辑。
                第三十一轮加粗到 2px、label 换成加粗的主文字色——分数线是
                这张图表的判断基准，视觉上要比柱子本身更"钉"得住，不能被
                两侧同样用了强调色的柱子抢戏 */}
            <Line
              points={[MARGIN, thresholdY, MARGIN + CONTENT_WIDTH, thresholdY]}
              stroke={colors.textSecondary}
              strokeWidth={2}
              dash={[5, 3]}
              listening={false}
            />
            <Text
              x={MARGIN}
              y={thresholdY - 15}
              text={degree.thresholdLabel}
              fontSize={11}
              fontStyle="bold"
              fill={colors.textDefault}
            />

            {degree.scoreHistory.map((point, index) => {
              const height = barHeight(point.percentage)
              const x = barX(index)
              const y = BASELINE_Y - height
              // 第三十一轮：柱子颜色按"是否过一等学位线"分两档，不再统一用
              // 强调色——未过线（第一年 54.0%）用次要文字色画成偏暗/中性的
              // 柱子，过线的年份才用强调色，颜色本身就在传达"过没过线"这个
              // 判断，不需要盯着分数线对比才看得出来
              const crossedThreshold = point.percentage >= degree.honoursThreshold
              return (
                <Group key={`${point.year}-${index}`}>
                  <Rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={height}
                    fill={crossedThreshold ? colors.chartAccent : colors.textSecondary}
                    cornerRadius={[3, 3, 0, 0]}
                  />
                  <Text
                    x={x}
                    y={Math.max(0, y - VALUE_LABEL_OFFSET)}
                    width={barWidth}
                    align="center"
                    text={`${point.percentage.toFixed(1)}%`}
                    fontSize={11}
                    fontStyle="bold"
                    fill={colors.textDefault}
                  />
                  <Text
                    x={x}
                    y={BASELINE_Y + YEAR_LABEL_GAP}
                    width={barWidth}
                    align="center"
                    text={point.year}
                    fontSize={YEAR_LABEL_FONT_SIZE}
                    fill={colors.textSecondary}
                  />
                </Group>
              )
            })}

            {/* 图表下方一句话说明 */}
            <Text
              x={MARGIN}
              y={CAPTION_Y}
              width={CONTENT_WIDTH}
              text={degree.summary}
              fontSize={CAPTION_FONT_SIZE}
              lineHeight={1.5}
              wrap="word"
              fill={colors.textSecondary}
            />
          </Layer>
        </Stage>

        {/* 信息图标的真正命中区域，见文件顶部注释 */}
        <button
          ref={iconButtonRef}
          type="button"
          aria-label={`${degree.levelLabel}说明`}
          aria-expanded={tooltipOpen}
          onMouseEnter={() => setTooltipOpen(true)}
          onMouseLeave={() => setTooltipOpen(false)}
          onClick={() => setTooltipOpen((open) => !open)}
          className="absolute cursor-help rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
          style={{
            left: iconX + iconWidth / 2 - ICON_HIT_SIZE / 2,
            top: BADGE_Y + ICON_FONT_SIZE / 2 - ICON_HIT_SIZE / 2,
            width: ICON_HIT_SIZE,
            height: ICON_HIT_SIZE,
          }}
        />
      </div>

      {tooltipOpen && (
        <DegreeTooltip anchorRef={iconButtonRef} text={degree.tooltip} onClose={() => setTooltipOpen(false)} />
      )}
    </div>
  )
}

/** tooltip 气泡估算宽度（px），用来在打开时算水平居中位置、判断要不要
 *  贴边收窄——实际渲染宽度由 CSS 的 max-width 兜底，这里只是定位用的估值 */
const TOOLTIP_WIDTH = 260

function DegreeTooltip({
  anchorRef,
  text,
  onClose,
}: {
  anchorRef: React.RefObject<HTMLButtonElement>
  text: string
  onClose: () => void
}) {
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  // 用视口坐标算位置，而不是设计坐标——气泡 portal 到 body 之后完全脱离了
  // 画布的 scale 变换，必须用 getBoundingClientRect() 这种"实际屏幕像素"
  // 的量法，跟 ModalShell 系的弹层是同一个思路（只是这里不需要遮罩层）
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    let left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2
    left = Math.max(8, Math.min(left, window.innerWidth - TOOLTIP_WIDTH - 8))
    setPos({ left, top: rect.bottom + 8 })
  }, [anchorRef])

  // 点击气泡和触发按钮以外的地方、按 Esc、或者滚动页面都关闭——滚动不
  // 重新定位（这只是个轻量提示气泡，不值得为跟手滚动加监听重算位置），
  // 直接关掉比让它悬在错误位置更简单可靠
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target
      if (!(target instanceof Node)) return
      if (tooltipRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      onClose()
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', onClose, { passive: true, capture: true })
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', onClose, { capture: true })
    }
  }, [anchorRef, onClose])

  if (!pos) return null

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      style={{ left: pos.left, top: pos.top, maxWidth: TOOLTIP_WIDTH }}
      className="fixed z-50 rounded-lg border border-line bg-elevated px-3 py-2 text-xs leading-relaxed text-ink shadow-lg"
    >
      {text}
    </div>,
    document.body,
  )
}
