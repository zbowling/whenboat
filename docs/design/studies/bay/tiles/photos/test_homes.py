"""Checks what homes.py makes of a model's answer (README.md), since every model wraps and bends the form in its own way. python3 test_homes.py"""
import math, json, tempfile
from pathlib import Path
import numpy as np
import footage, homes

GOOD = {"n": 1, "ends": [0, 8], "foot": 0, "top": 5, "roof": "gable", "wall": "#aabbcc", "trim": "ffffff", "parts": [["win", 1, 2, 1, 2], ["door", 3, 4, 0, 2, "112233"]]}


def check(answer, n, parts=None):
    told = [t for t in homes.lines_of(answer) if homes.usable(t)]
    assert len(told) == n, (answer, told)
    if parts is not None:
        assert len(told[0]["parts"]) == parts, told


line = json.dumps(GOOD)
check(line, 1, 2)
check(f"Here are the homes:\n```json\n[\n  {line},\n  {line}\n]\n```\nDone.", 2, 2)
check(line[:-5], 0)
check(json.dumps(GOOD | {"ends": None}), 0)
check(json.dumps(GOOD | {"ends": [3, 4]}), 0)
check(json.dumps(GOOD | {"top": "5 m"}), 0)
check(json.dumps(GOOD | {"parts": [["win", 1, 2, 1], ["win", 1, 2, 1, "x"], ["door", 1, 2, 0, 2, "red"], ["win", 1, 2, 1, 2]]}), 1, 1)
check(json.dumps(GOOD | {"parts": None, "wall": "white"}), 1, 0)
short = "3 20 790 0 620 g s d8cfc0 ffffff; ^ 20 790 890; s 90 250 0 110; d 120 215 110 330 5a2b1c; w 340 520 120 270; z 1 2 3 4; w 340 x 1 2"
told = next(homes.lines_of("Here:\n" + short))
assert homes.usable(told) and told == dict(n=3, ends=[.2, 7.9], foot=0, top=6.2, roof="gable", door="seen", wall="d8cfc0", trim="ffffff", gables=[[.2, 7.9, 8.9]],
                                           parts=[["steps", .9, 2.5, 0, 1.1], ["door", 1.2, 2.15, 1.1, 3.3, "5a2b1c"], ["win", 3.4, 5.2, 1.2, 2.7]]), told
check(short.replace(" g s ", " tall s "), 0)
assert homes.LONG not in homes.SHORT and homes.zlib.crc32(homes.ASK.encode()) % 10000 == 1374, "the question that earlier readings answered"
print("answers: ok")

with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp)
    told = [dict(seed=n, a=[n * 12., 0.], b=[n * 12. + 7 + n, 0.], tall=5., k=n, foot=0., sheet=1, n=n) for n in range(1, 6)]
    (out / "homes.json").write_text(json.dumps(told))
    homes.asked(out)
    (out / "answers/sheet-1.txt").write_text("\n".join(json.dumps(GOOD | {"n": n, "ends": [1, 8 + n]}) for n in range(1, 6)))
    homes.take(out, "some/model:7b")
    forms = json.loads((out / "forms.json").read_text())
    assert [t["seed"] for t in forms] == [1, 2, 3, 4, 5] and all(t["moved"] == 1 for t in forms), forms
    homes.compare(out, "some/model:7b")
    video, home = out / "x.360", dict(seed=1, a=[0., 0.], b=[8., 0.], k=3)
    video.write_bytes(b"video")
    drive = np.zeros((2, 2))
    home |= dict(tall=5., foot=0.)
    first = homes.sameness(video, [home], drive)
    assert homes.sameness(video, [home], drive, dict(mount=-84)) != homes.sameness(video, [home], drive, dict(mount=-85)) and first != homes.sameness(video, [home | dict(tall=6.)], drive)
    assert first == homes.sameness(video, [home], drive) != homes.sameness(video, [home], np.ones((3, 2))) and first != homes.sameness(video, [], drive)
    video.with_suffix(".skip.json").write_text("[[0, 9]]")
    assert first != homes.sameness(video, [home], drive), "views from before a part was hidden"
    (out / "x.360.skip.json").write_text("[[20, 30]]")
    assert footage.skips(video) == [[0, 9], [20, 30]], "both ways to name the file"
    (out / "x_skip.json").write_text("[]")
    try:
        footage.skips(video)
    except SystemExit:
        pass
    else:
        raise AssertionError("a name that is almost right")
print("homes: ok")

import shapely as sh
import frame as f, homefronts
foot = np.array(f.table(-122.25, 37.77))


def block(x, y, wide=8., deep=12.):
    q = sh.box(foot[0] + x, foot[1] + y, foot[0] + x + wide, foot[1] + y + deep)
    return dict(kind="flat", seed=int(x), outline=q, parts=[(q, 0., 6., "ffffff")], middle=(q.centroid.x, q.centroid.y))


