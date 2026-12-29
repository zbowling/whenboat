"""Ghirardelli Square: the brick chocolate factory around its courtyard, with the clock tower at Larkin and North Point, the
sign that faces the bay from the roofs, the old Woolen Mill at an angle, and the tile-roofed restaurants along Beach Street.
x runs east along North Point Street, and y north to Beach Street and the bay."""
import math
import shapely as sh

PLACE = (-122.4227, 37.8059)
TURN = 9.6
SITE = [(-86.5, -43.4), (38.9, -43.4), (38.9, -17), (42, -17), (42, 44.6), (-86.5, 44.6)]

BRICK, DARK, OLD, RUST = "bd6a54", "a65b49", "b36f5b", "b5604c"
TRIM, CREAM, PAVE, TILE = "e8d6b4", "f1e4c8", "cf9d86", "c9764f"
MILL, FLAT, ASH, SLATE, COPPER = "cc8f74", "a88877", "bdb6ab", "a5b3ba", "8fae9f"
GLASS, STEEL, LETTER, TREE, STONE = "19455e", "9c9890", "fffcf0", "8aa06c", "d9c6b2"
DIAL = "e9e2d2"  # lit at night
YARD = 10.3  # the courtyard

# The sign's letters, traced from its survey drawing: metres from each letter's left foot, holes after the outline.
LETTERS = {
    "G": [[(2.2, 5.5), (3.6, 5.3), (4, 5.5), (4.3, 5.4), (4.3, 4.4), (4.1, 4.3), (3.6, 4.9), (2.8, 5.2), (1.9, 5.1), (1.4,
          4.7), (0.9, 3.7), (0.8, 2.5), (0.9, 1.3), (1.4, 0.6), (2, 0.4), (2.6, 0.3), (3.3, 0.6), (3.8, 0.9), (3.8, 2.6),
          (3.6, 2.9), (3.1, 2.9), (3.2, 3.3), (5.2, 3.3), (5.3, 3), (4.7, 2.8), (4.5, 2.5), (4.5, 1), (4.4, 0.7), (3.7,
          0.2), (2.8, -0.1), (1.7, 0), (0.8, 0.5), (0.3, 1.3), (0, 2.2), (0.1, 3.4), (0.6, 4.5), (1.3, 5.2)]],
    "h": [[(1.2, 5.6), (1.2, 3.1), (3, 3.6), (3.7, 3.6), (4, 3.4), (4.1, 0.6), (4.7, 0.3), (4.6, 0), (2.9, 0), (2.8, 0.3),
          (3.4, 0.6), (3.4, 3), (3, 3.2), (1.2, 2.7), (1.2, 0.6), (1.9, 0.3), (1.8, 0), (0.1, 0), (0, 0.3), (0.6, 0.6),
          (0.6, 4.7), (0, 5), (0.1, 5.3)]],
    "i": [[(1.2, 3.7), (1.2, 0.6), (1.9, 0.3), (1.8, 0), (0.1, 0), (0, 0.3), (0.6, 0.6), (0.6, 2.8), (0.4, 3.1), (0, 3.1),
          (0.1, 3.4)]],
    "r": [[(1.2, 3.7), (1.2, 3), (3.1, 3.7), (3.7, 3.6), (3.9, 3.2), (3.4, 2.8), (3, 2.8), (2.6, 3.2), (1.2, 2.5), (1.2,
          0.6), (1.9, 0.3), (1.8, 0), (0.1, 0), (0, 0.3), (0.6, 0.6), (0.6, 2.8), (0, 3.1), (0.1, 3.4)]],
    "a": [[(1.8, 3.7), (0.6, 3.5), (0.3, 3.2), (0.3, 2.8), (0.7, 2.6), (1.1, 2.6), (1.5, 2.9), (1.5, 3.3), (2.2, 3.4),
          (2.9, 3.1), (3, 2.5), (0.6, 1.7), (0, 1.1), (0.1, 0.5), (0.6, 0.1), (1.4, -0.1), (2.3, 0), (3.1, 0.3), (3.5, 0),
          (4, 0.1), (4.3, 0.6), (3.8, 0.5), (3.7, 0.6), (3.6, 3.1), (2.8, 3.6)], [(3, 2.1), (3, 0.7), (1.8, 0.4), (1.2,
          0.4), (0.8, 0.6), (0.7, 1.1), (1, 1.4)]],
    "d": [[(3.6, 5.8), (2.5, 5.5), (2.4, 5.2), (3, 4.9), (3, 3.4), (2.1, 3.7), (1.3, 3.6), (0.6, 3.2), (0.1, 2.5), (0,
          1.6), (0.1, 1), (0.6, 0.4), (1.2, 0), (2.1, -0.1), (3, 0.2), (3.2, 0), (3.7, -0.1), (4.2, 0.2), (4.2, 0.5),
          (3.6, 0.5)], [(2, 3.2), (3, 2.9), (3, 0.8), (2.2, 0.4), (1.2, 0.7), (0.7, 1.6), (1, 2.7)]],
    "e": [[(1.7, 3.6), (1, 3.4), (0.4, 3), (0.1, 2.3), (0, 1.6), (0.2, 0.9), (0.8, 0.3), (1.4, 0), (2.1, -0.1), (3.2,
          0.4), (3.3, 0.5), (3.1, 0.8), (2.3, 0.3), (1.4, 0.4), (1, 0.8), (0.7, 1.8), (3.8, 1.9), (3.6, 2.6), (3.1, 3.2),
          (2.5, 3.6)], [(1.8, 3.2), (2.6, 3), (3, 2.2), (0.8, 2.2), (1.1, 2.9)]],
    "l": [[(1.2, 5.6), (1.2, 0.6), (1.9, 0.3), (1.7, 0), (0.1, 0), (0, 0.3), (0.6, 0.6), (0.6, 4.7), (0, 5), (0.1, 5.3)]],
}
WORD = [("G", 1.4), ("h", 7.5), ("i", 13.1), ("r", 15.6), ("a", 20.5), ("r", 26), ("d", 31.2), ("e", 36.8), ("l", 41.6), ("l", 44.2), ("i", 46.6)]
SIGN, FOOT = -28.4, 34.3  # its place on y, and the bottom of its letters


