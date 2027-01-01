"""Alameda Bicycle and Alameda Grill: a low orange-pink L around a parking lot on the corner of Park Street. The front at -y faces the lot, and
Park Street is at -x. Known by: the blue entrance on the cut corner with the shop's black and white sign and orange ring, the tan cornice, the
tiled roof over the bike shop's roller door, the grill's tiled porch and street side, and the shop's sign on a post at the crossing."""
import math

from landmarks.kit import Wall

PLACE = (-122.241066, 37.765911)
TURN = 326.3
SITE = [(-10.2, -3.3), (-10.2, -7.9), (-13.4, -7.9), (-13.4, -0.6), (-15.0, 1.0), (-15.0, 9.1), (14.9, 9.1), (15.0, -9.1), (4.1, -9.1), (4.1, -7.7),
        (1.6, -7.7), (1.6, -1.9), (-2.6, -1.9), (-2.6, -3.3)]
MACHINES = [(10.8, -3.5, 1.0, 1.7, 5.0, 6.0), (8.0, -3.1, 1.1, 2.4, 5.0, 6.2), (9.5, -1.6, 1.1, 3.7, 5.0, 5.9), (7.1, -0.4, 1.1, 1.7, 5.0, 6.1), (5.5, 3.5, 0.7, 4.3, 5.0, 5.5), (2.4, 3.7, 1.1, 1.4, 5.0, 6.1)]
MACHINES: list = []
OUTLINE = [(5.6, -7.6), (13.5, -7.6), (13.4, 7.6), (-13.5, 7.6), (-13.5, 1.7), (-10.9, -0.6), (-9.2, -0.6), (-9.2, -1.8), (-4.1, -1.8), (-4.1, -0.4), (3.1, -0.4), (3.1, -6.2), (5.6, -6.2)]

WALL, BLUE, TRIM, ROOF = "cb8765", "7398ad", "c2a283", "d4d4d4"
TILE, BOARD, FRAME, SHOP = "a87e65", "e4dacb", "b9c0bf", "19394e"
SHUTTER, METAL, BLACK, WHITE, ORANGE, RED, CREAM = "806558", "b4b6b1", "3a3c40", "ece9e2", "e59a50", "8a4642", "eadfc4"

W, E, S, N = -13.5, 13.5, -.5, 7.67
GRILL, STREET = 5.6, -6  # the grill's high walls
FOOT, TOP = 4.95, 5.4  # the cornice
CUT = (W, 1.7), (-10.9, S)
LINE = [(W, N), *CUT, (GRILL, S), (GRILL, STREET), (E, STREET)]  # the walls with the cornice, from Park Street round to the street


def moved(out):
    """LINE moved out from the walls, with its corners mitred and its ends cut off at the lot's sides."""
    ways = [((b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b)) for a, b in zip(LINE, LINE[1:])]
    points = []
    for k, (x, y) in enumerate(LINE):
        (a, b), (c, d) = ways[max(0, k - 1)], ways[min(k, len(ways) - 1)]
        share = 1 + a * c + b * d
        points.append((x + out * (b + d) / share, y - out * (a + c) / share))
    return points


def strip(m, back, front, low, high, color):
    """A moulding along LINE."""
    p, q = moved(back), moved(front)
    for k in range(len(p) - 1):
        m.face([(*q[k], low), (*q[k + 1], low), (*q[k + 1], high), (*q[k], high)], color)
        m.face([(*q[k], high), (*q[k + 1], high), (*p[k + 1], high), (*p[k], high)], color)
        m.face([(*p[k], low), (*p[k + 1], low), (*q[k + 1], low), (*q[k], low)], color)
        m.face([(*p[k + 1], low), (*p[k], low), (*p[k], high), (*p[k + 1], high)], color)


