"""Gas station on Park Street: a long canopy with a blue band and a low gabled roof on three posts, four pumps with rounded caps under it,
and behind it a low tan shop under a brown gabled roof, with a porch on posts at its left end. Park Street is at -y."""
import math
from landmarks.kit import Wall

PLACE = (-122.244192, 37.762105)
TURN = 236.4
SITE = [(-0.4, 17.0), (-0.4, 15.3), (11.6, 15.3), (11.6, 0.6), (2.9, 0.6), (2.9, -17.0), (-8.1, -17.0), (-8.1, 0.8), (-11.6, 0.8), (-11.6, 17.0)]
MACHINES = [(2.0, 8.9, 2.8, 1.9, 4.9, 6.4), (-3.2, -0.5, 1.1, 6.7, 5.1, 5.7)]
MACHINES: list = [(-3.6, 9.2, 1.3, 1.1, 5.1, 6.2)]
OUTLINE = [(-1.9, 15.5), (-10.1, 15.5), (-10.1, 2.3), (-6.6, 2.3), (-6.6, -15.5), (1.4, -15.5), (1.4, 2.1), (10.1, 2.1), (10.1, 13.8), (-1.9, 13.8)]

ROOF, EDGE, WOOD = "a9937a", "a3aaa8", "a4937f"
WALL, BAND, BROWN, BRICK, FRAME = "cbb496", "dcc7a5", "75604f", "9a7f6a", "e3dccb"
CREAM, BLUE, NAVY, RED, LIGHT = "f0ead9", "3f62b4", "34477f", "b84a5c", "faf6e6"
GLASS, SCREEN = "19394e", "555b62"

L, R, F, B = -7.05, 1.45, -15.4, 3.0  # the canopy's sides
LOW, TOP = 3.7, 4.5
MID, PEAK = -2.8, 5.38  # its roof's ridge
FRONT, BACK, RIDGE = 3.6, 13.8, 8.7  # the shop's walls and ridge
PUMPS = [(-6.3, -11.1), (1, -10.9), (-6.4, -3.1), (1, -3.3)]

# Strokes on a grid one wide and one tall, each 16 cm thick.
ARCO = {"A": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, .36, 1, .36)], "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, .38), (0, .38, 1, .38), (.55, .38, 1, 0)],
        "C": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0)], "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)]}


def roof(m, x0, x1, section):
    """A pitched roof's slab: front eave, ridge and back eave as (y, z) of its top."""
    (a, za), (r, zr), (b, zb) = section
    t = .26
    for p, q, color in (((a, za), (r, zr), ROOF), ((r, zr), (b, zb), ROOF), ((b, zb), (b, zb - t), EDGE), ((b, zb - t), (r, zr - t), WOOD),
                        ((r, zr - t), (a, za - t), WOOD), ((a, za - t), (a, za), EDGE)):
        m.face([(x0, *p), (x1, *p), (x1, *q), (x0, *q)], color)
    for (p, zp), (q, zq) in (((a, za), (r, zr)), ((r, zr), (b, zb))):
        m.face([(x1, p, zp - t), (x1, q, zq - t), (x1, q, zq), (x1, p, zp)], EDGE)
        m.face([(x0, p, zp), (x0, q, zq), (x0, q, zq - t), (x0, p, zp - t)], EDGE)


def under(y):
    """The height of the shop roof's underside."""
    return 5.13 - .267 * abs(y - RIDGE)


def disc(m, w, s, z, plain):
    for r, color, out in ((.46, NAVY, .3), (.3, RED, .45)):
        m.face([w.at(s + r * math.cos(math.pi * (k + .5) / 4), z + r * math.sin(math.pi * (k + .5) / 4), out) for k in range(8)], color)
        if plain:
            return


def letters(m, w, s, z):
    wide, tall, t = .56, .48, .08
    for c in "ARCO":
        for x0, y0, x1, y1 in ARCO[c]:
            a, b, d, e = s + x0 * wide, z + y0 * tall, s + x1 * wide, z + y1 * tall
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * t, (e - b) / long * t
            m.face([w.at(*p, .45) for p in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], CREAM)
        s += 1.05


