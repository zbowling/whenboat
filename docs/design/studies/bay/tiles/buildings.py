"""A building from its mapped outline and the laser scan: a pitched roof, or flat roofs in steps."""
import colorsys, math
import numpy as np, shapely as sh
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
from shapely import affinity
import frame as f

# Paints of web/brand/bay/look.json, whose windows are lit after dark.
TOWERS = ["86a7bc", "7894a6", "a3b7bd", "bdb4a4", "cfc8ba", "99a9a4", "545d68", "3f5a78", "e3dccf"]
MIDDLE = ["abbeca", "c6bba9", "b9a694", "a4b2b8", "d3cbbd", "e3dccf", "cfc8ba", "d6c8b2", "c6bba9", "b5604c"]
HOUSES = ["e3dccf", "f0eeea", "c8bcae", "d6c8b2", "c2a896", "bfc4bc", "f0eeea", "d3cbbd", "cfc8ba", "b4bcbf",
          "e3dccf", "f0eeea", "c6bba9", "d6c8b2", "bfc4bc", "8fb3a0", "e6c56f", "b5604c", "a4b2b8"]


def wall(b):
    kinds = TOWERS if b["top"] > 55 else MIDDLE if b["top"] > 25 or b["outline"].area > 1500 else HOUSES
    return kinds[b["seed"] * 7919 % len(kinds)]


def roof(pixels):
    """The photo's color, brighter and calmer: photos are dark, and their shade leans blue."""
    if len(pixels) < 4:
        return "c9cdca"
    h, l, s = colorsys.rgb_to_hls(*np.median(pixels, 0))
    l = .42 + .5 * min(1, max(0, (l - .3) / .5))
    red = (h < .12 or h > .95) and s > .09
    c = colorsys.hls_to_rgb(h if red else .1, l if red else max(l, .5), min(.42, s * 1.7) if red else .05)
    return tuple(round(v * 24) / 24 for v in c)


def square(q, least=.8):
    """Straightens an outline whose axes are the building's own: nearly level or upright sides become so."""
    def ring(r):
        p = np.asarray(sh.LinearRing(r.coords).simplify(least).coords)[:-1].copy()
        if len(p) < 4:
            return p
        for _ in range(3):
            d = np.roll(p, -1, 0) - p
            for i in np.argsort(np.hypot(*d.T)):
                j = (i + 1) % len(p)
                dx, dy = abs(p[j] - p[i])
                if dy < .3 * dx and dy < 2.5:
                    p[[i, j], 1] = (p[i, 1] + p[j, 1]) / 2
                elif dx < .3 * dy and dx < 2.5:
                    p[[i, j], 0] = (p[i, 0] + p[j, 0]) / 2
        return p
    parts = []
    for part in sh.get_parts(q):
        if part.geom_type != "Polygon" or part.area < 1:
            continue
        try:
            made = sh.Polygon(ring(part.exterior), [ring(r) for r in part.interiors if sh.Polygon(r).area > 20])
        except ValueError:
            continue
        made = sh.make_valid(made).buffer(0)
        parts.append(made if .8 < made.area / part.area < 1.25 else part)
    return sh.union_all(parts)