row = [block(n * 9., 0.) for n in range(4)]
walls = [next((a, c) for a, c, _ in homefronts.sides(b) if a[1] == c[1] == foot[1]) for b in row]
form = dict(GOOD, a=walls[2][0].tolist(), b=walls[2][1].tolist(), ends=[-1, 7], foot=-.5, door="guessed", parts=[["win", 1, 2, 1, 2], ["door", 3, 4, 0, 2, "112233"]])
form.update(porchRoof="gable", porchRail="solid", attic="round")
told = homefronts.entry(form)
assert (told["porchRoof"], told["porchRail"], told["attic"]) == ("gable", "solid", "round")
assert told["parts"] == [["win", 2, 3, 1.5, 2.5], ["door", 4, 5, .5, 2.5, "112233"]] and told["door"] == "guessed" and told["wall"] == "aabbcc" and told["faces"] == 180, told
box = (foot[0] - 50, foot[1] - 50, foot[0] + 50, foot[1] + 50)
# A scan may lie a little beside the map, and a wall around the corner isn't the one.
moved = [dict(b, middle=(b["middle"][0] + 1, b["middle"][1]), parts=[(sh.transform(b["parts"][0][0], lambda p: p + [1, .5]), *b["parts"][0][1:])]) for b in row]
for found in (row, moved):
    assert ["seen" in b for b in homefronts.mark(found, box, [told])] == [False, False, True, False]
assert not any("seen" in b for b in homefronts.mark(row, box, [dict(told, faces=90)]))
assert homefronts.mark(row, (0, 0, 1, 1), [told]) == row
assert homefronts.mark([], box, [told]) == [], "a square without homes"
west = dict(homefronts.entry(dict(form, a=[walls[2][0][0], foot[1] + 12], b=walls[2][0].tolist())), wall="010203")
two = homefronts.mark(row, box, [told, west])[2]
assert len(two["seen"]) == 2 and two["side"] == "aabbcc", "a corner house has two fronts"
# A hipped roof leans back from every side, on the main part of a home only.
home = dict(row[2], kind="home", turn=0., roof="b9ada0", parts=[dict(box=row[2]["outline"].bounds, eaves=5., rise=2., kind="x")])
roofs = lambda b, **more: [p["kind"] for p in homefronts.mark([b], box, [dict(told, **more)])[0]["parts"]]
wing = dict(home, parts=[dict(home["parts"][0], box=(0, 0, 9, 9)), *home["parts"]])
assert roofs(home, roof="hip", gables=[]) == ["hip"] and roofs(home, roof="gable") == ["x"] and roofs(wing, roof="hip", gables=[]) == ["x", "x"]
assert roofs(home, roof="hip", gables=[[0, 8, 7]]) == ["x"], "a wide gable is no hip"
stairs = ["steps", 2, 4, 0, 1]
painted = dict(told, parts=[stairs + ["64676b"]])
short = {k: v for k, v in told.items() if k not in ("attic", "porchRail", "porchRoof")}
assert homefronts.merged([painted], [dict(short, parts=[stairs])]) == [painted]
changed = dict(painted, porchRail="open", parts=[stairs + ["bbbbbb"]])
assert homefronts.merged([painted], [changed]) == [changed]
aside = dict(told, parts=[["steps", 5, 7, 0, 1]])
assert homefronts.merged([painted], [aside]) == [aside]
again = dict(told, wall="000000")
assert homefronts.merged([told], [again]) == [again] and len(homefronts.merged([told], [dict(again, faces=0)])) == 2
with tempfile.TemporaryDirectory() as tmp:
    homefronts.save([told], Path(tmp) / "homes.json")
    assert homefronts.load(Path(tmp) / "homes.json") == [{k: told[k] for k in homefronts.LINE if k in told}]
ground = homefronts.shown([told])
mid = (walls[2][0] + walls[2][1]) / 2
assert sh.contains_xy(ground, *mid) and sh.contains_xy(ground, *(walls[2][0] * .9 + walls[2][1] * .1)) and not sh.contains_xy(ground, *(mid + [0, 3]))
import facades
at, out = np.array([float(v) for v in homefronts.f.table(*told["at"])]), np.array([math.sin(math.radians(told["faces"])), math.cos(math.radians(told["faces"]))])
spots = np.array([[[x, 0, -y]] * 3 for x, y in (at, at - 6 * out, at - 60 * out)])
look = lambda color: facades.walls(np.array([color] * 3), np.array([[1, 0, 0]] * 3), spots, [told]).tolist()
assert look(facades.linear("123456")) == [False] * 3 and look(facades.WALLS[0]) == [False, True, True], "no second set of windows on a home that was seen"
print("the generator's file: ok")
