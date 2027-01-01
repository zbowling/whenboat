"""Vietnam House: an A-frame whose red tiled roof comes down almost to the ground, on brick planters with a blue rim. Cream boards edge the
open front gable, where red letters and a round pink sign stand over a recessed order window. The front is on Park Street, at -y."""
from landmarks.kit import GLASS, Wall

PLACE = (-122.241444, 37.766202)
TURN = 62.6
SITE = [(4.8, -9.1), (-4.8, -9.1), (-4.8, 9.1), (4.8, 9.1)]
OUTLINE = [(3.3, -7.6), (3.3, 7.6), (-3.3, 7.6), (-3.3, -7.6)]

LEFT, RIGHT = "c05a43", "b8675c"  # the right slope is more faded
SEAM = {LEFT: "ab4e3a", RIGHT: "a4594f"}
BOARD, WALL, SOFFIT = "dcc7a0", "e4e1da", "cbc8c2"
BRICK, RIM, GRASS = "a3403b", "5c8fc0", "76905a"
LETTER, PINK, DARK, VENT, BOX = "b8323a", "e6bfdb", "3a3537", "77757a", "9a4a3d"

X, S, N = 0, -8.4, 6.6  # the ridge, and the roof's two ends
RIDGE, EAVES, STEEP = 6.8, .95, 1.8
THICK = .32  # the roof, measured level
UPPER, LOWER = S + 1.1, S + 2  # the gable's wall and the order window's wall, both set back


# A letter's strokes, as parts of its width and height.
STROKES = {"V": [(0, 1, .5, 0), (.5, 0, 1, 1)], "I": [(0, 0, 0, 1)], "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)], "T": [(.5, 0, .5, 1), (0, 1, 1, 1)],
           "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)], "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.25, .35, .75, .35)],
           "M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, .5, .3), (.5, .3, 1, 1)]}


def half(z):
    """From the ridge's line out to the roof, at a height."""
    return (RIDGE - z) / STEEP


def extrude(m, shape, front, back, color, face=None):
    """An outline (x, z), counterclockwise from the front, pulled from front to back."""
    m.face([(X + x, front, z) for x, z in shape], face or color)
    m.face([(X + x, back, z) for x, z in shape][::-1], face or color)
    for (x0, z0), (x1, z1) in zip(shape, shape[1:] + shape[:1]):
        m.face([(X + x0, back, z0), (X + x1, back, z1), (X + x1, front, z1), (X + x0, front, z0)][::-1], color)


def roof(m, side, color, plain):
    """One slope: tiles outside, white inside, cream boards at both ends."""
    def q(x, y, z):
        return X + side * x, y, z

    def face(points, paint):
        m.face(points if side > 0 else points[::-1], paint)

    foot, top = half(EAVES), RIDGE - THICK * STEEP
    rows = 1 if plain else 13  # rows of tiles, in two reds by turns
    levels = [EAVES + k * (RIDGE - EAVES) / rows for k in range(rows + 1)]
    for k, (low, high) in enumerate(zip(levels, levels[1:])):
        face([q(half(low), S, low), q(half(low), N, low), q(half(high), N, high), q(half(high), S, high)], SEAM[color] if k % 2 else color)
    face([q(foot - THICK, S, EAVES), *(q(half(z), S, z) for z in levels), q(0, S, top)], BOARD)
    face([q(foot - THICK, N, EAVES), q(0, N, top), *(q(half(z), N, z) for z in levels[::-1])], BOARD)
    face([q(foot - THICK, N, EAVES), q(foot - THICK, S, EAVES), q(0, S, top), q(0, N, top)], WALL)
    face([q(foot, S, EAVES), q(foot - THICK, S, EAVES), q(foot - THICK, N, EAVES), q(foot, N, EAVES)], BOARD)
    # The boxed vent on each slope.
    m.box(X + side * 1.95, -4.7, .95, .85, 2.6, 3.7, BOX)
    if plain:
        return
    m.box(X + side * 2.4, -4.7, .4, .36, 2.75, 3.2, DARK)
    for k in range(9):  # the rafters' feet on the planter
        m.box(X + side * (foot - .2), S + .35 + k * (N - S - .7) / 8, .3, .2, .4, EAVES + .1, BOARD)


def planter(m, x0, x1, y0, y1):
    x, y, wide, deep = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    m.box(x, y, wide, deep, -1, .55, BRICK)
    m.box(x, y, wide, deep, .55, .72, RIM, GRASS)


def name(m, text, low, high, y):
    """Block letters with strokes 15 cm wide, centred on the ridge's line."""
    wide = {"V": .36, "I": 0, "E": .26, "T": .34, "N": .36, "A": .34, "M": .5}
    gap, t = .26, .075
    at = X - (sum(wide[c] for c in text) + gap * (len(text) - 1)) / 2
    for c in text:
        w = wide[c]
        for a, b, d, e in STROKES[c]:
            a, d, b, e = at + a * w, at + d * w, low + t + b * (high - low - 2 * t), low + t + e * (high - low - 2 * t)
            n = ((d - a) ** 2 + (e - b) ** 2) ** .5
            u, v = (d - a) / n * t, (e - b) / n * t
            m.face([(a - u + v, y, b - v - u), (d + u + v, y, e + v - u), (d + u - v, y, e + v + u), (a - u - v, y, b - v + u)], LETTER)
        at += w + gap


def draw(m, plain):
    roof(m, -1, LEFT, plain)
    roof(m, 1, RIGHT, plain)
    inner = lambda z: half(z) - THICK + .05
    # The rooms under the roof. No photo shows the back, so it stays plain.
    extrude(m, [(-2.75, -1), (2.75, -1), (2.75, 1.3), (inner(2.4), 2.4), (-inner(2.4), 2.4), (-2.75, 1.3)], LOWER, N - .3, WALL)
    extrude(m, [(-inner(2.4), 2.4), (inner(2.4), 2.4), (0, RIDGE - THICK * STEEP)], UPPER, N - .3, SOFFIT, WALL)
    # The beam across the gable, with the name on it.
    extrude(m, [(-inner(2.4), 2.4), (inner(2.4), 2.4), (inner(2.85), 2.85), (-inner(2.85), 2.85)], S + .1, UPPER + .1, SOFFIT, BOARD)
    planter(m, -3.65, -1.95, S - .4, LOWER + .3)
    planter(m, -3.65, -2.4, LOWER + .3, N - .6)
    planter(m, 1.95, 3.6, S - .4, LOWER + .3)

    front = Wall(m, (X - 2, LOWER), (X + 2, LOWER))
    front.block(.05, 3.95, -1, .65, .2, BRICK)
    front.flat(.1, 3.9, .85, 2.15, DARK)
    if plain:
        front.flat(.25, 3.75, 1, 2, GLASS, 2)
        m.panel((X - 1.6, S + .1), (X + 1.6, S + .1), 2.45, 2.85, LETTER, .15)
    else:
        for a, b in ((.25, 1.25), (1.4, 1.95), (2.1, 2.6), (2.75, 3.75)):
            front.flat(a, b, 1, 2, GLASS, 2)
        name(m, "VIETNAM", 2.36, 2.88, S - .15)
        for x in (-.87, .87):
            m.panel((X + x - .18, UPPER), (X + x + .18, UPPER), 3.2, 3.8, VENT, .15)
        m.box(X, UPPER - .1, .34, .3, 4.6, 4.95, SOFFIT)
        m.box(X, S, .42, .5, 5.75, 6, DARK)
    # The round sign stands on the beam.
    m.face([(x, S + .15, z) for x, z, _ in m.ring(X, 3.32, .42, 0, 8)], PINK)
