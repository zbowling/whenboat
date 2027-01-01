---
name: whenboat-bay-homes
description: Turn a 360 drive (or public street photos) into the real fronts of ordinary homes on WhenBoat's 3D Bay map, for about 1,400 tokens a home and with any vision model. Code flattens the photos, a model looks once at six homes and fills in a short form, and code draws them. Use it for residential streets, to run another stretch of a drive, or to compare models on the same homes.
---

# Real fronts for ordinary homes

`T` is `docs/design/studies/bay/tiles`. `WORK` has the maps, and `OUT` is a new scratch folder for each stretch. Both are outside the repository. Setup is in
[the pipeline's README](../../../docs/design/studies/bay/tiles/photos/README.md#set-up), and how each step works is in
[One look for six homes](../../../docs/design/studies/bay/tiles/photos/README.md#one-look-for-six-homes).

**Only code and single questions.** Don't draw a home by hand, don't start an agent for each home, and don't look at a home a second time to improve it. A home
that comes out wrong is left out, and keeps the front that the map gives it. Main streets and special buildings get drawings instead
([`whenboat-bay-building`](../whenboat-bay-building/SKILL.md)).

## Before the first run

1. **Private parts.** Ask the person who filmed the drive which parts nobody may look at, such as their home. Write them as `[[from, to], ...]` in seconds to `drive.skip.json` beside `drive.360`.
   `python3 T/photos/footage.py track VIDEO` says how much is hidden. With more than one video of a drive, give `flat` the others as `also=VIDEO,VIDEO`. Every command then leaves those parts out, and homes within 400 m of them or of the drive's ends. If the file is there already, keep it as it is.
2. **How the camera stood.** `python3 T/photos/footage.py track VIDEO` shows the GPS, and `python3 T/photos/footage.py mount VIDEO mount=ROUGH` prints the `mount` and `lean` to pass to `flat`.
3. **Where pictures may go.** A sheet shows people's homes, cars and sometimes faces. Sending it to a model on somebody's server needs a yes from the person who filmed it, for that service. A model on
   the same computer doesn't.

## The run

```bash
python3 T/photos/homes.py flat WORK AREA I,J OUT VIDEO from=S to=S mount=D lean=D most=48 keep=yes
python3 T/photos/homes.py read OUT MODEL answer=full                                 # the `claude` command; the fuller form, for a real drive
python3 T/photos/homes.py read OUT MODEL url=http://localhost:11434/v1               # a local server that speaks OpenAI's chat format
python3 T/photos/homes.py read OUT MODEL url=https://HOST/v1 key=NAME_OF_VARIABLE    # a hosted one
python3 T/photos/homes.py draw WORK AREA I,J OUT TILES
python3 T/photos/homes.py show WORK AREA I,J OUT TILES only=2-4,5-2                       # by sheet and number: homes that no tree on the map hides
```

1. **`flat`**, then open `OUT/sheet-1.jpg`. Go on only if the homes stand upright and straight on, mostly inside their cells. All of them off by the same angle means a wrong `mount`, and all leaning the same
   way a wrong `lean`.
2. **`read`** one or more models on the same `OUT`. Each keeps its own `read-MODEL.json` and `cost-MODEL.json`. An agent whose model has no such server can read the sheets itself: `homes.py ask OUT` writes the
   question to `OUT/ask.txt`. Answer it for each sheet in `OUT/answers/sheet-N.txt`, in one look and from that sheet alone, and run `homes.py take OUT MODEL`.
3. **Judge.** `homes.py compare OUT MODEL` shows what each model read, used, and how often it agrees with MODEL. That isn't proof. `python3 T/photos/versus.py list` and `show` put two readings side by side, the
   homes that differ most first, and `mark` and `score` keep what you saw: [Comparing two readings](../../../docs/design/studies/bay/tiles/photos/README.md#comparing-two-readings). Open at least two sheets beside `read-MODEL.json` and count for each home:
   the right house or a neighbor; door, garage and large window on the right side; gables and attic windows; a color you would call the same. Look at the doors first: the usual
   mistakes are a tall window read as a door, and a door that was missed. More rules about doors in the question didn't help. Leave such a home out in step 6: a form is never corrected by hand.
4. **`draw` and `show`** use `OUT/forms.json`, which is from the last model read. `homes.py place OUT MODEL` switches to another one without asking it again.
5. **Look at `OUT/show.jpg`**: photo, map before, map after. Use `blur=yes` for a picture that anyone outside the project sees.
6. **`homes.py add OUT [out=6-5,7-1]`**, when asked to put them on the map, after every home was looked at. `out=` leaves out those that stand on the wrong house or came out wrong. What comes after it is in
   [Onto the map](../../../docs/design/studies/bay/tiles/photos/README.md#onto-the-map).

## What to report

For each model: homes flattened, read, placed, right, wrong house, wrong parts; tokens, dollars and seconds from its cost file; and `show.jpg`. Say what you looked at yourself and what you didn't.

Stop and ask before a run of more than 500 homes, and after 200,000 tokens in one sitting.

## Mistakes to avoid

- **The wrong house.** A camera's place is off by up to 3 m, in public photos by half a house or more, and homes in a row look alike. `place` matches the whole row by widths, gaps and roofs, and leaves out what it isn't
  sure of. Don't put those back by hand.
- **Say whose mistake it is.** The model read it wrong, the row put it on the wrong house, or the code drew it wrong. Each has another fix: the form, `row.py`, or `openings.py` and `dress.py`. After a change to the code,
  draw again from the saved forms: that costs no tokens.
- **Fix rules, not houses.** A rule that helps one home has to hold for `photos/test_fronts.py` too. Add the form of a new hard case to `fronts.json`, without its place.
- **A form is judged beside the photo**, never by how good the drawn house looks. A tidy house with a door on the wrong side is wrong.
- **More pictures don't fix a hidden front.** Three moments of the drive are already put together. If a truck stood there all the time, the home waits for another drive.
- **Same sheets and same question for a comparison.** `question` in a cost file is a number that changes with the wording. `name=LABEL` keeps two reads by one model apart.
- **One model at a time in a folder**, since each read writes `forms.json`. Copy `OUT` to run two at once.
- **Only `homes.py add` puts homes on the map**, and only after somebody looked at each one beside its photo. Sheets, photos and forms stay out of the repository.