def shed(m, a, b, c, d, ribs, plain):
    """A tiled roof: a and b are its low edge from left to right, c and d its high edge from right to left."""
    lift = lambda p, z: (p[0], p[1], p[2] + z)
    mix = lambda p, q, t: tuple(u + (v - u) * t for u, v in zip(p, q))
    if plain:
        m.face([a, b, c, d], TILE)
    else:
        for k in range(ribs):
            s, e = k / ribs, (k + 1) / ribs
            low, high = lift(mix(a, b, (s + e) / 2), .17), lift(mix(d, c, (s + e) / 2), .17)
            m.face([mix(a, b, s), low, high, mix(d, c, s)], TILE)
            m.face([low, mix(a, b, e), mix(d, c, e), high], TILE)
            m.face([mix(a, b, s), mix(a, b, e), low], TILE)
    under = [lift(p, -.2) for p in (a, b, c, d)]
    m.face([under[0], under[1], b, a], BOARD)
    m.face([under[3], under[0], a, d], BOARD)
    m.face([under[1], under[2], c, b], BOARD)
    m.face(under[::-1], BOARD)


def ring(m, wall, x, z, r, out, plain):
    """The shop's emblem: an orange ring with a rider in it."""
    n = 8 if plain else 14
    spot = lambda k, far: wall.at(x + far * math.cos(math.tau * k / n), z + far * math.sin(math.tau * k / n), out)
    for k in range(n):
        m.face([spot(k, r - .16), spot(k, r), spot(k + 1, r), spot(k + 1, r - .16)], ORANGE)
    if not plain and r > .45:
        for low, high in ((-.2, .22), (.16, -.2)):
            m.face([wall.at(x + u, z + v, out) for u, v in ((low - .08, -.34), (low + .08, -.34), (high + .08, .32), (high - .08, .32))], ORANGE)


def board(m, wall, x0, x1, z0, z1, out):
    """The shop's sign, black over white, its top rising to the right. Its letters are too thin to draw."""
    half = z0 + (z1 - z0) * .4
    shape = [(x0, z0), (x1, z0), (x1, z1), (x0 + .15, z1 - .2), (x0, z1 - .35)]
    front, back = ([wall.at(x, z, o) for x, z in shape] for o in (out, .02))
    for k in range(5):
        j = (k + 1) % 5
        m.face([front[k], back[k], back[j], front[j]], BLACK)
    m.face([wall.at(x, z, out) for x, z in ((x0, z0), (x1, z0), (x1, half), (x0, half))], WHITE)
    m.face([wall.at(x, z, out) for x, z in ((x0, half), (x1, half), *shape[2:])], BLACK)


def glazing(wall, x0, x1, z0, z1, posts, bar, plain):
    """Shop glass in a thin metal frame, with posts and a bar at the height of the doors."""
    if plain:
        return wall.flat(x0, x1, z0, z1, SHOP)
    wall.flat(x0, x1, z0, z1, FRAME)
    wall.flat(x0 + .1, x1 - .1, z0 + .1, z1 - .1, SHOP, 2)
    for x in posts:
        wall.flat(x - .05, x + .05, z0 + .1, z1 - .1, FRAME, 3)
    wall.flat(x0 + .1, x1 - .1, bar - .05, bar + .05, FRAME, 3)


