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
BANK = .0003  # the level ground, in metres of the table

SIDE = .02    # a tile, in metres of the table: 720 real metres
EDGE = 130    # real metres read around a tile
CELL = .5

# Each area: the tiles from its south-west to its north-east corner, and the laser scans that cover it. `land` holds a place
# on each piece of land to build, on the table, or it is the largest. `shore` is how many tiles inland it reaches.
AREAS = {
    "sf": dict(box=(-9, -19, -4, -12), scans=["CA_SanFrancisco_1_B23"]),
    "al": dict(box=(1, -23, 17, -14), scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.20, -.36)]),
    "ti": dict(box=(-4, -14, 0, -8), scans=["CA_SanFrancisco_1_B23"], land=[(-.045, -.205)]),
    "ok": dict(box=(0, -23, 19, -9), scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"], land=[(.20, -.26), (.245, -.333), (.271, -.449), (.332, -.449), (.369, -.447)], shore=3),
}
# Land that is level, whatever heaps of earth stood on it the day it was scanned, on the table: west, south, east, north.
LEVEL = [(-.0720, -.2325, -.0150, -.1600), (.0300, -.3570, .0990, -.2950)]  # Treasure Island and Alameda Point's old airfield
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


# The docks seen from close by, where coast.py lowers the bank: each with how far from it the ground is level again, and
# over what distance it comes down.
DOCKS = [(.1738, -.3035, .0055), (.1750, -.2945, .0055), (-.1045, -.2910, .004), (-.1025, -.2952, .004),
         (.1257, -.3485, .004), (.1365, -.3075, .004), (.1225, -.3545, .004), (.1205, -.3600, .004), (.1225, -.3645, .004)]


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
    """The height of bay.glb's ground, at least the low shore's."""
    x, y = np.asarray(x, "f8"), np.asarray(y, "f8")
    out, side = np.full(x.shape, BANK), SIDE * SCALE
    i, j = np.floor(x / side), np.floor(y / side)
    for a, b in {*zip(i.ravel().tolist(), j.ravel().tolist())}:
        here = (i == a) & (j == b)
        out[here] = np.maximum(look((a * SIDE - .001, b * SIDE - .001, (a + 1) * SIDE + .001, (b + 1) * SIDE + .001), x[here], y[here]), BANK)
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
    t = np.max([np.clip((.011 - np.hypot(x / SCALE - a, y / SCALE - b)) / c, 0, 1) for a, b, c in DOCKS], 0)
    new = ease(x, y)
    out = BANK - .00018 * t * t * (3 - 2 * t) + np.maximum(z - LOW, 0) * RELIEF * new / SCALE
    if np.any(new < 1):
        out = out + (1 - new) * np.where(new < 1, before(x, y) - BANK, 0)
    here = on_hill(x, y)
    if np.any(here):
        old = look(HILL, x, y, True)
        t = np.clip((HILL[3] - np.asarray(y) / SCALE) / .003, 0, 1)
        return np.where(here, np.maximum(old * t + BANK * (1 - t), BANK - .00018), out)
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
    (-.1090, -.2980, -.1005, -.2890), (-.1135, -.3032, -.1013, -.2948),  # Ferry Building and the gates
    (-.1035, -.3075, -.0960, -.2890),  # the piers beside them
    (-.1005, -.3485, -.0920, -.3410),  # Oracle Park
    (-.0940, -.3800, -.0887, -.3750),  # Chase Center
    (.1660, -.3110, .1815, -.2990),    # Bohol Circle
    (.1000, -.3530, .1040, -.3512),    # Alameda Point's piers
    (.1180, -.3560, .1330, -.3410),    # Seaplane Lagoon
    (.1290, -.3105, .1440, -.2990),    # Main Street
    (.2230, -.4790, .2330, -.4690),    # Harbor Bay
    (.3540, -.4375, .3730, -.4190),    # the Coliseum and its arena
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
# The estuary's bridges, each by the ends of its model, how far the model reaches to its right and left, how much of its width
# is left at the road's real one, and the road's middle from the foot of one ramp to the other.
CROSSINGS = {
    "Park Street Bridge": dict(ends=((.2755, -.3676), (.2782, -.3635)), reach=(.0017, .0017), across=.58,
                               path=((.27498, -.36839), (.27872, -.36271))),
    "Fruitvale Avenue": dict(ends=((.2909, -.37595), (.29345, -.37213)), reach=(.0008, .0021), across=.56,
                             path=((.29044, -.37661), (.29152, -.37494), (.29283, -.37285), (.29391, -.37120))),
    "Bay Farm Island Bridge": dict(ends=((.2777, -.43148), (.27732, -.44035)), reach=(.0014, .0025), across=.56, path=(
        (.27772, -.43134), (.27770, -.43261), (.27756, -.43459), (.27748, -.43561), (.27731, -.43806), (.27732, -.43857),
        (.27737, -.43906), (.27748, -.43960), (.27768, -.44015), (.27790, -.44069), (.27816, -.44105))),
}
# Buildings that stand in the aerial photos of 2026 but are newer than the scan, where the map gives no height: west, south, east
# and north in real metres, and their height from their floors.
NEW = [
    (5880, -11085, 5970, -10915, 10.5),   # the rows of homes at Alameda Landing
    (4900, -12220, 5010, -12080, 13.2),   # two blocks at Alameda Point
    (-4010, -13400, -3940, -13320, 16.),  # the school at Mission Bay
    (-6110, -12480, -6070, -12450, 25.),  # the Kelsey Civic Center
]
COIT = (-.1362, -.2707)
