"""Things that maps list as buildings and that have no floors or windows: round tanks, domes, and roofs on posts."""
import math
import numpy as np, shapely as sh

ROUND = "storage_tank", "silo", "gasometer", "water_tower", "reservoir_covered"
SHELL, LID, POST, COVER, PANEL = "dfe5e6", "f1f4f3", "a9b3b8", "e4e6e2", "3c4a60"


def middle(b):
    """The height of most of a building's roof."""
    if b["kind"] == "flat":
        return max(b["parts"], key=lambda p: p[0].area * p[2])[2]
    return b["top"] - b.get("rise", 0) / 2


def of(b, tags):
    """The building as a tank or a roof on posts, or as it is."""
    q = b["outline"]
    if tags.get("man_made") in ROUND or tags.get("building") in ROUND:
        ring = sh.minimum_bounding_circle(q)
        if q.area > .86 * ring.area and len(q.exterior.coords) > 6:
            r, top = math.sqrt(q.area / math.pi), middle(b)
            # Something wide and low that holds loose goods is a dome.
            low = .35 * top if tags["man_made"] == "silo" and top < r else top - min(.1 * r, .15 * top)
            return dict(b, kind="tank", at=(ring.centroid.x, ring.centroid.y), r=r, low=low, top=top, roof=LID, side=SHELL)
    if tags.get("building") in ("roof", "carport") and q.area < 2500 and middle(b) < 12:
        cover = PANEL if tags.get("generator:source") == "solar" else COVER
        return dict(b, kind="canopy", top=middle(b), roof=cover, side=POST)
    return b


def draw(m, b, z, plain):
    if b["kind"] == "tank":
        n = 10 if plain else 24
        t = np.linspace(0, 2 * math.pi, n + 1)
        dome = b["low"] < .5 * b["top"]

        def ring(r, h):
            return np.column_stack([b["at"][0] + r * np.cos(t), b["at"][1] + r * np.sin(t), np.full(n + 1, z(h))])
        rise = b["top"] - b["low"]
        rows = [ring(b["r"], -1.5), ring(b["r"], b["low"])]
        rows += [ring(b["r"] * math.cos(a), b["low"] + rise * math.sin(a)) for a in ((.5, 1., 1.35, 1.57) if dome else ())]
        rows += [] if dome else [ring(.02, b["top"])]
        for k, (a, c) in enumerate(zip(rows, rows[1:])):
            m.tri(np.stack([a[:-1], a[1:], c[1:], a[:-1], c[1:], c[:-1]], 1), b["roof"] if k else b["side"])
        return
    q, top = b["outline"], b["top"]
    m.walls(q, z(top - .35), z(top), b["side"])
    m.flat(q, z(top), b["roof"])
    if plain:
        return
    p = np.asarray(q.minimum_rotated_rectangle.exterior.coords)[:-1]
    d = np.hypot(*(np.roll(p, -1, 0) - p).T)
    k = int(d[1] > d[0])
    along, across = (p[(k + 1) % 4] - p[k]) / 2, (p[(k + 2) % 4] - p[(k + 1) % 4]) / 2
    n = max(2, round(d[k] / 8) + 1)
    for u in np.linspace(-.9, .9, n):
        for v in ((0,) if d[1 - k] < 7 else (-.6, .6)):
            spot = sh.Point(p.mean(0) + along * u + across * v)
            if q.contains(spot):
                m.walls(spot.buffer(.22, quad_segs=1), z(-1), z(top - .3), b["side"])
