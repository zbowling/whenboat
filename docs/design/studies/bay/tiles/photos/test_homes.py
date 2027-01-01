"""Checks what homes.py makes of a model's answer (README.md), since every model wraps and bends the form in its own way. python3 test_homes.py"""
import json, tempfile
from pathlib import Path
import homes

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
print("homes: ok")
