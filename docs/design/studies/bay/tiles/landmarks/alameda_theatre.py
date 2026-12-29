"""Alameda Theatre: a tall blank front of fluted piers and vine reliefs that steps up to an upright ALAMEDA sign over a wide marquee,
round front corners with pierced discs, and a long bowed roof. The front is on Central Avenue, at -y."""
import math

PLACE = (-122.243212, 37.764812)
TURN = 331.0
SITE = [(-17, -32.6), (-9, -32.6), (-9, -37), (6.2, -37), (6.2, -32.6), (21, -32.6), (21, -5.2), (13.2, -5.2), (13.2, 11), (9.2, 23.4),
        (11.2, 23.4), (11.2, 33.4), (-19.8, 33.4), (-19.8, 21), (-14, 21), (-16.6, 11)]

WALL, PIER, RELIEF, VINE = "dfc9b4", "ecdac6", "d6ba8b", "e4bc86"
ROOF, FLAT, SIDE = "d3d2cc", "c3c1bb", "cfc0b0"
TILE, LINE, SIGN, NEON, GOLD, LETTER, BOARD = "7a3b40", "b98a80", "6b3036", "dc5638", "e4bc86", "e9e2d2", "3a4f66"
GLASS, DOOR, HOLE = "19455e", "7fa698", "8d7466"
CANVAS = "e6dccb"

X = -1.55  # the middle of the front, where the sign stands
LEFT, RIGHT, FRONT = -15.4, 12.3, -30.9
BEND = 3.6  # radius of the front corners
STREET, SOFFIT, TOP = 1.2, 4.7, 6.9  # the sidewalk, and the marquee's underside and top
BAYS = [(1.1, 3.9, 22.3), (3.9, 6.7, 21.2), (6.7, 9.5, 20.3)]  # from the middle: start, end and height
RIM = 19.2

STROKES = {  # x and height from 0 to 1, as lines
    "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.22, .32, .78, .32)], "L": [(.08, 0, .08, 1), (0, .07, .9, .07)],
    "M": [(.08, 0, .08, 1), (.08, 1, .5, .3), (.5, .3, .92, 1), (.92, 1, .92, 0)],
    "E": [(.08, 0, .08, 1), (0, .07, .9, .07), (0, .5, .75, .5), (0, .93, .9, .93)],
    "D": [(.08, 0, .08, 1), (0, .93, .6, .93), (.6, .93, .95, .5), (.95, .5, .6, .07), (.6, .07, 0, .07)],
    "T": [(.5, 0, .5, 1), (0, .93, 1, .93)], "H": [(.08, 0, .08, 1), (.92, 0, .92, 1), (0, .5, 1, .5)],
    "R": [(.08, 0, .08, 1), (0, .93, .85, .93), (.88, 1, .88, .45), (.9, .5, 0, .5), (.45, .5, .95, 0)]}


def word(m, at, letters, wide, high, thick, color):
    """Letters as strokes. `at` turns a letter's number, x and height into a point."""
    for k, letter in enumerate(letters):
        for u0, v0, u1, v1 in STROKES.get(letter, ()):
            dx, dy = (u1 - u0) * wide, (v1 - v0) * high
            n = math.hypot(dx, dy)
            a, b = -dy / n * thick / 2, dx / n * thick / 2
            m.face([at(k, u0 * wide - a, v0 * high - b), at(k, u1 * wide - a, v1 * high - b),
                    at(k, u1 * wide + a, v1 * high + b), at(k, u0 * wide + a, v0 * high + b)], color)


def corner(side, out=0, steps=6):
    """The round front corner, from the front to the side, moved out by `out`."""
    edge = RIGHT if side > 0 else LEFT
    c, r = (edge - side * BEND, FRONT + BEND), BEND + out
    return [(c[0] + side * r * math.sin(t), c[1] - r * math.cos(t)) for t in (math.pi / 2 * k / steps for k in range(steps + 1))]


