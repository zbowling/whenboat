"""Cal Tile building: a tan clapboard false front with a deep bracketed cornice over maroon panels, five tall windows under flat hoods,
red CAL TILE CO letters over a maroon shopfront with two recessed doors, an upper floor that hangs over the drive on the left,
and a lower gabled wing behind with an outside stair. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.239473, 37.768593)
TURN = 61.4
SITE = [(-7.6, -13.2), (8.2, -14.9), (8.2, -0.1), (7, -0.1), (7, 9), (6.1, 12.7), (-2, 12.7), (-2, 9.2), (-5.7, 9.2), (-5.7, -2), (-7.6, -2)]
MACHINES = [(1.1, -7.5, 3.4, 5.6, 2.9, 3.9), (0.9, 1.7, 6.1, 7.3, 8.1, 9.2)]
OUTLINE = [(-6.2, -11.9), (-6.2, -3.4), (-4.3, -3.4), (-4.3, 7.8), (-0.6, 7.8), (-0.6, 11.3), (5.0, 11.3), (5.6, 8.8), (5.6, -1.5), (6.8, -1.5), (6.8, -13.3)]
MACHINES: list = []

CLAP, SIDE, TRIM, CASING = "dcc28c", "d6ba85", "a98960", "b9a28a"
MAROON, WHITE, RED, DOOR, IRON = "6f3038", "e2dacb", "dc3a30", "7a4a34", "6f6a66"
GLASS, SHOP, ROOF, FLOOR = "19455e", "19394e", "b5b5b5", "a9a6a0"

W, LOW_W, E, S, N = -6.1, -5.4, 6.9, -12.25, -3.3  # the front block; its ground floor is narrower on the left
SLANT = (-.105, S, N)  # Park Street's line in the scan
WING_W, WING_E, WING_N = -3.5, 5.9, 6.8
HANG, BELT, TOP = 2.9, 4.5, 10.2
ROOFLINE = [(W, 9.2), (-3, 8.2), (1, 10), (5, 8.35), (E, 8.8)]  # a gable between raised side walls
DOORS = [(-3.3, -1.45), (3.35, 5.05)]  # recesses in the shopfront

LETTERS = {  # level and upright bars in a box one wide and one tall: x0, x1, z0, z1, with bars of T and H
    "C": "l t b", "A": "l r t m", "L": "l b", "T": "c t", "I": "c", "E": "l t m b", "O": "l r t b"}


def letters(front, text, x, z, wide, high, color, out):
    t = .16
    for c in text:
        if c == " ":
            x += .3
            continue
        w = wide + .1 if c == "A" else wide  # or its two legs run together
        bars = dict(l=(0, t, 0, high), r=(w - t, w, 0, high), t=(0, w, high - t, high), b=(0, w, 0, t),
                    m=(0, w, .24, .24 + t) if c == "A" else (0, w, high / 2 - t / 2, high / 2 + t / 2), c=(w / 2 - t / 2, w / 2 + t / 2, 0, high))
        for bar in LETTERS[c].split():
            a, b, d, e = bars[bar]
            if c == "I":
                a, b = 0, t
            front.flat(x + a, x + b, z + d, z + e, color, out=out)
        x += (t if c == "I" else w) + .17


def window(wall, x0, x1, z0, z1, plain, frame=WHITE):
    if plain:
        return wall.flat(x0, x1, z0, z1, GLASS)
    wall.flat(x0 - .11, x1 + .11, z0 - .11, z1 + .11, frame)
    wall.flat(x0, x1, z0, z1, GLASS, 2)
    wall.flat(x0, x1, (z0 + z1) / 2 - .05, (z0 + z1) / 2 + .05, frame, 3)


def shopfront(m, front, plain):
    u = lambda x: x - LOW_W
    if plain:
        return front.flat(u(-4.3), u(6.05), .4, 2.5, SHOP)
    front.flat(u(-4.45), u(6.2), 2.45, 2.7, MAROON)
    for a, b, n in ((-4.45, -3.3, 1), (-1.45, 3.35, 4), (5.05, 6.2, 1)):
        front.flat(u(a), u(b), .45, 2.45, MAROON)
        wide = (b - a - .15) / n
        for k in range(n):
            front.flat(u(a + .15 + k * wide), u(a + (k + 1) * wide), .58, 2.37, SHOP, 2)
    for a, b in ((LOW_W, -3.3), (-1.45, 3.35), (5.05, E)):
        front.flat(u(a), u(b), -.3, .15, MAROON)
    for a, b in DOORS:
        y = S + 1.3
        m.face([(a, S, .08), (b, S, .08), (b, y, .08), (a, y, .08)], FLOOR)
        m.face([(a, y, 2.6), (b, y, 2.6), (b, S, 2.6), (a, S, 2.6)], MAROON)
        back = Wall(m, (a, y), (b, y))
        back.flat(0, b - a, .05, 2.6, MAROON, out=.18)
        back.flat(.4, b - a - .4, .1, 2.15, DOOR, out=.36)
        back.flat(.65, b - a - .65, .8, 1.9, SHOP, out=.54)
        for p, q in (((a, S), (a, y)), ((b, y), (b, S))):
            end = Wall(m, p, q)
            end.flat(0, 1.3, .45, 2.6, MAROON)
            end.flat(.15, 1.1, .6, 2.37, SHOP, 2)


def draw(m, plain):
    # The front block: ground floor, the floor that hangs out over it, and the roof between raised sides.
    foot = [(LOW_W, S)]
    for a, b in () if plain else DOORS:
        foot += [(a, S), (a, S + 1.3), (b, S + 1.3), (b, S)]
    m.prism(foot + [(E, S), (E, N), (LOW_W, N)], -1, 2.6, CLAP)
    m.prism([(LOW_W, S), (E, S), (E, N), (LOW_W, N)], 2.6, HANG, CLAP)
    m.face([(W, N, HANG), (LOW_W, N, HANG), (LOW_W, S, HANG), (W, S, HANG)], TRIM)
    m.face([(W, S, HANG), (E, S, HANG), (E, S, 9.9), (W, S, 9.9)], CLAP)
    m.face([(W, N, HANG), (W, S, HANG), (W, S, 9.2), (W, N, 9.2)], SIDE)
    m.face([(E, S, HANG), (E, N, HANG), (E, N, 8.8), (E, S, 8.8)], SIDE)
    for (a, p), (b, q) in zip(ROOFLINE, ROOFLINE[1:]):
        m.face([(a, S, p), (b, S, q), (b, N, q), (a, N, p)], ROOF)
        m.face([(b, N, HANG), (a, N, HANG), (a, N, p), (b, N, q)], SIDE)
    m.box((W + E) / 2, S + .5, E - W, .6, 8, 9.95, SIDE, ROOF)  # the false front's top

    # The wing behind, its one gable in line with the front's, and the low end.
    mid, eaves, ridge = 1, 8.1, 9.85
    m.prism([(WING_W, N), (WING_E, N), (WING_E, WING_N), (WING_W, WING_N)], -1, eaves, SIDE)
    for a, b, p, q in ((WING_W - .15, mid, eaves, ridge), (mid, WING_E + .15, ridge, eaves)):
        m.face([(a, N, p), (b, N, q), (b, WING_N + .15, q), (a, WING_N + .15, p)], ROOF)
    m.face([(WING_E, WING_N, eaves), (WING_W, WING_N, eaves), (mid, WING_N, ridge)], SIDE)
    m.prism([(WING_E - .1, N), (6.72, N), (6.72, WING_N), (WING_E - .1, WING_N)], -1, 4, SIDE, ROOF)  # low, up to the neighbor's wall
    m.prism([(-.3, WING_N - .1), (4.9, WING_N - .1), (4.9, 9.5), (-.3, 9.5)], -1, 7, SIDE, ROOF)

    front, low = Wall(m, (W, S), (E, S)), Wall(m, (LOW_W, S), (E, S))
    shopfront(m, low, plain)
    # The cornice, its panels and brackets, and the belt.
    wide = E - W
    front.block(0, wide, 9.95, TOP, .7, TRIM)
    front.block(0, wide, BELT - .15, BELT + .1, .35, TRIM)
    if plain:
        front.flat(.3, wide - .3, 9.1, 9.35, MAROON)
        front.flat(4.4, 10.1, 3.25, 3.95, RED)
    else:
        front.block(0, wide, 9.75, 9.95, .5, TRIM)
        front.flat(0, wide, 8.8, 9.0, TRIM)
        for k in range(6):
            x = .16 + (wide - .32) * k / 5
            front.block(x - .14, x + .14, 8.95, 9.75, .45, CLAP)
            if k < 5:
                step = (wide - .32) / 5
                front.flat(x + .3, x + step - .3, 9.05, 9.45, CASING)
                front.flat(x + .42, x + step - .42, 9.15, 9.35, MAROON, 2)
                for j in range(1, 4):
                    front.block(x + step * j / 4 - .09, x + step * j / 4 + .09, 9.58, 9.75, .4, CLAP)
        front.flat(0, .2, HANG, 8.8, TRIM)
        front.flat(wide - .2, wide, BELT + .1, 8.8, TRIM)
        letters(front, "CAL TILE CO", 4.1, 3.22, .5, .78, RED, .18)
    for x in (-4.55, -2.3, .28, 2.77, 5.1):
        u = x - W
        window(front, u - .42, u + .42, 5, 7.02, plain)
        if not plain:
            front.flat(u - .57, u + .57, 7.17, 7.45, CASING)
            front.block(u - .72, u + .72, 7.45, 7.65, .45, TRIM)
            front.block(u - .65, u + .65, 4.72, 4.86, .3, TRIM)

    # The side over the drive, then the wing's.
    west, wing, east = Wall(m, (W, N), (W, S)), Wall(m, (WING_W, WING_N), (WING_W, N)), Wall(m, (E, S), (E, N))
    window(west, 6.1, 7.05, 4.95, 6.5, plain)
    for y0, y1, z0, z1 in ((4.7, 5.7, 5.3, 6.45), (.75, 2.1, 5.45, 6.45), (-2.3, -1.3, 5.2, 6.4), (5.4, 6.2, 1.3, 2.45), (3, 3.9, 1.3, 2.45), (1.1, 2.1, 1.3, 2.45)):
        window(wing, WING_N - y1, WING_N - y0, z0, z1, plain)
    window(east, 4.8, 5.6, 5.8, 7.1, plain)
    # No photo shows the back or the wing's right side, which stay plain.
    if plain:
        return
    # The antenna on the false front.
    x, y = 2.6, S + .6
    m.rod((x, y, 9.9), (x, y, 12.1), .05, IRON, 4)
    m.rod((x - 1, y, 11.85), (x + 1, y, 12.15), .05, IRON, 4)
    for k in range(5):
        u, half = -1 + k * .5, .35 + .12 * k
        m.rod((x + u, y - half, 12 + u * .15), (x + u, y + half, 12 + u * .15), .04, IRON, 3)
    # The outside stair, up toward the street to a landing under the overhang.
    m.box(-4.1, -2.5, 1.1, 1.5, 2.95, 3.12, IRON)
    for k in range(10):
        y, z = -1.6 + .32 * k, 2.95 - .29 * k
        m.box(-4.1, y, 1, .34, z - .15, z, CASING)
    for a, b in (((-4.6, -3.1, 4.1), (-4.6, -1.75, 4.1)), ((-4.6, -1.75, 4.1), (-4.6, 1.3, 1.3)), ((-4.6, -1.75, 2.9), (-4.6, 1.3, .1))):
        m.rod(a, b, .05, IRON, 4)
    for y, z0, z1 in ((-3.1, -.5, 4.1), (-1.75, -.5, 4.1), (-.2, 1.5, 2.7), (1.3, -.5, 1.3)):
        m.rod((-4.6, y, z0), (-4.6, y, z1), .05, IRON, 4)
