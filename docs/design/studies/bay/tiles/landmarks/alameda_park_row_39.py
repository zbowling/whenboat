"""Blue-tiled shop row on Park Street: one long storey with a tall front of dark slate-blue tiles between two dark mouldings, a row of small
transom windows on the left and blank tiled panels on the right, a navy awning over the left shops and a black one over the church's. The front is at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.242789, 37.764709)
TURN = 61.1
SITE = [(-13.2, -16.6), (-13.1, 17.1), (13.2, 17.2), (13.2, -18.8)]
MACHINES = [(-9.2, -9.1, 0.8, 6.0, 6.6, 8.0), (-9.2, -3.9, 1.0, 3.5, 6.6, 8.0), (-9.2, 0.3, 0.7, 3.4, 6.6, 7.9), (-8.0, 5.2, 3.5, 3.0, 6.6, 8.6), (-8.2, 12.1, 3.7, 3.7, 3.2, 5.2)]
MACHINES: list = []
OUTLINE = [(-11.7, -13.6), (11.7, -15.7), (11.7, 15.7), (-11.6, 15.6)]

W, E, S, MID, N = -11.6, 11.7, -15.7, 8.5, 15.5
SLANT = (-.065, S, MID)
ROOF, TOP, SIDE, BACK = 6.6, 7.5, 7.3, 3.2

TILE, TONES, LINE, PANEL = "485e70", ("485e70", "4f677a", "435869", "4c6577"), "33414c", "567081"
STUCCO, FLAT, FRAME, GLASS = "cbc5ba", "cabfbf", "3a4148", "19394e"
NAVY, BLACK, GREY, RED, WHITE = "2f3d69", "35373c", "55607a", "a8474b", "efece4"
NEON, TAN, PALE = "e8603c", "b98f70", "d9d2c4"
STROKES = {  # from x, z to x, z in a letter's box
    "T": [(.5, 0, .5, 1), (0, 1, 1, 1)], "L": [(0, 0, 0, 1), (0, 0, 1, 0)], "C": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
    "H": [(0, 0, 0, 1), (1, 0, 1, 1), (0, .5, 1, .5)], "U": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0)],
    "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, .5, 1, 1), (0, .5, 1, .5), (.5, .5, 1, 0)]}


def flat(w, x0, x1, z0, z1, color, layer=1):
    """Paint on the front. The slant thins the layers a little, so they lie 17 cm apart."""
    w.flat(x0, x1, z0, z1, color, out=.17 * layer)


def shop(w, x0, x1, n, base, doors=(), frame="3a4148"):
    """A shopfront: glass in `n` bays over a low wall, some of them doors."""
    flat(w, x0, x1, 0, 2.42, frame)
    wide = (x1 - x0) / n
    for k in range(n):
        flat(w, x0 + k * wide + .08, x0 + (k + 1) * wide - .08, .1 if k in doors else base, 2.3, GLASS, 2)


def awning(m, w, x0, x1, color, out=1.2, low=2.5, lip=3.2, high=3.9):
    """A sloped awning with an upright lip, closed below."""
    side = [(out, low), (out, lip), (.02, high), (.02, low)]
    a, b = ([w.at(x, z, o) for o, z in side] for x in (x0, x1))
    for i, j in ((0, 1), (1, 2), (3, 0)):
        m.face([a[i], b[i], b[j], a[j]], color)
    m.face(a[::-1], color)
    m.face(b, color)


def letters(m, w, text, x, z, step, broad, high, out, color, half=.08):
    """Block letters with strokes 16 cm wide, which the kit's would be too thin for at this size."""
    for c in text:
        for a, b, d, e in STROKES[c]:
            a, b, d, e = x + a * broad, z + b * high, x + d * broad, z + e * high
            n = math.hypot(d - a, e - b)
            u, v = (d - a) / n * half, (e - b) / n * half
            m.face([w.at(p, q, out) for p, q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        x += step


def draw(m, plain):
    # The shop hall with its parapets, and the low part behind it. Neighbors hide the sides, and no photo shows the back, so they are plain.
    m.prism([(W, S + .4), (E, S + .4), (E, MID), (W, MID)], -1, ROOF, STUCCO, FLAT)
    m.prism([(W, MID - .2), (E, MID - .2), (E, N), (W, N)], -1, BACK, STUCCO, FLAT)
    m.box((W + E) / 2, S + .2, E - W, .4, -1, TOP, TILE)
    for x in (W + .2, E - .2):
        m.box(x, S + .9, .4, 1, ROOF, TOP, TILE)
        m.box(x, (S + 1.4 + MID) / 2, .4, MID - S - 1.4, ROOF, SIDE, STUCCO)
    m.box((W + E) / 2, MID - .2, E - W - .8, .4, ROOF, SIDE - .1, STUCCO)

    w = Wall(m, (W, S), (E, S))
    long = w.long
    split = 12.9
    awning(m, w, 0, split, NAVY)
    awning(m, w, split, long, BLACK)
    if plain:
        flat(w, .4, long - .4, .5, 2.4, GLASS)
        flat(w, .3, 12.4, 4, 4.7, GLASS)
        flat(w, 0, long, 5.3, 5.5, LINE)
        flat(w, 0, long, 6.85, 7.05, LINE)
        return

    # Tiles in four tones between the mouldings, and one row over the upper one.
    wide = long / 36
    for row, (low, high) in enumerate(((5.5, 6.15), (6.15, 6.85))):
        for k in range(36):
            tone = TONES[(k * 7 + row * 5 + k * k // 3) % 4]
            if tone != TILE:
                flat(w, k * wide, (k + 1) * wide, low, high, tone)
    for low, high, out in ((5.25, 5.5, .3), (6.85, 7.05, .3)):
        w.block(0, long, low, high, out, LINE)

    # Transom windows over the navy awning, blank panels over the black one.
    for x0, x1, n in ((.3, 1.8, 3), (2.4, 4.55, 4), (5.15, 8.5, 5), (9.2, 12.4, 4)):
        flat(w, x0, x1, 3.95, 4.85, FRAME)
        pane = (x1 - x0 - .15) / n
        for k in range(n):
            flat(w, x0 + .15 + k * pane, x0 + (k + 1) * pane, 4.1, 4.72, GLASS, 2)
    for x0, x1 in ((13.2, 16.1), (16.6, 19.5), (20.1, 22.9)):
        flat(w, x0, x1, 3.95, 4.9, LINE)
        flat(w, x0 + .15, x1 - .15, 3.95, 4.75, PANEL, 2)

    # The psychic's corner, the barber, a dark shop, the nail salon, and the church's two windows beside its door.
    flat(w, .35, 2.2, 0, 2.42, TAN)
    flat(w, .35, 1.45, 0, .95, PALE, 2)
    flat(w, .45, 1.4, 1.15, 2.2, NEON, 2)
    flat(w, 1.55, 2.2, 0, 2.3, GLASS, 2)
    shop(w, 2.5, 4.9, 2, .9, (0,), frame="6c6f74")
    flat(w, 3.8, 4.8, 1.95, 2.2, NEON, 3)
    shop(w, 5.2, 8.7, 4, .5, (1, 2))
    shop(w, 9.2, 12.4, 3, .4)
    shop(w, 13.2, 16.1, 2, .6)
    flat(w, 13.3, 16, .2, .5, PALE, 2)
    shop(w, 16.75, 19.6, 3, .3, (0, 1))
    shop(w, 20.2, 22.8, 2, .6)
    for x in (16.15, 19.65):
        flat(w, x, x + .5, 0, 2.42, PALE, 2)

    # The awnings' lips: the psychic's red board, the barber's grey one, and the church's name, once and larger than its three small ones.
    flat(w, .1, 2.3, 2.6, 3.1, RED, 1.37 / .17)
    flat(w, 2.5, 5, 2.6, 3.1, GREY, 1.37 / .17)
    step = .68
    letters(m, w, "TL", 15.1, 2.62, step, .42, .46, 1.37, WHITE)
    letters(m, w, "CHURCH", 15.1 + 2.7 * step, 2.62, step, .42, .46, 1.37, WHITE)
