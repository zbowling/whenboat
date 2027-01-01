---
name: whenboat-bay-footage
description: Turn a drive filmed with a 360 camera (GoPro MAX or MAX 2 .360 files) into photos of single buildings with the place each was taken from, blur people and vehicles, and open jobs for the building queue. Use it when someone has new footage or asks which buildings a drive covers.
---

# Photos of buildings from a 360 drive

`T` is `docs/design/studies/bay/tiles`. Setup is in [the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md).

1. **Check the drive.** `python3 T/photos/footage.py track FILE...` says where and when each file was filmed and how good its GPS is. Use the original
   `.360` files. Files saved again by an editing app can lose the GPS.
   Then `python3 T/photos/footage.py mount FILE mount=ROUGH` measures how the camera stood. ROUGH is 0 when its lens looked ahead and -90 when it looked to the left of the car. Pass the
   `mount` and `lean` it prints to every `cut`.
2. **See what is worth a job.** `python3 T/photos/plan.py drive QUEUE WORK AREA FILE...` lists the buildings it sees that nobody has drawn, most important first. Open jobs from the top, no
   more than will be drawn soon.
3. **Open a job for each building.** `python3 T/photos/job.py new QUEUE WORK NAME LONGITUDE LATITUDE "What it is called"`. The point may be anywhere on the building. NAME is lower case
   with underscores and starts with the city, like `alameda_carnegie_library`. Check that the outline it prints is the right building.
4. **Cut its photos.** `python3 T/photos/footage.py cut QUEUE NAME FILE...`. It takes the moments with a clear line of sight from different sides, the sharpest of
   three frames each time, and turns the view to the building.
5. **Look at every photo** before anyone else gets the job:
   - A face or a plate that can be read: remove the photo from `photos/` and `job.json`.
   - The building is not in the middle in all of them, by the same angle: pass `mount=DEGREES` and cut again. The camera was turned on its mount. It is about -90 when its lens looked to the left of the car, and 5 degrees matter.
   - Walls lean the same way in all of them: pass `lean=DEGREES`. It is read from the file otherwise.
   - A truck or tree hides it in all of them: say which side needs another drive.
6. **Look once.** `python3 T/photos/job.py look QUEUE WORK NAME` shows the starting block beside each photo. If the block and the building agree to within a
   few metres, the job is ready for [`whenboat-bay-building`](../whenboat-bay-building/SKILL.md).

## Before a drive

- Start and stop the recording away from home or any private place. The file's header keeps the first position, even in a piece cut from the middle.
- Film at least an hour before sunset, and pass the buildings that matter slowly. The shutter gets slow toward dusk, and thin bars and signs smear first.

The footage stays on the machine it was copied to. Never upload it yourself, and never put footage or photos in a repository.