def draw(m, plain):
    # The walls, each in its color, and the flat roof behind the cornice.
    around = [*LINE, (E, N)]
    for a, b in zip(around, around[1:] + around[:1]):
        m.face([(*a, -1), (*b, -1), (*b, 5.1), (*a, 5.1)], BLUE if a == CUT[0] else WALL)
    m.face([(*p, FOOT) for p in (*LINE[:3], (E, S), (E, N))], ROOF)
    m.face([(*p, FOOT) for p in ((GRILL, STREET), (E, STREET), (E, S), (GRILL, S))], ROOF)
    strip(m, -.3, .32, 5.2, TOP, TRIM)
    strip(m, -.3, .16, 5, 5.2, TRIM)
    m.box(0, N - .15, E - W, .3, FOOT - .1, TOP - .1, WALL, TRIM)

    park, cut, lot = Wall(m, (W, N), CUT[0]), Wall(m, *CUT), Wall(m, CUT[1], (GRILL, S))
    for x in (1.9, 3.9):
        glazing(park, x, x + 1.75, .4, 3, [x + .6, x + 1.15], 2.5, plain)
    glazing(cut, .25, 3.2, .1, 3, [.8, 2.55], 2.45, plain)
    if not plain:  # the white double doors
        cut.flat(1.62, 1.74, .1, 2.45, FRAME, 3)
        cut.flat(.8, 2.55, .1, .35, FRAME, 3)
    glazing(lot, .25, 1.5, .3, 3, [], 2.45, plain)
    board(m, cut, .95, 3.35, 3.35, 4.4, .4)
    ring(m, cut, .72, 4.25, .54, .2, plain)
    if not plain:
        cut.flat(2.95, 3.2, 4.0, 4.25, RED, out=.56)

    # The roller door under its tiled roof.
    x0, x1, y = -9.2, -4.1, -1.8
    m.face([(x0, y, -1), (x1, y, -1), (x1, y, 3.25), (x0, y, 3.25)], WALL)
    m.face([(x0, S, -1), (x0, y, -1), (x0, y, 3.25), (x0, S, 4.3)], WALL)
    m.face([(x1, y, -1), (x1, S, -1), (x1, S, 4.3), (x1, y, 3.25)], WALL)
    shed(m, (x0 - .2, y - .3, 3.2), (x1 + .2, y - .3, 3.2), (x1 + .2, S, 4.45), (x0 - .2, S, 4.45), 9, plain)
    door = Wall(m, (x0, y), (x1, y))
    door.flat(.8, 4.9, 0, 2.85, METAL)
    door.flat(1, 4.7, 0, 2.45, SHUTTER, 2)

    # The grill's porch, and its lower part along the street.
    edge = -7.5
    m.face([(GRILL, edge, -1), (E, edge, -1), (E, edge, 3), (GRILL, edge, 3)], WALL)
    m.face([(GRILL, STREET, -1), (GRILL, edge, -1), (GRILL, edge, 3), (GRILL, STREET, 3.85)], WALL)
    m.face([(E, edge, -1), (E, STREET, -1), (E, STREET, 3.85), (E, edge, 3)], WALL)
    shed(m, (GRILL - .25, edge - .35, 2.95), (E - .2, edge - .35, 2.95), (E - .2, STREET, 4), (GRILL - .25, STREET, 4), 13, plain)
    shed(m, (3.1, S, 2.85), (3.1, STREET - .1, 2.85), (GRILL, STREET - .1, 4), (GRILL, S, 4), 9, plain)
    for y in (-2.6, STREET + .05):
        m.box(3.35, y, .2, .2, -1, 2.8, BOARD)
    grill, street, low = Wall(m, (GRILL, S), (GRILL, STREET)), Wall(m, (GRILL, STREET), (E, STREET)), Wall(m, (GRILL, edge), (E, edge))
    grill.block(2.5, 4.4, 4.13, 4.75, .2, CREAM)
    street.block(.4, 2.7, 4.25, 4.55, .2, RED)
    low.flat(4.8, 7.1, 0, 2.6, METAL)
    if not plain:
        grill.flat(2.7, 4.2, 4.36, 4.52, RED, out=.36)
        low.flat(4.8, 7.1, 2.2, 2.6, WHITE, 2)
        glazing(grill, 2.5, 4.1, 0, 2.15, [3.3], 2.05, plain)
        lot.flat(14.7, 16.1, 0, 2.1, "b9703f")
        Wall(m, (GRILL, STREET), (GRILL, edge)).block(.45, 1.3, .9, 2.2, .25, METAL)
        for z in (1.25, 1.75):  # the bike racks on the wall
            lot.flat(7.3, 12.7, z, z + .18, "6b4a41")

    # The shop's sign on its post by the crossing.
    x, y = -11.7, -7.2
    m.box(x, y, .22, .22, -1, 2.5, BLACK)
    for a, b in (((x - .65, y), (x + .95, y)), ((x + .95, y), (x - .65, y))):
        face = Wall(m, a, b)
        board(m, face, 0, 1.6, 2.35, 3.15, .2)
        at = .3 if b[0] > a[0] else 1.3
        ring(m, face, at, 3.4, .36, .38, plain)
    m.box(x - .35, y, .74, .4, 3.02, 3.78, BLACK)
