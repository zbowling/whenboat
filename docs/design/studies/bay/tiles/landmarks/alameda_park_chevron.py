"""Chevron station on Park Street: a low shop of white siding over a gray foot, with a pale band under a dark hipped roof, windows round
the street corner, a black doorway with the Extra Mile sign, and beside it a wide flat canopy with a blue edge over two rows of pumps.
The street is at -y. The shop's door and the canopy are at +x. No photo shows the shop's back or its left side, so they are plain."""
import math
from landmarks.kit import GLASS, Wall

PLACE = (-122.239966, 37.768566)
TURN = 330.9
SITE = [(-5.9, -7.7), (37.3, -7.7), (37.3, 13.3), (15.7, 13.3), (15.7, 8.3), (-5.9, 8.3)]
OUTLINE = [(-4.7, -6.5), (5.3, -6.5), (5.3, 7.1), (-4.7, 7.1)]

SIDING, FOOT, EDGE, TRIM = "e6e7e6", "a9acae", "d5d8db", "f6f5f0"
SHINGLE, WELL, BLACK = "686b70", "b5b5b5", "43464b"
BLUE, CANOPY, UNDER, DECK, POST = "2f62bd", "d3d6da", "d9d5c6", "c3c3c0", "c2bfb2"
WHITE, LIT, YELLOW, CREAM = "f4f4f1", "fffcf0", "f2b53a", "f1e7b4"

W, S, E, N = -4.7, -6.5, 5.3, 7.1  # the shop's walls
G = .45  # the ground at the shop
CW, CS, CE, CN = 16.7, -6.3, 36.3, 12.3  # the canopy
SOFFIT, RIM, CREST = 4.4, 5.5, 5.9


def rect(inset, z, x0=W, y0=S, x1=E, y1=N):
    return [(x0 + inset, y0 + inset, z), (x1 - inset, y0 + inset, z), (x1 - inset, y1 - inset, z), (x0 + inset, y1 - inset, z)]


def rounded(inset, z, plain, r=1.1):
    """The canopy's outline, with round corners."""
    n = 1 if plain else 4
    r = max(.3, r - inset * .4)
    out = []
    for k, (x, y) in enumerate(((CW + inset + r, CS + inset + r), (CE - inset - r, CS + inset + r), (CE - inset - r, CN - inset - r), (CW + inset + r, CN - inset - r))):
        for i in range(n + 1):
            a = math.radians(180 + 90 * k + 90 * i / n)
            out.append((x + r * math.cos(a), y + r * math.sin(a), z))
    return out


def window(w, a, b, plain):
    """A pane in a white frame, with a bar across."""
    low, high = G + 1.05, G + 2.52
    if plain:
        return w.flat(a, b, low, high, GLASS, 1)
    w.flat(a, b, low, high, TRIM, 1)
    w.flat(a + .14, b - .14, low + .14, high - .14, GLASS, 2)
    w.flat(a + .14, b - .14, low + .7, low + .84, TRIM, 3)


def spread(w, text, x, step, low, tall, out):
    """Letters set apart, so that their wide strokes don't touch."""
    wide = (step - .31) / .72 / .92
    for k, c in enumerate(text):
        w.words(c, lambda u, v: w.at(x + (k + .5) * step - wide / 2 + u, low + v, out), wide, tall, WHITE)


