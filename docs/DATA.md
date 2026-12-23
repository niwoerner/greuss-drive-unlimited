# Data: sources, licenses and known issues

All datasets are pinned in `data/sources.json` with their URL, checksum, CRS, bounds, license and attribution. `bun run fetch` downloads them into `.cache/data/` and refuses files whose checksum changed.

| Dataset | Use | License | Attribution |
|---|---|---|---|
| DGM1 tiles 554_5518, 555_5518 (Bayern) | bare-earth terrain, 1 m | CC BY 4.0 | Datenquelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de |
| [DOP20 RGB](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dop20rgb) tiles 32554_5518, 32555_5518 | terrain colour, 20 cm | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | same |
| LoD2 CityGML 554_5518 (Bayern) | buildings with real roof shapes | CC BY 4.0 | same |
| OpenStreetMap, Overpass snapshot 2026-12-01 | roads, names, landmarks | ODbL 1.0 | © OpenStreetMap contributors |
| [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy) | sky above 2.8° only, rotated to the local sun | [CC0](https://polyhaven.com/license) | Poly Haven |
| [Concrete Pavers 02](https://polyhaven.com/a/concrete_pavers_02) | paving colour and surface normals, 2 m repeat | [CC0](https://polyhaven.com/license) | Amal Kumar, Poly Haven |
| [Asphalt 04](https://polyhaven.com/a/asphalt_04) | asphalt colour and surface normals, 4.04 m repeat | [CC0](https://polyhaven.com/license) | Sergej Majboroda and Jenelle van Heerden, Poly Haven |
| [Clay Roof Tiles 03](https://polyhaven.com/a/clay_roof_tiles_03) | pitched roofs, 2.6 m repeat | [CC0](https://polyhaven.com/license) | Amal Kumar, Poly Haven |
| [White Stucco 02](https://polyhaven.com/a/white_stucco_02) | plaster grain and normals, 1.8 m repeat | [CC0](https://polyhaven.com/license) | Dimitrios Savva, Poly Haven |

These are representative materials, not scans of Greußenheim. The compiler converts the 1K JPEGs to WebP (1024 px colour, 768 px OpenGL normals; 768 and 512 px for stucco). The renderer adjusts the paving colour toward the pale stone at Kirchplatz. The normal maps affect lighting only, never terrain heights or tyre contact.

The July 2022 [Hauptstraße views](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=49.8140909,9.7644925&heading=268) informed the appearance of the houses, gardens and street furniture. The model uses original geometry with estimated dimensions. No Street View pixels, panoramas or textures enter the compiler or renderer.

**CC BY 4.0** allows commercial use with attribution. **ODbL** also asks that a public *derived database* be offered under ODbL. Rendered images and the game itself are a "Produced Work", which only needs the attribution. The compiled `roads.json` is a derived database: if it is ever published separately, publish it under ODbL.

## Reproducing the data

- Bavarian tiles are static files. The checksums were taken on 2026-12-23. The DGM1 tiles date from 2024-04-30 upstream and the LoD2 tile from 2026-10-20. Bavaria refreshes LoD2 from time to time; a refresh fails the checksum on purpose.
- The live OSM API is not reproducible, so we query Overpass for the state at `2026-12-01T00:00:00Z`. Overpass mirrors format the same snapshot differently (attribute order, user names), so the pin is a **canonical hash**: sha256 of the sorted `type id version` lines. Two mirrors gave the same canonical hash and different raw bytes.
- `data/control-points.json` holds coordinates computed independently with pyproj 3.7.1 / PROJ 9.5.1. The game uses proj4js; `geo.coord_error_max_m` checks the two against each other.

## Compiler choices

- **Terrain** keeps the DGM1 pixel centres (E/N + 0.5 m, pixel-is-area) without resampling. The base mesh uses every second pixel; `geo.terrain_mesh_rms_m` measures that mesh. The renderer alone subdivides cells near the church into 25 cm patches, cuts back the smoothed banks at retaining walls and replaces covered cells with paving. This local reconstruction is outside the base mesh metric and does not change driving heights.
- **Aerial imagery** uses the two SHA-256 pins from [Greußenheim's official Metalink](https://geodaten.bayern.de/odd/a/dop20/meta/metalink/09679141.meta4). The compiler crops and joins the north-up GeoTIFFs at E 555000 before reducing the 3500 × 3000 mosaic to 1750 × 1500 WebP (40 cm, quality 76) with the pinned Bun codec. Texture edges match the slice bounds, not the outermost mesh vertices. `geo.dop20_green_mae` compares the decoded green channel at mesh UVs with the original pixels at the vertices' UTM coordinates. Photographed shadows, trees and roof overhangs remain in the ground colour.
- **Buildings**: every LoD2 roof and wall polygon, triangulated in its own plane. A building is in the slice when its ground-surface centroid is. Heights are absolute (DHHN2016), so buildings are *not* snapped to the terrain.
- **Roads**: OSM `highway` ways clipped to the slice, densified to ≤ 2 m and draped on DGM1. Only about 1% of ways have a `width` tag, so widths come from `roadWidths` in `compiler/compile.ts` (assumed: residential 5 m, secondary 6.5 m, track 3 m, footway 1.5 m). The renderer infers paved verges from nearby walls. Paving and façade details are visual estimates, not surveyed geometry.

## Known data issues (measured, not bugs in our code)

- `geo.building_buried_count`: about 210 of 977 buildings have their LoD2 ground height more than 1 m below the DGM1 median under their footprint. These are mostly on slopes, where LoD2 uses the lowest ground point. None float.
- `geo.road_inside_buildings_m`: about 11 m of drivable OSM centreline runs through LoD2 footprints (passages, misaligned ways). Review before adding building collisions.
- `geo.terrain_mesh_max_m` reaches about 1.6 m at walls and embankments, where 2 m decimation cuts corners.

## Visual estimates

- The compiler rasterizes LoD2 roofs over DGM1 and integrates 32 horizons at each ground sample. `skylight.bin` contains one byte of sky visibility per metre. The warm diffuse fill is an approximation.
- Trees outside the detailed centre are inferred from green contrast in the compiled aerial photo, with clearance against mapped roads and roofs. These are candidate canopies, not surveyed trees. Gardens, parked cars, projecting eaves and procedural window details are illustrative.
- The hills and fields beyond the slice are procedural scenery. They meet the rendered terrain boundary but do not extend the geographic data or driving surface.

## Adding data

Add the entry to `data/sources.json` (url, sha256 or canonical hash, bytes, CRS, bounds, license, attribution, retrieved date), fetch it, use it in the compiler and add a geography metric that would catch a misplacement. Large files never go into Git. The next useful datasets:
- DOM20 surface model, to tell trees and walls apart: https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dom20
- Einzelbäume (single trees): https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=einzelbaeume
- DGM1 tiles `554_5517`, `555_5517` and `555_5519`, to extend the slice beyond N 5518000–5519000

## Driving preview and street detail

The building collision rings come from the compiled LoD2 footprints. Parked vehicles, benches and shelters reuse the positions and headings of their meshes. Trunks use approximate radii at the generated tree sites. Kerbs, hedges, signs and lamp posts remain passable. All obstacles are planar. A blocked road centreline is possible where OSM and LoD2 disagree. For example, the short Franz-Fleischer-Straße spur 37344342 starts inside a building near (−164.78, −162.70). A retaining bank intersects the mapped Weinbergstraße alignment near (−17.39, −244.12). The map skips obstructed starts and excessive wheel-height differences. It does not repair the route itself.

Stop poles, traffic signs, a postbox and benches use OSM controls noted in `src/furniture.ts`, with offsets for passable pavements. Shelter finishes, street name plates, lamps, kerb details and service covers are illustrative. Visual reference checks on Hauptstraße and Würzburger Straße used Google Street View. No Google imagery is bundled or used as a texture. Lighting is procedural, including the location and brightness of lit rooms. The headlight projection, streetlight spill and local parked-car reflections are approximations.

The preview samples the rendered road masks for wheel grip at 120 Hz. Surface coefficients and stability assist are tuned for driving with keys. Inferred gear shifts affect the sound and instruments only. The benchmark route keeps a uniform surface for comparability, with separate fixed-grip braking checks. The HUD, audio, road effects, headlight shadows and rolling reflection refresh are exercised separately in preview tests.

### Parked cars

Visual checks against July 2022 Street View at [Hauptstraße](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=49.8140909,9.7644925&heading=187) and [Würzburger Straße](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=49.8139699,9.7663737&heading=79) informed the choice of two dark hatchbacks and a red compact. These are original generic meshes. Dimensions and poses are estimates fitted to the game kerbs and walls. The southern paved setback on Hauptstraße includes a local 0.75 m taper. Vehicles in travel lanes were excluded because they may be moving. No Google imagery, plates or measured geometry are imported.

## Expanded driving areas

The optional village compiler reads the [municipal inventory](../data/survey/README.md) and checks the additional tiles in `data/survey/sources.json`. Its main area keeps Kirchplatz as the origin and uses the same metre-spaced terrain centres. The DOP20 mosaic is filtered to 50 cm per pixel to keep textures at or below 4096 pixels per side. The complete set covers 1,744 distinct shells. Overlaps repeat some IDs. Each area contains complete footprints and its own drivable start. The original `public/world` remains the reference for tests.

Building envelopes come from LoD2. Recorded façade descriptions inform selected paint, brick, plinth and shutter treatments. Source keys in `src/observedFinishes.ts` identify the observations. Colour swatches are estimates. Window spacing and most exterior details are still inferred. The roof surface classification check for DEBY_LOD2_434083 belongs to the survey tool. The driving mesh retains the raw GML surface classification.

Water paths in `src/water.json` are derived from the pinned Greußenheim OpenStreetMap snapshot, © OpenStreetMap contributors under ODbL. Open stretches of Ziegelbach and two ponds visible in DOP20 are included. Culverts and dry basins are omitted. Widths, water heights, reflections and banks are illustrative. The tyres still follow terrain on these surfaces.
