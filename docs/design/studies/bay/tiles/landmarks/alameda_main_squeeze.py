"""Main Squeeze: a low slate-blue juice bar with a plain dark fascia, its name in thin green letters, a recessed doorway between two wide
shop windows with planters in dark niches under them, and a pale roof that rises to the back and to a hip on the right. The front is on
-y, the patio wall at +x, and shops stand against the left side and the back."""
import math

from landmarks.kit import Wall

PLACE = (-122.244002, 37.764559)
TURN = 151.7
SITE = [(7.3, 5.2), (7.3, -5.2), (-7.3, -5.2), (-7.3, 5.2)]
MACHINES: list = []  # no photo shows the one that the scan has
W, E, S, N = -5.8, 3.9, -3.6, 3.7
OUTLINE = [(E, N), (W, N), (W, S), (E, S)]

WALL, FASCIA, FRAME, NICHE, BOARDS = "626a7d", "4f5665", "565d6d", "343a45", "5a6171"
GLASS, GREEN, WOOD, LAMP, ROOF = "19394e", "83b39c", "a8865c", "f3e6c0", "b5aaaa"
HEAD, EAVES, TOP, PEAK = 2.36, 3.05, 3.38, 4.2
DOOR = (3.0, 5.0)  # the doorway, along the front from its left end
IN = .7


# The name's letters as strokes, x and height from 0 to 1.
LETTERS = {
    "M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, .5, .5), (.5, .5, 1, 1)], "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.2, .3, .8, .3)], "I": [(.5, 0, .5, 1)],
    "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)], "S": [(1, 1, 0, 1), (0, 1, 0, .5), (0, .5, 1, .5), (1, .5, 1, 0), (1, 0, 0, 0)],
    "Q": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0), (.55, .4, 1, 0)], "U": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0)],
    "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)], "Z": [(0, 1, 1, 1), (1, 1, 0, 0), (0, 0, 1, 0)]}


def letters(m, w, text, middle, step, low, out):
    """A name with strokes 15 cm thick, which is thicker than the real ones."""
    broad, high, half = step * .55, .55, .075
    x = middle - (step * (len(text) - text.count(" ") / 2) - (step - broad)) / 2
    for c in text:
        for a, b, d, e in LETTERS[c] if c != " " else ():
            a, b, d, e = x + a * broad, low + b * high, x + d * broad, low + e * high
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * half, (e - b) / long * half
            m.face([w.at(p, z, out) for p, z in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], GREEN)
        x += step if c != " " else step / 2


def window(w, x0, x1, low, high, n, plain):
    if not plain:
        w.flat(x0 - .1, x1 + .1, low - .1, high + .06, FRAME)
    w.flat(x0, x1, low, high, GLASS, 1 if plain else 2)
    if not plain:
        for k in range(1, n):
            x = x0 + (x1 - x0) * k / n
            w.flat(x - .06, x + .06, low, high, FRAME, 3)


def draw(m, plain):
    full = [(W, S), (E, S), (E, N), (W, N)]
    a, b = W + DOOR[0], W + DOOR[1]
    if plain:
        m.prism(full, -1, EAVES, WALL)
    else:
        m.prism([(W, S), (a, S), (a, S + IN), (b, S + IN), (b, S), (E, S), (E, N), (W, N)], -1, HEAD, WALL)
        m.prism(full, HEAD, EAVES, WALL)
        m.face([(a, S, HEAD), (a, S + IN, HEAD), (b, S + IN, HEAD), (b, S, HEAD)], NICHE)
    # The fascia stands out a little on the two open sides.
    m.prism([(W, S - .18), (E + .18, S - .18), (E + .18, N), (W, N)], EAVES, TOP, FASCIA)
    # The roof: one slope up from the front, a hip on the right, and upright at the left and the back.
    f, r, peak = (W, S - .1, TOP), (E + .1, S - .1, TOP), (1.1, N, PEAK)
    back, left = (E + .1, N, TOP), (W, N, PEAK)
    m.face([f, r, peak, left], ROOF)
    m.face([r, back, peak], ROOF)
    m.face([back, (W, N, TOP), left, peak], WALL)
    m.face([(W, N, TOP), f, left], WALL)

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N))
    for x0, x1, n in ((.32, 2.5, 2), (5.66, 9.1, 3)):
        window(front, x0, x1, 1.15, 2.2, n, plain)
        front.flat(x0, x1, .1, .88, NICHE)
        if not plain:
            front.block(x0, x1, -.5, .4, .32, BOARDS)
    if plain:
        front.flat(*DOOR, 0, HEAD, NICHE)
        side.flat(1.5, 3.8, .9, 2.2, GLASS)
        return
    inner = Wall(m, (a, S + IN), (b, S + IN))
    inner.flat(.08, 1.92, 0, 2.25, NICHE)
    inner.flat(.2, .93, .1, 2.1, WOOD, 2)
    inner.flat(1.02, 1.8, .1, 2.1, WOOD, 2)
    inner.flat(.32, .81, .3, 1.98, GLASS, 3)
    inner.flat(1.14, 1.68, .3, 1.98, GLASS, 3)
    letters(m, front, "MAIN SQUEEZE", 4.35, .56, 2.4, .15)
    for x in (.7, 8):
        front.block(x - .17, x + .17, 2.6, 2.8, .25, LAMP)

    # The patio side: a door with a small window, a dark window and a dark doorway at the back.
    side.flat(1.45, 2.6, .05, 2.2, FRAME)
    side.flat(1.7, 2.35, 1.3, 2.05, GLASS, 2)
    window(side, 2.95, 3.85, .95, 2.15, 1, plain)
    side.flat(4.8, 6.6, .05, 2.2, NICHE)
    side.block(.42, .54, -.5, EAVES, .15, FASCIA)
    letters(m, side, "MAIN SQUEEZE", 3.85, .56, 2.4, .15)
