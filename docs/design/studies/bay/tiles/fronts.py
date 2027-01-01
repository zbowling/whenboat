"""What a building shows from close by, by rule: storefronts, windows, doors, awnings, cornices and rooftop units.

`facts` says what a building is. `dress` draws it over the walls and roofs buildings.py draws, a few centimeters out."""
import colorsys, math
import numpy as np, shapely as sh
from scipy import ndimage as nd
from shapely import affinity
import buildings, frame as f

K = f.TALL / f.SCALE
TRIM, CHALK, INK = "f6eacc", "f7f1e5", "253539"
GLASS = "344953", "284249", "385565"
LIT = "19455e"  # look.json lights this one after dark
FRONTS = "375850", "7d383d", "2c454a", "865238", "444f61", "275e63", "982e28", "20383d"
AWNINGS = "b44540", "304e48", "37544c", "aa4239", "343433", "b37557", "275e63", "3f5a86"
DOORS = "7d383d", "2c454a", "865238", "275e63", "f7f1e5", "444f61"
UNIT, CAP, FAN = "988e7e", "deddd3", "615e55"
SHOPS = {"restaurant", "cafe", "bar", "pub", "fast_food", "bank", "pharmacy", "ice_cream", "cinema", "theatre", "nightclub"}
FLOOR = 3.3


def facts(b, tags, points):
    """`tags` are the mapped building's, and `points` those of the shops and offices in it."""
    kind, area, top = tags.get("building", "yes"), b["outline"].area, b["top"]
    trade = any("shop" in p or p.get("amenity") in SHOPS for p in (tags, *points))
    if kind in ("warehouse", "industrial", "hangar", "shed", "garage", "garages", "carport", "roof", "service"):
        return "shop" if trade and area > 60 and kind == "warehouse" and top < 9 else "shed"
    if area > 2200 and top < 16 and (trade or kind in ("retail", "supermarket", "commercial")):
        return "store"
    if trade or kind in ("retail", "commercial") and top < 14:
        return "shop"
    if top > 24:
        return "tower"
    if kind in ("apartments", "hotel", "dormitory") or kind in ("yes", "residential") and area > 420 and top > 7.5:
        return "flats"
    if area < 420 and top < 16:
        return "house"
    return "office"


def shade(color, by):
    if isinstance(color, str):
        color = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(min(1., v * by) for v in color)


class Face:
    """One wall. Places on it are metres from its left end as seen from outside, metres out, and metres up."""

    def __init__(self, m, a, b, z):
        self.m, self.z, self.a = m, z, np.asarray(a, "f8")
        d = np.asarray(b, "f8") - self.a
        self.w = float(np.hypot(*d))
        self.e = d / self.w
        self.n = np.array([self.e[1], -self.e[0]])

    def spot(self, u, out):
        return self.a + self.e * u + self.n * out

    def shape(self, points, out, color):
        p = np.array([(*self.spot(u, out), self.z(h)) for u, h in points])
        self.m.tri(np.concatenate([p[[0, i, i + 1]] for i in range(1, len(p) - 1)]), color)

    def pane(self, u, out, low, wide, high, color):
        a, b = u - wide / 2, u + wide / 2
        self.shape([(a, low), (b, low), (b, high), (a, high)], out, color)

    def arch(self, u, out, low, wide, high, color, n=6):
        r = min(wide / 2, (high - low) * .43)
        self.shape([(u - wide / 2, low), (u + wide / 2, low)] + [
            (u + wide / 2 * math.cos(t), high - r + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)], out, color)

    def box(self, u, out, low, wide, high, color, back=0., top=None, under=False):
        """Sticks out of the wall from `back` to `out`. Its back is never drawn."""
        a, b = u - wide / 2, u + wide / 2
        q = [self.spot(a, back), self.spot(a, out), self.spot(b, out), self.spot(b, back)]
        lo, hi = self.z(low), self.z(high)
        for p, r in zip(q, q[1:]):
            self.m.tri([(*p, lo), (*r, lo), (*r, hi), (*p, lo), (*r, hi), (*p, hi)], color)
        s = [(*p, hi) for p in q]
        self.m.tri([s[0], s[1], s[2], s[0], s[2], s[3]], top or color)
        if under:
            s = [(*p, lo) for p in q]
            self.m.tri([s[0], s[2], s[1], s[0], s[3], s[2]], color)

    def slope(self, u, wide, near, high, far, low, color, drop=.24):
        """An awning, from `near` and `high` at the wall down to `far` and `low`, with its hanging edge."""
        a, b = u - wide / 2, u + wide / 2
        p = [(*self.spot(a, near), self.z(high)), (*self.spot(a, far), self.z(low)),
             (*self.spot(b, far), self.z(low)), (*self.spot(b, near), self.z(high))]
        self.m.tri([p[0], p[1], p[2], p[0], p[2], p[3]], color)
        self.pane(u, far, low - drop, wide, low, color)


