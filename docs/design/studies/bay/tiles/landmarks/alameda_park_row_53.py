"""Low red-brown brick shop building on Park Street, between a yellow two-storey building and a tall red brick corner building.

What it is known by:
1. the stepped brick parapet: a tall pier at the left, a low middle, higher ends, and flat brick pilasters
2. a band of small-paned windows across the whole front, under a pale metal lintel
3. a long dark red awning with a pale stripe, open on its frame at the left and covered at the right
4. the orange MONKEY KING letters on the brick
5. shop windows over blue tiles with white diamonds, and a door set back between them
The sides are hidden by the neighbors. No photo shows the back, so it is plain."""
from landmarks.kit import Wall

PLACE = (-122.244018, 37.763236)
TURN = 61.0
SITE = [(7.0, -15.9), (-7.0, -15.2), (-6.8, 15.8), (6.8, 15.8)]
OUTLINE = [(5.4, -14), (5.3, 14.3), (-5.3, 14.3), (-5.5, -14)]
SLANT = (-.056, -14, 14.3)

BRICK, DARK, COPING, LEDGE = "9b6155", "824c43", "7a4d45", "a89e8f"
METAL, FRAME, PAPER = "b9c3c8", "c3cbcc", "70766f"
STONE, CAPITAL, PAINT, BASE = "aaa08d", "8d8473", "96524a", "c6c1b6"
AWNING, CLOTH, STRIPE = "86383f", "a34d4c", "ecdcd2"
BLUE, WHITE, DOOR, GLASS, ORANGE = "35489c", "e8ebee", "6a5a4a", "19394e", "eda63f"
ROOF = "eadfdf"

G = .7  # the sidewalk, over the lowest ground of the site
F = -14  # the front wall
LINTEL, CEILING, SHOPS = G + 4.74, G + 6.7, G + 2.6  # under the lintel, the flat roof, the top of the set-back door
DOOR0, DOOR1, IN = 1.2, 3.4, .8  # the set-back door, and how deep it is

# The top of the wall, left to right: from, to, height, how far it stands out.
PARAPET = [(-4.9, -4.32, 8.07, 0), (-4.32, -2.9, 7.63, 0), (-2.9, -2.42, 7.78, .2), (-2.42, -1.93, 7.66, 0), (-1.93, 2.45, 7.4, 0),
           (2.45, 3.2, 7.68, 0), (3.2, 3.78, 7.82, .2), (3.78, 4.87, 7.62, 0), (4.87, 5.4, 7.72, .2)]


