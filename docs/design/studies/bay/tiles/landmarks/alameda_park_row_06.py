"""The Park Street Tavern: a corner tavern in taupe stucco over a black base, with a shingled slope around the roof. The long side on the
cross street is at -y, and Park Street is at +x.

What people know it by: the two-storey corner block with its shingled top; the black base and dark glass that wrap the corner under a ledge;
the Tavern blade sign at the corner; the two red-lettered boards; the tall square flue on the long side; the row of black awnings on the low wing."""
from landmarks.kit import Wall

PLACE = (-122.238307, 37.770028)
TURN = 331.7
SITE = [(16, 8.5), (16, -8.5), (-15.2, -8.5), (-15.2, 8.5)]
MACHINES = [(6.4, -4.4, 1.1, 0.9, 7.7, 9.4), (11.8, -1.0, 0.9, 1.1, 7.7, 8.4), (-1.3, -2.4, 1.8, 1.4, 4.1, 5.0), (-1.7, 0.4, 1.6, 2.9, 4.1, 5.2), (2.2, 3.4, 0.7, 3.4, 6.5, 8.5), (-3.9, 4.7, 1.6, 1.4, 4.1, 5.1), (-7.3, 4.3, 1.6, 2.0, 4.1, 4.8)]
# Without the two highest: the photos show nothing that tall there.
MACHINES: list = [(11.8, -1.0, 0.9, 1.1, 7.7, 8.4), (-1.3, -2.4, 1.8, 1.4, 4.1, 5.0), (-1.7, 0.4, 1.6, 2.9, 4.1, 5.2), (-3.9, 4.7, 1.6, 1.4, 4.1, 5.1), (-7.3, 4.3, 1.6, 2.0, 4.1, 4.8)]
# The plan is the laser scan's. The back follows the neighbor's wall on the map, and the annex's front stands before that neighbor.
OUTLINE = [(-12.7, -6.6), (-9.4, -6.7), (13.85, -6.7), (14.45, 2.45), (14.8, 7.2), (14, 7.2), (13.8, 5.55), (-.8, 7.05), (-12.7, 7.05)]

WALL, SIDING, GROOVE, BLACK = "aea898", "a59e90", "857f73", "414246"
TRIM, SHINGLE, AWNING, ROOF = "5d5655", "857f77", "57595e", "b5b5b5"
GLASS = "19394e"
BOARD, NEON, SLATE, PALE, GOLD = "3d3436", "e0a09a", "59636c", "aeb8bd", "d6c26a"

LETTERS = {  # strokes between two corners, x and height from 0 to 1
    "E": ((0, 0, 0, 1), (0, 1, 1, 1), (0, .5, 1, .5), (0, 0, 1, 0)), "G": ((0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .5)),
    "L": ((0, 0, 0, 1), (0, 0, 1, 0)), "N": ((0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)), "O": ((0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)),
    "P": ((0, 0, 0, 1), (0, 1, 1, 1), (1, .5, 1, 1), (0, .5, 1, .5)), "U": ((0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0))}

W, E0, E1, S, N = 3.9, 13.85, 14.45, -6.7, 2.45  # the corner block; its front on Park Street runs from E0 to E1
LOW_W = -9.4


def back(x):
    """Where the neighbor's wall is."""
    return 7.05 - max(0, x + .8) * .1027


