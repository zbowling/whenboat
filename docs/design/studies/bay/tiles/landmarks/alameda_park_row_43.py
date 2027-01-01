"""Taqueria on Park Street: a yellow one-storey shop beside an alley.

What people know it by:
- the ribbed yellow sign wall, edged in dark red, with TAQUERIA in red over a pale green plaque
- the dark red awning along the whole front
- wide shop windows between yellow piers, with a set-back door left of the middle
- the plain yellow side wall on the alley, which steps down twice toward the back
The back and the right side, against the corner building, are in no photo and stay plain.
"""
from landmarks.kit import GLASS, Wall

PLACE = (-122.243060, 37.764478)
TURN = 331.1
SITE = [(0.5, 2.7), (7.7, 2.7), (8.3, -8.5), (-8.2, -8.4), (-8.2, 8.4), (0.8, 8.5)]
MACHINES = [(1.3, -1.8, 6.5, 1.3, 4.4, 5.1), (-4.5, -1.8, 1.7, 6.5, 4.4, 5.8), (-4.7, 4.8, 1.4, 1.1, 3.8, 5.5)]
MACHINES: list = []  # the scan's are its sloping roof; no photo shows them

W, E, S = -7.1, 6.35, -7.0  # the side walls and the front
MID, N = 2.8, 7.0  # where the main part ends on the alley, and the low back part
OUTLINE = [(W, S), (E, S), (E, 1.1), (-2.35, 1.1), (-2.35, N), (W, N)]

YELLOW, RIB, PALE = "dcae4c", "cc9d40", "e4bd66"
MAROON, AWNING, SHADE = "7d3d40", "97343f", "6d2a33"
RED, MINT, WOOD, DOOR, ROOF = "c5303a", "cfe3d6", "a5744a", "ded9cc", "d4d4d4"

HEAD, TOP, SIDE, DECK, LOW = 3.3, 5, 4.75, 4.4, 3.8  # awning's top, sign wall, side wall, roof, back part
RECESS = [(-2.35, S), (-1.9, S + .9), (-.35, S + .9), (.62, S)]


STROKES = {  # from one middle of a stroke to the other: left, low, right, high, from 0 to 1
    "T": [(0, 1, 1, 1), (.5, 0, .5, 1)], "A": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, .42, 1, .42)], "I": [(0, 0, 0, 1)],
    "Q": [(0, 0, 0, 1), (1, -.25, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)], "U": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0)],
    "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, 1, .5), (0, 0, 1, 0)],
    "R": [(0, 0, 0, 1), (0, 1, .75, 1), (.75, .45, .75, 1), (0, .45, 1, .45), (1, 0, 1, .45)]}


def letters(wall, text, x, z, wide, tall, thick, gap, out):
    """Block letters of upright and level strokes, from x on."""
    for c in text:
        w = thick if c == "I" else wide + .12 if c == "R" else wide
        for a, b, d, e in STROKES[c]:
            wall.flat(x + a * (w - thick), x + d * (w - thick) + thick, z + b * (tall - thick), z + e * (tall - thick) + thick, RED, out=out)
        x += w + gap


def awning(m):
    """A long slope with an upright edge, closed below."""
    a, b, y = W, E, S - 1.1
    low, edge = 2.3, 2.55
    m.face([(a, y, edge), (b, y, edge), (b, S, HEAD), (a, S, HEAD)], AWNING)
    m.face([(a, y, low), (b, y, low), (b, y, edge), (a, y, edge)], SHADE)
    m.face([(a, S, low), (b, S, low), (b, y, low), (a, y, low)], SHADE)
    m.face([(a, S, low), (a, y, low), (a, y, edge), (a, S, HEAD)], AWNING)
    m.face([(b, y, low), (b, S, low), (b, S, HEAD), (b, y, edge)], AWNING)


def window(wall, x0, x1, low, bars=()):
    """Glass from `low` up to the awning, over a yellow sill."""
    wall.flat(x0, x1, low - .2, 2.3, PALE)
    wall.flat(x0 + .1, x1 - .1, low, 2.3, GLASS, 2)
    for x in bars:
        wall.flat(x - .06, x + .06, low, 2.3, PALE, 3)


