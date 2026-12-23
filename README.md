# Greuß Drive Unlimited

[Building survey](docs/survey/README.md) · Run `bun run survey:dev` and open the [coverage map and comparisons](http://127.0.0.1:5176/tools/survey/).

The foundation for an original browser racing game in a 1:1 Greußenheim, built from Bavarian open geodata (DGM1 terrain, DOP20 aerial imagery, LoD2 buildings) and OpenStreetMap roads.

Start Vite, then open the [driving preview](http://127.0.0.1:5173/?drive), [evening chase camera](http://127.0.0.1:5173/?drive&chase&time=19:30) or [aerial map](http://127.0.0.1:5173/?drive&map). The default URL remains the benchmark.

| Control | Action |
|---|---|
| WASD or arrows | Accelerate, steer, brake and reverse |
| Space | Brake |
| C | Toggle driver height and chase view |
| Drag in chase view | Orbit the car. Scroll to zoom, double-click to centre. Driving away recentres automatically. |
| T | Cycle 08:00, 15:00, 19:30, 20:45, 21:30 and 22:00 |
| M | Pause and choose a road. Shift-click to start facing the other way. M or Esc resumes. |
| R | Reset to the selected starting point |
| G | Toggle generated engine, tyre and impact sounds (off at launch) |
| H | Hide or restore the driving controls, minimap and instruments |

[Assisted driving](http://127.0.0.1:5173/?drive&chase) is the default. Hold a turn to slow into a tighter bend, lift off to slow down or use Space for a fast stop. Holding S while driving forward brakes, waits 0.3 seconds at rest and then reverses. Release and tap S again to back up immediately. Overlapping steering keys favour the latest press. The [simulation option](http://127.0.0.1:5173/?drive&chase&simulation) keeps the tyre-force model with keyboard brake assist. Both are game models.

The driving view can reduce rendering resolution during sustained slow frames and returns to full detail after stopping. The HUD stays sharp. Use [native resolution](http://127.0.0.1:5173/?drive&chase&native) to disable scaling.

Short steering taps make small corrections. Hold a key to build steering lock, including before moving off. Grip varies with the four tyre positions on asphalt, paving, paths and soft ground. Dry grip values and the gear display are approximations. The arrow on the small map points ahead. The large map stays north-up. [Low beams and room lights](http://127.0.0.1:5173/?drive&chase&time=21:30) come on automatically at dusk.

Leaving the measured slice resets the car. Building footprints, parked cars, tree trunks, bus shelters and benches stop or deflect the car. The map skips obstructed starts. Kerbs, hedges and small props remain passable. Use `?drive&noTemporal` to skip the driving-only temporal filter. After pulling compiler changes, rerun `bun run compile` before launching the preview.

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
