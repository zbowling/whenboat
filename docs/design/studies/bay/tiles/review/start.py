"""Starts a landmark from its mapped outline: PLACE, TURN and SITE, and a plain block of the scan's height to replace.
Usage: start.py WORK NAME LONGITUDE LATITUDE"""
import math, sys
from pathlib import Path
import numpy as np, shapely as sh
from shapely import affinity

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build, frame as f, landmarks


def main(work, name, lon, lat, folder=HERE.parent / "landmarks"):
    path = folder / f"{name}.py"
    if path.exists():
        sys.exit(f"{path.name} exists")
    landmarks.only = []
    x, y = (float(v) for v in f.table(lon, lat))
    s = f.SIDE * f.SCALE
    i, j = int(x // s), int(y // s)
    area = next(a for a, spec in f.AREAS.items() if spec["box"][0] <= i < spec["box"][2] and spec["box"][1] <= j < spec["box"][3])
    region = build.Region(work / "scans", area, ("ground", "deck", "solid", "photo"))
    world = build.Area(work / "data", area, build.Survey(work / "scans", area))
    here = sh.Point(x, y)
    q = min((q for q, _ in world.homes), key=here.distance)
    if q.distance(here) > 30:
        sys.exit("no mapped building within 30 m")
    r = np.asarray(q.minimum_rotated_rectangle.exterior.coords)
    d = r[1:3] - r[:2]
    d = d[np.argmax(np.hypot(*d.T))]
    turn = math.degrees(math.atan2(d[1], d[0])) % 180
    street = world.street(q)
    if street is not None:
        # The front is the side toward the nearest street: x runs along it, and y away from it.
        line = min((r[0] for r in world.roads if r[2] != "service"), key=here.distance)
        p = line.interpolate(line.project(q.centroid))
        away = math.degrees(math.atan2(q.centroid.y - p.y, q.centroid.x - p.x)) - 90
        turn = min((turn + k for k in (0, 90, 180, 270)), key=lambda t: abs((t - away + 180) % 360 - 180)) % 360
    c = q.minimum_rotated_rectangle.centroid
    own = affinity.rotate(affinity.translate(q, -c.x, -c.y), -turn, origin=(0, 0)).simplify(.4)
    a, b, _, _ = q.bounds
    gx, gy = np.meshgrid(np.arange(a, q.bounds[2], 1), np.arange(b, q.bounds[3], 1))
    on = sh.contains_xy(q, gx, gy)
    top = region.pick(gx[on], gy[on], lambda g, a, b: g.sample("solid", a, b, 0) - g.ground(a, b))
    place = f.degrees(c.x + f.SCAN[0], c.y + f.SCAN[1])
    site = own.buffer(1.5, join_style="mitre").simplify(.8)
    say = lambda ring: ", ".join(f"({u:.1f}, {v:.1f})" for u, v in list(ring.coords)[:-1])
    path.write_text(f'''"""{name.replace("_", " ").capitalize()}."""
PLACE = ({place[0]:.6f}, {place[1]:.6f})
TURN = {turn:.1f}
SITE = [{say(site.exterior)}]
OUTLINE = [{say(own.exterior)}]


def draw(m, plain):
    m.prism(OUTLINE, -1, {float(np.nanpercentile(top, 90)):.1f}, "d8cfc0", "b8b0a4")
''')
    print(path.read_text())
    print("nearest street runs at", None if street is None else round(math.degrees(street) % 180, 1))
    return world


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(), sys.argv[2], float(sys.argv[3]), float(sys.argv[4]))
