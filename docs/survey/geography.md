# Matching a house to a road view

Use the [local dashboard](http://127.0.0.1:5176/tools/survey/) with the [survey setup](README.md). Every location is derived from the [pinned Bavarian and OSM data](../../data/survey/README.md). The visible road and the postal street can be different. Search by LoD2 ID when a house lies on a corner or behind another building.

## Reading the coverage map

The map uses local metres with grid north up. **Village** fits the compiled game area. **Fit** shows all buildings in the current filter, including outlying farms. **Focus** follows the selected building and camera until you move or zoom the map. Drag, pinch or use the wheel to navigate. With keyboard focus on the map, use arrows to pan, + and − to zoom, Home for the game area and Enter to select the closest filtered building to the centre.

The yellow outline shows the selected building. The dark dot marks the proposed camera and the dashed line points to the wall midpoint. Orange marks the target wall. Burgundy shading shows sections hidden behind other footprint edges. Dotted purple polygons link to OSM features that could be missing in LoD2. Check each one before adding geometry.

| Layer | Interpretation |
| --- | --- |
| Sightlines | Fraction of the primary wall visible in a horizontal plan. Red indicates total blockage. Purple marks cameras more than 45 m away with at least some plan visibility. |
| DOM20 | Rays that meet raised surface samples on the way to the primary wall. Trees, roof overhangs and survey dates can affect this result. Unknown means the available samples cannot establish a clear path. |
| Captures | At least one up-to-date game frame saved for the building, pending capture, or outside the compiled game. |
| Quality | Evidence score assigned by the survey QA pass. |

## Matching and camera selection

`surveyGeometry` in [geo.ts](../../tools/survey/geo.ts) consumes the original LoD2 ring order. Each façade ID is a stable building ID followed by a hyphen and the zero-based start edge index from this source release. Edge i runs from footprint[i] to footprint[(i + 1) % n]. Adjacent forward edges, including those across the ring seam, are joined only when their intermediate points lie within 15 mm of the new chord. Every run retains its source indices. Ground coordinates use [the game axes and origin](../DATA.md). An updated ring order requires rematching observations.

- Runs at least 1 m wide are candidates. By default a camera must face the exterior within 65° of normal and be at least 1.5 m from the wall midpoint.
- The candidate set uses the compiled roads for game buildings and supplemental roads elsewhere. Named vehicular roads come first. Unnamed roads enter the search when the nearest named point is more than 45 m from the footprint bounding-box centre. Outside the game area only, tracks are a fallback beyond 150 m from standard roads. Access and panorama availability remain unknown.
- The search tests road samples and interpolated intersections with the wall normal. Points inside footprints are excluded. The midpoint distance budget is the nearest candidate road distance from the building centre plus 20 m.
- Nine evenly distributed plan rays per candidate estimate visibility. The score rewards visibility, face-on angles, wall width and angular size, proximity, address agreement and framing. An address match earns a bonus without forcing an obstructed view. Each visible run keeps its highest-scoring candidate. When every candidate is hidden, one blocked fallback is retained.
- The first façade in score order supplies the building's `street` and `primaryFacadeId`. `addressStreet` comes from the official address. Never infer a house number from the camera road.
- Camera height is 2.5 m above the road. Pitch is positive upward, fitted to sampled terrain and the LoD2 wall profile. The horizontal field of view includes a framing margin and is constrained to 35–100° for comparison with the 4:3 game capture. A `frame-limit` warning means some extent may be clipped. Other issues flag a distant or grazing view, less than half the rays clear, a different or unnamed street, or uncertain track access.
- `camera.heading` is clockwise from grid north. `streetViewUrl` corrects for local meridian convergence by projecting a true-north offset with [the shared conversions](../../src/world/coords.ts). [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started#street-view) request a nearby panorama by latitude and longitude. The provider may snap to another position or have no panorama. These links provide no photographic evidence on their own.

### Recessed lane exception

Two photographs by zoegglmeyr1 from 9 May 2021 show the recessed façades of [Brunnengasse 15](https://www.mapillary.com/app/?pKey=746170359385241) and [Brunnengasse 19](https://www.mapillary.com/app/?pKey=945463679620808) from within the lane. The compiled game does not include that side lane as a road. The `photoReviewWalls` list appends these façades after ordinary selection, preserving the existing primary views. Each `side-lane-review` camera uses an actual Brunnengasse centreline sample with a clear path to the gap at game x = 155, z = 43. The incidence limit for these two comparisons is 85°. Number 19 has an oblique view and number 15 is blocked by number 13. Use the linked photographs for details hidden in the game view.

## Independent visibility review

[geo-visibility.ts](../../tools/survey/geo-visibility.ts) checks the selected pose against all municipal buildings, including neighbours outside the game. It clips footprint edges to the slab between camera and wall, projects them onto the wall and unions their covered intervals. `sightlines.blockedM` contains those intervals in metres from the start vertex. `openFraction` gives the remaining proportion, rounded to 0.001. `nearWallM` gives camera clearance below 0.5 m, otherwise null. This review can differ from the nine-ray `visibleFraction` and `status` used during camera selection, particularly at the game boundary and behind narrow obstructions. Plan visibility ignores heights.

The independent DOM20 check divides each wall into strips no wider than 1 m. Rays aim at 25%, 50% and 75% of each strip’s exposed height. They skip 0.6 m beside the camera and 0.8 m normal to the target wall. A ray is flagged when three consecutive samples spaced at most 0.2 m apart stand at least 0.4 m above it. Missing heights, insufficient separation and gaps in otherwise unobstructed paths count as unknown. In `sightlines.surface`, subtract `blocked` and `unknown` from `sampled` to obtain rays with no detected obstacle. A null surface indicates no DOM check. A top-surface raster can flag canopies or eaves above a clear path. A narrow or transparent obstruction can evade detection. Use this layer to prioritize manual comparisons.

Run `bun test tools/survey/geo.test.ts` for synthetic geometry checks. `SURVEY_INTEGRATION=1 bun test tools/survey/geo.test.ts` also verifies each generated camera against its OSM way within 1 mm and checks the linked compass bearing independently within 0.03°. These tolerances test numerical agreement with the source geometry. They do not measure real survey error.
