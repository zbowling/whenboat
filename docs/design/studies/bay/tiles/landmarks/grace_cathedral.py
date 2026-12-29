"""Grace Cathedral: two square concrete towers with open belfries, a rose window between them over a gabled porch, and a dark
needle of a spire over the crossing of its long gray roof. The front is on Taylor Street, at -y, and California Street is at -x."""
import math

PLACE = (-122.413502, 37.791851)
TURN = 98.8
SITE = [(-18.5, -47), (-8, -52), (8, -52), (18.5, -47), (18.5, 5), (24.5, 5), (24.5, 19.5), (23, 21), (23, 37), (31.5, 37), (31.5, 51.5), (11, 51.5),
        (-24.5, 51.5), (-24.5, 5), (-18.5, 5)]

WALL, PALE, SHADE, ROOF, SEAM = "cdc5b3", "dcd5c4", "a59d8c", "99a2a5", "b1b9ba"
SPIRE, GOLD, GLASS, DOOR = "4c5c60", "d9ae4e", "19455e", "c99a45"
EAVES, RIDGE, HALF = 35, 45.3, 8.5  # the nave
CROSS = 13.6  # the middle of the transept
PLAZA = 7.2  # the ground at the front doors


def lancet(m, a, b, low, high, color=GLASS, out=.12, head=.9):
    """A pointed window on the wall from a to b. `head` is the height of its point against its width."""
    long = math.dist(a, b)
    nx, ny = (b[1] - a[1]) / long * out, (a[0] - b[0]) / long * out
    spring = high - head * long

    def at(t, z):
        return a[0] + (b[0] - a[0]) * t + nx, a[1] + (b[1] - a[1]) * t + ny, z
    rise = high - spring
    m.face([at(0, low), at(1, low), at(1, spring), at(.86, spring + rise * .55), at(.5, high), at(.14, spring + rise * .55),
            at(0, spring)], color)


def framed(m, a, b, low, high, out=.1):
    k = .3 / math.dist(a, b)
    d = (b[0] - a[0]) * k, (b[1] - a[1]) * k
    lancet(m, (a[0] - d[0], a[1] - d[1]), (b[0] + d[0], b[1] + d[1]), low - .3, high + .4, PALE, out)
    lancet(m, a, b, low, high, GLASS, out + .07)


def buttress(m, x, y, wide, deep, low, high, slope):
    """A pier against a wall, its top a slope away from the wall. `slope` is the way it faces: -1 or 1 along x."""
    m.box(x, y, wide, deep, low, high, WALL)
    a, b = sorted((x - slope * wide / 2, x + slope * wide / 2), key=lambda v: v * slope)
    p = [(b, y - deep / 2, high), (b, y + deep / 2, high), (a, y + deep / 2, high + 2), (a, y - deep / 2, high + 2)]
    m.face(p if slope > 0 else p[::-1], PALE)
    for s in (-1, 1):
        t = [(a, y + s * deep / 2, high), (b, y + s * deep / 2, high), (a, y + s * deep / 2, high + 2)]
        m.face(t if s * slope < 0 else t[::-1], WALL)


