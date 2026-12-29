"""Alameda City Hall: red brick on a pink stone ground floor, two hipped wings, and a porch of three round arches up a flight
of steps. Its clock tower is gone. The front is on Santa Clara Avenue, at -y, and Oak Street is at +x."""
import math

PLACE = (-122.243496, 37.766461)
TURN = 331.6
SITE = [(-20.8, -16.6), (-4.2, -16.6), (-4.2, -21.6), (5.6, -21.6), (5.6, -16.6), (20.8, -16.6), (20.8, 16.6), (-20.8, 16.6)]

BRICK, STONE, TRIM, ROOF, COPPER = "bd6650", "cfa796", "e2bfae", "8f9a9f", "557f74"
GLASS, FRAME, SHADE, STEP = "19455e", "6f9a8c", "7d4a40", "e3d6c8"
X, Y = .7, .7  # the middle of the building
LEFT, RIGHT, FRONT, BACK = X - 18.6, X + 18.6, Y - 14.4, Y + 14.4
INNER = 6.9  # from the middle to the wings
RECESS, REAR, PORCH = -8.4, 11.6, -13.2
FLOOR, BELT, EAVES, PITCH = 4.4, 9.9, 15.5, .537


def shape(grow):
    """The walls' outline, two wings and the middle set back, moved out by `grow`."""
    a, b, g = X - INNER + grow, X + INNER - grow, grow
    return [(LEFT - g, FRONT - g), (a, FRONT - g), (a, RECESS - g), (b, RECESS - g), (b, FRONT - g), (RIGHT + g, FRONT - g),
            (RIGHT + g, BACK + g), (b, BACK + g), (b, REAR + g), (a, REAR + g), (a, BACK + g), (LEFT - g, BACK + g)]


def window(m, wall, at, wide, low, high, arch=0, out=.1, fine=True):
    """A window with a pale surround, `at` metres along a wall from its left end."""
    (ax, ay), (bx, by) = wall
    long = math.hypot(bx - ax, by - ay)
    dx, dy = (bx - ax) / long, (by - ay) / long

    def part(u, v, z0, z1, color, lift, arch=0):
        m.panel((ax + dx * u, ay + dy * u), (ax + dx * v, ay + dy * v), z0, z1, color, lift, arch)
    a, b = at - wide / 2, at + wide / 2
    if fine:
        part(a - .25, b + .25, low - .25, high + .25, TRIM, out, arch and arch + .25)
    part(a, b, low, high, GLASS, out + .06, arch)
    if fine:
        part(at - .07, at + .07, low, high - .1, FRAME, out + .11)
        middle = high - arch if arch else (low + high) / 2
        part(a, b, middle - .08, middle + .08, FRAME, out + .11)


def storeys(m, wall, places, fine):
    for at in places:
        window(m, wall, at, 1.5, 1.2, 3.2, 0, .37, fine)
        window(m, wall, at, 1.7, 5.3, 8.8, .85, .1, fine)
        window(m, wall, at, 1.7, 10.8, 13.4, .2, .1, fine)


def porch(m, plain):
    a, b = X - INNER, X + INNER
    if plain:
        m.box(X, (PORCH + RECESS) / 2, 2 * INNER, RECESS - PORCH, -1, 10.2, BRICK, TRIM)
        for k in (-1, 0, 1):
            m.panel((X + k * 4.4 - 1.7, PORCH), (X + k * 4.4 + 1.7, PORCH), FLOOR, 8.7, SHADE, .1, 1.7)
        return
    m.box(X, (PORCH + RECESS) / 2, 2 * INNER, RECESS - PORCH, -1, FLOOR, STONE, STEP)
    wall, r, spring, top = PORCH + .7, 1.7, 7.0, 9.6
    centers = [X + k * 4.4 for k in (-1, 0, 1)]
    turns = [math.pi * i / 12 for i in range(13)]
    for c in centers:
        def at(t, radius, y):
            return c - radius * math.cos(t), y, spring + radius * math.sin(t)
        for t, u in zip(turns, turns[1:]):
            p, q = at(t, r, PORCH), at(u, r, PORCH)
            m.face([p, q, (q[0], PORCH, top), (p[0], PORCH, top)], BRICK)
            m.face([p, at(t, r, wall), at(u, r, wall), q], TRIM)
            m.face([at(t, r, PORCH - .1), at(u, r, PORCH - .1), at(u, r + .45, PORCH - .1), at(t, r + .45, PORCH - .1)], TRIM)
        m.panel((c - 1.3, RECESS), (c + 1.3, RECESS), FLOOR, 8.2, TRIM, .06, 1.3)
        m.panel((c - 1, RECESS), (c + 1, RECESS), FLOOR, 7.9, GLASS, .12, 1)
    edges = [a, *(v for c in centers for v in (c - r, c + r)), b]
    for u, v in zip(edges[::2], edges[1::2]):
        middle, wide = (u + v) / 2, v - u
        m.box(middle, PORCH + .35, wide, .7, FLOOR, top, BRICK)
        m.box(middle, PORCH + .3, wide, .9, FLOOR, spring - .35, STONE)
        m.box(middle, PORCH + .3, wide + .2, 1.1, spring - .35, spring, TRIM)
    m.box(X, (PORCH + RECESS) / 2, 2 * INNER, RECESS - PORCH, top - .3, 10.1, BRICK, STEP)
    m.box(X, PORCH + .15, 2 * INNER, .8, 9.75, 10.7, TRIM)


