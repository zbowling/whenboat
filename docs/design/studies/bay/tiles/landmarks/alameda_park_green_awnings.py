"""Shops beside the columns building: two floors, flat front.
Known by: a gray stucco front with a pale upper panel; four wide windows under small green awnings; a lit door with a black
fire escape between them; one long black awning with white and red names; speckled granite piers; a white brick left side.
The back and the right side are not seen in any photo and stay plain."""
import math

PLACE = (-122.241391, 37.765551)
TURN = 236.3
SITE = [(9.6, 14.1), (9.6, -14.1), (-9.6, -14.1), (-9.6, 14.1)]
MACHINES = [(5.2, 1.3, 1.9, 6.4, 8.4, 9.3), (0.5, 8.0, 2.5, 1.8, 8.4, 9.1), (-2.9, 8.2, 2.5, 1.8, 8.4, 9.1), (-1.3, 1.7, 1.1, 1.4, 8.4, 9.0), (0.6, -4.4, 2.8, 1.8, 8.4, 9.3), (-2.6, -4.4, 2.5, 1.9, 8.4, 9.3)]
OUTLINE = [(8.1, 12.6), (-8.15, 12.6), (-8.15, -11.1), (8.1, -11.1)]

L, R, F, B = -8.15, 8.1, -11.1, 12.6
GRAY, PALE, ROOF, SIDE = "969da1", "d2d3d0", "d4cdcb", "d6d4cf"
AWN, GREEN, TRIM, GLASS = "2e3033", "2f6b4c", "e4e4e0", "19394e"
GRANITE, SPECK, BRICK, TEAL, IRON = "b4b4b2", "75777a", "83584b", "4c8b99", "3a3d40"

FONT = {"A": "111101111101101", "B": "110101111101111", "L": "100100100100111", "P": "111101111100100",
        "R": "111101110101101", "K": "101110100110101", "M": "1000111011101011000110001", "E": "111100110100111",
        "D": "110101101101110", "T": "111010010010010", "C": "111100100100111", "O": "111101101101111",
        "F": "111100110100100", "I": "111010010010111", "N": "111101101101101"}


def X(x):
    """From a place measured in the photos to its place on the map's lot, which is a little wider."""
    return 1.04 * x + .3