def canopy(m, plain):
    m.prism([(L, F), (R, F), (R, B), (L, B)], LOW, TOP, CREAM, ROOF)
    m.face([(L, F, LOW), (L, B, LOW), (R, B, LOW), (R, F, LOW)], CREAM)
    # The low gable on top runs back into the shop's roof.
    a, b, f = L + .5, R - .5, F + .7
    m.face([(b, f, TOP), (b, RIDGE, TOP), (MID, RIDGE, PEAK), (MID, f, PEAK)], ROOF)
    m.face([(a, RIDGE, TOP), (a, f, TOP), (MID, f, PEAK), (MID, RIDGE, PEAK)], ROOF)
    m.face([(a, f, TOP - .1), (b, f, TOP - .1), (b, f, TOP), (MID, f, PEAK), (a, f, TOP)], WOOD)
    for p, q in (((a, TOP), (MID, PEAK)), ((MID, PEAK), (b, TOP))):  # white boards along its edge
        m.face([(p[0], f - .2, p[1] - .22), (q[0], f - .2, q[1] - .22), (q[0], f - .2, q[1] + .03), (p[0], f - .2, p[1] + .03)], CREAM)
        m.face([(p[0], f - .2, p[1] + .03), (q[0], f - .2, q[1] + .03), (q[0], f, q[1] + .03), (p[0], f, p[1] + .03)], CREAM)

    left, front, right = Wall(m, (L, B), (L, F)), Wall(m, (L, F), (R, F)), Wall(m, (R, F), (R, B))
    for w in (left, front, right):  # the blue band, meeting at the corners
        e0, e1 = (0 if w is left else -.15), w.long + (0 if w is right else .15)
        m.face([w.at(e0, LOW + .12, .15), w.at(e1, LOW + .12, .15), w.at(e1, TOP - .08, .15), w.at(e0, TOP - .08, .15)], BLUE)
    for w, s in ((left, B + 11), (front, 4.5), (right, 6.5)):
        disc(m, w, s, 4.11, plain)
    if plain:
        for w, s in ((left, B + 6.3), (right, 1.7)):
            w.flat(s, s + 3.6, 3.95, 4.3, CREAM, 2)
    else:
        letters(m, left, B + 6.2, 3.87)
        letters(m, right, 1.6, 3.87)
        for x in (-5.5, -.1):  # lamps
            for y in (-13.4, -9.4, -5.4, -1.4):
                m.face([(x - .35, y - .3, LOW - .15), (x - .35, y + .3, LOW - .15), (x + .35, y + .3, LOW - .15), (x + .35, y - .3, LOW - .15)], LIGHT)
    for x, y in ((-4.1, -10.7), (-1.2, -10.7), (-2.8, -2.8)):
        m.box(x, y, .36, .36, -1, LOW, CREAM)
        if not plain and x == -1.2:
            m.box(x, y, .66, .6, -1, 3, CREAM)


def pump(m, x, y, plain):
    m.box(x, y, 1.3, 2.3, -1, .28, "d5d0c4")
    m.box(x, y, .95, .8, .2, 2.4, CREAM)
    shape = [(-.6, 2.35), (.6, 2.35), (.6, 2.7), (.34, 3), (-.34, 3), (-.6, 2.7)]
    for (u, z), (v, h), color in zip(shape, shape[1:] + shape[:1], (CREAM, BLUE, BLUE, CREAM, BLUE, BLUE)):
        m.face([(x + u, y - .5, z), (x + u, y + .5, z), (x + v, y + .5, h), (x + v, y - .5, h)][::-1], color)
    m.face([(x + u, y - .5, z) for u, z in shape], CREAM)
    m.face([(x + u, y + .5, z) for u, z in shape[::-1]], CREAM)
    if plain:
        return
    a, b, c, d = m.corners(x, y, .95, .8)
    for p, q in ((a, b), (b, c), (c, d), (d, a)):
        w = Wall(m, p, q)
        w.flat(.14, w.long - .14, 1.15, 1.75, SCREEN)
        w.flat(.14, w.long - .14, .4, .7, BLUE)


