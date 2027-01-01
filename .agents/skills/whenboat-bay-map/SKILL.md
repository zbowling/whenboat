---
name: whenboat-bay-map
description: Start here for any work that makes WhenBoat's 3D Bay map look more like the real place, from street photos, 360 footage or the map's own models. It says what the goal is, how much detail each kind of building gets, which skill does which part, and the mistakes that earlier work ran into.
---

# Make the 3D Bay look like the real place

**The goal:** someone who knows a street recognizes it from the driver's seat, well enough to know where they are in a driving game. The main
streets come first. The map also has to stay small enough for a phone, so most buildings stay simple.

`T` is `docs/design/studies/bay/tiles`. Setup is in [the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md), and how the
map is generated is in [the tiles' README](../../../docs/design/studies/bay/tiles/README.md).

## How much detail

`python3 T/photos/levels.py WORK AREA` sorts an area's buildings:

| Level | Which | What it gets | Tokens for each |
|---|---|---|---|
| `drawn` | On a historic register, ornate Victorians, churches, schools, old public buildings, main shopping streets | Its own drawing, by [`whenboat-bay-building`](../whenboat-bay-building/SKILL.md) | 70,000 to 250,000, about 150,000 on average |
| `simple` | Large stores | A drawing of only what it is known by: outline, main colors, entrance. No window by window work | Not measured |
| `template` | Everything else, about 98 in 100 | No drawing by hand. Where a 360 drive passed it, code draws its front from a short form, by [`whenboat-bay-homes`](../whenboat-bay-homes/SKILL.md). Elsewhere the shader paints it by rule | About 1,400 |

Never draw a `template` building to fix its front. If the shader can't paint what the photos show, and many homes need it, the shader is what to improve.
`levels.py` doesn't know which homes are ornate: add those to `FIRST` in it, by OpenStreetMap way, from a register or a survey.

## Which skill

| You have | Use |
|---|---|
| A 360 drive | [`whenboat-bay-footage`](../whenboat-bay-footage/SKILL.md) |
| A 360 drive along ordinary homes | [`whenboat-bay-homes`](../whenboat-bay-homes/SKILL.md) |
| No footage, or a corner with a wrong signal or a missing stop sign | [`whenboat-bay-street`](../whenboat-bay-street/SKILL.md) |
| A job for one building | [`whenboat-bay-building`](../whenboat-bay-building/SKILL.md) |
| Several submitted buildings | [`whenboat-bay-tester`](../whenboat-bay-tester/SKILL.md) |
| The view from far away | [Zoomed out](../../../docs/design/studies/bay/tiles/photos/README.md#zoomed-out) |

## Which model

- Drawing a building, or reading homes, needs a model of middle size or larger. The smallest one tried drew a blank front that every measurement
  passed, and a return with the reason didn't fix it. From the same photos it read 10 homes and the middle one 17, for the same tokens.
- Detecting signs, blurring, sorting and baking use no language model. Look for such a way first.
- Someone other than the maker looks at each picture beside its photo. Numbers alone don't catch a wrong building.

## Mistakes to avoid

- **One owner for the map files.** Packed tiles, fronts, blocks and the revision change once a group, never from a job. Two branches that both pack them can't be merged.
- **Look a tile up by its name**, never by its place. Where two cities meet, two tiles share one.
- **Choose buildings by longitude and latitude.** Two cities on one map can have a street of the same name.
- **The finer files go up first.** A merge puts the new map on the web at once, and a square whose finer files aren't published shows blank fronts.
- **A wall's paint is one of the map's own** (`HOUSES`, `MIDDLE` and `TOWERS` in [`buildings.py`](../../../docs/design/studies/bay/tiles/buildings.py)). `facades.py` finds walls by their paint, so
  another color gets no windows. Take the nearest one.
- **The apps round corners** to 10 cm. Layers of paint closer than 15 cm cross each other there, and only there. `job.py look` shows it.
- **Compare from where people look.** `street.py beside` shows a street from the driver's seat. Look from the street and from a rider's distance, by day, from all four sides. An overlap can show from one side only.
- **A photo's place is often wrong** by 5 m, and by a whole block in the worst case. Put it beside the map from the same spot before you believe it (`street.py beside`). Trust the scan for sizes and places, and a street sign over the GPS.
- **Photos are private.** They stay in the queue or a scratch folder. Only a drawing, a few words and numbers go into the repository.
- **Publishing takes a person's yes:** uploading map files, merging and a release.
