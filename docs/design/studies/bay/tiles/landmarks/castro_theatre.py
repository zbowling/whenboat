"""Castro Theatre: a cream front under a curling gable, with a tall arched window between two strips of ornament, square caps along
the roof's edge, the upright red CASTRO sign and a red marquee over a deep entrance. The front, at -y, looks west across Castro
Street. The street falls to the south, at +x. Sizes are from the drawings of its 2022 building permit and from the scan."""
import math
import numpy as np, shapely as sh

PLACE = (-122.434743, 37.762018)
TURN = 274.4
SITE = [(-15.8, -21.6), (-7.2, -21.6), (-7.2, -24), (-4.9, -25.3), (4.9, -25.3), (7.2, -24), (7.2, -21.6), (15.8, -21.6), (15.8, -4.6),
        (13.2, -4.6), (13.2, 24.8), (-13.2, 24.8), (-13.2, -4.6), (-15.8, -4.6)]

WALL, TRIM, RELIEF, TAN, CAP = "f1e4c8", "faf1dd", "e9d7b1", "cdb283", "c9ae80"
SIDE, ROOF, BACK = "e4d6ba", "cfcbc2", "8f3a3d"
RED, NEON, GOLD, WHITE, TEAL = "b93440", "dc5638", "e4bc86", "fffcf0", "5f9c97"
GLASS, FRAME, DOOR, SHADE, BLUE = "19455e", "e9dcc0", "7a3a36", "5a3436", "3d6ea3"

FACE, GABLE = -21.0, -21.3  # the front wall, and the middle of it that stands forward
EDGE, FLOOR = 19.3, 18.2  # the top of the front's walls, and the roof behind them
SHOPS, SOFFIT, TOP = 6.4, 5.2, 7.3  # the top of the ground floor, and the marquee's underside and top
BLOCK = sh.Polygon([(-13.1, FACE), (13.1, FACE), (13.1, FACE + .6), (15.2, FACE + .6), (15.2, -5.1), (-15.2, -5.1), (-15.2, FACE + .6), (-13.1, FACE + .6)])
CURL = [(4.6, 19.3), (4, 19.5), (3.5, 20), (3.75, 20.7), (3.45, 21.3), (2.75, 21.45), (2.6, 21.9), (2.2, 22.05), (2.2, 22.6), (1.8, 22.85), (1.2, 22.95),
        (.9, 23.35), (.35, 23.6), (0, 23.8)]  # the gable's right edge, going up
STROKES = {  # x and height from 0 to 1, as lines
    "C": [(.95, .8, .7, 1), (.75, .95, .25, .95), (.25, 1, .05, .75), (.08, .8, .08, .2), (.05, .25, .25, 0), (.25, .05, .75, .05), (.7, 0, .95, .2)],
    "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.22, .32, .78, .32)],
    "S": [(.95, .85, .65, .95), (.75, .95, .2, .95), (.08, .95, .08, .52), (.05, .52, .95, .48), (.92, .48, .92, .05), (.8, .05, .25, .05), (.35, .05, .05, .15)],
    "T": [(.5, 0, .5, 1), (0, .93, 1, .93)],
    "R": [(.08, 0, .08, 1), (0, .93, .85, .93), (.88, 1, .88, .45), (.9, .5, 0, .5), (.45, .5, .95, 0)],
    "O": [(.25, .95, .75, .95), (.75, 1, .95, .75), (.92, .8, .92, .2), (.95, .25, .75, 0), (.75, .05, .25, .05), (.25, 0, .05, .25), (.08, .2, .08, .8),
          (.05, .75, .25, 1)]}


def mirrored(right):
    """A whole outline, counterclockwise, from its right half going up."""
    return right + [(-x, z) for x, z in reversed(right) if x > 0]


def flat(m, outline, y, color, side=1):
    """Any outline of (x, z) on the front, seen from the street, or from behind where `side` is -1."""
    import mapbox_earcut
    v = np.asarray(outline, "f8")
    for t in v[mapbox_earcut.triangulate_float64(v, np.array([len(v)], "u4"))].reshape(-1, 3, 2):
        a, b = t[1] - t[0], t[2] - t[0]
        m.face([(x, y, z) for x, z in (t if (a[0] * b[1] - a[1] * b[0]) * side > 0 else t[::-1])], color)


def slab(m, outline, y, back, color, edge=None):
    """The same with depth, from `y` to `back`."""
    flat(m, outline, y, color)
    for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1]):
        m.face([(x0, y, z0), (x0, back, z0), (x1, back, z1), (x1, y, z1)], edge or color)