def shop(m, plain):
    m.loft([(x, y, -1) for x, y in ((-8.3, FRONT), (9.4, FRONT), (9.4, BACK), (-8.3, BACK))],
           [(x, y, under(y) + .05) for x, y in ((-8.3, FRONT), (9.4, FRONT), (9.4, BACK), (-8.3, BACK))], WALL)
    for x, ys in ((9.4, (FRONT, BACK, RIDGE)), (-8.3, (BACK, FRONT, RIDGE))):
        m.face([(x, y, under(y) + .05) for y in ys], WALL)
    m.box(-9, FRONT + .9, 1.4, 1.8, -1, 3.7, WALL)  # the front's corner, beside the porch
    m.box(-5.2, 14.5, 6.2, 1.5, -1, 3.5, WALL)  # a lean-to at the back, seen only in the scan

    roof(m, -10.6, 10, [(2.6, 3.76), (RIDGE, 5.39), (14.6, 3.82)])
    m.face([(-1.6, 14.6, 3.82), (-10.6, 14.6, 3.82), (-10.6, 16.2, 3.4), (-1.6, 16.2, 3.4)][::-1], ROOF)
    m.face([(-1.6, 16.2, 3.2), (-10.6, 16.2, 3.2), (-10.6, 16.2, 3.4), (-1.6, 16.2, 3.4)], EDGE)
    m.face([(-1.6, 14.6, 3.56), (-1.6, 16.2, 3.2), (-1.6, 16.2, 3.4), (-1.6, 14.6, 3.82)], EDGE)
    m.face([(-10.6, 16.2, 3.2), (-10.6, 14.6, 3.56), (-10.6, 14.6, 3.82), (-10.6, 16.2, 3.4)], EDGE)

    # The porch: a slab, posts, a beam, and the boarded gable over them.
    m.box(-9.2, 9.1, 2.6, 10.4, -1, .32, "c2bcae")
    m.box(-10, 8.7, .25, 10.6, 3.05, 3.35, WOOD)
    for x, back in ((-10.12, False), (-9.88, True)):
        f = [(x, 13.9, 3.3), (x, 3.5, 3.3), (x, 3.5, under(3.5) + .03), (x, RIDGE, under(RIDGE) + .03), (x, 13.9, under(13.9) + .03)]
        m.face(f[::-1] if back else f, WOOD)
    for y in (3.7, 6.1, 8.6, 11.2, 13.8):
        m.box(-10, y, .2, .2, -1, 3.1, BAND)

    Wall(m, (-8.3, BACK), (-8.3, FRONT + 1.8)).flat(0, 8.4, .3, 3.3, WOOD)  # the porch's back wall, in shade

    w = Wall(m, (-9.7, FRONT), (9.4, FRONT))
    at = lambda x: x + 9.7
    w.flat(at(-9.7), at(-7.2), 2.72, 3.5, BAND)
    w.flat(at(-7.2), at(-1.7), 2.72, 3.5, BROWN)
    w.flat(at(-1.7), at(9.3), 2.72, 3.5, BAND)
    w.flat(at(-9.7), at(-5.1), -.5, 1.45, BRICK)
    w.flat(at(-2.7), at(6), -.5, .8, BRICK)
    w.shop({"n": 3, "frame": FRAME, "base": .1}, at(-9.4), at(-5.2), 1.5, 2.65, plain)
    w.shop({"n": 2, "frame": FRAME, "base": .1, "door": [0, 1]}, at(-4.9), at(-2.9), .25, 2.65, plain)
    w.shop({"n": 6, "frame": FRAME, "base": .1}, at(-2.6), at(5.9), .85, 2.65, plain)
    # The shop's two signs, in their colors: letters this small would break up.
    w.flat(at(-7), at(-4.9), 2.75, 3.55, "f6efe0", 2)
    w.flat(at(-1.2), at(1.3), 2.8, 3.42, "4a9fb8", 2)
    if not plain:
        w.flat(at(-6.5), at(-5.4), 3.24, 3.4, "e79a45", 3)
        w.flat(at(-6.7), at(-5.2), 2.88, 3.12, "a8475a", 3)


def draw(m, plain):
    shop(m, plain)
    canopy(m, plain)
    for x, y in PUMPS:
        pump(m, x, y, plain)
