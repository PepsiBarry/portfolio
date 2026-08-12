import GridLayout from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule from './components/GridCanvasModule'
import { MODULE_REGISTRY } from './moduleRegistry'

/**
 * 最小验证：把 CanvasModule 接入 react-grid-layout，验证它作为外层网格
 * 系统里的一种模块类型能被拖拽调整位置/大小，且内部编辑功能不受影响。
 *
 * 这里只手写了一个网格项，不是真正的多模块编排/响应式布局系统——
 * 那部分（读取 config/layout.json、多种模块类型、断点响应）留给
 * 后续按 CLAUDE.md 的整体架构再做，不在这次验证范围内。
 */
const GRID_COLS = 12
const ROW_HEIGHT = 40
const GRID_WIDTH = 960

const canvasConstraints = MODULE_REGISTRY['project-card-canvas']

const layout = [
  {
    i: 'canvas-module-1',
    x: 0,
    y: 0,
    w: canvasConstraints.defaultSize.w,
    h: canvasConstraints.defaultSize.h,
    minW: canvasConstraints.minW,
    maxW: canvasConstraints.maxW,
    minH: canvasConstraints.minH,
    maxH: canvasConstraints.maxH,
  },
]

function App() {
  return (
    <div className="flex min-h-screen flex-col items-center gap-6 py-10">
      <h1 className="text-2xl font-bold">Hello, 赵柏闻</h1>
      <GridLayout
        className="border border-dashed border-gray-300"
        layout={layout}
        cols={GRID_COLS}
        rowHeight={ROW_HEIGHT}
        width={GRID_WIDTH}
        draggableHandle=".grid-drag-handle"
        compactType={null}
        preventCollision
      >
        <div key="canvas-module-1">
          <GridCanvasModule />
        </div>
      </GridLayout>
    </div>
  )
}

export default App