def rect(m, x, half, low, high, y, color):
    m.panel((x - half, y), (x + half, y), low, high, color, 0)


def oval(m, x, z, wide, tall, y, color, n=10):
    m.face([(x + wide * math.cos(2 * math.pi * k / n), y, z + tall * math.sin(2 * math.pi * k / n)) for k in range(n)], color)


def arch(half, low, spring, steps):
    """The right half of a round-topped outline."""
    return [(half, low)] + [(half * math.cos(t), spring + half * math.sin(t)) for t in np.linspace(0, math.pi / 2, steps)]


def word(m, at, letters, wide, high, thick, color):
    """Letters as strokes. `at` turns a letter's number, x and height into a point."""
    for k, letter in enumerate(letters):
        for u0, v0, u1, v1 in STROKES[letter]:
            dx, dy = (u1 - u0) * wide, (v1 - v0) * high
            n = math.hypot(dx, dy)
            a, b = -dy / n * thick / 2, dx / n * thick / 2
            m.face([at(k, u0 * wide - a, v0 * high - b), at(k, u1 * wide - a, v1 * high - b),
                    at(k, u1 * wide + a, v1 * high + b), at(k, u0 * wide + a, v0 * high + b)], color)


def body(m, plain):
    inner = BLOCK.buffer(-.45, join_style="mitre")
    entrance = sh.box(-4.75, FACE - 1, 4.75, FACE + 5)
    m.prism(BLOCK.difference(entrance), -1, SOFFIT + .2, SIDE)
    m.prism(BLOCK.difference(inner), SOFFIT + .2, EDGE, WALL, TRIM)
    m.prism(inner, FLOOR - .1, FLOOR, ROOF)
    m.face([(-4.75, FACE, SOFFIT + .2), (-4.75, FACE + 5, SOFFIT + .2), (4.75, FACE + 5, SOFFIT + .2), (4.75, FACE, SOFFIT + .2)], GOLD)
    # The hall behind: its roof rises to a ridge along the middle, then falls to the stage.
    rows = [(-5.1, 18.1, 18.2), (-2.6, 17.2, 19.3), (14.4, 17.1, 19.3), (16.6, 16.9, 17.3), (19.3, 16.9, 17.1)]
    for (a, e0, r0), (b, e1, r1) in zip(rows, rows[1:]):
        for s in (-1, 1):
            side = [(s * 12.6, a, -1), (s * 12.6, b, -1), (s * 12.6, b, e1), (s * 12.6, a, e0)]
            m.face(side[::s], SIDE)
            m.face([(0, a, r0), (s * 12.6, a, e0), (s * 12.6, b, e1), (0, b, r1)][::s], ROOF)
    m.face([(12.6, 19.3, 14), (-12.6, 19.3, 14), (-12.6, 19.3, 16.9), (0, 19.3, 17.1), (12.6, 19.3, 16.9)], SIDE)
    m.loft([(-12.6, 19.3, -1), (12.6, 19.3, -1), (12.6, 24.3, -1), (-12.6, 24.3, -1)],
           [(-12.6, 19.3, 14.2), (12.6, 19.3, 14.2), (12.6, 24.3, 12.8), (-12.6, 24.3, 12.8)], SIDE)
    m.face([(-12.6, 19.3, 14.2), (12.6, 19.3, 14.2), (12.6, 24.3, 12.8), (-12.6, 24.3, 12.8)], ROOF)
    if not plain:
        m.prism(BLOCK.buffer(.28, join_style="mitre").difference(BLOCK), EDGE - .45, EDGE, TRIM)
        for s in (-1, 1):
            for y in (-19.4, -12.9, -6.2):
                m.box(s * 15.2, y, .5, 1.7, -1, EDGE - .45, WALL)
            for y in (.6, 6.3, 12, 17.7):
                m.box(s * 12.6, y, .5, 1, -1, 16.7, SIDE)
    caps = [(s * x, y) for s in (-1, 1) for x, y in ((12.2, -20.2), (5.65, -20.2), (14.2, -19.4), (14.2, -12.9), (14.2, -6.2))]
    for x, y in caps:
        m.taper(x, y, 1.35, .55, EDGE, EDGE + .95, CAP, 4, 45)
        if not plain:
            m.box(x, y, .8, .8, EDGE + .95, EDGE + 1.2, TRIM, CAP)


