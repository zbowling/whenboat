"""A one-storey row of shops side-on to the street, facing its parking lot at -y; the street is at -x. Known by:
- an open arcade of square pale gray openings between paired piers, along the shops and around the street end
- two round arches standing over the roof line, each over an entrance with a low green canopy
- the green roof edge that runs along the whole arcade
- the higher gray hall behind it
- a white striped shop sign near the street, and orange and white signs further in"""
from landmarks.kit import Wall

PLACE = (-122.241957, 37.767397)
TURN = 331.7
SITE = [(-24.4, -12.2), (21.7, -12.2), (21.7, 10.3), (-24.4, 10.3)]
MACHINES = [(17.4, -0.7, 1.4, 1.1, 5.3, 6.2), (9.4, -0.6, 1.1, 1.3, 5.3, 6.2), (2.2, -0.6, 1.4, 1.3, 5.3, 6.3), (-11.5, -3.9, 2.5, 2.3, 5.3, 6.6), (-18.9, -5.3, 0.9, 1.1, 5.3, 6.2), (-14.6, -0.9, 1.8, 1.6, 5.3, 6.3), (-11.4, 1.3, 2.4, 2.3, 5.3, 6.6), (-18.6, 0.7, 1.6, 1.1, 5.3, 6.5), (-14.4, 5.7, 0.9, 1.4, 5.3, 6.1), (-18.5, 6.0, 1.6, 1.4, 5.3, 5.9)]
OUTLINE = [(-23.8, -11.6), (-23.8, 9.7), (21.1, 9.7), (21.1, -11.6)]

WALL, SIDING, CAP, ROOF, DECK = "d9dcda", "c3c8c6", "e4e6e3", "b5b5b5", "bdb9b0"
GREEN, FRAME, RAIL, DOOR, BRICK = "3c7058", "6a716e", "4a4f4e", "eceeec", "86645b"
WHITE, ORANGE, RED, LEAF = "f0efea", "e2763f", "c9483c", "3f8a5e"

W, E, S, N = -21.2, 21.2, -7.6, 8.4  # the hall
FRONT, STREET, END = -10.5, -23, 20.2  # the arcade's outer faces
LINTEL, EAVES, TOP, FLOOR = 3.35, 4.25, 5.8, 1
ARCHES = (-13, 4.4)
PIERS = [(-22.2, -21.5), (-15.9, -15.2), (-14.9, -14.05), (-11.95, -11.1), (-10.8, -10.1), (-4.8, -4.25), (-3.95, -3.4),
         (1.6, 2.3), (2.6, 3.45), (5.35, 6.2), (6.5, 7.2), (13, 13.55), (13.85, 14.4), (19.4, END)]
SECTIONS = [(STREET, -14.55), (-11.45, 2.85), (5.95, END)]  # the arcade between its arches
SHOPS = [(-18.8, -15.4, 3, [1]), (-14, -12, 2, [0]), (-10, -5, 4, [3]), (-3.3, 1.5, 4, [0]), (3.4, 5.4, 2, [0]), (7.3, 12.9, 4, [0]), (14.5, 19.3, 4, [3])]


def span(m, x0, x1, y0, y1, low, high, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)


def arch(m, x, plain):
    """A ring standing on the piers, thicker than the wall, and the canopy through it."""
    n, out, inner, y0, y1 = 8 if plain else 16, 1.5, 1.03, FRONT - .15, FRONT + .5
    a, b = ([p[:2] for p in m.ring(x, 4.45, r, 0, 2 * n)[:n + 1]] for r in (out, inner))  # its y stands for the height
    for k in range(n):
        (p, q), (r, s) = a[k:k + 2], b[k:k + 2]
        m.face([(p[0], y0, p[1]), (q[0], y0, q[1]), (s[0], y0, s[1]), (r[0], y0, r[1])][::-1], WALL)
        m.face([(p[0], y1, p[1]), (q[0], y1, q[1]), (s[0], y1, s[1]), (r[0], y1, r[1])], WALL)
        m.face([(p[0], y0, p[1]), (p[0], y1, p[1]), (q[0], y1, q[1]), (q[0], y0, q[1])], WALL)
        m.face([(r[0], y0, r[1]), (s[0], y0, s[1]), (s[0], y1, s[1]), (r[0], y1, r[1])], WALL)
    for side in (-1, 1):
        u, v = sorted((x + side * inner, x + side * out))
        span(m, u, v, y0, y1, LINTEL - .1, 4.45, WALL)
    span(m, x - 1.75, x + 1.75, -11.6, S, 3.5, 3.8, GREEN, ROOF)