# Strokes between points, from 0 to 1 across and up.
LETTERS = {"M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, .5, .4), (.5, .4, 1, 1)], "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
           "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)], "K": [(0, 0, 0, 1), (0, .5, 1, 1), (.3, .6, 1, 0)],
           "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)], "Y": [(0, 1, .5, .5), (1, 1, .5, .5), (.5, .5, .5, 0)]}


def letters(m, w, text, x, z, step, wide, tall, color):
    """Block letters with strokes 15 cm thick, x and z at the lower left."""
    t = .075
    for c in text:
        for a, b, d, e in LETTERS[c]:
            a, b, d, e = x + a * wide, z + b * tall, x + d * wide, z + e * tall
            long = ((d - a) ** 2 + (e - b) ** 2) ** .5
            u, v = (d - a) / long * t, (e - b) / long * t
            m.face([w.at(*q, .15) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        x += step


def draw(m, plain):
    w = Wall(m, (-5.5, F), (5.4, F))
    X = lambda x: x + 5.5  # from the drawing's x to metres along the front
    flat = lambda a, b, lo, hi, color, layer=1: w.flat(X(a), X(b), G + lo, G + hi, color, layer)
    block = lambda a, b, lo, hi, out, color, top=None: w.block(X(a), X(b), G + lo, G + hi, out, color, top)

    # The walls and the flat roof, which the scan has lower at the back.
    if plain:
        m.prism([(5.4, F), (5.33, 8.5), (-5.34, 8.5), (-5.5, F)], -1, CEILING, BRICK, ROOF)
    else:
        m.prism([(5.4, F), (5.33, 8.5), (-5.34, 8.5), (-5.5, F), (DOOR0, F), (DOOR0, F + IN), (DOOR1, F + IN), (DOOR1, F)], -1, SHOPS, BRICK)
        m.prism([(5.4, F), (5.33, 8.5), (-5.34, 8.5), (-5.5, F)], SHOPS, CEILING, BRICK, ROOF)
        m.face([(DOOR0, F, SHOPS), (DOOR0, F + IN, SHOPS), (DOOR1, F + IN, SHOPS), (DOOR1, F, SHOPS)], STONE)
    m.prism([(5.33, 8.5), (5.3, 14.3), (-5.3, 14.3), (-5.34, 8.5)], -1, G + 5, BRICK, ROOF)

    # The parapet.
    for a, b, top, out in PARAPET:
        y = F - (0 if plain else out)
        m.prism([(a, y), (b, y), (b, F + .4), (a, F + .4)], CEILING - .1, G + top - .15, BRICK)
        m.prism([(a, y - .05), (b, y - .05), (b, F + .45), (a, F + .45)], G + top - .15, G + top, COPING)
    m.prism([(-5.5, F - .2), (-4.9, F - .2), (-4.9, F + .5), (-5.5, F + .5)], G + 5.76, G + 8.5, BRICK)
    m.prism([(-5.5, F - .25), (-4.85, F - .25), (-4.85, F + .55), (-5.5, F + .55)], G + 8.5, G + 8.66, COPING)

    # The band of windows, its lintel, and the awning.
    block(-4.83, 5.4, 4.74, 4.97, .3, METAL)
    flat(-4.72, 5.3, 2.2, 4.74, METAL)
    if plain:
        flat(-4.6, 5.2, 3.2, 4.58, PAPER, 2)
        flat(-4.7, 5.3, .1, 2.2, GLASS)
    block(-4.9, 5.25, 2.28, 2.72, .85, AWNING)
    m.prism([(-5.35, F - .85), (-4.9, F - .85), (-4.9, F - .18), (-5.35, F - .18)], G + 2.28, G + 2.72, AWNING)  # before the pier
    for a, b, color in ((-5.35, 2.58, METAL), (2.58, 5.25, CLOTH)):
        w.tiles(dict(color=color, out=.8), X(a), X(b), G + 2.74, G + 3.1, plain)
    if plain:
        return

    # Each has four panes across in truth, and the wide one six. Bars that close break up on the map.
    edges = (-4.7, -3.35, -2.03, -.08, 1.24, 2.54, 3.87, 5.25)
    for a, b, n in zip(edges, edges[1:], (3, 3, 5, 3, 3, 3, 3)):
        a, b = a + .07, b - .07
        flat(a, b, 3.2, 4.58, PAPER, 2)
        for k in range(1, n):
            x = a + (b - a) * k / n
            flat(x - .065, x + .065, 3.2, 4.58, FRAME, 3)
        for z in (3.66, 4.12):
            flat(a, b, z - .05, z + .05, FRAME, 3)
    # The awning's words are too small for the map, so they are a stripe, as at both its ends.
    for a, b in ((-5.2, -2.9), (-2.1, 2.3), (3.2, 5.1)):
        w.flat(X(a), X(b), G + 2.42, G + 2.58, STRIPE, out=1)

    # The brickwork over the lintel: a ledge, dark patterned brick below it, and the pilasters.
    for a, b in ((-4.9, -2.9), (-2.42, 3.2), (3.78, 4.87)):
        block(a, b, 6.24, 6.44, .25, LEDGE)
        flat(a, b, 5.75, 6.24, DARK)
    for a, b in ((-2.9, -2.42), (3.2, 3.78), (4.87, 5.4)):
        block(a, b, 5.55, CEILING - .1 - G, .2, BRICK)
        flat(a, b, 4.97, 5.55, DARK)
    for a, b in ((-.78, -.34), (.83, 1.26)):
        block(a, b, 6.44, 7.48, .2, BRICK, COPING)
    letters(m, w, "MONKEY", X(-1.85), G + 5.2, .76, .42, .42, ORANGE)  # of MONKEY KING, which doesn't fit in letters this thick

    # The pier at the left. The one at the right is the neighbor's.
    for lo, hi, out, color in ((-1.5, .9, .25, BASE), (.9, 4.38, .2, PAINT), (4.38, 5.46, .2, STONE), (5.46, 5.76, .3, CAPITAL)):
        block(-5.5, -4.9, lo, hi, out, color)

    # The shops.
    for a, b, panes in ((-4.72, DOOR0, 3), (DOOR1, 5.3, 1)):
        flat(a, b, -.6, .55, BLUE)
        flat(a, b, .55, 2.2, FRAME)
        wide = (b - a) / panes
        for k in range(panes):
            flat(a + k * wide + .1, a + (k + 1) * wide - .1, .65, 2.2, GLASS, 2)
        n = int((b - a) / .4)
        for k in range(n):
            x, z = X(a + (k + .5) * (b - a) / n), G + .31
            m.face([w.at(x, z - .2, .3), w.at(x + .17, z, .3), w.at(x, z + .2, .3), w.at(x - .17, z, .3)], WHITE)
    back = Wall(m, (DOOR0, F + IN), (DOOR1, F + IN))
    back.flat(0, 2.2, -.5, SHOPS - .1, FRAME)
    back.flat(.35, 1.85, G, G + 2.2, DOOR, 2)
    for a in (.47, 1.15):
        back.flat(a, a + .58, G + .25, G + 2.05, GLASS, 3)