def draw(m, plain):
    # The main part, its door set back under the awning, and the low part behind it.
    main = [(W, S), (E, S), (E, 1.1), (-2.35, 1.1), (-2.35, MID), (W, MID)]
    if plain:
        m.prism(main, -1, DECK, YELLOW, ROOF)
    else:
        m.prism([(W, S), *RECESS, *main[1:]], -1, 2.3, YELLOW)
        m.prism(main, 2.3, DECK, YELLOW, ROOF)
    m.prism([(W, MID), (-2.35, MID), (-2.35, N), (W, N)], -1, LOW, YELLOW, ROOF)

    # The sign wall and the side walls stand above the roof.
    m.box((W + E) / 2, S + .2, E - W, .4, DECK - .1, TOP - .28, YELLOW)
    m.box(W + .15, (S + MID) / 2 + .2, .3, MID - S - .4, DECK - .1, SIDE, YELLOW, MAROON)
    m.box(E - .15, (S + 1.1) / 2 + .2, .3, 1.1 - S - .4, DECK - .1, SIDE, YELLOW, MAROON)
    front, alley = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    long, back = front.long, N - MID
    m.box((W - .2 + E) / 2, S + .05, E - W + .2, .6, TOP - .28, TOP, MAROON)
    alley.block(back, alley.long - 1.3, SIDE - .28, SIDE, .2, MAROON)
    alley.block(alley.long - 1.3, alley.long - .1, SIDE - .28, TOP, .2, MAROON)
    m.box(5.3, -5, 1.1, .9, DECK, 5.8, "8f9290")  # a cooling unit behind the sign wall, in three photos
    awning(m)
    if plain:
        front.flat(.4, 4.7, .6, 2.3, GLASS)
        front.flat(5.2, long - .5, .6, 2.3, GLASS)
        front.flat(4.3, 8.1, 3.9, 4.6, RED)
        return

    # The ribs are wider here than they are, so that they can be seen.
    front.flat(0, .25, HEAD, TOP - .28, MAROON)
    front.flat(long - .25, long, HEAD, TOP - .28, MAROON)
    n = 28
    for k in range(n):
        x = .5 + (long - 1) * (k + .5) / n
        front.flat(x - .11, x + .11, HEAD + .1, TOP - .36, RIB)
    # The word is larger than the real one, whose strokes are too thin for the map. The plaque says VIVA MEXICO.
    letters(front, "TAQUERIA", 4.2, 3.88, .45, .75, .15, .13, .32)
    front.flat(6.1, 8.3, 3.42, 3.7, MINT, out=.32)

    # Shop windows over a dark red foot. Places along the wall are from its left end.
    for a, b in ((.35, RECESS[0][0] - W), (RECESS[3][0] - W, 9.8), (10.1, long - .45)):
        front.flat(a, b, -.5, .4, MAROON)
    window(front, .35, RECESS[0][0] - W, .65, (2.56,))
    window(front, RECESS[3][0] - W, 9.8, 1.25)
    front.flat(RECESS[3][0] - W, 9.8, .45, 1, WOOD)
    window(front, 10.1, long - .45, .65, (11.54,))
    window(Wall(m, RECESS[0], RECESS[1]), .1, .95, .65)
    window(Wall(m, RECESS[2], RECESS[3]), .1, 1.25, .65)
    door = Wall(m, RECESS[1], RECESS[2])
    door.flat(.05, 1.5, .1, 2.3, DOOR)
    door.flat(.2, .7, .35, 2.15, GLASS, 2)
    door.flat(.85, 1.35, .35, 2.15, GLASS, 2)

    # The alley side: a dark red corner strip, a white door in the low part, and the small sign at the corner.
    alley.block(alley.long - .6, alley.long - .2, -.5, SIDE - .28, .2, MAROON)
    alley.flat(back - 1.2, back - .3, 0, 2.1, DOOR)
    m.box(W - .5, S + .08, .8, .16, 3.95, 4.6, "4b4a48")
    Wall(m, (W - .9, S), (W - .1, S)).flat(.1, .7, 4.05, 4.5, "e9ece2")
