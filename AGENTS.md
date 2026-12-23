# Greuß Drive Unlimited: agent guide

Foundation for an original browser racing game set 1:1 in Greußenheim (Lower Franconia), built from open geodata.
The repository is the product for now: every change must show up as a measured difference against a committed baseline.
There is deliberately no playable app yet (no player controls, game UI or game loop). `src/bench.ts` is a benchmark-only renderer and `src/sim/car.ts` a deterministic simulation fixture; gameplay starts only when the owner asks for it.

## The loop

1. Pick one weakness. Read `evals/runs/<latest>/compare.html` or the baseline images in `evals/baseline/images/`.
2. Read the relevant reference (`references/INDEX.md`, `docs/DATA.md`) before writing code.
3. Change **one thing**.
4. `bun run evaluate --name <short-change-name>` runs geography, driving, capture and perf, then compares with `evals/baseline`. Exit code 1 means a target failed or a metric regressed beyond its tolerance.
5. Look at the images yourself (`evals/runs/<name>/compare.html` shows baseline, run and diff side by side). A pixel diff says *that* a view changed, not whether it got better.
6. Keep or revert. When you keep a change that moves metrics or images, run `bun run baseline evals/runs/<name>` and commit the baseline **in the same commit** as the change.
7. Add an entry to `docs/EXPERIMENTS.md`: hypothesis, change, numbers before and after, and the decision. Reverted experiments are worth logging too.

Never loosen a tolerance or a target to make a run pass without saying so in the commit and the experiment log.
`pfarrgasse` is a held-out view: it is captured and compared, but do not tune looks against it.

## Commands

| Command | What it does | Time in an orb |
|---|---|---|
| `.agents/setup` | pinned Bun, `bun install --frozen-lockfile`, fetch and verify data and refs, compile | ~2 min cold, ~5 s warm |
| `bun run dev` | benchmark renderer at the Vite URL, `/?view=<id>` (in an orb: `amp orb services ensure`, portal "Benchmark renderer") | |
| `bun run compile` | `.cache/data` → `public/world` (deterministic, prints the world hash) | 1 s |
| `bun run eval:geo` / `bun run eval:drive` | one eval family, metrics JSON on stdout | 1 s / 0.1 s |
| `bun run capture --out dir` | render all viewpoints + frame benchmark in headless Chrome | 15 s |
| `bun run evaluate --name x` | all of the above + compare with baseline | 25 s |
| `bun run compare <runDir> [baselineDir]` | compare any two runs | 1 s |
| `bun run baseline <runDir>` | promote a run to `evals/baseline` | |
| `bun run control:repeat` | compile twice, evaluate twice: must be identical | 45 s |
| `bun run control:negative` | inject a 2 m building shift and lower tyre grip: both must be caught | 25 s |
| `bun run typecheck` | `tsc --noEmit` | 5 s |
| `bun tools/fetch.ts --refs --all-refs` | also fetch the on-demand references | |

Driving evals accept parameter overrides for quick experiments: `bun evals/driving.ts --param mu=0.9`.

## What is real, what is software, what is planned

- **Measured on real data:** coordinates (proj4 vs pyproj control points), LoD2 building placement, DGM1 terrain mesh error, DOP20 texture registration, OSM road placement and draping, building base vs terrain, roads crossing building footprints.
- **Measured on our own model:** driving metrics come from `src/sim/car.ts`, a single-track model. They show plausibility and regressions, not realism against a real car.
- **Software rendering:** captures use SwiftShader in headless Chrome. Images are bit-exact for the same Chrome and SwiftShader build, which makes them good regression detectors. Frame times are marked `(info)` and never fail: they come from the orb CPU, **not from a GPU**. Draw calls, triangles and download size do not depend on hardware and are gated.
- **No hardware results exist yet.** Check the 60 FPS target on a real laptop GPU before you claim it.
- **Kirchplatz only:** detailed façades, kerbs, vegetation and church grounds. The terrain metrics cover the base mesh before the visual terrace and stair cuts.
- **Planned, not built:** player controls and game UI, building collisions, LOD/streaming beyond this one slice, audio, more vehicles, laps/racing, multiplayer, a photo reference set.

## Conventions

- Game coordinates: x = east, y = up, z = south, 1 unit = 1 m, origin at Kirchplatz EPSG:25832 (555023, 5518319), y = DHHN2016 height − 250 m. Heading is degrees clockwise from north. Everything goes through `src/world/coords.ts`.
- The slice is E 554673–555373, N 5518019–5518619 (700 × 600 m). Extending it means adding DGM1/DOP20/LoD2 tiles to `data/sources.json` with checksums.
- The simulation (`src/sim`) is pure and runs on a fixed 120 Hz step. Keep it free of DOM, Three.js and randomness so headless evals stay valid.
- Never commit source data or compiled worlds (`.cache/`, `public/world/` are ignored). Commit `evals/baseline/` only.
- A changed upstream file fails its checksum in `bun run fetch` on purpose. Inspect the `.mismatch` file, then update `data/sources.json` deliberately and re-baseline.
- Attribution in `index.html` (`#credits`) is a license requirement (CC BY 4.0 and ODbL). Keep it visible.
- Fuji Drift is an engineering reference, not a game to clone. Its code is MIT: when you copy more than an idea, keep its copyright notice next to the code. Do not take its assets, names or map.

## Layout

```
compiler/      osm.ts (parser, canonical hash), compile.ts (sources -> public/world)
src/           bench.ts (benchmark renderer, window.greuss dev API), scene.ts (meshes, sun, car)
src/sim/       car.ts: deterministic driving model (fixture for evals and the benchmark)
src/world/     coords.ts, heightfield.ts, terrainMesh.ts: shared by compiler, game and evals
evals/         geography.ts, driving.ts, lib.ts, viewpoints.json, baseline/ (committed)
tools/         fetch, capture, evaluate, compare, baseline, controls
data/          sources.json (pinned datasets), control-points.json (pyproj)
references/    refs.json (pinned repos), INDEX.md (what to read and why)
docs/          DATA.md (sources, licenses, known data issues), EXPERIMENTS.md (log)
```

## Dev API (browser, `window.greuss`)

`setView(id)`, `setTime('17:30')`, `teleport({ lat, lon, heading })` or `teleport({ x, z, heading })`, `capture()` (PNG data URL), `info()`, `benchmark(frames)`. The page renders once on load and only on request after that. Use `?view=<id>` for the first view, `?world=<folder under public>` for another compiled world and `?time=HH:MM` for the sun position (21 June).
