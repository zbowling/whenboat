"""German Auto Service: a low dark slate garage on Park Street, filling its lot beside a taller neighbor.

What it is known by: the long pale sign on the fascia; the wide roll-up door at the right; the recessed shop windows, whose two bays at the
left are painted black, red and gold; the corner pier; the pale boards on the bare side wall; and two pale vaulted roofs behind the parapet.
The front is at -y."""
from landmarks.kit import Wall

PLACE = (-122.239416, 37.768713)
TURN = 60.5
SITE = [(9.3, -17), (-8.7, -15.6), (-9.1, 15.4), (9.1, 15.6)]
OUTLINE = [(7.6, -14.1), (7.6, 14.1), (-7.6, 14.0), (-7.2, -13.3)]
SLANT = (-.08, -14.8, 12.5)

SLATE, LEDGE, ROOF = "676e73", "858c8f", "b5b5b5"
GLASS, FRAME, SHUTTER, SLAT = "19394e", "8f989c", "484c50", "5b6064"
SIGN, INK, BOARD = "ced3d4", "4f7d94", "e3e4e1"
BLACK, RED, GOLD = "3a4240", "8c3c42", "cdbb72"

W, E, S, N = -7.45, 8.25, -14.8, 12.5
DEEP = .7  # how far the windows' wall lies behind the piers
TOP, LINTEL = 4.45, 3.2

# The roof, from the scan: its rise across the building, and along it, where it swells twice.
ACROSS = [(W + .3, 0), (-6.2, .05), (-5, .4), (-4, .63), (-2.5, .83), (-1, .95), (1, 1), (3, .93), (5, .68), (6, .42), (7, .15), (E - .3, .04)]
ALONG = [(S + .65, .05), (-12.5, .45), (-11, .85), (-9.5, 1), (-5, 1), (-3, .72), (-1.2, .3), (.2, .1), (2, .35), (4, .72), (6, .97), (8, .62), (10, .2), (N - .3, 0)]


def roof(m, plain):
    across = ACROSS[::2] if plain else ACROSS
    along = [ALONG[i] for i in (0, 3, 4, 7, 10, 13)] if plain else ALONG
    z = lambda u, v: 3.85 + 1.72 * u * v
    for (y0, v0), (y1, v1) in zip(along, along[1:]):
        for (x0, u0), (x1, u1) in zip(across, across[1:]):
            m.face([(x0, y0, z(u0, v0)), (x1, y0, z(u1, v0)), (x1, y1, z(u1, v1)), (x0, y1, z(u0, v1))], ROOF)


def slab(m, wall, x0, x1, z0, z1, back, out, color):
    """A box on a wall, with its back inside what it stands on."""
    ring = lambda z: [wall.at(x, z, o) for x, o in ((x0, out), (x1, out), (x1, back), (x0, back))]
    m.loft(ring(z0), ring(z1), color)
    m.face(ring(z1), color)
    m.face(ring(z0)[::-1], color)


def draw(m, plain):
    back = S + DEEP
    m.prism([(W, back), (E, back), (E, N), (W, N)], -1, 3.3, SLATE)
    m.box(E - .15, (back + N) / 2, .3, N - back, 3.3, 4.15, SLATE)
    m.box(W + .15, (back + N) / 2, .3, N - back, 3.3, 4.05, SLATE)
    m.box((W + E) / 2, N - .15, E - W - .6, .3, 3.3, 4.05, SLATE)  # no photo shows the back, so it is plain
    roof(m, plain)

    front = Wall(m, (W, back), (E, back))
    shop, door, garage, corner = 1.2, 10, 10.95, 14.9  # where the parts begin and end along the front
    front.block(0, shop, -1, LINTEL, DEEP, SLATE)
    front.block(door, garage, -1, LINTEL, DEEP, SLATE)
    front.block(0, corner, LINTEL, TOP, DEEP, SLATE)
    front.block(corner, front.long, -1, TOP + .08, DEEP + .16, SLATE)

    # The shop's glass, its door in the last bay, and the flag over the first two.
    bay = (door - shop) / 7
    front.shop(dict(n=7, base=.35, frame=FRAME, door=[6]), shop, door, 0, LINTEL + .1, plain)
    for z0, z1, color in ((2.3, LINTEL + .05, BLACK), (1.33, 2.3, RED), (.35, 1.33, GOLD)):
        front.flat(shop + .08, shop + 2 * bay - .08, z0, z1, color, 3)
    front.flat(garage, corner, 0, LINTEL + .1, SHUTTER)

    slab(m, front, 5.1, 10.4, 3.68, 4.62, DEEP - .25, DEEP + .3, SIGN)
    side = Wall(m, (E, S), (E, N))
    for y0, y1, z0, z1 in ((1, 2.2, 2.95, 4.1), (2.35, 3.55, 2.95, 4.1), (1, 3.65, 1.95, 2.7)):
        slab(m, side, y0, y1, z0, z1, -.15, .3, BOARD)
    if plain:
        return
    for k, letter in enumerate("GERMAN"):  # the sign's first word; all three would be too thin to read
        front.words(letter, lambda u, v: front.at(5.2 + k * .85 + u, 3.68 + v, DEEP + .47), .85, .94, INK)
    front.flat(shop + bay - .08, shop + bay + .08, .35, LINTEL + .05, FRAME, 4)
    front.flat(shop, shop + 6 * bay, 0, .3, SLATE, 2)
    slab(m, front, shop, corner - .2, 3.36, 3.5, DEEP - .2, DEEP + .16, LEDGE)
    for k in range(9):
        front.flat(garage + .05, corner - .05, .2 + k * .34, .34 + k * .34, SLAT, 2)
    slab(m, front, door + .22, door + .72, 2.4, 2.98, DEEP - .2, DEEP + .16, "d9d2bd")  # a small plate on the pier
