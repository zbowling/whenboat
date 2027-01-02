"""Checks openings.py and dress.py on eight fronts that are hard to read, each as two models read it (fronts.json): python3 photos/test_fronts.py [PICTURE.jpg]

With a picture's name it also draws them side by side on plain houses, in a few seconds and without the map's data. `over` is the height of the map's gable on that wall and the slope of a roof that leans back."""
import json, sys
from pathlib import Path
from types import SimpleNamespace
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "review"), str(HERE)]
import daylight, dress, frame as f, openings
from landmarks import kit
from shapes import Mesh

CASES = {(c["home"], c["by"]): c for c in json.loads((HERE / "fronts.json").read_text())}
MOST = 260  # triangles that one front may take


def kinds(parts):
    return {k: sum(p["kind"] == k for p in parts) for k in openings.KINDS | {"entry"}}


def front(c, m):
    """The parts of a front on a house of its size. Returns how many triangles they are."""
    f.stand, dress.over = lambda *a: 0., lambda *a: tuple(c["over"])
    before = sum(map(len, m.p))
    dress.dress(m, dict(kind="home", middle=[0, 0], base=0, roof="b9ada0", parts=[]), dict(c, a=[-c["wide"] / 2, 0], b=[c["wide"] / 2, 0]))
    return (sum(map(len, m.p)) - before) // 3


def one(**told):
    """A plain front with the parts to try."""
    return openings.check(dict(ends=[0, 10], foot=0, top=6, door="seen") | told)


def drawn(**told):
    """A front on a plain house 10 m wide: its remarks, and how far out and how high its corners are."""
    f.stand, dress.over = lambda *a: 0., lambda *a: (0., 0.)
    m = Mesh()
    said = dress.dress(m, dict(kind="home", middle=[0, 0], base=0, roof="b9ada0", parts=[]), dict(dict(a=[-5, 0], b=[5, 0], ends=[0, 10], foot=0, top=6, tall=6, door="seen", wall="ffffff", trim="eeeeee", gables=[]), **told))
    return [s[0] for s in said], np.concatenate(m.p).reshape(-1, 3)


def check_daylight():
    mesh = Mesh()
    model = kit.Model(mesh, 0, 0, 0, 0)
    model.panel((0, 0), (2, 0), 0, 2, "ffffff")
    model.panel((0, 0), (2, 0), 0, 2, kit.GLASS)
    model.panel((0, 0), (2, 0), 0, 2, "fffcf0")
    # A ledge over a smaller square cuts off part of the sky.
    model.face([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], "ffffff")
    model.face([(-4, -4, 1), (4, -4, 1), (4, 4, 1), (-4, 4, 1)], "ffffff")
    before = np.concatenate(mesh.p)
    daylight.shade(mesh, 1)
    assert np.array_equal(before, np.concatenate(mesh.p))
    assert (mesh.c[0] == 1).all()
    assert set(map(tuple, mesh.c[1])) == {daylight.GLASS, daylight.SKY} <= daylight.LIT
    assert (mesh.c[2] == paint("fffcf0")).all()
    assert mesh.c[3].mean() < mesh.c[4].mean()
    assert np.isfinite(np.concatenate(mesh.c)).all()

    # The parapet along one edge must not leave a diagonal across the flat roof.
    roof = Mesh()
    model = kit.Model(roof, 0, 0, 0, 0)
    model.face([(0, 0, 4), (9, 0, 4), (9, 6, 4)], "dddddd")
    model.face([(0, 0, 4), (9, 6, 4), (0, 6, 4)], "dddddd")
    model.panel((0, 0), (9, 0), 4, 5, "eeeeee")
    daylight.shade(roof, 0)
    assert np.ptp(np.concatenate(roof.c[:2]), axis=0).max() < 1e-8


