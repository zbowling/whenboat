"""What a tile adds from close by, over its near model: the fronts of its buildings, lamps, parking and trees."""
import json, math
from pathlib import Path
import numpy as np, shapely as sh
from shapely import affinity
import fronts, frame as f, homefronts
from shapes import CROWN, Mesh, glb, paint

K = f.TALL / f.SCALE
SIDES = 2  # each tile is this many cells wide
LINE, CURB, YELLOW, BIKE = "f5f1da", "e6d9bb", "efbd56", "688975"
CROWNS = [("7db06b", "659b57"), ("6b9f5d", "568a4a"), ("90bb73", "769f59"), ("5c9160", "487a4d")]
PARKED = {"primary", "secondary", "tertiary", "residential", "unclassified"}  # streets with a parking lane
LAMPS = dict(primary=30, secondary=30, tertiary=36, residential=48)


class Facts:
    """An area's mapped buildings with their tags, and what stands in its streets, in real metres."""

    def __init__(self, data, area):
        found = json.loads((Path(data) / f"facts-{area}.json").read_text())

        def ring(r):
            return np.stack(f.table(*np.array(r).T), 1)
        self.buildings = [(sh.make_valid(sh.Polygon(ring(b["rings"][0]))), b["tags"]) for b in found["buildings"] if len(b["rings"][0]) > 3]
        self.ways = [b.get("way", 0) for b in found["buildings"] if len(b["rings"][0]) > 3]
        self.tree = sh.STRtree([q for q, _ in self.buildings])
        self.points = [(p, sh.Point(*f.table(x, y))) for p, x, y in found["points"]]
        self.spots = sh.STRtree([q for _, q in self.points])
        self.signals = np.array([f.table(x, y) for x, y in found["signals"]]).reshape(-1, 2)
        self.lots = [sh.Polygon(ring(p["rings"][0]), [ring(r) for r in p["rings"][1:]]).buffer(0) for p in found["parking"]]
        self.lot_tree = sh.STRtree(self.lots)

    def of(self, b):
        """The tags of the mapped building an outline came from, and of the places in it."""
        q = b["outline"].buffer(0)
        best = max((k for k in self.tree.query(q, "intersects")), key=lambda k: self.buildings[k][0].intersection(q).area, default=None)
        tags = {} if best is None or self.buildings[best][0].intersection(q).area < .3 * q.area else self.buildings[best][1]
        return tags, [self.points[k][0] for k in self.spots.query(q.buffer(2.5), "contains")]

    def shops(self, b):
        """Where a building's shops and restaurants are."""
        return [p.coords[0] for t, p in (self.points[k] for k in self.spots.query(b["outline"].buffer(0).buffer(2.5), "contains"))
                if "shop" in t or t.get("amenity") in fronts.SHOPS]


def blocks(*parts):
    """A small model of boxes: middle x and y, width, depth, foot and top, in metres, and color."""
    p, n, c, index = [], [], [], []
    for x, y, w, d, low, high, color in parts:
        for axis, sign in ((0, 1), (0, -1), (1, 1), (1, -1), (2, 1)):
            u, v = [k for k in range(3) if k != axis]
            corner = np.zeros((4, 3))
            corner[:, axis] = sign
            corner[:, u], corner[:, v] = (-1, 1, 1, -1), (-1, -1, 1, 1)
            normal = np.eye(3)[axis] * sign
            if np.dot(np.cross(corner[1] - corner[0], corner[2] - corner[0]), normal) < 0:
                corner = corner[::-1]
            q = corner * (w / 2, d / 2, (high - low) / 2) + (x, y, (low + high) / 2)
            index += [len(p) + k for k in (0, 1, 2, 0, 2, 3)]
            p += [(a, h, -b) for a, b, h in q]
            n += [(normal[0], normal[2], -normal[1])] * 4
            c += [paint(color)] * 4
    return (np.array(p, "f4") * CROWN / 10, np.array(n, "f4"), np.array(c, "f4"), np.array(index, "u4"))


