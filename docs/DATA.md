# Data: sources, licenses and known issues

All datasets are pinned in `data/sources.json` with their URL, checksum, CRS, bounds, license and attribution. `bun run fetch` downloads them into `.cache/data/` and refuses files whose checksum changed.

| Dataset | Use | License | Attribution |
|---|---|---|---|
| DGM1 tiles 554_5518, 555_5518 (Bayern) | bare-earth terrain, 1 m | CC BY 4.0 | Datenquelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de |
| LoD2 CityGML 554_5518 (Bayern) | buildings with real roof shapes | CC BY 4.0 | same |
| OpenStreetMap, Overpass snapshot 2026-12-01 | roads, names, landmarks | ODbL 1.0 | © OpenStreetMap contributors |

**CC BY 4.0** allows commercial use with attribution. **ODbL** also asks that a public *derived database* be offered under ODbL. Rendered images and the game itself are a "Produced Work", which only needs the attribution. The compiled `roads.json` is a derived database: if it is ever published separately, publish it under ODbL.

## Reproducing the data

- Bavarian tiles are static files. The checksums were taken on 2026-12-23. The DGM1 tiles date from 2024-04-30 upstream and the LoD2 tile from 2026-10-20. Bavaria refreshes LoD2 from time to time; a refresh fails the checksum on purpose.
- The live OSM API is not reproducible, so we query Overpass for the state at `2026-12-01T00:00:00Z`. Overpass mirrors format the same snapshot differently (attribute order, user names), so the pin is a **canonical hash**: sha256 of the sorted `type id version` lines. Two mirrors gave the same canonical hash and different raw bytes.
- `data/control-points.json` holds coordinates computed independently with pyproj 3.7.1 / PROJ 9.5.1. The game uses proj4js; `geo.coord_error_max_m` checks the two against each other.

## Compiler choices

- **Terrain** keeps the DGM1 pixel centres (E/N + 0.5 m, pixel-is-area) without resampling. The render mesh uses every second pixel; `geo.terrain_mesh_rms_m` measures what that costs.
- **Buildings**: every LoD2 roof and wall polygon, triangulated in its own plane. A building is in the slice when its ground-surface centroid is. Heights are absolute (DHHN2016), so buildings are *not* snapped to the terrain.
- **Roads**: OSM `highway` ways clipped to the slice, densified to ≤ 2 m and draped on DGM1. Only about 1% of ways have a `width` tag, so widths come from `roadWidths` in `compiler/compile.ts` (assumed: residential 5 m, secondary 6.5 m, track 3 m, footway 1.5 m). The real street space between façades is wider; that is the most visible gap in the current look.

## Known data issues (measured, not bugs in our code)

- `geo.building_buried_count`: about 210 of 977 buildings have their LoD2 ground height more than 1 m below the DGM1 median under their footprint. These are mostly on slopes, where LoD2 uses the lowest ground point. None float.
- `geo.road_inside_buildings_m`: about 11 m of drivable OSM centreline runs through LoD2 footprints (passages, misaligned ways). Review before adding building collisions.
- `geo.terrain_mesh_max_m` reaches about 1.6 m at walls and embankments, where 2 m decimation cuts corners.

## Adding data

Add the entry to `data/sources.json` (url, sha256 or canonical hash, bytes, CRS, bounds, license, attribution, retrieved date), fetch it, use it in the compiler and add a geography metric that would catch a misplacement. Large files never go into Git. The next useful datasets:
- DOP20 aerial imagery: https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dop20rgb
- DOM20 surface model, to tell trees and walls apart: https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dom20
- Einzelbäume (single trees): https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=einzelbaeume
- DGM1 tiles `554_5517`, `555_5517` and `555_5519`, to extend the slice beyond N 5518000–5519000
