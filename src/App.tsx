import GridLayout from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import GridCanvasModule from './components/GridCanvasModule'
import { MODULE_REGISTRY } from './moduleRegistry'
import profileSeed from '../config/profile.json'
import type { ProfileSeed } from './types'

/**
 * 临时过渡态：CanvasModule 刚接入模板系统（src/templates.ts）时的最小验证，
 * 先只装配 profile 这一个模块实例，确认"contentKind + seed -> 模板生成
 * 初始画布元素"这条链路走得通。
 *
 * 读取 config/layout.json、渲染全部模块实例（1 个人信息 + 4 项目 +
 * 1 教育 + 1 实习）是下一步要做的事，届时这个文件会被整体替换。
 */
const GRID_COLS = 12
const ROW_HEIGHT = 40
const GRID_WIDTH = 960

const canvasConstraints = MODULE_REGISTRY['project-card-canvas']

const layout = [
  {
    i: 'profile',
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
        <div key="profile">
          <GridCanvasModule
            moduleId="profile"
            contentKind="profile"
            seed={profileSeed as ProfileSeed}
            label="个人信息"
          />
        </div>
      </GridLayout>
    </div>
  )
}

export default App
