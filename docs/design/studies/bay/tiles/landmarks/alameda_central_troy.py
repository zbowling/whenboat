"""Troy Greek Cuisine: a narrow one-storey restaurant on Central Avenue, its front at -y. Known by its dark green tiled front between two
black piers with stepped caps, the stepped Art Deco window over the door with chevrons in its middle, the pale stripe along the top,
the blue beam over the open shopfront, and the round sign that hangs from the left pier."""
import math

from landmarks.kit import Wall

PLACE = (-122.243426, 37.764192)
TURN = 151.3
SITE = [(-3.6, -15.8), (3.3, -15.8), (3.3, 14.4), (-3.6, 14.4)]
OUTLINE = [(-2.7, -13.8), (2.7, -13.8), (2.4, 13.8), (-2.6, 13.7)]

TILE, GROUT, PIER, EDGE = "40544f", "586c66", "343e3f", "2f3a3a"
STRIPE, LEAD, BLUE, WOOD, DARK = "cfd6d2", "b4bfbf", "566d8e", "6f4f3d", "3a3f42"
SIDE, ROOF, CREAM, GREEN = "d6d2c4", "d4d4d4", "e6dfc4", "3f5a4c"
GLASS, SHOP = "19455e", "19394e"

W, E, S, N = -2.75, 2.5, -13.6, 13.75  # the walls: the map's lot, which the scan shows 1.4 m further along -x with both neighbors
PIERS, FACE = .55, .4  # how wide the piers are, and how far they stand out
SILL, TOP = 2.85, 5.0
STEPS = (3.32, 3.47, 3.62, 3.77, 3.95, 3.77, 3.62, 3.47, 3.32)  # the tops of the window's panes


def pier(m, x, plain):
    m.box(x, S, PIERS, FACE * 2, -1, 5.1, PIER)
    m.box(x, S, PIERS * .66, FACE * 1.4, 5.1, 5.32, PIER)
    if not plain:
        m.box(x, S, PIERS * .36, FACE * .8, 5.32, 5.52, PIER)


def line(m, wall, p, q, color, layer, thick=.14):
    """A bar on a wall between two points (x, z)."""
    n = math.dist(p, q)
    u, v = (q[1] - p[1]) / n * thick / 2, -(q[0] - p[0]) / n * thick / 2
    spots = [(p[0] + u, p[1] + v), (q[0] + u, q[1] + v), (q[0] - u, q[1] - v), (p[0] - u, p[1] - v)]
    m.face([wall.at(a, z, .15 * layer) for a, z in spots], color)


def upper(m, wall, plain):
    """The tiles, and the window that steps up to its middle."""
    long = wall.long
    wide = long / len(STEPS)
    if plain:
        wall.flat(0, long, SILL, 3.4, GLASS)
        wall.flat(wide * 2, wide * 7, 3.4, 3.8, GLASS)
        wall.flat(0, long, 4.66, 4.82, STRIPE)
        return
    for k, high in enumerate(STEPS):
        a, b = k * wide, (k + 1) * wide
        wall.flat(a, b, SILL, high, GLASS)
        wall.flat(a, b, high, high + .1, EDGE, 2)
        for z in (3.7, 4, 4.3):  # joints between the tiles, far wider apart than the real ones
            if z > high + .15:
                wall.flat(a, b, z, z + .06, GROUT)
        if k:
            wall.flat(a - .05, a + .05, max(high, STEPS[k - 1]) + .1, 4.6, GROUT)
            if k not in (4, 5):
                wall.flat(a - .06, a + .06, SILL, min(high, STEPS[k - 1]), LEAD, 2)
    wall.flat(0, long, 4.66, 4.8, STRIPE, 2)
    mid = long / 2
    for x, high in ((mid - wide, 3.77), (mid, 3.95), (mid + wide, 3.77)):
        wall.flat(x - .06, x + .06, SILL, high, LEAD, 2)
    for low in (SILL + .12, SILL + .55):  # the chevrons, one pair where the window has two
        for way in (-1, 1):
            line(m, wall, (mid, low), (mid + way * wide, low + .32), LEAD, 3)


def shopfront(m, wall, plain):
    """The door at the left and a wide opening over a low wall. The shelter in the street hides part of it."""
    long = wall.long
    wall.flat(0, long, .1, 2.6, DARK)
    wall.block(0, long, 2.6, SILL, .3, BLUE)
    if plain:
        return wall.flat(.1, long - .1, .6, 2.5, SHOP, 2)
    wall.flat(.1, 1.1, .15, 2.5, SHOP, 2)
    wall.flat(1.15, 1.33, .1, 2.6, BLUE, 2)
    for k in range(3):
        a = 1.4 + k * (long - 1.5) / 3
        wall.flat(a, a + (long - 1.5) / 3 - .1, .85, 2.5, SHOP, 2)
    wall.flat(1.38, long, .62, .78, WOOD, 2)


def sign(m, plain):
    """The round sign out from the left pier, the same on both sides. Its letters would be too thin to draw."""
    x, y, z, r = W + PIERS / 2, S - FACE - .7, 3.55, .5
    n = 8 if plain else 12
    ring = lambda at, r: [(x + at, y + r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    m.face(ring(.1, r), CREAM)
    m.face(ring(-.1, r)[::-1], CREAM)
    m.loft(ring(-.1, r)[::-1], ring(.1, r)[::-1], CREAM)
    if plain:
        return
    m.face(ring(.25, r - .14), GREEN)
    m.face(ring(-.25, r - .14)[::-1], GREEN)
    m.loft(ring(-.25, r - .14)[::-1], ring(.25, r - .14)[::-1], GREEN)
    m.rod((x, S - FACE + .1, z + r + .08), (x, y - .4, z + r + .08), .08, PIER, 4)


def draw(m, plain):
    mid = (W + E) / 2
    m.gable(mid, (S + FACE + N) / 2, E - W, N - S - FACE, -1, 4.35, 4.8, SIDE, ROOF, along="y", over=0)
    m.box(mid, S + FACE / 2, E - W - PIERS * 2, FACE, -1, TOP, TILE, EDGE)
    for x in (W + PIERS / 2, E - PIERS / 2):
        pier(m, x, plain)
    front = Wall(m, (W + PIERS, S), (E - PIERS, S))
    upper(m, front, plain)
    shopfront(m, front, plain)
    sign(m, plain)
    if not plain:
        # The small window in the side passage, its lower part hidden in the photo. The rest of this side and the back aren't in a photo.
        side = Wall(m, (W, N), (W, S))
        side.flat(side.long - 1.9, side.long - 1.05, 1.9, 3.1, GLASS)