def row(m, a, b, count, low, high, wide=1.3, frame=True, margin=1.5):
    """Windows evenly along a wall, with pale stone above and below."""
    long = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    for k in range(count):
        at = margin + (long - 2 * margin) * (k + .5) / count
        def spot(u):
            return a[0] + dx * u, a[1] + dy * u
        if frame:
            m.panel(spot(at - wide / 2 - .3), spot(at + wide / 2 + .3), low - .35, high + .5, TRIM, .1)
        m.panel(spot(at - wide / 2), spot(at + wide / 2), low, high, GLASS, .18)


def battlements(m, a, b, z, step=2.4):
    long = math.dist(a, b)
    count = round(long / step)
    turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    for k in range(count):
        t = (k + .5) / count
        m.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, step * .52, .6, z, z + .8, BRICK, TRIM, turn)


def block(m, x0, y0, x1, y1, low, high, wall, roof, rim=0, trim=TRIM):
    """A flat-roofed building, with a parapet `rim` high."""
    m.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], low, high, wall, roof)
    if rim:
        area = sh.box(x0 - .1, y0 - .1, x1 + .1, y1 + .1)
        m.prism(area.difference(area.buffer(-.6, join_style="mitre")), high - .3, high + rim, wall, trim)


def ridge(m, x0, y0, x1, y1, line, eaves, top, color, over=0):
    """A roof with its ridge along x at `line`, hipped by `over` at each end; the walls end at `eaves`."""
    m.loft([(x0, y0, eaves), (x1, y0, eaves), (x1, y1, eaves), (x0, y1, eaves)],
           [(x0 + over, line, top), (x1 - over, line, top), (x1 - over, line, top), (x0 + over, line, top)], color)


