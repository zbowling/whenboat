"""Park Street corner building: a brick ground floor with low arches over blue and burgundy awnings, a cream upper floor with pairs of dark
windows, and an olive tower on the street corner with a gold balcony and a pointed metal roof. Park Street is at -y, the side street at +x."""
import math

from landmarks.kit import GLASS, Wall

PLACE = (-122.239206, 37.768165)
TURN = 236.1
SITE = [(12.4, 12.2), (12.4, -12.2), (-12.4, -12.2), (-12.4, 12.2)]
MACHINES = [(6.3, 4.2, 0.7, 1.4, 10.6, 11.2), (3.2, 1.6, 6.9, 2.5, 10.6, 12.0), (0.7, 5.3, 2.2, 1.4, 10.6, 11.7), (8.1, -7.5, 1.9, 1.5, 11.3, 13.3), (0.8, -3.2, 2.2, 1.5, 10.6, 11.7), (-5.2, 0.1, 6.5, 4.9, 10.6, 11.6), (-6.4, -3.3, 2.2, 1.4, 10.6, 11.7)]
MACHINES: list = [k for k in MACHINES if k[2:4] != (1.9, 1.5)]  # that one is the top of the tower
OUTLINE = [(10.9, 10.7), (-10.9, 10.7), (-10.9, -10.7), (10.9, -10.7)]


BRICK, FOOT, BELT, DARK = "9d6c5d", "a9604c", "96503f", "855346"
CREAM, CAP, GROOVE, FRAME, ROOF = "eadfc6", "9a5646", "d3c6aa", "4d403a", "b5b5b5"
OLIVE, BAND, GOLD, METAL = "a39562", "8d8052", "cb9f50", "a08a86"
NAVY, WINE, PALE, GREEN = "2b4468", "7f3a46", "f0eadc", "2f6650"

E, N = 10.9, 10.7  # half the width and half the depth
FLOOR, EAVES, TOP = 5.7, 10.6, 11  # the top of the brick, the roof, the top of its parapet
TW, TB, TE = 5.4, -5.2, 11.1  # the tower's left side, back and right side
TF, TOWER, PEAK = -10.95, 11.3, 14.2

# Strokes between the points of a grid three wide and three tall, numbered from the lower left.
STROKES = {"A": "06 28 68 35", "B": "06 67 74 34 02 52 45", "E": "06 68 34 02", "H": "06 28 35", "K": "06 38 32", "P": "06 68 85 35",
           "R": "06 68 85 35 42", "T": "17 68", "V": "61 81", "Y": "64 84 14"}