def steps(m, plain):
    half, start, end, count = 2.6, PORCH + .1, -20.4, 5 if plain else 11
    deep = (start - end) / count
    for k in range(count):
        y = end + (k + .5) * deep
        m.box(X, y, 2 * half, deep, -1, FLOOR * (k + 1) / count, STEP)
    for side in (-1, 1):
        u, v = sorted((X + side * half, X + side * (half + .75)))
        foot = [(u, end - .5, -1), (v, end - .5, -1), (v, start, -1), (u, start, -1)]
        rail = [(u, end - .5, 1), (v, end - .5, 1), (v, start, FLOOR + 1), (u, start, FLOOR + 1)]
        m.loft(foot, rail, STONE)
        m.face(rail, TRIM)


def draw(m, plain):
    m.prism(shape(0), -1, EAVES - .3, BRICK)
    m.prism(shape(.25), -1, FLOOR, STONE, TRIM)
    m.prism(shape(.95), EAVES - .4, EAVES, COPPER)
    if not plain:
        m.prism(shape(.45), EAVES - 1, EAVES - .4, SHADE)
        m.prism(shape(.12), BELT, BELT + .4, TRIM)

    wide = RIGHT - LEFT + 1.9
    wing = RIGHT - X - INNER + 1.9
    for side in (-1, 1):
        m.hip(X + side * (wide - wing) / 2, Y, wing, BACK - FRONT + 1.9, EAVES, EAVES + wing / 2 * PITCH, ROOF, 0)
    deep = REAR - RECESS + 1.9
    m.hip(X, (REAR + RECESS) / 2, wide - 1, deep, EAVES, EAVES + deep / 2 * PITCH, ROOF, 0)

    porch(m, plain)
    steps(m, plain)

    fine = not plain
    a, b = X - INNER, X + INNER
    bays = 2.9, 8.8
    sides = [2.7 + 4.68 * k for k in range(6)]  # six on Oak Street; the far side is a guess to match
    storeys(m, ((LEFT, FRONT), (a, FRONT)), bays, fine)
    storeys(m, ((b, FRONT), (RIGHT, FRONT)), bays, fine)
    storeys(m, ((RIGHT, FRONT), (RIGHT, BACK)), sides, fine)
    storeys(m, ((RIGHT, BACK), (b, BACK)), bays, fine)
    storeys(m, ((a, BACK), (LEFT, BACK)), bays, fine)
    storeys(m, ((LEFT, BACK), (LEFT, FRONT)), sides, fine)
    for at in (2.2, 5.3, 6.9, 8.5, 11.6):
        window(m, ((a, RECESS), (b, RECESS)), at, 1.2, 11.1, 13.5, 0, .1, fine)

    # Behind: a low addition and the round stair tower.
    m.box(X, (REAR + BACK) / 2, 2 * INNER, BACK - REAR, -1, 4.9, STONE, ROOF)
    m.taper(X - 1.6, REAR, 2.9, 2.9, 4, EAVES - .2, BRICK, 8 if plain else 14, top=ROOF)
    if fine:
        for at in (1.6, 10.2, 12.4):
            window(m, ((b, REAR), (a, REAR)), at, 1.3, 6, 8.6)
            window(m, ((b, REAR), (a, REAR)), at, 1.3, 10.8, 13.2)
        ring = m.ring(X - 1.6, REAR, 2.9, 0, 14)
        for k in (1, 3, 5):
            for low, high in ((6, 8.4), (10.8, 13)):
                window(m, (ring[k][:2], ring[k + 1][:2]), .645, .75, low, high)
        for at in (2, 5.3, 8.5, 11.8):
            window(m, ((b, BACK), (a, BACK)), at, 1.3, 1.4, 3.2)
        m.box(-6, 9, 1, 2, 15, 19.8, BRICK, TRIM)
        m.taper(6, 3, .5, .5, 20, 22, COPPER, 8)  # a vent, its shape a guess
