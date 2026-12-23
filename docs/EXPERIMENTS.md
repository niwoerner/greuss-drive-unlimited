# Experiment log

Newest first. One entry per kept or reverted change: hypothesis, change, numbers before and after (from `evals/runs/<name>/compare.md`), decision. Frame times in an orb are SwiftShader numbers, not hardware results.

## 2026-12-23: outer tree cover and eaves (`canopies`)

**Kept.** Exposed terrain and roofs with no overhang made the village edge look flat. Estimated 650 tree locations from the aerial photo outside the detailed centre, excluding roads and roof bounds. Three intersecting cutouts per site keep the distant canopy light but can look flat up close. Extended 560 perimeter segments on 77 buildings, with shadow-casting soffits and fascia.

Versus 8bda5e7, aerial changed 2.660%, Hauptstraße 0.170%, Würzburger Straße 0.155%. Draws 37 → 41, triangles 741,369 → 758,129, world bytes unchanged at 5,096,313. Concurrent SwiftShader run p50 633.3 → 829 ms, p95 774.3 → 1412.1 ms, load 19.78 → 22.14 s. No gated regressions. Real GPU performance remains unmeasured.

In the preview, hover highlights the street and heading, Shift-click reverses the selected direction and `?drive&chase` starts behind the car. Added emissive lamp masks to the existing coupé batches. Chrome at 19:30 showed red brake and white reverse lamps. The stationary view before braking and after release was byte-identical. The preview smoke test passed after moving the street label assertion before map dismissal. It verified that pressing Shift at a fixed cursor position changed the heading arrow and releasing it restored the original map pixels. The preview pauses on blur and discards temporal history at rest to avoid stale brake illumination.

## 2026-12-23: parked hatchbacks (`parked`)

**Kept.** Comparing [Hauptstraße in Street View](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=49.8140909,9.7644925&heading=268) with our empty street suggested adding parked cars for scale. Used an original hatchback in two colours, with tyre heights from the mesh and projected contact shade. The sites are estimates chosen from OSM road widths, LoD2 clearances and our own planting. No Google imagery in the world. The nearer car is partly cropped by the Hauptstraße camera.

Versus 61698d6, Hauptstraße changed 9.473% and Würzburger Straße 0.496%. Draws 36 → 37, triangles 738,905 → 741,369, bytes unchanged at 5,096,313. Informational SwiftShader p50 598 → 633.3 ms and p95 1020.6 → 774.3 ms. No gated regressions. The driving preview skips the initial unused chase render. `bun tools/check-drive.ts` passed including start from map.

## 2026-12-23: village depth and handling (`village-depth`)

**Kept.** Generic elevations looked identical and the land stopped abruptly. The façade shader now recesses openings by view angle, varies shutters and blinds and shades gutters and doors. Added 15 garden beds and three courtyard trees. In the intermediate `facades` run, Würzburger Straße changed 15.720%, Birkenfelder descent 5.684%, and triangles rose 721,477 → 730,937. Then packed plant contact shading in the existing turf texture and added a continuous, estimated landscape outside the survey. The new background is scenery only.

Final versus 2ec6293: Würzburger Straße 15.817%, aerial 18.873%, draws 35 → 36, triangles 721,477 → 738,905, 5,096,313 bytes unchanged. The new gardens break up the bare paving and the aerial view no longer ends in sky. Concurrent SwiftShader run p50 656.9 → 598.0 ms, load 27.40 → 32.12 s. No gated regressions. Unchanged limits.

Driving now reuses static first-person shadows for 24 m, filters moving views using depth-checked previous frames and varies daylight with elevation. This follows the ideas in Fuji Drift's temporal, daylight and landscape shadow modules. The preview adds damped suspension and steered, rotating wheels. Chrome verified the map, the 20:45 light preset and forward/brake/reverse/reset (0 → 6 → 0 → 8 → 0 km/h). These preview-only features are outside the fixed frame benchmark.

Reverse lateral forces now oppose slip in both directions. From −6 m/s with quarter right lock for 1 s then release for 2 s, lateral speed after release fell from 30.372 to <0.001 m/s. All 44 reverse test assertions pass and all forward driving metrics match. Reverse in the preview is limited to about 18 km/h.

## 2026-12-23: sky visibility and street detail (`village-light`)

**Kept.** Nearby roofs should reduce the diffuse light reaching the ground. Integrated 32 horizon directions over LoD2 roofs and DGM1 at compile time. The 1 m mask on terrain and kerbs models visibility with an estimated warm fill, without simulating light bounces. Two compiles gave identical manifests and masks. In isolation (`daylight`) the largest change was 0.069% at Kirchplatz. The effect is subtle.

Road wear on the previous 3269724 baseline changed Würzburger Straße by 0.036%. Adding crown shading and leaf transmission changed Kirchplatz by 11.159% versus that baseline. Dropped a prototype hatchback in favour of the incoming reflective coupé. Integrated the new garden normals and kept procedural shoulder patches outside the newer Hauptstraße repair. Against 0440459 the combined run changed Kirchplatz 18.063%, chase 10.417% and Würzburger Straße 0.131%. The trees have darker interiors and less uniform highlights. Draws stayed at 35, triangles 721,497 → 721,477, bytes 4,676,313 → 5,096,313. Different Chrome and SwiftShader builds, concurrent tests. Informational load 11.37 → 27.40 s, p50 2350.9 → 656.9 ms. No gated regressions.

The new M map reuses the loaded orthophoto and OSM lines for road selection. Chrome picked Hauptstraße and drove the coupé from 0 to 6 km/h, braked to 0, reversed to 2 and reset to 0. The map and controls run only under `?drive`.

## 2026-12-23: opt-in driving preview (`drive-preview`)

**Kept locally.** A keyboard loop behind `?drive` should allow street-level inspection while leaving fixed views reproducible. Reused the 120 Hz model with driver and chase cameras. Chrome smoke test went from 0 to 7 km/h, braked to 0, reversed to 2 km/h and reset to 0.

Geography and driving metrics unchanged. Draw calls stayed at 34, triangles at 683,410 and world size at 4,676,313 bytes. Zero failures or views flagged. Chrome and SwiftShader builds differed (maximum image difference 0.062%, informational load time 9.75 → 12.18 s with concurrent smoke testing). Retained the original benchmark baseline.

## 2026-12-23: metallic blue coupé (`coupe-clearcoat`)

**Kept for visual review.** The block car had no curved surfaces to reflect the village. Built an original 7,594-triangle coupé in five material batches. Compared bright blue standard paint with deeper blue under clearcoat. Kept the latter because reflected buildings remain visible across the flank. Fit the car to the four tyre positions on the rendered ground and shade the paving beneath it. The glass is opaque and the wheels are fixed to the model. Driving physics did not change.

Following the approach in Fuji Drift's `reflections.ts`, a 128 px cube camera captures the surroundings without the car. The cache refreshes on relocation, time changes or after 4 m of driving. A refresh at Kirchplatz took 159 draws and 4,398,296 triangles including the main view. The benchmark's last frame reuses the cache: 37 → 35 draws and 706,869 → 721,497 triangles versus `ecb4ab3`. World bytes stayed at 4,676,313; the model is generated by the client. SwiftShader load rose from 6,755.5 to 11,365.6 ms, p50 from 2,323.3 to 2,350.9 ms and p95 from 2,582.4 to 2,758.6 ms. Measure refresh spikes on hardware before using this in a game loop.

Chase changed 3.172%. All seven car-free views matched the previous baseline byte for byte and all eight captures repeated exactly. No thresholds changed.

## 2026-12-23: the Hauptstraße bend (`haupt-corner`)

**Kept.** The entry steps projected into the road. The eastward July 2022 view shows them descending along the house. Turned the flight, widened the bottom treads and tapered the house-side kerb and asphalt together by up to 1.65 m. This is a visual estimate, not a change to the OSM path or driving model. Also varied clay courses and limestone blocks, framed the timber gates and modeled lamp arms, sign fittings and their shadows.

Against `69842e6`, Hauptstraße changed 0.808%, Birkenfelder descent 0.062%. All eight PNGs repeated exactly. Draws 36 → 37, triangles 700,444 → 706,869, world bytes unchanged at 4,676,313. SwiftShader p50 2,216.5 → 2,323.3 ms, p95 2,810.8 → 2,582.4 ms. No thresholds changed.

## 2026-12-23: reflected façades and asphalt repairs (`street-glass`)

**Kept.** The repeating window grid in glass had no relation to the opposite buildings. Each detailed pane now tests its reflection against up to 16 nearby facing walls, using their actual layout, inferred openings and paint. This approximation excludes trees and roof planes. Tinting only the reflection data red changed 13,867 pixels by more than 15 red levels on the church approach, 596 on Hauptstraße and none on Würzburger Straße. On Hauptstraße a bounded 7 m utility repair and weathered valve surround replace the stripe that followed the kerb. Their placement is inferred.

Against `08096cd`, the church approach changed 1.329%, Hauptstraße 0.112% and Kirchplatz 0.186%. All eight PNGs repeated exactly. Unchanged 36 draws, 700,444 triangles and 4,676,313 world bytes. The profile texture and extra pane coordinate use runtime memory. SwiftShader p50 went from 2,278.4 to 2,216.5 ms and p95 from 3,136.9 to 2,810.8 ms. No tolerance changes.

## 2026-12-23: sunlight under the balcony (`courtyard-light`)

**Kept.** The timber deck looked detached because only the building shell blocked the sun. In `overhangs`, letting trim that projects more than 20 cm cast shadows changed 1.553% of Hauptstraße and added 17,138 shadow triangles. The deck now shades the drive and the gate shades the pavement. Compared two sunlight strengths at 15:00 and kept 3.15 over 3.55 to preserve detail on the shaded church approach.

Replaced uniform plaster streaks with runoff at sill ends and patchy splash near grade. Grouped garden shoots into individual crowns with softer leaf lighting (104 fewer triangles). Against `3269724`, the combined pass changed 3.451% of Hauptstraße, 2.094% of the church approach and 0.855% of Kirchplatz. All eight PNGs repeated exactly. Driving, geography, thresholds and world bytes (4,676,313) stayed unchanged.

Draws rose from 34 to 36 and triangles from 683,410 to 700,444. SwiftShader p50 fell from 2,395.4 to 2,278.4 ms while p95 rose from 2,873.2 to 3,136.9 ms. No hardware measurement.

## 2026-12-23: Hauptstraße at eye level (`haupt-reality`)

**Kept locally for review.** Repeated windows and bare road edges made individual houses hard to recognize. Used July 2022 Street View at [Hauptstraße 6](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=49.8140909,9.7644925&heading=268) and Hauptstraße 1 as visual references for twelve elevations and five planted frontages. Dimensions are estimates. The exact Kirchplatz and Birkenfelder descent cameras had no imagery.

Added the timber balcony over the green garage, varied blinds and curtains, garden walls, wiring, patched asphalt and brick paving. Scanned clay and stucco, softer daylight and wider contact shading give the surfaces relief. Replaced 374 patchy apron quads with two textured slopes and reduced planting from 40 to 30 clusters per metre to stay within budget.