def tower(m, x, plain):
    y, w, sill, head, top = -40.6, 7.6, 38.4, 50.2, 53.4
    m.box(x, y, w, w, -1, sill, WALL, SHADE)
    corners = [(x + a * 3.35, y + b * 3.35, a, b) for a in (-1, 1) for b in (-1, 1)]
    for cx, cy, a, b in corners:
        m.box(cx, cy, 1.9, 1.9, sill, head, WALL)
        m.box(cx + a * .25, cy + b * .25, 2.2, 2.2, -1, 29.5, WALL, PALE)
        if not plain:
            m.box(cx + a * .5, cy + b * .5, 2.3, 2.3, -1, 17, WALL, PALE)
            m.taper(cx, cy, 1.25, 1.25, 29, 54.6, WALL, 8, 22.5, PALE)
    m.box(x, y, w + .5, w + .5, head, top, WALL, SHADE)
    if plain:
        return
    m.box(x, y, w + .9, w + .9, head + 1.1, head + 1.6, PALE)
    for turn in range(4):
        c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[turn]

        def at(u, out):  # along a side, as seen from outside
            return x + c * u + s * (w / 2 + out), y + s * u - c * (w / 2 + out)
        m.box(*at(0, -.7), .9 if c else 1.3, 1.3 if c else .9, sill, head, WALL)
        for k in (-1, 1):
            # The pointed heads of the two openings, and the blank arches under them.
            for edge in (0, 1):
                u0, u1 = k * (.45 + 1.95 * edge), k * 1.42
                head_ = [(*at(u0, -.05), head - 2.4), (*at(u1, -.05), head), (*at(u0, -.05), head)]
                if (u1 - u0) < 0:
                    head_ = head_[::-1]
                m.face(head_, WALL)
                m.face(head_[::-1], SHADE)
            lancet(m, at(k * 1.42 - .85, 0), at(k * 1.42 + .85, 0), 30.6, 37, SHADE)
            m.box(*at(k * 1.42, -.6), 1.9 if c else .4, .4 if c else 1.9, sill, sill + 1.6, PALE)
        m.box(*at(0, .1), 5 if c else .8, .8 if c else 5, 28.4, 29.8, PALE)
        for k in range(5):
            m.box(*at((k - 2) * 1.15, 0), .6, .6, top, top + .8, PALE)


def front(m, plain):
    y = -44.2
    # The gable over the rose window.
    m.face([(-HALF * 1.05, y, EAVES), (HALF * 1.05, y, EAVES), (0, y, RIDGE)], WALL)
    n = 12 if plain else 24

    def disc(r, out, color, z=31.2):
        m.face([(r * math.cos(2 * math.pi * k / n), y - out, z + r * math.sin(2 * math.pi * k / n)) for k in range(n)], color)
    disc(4.7, .12, PALE)
    disc(4.1, .2, GLASS)
    # The porch.
    m.box(0, -46.8, 10.6, 5.4, -1, 17.4, WALL, PALE)
    m.gable(0, -46.9, 6.6, 5.8, 15, 17.8, 24.6, WALL, ROOF, over=.3)
    lancet(m, (-2.6, -49.8), (2.6, -49.8), PLAZA, 19.4, PALE, .1)
    lancet(m, (-2.1, -49.8), (2.1, -49.8), PLAZA, 18.6, SHADE, .16)
    if plain:
        return
    lancet(m, (-1.5, -49.8), (1.5, -49.8), PLAZA, 14.4, DOOR, .24)
    disc(1, .4, PALE)
    for k in range(12):  # tracery: twelve spokes, and a ring of round lights
        t = 2 * math.pi * k / 12
        c, s = math.cos(t), math.sin(t)
        m.face([(r * c - q * s, y - .32, 31.2 + r * s + q * c) for r, q in ((.8, .12), (.8, -.12), (4.2, -.17), (4.2, .17))][::-1], PALE)
        m.face([(r * math.cos(a), y - .34, 31.2 + r * math.sin(a)) for r, a in
                ((2.55, t), (2.8, t), (2.8, t + math.pi / 6), (2.55, t + math.pi / 6))], PALE)
    m.box(0, y - .1, 2 * HALF - 1.6, .7, 36.4, 37, PALE)
    for k in range(5):
        lancet(m, ((k - 2) * 2 - .65, y), ((k - 2) * 2 + .65, y), 37.2, 39.8 if k in (0, 4) else 40.6, SHADE)
    m.box(0, y - .1, 2 * HALF - 1.6, .7, 25.4, 26, PALE)
    for s in (-1, 1):
        for x in (3.7, 5):
            m.taper(s * x, -49.3, .5, .5, -1, 18.8, PALE, 4, 45)
            m.taper(s * x, -49.3, .55, 0, 18.8, 22, PALE, 4, 45)
        m.panel((s * 11.7 - 1.3, y - .2), (s * 11.7 + 1.3, y - .2), PLAZA, 10.6, DOOR, .24, .8)
        for k in range(-2, 3):  # carved canopy over each side door
            m.taper(s * 11.7 + k * .85, y - .5, .42, 0, 11.6, 19.4 if k == 0 else 15.4, PALE, 4, 45)
    m.rod((0, -49.8, 24.4), (0, -49.8, 26.2), .16, PALE, 4)


