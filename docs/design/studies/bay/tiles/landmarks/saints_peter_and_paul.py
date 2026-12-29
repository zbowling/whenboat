"""Saints Peter and Paul Church, 666 Filbert Street: two pinnacled spires over a gabled front with a rose window, a deep round
portal and a gold cross, facing Washington Square. Heights and widths are the scan's unless a comment says otherwise."""
import math
import numpy as np, shapely as sh

PLACE = (-122.410272, 37.801587)
TURN = 9.2
SITE = [(-11.7, -25.9), (23.2, -25.9), (23.2, 25.6), (-22.3, 25.6), (-22.3, 12.4), (-11.7, 12.4)]

# GLASS and BELL are paints that light up at night.
STONE, SIDE, TRIM, TOWER, SPIRE = "e7decd", "dfd6c5", "f3ecde", "f0e9db", "e4dccb"
SHADE, DARK, GLASS, ROOF, NAVE, GOLD, WOOD, WORDS, BELL = (
    "b3a797", "6f6c6a", "19455e", "c9c4b9", "d6d1c6", "dfb245", "85583f", "c08a6c", "19394e")
FRONT, MIDDLE = -24.7, 7.0   # the street wall, and the middle of the front
TOWERS = (-3.8, 17.8)
DECK = -19.9                 # the middle of both towers, front to back
PIER, EAVES, PEAK = 9.4, 27.4, 32.4


class Wall:
    """Drawing on an upright plane: u to the right as seen from outside, z up, `out` toward the viewer."""
    def __init__(self, m, x, y, side=0):
        self.m, self.x, self.y, t = m, x, y, math.radians(90 * side)
        self.c, self.s = math.cos(t), math.sin(t)

    def at(self, u, z, out):
        return (self.x + u * self.c + out * self.s, self.y + u * self.s - out * self.c, z)

    def flat(self, area, out, color):
        import mapbox_earcut
        for q in sh.get_parts(area):
            q = sh.orient_polygons(q)
            rings = [np.asarray(r.coords)[:-1] for r in (q.exterior, *q.interiors)]
            v = np.concatenate(rings)
            for a, b, c in v[mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))].reshape(-1, 3, 2):
                turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                self.m.face([self.at(*p, out) for p in ((a, b, c) if turn > 0 else (a, c, b))], color)

    def slab(self, area, back, out, color, edge=None, behind=False):
        """An area with thickness, its front at `out`."""
        self.flat(area, out, color)
        for q in sh.get_parts(area):
            q = sh.orient_polygons(q)
            for r in (q.exterior, *q.interiors):
                p = np.asarray(r.coords)
                for a, b in zip(p, p[1:]):
                    self.m.face([self.at(*a, out), self.at(*a, back), self.at(*b, back), self.at(*b, out)], edge or color)
        if behind:
            Wall.turned(self).flat(sh.transform(area, lambda v: v * (-1, 1)), -back, color)

    def turned(self):
        w = Wall(self.m, self.x, self.y)
        w.c, w.s = -self.c, -self.s
        return w


def bar(u0, u1, z0, z1):
    return sh.box(u0, z0, u1, z1)


def arch(u, wide, low, high, n=6):
    """A round-topped opening."""
    r = wide / 2
    return sh.Polygon([(u - r, low), (u + r, low)] + [(u + r * math.cos(t), high - r + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)])


def disc(u, z, r, n=24):
    return sh.Polygon([(u + r * math.cos(t), z + r * math.sin(t)) for t in 2 * math.pi * np.arange(n) / n])


def peak(u, half, low, eaves, top):
    return sh.Polygon([(u - half, low), (u + half, low), (u + half, eaves), (u, top), (u - half, eaves)])


def cross(m, x, y, z, high, color, thick=.14):
    m.box(x, y, thick * 2, thick * 2, z, z + high, color)
    m.box(x, y, high * .62, thick * 2, z + high * .56, z + high * .56 + thick * 2.2, color)


def pinnacle(m, x, y, r, low, high, plain):
    """An open turret with a pointed cap."""
    neck = low + (high - low) * .45
    if plain:
        m.loft(m.ring(x, y, r, low, 4, 45), m.ring(x, y, r, neck, 4, 45), TOWER)
        m.taper(x, y, r * 1.1, 0, neck, high, SPIRE, 4, 45)
        return
    m.taper(x, y, r, r, low, neck, TOWER, 4, 45)
    for k in range(4):
        Wall(m, x, y, k).flat(arch(0, r * .62, low + .5, neck - .25, 4), r * .707 + .04, DARK)
    m.taper(x, y, r * 1.25, r * 1.25, neck, neck + .3, TRIM, 4, 45)
    m.taper(x, y, r * 1.05, 0, neck + .3, high, SPIRE, 8, 22.5)


