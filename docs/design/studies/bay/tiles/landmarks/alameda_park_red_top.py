"""Corner building with the red top (a pizza bar).

Known by: the tall red parapet; the cut corner with the red-framed door; cream upper floor with grey stripes and
arched windows; the dark red belt course; tall ground floor windows over a grey base; the upright THE STAR sign.
The right end is hidden by the lower neighbor or shows in no photo, and stays plain. The back is attached.
"""
PLACE = (-122.242483, 37.764239)
TURN = 332.1
SITE = [(13.0, 6.2), (12.0, -6.6), (-10.4, -6.8), (-13.4, -4.4), (-13.4, 6.2)]
MACHINES = [(3.6, 0.4, 1.8, 2.0, 10.9, 12.4)]
OUTLINE = [(12.6, 6.15), (-11.7, 6.15), (-12.2, -3.8), (-9.6, -6.3), (11.6, -6.0)]

WALL, STRIPE, BASE = "d6c7a2", "918c78", "8d8474"
RED, BAND = "9e4b3d", "7c2d36"
FRAME, GLASS, UPPER = "3d4744", "19394e", "6c8084"
PIER = "e0d3b0"
DOOR, GOLD, LIT = "7a2a2e", "c9a45c", "ffb347"

LEFT = ((-11.7, 6.15), (-12.2, -3.8))
CUT = ((-12.2, -3.8), (-9.6, -6.3))
FRONT = ((-9.6, -6.3), (11.6, -6.0))
STRIPES = ((7.25, 7.65), (8.2, 8.6), (9.1, 9.45))


def along(face, s):
    """A point s metres from the face's left end."""
    (ax, ay), (bx, by) = face
    k = s / ((bx - ax) ** 2 + (by - ay) ** 2) ** .5
    return (ax + (bx - ax) * k, ay + (by - ay) * k)


def length(face):
    (ax, ay), (bx, by) = face
    return ((bx - ax) ** 2 + (by - ay) ** 2) ** .5


def paint(m, face, s, wide, low, high, color, out, arch=0):
    m.panel(along(face, s - wide / 2), along(face, s + wide / 2), low, high, color, out, arch)


def storeys(m, face, bays, piers, door=None):
    """Base, belt, stripes, piers and windows of one street face."""
    n = length(face)
    paint(m, face, n / 2, n, -1, 1.5, BASE, .15)
    paint(m, face, n / 2, n, 6.15, 6.65, BAND, .45)
    paint(m, face, n / 2, n, 9.55, 9.85, BAND, .45)
    for low, high in STRIPES:
        paint(m, face, n / 2, n, low, high, STRIPE, .15)
    for s in piers:
        paint(m, face, s, .7, 1.5, 6.15, PIER, .15)
        paint(m, face, s, .8, -1, 1.5, BASE, .3)
        z = 6.65
        for low, high in STRIPES:
            paint(m, face, s, .6, z, low, PIER, .3)
            paint(m, face, s, .6, low, high, STRIPE, .3)
            z = high
        paint(m, face, s, .6, z, 9.55, PIER, .3)
    for i, (s, wide) in enumerate(bays):
        paint(m, face, s, 1.55, 6.7, 9.45, FRAME, .3, .77)
        paint(m, face, s, 1.25, 6.85, 9.3, UPPER, .45, .62)
        paint(m, face, s, 1.25, 8.0, 8.12, FRAME, .6)
        if i == door:
            paint(m, face, s, wide, -.5, 5.25, FRAME, .3, .4)
            paint(m, face, s, wide - .4, .1, 2.8, GLASS, .45)
            paint(m, face, s, .12, .1, 2.8, FRAME, .6)
            paint(m, face, s, wide - .4, 3.15, 5.0, GLASS, .45, .3)
        else:
            paint(m, face, s, wide, 1.7, 5.25, FRAME, .15, .4)
            paint(m, face, s, wide - .35, 1.9, 5.05, GLASS, .3, .3)
            paint(m, face, s, wide - .35, 3.9, 4.05, FRAME, .45)


