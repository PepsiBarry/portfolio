import type { ContentItemSeed } from './types'

export interface WidgetTemplateOption {
  id: string
  title: string
  detail: string
  seed: Omit<ContentItemSeed, 'id' | 'canvasElements'>
}

const common = {
  role: '',
  techStack: [] as string[],
  highlight: '',
  period: '',
  description: '',
  links: {} as Record<string, string>,
  image: '',
}

/** 通用小组件目录。这里存的是模板占位文案，不是站主个人内容。 */
export const WIDGET_TEMPLATES: WidgetTemplateOption[] = [
  { id: 'note', title: '便签', detail: '一段醒目的短说明', seed: { ...common, title: '随手记', oneLiner: '双击文字，把这里换成你的想法。', description: '适合公告、提醒或一句自我介绍。' } },
  { id: 'links', title: '链接入口', detail: '博客、仓库或常用页面', seed: { ...common, title: '快速入口', oneLiner: '博客  ↗\nGitHub  ↗\n实验室  ↗', description: '双击修改名称和地址说明。' } },
  { id: 'skills', title: '技能标签', detail: '技术栈或兴趣关键词', seed: { ...common, title: '技能', oneLiner: 'TypeScript · React · ROS2', techStack: ['TypeScript', 'React', 'ROS2', 'C#'], description: '把标签改成你的技能或兴趣。' } },
  { id: 'stats', title: '数字统计', detail: '突出一组关键数字', seed: { ...common, title: '数据概览', oneLiner: '12', highlight: '个完成项目', description: '96.7% 成功率  ·  4 年实践' } },
  { id: 'timeline', title: '迷你时间线', detail: '最近动态或里程碑', seed: { ...common, title: '最近动态', oneLiner: '2026  完成毕业设计\n2025  开始实习\n2024  发布第一个项目', description: '按时间倒序写下里程碑。' } },
  { id: 'quote', title: '引用语', detail: '一句座右铭或推荐语', seed: { ...common, title: '“', oneLiner: '把复杂的问题，做成清楚而可靠的产品。', highlight: '— 你的名字', description: '' } },
  { id: 'contact', title: '联系方式', detail: '邮箱与社交账号', seed: { ...common, title: '联系我', oneLiner: '✉  email@example.com\n⌘  github.com/username\n◎  LinkedIn', description: '欢迎交流项目与合作机会。' } },
  { id: 'image', title: '图片卡片', detail: '图片配一句短标题', seed: { ...common, title: '一张值得展示的图片', oneLiner: '点击添加图片替换占位图。', description: '' } },
  { id: 'progress', title: '目标进度', detail: '当前目标和完成比例', seed: { ...common, title: '当前目标', oneLiner: '作品集重构', highlight: '80%', description: '下一步：补齐项目详情。' } },
  { id: 'status', title: '当前状态', detail: '正在做、所在地或可用状态', seed: { ...common, title: 'NOW', oneLiner: '● 正在开发新项目', highlight: '长沙 · 可远程交流', description: '最后更新：今天' } },
  { id: 'collection', title: '分组卡片墙', detail: '网站、项目和技能的分格入口', seed: { ...common, title: '我的分区', oneLiner: '网站\n项目\n技能', description: '双击各分格文字即可改成自己的栏目。' } },
  { id: 'interests', title: '兴趣标签', detail: '像贴纸一样展示兴趣爱好', seed: { ...common, title: '兴趣爱好', oneLiner: '网瘾  ·  小学生  ·  大一  ·  网页  ·  Linux  ·  跑者  ·  前端  ·  骑行', description: '每枚标签都可以单独编辑。' } },
  { id: 'location', title: '坐标位置', detail: '所在地、学校或工作地点', seed: { ...common, title: '我的坐标', oneLiner: '⌖ China · Changsha\n▣ University / Studio', description: '把这里替换为你希望公开的城市或身份。' } },
  {
    id: 'travel-map',
    title: '旅行航迹图',
    detail: '可编辑路线与已去过的地点',
    seed: {
      ...common,
      title: '我的航迹',
      oneLiner: '长沙 → 阿联酋 → 英国 → 长沙',
      description: '用右侧编辑器修改路线与足迹。',
      routeStops: ['长沙', '阿联酋', '英国', '长沙'],
      visitedPlaces: ['英国', '马来西亚吉隆坡', '仙本那', '上海', '北京', '哈尔滨', '雪乡', '成都', '南京', '山西', '云南', '香格里拉', '迪庆', '深圳', '广州', '香港', '澳门', '阿联酋'],
    },
  },
  {
    id: 'calendar',
    title: '日历',
    detail: '紧凑月视图，今天自动高亮',
    seed: { ...common, title: '日历', oneLiner: '', description: '用右侧编辑器调整强调色。' },
  },
  {
    id: 'clock',
    title: '时钟',
    detail: '指针式时钟，实时走动',
    seed: { ...common, title: '时钟', oneLiner: '', description: '用右侧编辑器调整强调色。' },
  },
]

export function createWidgetSeed(templateId: string, id: string): ContentItemSeed {
  const option = WIDGET_TEMPLATES.find((item) => item.id === templateId) ?? WIDGET_TEMPLATES[0]
  return { id, ...option.seed, canvasElements: null }
}
