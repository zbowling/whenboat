"""The areas, their tiles, and the way from real metres to the table."""
import math
from functools import cache
from pathlib import Path
import numpy as np, shapely as sh
from scipy import ndimage as nd

# The table of landscape.py. Its metres times 36,000 are real ones, x to the east and y to the north, within 0.2%.
LON, LAT, X, Y, SCALE = -122.35, 37.89, 2.44, 3.09, 36000
TALL = 1.25   # buildings, as in models.py
RELIEF = 1.65  # hills above LOW, as in coast.py
LOW = 8.0
BANK = .0003  # the level ground of bay.glb, in metres of the table
FLAT = .00012  # the tiles' own: 4 real metres above the water, as high as a ferry dock's shore

SIDE = .02    # a tile, in metres of the table: 720 real metres
EDGE = 130    # real metres read around a tile
CELL = .5

# Each area: the tiles from its south-west to its north-east corner, and the laser scans that cover it, with an
# `older` one for their holes. `land` holds a place
# on each piece of land to build, on the table, or it is the largest. `shore` is how many tiles inland it reaches, and
# `highway` the one it ends at in the east, so that no street of homes is cut in two.
AREAS = {
    "sf": dict(box=(-9, -19, -4, -12), scans=["CA_SanFrancisco_1_B23"]),
    "al": dict(box=(1, -23, 17, -14), older="ARRA-CA_SanFranCoast_2010", scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.20, -.36), (.152, -.378)]),
    "ti": dict(box=(-4, -14, 0, -8), scans=["CA_SanFrancisco_1_B23"], land=[(-.045, -.205)]),
    "ok": dict(box=(0, -23, 19, -9), older="ARRA-CA_SanFranCoast_2010", scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.20, -.26), (.245, -.333), (.271, -.449), (.332, -.449), (.369, -.447)], shore=3),
    "bf": dict(box=(8, -33, 23, -23), older="ARRA-CA_SanFranCoast_2010", scans=["CA_AlamedaCo_1_2021", "CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.30, -.52)],
               highway="I 880"),
}
# Land that is level, whatever heaps of earth stood on it the day it was scanned, on the table: west, south, east, north.
# Treasure Island, Alameda Point's old airfield, and the airport's south field inside its dike.
LEVEL = [(-.0720, -.2325, -.0150, -.1600), (.0300, -.3570, .0990, -.2950), (.2400, -.6000, .3400, -.5150),
         (.1630, -.3083, .1726, -.3020)]  # Alameda Landing's building site
# Where the scan has a factory that is gone from the map since, whose roofs would be trees: west, south, east, north.
GONE = [(.2950, -.3745, .3010, -.3630)]  # beside the Fruitvale bridge
# The inland sides of the tiles, where their ground eases down or up to the map's own, in real metres. make.py finds them.
INLAND = []
# Where the sand along the water is a beach, not a bare lot: west, south, east, north.
BEACHES = [(.1720, -.4460, .2720, -.3680)]  # Alameda's, from Crab Cove to Elsie Roemer


def table(lon, lat):
    """Real metres on the table's plane."""
    return (np.asarray(lon) - LON) * X * SCALE, (np.asarray(lat) - LAT) * Y * SCALE


def degrees(x, y):
    return x / SCALE / X + LON, y / SCALE / Y + LAT


def bounds(i, j, edge=0):
    s = SIDE * SCALE
    return i * s - edge, j * s - edge, (i + 1) * s + edge, (j + 1) * s + edge


def ease(x, y):
    """0 at the inland sides, 1 from 350 m of them."""
    if not INLAND:
        return np.ones(np.shape(x))
    t = np.clip(sh.distance(INLAND[0], sh.points(x, y)) / 350, 0, 1)
    return t * t * (3 - 2 * t)


@cache
def kept():
    """The places where the map keeps its own ground and models, in real metres."""
    def shape(k):
        if len(k) == 3:
            return sh.Point(k[0] * SCALE, k[1] * SCALE).buffer(k[2] * SCALE)
        return sh.box(*(v * SCALE for v in k)) if len(k) == 4 else sh.Polygon(np.array(k) * SCALE)
    return sh.union_all([shape(k) for k in KEEP] + [
        sh.LineString(np.array(q) * SCALE).buffer(deep * SCALE, single_sided=True) for *q, deep in QUAYS] + [
        sh.Point(np.array(q) * SCALE).buffer(95) for q in CRANES])