def tree(m, x, y, z, r, high):
    m.taper(x, y, .25, .2, z, z + high * .4, "9a7f66", 4)
    m.taper(x, y, r * .7, r, z + high * .3, z + high * .55, TREE, 6)
    m.taper(x, y, r, .3, z + high * .55, z + high, TREE, 6)


def tower(m, plain):
    x, y, r = 35, -39.4, 3.3
    m.box(x, y, 2 * r, 2 * r, -1, 32.6, BRICK)
    m.box(x, y, 2 * r + .9, 2 * r + .9, 32.2, 33.7, CREAM, TRIM)
    m.taper(x, y, 4.3, 1, 33.7, 42.4, SLATE, 4, 45)
    m.box(x, y, 1.8, 1.8, 42.2, 43.4, CREAM)
    sides = [((x - r, y - r), (x + r, y - r)), ((x + r, y - r), (x + r, y + r)),
             ((x + r, y + r), (x - r, y + r)), ((x - r, y + r), (x - r, y - r))]
    for a, b in sides:
        dx, dy = (b[0] - a[0]) / (2 * r), (b[1] - a[1]) / (2 * r)
        nx, ny = dy, -dx
        cx, cy, z = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 28.7

        def flat(points, color, out):
            m.face([(cx + dx * u + nx * out, cy + dy * u + ny * out, z + v) for u, v in points], color)
        if plain:
            flat([(2.2 * math.cos(t), 2.2 * math.sin(t)) for t in (math.pi * k / 4 for k in range(8))], DIAL, .1)
            continue
        # A brick dial between cream corners: marks for the hours, and hands at twenty to nine.
        for k in range(12):
            t = math.pi / 6 * k
            c, s = math.cos(t), math.sin(t)
            flat([(2.0 * c + .22 * s, 2.0 * s - .22 * c), (2.65 * c + .22 * s, 2.65 * s - .22 * c),
                  (2.65 * c - .22 * s, 2.65 * s + .22 * c), (2.0 * c - .22 * s, 2.0 * s + .22 * c)], DIAL, .12)
        for t, size in ((-150, 2.1), (-170 + 360, 1.4)):
            c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
            flat([(.2 * s, -.2 * c), (size * c, size * s), (-.2 * s, .2 * c), (-.4 * c, -.4 * s)], DIAL, .16)
        m.panel(a, b, 24.6, 25.4, CREAM, .22)
        m.panel((cx - dx * .6, cy - dy * .6), (cx + dx * .6, cy + dy * .6), 20, 23, TRIM, .1)
        m.panel((cx - dx * .4, cy - dy * .4), (cx + dx * .4, cy + dy * .4), 20.3, 22.6, GLASS, .16)
        # A dormer at the foot of the roof.
        m.gable(cx - nx * 1.6, cy - ny * 1.6, 1.7, 2, 33.6, 36, 37.2, CREAM, CREAM, "x" if abs(nx) > .5 else "y", .1)
    if not plain:
        for u in (-1, 1):
            for v in (-1, 1):
                m.box(x + u * r, y + v * r, 1, 1, 13, 32.4, CREAM)
                m.taper(x + u * 3.2, y + v * 3.2, .6, .1, 33.7, 36, CREAM, 4, 45)
        m.taper(x, y, .15, 0, 43.4, 45, CREAM, 4)


def letter(m, name, at, plain):
    """One letter, read from the bay."""
    shapes = [sh.Polygon(LETTERS[name][0], LETTERS[name][1:])]
    if name == "i":
        shapes.append(sh.Polygon([(.98 + .33 * math.cos(t), 5.15 + .33 * math.sin(t)) for t in (math.pi * k / 3 for k in range(6))]))
    for q in shapes:
        q = sh.orient_polygons(q.simplify(.25) if plain else q)
        for t in sh.get_parts(sh.constrained_delaunay_triangles(q)):
            p = list(sh.orient_polygons(t).exterior.coords)[:3]
            m.face([(-at - u, SIGN + .3, FOOT + v) for u, v in p], LETTER)
            m.face([(-at - u, SIGN - .3, FOOT + v) for u, v in p[::-1]], STONE)
        if not plain:
            for r in (q.exterior, *q.interiors):
                p = list(r.coords)
                for (u, v), (s, t) in zip(p, p[1:]):
                    m.face([(-at - u, SIGN + .3, FOOT + v), (-at - u, SIGN - .3, FOOT + v),
                            (-at - s, SIGN - .3, FOOT + t), (-at - s, SIGN + .3, FOOT + t)], LETTER)


