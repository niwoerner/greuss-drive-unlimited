import type { Architecture } from './architecture'
import type { SurveyBuilding } from './geo'
import type { repairSurfaces } from './repair'
import type { SurveyQA } from './qa'

// A whitelist of actions that a tool can take on an existing LoD2 shell.
// Absence of observations never means a feature should be removed.
type Input = SurveyBuilding & { architecture: Architecture, qa: SurveyQA, surfaceRepair?: ReturnType<typeof repairSurfaces> }
export function modelling(buildings: Input[]) {
  return Object.fromEntries(buildings.map(b => {
    const { lod2, observations, roofColour } = b.architecture
    const site = b.inWorld ? 'retain-shell' : 'load-source-shell'
    const actions: object[] = [{
      op: site, source: lod2.source, confidence: lod2.confidence,
      groundY: b.ground, roofY: b.roof, eavesY: lod2.value.eavesY
    }]
    if (b.surfaceRepair) actions.push({ op: 'reclassify-surfaces', ...b.surfaceRepair })
    for (const facadeId of b.facadeIds) {
      actions.push({ op: 'fit-wall-profile', facadeId })
    }
    if (roofColour) actions.push({
      op: 'preview-roof-colour', srgb: roofColour.value.hex,
      confidence: roofColour.confidence, source: roofColour.source
    })
    for (const o of observations) {
      if (!b.facadeIds.includes(o.facadeId)) throw Error('Unlinked observation on ' + b.id)
      actions.push({ op: 'review-observation', ...o })
    }
    return [b.id, { actions, review: b.qa.flags, preserveUnobserved: true }]
  }))
}