def pane(glass, trim, arch=False, sill=False):
    """A window 10 m wide and high, facing -y, with its trim. It is made to size where it is placed."""
    p, c, index = [], [], []

    def shape(points, out, color):
        index.extend(len(p) + k for i in range(1, len(points) - 1) for k in (0, i, i + 1))
        p.extend((u, h, out) for u, h in points)
        c.extend([paint(color)] * len(points))

    def opening(more, low, high, out, color):
        w = .5 + more
        top = [(w, high), (-w, high)]
        if arch:
            top = [(w * math.cos(t), high - .4 + .4 * math.sin(t)) for t in np.linspace(0, math.pi, 7)]
        shape([(-w, low), (w, low)] + top, out, color)
    if trim:
        opening(.12, -.07, 1.08, .09, trim)
    opening(0, 0, 1, .14, glass)
    if trim:
        shape([(-.5, .53), (.5, .53), (.5, .58), (-.5, .58)], .18, fronts.INK if arch or sill else trim)
    if sill:
        shape([(-.62, -.12), (.62, -.12), (.62, 0), (-.62, 0)], .24, trim)
    n = np.tile(np.array([0, 0, 1], "f4"), (len(p), 1))
    return np.array(p, "f4") * CROWN / 10, n, np.array(c, "f4"), np.array(index, "u4")


def ball(top, under, seed):
    """A lump of leaves, CROWN / 10 in radius."""
    from scipy.spatial import ConvexHull
    rng = np.random.default_rng(seed)
    t = np.arange(14) + .5
    p = np.column_stack([np.cos(t * 2.39996) * np.sin(np.arccos(1 - t / 7)), 1 - t / 7, np.sin(t * 2.39996) * np.sin(np.arccos(1 - t / 7))])
    p *= rng.uniform(.86, 1.1, (14, 1))
    index = ConvexHull(p).simplices.copy()
    a, b, c = p[index].transpose(1, 0, 2)
    index[(np.cross(b - a, c - a) * a).sum(1) < 0] = index[(np.cross(b - a, c - a) * a).sum(1) < 0][:, ::-1]
    mix = np.clip(p[:, 1:2] * .6 + .5, 0, 1)
    return ((p * CROWN / 10).astype("f4"), (p / np.linalg.norm(p, axis=1)[:, None]).astype("f4"),
            (np.array(paint(top)) * mix + np.array(paint(under)) * (1 - mix)).astype("f4"), index.ravel().astype("u4"))


def parts():
    """The things a cell places many times, by name."""
    out = {}
    out["unit"] = blocks((0, 0, 1, 1, 0, .9, fronts.UNIT), (0, 0, 1.08, 1.08, .9, 1, fronts.CAP), (0, 0, .5, .5, 1, 1.05, fronts.FAN))
    out["lamp"] = blocks((0, 0, .36, .36, 0, .7, "294b41"), (0, 0, .15, .15, .7, 4.9, "28483e"), (0, .5, .34, .34, 4.7, 5.25, "fffcf0"),
                         (0, -.5, .34, .34, 4.7, 5.25, "fffcf0"), (0, 0, .1, 1.1, 4.6, 4.7, "28483e"))
    out["signal"] = blocks((0, 0, .24, .24, 0, 5.4, "253539"), (2.6, 0, 5.2, .14, 5.2, 5.36, "253539"), (5., 0, .42, .42, 4.3, 5.5, "253539"),
                           (5., -.24, .22, .06, 5.1, 5.32, "d64533"), (5., -.24, .22, .06, 4.44, 4.66, "62bb80"), (0, 0, .4, .4, 2.6, 3.3, "253539"))
    for k, colors in enumerate(CROWNS):
        out[f"leaf{k}"] = ball(*colors, k)
    for k, glass in enumerate((*fronts.GLASS, fronts.LIT)):
        out[f"plain{k}"] = pane(glass, None)
        out[f"sash{k}"] = pane(glass, fronts.TRIM)
        out[f"tall{k}"] = pane(glass, fronts.TRIM, sill=True)
        out[f"arch{k}"] = pane(glass, fronts.TRIM, True, True)
    return out


PARTS = parts()


class Cell:
    def __init__(self, box):
        self.box, self.mesh, self.placed = box, Mesh(), []
        self.origin = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2

    def put(self, name, x, y, foot, turn=0., size=(1, 1, 1)):
        """`size` is along the part's x, up, and along its y."""
        by = 10 / CROWN / f.SCALE
        self.placed.append((name, {"rotation": [0, math.sin(turn / 2), 0, math.cos(turn / 2)],
                                   "translation": [(x - self.origin[0]) / f.SCALE, float(foot), -(y - self.origin[1]) / f.SCALE],
                                   "scale": [size[0] * by, size[1] * by * f.TALL, size[2] * by]}))

    def save(self, path):
        used = sorted({n for n, _ in self.placed})
        first = [self.mesh.arrays(self.origin)] if self.mesh.p else []
        if not first and not used:
            return 0
        nodes = [{"mesh": 0, "name": "cell"}] if first else []
        nodes += [dict(place, mesh=len(first) + used.index(n)) for n, place in self.placed]
        glb(path, first + [PARTS[n] for n in used], nodes)
        return sum(map(len, self.mesh.p)) // 3 + sum(len(PARTS[n][3]) // 3 for n, _ in self.placed)


