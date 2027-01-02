"""Builds one tile, near and far. Usage: build.py DATA CACHE OUT area i j"""
import json, math, re, sys
from pathlib import Path
import duckdb, numpy as np, shapely as sh
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
from shapely import affinity, wkt
import webster
import airfield, airport, buildings, close, containers, corners, cranes, crossings, frame as f, ground, homefronts, landmarks, maps, simple, streets, yerba
from highways import Highways, number, raised
from shapes import CROWN, Mesh, blob, glb, paint

STREET, LOT, PATH, GROUND, PARK, SAND = "87929a", "a3abb0", "ccd3d5", "ebe9e4", "9cc587", "e9dcb8"
WET = "cdbd95"
SLOPE = 55  # metres over which a beach comes down to the water
TIDE = -.00004  # and where it ends, in metres of the table
WHITE, YELLOW = "f2f2ee", "e8c95c"
DOCK, BANK = "c9cbc4", "b9b4a6"
WIDE = dict(motorway=15, trunk=15, primary=15, secondary=13, tertiary=11, residential=9.5, unclassified=8.5, living_street=6,
            service=4, motorway_link=6, trunk_link=6, primary_link=6, secondary_link=6, busway=7)
FAST = re.compile("(motorway|trunk)(_link)?")
OVER = "tertiary", "residential", "unclassified", "living_street", "service", "tertiary_link", "footway", "cycleway", "path"
LINED = "primary", "secondary", "tertiary"  # streets with lines between their lanes
LANE = 3.2
SHARED = 6
SEA = "class in ('ocean', 'bay', 'river', 'dock')"
LAKES = "class in ('lagoon', 'lake', 'pond', 'basin', 'reservoir', 'water')"
LAKE = 700  # square metres
SHED = 20   # no smaller building shows from afar
BIG = 20000
NEXT = 50   # metres from an area's outline to a highway that runs along it
ON = 70     # how far a road goes on past the outline from a bridge over it
OLD = 48    # how far the wide roads of bay.glb reach from the real one's middle
WALL = 5     # the least width of a breakwater
POND, CREEK = "3f9fce", 4.5
RAILS, TRACK = "a59d92", 2.4  # a railway's gravel, and half the width of one track's
MARSH = 3000  # square metres
YARD = 45     # half the width of the narrowest rail yard with containers, in metres
TRUNK = "7a5f4a"
TREES = ["6fa05f", "5d9157", "82ad66", "4f8453"]


class Grid:
    """A tile's laser scan and photo, read at any place in real metres."""

    def __init__(self, path, corner, under=(), roofs=()):
        self.x, self.y = corner
        self.data = dict(np.load(path))
        self.clear(under)
        self.uncover(roofs)
        self.level()

    def window(self, area):
        """The ground over an area's box, and where its cells are."""
        x0, y0, x1, y1 = area.bounds
        i0, j0 = (max(0, int((v - low) / f.CELL)) for v, low in ((y0, self.y), (x0, self.x)))
        i1, j1 = (max(0, math.ceil((v - low) / f.CELL)) for v, low in ((y1, self.y), (x1, self.x)))
        part = self.data["ground"][i0:i1, j0:j1]
        return part, *np.meshgrid(self.x + (np.arange(part.shape[1]) + j0 + .5) * f.CELL, self.y + (np.arange(part.shape[0]) + i0 + .5) * f.CELL)

    def uncover(self, roofs):
        """Some scans have the wide roof of a warehouse as the ground."""
        for q in roofs:
            part, x, y = self.window(q.buffer(14))
            if not part.size:
                continue
            inside, beside = sh.contains_xy(q.buffer(4), x, y), sh.contains_xy(q.buffer(14), x, y)
            beside &= ~inside
            middle = sh.contains_xy(q.buffer(-3), x, y)
            if beside.any() and middle.any() and np.median(part[middle]) > np.percentile(part[beside], 75) + 2.5:
                there = part[tuple(nd.distance_transform_edt(~beside, return_distances=False, return_indices=True))]
                part[inside] = np.minimum(part, nd.gaussian_filter(there, 12))[inside]

    def clear(self, under):
        """Carries a highway's ground on below the bridges over it, where the scan has the banks of the streets instead."""
        for zone, road in under:
            part, x, y = self.window(zone.buffer(25))
            if not part.size:
                continue
            inside = sh.contains_xy(zone, x, y)
            known = sh.contains_xy(road, x, y) & ~inside
            if not inside.any() or not known.any():
                continue
            there = part[tuple(nd.distance_transform_edt(~known, return_distances=False, return_indices=True))]
            part[inside] = np.minimum(part, nd.gaussian_filter(there, 6))[inside]

    def level(self):
        """The ground without the banks and ramps on it, which are less than 100 m wide."""
        low = nd.minimum_filter(nd.gaussian_filter(self.data["ground"], 2)[4::8, 4::8], 25, mode="nearest")
        low = nd.gaussian_filter(nd.maximum_filter(low, 25, mode="nearest"), 2)
        self.data["base"] = np.minimum(low.repeat(8, 0).repeat(8, 1)[:self.data["ground"].shape[0], :self.data["ground"].shape[1]], 60)

    def unseen(self, x, y):
        """Where the scan has no points at all, so that fetch.py carried the nearest heights on: they are the same to the bit."""
        if "unseen" not in self.data:
            a = self.data["solid"]
            self.data["unseen"] = nd.binary_opening(nd.maximum_filter(a, 5) == nd.minimum_filter(a, 5), np.ones((5, 5))).astype("f4")
        return self.sample("unseen", x, y, 0) > 0

    def sample(self, name, x, y, order=1):
        a = self.data[name]
        k = 2 if name == "photo" else 1
        spot = [(np.asarray(y) - self.y) / f.CELL / k - .5, (np.asarray(x) - self.x) / f.CELL / k - .5]
        return nd.map_coordinates(a, spot, order=order, mode="nearest")

    def ground(self, x, y):
        return self.sample("ground", x, y)

    def base(self, x, y):
        return self.sample("base", x, y)

    def color(self, x, y):
        k = 2 * f.CELL
        row = np.clip(((y - self.y) / k).astype(int), 0, self.data["photo"].shape[0] - 1)
        col = np.clip(((x - self.x) / k).astype(int), 0, self.data["photo"].shape[1] - 1)
        return self.data["photo"][row, col] / 255