def coping(w, u, half, eaves, top, back, out, plain, teeth=0, drop=.75):
    """The stepped edge of a gable, with its row of little arches below."""
    rise = (top - eaves) / half
    band = sh.Polygon([(u - half, eaves - drop), (u, top - drop), (u + half, eaves - drop), (u + half, eaves), (u, top), (u - half, eaves)])
    w.slab(band, back, out, TRIM, behind=True)
    for i in range(teeth):
        v = (i + .5) / teeth * 2 * half - half
        z = top - abs(v) * rise - drop
        wide = half / teeth
        w.flat(sh.Polygon([(u + v - wide / 2, z - 1.0), (u + v + wide / 2, z - 1.0), (u + v + wide / 2, z - .15), (u + v - wide / 2, z - .15)]), .05, SHADE)


def tower(m, x, clock, plain):
    y = DECK
    h = PIER / 2
    m.box(x, y, PIER, PIER, 20, EAVES, STONE, ROOF)
    # Gables on the street side and the outer side, and a parapet all around.
    for k in range(4):
        if plain and k:
            break
        w = Wall(m, x, y, k)
        w.slab(peak(0, h - 1.2, EAVES - .5, EAVES, EAVES + 2.2), h - .7, h + .02, STONE, behind=True)
        if not plain:
            coping(w, 0, h - 1.2, EAVES + .1, EAVES + 2.4, h - .8, h + .3, plain, 7 if k == 0 else 0)
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        px, py = x + a * (h - .95), y + b * (h - .95)
        if not plain:
            m.box(px, py, 2.1, 2.1, EAVES - 1.4, EAVES + .7, TRIM)
        pinnacle(m, px, py, 1.15, EAVES + (0 if plain else .7), 36.2, plain)
    # The belfry.
    s, top = 3.15, 40.4
    m.box(x, y, 2 * s, 2 * s, EAVES, top, TOWER, ROOF)
    for k in range(4):
        w = Wall(m, x, y, k)
        if not plain or k % 2 == 0:
            w.slab(peak(0, s - .5, top - .6, top, top + 2.5), s - .7, s + .12, TOWER, behind=True)
        if plain:
            w.flat(arch(0, 2.9, 30.2, 37.2, 4), s + .06, BELL)
            continue
        coping(w, 0, s - .5, top, top + 2.6, s - .8, s + .32, plain, drop=.4)
        w.slab(arch(0, 3.9, 29.6, 37.9, 8).difference(arch(0, 2.9, 29.6, 37.4, 8)), s, s + .28, TRIM)
        w.flat(arch(0, 2.9, 29.6, 37.4, 8), s + .05, BELL)
        for u in (-.5, .5):
            w.slab(bar(u - .13, u + .13, 29.6, 35.4), s, s + .2, TRIM)
        w.slab(bar(-1.45, 1.45, 35.3, 35.6), s, s + .2, TRIM)
        w.slab(bar(-1.7, 1.7, 29.4, 30.5), s, s + .3, TRIM)
        if k == 0 and clock:
            w.flat(disc(0, 39.8, 1.35, 16), s + .36, "f2ecdf")
            w.flat(disc(0, 39.8, 1.35, 16).difference(disc(0, 39.8, .98, 16)), s + .4, DARK)
            w.flat(bar(-.1, .1, 39.8, 40.7), s + .4, DARK)
            w.flat(bar(0, .75, 39.7, 39.9), s + .4, DARK)
        else:
            for u in (-1.2, -.6, 0, .6, 1.2):
                w.flat(arch(u, .34, 38.7, 40.9 - abs(u) * .9, 4), s + .16, SHADE)
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        px, py = x + a * (s - .2), y + b * (s - .2)
        if not plain:
            m.box(px, py, 1.5, 1.5, EAVES, top + .3, TOWER, TRIM)
        pinnacle(m, px, py, .85, top + (-.1 if plain else .3), 46.6, plain)
    # The lantern and the spire, eight-sided.
    n = 6 if plain else 8
    m.taper(x, y, 2.75, 2.55, top, 44.6, TOWER, n, 22.5)
    m.taper(x, y, 2.95, 2.95, 44.6, 45.5, TRIM, n, 22.5)
    m.taper(x, y, 1.6 if not plain else 2.05, 1.6 if not plain else 2.05, 45.5, 50.2, BELL if not plain else TOWER, n, 22.5)
    if not plain:
        for i in range(n):
            t = math.radians(22.5 + 45 * i)
            m.taper(x + 1.95 * math.cos(t), y + 1.95 * math.sin(t), .36, .32, 45.5, 50.0, TRIM, 4, math.degrees(t))
        m.taper(x, y, 2.2, 2.2, 49.4, 50.0, TOWER, n, 22.5)
    m.taper(x, y, 2.5, 2.5, 50.0, 50.8, TRIM, n, 22.5)
    if not plain:
        for i in range(n):
            t = math.radians(22.5 + 45 * i)
            m.taper(x + 2.1 * math.cos(t), y + 2.1 * math.sin(t), .3, 0, 50.8, 52.4, TRIM, 4)
    m.taper(x, y, 1.85, .22, 50.8, 59.6, SPIRE, n, 22.5)
    if not plain:
        m.taper(x, y, .42, .42, 59.4, 59.8, TRIM, 6)
    cross(m, x, y, 59.8, 2.4, GOLD, .13)


