# Greußenheim survey · 23 December 2026

[Setup and conventions](README.md) · [Coverage data](../../data/survey/coverage.json) · [Modelling instructions](../../data/survey/modelling.json)

The 531 reviewed differences and synthetic opening comparisons describe renderer `3fa89e96` on the original 700 × 600 m benchmark world (`dac424a7`). The expanded driving area uses separate data. Live and cached previews can differ from the reviewed images.

The municipal inventory contains 1,744 LoD2 objects. Of the 488 classified as residential, 140 have at least one observation from a photograph. The other 348 have no photographic detail yet. Another 34 objects have no assigned function class. The inventory includes sheds, garages, canopies and two bridges. A building count does not give a dwelling or household count.

## Street coverage

Counts use the first official address, even when the best camera faces another street. A photograph can support several observations on the same house. A house with one visible feature counts as photographed. Its unseen walls remain unknown.

| Address street | Photographed / addressed | Photographed / residential | Photo observations | Measured openings | Logged game differences |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hauptstraße | 30 / 38 | 27 / 35 | 185 | 16 | 52 |
| Würzburger Straße | 20 / 28 | 17 / 23 | 151 | 12 | 52 |
| Kirchplatz | 6 / 6 | 5 / 5 | 66 | 17 | 17 |
| Birkenfelder Straße | 18 / 20 | 16 / 17 | 155 | 10 | 56 |
| **Four streets** | **74 / 92** | **65 / 80** | **557** | **55** | **177** |

The [camera export](../../data/survey/needs-photo.geojson) includes the remaining 381 unphotographed residential or addressed objects, in review order. Among the four streets, the following house numbers lack evidence.

- Hauptstraße 9a, 9b, 12, 13, 14, 17, 21 and 23
- Würzburger Straße 4, 9, 20, 20c, 20d, 21, 23 and 30
- Birkenfelder Straße 17 and 22

## What the imagery supports

The 256 distinct referenced photographs span 2015–2025. Most are from 2021 or 2017. They support 1,489 observations across 379 walls on 254 buildings, including outbuildings. Reviewers marked 1,171 observations medium confidence and 318 low. Two further positions come from mapped OSM entrances. There were no owner recordings in this pass. Live Street View checks sampled Hauptstraße and Würzburger Straße only. The generated links can snap to another panorama. No Google imagery or Google-derived features enter the database.

The 99 measured openings on 21 structures comprise 96 windows, two garage openings and one niche. Median estimated uncertainty is 0.55 m. The [positional comparison](../../data/survey/offsets.json) found 91 measurements with a synthetic counterpart available on that wall. In 67 cases even the nearest centre exceeded the measurement uncertainty. The game positions are nominal and the photos may predate renovations.

## Checks worth inspecting

Run `bun run survey:dev` and append the path or fragment in parentheses to the printed dashboard URL.

- Hauptstraße 3 (`#DEBY_LOD2_433898-1`) has six measured openings on one wall. None is within the stated uncertainty of a game centre. Verify the partly estimated ground controls before changing the layout.
- Hauptstraße 33 (`shell.html?facade=DEBY_LOD2_434013-7`) demonstrates the importance of wall orientation. On this north-facing wall the photo's left edge is the end of the wall. The four measured windows use the corrected orientation.
- Würzburger Straße 1 (`shell.html?facade=DEBY_LOD2_433924-0`) has seven measured openings. At most two game centres are compatible with their positions.
- Kirchplatz 3 (`shell.html?facade=DEBY_LOD2_433995-12`) shows the placement of seven measured openings against the original wall and terrain.
- Birkenfelder Straße 2 (`#DEBY_LOD2_433947-4`) had a suspended chimney in the reviewed version. The gap to the highest roof point directly under its shaft is 2.084 m.

For Kirchplatz 5 (`shell.html?facade=DEBY_LOD2_433977-16`), the game frame cuts off the centre of a measured garage opening. Use the complete elevation or 3D view to check its position. Four measured rectangles in the survey extend beyond a game frame.

The dashboard links 531 reviewed differences on 309 façades of 215 structures. Of the 5,060 survey views, 2,570 have in-game frames. The original benchmark world contains 977 municipal objects. Use the separate shell viewer for the 767 others. Review the 98 blocked primary views and 245 clipped survey views before interpreting omissions. Of the clipped views, 212 have game frames. The [23 possible missing structures](../../data/survey/qa.json) need independent checks.

There are 1,604 aerial roof colour samples. The surface model supports height comparisons for 1,688 structures. The median of their median absolute differences is 0.21 m. For 99 structures this measure reaches at least 1 m. Roof equipment, vegetation, changing survey dates and generalised geometry may explain disagreements. This snapshot records survey findings only. No game meshes were changed.
