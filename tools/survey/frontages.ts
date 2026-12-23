import { surveyGeometry } from './geo'
import { type House, type Sample, type SurveyRoad, type Vec3, readWorld } from './municipality'
import { wallProfile } from './profile'

export function frontages(houses: House[], roads: SurveyRoad[], walls: Map<string, Vec3[][]>, sample: Sample) {
  // Cameras for in-game comparisons must use roads present in the compiled
  // world. For the extended survey all municipal shells can obstruct a view.
  const inside = new Set(houses.filter(b => b.inWorld).map(b => b.id))
  const localRoads = readWorld<SurveyRoad[]>('roads').map(r => ({ ...r, name: r.name?.trim() }))
  const local = surveyGeometry(houses.filter(b => b.inWorld), localRoads, walls, sample)
  const town = surveyGeometry(houses, roads, walls, sample)
  const match = new Map([...local.buildings, ...town.buildings.filter(b => !inside.has(b.id))].map(b => [b.id, b]))
  const buildings = houses.map(b => ({ ...b, ...match.get(b.id)! }))
  const views = [...local.facades, ...town.facades.filter(f => !inside.has(f.buildingId))]
  const facades = views.map(f => ({ ...f, profile: wallProfile(f, walls.get(f.buildingId)!, sample) }))
  return { buildings, facades }
}