def check():
    check_daylight()
    got = {k: kinds(openings.check(c)[0]) for k, c in CASES.items()}
    for (home, by), n in got.items():
        entrances = n["door"] + n["entry"]
        assert 1 <= entrances <= 2, (home, by, n)
        assert n["door"] + n["entry"] > 0 or not n["steps"], (home, by)
    assert got["2-4", "G"]["door"] == 1, "shade beside a door is no second door"
    assert got["4-6", "S"] | {"door": 1, "entry": 1} == got["4-6", "S"], "the long steps lead to an entrance over the lower door"
    assert got["6-5", "S"]["door"] == 2, "two doors of one color stay"
    assert got["7-6", "S"]["entry"] == got["7-6", "G"]["entry"] == 1, "steps don't end at a blank wall"
    assert got["1-6", "S"]["entry"] == 1 and got["1-6", "S"]["door"] == 0, "a guessed door under an arch is a recess"
    assert got["3-6", "S"]["garage"] == 3 and got["3-6", "S"]["entry"] == 0, "steps to a porch's floor need no door of their own"
    assert kinds(one(parts=[["garage", 1, 4, 2.5, 4.5]])[0])["win"] == 1, "no garage upstairs"
    assert kinds(one(parts=[["door", 1, 2, 0, 2.2], ["door", 5, 6, 1.1, 3.2]])[0])["door"] == 1, "a raised door without a way to it, where another has one"
    assert kinds(one(parts=[["door", 1, 2, 1.1, 3.2]])[0])["steps"] == 1, "the only door gets steps"
    assert not kinds(one(door="guessed", parts=[["door", 1, 2, 0, 2.2]])[0])["door"], "a guess that nothing leads to"
    both = kinds(one(door="guessed", parts=[["win", 1, 2, 0, 2.2], ["door", 1, 2, 0, 2.2]])[0])
    assert both["win"] == 1 and not both["door"], "the window read at the same place stays when the guess goes"
    assert not any(kinds(one(door="guessed", parts=[["door", 1, 2, 1.1, 3.2]])[0]).values()), "nor does it get steps of its own"
    assert kinds(one(parts=[["win", 1, 2, 1, 2.5], ["win", 3, 9, 1, 2.5]])[0])["win"] == 2
    assert kinds(one(parts=[["garage", 1, 4, 0, 2.2, "aaaaaa"], ["garage", 1, 4, .5, 2.2, "bbbbbb"]])[0])["garage"] == 1, "one garage read twice"
    assert kinds(one(sure=[0], parts=[["door", 1, 2, 0, 2.2, "101010"], ["door", 2.2, 3.2, 0, 2.2, "dddddd"]])[0])["door"] == 2, "a dark door that a second look confirmed"
    assert kinds(one(door="guessed", sure=[0], parts=[["door", 1, 2, 0, 2.2]])[0])["door"] == 1
    many = {k: front(c, Mesh()) for k, c in CASES.items()}
    assert max(many.values()) < MOST, many
    # Each window that was read on a bay is drawn once, and none by rule.
    bay = dict(CASES["6-5", "G"], parts=[p for p in CASES["6-5", "G"]["parts"] if p[0] == "bay" or p[0] == "win" and p[3] == 4.8])
    m = Mesh()
    front(bay, m)
    panes = {tuple(np.round(t.mean(0), 6)) for t, c in zip(np.concatenate(m.p).reshape(-1, 3, 3), np.concatenate(m.c).reshape(-1, 3, 3)) if np.allclose(c, paint(kit.GLASS))}
    assert len(panes) == 2 * 4, len(panes)
    # Three windows read across a bay are one on each face, also where the outer ones start before its slanted ends.
    three = dict(CASES["6-5", "G"], ends=[0, 8], foot=0, top=6, gables=[], parts=[["bay", 1, 4, .5, 3], ["win", 1.5, 2.2, 1, 2.5], ["win", 2.3, 2.9, 1, 2.5], ["win", 3, 3.5, 1, 2.5]])
    m = Mesh()
    front(three, m)
    panes = [t for t, c in zip(np.concatenate(m.p).reshape(-1, 3, 3), np.concatenate(m.c).reshape(-1, 3, 3)) if np.allclose(c, paint(kit.GLASS))]
    assert len(panes) == 2 * 3, len(panes)
    # A shop's awning hangs on the wall, without posts in the sidewalk.
    shop = dict(CASES["6-5", "G"], ends=[0, 8], foot=0, top=5, roof="flat", gables=[], parts=[["porch", 1, 7, 2.6, 3.2], ["door", 3, 4, 0, 2.2, "112233"], ["win", 4.3, 6.8, .5, 2.4]])
    shops = [Mesh(), Mesh()]
    front(shop, shops[0]), front(dict(shop, roof="hip"), shops[1])
    assert sum(map(len, shops[0].p)) < sum(map(len, shops[1].p)), "posts under an awning"
    # A home with a flat roof has a porch on posts, out to where it ends.
    _, home = drawn(roof="flat", parts=[["porch", 0, 6, 3, 3.4], ["door", 4, 5, .1, 2.5, "112233"], ["win", 1, 3, 1, 2.6]])
    assert ((home[:, 2] < .1 * f.TALL / f.SCALE + 1e-9) & (abs(home[:, 1] * 1) > 1.2)).any(), "no posts under a home's porch"
    assert drawn(parts=[["porch", 2, 7, 3.3, 4.4], ["win", 2.5, 4, 4.6, 5.6]])[0] == ["porch-blind"], "a porch whose door is hidden"
    low, high = (drawn(parts=[["win", 1, 2, 1, 2.5], ["win", 4, 5, z, z + 1.1]]) for z in (5.4, 6.2))
    assert low[0] == [] and len(low[1]) > len(high[1]) and high[0] == ["win-high"], "a window across the eaves"
    high = drawn(top=4, tall=4, parts=[["bay", 2, 5, 3.2, 5.2], ["win", 2.2, 4.8, 3.4, 5]])
    assert high[0] == [] and high[1][:, 2].max() * f.SCALE / f.TALL < 4.2, "a bay across the eaves goes down with its window"
    assert kinds(one(parts=[["win", 5.5, 6.2, 0, 1.5], ["door", 1, 2, 0, 2.2]])[0])["entry"] == 1, "a window down to the ground"
    assert kinds(one(parts=[["win", 2.1, 2.8, 0, 2.2], ["door", 1, 2, 0, 2.2]])[0])["win"] == 1, "glass beside a door"
    arched = dict(door="guessed", parts=[["steps", 1, 3, 0, 1.5], ["door", 4.9, 5.9, 2.5, 4.6], ["arch", 4.7, 6.8, 4.5, 5.7]])
    where = lambda c: [p["x0"] > 4 for p in one(**c)[0] if p["kind"] == "entry"]
    assert where(arched) == [True] and where(dict(arched, parts=arched["parts"][:2])) == [False], "steps that turn toward an arch"
    # A gable over a porch of two floors is at the eaves, not on the roof between them.
    floors = [["porch", 4, 8, 2.9, 3.4], ["balcony", 4, 8, 3.4, 4.35], ["door", 5, 6, 0, 2.3, "553322"]]
    peaks = [drawn(top=6.5, tall=6.5, gables=[[4, 8, z]], parts=floors)[1][:, 2].max() * f.SCALE / f.TALL for z in (7.6, 6.6)]
    assert peaks[0] > 7.3 and peaks[1] < 5, peaks
    # The fuller answer: an upper floor of a porch has a way to its door, a roof on posts and a rail, and a wall that hides the roof goes up past it.
    two = [["porch", 0, 6, 2.9, 3.2], ["door", 4, 5, 0, 2.4, "112233"], ["door", 4, 5, 3.3, 5.3, "112233"]]
    assert kinds(one(parts=two)[0])["door"] == 1 and kinds(one(parts=[*two, ["balcony", 0, 6, 3.3, 4.3]])[0])["door"] == 2, "a door to a balcony"
    assert drawn(parts=[["band", 0, 10, 0, 2, "884433"], ["awning", 1, 4, 2.2, 2.8, "226644"], ["cornice", 0, 10, 5.4, 5.9]])[0] == []
    highs = []
    for front_ in ("plain", "false"):
        m = Mesh()
        front(dict(CASES["6-5", "G"], ends=[0, 8], foot=0, top=8, tall=6, over=[1.5, 0], front=front_, gables=[], parts=[]), m)
        highs.append(np.concatenate(m.p).reshape(-1, 3)[:, 2].max() * f.SCALE / f.TALL if m.p else 0)
    assert highs[0] == 0 and abs(highs[1] - 8) < .01, highs
    # A high porch peak sits forward of the main roof. The solid rail stops at the steps.
    porch = [["porch", 4, 8, 5.2, 5.5], ["door", 5, 6, 3, 5], ["steps", 4.7, 6.4, 0, 3, "a54840"]]
    _, v = drawn(parts=porch, gables=[[4, 8, 7.9]], porchRoof="gable", porchRail="solid")
    level = v[:, 2] * f.SCALE / f.TALL
    assert np.any((level > 7) & (v[:, 1] < -1.3))
    panel = v[np.isclose(level, 3 + dress.RAIL - .1)]
    assert len(panel) and not np.any((panel[:, 0] > -.29) & (panel[:, 0] < 1.39))
    m = Mesh()
    front(dict(CASES["6-5", "G"], ends=[0, 10], wide=10, foot=0, top=6, tall=6, over=[0, 0],
               gables=[], parts=porch), m)
    assert np.all(np.isclose(np.concatenate(m.c), paint("a54840")), axis=1).any()
    _, v = drawn(parts=[["win", 4.5, 5.5, 6.4, 7.4]], gables=[[2, 8, 8]], attic="round")
    glass = v[np.isclose(v[:, 1], -.4 - 2 * kit.LAYER)]
    assert len(glass) and np.allclose(np.hypot(glass[:, 0], glass[:, 2] * f.SCALE / f.TALL - 6.9), .35)
    print("fronts: ok,", sum(many.values()) // len(many), "triangles each,", max(many.values()), "at most")


def paint(color):
    m = Mesh()
    kit.Model(m, 0, 0, 0, 0).face([(0, 0, 0), (1, 0, 0), (1, 0, 1)], color)
    return np.concatenate(m.c)[0]


def picture(path):
    import job, serve, tempfile
    from PIL import Image, ImageDraw
    with tempfile.TemporaryDirectory() as tmp:
        jobs = []
        for (home, by), c in CASES.items():
            wide, tall, (rise, slope) = c["wide"], c["tall"], c["over"]

            def draw(mesh, height, plain):
                house = kit.Model(mesh, 0, 0, 0, 0)
                if rise:
                    house.gable(0, 6, wide, 12, -1, tall, tall + rise, c["wall"], "b9ada0")
                else:
                    house.box(0, 6, wide, 12, -1, tall, c["wall"])
                    house.hip(0, 6, wide, 12, tall, tall + 5 * slope, "b9ada0")
                front(c, mesh)
            import shapely as sh
            glb = Path(tmp) / f"{home}-{by}.glb"
            job.model(SimpleNamespace(draw=draw, x=0, y=0, site=sh.box(0, 0, 1, 1)), lambda x, y: np.zeros(np.shape(x)), glb)
            jobs.append(dict(query=f"x=0&z=0&y={tall * .5 * f.TALL / f.SCALE:.6f}&w=1400&h=1050&zoom={f.SCALE / .62 / wide:.1f}&look=345&tilt=12&glb=/@fs{glb}", out=str(glb.with_suffix(".png"))))
        serve.shoot(jobs, Path(tmp))
        sheet = Image.new("RGB", (4 * 640, -(-len(jobs) // 4) * 620), "white")
        for n, (j, (home, by)) in enumerate(zip(jobs, CASES)):
            im = Image.open(j["out"]).convert("RGB").crop((380, 200, 1020, 820))
            ImageDraw.Draw(im).text((10, 8), f"{home} {by}", fill="black", font_size=26)
            sheet.paste(im, (n % 4 * 640, n // 4 * 620))
        sheet.save(path, quality=88)


if __name__ == "__main__":
    check()
    if len(sys.argv) > 1:
        picture(Path(sys.argv[1]).resolve())