def shop(m, plain):
    m.prism([p[:2] for p in rect(0, 0)], -1, 3.3, SIDING)
    m.prism([p[:2] for p in rect(-.15, 0)], -1, G + 1, FOOT)
    street, door = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N))
    # Windows round the street corner, and two past the door.
    for a, b in ((5.8, 7.65), (7.95, 9.75)):
        window(street, a, b, plain)
    for a, b in ((.4, 2.9), (3.35, 5.85), (9.85, 11.25), (11.55, 13.05)):
        window(door, a, b, plain)
    # The doorway.
    door.flat(6.3, 9.5, -.3, 3.05, BLACK, 2)
    door.flat(6.95, 8.85, -.3, G + 2.25, GLASS, 3)
    if not plain:
        for a, b, c, d in ((7.82, 7.98, -.3, G + 2.25), (6.95, 7.1, -.3, G + 2.25), (8.7, 8.85, -.3, G + 2.25)):
            door.flat(a, b, c, d, EDGE, 4)
        # The light strip under the roof's edge.
        street.flat(5.5, 10, 3.02, 3.19, LIT, 1)
        door.flat(.2, 6.2, 3.02, 3.19, LIT, 1)
        door.flat(9.6, 13.4, 3.02, 3.19, LIT, 1)
    # The pale band, leaning out a little, and the hipped roof with a sunken middle.
    low, high = rect(-.25, 3.2), rect(-.35, 4)
    m.face(low[::-1], EDGE)
    m.loft(low, high, EDGE)
    m.loft(high, rect(-.05, 4), EDGE)
    m.loft(rect(-.05, 4), rect(2.9, 5.1), SHINGLE)
    m.loft(rect(2.9, 5.1), rect(3.3, 5.1), SHINGLE)
    m.loft(rect(3.3, 5.1), rect(3.3, 4.1), SHINGLE)
    m.face(rect(3.3, 4.1), WELL)
    # The sign over the door.
    door.block(6.15, 9.65, 3.05, 4.25, .7, BLACK)
    board = Wall(m, (E + .7, S + 6.15), (E + .7, S + 9.65))
    if plain:
        return board.flat(.3, 2.9, 3.35, 3.9, YELLOW, 1)
    spread(board, "EXTRA", .1, .66, 3.06, .89, .15)
    board.flat(.9, 3.2, 3.98, 4.15, YELLOW, 1)


def pump(m, x, y):
    m.box(x, y, 1, .65, .3, 1.75, WHITE)
    m.box(x, y, .8, .45, 1.75, 2.7, POST)
    m.panel((x - .32, y - .325), (x + .32, y - .325), .95, 1.6, BLACK, .15)
    m.panel((x + .32, y + .325), (x - .32, y + .325), .95, 1.6, BLACK, .15)
    m.box(x, y, 1.3, .7, 2.7, 2.9, BLUE)
    m.box(x, y, 1.3, .7, 2.9, 3.45, CREAM)


def canopy(m, plain):
    low, mid, rim = rounded(.1, SOFFIT, plain), rounded(0, SOFFIT + .38, plain), rounded(0, RIM, plain)
    m.face(low[::-1], UNDER)
    m.loft(low, mid, BLUE)
    m.loft(mid, rim, CANOPY)
    m.loft(rim, rounded(1.1, CREST, plain), CANOPY)
    m.loft(rounded(1.1, CREST, plain), rounded(2.2, CREST, plain), DECK)
    m.loft(rounded(2.2, CREST, plain), rounded(2.2, 4.8, plain), DECK)
    m.face(rounded(2.2, 4.8, plain), DECK)
    # The end toward the shop is blue, with the name near the street.
    end = Wall(m, (CW, CN), (CW, CS))
    end.flat(1.1, end.long - 1.1, SOFFIT + .02, 5.38, BLUE, 1)
    if not plain:
        spread(end, "CHEVRON", 12.6, .66, SOFFIT + .03, .93, .3)
    # Two islands along the street. The photos show their ends toward the shop; the far ends are drawn the same, which is a guess.
    for y in (-1.8, 7.8):
        for x in (20.2, 32.8):
            m.box(x, y, 1.1, .6, -1, SOFFIT, POST)
            if not plain:
                m.box(x, y, 6.2, 1.2, -1, .45, DECK)
                pump(m, x - 1.9, y)
                pump(m, x + 1.9, y)
    if not plain:
        for x in (18.6, 23.6, 29.4, 34.4):
            for y in (-4.3, .8, 5.2, 10.3):
                m.box(x, y, .6, .6, SOFFIT - .2, SOFFIT + .1, LIT)
                m.face([(x + a, y + b, SOFFIT - .2) for a, b in ((-.3, -.3), (-.3, .3), (.3, .3), (.3, -.3))], LIT)


def draw(m, plain):
    shop(m, plain)
    canopy(m, plain)
