"""Tucker's Ice Cream on Park Street: a narrow two-storey shop of white painted brick. Known by its red tile roof in two steps, the left
one higher, the white chimney with a round top beside the step, the dark wooden window box on the right, the tall dark window with an iron
balcony left of it, the red name on the wall, and the red and white striped awning over a wide open shopfront. The front is at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.243532, 37.763902)
TURN = 61.9
SITE = [(5.5, -21.8), (-5.5, -20.9), (-5.5, 21.7), (5.5, 21.7)]
MACHINES = [(-1.3, -16.9, 2.0, 2.3, -105.1, -104.1), (-1.6, 2.3, 1.6, 1.4, 6.2, 7.1), (-1.8, 12.9, 0.7, 2.5, 6.2, 6.9), (0.1, 9.3, 1.4, 2.2, 6.2, 6.7), (0.0, 17.9, 4.3, 1.2, 6.2, 8.2)]
MACHINES: list = [q for q in MACHINES if -14 < q[1] < 16]  # the others are the tiled roof and a tree
OUTLINE = [(4.0, -20.2), (4.0, 20.2), (-4.0, 20.2), (-4.0, -19.5)]
SLANT = (-.095, -19.85, 20.2)  # the street isn't square to the side walls

WHITE, SIDE, ROOF, CHIMNEY = "e6e2d8", "d6d0c4", "dfdfdf", "ebe7dd"
TILE, DARK_TILE, WOOD, IRON, PALE = "ae6852", "985643", "6e5649", "55504c", "cfcabd"
RED, STRIPE, SHOP = "b8434c", "f0ebe3", "19394e"

LETTERS = {  # strokes, x and height from 0 to 1
    "T": [(0, 1, 1, 1), (.5, 0, .5, 1)], "U": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0)], "C": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
    "K": [(0, 0, 0, 1), (.1, .5, 1, 1), (.1, .5, 1, 0)], "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)],
    "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, .5, 1, 1), (0, .5, 1, .5), (.5, .5, 1, 0)], "'": [(0, .7, 0, 1)],
    "S": [(0, 1, 1, 1), (0, .5, 0, 1), (0, .5, 1, .5), (1, 0, 1, .5), (0, 0, 1, 0)]}

W, E, F, B = -4.08, 3.98, -19.85, 20.2
STEP = .35  # where the higher roof ends
TOP = 6.15  # the flat roof behind the tiles


def tiled(m, x0, x1, eave, ridge, back, end, plain):
    """A tiled roof over the front: `eave` is the height of its edge, and `ridge` and `back` are (y, z) of its crest and its rear edge.
    `end` is where the wall under its right end stands."""
    edge, thick = F - .6, .2
    at = eave + (ridge[1] - eave) * .6 / (ridge[0] - edge)  # the roof's height over the front wall
    under = lambda p: (p[0], p[1] - .1)  # walls end a little below the tiles
    n = 1 if plain else round((x1 - x0) / .36)
    for k in range(n):
        a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        color = DARK_TILE if k % 2 else TILE
        m.face([(a, edge, eave), (b, edge, eave), (b, *ridge), (a, *ridge)], color)
        m.face([(a, *ridge), (b, *ridge), (b, *back), (a, *back)], color)
    m.face([(x0, edge, eave - thick), (x1, edge, eave - thick), (x1, edge, eave), (x0, edge, eave)], WOOD)
    m.face([(x0, F, at - thick), (x1, F, at - thick), (x1, edge, eave - thick), (x0, edge, eave - thick)], WOOD)
    m.face([(x1, edge, eave - thick), (x1, F, at - thick), (x1, F, at), (x1, edge, eave)], DARK_TILE)
    if x1 > end:  # the edge that reaches over the lower roof
        m.face([(x1, F, at - thick), (x1, ridge[0], ridge[1] - thick), (x1, *ridge), (x1, F, at)], DARK_TILE)
        m.face([(x1, ridge[0], ridge[1] - thick), (x1, back[0], back[1] - thick), (x1, *back), (x1, *ridge)], DARK_TILE)
    m.face([(end, F, -1), (end, back[0], -1), (end, *under(back)), (end, *under(ridge)), (end, *under((F, at)))], WHITE)
    m.face([(x0, back[0], -1), (x0, F, -1), (x0, *under((F, at))), (x0, *under(ridge)), (x0, *under(back))], SIDE)
    m.face([(x0, F, -1), (end, F, -1), (end, F, at - .1), (x0, F, at - .1)], WHITE)


def bar(m, wall, p, q, thick, out, color):
    """A straight stroke on the wall between two points (x, z)."""
    n = math.dist(p, q)
    u, v = (q[0] - p[0]) / n * thick / 2, (q[1] - p[1]) / n * thick / 2
    shape = [(p[0] - u + v, p[1] - v - u), (q[0] + u + v, q[1] + v - u), (q[0] + u - v, q[1] + v + u), (p[0] - u - v, p[1] - v + u)]
    m.face([wall.at(x, z, out) for x, z in shape], color)


def name(m, wall, x, low):
    """The name in block letters, each stroke 15 cm wide."""
    for c in "TUCKER'S":
        for u0, v0, u1, v1 in LETTERS[c]:
            bar(m, wall, (x + u0 * .3, low + v0 * .55), (x + u1 * .3, low + v1 * .55), .15, .15, RED)
        x += .24 if c == "'" else .55


def awning(m, wall, x0, x1, plain):
    """Steep stripes over a red hem."""
    n = 1 if plain else 25
    top, mid, low = (.1, 3.14), (.38, 2.66), (.42, 2.42)
    at = lambda x, p: wall.at(x, p[1], p[0])
    for k in range(n):
        a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        m.face([at(a, mid), at(b, mid), at(b, top), at(a, top)], "d4979a" if plain else STRIPE if k % 2 else RED)
    m.face([at(x0, low), at(x1, low), at(x1, mid), at(x0, mid)], RED)
    foot = (.1, 2.42)
    m.face([at(x0, foot), at(x1, foot), at(x1, low), at(x0, low)], RED)
    m.face([at(x0, foot), at(x0, low), at(x0, mid), at(x0, top)], RED)
    m.face([at(x1, low), at(x1, foot), at(x1, top), at(x1, mid)], RED)


def oval(m, wall, x, plain):
    """The oval sign that hangs out over the sidewalk: white with a red band, the same on both sides."""
    n = 4 if plain else 8  # level strips from the foot to the top
    half = [(-math.cos(math.pi * k / n), max(.04, math.sin(math.pi * k / n))) for k in range(n + 1)]
    at = lambda o, side, k: wall.at(x + o, 3 + .55 * half[k][0], .95 + .38 * side * half[k][1])
    for k in range(n):
        color = RED if k == n // 2 else STRIPE
        m.face([at(.08, -1, k), at(.08, -1, k + 1), at(.08, 1, k + 1), at(.08, 1, k)][::-1], color)
        m.face([at(-.08, -1, k), at(-.08, -1, k + 1), at(-.08, 1, k + 1), at(-.08, 1, k)], color)
        m.face([at(-.08, 1, k), at(-.08, 1, k + 1), at(.08, 1, k + 1), at(.08, 1, k)], color)
        m.face([at(-.08, -1, k), at(-.08, -1, k + 1), at(.08, -1, k + 1), at(.08, -1, k)][::-1], color)
    if not plain:
        m.rod(wall.at(x, 3.62, 0), wall.at(x, 3.62, 1.1), .05, IRON, 4)


def chimney(m, plain):
    """White, with a round top and an opening toward the street."""
    x, y, r, low, spring = .85, -16.9, .46, 6.3, 7.95
    n = 4 if plain else 8
    shape = [(x - r, low), (x + r, low)] + [(x + r * math.cos(math.pi * k / n), spring + r * math.sin(math.pi * k / n)) for k in range(n + 1)]
    front, back = [(u, y - .45, z) for u, z in shape], [(u, y + .45, z) for u, z in shape]
    m.face(front, CHIMNEY)
    m.face(back[::-1], CHIMNEY)
    for k in range(1, len(shape)):
        j = (k + 1) % len(shape)
        m.face([front[k], back[k], back[j], front[j]], CHIMNEY)
    if not plain:
        m.panel((x - .27, y - .45), (x + .27, y - .45), 7.6, 8.2, "8b8278", .15, .27)


def draw(m, plain):
    # The flat roof behind, then the two tiled roofs. No photo shows the back or the sides, so they are plain.
    m.prism([(W, -12.6), (STEP, -12.6), (STEP, -14.6), (E, -14.6), (E, B), (W, B)], -1, TOP, SIDE, ROOF)
    m.box(E - .15, 1, .3, 30, TOP, 6.7, SIDE)  # the raised edge the scan has on the right side
    tiled(m, STEP - .2, E, 5.75, (-16.8, 7), (-14.6, TOP), E, plain)
    tiled(m, W, STEP + .2, 6.4, (-16.7, 7.75), (-12.6, TOP), STEP, plain)
    chimney(m, plain)

    wall = Wall(m, (W, F), (E, F))
    # The shopfront: an opening between wooden posts, with a low white wall under the glass on the right.
    wall.flat(.7, 7.25, 0, 2.6, WOOD, 1)
    if plain:
        wall.flat(.9, 7.05, .1, 2.5, SHOP, 2)
    else:
        wall.flat(.9, 3.7, .05, 2.5, SHOP, 2)
        wall.flat(3.9, 7.05, 1.1, 2.5, SHOP, 2)
        wall.flat(3.9, 7.05, .15, 1, STRIPE, 2)
        for x in (1.75, 2.75):
            wall.flat(x, x + .12, .05, 2.5, WOOD, 3)
        for x in (4.9, 5.95):
            wall.flat(x, x + .12, 1.1, 2.5, WOOD, 3)
        for x in (.08, 7.46):  # the menu boards
            wall.flat(x, x + .5, 1.15, 2.2, WOOD, 1)
            wall.flat(x + .13, x + .37, 1.3, 2.05, PALE, 2)
    awning(m, wall, .68, 7.27, plain)

    # The tall window and its balcony.
    wall.flat(2.5, 3.75, 4.1, 6.15, WOOD, 1)
    wall.flat(2.64, 3.61, 4.15, 6.02, SHOP, 2)
    wall.block(2.38, 4.05, 3.98, 4.12, .55, IRON)
    # The wooden window box.
    wall.block(4.58, 7.23, 3.9, 5.7, .3, WOOD)
    for k in range(3):
        x = 4.82 + k * .76
        if not plain:
            wall.flat(x, x + .66, 4.2, 5.45, PALE, 3)
        wall.flat(x + .1, x + .56, 4.3, 5.35, SHOP, 4)
    oval(m, wall, 6.1, plain)
    if plain:
        wall.flat(.95, 1.5, 5.15, 6.25, SHOP, 1)
        wall.flat(.8, 4.5, 3.45, 3.65, RED, 1)
        return

    name(m, wall, .76, 3.33)
    for x in (4.9, 5.6, 6.3, 6.95):
        wall.block(x, x + .2, 3.72, 3.9, .3, WOOD)
    for z in (4.15, 4.95):  # the railing
        for a, b in (((2.43, 0), (2.43, .5)), ((2.43, .5), (4, .5)), ((4, .5), (4, 0))):
            m.rod(wall.at(a[0], z, a[1]), wall.at(b[0], z, b[1]), .05, IRON, 4)
    for k in range(7):
        x = 2.43 + 1.57 * k / 6
        m.rod(wall.at(x, 4.12, .5), wall.at(x, 4.95, .5), .04, IRON, 3)
    # The pierced opening with its white lattice.
    wall.flat(.93, 1.53, 5.13, 6.27, SHOP, 1)
    for k in range(2):
        z = 5.18 + k * .52
        bar(m, wall, (.98, z), (1.48, z + .52), .1, .3, WHITE)
        bar(m, wall, (1.48, z), (.98, z + .52), .1, .3, WHITE)
    for x, high in ((.45, 6.2), (7.68, 5.5)):  # lamps on brackets under the eaves
        m.rod(wall.at(x, high, .35), wall.at(x, high - .7, .35), .05, WOOD, 4)
        m.box(*wall.at(x, 0, .35)[:2], .28, .28, high - 1, high - .7, WOOD)
