"""555 California Street: a dark granite tower whose faces are folded into bays all the way up, the bays ending at different
heights near the top, under a bare granite crown. The front is on California Street, at -y."""
import math
import shapely as sh

PLACE = (-122.403717, 37.792103)
TURN = 8.9
SITE = [(36, -24), (-36, -24), (-44, -17), (-44, 17), (-36, 24), (36, 24)]

GRANITE, SHADE, ROOF, CROWN = "987a71", "7f655f", "ab958c", "a28177"
PANE, LIT, LOUVER, FAR = "2c4452", "19394e", "c3b2a9", "545d68"
MIDDLE = -3.85
LONG = [(-35.5, -21.9), (-32, -19.8), (-28.8, -22), (-26.2, -20.3), (-23.7, -22), (-20.1, -20.3), (-17.1, -22), (-14, -20.3), (-10.5, -22),
        (-7.6, -20.3), (-4.7, -22), (-1.5, -20.3), (1.8, -22), (4.7, -20.3), (7.6, -22), (10.5, -20.3), (14.2, -22), (16.5, -20.3), (19.7, -22),
        (23, -20.1), (27.8, -21.9)]
END = [(-38.9, -19.4), (-41.2, -15.7), (-39.9, -12.8), (-41.9, -9.8), (-40, -6.6), (-41.9, -3.2), (-40, 0)]


def whole():
    """The outline from the plaza up, the same on both long sides and at both ends."""
    west = END + [(x, -y) for x, y in END[-2::-1]]
    south, north = LONG, [(x, -y) for x, y in LONG[::-1]]
    east = [(2 * MIDDLE - x, y) for x, y in west]
    return sh.Polygon([*south, *east, *north, *west[::-1]])


def folded(x0, x1, y, deep, points):
    """An area whose long sides are folded: out to `y` at the points, and `deep` less between them."""
    south = [(x0, -y + deep)]
    for a, b in zip(points, points[1:]):
        south += [(a, -y), ((a + b) / 2, -y + deep)]
    south += [(points[-1], -y), (x1, -y + deep)]
    return sh.Polygon([*south, *((x, -y) for x, y in south[::-1])])


PEAKS = [x for x, _ in LONG[2:-2:2]]
FOLDS = [x for x, _ in LONG[1:-1:2]]


def levels(z):
    """The tower's parts from the lowest top to the highest: each an area and its top. `z` is the scan's level here."""
    full = whole()
    part = lambda x0, x1, y0, y1: full.intersection(sh.box(x0, y0, x1, y1))
    both = lambda x0, x1: sh.union_all([part(x0, x1, -30, -15), part(x0, x1, 15, 30)])
    corners = sh.union_all([part(a, b, c, d) for a, b in ((-50, -32), (23, 50)) for c, d in ((-30, -11.3), (11.3, 30))])
    main = sh.union_all([folded(-32, 23, 18.9, 1.8, PEAKS), corners, sh.box(-36, -11.3, 28.3, 11.3)])
    return [
        (both(-14, -1.5), 187 - z), (part(-50, -36, -5, 5), 187 - z), (both(-32, -14), 195 - z),
        (part(-50, -36, -11.3, -5), 195 - z), (part(-50, -36, 5, 11.3), 195 - z), (part(28.3, 50, -5, 5), 199 - z),
        (part(28.3, 50, -11.3, -5), 207 - z), (part(28.3, 50, 5, 11.3), 207 - z), (both(-1.5, 23), 207 - z),
        (folded(-32, 23, 20.3, 1.6, FOLDS), 215 - z), (main, 233.4 - z)]


def draw(m, plain):
    z = 2.7
    parts = [p for p in levels(z) if not plain or p[1] != 215 - z]
    foot, first = 19.9, 22.9
    full = whole()

    def below(x, y):
        """How high the parts in front reach at a place."""
        spot = sh.Point(x, y)
        return max([top for area, top in parts if area.buffer(.05).contains(spot)], default=foot)
    for area, top in parts:
        m.prism(area.simplify(.01), foot if top < 214 else 180 - z, top, GRANITE, ROOF)
    m.prism(sh.union_all([area for area, top in parts if top > 230 - z]).simplify(1 if plain else .01), foot, 181 - z, GRANITE)
    # The crown: machine rooms behind plain granite
    tops = [(a + b) / 2 for a, b in zip(PEAKS, PEAKS[1:])]
    crown = folded(-28.5, 22.4, 11.2, 1.9, tops)
    if plain:
        m.prism(crown.simplify(2.2), 230 - z, 245 - z, CROWN, ROOF)
    else:
        m.prism(crown.difference(crown.buffer(-1.1, join_style="mitre")), 230 - z, 245 - z, CROWN, ROOF)
        m.prism(crown.buffer(-1), 230 - z, 238.5 - z, CROWN, SHADE)
        m.box(-18, -3.4, 12, 7.4, 238 - z, 246.4 - z, CROWN, ROOF)
        m.box(11, .3, 20.5, 15.6, 238 - z, 245.2 - z, CROWN, ROOF)
    # The foot is drawn in, glass behind a row of piers
    m.prism(full.buffer(-3.4).simplify(2.5), -1, foot + .5, PANE)
    if not plain:
        m.prism(full.buffer(-1).simplify(2.2), -1, 5.4, SHADE, "c9bbb2")
        for x, y in full.exterior.coords[:-1]:
            if abs(y) < 20.6 and abs(x - MIDDLE) < 36.8 or 6 > abs(y) or abs(abs(y) - 12.8) < .1:
                m.box(x - (x - MIDDLE) * .02, y * .96, 1.5, 1.5, 5, foot + .2, GRANITE)

    pitch, count = 6.1, 0
    for area, top in parts:
        for shape in sh.get_parts(area):
            ring = list(sh.orient_polygons(shape).exterior.coords)
            for a, b in zip(ring, ring[1:]):
                long = math.dist(a, b)
                if long < 2:
                    continue
                dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
                low = below((a[0] + b[0]) / 2 + dy * .4, (a[1] + b[1]) / 2 - dx * .4)
                if low > top - (22 if plain else 3):
                    continue
                gap = .45 if long < 5 else .7
                wide = 1 if long < 6 or plain else round(long / 3.8)
                spots = [[(a[0] + dx * t, a[1] + dy * t) for t in (long * k / wide + gap, long * (k + 1) / wide - gap)] for k in range(wide)]
                if plain:
                    m.panel(*spots[0], max(low, foot + 1), top - 3, FAR, .15)
                    continue
                row = max(0, math.ceil((low - first + .6) / pitch))
                while first + row * pitch + 3.7 < top - 1:
                    at = first + row * pitch
                    # Two floors of louvers, where the machines are, and offices of which some are still lit at night
                    louver = row in (6, 22)
                    for u, v in spots:
                        count += 1
                        m.panel(u, v, at - (.9 if louver else 0), at + (4.6 if louver else 3.7),
                                LOUVER if louver else LIT if (count * 7919 + row * 31) % 11 < 4 else PANE, .12)
                    row += 1
