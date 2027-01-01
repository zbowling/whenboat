"""Alameda Marina office: a long white two-storey 1940s building on Clement Avenue, which is at -y. Known by:
1. four raised bands that run around it, over and under each row of windows
2. evenly spaced pairs of sash windows, three pairs left of the entrance and six right of it
3. the entrance part that stands out, with round corners and a fluted middle
4. the striped canopy over the recessed door and its steps
5. the dark outside stair and balcony on the right end
6. the roof ladder on the left end"""
import math

PLACE = (-122.249965, 37.775079)
TURN = 330.5
SITE = [(-23.1, 7), (-23.1, -7.2), (23.6, -7.2), (23.6, 10.8), (21.4, 10.8), (21.4, 7)]
MACHINES = [(7.5, -0.2, 2.2, 3.3, 7.8, 8.9), (-2.1, -2.1, 1.6, 0.9, 7.8, 8.7), (-8.4, -0.6, 2.0, 2.3, 7.8, 8.9)]
OUTLINE = [(-21.6, 5.5), (-21.6, -5.5), (21.6, -5.5), (21.6, 5.5)]

WALL, BAND, ROOF = "efebe2", "d6cebf", "eaeaea"
GLASS, SASH, FRAME = "19455e", "f3f0ea", "3b3a38"
CANOPY, STRIPE, STEP, LOBBY = "b5a078", "efe4c8", "8a9097", "d9bf7c"
WOOD, RAIL, DOOR = "5a4c42", "453d38", "d8cfbd"

W, E, S, N = -21.6, 21.6, -5.5, 5.5
TOP = 7.8
BANDS = (1.43, 3.2, 4.57, 6.36)
ROWS = ((1.68, 3.1), (4.87, 6.28))
PAIRS = (-19.45, -15.47, -11.5, -.25, 3.4, 7, 11, 15.2, 19.5)
MID, HALF, FRONT = -5.8, 3.4, -6.4  # the entrance part
OPEN = 1.5  # half its opening
HEAD, FLOOR, DOORS = 3.2, 1.05, -4.1


def ring(out):
    return [(W - out, S - out), (E + out, S - out), (E + out, N + out), (W - out, N + out)]


def sash(m, a, b, low, high, plain):
    """One window: glass on the wall and a bar across its middle."""
    m.panel(a, b, low, high, GLASS, .15)
    if not plain:
        m.panel(a, b, (low + high) / 2 - .06, (low + high) / 2 + .06, SASH, .3)


def flutes(y, n=6, steps=4):
    """The wavy front of the middle part, left to right."""
    wide = 2 * OPEN / n
    return [(MID - OPEN + wide * (k + i / steps), y + .16 * math.sin(math.pi * i / steps))
            for k in range(n) for i in range(steps)] + [(MID + OPEN, y)]


