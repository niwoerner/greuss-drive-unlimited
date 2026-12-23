# Greuß Drive Unlimited

The foundation for an original browser racing game in a 1:1 Greußenheim, built from Bavarian open geodata (DGM1 terrain, DOP20 aerial imagery, LoD2 buildings) and OpenStreetMap roads.

There is no playable game yet. This repository holds the tooling to build one measurably: pinned, checksum-verified data and references, a deterministic map compiler for a 700 × 600 m slice around Kirchplatz, a benchmark-only Three.js renderer, a deterministic driving-simulation fixture, headless geography and driving evals, bit-exact software-rendered captures, and baseline comparison with repeat and negative controls.

```sh
.agents/setup          # Bun, deps, data (~170 MB), references, compile
bun run dev            # benchmark renderer: /?view=<id from evals/viewpoints.json>
bun run evaluate --name my-change
```

Agents: start with [AGENTS.md](AGENTS.md). Data and licenses: [docs/DATA.md](docs/DATA.md). References: [references/INDEX.md](references/INDEX.md). Results so far: [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

Terrain, cropped and downsampled DOP20 imagery and buildings: Datenquelle Bayerische Vermessungsverwaltung – www.geodaten.bayern.de ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Roads: © OpenStreetMap contributors (ODbL).
