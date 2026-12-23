# Survey review

Start the dashboard using the [setup instructions](README.md). Select a footprint or search for an official address or LoD2 ID. The street filter includes the address street and all candidate camera roads. The selected wall determines the game frame, aerial edge and external Street View link. Arrow keys move between buildings, brackets between walls. Copy the URL to share a particular façade.

The game outline projects the measured wall top and local terrain onto the game frame. It can remain visible through nearby objects. The elevation diagram reverses the station direction when needed to show the wall as seen from the road. Blank top segments indicate missing profile samples. A selected shell outside the compiled game uses this diagram in place of a game frame.

The aerial view is north up. The white line is the LoD2 footprint, orange marks the selected wall and pink identifies a possible missing OSM structure. Select **OSM candidates** for a review gallery. The optional local photo stays in memory and clears when the selection changes. Only compare images you can legally use and clear identifiable people or plates first. Street View opens in a separate tab and may snap to a different position. No Google pixels enter this workflow.

## Captures

Run these commands from the repository root. Each starts its own temporary server.

```sh
bun run survey:capture --street Hauptstraße --limit 20
bun run survey:capture --id DEBY_LOD2_433976-10
bun run survey:capture --primary --all
bun run survey:capture --all
bun tools/survey/game-openings.ts
bun tools/survey/dashboard-smoke.ts
```

The CLI uses Chrome, optionally selected with GREUSS_CHROME. Use `--software` for SwiftShader. Captures use the existing benchmark API at 15:00, without the car. A horizontal field of view is converted to the corresponding vertical angle for a 960 × 720 frame. The camera sits 2.5 m above the game heightfield. WebP previews under `.cache/survey/captures/` are for visual review. Compression and the local GPU make these unsuitable for pixel regression tests.

Rerunning skips existing frames matching the world hash, viewport, time and game camera. Use `--force` when renderer code changes without a new world hash. The dashboard reads the index on page load. Refresh after bulk capture. The smoke check verifies all eligible frame keys and dimensions, opens the local dashboard, exercises filtering, gallery, cached game images, local photo switching and mobile layout, and rejects non-local requests. It needs a complete local capture set and aerial tiles.

## Comparing reference photographs and game views

**Has photo evidence** filters buildings with a registered photograph or recording and selects an observed façade. A mapped OSM entrance alone does not count. **Game discrepancies** focuses on photographed walls with a manual review of the corresponding game capture. Each entry in `data/survey/comparisons.json` identifies the observed attribute, photo source, façade and confidence, together with the renderer revision and compiled world hash. The dashboard retrieves the dated observation and credit from those keys. These comparisons describe visual differences from the recorded evidence. Lighting, weather, camera angle, occlusion and renovations can change appearances. Missing comparisons do not imply agreement. **Photo · no logged discrepancy** shows photographed walls in the game area without a finding. **Most discrepancies** orders buildings by their total manual findings, then by importance. More photographs can produce more findings even if reconstruction quality is similar.

**Measured openings** selects walls with calibrated photo boxes. Turquoise rectangles mark these estimates on the elevation and game image. Select **Game masks** to compare dashed pink model openings on either view. Hauptstraße 3 (`#DEBY_LOD2_433898-1`) is a useful check on window heights. Both overlays use metres from the start of the selected wall and height above its LoD2 ground. Neither overlay hides openings behind obstructions.

`data/survey/game-openings.json` is a separate **synthetic diagnostic**. Its inferred rectangles are excluded from architectural evidence, modelling and quality scores. The committed masks describe renderer `3fa89e96` on the original benchmark world. After reviewing any renderer changes, regenerate with `bun tools/survey/game-openings.ts`, which starts its own temporary server. This reads the renderer material on a temporary geometry, uses the actual joinery cut texture, and reconstructs nominal rectangles using the shader layout and recessed-opening grid. Mixed spans combine several systems. The extraction verifies the world and material source hash. Review the formulas and revision before regenerating against a changed renderer.

A wall must be covered by renderer spans from the same LoD2 ID within 8 cm of its line, with no gaps larger than 8 cm. Unmatched spans, the separate church model, trim without cut masks, some small painted details and occlusion are outside this diagnostic. The masks represent the designed dimensions before clipping at the terrain, roof or edge of a cell. An empty set cannot establish a blank wall.

**Opening offsets** selects walls where at least one measured centre is farther from every synthetic centre than its supplied uncertainty. This conservative comparison ignores type, size and correspondence. Several photographic boxes can share the same nearest mask. A small distance alone does not validate the layout. Use **Annotate** to open the editor for this wall or **3D shell** to inspect the LoD2 geometry and photographic estimates.

