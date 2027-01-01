"""Checks what job.py lets a drawing do, and that a submission is measured in place of a landmark with its name: python3 photos/test_job.py."""
import sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import job, landmarks

HEAD = "{}\nPLACE = (-122.25, 37.76)\nTURN = 0\nSITE = [(0, 0), (9, 0), (9, 9), (0, 9)]\n\n\ndef draw(m, plain):\n    {}\n"
FINE = [("import math", "m.box(0, 0, math.pi, 2, 0, 3, 'ffffff')"), ("from landmarks import kit", "kit.Wall(m, (0, 0), (9, 0)).flat(0, 1, 0, 1, 'ffffff')"),
        ("from landmarks.kit import Wall", "[m.face(p, 'ffffff') for p in zip(range(3), sorted([1, 2, 3]))]")]
BAD = [("import os", "pass"), ("from landmarks.kit import np", "pass"), ("from landmarks import kit", "kit.np.load('x')"), ("", "open('x')"), ("", "getattr(m, 'mesh')"),
       ("", "(0 for _ in [1]).gi_frame.f_builtins['open']('x')"), ("", "__builtins__"), ("", "m.face.__globals__"), ("", "'{0.mesh}'.format(m)"), ("class A: pass", "pass"),
       ("from .math import pi", "pass"), ("from . import kit", "pass"), ("from landmarks import kit", "kit.LAYER = 0"), ("from landmarks import kit", "kit.Wall.flat = None"), ("", "del m.face"), ("from ..landmarks import kit", "pass"),
       ("license._Printer__filenames = ['x']", "license()")]
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "x.py"
    for some, good in ((FINE, True), (BAD, False)):
        for top, body in some:
            path.write_text(HEAD.format(top, body))
            assert (job.lint(path) == []) == good, (top, body, job.lint(path))
    name = "alameda_theatre"
    landmarks.Landmark(name)
    (Path(tmp) / name).mkdir()
    (Path(tmp) / name / f"{name}.py").write_text(HEAD.format("", "pass"))
    assert job.load(Path(tmp) / name).code.TURN == 0 and job.load(Path(tmp) / name).site.area == 81, "the submission, not the one in the repository"
    (Path(tmp) / name / "math.py").write_text("")
    try:
        job.load(Path(tmp) / name)
    except SystemExit:
        pass
    else:
        raise AssertionError("a file beside the drawing")
print("job: ok")
