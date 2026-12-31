---
name: whenboat-bay-footage
description: Turn a drive filmed with a 360 camera (GoPro MAX or MAX 2 .360 files) into photos of single buildings with the place each was taken from, blur people and vehicles, and open jobs for the building queue. Use it when someone has new footage or asks which buildings a drive covers.
---

# Photos of buildings from a 360 drive

`T` is `docs/design/studies/bay/tiles`. Setup is in [the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md).

1. **Check the drive.** `python3 T/photos/footage.py track FILE...` says where and when each file was filmed and how good its GPS is. Use the original
   `.360` files. Files saved again by an editing app can lose the GPS.
2. **Open a job for each building.** `python3 T/photos/job.py new QUEUE WORK NAME LONGITUDE LATITUDE "What it is called"`. The point may be anywhere on the building. NAME is lower case
   with underscores and starts with the city, like `alameda_carnegie_library`. Check that the outline it prints is the right building.
3. **Cut its photos.** `python3 T/photos/footage.py cut QUEUE NAME FILE...`. It takes the moments with a clear line of sight from different sides, the sharpest of
   three frames each time, and turns the view to the building.
4. **Look at every photo** before anyone else gets the job:
   - A face or a plate that can be read: remove the photo from `photos/` and `job.json`.
   - The building is not in the middle in all of them, by the same angle: pass `mount=DEGREES` and cut again. The camera was turned on its mount.
   - A truck or tree hides it in all of them: say which side needs another drive.
5. **Look once.** `python3 T/photos/job.py look QUEUE WORK NAME` shows the starting block beside each photo. If the block and the building agree to within a
   few metres, the job is ready for [`whenboat-bay-building`](../whenboat-bay-building/SKILL.md).

The footage stays on the machine it was copied to. Never upload it, and never put footage or photos in a repository.
