# The ferry lots on the 3D Bay

The parking lots that fill with cars ([parked-cars.md](../../../flows/parked-cars.md))
are two files in `web/brand/bay/`, the same on every platform. The cars, the
asphalt and the painted lines are drawn by the client, so none of them is in
the map's tiles or its Bay pack. `make assets` copies both files into the apps.

| File | What it holds | How to change it |
|---|---|---|
| `lots.json` | Each lot's outline, rows of spaces, crosswalks, slope and riders | By hand |
| `cars.json` | Five kinds of car as faces, with their paints and shares | Edit `cars.mjs`, then `node web/brand/bay/cars.mjs` |

## A lot

Places are longitude, latitude. Lengths are metres.

| Field | Meaning |
|---|---|
| `at` | The terminal's id |
| `away` | The terminals its riders go to in the morning |
| `back` | Minutes from a boat leaving `away` to its riders driving off |
| `up` | Height of the asphalt over the water, or of its lowest spot |
| `most` | The most of its spaces that are ever taken, from 0 to 1 |
| `rise` | On a slope: a grid over `box` (west, south, east, north), `wide` by `deep`, of centimetres over `up`, row by row from the north-west |
| `gate` | Where people walk to the boat. Spaces near it fill first |
| `edge` | The outline of the asphalt |
| `walks` | Crosswalks: from, to, width |
| `rows` | Rows of spaces: from, to, how many, and the side they lie on (1 or -1) |

The layouts follow the USGS's NAIP aerial photos (the National Map's
`USGSNAIPPlus` image service) and OpenStreetMap's outlines, looked at in December 2026. The heights
are those of the map's own ground at the same places, raised a little so that
it doesn't show through. Larkspur's lot lies over the hand-built one of its
terminal.

## Looks

- The asphalt has the paint of the roads, so it takes their light after dark.
  No other paint here may match one that glows at night (`bay-look.ts`).
- Cars stand on the slope with all four wheels. Most are parked nose in, none
  quite in the middle.
- A lot that changes: open the 3D map over it at noon on a weekday and at
  night, and look for ground showing through, cars over a curb and trees in a
  space.
