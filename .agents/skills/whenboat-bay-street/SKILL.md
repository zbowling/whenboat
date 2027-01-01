---
name: whenboat-bay-street
description: Use public street photos to correct WhenBoat's 3D Bay map without drawing anything. Reads the style, floors, paint, door and garage of ordinary homes for the shader, and finds which corners have signals, stop signs and crosswalks. Use it when homes look generic, when a signal or stop sign is missing or wrong, or when there is no 360 footage of a street.
---

# Homes and corners from street photos

`T` is `docs/design/studies/bay/tiles`. `OUT` is a scratch folder outside the repository. Setup is in
[the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md).

Start with `python3 T/photos/street.py find OUT west,south,east,north`. It lists the drives that KartaView has in a box, with dates. Keep the box to a few
blocks: twelve blocks take about two minutes. With a client token in `MAPILLARY_TOKEN`, `street.py mapillary OUT west,south,east,north SINCE` does the same with
Mapillary, in 15 seconds for all of Alameda. Look there first: its photos from August 2026 are clear, and its TURN is always 0. Open one photo of each drive, and note which way the camera looked and whether it hung upside down.

**Then check that the drive is where it says.** `python3 T/photos/street.py beside OUT WORK AREA DRIVE=TURN PHOTO ...` puts photos beside the map from the same spots, seen from the driver's seat. TURN is how
many degrees to the right of the way of travel the camera looked. Take three photos far apart, each with something nobody can mistake: a corner, a theater, a gap in a row. If the two
halves don't show the same things, try other TURNs. If none fits all three, don't use the drive.

## Corners

1. `python3 T/photos/street.py corners OUT WORK AREA`, with `DRIVE=upside` for a drive that is upside down. A small detector does the work.
2. Open `OUT/corners-*.jpg`. Keep a candidate only if you would bet on it:

   | You see | Do |
   |---|---|
   | STOP that can be read | The arm that the photo was taken from has a stop sign: the way of travel plus 180 degrees |
   | The gray back of a sign | Leave it out. It is for another arm |
   | "ALL WAY" under the sign | `"control": "all-way stop"` |
   | Signal lamps at this crossing | `"control": "signals"` |
   | Signal lamps farther on, or a sign with another street's name | Leave it out. The photo belongs to another corner |
   | A speed limit, a store's sign, a dark window | Leave it out. The detector was wrong |

3. Add what you kept to [`seen/corners.json`](../../../docs/design/studies/bay/tiles/seen/corners.json), one line a corner: `at` and `names` from `OUT/corners.json`, `control`, `stops` and `crossings` (compass
   directions from the middle of the crossing out along an arm), `photo`, `date` and `by`. Leave out what the photos don't show. A missing field means "not seen", never "none".

The generator places signs and lamps. Never move them by hand in a model.

## Ordinary homes

With 360 footage of the street, use [`homes.py`](../../../docs/design/studies/bay/tiles/photos/README.md#one-look-for-twelve-homes): code flattens twelve fronts onto one sheet, a model looks once, and code draws them. Never give
ordinary homes to drawing agents. The steps below are for photos that only show a home at a slant.

1. `python3 T/photos/levels.py WORK AREA`, once.
2. `python3 T/photos/street.py homes OUT WORK AREA DRIVE=TURN`, with the TURN that `beside` showed to be right.
3. Give a reader three or four sheets at a time with [the reader's page](references/reader.md). One line of JSON comes back for each home it can read.
4. Look over the answers beside the sheets, and drop any that took a neighbor's front for the home's.

The generator doesn't read these answers. The way in is short: `style` and `floors` are fields of a lot in `facades.py`, `walls` becomes the nearest of the map's paints
in `buildings.wall`, and the side of the bay, door or garage picks the home's seed, since the shader turns a front about by its seed. Places of single windows aren't read: the shader sets them from the style.

## Mistakes to avoid

- **Houses in a row look alike.** Bars that fall neatly on the houses of one photo prove nothing: a wrong direction fits too, one house along. Only `beside`, at places that can't be mistaken, tells.

- Parked cars hide the ground floor in most photos taken from a car's window. A camera on the roof sees over them, so prefer 360 footage where there is some.
- A bar can sit half a house to one side, and the next photo's bar to the other. Go by the order of the houses. If that doesn't settle it, skip the home.
- The photos are years old. A house may have been painted since, and a newer map may know a corner better than an old photo.
- The service's own list of photos near a point has one photo a drive. `street.py` asks for each drive whole.
- A newer or "corrected" place isn't always a better one. Measure how far photos lie from the middle of their street before you choose which place to use.
- Use only photos that the service has blurred. `find` sees to that, and Mapillary blurs all of its own.
