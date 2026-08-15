import { Line, Text } from 'react-konva'
import { computeEdgeSpacing, type Box } from '../alignmentGuides'
import { useCanvasColors } from '../canvasTheme'

/**
 * 对齐辅助线的可视化层：红色虚线是对齐参考线（与画布边缘/中线或其他元素
 * 边缘/中心贴齐时出现），橙色虚线+数字是当前元素到画布四边的间距提示，
 * 拖拽/缩放期间始终展示（与是否贴齐无关）。从 CanvasModule.tsx 拆出来
 * 单独成文件（第七轮代码整理）。
 */
export default function GuideOverlay({
  box,
  guides,
  stageSize,
}: {
  box: Box | null
  guides: { verticalGuides: number[]; horizontalGuides: number[] }
  stageSize: { width: number; height: number }
}) {
  const colors = useCanvasColors()
  if (!box) return null

  const spacing = computeEdgeSpacing(box, stageSize)
  const midX = box.x + box.width / 2
  const midY = box.y + box.height / 2

  return (
    <>
      {/* 间距提示线：元素到画布四边 */}
      <Line points={[0, midY, box.x, midY]} stroke={colors.spacingGuide} strokeWidth={1} dash={[3, 3]} />
      <Text
        x={Math.max(2, box.x / 2 - 12)}
        y={midY - 14}
        text={`${Math.round(spacing.left)}`}
        fontSize={10}
        fill={colors.spacingGuide}
      />
      <Line
        points={[box.x + box.width, midY, stageSize.width, midY]}
        stroke={colors.spacingGuide}
        strokeWidth={1}
        dash={[3, 3]}
      />
      <Text
        x={box.x + box.width + Math.max(2, spacing.right / 2 - 12)}
        y={midY - 14}
        text={`${Math.round(spacing.right)}`}
        fontSize={10}
        fill={colors.spacingGuide}
      />
      <Line points={[midX, 0, midX, box.y]} stroke={colors.spacingGuide} strokeWidth={1} dash={[3, 3]} />
      <Text
        x={midX + 4}
        y={Math.max(2, box.y / 2 - 6)}
        text={`${Math.round(spacing.top)}`}
        fontSize={10}
        fill={colors.spacingGuide}
      />
      <Line
        points={[midX, box.y + box.height, midX, stageSize.height]}
        stroke={colors.spacingGuide}
        strokeWidth={1}
        dash={[3, 3]}
      />
      <Text
        x={midX + 4}
        y={box.y + box.height + Math.max(2, spacing.bottom / 2 - 6)}
        text={`${Math.round(spacing.bottom)}`}
        fontSize={10}
        fill={colors.spacingGuide}
      />
      {/* 对齐参考线：命中画布中线/边缘或其他元素边缘/中心时出现 */}
      {guides.verticalGuides.map((x, i) => (
        <Line key={`v-${i}`} points={[x, 0, x, stageSize.height]} stroke={colors.snapGuide} strokeWidth={1} dash={[4, 4]} />
      ))}
      {guides.horizontalGuides.map((y, i) => (
        <Line key={`h-${i}`} points={[0, y, stageSize.width, y]} stroke={colors.snapGuide} strokeWidth={1} dash={[4, 4]} />
      ))}
    </>
  )
}
