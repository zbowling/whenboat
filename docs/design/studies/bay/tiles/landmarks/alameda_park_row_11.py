"""RCB's Garage: a low cream stucco repair shop on Park Street, its front at -y. Known by two wide gray roll-up doors set back in the
front, a narrow gray door with a round blue sign at the right, the dark painted name over the second door, a flat roof behind a plain
low parapet, and a bare pale gray side wall over the car lot on the left."""
from landmarks.kit import Wall

PLACE = (-122.238413, 37.769067)
TURN = 236.7
SITE = [(6.3, 6.9), (6.3, -6.8), (-6.3, -6.9), (-6.3, 6.9)]
MACHINES: list = []  # the scan's box here is a tree over the back; the photos show a bare roof
OUTLINE = [(4.8, 5.4), (-4.8, 5.4), (-4.8, -5.4), (4.8, -5.4)]

CREAM, SIDE, COPING, ROOF = "e6dcd2", "d2d4d8", "efe9e1", "b5b5b5"
ROLL, SLAT, DOOR, PLATE, BLUE, INK, LAMP = "8d9294", "888d8f", "7b7f82", "e4e6e6", "4a7fa6", "4b484b", "5c5a58"

W, E, S, N = -4.8, 4.8, -5.4, 5.4
DEEP = .3  # how far the doors are set back
DECK, TOP = 4.35, 4.6
ROLLS, HEAD = ((.33, 3.48), (4.2, 7.35)), 3.25  # metres from the front's left end
ENTRY, LOW = (8.07, 9.1), 2.2


def draw(m, plain):
    back = S + DEEP
    m.face([(W, N, -1), (W, back, -1), (W, back, DECK), (W, N, DECK)], SIDE)
    m.face([(E, back, -1), (E, N, -1), (E, N, DECK), (E, back, DECK)], CREAM)  # no photo shows more than its front end
    m.face([(E, N, -1), (W, N, -1), (W, N, DECK), (E, N, DECK)], SIDE)  # the back is not in any photo
    m.face([(W, back, -1), (E, back, -1), (E, back, DECK), (W, back, DECK)], DOOR)
    m.face([(W, back, DECK), (E, back, DECK), (E, N, DECK), (W, N, DECK)], ROOF)

    # The front stands before the doors: piers, and the wall over the openings.
    def front(a, b, low, high):
        m.box(W + (a + b) / 2, S + DEEP / 2, b - a, DEEP, low, high, CREAM)
    edges = [0, *ROLLS[0], *ROLLS[1], *ENTRY, E - W]
    for a, b in zip(edges[::2], edges[1::2]):
        front(a, b, -1, HEAD)
    front(*ENTRY, LOW, HEAD)
    front(0, E - W, HEAD, TOP - .12)

    # The parapet's inner sides and its top.
    t = .25
    m.box(W + t / 2, (back + .2 + N) / 2, t, N - back - .2, DECK, TOP, SIDE, COPING)
    m.box(E - t / 2, (back + .2 + N) / 2, t, N - back - .2, DECK, TOP, CREAM, COPING)
    m.box(0, N - t / 2, E - W - 2 * t, t, DECK, TOP, SIDE, COPING)
    m.box(0, S + .175, E - W, .65, TOP - .12, TOP + .06, COPING)

    inner, wall = Wall(m, (W, back), (E, back)), Wall(m, (W, S), (E, S))
    for a, b in ROLLS:
        n = 1 if plain else 8
        for k in range(n):
            inner.flat(a, b, HEAD * k / n, HEAD * (k + 1) / n, SLAT if k % 2 else ROLL)
    if plain:
        wall.flat(5.6, 8.5, 3.85, 4.1, INK)
        return
    a, b = ENTRY
    inner.flat(a + .2, b - .2, 1.25, 2.05, PLATE)
    x = (a + b) / 2
    m.face([(W + x + u, back - .3, 1.7 + v) for u, v in ((-.1, -.25), (.1, -.25), (.25, -.1), (.25, .1), (.1, .25), (-.1, .25), (-.25, .1), (-.25, -.1))], BLUE)
    # "RCB's Garage" in full would need strokes too thin for the map.
    for letter, at, wide in zip("RCB'S", (5.25, 6, 6.72, 7.44, 7.95), (.6, .6, .78, .5, .6)):
        wall.sign({"back": "none", "ink": INK, "text": letter}, at, at + wide, 3.45, 4.33, plain)
    wall.block(4.62, 4.97, 3.62, 3.86, .3, LAMP)
    # The pipe up the side wall to a floodlight.
    m.box(W - .08, -1.7, .2, .16, .3, TOP + .3, "c6c8cc")
    m.box(W - .06, -1.8, .3, .35, TOP + .25, TOP + .6, LAMP)
