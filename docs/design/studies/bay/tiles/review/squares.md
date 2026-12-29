# Check whole squares for mistakes

The tile generator makes mistakes that its own numbers don't show: a ship without its hull, a bridge that misses its road,
grass where there is concrete. This check looks at pictures of each square beside the aerial photo.

```bash
python3 docs/design/studies/bay/tiles/review/squares.py SHOTS 5,-19 12,-17     # pictures of these squares
python3 docs/design/studies/bay/tiles/review/flags.py SHOTS ANSWERS FLAGS      # cut out what was flagged
```

1. `squares.py` takes six pictures of each square: the photo, the map from straight above, and the map from four sides.
2. A vision model reads the six with the checklist below and writes `ANSWERS/i,j.json`.
3. `flags.py` cuts each flagged place out of the pictures, with its `x` and `z` on the map.
4. A stronger model, or a person, looks at each cutout and keeps the real ones.
5. A cause that many places share is fixed in the generator's rules. Meshes are never edited by hand.

Shore heights, gaps in a scan, how much of a building's outline is left and doubled bridges can be measured, so they belong in code.

## The checklist

Compare the photo with the map of the same ground, then go over the four pictures from the air. Report only what a person
looking at the map would notice. An empty list is a good answer.

| kind | What it looks like |
|---|---|
| `cut_object` | A building, tower, ship, crane or dock with a piece missing: see-through, a wedge gone, thin slabs or scraps |
| `missing` | Bare ground where the photo has buildings, or water where it has land, or the reverse |
| `seam` | Detailed land stops along a straight line |
| `bridge` | Drawn twice, floating, broken, or not joined to the road at an end |
| `tall_shore` | The land stands up from the water like a wall where the shore is low |
| `floating` | Something hangs in the air or stands in the water on nothing |
| `wrong_shape` | A building or road plainly unlike the photo |
| `other` | Anything else that looks silly at a glance |

Not mistakes: plain colors, no cars or people, even trees, slightly wide roads, buildings 1.25 times as tall, ships and
marina boats that aren't there, and places built or torn down since the photo.

Each answer is a list, worst first, at most eight:

```json
[{"kind": "bridge", "what": "one short sentence", "view": "south", "x": 0.42, "y": 0.77, "size": 0.1, "tx": 0.4, "ty": 0.6, "sure": 0.8, "bad": 3}]
```

`view` is the picture that shows it best, with `x` and `y` its middle as shares from the top left and `size` its share of the
width. `tx` and `ty` are the same place in `top`, or null outside it. `bad` runs from 1 to 3.