Against `a1f5f37`, Hauptstraße changed 76.291%, Kirchplatz 16.328% and the church approach 21.182%. All eight images repeated byte for byte. Two compiles gave `fca36b9ed650`. Geography, driving and thresholds stayed unchanged. Draws rose from 31 to 34, triangles from 664,507 to 683,410 and world size from 4,259,187 to 4,676,313 bytes. SwiftShader p50 went from 1,959.3 to 2,395.4 ms and p95 from 3,964.2 to 2,873.2 ms. The earlier run shared CPU time with the survey. Neither measures GPU performance.

## 2026-12-23: street materials and frontage depth (`street-depth`)

**Kept locally for review.** Flat asphalt, identical doorways and smooth grass made the village look uniform from a car. Compared with `6a8678f`, the finished pass changed 5.432% of Kirchplatz, 20.211% of the church approach and 1.785% of Hauptstraße. All eight PNGs repeated exactly. Two compiles gave `d6c39be848fe` and geography and driving metrics stayed identical.

- `stone-scans`: Poly Haven colour and normal maps added 457,442 bytes without geometry. The first trial carried the same joints across the kerb. Turned the road courses across the street, kept the footway separate and toned down the brown tint. Median software frame time went from 1,479.2 to 1,852.1 ms.
- Frontages: varied entrances, timber gates and projecting eaves. The stepped gable and yellow walls near the memorial follow the [local photograph](https://commons.wikimedia.org/wiki/File:D-6-79-141-4_Greu%C3%9Fenheim_20220106_0038.jpg). Their placement and dimensions are inferred. Fewer shutters meant a net reduction of 1,904 triangles.
- Lawn: added soil at two tree bases and short grass at the church bank (+6,565 triangles, one draw). The terrain shader paints the worn border before paving so the grass texture cannot spill onto paving.

Combined: 30 → 31 draws, 659,846 → 664,507 triangles, 3,801,745 → 4,259,187 bytes. SwiftShader p50 rose to 1,959.3 ms, p95 from 1,761.1 to 3,964.2 ms. The additional street survey overlapped the benchmark, so the timing includes CPU contention. No GPU result or tolerance changes.

## 2026-12-23: daylight and materials (`clear-day`)

**Kept locally for visual review.** Hard edges, black windows and saturated foliage made the centre look illustrated. Compared with `52d1bc6` at the same 15:00 sun angle, Kirchplatz changed 36.091% and the church approach 43.750%. Geography and driving stayed unchanged. A second capture matched all eight PNGs byte for byte.

| Experiment | Observation and decision |
|---|---|
| `optics` | Adapted contact shading from Fuji Drift's `temporal.ts` (MIT notice in `src/fuji-drift.LICENSE`). Resolve four samples in linear light, shade nearby corners from depth, then apply ACES. No previous frames needed. Kept the brighter fill after comparing dark recesses. One additional draw and triangle, SwiftShader median 880.1 → 1,448.7 ms. |
| `finish-balanced` | Strong grit made a checkerboard. Filtered paving joints separately along each axis and varied silt along kerbs. Near-camera green-channel jumps over 35 levels fell from 2.59% to 0.50% in the test crop. |
| `softer-finishes` | Filtered plaster and reflected sky softened window outlines. Rejected a continuous damp stripe. The street below the reflected sky is approximate. Church approach changed 4.413% in isolation. |
| `foliage-grain` | Finer leaves alone looked dark. Changed shoot normals, filtered edge-on clusters and tapered branches on the same 25 trees. Added 4,400 triangles. Kirchplatz changed 17.056% in isolation. |
| `daylight` → `clear-day` | Fog applied before tone mapping washed out rooftops. Reducing density from 0.00165 to 0.00072 took the aerial difference from 45.830% to 7.879% against the previous baseline. |

Combined: 29 → 30 draws, 655,445 → 659,846 triangles, unchanged 3,801,745 compiled world bytes. Runtime memory increases for bark, plaster and the multisampled colour and depth buffers. SwiftShader p50 rose from 880.1 to 1,479.2 ms and p95 from 1,077.5 to 1,761.1 ms. Accepted for this visual study only. No hardware measurement or tolerance changes.

## 2026-12-23: Kirchplatz at driver height (`kirchplatz-detail`)

**Kept locally for visual review.** The first pass looked flat. We limited the detailed geometry to the church and roughly 70 m around it, prioritizing realism over the previous rendering budget as requested. The new `church-approach` camera covers the retaining wall and recessed windows that the other seven cameras miss.

| Experiment | Observation and decision |
|---|---|
| Paving (`paving`, against `sky`) | DOP20 and [Kirchplatz 4-002](https://commons.wikimedia.org/wiki/File:Greu%C3%9Fenheim,_Kirchplatz_4-002.jpg) suggest pale setts. Used those on the living street and patched asphalt around it. Raised kerbs, drainage rows and ironwork are inferred. Wall proximity reduces indirect light. Added 14,690 triangles and one draw. |
| Façades (`kirchplatz-recesses`, isolated against `f76812d`) | Inset glass and doors, sills, eaves and gutters give 71 buildings depth. [Local houses](https://commons.wikimedia.org/wiki/File:D-6-79-141-4_Greu%C3%9Fenheim_20220106_0038.jpg) informed finishes, not exact openings. Added 242,732 triangles and 26.4 MB of runtime buffers. In the combined view a thin wall triangle split one window diagonally. Checking all three vertices against the wall plane restored it. |
| Trees (`trees-mips`, isolated against `f76812d`) | Placed 25 crowns from DOP20, with heights and 11 low plantings estimated from [church photographs](https://wuerzburgwiki.de/wiki/St._Bartholom%C3%A4us_(Greu%C3%9Fenheim)). Added 58,052 triangles and four draws including shadows. |
| Church grounds (`church-grounds`, isolated against `f76812d`) | DGM1 breaks guided the masonry, photos guided the ironwork, lamps and monuments. The eastern stairs follow OSM and estimated levels. Added 72,594 triangles, six draws and about 16 MB of textures. Downward rays at 72 drivable centreline samples in the refinement area found no missing terrain or intersections with the grounds. Maximum surface change there was 9.5 mm. |

Against `sky`, the combined run exceeded the draw-call and triangle tolerances: 17 → 29 calls and 268,821 → 655,445 triangles. No targets or tolerances changed. Compared with the owner's first preview (`f76812d`), the world grew from 3,617,543 to 3,801,745 bytes, entirely from clouds. SwiftShader p50 rose 299.1 → 880.1 ms and load 1.05 → 5.23 s. These are CPU results. Kirchplatz changed 52.495% of pixels, chase 41.584%. Base geography and driving metrics stayed identical. The high-detail batch submits hidden façades too; check GPU cost and visibility before expanding it.

## 2026-12-23: daylight at Kirchplatz (`sky`)

**Kept.** A real cloud layer, warmer sunlight, distance haze and closer contact shadows should give the village depth. Crop a CC0 panorama above the skyline and align the glow with the June sun. The first 4096 shadow map and heavy fog washed out the aerial view (`daylight`, 471.3 ms p50). A 3072 map over 210 m and lighter haze keep detail at driver height. The cloud seam needed explicit texture gradients.

Against `church-final`, 16 → 17 draws, 267,861 → 268,821 triangles, 3,617,543 → 3,801,745 world bytes. SwiftShader p50 299.1 → 424.1 ms. All seven views changed; original geography and driving results stayed fixed. Cloud placement is illustrative, not a weather reconstruction.

## 2026-12-23: St. Bartholomäus (`church-final`)

**Local prototype.** To distinguish the church from other shells, fit sandstone courses, openings, clock and finial to DEBY_LOD2_433949. Six photos aligned to LoD2 corners informed placement. References included Wikimedia Commons “Greußenheim, Kirchplatz 4” 001–004, D-6-79-141-3 views and WürzburgWiki “Greussenheim Sankt Bartholomaeus 01 20250513”. Photos suggest a taller spire, but we retained the source apex rather than extrapolate. Trim receives shadows without casting its own.

Against `village`, calls rose 15 → 16 and triangles 266,366 → 267,861. Kirchplatz changed about 1.44%. Against the original map the combined prototype adds 497,462 world bytes, saves 8,207 triangles and keeps every original geography and driving metric unchanged. SwiftShader p50 rose 185.9 → 299.1 ms. Hardware cost remains unknown.

## 2026-12-23: terrain and façades over paved streets (`village`)

**Local prototype.** All seven views changed (8.183–24.103%) versus `street-frontages`. Draw calls stayed at 15 and triangles at 266,366. SwiftShader p50 went from 245.5 to 316.7 ms. The village reads better from above than from street level: the flat, repeated openings and lack of depth at the kerb remain visible. This is a checkpoint for comparison, not the visual target.

### Inferred Franconian finishes (`franconian`, isolated against 32ecadf)

Metre-scale openings and stone bases should give the shells a sense of scale. The material estimates storeys, shutters, windows, doors, plinths and roof courses. Sampling grade at each door bay fixed a suspended door on Birkenfelder Straße. Layouts can still repeat or miss uneven ground. The only shell over 20 m gets ivory and slate following the [Kirchplatz reference](https://commons.wikimedia.org/wiki/File:Greu%C3%9Fenheim,_Kirchplatz_4-003.jpg). Revisit that selector before expanding the slice. Building vertex error stayed 0 m. The chase view changed 14.052%, with no extra draws, triangles or world bytes. Runtime attributes cost 2,398,368 bytes. SwiftShader p50 went from 185.9 to 238.7 ms.

### Terrain imagery (`dop20-mips`, isolated against 32ecadf)

An orthophoto should show real plots and verges without changing the terrain mesh. At 40 cm per pixel the aerial view shows individual plots, but the ground includes fixed shadows. World size rose from 3,120,081 to 3,617,543 bytes. Terrain RMS stayed at 0.065 m. Green channel mean absolute error at 105,000 vertices was 5.672 levels. Shifting the texture 2 m east raised it to 24.213, above the new limit of 12. Default mip filtering took 281 ms p50 on SwiftShader versus 185.9 originally and 306.3 with 4× anisotropy for little visual gain. No existing gates changed.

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

## 2026-12-23 · solid-streets

Hypothesis — window depth, stone drainage edges and irregular street planting should read at driver height, where the previous flat openings and smooth road margins were most visible. Compared original work with street-level references on Würzburger Straße and Hauptstraße. Added 422 projected openings including barn doors, kerb and paving wear, and increased estimated tree cover from 650 to 890. Inspected all eight captures. The Würzburger Straße view changes 19.32% with clearer shadows at the sills and garden edges. Chase changes 4.092%. Keep at 41 → 42 draws and 758,129 → 775,177 triangles, world payload unchanged at 5,096,313 bytes.

Driving hypothesis — sweeping a 2.08 × 4.36 m box against footprint edges every 120 Hz tick prevents tunnelling and lets the driver slide past walls. Added parked car footprints, camera clearance and safe map starts. The old centreline-following test driver struck a building corner and took 87.167 s. Aim at clear samples within 1.2 m laterally while scoring against the same OSM centreline. The loop stays at 85.625 s with zero contacts, mean deviation 0.130 → 0.133 m and maximum 1.109 m. Added a zero-contact gate and a real Kirchplatz wall stop at 1.982 m travel and 0 m/s. Six tests pass including head-on and reverse 180 km/h sweeps against a 5 cm wall. Keep. No target or tolerance relaxed. Obstacle heights and overhangs are not modelled.

## 2026-12-23 · keyboard-control

Hypothesis — digital steering was reaching almost full lock on highway-speed taps. Following the control principles of Fuji Drift, separate keyboard turn-in, centring and countersteering from analogue commands. Allow steering before launch. Smooth weight transfer, reserve grip for cornering and apply a bounded yaw correction when braking or accelerating in a bend. These are assisted handling choices, tested against the model only.

At 80 km/h a right key held for 10/120 s moved the car 1.07 → 0.058 m sideways after one second. A 300 ms press moved it 3.06 → 0.720 m. Both now have regression gates. In 20 full-lock scenarios across 30–150 km/h, sideslip stays below 0.2 rad above 8 m/s. Straight-line braking 39.758 → 39.936 m. Village route 85.625 s, zero contacts. Nine tests pass, including identical steering at 30 and 144 Hz. All eight captures bit-identical. Keep. SwiftShader p95 rose from 1182.5 to 1509.9 ms during concurrent Chrome captures. No hardware frame-rate measurement.

## 2026-12-23 · driveway-impact

Hypothesis — residential footways disappear where the street widens, and a hard stop lacks any visual indication of impact. Continue paving along road edges, project driveways where slope and wall clearance allow, and add 26 inferred service covers. Inspected downhill, aerial, Hauptstraße and Würzburger Straße plus 12 additional road angles. Keep at 42 → 43 draws, 775,177 → 790,025 triangles. Birkenfelder descent changes 1.763%.

Recorded normal impact velocity and direction at 120 Hz, drove suspension and camera recoil from that impulse and compensated wheel height. Smooth chase turn-in and return from walls. Eleven tests pass including rebound, opposite glances and held throttle. Chrome also passed both real-time camera impacts and reset at Kirchplatz. The scripted 20 m/s wall stop remains 1.982 m with zero final speed. No permanent deformation.

## 2026-12-23 · village-rooflines

Hypothesis — repeated doors and bare rooflines make the side roads read as identical boxes. Fit gable ends to the roof, vary door finishes, add 133 chimney stacks, 178 hoods, 57 timber balconies and 84 flower troughs. Checked 12 extra angles as well as fixed views. Birkenfelder descent changes 13.145%, Würzburger Straße 2.688%. Clearer roof edges and entrances justify 43 → 44 draws and 790,025 → 805,123 triangles. Keep. These details are inferred, receive shadows without casting, and may intersect lower wings in tight courtyards.

## 2026-12-23 · garden-canopy

Hypothesis — straight trunks, flat sprays and foliage passing through walls break the roadside silhouette. Built continuous branching trunks, folded leaf sprays and flower heads. Shorten growth facing walls and add climbing roses. No tested wood or foliage vertex from the detailed trees fell inside a building or intruded below 2.1 m into sampled residential, living and secondary roads. Three repeated close captures matched byte for byte. Inspected all views including 17.959% change on Kirchplatz and 9.665% in chase. Keep at 44 → 45 draws, 805,123 → 822,589 triangles.

## 2026-12-23 · village-light

Hypothesis — shaded streets lose texture and houses read as empty at dusk. Adjust sky fill and colour response, add a solar disc and angle-dependent glazing. Give each room a stable light threshold, with blinds and window bars masking the emission. Inspected 14 angles and times including 21:30 on Würzburger Straße, where lit rooms became visible without illuminating whole walls. The 15:00 comparison flagged 0.209% on that street. Keep. Draws 45 → 45 and triangles 822,589 → 822,589. The room lights are inferred and do not cast light on the pavement.

## 2026-12-23 · terrain-cull

Hypothesis — reject invisible heightfield spans before submitting them to the GPU. Keep full geometry for reflection probes. All eight PNGs compared byte-identically, draws unchanged at 45, triangles 822,589 → 704,813. Keep. This measures submitted geometry only.

Preview-only night pass — checked both camera modes and a nearby wall. The initial beam left a concentrated pool close to the car. Redistributed its projected intensity down the road and added the raised right shoulder, a shadow map and dim tail lights. Checked 21:30 and 22:00 again. Keep both new T presets. One projector approximates both lamps. The daylight benchmark does not include its nighttime shadow cost.

## 2026-12-23 · wooded-horizon

Hypothesis — empty hillsides and edge-on tree planes expose the end of the survey. Add woodland silhouettes, stagger stands and field patterns and fade fine canopy edges at grazing angles. Checked hilltop and road exits as well as fixed views. Aerial changes 8.22%, Birkenfelder descent 0.158%. All 1,296 measured perimeter heights match, five extra views repeated byte-identically. Keep at 45 → 46 draws and 704,813 → 718,519 triangles. Exterior terrain, lanes and woods are visual estimates only.

## 2026-12-23 · church-stone

Hypothesis — blurry mortar and flat opaque windows lose depth at driver height. Added leaded glazing, bevelled oak portals, masonry courses, contact shading and drainage detail without moving surveyed controls. Reviewed nine extra views and all benchmark views. Church approach changes 1.251%, Kirchplatz 0.65%. Keep at 46 → 47 draws and 718,519 → 726,434 triangles. Fine finishes are inferred.

## 2026-12-23 · parked-reflections

Hypothesis — black window slabs and flat tyres stand out at driver height. Reshape the hatchbacks, fit tread to the mesh and generate a local azimuthal wall reflection per parking space. Checked 14 extra angles, fit inside both existing collision boxes, and reviewed the eight captures. Hauptstraße changes 3.804%, Würzburger Straße 0.242%. Keep at 47 draws, 726,434 → 730,322 triangles in chase. Reflections approximate roof and glazing.

## 2026-12-23 · road-feedback

Hypothesis — a car that brakes identically on every surface gives little feedback about leaving the road. Sample the street masks under all four tyres, interpolate grip and increase rolling resistance off road. New dry flat braking scenarios from 50 km/h stop at 9.935 m on asphalt, 10.732 m on setts and 15.857 m on soft ground. These coefficients are estimates. Existing route and benchmark fixtures retain their uniform surfaces for comparison.

Added a rotating minimap and optional synthesized motor, road and impact sound. G enables sound. H hides the instruments. The offline Chrome render peaked at 0.341 on a hard impact and 0.096 under acceleration. Inferred RPM and gear changes are presentation only. Chrome passed the new HUD and audio toggles, dusk, wall impacts and controls. 15 tests pass. Eight PNGs byte-identical, draws 47 and triangles 730,322 unchanged. Keep.

## 2026-12-23 · village-stops

Hypothesis — roadside reference points make intersections legible at speed. Place four stop poles, shelters and bins, a postbox, benches and traffic signs from OSM controls, moved clear of traffic. Add inferred street names and bent-neck lamps. The bus stop apron is decorative. Minimum sampled clearance to road/path edge 0.238 m, to buildings and parked cars 0.578 m. Reviewed extra street corners and all eight captures. Kirchplatz changes 0.538%. Keep at 47 → 49 draws, 730,322 → 742,102 triangles.

## 2026-12-23 · planted-verges

Hypothesis — empty setbacks beyond Kirchplatz need garden boundaries. Add 249 interrupted runs of hedge, grass and flowers using colour, slope, roof occupancy, path and access constraints. 140,112 sampled points clear buildings by at least 1.18 m, asphalt 1.51 m, footpaths 0.54 m. Twelve outer views repeated byte-identically. The fixed views see little of this work, with 0.071% aerial change. Keep at 49 → 51 draws and 742,102 → 753,046 triangles after reviewing outer roads.

Use the same root positions, shelter dimensions and bench transforms for obstacles. Narrow trunks and low seats leave the chase arm alone. The 33 m/s head-on trunk test stops at −2.66 m, camera arm stays at 7 m. 16 tests pass.

## 2026-12-23 · coupe-orbit

Hypothesis — empty wheel wells, isolated mirrors and flat lenses are particularly visible at close range. Detailed the original coupé, wheel arches, tyre tread, brake discs, cabin silhouette, mirrors, projector lenses and plates. Checked seven stills, a dusk run and 180 wheel poses. 51 draws, 753,046 → 762,862 triangles. Chase changes 0.275%. Keep.

The chase camera can now orbit and zoom. At walls the look target moves in with the shortened arm. Checked parked rear, side, front, close and elevated angles in Chrome. Double-click produced a byte-identical return image.

## 2026-12-23 · staged-reflections

Hypothesis — refreshing all six reflection faces in one moving frame creates a rendering spike. For the rolling chase view, draw one pair at a time with face-specific terrain visibility and update the filtered reflection after the last pair. Keep full captures for fresh starts, daylight changes and benchmark views. Two 30-frame Chrome drives from Kirchplatz at 720×405 reached 38 km/h. Peak submitted triangles after the first two frames fell 5,032,192 → 1,928,108 and peak draws 243 → 150. Slightly different input timing means this is an indicative comparison. All eight fixed PNGs identical. Fixed draws 51, triangles 762,862. Keep.

## 2026-12-23 · meadow-tracks

Hypothesis — material transitions on country roads are lost under the paving overlay. Give wide tracks twin wheel ruts and a grass median, narrow paths a single worn run, add gravel relief and clustered meadow texture. The close northern track now has continuous wheel runs. Seven extra captures repeated byte-identically. Only aerial flagged at 0.377%, 51 draws and 762,862 triangles unchanged. Keep at about 1 MiB added generated texture with mipmaps.

## 2026-12-23 · dusk-drive

Hypothesis — at dusk, 25 unlit fixtures make the street look empty. Added a 700×600 local light field screened by LoD2 building walls and church retaining walls. At dusk a glow batch adds 50 triangles and one draw per rendered view. Checked evening and morning transitions and 83,136 interior grid samples with zero stored light. Daylight remains at 51 draws and 762,862 triangles. Seven fixed PNGs identical. The aerial differs in 11 channel samples, at most 9/255, with no flagged visual difference.

A single bounded batch adds tyre traces at high brake demand or slip and impact dust above 3.2 m/s. Nine quads at the tested impact and zero after settling. Holding reverse through the old speed limiter gave 15 braking pulses on Bergstraße at 10 Hz. Proportional braking reduced this to zero, worst speed change 0.714 → 0.020 m/s. Adjusted short chase arms and checked 5,462 directions, 23 clipped → zero. Keep. The initial start filter uses the heightfield, which can differ from the displayed wheel fit on steep banks.

## 2026-12-23 · final-village

Hypothesis — cross slopes and downhill wall contacts need a traction reserve. Reduce keyboard drive at the rear tyre limit and allow extra reverse torque for hill starts within available grip. On Kirchplatz, unsteered yaw over 3.2 s fell from 59° to 1.6°. At the 18% wall approach the car backed 3.306 m in three seconds instead of moving less than a millimetre. Opposing keys now hold the brakes. No penetration in 4,536 steering and recovery runs. All 21 tests pass.

Check map selections at the final heading on rendered triangles and allow 1.5 m of pull-away space. The full evaluation passed with eight identical PNGs, 51 draws and 762,862 triangles. SwiftShader median frame time 771.9 → 963 ms with concurrent browser tests. After that capture, added preview-only bank clearance beyond the bumpers and expanded the minimum map search from 9 to 12 m. Checks on 109,588 clicks return 68 misses → zero, with a longest snap of 10.937 m. Geography and driving checks repeated with bank-spawn. Keep. The underlying map and terrain can still disagree when driving across a retaining bank.

Compared to 415515d at the start of this work, the daylight chase frame changed from 41 to 51 draws and 758,129 to 762,862 triangles. The additional ten draws exceed the single-step tolerance across the full sequence. No thresholds changed. Frame costs are software measurements only.

## 2026-12-23 · sprung-chassis

Hypothesis — fitting one rigid plane to uneven paving leaves tyres floating, while a moving shadow grid makes static edges appear to crawl. Project each contact through the chassis transform and resample along the suspension axis. Dampen vertical bumps after subtracting the steady grade. Let the body settle for 650 ms after a stop. Of 10,748 wheel positions sampled along residential, secondary and living streets, 570 → 24 differed from the intended ground height by over 2 cm. Extreme bank travel stays limited. Snapped the sun target in the shadow plane. A 120-frame chase test at two elevations keeps fixed shadow coordinates within 0.000001 texel of an integer offset. Chrome drive checks passed. Eight fixed PNGs identical at 51 draws and 762,862 triangles. Keep.

## 2026-12-23 · brake-and-slide

Hypothesis — digital steering recovery and vanishing brake grip destabilize the car when unwinding a turn. Limit steering acceleration and accelerator travel, preserve lateral grip during braking and hold at rest. In a 72 km/h brake-and-unwind test heading change fell 49.35° → 12.92° and peak sideslip 48.53° → 4.82°. The curved stop took 22.82 m instead of 20.60 m. Straight stop unchanged at 20.44 m. Keyboard turn 0.720 → 0.725 m.

Apply friction and bounded torque on glancing impacts, maintain velocity consistency when a corner cannot rotate. At 20 m/s and 15° into a wall, post-impact speed fell 19.243 → 18.315 m/s. Heading error after half a second fell 14.975° → 0.928°. All 31 tests passed, including a pinned reverse corner and no tunnelling. Fixed views identical, 51 draws and 762,862 triangles. Keep both changes.

## 2026-12-23 · room-depth

Flat windows should read as glass with depth from a moving car. Added local wall reflections and approximate room intersections with recessed curtains and inferred evening lights. The generated lookup uses 750,336 bytes. Reviewed day and dusk views. Birkenfelder and Würzburger changed, six captures stayed identical. Chase remained at 51 draws and 762,862 triangles. SwiftShader load went from 29.05 to 32.80 s and p99 from 2288 to 2452 ms. Keep for the visible depth, with hardware timing still unverified.

## 2026-12-23 · street-compacts

Recheck the parked cars against July 2022 street views. Replaced two long bodies with three shorter hatchbacks, moved the dark pair to the south side of Hauptstraße and placed the red one farther down Würzburger Straße. Matched contact shadows and obstacle extents to each mesh. With a 0.75 m taper, all three clear the asphalt by at least 0.26 m and walls by 0.31 m. Six unchanged images, reviewed both changed streets and closer shots. Chase draws 51 → 52, triangles 762,862 → 766,978. SwiftShader median 992 → 1,408 ms with concurrent browser work. Zero gated failures. Keep the more representative scale and arrangement.

## 2026-12-23 · responsive-keys

Test faster keyboard corrections and stops while preserving short taps. Prioritise the newest held steering key, centre faster, damp residual yaw and pause 0.3 s before a continuous S press changes from braking to reverse. Keyboard brake assist extends longitudinal grip up to 18%, less in turns. Flat model at 50 km/h after 0.5 s of prior lock reversed yaw in 258 → 167 ms, 300 ms turn-in 2.25° → 3.12°. Straight 80 km/h stop 25.43 → 22.15 m, 2.30 → 2.01 s. Keyboard tap 0.058 → 0.056 m and turn 0.725 → 0.724 m. Loop still 85.625 s without contacts. 36 tests passed and all eight captures unchanged. Keep for playability. The assisted stopping distances describe game behaviour only.

## 2026-12-23 · village-materials

Test richer material variation at fixed geometry cost. Add damp and mineral weathering at masonry bases, veins and backlighting on leaves and rounded shading on distant trees. Reviewed all captures and nine plant pairs. Kirchplatz and Birkenfelder changed above the review threshold. Chase stayed at 52 calls and 766,978 triangles. SwiftShader median 1,019 → 1,871 ms under simultaneous Chrome runs. No hardware inference. Keep for the visible detail, zero gated failures.

## 2026-12-23 · village-drive

Test a more approachable drive through the village. Default to speed-limited steering curvature, deliberate lift-off deceleration and stronger braking. Keep the prior tyre model under ?drive&simulation. In 852 matched road stops from 50 km/h median distance fell from 8.799 to 6.504 m. At 50 km/h direction reversal took 167 → 125 ms. In 900 starts no overlaps with the tested buildings or street objects, excluding trees. Fixed benchmark driving metrics unchanged. The closer chase view adapts FOV to speed and clearance. Under sustained slow frames the driving buffer steps down as far as 68% per dimension and resets when parked. 41 tests passed.

Grounding pass tested separately in isolated views. Added signed wall proximity and eight-direction local shade, plus 351 clumps of grass, flowers and leaves. New GPU storage about 4 MB, 52 → 52 draws and 766,978 → 769,786 triangles. Reviewed five flagged views. SwiftShader median 1,871 → 842 ms with different concurrent loads. No GPU claim. Keep the improved planting and foundation contact.

## 2026-12-23 · garden-frontages

Extend the street reference study beyond central Kirchplatz. Vary plaster and timber, deepen window surrounds, add shutter hardware, shaded corners, garage panels and 55 garden clusters. Reviewed six isolated facade views, six planting pairs and all eight final captures. Four exceeded the review threshold. No intersections between 68,979 plant triangles and the three buffered parked vehicles. Chase 52 → 52 calls and 769,786 → 770,226 triangles. SwiftShader median 842 → 806 ms. Keep for the visible variation along residential streets. The materials are estimates.

## 2026-12-23 · camera-recovery

A single frame after a reset must show the correct boom, field of view and full detail. Use current wall clearance, reset motion scaling explicitly, preserve the simulated car across dev API calls and skip interior shading off windows. 42 tests passed plus Chrome driving through reset, benchmark view change, both impacts and orbit. All eight captures bit-identical, 52 calls and 770,226 triangles unchanged. SwiftShader median 806 → 1,522 ms with other captures running. No throughput gain established. Keep for correct stopped behaviour.

## 2026-12-23 · roadside-depth

Test a steadier driver view, less repetitive tree silhouettes and smoother Hauptstraße paving. At 50 km/h driver braking pitch peak changed 1.64° → 1.02° with 2.64° maximum turn lead. Mesh poses remained identical over 630 simulated drives. Grove profiles vary across all 890 fixed roots. Close asphalt patch mean intensity 72.86 → 67.74 with granite joints retained. Reviewed isolated views, the flagged aerial and Chrome drive. 52 draws and 770,226 triangles unchanged. 45 tests passed. Keep the more distinct crowns, controlled camera and smoother surface.

## 2026-12-23 · responsive-village

Sampling the keyboard at display rate drops taps. Resolve timestamped transitions at each 120 Hz tick. In 100 phases of 60 ms inputs, misses went from 40% at 10 fps and 10% at 15 fps to zero. At 30 fps Space variation narrowed from 2.94–5.22 to 4.65–5.22 km/h. The 100 ms stall cap still discards older motion. 49 tests and browser drive passed.

Use local aerial roof chroma to infer tile finish on 677 building shells. Median colour correlation against shifted samples increased from −0.023 to 0.940, a consistency check using the same aerial source. Break up long hedge repeats with a second scaled sample. Six-view correlation fell from 0.431 to 0.075, retaining 94% of fine contrast. Four flagged captures reviewed. Geometry and 52 draws unchanged. Keep for the measured control and material improvements.

## 2026-12-23 · corner-pedal

A lift during assisted cornering should not release the turning slowdown. Limit acceleration independently of throttle. At 50 km/h after a second in a tight bend, lifting at 0.3 s changed the final speed from 40.17 to 34.45 km/h, matching held power. In 1.2 million paired pedal comparisons, ordering errors fell from 65,773 to zero. Full stop remained 6.49 m. Keep. 51 tests passed, zero gated failures, eight unchanged images, 52 draws and 770,226 triangles. SwiftShader median 1,055 → 1,345 ms, hardware effects unverified.

## 2026-12-23 · parking-reversal

Test whether fast centring on a parking reversal can overdrive the first opposite steering tick. Split that tick at neutral and use normal steering speed for the remaining time. Among 22,680 paired steering sequences at rest and ±1.5 m/s, inversions fell from 2,626 to zero. A new mirrored regression test failed before the fix and passes afterwards. All 52 tests passed and eight captures were byte-identical. SwiftShader median 1,345 → 2,502 ms during concurrent Chrome captures. Keep the more predictable response.

## 2026-12-23 · driving-audio

Test whether separate engine, tyre and impact voices make load, surface and cabin changes easier to hear while reducing the abrupt onset of a collision. Keep the four-cylinder pulse and intake, timed clutch knock, axle scrub, filtered cabin mix and independently decaying strikes. Listening to the two renders, the shift dips and second contact are clearer. The verge and slide are louder. Instrument logic, the G switch and the simulation are unchanged.

Run `bun tools/check-audio.ts --original` for 3e6062b and `bun tools/check-audio.ts` for the working tree with GREUSS_CHROME set. The integrated checker uses an automatically allocated local port. The 12-second 48 kHz mono drive covers launch, upshifts, cabin entry at 5 s, verge at 7 s, slide at 8 s, impacts at 9 and 9.1 s, braking and idle. WAVs and reports stay in `evals/runs/audio-{before,after}/`.

Chrome 159.0.8154.113, 60 Hz updates. First impact sample jump 0.232 → 0.020, maximum adjacent jump 0.232 → 0.136, peak 0.503 → 0.477. Sample jumps are a click proxy. Neither version clipped at 30, 60 or 120 Hz. Worst one-second RMS difference from 60 Hz increased from 0.064 to 0.142 dB, below the 1 dB check. Repeated 60 Hz exports differed by at most one 16-bit step each.

52 tests and typecheck passed. The full preview lost its shared server, then timed out on an unidentified waitForFunction on a dedicated server. A focused Chrome run passed HUD visibility, two G on/off cycles and acceleration with audio enabled. Both full evaluations passed with eight identical views, 52 calls and 770,226 triangles. SwiftShader median 1,315 → 1,542 ms with the preview running concurrently during the second benchmark. No hardware performance conclusion or baseline change.

## 2026-12-23 · survey inventory

Hypothesis — the compiled slice leaves a substantial part of Greußenheim unrepresented. Filter the ten LoD2 tiles in the official municipal Metalink by Gemeindeschluessel 09679141. Survey coverage increases from 977 to 1,744 structures, including 526 addressed buildings. The original 977 shells retain their IDs, footprints and heights. The extended DGM1 reader reproduces 420,000 of 420,000 pixel centres exactly, including both sides of the tile seam. Three survey tests passed. Keep the independent inventory and wall section sampler. The game world stays unchanged.

## 2026-12-23 · village-street-detail

Check whether shallow geometry gives depth to residential façades, roadside planting and kerbs. Added 551 stone sills and 247 paired shutters across 174 fronts on 142 buildings. Sampled 582 bays against walls, grades, doors and nominal road envelopes. No unsupported or conflicting samples remained. These fittings are estimates.

The kerb mesh now has 369 fixed-size grates. Skipping obstructed sections and checking intersecting roads eliminated 23 projected grate overlaps with walls and six remaining junction conflicts in the guarded trial. Added 81 plant clumps, reducing uncovered greenery in the eastern sample from 216.25 to 149.25 m². An existing hedge hides one of four test beds from the road. Reviewed five close pairs and all eight benchmark captures, six above review threshold. Keep. Chase 52 → 52 draws and 770,226 → 775,648 triangles. SwiftShader median 2,502 → 1,685 ms amid competing renders, hardware unmeasured.

## 2026-12-23 · coupe-detail

Hypothesis — separating the rear light guides, seat silhouettes and diffuser vanes should make the coupé easier to read at chase distance without another draw. Integrated three isolated prototypes into the original procedural car. Raised the wing creases and rear screen shoulders, revised the blue clearcoat finish, cut forked spokes into recessed wheels and kept arch shading above the rotating sidewalls. Split the rear guides, reshaped the reverse lenses and adjusted cabin shading and demister wires.

Compared front, rear, side and close chase at 15:00 and 21:25, including separate brake and reverse frames at dusk. The headrests and split guides remain distinct in the standard chase image (0.195% changed). Seven other captures are byte-identical. Car triangles 12,502 → 12,594. Benchmark including shadows 770,226 → 770,410 at 52 → 52 draws. Geography and driving metrics unchanged. Typecheck and 47 tests passed, including steering, rotation, contacts and lens masks. Chrome drive passed both impact and reset views.

Fresh 90-frame SwiftShader p50/p95/p99 in ms went from 966.7/1,826.1/2,390.3 to 2,746.6/5,338.8/6,393.6 with competing Chrome renderers during the second run. A separate alternating comparison of the first chase frame in one browser (two warm-up pairs then 12 pairs, reversing order each pair) gave medians of 2,806.4 → 2,539.7 ms. The slowdown did not repeat under paired sampling. No hardware performance conclusion. Keep for the clearer rear silhouette and lamps at unchanged draw count.

Combined main integration after the street, survey and audio updates. Regenerated the baseline with the new streets in place. Chase triangles 775,648 → 775,832, 52 calls unchanged, 0.195% changed chase pixels and seven identical captures. SwiftShader median 1,685 → 1,215 ms, hardware timing unknown. Typecheck, production build, all 64 tests including extended survey checks and both Chrome impact views passed. Keep the integrated model.

## 2026-12-23 · frontage-depth

Hypothesis — short-range geometry and contact shading can ground entrances, kerbs and planting at street level without extra draws. Tested each independently with paired Chrome captures. Projecting stone jambs and lintels give 111 garages and 59 doors depth, based on the procedural openings. Reviewed two close angles. The three-garage view changed by 3.38% at an eight-level channel threshold. Kerbs now meet at 24 gentle continuations with no paired gap over 20 mm. Five angles confirmed cleaner joints. A separate clipped channel remains near the Bäckerstraße steps. Soft contact shade under 81 crowns changed 414 existing texels. Eleven pairs showed no visible square edges and the hedge controls remained identical.

Keep after reviewing all eight combined captures. Chase 775,832 → 778,892 triangles, 52 → 52 draws and 5,096,313 world bytes unchanged. No gated failures. SwiftShader median 1,214.5 → 1,252.6 ms, p95 2,421.4 → 2,185.9 ms and load 41.0 → 69.1 s amid competing renders. Hardware performance unknown. Typecheck, 64 tests, production build and driving smoke including both impact views passed.

## 2026-12-23 · survey frontages

Hypothesis — matching each wall in its original metre frame enables direct geographic checks and evidence-based details without changing gameplay. Added 5,058 camera links from zero, 2,568 corresponding local game captures, 1,606 aerial roof-colour samples and an initial 56 attributed observations on 16 façades. All 1,744 structures have an ID-keyed action list. Maximum position round trip 0.001 m, maximum grid bearing error 0.005°. Keep 98 blocked camera fallbacks and 245 clipped views explicitly identifiable. The 25 weakly supported OSM footprints require review. The inventory evaluation passed with zero changed pixels on all eight views, unchanged 52 draws and 770,226 triangles. Informational SwiftShader median increased 1,055.2 → 1,988.6 ms during concurrent work. No benchmark or renderer edits. 15 survey tests passed.

## 2026-12-23 · survey comparison

Hypothesis — overlaying wall controls on game frames and registered imagery makes candidate structures and opening estimates reviewable. The dashboard verified 2,568/2,568 unique eligible poses with matching frame dimensions. Aerial inspection and a second municipality check reduced 25 candidate omissions to 23 by resolving two neighbouring buildings. Eight calibrated openings, up from four, and 135 observations across 39 façades. A local photo editor exports metadata using the same wall validation as the build. Keep after 22 passing tests, desktop/mobile browser checks and a local-only export round trip. No game inputs or benchmark images changed.

Combined survey integration on f84b91a. Review tools run on independent loopback ports. Fixed a calibration smoke race by waiting for the editor to finish loading before selecting the test file. Both interfaces passed twice, including local-only export, mobile width and verification of all 2,568 cached game poses. Regenerated one preview in isolation. Older cached previews can predate renderer changes. The 5,058 street links describe proposed angles. Of 135 observations, 133 are photo observations on 32 buildings and two are OSM entrance actions. No source media was added.

Keep after typecheck and 83 passing tests. All eight captures were byte-identical to the reviewed frontage-depth baseline. Draws stayed at 52 and triangles at 778,892. SwiftShader median 1,252.6 → 1,108.6 ms. No renderer changes or hardware conclusions.

## 2026-12-23 · survey roof alignment

Hypothesis — comparing LoD2 planes against native DOM20 should reveal gross shape errors. Across 1,688 evaluable structures, the median building-level absolute residual was 0.210 m. A 2 m east or west shift of the sampling points increased it to 0.598 or 0.565 m before correction. On DEBY_LOD2_434083 reclassifying original rings lowered the median absolute error over 1,952 samples from 6.630 m to 0.101 m. Missing wall tops fell from one to zero across 47,566 stations. Keep this explicit correction with its source checks. 99 roofs retain discrepancies of at least 1 m and 56 have insufficient samples. Regenerated one affected game frame and verified all 2,568. 26 tests passed. Evidence coverage increased from 135 to 244 observations across 72 walls.

Integration on 9cf2d17. One camera at Franz-Fleischer-Straße 10 needed recapturing. Both survey interface checks and all 87 tests passed. All eight captures are byte-identical to the reviewed village baseline. 52 calls and 778,892 chase triangles unchanged. SwiftShader median 1,252.6 → 2,022.9 ms with several simultaneous benchmarks. No gameplay or renderer files changed. Keep.

## 2026-12-23 · village-drive

Hypothesis — speed-dependent yaw response can reduce overcorrection without increasing steering lock. In assisted mode, unwind faster when countersteering at parking speeds, settle lateral motion with wheel speed when braking and shorten the yaw filter at village speeds. Preserve impact recovery. Across 36 scripted Chrome parking maneuvers, forward/reverse reversal fell from 144/150 to 114/108 ms. Across 90 keyboard trials at 20–60 km/h, reversal fell 132 → 110 ms and tap settling fell 110 → 78 ms. Speed times yaw rate in reversals peaked at 9.17 vs 8.71 m/s². No extra wall contacts in the parking trials. These measure simulated response. The orbit smoke test now waits for the camera to reach the new side of the car after a teleport before measuring return.

Hypothesis — preserve the exact centre terrain and extend driving via region loads. The optional compiler gives 977 → 1,668 complete shells in the continuous main area, 1,744 unique over ten areas, retaining all 420,000 original terrain samples. The main area covers all 526 addresses. Two builds matched. Full set about 67 MB across separate loads. All ten areas loaded, accelerated and stopped in Chrome on Metal. Verified map switching and offset track relocation. Retain the compact benchmark and its dynamic test ports. The outlying regions require a map selection. Terrain draping still misses some bridges, including service way 38913580. Map centreline tests do not establish that every route is traversable.

Hypothesis — replace blurred near-field yard imagery, cover broken gutter panels and use surveyed wall descriptions. Inspected the central yard and five façade views. Added finishes to 32 wall segments on 30 shells. These are colour interpretations. Reused the default aerial readback for roofs and groves, retaining the separate verge canvas. Removed one 10.5 MB read in the original area. Rebuilt church refinement with typed arrays. Paired Bäckerstraße gutter views show continuous paving. Added mapped open Ziegelbach reaches, with two ponds in the larger area. Reviewed the expanded banks, reeds and sky reflections separately on Metal. Water is visual only.

Combined benchmark on the original world passed. Reviewed all eight views, including four flagged changes, largest Birkenfelder descent 1.332%. Draws 52 → 53, triangles 778,892 → 779,671 and world bytes 5,096,313 unchanged. SwiftShader median 1,252.6 → 5,839.6 ms and p95 2,185.9 → 10,995.9 ms with several concurrent Chrome benchmarks. The performance impact in isolation remains unknown. Expanded-only shore dressing and map changes were tested separately from this run. Typecheck, 97 tests, production build and driver and chase impact checks passed. Keep.

## 2026-12-23 · survey opening preview

Hypothesis — a surveyed opening should be measurable in the same frame used by Three.js. Added outward normals, metre centres and extents to the placement instructions and an isolated 3D inspector using cached source polygons. Verified in-world and outside-slice views, including the seven calibrated bays at Kirchplatz 3. Calibrated openings increased from 8 to 39. There are now 598 observations on 156 façades, 100 linked game discrepancies and 1,604 aerial colours after excluding two bridges. Checked 2,568 game frames and all 1,744 action lists. 29 tests passed. Keep the explicit previews and uncertainty, with no change to rendering or simulation.

## 2026-12-23 · survey coverage

Hypothesis — official-address coverage gives a better measure of missing evidence than counting nearby cameras. Added street and residential denominators, a needsPhoto queue, source-separated counts and an offline evidence refresh. Coverage increased from 110 to 148 structures with observations, now 885 photo attributes and 2 OSM entrance locations. 79 calibrated openings, up from 39. At this checkpoint, 60 of 92 addressed structures on the four priority streets have photographic support. Removed a comparison after correction of its image assignment. Two refreshes reproduced all three derived outputs byte for byte and 32 tests passed. Matched 2,532 of 2,568 game walls with 8,561 synthetic opening rectangles for separate positional comparison. Keep the validation that rejects stale comparison links.

## 2026-12-23 · lane views and cross-street evidence

Hypothesis — additional cameras at a lane mouth can recover reviewable walls without replacing the selected street views. Added two explicit cases on Brunnengasse, one grazing and one blocked. Coverage increased from 5,058 to 5,060 wall records and from 2,568 to 2,570 game frames. The original primary choices stayed unchanged. Deduplicated shared source URLs for the photo count. Now 190 photos, 1,067 observations on 179 buildings (148 previously), 88 calibrated openings, 337 linked findings and 65/92 priority buildings photographed. The synthetic diagnostic found 57/80 comparable centres farther than the stated uncertainty. All 33 tests passed and the dashboard checked every capture. Keep both camera warnings.

## 2026-12-23 · measured opening offsets

Hypothesis — distance to the nearest nominal game centre can miss two windows sharing one plausible match. Added per-photo maximum matching with independent bounds and signed offsets. No additional conflicts on this sample. Of 96 calibrated observations (previously 88), 64 of 88 comparable centres exceed the stated measurement uncertainty. Eight lack comparable positions. Added cross-file tests for queue completeness, source confidence, wall identity and stale generated offsets. 37 tests passed. Coverage grew to 1,217 observations on 300 walls and 200 structures, 67/92 addressed priority buildings. Keep this as review evidence only.

## 2026-12-23 · photo coverage map export

Hypothesis — inspectors can find alternatives to blocked primary views by combining plan and terrain visibility with frame boundaries. Added a GeoJSON export using existing camera poses and a dashboard download. 140 of 389 outstanding building records have a different suggested wall. Four views are still clipped and 14 need position checks. Verified longitude, latitude, visibility flags and building correspondence for each. Coverage improved from 200 to 241 structures and from 67 to 72 of 92 on priority streets, now 1,416 observations and 483 linked differences. Typecheck, 37 tests and 2,570-frame smoke passed. Keep the existing primary camera IDs for repeatability.

## 2026-12-23 · provenance and final checks

Hypothesis — a valid wall envelope can still contain a mirrored layout. The signed orientation check caught four windows on Hauptstraße 33. Reversed the horizontal controls and associated each eave and ground height with its correct endpoint. All 99 opening records now pass, 67 of 91 comparable positions exceed the estimated uncertainty. An independent shaft-to-roof check identified a 2.084 m gap above Birkenfelder Straße 2, the only suspended stack among ten. The survey records this finding without a renderer change.

Coverage grew from 241 to 254 photographed structures and from 483 to 531 manual findings. 1,489 photographic attributes now cover 379 walls. 74 of 92 priority street buildings have evidence. See [the results](survey/results.md) for all 18 remaining addresses. Full geographic build and evidence refresh agreed on all nine generated files. Typecheck, 40 survey tests, 79 default tests and the local browser checks passed. Keep the new controls and verification.

Combined municipal survey on 8e981a6. Six survey commits add the shell viewer, evidence review and field queue. Dashboard coverage rose from 5,058 to 5,060 camera poses and 2,568 to 2,570 cached frames. The 531 logged differences and 99 opening measurements are compared against historical renderer 3fa89e96 on the original tile. Preserved source and world checks, marked synthetic overlays and cached previews with their provenance and aligned nominal shader rounding in the diagnostic. Converted local links and tests to dynamic servers. The 381 field links regenerated with relative URLs.

Keep after 113 passing tests, typecheck, production build and all three browser checks. Inspected both new frames, the dashboard and 3D shell. All 1,744 building footprints and 420,000 original terrain samples passed validation. All eight benchmark captures matched byte for byte. Draws stayed at 53 and triangles at 779,671. SwiftShader median 5,839.6 → 1,624.5 ms under changing load. No hardware performance conclusion.

## 2026-12-23 · drive map navigation

Hypothesis — a shared north-up transform for drawing and picking lets drivers inspect junctions on larger fields without losing the overview. Added bounded 1–16× zoom, drag and pinch, keyboard selection with edge panning, three labelled buttons, road-class styling, OSM names and separate player and destination arrows. Opening the map restores full extent. Region switching remains separate.

At 960 × 540 and DPR 1 the map backing store went from 1,400 × 1,200 to 485 × 416 pixels. The compiled-road overview showed eight street names instead of zero in the centre-marker fixture. Reviewed desktop fit, zoomed Hauptstraße and 375 px phone layouts. The offset 1,200 × 400 m fixture previously faced west at (2900, −600) because the boundary check assumed a zero-centred field. It now faces east, reverses with Shift and faces inland near the true east edge. The 2× DPR browser check also passed drag suppression, tap, pinch, wheel anchoring, zoomed resize and keyboard selection. Touch was emulated in Chrome.

Full map-navigation evaluation against 9cf2d17 passed. All eight PNGs were byte-identical and all 37 non-timing metrics unchanged, including 52 draws, 778,892 triangles and 5,096,313 world bytes. The fixed views exclude the optional map. SwiftShader median 1,252.6 → 6,307.7 ms and p95 2,185.9 → 10,384.7 ms under concurrent load. Retained the existing baseline. Browser automation used longer waits after timeouts, with no changes to thresholds or benchmark frames.

Keep after typecheck, 80 unit tests and the complete drive smoke with GREUSS_SHOTS enabled. An earlier run stalled at the orbit reset check after sampling camera X at 22 m before the chase view settled. The screenshot run sampled 27.56 m and passed both orbit assertions. No smoke code changed.

Combined map integration on dee56df. Kept the four-metre boundary guard and restored track and service selection in all outlying areas. Without service lanes the eastern spawn was 478.5 m from the nearest selectable major road. In the rendered Metal check, selectable starts rose from nine to ten out of ten. Zoom and Fit worked in each area. Reviewed the overview, zoomed labels and small screens in both orientations. The Fit label wraps at 471 px width. The offset test also checks the region selector and rejects clicks at both boundaries. Typecheck, 113 tests, production build, map gestures and driving smoke passed. All eight benchmark images were identical, 53 calls and 779,671 triangles unchanged. SwiftShader median 5,839.6 → 834.3 ms under different host loads. Keep.

## 2026-12-23 · parked fleet

Hypothesis — changing rooflines and the rim-to-tyre ratio would distinguish the three generic hatchbacks at street level while keeping their footprints and contact patches fixed. Measured the longitudinal span of vertices above 94% of each car’s height as a fraction of body length. City, red and compact went from 42.68%, 43.61%, 44.83% to 50.35%, 44.66%, 38.70%. Simplifying the wheel profiles reduced total fleet triangles from 15,728 to 14,960. Recessed projectors, tapered grilles and trim brought that to 15,074. Each car still uses one opaque mesh. The largest uses 5,046 triangles. Flat-ground tests check all four tyre contacts and local bounds. They cannot rule out clipping on arbitrary slopes.

Keep after comparing five street-level angles and reviewing all eight fixed views. The city car reads more upright beside the swept compact. A kink in the new quarter-window divider disappeared after anchoring the pillars in deformed mesh coordinates. In the compact close-up the full scene went from 646,627 to 645,603 triangles with the new profiles and 645,747 with trim, at 39 calls throughout. Glazing and reflections remain approximate. No changes to the parking estimates, player car or collision data.

Final parked-fleet evaluation passed every gate. Hauptstraße changed 0.037% and Würzburger Straße 0.001% by pixelmatch. The tiny aerial change rounded to 0%. Five images were identical. Geography and driving metrics were unchanged. Chase triangles went from 778,892 to 778,452 with 52 draws and 5,096,313 world bytes unchanged. SwiftShader median rose from 1,252.6 to 1,633.3 ms and p95 from 2,185.9 to 2,211.8 ms under variable concurrent load. No hardware measurements.

Typecheck and 90 tests passed, including ten fleet checks. Driving smoke passed with the built-in GREUSS_SHOTS option and unchanged assertions. Runs without screenshots timed out, with the traced run waiting for camera reset after double-click. The smoke test can sample the pre-teleport camera before the next draw. No harness or gate changes.

Combined fleet check on 4e8bf8c. Keep the reshaped hatchbacks. Hauptstraße changed 0.037% with the row still seated at the kerb. Reviewed eight views. Draws stayed at 53 and triangles fell from 779,671 to 779,231. All 123 tests, village checks, drive smoke and evaluation passed.

## 2026-12-23 · roadside-detail

Hypothesis — hardware that fits its sign outline and bench supports that follow the terrain should read better up close without moving fixtures. Kept recessed zinc backs, folded rims, sized rails, straps, sockets and capped posts (+1,190 mesh triangles). The lower rail now fits inside the yield triangle. Kept stepped lamp sleeves, varied oak boards and steel seat rails on individual feet (+592). At (277.22, 148.86) plinth tops measured 169 and 23 mm above local mesh at their centres before, 96 mm each after. Hardware and finishes are estimates. No new signs, labels or location claims.

Reviewed six paired close-ups in an isolated terrain scene and all eight benchmark captures. The geometry audit found 55 distinct sites before and after, no duplicate triangles and unchanged minimum sampled vertex margins below 2.1 m of 0.543 m to nominal road edges and 1.446 m to mapped paths. This samples the available road data and does not establish continuous pedestrian clearance. Collision rings unchanged. The new 12% grade test failed on the old seat and passed after the change.

Keep roadside-verified. Furniture 5,890 → 7,672 triangles in one mesh. Chase including shadows 778,892 → 782,456 triangles, 52 draws and 5,096,313 world bytes unchanged. No geography or driving changes, zero gate failures. Six images changed, at most 0.005% by pixelmatch at Kirchplatz. Hauptstraße and held-out Pfarrgasse remained identical. SwiftShader median 1,252.6 → 3,887.7 ms, p95 2,185.9 → 7,343.9 ms and load 69.1 → 108.5 s under heavy CPU contention. Earlier control and candidate loads timed out, so timing attribution is uncertain. No GPU measurement. Typecheck and 82 tests passed. Driving smoke passed with screenshots enabled after earlier timeouts including orbit reset. No gates changed.

Combined roadside check on 5e7a37a. Keep the aligned sign brackets and grounded bench supports. Inspected eight views and expanded close-ups. The 53 draws are unchanged, with 779,231 → 782,795 triangles. Software p99 rose from 925.3 to 973.3 ms. No gated regressions, 125 tests passed, including separate village and drive checks.

## 2026-12-23 · sky-distance

Hypothesis — grass margins that survive minification, varied crown heights and a gradual loss of tree detail would make the fields and wooded ridges read as successive layers. A survey-local coordinate frame should also prevent woodland disappearing when a world moves away from the origin.

Four cumulative evaluations against 9cf2d17 passed all gates. Kept each change after image review.

- `sky-offset` moved procedural hills, planting and the lane mask into survey-local coordinates. Both offset fixtures went from empty woodland to populated. All three fixtures match every rendered perimeter edge in position and UV, with no land or woodland triangles crossing the terrain. Aerial pixelmatch stayed at 0%.
- `sky-fields` filtered grass margins according to pixel footprint, shortened tyre marks near headlands and varied crop colours across strips. The thin dotted borders softened. Aerial change rose to 0.002%.
- `sky-distance` mixed narrow and round crowns, lowered scrub at stand edges and tapered the far canopy into haze. Aerial change reached 0.387%. The silhouette change is subtle from Birkenfelder Straße.
- `sky-seam` widened the orthophoto filter beyond the last measured edge. The north-facing close view showed less streaking, though the join remains soft. Aerial change reached 0.394%, church approach 0.027% and Birkenfelder descent 0.003%. North-facing mean band luma was 127.90 at 13:00, 46.78 at 21:15 and 30.32 at 23:00. Returning to 13:00 reproduced the PNG byte for byte.

Geography and driving metrics stayed unchanged, as did 52 draws, 778,892 triangles and 5,096,313 world bytes. SwiftShader p50 went from 1,252.6 to 848.3 ms and p95 from 2,185.9 to 1,196 ms. CPU load varied widely across runs, so these timings cannot establish a speedup or hardware performance. Beyond the survey, fields, lanes, hills and woods remain visual estimates. Offset fixtures exercise geometry only.

Typecheck and 83 tests passed. The drive preview on 9cf2d17 timed out waiting for the camera to return after orbit reset. Running the test from 8e981a6 in isolation against this build passed, including orbit reset. It waits for the chase camera to move after teleport before sampling the starting position. No changes to the drive test or gates are included.

Combined sky check on 81dd1ab. Keep the more varied forest margins and field strips. Reviewed eight captures including the 0.394% aerial change. Three lighting samples passed. 53 draws and 782,795 triangles unchanged in benchmark. Expanded centre woods add 18,922 triangles. SwiftShader median increased 662.9 → 722.7 ms under concurrent load. All 128 tests, village checks, drive and evaluation passed.

## 2026-12-23 · survey-light

Test whether individual street façades read more clearly with surveyed finish boundaries and consistent light. The survey table now covers 206 walls on 157 buildings, up from 32 on 30. Swatches interpret descriptions, including eight previous low-confidence blends. Brick and mint finishes now follow their respective measured spans. Window counts and unobserved walls remain inferred. Vary plaster roughness and stone lips, reduce ambient fill near enclosed pavement and seat the shop chimney on its ridge. Shared roof texture frames reduced village pitched-edge UV discontinuities over 2 cm from 5,062 to 21 of 7,699 comparable edges.

For the car reflection, test culling terrain separately for each cube face and cut spans at row ends. Paired Metal captures with this optimization alone matched across 20 frames. The combined village chase refresh submitted 14,727,563 → 5,169,513 triangles. This gain applies to a full refresh. Staged pairs showed smaller savings in isolation. No FPS inference. Fuji Drift informed the approach to surface continuity and horizon lighting. No assets or code copied.

Keep after 130 tests, drive, village checks, 42 expanded comparisons and eight benchmark views. Würzburger Straße changed 9.83%, with the dusty pink wall and trim in shade retaining window depth. Three other flagged views show local changes to walls and shutters. No terrain gaps. Benchmark 53 draws unchanged, 782,795 → 760,273 triangles. Historical survey masks remain pinned to their original renderer.

## 2026-12-23 · village-gardens

Test whether replacing broad green smears with the actual division between garden and paving improves the Birkenfelder approach. DOP20 supports the rose forecourt and diagonal garden edge. Neutral paving on the shadowed corner is inferred. Added 365 grass clumps in the benchmark and 358 in the expanded centre. Paired close views showed clear doors and garden edges, though a narrow green blend remains by the pavement. Keep after inspecting all eight views including the descent (0.692% change) and aerial (1.671%).

For greener stands, vary crown profiles and spread by neighbouring aerial cover. The western eye-level green pixel proxy rose from 43.3% to 54.7%. All 7,841 expanded roots and collision radii stayed fixed. Close-up card seams remain and overdraw may rise. For water, drive ticks animate two ripple patterns over 24 seconds. Pond and brook stills remained identical in isolated checks, with 39.71% and 2.64% of drive image pixels changing at one second and exact return after 24 seconds. Motion pauses with the preview.

Combined evaluation passed, 53 draws unchanged and 760,273 → 763,193 triangles. Concurrent SwiftShader median 667.3 → 760.8 ms. No hardware frame-rate conclusion. 130 tests, village checks, build and drive smoke passed. Metal launches, braking and resets passed in all ten regions.

## 2026-12-23 · steer-speed

Hypothesis. The assisted rack already reduces steering lock and travel at speed. Slowing yaw response again between 18 and 22 m/s delays corrections. Keep the low-speed response above that range while retaining contact recovery and speed-sensitive steering. Fuji Drift informed the separation of steering limits from turn-in.

At 80 km/h the first A/D reversal after a 300 ms hold took 133 → 108 ms, release to 10% took 125 → 100 ms and a 100 ms tap retained 0.356° total heading. 30 and 50 km/h unchanged. Across 680 slalom reversals average delay fell 124 → 106 ms. Tradeoff at 80 km/h is a sharper peak lateral acceleration of 9.01 versus 8.80 m/s². Straight Space stop unchanged at 16.617 m. 3,240 evasive stops retained stop ticks, with at most 2 cm path length change. 1,680 hard impacts cleared without penetration.

Keep. 131 tests passed including the new keyboard regression. Eight captures, gated metrics and driving fixture unchanged. All ten areas passed start, brake and reset. Concurrent software median 760.8 → 868.3 ms is informational.

## 2026-12-23 · service-bridge

A low LoD2 shell blocked mapped service bridge 38913580. Use its top as the inferred deck, keep solid shoulders, and redrape the runtime road in village and village-south only. The identity, alignment and width checks protect other structures. DGM source samples remain unchanged on disk. A 2 m grid raises the abutment beside one nearby house by up to 1.45 m. The crossing has no drivable underpass.

Keep. Previously the car hit the footprint within 3.9 m. Both directions and modes now clear 24 m on both maps. All 406 shoulder probes per map still block. 1,008 additional steering cases completed, with one extra scrape per area under a 300 ms steering input toward the shoulder at 72 km/h after the steering change. Metal crossing views showed the tyres seated. 134 tests, ten area launches and drive smoke passed. Eight benchmark captures and gated metrics unchanged.

## 2026-12-23 · brook-banks

A uniform green strip and round stream endcaps extending onto the walk made the water look pasted on. Cluster sedges and soften the waterline with a narrow strip of estimated wet silt. Allow for the 1.38 m walk, 55 cm stream fringe and road sample spacing. Keep the survey centreline and buried reaches intact.

Keep after checking four public crossings, the brook, pond, Dorfplatz and eight benchmark views. All 36 expanded sections remain, with 7.914 m less exposed water along 1,060.380 m of channel. At Kreuzwegstraße 32 and 63 cm of overlap became 65 and 35 cm of clearance. One private driveway texture still meets water at Raiffeisenstraße. Expanded water geometry adds 278 triangles. Benchmark submission fell from 763,193 to 763,177 at 53 draws. 134 tests, ten area launches, build, drive and evaluation passed. Concurrent software load time rose from 28.0 to 42.5 s.

## 2026-12-23 · region-consistency

The same place changed when loaded through a neighbouring area. Keep the existing central appearance choices for shared LoD2 IDs and use industrial choices for its six common shells. Small maps can address their local reflection texture with an unused colour byte when no measured plinth needs it. Compare tree nominations from original aerial pixels, checking every relevant road and roof mask before sharing trees in overlapping strips. Retain the previous local sequence elsewhere.

Keep. All 37 shared buildings have matching appearance seeds. In the compact-only garage check, mean absolute RGB difference on the near façade fell from 68.232 to 0.001. The bridge previously shared one tree in 75 m, now all 48. All 1,065 paired tree placements match across nine intersections. 6,630 outside trees retain geometry and collision, though the shared leaf atlas changes some silhouettes. The eight affected maps add 77,428 bytes total, including 19,069 for the centre. Isolated west and north retain their original files. Expanded central chase adds 22,572 submitted triangles across passes in the tree trial.

139 tests passed, including overlap cases. Verified two matching village rebuilds, 1,744 buildings, 420,000 original terrain samples, ten area launches, drive smoke and production build. Dorfplatz still needs its separate ground treatment. Eight benchmark captures, 53 draws and 763,177 triangles unchanged. Concurrent SwiftShader median rose 735.4 → 1,174.7 ms. No claim about GPU timings.

## 2026-12-23 · stop-bank-39c02eb-dgm1

The two-metre grid stretched the sharp DGM1 break into triangular ramps behind the Dorfplatz shelter. The same defect appeared in the benchmark and village. Kirchplatz terrace cuts end far south of the bank. The aerial supports a curved yard edge but gives no reliable wall height or material.

Tested a rise threshold (+138 triangles, local RMS 0.0443 m) and shorter diagonals around bends. Kept the shorter diagonals and selected cells by midpoint error over 0.20 m to catch the west transition. The final mesh uses 84 additional shared DGM1 vertices and 168 extra triangles in 38 cells. Coarse boundary edges remain whole. The first two faces retain their original cell slots for the church cuts. Height queries interpolate the same triangles.

- In each world, 620 DGM1 centres over x −46.5…−16.5 and z −124.5…−105.5 gave RMS 0.2406 → 0.0324 m and maximum absolute error 1.502 → 0.196 m. At x −32.5, z −112.5 and −111.5, heights changed from 23.576 / 22.328 to 24.925 / 22.004 m. At the pale east bend (−22.07, −120.58), 23.822 → 24.979 m against bilinear DGM 24.955 m.
- Along 434062-2, peak soil above the LoD2 base rose 1.565 → 1.870 m (DGM 1.866). Minimum nominal sill clearance rose 0.611 → 0.720 m. Profiles on 434063-35, 434063-1 and 434061-10 stayed unchanged. The stepped plinth and estimated window heights come from façade logic. The first-floor openings can still appear buried behind the surveyed grade.
- Both H poles, 561 shelter pad samples and 4,555 nearby road centre, wheel and edge samples held their heights. No changes to collision rings or simulation. All 2,952 interior edges checked had two incident faces. 9,384 triangle probes agreed with meshHeight to five decimals.
- Reviewed the owner camera, both directions at ground level, 21:25 and a moving approach up to 11.84 m/s in the village. The long triangular folds receded. The steep bank still carries grass up close and looks pale at distance under the existing surface shader. No pavement, building or shelter edits.

Keep. Typecheck, 137 tests including survey integration, check:village and the full evaluation passed on 39c02eb. Global terrain RMS and maximum stayed 0.065 / 1.617 m at report precision. Chase triangles 763,193 → 763,245, calls 53 → 53, world bytes 5,096,313 unchanged. SwiftShader median 852.6 → 1,305.6 ms and p95 1,418.8 → 2,346 ms regressed in this run. These are informational software timings with no demonstrated cause. Aerial changed 0.001% by the comparison metric. Chase and church approach each had two raw pixels differ by at most two channel levels. Five other PNGs were identical. No target or tolerance changes.

Integration on a8dad92. The matched Metal chase camera shows a shorter fold at the bend behind the shelter. Pale grass and the parking surface remain for the separate shader change. 35,788 mapped road and aisle poses per world retained wheel heights. The steep off-road bank is still climbable with extreme suspension angles. All 142 tests, ten area launches, production build, drive and eight-view evaluation passed. Keep at 53 draws and 763,177 → 763,229 benchmark triangles.

## Meadow shader / Dorfplatz apron (meadow-court-39c02eb)

The wall-distance fallback classified open parking as lawn even where DOP20 shows pale paving. Two overlapping footprints now extend the existing sett material, excluding four planted pockets, the steep bank, through-road walk and verge planting. Edges beneath parked cars and trees are estimates. The mapped service road still wins. No new geometry or grip edits.

Keep. At 960 × 504, 8,114 village pixels changed by day and 8,009 at dusk against 39c02eb. Checked both worlds, chase, ground and plan views. The first prototype climbed the bank and left a strip through the eastern bed. Rejected it and added a slope cutoff and wider cutout. Official aerial change 0.025%, church approach 0.002%, zero failures. Calls 53 → 53, triangles 763,193 → 763,193, bytes 5,096,313 → 5,096,313. SwiftShader median/p95 852.6/1418.8 → 967/1320.4 ms (informational). Typecheck, 125 tests and village validation passed. Pale aerial streaks remain on the bank.

## Meadow shader / Filtered lawn and bank shading (meadow-lawn-bc6ab7e)

A grass-mask diagnostic showed full coverage on the pale slope. Holding the yard mix at full strength removed its white streaks without changing lighting. The distance fade was exposing the aerial, including photographed highlights and shadows. Planar projection also stretched the grain where the 2 m mesh spreads the grade. At x −32.5, z −112.5 to −111.5, DGM1 drops 24.925 → 22.004 m while the render mesh drops 23.576 → 22.328 m. The mesh remains unchanged.

Use world-space turf on three planes on banks, match mip gradients to the 4.2 m and 1.36 m blade repeats and fade fine relief by pixel footprint. Vary flat lawns with estimated 0.9 m mowing passes. Keep grass colour through 60 m, returning to the aerial by 110 m and at the survey rim. The first prototype over-brightened the roadside bank (2 m mean luma 99 → 136). Retain a darker roadside palette.

At 2/15/60 m, daylight mean 8-bit luma in a central 40 × 10 crop changed from 125/133/159 to 111/118/122 on open grass (−316,250), and 99/95/99 to 115/113/109 on the bank (−74,−146). Reviewed both at 15:00 and 21:20. Six 480 × 270 frames at 20 cm lateral intervals (43.2 km/h at 60 Hz), reprojected against mesh height, gave day mean absolute error 1.188 → 0.879, p95 3.906 → 2.623, dusk 0.485 → 0.354, p95 1.481 → 1.000. Some improvement comes from softer fine contrast (day horizontal gradient 6.25 → 4.72). Checked live village chase at 45–54 km/h. Across the two parking interiors, service lane, walk and asphalt, 0 of 17,850 sampled plan pixels changed in each world against the paving commit. Remaining limitations include faceted banks, ambiguous aerial colours near walls and distant roof traces beyond the fade. Typecheck, 135 tests with survey integration, seven focused tests and check:village passed.

Keep. Official run had zero failures, 0.002% changed in Birkenfelder descent and 0% aerial at the comparator threshold. Calls stayed 53, triangles 763,193 and bytes 5,096,313. SwiftShader p50/p95/p99 worsened from 967/1320.4/1761.6 to 1322.7/2539/6263.4 ms. Informational only. A short alternating Chrome GPU check at 512 × 288 with six warmup frames and 30 measured frames per run gave medians 11.1 (paving), 12.1 and 9.1 (grass), 10.3 ms (paving). Too short to establish sustained performance or attribute the software slowdown.

Combined meadow check on a0ecb34. Keep the more legible parking surface, planted islands and bank texture. The matched owner camera confirms less white streaking across the bank. The west corner still has a dark triangular patch, the east island may extend into a bay, and some open paved bays retain off-road tyre grip. Rechecked eight benchmark captures, 143 tests, ten Metal area launches, production build and drive smoke. Aerial change 0.026%, draws 53 and triangles 763,229 unchanged.

## 2026-12-23 · hitch-taps

The 100 ms catch-up cap could discard a whole steering or brake tap during a slow frame. In assisted driving, fit isolated completed taps into retained ticks on 100–200 ms frames. Keep the 12-step cap, never replay throttle, and let later input take priority. Earlier prototypes delayed release by a tick or joined repeated taps. Skip repeated commands and reserve the last step for release.

In 7,950 isolated trials per control at 10–50 km/h, missed steering taps and missed Space taps each fell from 850 to zero. A 60 ms tap during a simulated 200 ms Chrome hitch now changes heading 0.366° in either direction. This does not reduce display latency, recover every repeated command or change braking force. Keep after 147 tests, ten area launches, production build and drive smoke. Eight captures and gated metrics unchanged. Concurrent SwiftShader median 725.1 → 811 ms.

## 2026-12-23 · dorf-driving

At Dorfplatz the paved bays retained grass grip and the car could climb the nearly vertical bank. Read the existing apron planes, planted beds, road masks and local mesh normals. Blend to the estimated dry paving coefficient of 0.84 inside the court. Protect the bank between ten DGM1 toe and crest pairs, only where all the steep drops are present. The collision follows terrain without implying a surveyed wall.

Keep. At 18 km/h an assisted stop on the open bay fell from 1.046 m to 0.866 m. No grip changes at 683,075 road samples or in the planted beds. In 40 aisle launches, climbs over 2.8 m fell from 20 to zero. A driver can still go around the ends. Combined Metal check gave a single contact each from below, above, obliquely and against the shelter, clear reversal, and no contact along either aisle direction. 152 tests, all ten launches, drive, build and evaluation passed with eight unchanged captures and unchanged gated metrics.

## 2026-12-23 · house-bases

Level building bases can float above sloping terrain. Fill the space directly beneath the measured wall edge with inferred plinth material. Skip road and path buffers and the service bridge. No changes to surveyed walls, heights or collisions.

Keep after inspecting the creek wall, factory, Dorfplatz and eight benchmark views. The 67 cm creek gap closed. Across ten expanded maps 633 building IDs received infill. In the central map the measured length of gaps over 10 cm fell from 2,724.5 to 199.8 m. Remaining gaps include walls next to roads and some elevated garage thresholds. One batched mesh adds 2,962 triangles in the centre and 32 in the south. Benchmark captures and gated metrics unchanged. 154 tests, ten area launches, build and drive passed. Concurrent software median 721.4 → 828.8 ms.

## 2026-12-23 · dorf-bank-finish

On the shaded west bank the aerial colour threshold put a dark triangle on one continuous face. Infer turf on steep ground near the gable from wall distance, fading the override on level surfaces. The first gradient trial also repainted 14,605 of 32,437 upper paving pixels by more than eight levels. The slope guard reduced this to zero in the expanded daylight sample. Keep. In the exact owner view at (591,425) and (604,425), the peak channel difference dropped from 68 to 6. This is a material estimate. The steep grade remains.

All 154 tests, ten area launches, production build, drive and eight-view evaluation passed. No change in gated metrics. Concurrent software median increased 828.8 → 1,036.5 ms.

Separate rejected experiment. Dynamic grove indices reduced moving chase submissions by 5,024–10,371 triangles with identical images, but total frame time showed no reliable gain in 24 paired Metal trials per route. Central GPU mean rose from 8.284 to 8.767 ms. Keep the existing grove submission path.

## 2026-12-23 · brake-lamp

A Space tap sampled and released between draws slowed the car without lighting the rear lamps. Carry that event to one chase frame and request a clearing frame at rest. The physics, engine and tyre effects keep the actual brake state.

Keep. Missed indications fell from 4,590 to zero in 7,950 delayed-frame trials. Existing control fields and car state matched in 63,600 updates. A scripted Chrome 60 ms tap during a 200 ms hitch matched the held-brake image at rest. The following frame matched the original unlit frame exactly. Taps shorter than a physics tick can still pass unsampled. 156 tests, build, drive, ten area launches and evaluation passed with eight unchanged frames and no gated differences. Software median 1,036.5 → 1,270.9 ms under concurrent load.

## 2026-12-23 · down-pedals

A clipped S or Down tap could disappear on an assisted 100–200 ms frame. Recover it as braking only above the existing 0.1 m/s forward threshold, preserving the delay before reverse. Fuji Drift informed the distinction between braking and reverse. The first prototype grouped both pedals together, weakening six of 384 transitions. Keep separate alias groups. No weaker cases in the corrected sweep.

In the 50 km/h fixture, a 60 ms S tap in a 200 ms hitch followed by sustained Space stopped in 6.816 m versus 7.528 m, matching Space alone under the same input timings. Normal braking force stays unchanged. All 10,000 stopped or reverse cases retained their original physics. Chrome checks confirmed the one-frame brake light and key handoff. Fully clipped interleaved commands can still be lost. Keep after 161 tests, build, ten area launches, drive smoke and eight unchanged captures. Gated metrics unchanged.

## 2026-12-23 · brook-access

Two inferred driveways appeared to cross open water west of Raiffeisenstraße. DOP20 shows no crossing there. Reject access lines intersecting the verified open reach of OSM way 579886555 before painting paving or assigning grip.

On both maps, 913 of 1,701 channel samples at driveway intensity ≥128 fell to zero. 189 bank grid nodes lost paving grip. Interpolation reaches the footway about 0.82 m beyond the mapped road edge. All 125,708 carriageway samples matched per map. Paired driving checks found no in-lane changes, with up to 4.5 cm divergence on longer turns that left the road from legal starts.

Keep. The 38 paired daylight and dusk views show grassy banks replacing the false ramps. Rounded water ends remain. Full evaluation passed with aerial difference 0.003, 53 calls and 763,229 triangles unchanged. Software frame p50 rose from 1075.4 to 1177.8 ms and p95 from 2048.1 to 2136.5 ms. The check runs during street generation. No hardware frame time claim. Typecheck, build, 163 tests, drive preview and all ten expanded area checks passed.

## 2026-12-23 · lift-steering

Releasing W or Up halfway through a 60 ms steering tap split its key pair and lost the correction during a short stall. In assisted driving, look past throttle releases only when matching a steering release. Leave each pedal event at its actual time.

At 30 km/h the absolute heading change was 0.027343° at 150 ms and zero at 200 ms. Both now match the immediate-lift control at 0.375315°, 8.021300 m/s and 12 steps. The 100 ms result stayed 0.353475°. All 96 fully lost single-lift cases recovered in a 65,264-sequence flat sweep. Sixteen Chrome village comparisons matched their controls. Other interleaved commands can still interrupt recovery.

Keep. Typecheck, 164 tests, build, both drive previews, ten expanded areas and full evaluation passed. Images unchanged, including the matched square on inspection. Software frame p50 went from 1177.8 to 1222.5 ms and p95 from 2136.5 to 2388.9 ms. The benchmark does not exercise keyboard input.
