---
name: whenboat-bay-tester
description: Test a group of submitted buildings for WhenBoat's 3D Bay map together, send back the ones with glaring mistakes, and put the good ones on the web and in the simulators once. Use it when asked to test, review or merge buildings from the building queue.
---

# Test a group of buildings

Agents draw one building each and submit it to a queue. You try the whole group at once, so that the map is rebuilt and the simulators run
once a group, not once a building. You don't fix drawings. You send them back with what is wrong.

`T` is `docs/design/studies/bay/tiles`. Setup, job folders and what each check covers are in
[the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md).

## 1. Test and look (no simulator)

1. `python3 T/photos/job.py list QUEUE`. A group is three to ten submitted buildings. Those in the same square cost no more than one.
2. `python3 T/photos/group.py test QUEUE WORK OUT`. It returns by itself what a rule catches. Read `OUT/report.json`:
   - `baseline_is_the_repositorys` must be true for every tile. If it isn't, `WORK` holds other maps or scans than the repository's tiles were
     built from. Stop and fix that first, because the pictures would show changes nobody made.
   - `changed_elsewhere` should be 0. If not, look at `mostly_at` on the pictures and find which site is beside it.
3. For each building, open the photos in `QUEUE/NAME/photos/`, then `QUEUE/NAME/check/photos.jpg`, then `OUT/NAME.jpg`, which has the map
   before on top and after below. Answer each question with what you see:

   | Question | Send back if |
   |---|---|
   | Is each side in the photos on the right street? | The front is on another side, or a side with openings in a photo is blank |
   | Does its outline match the photos? | A tower, gable, dome or porch is missing, in the wrong place or clearly the wrong size |
   | Are the number of floors and the rhythm of the openings right? | A floor is missing, or windows float, overlap an edge or sit in the wrong place |
   | Are the colors those of the photos? | A wall or roof is plainly another color |
   | Does it stand on the map? | It floats, sinks, covers a street or cuts into the building beside it. An attached one leaves a wedge or a step beside its neighbor, or stands at another angle |
   | Is it better than before? | The map looked better without it |

   Small differences are fine: a detail that wouldn't be seen at arm's length on a phone is no reason to send a building back.
4. Decide:
   - `python3 T/photos/group.py back QUEUE NAME by=MODEL PICTURE "what is wrong"`. Name the side, what the photo shows and what the model shows, the
     worst first, five at most. PICTURE is the one that shows it best, or `-`.
   - `python3 T/photos/group.py accept QUEUE NAME by=MODEL`.

   Don't judge a building that you drew in this same session. The same kind of model in another session is fine. After three returns, stop and ask a person.

## 2. Put the group on the map (once a group)

In a clean worktree on current `main`, in the order given in [Running it](../../../docs/design/studies/bay/tiles/README.md):

1. `python3 T/photos/group.py collect QUEUE WORKTREE OUT` copies the drawings of the group in `OUT`, all accepted by then, and their lines of `spots.json`.
2. `python3 T/photos/group.py pack OUT WORKTREE FACTS` packs the tiles that `test` built, raises the map's revision, runs `split.py` and
   redraws the changed blocks of the farthest view. It names the `.mass.glb` files that `FACTS` lacks for those, before it changes anything. If a building went back since, run `test` again first, without it. Then the building fronts and the packs, in the README's order.
3. In `web/`, `npx vitest run test/bay`. If `bay-spots` finds something too high in a row of shops, a taller neighbor stands within `across`: raise the second number of `top` for that line in `spots.json`, nothing else.
   Then look at every building on `/map/sf`, close and from afar. In its `?at=x,z,metres,tilt,turn`, a `turn` of 360 minus the drawing's `TURN` looks at the front.
4. Run the apps once with the new packs, on one iPhone simulator and one Android emulator, following
   [`whenboat-verify`](../whenboat-verify/SKILL.md). The apps download the near models, and the new ones aren't on the server yet: put the files that are new in
   `web/brand/bay/detail`, inflated and named by their SHA-256, in the app's cache (`BayDetail`). Look at every building in the group on both, and at a place that did not change. [How](references/simulators.md), with the mistakes that cost time.
5. A mistake that shows only here goes back with `group.py back`, like any other, and the group goes on without that building: put the worktree back as it was before `collect`, run `test` again, and then steps 1 to 3.
6. Open one pull request for the group with the before and after pictures. Uploading the map files and merging need a person's OK.

## Never

- Never change a submitted drawing yourself, or accept one because time is short.
- Never commit or upload anything from a job folder but the drawing. Photos stay in the queue.
