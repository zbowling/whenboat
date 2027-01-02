"""A building from its mapped outline and the laser scan: a pitched roof, or flat roofs in steps."""
import colorsys, math
import numpy as np, shapely as sh
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
from shapely import affinity
import frame as f
import simple

# Paints of web/brand/bay/look.json, whose windows are lit after dark.
TOWERS = ["86a7bc", "7894a6", "a3b7bd", "bdb4a4", "cfc8ba", "99a9a4", "545d68", "3f5a78", "e3dccf"]
MIDDLE = ["abbeca", "c6bba9", "b9a694", "a4b2b8", "d3cbbd", "e3dccf", "cfc8ba", "d6c8b2", "c6bba9", "b5604c"]
HOUSES = ["e3dccf", "f0eeea", "c8bcae", "d6c8b2", "c2a896", "bfc4bc", "f0eeea", "d3cbbd", "cfc8ba", "b4bcbf",
          "e3dccf", "f0eeea", "c6bba9", "d6c8b2", "bfc4bc", "8fb3a0", "e6c56f", "b5604c", "a4b2b8"]


def seed(outline):
    """A number of the building's own that stays when the maps are downloaded again."""
    x, y = outline.centroid.coords[0]
    return (round(x) * 7349 + round(y) * 9151) % 99991

# The least share of its mapped outline that a building's roofs cover.
LEAST = .55


def wall(b):
    if "side" in b:
        return b["side"]
    kinds = TOWERS if b["top"] > 55 else MIDDLE if b["top"] > 25 or b["outline"].area > 520 else HOUSES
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


def upright(q, least=1.7):
    """The outline with every side along one of the two axes, and none shorter than `least`. None when it isn't that shape."""
    p = np.asarray(q.exterior.simplify(.6).coords)[:-1]
    d = np.roll(p, -1, 0) - p
    size = np.hypot(*d.T)
    slant = np.minimum(abs(d[:, 0]), abs(d[:, 1])) / np.maximum(size, 1e-9)
    if size[slant > .35].sum() > .22 * size.sum():
        return None
    # Each side: whether it runs along x, where it stands, and its length.
    sides = [[abs(e[0]) > abs(e[1]), (a + e / 2)[int(abs(e[0]) > abs(e[1]))], n] for a, e, n in zip(p, d, size)]

    def join():
        k = 0
        while len(sides) > 4 and k < len(sides):
            a, b = sides[k], sides[(k + 1) % len(sides)]
            if a[0] == b[0]:
                a[1], a[2] = (a[1] * a[2] + b[1] * b[2]) / (a[2] + b[2]), a[2] + b[2]
                sides.pop((k + 1) % len(sides))
                k = 0
            else:
                k += 1
    join()
    while True:
        if len(sides) < 4 or len(sides) % 2:
            return None
        for k, s in enumerate(sides):
            s[2] = abs(sides[(k + 1) % len(sides)][1] - sides[k - 1][1])
        k = min(range(len(sides)), key=lambda k: sides[k][2])
        if len(sides) == 4 or sides[k][2] >= least:
            break
        sides.pop(k)
        join()
    ring = []
    for a, b in zip(sides, sides[1:] + sides[:1]):
        ring.append((b[1], a[1]) if a[0] else (a[1], b[1]))
    out = sh.Polygon(ring)
    if not out.is_valid or out.is_empty:
        return None
    return out if out.intersection(q).area > .86 * out.union(q).area else None


def rooms(q):
    """An upright outline as its largest rectangle and what is left beside it, largest first."""
    out = []
    while not q.is_empty and len(out) < 4:
        x, y = (np.unique(np.round(np.concatenate([np.asarray(g.exterior.coords)[:, k] for g in sh.get_parts(q)]), 3)) for k in (0, 1))
        best = max((sh.box(a, c, b, d) for i, a in enumerate(x) for b in x[i+1:] for j, c in enumerate(y) for d in y[j+1:]),
                   key=lambda r: r.area if q.buffer(.02).contains(r) else 0)
        if not q.buffer(.02).contains(best) or best.area < 5:
            break
        out.append(best.bounds)
        q = q.difference(best.buffer(.01, join_style="mitre")).buffer(0)
        q = sh.union_all([g for g in sh.get_parts(q) if g.geom_type == "Polygon" and g.area > 3])
    return out