def letter(m, ch, x, z, y, side):
    """A block letter, its lower left corner as seen from its side of the sign."""
    # 48 cm tall, with 11 cm bars and gaps that survive rounding to 10 cm
    bars = {"T": [(0, .37, .44, .11), (.165, 0, .11, .48)],
            "H": [(0, 0, .11, .48), (.33, 0, .11, .48), (.11, .185, .22, .11)],
            "E": [(0, 0, .11, .48), (.11, 0, .33, .11), (.11, .185, .24, .11), (.11, .37, .33, .11)],
            "S": [(0, 0, .44, .11), (.33, .11, .11, .075), (0, .185, .44, .11), (0, .295, .11, .075), (0, .37, .44, .11)],
            "A": [(0, 0, .11, .48), (.33, 0, .11, .48), (.11, .37, .22, .11), (.11, .17, .22, .11)],
            "R": [(0, 0, .11, .48), (.11, .37, .33, .11), (.33, .25, .11, .12), (.11, .17, .24, .11), (.27, 0, .14, .17)]}
    for u, v, w, h in bars[ch]:
        # from behind, right is toward -x
        cx = x + side * (u + w / 2 - .22)
        m.box(cx, y, w, .16, z + v, z + v + h, LIT)


def draw(m, plain):
    m.prism(OUTLINE, -1, 9.75, WALL, "e6dfdd")
    inner = [(12.2, 5.75), (-11.3, 5.75), (-11.8, -3.65), (-9.45, -5.9), (11.2, -5.6)]
    rings = (OUTLINE, inner)
    # the parapet stands around a lower roof
    for i in range(len(OUTLINE)):
        j = (i + 1) % len(OUTLINE)
        a, b, c, d = rings[0][i], rings[0][j], rings[1][j], rings[1][i]
        m.prism([a, b, c, d], 9.75, 12.1, RED)
    m.prism(inner, 9.75, 10.9, "e6dfdd")

    front = length(FRONT)
    step = (front - .7) / 6
    bays = [(.35 + step * (i + .5), 2.15) for i in range(6)]
    piers = [.35 + step * i for i in range(7)]
    left = length(LEFT)
    third = (left - .7) / 3
    side = [(.35 + third * (i + .5), 2.2) for i in range(3)]
    cut = length(CUT) / 2

    if plain:
        for face in (FRONT, CUT, LEFT):
            paint(m, face, length(face) / 2, length(face), 6.15, 6.65, BAND, .15)
            paint(m, face, length(face) / 2, length(face), -1, 1.5, BASE, .15)
        for face, group in ((FRONT, bays), (LEFT, side), (CUT, [(cut, 2.0)])):
            for s, wide in group:
                paint(m, face, s, 1.4, 6.8, 9.4, UPPER, .15, .7)
                paint(m, face, s, wide - .2, 1.8, 5.4, GLASS, .15)
        m.box(-12.75, -3.0, .9, .25, 3.6, 8.1, BAND)
        return

    storeys(m, FRONT, bays, piers, door=3)
    storeys(m, LEFT, side, [.35 + third * i for i in range(4)], door=0)

    # the cut corner: one arched window over the red framed entrance
    storeys(m, CUT, [], [.25, 2 * cut - .25])
    paint(m, CUT, cut, 1.75, 6.7, 9.5, FRAME, .3, .87)
    paint(m, CUT, cut, 1.45, 6.85, 9.35, UPPER, .45, .72)
    paint(m, CUT, cut, 1.45, 8.0, 8.12, FRAME, .6)
    paint(m, CUT, cut, 2.9, -1, 3.9, DOOR, .45)
    paint(m, CUT, cut, 2.1, 3.9, 5.5, FRAME, .3, .6)
    paint(m, CUT, cut, 1.8, 4.0, 5.3, GLASS, .45, .5)
    paint(m, CUT, cut, 1.8, 2.85, 3.75, GLASS, .6)
    for s in (-.48, .48):
        paint(m, CUT, cut + s, .65, 1.35, 2.55, GLASS, .6)
        paint(m, CUT, cut + s, .65, .25, 1.05, GOLD, .6)
        paint(m, CUT, cut + s, .45, .36, .94, DOOR, .75)
    paint(m, CUT, cut, .11, .1, 2.65, FRAME, .6)

    # THE STAR, an upright sign out from the Park Street side beside the corner
    m.box(-12.75, -3.0, .95, .26, 3.7, 8.2, BAND)
    m.box(-12.15, -3.0, .5, .12, 7.5, 7.65, FRAME)
    m.box(-12.15, -3.0, .5, .12, 3.9, 4.05, FRAME)
    for side_, y in ((1, -3.2), (-1, -2.8)):
        for ch, z in zip("THESTAR", (7.55, 6.98, 6.41, 5.6, 5.03, 4.46, 3.89)):
            letter(m, ch, -12.75, z, y, side_)
