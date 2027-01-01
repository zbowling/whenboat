"""Smog-check garage on Park Street: one low dark gray building with an orange stripe around it, two deep bays set back beside a block on the
corner, a glass office that stands forward with the SMOG DOG sign, and two more bays. The front is at -y, and the side street is at -x."""
import math
from landmarks.kit import Wall

PLACE = (-122.238704, 37.768709)
TURN = 236.2
SITE = [(-7.5, -6.2), (19.4, -6.2), (19.4, 6.2), (-7.5, 6.2)]

W, E = -6.35, 18.5  # the side walls
CORNER, SET_BACK, OFFICE, RIGHT = -4.1, -2.3, -4.7, -4.1  # the fronts from left to right
X1, X2, X3 = -2.5, 5.5, 9.8  # where one front ends and the next begins
STEP, MID, LOW, BACK = 6.3, 3.3, 4.6, 4.7  # the back is lower right of STEP, and ends where the neighbors begin
OUTLINE = [(W, CORNER), (X1, CORNER), (X1, SET_BACK), (X2, SET_BACK), (X2, OFFICE), (X3, OFFICE), (X3, RIGHT), (E, RIGHT), (E, LOW), (STEP, LOW), (STEP, BACK), (W, BACK)]

WALL, DOOR, ORANGE, ROOF = "4e545f", "3b4049", "e68c3c", "b5b5b5"
WHITE, SHOP, YELLOW, BLUE = "e9e7e0", "19394e", "dfb648", "9cc5d2"
FLAT = 4.55
BAYS = [(-2.15, 1, SET_BACK, 3.6), (1.5, 4.75, SET_BACK, 3.6), (10.5, 14, RIGHT, 3.35), (14.4, 17.75, RIGHT, 3.35)]
DEEP = .5  # how far the bay doors stand back, a guess


def stripe(m, path, low, high, out, color):
    """A band that stands out from the walls and turns their corners."""
    way = [((b[0] - a[0]) / (abs(b[0] - a[0]) + abs(b[1] - a[1])), (b[1] - a[1]) / (abs(b[0] - a[0]) + abs(b[1] - a[1]))) for a, b in zip(path, path[1:])]
    ring = []
    for k, (x, y) in enumerate(path):
        for dx, dy in {way[max(k - 1, 0)], way[min(k, len(way) - 1)]}:
            x, y = x + dy * out, y - dx * out
        ring.append((x, y))
    for a, b, c, d in zip(path, path[1:], ring, ring[1:]):
        m.face([(*c, low), (*d, low), (*d, high), (*c, high)], color)
        m.face([(*c, high), (*d, high), (*b, high), (*a, high)], color)
        m.face([(*a, low), (*b, low), (*d, low), (*c, low)], color)


# Each letter's bars, from 0 to 1 across and up. An M of upright bars, since slanted ones would fill it.
LETTERS = {"S": [(0, 1, 1, 1), (0, .5, 0, 1), (0, .5, 1, .5), (1, 0, 1, .5), (0, 0, 1, 0)], "M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (.5, .3, .5, 1)],
           "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)], "D": [(0, 0, 0, 1), (1, .25, 1, .75), (0, 1, .55, 1), (0, 0, .55, 0)],
           "G": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .52)]}


def letters(wall, text, x, low, high, color, thick=.15, gap=.12):
    """Block letters, `thick` the width of every stroke."""
    for c in text:
        if c == " ":
            x += .2
            continue
        wide = .73 if c == "M" else .42
        u, v = wide - thick, high - low - thick
        for a, b, d, e in LETTERS[c]:
            wall.flat(x + a * u, x + d * u + thick, low + b * v, low + e * v + thick, color)
        x += wide + gap