def letters(m, wall, text, x0, x1, z0, high, out, color):
    """Block letters with strokes 15 cm wide."""
    step = (x1 - x0) / len(text)
    wide = step - .3
    for k, c in enumerate(text):
        for a, b, d, e in LETTERS[c] if c in LETTERS else ():
            a, d = (x0 + k * step + .15 + v * wide for v in (a, d))
            b, e = (z0 + .075 + v * (high - .15) for v in (b, e))
            n = ((d - a) ** 2 + (e - b) ** 2) ** .5
            u, v = (d - a) / n * .075, (e - b) / n * .075
            m.face([wall.at(*q, out) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)


def window(wall, x0, x1, z0, z1, plain):
    """Dark glass in a broad dark frame."""
    if plain:
        return wall.flat(x0, x1, z0, z1, TRIM)
    wall.flat(x0, x1, z0, z1, TRIM)
    wall.flat(x0 + .28, x1 - .28, z0 + .28, z1 - .28, "19455e", 2)
    if x1 - x0 > 1.4:
        mid = (x0 + x1) / 2
        wall.flat(mid - .08, mid + .08, z0 + .28, z1 - .28, TRIM, 3)


def corner(m, plain):
    """The two-storey block."""
    m.prism([(W, S), (E0, S), (E1, N), (W, N)], -1, 6.5, WALL)
    low = [(W - .2, S - .2), (E0 + .2, S - .2), (E1 + .2, N + .15), (W - .2, N + .15)]
    top = [(W + .4, S + .5), (E0 - .4, S + .5), (E1 - .4, N), (W + .4, N)]
    m.prism(low, 6.4, 6.9, TRIM)
    for k in range(4):
        j = (k + 1) % 4
        m.face([(*low[k], 6.9), (*low[j], 6.9), (*top[j], 7.7), (*top[k], 7.7)], WALL if k == 2 else SHINGLE)
    m.face([(*p, 7.7) for p in top], ROOF)

    south, park, north = Wall(m, (W, S), (E0, S)), Wall(m, (E0, S), (E1, N)), Wall(m, (E1, N), (W, N))
    for a, b in ((.6, 2.4), (3.7, 5.1), (7.55, 9.2)):
        window(south, a, b, 4.1, 6.2, plain)
    for a, b, z in ((1, 3, 4), (3.9, 5, 4.6), (6.1, 8.4, 4)):
        window(park, a, b, z, 6.2, plain)
    for a, b in ((2.2, 3.3), (6.4, 7.3), (8.1, 9)):  # over the annex; the first is half behind a tree
        window(north, a, b, 4.5, 6, plain)

    # The black base and the glass around the corner, under a ledge.
    south.flat(1.7, 6.8, -1, 1.3, BLACK)
    south.flat(6.8, 9.35, -1, 2.75, BLACK)
    park.flat(.65, 7.6, -1, 2.75, BLACK)
    m.box(13.6, S + .22, .84, .84, -1, 2.8, BLACK)
    south.flat(6.95, 9.2, 1.4, 2.65, GLASS, 2)
    park.flat(.8, 7.4, 1.4, 2.65, GLASS, 2)
    ledge = [(W + 6.5, S - .5), (E0 + .5, S - .5), (E0 + 1.05, N - .5), (E1 - .1, N - .5), (E0 - .1, S + .1), (W + 6.5, S + .1)]
    m.prism(ledge, 2.75, 3, TRIM)

    # The boards, and the blade at the corner.
    south.block(6.75, 9.6, 3.1, 4, .3, BOARD)
    park.block(.9, 7, 3.1, 3.85, .3, BOARD)
    m.box(E0 + .7, S + .35, .95, .3, 3.9, 6.25, SLATE)
    # The flue.
    m.box(9.65, S - .32, .7, .75, 2.5, 8.8, WALL)
    m.taper(9.65, S - .32, .36, .36, 8.8, 9.3, TRIM, 6 if plain else 10)
    if plain:
        return
    for x in (2.3, 4, 5.7):
        park.flat(x - .08, x + .08, 1.4, 2.65, BLACK, 3)
    south.flat(8, 8.16, 1.4, 2.65, BLACK, 3)
    park.flat(7.9, 8.9, -1, 2.75, "37383c")  # the recessed door beside the glass
    # Both boards read Restaurant & Lounge Open, in letters too small to draw.
    letters(m, south, "OPEN", 6.9, 9.45, 3.2, .7, .45, NEON)
    letters(m, park, "LOUNGE", 1.5, 6.4, 3.16, .63, .45, NEON)
    # Tavern runs down the blade in letters of 25 cm: a mark for each, in a pale border.
    x, y = E0 + .7, S + .2
    for side in (Wall(m, (x - .475, y), (x + .475, y)), Wall(m, (x + .475, y + .3), (x - .475, y + .3))):
        side.flat(0, .95, 3.9, 6.25, PALE)
        side.flat(.1, .85, 4, 6.15, SLATE, 2)
        for k in range(6):
            side.flat(.3, .65, 4.1 + k * .35, 4.3 + k * .35, GOLD, 3)


def wing(m, plain):
    """The low wing on the cross street, the roofs behind it, and the store at its far end."""
    m.prism([(-12.7, -6.6), (LOW_W, -6.6), (LOW_W, 7.05), (-12.7, 7.05)], -1, 3.2, WALL, ROOF)
    m.prism([(LOW_W, S), (W, S), (W, -4.5), (LOW_W, -4.5)], -1, 5.2, WALL, ROOF)
    m.prism([(LOW_W, -4.5), (W, -4.5), (W, back(W)), (-.8, 7.05), (LOW_W, 7.05)], -1, 4.1, WALL, ROOF)
    m.prism([(.5, -1.3), (W, -1.3), (W, back(W)), (.5, back(.5))], 3.9, 6.5, WALL, ROOF)
    a, b, y0, y1, y2 = LOW_W - .1, W, S - .15, S + .7, S + 1.5
    m.face([(a, y0, 5.15), (b, y0, 5.15), (b, y1, 5.95), (a + .5, y1, 5.95)], SHINGLE)
    m.face([(a + .5, y1, 5.95), (b, y1, 5.95), (b, y2, 5.15), (a, y2, 5.15)], ROOF)
    m.face([(a, y2, 5.15), (a, y0, 5.15), (a + .5, y1, 5.95)], SHINGLE)
    m.face([(a, y0, 5.15), (a, S + .05, 5.15), (b, S + .05, 5.15), (b, y0, 5.15)], TRIM)

    # One wall for the base and the awnings, which run on over the door in the corner block.
    wall = Wall(m, (LOW_W, S), (E0, S))
    at = lambda x: x - LOW_W
    wall.flat(0, at(-4.5), -1, 1.3, BLACK)
    wall.flat(at(-4.5), at(5.6), -1, 3, BLACK)
    for x in (-5.2, -2.5, .2, 2.9):
        wall.awning(dict(color=AWNING, out=.95), at(x), at(x + 2.6), 2.7, 3.55, plain)
    for x0, x1 in ((-4.2, -1.3), (-.7, 3.2)):
        wall.flat(at(x0), at(x1), 1.35, 2.65, GLASS, 2)
    wall.flat(at(4.1), at(5.3), .1, 2.5, "6e5140", 2)  # the lit doorway
    if plain:
        return
    wall.flat(at(1.2), at(1.36), 1.35, 2.65, BLACK, 3)
    wall.flat(at(.7), at(2.4), 2.72, 2.92, "d9d9d4", out=.97)  # the name on the awning's edge, too small to draw
    wall.flat(at(5.8), at(6.9), 1.45, 2.15, TRIM)  # an opening behind bars
    for x in (-6.9, -3.6, .1):  # lamps
        wall.block(at(x), at(x + .25), 3.95, 4.15, .5, TRIM)
    Wall(m, (-12.7, -6.6), (LOW_W, -6.6)).flat(1.6, 2.9, 0, 2.3, TRIM)


def annex(m, plain):
    """The low part on Park Street with a shingled slope, a door and painted boards."""
    a, b = (E1, N), (14.8, 7.2)
    m.prism([(W, N - .1), a, b, (14, 7.2), (13.8, 5.55), (W, back(W))], -1, 2.8, WALL, ROOF)
    m.prism([(W, N - .3), (E1 - .4, N - .3), (14.35, 7), (13.95, 7), (13.8, 5.55), (W, back(W))], 2.7, 3.45, WALL, ROOF)
    low, high = ((E1 + .2, N), (15, 7.2)), ((E1 - .35, N), (14.45, 7.2))
    m.face([(*low[0], 2.75), (*low[1], 2.75), (*high[1], 3.6), (*high[0], 3.6)], SHINGLE)
    m.face([(*high[0], 3.6), (*high[1], 3.6), (14.1, 7.2, 3.4), (E1 - .75, N, 3.4)], ROOF)
    m.face([(*low[1], 2.75), (14.1, 7.2, 2.75), (14.1, 7.2, 3.4), (*high[1], 3.6)], WALL)
    m.face([(*low[0], 2.75), (*high[0], 3.6), (E1 - .75, N, 3.4), (E1 - .75, N, 2.75)], WALL)
    m.face([(*low[0], 2.75), (E1 - .1, N, 2.75), (14.7, 7.2, 2.75), (*low[1], 2.75)], TRIM)
    wall = Wall(m, a, b)
    wall.flat(.2, 1.3, 0, 2.3, BLACK, out=.2)
    wall.flat(1.45, 4.5, 0, 2.55, SIDING, out=.2)
    if plain:
        return
    wall.flat(.5, 1, 1.3, 2, PALE, out=.4)
    for k in range(5):
        wall.flat(1.5, 4.45, .35 + k * .42, .45 + k * .42, GROOVE, out=.4)


def draw(m, plain):
    corner(m, plain)
    wing(m, plain)
    annex(m, plain)