def write(m, text, spot, wide, high, color, step):
    """Block letters with strokes 16 cm thick, in a row centred on `wide`."""
    broad, half = step - .28, .08  # 12 cm between two letters
    x = (wide - step * len(text) + step - broad) / 2
    for c in text:
        for p, q in STROKES[c].split():
            p, q = int(p), int(q)
            a, b, d, e = x + p % 3 / 2 * broad, p // 3 / 2 * high, x + q % 3 / 2 * broad, q // 3 / 2 * high
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * half, (e - b) / long * half
            m.face([spot(*q) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        x += step


def awning(m, w, x0, x1, color, text=None):
    """A sloped awning with a short upright edge, and a word on its slope."""
    low, high, out = 2.75, 3.6, 1.05
    w.tiles({"color": color, "out": out}, x0, x1, low, high, False)
    w.block(x0, x1, low - .2, low, out, color)
    if text:
        rise, run = high - low, out - .02
        long = math.hypot(rise, run)

        def spot(u, v):
            t = (v + .3) / long
            return w.at(x0 + u, low + rise * t + .16 * run / long, out - run * t + .16 * rise / long)
        write(m, text, spot, x1 - x0, .66, PALE, .66)


def transom(m, w, x0, x1, plain, arch):
    """The row of small panes over an awning, under a low arch or a flat top."""
    low, side, rise = 3.68, 4.1 if arch else 4.6, .55 if arch else 0
    if plain:
        return w.flat(x0, x1, low, side + rise * .7, GLASS, 1)

    def shape(edge, layer, color):
        a, b = x0 - edge, x1 + edge
        n = 8 if arch else 1
        top = [(b - (b - a) * k / n, side + edge + rise * (1 - (1 - 2 * k / n) ** 2)) for k in range(n + 1)]
        m.face([w.at(x, z, layer * .15) for x, z in [(a, low), (b, low)] + top], color)
    shape(.2, 1, DARK if arch else FRAME)
    shape(0, 2, GLASS)
    for k in range(1, 6):
        x = x0 + (x1 - x0) * k / 6
        w.flat(x - .05, x + .05, low, side + rise * (1 - (1 - 2 * k / 6) ** 2), FRAME, 3)


def pair(w, middle, plain, low=6.7, high=8.9):
    """Two upper windows side by side, each with a bar across near the top."""
    for s in (-1, 1):
        a, b = sorted((middle + s * .17, middle + s * 1.6))
        if plain:
            w.flat(a, b, low, high, GLASS, 1)
            continue
        w.flat(a, b, low, high, FRAME, 1)
        w.flat(a + .1, b - .1, low + .1, high - .1, GLASS, 2)
        w.flat(a + .1, b - .1, high - .68, high - .58, FRAME, 3)
        w.flat((a + b) / 2 - .05, (a + b) / 2 + .05, low + .1, high - .1, FRAME, 3)


def doors(w, x0, x1, n, plain):
    if plain:
        return w.flat(x0, x1, .1, 2.7, GLASS, 1)
    w.shop({"frame": FRAME, "n": n, "base": .5, "door": [1, 2]}, x0, x1, .05, 2.7, False)


def draw(m, plain):
    block = [(-E, -N), (E, -N), (E, N), (-E, N)]
    m.prism(block, -1, FLOOR, BRICK, ROOF)
    m.prism(block, FLOOR, EAVES, CREAM, ROOF)
    # The parapet with its red cap, open at the tower.
    front, left = Wall(m, (-E, -N), (TW, -N)), Wall(m, (-E, N), (-E, -N))
    back, right = Wall(m, (E, N), (-E, N)), Wall(m, (E, TB), (E, N))
    for x, y, wide, deep in ((-2.8, -N + .1, 16.4, .5), (-E + .1, 0, .5, 2 * N + .3), (0, N - .1, 2 * E + .3, .5), (E - .1, 2.9, .5, 15.6)):
        m.box(x, y, wide, deep, EAVES - .05, TOP, CAP)

    # The tower.
    mid, deep = (TW + TE) / 2, (TF + TB) / 2
    m.box(mid, deep, TE - TW, TB - TF, -1, FLOOR, BRICK)
    m.box(mid, deep, TE - TW, TB - TF, FLOOR, TOWER, OLIVE)
    half = (TE - TW) / 2
    rings = [[(mid + a * r, deep + b * r, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
             for r, z in ((half + .1, TOWER - .2), (half + .5, TOWER), (half + .5, TOWER + .25), (1.3, 13.3), (.3, PEAK))]
    m.loft(rings[0], rings[1], GOLD)
    m.loft(rings[1], rings[2], GOLD)
    m.loft(rings[2], rings[3], METAL)  # the roof bends up to its point
    m.loft(rings[3], rings[4], METAL)
    m.taper(mid, deep, .3 * math.sqrt(2), 0, PEAK, 14.9, CAP, 4, 45)
    face, side = Wall(m, (TW, TF), (TE, TF)), Wall(m, (TE, TF), (TE, TB))

    for w in (front, left, back, right, face, side):
        w.block(0, w.long, FLOOR - .65, FLOOR, .2, BELT)
    for w in (face, side):
        if not plain:
            w.block(0, w.long, 10.25, 10.5, .2, BAND)
    # Window of the tower: a pale lintel, two tall panes, a post between them and a balcony.
    face.flat(1.3, 4.6, 8.8, 9.4, CREAM, 1)
    for a, b in ((1.35, 2.7), (3.2, 4.55)):
        if plain:
            face.flat(a, b, 6, 8.8, GLASS, 1)
            continue
        face.flat(a, b, 6, 8.8, FRAME, 1)
        face.flat(a + .1, b - .1, 6, 8.7, GLASS, 2)
        face.flat(a + .1, b - .1, 8, 8.1, FRAME, 3)
        face.flat((a + b) / 2 - .05, (a + b) / 2 + .05, 6, 8.7, FRAME, 3)
    if plain:
        face.block(1.2, 4.7, 5.9, 6.6, .7, GOLD)
    else:
        face.block(2.8, 3.1, 5.7, 9.1, .35, BAND)
        face.block(0, 1.2, 9.1, 9.35, .2, BAND)
        face.block(4.7, face.long, 9.1, 9.35, .2, BAND)
        side.block(0, side.long, 9.1, 9.35, .2, BAND)
        face.block(1.2, 4.7, 5.75, 5.95, .8, GOLD)
        face.block(1.2, 4.7, 6.45, 6.6, .8, GOLD)
        for k in range(13):  # the balcony's bars
            x = 1.2 + 3.4 * k / 12
            m.face([face.at(x, 5.95, .75), face.at(x + .1, 5.95, .75), face.at(x + .1, 6.45, .75), face.at(x, 6.45, .75)], GOLD)
        for x in (1.2, 4.6):
            p = [face.at(x + a, 0, o)[:2] for a, o in ((0, .8), (.1, .8), (.1, 0), (0, 0))]
            m.prism(p, 5.95, 6.45, GOLD)
        face.flat(2.35, 3.55, 5.6, 6.75, PALE, out=.97)
        write(m, "PV", lambda u, v: face.at(2.35 + u, 5.9 + v, 1.13), 1.2, .55, WINE, .58)

    # The upper floor.
    for x in (-7.8, -2.5, 2.6):
        pair(front, x + E, plain)
    for y in (3.6, -2.2, -8):  # the first is half hidden in the photos
        pair(left, N - y, plain)
    if not plain:
        for w in (front, left):
            w.block(0, w.long, 9.65, 9.8, .16, GROOVE)
        write(m, "THERAPY", lambda u, v: front.at(5.4 + u, 9.98 + v, .25), 5.9, .46, GREEN, .74)

    # Shops: a bakery with doors, two wide windows under arches, and the restaurant's doors in the tower.
    for w, x0, x1, arch, color, text in ((front, -9.7, -6.1, False, NAVY, "BAKERY"), (front, -4.5, -.8, True, NAVY, None),
                                         (front, .8, 4.5, True, WINE, None), (face, 7.2, 10.1, False, WINE, None)):
        a, b = (x0 + E, x1 + E) if w is front else (x0 - TW, x1 - TW)
        transom(m, w, a, b, plain, arch)
        if plain:
            w.tiles({"color": color, "out": 1}, a - .15, b + .15, 2.65, 3.6, True)
        else:
            awning(m, w, a - .2, b + .2, color, text)
        if arch and plain:
            w.flat(a, b, .9, 2.7, GLASS, 1)
        elif arch:
            w.flat(a, b, .85, 2.7, FRAME, 1)
            w.flat(a + .1, b - .1, .95, 2.6, GLASS, 2)
        else:
            doors(w, a, b, 4, plain)
    # The painted foot of the walls, between the doors.
    for w, a, b in ((front, 0, 1.2), (front, 4.8, front.long), (face, 0, 1.8), (face, 4.7, face.long), (side, 0, side.long), (right, 0, right.long)):
        w.flat(a, b, -1, .85, FOOT, 1)
    # The side street shows only the end of an awning in the photos: the window under it is a guess, and the rest of that side and the back stay plain.
    side.flat(1.2, 4.4, .95, 2.7, GLASS, 1)
    if plain:
        side.tiles({"color": WINE, "out": 1}, 1, 4.6, 2.65, 3.6, True)
        return
    awning(m, side, 1, 4.6, WINE)
    for w, x in ((front, .5), (front, 5.6), (front, 10.9), (front, 15.95), (face, 5.2)):  # wall lamps
        w.block(x - .12, x + .12, 2, 2.6, .3, FRAME)
