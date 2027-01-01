"""Ones Cafe & Bakery: a dark brown box over a ground floor of glass, with an open slatted railing around the roof, brown slats over
the glass, a wide window beside a small one, the name in white, a blue canopy at the recessed door, and a tall off-white block
behind. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.237359, 37.770360)
TURN = 235.9
SITE = [(-9.9, -12.5), (9.4, -12.5), (9.4, -2.9), (0.3, -2.9), (0.3, 13.4), (-8.4, 13.4), (-8.4, -1.7), (-9.9, -1.7)]
MACHINES = [(-4.5, 10.0, 2.4, 1.7, 7.1, 9.1), (5.8, -6.9, 1.0, 2.5, 8.2, 10.0)]
MACHINES: list = []  # the photos and the scan show the railing there, and nothing that stands over it
OUTLINE = [(-8, -10.2), (7.85, -10.2), (7.85, -3.9), (-0.6, -3.9), (-0.6, -2.6), (-1.7, -2.6), (-1.7, 12.4), (-7.4, 12.4), (-7.4, -2.6), (-8.9, -2.6), (-8.9, -5.6), (-8, -5.6)]
SLANT = (.05, -10.2, -5.6)

BROWN, SLAT, COPING, WHITE, INK = "614f46", "4f3f38", "a99d8e", "d9d4ca", "ece8e0"
WOOD, DARK, BLUE, ROOF = "80553e", "433a36", "4f7aa8", "b5b5b5"
SHOP, GLASS = "19394e", "19455e"

W, E, S, N = -8, 7.85, -10.2, -3.9  # the front block's walls
TOWER = -5.6
FLOOR, EAVES, RAIL = 4.2, 8.2, 9.4
DOOR0, DOOR1 = W + 12.5, E - .45  # the recessed entrance
LINTEL = 3.4

LETTERS = {  # strokes, x and height from 0 to 1
    "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)], "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)],
    "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, 1, .5), (0, 0, 1, 0)], "S": [(1, 1, 0, 1), (0, 1, 0, .5), (0, .5, 1, .5), (1, .5, 1, 0), (1, 0, 0, 0)],
    "C": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0)], "A": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, .5, 1, .5)], "F": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, 1, .5)]}


def write(m, wall, text, x, z, color, high=.5, wide=.45, step=.75, thick=.15):
    """A word in block letters around x, with the middle of its lowest strokes at z."""
    x -= (step * (len(text) - 1) + wide) / 2
    for c in text:
        for a, b, d, e in LETTERS[c]:
            a, b, d, e = x + a * wide, z + b * high, x + d * wide, z + e * high
            n = ((d - a) ** 2 + (e - b) ** 2) ** .5
            u, v = (d - a) / n * thick / 2, (e - b) / n * thick / 2
            m.face([wall.at(p, q, .15) for p, q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        x += step


def railing(m, a, b, inside):
    """Three level boards with posts behind them, along x or y. `inside` is the way to the roof."""
    (x0, y0), (x1, y1) = a, b
    level = y0 == y1
    long = abs(x1 - x0) + abs(y1 - y0)
    x, y = (x0 + x1) / 2, (y0 + y1) / 2
    for low in (8.5, 8.85, 9.2):
        m.box(x, y, long if level else .15, .15 if level else long, low, low + .2, SLAT)
    n = max(1, round(long / 1.3))
    for k in range(n + 1):
        t = (.1 + (long - .2) * k / n) / long
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        m.box(x + (0 if level else inside * .175), y + (inside * .175 if level else 0), .2, .2, EAVES, RAIL - .1, SLAT)


def glazing(wall, x0, x1, bays, plain):
    wall.flat(x0, x1, .2, FLOOR, SHOP)
    if plain:
        return
    for k in range(bays + 1):
        x = x0 + .06 + (x1 - x0 - .12) * k / bays
        wall.flat(x - .06, x + .06, .2, FLOOR, DARK, 2)
    wall.flat(x0, x1, 2.55, 2.67, DARK, 2)


def window(wall, x0, x1, z0, z1, splits, plain):
    if plain:
        return wall.flat(x0, x1, z0, z1, GLASS)
    wall.flat(x0 - .1, x1 + .1, z0 - .1, z1 + .1, DARK)
    wall.flat(x0, x1, z0, z1, GLASS, 2)
    for x in splits:
        wall.flat(x - .06, x + .06, z0, z1, DARK, 3)


def draw(m, plain):
    # The front block, its entrance cut into the ground floor.
    if plain:
        m.prism([(W, S), (E, S), (E, N), (W, N)], -1, EAVES, BROWN, ROOF)
    else:
        deep = S + 1.5
        m.prism([(W, S), (DOOR0, S), (DOOR0, deep), (DOOR1, deep), (DOOR1, S), (E, S), (E, N), (W, N)], -1, LINTEL, BROWN)
        m.prism([(W, S), (E, S), (E, N), (W, N)], LINTEL, EAVES, BROWN, ROOF)
        m.face([(DOOR0, deep, LINTEL), (DOOR1, deep, LINTEL), (DOOR1, S, LINTEL), (DOOR0, S, LINTEL)], DARK)
        back = Wall(m, (DOOR0, deep), (DOOR1, deep))
        back.flat(0, 1.2, .1, 3.1, SHOP, out=.25)
        back.flat(1.4, 2.8, .1, 3.1, WOOD, out=.25)

    # The tall block behind, which stands out over the side street. Its foot is a guess from one photo, and no photo shows its back.
    m.prism([(-8.2, TOWER), (-.8, TOWER), (-.8, -2.8), (-8.2, -2.8)], -1, 2.6, WOOD)
    m.prism([(-8.9, TOWER), (-.6, TOWER), (-.6, -2.6), (-8.9, -2.6)], 2.6, 11.1, WHITE, ROOF)
    m.face([(-8.9, -2.6, 2.6), (-8.2, -2.6, 2.6), (-8.2, TOWER, 2.6), (-8.9, TOWER, 2.6)], WHITE)
    # The wing in the yard is from the scan alone, so it stays plain.
    m.prism([(-7.4, -3), (-1.7, -3), (-1.7, 12.4), (-7.4, 12.4)], -1, 7.1, WHITE, ROOF)

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (W, TOWER), (W, S))
    glazing(front, .1, 12.4, 8, plain)
    glazing(side, 1.2, 4.5, 2, plain)
    window(front, 1, 6.1, 5.4, 7.2, (1.95, 3.6, 5.15), plain)
    window(front, 9.35, 10.8, 5.75, 7.15, (10.07,), plain)
    if plain:
        front.flat(6.5, 8.9, 4.5, 5.8, "b3aaa2")
        m.panel((W, S), (E, S), 8.8, 9.3, SLAT, 0)
        m.panel((E, S), (W, S), 8.8, 9.3, SLAT, 0)
        front.flat(12.5, 15.4, .1, 3.2, DARK)
        front.flat(12.4, 15.85, 3.2, 3.4, BLUE, 3)
        return
    for z in (3.45, 3.72, 3.99):
        front.flat(0, front.long, z, z + .15, SLAT, 3)
        side.flat(0, side.long, z, z + .15, SLAT, 3)
    for wall in (front, side, Wall(m, (E, S), (E, N))):
        wall.flat(0, wall.long, EAVES - .15, EAVES + .05, COPING)
    front.block(12.4, front.long, 3.2, 3.4, 1.1, BLUE)
    write(m, front, "ONES", 7.7, 5.3, INK)
    write(m, front, "CAFE", 7.7, 4.5, INK)
    write(m, side, "ONES", 1.9, 5.3, INK)
    write(m, side, "CAFE", 1.9, 4.5, INK)
    railing(m, (W, S + .1), (E, S + .1), 1)
    railing(m, (W + .1, S + .2), (W + .1, TOWER - .02), 1)
    railing(m, (E - .1, S + .2), (E - .1, N - .2), -1)
    railing(m, (-.58, N - .1), (E, N - .1), -1)