def sign(m, plain):
    for name, at in WORD:
        letter(m, name, at - 1.2, plain)
    if plain:
        return
    back = SIGN - .55
    for k in range(13):
        x = -.3 - 47 * k / 12
        low = 25.8 if x > -23 else 32.4
        m.rod((x, back, low), (x, back, 40), .1, STEEL, 3)
        m.rod((x, back - 4.4, low + 1), (x, back, 38), .07, STEEL, 3)
    for z in (30, 34.2, 36.2, 38):
        m.rod((-.3, back, z), (-47.3 if z > 33 else -23, back, z), .07, STEEL, 3)


def factory(m, plain):
    """The three buildings under the sign, and the clock tower's, along North Point Street."""
    fine = not plain
    # The Mustard building
    m.box(-3, -33.1, 40, 17.4, -1, 25.4, BRICK)
    ridge(m, -23, -41.8, 17, -24.4, -36.5, 25.4, 28.6, ASH)
    # The Cocoa building and the Chocolate building on Polk Street
    m.prism([(-84.7, -41.8), (-23, -41.8), (-23, -19.6), (-69, -19.6), (-69, -7.7), (-84.7, -7.7)], -1, 31, BRICK, ASH)
    ridge(m, -69.5, -41, -23.8, -20.4, -31, 31, 33.4, ASH)
    m.box(-41.3, -18.6, 4.6, 3, -1, 35.4, BRICK, TRIM)
    # The Clock building
    block(m, 19.5, -42, 36.7, -16.5, -1, 22, BRICK, "c9c2b6", 1.1)
    m.box(28.1, -29.25, 18, 26.3, 20.3, 21, TRIM)
    if not fine:
        return
    south = [((-84.7, -41.8), (-69, -41.8), 4), ((-69, -41.8), (-46, -41.8), 7), ((-46, -41.8), (-23, -41.8), 7)]
    for a, b, n in south:
        # The map levels the hill on this side, so the wall's rows go on down to it.
        for low in (2.4, 7.6, 12.8, 18, 23.2):
            row(m, a, b, n, low, low + 2.6, 1.3, low > 10)
    for low in (12.8, 18, 23.2):
        row(m, (-23, -19.6), (-38.8, -19.6), 5, low, low + 2.5)
        row(m, (-43.8, -19.6), (-69, -19.6), 8, low, low + 2.5)
        row(m, (-69, -19.6), (-69, -7.7), 4, low, low + 2.5)
        row(m, (-69, -7.7), (-84.7, -7.7), 4, low, low + 2.5)
    for low in (7.6, 12.8, 18, 23.2):
        row(m, (-84.7, -7.7), (-84.7, -41.8), 10, low, low + 2.6)
    for a, b in (((-23, -41.8), (17, -41.8)), ((17, -24.4), (-23, -24.4))):
        for low in (14.4, 19.6):
            row(m, a, b, 11, low, low + 2.7)
    row(m, (-23, -41.8), (17, -41.8), 11, 8.4, 11, 1.3, False)
    for a, b, n in (((19.5, -42), (31, -42), 4), ((36.7, -36), (36.7, -16.5), 6), ((36.7, -16.5), (19.5, -16.5), 5), ((19.5, -24.4), (19.5, -16.5), 0)):
        for low in (11.6, 16):
            row(m, a, b, n, low, low + 2.8, 1.7)
    # Cornices, quoins and battlements
    for a, b, z in (((-84.7, -41.8), (-23, -41.8), 28.4), ((-23, -19.6), (-69, -19.6), 28.4), ((-69, -19.6), (-69, -7.7), 28.4),
                    ((-69, -7.7), (-84.7, -7.7), 28.4), ((-84.7, -7.7), (-84.7, -41.8), 28.4), ((-23, -41.8), (17, -41.8), 23.6),
                    ((17, -24.4), (-23, -24.4), 23.6), ((17, -41.8), (17, -24.4), 23.6)):
        m.panel(a, b, z, z + .8, TRIM, .3)
        m.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, abs(a[0] - b[0]) + .5, abs(a[1] - b[1]) + .5, z + 2, z + 3.4, BRICK, TRIM)
        battlements(m, a, b, z + 3.4)
    for x, y, top in ((-84.7, -41.8, 31), (-84.7, -7.7, 31), (-69, -7.7, 31), (-69, -41.8, 31), (-46, -41.8, 31), (-23, -41.8, 31),
                      (17, -41.8, 26), (17, -24.4, 26), (-43.6, -17.1, 34.4), (-39, -17.1, 34.4)):
        m.box(x, y, 1, 1, 9, top, TRIM)
    m.panel((-39.4, -17.1), (-43.2, -17.1), 31.6, 32.4, TRIM, .2)


