"""The pilot's areas, its tiles, and the way from real metres to the table."""
import math
import numpy as np

# The table of landscape.py. Its metres times 36,000 are real ones, x to the east and y to the north, within 0.2%.
LON, LAT, X, Y, SCALE = -122.35, 37.89, 2.44, 3.09, 36000
TALL = 1.25   # buildings, as in models.py
RELIEF = 1.65  # hills above LOW, as in coast.py
LOW = 8.0
BANK = .0003  # the level ground, in metres of the table

SIDE = .02    # a tile, in metres of the table: 720 real metres
EDGE = 130    # real metres read around a tile
CELL = .5

# Each area: the tiles from its south-west to its north-east corner, and the laser scans that cover it.
AREAS = {
    "sf": dict(box=(-9, -19, -4, -12), scans=["CA_SanFrancisco_1_B23"]),
    "al": dict(box=(5, -23, 15, -15), scans=["CA_AlamedaCo_2_2021", "CA_AlamedaCo_3_2021"]),
}
# The inland side of San Francisco, where the hills ease down to the flat ground of the map around them.
INLAND = [(-.18, -.38), (-.18, -.24)], [(-.18, -.38), (-.08, -.38)]


def table(lon, lat):
    """Real metres on the table's plane."""
    return (np.asarray(lon) - LON) * X * SCALE, (np.asarray(lat) - LAT) * Y * SCALE


def degrees(x, y):
    return x / SCALE / X + LON, y / SCALE / Y + LAT


def bounds(i, j, edge=0):
    s = SIDE * SCALE
    return i * s - edge, j * s - edge, (i + 1) * s + edge, (j + 1) * s + edge


def ease(x, y):
    """0 at the inland side, 1 from 350 m of it."""
    d = np.minimum(x + .18 * SCALE, y + .38 * SCALE)
    t = np.clip(d / 350, 0, 1)
    return np.where(np.asarray(x) < 0, t * t * (3 - 2 * t), 1)


# The docks seen from close by, where coast.py lowers the bank: each with how far from it the ground is level again, and
# over what distance it comes down.
DOCKS = [(.1738, -.3035, .0055), (.1750, -.2945, .0055), (-.1045, -.2910, .004), (-.1025, -.2952, .004),
         (.1257, -.3485, .004), (.1365, -.3075, .004), (.1225, -.3545, .004), (.1205, -.3600, .004), (.1225, -.3645, .004)]


def stand(x, y, z, base=None):
    """The table's height of ground z metres above the sea. Low ground is level, but for the banks and ramps that rise
    from `base`, the ground around them."""
    t = np.max([np.clip((.011 - np.hypot(x / SCALE - a, y / SCALE - b)) / c, 0, 1) for a, b, c in DOCKS], 0)
    out = BANK - .00018 * t * t * (3 - 2 * t) + np.maximum(z - LOW, 0) * RELIEF * ease(x, y) / SCALE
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
    (.0900, -.3530, .1040, -.3040),    # Alameda Point's piers
    (.1180, -.3560, .1330, -.3410),    # Seaplane Lagoon
    (.1290, -.3105, .1440, -.2990),    # Main Street
]

# Ships of models.py at a generated pier, by their middle and heading. They stay.
SHIPS = [(-.13873, -.25129, 1.628)]
SHIP = .0032, .0006  # half the length and width of the space around a ship

# The Bay Bridge of models.py hangs over the shore from the first of these on. It is wider than the real one, so I-80
# widens from WIDENS to SHORE and climbs from there to the bridge, in place of the old approach from OLD.
BRIDGE = (-.0940, -.3150), (-.0410, -.2520)
SHORE, WIDENS, OLD = (-.1021, -.3231), (-.1060, -.3266), (-.1095, -.3305)
BRIDGE_HALF, SHORE_TOP, BRIDGE_TOP = .0018, .00207, .0038
PIER_TOP = .00203  # the bridge's road at its first pier close in, as PIER in web/src/lib/client/bay-bridge.ts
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
COIT = (-.1362, -.2707)