def draw(m, plain):
    def on(x0, x1, z0, z1, color, out=.15, y=F):
        m.panel((X(x0), y), (X(x1), y), z0, z1, color, out)

    # body, with the parapet above the roof deck
    walls = (((L, F), (R, F), GRAY), ((R, F), (R, B), GRAY), ((R, B), (L, B), GRAY), ((L, B), (L, F), SIDE))
    for a, b, c in walls:  # the left side is painted white brick
        m.face([(*a, -1), (*b, -1), (*b, 8.4), (*a, 8.4)], c)
    m.face([(L, F, 8.4), (R, F, 8.4), (R, B, 8.4), (L, B, 8.4)], ROOF)
    for y in (F + .15, B - .15):
        m.box((L + R) / 2, y, R - L - .6, .3, 8.4, 9.0, GRAY)
    m.box(L + .15, (F + B) / 2, .3, B - F, 8.4, 9.0, SIDE)
    m.box(R - .15, (F + B) / 2, .3, B - F, 8.4, 9.0, GRAY)
    for y in (-9.0, -3.0):  # stubs along its top
        m.box(L + .3, y, .5, .7, 9.0, 9.45, SIDE)

    # upper floor
    on(-7.7, 6.9, 4.6, 7.4, PALE)
    windows = [(-7.1, -4.4), (-3.8, -1.3), (.8, 3.4), (4.0, 6.7)]
    for a, b in windows:
        if not plain:
            on(a, b, 5.25, 6.65, TRIM, .3)
            w = (b - a - .2) / 3
            for i in range(3):
                on(a + .1 + i * w + .04, a + .1 + (i + 1) * w - .04, 5.35, 6.55, GLASS, .45)
        else:
            on(a, b, 5.3, 6.6, GLASS, .3)
        # a small green awning: sloped top, short hanging edge
        y1, y0, a, b = F - .75, F - .15, X(a), X(b)
        m.face([(a - .15, y1, 6.75), (b + .15, y1, 6.75), (b + .15, y0, 7.25), (a - .15, y0, 7.25)], GREEN)
        m.face([(a - .15, y1, 6.45), (b + .15, y1, 6.45), (b + .15, y1, 6.75), (a - .15, y1, 6.75)], GREEN)
        m.face([(a - .15, y0, 7.25), (a - .15, y0, 6.75), (a - .15, y1, 6.75)], GREEN)
        m.face([(b + .15, y0, 6.75), (b + .15, y0, 7.25), (b + .15, y1, 6.75)], GREEN)
    # the lit door
    on(-.65, .3, 4.65, 6.75, TRIM, .3)
    on(-.5, .15, 4.75, 6.6, "d9b978", .45)

    # the long black awning: front band for the names, slope back to the wall
    a, b, y1 = X(-6.9), X(6.3), F - .95
    m.face([(a, y1, 3.45), (b, y1, 3.45), (b, F, 4.15), (a, F, 4.15)], AWN)
    m.face([(a, y1, 2.5), (b, y1, 2.5), (b, y1, 3.45), (a, y1, 3.45)], AWN)
    m.face([(a, F, 4.15), (a, F, 2.5), (a, y1, 2.5), (a, y1, 3.45)], AWN)
    m.face([(b, F, 2.5), (b, F, 4.15), (b, y1, 3.45), (b, y1, 2.5)], AWN)

    # granite piers
    for a, b in ((-8.1, -6.9), (-.9, .25), (6.0, 7.05)):
        on(a, b, -1, 3.4, GRANITE)
        if not plain:
            for k in range(16):
                x = a + .12 + (k * .37) % (b - a - .4)
                z = .15 + k * .19
                on(x, x + .18, z, z + .14, SPECK if k % 3 else TRIM, .3)
    # ground floor, left: brick, a door, dark windows and the blue painted panel
    on(-6.9, -.9, -1, 2.5, BRICK)
    on(-6.5, -5.4, 0, 2.4, "53585c", .3)
    on(-4.4, -2.7, .8, 2.35, GLASS, .3)
    on(-2.5, -1.0, 0, 2.35, TEAL, .3)
    # ground floor, right: the taqueria's glass front
    on(.25, 6.0, -1, 2.5, IRON)
    for a, b in ((.4, 1.45), (1.6, 2.65), (3.65, 4.75), (4.9, 5.9)):
        on(a, b, .25, 2.35, GLASS, .3)
    on(2.8, 3.5, 1.0, 2.1, TRIM, .3)
    if plain:
        return

    def word(text, x, color, cw, ch=.135):
        y = y1 - .15
        for letter in text:
            bits = FONT[letter]
            wide = len(bits) // 5
            for r in range(5):
                c = 0
                while c < wide:  # each run of cells in a row is one bar
                    if bits[r * wide + c] == "1":
                        d = c
                        while d < wide and bits[r * wide + d] == "1":
                            d += 1
                        m.face([(x + c * cw, y, 3.32 - (r + 1) * ch), (x + d * cw, y, 3.32 - (r + 1) * ch),
                                (x + d * cw, y, 3.32 - r * ch), (x + c * cw, y, 3.32 - r * ch)], color)
                        c = d
                    else:
                        c += 1
            x += cw * (wide + 1)

    y1 = F - .95
    word("BALLPARK", -6.75, TRIM, .124)
    word("ALAMEDA", -2.35, TRIM, .124)
    word("TACO", 1.75, TRIM, .124)
    word("FINO", 4.65, "d4606a", .124)
    # the round red mark between the two words
    for r, color, out in ((.36, "b8404c", .15), (.18, TRIM, .3)):
        m.face([(4.13 + r * math.cos(k * math.pi / 4), y1 - out, 2.98 + r * math.sin(k * math.pi / 4)) for k in range(8)], color)

    # the fire escape under the door
    y0, y1 = F - .15, F - 1.0
    m.box(X(-.15), (y0 + y1) / 2, 1.9, y0 - y1, 4.5, 4.65, IRON)
    for x in (-1.05, -.6, -.15, .3, .75):
        m.rod((X(x), y1 + .06, 4.65), (X(x), y1 + .06, 5.65), .06, IRON, 4)
    m.rod((X(-1.1), y1 + .06, 5.65), (X(.8), y1 + .06, 5.65), .07, IRON, 4)
    for x in (-1.05, .75):
        m.rod((X(x), y1 + .06, 5.65), (X(x), y0, 5.65), .06, IRON, 4)