def bays(m, plain):
    """The tan panels to either side, their small windows, and the flat pillars between."""
    for s in (-1, 1):
        rect(m, s * 8.95, 2.05, 7.5, 17.1, FACE - .08, TRIM)
        rect(m, s * 8.95, 1.75, 7.8, 16.8, FACE - .13, TAN)
        m.box(s * 8.95, FACE - .1, 2.4, .5, SHOPS, 9.8, TRIM)
        rect(m, s * 8.95, .66, 6.7, 9.1, FACE - .4, GLASS)
        if plain:
            continue
        hood = mirrored([(1.35, 9.7), (1.35, 10), (.95, 10.05), (.6, 10.7), (.25, 10.95), (.2, 11.3), (0, 11.9)])
        slab(m, [(x + s * 8.95, z) for x, z in hood], FACE - .4, FACE, RELIEF)
        for x in (-1.1, 1.1):
            m.taper(s * 8.95 + x, FACE - .2, .2, .05, 10, 10.6, TRIM, 6)
        rect(m, s * 8.95, .05, 6.7, 9.1, FACE - .43, FRAME)
        for z in (7.3, 7.9, 8.5):
            rect(m, s * 8.95, .66, z - .04, z + .04, FACE - .43, FRAME)
        rect(m, s * 8.95, 2.05, 17.75, 18.6, FACE - .08, RELIEF)
        for x, r in ((0, .38), (-1, .26), (1, .26), (-1.6, .16), (1.6, .16)):
            oval(m, s * 8.95 + x, 18.17, r * 1.2, r, FACE - .14, TRIM, 8)
        for x in (5.65, 12.2):
            rect(m, s * x, .6, 7.5, 17, FACE - .08, TRIM)
            rect(m, s * x, .43, 7.67, 16.83, FACE - .12, WALL)
            m.box(s * x, FACE - .08, 1.1, .3, 17.15, EDGE - .45, TRIM)
            rect(m, s * x, .36, 17.4, 18.6, FACE - .26, TAN)
            m.face([(s * x + u, FACE - .2, z) for u, z in ((0, 14.5), (.26, 15.6), (.4, 16.8), (-.4, 16.8), (-.26, 15.6))], TAN)
        a, b = sorted((s * 4.6, s * 13.1))
        for z in (SHOPS, 7.1):
            m.box((a + b) / 2, FACE - .1, b - a, .4, z - .14, z + .1, TRIM)