def joins(x, y):
    """1 where the tiles meet the map's own ground around a kept place, 0 from 70 m of it."""
    t = np.clip(1 - sh.distance(kept(), sh.points(x, y)) / 70, 0, 1)
    return t * t * (3 - 2 * t)


# Where the ground is the hill of coast.py, which holds the bridge's tunnel: Yerba Buena. The map's own bridge and ramps cross it.
HILL = (-.0540, -.2600, -.0190, -.2325)


STEP = .0002


@cache
def ours():
    """The triangles of bay.glb's ground: east, north and up. Bridges, ships and piers are too small to be land."""
    import crossings, split
    tri = next(t for name, t in split.layers(Path(__file__).parents[5] / "web/brand/bay/bay.glb") if name == "bay")
    thing = crossings.parts(tri)
    tri = np.stack([tri[..., 0], -tri[..., 2], tri[..., 1]], -1)
    a, b = tri[:, 1, :2] - tri[:, 0, :2], tri[:, 2, :2] - tri[:, 0, :2]
    return tri, np.bincount(thing, abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2)[thing] > 1e-4


@cache
def raster(west, south, east, north, island=False):
    """The height of bay.glb's ground over a box of the table, every STEP."""
    tri, land = ours()
    if island:
        import split
        land = split.island(np.stack([tri[..., 0], tri[..., 2], -tri[..., 1]], -1))
    tri = tri[land & (tri[..., 0].max(1) > west) & (tri[..., 0].min(1) < east) & (tri[..., 1].max(1) > south) & (tri[..., 1].min(1) < north)]
    out = np.zeros((round((north - south) / STEP) + 1, round((east - west) / STEP) + 1))
    for t in tri:
        low = np.maximum(np.floor((t[:, :2].min(0) - (west, south)) / STEP).astype(int), 0)
        top = np.ceil((t[:, :2].max(0) - (west, south)) / STEP).astype(int) + 1
        part = out[low[1]:top[1], low[0]:top[0]]
        y, x = np.mgrid[low[1]:low[1] + part.shape[0], low[0]:low[0] + part.shape[1]] * STEP
        x, y, (a, b, c) = x + west, y + south, t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
        inside = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        part[inside] = np.maximum(part[inside], (u * a[2] + v * b[2] + (1 - u - v) * c[2])[inside])
    return out


def look(box, x, y, island=False):
    spot = [(np.asarray(v) / SCALE - low) / STEP for v, low in ((y, box[1]), (x, box[0]))]
    return nd.map_coordinates(raster(*box, island), np.reshape(spot, (2, -1)), order=1, mode="nearest").reshape(np.shape(x))


def before(x, y):
    """The height of bay.glb's ground, at least the tiles' own."""
    x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
    out, side = np.full(x.shape, FLAT), SIDE * SCALE
    i, j = np.floor(x / side), np.floor(y / side)
    for a, b in {*zip(i.ravel().tolist(), j.ravel().tolist())}:
        here = (i == a) & (j == b)
        out[here] = np.maximum(look((a * SIDE - .001, b * SIDE - .001, (a + 1) * SIDE + .001, (b + 1) * SIDE + .001), x[here], y[here]), FLAT)
    return out


def on_hill(x, y):
    west, south, east, north = (v * SCALE for v in HILL)
    return (x > west) & (x < east) & (y > south) & (y < north)


