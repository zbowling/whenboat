"""What bare land looks like from the air: woods, grass, dry grass, asphalt, dirt or concrete. The shapes are soft, for a small map."""
import numpy as np, shapely as sh
from rasterio.features import shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
import frame as f

WOOD, GRASS, DRY = "83ad70", "a3c78a", "d8d3a4"
ASPHALT, DIRT, CONCRETE = "b3b9b9", "dbd0b4", "dddfd9"
STEP = 4  # real metres
STEEP = .55  # how steep a hillside is that no one builds on: it is woods, however dark its shadow in the photo
LEAST = 500  # square metres of one kind


def kinds(photo, height):
    """The kind of each square of STEP metres: 1 woods, 2 grass, 3 dry grass, 4 asphalt, 5 dirt, 6 concrete, 0 the rest."""
    c = nd.gaussian_filter(photo.astype("f4") / 255, (5, 5, 0))[STEP // 2::STEP, STEP // 2::STEP]
    r, g, b = np.moveaxis(c, -1, 0)
    light, green, warm = c.mean(-1), 2 * g - r - b, r - b
    wood = (light < .36) & (green > -.015) & ((green > .025) | (warm > .03))
    low = nd.gaussian_filter(height[STEP::2 * STEP, STEP::2 * STEP], 1.5)[:len(r), :r.shape[1]]
    wood |= np.hypot(*np.gradient(low, STEP)) > STEEP
    grass = ~wood & (green > .05)
    dry = ~wood & ~grass & (warm > .13) & (light < .62)
    left = ~(wood | grass | dry)
    dark = left & (light < .53) & (light > .24) & (abs(warm) < .09)
    dirt = left & ~dark & (warm > .085)
    pale = left & ~dark & ~dirt & (light > .5)
    votes = [nd.gaussian_filter(m.astype("f4"), 1.5) for m in (left & ~dark & ~dirt & ~pale, wood, grass, dry, dark, dirt, pale)]
    return np.argmax(votes, 0).astype("u1")


def patches(grid, rough=1):
    """Shapes of each kind of land, in real metres: color and shape, none over another. `rough` is larger from afar."""
    kind = kinds(grid.data["photo"], grid.data["ground"])
    place = Affine(STEP, 0, grid.x, 0, STEP, grid.y)
    out, taken = [], sh.Polygon()
    for n, color in ((1, WOOD), (2, GRASS), (3, DRY), (4, ASPHALT), (5, DIRT), (6, CONCRETE)):
        found = [sh.Polygon(q["coordinates"][0], q["coordinates"][1:]) for q, v in shapes(kind, kind == n, transform=place)]
        soft = sh.union_all([q for q in found if q.area > LEAST * rough]).buffer(STEP).buffer(-2 * STEP).buffer(STEP)
        soft = sh.union_all([q for q in sh.get_parts(soft) if q.area > LEAST * rough]).simplify(1.5 * rough).buffer(0)
        out.append((color, soft.difference(taken)))
        taken = taken.union(soft)
    return out