def stalls(cell_of, lot, clear, height):
    """The lines of rows of parking along a lot's longest side. Gives the middle of each space, and which way it runs."""
    inner = lot.buffer(-.8)
    if inner.is_empty or lot.area < 250:
        return []
    ring = np.asarray(lot.minimum_rotated_rectangle.exterior.coords)
    d = np.diff(ring, axis=0)[:2]
    e = d[np.argmax(np.hypot(*d.T))]
    turn = math.atan2(e[1], e[0])
    flat = affinity.rotate(inner, -turn, origin=(0, 0), use_radians=True)
    c, s = math.cos(turn), math.sin(turn)
    x0, y0, x1, y1 = flat.bounds
    sh.prepare(flat)

    def back(x, y):
        return x * c - y * s, x * s + y * c
    deep, aisle = 5.2, 7.
    rows, y, spaces = [], y0, []
    while y + deep <= y1 + .5:
        rows.append(y)
        # Two rows back to back, then an aisle.
        y += deep if len(rows) % 2 == 0 else deep + aisle
    for low in rows:
        xs = np.arange(x0, x1, 2.7)
        good = sh.contains(flat, sh.box(xs, low, xs + 2.7, low + deep)) & sh.contains_xy(clear, *back(xs + 1.35, np.full(len(xs), low + deep / 2)))
        for k, x in enumerate(xs):
            here = cell_of(*back(x + 1.35, low + deep / 2))
            if here is None or not (good[k] or k and good[k - 1]):
                continue
            p = np.array([back(x + a, b) for a, b in ((-.06, low), (.06, low), (.06, low + deep), (-.06, low), (.06, low + deep), (-.06, low + deep))])
            here.mesh.tri(np.column_stack([p, height(*p.T) + .3 * K]), LINE)
            if good[k]:
                spaces.append((*back(x + 1.35, low + deep / 2), turn + math.pi / 2))
    return spaces