def entrance(m, plain):
    r, turns = .6, (1 if plain else 4)
    bend = [math.pi / 2 * k / turns for k in range(turns + 1)]
    back = S + .3
    for side in (-1, 1):  # the piers, round at their outer corners
        edge = [(MID + side * (HALF - r + r * math.sin(t)), FRONT + r - r * math.cos(t)) for t in bend]
        p = [(MID + side * OPEN, FRONT), *edge, (MID + side * HALF, back), (MID + side * OPEN, back)]
        m.prism(p if side > 0 else p[::-1], -1, 7.95, WALL, ROOF)
    wave = [(MID - OPEN, FRONT + .25), (MID + OPEN, FRONT + .25)] if plain else flutes(FRONT + .25)
    m.prism([*wave, (MID + OPEN, back), (MID - OPEN, back)], HEAD, 8.15, WALL, ROOF)
    x0, x1, y = MID - OPEN, MID + OPEN, FRONT + .25
    if plain:
        m.panel((x0 + .2, y), (x1 - .2, y), 4.85, 6.2, GLASS, .15)
    else:
        m.box(MID, y + .25, 2 * OPEN, .8, 4.6, 6.4, WALL)
        for z in (4.6, 6.25):
            m.box(MID, y, 2 * OPEN - .34, .6, z, z + .18, BAND)
        for k in range(3):
            a = x0 + .17 + k * .92
            sash(m, (a, y - .15), (a + .82 - .08, y - .15), 4.85, 6.2, plain)
    # The recess: side walls, ceiling, floor and steps.
    m.face([(x0, DOORS, HEAD), (x1, DOORS, HEAD), (x1, FRONT, HEAD), (x0, FRONT, HEAD)][::-1], WALL)
    m.face([(x0, DOORS, -1), (x1, DOORS, -1), (x1, DOORS, HEAD), (x0, DOORS, HEAD)], FRAME)
    m.face([(x0, back, -1), (x0, DOORS, -1), (x0, DOORS, HEAD), (x0, back, HEAD)], LOBBY)
    m.face([(x1, DOORS, -1), (x1, back, -1), (x1, back, HEAD), (x1, DOORS, HEAD)], LOBBY)
    n = 1 if plain else 5
    for k in range(n):
        y = FRONT + .15 + k * .3
        m.box(MID, (y + DOORS) / 2, 2 * OPEN, DOORS - y, -1, FLOOR * (k + 1) / n, STEP)
    if not plain:
        for a, b, low in ((-1.38, -.92, 1.5), (-.7, -.1, 1.3), (.1, .7, 1.3), (.92, 1.38, 1.5)):
            m.panel((MID + a, DOORS), (MID + b, DOORS), low, 2.65, LOBBY, .15)
        m.panel((MID - 1.38, DOORS), (MID + 1.38, DOORS), 2.8, 3.1, LOBBY, .15)
        for x in (MID - .8, MID + .8):
            m.rod((x, FRONT + .2, 1), (x, FRONT + 1.5, 2), .05, RAIL, 4)
            m.rod((x, FRONT + .2, .1), (x, FRONT + .2, 1), .05, RAIL, 4)
            m.rod((x, FRONT + 1.5, 1), (x, FRONT + 1.5, 2), .05, RAIL, 4)
    # The canopy, three stripes that step out.
    if plain:
        m.box(MID, FRONT - .2, 4.9, .9, 3.1, 3.55, CANOPY)
        return
    for k in range(3):
        d = .5 + .08 * k
        low = [(MID - 2.3 - .07 * k, FRONT - d), (MID + 2.3 + .07 * k, FRONT - d), (MID + 2.3 + .07 * k, FRONT + .2), (MID - 2.3 - .07 * k, FRONT + .2)]
        m.prism(low, 3.1 + .16 * k, 3.26 + .16 * k, STRIPE if k == 1 else CANOPY)
        m.face([(*p, 3.1 + .16 * k) for p in low[::-1]], CANOPY)
    for s in (-1, 1):
        m.box(MID + s * 2, FRONT - .15, .2, .4, 2.75, 3.1, WALL)


def rail(m, a, b, plain):
    """A railing from a to b, which are on its floor."""
    up = lambda p, h: (p[0], p[1], p[2] + h)
    m.rod(up(a, 1.1), up(b, 1.1), .07, RAIL, 3 if plain else 4)
    if plain:
        return
    m.rod(up(a, .2), up(b, .2), .05, RAIL, 4)
    n = max(1, round(math.dist(a, b) / .45))
    for k in range(n + 1):
        p = tuple(a[i] + (b[i] - a[i]) * k / n for i in range(3))
        m.rod(p, up(p, 1.1), .07 if k in (0, n) else .04, RAIL, 4 if k in (0, n) else 3)