def spire(m, plain):
    x, y = 0, CROSS
    n = 6 if plain else 8
    m.taper(x, y, 2.6, 2.4, RIDGE - 4, 49.5, SPIRE, n)
    m.taper(x, y, 2.4 if plain else 1.5, 2.1 if plain else 1.4, 49.5, 56, SPIRE, n)
    m.taper(x, y, 2.5, 2.5, 55.6, 56.6, SPIRE, n)
    m.taper(x, y, 1.75, .25, 56.6, 78, SPIRE, n)
    m.taper(x, y, .4, 0, 78, 81.4, GOLD, 4)
    if plain:
        return
    m.taper(x, y, 2.9, 2.9, 49.2, 49.9, SPIRE, n)
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        m.rod((x + 2.3 * c, y + 2.3 * s, 49.6), (x + 2.3 * c, y + 2.3 * s, 56), .3, SPIRE, 4)
        m.taper(x + 2.6 * c, y + 2.6 * s, .32, 0, 56.4, 60, SPIRE, 4)
        if k % 2 == 0:
            for z in (62, 66, 70, 74):
                r = 1.75 - (z - 56.6) * .07
                m.taper(x + r * c, y + r * s, .28, 0, z, z + 1.1, SPIRE, 4)
    m.rod((x - .9, y, 80.2), (x + .9, y, 80.2), .15, GOLD, 4)


def rounded(m, x, y0, y1, half, eaves, ridge):
    """A wing from y0 to y1 whose far end has five sides, with a roof to match."""
    k = half * .414
    ring = [(x - half, y0), (x + half, y0), (x + half, y1 - half + k), (x + k, y1), (x - k, y1), (x - half, y1 - half + k)]
    m.prism(ring, -1, eaves, WALL)
    over = [(x + (px - x) * 1.05, py + (.4 if py > y0 else 0)) for px, py in ring]
    a, b = (x, y0, ridge), (x, y1 - half, ridge)
    e = [(*p, eaves) for p in over]
    m.face([e[1], e[2], b, a], ROOF)
    m.face([e[2], e[3], b], ROOF)
    m.face([e[3], e[4], b], ROOF)
    m.face([e[4], e[5], b], ROOF)
    m.face([e[5], e[0], a, b], ROOF)
    return ring


def seams(m, x, half, eaves, ridge, y0, y1, step):
    """The raised joints of a metal roof whose ridge runs along y."""
    half *= 1.05
    y = y0
    while y < y1:
        for s in (-1, 1):
            p = [(x + s * half, y, eaves + .08), (x + s * half, y + .3, eaves + .08), (x, y + .3, ridge + .08), (x, y, ridge + .08)]
            m.face(p if s > 0 else p[::-1], SEAM)
        y += step