def mill(m, plain):
    """The Woolen Mill, turned from the street."""
    c, s = math.cos(math.radians(-14.3)), math.sin(math.radians(-14.3))

    def at(u, v, z=0):
        return -85.1 + u * c - v * s, 9.5 + u * s + v * c, z
    long, deep, eaves, top = 43.1, 16.4, 17.3, 19.9
    m.prism([at(u, v)[:2] for u, v in ((0, 0), (long, 0), (long, deep), (35, deep), (35, deep + 4), (23.5, deep + 4), (23.5, deep), (0, deep))],
            -1, eaves - .1, OLD, MILL)
    for u, flip in ((0, 1), (long, 0)):
        t = [at(u, 0, eaves - .2), at(u, deep, eaves - .2), at(u, deep / 2, top)]
        m.face(t[::-1] if flip else t, OLD)
    m.face([at(-.5, -.6, eaves - .1), at(long + .5, -.6, eaves - .1), at(long + .5, deep / 2, top), at(-.5, deep / 2, top)], MILL)
    m.face([at(long + .5, deep + .6, eaves - .1), at(-.5, deep + .6, eaves - .1), at(-.5, deep / 2, top), at(long + .5, deep / 2, top)], MILL)
    if plain:
        return
    for low in (5.6, 9.6, 13.6):
        row(m, at(long, deep)[:2], at(35, deep)[:2], 2, low, low + 1.9, 1.1, False)
        row(m, at(23.5, deep)[:2], at(0, deep)[:2], 7, low, low + 1.9, 1.1, False)
        row(m, at(0, deep)[:2], at(0, 0)[:2], 4, low, low + 1.9, 1.1, False)
    for low in (11, 14.2):
        row(m, at(0, 0)[:2], at(long, 0)[:2], 11, low, low + 1.9, 1.1, False)
        row(m, at(long, 0)[:2], at(long, deep)[:2], 3, low, low + 1.9, 1.1, False)


def beach(m, plain):
    """The Power House and the restaurants along Beach Street."""
    m.prism([(-84.6, 26.4), (-56, 24.6), (-55, 42.4), (-84.6, 42.4)], -1, 8.2, OLD, MILL)
    ridge(m, -85.2, 25.6, -54.6, 43, 33.6, 8.1, 11.4, MILL, 4)
    m.box(1.6, 32.8, 46, 20.6, -1, 12.9, DARK)
    m.box(-30.7, 32.7, 19, 17, -1, 11.8, DARK)
    ridge(m, -22.3, 21.4, 25.6, 43.6, 32.8, 12.8, 15.9, TILE, 9)
    ridge(m, -41, 23.4, -21.3, 42, 32.7, 11.8, 14.6, TILE, 6)
    if plain:
        return
    row(m, (-55, 42.4), (-84.6, 42.4), 7, 2.4, 6.4, 2, False)
    for a, b, n in (((24.6, 43.1), (-21.4, 43.1), 11), ((-21.4, 41.2), (-40.2, 41.2), 5)):
        long = math.dist(a, b)
        for k in range(n):
            at = a[0] - (k + .5) * long / n
            m.panel((at + 1.5, a[1]), (at - 1.5, a[1]), .4, 5.2, STONE, .1, 1.5)
            m.panel((at + 1.2, a[1]), (at - 1.2, a[1]), .4, 4.9, GLASS, .16, 1.2)
            m.panel((at + long / n * .44, a[1]), (at - long / n * .44, a[1]), 7.4, 11.4, GLASS, .12)
        m.box((a[0] + b[0]) / 2, a[1], long, 1.4, 6.2, 6.8, STONE)
    row(m, (24.6, 22.5), (24.6, 43.1), 5, 7.4, 11.4, 3.4, False)
    row(m, (-21.4, 22.5), (24.6, 22.5), 11, 10.6, 12.4, 3.4, False)