def front(m, plain):
    w = Wall(m, MIDDLE, FRONT)
    half = (TOWERS[1] - TOWERS[0] - PIER) / 2
    spring, r = 10.6, 4.3
    door = arch(0, 2 * r, 5.2, spring + r, 4 if plain else 14)
    w.slab(bar(-half, half, -1, EAVES).difference(door), -3.2, 0, STONE)
    w.slab(peak(0, half, EAVES - .1, EAVES, PEAK), -1.1, 0, STONE, behind=True)
    cross(m, MIDDLE, FRONT + .55, PEAK, 4.2, GOLD, .24)
    w.flat(door, -3.0 if not plain else -1.5, SHADE)
    for x in TOWERS:
        Wall(m, x, FRONT).slab(bar(-PIER / 2, PIER / 2, -1, EAVES), -4, 0, STONE)
    rose = 22.6
    if plain:
        w.flat(disc(0, rose, 2.7, 7), .1, TRIM)
        w.flat(disc(0, rose, 2.15, 7), .16, GLASS)
        w.flat(bar(-half + .7, half - .7, 16.4, 18.6), .1, SHADE)
        coping(w, 0, half, EAVES + .2, PEAK + .3, -1.2, .35, plain)
        for x in TOWERS:
            Wall(m, x, FRONT).flat(bar(-3.3, 3.3, 16.4, 18.6), .1, SHADE)
        return
    coping(w, 0, half, EAVES + .2, PEAK + .3, -1.2, .4, plain, 15)

    # The portal: round arches one inside the other, a carved half circle and the doors.
    for i, color in enumerate((TRIM, STONE, TRIM, SIDE)):
        a, b = r - .45 * i, r - .45 * (i + 1)
        w.slab(arch(0, 2 * a, 5.2, spring + a, 14).difference(arch(0, 2 * b, 5.1, spring + b, 14)), -3, .25 - .7 * i, color)
    w.slab(arch(0, 2 * r + .9, 10.2, spring + r + .45, 14).difference(arch(0, 2 * r, 10.1, spring + r, 14)), 0, .3, TRIM)
    w.flat(arch(0, 5, 10.5, 13.1, 10), -2.6, TRIM)
    w.flat(arch(0, 3.6, 10.9, 12.7, 8), -2.55, SHADE)
    w.flat(disc(0, 11.7, .65, 10), -2.5, TRIM)
    w.flat(bar(-2.5, 2.5, 5.2, 10.4), -2.6, WOOD)
    for u in (-.9, .9):
        w.flat(bar(u - .7, u + .7, 5.6, 9.6), -2.55, "6d4632")
    for i in range(3):
        m.box(MIDDLE, FRONT - .45 + .15 * i, 9.4 - .5 * i, 1.0 - .3 * i, 2, 4.5 + .25 * i, "d2cabd")
    m.box(MIDDLE, FRONT + 1.5, 8.6, 3, 2, 5.2, "d2cabd")

    # The rose window.
    w.slab(disc(0, rose, 2.95).difference(disc(0, rose, 2.3)), 0, .35, TRIM)
    w.flat(disc(0, rose, 2.35), .06, GLASS)
    holes = [disc(1.72 * math.cos(t), rose + 1.72 * math.sin(t), .38, 6) for t in 2 * math.pi * np.arange(12) / 12]
    w.flat(disc(0, rose, 2.32).difference(disc(0, rose, 1.55)).difference(sh.union_all(holes)), .14, TRIM)
    for t in 2 * math.pi * (np.arange(12) + .5) / 12:
        c, s = math.cos(t), math.sin(t)
        w.flat(sh.Polygon([(.4 * c + .07 * s, rose + .4 * s - .07 * c), (1.6 * c + .07 * s, rose + 1.6 * s - .07 * c),
                           (1.6 * c - .07 * s, rose + 1.6 * s + .07 * c), (.4 * c - .07 * s, rose + .4 * s + .07 * c)]), .14, TRIM)
    w.flat(disc(0, rose, .5, 10), .16, TRIM)

    # The galleries, twelve arches in the middle and five at each side, over a carved band.
    def gallery(w, half, n):
        w.slab(bar(-half, half, 15.4, 16.2), 0, .4, TRIM)
        w.flat(bar(-half, half, 15.0, 15.4), .06, SHADE)
        step = 2 * half / n
        holes = [arch(-half + (i + .5) * step, step * .7, 16.2, 18.7, 4) for i in range(n)]
        w.slab(bar(-half, half, 16.2, 19.2).difference(sh.union_all(holes)), 0, .4, TRIM, SIDE)
        w.flat(bar(-half, half, 16.2, 19.0), .05, SHADE)
        for i in range(n):
            w.flat(arch(-half + (i + .5) * step, step * .34, 16.4, 18.3, 4), .1, DARK)
    gallery(w, half - .1, 12)

    for x in TOWERS:
        w = Wall(m, x, FRONT)
        gallery(w, 3.3, 5)
        # A round carved panel, and a small door under a pointed hood.
        w.slab(disc(0, 12.8, 2.0, 20).difference(disc(0, 12.8, 1.65, 20)), 0, .22, TRIM)
        w.flat(disc(0, 12.8, 1.65, 20), .05, SHADE)
        w.flat(disc(0, 12.8, 1.2, 16), .1, TRIM)
        w.slab(peak(0, 1.7, 3, 8.2, 9.8), 0, .35, TRIM)
        w.flat(arch(0, 2.2, 3, 8.2, 8), .4, SHADE)
        w.flat(bar(-.8, .8, 3, 6.6), .45, WOOD)
        for u, z in ((-2.6, 22), (2.6, 22), (2.6, 24.8)):
            w.flat(bar(u - .3, u + .3, z - .5, z + .5), .05, DARK)
    # Piers up the front, and the band of words across it.
    for x in TOWERS:
        for u in (-1, 1):
            w = Wall(m, x + u * (PIER / 2 - .7), FRONT)
            w.slab(bar(-.7, .7, -1, EAVES - .9), 0, .5, STONE)
            w.slab(bar(-.8, .8, EAVES - .9, EAVES + .7), -.5, .65, TRIM)
            for v in (-.25, .25):
                w.flat(bar(v - .07, v + .07, 11.6, EAVES - 1.4), .55, SHADE)
        w = Wall(m, x, FRONT)
        w.slab(bar(-3.3, 3.3, 10.0, 10.7), 0, .12, TRIM)
        w.flat(bar(-3.1, 3.1, 10.17, 10.53), .17, WORDS)


