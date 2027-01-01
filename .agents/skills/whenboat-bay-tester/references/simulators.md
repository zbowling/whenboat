# A group of buildings in the simulators

Two buildings took 11 minutes on both platforms, with the builds side by side and their caches perhaps warm.

## Set up

- Use a worktree, a simulator and an emulator of your own, and remove only those afterwards.
- In a fresh worktree run `apple/scripts/filament.sh` first. Build iOS for `ARCHS=arm64` with a limit on jobs, and run Gradle with `--no-daemon --max-workers=4`: other work may share the machine.
- The 3D map opens only with live boats, and debug builds ask a local server. Pass `WB_API_BASE=https://api.whenboat.com` to xcodebuild, and `-Pwhenboat.apiBase.debug=https://api.whenboat.com` to Gradle.
- iOS opens on the map with the launch arguments `-WBSetup done -WBOpen live`. On Android, tap "Pick a terminal myself", a terminal, then "Live boats".
- The detail files go in `Library/Caches/bay-detail` of the iOS app's data container, and in `cache/bay-detail` on Android through `run-as`. Name each file there in full: a wildcard fails.

## Look

- Don't steer with gestures. In the worktree only, add a debug loop that reads "x z zoom turn tilt" from a file in the app's cache and sets the camera. One build then shows every view, the same on both platforms.
- `x = (longitude + 122.35) * 2.44` and `z = (37.89 - latitude) * 3.09`. South is positive.
- A zoom of 130 shows a few blocks, 260 one block, 800 to 900 one building, and 1536 its windows. A tilt of about 1.05 suits all.
- Look from four sides: turns of 0.6, 2.17, 3.74 and 5.31. A building that runs into the one behind it may show that from the back only.

## Judge

- A mark that stays in one place on both platforms while you nudge the zoom is in the model. One that comes and goes is the depth of two surfaces too close together. A still picture can miss it.
- To know that an old box is gone, compare the triangles at the site in the old and new detail files.
- The apps keep the camera about 25 m over the ground or more. Judge a street from the driver's seat in `job.py look` or the review page instead.
