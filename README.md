# Greuß Drive Unlimited

The foundation for an original browser racing game in a 1:1 Greußenheim, built from Bavarian open geodata (DGM1 terrain, DOP20 aerial imagery, LoD2 buildings) and OpenStreetMap roads.

Start Vite, then open the [driving preview](http://127.0.0.1:5173/?drive), [evening chase camera](http://127.0.0.1:5173/?drive&chase&time=19:30) or [aerial map](http://127.0.0.1:5173/?drive&map). The default URL remains the benchmark.

| Control | Action |
|---|---|
| WASD or arrows | Accelerate, steer, brake and reverse |
| Space | Brake |
| C | Toggle driver height and chase view |
| T | Cycle morning, afternoon and two evening presets |
| M | Pause and choose a road. Shift-click to start facing the other way. M or Esc resumes. |
| R | Reset to the selected starting point |

Leaving the measured slice resets the car. Building footprints and parked cars stop or deflect the car. The map skips obstructed starts. Kerbs, trees and small props remain passable. Use `?drive&noTemporal` to skip the driving-only temporal filter. After pulling compiler changes, rerun `bun run compile` before launching the preview.

This repository holds the tooling to build one measurably: pinned, checksum-verified data and references, a deterministic map compiler for a 700 × 600 m slice around Kirchplatz, a Three.js renderer with an optional driving preview, a deterministic driving-simulation fixture, headless geography and driving evals, bit-exact software-rendered captures, and baseline comparison with repeat and negative controls.

```sh
.agents/setup          # Bun, deps, data (~170 MB), references, compile
bun run dev            # benchmark renderer: /?view=<id from evals/viewpoints.json>
bun run evaluate --name my-change
bun tools/check-drive.ts  # preview smoke test, same GREUSS_CHROME as evaluate
bun test test/reverse.test.ts
```

Agents: start with [AGENTS.md](AGENTS.md). Data and licenses: [docs/DATA.md](docs/DATA.md). References: [references/INDEX.md](references/INDEX.md). Results so far: [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

Terrain, cropped and downsampled DOP20 imagery and buildings: Datenquelle Bayerische Vermessungsverwaltung – www.geodaten.bayern.de ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Roads: © OpenStreetMap contributors (ODbL).
