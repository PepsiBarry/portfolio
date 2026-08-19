import { measureTextWidth } from '../textMeasure'

interface TravelRouteWidgetProps {
  routeStops: string[]
  visitedPlaces: string[]
  /** 跟 CanvasModule 传下来的设计画布尺寸保持一致（见 templates.ts 的
   *  WIDGET_TRAVEL_DESIGN_WIDTH/HEIGHT）；给默认值只是方便这个组件被单独
   *  预览/测试时也能渲染出来。 */
  width?: number
  height?: number
}

/**
 * "我的航迹"小组件（第十六轮重做）。
 *
 * 上一版是一张抽象的多边形"大陆轮廓"配散点，用户反馈"抽象、不清楚、观感
 * 不佳"。这个组件的信息本质是**一段路线**（比如"长沙 → 阿联酋 → 英国 →
 * 长沙"），不需要地理还原精度，所以改成时间线的横向变体：一条虚线串起
 * 几个路线节点，每个节点是"图标 + 地点名"，节点之间用飞机图标示意航段。
 *
 * 下半部分保留"已去过的地点"这份数据（原来是地图上的散点），但不再假装
 * 是地理位置——改成跟技能标签/兴趣标签同一套彩色胶囊行的视觉语言，是
 * "足迹标签云"，不是坐标点。
 *
 * 依然是纯 SVG、不加载第三方地图服务、位置/路线都来自内容配置；用户在
 * 外置编辑器改路线后这张 SVG 立即重绘（渲染逻辑本身没变，变的只是画法）。
 * 颜色直接用 CSS 变量——这是普通 SVG/DOM，不是 Konva，`var()` 在这里本来
 * 就能用，不需要走 canvasTheme.ts 那套解析。
 */

/** 少数几个地点给一个更有辨识度的图标（国旗/地标），其余一律用通用地图针，
 *  不追求覆盖每一个可能的地名——这只是个装饰性提示，不是地理数据库。 */
const PLACE_ICON: Record<string, string> = {
  英国: '🇬🇧',
  阿联酋: '🇦🇪',
  马来西亚: '🇲🇾',
  马来西亚吉隆坡: '🇲🇾',
  仙本那: '🇲🇾',
  香港: '🇭🇰',
  澳门: '🇲🇴',
  中国: '🇨🇳',
}

function iconFor(place: string): string {
  const key = place.trim()
  return PLACE_ICON[key] ?? '📍'
}

interface Chip {
  x: number
  y: number
  width: number
  height: number
  text: string
}

/** 足迹标签云的简单流式布局：量出每个标签的实际宽度决定胶囊宽度，超出
 *  maxWidth 换行，超出 maxY 的直接不放（用 remaining 告诉调用方还剩多少
 *  没显示，而不是让 SVG 内容无限往下溢出画布）。 */
function layoutChips(
  items: string[],
  opts: { x: number; y: number; maxWidth: number; maxY: number; fontSize?: number; rowHeight?: number; gapX?: number; gapY?: number },
): { chips: Chip[]; remaining: number } {
  const { x, y, maxWidth, maxY, fontSize = 10, rowHeight = 18, gapX = 6, gapY = 6 } = opts
  let cursorX = x
  let cursorY = y
  const chips: Chip[] = []
  let shown = 0
  for (const text of items) {
    const width = measureTextWidth(text, fontSize) + 14
    if (cursorX !== x && cursorX + width > x + maxWidth) {
      cursorX = x
      cursorY += rowHeight + gapY
    }
    if (cursorY + rowHeight > maxY) break
    chips.push({ x: cursorX, y: cursorY, width, height: rowHeight, text })
    cursorX += width + gapX
    shown++
  }
  return { chips, remaining: items.length - shown }
}

export default function TravelRouteWidget({ routeStops, visitedPlaces, width = 400, height = 140 }: TravelRouteWidgetProps) {
  const margin = 16
  const nodeY = 32
  const usableWidth = width - margin * 2
  const stepX = routeStops.length > 1 ? usableWidth / (routeStops.length - 1) : 0
  const nodeX = (index: number) => margin + (routeStops.length > 1 ? index * stepX : usableWidth / 2)

  const footprintsTop = 66
  const { chips, remaining } = layoutChips(visitedPlaces, {
    x: margin,
    y: footprintsTop,
    maxWidth: usableWidth,
    maxY: height - 8,
    fontSize: 10,
    rowHeight: 18,
  })

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`旅行路线：${routeStops.join(' 到 ')}；已去过 ${visitedPlaces.length} 个地点`}
      style={{ width, height }}
    >
      {routeStops.length > 1 && (
        <line
          x1={nodeX(0)}
          y1={nodeY}
          x2={nodeX(routeStops.length - 1)}
          y2={nodeY}
          stroke="var(--accent)"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinecap="round"
        />
      )}
      {routeStops.map((stop, index) => (
        <g key={`${stop}-${index}`}>
          {index < routeStops.length - 1 && (
            <text x={(nodeX(index) + nodeX(index + 1)) / 2} y={nodeY - 8} fontSize="11" textAnchor="middle" fill="var(--accent)">
              ✈
            </text>
          )}
          <circle cx={nodeX(index)} cy={nodeY} r="11" fill="var(--bg-surface)" stroke="var(--accent)" strokeWidth="2" />
          <text x={nodeX(index)} y={nodeY + 4} fontSize="11" textAnchor="middle">
            {iconFor(stop)}
          </text>
          <text x={nodeX(index)} y={nodeY + 27} fontSize="11" textAnchor="middle" fill="var(--text-primary)">
            {stop}
          </text>
        </g>
      ))}
      {routeStops.length <= 1 && (
        <text x={margin} y={nodeY + 5} fontSize="11" fill="var(--text-secondary)">
          用右侧编辑器填写至少两站，生成路线
        </text>
      )}
      {chips.map((chip, index) => (
        <g key={`${chip.text}-${index}`}>
          <rect
            x={chip.x}
            y={chip.y}
            width={chip.width}
            height={chip.height}
            rx={chip.height / 2}
            fill={index % 2 === 0 ? 'var(--accent-soft-bg)' : 'var(--bg-elevated)'}
          />
          <text x={chip.x + chip.width / 2} y={chip.y + chip.height / 2 + 3.5} fontSize="10" textAnchor="middle" fill="var(--text-primary)">
            {chip.text}
          </text>
        </g>
      ))}
      {remaining > 0 && (
        <text x={margin} y={height - 6} fontSize="9" fill="var(--text-secondary)">
          还有 {remaining} 个地点未显示
        </text>
      )}
    </svg>
  )
}