class Region:
    """All of an area's tiles together, for highways that cross them."""

    def __init__(self, cache, area, layers=("ground", "deck")):
        self.area, self.cache, self.grids, self.layers, self.under = area, cache, {}, layers, ()

    def pick(self, x, y, read):
        out = np.full(len(x), np.nan)
        s = f.SIDE * f.SCALE
        tiles = np.stack([x // s, y // s], 1).astype(int)
        for i, j in np.unique(tiles, axis=0):
            path = Path(self.cache) / f"{self.area}-{i}-{j}.npz"
            if path.exists():
                if (i, j) not in self.grids:
                    data = np.load(path)
                    g = Grid.__new__(Grid)
                    g.x, g.y = f.scanned(i, j)
                    g.data = {k: data[k] for k in self.layers}
                    g.clear(self.under)
                    g.level()
                    self.grids[i, j] = g
                here = (tiles == (i, j)).all(1)
                out[here] = read(self.grids[i, j], x[here], y[here])
        return out

    @staticmethod
    def carried(z):
        """Past the last scan a road goes on at the last known height."""
        known = np.flatnonzero(np.isfinite(z))
        return z[known[abs(np.arange(len(z))[:, None] - known).argmin(1)]] if len(known) else np.full(len(z), 3.)

    def ground(self, x, y):
        return self.carried(self.pick(x, y, lambda g, x, y: g.ground(x, y)))

    def base(self, x, y):
        return self.carried(self.pick(x, y, lambda g, x, y: g.base(x, y)))

    def deck(self, x, y):
        around = [(a, b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
        found = np.stack([self.pick(x + a, y + b, lambda g, x, y: g.sample("deck", x, y, 0)) for a, b in around])
        found[found < -50] = np.nan
        with np.errstate(all="ignore"):
            import warnings
            warnings.simplefilter("ignore")
            return np.nanmedian(found, 0)


class Survey:
    """The ground and the photo of all of an area's tiles, coarse enough to hold at once, to tell what is water."""
    STEP = 4

    def __init__(self, cache, area):
        self.cache, self.area, self.grids = cache, area, {}

    def pick(self, x, y, layer):
        out = np.full((len(x), 3), np.nan)
        s = f.SIDE * f.SCALE
        tiles = np.stack([x // s, y // s], 1).astype(int)
        for i, j in np.unique(tiles, axis=0):
            if (i, j) not in self.grids:
                path = Path(self.cache) / f"{self.area}-{i}-{j}.npz"
                data = np.load(path) if path.exists() else None
                self.grids[i, j] = data and {k: data[k][::n, ::n].copy() for k, n in (("ground", self.STEP), ("photo", self.STEP // 2))}
            if self.grids[i, j]:
                here, a = (tiles == (i, j)).all(1), self.grids[i, j][layer]
                x0, y0 = f.scanned(i, j)
                row, col = (np.clip(((v[here] - low) / f.CELL / self.STEP).astype(int), 0, n - 1) for v, low, n in ((y, y0, a.shape[0]), (x, x0, a.shape[1])))
                out[here] = a[row, col].reshape(len(row), -1)
        return out

    def ground(self, x, y):
        return np.nan_to_num(self.pick(x, y, "ground")[:, 0], nan=3.)

    def color(self, x, y):
        return self.pick(x, y, "photo") / 255


def metres(shape):
    return sh.transform(shape, lambda a: np.stack(f.table(a[:, 0], a[:, 1]), 1))


def solid(q, step=.01):
    """The polygons of a shape, without the lines and points left over from cutting it."""
    return sh.union_all([p for p in sh.get_parts(q) if p.geom_type == "Polygon"], grid_size=step)


def split(area, box, height, least=30):
    """Pieces small enough that the ground under each is nearly a plane."""
    x0, y0, x1, y1 = box
    x, y = np.meshgrid(np.linspace(x0, x1, 9), np.linspace(y0, y1, 9))
    h = height(x.ravel(), y.ravel())
    # A cliff takes smaller ones.
    if x1 - x0 <= least and (x1 - x0 <= .3 * least or np.ptp(h) < 12 * f.TALL / f.SCALE) or np.ptp(h) < .6 * f.TALL / f.SCALE:
        yield area
        return
    xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
    for b in ((x0, y0, xm, ym), (xm, y0, x1, ym), (x0, ym, xm, y1), (xm, ym, x1, y1)):
        q = area.intersection(sh.box(*b))
        if not q.is_empty:
            yield from split(q, b, height, least)


def mapped(tags):
    """A building's height from its tags, or None."""
    for key, floor in (("height", 1), ("building:levels", 3.2)):
        try:
            return float(tags[key].removesuffix("m")) * floor
        except (KeyError, ValueError):
            pass


def guess(tags, area):
    """The height of a new building that is mapped without one, from its kind and size."""
    kind = tags.get("building")
    if kind in ("roof", "greenhouse", "bunker", "ship", "construction") or area < 45 or "abandoned" in tags:
        return None
    if tags.get("man_made") == "storage_tank":
        return 4.
    if kind in ("apartments", "terrace", "residential", "condominium"):
        return 10.8
    if kind in ("school", "retail", "commercial"):
        return 7.
    if area < 100:
        return 4.2
    return 6.4 if area < 170 or kind in ("detached", "house") else 9.6 if area < 900 else 11.


def gable(b):
    """A small new building with a pitched roof along it, when its outline is a rectangle."""
    q = b["outline"]
    p = np.asarray(q.minimum_rotated_rectangle.exterior.coords)[:-1]
    d = np.hypot(*(np.roll(p, -1, 0) - p).T)
    if q.area > 170 or q.area < .88 * d[0] * d[1] or min(d[:2]) < 5:
        return b
    k = int(d[1] > d[0])
    (x, y), (u, v) = p.mean(0), (p[(k + 1) % 4] - p[k]) / d[k]
    long, wide = d[k] / 2, d[1 - k] / 2
    rise = min(2.4, .55 * wide)
    return dict(b, kind="y", box=(x - long, y - wide, x + long, y + wide), middle=(x, y), turn=math.atan2(v, u), eaves=b["top"] - rise, rise=rise,
                roof=SLATE[b["seed"] % 3])


PALE = "ecebe5", "d9d8d2", "c4c8cc", "e3ded3"
SLATE = "8d9296", "9a9994", "85898c"
PANEL = "3c4a60"


def light(b):
    """A building in a new neighborhood, in its colors."""
    b = dict(b, side=PALE[b["seed"] % 4])
    if b["kind"] == "flat":
        return dict(b, parts=[(q, low, high, color if color == PANEL else "f3f2ec") for q, low, high, color in b["parts"]])
    return dict(b, roof=SLATE[b["seed"] % 3])


def solar(b):
    """A new row of homes: light walls, a white roof, and each home's panels on it."""
    q = b["outline"]
    p = np.asarray(q.minimum_rotated_rectangle.exterior.coords)[:-1]
    d = np.hypot(*(np.roll(p, -1, 0) - p).T)
    k = int(d[1] > d[0])
    long, wide = d[k], d[1 - k]
    if not 14 < long < 80 or not 8 < wide < 26 or q.area < .8 * long * wide:
        return b
    u = (p[(k + 1) % 4] - p[k]) / long
    v = np.array([-u[1], u[0]])
    homes = round(long / 7)
    out = []
    for i in range(homes):
        at = p.mean(0) + u * long * ((i + .5) / homes - .5) + v * wide * (.14 if i in (0, homes - 1) else -.08)
        out.append((sh.Polygon([at + a * u * 1.9 + c * v * 1.6 for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1))]), b["top"], b["top"] + .3, PANEL))
    area, low, high, _ = b["parts"][0]
    return dict(b, parts=[(area, low, high, "f3f2ec"), *out], side=PALE[b["seed"] % 4])


def newer(b, q, n, grid, tall, new=None, rising=False):
    """A building the scan missed, or caught half built, at its mapped height, or at the `new` one's where the ground was bare."""
    if new and not tall and (not b or b["top"] < (.6 * new[0] if new[1] else 3) or b.get("unseen")):
        out = newer(None, q, n, grid, new[0])
        return gable(out) if 4 < new[0] < 10 else solar(out) if new[0] < 15 else out
    if tall and b and b["kind"] != "flat" and b["top"] < .5 * tall:
        b = None  # a heap of earth
    if tall and b and rising and tall > 1.4 * b["top"] + 4:
        b = None  # what stood there before
    if not tall or (b and not b.get("unseen") and (b["kind"] != "flat" or tall < 1.4 * b["top"] + 4)):
        return b
    if not b:
        x, y = np.asarray(q.exterior.coords).T
        b = dict(base=float(grid.ground(x, y).min()), seed=buildings.seed(q), outline=q, turn=0, middle=(q.centroid.x, q.centroid.y), kind="flat", parts=[])
        return dict(b, parts=[(q, 0., tall, "c9cdca")], top=tall)
    area, low, _, color = b["parts"][-1]
    return dict(b, parts=[*b["parts"][:-1], (area, low, tall, color)], top=tall)


def beyond(elements, box, spec):
    """What lies past an area's outline, or east of the highway that it ends at, on the far side of its lanes. The highway along the
    outline is drawn whole, and so are the bridges over it, each with the start of the road beyond."""
    def line(x):
        return sh.LineString(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1))
    ways = [(line(x), x["tags"]) for x in elements if "highway" in x["tags"] and len(x.get("geometry", ())) > 1]
    if "within" in spec:
        inside = sh.Polygon(np.stack(f.table(*np.array(spec["within"]).T), 1)).buffer(12)
        beside = inside.boundary.buffer(NEXT)
        lanes = [q.intersection(beside).buffer(number(t.get("lanes"), 2) * 1.9 + 5) for q, t in ways
                 if FAST.fullmatch(t["highway"]) and q.intersection(beside).length > 60 and q.intersects(box)]
        inside = sh.union_all([inside, *lanes]).buffer(14).buffer(-14)
        out = box.difference(inside)
    else:
        lanes = [q for q, t in ways if t["highway"] == "motorway" and spec.get("highway", "none") in t.get("ref", "")]
        if not lanes:
            return sh.Polygon()
        parts = [q for q in sh.get_parts(box.difference(sh.union_all(lanes).buffer(60).buffer(-46))) if q.area > 1e6]
        out = max(parts, key=lambda q: q.centroid.x)
    sh.prepare(out)
    over = [(q, t) for q, t in ways if t.get("bridge", "no") != "no" and q.length < 400 and q.intersects(out) and not out.contains(q)
            and (raised(t) or t["highway"] in OVER) and q.intersects(box)]
    more = [q.buffer(number(t.get("lanes"), 2) * 1.9 + 5, cap_style="flat") for q, t in over]
    ends = [p for q, _ in over for p in (q.coords[0], q.coords[-1]) if out.contains(sh.Point(p))]
    if ends:
        ends = sh.multipoints(ends)
        near = ends.buffer(ON)
        sh.prepare(near)
        more += [solid(q.intersection(near).buffer(number(t.get("lanes"), 2) * 1.9 + 5, cap_style="flat")) for q, t in ways
                 if (t["highway"] in WIDE or t["highway"] in OVER) and sh.Point(q.coords[0]).union(sh.Point(q.coords[-1])).distance(ends) < 1]
    return out.difference(sh.union_all(more)).buffer(.01)


class Area:
    """The maps of an area, in real metres."""

    def __init__(self, data, area, scans=None):
        def rows(kind, where, extra=""):
            found = duckdb.connect().execute(f"SELECT wkt, id{extra} FROM '{data}/{area}-{kind}.parquet' WHERE {where} ORDER BY id")
            return found.fetchall()
        a, b, c, d = f.AREAS[area]["box"]
        s = f.SIDE * f.SCALE
        box = sh.box(a * s, b * s, c * s, d * s)
        sea = [metres(sh.make_valid(wkt.loads(r[0]))) for r in rows("water", SEA)]
        elements = json.load(open(f"{data}/osm-{area}.json"))["elements"]
        # The tide's marshes and the islets are land, though the maps have some of them in the bay.
        marsh = [sh.make_valid(sh.Polygon(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)))
                 for x in elements if (x["tags"].get("natural") == "wetland" or x["tags"].get("place") == "islet") and x["tags"].get("wetland") not in maps.MUD
                 and len(x["geometry"]) > 3]
        beaches = [sh.make_valid(sh.Polygon(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)))
                   for x in elements if x["tags"].get("natural") == "beach" and len(x["geometry"]) > 3]
        self.sands = solid(sh.union_all(beaches).intersection(sh.box(*(v * f.SCALE for v in f.SANDS))))
        marsh = sh.union_all([q for q in marsh if q.area > MARSH and q.intersects(box)]).intersection(box)
        channels = sh.union_all([metres(sh.make_valid(wkt.loads(r[0]))) for r in rows("water", "class in ('river', 'tidal_channel', 'canal', 'dock')")])
        marsh = solid(sh.difference(solid(marsh), solid(channels), grid_size=.01))
        sea = [g.difference(marsh) if g.intersects(marsh) else g for g in sea]
        self.sea = sh.union_all([g for g in sea if g.intersects(box)]).intersection(box).buffer(0)
        # Land as it is past the box too, for its inland sides.
        self.whole = box.buffer(1).difference(sh.union_all([g for g in sea if g.intersects(box)]))
        land = sh.get_parts(box.difference(self.sea))
        # The pieces of land named in frame.py, or the largest.
        places = [sh.Point(np.array(p) * f.SCALE) for p in f.AREAS[area].get("land", ())]

        def ours(parts):
            return sh.union_all([q for q in parts if any(q.contains(p) for p in places)] or [max(parts, key=lambda q: q.area)])
        land = ours(land)
        land = sh.union_all([land, *(q for q in sh.get_parts(marsh) if q.distance(land) < 100)])

        def low(q):
            if scans is None:
                return True
            # Of a lake on the area's edge, the scans know only a part of the shore.
            around = scans.pick(*np.array(sh.segmentize(q.exterior, 20).coords).T, "ground")[:, 0]
            known = around[np.isfinite(around)]
            return np.median(np.nan_to_num(around, nan=3.)) < 5 and not (len(known) and np.median(known) > 15)

        def full(q, kind):
            """The parts of a lake that hold water: none of a basin that is dry or overgrown."""
            if scans is None:
                return [q]
            step = max(3, math.sqrt(q.area / 900))
            x, y = (v.ravel() for v in np.meshgrid(np.arange(q.bounds[0], q.bounds[2], step), np.arange(q.bounds[1], q.bounds[3], step)))
            inside = sh.contains_xy(q.buffer(-2), x, y)
            x, y = x[inside], y[inside]
            color, bed = scans.color(x, y), scans.ground(x, y)
            known = np.isfinite(color).all(1)
            color, x, y = color[known], x[known], y[known]
            if len(color) < 8 or kind == "mud":
                return [q]
            red, green, blue = color.T
            wet = (color.mean(1) < .36) | (blue > red + .02) & (color.mean(1) < .6)
            # A dry dock is deep, and a lagoon green with algae is as level as any.
            if wet.mean() > .4 or np.median(bed) < -3 or kind == "lagoon" and np.std(bed) < .2:
                return [q]
            if q.area < BIG or wet.mean() < .2:
                return []
            # A pond in a marsh that is mapped as all of it.
            pools = sh.union_all(sh.box(x[wet] - step / 2, y[wet] - step / 2, x[wet] + step / 2, y[wet] + step / 2)).buffer(step).buffer(-2 * step).buffer(step)
            return [p.simplify(step / 2) for p in sh.get_parts(pools.intersection(q)) if p.area > MARSH]
        waters = [(metres(sh.make_valid(wkt.loads(r[0]))), r[2]) for r in rows("water", LAKES, ", class")]
        # The tide fills some lagoons through a gap, and those are mapped as mud.
        waters += [(sh.make_valid(sh.Polygon(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1))), "mud")
                   for x in elements if x["tags"].get("wetland") in maps.MUD and len(x["geometry"]) > 3]
        waters = [(q, kind) for q, kind in waters if kind != "mud" or not q.intersects(airfield.FIELD)]  # puddles on the old runways
        lakes = [(q, kind) for shape, kind in waters for q in sh.get_parts(shape)
                 if q.geom_type == "Polygon" and LAKE < q.area < (5 * BIG if kind == "mud" else math.inf) and q.intersects(box) and land.intersection(q).area > .5 * box.intersection(q).area]
        lakes = [p for q, kind in lakes for p in full(q, kind)]
        self.lakes = sh.union_all([q for q in lakes if low(q)])
        # A pond on a hill would be a hole down to the sea, so it is painted on the ground.
        self.ponds = [q for q in lakes if not low(q)]
        some = sh.get_parts(land.difference(self.lakes))
        self.land = ours(some)
        self.land = sh.union_all([self.land, *(q for q in some if q.area > MARSH and marsh.intersection(q).area > .5 * q.area)])
        if area in f.BANKS:
            self.land = sh.union_all([self.land, *(sh.Polygon(np.array(b) * f.SCALE) for b in f.BANKS[area])])
        # So are the creeks that the tide reaches.
        for r in rows("water", "class in ('stream', 'tidal_channel', 'canal') AND wkt LIKE 'LINESTRING%'"):
            line = metres(wkt.loads(r[0]))
            if scans is not None and line.length > 40 and line.intersects(box) and np.median(scans.ground(*np.array(sh.segmentize(line, 20).coords).T)) < 2.2:
                self.ponds.append(line.buffer(CREEK))
        self.beyond = beyond(elements, box, f.AREAS[area])
        self.whole = self.whole.difference(self.beyond)
        self.keep = f.kept().union(self.beyond)
        # The wide old highway beside the outline goes where the new one is.
        rim = self.beyond.boundary.buffer(NEXT)
        self.old = sh.union_all([line.intersection(rim).buffer(OLD) for line in (
            sh.LineString(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)) for x in elements
            if FAST.fullmatch(x["tags"].get("highway", "")) and len(x.get("geometry", ())) > 1) if line.intersects(rim)]) if not self.beyond.is_empty else sh.Polygon()
        self.way = yerba.BRIDGE.union(yerba.LANDING)
        self.near = self.land.buffer(400)
        sh.prepare(self.near)
        self.homes = [(metres(q), n) for n, r in enumerate(rows("building", "NOT coalesce(is_underground, false)"))
                      for q in sh.get_parts(wkt.loads(r[0])) if q.geom_type == "Polygon"]
        # Heights people mapped, for what was built after the scan.
        self.tall = {r[1]: r[2] for r in rows("building", "tall >= 9", ", tall")}
        self.tall = {n: self.tall[r[1]] for n, r in enumerate(rows("building", "NOT coalesce(is_underground, false)")) if r[1] in self.tall}
        # Overture leaves out some buildings that OpenStreetMap has.
        self.told = close.Facts(data, area)
        known = sh.STRtree([q for q, _ in self.homes])
        for q, tags in self.told.buildings:
            if q.geom_type == "Polygon" and tags.get("location") != "underground":
                over = sum(self.homes[n][0].buffer(0).intersection(q).area for n in known.query(q, "intersects"))
                if over < .1 * q.area:
                    if mapped(tags):
                        self.tall[len(self.homes)] = mapped(tags)
                    self.homes.append((q, len(self.homes)))
        # Built after the scan too, and mapped without a height.
        self.new = {}
        self.rising, self.hangars = (self.mapped_as(kind) for kind in ("construction", "hangar"))
        absent = sh.multipoints(np.array(f.NONE, "f8"))
        for q, n in self.homes:
            if n in self.tall:
                continue
            q = q.buffer(0)
            k = max(self.told.tree.query(q, "intersects"), key=lambda k: self.told.buildings[k][0].intersection(q).area, default=None)
            if k is None or self.told.ways[k] < f.DRAWN[area] or self.told.buildings[k][0].intersection(q).area < .5 * q.area:
                continue
            spot = q.centroid
            seen = next((h for *spots, h in f.NEW if sh.box(*spots).contains(spot)), None)
            tall = seen or guess(self.told.buildings[k][1], q.area)
            if tall and spot.distance(absent) > 8:
                self.new[n] = tall, bool(seen)
        self.homes = [h for h in self.homes if self.near.contains(h[0].centroid) and not self.keep.contains(h[0].centroid)
                      and self.way.intersection(h[0]).area < .3 * h[0].area]
        self.marks = [k for k in landmarks.load() if k.site.intersects(box)]
        sites = sh.union_all([k.site for k in self.marks])
        redrawn = [h[0].intersection(sites).area >= .4 * h[0].area for h in self.homes]
        self.redrawn = [h[0] for h, r in zip(self.homes, redrawn) if r]
        self.homes = [h for h, r in zip(self.homes, redrawn) if not r]
        self.home_tree = sh.STRtree([q for q, _ in self.homes])
        self.roads, self.high, self.crossings, self.parks, self.piers, self.spans, self.port, self.works, self.trails, self.docks, self.rails = [], [], [], [], [], [], [], [], [], [], []
        ways, self.lanes = [], []
        walls = []
        self.fields, ends = [], []
        marinas = sh.union_all([sh.box(*(v * f.SCALE for v in q)) for q in f.MARINAS])
        self.air = airport.Field(elements)
        fast = [x for x in elements if FAST.fullmatch(x["tags"].get("highway", "")) and x["tags"].get("bridge", "no") == "no" and len(x.get("geometry", ())) > 1]
        below = [sh.LineString(np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)) for x in fast]
        paved = [q.buffer(number(x["tags"].get("lanes"), 2) * 1.9 + 4, cap_style="flat") for q, x in zip(below, fast)]
        below, self.under = sh.STRtree(below), []
        for x in elements:
            t = x["tags"]
            if "building" in t or "building:part" in t or len(x.get("geometry", ())) < 2:
                continue
            if t.get("railway") in maps.TRACKS:
                t = {**t, "highway": "busway"}  # a raised track is drawn like a bus ramp
            p = np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)
            line = sh.LineString(p)
            closed = len(p) > 3 and np.allclose(p[0], p[-1])
            kind = t.get("highway")
            if kind == "service" and any(t.get(f"sidewalk:{side}") == "yes" for side in ("both", "left", "right")):
                kind = "unclassified"  # the way into a large site, as wide as a street
            # The map has its own bridge over the hill, and only the ramps to it are drawn.
            if area == "ti" and kind == "motorway":
                ends.append(line)
                continue
            if t.get("landuse") in maps.WORKS or t.get("industrial") == "port":
                if closed:
                    yard = t.get("industrial") == "port" or t["landuse"] != "industrial"
                    q = sh.make_valid(sh.Polygon(p))
                    if t.get("landuse") == "railway":
                        # Containers stand in a yard, and not along the line to it.
                        self.works.append(q)
                        q = q.buffer(-YARD).buffer(YARD)
                    (self.port if yard else self.works).append(q)
            elif t.get("man_made") == "pier" and (not closed or t.get("floating") == "yes") and marinas.covers(line.centroid):
                long = closed or "name" in t
                self.docks.append((sh.make_valid(sh.Polygon(p)) if closed else line.buffer(1.5 if long else .8, cap_style="flat"), long))
            elif t.get("man_made") in ("pier", "breakwater"):
                wall = t["man_made"] == "breakwater"
                q = sh.make_valid(sh.Polygon(p)) if closed else line.buffer(1.2, cap_style="flat")
                if wall:
                    q = q.buffer(max(0, WALL / 2 - q.area / q.length), join_style="mitre")
                    walls.append(q)
                self.piers.append(q)
            elif not line.intersects(self.near):
                continue
            elif maps.rail(t):
                self.rails.append(line)
            elif "aeroway" in t:
                if t["aeroway"] == "aerodrome" and closed:
                    self.fields.append(sh.make_valid(sh.Polygon(p)))
            elif kind and airfield.FIELD.contains(line.centroid):
                continue
            elif kind == "busway" and number(t.get("layer"), 0) > 0 and t.get("bridge", "no") == "no":
                continue  # inside a station
            elif kind and t.get("bridge", "no") != "no" and len(under := below.query(line, "crosses")) and (raised(t) or kind in OVER):
                self.high.append((t, p))
                road = sh.union_all([paved[k] for k in under])
                self.under.append((road.intersection(line.buffer(number(t.get("lanes"), 2) * 1.9 + 9)), road))
            elif kind and raised(t):
                self.high.append((t, p))
            elif kind in WIDE:
                if t.get("tunnel", "no") != "no" or number(t.get("layer"), 0) < 0 or t.get("service") in ("parking_aisle", "driveway"):
                    continue
                lanes = number(t.get("lanes"), 0)
                parked = 4.2 if kind in ("residential", "tertiary", "secondary") else 1.5
                wide = max(WIDE[kind], lanes * 3.2 + parked) if lanes else WIDE[kind]
                if t.get("bridge", "no") != "no" and t.get("name") not in f.CROSSINGS:
                    self.spans.append(line.buffer(WIDE[kind] / 2, cap_style="flat"))
                wide = min(wide, 9) if t.get("oneway") == "yes" and not lanes else wide
                self.roads.append((line, wide, kind, t.get("oneway") == "yes", t.get("name", "")))
                ways.append((p, wide, kind, {"yes": 1, "-1": -1}.get(t.get("oneway"), 0), t.get("name", "")))
                if lanes and kind in LINED:
                    # Lanes along the way as drawn, against it, and between the two to turn from.
                    turn = number(t.get("lanes:both_ways"), 0)
                    back = 0 if t.get("oneway") == "yes" else number(t.get("lanes:backward"), (lanes - turn) // 2)
                    self.lanes.append((line, max(1, int(number(t.get("lanes:forward"), lanes - turn - back) if back else lanes)), int(back), int(turn)))
            elif t.get("footway") == "crossing":
                self.crossings.append((line, t))
            elif kind in ("cycleway", "path") and t.get("surface") != "sand":
                self.trails.append(line)
            elif closed and ("leisure" in t or t.get("landuse") or t.get("natural") == "wetland") and t.get("wetland") not in maps.MUD and t.get("leisure") not in ("marina", "swimming_pool", "fitness_station"):
                self.parks.append(sh.make_valid(sh.Polygon(p)))
        if area == "ti":
            # A ramp may be mapped in several pieces.
            links = sh.get_parts(sh.line_merge(sh.MultiLineString([p for t, p in self.high])))
            self.high, ends = [], sh.union_all(ends)
            for line in links:
                p = np.array(line.coords)
                joins = [ends.distance(sh.Point(p[k])) < 1 for k in (0, -1)]
                if any(joins):
                    self.high.append((dict(highway="motorway_link", lanes="1", joins=joins), p))
                else:
                    self.roads.append((line, WIDE["motorway_link"], "motorway_link", True, ""))
        self.port, self.works = sh.union_all(self.port), sh.union_all([*self.works, airfield.FIELD, *self.fields])
        self.fields = sh.union_all(self.fields)
        # Overture takes stacks of containers and the feet of cranes for buildings. In a port, a building is what OpenStreetMap has.
        sh.prepare(self.port)
        self.homes = [h for h in self.homes if not self.port.contains(h[0].centroid) or self.is_mapped(h[0])]
        self.home_tree = sh.STRtree([q for q, _ in self.homes])
        self.roads = streets.even(self.roads)
        drawn = sh.STRtree([r[0] for r in self.roads])
        ways = [(p, next((self.roads[n][1] for n in drawn.query_nearest(sh.LineString(p).interpolate(.5, normalized=True), max_distance=4) if self.roads[n][2] == kind), wide), kind, *more)
                for p, wide, kind, *more in ways]
        self.lane_tree = sh.STRtree([q[0] for q in self.lanes])
        self.corners, self.crossings = corners.find(ways, self.told.control, self.crossings)
        self.roads = [(yerba.street(r[0]).difference(yerba.BRIDGE), *r[1:]) if r[2] == "motorway_link" and yerba.HILL.contains(r[0].centroid)
                      else r for r in self.roads]
        self.road_tree = sh.STRtree([r[0] for r in self.roads])
        self.under += self.below()
        # Piers on the far side of the water stay with their shore.
        ours = self.land.buffer(8)
        # A breakwater may stand alone, off the nearest shore.
        others = self.whole.difference(self.land.buffer(1))
        walls = sh.union_all([q for q in walls if (off := q.distance(self.land)) < 700 and off <= q.distance(others)])
        self.piers = [q for q in sh.get_parts(sh.union_all(self.piers)) if q.intersects(ours) or q.intersects(walls)]
        # One that the map already has as a model of its own is not drawn over it.
        built = affinity.scale(f.docks(), f.SCALE, f.SCALE, origin=(0, 0)).buffer(1.5)
        self.twice = [q for q in self.piers if q.intersection(built).area > .4 * q.area]
        self.piers = [q for q in self.piers if q.intersection(built).area <= .4 * q.area]

    def is_mapped(self, q):
        """Whether OpenStreetMap has a building where an outline is."""
        q = q.buffer(0)
        return sum(self.told.buildings[k][0].intersection(q).area for k in self.told.tree.query(q, "intersects")) > .1 * q.area

    def mapped_as(self, kind):
        """The numbers of the buildings that OpenStreetMap has as one kind."""
        those = sh.STRtree([q.buffer(0) for q, tags in self.told.buildings if tags.get("building") == kind])
        return {n for q, n in self.homes if any(
            those.geometries[k].intersection(q.buffer(0)).area > .5 * q.area for k in those.query(q, "intersects"))}

    def below(self):
        """Where streets go through under a raised road and the scan has the bank on both sides of them instead."""
        decks = [(line, number(t.get("lanes"), 2) * 1.9 + 7) for t, p in self.high if t.get("highway") != "busway" for line in [sh.LineString(p)]]
        zones, streets_ = [], []
        for line, half in decks:
            for r in (self.roads[n] for n in self.road_tree.query(line, "crosses")):
                zones.append(r[0].buffer(r[1] / 2 + 3, cap_style="flat").intersection(line.buffer(half, cap_style="flat")))
                streets_.append(r[0].buffer(r[1] / 2, cap_style="flat"))
        tree = sh.STRtree(streets_)
        parts = sh.get_parts(sh.union_all(zones).buffer(9).buffer(-9)) if zones else []
        return [(q, sh.union_all([streets_[n] for n in tree.query(q, "intersects")])) for q in parts]

    def street(self, q):
        """The direction of the street a house stands on, in radians."""
        at = q.centroid
        near = [k for k in self.road_tree.query(at.buffer(45)) if self.roads[k][2] != "service"]
        if not near:
            return None
        line = min((self.roads[k][0] for k in near), key=at.distance)
        t = line.project(at)
        a, b = line.interpolate(max(0, t - 6)), line.interpolate(min(line.length, t + 6))
        return math.atan2(b.y - a.y, b.x - a.x)

    def shared(self, q):
        """The direction of the longest wall that a building shares with its neighbors, in radians, or None when that is under SHARED metres."""
        if q.geom_type != "Polygon":
            return None
        p = np.asarray(q.simplify(.35).exterior.coords)[:, :2]
        walls = sh.linestrings(np.stack([p[:-1], p[1:]], 1))
        around = q.buffer(.5)
        beside = [h for h in (self.homes[k][0] for k in self.home_tree.query(around)) if h is not q] + [h for h in self.redrawn if h.intersects(around)]
        long = sh.length(sh.intersection(walls, sh.union_all([h.buffer(.4) for h in beside])))
        k = int(np.argmax(long))
        return math.atan2(*(p[k + 1] - p[k])[::-1]) if long[k] > SHARED else None


def both(a, b):
    return solid(solid(a).intersection(solid(b), grid_size=.01))


def minus(a, *others):
    return solid(solid(a).difference(sh.union_all([solid(q) for q in others], grid_size=.01), grid_size=.01))


def seen(grid, box, kind, step=2.):
    """Where the photo shows a green yard or a beach."""
    x, y = np.meshgrid(np.arange(box[0] + step / 2, box[2], step), np.arange(box[1] + step / 2, box[3], step))
    red, green, blue = np.moveaxis(nd.gaussian_filter(grid.color(x, y), (1, 1, 0)), -1, 0)
    light = red + green + blue + .01
    if kind == "sand":
        lush = (light > 1.35) & ((red - blue) / light > .035) & (green < red)
    else:
        lush = (green - np.maximum(red, blue)) / light > .012
    lush = nd.binary_opening(nd.gaussian_filter(lush.astype("f4"), 1) > .5, np.ones((3, 3)))
    found = [sh.geometry.shape(g) for g, v in shapes(lush.astype("u1"), mask=lush, transform=Affine(step, 0, box[0], 0, step, box[1])) if v]
    return sh.union_all([g.simplify(1.6) for g in found if g.area > 60]).buffer(0)


def paved_over(grid, area):
    """Whether the photo shows hardly any green in a park."""
    x0, y0, x1, y1 = area.bounds
    x, y = (v.ravel() for v in np.meshgrid(np.arange(x0, x1, 8), np.arange(y0, y1, 8)))
    here = sh.contains_xy(area, x, y)
    if here.sum() < 20:
        return False
    red, green, blue = np.median(grid.color(x[here], y[here]), 0)
    return red + green + blue > 1.8 and 2 * green - red - blue < .04


def beaches(world, grid, square):
    """The sand the photo shows along the water, and the line where it meets it."""
    around = square.buffer(f.EDGE - 10, join_style="mitre")
    known = sh.union_all([sh.box(*(v * f.SCALE for v in b)) for b in f.BEACHES])
    shore = world.land.boundary.intersection(around).intersection(known)
    mapped = solid(world.sands.intersection(around).intersection(world.land))
    if not mapped.is_empty:
        return mapped, sh.union_all([sh.LineString(), world.land.boundary.intersection(mapped.buffer(4))])
    if shore.is_empty:
        return sh.Polygon(), sh.LineString()
    sand = [q for q in sh.get_parts(seen(grid, around.bounds, "sand")) if q.area > 1500]
    sand = sh.union_all(sand).buffer(12).buffer(-12).intersection(shore.buffer(130)).intersection(world.land)
    line = shore.intersection(solid(sand).buffer(15))
    line = sh.line_merge(line) if line.geom_type == "MultiLineString" else line
    # Stretches of it, with their short breaks.
    line = shore.intersection(sh.union_all([q for q in sh.get_parts(line) if q.length > 60]).buffer(45))
    line = sh.union_all([q for q in sh.get_parts(sh.line_merge(line) if line.geom_type == "MultiLineString" else line) if q.length > 250])
    if line.is_empty:
        return sh.Polygon(), sh.LineString()
    sand = sh.union_all([q for q in sh.get_parts(sand) if q.distance(line) < 5] + [line.buffer(25).intersection(world.land)])
    return sh.union_all([sh.Polygon(q.exterior, [r for r in q.interiors if sh.Polygon(r).area > 900]) for q in sh.get_parts(solid(sand))]), line


def tile(world, high, cache, out, area, i, j):
    box = f.bounds(i, j)
    square = sh.box(*box)
    hill = square.intersects(yerba.HILL)
    wide = square.buffer(40, join_style="mitre")
    grid = Grid(Path(cache) / f"{area}-{i}-{j}.npz", f.scanned(i, j), world.under,
                [q for q, _ in (world.homes[n] for n in world.home_tree.query(wide)) if q.area > 1500])

    def near(items):
        return [r for r in items if (r[0] if isinstance(r, tuple) else r).intersects(wide)]
    # Neighbours overlap by a hand's width, so that no line shows between them.
    here = square.buffer(.15, join_style="mitre").difference(world.keep)
    land = sh.union_all([q for q in sh.get_parts(world.land.intersection(here)) if q.geom_type == "Polygon"])
    if land.is_empty:
        return
    # Marinas' floats are narrow. The map has its own, with boats at them.
    piers = sh.union_all(near(world.piers)).intersection(here).difference(world.land).buffer(0)
    piers = sh.union_all([q for q in sh.get_parts(piers) if q.geom_type == "Polygon" and 2 * q.area > 4 * q.length])
    # No strip of water between a sea wall and the land it was mapped a step away from.
    seam = land.intersection(piers.buffer(8)).union(piers)
    piers = piers.union(seam.buffer(2.5, join_style="mitre").buffer(-2.5, join_style="mitre").difference(land).difference(world.keep).intersection(here)).buffer(0)

    roads = near(world.roads)
    sand, tideline = beaches(world, grid, square)
    # What a beach's slope starts from.
    firm = sh.union_all([l.buffer(w / 2 + 4.5) for l, w, *_ in roads] + [world.homes[n][0].buffer(3) for n in world.home_tree.query(wide)])
    tideline, slopes = tideline.simplify(.3), tideline.buffer(SLOPE)
    if sand.intersects(world.sands):
        # A mapped beach ends at its bluff, which keeps its own height.
        slopes, firm = slopes.intersection(sand), firm.union(world.land.intersection(square.buffer(200)).difference(sand))
    firm = firm.intersection(tideline.buffer(2 * SLOPE)).simplify(.3)
    sh.prepare(slopes)

    def height(x, y):
        z = f.stand(x, y, grid.ground(x, y), grid.base(x, y))
        if tideline.is_empty:
            return z
        z, x, y = np.array(z, "f8"), np.asarray(x, "f8"), np.asarray(y, "f8")
        low = sh.contains_xy(slopes, x, y)
        if not low.any():
            return z
        spots = sh.points(x[low], y[low])
        out = sh.distance(spots, tideline)
        slope = np.minimum(SLOPE, out + sh.distance(spots, firm)) if not firm.is_empty else SLOPE
        # Gentle at the water, then up to the level ground.
        t = (1 - np.clip(out / np.maximum(slope, .1), 0, 1)) ** 1.6
        z[low] = z[low] * (1 - t) + TIDE * t
        return z
    homes = [world.homes[k] for k in world.home_tree.query(square)]
    homes = [h for h in homes if square.contains(h[0].centroid)]
    found = [b for b in (newer(buildings.build(q, buildings.seed(q), grid, world.street(q), world.tall.get(n), world.shared(q)), q, n, grid, world.tall.get(n), world.new.get(n), n in world.rising) for q, n in homes) if b]
    halls = [q for q, n in homes if n in world.hangars]
    found = [buildings.whole(b) if any(q.contains(sh.Point(b["middle"])) for q in halls) else b for b in found]
    found = [light(b) if any(sh.box(*k).contains(b["outline"].centroid) for k in f.LIGHT) else b for b in found]
    if hill:
        # The bridge itself is in the scan above the end of the island, and a wall is no house.
        found = [yerba.white(b) for b in found if not yerba.TIP.contains(b["outline"].centroid) and b["outline"].area > b["outline"].length]
    ashore = world.land.union(piers).buffer(4)
    sh.prepare(ashore)
    # The map has the Bay Bridge's own towers as buildings.
    span = sh.LineString(np.array(f.BRIDGE) * f.SCALE).buffer(15, cap_style="flat")
    found = [b for b in found if b["top"] < 40 or not span.contains(b["outline"].centroid)]
    tower = sh.Point(np.array(f.COIT) * f.SCALE).buffer(14)
    # The control tower is drawn by hand.
    found = [b for b in found if b["outline"].area > 500 or b["outline"].distance(sh.Point(np.array(airport.TOWER) * f.SCALE)) > 1]
    # The middle of a shed on two piers is over the water.
    found = [b for b in found if (ashore.contains(b["outline"].centroid) or ashore.intersection(b["outline"]).area > .5 * b["outline"].area) and not tower.contains(b["outline"].centroid)]

    found = [simple.of(b, world.told.of(b)[0]) for b in found]
    found = [b for b in map(high.fit, found) if b]
    # A statue or a post is no building.
    found = [b for b in found if b["outline"].area > 12 or b["top"] < 6]
    found = homefronts.mark(found, f.bounds(i, j))  # last, so that a front finds the wall as it will be drawn
    asphalt = sh.union_all([l.buffer(w / 2, quad_segs=3, cap_style="flat" if w < 5 else "round") for l, w, *_ in roads])
    asphalt = asphalt.buffer(1.5, quad_segs=2).buffer(-1.5, quad_segs=2).simplify(.3)
    lots = [world.told.lots[n] for n in world.told.lot_tree.query(wide)]
    # Streets cross narrow water on a low slab.
    slab = sh.union_all([asphalt.intersection(world.lakes), *near(world.spans)]).difference(world.land).intersection(here).buffer(0)
    # The map's own ground in a kept place gets the same streets, lots and colors as the land around it.
    kept_ground = [(solid(q.intersection(square)), h) for q, h in f.lawns() if q.intersects(square)]
    # Its shore gets a new wall too: the old one is in long pieces, and those that reach past the kept place are gone.
    inland = sh.union_all([world.keep.boundary.buffer(.6), world.land.difference(world.keep).buffer(.5)])
    kept_shores = [(sh.intersection(q.buffer(.2).buffer(-.1).boundary, square.buffer(-.3)).difference(inland).difference(
        sh.union_all([o for o, _ in kept_ground if o is not q]).buffer(.5)), h) for q, h in kept_ground]
    kept_kinds = ((STREET, asphalt), (LOT, sh.union_all(lots)), (PARK, sh.union_all(near(world.parks))))
    strips = world.air.runway.union(world.air.taxiway).intersection(wide)
    asphalt = asphalt.intersection(land).difference(strips)
    walk = sh.union_all([l.buffer(w / 2 + 3.6, quad_segs=3) for l, w, kind, _ in roads if w > 5 and not kind.startswith("motorway")])
    walk = walk.simplify(.3).intersection(land).difference(asphalt).difference(world.air.paved.intersection(wide))
    # A pier that the shore holds is paved too, but for its parks.
    quays = sh.union_all(near(world.piers + world.twice)).intersection(wide).difference(sh.union_all(near(world.parks)))
    lot = sh.union_all([*lots, quays]).simplify(.5).intersection(land).difference(asphalt).difference(walk)
    # A park still to be built over old pavement looks like the pavement.
    green = [q for q in near(world.parks) if q.area < 2e4 or not paved_over(grid, q.intersection(wide))]
    park = solid(sh.union_all(green).intersection(land).difference(asphalt).difference(walk).simplify(.5)).difference(solid(lot), grid_size=.01)
    rest = solid(sh.difference(solid(land, .001), sh.union_all([solid(q, .001) for q in (asphalt, walk, park, lot)], grid_size=.001), grid_size=.001), .001)
    # Yards are small and near houses. Open land has softer, larger shapes.
    yards = sh.union_all([world.homes[n][0].centroid.buffer(22, quad_segs=3) for n in world.home_tree.query(wide)])
    lawn = solid(seen(grid, wide.bounds, "yard").intersection(yards)).intersection(rest, grid_size=.01)
    open_land = solid(sh.union_all([solid(park), solid(rest)], grid_size=.01).difference(yards))
    beach = solid(sand.intersection(open_land, grid_size=.01))
    park, rest = solid(park).difference(beach, grid_size=.01), solid(rest).difference(sh.union_all([solid(lawn), beach]), grid_size=.01)
    # No ground lies under a road in a cutting, or over the floor of a landmark that brings its own.
    holes = sh.union_all([q.hole for q in world.marks if q.hole])
    ramps = high.ramps(wide).union(holes)
    paved = asphalt
    asphalt, walk, park, lot, lawn, beach, rest = (q.difference(ramps) for q in (asphalt, walk, park, lot, lawn, beach, rest))
    # A beach's path, the grass between it and the street, and the sand the waves reach.
    trail = both(sh.union_all([l.buffer(1.7, cap_style="flat") for l in near(world.trails)]), both(beach.buffer(6), land))
    trail = minus(trail, asphalt, walk, lot)
    park, lawn, rest = (minus(q, trail) for q in (park, lawn, rest))
    dunes = minus(both(sh.union_all([walk.buffer(9), trail.buffer(4)]), beach), trail, tideline.buffer(20))
    wet = minus(both(tideline.buffer(8), beach), trail)
    dry = minus(beach, trail, dunes, wet)

    ponds = sh.union_all([sh.Point(), *near(world.ponds)]).intersection(wide)
    if not ponds.is_empty:
        ponds = minus(both(ponds, land), asphalt, walk, ramps, *[b["outline"].buffer(2) for b in found])
        park, lawn, rest, lot, beach = (minus(q, ponds) for q in (park, lawn, rest, lot, beach))
    ponds = solid(ponds)
    rails = sh.union_all([sh.Point(), *(q.buffer(TRACK, cap_style="flat") for q in near(world.rails))]).buffer(1.2).buffer(-1.2)
    if not rails.is_empty:
        rails = minus(both(rails, land), asphalt, ramps, ponds)
        park, lawn, rest, lot, beach, walk = (minus(q, rails) for q in (park, lawn, rest, lot, beach, walk))
    rails = solid(rails)

    def bare(area, rough):
        """The ground beside the streets and parks, in the colors the photo has."""
        left = solid(area)
        if left.intersects(yerba.HILL):
            for color, shape in yerba.patches(grid, land, [h[0] for h in homes], rough):
                yield color, solid(sh.intersection(left, shape, grid_size=.01))
                left = solid(sh.difference(left, shape, grid_size=.01))
        field = left.intersects(airfield.FIELD)
        for color, shape in airfield.PARTS if field else ():
            yield color, solid(sh.intersection(left, shape, grid_size=.01))
            left = solid(sh.difference(left, shape, grid_size=.01))
        for color, shape in world.air.parts if left.intersects(world.air.paved) else ():
            yield color, solid(sh.intersection(left, shape, grid_size=.01))
            left = solid(sh.difference(left, shape, grid_size=.01))
        for color, shape in ground.patches(grid, rough):
            shape = solid(shape)
            yield color, solid(sh.intersection(left, shape, grid_size=.01))
            left = solid(sh.difference(left, shape, grid_size=.01))
        if field:
            yield ground.DRY, solid(sh.intersection(left, airfield.FIELD, grid_size=.01))
            left = solid(sh.difference(left, airfield.FIELD, grid_size=.01))
        if left.intersects(world.fields):
            yield ground.DRY, solid(sh.intersection(left, world.fields, grid_size=.01))
            left = solid(sh.difference(left, world.fields, grid_size=.01))
        yield GROUND, left
    origin = ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
    k = f.TALL / f.SCALE

    def drape(m, shape, color, least=30):
        x0, y0, x1, y1 = box
        for q in split(shape, (x0 - .2, y0 - .2, x1 + .2, y1 + .2), height, least):
            m.flat(q, height, color)

    def tint(m, rough):
        for left, high_ in kept_ground:
            def lift(x, y, at=high_):
                return at(x, y) + .06 * k
            for color, shape in kept_kinds:
                m.flat(solid(sh.intersection(left, solid(shape), grid_size=.01)), lift, color)
                left = solid(sh.difference(left, solid(shape), grid_size=.01))
            for color, shape in bare(left, rough):
                m.flat(shape, lift, color)

        for edge, high_ in kept_shores:
            for line in sh.get_parts(sh.line_merge(edge) if edge.geom_type.startswith("Multi") else edge):
                if line.geom_type == "LineString" and line.length > 1:
                    p = np.asarray(line.coords)
                    m.fence(p, 0, high_(*p.T), BANK)

    def shore(m, step=0):
        """The bank down to the water, and the piers with their decks."""
        edge = world.land.boundary.intersection(square.buffer(-.01)).difference(world.keep)
        for line in sh.get_parts(sh.line_merge(edge) if edge.geom_type.startswith("Multi") else edge):
            if line.geom_type == "LineString" and line.length > 1:
                p = np.asarray(line.simplify(step).coords)
                m.fence(p, -.0002, height(*p.T), BANK)
        for q in sh.get_parts(piers):
            if q.geom_type != "Polygon" or q.area < (400 if step else 4):
                continue
            q = q.simplify(max(step, .3))
            m.walls(q, f.FLAT - 1.2 * k, f.FLAT, BANK)
            m.flat(q, f.FLAT, DOCK)
        # A marina's docks float. From afar only their long walkways show.
        docks = sh.union_all([q for q, long in world.docks if long or not step])
        for q in sh.get_parts(docks.intersection(square).difference(world.land).difference(piers)):
            if q.geom_type == "Polygon" and q.area > 2:
                m.walls(q, -.0001, .8 * k, BANK)
                m.flat(q, .8 * k, DOCK)
        for q in sh.get_parts(slab):
            if q.geom_type == "Polygon" and q.area > 4:
                m.walls(q, f.FLAT - 1.2 * k, f.FLAT, BANK)
                m.flat(q, f.FLAT, STREET)
        for bridge in f.CROSSINGS.values():
            if square.contains(sh.Point(np.array(crossings.middle(bridge)) * f.SCALE)):
                crossings.draw(m, bridge)

    def under(m):
        """A sheet just below the ground, which shows through where two of its pieces don't quite meet."""
        # Its pieces are up to 60 m wide, so over a cutting or a hollow it lies as low as the ground gets around there.
        x, y = np.meshgrid(np.arange(box[0] - 10, box[2] + 11, 10), np.arange(box[1] - 10, box[3] + 11, 10))
        low = nd.minimum_filter(height(x.ravel(), y.ravel()).reshape(x.shape), 11, mode="nearest")

        def deep(x, y):
            spot = [(np.asarray(y) - box[1]) / 10 + 1, (np.asarray(x) - box[0]) / 10 + 1]
            return np.minimum(nd.map_coordinates(low, spot, order=1, mode="nearest"), height(x, y))
        steep = sh.box(*(v * f.SCALE for v in f.HILL)).intersects(square)
        for q in split(land.simplify(1).intersection(square).difference(sand.buffer(1)).difference(holes), box, height, 20 if steep else 60):
            m.flat(q, lambda x, y: deep(x, y) - (8 if steep else 2) * k, ground.GRASS if steep else GROUND)
        for q in split(sand.intersection(land).intersection(square), box, height, 10):
            m.flat(q, lambda x, y: height(x, y) - k, SAND)

    def skirt(m, step=0):
        """Closes the gap to the land around, which may lie lower."""
        if land.is_empty:
            return
        for line in sh.get_parts(land.boundary.difference(world.land.boundary.buffer(.5)).simplify(step)):
            if line.length > 1:
                p = sh.segmentize(line, 30)
                p = np.asarray(p.coords)
                m.fence(p, 0, height(*p.T) - .1 * k, GROUND)

    def coit(m):
        x, y = np.array(f.COIT) * f.SCALE
        foot = float(height(np.array([x]), np.array([y]))[0])
        spot = sh.Point(x, y)
        pale = "fffcf0"
        m.walls(spot.buffer(10, quad_segs=1), foot - 3 * k, foot + 8 * k, pale)
        m.flat(spot.buffer(10, quad_segs=1), foot + 8 * k, pale)
        ribs = sh.Polygon([(x + r * math.cos(a), y + r * math.sin(a)) for n in range(32)
                           for r, a in [((5.4, 5.0)[n % 2], n * math.pi / 16)]])
        m.walls(ribs, foot + 8 * k, foot + 53 * k, pale)
        for low, high, r, color in ((53, 54, 5.6, pale), (54, 60, 4.7, "545d68"), (60, 61.5, 5.6, pale), (61.5, 64, 4.2, pale)):
            m.walls(spot.buffer(r, quad_segs=6), foot + low * k, foot + high * k, color)
            m.flat(spot.buffer(r, quad_segs=6), foot + high * k, pale)
        for n in range(16):
            a = n * math.pi / 8
            post = sh.Point(x + 5.1 * math.cos(a), y + 5.1 * math.sin(a)).buffer(.55, quad_segs=1)
            m.walls(post, foot + 54 * k, foot + 60 * k, pale)

    near_ = Mesh()
    for color, shape in ((STREET, asphalt), (LOT, lot), (PATH, walk), (PARK, park), (ground.GRASS, lawn), (POND, ponds), (RAILS, rails), (PATH, trail), (ground.DRY, dunes), (WET, wet), (SAND, dry), *bare(rest, 1)):
        drape(near_, shape, color, 8 if color in (WET, SAND) else 30)
    under(near_)
    shore(near_)
    skirt(near_)
    tint(near_, 1)
    if square.contains(tower.centroid):
        coit(near_)

    def bar(a, b, half, color):
        d = b - a
        n = np.array([-d[1], d[0]]) / (np.hypot(*d) or 1) * half
        v = np.array([a - n, b - n, b + n, a - n, b + n, a + n])
        near_.tri(np.column_stack([v, height(*v.T) + .25 * k]), color)
    painted = land.difference(holes)
    sh.prepare(painted)
    street_ = asphalt.buffer(-.2)
    walks = [q for line in near(world.crossings) if line.length < 60 for q in sh.get_parts(line.intersection(street_)) if q.geom_type == "LineString" and q.length > 4]
    meets = [c for c in world.corners if square.buffer(60).contains(sh.Point(c.at))]
    for line in walks:
        if square.contains(line.centroid):
            for t in np.arange(.5, line.length - .8, 1.3):
                a, b = (np.array(line.interpolate(v).coords[0]) for v in (t, min(line.length, t + .6)))
                if painted.contains(sh.LineString([a, b])):
                    bar(a, b, 1.5, WHITE)
    # Lane lines end where the streets meet, at a crosswalk and at the line to stop at.
    ends = [q for c in meets for q in c.lines(walks)]
    free = sh.union_all([*(c.zone() for c in meets), *(q.buffer(2.6) for q in walks), *(sh.LineString(q).buffer(.8) for q in ends)])
    for a, b in ends:
        line = sh.LineString([a, b]).intersection(street_)
        if line.geom_type == "LineString" and line.length > 1.5 and square.contains(line.centroid) and painted.contains(line):
            bar(*np.array(line.coords)[[0, -1]], .25, WHITE)
    for line, _, kind, oneway in roads:
        if kind not in LINED:
            continue
        for piece in sh.get_parts(line.difference(free)):
            for t in np.arange(0, piece.length - 1, 9):
                a, b = (np.array(piece.interpolate(v).coords[0]) for v in (t, min(t + 9, piece.length)))
                spot = sh.Point((a + b) / 2)
                if not square.contains(spot) or not painted.contains(sh.LineString([a, b])):
                    continue
                d = corners.unit(b - a)
                n = corners.left(d)
                way, on, back, turn = next((world.lanes[m] for m in world.lane_tree.query_nearest(spot, max_distance=5)), (piece, 1, 0 if oneway else 1, 0))
                at = way.project(spot)
                if np.subtract(way.interpolate(at + 1).coords[0], way.interpolate(max(0, at - 1)).coords[0]) @ d < 0:
                    on, back = back, on
                # From the left curb lane to the right one: those that come, the one to turn from, those that go.
                edge = (on + back + turn) * LANE / 2
                middle = edge - back * LANE, edge - (back + turn) * LANE
                yellow = [] if oneway else middle if turn else (middle[0] - .2, middle[0] + .2)
                for o in yellow:
                    bar(a + n * o, b + n * o, .09, YELLOW)
                for m in range(1, on + back + turn):
                    o = edge - m * LANE
                    if t + 4 < piece.length and min((abs(o - v) for v in yellow), default=9) > .5:
                        bar(a + n * o, a + n * o + d * 3, .1, WHITE)
    drivable = asphalt.buffer(.35)
    sh.prepare(drivable)
    signs = [(corners.signal, p, d, c, (wide,)) for c in meets for p, d, wide in c.signals()] + [(corners.stop, p, d, c, ()) for c in meets for p, d in c.stops()]
    for draw, p, d, c, more in signs:
        spot = corners.ashore(p, c.at, drivable)
        if spot is None:
            continue
        if square.contains(sh.Point(spot)) and painted.buffer(3).contains(sh.Point(spot)):
            draw(near_, spot, float(height(*spot.reshape(2, 1))[0]), d, *more, k)
    for q, color in world.air.near(square):
        q = q[[0, 1, 2, 0, 2, 3]]
        near_.tri(np.column_stack([q, height(*q.T) + .25 * k]), color)
    for line in world.air.bridges:
        if square.contains(line.centroid):
            airport.bridge(near_, line, float(height(*np.array(line.centroid.coords).T)[0]), k)
    # Where the scan has something tall that is a building or a highway.
    side = grid.data["ground"].shape[0]
    place = Affine(f.CELL, 0, grid.x, 0, f.CELL, grid.y)
    around = world.home_tree.query(square.buffer(f.EDGE))
    built = rasterize([world.homes[n][0].buffer(1.5) for n in around] or [sh.Point(0, 0).buffer(.1)], (side, side), transform=place).astype(bool)
    decks = [w["area"].buffer(4) for w in high.ways if w["area"].intersects(wide)] + [
        q for q in sh.get_parts(world.air.paved.intersection(wide)) if q.geom_type == "Polygon"]
    if decks:
        built |= rasterize(decks, (side, side), transform=place).astype(bool)
    # What stands between a highway's lanes is no container, and a smooth top wider than 7 m is an unmapped roof, no tree.
    lanes_ = sh.union_all([w["area"].buffer(12) for w in high.ways if w["area"].intersects(wide)])
    boxes = [q for q in containers.stacks(grid, world.port.intersection(land).difference(paved).difference(lanes_).difference(high.raised(wide, 24)), built) if square.contains(q[0].centroid)]
    for b in found:
        if webster.draw(near_, b):
            b["shopfront"] = True
            continue
        buildings.draw(near_, b)
        homefronts.draw(near_, b)
    def stack(m):
        for q, tall, color in boxes:
            foot = float(np.median(height(*np.array(q.exterior.coords).T)))
            m.walls(q, foot, foot + tall * k, color)
            m.flat(q, foot + tall * k, color)
    stack(near_)
    control = sh.Point(np.array(airport.TOWER) * f.SCALE)
    if square.contains(control):
        airport.tower(near_, float(height(*np.array(control.coords).T)[0]), k)
    high.draw(near_, here, paved)
    port = [(at, out, float(height(*np.array([at]).T)[0]), up) for at, out, up in cranes.beside(square, world.land.union(piers).buffer(0), world.sea)]
    for spot in port:
        cranes.draw(near_, *spot, False)
    marks = [k for k in world.marks if square.contains(sh.Point(k.x, k.y))]
    for mark in marks:
        mark.draw(near_, height, False)

    # From afar every building stands by itself, on simpler ground. The blocks are made from a model with low buildings joined into masses.
    def afar(joined):
        far = Mesh()
        lanes = solid(sh.union_all([asphalt, lot]).simplify(1.5))
        far_land = land.difference(ramps)
        for color, shape in ((STREET, lanes), (PARK, minus(park.simplify(2), lanes, ramps)), (POND, minus(ponds.simplify(1.5), lanes)), (RAILS, minus(rails.simplify(1), lanes)),
                             (SAND, minus(beach.simplify(2), lanes)),
                             *bare(minus(far_land, lanes, park.simplify(2), beach.simplify(2), ponds.simplify(1.5), rails.simplify(1)), 4)):
            drape(far, shape, color, 20 if color == SAND else 60)
        under(far)
        shore(far, 3)
        skirt(far, 1)
        tint(far, 4)
        if square.contains(tower.centroid):
            coit(far)
        if not joined:
            for b in found:
                if b["outline"].area > SHED:
                    buildings.simply(far, b)
        for low, top in ((0, 9), (9, 14), (14, 24)) if joined else ():
            group = [b for b in found if low < b["top"] <= top]
            if not group:
                continue
            mass = sh.union_all([b["outline"].buffer(4, join_style="mitre") for b in group]).buffer(-4, join_style="mitre")
            mass = solid(sh.make_valid(mass)).difference(solid(sh.make_valid(paved))).simplify(3)
            tree = sh.STRtree([b["outline"].centroid for b in group])
            for q in sh.get_parts(mass):
                inside = tree.query(q, predicate="contains") if q.area > 150 else ()
                if not len(inside):
                    continue
                q = sh.Polygon(q.exterior, [r for r in q.interiors if sh.Polygon(r).area > 900])
                tall = np.average([group[n]["top"] for n in inside], weights=[group[n]["outline"].area for n in inside])
                foot = np.median(height(*np.array([group[n]["middle"] for n in inside]).T))
                far.walls(q, foot - 2 * k, foot + tall * k, buildings.HOUSES[(len(inside) * 7 + int(q.area)) % len(buildings.HOUSES)])
                roofs = sorted((r["roof"] if "roof" in r else r["parts"][-1][3] for r in (group[n] for n in inside)), key=lambda c: sum(paint(c)))
                far.flat(q, foot + tall * k, roofs[len(roofs) // 2])
        for b in found:
            if joined and b["top"] > 24:
                buildings.draw(far, b, True)
        stack(far)
        if square.contains(control):
            airport.tower(far, float(height(*np.array(control.coords).T)[0]), k)
        high.draw(far, here, paved, True)
        for spot in port:
            cranes.draw(far, *spot, True)
        for mark in marks:
            mark.draw(far, height, True)
        return far

    # Trees stand where the scan has something tall that is no building.
    # The building that a landmark takes the place of is still in the scan, and would hide the trees beside it.
    if old := [q.buffer(1.5) for q in world.redrawn if q.intersects(wide)]:
        built = built | rasterize(old, (side, side), transform=place).astype(bool)
    crown = np.where(built, 0, grid.data["high"] - grid.data["ground"])
    # A thin scan leaves holes between the leaves.
    full = nd.grey_closing(crown, 5)
    if (crown > 3.4).sum() < .8 * (full > 3.4).sum():
        crown = np.where(built, 0, full)
    smooth = nd.maximum_filter(crown, 5) - nd.minimum_filter(crown, 5) < .6
    crown[nd.binary_dilation(nd.binary_opening(smooth & (crown > 3), np.ones((15, 15))), np.ones((9, 9)))] = 0
    # Nor is a wide top that isn't green in the photo: a factory taken down since the scan.
    red, green, blue = np.moveaxis(nd.gaussian_filter(grid.data["photo"].astype("f4") / 255, (3, 3, 0)), -1, 0)
    gray = nd.binary_opening((crown[::2, ::2] > 4) & (2 * green - red - blue < .03) & (red + green + blue > (.75 if hill else .5)), np.ones((15, 15)))
    crown[nd.binary_dilation(gray, np.ones((15, 15))).repeat(2, 0).repeat(2, 1)] = 0
    crown = nd.gaussian_filter(nd.grey_opening(crown, 5), 1.5)
    row, col = np.nonzero((crown == nd.maximum_filter(crown, 11 if hill else 15)) & (crown > 3.4) & (crown < 60))
    x, y = grid.x + (col + .5) * f.CELL, grid.y + (row + .5) * f.CELL
    clear = land.difference(airfield.PAVED).difference(paved.buffer(-3)).difference(tower).difference(world.way).difference(world.port)
    clear = clear.difference(sh.union_all([k.site.buffer(1) for k in world.marks]))
    clear = clear.difference(high.raised(wide))
    stands = sh.contains_xy(clear, x, y) & ~sh.contains_xy(ponds, x, y)
    red_, green_, blue_ = grid.color(x, y).T
    stands &= (crown[row, col] < 32) | (2 * green_ - red_ - blue_ > .03) & (red_ + green_ + blue_ < 1.3)
    # Lamp posts and trucks stand in works, and few trees.
    red, green, blue = grid.color(x, y).T
    stands &= (2 * green - red - blue > .06) | ~sh.contains_xy(world.works, x, y)
    # Nor is most of what the scan has between two raised roads.
    stands &= (2 * green - red - blue > .1) | ~sh.contains_xy(high.raised(wide, 16), x, y)
    for a, b, c, d in np.array(f.GONE) * f.SCALE:
        stands &= (2 * green - red - blue > .06) | (x < a) | (y < b) | (x > c) | (y > d)
    nodes, trees = [{"mesh": 0, "name": "tile"}], []
    x, y, tops = x[stands], y[stands], crown[row, col][stands]
    # A crown may reach over the street, but its trunk stands beside it.
    curb = drivable.boundary
    for n in np.flatnonzero(sh.contains_xy(drivable, x, y)):
        q = np.array(curb.interpolate(curb.project(sh.Point(x[n], y[n]))).coords[0])
        x[n], y[n] = q + corners.unit(q - (x[n], y[n])) * .6
    rng = np.random.default_rng(abs(i) * 100 + abs(j))
    for x_, y_, foot, t in zip(x, y, height(x, y) if len(x) else (), tops):
        t = float(t) * 1.1
        across = float(np.clip(t * rng.uniform(.62, .85), 2.8, 15 if hill else 10))
        kind = int(rng.integers(len(TREES)))
        trees.append((x_, y_, float(foot), t, across, kind))
        across /= f.SCALE
        turn = rng.uniform(0, math.pi)
        nodes.append({"mesh": 1 + kind, "rotation": [0, math.sin(turn), 0, math.cos(turn)],
                      "translation": [(x_ - origin[0]) / f.SCALE, float(foot), -(y_ - origin[1]) / f.SCALE],
                      "scale": [across / CROWN, t * k / CROWN, across / CROWN]})
    crowns = []
    for n, color in enumerate(TREES):
        p, normal, index = blob(n)
        shades = np.tile(np.array(paint(color), "f4"), (len(p), 1))
        shades[-8:] = paint(TRUNK)
        crowns.append((p, normal, shades, index))
    used = sorted({n["mesh"] for n in nodes[1:]})
    for n in nodes[1:]:
        n["mesh"] = 1 + used.index(n["mesh"])
    name = f"{area}-{i}-{j}"
    out = Path(out)
    glb(out / f"{name}.near.glb", [near_.arrays(origin)] + [crowns[u - 1] for u in used], nodes)
    far = afar(False)
    glb(out / f"{name}.far.glb", [far.arrays(origin)], [{"mesh": 0, "name": "tile"}])
    glb(out / f"{name}.mass.glb", [afar(True).arrays(origin)], [{"mesh": 0, "name": "tile"}])
    cells, kinds, spaces = close.build(world, grid, box, found, roads, land, lots, height, trees, abs(i) * 100 + abs(j))
    count = [cell.save(out / f"{name}.close{n}.glb") for n, cell in enumerate(cells)]
    # Where cars park, in metres of the table, and which way they face. No model has them.
    (out / "spaces").mkdir(exist_ok=True)
    (out / f"spaces/{name}.json").write_text(json.dumps([[round(x / f.SCALE, 7), round(-y / f.SCALE, 7), round(turn, 2)] for x, y, turn in spaces]))
    # What the tile replaces on the map: its land and piers, and the water beside them, less what stays.
    # Narrow channels go with the land around them, and so does the old approach to the bridge.
    old = sh.LineString(np.array([f.OLD, f.BRIDGE[0]]) * f.SCALE).buffer((f.BRIDGE_HALF + .0004) * f.SCALE, cap_style="flat")
    # A square beside it with next to no land has no tile, so a strip of the old shore there goes with this one.
    west, south, east, north = f.AREAS[area]["box"]
    dry = sh.union_all([world.whole, world.beyond, *world.piers])
    wide = sh.union_all([square] + [q for q in (sh.box(*f.bounds(m, n)) for m in range(max(west, i - 1), min(east, i + 2))
                                                for n in range(max(south, j - 1), min(north, j + 2)))
                                    if dry.intersection(q).area < 200])
    before = affinity.scale(f.shown(*(v / f.SCALE for v in wide.bounds)), f.SCALE, f.SCALE, origin=(0, 0)).buffer(2)
    cut = wide.difference(world.keep).intersection(
        sh.union_all([before, world.land.union(piers).buffer(110 if hill else 60).buffer(-35).simplify(1), world.lakes, old, tideline.buffer(200),
                      sh.box(*(v * f.SCALE for v in f.OLD_SHORE))]))
    # The wide old roads go further than the land does: beside the outline's highway, and beside each bridge that the tile draws.
    spans = [w["line"].intersection(world.sea).buffer(w["wide"] / 2 + OLD) for w in high.ways
             if area != "ti" and w["area"].intersects(square) and "bay" not in w and w["line"].intersection(world.sea).length > 15]
    over = sh.LineString(np.array(f.BRIDGE) * f.SCALE).buffer(200)
    aside = wide.difference(f.kept()).intersection(sh.union_all([world.old, *spans])).difference(over)

    def rings(q):
        return [[[round(v / f.SCALE, 6) for v in p] for p in r.coords] for q in sh.get_parts(q) if q.geom_type == "Polygon"
                for r in (q.exterior, *q.interiors)]
    lands = [[[round(v / f.SCALE, 6) for v in p] for p in q.exterior.coords] for q in sh.get_parts(land.union(piers))
             if q.geom_type == "Polygon"]
    middle = [origin[0] / f.SCALE, -origin[1] / f.SCALE]
    (out / f"{name}.json").write_text(json.dumps(dict(name=name, at=middle, tall=max([b["top"] for b in found] or [0]) * k, cut=rings(cut), roads=rings(aside), land=lands)))
    print(name, len(homes), "outlines", len(found), "built", sum(b["kind"] != "flat" for b in found), "pitched",
          sum(b.get("even", False) for b in found), "squared", len(nodes) - 1, "trees",
          sum(map(len, near_.p)) // 3, "near", sum(map(len, far.p)) // 3, "far", count, "close triangles", kinds, flush=True)


if __name__ == "__main__":
    data, cache, out, area = sys.argv[1:5]
    region = Region(cache, area)
    f.INLAND.append(wkt.loads((Path(data) / "inland.wkt").read_text()))
    sh.prepare(f.INLAND)
    world = Area(data, area, Survey(cache, area))
    region.under = world.under
    high = Highways(world.high, region)
    region.grids = {}
    for spot in sys.argv[5:]:
        tile(world, high, cache, out, area, *map(int, spot.split(",")))
