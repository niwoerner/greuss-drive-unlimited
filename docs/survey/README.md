# Greußenheim building survey

[Survey results and remaining gaps](results.md)

Run `bun run survey:dev` and open the printed dashboard URL. Start at the repository root with Bun 1.4.4 and the dependencies in bun.lock. The dashboard reads committed data. For game frames it needs a compiled world. For aerial comparisons and regeneration use the preparation steps below.

```sh
bun install --frozen-lockfile
bun run fetch --data
bun run compile
bun run survey:fetch
bun run survey:aerial
bun run survey:build
bun run survey:test
bun run survey:dev
```

Capture and smoke checks start their own temporary servers. Set GREUSS_CHROME to the Chrome executable if it is outside the agent-browser cache.

```sh
bun run survey:capture --street Hauptstraße --limit 20
bun run survey:capture --all
```

The standard game and the survey share one local server. Generated aerial tiles, game captures, source data and recordings belong under `.cache/survey/`. Never stage them. The municipal extension has its own checksum manifest and does not expand the game world. Run the fetch once for roughly 1.4 GB of supplemental data. The build rechecks hashes offline.

## Finding missing photographs

Download [the GeoJSON collection](../../data/survey/needs-photo.geojson) from the dashboard or open it in a GIS. Each point is a suggested **virtual camera on the road centreline** for one unphotographed residential or addressed structure. It is not a stopping location or evidence of access. For fieldwork choose a safe, permitted viewpoint and use the actual image for calibration. Coordinates are WGS84 longitude then latitude. Compass headings use true north.

The queue follows coverage.json. For each building the export prefers views with usable sightlines, then unclipped framing. It ranks the remaining walls by width projected perpendicular to the line of sight, discounted by the lowest clear fraction of the plan, nine-ray and surface checks. A small side wall may be easier to inspect than the primary wall. Use checkPosition to find fallbacks with blocked or unknown sightlines or less than 50 cm clearance. The dashboard link selects the exact wall. A new picture only counts after its source and observations pass validation.

## Inspect a 3D shell

Append `shell.html?facade=DEBY_LOD2_433995-12` to the printed dashboard URL to view the Kirchplatz wall and its measured openings. Choose **3D shell** in the dashboard to inspect a different object, including one outside the renderer. Run the survey build to populate the local geometry cache. Drag to rotate and use the roof button for a plan view.

The survey viewer uses the actual LoD2 rings, neutral wall shading and optional sampled aerial roof colour. It draws teal rectangles only for calibrated openings. Select a measurement to highlight it and see the relevant wall. A rectangle measures the extent of an opening and may include a non-rectangular arch. It is not a mesh cut. The base grid is horizontal and the orange outline shows the terrain. See [architecture and evidence](architecture.md).

The `preview-opening` action supplies a game-space centre and unit outward normal for a Three.js plane with local +Z forward. Use sizeM for width and height in metres. The reviewGround flag indicates potential burial beyond the stated uncertainty. `review-discrepancy` links the renderer revision and a visible game difference to the corresponding observation. Avoid applying duplicate observations blindly. Each is a separate estimate.

## Comparing measured positions

The historical `survey:layout` command starts its own local server and refuses to regenerate on a different material revision. Review the shader, reference tile and observations together before replacing the historical comparison set. Both survey builds and evidence refreshes update offsets against the saved layout. The mask index starts at zero in the corresponding game-openings.json wall. Signed distances in metres give observed minus synthetic position along the wall and up from ground. They indicate where to review the game. A nearest centre can belong to a different feature.

Within each photograph of a wall, compatiblePairs counts the maximum number of distinct game centres that could explain the observed centres within their stated uncertainties. Additional conflicts count observations that pass individual distance checks but compete for the same positions. Neither check establishes the type of an opening. No comparison is possible for a wall with no synthetic centres. Unobserved parts of a façade remain unknown.

## Photo measurements

See [geographic matching](geography.md) and [comparison checks](qa.md). For an owner recording or photograph, open the exact façade in the dashboard and select **Annotate**. Media stays in the browser. The editor exports only the public credit, licence, date, optional frame time, observations and calibration coordinates. Never enter private notes. Keep the original media separate from this public repository.