def middle(m, plain):
    """The gable, the arched window and the ornament around them."""
    curl = CURL[::3] + CURL[-1:] if plain else CURL
    outline = mirrored([(4.6, SHOPS), *curl])
    slab(m, outline, GABLE, FACE + .8, TRIM)
    flat(m, outline, FACE + .8, BACK, -1)
    y, steps = GABLE, 4 if plain else 8
    if not plain:
        inside = sh.Polygon(outline).buffer(-.3, join_style="mitre")
        flat(m, list(inside.exterior.coords)[:-1], y - .05, RELIEF)
    flat(m, mirrored([(2.55, TOP - .5), (2.55, 13.5), (2.25, 14), *arch(1.95, 14.3, 14.3, steps)[1:]]), y - .12, TRIM)
    flat(m, mirrored([(2.12, TOP - .5), (2.12, 13.4), (1.6, 13.8), *arch(1.45, 14.4, 14.4, steps)[1:]]), y - .17, GLASS)
    m.panel((-.87, y), (.87, y), 17.6, 20.4, TRIM, .12, .87)
    m.panel((-.62, y), (.62, y), 17.7, 20.1, TAN, .17, .62)
    if plain:
        return
    for x in (-1.42, 1.42):
        rect(m, x, .09, TOP - .5, 14.4, y - .22, FRAME)
    rect(m, 0, 2.12, 8.95, 9.15, y - .22, FRAME)
    for k in range(-5, 6):
        x = k * .35
        if abs(k) != 4:
            rect(m, x, .025, TOP - .5, 14.4 + math.sqrt(max(0, 1.45 ** 2 - x * x)) if abs(x) < 1.42 else 13.5, y - .2, FRAME)
    for k in range(10):
        z = 9.7 + .6 * k
        half = 2.1 if z < 13.4 else math.sqrt(max(.1, 1.45 ** 2 - max(0, z - 14.4) ** 2))
        rect(m, 0, half, z - .03, z + .03, y - .2, FRAME)
    hood = mirrored([(2.55, 16.6), (2.45, 17.15), (1.95, 17.25), (1.6, 17.65), (.5, 17.7), (0, 18)])
    slab(m, hood + [(-2, 16.75), (-1.5, 17.1), (0, 17.3), (1.5, 17.1), (2, 16.75)], y - .3, y, TRIM)
    oval(m, 0, 17.4, .3, .5, y - .36, TAN, 8)
    for s in (-1, 1):
        m.taper(s * 1.36, y - .15, .27, .22, 17.2, 21.4, TRIM, 8)
        for z in (18.2, 19.4, 20.6):
            m.taper(s * 1.36, y - .15, .34, .34, z, z + .25, RELIEF, 8)
        m.box(s * 1.36, y - .15, .75, .5, 21.35, 21.55, TRIM)
        m.taper(s * 1.36, y - .15, .24, .04, 21.55, 22.6, TRIM, 6)
        for x, z, r in ((3.35, 18.3, .62), (2.95, 20.8, .5)):
            for k, color in ((1, TRIM), (.68, TAN), (.36, TRIM)):
                oval(m, s * x, z, r * k, r * k, y - .1 - .05 * (1 - k), color, 12)
        rect(m, s * 3.62, .74, 7.5, 17.5, y - .09, TAN)
        for z, tall in ((17, .42), (12.5, .42), (8.05, .42)):
            oval(m, s * 3.62, z, .48, tall, y - .2, TRIM, 8)
            oval(m, s * 3.62, z, .26, tall * .5, y - .24, RELIEF, 6)
        for z in (14.75, 10.2):  # a niche on a bracket, over a vase
            m.panel((s * 3.62 - .42, y), (s * 3.62 + .42, y), z, z + 1.6, TRIM, .2, .42)
            m.panel((s * 3.62 - .24, y), (s * 3.62 + .24, y), z + .2, z + 1.4, TAN, .24, .24)
            flat(m, [(s * 3.62 + u, w) for u, w in ((0, z - .55), (.45, z - .15), (.5, z), (-.5, z), (-.45, z - .15))], y - .2, TRIM)
            for u in (-.36, .36):
                oval(m, s * 3.62 + u, z - .95, .27, .3, y - .2, TRIM, 8)
                oval(m, s * 3.62 + u, z - .95, .13, .14, y - .24, TAN, 6)
    oval(m, 0, 21.75, .72, .9, y - .12, TRIM, 12)
    oval(m, 0, 21.75, .48, .66, y - .17, TAN, 12)
    m.taper(0, FACE - .1, .35, .1, 23.7, 24.05, TRIM, 8)


def street(m, plain):
    """The red ground floor: two shops, an arched gate at each end, and the entrance with its ticket booth."""
    for s in (-1, 1):
        a, b = sorted((s * 4.75, s * 13.1))
        m.panel((a, FACE), (b, FACE), -1, SHOPS, RED, .05)
        a, b = sorted((s * 13.1, s * 15.2))
        m.panel((a, FACE + .6), (b, FACE + .6), -1, SHOPS, RED, .05)
        low = 2.2 if s < 0 else .8
        m.panel((s * 14 - .8, FACE + .6), (s * 14 + .8, FACE + .6), low, low + 3.1, SHADE, .1, .8)
        low = 2.4 if s < 0 else 1.5
        m.panel((s * 9 - 2.3, FACE), (s * 9 + 2.3, FACE), low, 4.7, GLASS, .12)
        color, top = (BLUE if s < 0 else "3f5257"), 5.7 if s < 0 else 5.4
        a, b = s * 9 - 2.5, s * 9 + 2.5
        m.face([(a, FACE - 1.1, top - 1.1), (b, FACE - 1.1, top - 1.1), (b, FACE, top), (a, FACE, top)], color)
        if not plain:
            for x in (a + 1.7, a + 3.4):
                m.panel((x - .07, FACE), (x + .07, FACE), low, 4.7, FRAME, .16)
            for x, face in ((a, 1), (b, -1)):
                m.face([(x, FACE - 1.1, top - 1.1), (x, FACE, top), (x, FACE, top - 1.1)][::face], color)
    deep = FACE + 5
    m.panel((-4.75, deep), (4.75, deep), 0, SOFFIT + .2, DOOR, .05)
    m.box(0, FACE + 2.5, 9.5, 5, 0, 1.6, SHADE, "b9705a")
    if plain:
        return
    for k in range(8):
        x = -4.1 + 1.17 * k
        m.panel((x - .4, deep), (x + .4, deep), 1.8, 4.2, WHITE if k in (0, 7) else GLASS, .1)
    m.taper(0, FACE + 1.7, .95, .95, 1.6, 2.7, BLUE, 8, 22.5)
    m.taper(0, FACE + 1.7, .88, .88, 2.7, 4.1, GLASS, 8, 22.5)
    m.taper(0, FACE + 1.7, 1.05, .3, 4.1, 4.6, BLUE, 8, 22.5, GOLD)


