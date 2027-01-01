"""Park Street waffle shop, Ole's. The front is at -y. People know it by:
1. two maroon neon signs, "Ole's Waffle Shop", with a strong gold curl between them, over a brown strip of cream lettering;
2. a one-storey front of tan brick with a white cornice and a brick parapet;
3. a long band of white-framed, small-paned windows over the left shop;
4. two brown striped awnings;
5. the diner's lit window with small red neon ovals.
The tall building on the left and the dark one on the right hide both ends, and no photo shows the back: they stay plain."""
import math

PLACE = (-122.241936, 37.765692)
TURN = 61.1
SITE = [(7.65, -16), (-7.65, -16), (-7.65, 12.9), (7.65, 12.9)]
MACHINES = [(-2.9, -6.1, 2.2, 1.6, 5.3, 6.7), (0.3, -9.3, 1.4, 5.1, 5.3, 6.0), (-3.1, 2.3, 1.6, 1.3, 5.3, 7.1), (4.4, -6.8, 2.0, 3.2, 5.3, 6.9), (1.1, -1.0, 1.4, 1.2, 5.3, 6.9), (-0.9, 4.3, 1.4, 2.5, 5.3, 6.4), (1.1, 3.2, 1.1, 0.9, 5.3, 6.0), (2.8, 5.0, 2.0, 1.3, 5.3, 6.5), (4.6, 8.7, 1.4, 0.9, 5.3, 6.8)]
SLANT = (-.1, -13.8, 12.8)  # the street isn't square to the lot
OUTLINE = [(-7.6, -13.8), (7.6, -13.8), (7.6, 12.8), (-7.6, 12.8)]

BRICK, BAND, TRIM, ROOF = "ac936f", "bca582", "e9e3d6", "ababa8"
FRAME, PANE, DARK, GLASS = "ece7da", "3a4c58", "33404a", "19455e"
STRIPE, PALE, BOARD, STRIP = "79503f", "ab8b72", "552c32", "5c4334"
NEON, GOLD, CREAM, KICK = "ee6468", "d6ba8b", "fffcf0", "bcae98"
CURL, CURL_LINE = "e8a322", "b87418"

W, E, F, B = -8.5, 6.55, -13.8, 12.8  # the front's ends as the photos have them
DX = .95  # and how far east of that the map and the scan put the building


def front(m, x0, x1, low, high, color, out):
    m.panel((x0 + DX, F), (x1 + DX, F), low, high, color, out)


def flat(m, points, color, out):
    """A shape on the front, its points (x, z) counterclockwise."""
    m.face([(x + DX, F - out, z) for x, z in points], color)


def stroke(m, x0, z0, x1, z1, wide, color, out):
    n = math.hypot(x1 - x0, z1 - z0)
    dx, dz = -(z1 - z0) / n * wide / 2, (x1 - x0) / n * wide / 2
    ex, ez = dz * .7, -dx * .7  # a little past both ends, so that the joints stay closed when rounded
    x0, z0, x1, z1 = x0 - ex, z0 - ez, x1 + ex, z1 + ez
    flat(m, [(x0 - dx, z0 - dz), (x1 - dx, z1 - dz), (x1 + dx, z1 + dz), (x0 + dx, z0 + dz)], color, out)


# Block capitals made only of upright and level bars, which stay straight when the apps round the corners.
# L R: the sides. T M B: top, middle, bottom. U V: the upper left and lower right halves of a side.
# Q: the upper right half. I: a short bar up the middle.
GLYPHS = {"O": "LRTB", "L": "LB", "E": "LTMB", "S": "TUMVB", "'": "'", "W": "LRIB", "A": "LRTM", "F": "LTM",
          "H": "LRM", "P": "LTMQ"}


def write(m, words, middle, z, each, tall, out):
    wide, side, bar = *((each * .76, .14) if words == "OLE'S" else (each * .74, .11)), .08  # `bar` is one step of the rounding in height
    x = middle - each * (len(words) - .42 * words.count("'") - .26) / 2
    for letter in words:
        parts = {"L": (0, side, 0, tall), "R": (wide - side, wide, 0, tall), "T": (0, wide, tall - bar, tall),
                 "M": (0, wide, tall / 2 - bar / 2, tall / 2 + bar / 2), "B": (0, wide, 0, bar),
                 "U": (0, side, tall / 2, tall), "V": (wide - side, wide, 0, tall / 2), "Q": (wide - side, wide, tall / 2, tall),
                 "I": ((wide - side) / 2, (wide + side) / 2, 0, tall * .6), "'": (.02, .02 + side, tall * .6, tall)}
        for part in GLYPHS.get(letter, ""):
            a, b, low, high = parts[part]
            flat(m, [(x + a, z + low), (x + b, z + low), (x + b, z + high), (x + a, z + high)], NEON, out)
        x += each * (.58 if letter == "'" else 1)


def sign(m, x0, x1, plain):
    """A maroon board with a swelling top."""
    mid, w = (x0 + x1) / 2, x1 - x0
    top = [(x1, 3.76), (mid + w * .4, 3.84), (mid + w * .32, 4.24), (mid, 4.34), (mid - w * .32, 4.24), (mid - w * .4, 3.84), (x0, 3.76)]
    if plain:
        flat(m, [(x0, 2.8), (x1, 2.8)] + top, BOARD, .48)
        return
    flat(m, [(x0 - .1, 2.72), (x1 + .1, 2.72)] + [(x + (.1 if x > mid else -.1 if x < mid else 0), z + .08) for x, z in top], GOLD, .48)
    flat(m, [(x0, 2.8), (x1, 2.8)] + top, BOARD, .64)
    # Three lines and not the sign's two: letters narrower than this close up when rounded.
    write(m, "OLE'S", mid, 3.8, .4, .4, .8)
    write(m, "WAFFLE", mid, 3.32, (w - .3) / 5.74, .4, .8)
    write(m, "SHOP", mid, 2.84, .46, .4, .8)