def disc(m, side, radius, out, color, z, start, fine):
    """A disc bent around the front corner, `start` metres along it."""
    edge = RIGHT if side > 0 else LEFT
    c, r = (edge - side * BEND, FRONT + BEND), BEND + out

    def at(s, h):
        t = s / BEND
        if t < 0:
            return c[0] + side * s, c[1] - r, h
        return c[0] + side * r * math.sin(t), c[1] - r * math.cos(t), h
    n = 10 if fine else 5
    cuts = [-math.cos(math.pi * k / n) * radius for k in range(n + 1)]
    for a, b in zip(cuts, cuts[1:]):
        p, q = math.sqrt(max(0, radius ** 2 - a * a)), math.sqrt(max(0, radius ** 2 - b * b))
        f = [at(start + a, z - p), at(start + b, z - q), at(start + b, z + q), at(start + a, z + p)]
        m.face(f if side > 0 else f[::-1], color)


def roof(m, plain):
    """The bowed roof: sections across it, each with its place, left and right edges, eaves and ridge."""
    rows = [(FRONT + .3, LEFT + 2.2, RIGHT - 2.2, 17.6, 20.3), (FRONT + 1.2, LEFT + .9, RIGHT - .9, 17.4, 20.4), (FRONT + BEND, LEFT, RIGHT, 17.2, 20.6),
            (-20, LEFT, RIGHT, 17.2, 21.2), (10, LEFT, 11.6, 17, 21.2), (17, -13.8, 9.7, 16.9, 19.8),
            (24.4, -12.2, 7.4, 16.8, 17.8)]
    shape = [(-1, 0), (-.8, .5), (-.5, .82), (0, 1), (.5, .82), (.8, .5), (1, 0)]
    rings = []
    for y, a, b, low, high in rows:
        c, half = (a + b) / 2, (b - a) / 2
        rings.append([(c + u * half, y, low + v * (high - low)) for u, v in shape])
    for p, q in zip(rings, rings[1:]):
        for i in range(len(shape) - 1):
            for t in ((p[i], p[i + 1], q[i + 1]), (p[i], q[i + 1], q[i])):
                m.face(t, ROOF)
        for i in (0, -1):
            f = [(*p[i][:2], -1), (*q[i][:2], -1), q[i], p[i]]
            m.face(f if i else f[::-1], SIDE)
    m.face([(rings[-1][-1][0], 24.4, -1), (rings[-1][0][0], 24.4, -1), *rings[-1]], SIDE)


def front(m, plain):
    steps = 3 if plain else 6
    for side in (-1, 1):
        edge = RIGHT if side > 0 else LEFT
        flat = X + side * 9.4
        line = [(flat, FRONT), *corner(side, 0, steps), (edge, -20.5)]
        inner = [(flat, FRONT + .6), *corner(side, -.6, steps), (edge - side * .6, -20.5)]
        for (a, b), (c, d) in zip(zip(line, line[1:]), zip(inner, inner[1:])):
            outer = [(*a, -1), (*b, -1), (*b, RIM), (*a, RIM)]
            back = [(*d, 17), (*c, 17), (*c, RIM), (*d, RIM)]
            rim = [(*a, RIM), (*b, RIM), (*d, RIM), (*c, RIM)]
            for f, color in ((outer, WALL), (back, WALL), (rim, PIER)):
                m.face(f if side > 0 else f[::-1], color)
        m.face([(line[-1][0], -20.5, 17), (inner[-1][0], -20.5, 17), (inner[-1][0], -20.5, RIM), (line[-1][0], -20.5, RIM)][::-side], WALL)
        disc(m, side, 2.1, .06, PIER, 13.6, 1.5, not plain)
        disc(m, side, 1.85, .14, HOLE, 13.6, 1.5, not plain)
        if not plain:
            for ring, count in ((.65, 6), (1.35, 11)):
                for k in range(count):
                    t = 2 * math.pi * k / count
                    disc_dot(m, side, 1.5 + ring * math.cos(t), 13.6 + ring * math.sin(t), .2)
        for a, b, high in BAYS:
            u, v = sorted((X + side * a, X + side * b))
            m.box((u + v) / 2, FRONT + .3, v - u, .9, TOP - .5, high, WALL, PIER)
            m.panel((u + .5, FRONT - .15), (v - .5, FRONT - .15), TOP + .1, high - .7, RELIEF, .06)
            if not plain:
                vine(m, (u + v) / 2, FRONT - .15, TOP + .4, high - .9)
            pier(m, X + side * a, high + .5, plain)
        pier(m, X + side * BAYS[-1][1], RIM + .6, plain)
    m.box(X, FRONT + .3, 2.2, .9, TOP - .5, 23, WALL, PIER)


