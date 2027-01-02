# Better buildings from photos

A 360 camera on a car films a street. From that come photos of one building, each with the place it was taken from. An agent draws the
building from them and submits the drawing. A tester tries several drawings together and sends back the ones with mistakes.

```
drive ──footage.py──▶ job folder ──an agent and job.py──▶ submitted ──group.py──▶ accepted ──▶ one pull request, one rebuild
                          ▲                                             │
                          └──────────────── returned, with what is wrong ┘
```

[`whenboat-bay-map`](../../../../../../.agents/skills/whenboat-bay-map/SKILL.md) says what the goal is and how much detail each kind of building gets.

| Who | Skill | Needs |
|---|---|---|
| Reads ordinary homes | [`whenboat-bay-homes`](../../../../../../.agents/skills/whenboat-bay-homes/SKILL.md) | A 360 drive, a map, and any model that sees pictures |
| Reads corners | [`whenboat-bay-street`](../../../../../../.agents/skills/whenboat-bay-street/SKILL.md) | A map, and public photos that `street.py` finds |
| Cuts the photos | [`whenboat-bay-footage`](../../../../../../.agents/skills/whenboat-bay-footage/SKILL.md) | The footage |
| Draws one building | [`whenboat-bay-building`](../../../../../../.agents/skills/whenboat-bay-building/SKILL.md) | A job folder. Any model that can read pictures and write Python |
| Tests a group | [`whenboat-bay-tester`](../../../../../../.agents/skills/whenboat-bay-tester/SKILL.md) | The queue, and once a group a machine with simulators |

## Why drawings and not meshes

A submission is a short Python file that draws one building with [`kit.py`](../landmarks/kit.py). Two agents never change the same file, a
reviewer can read the difference, and the map is rebuilt from the drawings whenever the generator changes. The packed map files and their one
revision number change once a group, by whoever tests it.

## Set up

```bash
pip install duckdb==2.0.1 laspy[lazrs]==2.7.0 mapbox_earcut==2.1.0 numpy==2.5.3 osmium==4.4.0 pillow==13.0.0 \
  rasterio==1.5.2 requests==2.34.2 scipy==1.18.1 shapely==2.2.0 opencv-python-headless==5.1.0.95
(cd web && npm ci)
```

- `WORK` is a folder outside the repository with the maps in `WORK/data`. `python3 maps.py WORK/data al` and then `python3 facts.py WORK/data`, both in
  the folder above this one, make them for Alameda ([`maps.py`](../maps.py), [`facts.py`](../facts.py)). `facts.py` goes through every area it finds a place for. Use the maps
  that the tiles in the repository were built from, and the `inland.wkt` beside them: `make.py` writes it from the maps of every area, and a group test stops without it. The scans come by themselves, a square at a time.
