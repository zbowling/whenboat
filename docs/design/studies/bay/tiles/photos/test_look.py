"""Checks look.py and versus.py on a made-up front, without a model: python3 photos/test_look.py"""
import json, sys, tempfile
from pathlib import Path
import cv2, numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import front, homes, look, versus

FORM = dict(sheet=1, n=1, seed=5, a=[0., 0.], b=[8., 0.], tall=6., ends=[0, 8], foot=0, top=6, roof="gable", door="guessed", wall="aabbcc", trim="ffffff", gables=[[0, 8, 8.5]],
            parts=[["win", 1, 2, 1, 2.5], ["garage", 5, 7.5, 0, 2.2, "ffffff"], ["door", 3, 4, 0, 2.1, "112233"]])
spots = look.doubts(FORM)
assert [n for _, n in spots] == [2], spots
steps = dict(FORM, door="hidden", parts=[["steps", 3, 4, 0, 1.5]])
assert [n for _, n in look.doubts(steps)] == [None]

with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp)
    size = int((8 + 2 * front.OVER) * front.PX)
    cv2.imwrite(str(out / "home-1-1.png"), np.full((size, size, 3), (10, 20, 200), "u1"))
    (out / "homes.json").write_text(json.dumps([dict(sheet=1, n=1, seed=5, a=[0., 0.], b=[8., 0.], tall=6.)]))
    (out / "read-m.json").write_text(json.dumps([FORM]))
    (out / "cost-m.json").write_text(json.dumps(dict(model="m", read=1)))
    _, _, asked, picture = look.sheet(str(out))
    assert cv2.imread(str(picture)).shape == (look.CELL, look.CELL, 3)
    tall = {(1, 1): 6.}
    forms, _, changed = look.told([FORM], asked, "1 d", out, tall)
    assert changed == 1 and forms[0]["door"] == "seen" and forms[0]["parts"][2][0] == "door"
    assert look.told([FORM], asked, "1: w\n", out, tall)[0][0]["parts"][2][0] == "win"
    assert look.told([FORM], asked, "1 x", out, tall)[0] == [FORM] == look.told([FORM], asked, "I can't", out, tall)[0]
    more = look.told([dict(steps)], [dict(home=[1, 1], box=look.doubts(steps)[0][0], part=None)], "1 d", out, tall)[0][0]["parts"]
    assert more[-1][0] == "door" and more[-1][5] == "c8140a", more
    print("second look: ok")

    (out / "read-k.json").write_text(json.dumps([FORM]))
    (out / "cost-k.json").write_text(json.dumps(dict(model="k", read=1)))
    one, two = (versus.load(out, m) for m in "mk")
    assert versus.differ(one["1-1"], two["1-1"]) == []
    # The same front read from another left end and ground is still the same.
    moved = dict(FORM, ends=[1, 9], foot=.5, top=6.5, gables=[[1, 9, 9]], parts=[[p[0], p[1] + 1, p[2] + 1, p[3] + .5, p[4] + .5, *p[5:]] for p in FORM["parts"]])
    two["1-1"]["form"] = moved
    assert versus.differ(one["1-1"], two["1-1"]) == []
    two["1-1"]["form"] = dict(moved, wall="ffffff", parts=moved["parts"][:1] + [["door", 1, 2, .5, 2.6]])
    assert sorted(k for k, _ in versus.differ(one["1-1"], two["1-1"])) == ["color", "door", "door", "garage"]
    two["1-1"]["form"] = None
    assert versus.reason(two["1-1"]) == "not read" and versus.differ(one["1-1"], two["1-1"])[0][0] == "read"
    versus.mark(f"{out}@m", "1-1", "read=ok", "house=ok", "drawn=wrong", "why=no steps")
    versus.score(f"{out}@m")
print("comparison: ok")
high = dict(parts=[["garage", 1, 4, 1.2, 3.4, "ffffff"]], foot=0, ends=[0, 8], top=5)
import openings
assert openings.check(high)[0][0]["kind"] == "win" and openings.check(high | dict(sure=[0]))[0][0]["kind"] == "garage"
print("a garage confirmed by a second look: ok")