1. Choose one flat wall and one image or paused frame. Match its slope and edges to the displayed profile.
2. Enter the attribution, capture date and permission for reuse. Use a descriptive feature for colours or details when you cannot determine dimensions.
3. For an opening, mark four corresponding wall controls, then four opening corners. Adjust control coordinates in metres when the defaults do not correspond to identifiable landmarks. Control heights use the LoD2 base as zero, which can differ from visible terrain. Use a nonzero uncertainty estimate. Large perspective distortion or unknown corner heights should be left unmeasured.
4. Check the projected rectangle and add the observation. The same controls can be reused for another opening on that plane. Export one JSON file per frame and wall and inspect it before adding it to data/survey. Rebuild and review the resulting overlays.

Run `bun run survey:smoke` after generating previews to exercise both interfaces. The measurement test uses disposable marks on an in-game image and does not add survey evidence.

## Data contract

| File under data/survey | How to use it |
| --- | --- |
| offsets.json | Closest nominal game openings for each calibrated measurement, grouped by source frame and façade. Null means no comparable position. See below. |
| coverage.json | Photo coverage by official address street, attribute counts and an ordered needsPhoto list. The grouped numbers include all building parts with an address on that street. An object counts once even with two addresses. The first official street determines the group. Game views count eligible cameras. |
| buildings.json | Look up a LoD2 ID, including original game footprint, ground and peak. The boolean inWorld distinguishes compiled geometry. addressStreet describes the first official address, street the primary camera road. architecture.lod2.value.addresses includes all official addresses for that object. |
| facades.json | Join facadeIds in score order. Each record describes an observable wall run or a marked fallback. An ID ends with the original first footprint edge index. A link is a request for nearby imagery. A panorama may be absent, out of date or snapped to a different position. |
| roads.json | Extended OSM road runs near municipal buildings. The map uses this layer. In-world camera placement uses the compiled road runs. Width is often a class default. |
| modelling.json | Key by building ID. Use the existing shell, or load that ID from the given LoD2 tile outside the slice. Fit details to referenced profiles. Preview roof chroma in sRGB. Review uncertain details before applying them. Preserve every feature without observation. |
| qa.json | World hash, counts, camera round trips, coverage flags and missing-structure candidates. The latter are OSM features without adequate LoD2 support. Check dates, canopies and split footprints before modelling. |
| sources.json | Supplement to data/sources.json. See [credits and licensing](../../data/survey/README.md). |

All positions use the repository's [game coordinates](../DATA.md). For wall station uM in metres, interpolate start to end with t = uM / widthM. The bottom terrainY comes from bilinear DGM1 and the upper envelope topY comes from projected LoD2 wall boundaries. Both are game y values. Keep a null top where the original boundary fails to cover the station. Negative exposed height can indicate a buried structure or differing surveys. Never silently flatten a slope, fill a data gap or move a building to fit a picture.

LoD2 is a generalized shell. Roof-colour estimates include illumination, trees and solar equipment and do not establish roof material. Official function classes describe whole buildings. A garage classification does not locate a door. The absence of an observation always means unknown. Neither a blocked camera nor a successful screenshot proves anything about openings.

For photo or review changes alone, run `bun run survey:refresh` to validate and regenerate the observations, quality scores, actions and coverage against the committed geometry. This needs no raster downloads. Use the full build after any geographic, architecture extraction or source changes.

## Audit

The municipal source list is [Bavaria's Metalink for 09679141](https://geodaten.bayern.de/odd/a/lod2/citygml/meta/metalink/09679141.meta4). Filter by the embedded municipality key within each tile. Count sheds, garages and other structures separately from residential records. Source releases, coverage of the official model and the real-world dates of pictures can differ. The database is a survey of this release, not a census of today's homes.

To compare a regeneration, run `git diff --stat -- data/survey`. Array and ID-keyed files use one line per record. Preserve the existing IDs and compare any changes in camera pose before reusing captures. The survey runs independently of the benchmark.
The GeoJSON dashboard links are relative to the origin printed by `bun run survey:dev`.
