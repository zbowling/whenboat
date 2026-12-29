"""Yerba Buena Island: what covers its hill, and the ramps between its streets and the map's own Bay Bridge.

The hill was a building site when the photo was taken, so its colors say little. The laser scan has the woods, and the yards
are traced from the photo."""
import numpy as np, shapely as sh
from shapely import ops
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
import bridge, frame as f, ground

YARD, SAND = "bcc3c6", "e4d5ab"
STEP = 4  # real metres
HILL = sh.box(*(v * f.SCALE for v in f.HILL))
TIP = sh.box(*(v * f.SCALE for v in (-.030, -.2330, -.0150, -.2280)))  # the end of the island under the bridge
SPAN = bridge.East(False)
EAST, LONG = sh.LineString(SPAN.way.p), 700  # the bridge's middle, and how far of it is over the island


def edge(s):
    """From the bridge's middle to its outer edge, in metres."""
    return SPAN.off(s) + SPAN.half(s)


def outline():
    s = np.linspace(-0., LONG, 60)
    a, b = (np.array([SPAN.way.at(v, k * (edge(v) + more)) for v in s]) for k, more in ((1, 0), (-1, 5)))
    return sh.Polygon([*a, *b[::-1]])


WEST = sh.LineString(np.array([(-.0480, -.2597), (-.0399, -.2508)]) * f.SCALE)
BRIDGE = sh.union_all([outline(), WEST.buffer(16, cap_style="flat")])
LANDING = ops.substring(EAST, EAST.length - 700, EAST.length).buffer(38, cap_style="flat")  # in Oakland
MERGE = 90  # metres over which a ramp joins the bridge


def area(*pixels):
    """A shape on the photo of 1500 by 1263 pixels that covers -56 to -18 east and -262 to -230 north."""
    x, y = np.array(pixels, "f8").T
    return sh.Polygon(np.column_stack([-.056 + x / 1500 * .038, -.230 - y / 1263 * .032]) * f.SCALE)


LAWN = area((1062, 492), (1113, 490), (1113, 543), (1064, 543))
YARDS = sh.union_all([
    area((1085, 398), (1132, 398), (1135, 640), (1150, 910), (1080, 916), (1092, 660), (1040, 640), (1035, 590), (985, 530),
         (1000, 470), (1040, 480), (1055, 460), (1080, 450)),  # the Coast Guard station and its quay
    area((428, 690), (530, 698), (524, 748), (430, 738)),  # the water tanks
    area((932, 208), (1010, 202), (1066, 240), (1000, 300), (962, 268)),  # by Northgate Road
]).difference(LAWN)
NEW = area((520, 520), (690, 440), (830, 440), (840, 530), (700, 640), (540, 640))  # homes finished after the photo
BEACH = area((235, 150), (262, 160), (300, 245), (400, 335), (380, 350), (290, 270), (238, 190))


def patches(grid, land, homes, rough):
    """Colors and shapes of the hill's ground, the first on top."""
    crown = np.where(np.isfinite(grid.data["high"]), grid.data["high"] - grid.data["ground"], 0)
    built = rasterize([(q.buffer(2), 1) for q in [*homes, BRIDGE]], crown.shape, transform=Affine(f.CELL, 0, grid.x, 0, f.CELL, grid.y))
    n = round(STEP / f.CELL)
    trees = nd.gaussian_filter(((crown > 2.5) & (built == 0)).astype("f4"), 9)[n // 2::n, n // 2::n] > .3
    place = Affine(STEP, 0, grid.x, 0, STEP, grid.y)
    wood = sh.union_all([sh.Polygon(q["coordinates"][0], q["coordinates"][1:]) for q, v in shapes(trees.astype("u1"), trees, transform=place)])
    wood = wood.buffer(2 * STEP).buffer(-2 * STEP)
    wood = sh.union_all([q for q in sh.get_parts(wood) if q.area > 300 * rough]).simplify(1.5 * rough).buffer(0)
    yield SAND, BEACH
    yield YARD, YARDS
    yield ground.WOOD, wood
    yield ground.GRASS, HILL.union(TIP)


def beside(at):
    """Along the bridge, and how far to its left, of places. The model's middle lies south of the real one's, so what is near
    the bridge moves with it."""
    there = np.array([EAST.project(sh.Point(p)) for p in at])
    on = np.array([SPAN.way.at(t) for t in there])
    side = np.array([SPAN.way.at(t, 1) for t in there]) - on
    off = ((at - on) * side).sum(1)
    return there, side, off, off - np.interp(there, [0, 110, 486], [17, 20, 33]) * np.clip(1 - (abs(off) - 70) / 50, 0, 1)


def smooth(at):
    at = at.copy()
    for _ in range(4):
        at[1:-1] = (at[:-2] + 2 * at[1:-1] + at[2:]) / 4
    return at


def street(line):
    """A mapped link on the ground, moved out from under the model."""
    at = np.array(sh.segmentize(line, 6).coords)
    there, side, off, new = beside(at)
    if np.median(new) > 0:
        return line
    clear = np.array([edge(t) for t in there]) + 9
    return sh.LineString(smooth(at + side * (np.where(there > 0, np.minimum(new, -clear), off) - off)[:, None]))


def ramp(w):
    """Sets a mapped ramp's place and height so that it leaves the ground beside the model's deck and joins it at its edge."""
    at = w["at"]
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(at, axis=0), axis=1))]
    left = long if w["joins"][0] else long[-1] - long  # metres to the bridge
    there, side, off, new = beside(at)
    way = np.sign(np.median(new))
    outer = np.array([edge(t) for t in there]) + (5 if way < 0 else 0)
    apart = outer + w["wide"] / 2 * np.interp(left, [0, MERGE], [-1, 1.2])
    new = np.where(left < MERGE, apart, np.maximum(new * way, apart)) * way
    at = smooth(at + side * (new - off)[:, None])
    foot = f.stand(*at.T, np.zeros(len(at)))
    t = np.clip(1 - (left - MERGE) / max(left.max() - MERGE, 1), 0, 1)
    start, deck = foot[np.argmax(left)], np.array([SPAN.road(t) for t in there])
    high = np.maximum(start + (deck - start) * t * t * (3 - 2 * t), foot)
    line = sh.LineString(at)
    ahead = np.gradient(at, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None] + 1e-9
    w.update(at=at, line=line, side=np.column_stack([-ahead[:, 1], ahead[:, 0]]), low=foot, high=high,
             area=line.buffer(w["wide"] / 2, cap_style="flat"), z=high * f.SCALE / f.TALL)


def white(b):
    """The homes finished after the photo was taken are white, under pale roofs."""
    if b["kind"] != "flat" or not NEW.contains(b["outline"].centroid) or b["outline"].area < 400:
        return b
    return dict(b, side="f0efea", parts=[(q, low, max(high, 9), "dfe0dc") for q, low, high, _ in b["parts"]], top=max(b["top"], 9))