def yard(m, plain):
    """The courtyard, its low shops, and the steps down to the bay."""
    m.prism([(-69, -20), (-23, -20), (-23, -25), (20, -25), (20, -17), (39.9, -17), (39.9, 31), (25, 31), (25, 24), (-46, 24), (-46, 14), (-69, 14)],
            -1, YARD, DARK, PAVE)
    for k in range(3 if plain else 7):
        n = 3 if plain else 7
        m.box(32.3, 31 + 12.6 * (k + .5) / n, 15.6, 12.6 / n, -1, YARD - (YARD - 1) * (k + 1) / (n + 1), DARK, PAVE)
        m.box(-47.5, 24 + 18 * (k + .5) / n, 14, 18 / n, -1, YARD - (YARD - .6) * (k + 1) / (n + 1), DARK, PAVE)
    block(m, -84.8, -7.7, -69, 9, -1, 14, RUST, FLAT)
    for x0, y0, x1, y1, z in ((-33.2, 5.2, 3, 21, 14.3), (-24, -4, -13.5, 5.2, 16.8), (-41, -13.9, -13.6, -4, 16.6), (-22, -24.4, 17, -20, 16.8)):
        block(m, x0, y0, x1, y1, YARD - .5, z - .8, RUST, FLAT)
        m.prism(sh.box(x0 - .7, y0 - .7, x1 + .7, y1 + .7), z - .7, z, COPPER, FLAT)
    # The Apartment House and the shop beside it on Larkin Street
    block(m, 23, -4.5, 40.3, 8.8, -1, 17.4, BRICK, "c8a48f", .8)
    block(m, 24.4, 8.8, 40, 22, -1, 12.2, RUST, "c8a48f", .5)
    m.box(35.3, 26.4, 9.8, 8.8, -1, 12.2, RUST, "c8a48f")
    # The round pavilion by the fountain
    m.taper(12.4, -14.5, 4.4, 4.4, YARD - .5, 18.6, GLASS, 8, 22.5)
    m.taper(12.4, -14.5, 5.3, .4, 18.6, 21.6, COPPER, 8, 22.5)
    if plain:
        return
    for a, b, n in (((40.3, -4.5), (40.3, 8.8), 4), ((23, 8.8), (23, -4.5), 4), ((23, -4.5), (40.3, -4.5), 5)):
        for low in (11, 14.2):
            row(m, a, b, n, low, low + 1.9)
    m.taper(14, 10, 4, 4, YARD - .5, YARD + .7, STONE, 14, 0, "a9d3d8")
    m.taper(14, 10, 1.1, .5, YARD, YARD + 2.4, "9dae9d", 7)
    for x, y, r, h in ((19, 2, 2.2, 6), (8, 1, 2, 5.5), (19, 17, 2.3, 6), (8, 17, 2, 5), (-1, -8, 2.2, 6), (3, -14, 2, 5.5), (-50, -5, 2.2, 6),
                       (-58, -9, 2.2, 6), (28, 28, 2.4, 6), (-47, 8, 2, 5)):
        tree(m, x, y, YARD, r, h)


def draw(m, plain):
    yard(m, plain)
    beach(m, plain)
    mill(m, plain)
    factory(m, plain)
    tower(m, plain)
    sign(m, plain)