def marquee(m, plain):
    outline = [(-6.6, FACE + .2), (-6.6, FACE - .6), (-4.45, -24.9), (4.45, -24.9), (6.6, FACE - .6), (6.6, FACE + .2)]
    m.prism(outline, SOFFIT, TOP, RED, "a9a49a")
    m.face([(x, y, SOFFIT) for x, y in reversed(outline)], GOLD)
    m.face([(-1.9, -24.95, TOP), (1.9, -24.95, TOP), (1.3, -24.95, TOP + .55), (0, -24.95, TOP + .85), (-1.3, -24.95, TOP + .55)], RED)
    m.face([(1.9, -24.9, TOP), (-1.9, -24.9, TOP), (-1.3, -24.9, TOP + .55), (0, -24.9, TOP + .85), (1.3, -24.9, TOP + .55)], RED)
    for a, b in zip(outline[1:], outline[2:-1]):
        d = np.subtract(b, a) / math.dist(a, b)
        p, q = tuple(a + d * .45), tuple(b - d * .45)
        m.panel(p, q, SOFFIT + .45, TOP - .65, WHITE, .06)
        m.panel(a, b, SOFFIT, SOFFIT + .16, NEON, .08)
        m.panel(a, b, TOP - .14, TOP, NEON, .08)
        if plain:
            continue
        for z in (SOFFIT + .8, SOFFIT + 1.15):  # the lines of the program
            m.panel(tuple(a + d * .8), tuple(b - d * .8), z - .02, z + .02, "8b8f90", .08)
        n = round(math.dist(a, b) / .62)
        for k in range(n):
            c = a + d * math.dist(a, b) * (k + .5) / n
            out = np.array([d[1], -d[0]]) * .1
            for z in (SOFFIT + .3, TOP - .33):
                m.face([(*(c + out + d * u), z + v) for u, v in ((-.16, 0), (0, -.12), (.16, 0), (0, .12))], GOLD)
    if not plain:
        word(m, lambda k, u, v: (-1.55 + k * .53 + u, -25.02, TOP - .02 + v), "CASTRO", .4, .5, .1, WHITE)


def sign(m, plain):
    """The upright sign, its letters on both sides."""
    x, half, near, far, low, high = -6.35, .24, FACE - .3, FACE - 2.45, 8.9, 20.8
    c = (near + far) / 2
    outline = [(near, low), (near - .3, low - .4), (far + .3, low - .4), (far, low), (far, high), (far + .35, high + .35), (c, high + .75), (near - .35, high + .35), (near, high)]
    for s in (-1, 1):
        f = [(x + s * half, y, z) for y, z in outline]
        m.face(f if s < 0 else f[::-1], TEAL)
        f = [(x + s * (half + .04), y, z) for y, z in ((near - .16, low), (far + .16, low), (far + .16, high), (near - .16, high))]
        m.face(f if s < 0 else f[::-1], RED)
        for y in (near - .16, far + .16):
            f = [(x + s * (half + .07), y + d, z) for d, z in ((.06, low), (-.06, low), (-.06, high), (.06, high))]
            m.face(f if s < 0 else f[::-1], NEON)
        if not plain:
            word(m, lambda k, u, v, s=s: (x + s * (half + .09), c + s * (u - .65), high - (k + 1) * 1.95 + .28 + v), "CASTRO", 1.3, 1.5, .3, WHITE)
    for (y0, z0), (y1, z1) in zip(outline, outline[1:] + outline[:1]):
        m.face([(x - half, y0, z0), (x + half, y0, z0), (x + half, y1, z1), (x - half, y1, z1)], TEAL)
    if not plain:
        for z in (10.5, 14.5, 18.5):
            m.rod((x, near, z), (x, FACE, z), .06, "6b6f70", 4)


def draw(m, plain):
    body(m, plain)
    bays(m, plain)
    middle(m, plain)
    street(m, plain)
    marquee(m, plain)
    sign(m, plain)
