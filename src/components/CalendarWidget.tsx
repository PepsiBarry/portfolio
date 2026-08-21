/**
 * "日历"小组件（第十七轮新增）。
 *
 * 纯展示，不接真实日程数据——只显示当前月份、当前日期高亮，参考用户提供
 * 的截图只借鉴"紧凑月视图"这个结构，配色和交互都是原创，不照抄那张图的
 * 具体 UI（那是另一个网站的资产）。
 *
 * 跟 `TravelRouteWidget.tsx` 同一个技术选型：纯 SVG，不是 Konva——不需要
 * 拖拽/缩放/选中这些自由画布元素才有的能力，直接用 `var()` 引用 CSS 令牌，
 * 不用走 `canvasTheme.ts` 那套手动解析。
 *
 * `accentColor` 是这个小组件实例自己的强调色（今天这一格的高亮色），
 * 用户可以在外置编辑器里调，见 `ModuleEditorPanel.tsx` 的"外观颜色"区块。
 * 不传（`undefined`）就跟随主题的 `--accent`——判断逻辑跟
 * `CanvasElement.color` 是同一个"字段存在与否 = 用户有没有显式指定过"
 * 的模式（见 `canvasTheme.ts` 顶部注释），只是这里不用 Konva 画布那套
 * resolver，直接用 CSS `var()` 做同样的事。
 */

interface CalendarWidgetProps {
  accentColor?: string
  width?: number
  height?: number
}

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六']

/**
 * 内部排版坐标系固定用这个尺寸算——数字、格子、今天圆点的相对位置和
 * 比例都是按这个基准调的。`width`/`height` props 不再喂给这套坐标系，
 * 只控制 `<svg>` 标签本身最终显示多大：`viewBox` 钉死在这个常量上，
 * `width`/`height` 换成外层给的显示尺寸，两者不一致时 SVG 原生的
 * viewBox 缩放（默认 `preserveAspectRatio="xMidYMid meet"`）会把整份
 * 日历（数字、格子、圆点全部一起）等比放大铺满，不是只把外框拉大、
 * 内容还是那么小地晾在中间（第三十一轮，"日历太小"反馈）。
 */
const DESIGN_WIDTH = 200
const DESIGN_HEIGHT = 170

export default function CalendarWidget({ accentColor, width = DESIGN_WIDTH, height = DESIGN_HEIGHT }: CalendarWidgetProps) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const today = now.getDate()

  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const margin = 10
  const gridWidth = DESIGN_WIDTH - margin * 2
  const cellW = gridWidth / 7
  const weekdayY = 40
  const gridTop = 52
  const rowCount = Math.ceil((firstWeekday + daysInMonth) / 7)
  const cellH = Math.min(20, (DESIGN_HEIGHT - gridTop - margin) / rowCount)

  const accent = accentColor || 'var(--accent)'
  const accentText = accentColor ? '#ffffff' : 'var(--accent-text)'

  const cells: { day: number; col: number; row: number }[] = []
  for (let day = 1; day <= daysInMonth; day++) {
    const index = firstWeekday + day - 1
    cells.push({ day, col: index % 7, row: Math.floor(index / 7) })
  }

  return (
    <svg
      viewBox={`0 0 ${DESIGN_WIDTH} ${DESIGN_HEIGHT}`}
      role="img"
      aria-label={`日历：${year} 年 ${month + 1} 月，今天是 ${today} 日`}
      style={{ width, height }}
    >
      <text x={margin} y={22} fontSize="15" fontWeight="700" fill="var(--text-primary)">
        {year}年{month + 1}月
      </text>
      {WEEKDAY_LABELS.map((label, col) => (
        <text
          key={label}
          x={margin + col * cellW + cellW / 2}
          y={weekdayY}
          fontSize="9"
          textAnchor="middle"
          fill="var(--text-secondary)"
        >
          {label}
        </text>
      ))}
      {cells.map(({ day, col, row }) => {
        const cx = margin + col * cellW + cellW / 2
        const cy = gridTop + row * cellH + cellH / 2
        const isToday = day === today
        return (
          <g key={day}>
            {isToday && <circle cx={cx} cy={cy} r={Math.min(cellW, cellH) / 2 - 2} fill={accent} />}
            <text
              x={cx}
              y={cy + 3.5}
              fontSize="10"
              textAnchor="middle"
              fill={isToday ? accentText : 'var(--text-primary)'}
              fontWeight={isToday ? 700 : 400}
            >
              {day}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