def window(put, q, u, low, wide, high, glass, kind="sash"):
    """Places a window of close.py's on a wall."""
    kind += str((*GLASS, LIT).index(glass))
    # How far a part sticks out grows with its size along y, so that stays 1.
    put(kind, *q.spot(u, 0), q.z(low), math.atan2(q.e[1], q.e[0]), (wide, high - low, 1))


def storefronts(q, rng, top, awnings=.6, bay=6.):
    """A row of shops along a wall, up to `top`."""
    n = max(1, round(q.w / bay))
    w = q.w / n
    for j in range(n):
        x, paint = (j + .5) * w, rng.choice(FRONTS)
        q.box(x, .1, .05, w - .3, top, paint)
        q.box(x, .19, .08, w - .38, .5, shade(paint, .82))
        wide = w - .5
        panes = max(round(wide / 1.5), 2)
        for k in range(panes):
            u, door = x - wide / 2 + (k + .5) * wide / panes, k == (0 if j % 2 else panes // 2)
            q.pane(u, .22, .12 if door else .5, wide / panes - .1, top - .45, rng.choice(GLASS) if rng.random() < .45 else LIT)
            if door:
                q.pane(u, .25, .12, wide / panes - .1, .34, INK)
        q.pane(x, .25, top - 1., wide, top - .93, paint)
        # The board for the sign, blank: shops come and go.
        q.box(x, .3, top - .3, w - .2, top + .45, shade(paint, .92), under=True)
        q.pane(x, .33, top - .06, (w - .2) * rng.uniform(.4, .65), top + .22, CHALK)
        q.box(x, .38, top + .45, w - .12, top + .54, TRIM)
        if rng.random() < awnings:
            color = rng.choice(AWNINGS)
            stripes = rng.random() < .15
            parts = max(5, round((w - .4) / .5)) | 1 if stripes else 1
            for s in range(parts):
                q.slope(x - (w - .4) / 2 + (s + .5) * (w - .4) / parts, (w - .4) / parts, .3, top - .35, 1.35, top - .9,
                        CHALK if s % 2 else color)
        elif rng.random() < .3:
            q.box(x, 1.2, top - .5, w - .3, top - .38, INK, under=True)


def arcade(ring, shops):
    """The shopfronts of a building with several shops, each on the wall it is nearest to: their middles along it and widths, by
    the corner the wall starts at."""
    out = {}
    if len(shops) < 3:
        return out
    for x in shops:
        spots = []
        for a, c in zip(ring[:-1], ring[1:]):
            long = np.hypot(*(c - a))
            if long > 6:
                u = float(np.clip((x - a) @ (c - a) / long, 3, long - 3))
                spots.append((np.hypot(*(a + (c - a) * u / long - x)), tuple(a), u, long))
        if spots and min(spots)[0] < 25:
            _, a, u, long = min(spots)
            out.setdefault(a, []).append((u, long))
    for a, some in out.items():
        some.sort()
        # Each is as wide as the way to the next one leaves it.
        ends = [0] + [(p[0] + q[0]) / 2 for p, q in zip(some, some[1:])] + [some[0][1]]
        out[a] = [(u, min(11, 2 * min(u - lo, hi - u))) for (u, _), lo, hi in zip(some, ends, ends[1:]) if min(u - lo, hi - u) > 1.6]
    return out


def cornice(q, top, color):
    q.box(q.w / 2, .2, top - .5, q.w + .1, top - .38, shade(color, .87))
    q.box(q.w / 2, .38, top + .28, q.w + .3, top + .5, TRIM, under=True)


def rim(m, area, z, high, color):
    """A low wall around a flat roof."""
    for part in sh.get_parts(area):
        inner = part.buffer(-.28, join_style="mitre")
        if part.geom_type != "Polygon" or inner.is_empty or inner.geom_type != "Polygon":
            continue
        out = part.buffer(.05, join_style="mitre")
        m.walls(out, z(high - .1), z(high + .5), shade(color, .93))
        m.walls(sh.Polygon(inner.exterior).reverse(), z(high), z(high + .5), shade(color, .8))
        m.flat(sh.Polygon(out.exterior, [inner.exterior]), z(high + .5), TRIM)


def units(b, area, high, grid):
    """Machines on a flat roof, where the scan has something small and higher than it: x, y, width, depth and height."""
    room = area.buffer(-1.6)
    if room.is_empty:
        return
    x0, y0, x1, y1 = room.bounds
    x, y = np.meshgrid(np.arange(x0, x1, .5), np.arange(y0, y1, .5))
    if x.size < 4:
        return
    h = grid.sample("solid", x, y, 0) - b["base"] - high
    label, n = nd.label((h > .5) & (h < 3.9) & sh.contains_xy(room, x, y))
    for j, spot in enumerate(nd.find_objects(label)):
        here = label[spot] == j + 1
        rows, cols = spot
        w, d = (cols.stop - cols.start) * .5, (rows.stop - rows.start) * .5
        if here.sum() < 6 or max(w, d) > 8 or here.sum() * .25 < .31 * w * d:
            continue
        yield (float(x[spot][here].mean()), float(y[spot][here].mean()), max(.65, w - .5), max(.65, d - .5),
               min(2., float(np.percentile(h[spot][here], 70))))


def pieces(b):
    """The walls buildings.draw makes: outline, foot, top and whether a flat roof lies on it."""
    if b["kind"] == "flat":
        return [(q, low, high, True) for area, low, high, _ in b["parts"] for q in sh.get_parts(area) if q.geom_type == "Polygon"]
    parts = b["parts"] if b["kind"] == "home" else [b]
    return [(affinity.rotate(sh.box(*p["box"]), b["turn"], origin=b["middle"], use_radians=True), 0., p["eaves"], False) for p in parts]


def lights(rng, floors):
    """Which floors are mostly lit after dark."""
    return [rng.random() < .3 for _ in range(floors)]


def dress(m, put, b, kind, grid, level, over, facing, shops=()):
    """Draws a building's details. `level` is the height of the ground at a place. `over` says how high
    the building beside it is at each place. `facing` says of a wall's middle and direction whether a street or parking lies before it. `shops` are the places of the
    shops in it. Returns its rooftop units, to be placed."""
    rng = np.random.default_rng(b["seed"])
    foot, color = float(f.stand(*b["middle"], b["base"])), buildings.wall(b)
    # Not quite the wall's own paint, so that no windows are drawn on it by the shader.
    side, found = shade(color, .97), []
    whole = pieces(b)
    floors = max(1, round(b["top"] / FLOOR))
    on = lights(rng, floors + 1)
    done = False

    def glass(floor):
        return LIT if rng.random() < (.8 if on[min(floor, floors)] else .1) else str(rng.choice(GLASS))
    for area, low, high, flat in whole:
        ring = np.asarray(sh.orient_polygons(area).exterior.coords)[:, :2]
        fronts, doors = [], arcade(ring, shops) if kind == "store" and low == 0 else {}
        # What of the building stands as high as this part: a tower's walls show over its lower floors.
        mass = sh.union_all([p[0] for p in whole if p[2] >= high - .1])
        sh.prepare(mass)
        for a, c in zip(ring[:-1], ring[1:]):
            if np.hypot(*(c - a)) < .4:
                continue
            middle = (a + c) / 2
            rise = max(0., (level(*middle) - foot) / K) if low == 0 else 0.

            def z(h):
                return foot + h * K
            q = Face(m, a, c, lambda h: z(h + rise) if h < 4.5 else z(max(h, rise)))
            plain = Face(m, a, c, z)
            plain.shape([(0, low - (.0 if low else 1.)), (q.w, low - (.0 if low else 1.)), (q.w, high), (0, high)], .04, side)
            tall = high - rise
            if low and tall - low < 2.4 or q.w < 1.6:
                continue
            inside = mass.contains(sh.Point(q.spot(q.w / 2, .5)))
            if inside:
                continue
            front = low == 0 and facing(middle, q.n)
            if front:
                fronts.append(q.w)
            first = low

            def row(step, wide, floor0, sill, tall_):
                n = max(1, int((q.w - .6) / step))
                gap = q.w / n
                us = (np.arange(n) + .5) * gap
                spots = q.a + q.e * us[:, None] + q.n * 1.2
                beside = np.where(sh.contains_xy(mass, *spots.T), 999, over(b, *spots.T))
                at = first + floor0
                k = 0
                while at + sill + tall_ < high - .35:
                    for u in us[beside <= at + .5]:
                        window(put, plain, u, at + sill, min(wide, gap - .5), at + sill + tall_, glass(k))
                    at += FLOOR
                    k += 1
            if kind in ("shop", "store"):
                shop = min(4.1, tall * .82)
                if front and kind == "shop" and q.w > 2.4 and tall > 2.8:
                    storefronts(q, rng, shop)
                    if tall - shop > 2.8:
                        rows = max(1, round((tall - shop - .9) / 4.2))
                        each, n = (high - shop - rise - 1.1) / rows, max(1, round(q.w / 3.2))
                        arch = b["seed"] % 5 == 0
                        for r in range(rows):
                            for u in (np.arange(n) + .5) * q.w / n:
                                window(put, plain, u, shop + rise + .95 + r * each, min(q.w / n * .62, 2.3),
                                       shop + rise + .95 + (r + .74) * each, glass(r), "arch" if arch else "tall")
                        plain.box(q.w / 2, .24, shop + rise + .62, q.w, shop + rise + .74, TRIM)
                    if flat:
                        cornice(plain, high, color)
                elif front and kind == "store" and q.w > 14 and tuple(a) not in doors:
                    # Blank walls with one glass entrance under a raised front.
                    wide = min(.3 * q.w, 16)
                    u = q.w / 2
                    plain.box(u, .7, 0, wide + 3, high + 1.6, shade(color, 1.05))
                    n = max(4, round(wide / 1.9))
                    for k in range(n):
                        q.pane(u + (k + .5 - n / 2) * wide / n, .8, .1, wide / n - .14, min(4.4, tall * .7), LIT if k % 3 else GLASS[1])
                    q.box(u, 2.6, min(4.7, tall * .74), wide + 1, min(5., tall * .8), TRIM, back=.7, under=True)
                    plain.pane(u, .76, high - .6, wide * .55, high + .7, rng.choice(AWNINGS))
                    plain.pane(q.w / 2, .07, high - .9, q.w, high - .5, shade(color, .85))
                elif not front and kind == "shop" and tall > 5.5:
                    row(4.2, 1.2, 3.4, .7, 1.3)
                for u, wide in doors.get(tuple(a), ()) if low == 0 else ():
                    storefronts(Face(m, q.spot(u - wide / 2, 0), q.spot(u + wide / 2, 0), q.z), rng, shop, bay=wide)
            elif kind == "house":
                if high - low < 2.2:
                    continue
                if front and not done and q.w > 4:
                    done = True
                    u = q.w * (.24 if b["seed"] % 2 else .76)
                    up = .75
                    for s in range(3):
                        q.box(u, 1.9 - .5 * s, 0, 1.7, .25 * (s + 1), "cfc8b9")
                    q.pane(u, .1, up, 1.3, up + 2.35, TRIM)
                    q.pane(u, .14, up, 1., up + 2.15, rng.choice(DOORS))
                    if b["seed"] % 3:
                        q.box(u, 1.5, up + 2.45, 2.3, up + 2.65, TRIM, under=True)
                        for s in (-1, 1):
                            q.box(u + s * 1., 1.45, 0, .16, up + 2.45, TRIM, back=1.3)
                    far = q.w * (.68 if b["seed"] % 2 else .32)
                    if high > 5 and b["seed"] % 4 == 1:
                        # A bay from the ground to the eaves.
                        plain.box(far, .9, 0, 2.7, high - .1, shade(color, .99), top=TRIM)
                        out = Face(m, plain.spot(far - 1.35, .9), plain.spot(far + 1.35, .9), z)
                        for k in range(max(1, round(high / FLOOR))):
                            for s in (-.62, .62):
                                window(put, out, 1.35 + s, k * FLOOR + 1.1, .85, k * FLOOR + 2.7, glass(k))
                    else:
                        window(put, q, far, 1.15, min(1.9, q.w * .3), 2.55, glass(0))
                    if high > 5.4:
                        for u in np.arange(1, max(2, int(q.w / 2.8)) + 1) * q.w / (max(2, int(q.w / 2.8)) + 1):
                            if b["seed"] % 4 != 1 or abs(u - far) > 2:
                                window(put, plain, u, high - 2.15, 1., high - .65, glass(1))
                else:
                    row(3.4, .95, .15, 1., 1.45)
                # A wall that hides the roof has no eaves, and those of the walls beside it end at it.
                if not flat and not (b.get("flush") and over(b, *q.spot(q.w / 2, 0))[0] >= 999):
                    plain.box(q.w / 2, .42, high - .28, q.w + (0 if b.get("flush") else .7), high - .02, TRIM)
            elif kind == "flats":
                row(3., 1.35, .1, .95, 1.5)
                if front:
                    q.box(q.w / 2, 1.5, 2.9, 3.2, 3.1, INK, under=True)
                    q.pane(q.w / 2, .2, .1, 2.2, 2.6, LIT)
                    if b["seed"] % 2 and tall > 6:
                        for u in (np.arange(int(q.w / 6.2)) + .5) * 6.2:
                            for k in range(1, int((high - 1) / FLOOR)):
                                plain.box(u, 1.3, k * FLOOR + .1, 2.8, k * FLOOR + 1.1, shade(color, .84), under=True)
            elif kind in ("office", "tower"):
                n = max(1, round(q.w / (3.2 if kind == "tower" else 4.4)))
                bands, strip = kind == "tower" and b["seed"] % 3 != 0, q.w / n
                beside = over(b, *q.spot(q.w / 2, 1.5))[0]
                for k in range(int(low / FLOOR), int((high - .6) / FLOOR)):
                    sill = k * FLOOR
                    if sill < low or sill + .5 < beside:
                        continue
                    if bands:
                        # Lit floors are lit in stretches.
                        for s in range(0, n, 4):
                            wide = min(4, n - s) * strip
                            plain.pane(s * strip + wide / 2, .1, sill + .9, wide - .02, sill + 2.75, glass(k))
                    else:
                        for s in range(n):
                            window(put, plain, (s + .5) * strip, sill + .8, strip * .62, sill + 2.6, glass(k), "plain")
                if bands and q.w > 5:
                    for s in range(n + 1):
                        plain.box(min(max(s * strip, .12), q.w - .12), .3, low + .5, .22, high, shade(color, 1.03))
                if front and tall > 3:
                    q.box(q.w / 2, 1.8, 3., min(6, q.w * .5), 3.25, INK, under=True)
                    q.pane(q.w / 2, .26, .1, min(5, q.w * .45), 2.9, LIT)
            elif kind == "shed" and front and q.w > 7 and tall > 3.4:
                for u in (np.arange(max(1, int(q.w / 9))) + .5) * q.w / max(1, int(q.w / 9)):
                    q.pane(u, .1, .05, 3.8, min(4., tall - .5), CAP)
                    q.pane(u, .14, .05, 3.4, min(3.8, tall - .7), shade(CAP, .86))
        if flat and area.area > (200 if kind == "flats" else 60):
            rim(m, area, z, high, color)
            higher = [p[0] for p in whole if p[1] >= high - .1 and p[1] > 0]
            bare = area.difference(sh.union_all(higher).buffer(.5)) if higher else area
            found += [(x, y, w, d, h, z(high), b["turn"]) for x, y, w, d, h in units(b, bare, high, grid)]
    return found
