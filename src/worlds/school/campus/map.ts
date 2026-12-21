import type { MapModel } from '../../../platform/world/map.ts'
import { CAMPUS_MAP } from '../../../classroom/campusPlan.ts'
import { CAMPUS_LANDMARKS, nearestLandmark, type LandmarkCategory } from '../../../classroom/landmarks.ts'
import { buildCampusMapLayersMarkup } from './mapLayers.ts'

const CATEGORY_COLOR: Record<LandmarkCategory, string> = {
  teaching: '#f08a5d',
  axis: '#64c2e8',
  sports: '#72cf82',
  life: '#e5be6d',
  gate: '#eb6c60',
};

const CATEGORY_LABEL: Record<LandmarkCategory, string> = {
  teaching: '教学区',
  axis: '中轴水景',
  sports: '运动区',
  life: '生活办公',
  gate: '校门',
};

export const schoolMap: MapModel = {
  ...CAMPUS_MAP,
  span: 138,
  title: '安徽省青阳中学 · 校园全景地图',
  dialogLabel: '安徽省青阳中学全校地图',
  openLabel: '打开青阳中学全校地图与传送',
  closeLabel: '关闭全校地图',
  hint: '青阳中学小地图 · 点击展开全图传送',
  listTitle: '校园地标传送',
  landmarks: CAMPUS_LANDMARKS.map(({ id, name, shortName, description, mapPos, category }) => ({
    id, name, shortName, description, mapPos,
    color: CATEGORY_COLOR[category],
    categoryLabel: CATEGORY_LABEL[category],
  })),
  nearestLabel: (e, v) => nearestLandmark(e, v).shortName,
  paint(svg, variant) {
    // Only the trusted, built-in geometry generator writes SVG markup.
    svg.innerHTML = buildCampusMapLayersMarkup(variant)
  },
}