def draw(m, plain):
    left, right, back = -8.5, 22.5, 24.2
    # The body, set back in the middle for the depth of the portal, and its roof behind a low wall.
    inner = (MIDDLE - 6.1, MIDDLE + 6.1)
    body = [(left, FRONT + 4), (inner[0], FRONT + 4), (inner[0], FRONT + 3.2), (inner[1], FRONT + 3.2), (inner[1], FRONT + 4),
            (right, FRONT + 4), (right, back), (left, back)]
    m.prism(body, -1, 24.3, SIDE, ROOF)
    rim = sh.box(left, DECK + PIER / 2, right, back)
    m.prism(rim.difference(rim.buffer(-.6, join_style="mitre")), 24.2, 25.4, TRIM)
    m.box(MIDDLE, -.7, 13.6, 29, 24.3, 26, SIDE, NAVE)
    m.hip(MIDDLE, -.7, 13.6, 29, 26, 26.8, NAVE, .3)
    m.box(1, 20.9, 6, 5, 24.3, 29.3, SIDE, ROOF)
    # The low aisle beside the yard, and the wing behind it.
    m.box(-10, -1.2, 3.2, 26.4, -1, 8.9, STONE, ROOF)
    m.box(-15, 18.6, 13.2, 11.8, -1, 15.5, "cfc8ba", ROOF)
    m.box(-11, 21.2, 4, 5.6, 15, 19.8, SIDE, ROOF)
    for x, clock in zip(TOWERS, (True, False)):
        tower(m, x, clock, plain)
    front(m, plain)
    # Tall windows between shallow buttresses, their number a guess.
    for x, side, ys in ((left, 3, (-10.8, -6.3, -1.8, 2.7, 7.2)), (right, 1, (-10.8, -6.3, -1.8, 2.7, 7.2, 11.7, 16.2))):
        w = Wall(m, x, 0, side)
        for y in ys:
            u = y if side == 1 else -y
            if plain:
                w.flat(arch(u, 1.7, 13, 21.5, 2), .08, GLASS)
                continue
            w.slab(arch(u, 2.3, 12.6, 21.9, 6).difference(arch(u, 1.6, 13, 21.5, 6)), 0, .2, TRIM)
            w.flat(arch(u, 1.7, 12.9, 21.6, 6), .06, GLASS)
        if not plain:
            for y in (*ys, ys[-1] + 4.5):
                u = (y if side == 1 else -y) - 2.25 * (1 if side == 1 else -1)
                w.slab(bar(u - .45, u + .45, -1, 23.6), 0, .5, STONE)