def build(world, grid, box, found, roads, land, lots, height, trees, seed):
    """The tile's cells, how many buildings of each kind it has, and where cars park. `trees` are places, heights and widths of its trees in metres, with their kind."""
    told, rng = world.told, np.random.default_rng(seed)
    step = (box[2] - box[0]) / SIDES
    cells = [Cell((box[0] + a * step, box[1] + b * step, box[0] + (a + 1) * step, box[1] + (b + 1) * step)) for b in range(SIDES) for a in range(SIDES)]

    def cell_of(x, y):
        a, b = int((x - box[0]) // step), int((y - box[1]) // step)
        return cells[b * SIDES + a] if 0 <= a < SIDES and 0 <= b < SIDES else None

    def level(x, y):
        return float(height(np.array([x]), np.array([y]))[0])
    around = [world.homes[k][0].buffer(0) for k in world.home_tree.query(sh.box(*box).buffer(30))]
    all_built = sh.union_all(around)
    sh.prepare(all_built)
    streets = sh.union_all([l.buffer(w / 2) for l, w, kind, *_ in roads if kind != "service"] + list(lots))
    sh.prepare(streets)

    outlines, tops = sh.STRtree([b["outline"] for b in found]), np.array([b["top"] for b in found])

    def over(b, x, y):
        """How high the building beside `b` stands at each place, 0 where there is none."""
        x, y = np.atleast_1d(x), np.atleast_1d(y)
        high = np.where(sh.contains_xy(all_built, x, y) & ~sh.contains_xy(b["outline"].buffer(.05), x, y), 6., 0.)
        for spot, n in outlines.query(sh.points(x, y), "intersects").T:
            high[spot] = max(high[spot], tops[n] if found[n] is not b else 0)
        return high

    def facing(middle, n):
        for far in (4, 8, 12, 17, 22):
            p = middle + n * far
            if sh.contains_xy(streets, *p):
                return True
            if sh.contains_xy(all_built, *p):
                return False
        return False
    kinds = {}
    for b in found:
        here = cell_of(*b["middle"])
        if here is None or b["kind"] in ("tank", "canopy"):
            continue
        kind = fronts.facts(b, *told.of(b))
        kinds[kind] = kinds.get(kind, 0) + 1
        for x, y, w, d, h, foot, turn in fronts.dress(here.mesh, here.put, b, kind, grid, level, *homefronts.others(b, kind, over, facing), told.shops(b)):
            here.put("unit", x, y, foot, turn, (w, h, d))
    # Nothing stands or is painted over a landmark's own ground.
    clear = land.difference(all_built.buffer(1)).difference(sh.union_all([m.hole.buffer(1) for m in world.marks if m.hole]))
    sh.prepare(clear)
    spaces = [q for lot in lots for q in stalls(cell_of, lot, clear, height)]
    main = [r for r in roads if r[1] > 5 and not r[2].startswith("motorway")]
    tree = sh.STRtree([r[0] for r in main])
    for k, (line, wide, kind, *_) in enumerate(main):
        others = sh.union_all([main[n][0].buffer(main[n][1] / 2 + 5.5) for n in tree.query(line.buffer(12)) if n != k and main[n][0].crosses(line) or
                               n != k and main[n][0].touches(line) and abs(math.sin(way(main[n][0]) - way(line))) > .4] or [sh.Point(0, 0)])
        sh.prepare(others)

        def along(gap, start):
            for t in np.arange(start, line.length - 3, gap):
                a, b = (np.array(line.interpolate(v).coords[0]) for v in (max(0, t - 1), min(line.length, t + 1)))
                p, d = (a + b) / 2, (b - a) / max(np.hypot(*(b - a)), 1e-9)
                if not sh.contains_xy(others, *p):
                    yield p, d, np.array([-d[1], d[0]])
        for side in (-1, 1):
            if kind in PARKED:
                for p, d, n in along(6.3, 4):
                    spot = p + n * side * (wide / 2 - 1.15)
                    here = cell_of(*spot)
                    if here is None or not sh.contains_xy(clear, *spot):
                        continue
                    if kind != "residential":
                        q = np.array([p + n * side * (wide / 2 - o) + d * a for o, a in ((.1, 3), (2.3, 3), (2.3, 3.12), (.1, 3), (2.3, 3.12), (.1, 3.12))])
                        here.mesh.tri(np.column_stack([q, height(*q.T) + .3 * K]), LINE)
                    spaces.append((*spot, math.atan2(d[1], d[0]) + (math.pi if side > 0 else 0)))
            if kind in LAMPS:
                for p, d, n in along(LAMPS[kind], 9 + (side > 0) * LAMPS[kind] / 2):
                    spot = p + n * side * (wide / 2 + .7)
                    here = cell_of(*spot)
                    if here and sh.contains_xy(clear, *spot):
                        here.put("lamp", *spot, level(*spot), math.atan2(d[1], d[0]))
    for spot in told.signals:
        near = [main[n] for n in tree.query(sh.Point(spot).buffer(3), "intersects")]
        here = cell_of(*spot)
        if not near or here is None:
            continue
        line, wide = max(near, key=lambda r: r[1])[:2]
        turn = way(line)
        n = np.array([-math.sin(turn), math.cos(turn)])
        for side in (-1, 1):
            p = np.array(spot) + n * side * (wide / 2 + .8)
            here = cell_of(*p)
            if here and sh.contains_xy(clear, *p):
                here.put("signal", *p, level(*p), turn - side * math.pi / 2)
    for x, y, foot, tall, across, kind in trees:
        here = cell_of(x, y)
        if here is None:
            continue
        # Lumps around the crown of the near model, uneven sides out.
        turn = rng.uniform(0, 2)
        for n in range(4):
            a, r = turn + n * 1.7, across * .26
            size = across * rng.uniform(.26, .34)
            here.put(f"leaf{kind}", x + r * math.cos(a), y + r * math.sin(a), foot + tall * rng.uniform(.5, .74) * K, a, (size, size * .9, size))
        size = across * .3
        here.put(f"leaf{kind}", x, y, foot + tall * .84 * K, turn, (size, size * .75, size))
    return cells, kinds, spaces


def way(line):
    a, b = np.array(line.coords[0]), np.array(line.coords[-1])
    return math.atan2(b[1] - a[1], b[0] - a[0])