def draw(m, plain):
    # The right end and the back are in no photo, so they stay plain.
    # The body, with its bays cut in, and the lower strip along the back.
    front = [(W, CORNER), (X1, CORNER), (X1, SET_BACK)]
    for k, (a, b, y, top) in enumerate(BAYS):
        if k == 2:
            front += [(X2, SET_BACK), (X2, OFFICE), (X3, OFFICE), (X3, RIGHT)]
        if not plain:
            front += [(a, y), (a, y + DEEP), (b, y + DEEP), (b, y)]
            m.box((a + b) / 2, y + DEEP / 2, b - a, DEEP, top, FLAT, WALL, ROOF)
            m.face([(a, y, top), (a, y + DEEP, top), (b, y + DEEP, top), (b, y, top)], DOOR)
        m.panel((a, y + (0 if plain else DEEP)), (b, y + (0 if plain else DEEP)), 0, top, DOOR, .15)
    m.prism(front + [(E, RIGHT), (E, MID), (STEP, MID), (STEP, BACK), (W, BACK)], -1, FLAT, WALL, ROOF)
    m.box((STEP + E) / 2, (MID + LOW) / 2, E - STEP, LOW - MID, -1, 3.6, WALL, ROOF)

    walls = [(W, BACK), (W, CORNER), (X1, CORNER), (X1, SET_BACK), (X2, SET_BACK), (X2, OFFICE), (X3, OFFICE), (X3, RIGHT), (E, RIGHT)]
    stripe(m, walls, 3.75, 4.15, .16, ORANGE)
    # The parapet, a little higher on the two parts that stand forward.
    for x0, x1, y0, y1, top in ((W, W + .3, CORNER, BACK, 5), (W, X1, CORNER, CORNER + .3, 5), (X1 - .3, X1, CORNER, SET_BACK + .3, 5),
                                (X1, X2, SET_BACK, SET_BACK + .3, 4.85), (X2, X2 + .3, OFFICE, SET_BACK + .3, 5.15), (X2, X3, OFFICE, OFFICE + .3, 5.15),
                                (X3 - .3, X3, OFFICE, RIGHT + .3, 5.15), (X3, E, RIGHT, RIGHT + .3, 4.95), (E - .3, E, RIGHT, MID, 4.95),
                                (STEP, E, MID - .3, MID, 4.95), (W, STEP, BACK - .3, BACK, 5)):
        m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, FLAT, top, WALL)

    # The office: glass around its left corner, and a white door.
    office, side = Wall(m, (X2, OFFICE), (X3, OFFICE)), Wall(m, (X2, SET_BACK), (X2, OFFICE))
    side.flat(.4, 2.25, 1.15, 3.35, SHOP)
    office.flat(.15, 1.5, 1.15, 3.35, SHOP)
    office.flat(2.8, 4.15, 1.15, 3.35, SHOP)
    office.flat(1.6, 2.7, .4, 2.75, WHITE)
    office.flat(1.77, 2.53, .6, 2.58, SHOP, 2)
    if plain:
        office.flat(.2, 4.1, 4.35, 4.95, "a5a8ab")
        return
    office.flat(1.6, 2.7, 2.9, 3.35, SHOP)
    letters(office, "SMOG DOG", .07, 4.28, 5, WHITE)
    # The corner block's own door faces the bays.
    door = Wall(m, (X1, CORNER), (X1, SET_BACK))
    door.flat(.4, 1.5, .2, 2.6, "8d9299")
    door.flat(.56, 1.34, .4, 2.44, SHOP, 2)

    # The glass shop's oval sign. Its name is too small to draw, so a bar stands for it.
    bays = Wall(m, (X1, SET_BACK), (X2, SET_BACK))

    oval = lambda k, r, t: bays.at(4 + r * math.cos(math.pi * k / 12), 4.53 + t * math.sin(math.pi * k / 12), .2)
    for k in range(24):
        m.face([oval(k, 1.2, .36), oval(k + 1, 1.2, .36), oval(k + 1, .95, .2), oval(k, .95, .2)], WHITE)
    bays.flat(3.35, 4.65, 4.45, 4.61, WHITE, out=.2)
    bays.flat(3.52, 3.98, 2.15, 3.05, YELLOW)
    # The banner over the right bays, without its small words.
    right = Wall(m, (X3, RIGHT), (E, RIGHT))
    right.flat(3.1, 5.6, 4.25, 4.9, BLUE)
    right.flat(3.65, 5.05, 4.25, 4.9, WHITE, 2)
    for x, y in ((-2.3, SET_BACK - 1.4), (1.25, SET_BACK - .5), (5.1, OFFICE - .3), (14.2, RIGHT - .5)):
        m.box(x, y, .22, .22, -.5, 1.65, ORANGE)