def awning(m, x0, x1, plain):
    n = 1 if plain else round((x1 - x0) / .3)
    step = (x1 - x0) / n
    for k in range(n):
        a, b = x0 + k * step, x0 + (k + 1) * step
        color = STRIPE if k % 2 == 0 else PALE
        a, b = a + DX, b + DX
        slope = [(a, F - .9, 1.92), (b, F - .9, 1.92), (b, F - .1, 2.28), (a, F - .1, 2.28)]
        skirt = [(a, F - .9, 1.72), (b, F - .9, 1.72), (b, F - .9, 1.92), (a, F - .9, 1.92)]
        for face in (slope, skirt):
            m.face(face, color)
            if not plain:
                m.face(face[::-1], color)


def draw(m, plain):
    m.prism(OUTLINE, -1, 5.3, BRICK, ROOF)
    # The parapet: across the front and along both sides.
    m.box((W + E) / 2 + DX, F + .2, E - W, .4, 5.3, 5.75, BRICK, BAND)
    for x in (W + .1, E - .05):
        m.box(x + DX, (F + B) / 2, .3, B - F - .02, 5.3, 5.6, BRICK, BAND)
    # The white cornice.
    m.box((W + E) / 2 + DX, F - .1, E - W - .3, .45, 4.98, 5.18, TRIM)

    awning(m, -7.65, -1.15, plain)
    awning(m, -.35, 6.5, plain)
    sign(m, -1.05, 2.75, plain)
    sign(m, 3.6, 6.4, plain)
    front(m, -.45, 6.2, 2.3, 2.72, STRIP, .2)

    if plain:
        front(m, -7.5, -1.4, 2.33, 3.38, FRAME, .16)
        front(m, -7.4, -1.5, 2.43, 3.28, PANE, .32)
        front(m, -7.4, -1.5, .2, 1.9, DARK, .16)
        front(m, -.4, 6.0, .4, 1.9, GLASS, .16)
        front(m, 3.0, 3.44, 2.56, 4.24, CURL, .8)
        return

    front(m, W + .15, E - .15, 4.75, 4.93, BAND, .16)
    front(m, W + .15, E - .15, 3.78, 4.12, BAND, .16)
    for k in range(48):  # bricks on end
        x = W + .3 + k * .29
        front(m, x, x + .07, 3.8, 4.1, BRICK, .32)

    # Three windows, small panes around a wide middle one.
    front(m, -7.55, -1.35, 2.28, 3.43, FRAME, .16)
    for x0, x1 in ((-7.42, -5.6), (-5.4, -3.42), (-3.22, -1.48)):
        front(m, x0, x1, 2.4, 3.31, PANE, .32)
        for s in (x0 + .32, x1 - .32, (x0 + x1) / 2):
            front(m, s - .025, s + .025, 2.4, 3.31, FRAME, .48)
        front(m, x0, x1, 3.03, 3.08, FRAME, .64)

    # The left shop: tall dark glass, thin posts and the door.
    front(m, -7.45, -1.45, .15, 1.95, DARK, .16)
    for x in (-6.25, -5.05, -3.85, -2.75, -2.0):
        front(m, x - .035, x + .035, .15, 1.95, "77736b", .32)

    # The diner: a lit window over a low pale base, its door, and the neon.
    front(m, -.45, 6.05, -.1, .4, KICK, .16)
    front(m, -.45, 6.05, .4, 1.95, GLASS, .16)
    for x in (-.45, 1.9, 2.75, 4.25, 5.95):
        front(m, x - .05, x + .05, -.1, 1.95, "8a7458", .32)
    front(m, 2.0, 2.65, -.1, 1.9, "4a3a30", .32)
    for x in (.45, 1.35):
        ring = [(x + .36 * math.cos(t * math.pi / 6), 1.38 + .17 * math.sin(t * math.pi / 6)) for t in range(13)]
        for a, b in zip(ring, ring[1:]):
            stroke(m, *a, *b, .06, NEON, .34)
        front(m, x - .22, x + .22, 1.34, 1.42, CREAM, .34)
    front(m, 4.75, 5.15, 1.15, 1.25, NEON, .34)
    front(m, 4.85, 5.05, 1.37, 1.55, "6fae7c", .34)

    # Cream lettering on the strip, as short marks: the words are too small to read.
    x = -.3
    for word in (5, 3, 5, 6, 10):
        for k in range(word):
            front(m, x, x + .1, 2.4, 2.62 if k % 4 == 0 else 2.55, GOLD, .36)
            x += .17
        front(m, x + .05, x + .11, 2.47, 2.53, CREAM, .36)
        x += .17

    # The gold bars beside the signs.
    for z in (3.04, 3.28, 3.52):
        front(m, -1.5, -1.15, z, z + .08, GOLD, .2)
        front(m, 2.85, 3.55, z, z + .08, GOLD, .2)
    # The gold curl between the signs: a broad band with a hooked foot, higher than their shoulders and lower than their boards.
    flat(m, [(2.56, 2.48), (3.28, 2.48), (3.44, 2.64), (3.44, 4.08), (3.28, 4.24), (2.96, 4.24), (2.96, 4.08), (3.04, 4.0),
             (3.04, 2.72), (2.56, 2.72)], CURL, .96)
    flat(m, [(3.2, 2.88), (3.28, 2.88), (3.28, 4.0), (3.2, 4.0)], CURL_LINE, 1.12)