def draw(m, plain):
    nave = rounded(m, 0, -44.2, 48, HALF, EAVES, RIDGE)
    m.box(0, -14.5, 28.4, 44, -1, 25.4, WALL, ROOF)  # the aisles
    for s in (-1, 1):
        p = [(s * 14.2, -36.5, 25.4), (s * 14.2, 7, 25.4), (s * HALF, 7, 27.4), (s * HALF, -36.5, 27.4)]
        m.face(p if s > 0 else p[::-1], ROOF)
        tower(m, s * 11.7, plain)
    # The transept, a round pier at each corner.
    m.gable(0, CROSS, 44.6, 13, -1, EAVES, 43.2, WALL, ROOF, "x", .2)
    for x in (-22, 22):
        for y in (CROSS - 6.4, CROSS + 6.4):
            m.taper(x, y, 1.4, 1.4, -1, 38, WALL, 6 if plain else 8, 22.5)
            m.taper(x, y, 1.5, 0, 38, 41.6, PALE, 6 if plain else 8, 22.5)
    # The chapel on California Street, and lower rooms to the north.
    m.box(-15.5, 23, 14, 7, -1, 20.4, WALL, ROOF)
    chapel = rounded(m, -17.2, 24, 49.6, 5.8, 20.6, 28)
    m.face([(-17.2 - 5.8 * 1.05, 24, 20.6), (-17.2 + 5.8 * 1.05, 24, 20.6), (-17.2, 24, 28)], WALL)
    m.box(15.2, 34.8, 13.4, 29.2, -1, 19.6, WALL, ROOF)
    m.hip(15.2, 38, 11.8, 21, 19.6, 21.4, ROOF, 0)
    m.box(26, 43.5, 9, 10, -1, 14.4, WALL, ROOF)  # its walls are a guess
    front(m, plain)
    spire(m, plain)
    if plain:
        return

    seams(m, 0, HALF, EAVES, RIDGE, -42, 5, 3.3)
    seams(m, 0, HALF, EAVES, RIDGE, 22, 38, 3.3)
    seams(m, -17.2, 5.8, 20.6, 28, 27, 43, 3.3)
    for k in range(7):  # the bays of the nave
        y = -33 + 6.1 * k
        for s in (-1, 1):
            if k:
                buttress(m, s * 14.6, y - 3.05, 1.6, 1.2, -1, 23, s)
            m.box(s * 8.7, y - 3.05, .9, .9, 25, 36.4, WALL, PALE)
            for low, high, x, wide in ((11, 22.5, 14.2, 1.15), (28.6, 33.6, HALF, .8)):
                for d in (-1.05, 1.05) if x > 10 else (-1, 1):
                    a, b = (s * x, y + d - s * wide * .75), (s * x, y + d + s * wide * .75)
                    lancet(m, a, b, low, high)
    for s in (-1, 1):  # the ends of the transept
        x = s * 22.3
        for d in (-2.7, 0, 2.7):
            framed(m, (x, CROSS + d - s * .8), (x, CROSS + d + s * .8), 15, 29 + (0 if d else 2))
        for y in (CROSS - 6.5, CROSS + 6.5):
            t = 1 if y < CROSS else -1
            framed(m, (s * 14.5 - t * .8, y), (s * 14.5 + t * .8, y), 23, 32)
    for ring, low, high, wide in ((nave, 17, 32.5, 1.7), (chapel, 8, 18.6, .9)):  # the five-sided ends
        for a, b in zip(ring[2:5], ring[3:6]):
            u, v = [(a[k] + b[k]) / 2 for k in (0, 1)], [(b[k] - a[k]) / math.dist(a, b) for k in (0, 1)]
            framed(m, (u[0] - v[0] * wide, u[1] - v[1] * wide), (u[0] + v[0] * wide, u[1] + v[1] * wide), low, high)
        for p in ring[2:6]:
            m.box(*p, 1.3, 1.3, -1, high + 3.4, WALL, PALE)
            m.taper(*p, .8, 0, high + 3.4, high + 6, PALE, 4, 45)
    for k in range(5):  # the chapel's side
        y = 26.8 + 3.9 * k
        framed(m, (-23, y + .75), (-23, y - .75), 7.5, 18)
        buttress(m, -23.4, y + 1.95, 1.2, .9, -1, 17.4, -1)
    for y in (24, 29, 34):  # a guess
        lancet(m, (21.9, y - .8), (21.9, y + .8), 12.5, 17.5)
    for y in (24.5, 30.5, 36.5):
        for s in (-1, 1):
            framed(m, (s * HALF, y - s * .9), (s * HALF, y + s * .9), 24.5 if s < 0 else 23, 32.6)
            m.box(s * 8.7, y + 3, .9, .9, 19, 36.4, WALL, PALE)