def disc_dot(m, side, s, z, r):
    """One light leaf of a pierced disc."""
    edge = RIGHT if side > 0 else LEFT
    t, k = max(s, 0) / BEND, BEND + .24
    x, y = edge - side * BEND + side * (k * math.sin(t) + min(s, 0)), FRONT + BEND - k * math.cos(t)
    dx, dy = math.cos(t) * r, side * math.sin(t) * r
    f = [(x - dx, y - dy, z), (x, y, z - r * 1.3), (x + dx, y + dy, z), (x, y, z + r * 1.3)]
    m.face(f, PIER)


def pier(m, x, high, plain):
    n = 3 if plain else 6
    ring = [(x - .6 * math.cos(math.pi * k / n), FRONT - .1 - .6 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    m.prism([*ring, (x + .6, FRONT + .8), (x - .6, FRONT + .8)], TOP - .5, high, PIER)


def vine(m, x, y, low, high):
    """Leaves to either side of a stem that swings up a relief."""
    count = round((high - low) / 1.25)
    step = (high - low) / count
    y -= .12
    for k in range(count):
        z, s = low + k * step, 1 if k % 2 else -1
        p, q = (x + s * .45, z), (x - s * .45, z + step)
        f = [(p[0] - .09, y, p[1]), (p[0] + .09, y, p[1]), (q[0] + .09, y, q[1]), (q[0] - .09, y, q[1])]
        m.face(f, VINE)
        for u, w in ((x + s * .42, z + step * .62), (x - s * .42, z + step * .3)):
            m.face([(u - .32, y, w), (u, y, w - .3), (u + .32, y, w), (u, y, w + .34)], VINE)


def sign(m, plain):
    """The upright sign, its letters on both sides."""
    near, far, half, low, high = FRONT - .2, FRONT - 3.1, .55, TOP - .2, 24.9
    outline = [(near, low), (far, low), (far, 23.6), (far + .5, 24.5), (far + 1.4, high), (near - .6, high), (near, 24.4)]
    for side in (-1, 1):
        x = X + side * half
        f = [(x, y, z) for y, z in outline]
        m.face(f if side < 0 else f[::-1], SIGN)
        cap = [(X + side * (half + .06), y, z) for y, z in ((near, 22.6), (far, 22.6), *outline[2:])]
        m.face(cap if side < 0 else cap[::-1], GOLD)
        for y in (near - .16, far + .16):
            strip = [(X + side * (half + .08), y + d, z) for d, z in ((.13, low), (-.13, low), (-.13, 22.6), (.13, 22.6))]
            m.face(strip if side < 0 else strip[::-1], NEON)
        if plain:
            continue
        tall, pitch = 1.55, 2.12

        def at(k, u, v, side=side):
            y = (near + far) / 2 + side * (u - .72)
            return X + side * (half + .12), y, 22.4 - (k + 1) * pitch + .3 + v
        word(m, at, "ALAMEDA", 1.44, tall, .32, LETTER)
    for (y0, z0), (y1, z1) in zip(outline, outline[1:]):
        m.face([(X + half, y1, z1), (X - half, y1, z1), (X - half, y0, z0), (X + half, y0, z0)], GOLD if z1 > 23.6 else SIGN)
    m.panel((X - .3, far), (X + .3, far), low, 22.6, NEON, .06)


def marquee(m, plain):
    a, b, y0, y1 = -8.1, 5.4, -36.2, FRONT + .5
    m.prism([(a, y0), (b, y0), (b, y1), (a, y1)], SOFFIT, TOP, TILE, FLAT)
    m.face([(a, y0, SOFFIT), (a, y1, SOFFIT), (b, y1, SOFFIT), (b, y0, SOFFIT)], GOLD)
    for p, q in (((a, y0), (b, y0)), ((b, y0), (b, FRONT)), ((a, FRONT), (a, y0))):
        m.panel(p, q, SOFFIT, SOFFIT + .22, GOLD, .1)
        m.panel(p, q, TOP - .2, TOP, NEON, .1)
    m.panel((a + 1.9, y0), (b - 1.9, y0), SOFFIT + .35, SOFFIT + 1.05, LETTER, .1)
    for p, q in (((b, y0 + 1.6), (b, FRONT - .3)), ((a, FRONT - .3), (a, y0 + 1.6))):
        m.panel(p, q, SOFFIT + .4, TOP - .35, LETTER, .1)
    if plain:
        return
    for k in range(4):  # neon bars around the corners
        z = SOFFIT + .42 + .42 * k
        for p, q in (((a, y0), (a + 1.6, y0)), ((b - 1.6, y0), (b, y0)), ((b, y0), (b, y0 + 1.3)), ((a, y0 + 1.3), (a, y0))):
            m.panel(p, q, z, z + .17, NEON, .12)
    text, pitch = "ALAMEDA THEATRE", .64
    word(m, lambda k, u, v: ((a + b) / 2 + (k - len(text) / 2) * pitch + .07 + u, y0 - .14, SOFFIT + 1.18 + v), text, .5, .74, .15, LETTER)


def ground_floor(m, plain):
    """The tiled band and shops along the street, and the doors under the marquee."""
    m.box((RIGHT - 2 + 20.3) / 2, (FRONT - 6) / 2, 20.3 - RIGHT + 2, -6 - FRONT, -1, TOP - .2, SIDE, FLAT)
    m.box((-16.2 + 20.3) / 2, FRONT + .1, 36.5, 1, SOFFIT, TOP + .1, TILE, LINE)
    m.box((-16.2 + 20.3) / 2, FRONT + .2, 36.5, .8, -1, SOFFIT, "4d3b41")
    m.box(16.7, -13.4, 5, 8.6, TOP - .3, 9.8, SIDE, FLAT)
    y = FRONT - .2
    m.panel((-7, y), (4.4, y), STREET, 4.2, GLASS, .06)
    m.panel((7, y), (19.6, y), STREET + .5, 4.1, GLASS, .06)
    m.panel((-15.6, y), (-9.4, y), STREET + .5, 4.1, GLASS, .06)
    if plain:
        return
    for k in range(6):
        x = -6.6 + 2.15 * k
        m.panel((x - .16, y), (x + .16, y), STREET, 4.2, DOOR, .12)
    for z in (5.3, 5.9, 6.5):
        m.panel((-16.2, FRONT - .4), (-8.1, FRONT - .4), z, z + .1, LINE, .05)
        m.panel((5.4, FRONT - .4), (20.3, FRONT - .4), z, z + .1, LINE, .05)
    for a, b in ((6.6, 13), (13.4, 20), (-15.9, -9)):  # striped awnings
        n = round((b - a) / .8)
        for k in range(n):
            u, v = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
            m.face([(u, y - .9, 3.75), (v, y - .9, 3.75), (v, y - .1, 4.65), (u, y - .1, 4.65)], CANVAS if k % 2 else TILE)


def draw(m, plain):
    roof(m, plain)
    front(m, plain)
    ground_floor(m, plain)
    sign(m, plain)
    marquee(m, plain)
    m.box(-4.35, 28.3, 29.1, 8.8, -1, 13.2, SIDE, FLAT)
    m.box(-4.6, 28.5, 7, 5.4, 13, 15.1, SIDE, ROOF)
    m.box(-15.5, 23, 7, 3.4, -1, 6.2, SIDE, FLAT)