def stand(x, y, z, base=None):
    """The table's height of ground z metres above the sea. Low ground is level, but for the banks and ramps that rise
    from `base`, the ground around them."""
    for west, south, east, north in LEVEL:
        inside = (x > west * SCALE) & (x < east * SCALE) & (y > south * SCALE) & (y < north * SCALE)
        z, base = np.where(inside, 0, z), base if base is None else np.where(inside, 0, base)
    new = ease(x, y)
    out = FLAT + np.maximum(z - LOW, 0) * RELIEF * new / SCALE
    old = np.maximum(1 - new, joins(x, y))
    if np.any(old > 0):
        out = out + old * np.where(old > 0, before(x, y) - FLAT, 0)
    here = on_hill(x, y)
    if np.any(here):
        old = look(HILL, x, y, True)
        t = np.clip((HILL[3] - np.asarray(y) / SCALE) / .003, 0, 1)
        return np.where(here, np.maximum(old * t + FLAT * (1 - t), FLAT), out)
    if base is None:
        return out
    up = np.minimum(z, LOW) - np.minimum(base, LOW)
    return out + up * np.clip((up - .6) / .8, 0, 1) * TALL / SCALE


def mercator(lon, lat):
    return lon * 111319.49079327358, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137


# Where the hand-built models of models.py stand, with the ground around them, on the table: west, south, east, north.
KEEP = [
    (-.1298, -.2940, -.1278, -.2921),  # Transamerica Pyramid
    (-.1155, -.3107, -.1135, -.3087),  # Salesforce Tower
    # The Ferry Building, its gates and Pier 14
    [(-0.1091, -0.2902), (-0.1053, -0.2947), (-0.1032, -0.2978), (-0.1021, -0.2973), (-0.1016, -0.2985), (-0.1012, -0.2985),
     (-0.0965, -0.2953), (-0.0970, -0.2947), (-0.0988, -0.2946), (-0.1002, -0.2908), (-0.1014, -0.2894), (-0.1048, -0.2871),
     (-0.1052, -0.2871), (-0.1089, -0.2897)],
    # Oracle Park and its docks
    [(-0.0962, -0.3409), (-0.0943, -0.3412), (-0.0928, -0.3432), (-0.0917, -0.3439), (-0.0917, -0.3452), (-0.0893, -0.3453),
     (-0.0893, -0.3469), (-0.0935, -0.3469), (-0.0937, -0.3464), (-0.0969, -0.3476), (-0.0986, -0.3472), (-0.0998, -0.3461),
     (-0.1005, -0.3446), (-0.0997, -0.3438), (-0.0974, -0.3414)],
    (-.0913, -.3773, .0022),           # Chase Center
    # Bohol Circle, its dock and the promenade
    [(0.1694, -0.3023), (0.1727, -0.3028), (0.1727, -0.3022), (0.1751, -0.3027), (0.1752, -0.3035), (0.1747, -0.3044),
     (0.1743, -0.3048), (0.1743, -0.3058), (0.1732, -0.3058), (0.1729, -0.3055), (0.1718, -0.3052), (0.1719, -0.3036),
     (0.1694, -0.3030)],
    (.1000, -.3530, .1040, -.3512), (.1180, -.3542, .1226, -.3500),  # Alameda Point's piers
    (.1228, -.3492, .1263, -.3480),    # Seaplane Lagoon
    (.1346, -.3073, .1380, -.3052),    # Main Street
    (.2235, -.4768, .2280, -.4738),    # Harbor Bay
    (.3649, -.4275, .0047), (.3589, -.4317, .0028),  # the Coliseum and its arena
    (-.0620, -.2310, -.0558, -.2262), (-.0558, -.2277, -.0547, -.2267),  # Treasure Island's ferry dock
]

# The port's berths whose cranes and containers models.py draws, by their quay and how far they reach inland, and the cranes of
# coast.py by themselves.
QUAYS = [((.0609, -.2820), (.0987, -.2943), .0105), ((.1028, -.2937), (.1232, -.2960), .0059), ((.1232, -.2960), (.1330, -.2954), .0072)]
CRANES = [(.0331, -.2505), (.0189, -.2602), (.0827, -.2281), (.0895, -.2195), (.0647, -.2475), (.0776, -.2345), (.0546, -.2462),
          (.0268, -.2547), (.1520, -.2933), (.1583, -.2936), (.1615, -.2937)]

# Ships of models.py at a generated pier, by their middle and heading. They stay.
SHIPS = [(-.13873, -.25129, 1.628)]
SHIP = .0032, .0006  # half the length and width of the space around a ship

