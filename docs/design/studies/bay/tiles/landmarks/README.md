# Landmarks drawn by hand

Each file here draws one building that people know, in place of the one `buildings.py` would make of it. The laser scan says
where everything is and how tall. Photos say what it is.

## One landmark, start to end

With photos whose place is known, or several agents at work, use the [photo pipeline](../photos/README.md) instead: a look takes 15
seconds, and nobody but the tester builds the map.

`WORK` is the folder [`fetch.py`](../fetch.py) filled. Run from the repository, with `GLTFPACK` set to gltfpack 1.x.

1. `python3 review/start.py WORK NAME LONGITUDE LATITUDE` writes `landmarks/NAME.py` with its place, its outline and a plain block.
2. `python3 review/check.py WORK NAME OUT` takes half a minute. Look at `OUT/sheet.jpg`: the model on the map, the scan from the
   same four sides, both from above, then from farther away and at night. `OUT/score.json` has the measurements, and under
   `wrong` what has to be fixed.
3. Look up what the building looks like. Then write down the three to six things people know it by, such as two
   spires, a rose window or a blue dome, and draw those first.
4. Draw, check, look, and draw again. Stop when nothing is `wrong` that can be fixed and the next change wouldn't be seen at arm's length on
   a phone.

A site longer than 120 m also gets `OUT/close.jpg`. The starter turns the front to the nearest street, which can be the
wrong side.

The aerial photo leans, so a tall part's color can come from what stands behind it.

## Drawing

`draw(m, plain)` gets a [`Model`](kit.py). Units are real metres from `PLACE`: x along `TURN`, y to its left, z up from the lowest
ground at the site. Corners run counterclockwise seen from outside; a face the other way round is dark or missing.

- `plain` is the model from afar: at most 900 triangles, only the big shapes. Close up, at most 9,000, and most
  buildings need fewer than 3,000.
- A place whose floor lies as low as the street, such as a skate park, gives its outline in `OWN_GROUND`: the ground is cut out there, and the model
  draws all of it. `DRAPE = True` makes a flat model follow the ground instead.
- Everything stays inside `SITE`, which is also where the generated buildings and trees make way. Widen it if the scan shows the
  building does.
- An attached building fills its lot: its side walls touch the neighbors, and its front follows the street's line. Where that line isn't square to the
  sides, draw the building square and add `SLANT = (slope, front, back)`: how far the front goes back for each metre along x, and the y of the front and of the back.
- `MACHINES`, a list of (x, y, width, depth, low, high), is what stands on the roof in the scan. `job.py look` writes it, so leave it out of `draw`.
- Give walls depth where it is seen: a cornice, a porch, buttresses, a stepped top. Paint the rest with `panel`.
- `kit.Wall(m, a, b)` is one wall from its left end to its right end, seen from outside, with ready parts on it: `windows`, `shop`, `awning`, `bay`, `blade` and `words`, which
  writes a sign's letters.
- Each layer of paint on a wall lies at least 15 cm over the one below it, such as a frame at .15, its glass at .3 and its bars at .45. The apps round every
  corner to 10 cm, and thinner layers come through each other there.
- Repeated parts are a loop. Sizes come from the scan or a source, and a guess is marked with a comment.
- A wall in one of the `glow` paints of kind 2 in `web/brand/bay/look.json` gets rows of windows that light up at night. Use one for plain
  walls with ordinary windows, and any other color for walls with windows of their own.
- Panes in `19455e` or `19394e` (kind 1) light up whole at night.
- Colors are the map's: soft, a little lighter than a photo, with no pure black or white. Walls in daylight are lit from the south-west.
- No signs or logos beyond the words a place is known by, and no people or cars.
- On a pier the deck is 1 to 2 m above z = 0, so paving has to be higher than that. Floating docks may reach below, and
  the check's remark about it can stay.
- On a slope the walls start at z = -1 or lower, so that no gap shows.
- The file holds the drawing alone. Photos never go in the repository.
