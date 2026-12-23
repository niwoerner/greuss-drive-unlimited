# References

Code references are pinned in `refs.json` and checked out by `bun run fetch` into `.cache/refs/<id>`: only the listed paths, blobless. Read them for technique. Copy code only when its license allows, and keep the notice next to the copied code.

## Fuji Drift: `.cache/refs/fuji-drift` (MIT, commit 43dff10)

A polished Three.js driving game on a hand-authored spline track. Use it for engineering patterns. Do not take its map, assets, names or look. Files that are worth reading:

| File | Learn |
|---|---|
| `src/driving.ts` | single-track model at 120 Hz: friction-circle `tire()`, filtered load transfer, handbrake, wall contacts. `src/sim/car.ts` borrows the ideas, not the code. |
| `src/ride.ts`, `src/powertrain.ts` | suspension per wheel; gearbox and RPM model (we have neither yet) |
| `src/chase.ts` | damped chase camera that follows through slides |
| `src/replay.ts`, `test/replay.test.ts` | deterministic input replay |
| `test/driving.test.ts`, `test/handling.test.ts` | headless handling tests as behaviour specifications |
| `scripts/benchmark.mjs` | Playwright frame benchmark; reads back one pixel per ten frames to include GPU work |
| `src/landscapeShadow.ts`, `src/roadShadow.ts`, `src/terrainOcclusion.ts`, `src/ambientOcclusion.ts` | baked shadows and occlusion for large static scenes |
| `src/reflections.ts`, `src/reflectionBatches.ts`, `src/lens.ts`, `src/temporal.ts` | car paint reflections, lens effects, temporal stability |
| `src/villageSurfaces.ts`, `src/frontage.ts`, `src/street.ts` | dressing village streets (kerbs, frontage). Directly relevant to our biggest visual gap |
| `src/mapProjection.ts` | projection helpers |
| `AGENTS.md`, `DEVELOPMENT.md`, `PRECOMPUTATION.md` | how that project runs its agents and precomputation |

## Libraries we already pin (read the source in `node_modules`)

- Three.js 0.188.0: `node_modules/three/src`. Read `renderers/webgl`, `lights/DirectionalLightShadow.js` and `objects/InstancedMesh.js` before adding render features.
- proj4 2.23.0, geotiff 3.0.5, earcut 3.3.0, pixelmatch 8.0.0, playwright-core 1.66.1, vite 8.4.5.

## On demand (`bun tools/fetch.ts --refs --all-refs`)

- OSM2World (commit 8a1c17e, MIT): `core/src/main/java/org/osm2world/world/modules/RoadModule.java` turns OSM tags (lanes, width, surface, sidewalks) into 3D street geometry.
- meshoptimizer (commit 67a14bf, MIT): simplification and compression for LOD and download size.

## Not pinned, still useful

- OSM wiki on highway width and surface tags: https://wiki.openstreetmap.org/wiki/Key:width
- Rapier physics (Apache-2.0), if rigid-body collisions are ever needed: https://github.com/dimforge/rapier
- Poly Haven (CC0) and ambientCG (CC0) for textures: https://polyhaven.com/, https://ambientcg.com/
- LearnOpenGL shadows and PBR chapters: https://learnopengl.com/

## Art direction (look, do not copy)

Forza Horizon, Gran Turismo, Assetto Corsa and BeamNG.drive for road feel and lighting. Kingdom Come: Deliverance for believable Central European villages. Real Greußenheim photos are the ground truth. None are in the repo yet: add each with its position, heading, camera height and field of view, and blur faces and plates first.