def build(outline, seed, grid):
    outline = outline.simplify(.35)
    if outline.geom_type != "Polygon" or outline.area < 22:
        return None
    ring = np.asarray(outline.exterior.coords)[:, :2]
    d = np.diff(ring, axis=0)
    turn = np.angle((np.hypot(*d.T) * np.exp(4j * np.arctan2(d[:, 1], d[:, 0]))).sum()) / 4
    o = outline.centroid
    own = affinity.rotate(outline, -turn, origin=o, use_radians=True)
    x0, y0, x1, y1 = own.bounds
    step = .5 if outline.area < 8000 else 1.
    nx, ny = int((x1 - x0) / step) + 1, int((y1 - y0) / step) + 1
    place = Affine(step, 0, x0, 0, step, y0)
    mask = rasterize([own.buffer(-.3)], (ny, nx), transform=place).astype(bool)
    if mask.sum() < 20:
        return None
    x, y = np.meshgrid(x0 + (np.arange(nx) + .5) * step, y0 + (np.arange(ny) + .5) * step)
    c, s = math.cos(turn), math.sin(turn)
    at = (o.x + (x - o.x) * c - (y - o.y) * s, o.y + (x - o.x) * s + (y - o.y) * c)
    base = float(grid.ground(*ring.T).min())
    h = grid.sample("solid", *at, 0) - base
    h = nd.median_filter(h[tuple(nd.distance_transform_edt(~mask, return_distances=False, return_indices=True))], 5)
    color = grid.color(*at)
    v = h[mask]
    top = float(np.percentile(v, 95))
    if top < 2.2:
        return None

    def back(q):
        return affinity.rotate(q, turn, origin=o, use_radians=True)
    b = dict(base=base, seed=seed, outline=outline, turn=turn, middle=(o.x, o.y))
    if outline.area < 700 and top < 18:
        half = np.percentile(v, 50)
        clipped = np.clip(v, half - 6, half + 6)
        dx, dy = (x1 - x0) / 2, (y1 - y0) / 2
        u, w = 1 - abs(x[mask] - (x0 + x1) / 2) / dx, 1 - abs(y[mask] - (y0 + y1) / 2) / dy
        level = np.abs(clipped - np.median(clipped)).mean()
        fits = []
        for kind, rise in (("x", u), ("y", w), ("hip", np.minimum(u * dx, w * dy) / min(dx, dy))):
            a = np.stack([np.ones_like(rise), rise], 1)
            q = np.linalg.lstsq(a, clipped, rcond=None)[0]
            if q[1] > 1.1:
                fits.append((np.abs(clipped - a @ q).mean(), kind, q))
        if fits:
            miss, kind, q = min(fits, key=lambda k: k[0])
            if miss < .72 * level and outline.area / (4 * dx * dy) > .62:
                eaves, rise = max(2.4, float(q[0])), min(float(q[1]), 1.1 * min(dx, dy) + .5)
                return dict(b, kind=kind, box=(x0, y0, x1, y1), eaves=eaves, rise=rise, roof=roof(color[mask]), top=eaves + rise)
    # Flat roofs: the heights that many cells share, each on what is at least that high.
    wide = 1.1 if top < 30 else 2.2
    low = math.floor(v.min())
    share = nd.gaussian_filter1d(np.histogram(v, bins=np.arange(low, v.max() + 2, .25))[0].astype(float), wide / .25 / 1.6)
    reach = int(wide / .25)
    peaks = [i for i in range(len(share)) if share[i] > 0 and share[i] >= share[max(0, i-reach):i+reach+1].max()]
    levels = np.array([low + (i + .5) * .25 for i in peaks])
    label = np.abs(h[..., None] - levels).argmin(-1)
    need = max(16, .025 * outline.area) / step**2
    kept = [i for i in range(len(levels)) if (label[mask] == i).sum() >= need] or [int(np.bincount(label[mask]).argmax())]
    levels = levels[kept]
    label = np.abs(h[..., None] - levels).argmin(-1)

    def areas(q, least):
        found = [sh.geometry.shape(g) for g, v in shapes(q.astype("u1"), mask=q, transform=place) if v]
        return square(sh.union_all([g for g in found if g.area > least]).buffer(.4, join_style="mitre"))
    solid = np.ones((3, 3))
    under = own
    if levels[0] < 2.3:
        if len(levels) == 1:
            return None
        # Courts and parking inside the outline stay ground.
        under = areas(nd.binary_opening((label > 0) & mask, solid), 16).intersection(own)
        levels, label = levels[1:], label - 1
    parts, foot = [], 0.
    for i, level in enumerate(levels):
        if under.is_empty:
            break
        parts.append((back(under), foot, float(level), roof(color[mask & (label == i)])))
        if i + 1 < len(levels):
            q = nd.binary_opening(nd.binary_closing((label > i) & mask, solid), solid)
            under = areas(q, 16).intersection(under)
            foot = float(level)
    return dict(b, kind="flat", parts=parts, top=parts[-1][2]) if parts else None


def draw(m, b, plain=False):
    """`plain` draws one flat roof on a simple outline."""
    foot = float(f.stand(*b["middle"], b["base"]))

    def z(h):
        return foot + h * f.TALL / f.SCALE
    side = wall(b)
    if b["kind"] == "flat":
        parts = b["parts"]
        if plain:
            main = max(parts, key=lambda p: p[0].area * p[2])
            # A tower keeps the outline of its tall part over the rest.
            parts = [(b["outline"].simplify(2), 0, main[2], main[3])]
            if b["top"] > 1.4 * main[2]:
                parts.append((parts[0][0].buffer(-3), main[2], b["top"], main[3]))
        for area, low, high, color in parts:
            m.walls(area, z(low if low else -1.5), z(high), side)
            m.flat(area, z(high), color)
        return
    if plain:
        m.walls(b["outline"].simplify(2), z(-1.5), z(b["eaves"] + b["rise"] / 2), side)
        m.flat(b["outline"].simplify(2), z(b["eaves"] + b["rise"] / 2), b["roof"])
        return
    x0, y0, x1, y1 = b["box"]
    ox, oy = b["middle"]
    c, s = math.cos(b["turn"]), math.sin(b["turn"])
    low, high, over, color = z(b["eaves"]), z(b["eaves"] + b["rise"]), .35, b["roof"]

    def at(x, y, h):
        return ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c, h

    def face(*p):
        for i in range(1, len(p) - 1):
            m.tri([p[0], p[i], p[i+1]], color)
    m.walls(affinity.rotate(sh.box(x0, y0, x1, y1), b["turn"], origin=(ox, oy), use_radians=True), z(-1.5), low, side)
    xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
    sw, se, ne, nw = (at(x, y, low) for x, y in ((x0-over, y0-over), (x1+over, y0-over), (x1+over, y1+over), (x0-over, y1+over)))
    if b["kind"] == "x":
        a, e = at(xm, y0 - over, high), at(xm, y1 + over, high)
        face(sw, a, e, nw)
        face(ne, e, a, se)
        for y in (y0, y1):
            m.tri([at(x0, y, low), at(x1, y, low), at(xm, y, high)], side)
    elif b["kind"] == "y":
        a, e = at(x0 - over, ym, high), at(x1 + over, ym, high)
        face(sw, se, e, a)
        face(ne, nw, a, e)
        for x in (x0, x1):
            m.tri([at(x, y0, low), at(x, y1, low), at(x, ym, high)], side)
    else:
        k = min(x1 - x0, y1 - y0) / 2
        if x1 - x0 > y1 - y0:
            a, e = at(x0 + k, ym, high), at(x1 - k, ym, high)
            for p in ((sw, se, e, a), (ne, nw, a, e), (se, ne, e), (nw, sw, a)):
                face(*p)
        else:
            a, e = at(xm, y0 + k, high), at(xm, y1 - k, high)
            for p in ((se, ne, e, a), (nw, sw, a, e), (sw, se, a), (ne, nw, e)):
                face(*p)