def home(own, x, y, h, mask, color, back, b):
    """A house: rectangles with even roofs, all pitched or all flat. None when its outline is no such shape."""
    shape = upright(own)
    if shape is None or len(shape.exterior.coords) > 13:
        return None
    v = h[mask]
    # How much higher the middle is than the sides says whether the roof is pitched.
    deep = nd.distance_transform_edt(mask)
    inner, outer = deep > .6 * deep.max(), mask & (deep < .3 * deep.max())
    low, high = np.median(h[outer]) if outer.any() else np.median(v), np.percentile(h[inner], 75)
    boxes = rooms(shape)
    if not boxes:
        return None
    paint, parts = roof(color[mask]), []
    rise = float(np.clip((high - low) * 1.35, 0, 4))
    if rise > .95:
        eaves = float(max(2.5, low - .15 * rise))
        for k, (x0, y0, x1, y1) in enumerate(boxes):
            half = min(x1 - x0, y1 - y0) / 2
            main = min(boxes[0][2] - boxes[0][0], boxes[0][3] - boxes[0][1]) / 2
            parts.append(dict(box=(x0, y0, x1, y1), eaves=eaves, rise=min(rise, 1.0 * main) * min(1, half / main),
                              kind="y" if x1 - x0 >= y1 - y0 else "x"))
        return dict(b, kind="home", parts=parts, roof=paint, top=eaves + parts[0]["rise"], outline=back(shape))
    tops = []
    for x0, y0, x1, y1 in boxes:
        inside = mask & (x > x0) & (x < x1) & (y > y0) & (y < y1)
        tops.append(float(np.median(h[inside])) if inside.sum() > 12 else float(np.median(v)))
    # Rooms less than most of a floor apart are level.
    tops = [tops[0] if abs(t - tops[0]) < 1.8 else t for t in tops]
    if min(tops) < 2.2:
        tops = [max(t, 2.6) for t in tops]
    flat = [(back(sh.box(*r)), 0., t, paint) for r, t in zip(boxes, tops)]
    if len(set(tops)) == 1:
        flat = [(back(shape), 0., tops[0], paint)]
    # One upper floor, set back, when a good part of the house is that much higher.
    over = nd.binary_opening((h > max(tops) + 2) & mask, np.ones((5, 5)))
    if over.sum() > .18 * mask.sum():
        r = sh.box(np.percentile(x[over], 3), np.percentile(y[over], 3), np.percentile(x[over], 97), np.percentile(y[over], 97))
        r = r.intersection(shape)
        if r.geom_type == "Polygon" and over.sum() * abs(x[0, 1] - x[0, 0]) ** 2 > .6 * r.area:
            flat.append((back(r), max(tops), float(np.median(h[over])), paint))
    return dict(b, kind="flat", parts=flat, top=max(p[2] for p in flat), outline=back(shape))


def under_trees(outline, h, mask, at, grid, told):
    """The heights without the trees over a small building, which the scan can take for its roof.

    A roof is straight, flat or pitched, and a treetop never is. A mapped height near the scan's says it is a tower.
    """
    top = float(np.percentile(h[mask], 95))
    narrow = 4 * outline.area / outline.length
    red, green, blue = np.median(grid.color(at[0][mask], at[1][mask]), 0)
    if top > 14 and outline.area < 2000 and 2 * green - red - blue > .05 and red + green + blue < 1.05:
        # Leaves all over it, which some mapped heights were measured from too.
        low = h[mask & (h > 2.3) & (h < 10)]
        roof = float(np.median(low)) if len(low) > .15 * mask.sum() else 5.
        return np.where(h > roof + 2.5, roof, h)
    if top < 11 or outline.area > 700 or top < 1.15 * narrow or (told or 0) > .6 * top:
        return h
    x, y = at
    here = grid.sample("solid", x, y, 0)
    bend = np.median([abs(grid.sample("solid", x + a, y + b, 0) + grid.sample("solid", x - a, y - b, 0) - 2 * here)
                      for a, b in ((1, 0), (0, 1), (1, 1), (1, -1))], 0)
    high = mask & (h > .7 * top)
    if not high.any() or (bend[high] < .5).mean() > .2:
        return h
    # The roof is at its mapped height, or what shows between the trees, or two floors up when too little does.
    low = mask & (h > 2.3) & (h < min(11, .6 * top))
    roof = told or (float(np.median(h[low])) if low.sum() > .15 * mask.sum() else 6.5)
    return np.where(h > roof + 2.5, roof, h)


def whole(b):
    """A hangar has one roof, but the scan sees little of a dark one, and has a court there."""
    if b["kind"] != "flat":
        return b
    tops = [(q.area, top) for q, _, top, *_ in b["parts"]]
    if sum(a for a, top in tops if top < .75 * b["top"]) < .1 * b["outline"].area:
        return b
    _, top = max(tops)
    color = max(b["parts"], key=lambda p: p[0].area)[3]
    return dict(b, parts=[(b["outline"], 0., top, color)], top=top)


