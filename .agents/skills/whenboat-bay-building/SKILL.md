---
name: whenboat-bay-building
description: Improve one building on WhenBoat's 3D Bay map from photos, check it against the photos and the laser scan, and submit it for testing. Use it when asked to model, redraw, fix or improve a building, or to take a job from the building queue. It needs no simulator, no map build and no particular AI model, only Python, Node and a way to look at pictures.
---

# Improve one building from photos

You draw one building as a short Python file. A quick look puts your model beside each photo, seen from
the place the photo was taken, and beside the laser scan. You never build the map or touch its files: the tester does
that for a group of buildings at once.

`T` is `docs/design/studies/bay/tiles`. `QUEUE` is the folder of jobs and `WORK` the folder of maps and scans. Whoever gave you the job says
where they are. Setup and the format of a job are in
[the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md).

## Steps

1. **Take a job.** `python3 T/photos/plan.py next QUEUE by=MODEL` gives you the most important free one, and keeps others from taking it. If it says that the run is done
   or no job is free, stop. If you were told which job to do, skip this. `plan.py free QUEUE NAME` gives a job back. Read its
   `job.json`: `photos` says what each picture shows and where it was taken from. For a returned job, the last entry of
   `history` says what the tester found, with pictures in `review/`.
2. **Look before drawing.** Run `python3 T/photos/job.py look QUEUE WORK NAME` and open `check/photos.jpg` and `check/sheet.jpg`.
   Open the files in `photos/` too, since they are larger.
3. **Find the front.** The starting file may face the wrong street. The front in the photos belongs on the side at `-y`. If it is elsewhere, run
   `python3 T/photos/job.py turn QUEUE NAME 90` (or 180, 270), which turns `TURN`, `SITE` and `OUTLINE` together, and look again. Do this
   first: every other number depends on it. It is right when the side with the front is in the same place in both halves of every row of `check/photos.jpg`.
   If no photo shows the front well enough to draw it, stop and give the job back. Never guess a building.
4. **Write down the three to six things** people would know the building by, at the top of the file. Draw those first.
5. **Draw** `NAME.py` with the shapes in [`kit.py`](../../../docs/design/studies/bay/tiles/landmarks/kit.py). The rules for sizes, colors, windows
   and the simple model seen from afar are in [Drawing](../../../docs/design/studies/bay/tiles/landmarks/README.md#drawing). Skip that page's other parts: `job.py` does their work.
   [`croll_building.py`](../../../docs/design/studies/bay/tiles/landmarks/croll_building.py) is a good example.
6. **Look again, and repeat.** Compare each photo with the model beside it: outline first, then heights of floors and roof, then openings, then
   colors. Fix the largest difference each time. Three to six rounds are usual. An empty `wrong` only means that the measurements are fine. Whether it
   looks like the building is for you to see.
   Before you submit, go through every photo: each side it shows has its openings, and each tower, gable and dome is where the photo has it.
7. **Submit** with `python3 T/photos/job.py submit QUEUE WORK NAME by=MODEL`, where MODEL is your own name and version. Add `tokens=NUMBER` if you know what it took. It refuses a drawing
   with something `wrong`, or one you haven't looked at since its last change.

## Rules

- The scan decides sizes and places. The photos decide what the building is, its openings and its colors. A side no photo shows stays
  plain, with a comment that says so. Don't invent it.
- A camera's place can be a few metres off. If the model beside a photo is too small or to one side while the scan agrees with it, change that
  photo's `at`, `look` or `fov` in `job.json`, not the building. A camera on a drive is within 2 or 3 m. If one seems farther off, the building's
  height or place is wrong.
- State `OUTLINE`, the building's walls without awnings and signs. Without it the margin of `SITE` counts as walls, and the tester sees the building run into its neighbors. `submit` asks for it.
- A building attached to others fills its lot, and its front follows the street. Lots on a slanted street aren't square: compare the front's two ends in the
  scan, and give `SLANT` if they differ (see Drawing). `gaps` in `check/score.json` names the strips left open. Signs, awnings and piers end at
  its own side walls. Don't shrink `SITE` to silence a remark: it needs its margin, and the sites of attached buildings may overlap.
  `steps` is a remark: a neighbor's front stands that far before (-) or behind yours. The scan sits about 1 m east of the map, in another coordinate system,
  so check both fronts in the scan before you move yours. Draw where the scan has the building, and don't correct `PLACE` for the difference.
- Layers on a wall stand 15 cm apart or more: wall, trim, frame, glass. `thin_at` in `check/score.json` names the two colors, where they are in the
  drawing's `x`, `y` and height, and the metres between. `runs_into` says toward which place a neighbor is in the way.
- Signs: make letters from upright and level bars about 15 cm thick, in letters about 50 cm high. Smaller ones break up on a street at an angle to the map.
  If a name doesn't fit, draw its main word. Slanted or curly strokes under 15 cm
  break up in the apps. If a sign's script can't be drawn that way, keep its color and shape and write the words in block letters. Cut the sign out of
  the photo to read it, since the look is too small for that.
- Roofs: paint them in `roof` from `check/score.json`, the aerial photo's color; most are nearly white. `look` adds the vents and machines the scan
  has there as `MACHINES`, so don't draw those.
- Shop windows by day look black, but use `19394e` for their glass, or they stay dark at night.
- The scan inside `SITE` can include a taller neighbor. Take the height from the photos and the nearest roof, and say so in `excused`.
- Beside a photo the model is lit from the camera. On the map the sun is in the south-west, so take colors from the paint itself, not from a side in shade.
- Leave out trees, cars, people, wires, street furniture, posters and house numbers.
- `kit.py` and `math` are all a drawing may use. No other imports, no files, no network.
- If a remark under `wrong` is not a mistake, such as a tree that the scan took for a roof, say why in `excused` of `job.json`, an object
  with the exact remark as the key: `{"the remark": "why"}`.
- Change only your job's folder. Photos never leave it: don't upload them or put them in a repository.
- Stop when the next change wouldn't be seen at arm's length on a phone.

## A returned job

Fix what the tester named, look again and submit again. If you think the tester is wrong, say so in `answer` of `job.json` and submit.
