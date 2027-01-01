"""Dimitra's Sandwiches To Go: a small white shop, one storey, alone between a car park and a drive-through.
What people know it by: the steep awning of striped metal over the whole front, the white boards with a flat white top edge,
the door set back between two slanted shop windows, and the round sign on the window and high on the north side.
The front is on Park Street, at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.244718, 37.762252)
TURN = 61.6
SITE = [(4.4, -8.0), (-4.0, -7.3), (-4.4, 7.8), (4.4, 7.8)]
MACHINES = [(0.3, -3.3, 2.5, 1.8, 4.0, 5.0)]
MACHINES: list = []  # what the scan has over the roof's front is the street tree
OUTLINE = [(3.3, -6.25), (3.3, 6.3), (-2.6, 6.3), (-2.6, -5.75)]

BOARD, SHADE, TRIM, STUCCO, ROOF = "e6e6e2", "dadcda", "f2f1ec", "dcdcd8", "cabfbf"
RIB, GROOVE, MAROON, CREAM, GRAY = "efeeea", "a8a6a3", "7d4b49", "e9e1d0", "8b8f92"
GLASS, FLOOR = "19394e", "b9b6b0"

W, E, N = -2.6, 3.3, 6.3
LEFT, RIGHT = -5.75, -6.25  # the front's two ends: it follows the street
TOP, DECK, LINTEL = 4.35, 3.95, 2.6
IN, OUT, DEEP = 2.0, 3.9, 1.0  # the doorway, along the front


def edge(d):
    return [(W - d, LEFT - d), (E + d, RIGHT - d), (E + d, N + d), (W - d, N + d)]


def quad(m, a, b, low, high, color):
    """A wall from a to b, left to right as seen from outside."""
    m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)


def rim(m, outer, inner, low, high, color):
    """The top of the walls, standing over the roof."""
    m.loft([(*p, low) for p in outer], [(*p, high) for p in outer], color)
    for k in range(4):
        a, b, c, d = outer[k], outer[(k + 1) % 4], inner[(k + 1) % 4], inner[k]
        m.face([(*a, high), (*b, high), (*c, high), (*d, high)], color)
        quad(m, c, d, DECK, high, color)


def medallion(m, wall, s, z, r, layer, ring, disc=None):
    """The round sign: a ring, and a bar for the name across it. Ring and disc share a plane without overlapping."""
    n, inner, out = 12, r - .18, .15 * layer
    spot = lambda q, k: wall.at(s + q * math.cos(2 * math.pi * k / n), z + q * math.sin(2 * math.pi * k / n), out)
    for k in range(n):
        m.face([spot(inner, k), spot(r, k), spot(r, k + 1), spot(inner, k + 1)], ring)
        if disc:
            m.face([wall.at(s, z, out), spot(inner, k), spot(inner, k + 1)], disc)
    wall.flat(s - inner + .03, s + inner - .03, z - .1, z + .1, ring, layer + 1 if disc else layer)


def awning(m, front, plain):
    a, b = .05, front.long - .05
    high, low, lip, out, back = 3.3, 2.42, 2.24, 1.15, .05
    n = 1 if plain else 27
    for k in range(n):
        u, v = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
        f = [front.at(u, low, out), front.at(v, low, out), front.at(v, high, back), front.at(u, high, back)]
        color = "cfcdca" if plain else GROOVE if k % 2 else RIB
        m.face(f, color)
        m.face(f[::-1], color)
    f = [front.at(a, lip, out), front.at(b, lip, out), front.at(b, low, out), front.at(a, low, out)]
    m.face(f, TRIM)
    m.face(f[::-1], TRIM)
    n = 1 if plain else 6
    for s in (a, b):  # the ends are closed, in the same stripes
        for k in range(n):
            p, q = back + (out - back) * k / n, back + (out - back) * (k + 1) / n
            z = lambda o: high + (low - high) * (o - back) / (out - back)
            f = [front.at(s, lip, p), front.at(s, lip, q), front.at(s, z(q), q), front.at(s, z(p), p)]
            m.face(f, RIB if k % 2 else GROOVE)
            m.face(f[::-1], RIB if k % 2 else GROOVE)


def draw(m, plain):
    corners = edge(0)
    front, north, south = Wall(m, corners[0], corners[1]), Wall(m, corners[1], corners[2]), Wall(m, corners[3], corners[0])
    long = front.long
    spot = lambda s, out=0: front.at(s, 0, out)[:2]
    if plain:
        m.prism(corners, -1, TOP, BOARD, ROOF)
        front.flat(.4, 1.95, .8, LINTEL, GLASS)
        front.flat(2.3, 3.4, .1, LINTEL, GRAY)
        front.flat(4.1, 5.5, .8, LINTEL, GLASS)
        awning(m, front, plain)
        return

    # Boards on the sides, the back and the front over the awning. The back has the neighbor against it, and no photo shows it.
    rows = [(-1, .2)] + [(.2 + .2 * k, .4 + .2 * k) for k in range(20)]
    for k, (low, high) in enumerate(rows):
        color = SHADE if k % 2 else BOARD
        for p, q in zip(corners[1:], corners[2:] + corners[:1]):
            quad(m, p, q, low, high, color)
        if low > 3.1:
            quad(m, corners[0], corners[1], low, high, color)
    m.face([(*p, DECK) for p in corners], ROOF)
    rim(m, edge(.15), edge(-.25), 4.15, TOP, TRIM)
    m.face([(*p, 4.15) for p in edge(.15)][::-1], TRIM)

    # The shopfront, and the doorway set back in it.
    path = [spot(0), spot(IN), spot(IN + .4, -DEEP), spot(OUT - .55, -DEEP), spot(OUT), spot(long)]
    for p, q in zip(path, path[1:]):
        quad(m, p, q, -1, LINTEL, STUCCO)
    quad(m, corners[0], corners[1], LINTEL, 3.2, STUCCO)
    nook = path[1:5]
    m.face([(*p, LINTEL) for p in nook], STUCCO)
    m.face([(*p, .15) for p in nook][::-1], FLOOR)
    for a, b, sill in ((.35, IN - .05, .2), (OUT + .15, long - .35, OUT + .05)):
        for p, q, low, color in ((a, a + .15, .93, TRIM), (b - .15, b, .93, TRIM), (a + .15, b - .15, .93, GLASS)):
            front.flat(p, q, low, LINTEL, color)
        front.flat(a, b, .78, .93, TRIM)
        front.flat(sill, b + .05, .62, .78, MAROON)
    slant = Wall(m, path[1], path[2])
    slant.flat(.1, slant.long - .1, .78, LINTEL, GLASS)
    slant.flat(.1, slant.long - .1, .62, .78, MAROON)
    door = Wall(m, path[2], path[3])
    door.flat(.05, door.long - .05, .15, 2.25, GRAY)
    door.flat(.22, door.long - .22, .6, 2.05, GLASS, 2)
    medallion(m, front, (OUT + long - .2) / 2, 1.74, .6, 2, MAROON, CREAM)
    awning(m, front, plain)

    # The sides.
    for wall, s in ((front, 0), (front, long - .2), (north, 0), (north, north.long - .2), (south, 0), (south, south.long - .2)):
        wall.flat(s, s + .2, -.5 if wall is not front else 3.3, 4.15, TRIM)
        if wall is front:
            wall.flat(s, s + .2, -.5, LINTEL, TRIM)
    medallion(m, north, 1.0, 3.45, .62, 1, GRAY)
    for s in (3.75, 7.85):  # small barred windows, metres from the front
        s = south.long - s
        south.flat(s - .6, s + .6, 2.15, 3.1, TRIM)
        south.flat(s - .45, s + .45, 2.3, 2.95, GLASS, 2)
        for x in (-.2, .2):
            south.flat(s + x - .05, s + x + .05, 2.15, 3.1, TRIM, 3)
    s = south.long - 9.25
    south.flat(s - .55, s + .55, .1, 2.15, TRIM)
    south.flat(s - .4, s + .4, .1, 2, "c3c5c6", 2)
    south.block(south.long - .95, south.long - .4, 1.25, 1.95, .25, "b4b6b5")  # the meters