def build(outline, seed, grid, street=None, told=None, shared=None):
    """`street` is the direction of the nearest street, which a house within a few degrees of it lines up with.

    `told` is the height the maps give, if any. `shared` is the direction of a wall it has in common with a neighbor. Both
    keep that direction, or a wedge opens between them.
    """
    outline = outline.simplify(.35)
    if outline.geom_type != "Polygon" or outline.area < 22:
        return None
    ring = np.asarray(outline.exterior.coords)[:, :2]
    d = np.diff(ring, axis=0)
    turn = np.angle((np.hypot(*d.T) * np.exp(4j * np.arctan2(d[:, 1], d[:, 0]))).sum()) / 4
    for way, most in ((shared, 15), (street, 6)):
        if way is not None:
            off = (turn - way + math.pi / 4) % (math.pi / 2) - math.pi / 4
            if abs(off) < math.radians(most):
                turn -= off
                break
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
    h = under_trees(outline, h, mask, at, grid, told)
    # The maps have some cranes and masts as buildings.
    tall = np.percentile(h[mask], 95)
    if outline.area < 150 and tall > max(15, 12 * outline.area / outline.length, 2 * (told or 0)):
        return None
    # Under a bridge or a raised highway the scan has the deck, so the roof there goes on from the part it does see.
    deck = grid.sample("deck", *at, 0) - base
    over = nd.binary_dilation((deck > 4) & (abs(h - deck) < 4), np.ones((3, 3)), iterations=round(3 / step)) & mask
    seen = mask & ~over
    if seen.sum() < .12 * mask.sum():
        return None
    # Where the scan ends inside a building, its whole outline gets one roof at the height of what was seen.
    blind = grid.unseen(*at) & mask
    if blind.sum() > .2 * mask.sum():
        known = seen & ~blind
        top = float(np.median(h[known])) if known.sum() > .15 * mask.sum() else 0
        if top < 2.2:
            # Nothing of it was seen: a house has two floors.
            if known.sum() or outline.area > 700:
                return None
            top = 6.
        whole = affinity.rotate(own, turn, origin=o, use_radians=True)
        return dict(base=base, seed=seed, outline=outline, turn=turn, middle=(o.x, o.y), kind="flat", unseen=True,
                    parts=[(whole, 0., top, roof(grid.color(*at)[mask]))], top=top)
    h = nd.median_filter(h[tuple(nd.distance_transform_edt(~seen, return_distances=False, return_indices=True))], 5)
    color = grid.color(*at)
    v = h[mask]
    top = float(np.percentile(v, 95))
    if top < 2.2:
        return None

    def back(q):
        return affinity.rotate(q, turn, origin=o, use_radians=True)
    b = dict(base=base, seed=seed, outline=outline, turn=turn, middle=(o.x, o.y))
    if outline.area < 520 and top < 16:
        made = home(own, x, y, h, mask, color, back, b)
        if made:
            return dict(made, even=True)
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
    if not parts:
        return None
    # More than courts are gone when little of the outline is left: it is a site, or was half built that day.
    stood = sh.union_all([sh.make_valid(p[0]) for p in parts]).area / outline.area
    if stood < .12:
        return None
    if stood < LEAST:
        main = max(parts, key=lambda p: p[0].area)
        parts = [(outline, 0., main[2], main[3])]
    return dict(b, kind="flat", parts=parts, top=parts[-1][2])


def draw(m, b, plain=False):
    """`plain` draws one flat roof on a simple outline."""
    foot = float(f.stand(*b["middle"], b["base"]))

    def z(h):
        return foot + h * f.TALL / f.SCALE
    if b["kind"] in ("tank", "canopy"):
        simple.draw(m, b, z, plain)
        return
    side = wall(b)
    if b["kind"] == "home":
        if plain:
            m.walls(b["outline"], z(-1.5), z(b["top"] - .4), side)
            m.flat(b["outline"], z(b["top"] - .4), b["roof"])
            return
        for p in b["parts"]:
            pitched(m, dict(b, **p), z, side)
        return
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
    pitched(m, b, z, side)


def simply(m, b):
    """A building for the far model: a pitched roof stays, and a flat one has a single height."""
    draw(m, b, b["kind"] in ("flat", "tank", "canopy"))


def pitched(m, b, z, side):
    x0, y0, x1, y1 = b["box"]
    ox, oy = b["middle"]
    c, s = math.cos(b["turn"]), math.sin(b["turn"])
    low, high, over, color = z(b["eaves"]), z(b["eaves"] + b["rise"]), 0 if b.get("flush") else .35, b["roof"]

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
