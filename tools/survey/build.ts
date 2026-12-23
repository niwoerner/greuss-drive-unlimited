import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { extractArchitecture } from './architecture'
import { sightlines } from './geo-visibility'
import { surfaceSampler } from './surface'
import { repairSurfaces, updatePlanes } from './repair'
import { checkRoof } from './roof-check'
import { modelling } from './model'
import { frontages } from './frontages'
import { extendedRoads, municipality, terrainSampler } from './municipality'
import { scoreBuildings, qaReport } from './qa'
import { dop, gml, osmPath, verifySources } from './sources'

function save(name: string, value: unknown) {
  // A record per line keeps individual changes reviewable in version control.
  const text = Array.isArray(value)
    ? '[\n' + value.map(row => JSON.stringify(row)).join(',\n') + '\n]\n'
    : name === 'modelling'
      ? '{\n' + Object.entries(value as object).map(([id, entry]) => JSON.stringify(id) + ':' + JSON.stringify(entry)).join(',\n') + '\n}\n'
      : JSON.stringify(value, null, 2) + '\n'
  const path = 'data/survey/' + name + '.json'
  writeFileSync(path + '.partial', text)
  renameSync(path + '.partial', path)
}

export async function buildSurvey() {
  verifySources()
  const { buildings: shells, walls, roofs } = municipality()
  const sample = await terrainSampler()
  const roads = extendedRoads(sample, shells)
  const osmXml = readFileSync(osmPath, 'utf8')
  const surface = await surfaceSampler(shells)
  const repair = repairSurfaces(shells, roofs, walls, surface)
  const rows = frontages(shells, roads, walls, sample)
  const measure = sightlines(shells, surface)
  const facades = rows.facades.map(f => ({ ...f, sightlines: measure(f) }))
  const details = await extractArchitecture(shells, gml, osmXml, dop.slice(2), facades)
  updatePlanes(details[repair.buildingId], roofs.get(repair.buildingId)!)
  const entries = rows.buildings.map(b => ({
    ...(b.id === repair.buildingId ? { surfaceRepair: repair } : {}),
    ...b, architecture: details[b.id], roofCheck: checkRoof(b, roofs.get(b.id)!, surface)
  }))
  const context = { sample, roads, osmXml, surface }
  const scores = scoreBuildings(entries, facades, context)
  const buildings = entries.map(b => ({ ...b, qa: scores[b.id] }))
  const report = qaReport(buildings, facades, context)
  save('buildings', buildings)
  save('facades', facades)
  save('roads', roads)
  save('qa', report)
  save('modelling', modelling(buildings))
  console.log(report.counts, report.alignment, report.flags)
}

if (import.meta.main) await buildSurvey()