- `QUEUE` is any folder outside the repository that the agents share.
- The tester needs [gltfpack](https://github.com/zeux/meshoptimizer) 1.3 in `GLTFPACK`, and scikit-learn 1.10.0 for the building fronts.
- Cutting footage needs ffmpeg and ffprobe (`pip install static-ffmpeg` brings both), and `BAY_YOLOX` set to
  [object_detection_yolox_2022nov.onnx](https://huggingface.co/opencv/object_detection_yolox).
- A part of a drive that nobody may look at goes into a file beside the video, as a list of `[from, to]` in seconds. For `drive.360` the file is `drive.skip.json`. Every command leaves those parts out, and stops at a file whose name is almost right. Where one drive is in several videos, `flat` takes the others as `also=VIDEO,VIDEO`, so that what one hides is hidden in all.

## The queue

The queue is a folder, and [`plan.py`](plan.py) decides what comes next:

- `plan.py drive` lists the buildings that a drive sees and nobody has drawn. It uses only the GPS and the map, and takes about 20 seconds for 12 km.
- Each job has a `priority`. It starts from [`levels.py`](levels.py): 90 on Park and Webster Streets, 85 on a historic register, 75 for public buildings, 40 for large stores and 10 for the
  rest. `plan.py rank` sets another, and 100 goes before all of them. Jobs under way aren't disturbed.
- `plan.py next` gives an agent the most important free job. A lock lets one agent at a time count and take, so only one can get a job, and a claim ends after two hours.
- `plan.py run QUEUE tokens=NUMBER` sets a limit for a run. `next` stops when the tokens reported with `submit`, with what a job usually takes for each one under way, would pass it. That is 240,000 until four jobs have a count. A drawing handed in without a count takes as much.

[`test_plan.py`](test_plan.py) checks the order, the claims and the limit, and [`test_job.py`](test_job.py) what a drawing may do. Every agent has to see the same folder, so one computer is enough until a second one should take jobs.

## A job folder

`QUEUE/NAME/` holds everything about one building:

| File | What it is |
|---|---|
| `job.json` | The place, the photos, the state and its history |
| `photos/` | The photos. They stay in the queue |
| `NAME.py` | The drawing, the only file of the job that goes into the repository |
| `check/` | The last look: `photos.jpg`, `sheet.jpg`, `score.json` |
| `review/` | Pictures from the tester, for a returned job |

Fields of `job.json`, format 1:

| Field | What it holds |
|---|---|
| `state` | `open`, `submitted`, `returned` or `accepted` |
| `history` | Each change of state: when, by whom (a model's name) and what was said |
| `photos` | For each: `file`, `what` it shows, `source`, `taken`, and the camera: `at` (longitude, latitude), `eye` (metres over the street), `look` (compass degrees), `up` (degrees over the horizon) and `fov` (degrees from the left edge to the right one) |
| `excused` | Remarks under `wrong` that aren't mistakes, each with why |
| `answer` | The maker's answer to the tester |
| `spot` | The line for [`spots.json`](../README.md#fixed-spots), written by `submit` |
| `drawing` | The SHA-256 of the drawing that was looked at and submitted |
| `priority` | How much it matters, from 0 to 100 |
| `spent` | The tokens that each drawing took, as its maker reported them, or null |
| `tall` | How high the starting block is, in metres, for aiming the cuts |
| `roads`, `neighbors` | What is around it, so that a look needs no map |

A photo's camera is as good as its GPS, a few metres. When the model beside a photo is a little off to one side or a little small while
the scan agrees with it, change the photo's `at` or `fov` and not the building.

## What is checked, and when

| Check | By | Takes |
|---|---|---|
| Size, height and outline against the scan, loose pieces, triangles, streets, layers of paint too thin for the apps, the buildings beside it, and the model beside each photo, rounded as in the apps | `job.py look`, each round | 15 seconds |
| The drawing uses only the names that drawing needs, a list in `job.py`, and is the one that was looked at | `job.py submit` | 2 seconds |
| Sites that overlap each other, a landmark or a place in `KEEP` | `group.py test` | seconds |
| The tiles built from the repository are the repository's, and nothing changed away from the sites | `group.py test` | a minute for one square |
| Pictures before and after, by day and night | `group.py test`, then someone looks | a few minutes a group |
| The web's tests, and the packed files in the apps on a simulator and an emulator | The tester, once a group | an hour or so a group |

## What a real drive showed

46 minutes around Alameda with a GoPro MAX 2 in the late afternoon of December 31, 2026:

| Checked | Found |
|---|---|
| GPS | No bad point in 16.3 km |
| The two pictures | 5888 by 1920 each, with a strip of 64 columns twice where the lenses meet. Wires and lane lines join at 64 and break at 92 and 128 |
| The way the camera stood | Its lens looked to the left, and it leaned by about 19 degrees: `mount=-84.8 lean=18.9`, from how the scene moves between frames at 12 places, which `footage.py mount` measures. By eye the mount was 90, which put buildings 2 to 7 degrees to one side. Without `lean`, it is the middle of the gravity sensor's readings in the file, which was 1 degree less. Braking moves single readings by 4 degrees |
| Sharpness | Window panes can be counted on both test buildings at 25 mph. The shutter went from 1/500 s at 4:20 PM to 1/120 s at 4:55 PM, which smears a wall by 9 cm at that speed |
| Photos cut of two buildings | 8 of 11 useful: level, and within 4 degrees of the middle. A tree hid the building in two, and one nearly repeated another |
| Time | About 7 seconds a photo on a Mac, each the sharpest of three |
| Four shops drawn from it, at the same time | 6 to 13 minutes and 236,000 tokens each, a redo of one included. Ten more took 2 to 5 minutes and 151,000 tokens each, with no redo. The measurements passed a sign that nobody could read, so a tester has to look |

The whole drive, done in one night:

| Step | Found |
|---|---|
| 650 homes cut from it, 48 of them for the first test | 455 are on the map. Of the other 602, 518 could be read, and 420 of those had a house in the row that surely fitted |
| Reading those 602 with `answer=full` | 845,060 tokens, $4.96 and 16 minutes: 1,404 tokens and under a cent a home |
| 114 shops and other buildings drawn | Claude Opus 5.6 took $1.48 and 153,000 new tokens on average, from $0.46 to $2.10. Half took 7 minutes or less |
| Sent back by the tester | 8, each once: 6 drawings without `OUTLINE`, whose margin then counted as walls, a sign that nobody could read, and a roof over an open courtyard |
| Dragging the web's map over a finished square | The same frame times as before, 18 ms in the middle, on a busy Mac. Phones weren't measured |

## Homes and corners

[`levels.py`](levels.py) sorts an area's buildings into `drawn`, `simple` and `template`. Of 46,434 in the Alameda area, which takes in part of Oakland, it finds 532, 72 and 45,830.

[`street.py`](street.py) finds photos on [KartaView](https://kartaview.org), which needs no key, and sorts them to homes and corners. Around Alameda they are from 2016 to 2021.
`street.py mapillary` does the same with [Mapillary](https://www.mapillary.com), which needs a client token in `MAPILLARY_TOKEN`. It has 12,725 photos of
Alameda and the Oakland shore from August 2026, by two cameras that looked about 49 degrees to the left and to the right of the street.
[`seen/corners.json`](../seen/corners.json) has the corners that a reader checked. The generator doesn't read that file yet. Panoramax had no photos in Alameda.

| Tried on | Found |
|---|---|
| 682 photos toward a crossing | Signals or stop signs at 86 corners by the detector. Of the 17 with a stop sign, 7 were right, 5 showed the gray back of a sign, and 5 were something else or too small to tell |
| 734 Mapillary photos toward a crossing, August 2026 | 15 crossings with signals that show clearly. OpenStreetMap has a signal at or within 15 m of 14, and the last is the next crossing over. Nearly all stop signs show only their gray backs, since the cameras looked to the sides. Nothing was added |
| 10 corners, each photo beside the map from the same spot | 9 fit the streets and buildings around them. One didn't show enough to tell |
| 24 photos of ordinary homes from one drive of 2021 | A reader described 17 homes well, but the photos' places were tens of metres off, so nobody can say which homes they are. None were used |
| The places of 12,570 Mapillary photos against the middle of their street | The camera's own GPS is within 7 m to either side for nine in ten. Mapillary's corrected places are within 11 m, so `street.py` keeps the GPS and takes only the direction and the lens from Mapillary |
| 5 Mapillary photos from three drives, each beside the map | All show the same buildings in the same order: a church, a row of Victorians, bungalows, an office and an apartment block |

## One look for six homes

[`homes.py`](homes.py) is the cheap way for ordinary homes. Nobody draws them, and no agent works on them for minutes.

1. `flat` takes the buildings of a square from the generator, finds the wall of each that the drive passed, and flattens three moments onto it: from opposite, and from about 6 m before and after.
   The side views are lined up with the one from opposite. Where both agree that it is wrong, as behind a passing car, they fill it in. A side view that doesn't fit is left out of this, and the
   front is then the view from opposite alone. Set `BAY_YOLOX` so that vehicles and people never win over a wall. Without it a video is refused, unless `blur=no` says that the pictures stay with the person who filmed them.
   Six homes go on one sheet, each with its front and a ruler in metres, and the two side views under it with the neighbors. It also reads a folder of public photos from `street.py`.
2. `read` shows each sheet to a model once, without tools, several sheets at a time. One line comes back for each home: where its walls start and stop on the ruler, its colors, and a list of
   windows, doors, garage doors, bays, porches and steps, the gables that face the street, and whether the front door was seen, guessed, hidden or at the side. `cost-MODEL.json` has what it used.
   The model can be the `claude` command's, one behind any server that speaks OpenAI's chat format, or an agent that reads the sheets itself (`ask` and `take`). `compare` puts several side by side.
3. `place`, which `read` ends with, decides which house each line belongs to. [`row.py`](row.py) matches the whole row with the map at once: widths, gaps and roofs in their order, and a shift that
   changes slowly. What could also be a neighbor's is left out, and `place` prints why. A front read narrower than its wall, as behind a tree, stays when no other wall comes close and the front beside it is sure and off by as much. A front read a story higher or lower than the wall is left out too, since it would be squeezed or stretched. Often that is the right house, with a low part before a taller one that the map has as its wall.
   `place-MODEL.json` has the numbers for every form. `test_row.py` tries it on made-up streets.
4. `draw` builds the square in a scratch folder with those parts on those walls. A gable that the map's roof lacks gets a small roof of its own, with the attic windows on it. [`openings.py`](../openings.py) first checks doors, garage doors and steps against each other: a second garage door on top of the first goes, a raised door gets steps, and a door nobody saw
   becomes a dark recess where steps or a porch lead, or nothing. [`dress.py`](../dress.py) draws the parts where they were measured. `test_fronts.py PICTURE.jpg` draws sixteen hard ones on plain houses in seconds: run it after changing either. `show` puts photo, before and after side by side.
   `only=2-4,5-2` picks homes by sheet and number: take ones that no tree on the map hides. It blurs people and vehicles only with `blur=yes`. Use that for every picture that leaves the project.

On 48 homes of a real drive, Claude Sonnet 5.6 read 41 in half a minute with 63,868 tokens, or $0.43. Checked by eye, 37 were right, and so were 25 of 27 gables and all 23 attic windows. A shorter question without gables and door rules got 42 read and 39 right with 54,602 tokens: the door rules didn't fix a single wrong door. With one view a home that shorter question got 38 read, and 34 were right. Claude Haiku 5.5 read 30 from one view, and about 6 were right. Cutting took two and a half minutes on a laptop, and building the square half a minute.

The ruler is off by as much as the camera's place is, up to 3 m. That is why a line says where the home's own ends are, and the parts are placed between them. A home that
is hidden is left out and keeps the front it has.

### Comparing two readings

[`versus.py`](versus.py) takes two folders, or two models in one, and sorts mistakes into three kinds: what the model read, which house it was put on, and how the code drew it.

- `list` names every opening that only one of them has, with its floor and place along the wall, and puts the homes that differ most first. Both forms are measured from their own left end and ground, so a shifted ruler is no difference.
- `show` makes four columns: the photo, the map today, and both sets. One camera takes all three map pictures, and what stands more than 2.7 m before the wall is cut away, which takes out most street trees. Homes that weren't read or placed say why.
- `mark` and `score` keep what somebody saw for each home, and count it.

Two models that agree can both be wrong, so the photo decides. `test_look.py` checks it on a made-up front.

### Cheaper answers and a second look

`answer=full` is the one to use on a real drive. The other two are experiments.

- `homes.py read OUT MODEL name=LABEL answer=short` asks the same question for a shorter answer: whole centimetres in a fixed order, and a letter for each kind of part. Code turns it into the usual form. `cost-LABEL.json` counts the letters of the answers and the lines that couldn't be used.
- `answer=full` asks for more: a wall that hides the roof, another color on a part of the wall, moldings, balconies, awnings, and what the wall is made of. On 48 homes it added 24 such parts, 23 of them right, and about ten windows that the usual question missed.
- [`look.py`](look.py) cuts a small picture of each opening that `openings.py` changed or couldn't explain, puts up to 40 on one sheet, and asks for one letter each. What the model can't tell stays as it was, and the first reading is kept.

### Onto the map

`homes.py add OUT [out=6-5,7-1]` puts the forms, without those after `out=`, in [`seen/homes.json`](../seen/homes.json), and every build of a tile draws the homes in it ([`homefronts.py`](../homefronts.py)). Look at each one
beside its photo first, and leave out one that came out wrong and a front that is half hidden: what nobody saw would be drawn as blank wall. A line has:

| Field | What it holds |
|---|---|
| `at`, `faces` | The middle of the wall as longitude and latitude, and the compass direction it faces. A build takes the nearest wall within 3 m and 12 degrees, and prints a line when there is none |
| `wide`, `top`, `roof` | How wide the front was read, and how high its eaves are over the ground, in metres. With `hip` the main roof of the home leans back from every side; the scan's height stays |
| `front`, `skin` | `false` where the wall goes up past the roof and hides it: it is drawn that high, without eaves. And what the wall is made of, which nothing draws yet |
| `wall`, `trim` | Colors |
| `door` | `guessed` if nobody saw the front door |
| `sure` | The numbers of parts, from 0, that a second look confirmed. `openings.py` doesn't change what they are |
| `gables`, `parts` | As in the form, measured from the wall's left end and the ground. A sixth value on `steps` gives the paint in hex. Otherwise the steps are stone |
| `porchRoof`, `porchRail` | Optional. `gable` puts the matching peak on the porch even when high above the eaves. `solid` fills the rail beside the stairs |
| `attic` | Optional. `round` draws a circular attic window where the frame fits under the gable |

It says nothing about who filmed a home, when, or from where. Then build the tile, pack it, and take the other buildings' fronts over with [`facades.py keep`](../README.md#building-fronts).
A home's other walls get their windows by rule, as before.

[`front.py`](front.py) flattens the photos of a building in the queue the same way. Read places and sizes off its ruler instead of fitting a camera by hand.

## Zoomed out

[`above.py`](above.py) takes a picture of a tile from straight above, out of the near model, and simplifies the far model it is laid over. The picture brings back the trees and
lane lines that the far model leaves out. On one tile of Alameda, packed:

| Model | Triangles | Size |
|---|---|---|
| The far tile | 20,910 | 223 KB |
| A fifth of the far tile, with a picture of 1024 pixels | 4,181 | 161 KB |
| The joined masses at 7%, with a picture of 512 pixels | 678 | 49 KB |

The last one reads as streets, but its buildings smear. Nothing on the map uses the pictures. Before it does, check the edges between tiles, the map at night, what the pictures take of a
phone's graphics memory, and Filament.

## Privacy

Raw footage stays on the machine it was copied to. `footage.py` blurs every person and vehicle it finds before a photo is
written, and writes none without the model that finds them, unless it is told `blur=no`. Use that only when the photos stay with the person who filmed them. It can miss some, so look over the photos before sharing a
job folder. The header of a `.360` file names the place where the recording began, and a cut made with ffmpeg keeps it. Neither footage nor photos go in this repository.
