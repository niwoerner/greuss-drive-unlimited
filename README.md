# Greuß Drive Unlimited

The foundation for an original browser racing game in a 1:1 Greußenheim, built from Bavarian open geodata (DGM1 terrain, DOP20 aerial imagery, LoD2 buildings) and OpenStreetMap roads.

For a keyboard driving preview, open [/?drive](http://127.0.0.1:5173/?drive) after starting Vite. Use WASD or arrows to drive, Space to brake, C to switch between eye level and chase, and R to reset. Press M for the [aerial map](http://127.0.0.1:5173/?drive&map) and click a highlighted street to change your starting point. M or Esc resumes without moving. T cycles morning, afternoon and two evening presets. Use `?drive&noTemporal` to skip the driving-only temporal filter. Buildings have no collisions. Leaving the slice resets the car. The default URL remains the benchmark.

This repository holds the tooling to build one measurably: pinned, checksum-verified data and references, a deterministic map compiler for a 700 × 600 m slice around Kirchplatz, a Three.js renderer with an optional driving preview, a deterministic driving-simulation fixture, headless geography and driving evals, bit-exact software-rendered captures, and baseline comparison with repeat and negative controls.

```sh
.agents/setup          # Bun, deps, data (~170 MB), references, compile
bun run dev            # benchmark renderer: /?view=<id from evals/viewpoints.json>
bun run evaluate --name my-change
```

Agents: start with [AGENTS.md](AGENTS.md). Data and licenses: [docs/DATA.md](docs/DATA.md). References: [references/INDEX.md](references/INDEX.md). Results so far: [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

Terrain, cropped and downsampled DOP20 imagery and buildings: Datenquelle Bayerische Vermessungsverwaltung – www.geodaten.bayern.de ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Roads: © OpenStreetMap contributors (ODbL).
