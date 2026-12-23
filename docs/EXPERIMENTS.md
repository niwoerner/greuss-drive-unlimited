# Experiment log

Newest first. One entry per kept or reverted change: hypothesis, change, numbers before and after (from `evals/runs/<name>/compare.md`), decision. Frame times in an orb are SwiftShader numbers, not hardware results.

## 2026-12-23: continuous streets and village paving (`street-frontages`)

**Kept as a visual proposal.** Joining OSM strips before shading should remove grass slivers and let gutters turn around junctions. A half-metre distance grid paints asphalt, tracks and paths on the existing ground. Nearby LoD2 walls suggest 1.65–5 m of paving, fading out 12–14 m from walls. These are inferred edges, not surveyed kerbs. The first pass (`streets`) left broken paving at Kirchplatz and took 2,400 ms to load. Two distance sweeps replaced the wide wall search.

Against `32ecadf`, all geography and driving results stayed identical. Draws 16 → 15, triangles 276,068 → 266,366, world 3,120,081 bytes unchanged. The grid uses 6.72 MB at runtime. SwiftShader load 455 → 811 ms, frame p50 185.9 → 245.5 ms and p95 207.5 → 355.1 ms. Check GPU cost before adopting. All seven captures changed (2.753–14.855%); Hauptstraße loses the grass cuts, Kirchplatz keeps an open verge behind the pavement, and the aerial retains dirt tracks. No budget changes.

## 2026-12-23: baseline for the Kirchplatz slice

**Kept.** This is the first committed baseline (`evals/baseline`), rendered by the benchmark-only renderer. It covers a 700 × 600 m slice around Kirchplatz with 977 LoD2 buildings, 138 OSM road runs and DGM1 terrain.

| Area | Result |
|---|---|
| Geography | proj4 matches pyproj to < 1 mm. Rendered building vertices match LoD2 exactly. Terrain mesh RMS 0.065 m (max 1.6 m). Roads lie on OSM within 1 mm and on DGM1 within 1 mm. |
| Source data | 0 floating buildings and 210 "buried" ones (LoD2 ground > 1 m below DGM1, on slopes). 11 m of drivable centreline crosses building footprints. |
| Driving | 0–100 km/h in 6.9 s, 100–0 km/h in 39.8 m, 0.56 g at 15 m/s with an understeer ratio of 1.41. The village loop (Hauptstraße → Würzburger Straße, 530 m) finishes in 85.6 s with 0.13 m mean and 1.1 m max deviation. Same end state at 30/47/60/144 FPS. |
| Performance | 16 draw calls, 276k triangles in the chase view including the shadow pass, 3.1 MB world. SwiftShader p50 frame about 190 ms (CPU, informational). |
| Controls | The repeat control gives byte-identical PNGs for all 7 views and identical metrics. The negative control catches a 2 m building shift (3 geography metrics, 5–20% pixels in every view) and grip 1.0 → 0.8 (braking 39.8 → 48.6 m). |

Weaknesses to attack next, in rough order of visible impact:
1. Street space reads as grass between narrow road ribbons and façades. Real streets are paved wall to wall.
2. Untextured terrain. DOP20 aerial imagery would fix the patchwork.
3. Flat-shaded walls without windows, doors or plinths.
4. No collisions with buildings: the simulated car drives through them.

## 2026-12-23: rear tyres stiffer than front (during baseline work)

**Kept.** At first the skidpad scenario spun the car: 0.12 g and the speed fell to 4 m/s. Cause: tyre stiffness was proportional to axle load on both axles, which makes the model neutral-steering, and the rear drive force then tipped it into oversteer. Fix: `stiffnessFront: 8`, `stiffnessRear: 12`. Steady state is now 0.56 g on a 40 m radius against a 28.6 m kinematic radius, which is stable understeer like a road car. `drive.skidpad_understeer_ratio` (target 1–2) now guards it.