def draw(m, plain):
    # The hall: plain walls below, gray boards above, and a low wall around the roof.
    span(m, W, E, S, N, -1, 4.4, WALL)
    span(m, W, E, S, N, 4.4, 5.3, SIDING, ROOF)
    for x0, x1, y0, y1 in ((W, E, S, S + .35), (W, E, N - .35, N), (W, W + .35, S + .35, N - .35), (E - .35, E, S + .35, N - .35)):
        span(m, x0, x1, y0, y1, 5.3, TOP, SIDING, CAP)

    # The arcade along the shops: its floor, piers, lintels, roof and green edge.
    span(m, -20.4, END - .2, FRONT + .2, S, -1, FLOOR, DECK)
    for x0, x1 in PIERS:
        span(m, x0, x1, FRONT, FRONT + .5, -1, LINTEL, WALL)
    for x0, x1 in SECTIONS:
        span(m, x0, x1, FRONT, FRONT + .5, LINTEL, EAVES, WALL)
        span(m, x0 - (.5 if x0 == STREET else 0), E if x1 == END else x1, FRONT - .5, S, EAVES, 4.55, GREEN, ROOF)
    for x in ARCHES:
        arch(m, x, plain)

    # The street end of the arcade, with its own opening.
    for y0, y1 in ((FRONT, -9.6), (-9.3, -8.9), (-5.3, -4.8), (-4.5, -3.6)):
        span(m, STREET, STREET + .5, y0, y1, -1, LINTEL, WALL)
    span(m, STREET, STREET + .5, FRONT + .5, -3.6, LINTEL, EAVES, WALL)
    span(m, STREET - .5, W, S, -3.3, EAVES, 4.55, GREEN, ROOF)

    # The block north of it, and the gateway in the wall that carries on past the hall.
    span(m, STREET, W, -.7, 6.35, -1, EAVES, WALL)
    span(m, STREET, STREET + .5, 6.35, 9.5, 3.2, EAVES, WALL)
    span(m, STREET, STREET + .5, 7.9, 9.5, -1, 3.2, WALL)
    span(m, STREET - .5, W, -.9, 9.8, EAVES, 4.55, GREEN, ROOF)

    front, back = Wall(m, (W, S), (E, S)), Wall(m, (E, N), (W, N))
    for x0, x1, n, doors in SHOPS:
        front.shop({"n": n, "door": doors, "frame": FRAME, "base": .45}, x0 - W, x1 - W, FLOOR, 3.5, plain)
    back.flat(E + 5, E - W - .1, .1, 3.2, BRICK)  # dark red lower wall, seen only near the street; the rest of the back is not in any photo

    # Signs on the lintels, in their colors alone.
    face = Wall(m, (STREET, FRONT), (END, FRONT))
    sign = lambda x0, x1, z0, z1, color, layer=1: face.flat(x0 - STREET, x1 - STREET, z0, z1, color, layer)
    sign(-20.6, -16.4, 3.42, 4.18, WHITE)
    sign(-5.9, -3.1, 3.42, 4.18, WHITE)
    sign(6.9, 10.1, 3.42, 4.18, WHITE)
    sign(7, 8.7, 3.5, 4.1, ORANGE, 2)
    if plain:
        return
    sign(-5.8, -5.3, 3.5, 4.1, ORANGE, 2)
    for x0, x1 in ((-20.6, -19.2), (-17.6, -16.4)):
        for z, color in ((3.94, ORANGE), (3.7, LEAF), (3.46, RED)):
            sign(x0, x1, z, z + .2, color, 2)
    front.flat(.3, 1.9, 2.3, 3.2, LEAF)  # the bank machine's board
    Wall(m, (STREET, -.7), (W, -.7)).flat(.4, 1.3, .1, 2.35, DOOR)

    # Rafters under the green edge at the street.
    for y in [-10 + 1.25 * k for k in range(6)] + [-.3 + 1.35 * k for k in range(8)]:
        span(m, STREET - .45, STREET, y - .08, y + .08, 4.05, EAVES, GREEN)
    # Steps up to the shops, and the railing beside them.
    for k in range(3):
        span(m, -21.3 + .3 * k, -20.4, FRONT + .6, S, -1, .25 * (k + 1), DECK)
    for z in (1.5, 1.95):
        m.rod((-20.3, FRONT + .3, z), (-16, FRONT + .3, z), .05, RAIL, 4)
    for k in range(6):
        m.rod((-20.3 + .86 * k, FRONT + .3, FLOOR), (-20.3 + .86 * k, FRONT + .3, 1.95), .05, RAIL, 4)