def stair(m, plain):
    """The balcony at the upper door, and the stair down toward the back."""
    x0, x1, near, far, deck, end = E, E + 1.5, -1, 1.9, 4.3, 10.2
    m.box((x0 + x1) / 2, (near + far) / 2, x1 - x0, far - near, deck - .3, deck, WOOD)
    m.face([(x0, near, deck - .3), (x0, far, deck - .3), (x1, far, deck - .3), (x1, near, deck - .3)], RAIL)
    for y in (near + .1, far - .1):
        m.rod((x1 - .12, y, -1), (x1 - .12, y, deck), .11, RAIL, 4)
    rail(m, (x0, near, deck), (x1, near, deck), plain)
    rail(m, (x1, near, deck), (x1, far, deck), plain)
    a = x0 + .25
    rail(m, (a, far, deck), (a, end, 0), plain)
    rail(m, (x1, far, deck), (x1, end, 0), plain)
    for x in (a, x1):  # the stringers
        m.blade([(x, far, deck - .35), (x, end, -.35), (x, end, .05), (x, far, deck + .05)], .12, WOOD)
    n = 1 if plain else 18
    if plain:
        p = [(a, far, deck), (x1, far, deck), (x1, end, 0), (a, end, 0)]
        m.face(p, WOOD)
        m.face(p[::-1], RAIL)
        return
    for k in range(n):
        y, z = far + (end - far) * (k + .5) / n, deck * (1 - (k + 1) / (n + 1))
        m.box((a + x1) / 2, y, x1 - a, .42, z - .08, z, WOOD)
        m.face([(a, y - .21, z - .08), (a, y + .21, z - .08), (x1, y + .21, z - .08), (x1, y - .21, z - .08)], RAIL)


def draw(m, plain):
    # The body, open behind the entrance. The back has its bands alone, since no photo shows it.
    low = [(W, S), (MID - OPEN - .3, S), (MID - OPEN - .3, DOORS + .3), (MID + OPEN + .3, DOORS + .3), (MID + OPEN + .3, S), (E, S), (E, N), (W, N)]
    m.prism(low, -1, HEAD, WALL)
    m.prism(ring(0), HEAD, TOP, WALL, ROOF)
    m.prism(ring(.15), TOP - .15, TOP + .05, BAND, ROOF)
    walls = [((W, S), (MID - HALF, S)), ((MID + HALF, S), (E, S)), ((E, S), (E, -.4)), ((E, 1.1), (E, N)), ((E, N), (W, N)), ((W, N), (W, S))]
    for z in BANDS:
        for (ax, ay), (bx, by) in walls:
            if plain:
                m.panel((ax, ay), (bx, by), z, z + .18, BAND, .15)
            elif ay == by:  # front and back reach round the corners
                o = .15 if ay < 0 else -.15
                x0, x1 = min(ax, bx), max(ax, bx)
                x0, x1 = x0 - (.15 if x0 == W else 0), x1 + (.15 if x1 == E else 0)
                m.box((x0 + x1) / 2, ay - o / 2, x1 - x0, .15, z, z + .18, BAND)
            else:
                m.box(ax + math.copysign(.075, ax), (ay + by) / 2, .15, abs(by - ay), z, z + .18, BAND)

    entrance(m, plain)
    for x in PAIRS:
        for z0, z1 in ROWS:
            for a in (x - 1.04, x + .14):
                sash(m, (a, S), (a + .9, S), z0, z1, plain)

    # The right end: a window on each side of a door, on both floors. The lower door is half hidden in the photos.
    for z0, z1 in ROWS:
        for s in (2.45, 8.7):
            sash(m, (E, S + s - .47), (E, S + s + .47), z0, z1, plain)
    m.panel((E, -.2), (E, .9), 4.3, 6.3, FRAME, .15)
    m.panel((E, -.2), (E, .9), .2, 2.6, DOOR, .15)
    hood = [(E + .8, -.3, 6.3), (E + .8, 1, 6.3), (E, 1, 6.62), (E, -.3, 6.62)]
    m.face(hood, RAIL)
    m.face([(x, y, 6.3) for x, y, _ in hood[::-1]], RAIL)
    m.face([(E, -.3, 6.3), hood[0], hood[3]], RAIL)
    m.face([hood[1], (E, 1, 6.3), hood[2]], RAIL)
    stair(m, plain)

    # The left end: two windows upstairs and the roof ladder. A wall hides the ground floor.
    for s in (2.35, 4.25):
        sash(m, (W, S + s + .47), (W, S + s - .47), *ROWS[1], plain)
    if not plain:
        for y in (-.2, .5):
            m.box(W - .35, y, .12, .12, 3.5, 9.1, BAND)
        for k in range(12):
            m.rod((W - .35, -.2, 3.8 + k * .36), (W - .35, .5, 3.8 + k * .36), .05, BAND, 3)