# The Bay Bridge of models.py hangs over the shore from the first of these on. The highway on the hill gives
# way to bridge.py's model BLOCK metres past SHORE, at the height BLOCK_TOP. The map's old approach starts at OLD.
BRIDGE = (-.0940, -.3150), (-.0410, -.2520)
SHORE, OLD = (-.1021, -.3231), (-.1095, -.3305)
BRIDGE_HALF = .0018
OLD_SHORE = .0500, -.2110, .0760, -.2000  # the map's own land is wider here, north of the highway
LANDING = .0542  # how far east the bridge reaches the ground in Oakland
BLOCK, BLOCK_TOP, PIER_TOP = 122, .00178, .00203  # the last is its road's height at the first pier
# The estuary's bridges, by their streets, each by the ends of its model, how far the model reaches to its right and left, how
# much of its width is left at the road's real one, and the road's middle from the foot of one ramp to the other.
CROSSINGS = {
    "Park Street Bridge": dict(ends=((.2755, -.3676), (.2782, -.3635)), reach=(.0017, .0017), across=.58,
                               path=((.27498, -.36839), (.27872, -.36271))),
    "Fruitvale Avenue": dict(ends=((.2909, -.37595), (.29345, -.37213)), reach=(.0008, .0021), across=.56,
                             path=((.29044, -.37661), (.29152, -.37494), (.29283, -.37285), (.29391, -.37120))),
    "High Street": dict(ends=((.30321, -.38973), (.30672, -.38578)), reach=(.0017, .0017), across=.58,
                        path=((.30285, -.39014), (.30401, -.38884), (.30597, -.38666), (.30697, -.38551))),
    # The road to Coast Guard Island, which bends too much for its model: a deck this wide in metres, on bents.
    "Dennison Street": dict(ends=((.25253, -.33914), (.26165, -.3420)), reach=(.0022, .0022), wide=10.5, path=(
        (.25312, -.33949), (.25359, -.33984), (.25409, -.34019), (.25462, -.34053), (.25520, -.34086), (.25581, -.34116),
        (.25639, -.34140), (.25704, -.34162), (.25762, -.34178), (.25831, -.34193), (.25891, -.34202), (.25954, -.34209), (.26016, -.34210))),
    "Bay Farm Island Bridge": dict(ends=((.2777, -.43148), (.27732, -.44035)), reach=(.0014, .0025), across=.56, path=(
        (.27772, -.43134), (.27770, -.43261), (.27756, -.43459), (.27748, -.43561), (.27731, -.43806), (.27732, -.43857),
        (.27737, -.43906), (.27748, -.43960), (.27768, -.44015), (.27790, -.44069), (.27816, -.44105))),
}
# OpenStreetMap numbers its outlines in order. Those from this number on were drawn after an area's scan, so where the scan has bare
# ground, the building is new. Its height is mapped, or comes from its kind and size.
DRAWN = dict(sf=1130e6, ti=1130e6, al=930e6, ok=930e6, bf=930e6)
# Heights from the floors seen in the aerial photos of 2026, for new buildings mapped without one: west, south, east and north in real
# metres, and the height. The first that holds the building counts.
NEW = [
    (6100, -11150, 6255, -10985, 14.2),   # the flats along 5th Street at Alameda Landing
    (6105, -10975, 6200, -10955, 4.),     # the small house at its waterfront
    (5985, -11060, 6025, -11005, 9.),     # its detached homes
    (6038, -11080, 6085, -11060, 9.), (6035, -11000, 6090, -10975, 9.),
    (5870, -11085, 6200, -10890, 10.8),   # its rows of homes
    (4900, -12220, 5010, -12080, 13.2),   # two blocks at Alameda Point
    (6020, -11830, 6130, -11720, 3.8),    # classrooms beside the running track
    (-4010, -13400, -3940, -13320, 16.),  # the school at Mission Bay
    (-6110, -12480, -6070, -12450, 25.),  # the Kelsey Civic Center
]
# Neighborhoods built since 2020, all light walls and white or gray roofs: west, south, east and north in real metres.
LIGHT = [(5870, -11090, 6275, -10890), (6135, -11170, 6250, -11090)]  # Alameda Landing
# Mapped as new, but the photos show none.
NONE = [(8812, -8908), (11670, -11418), (11744, -13699), (-4473, -13436)]
COIT = (-.1362, -.2707)