## Interpreting QA

- **Importance** combines street priority (40, 35, 30, 25 or 10 points), angular wall width (up to 40 points) and angular shell height (up to 20). Both angular terms use the smaller of clear plan width and the share of surface rays without a detected obstruction. Unknown rays may still hide the façade. The highest-scoring view wins.
- **Quality** scores evidence completeness and agreement from 0 to 100. LoD2 provides 25 points. A base within 1 m of median sampled terrain and a footprint free of road centreline crossings each add 10. OSM area coverage adds up to 10, an aerial roof colour 5 or 10, and a matched OSM record without a roof or height disagreement 5. Photographic evidence adds up to 30. Each wall gets credit for at most 12 distinct attributes weighted by confidence (0.25, 0.6 or 1). The photo component averages across survey walls. Duplicate observations of an attribute use only the strongest weight. The score does not establish architectural accuracy.
- **Ground gap** is LoD2 ground minus the upper median DGM1 sample at footprint vertices. Slopes often place the base more than 1 m below terrain. Road intersections are lengths inside the polygon, split at each boundary crossing. Review passages and source-date differences before changing the model.
- **Coverage** uses 25 cm lattice centres inside each polygon against the union of the other dataset. This handles split footprints without double counting. Coverage below 50% is a review flag. The independent stricter architecture match controls which OSM roof and height tags can produce conflict flags. Comparable unequal roof classes and height differences over 2 m are flagged.
- **Possible missing structures** are OSM building polygons of at least 6 m², centred within the game area or within 30 m of a survey building (bounding-box centres), with less than 15% local LoD2 coverage. At least 50% coverage by LoD2 in neighbouring municipalities moves them to a separate rejection list. Nearness alone cannot prove municipal membership. IDs in these lists are OSM way IDs. Never give these candidates a synthetic LoD2 ID.
- **Surface checks** subtract DGM1 from DOM20 every 40 cm, starting at grid-cell centres, at least 60 cm inside each candidate. Require ten usable samples and at most 20% unknown. A raised surface may be a tree or temporary structure. Review notes describe the pinned DOP20 overview only. Revisit these notes after any imagery or OSM update.

Run `bun test tools/survey/qa.test.ts` for the geometry, surface, projection and cache checks. The build also checks that all compiled shell IDs and coordinates match, every façade reference resolves, and camera round trips and heading errors stay within 1 cm and 0.01°.

## Chimney attachment

Run `bun tools/survey/qa-contact.ts` to check the ten manually placed chimney shafts from `hauptstrasseDetails`. It reads the current `src/scene.ts` and original `public/world` geometry. It clips the compiled roof triangles to each rectangular shaft footprint and subtracts the highest roof elevation under that footprint from the bottom of the shaft. A positive gap means the shaft is suspended. A negative value records penetration into the model. Null means no roof was found. These are geometry checks, independent of whether the real building has a chimney.

At renderer revision `3fa89e96`, nine shafts intersect their roofs. The shop on Birkenfelder Straße (`#DEBY_LOD2_433947-4`) has a 2.084 m gap beneath the stack at x = 50 m, z = 29 m. A strip of sky separates it from the visible ridge. The discrepancy is recorded for modelling review.

## Roof comparison

The native DOM20 surface is compared to the upper envelope of projected LoD2 planes at 20 cm pixel centres. Exclude an 80 cm footprint border. Require at least 50 valid samples and 80% interior coverage. roofCheck.value is null for insufficient coverage. MedianM measures the signed surface minus model height. MedianAbsoluteM is the median of absolute differences. aboveOneM and belowMinusOneM are fractions. A median absolute difference of at least 1 m triggers a review. All dimensions use game coordinates.

Cyan rings show the peak sample in each four-connected area of at least 15 pixels (0.60 m²) exceeding the model by at least 1 m. These can be vegetation, changed roofs or other objects. Do not model them without visual confirmation. The terrain, aerial and surface surveys may differ in date. LoD2 may also use aerial data, so agreement is a consistency check.

The reviewed exception DEBY_LOD2_434083 has an exact ground duplicate under RoofSurface and two vertical surfaces also labelled as roofs. The survey moves these two vertical rings to the wall set, three sloped WallSurface rings to the roof set and drops the duplicate ring. The model instruction records zero-based indices per original class. Coordinates, source GML and game assets remain unchanged. The repair fails if the geometric preconditions or the DOM20 check cease to hold.
