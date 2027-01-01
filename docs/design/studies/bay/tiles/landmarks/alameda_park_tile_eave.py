"""White two-storey building with a tiled eave, a taqueria below.

Known by: the red tile eave on paired brackets; two wide upper windows in dark red frames; the green scalloped awning;
the pink and orange tiled ground floor with a navy base; the tall arched entry at the right; the yellow hanging sign.
Only the front and part of the left side are in the photos. The other sides are plain.
"""
import math

PLACE = (-122.241744, 37.765884)
TURN = 60.8
SITE = [(5.5, -12.6), (-5.5, -11.9), (-5.5, 12.5), (5.2, 12.5)]
MACHINES = [(-1.6, -2.0, 1.4, 1.6, 9.6, 10.2), (-0.2, 7.0, 4.4, 4.8, 9.6, 11.6), (1.4, -0.6, 0.7, 1.8, 9.6, 10.3)]
OUTLINE = [(4.0, -11.0), (3.7, 11.0), (-4.0, 11.0), (-4.0, -10.5)]
Y = -11.4  # the front wall, at x = 0
SLANT = (-.064, Y, 11.0)
L, R = -3.9, 3.85

WHITE, TRIM, SHADE = "dcd9d2", "ebe8e0", "c3bfb7"
FRAME, GLASS, CURTAIN = "74403a", "19455e", "969a98"
TILE, TILE_DARK = "bc6a4c", "9c503a"
PINK, ORANGE, NAVY, CREAM = "c09282", "c4844e", "343268", "ddd0a4"
GREEN, GREEN_DARK, DOOR = "25664f", "1c503e", "3a3436"


def draw(m, plain):
    def paint(x0, x1, z0, z1, color, out, arch=0):  # x0 and x1 are clipped to the front
        x0, x1 = max(x0, L), min(x1, R)
        m.panel((x0, Y), (x1, Y), z0, z1, color, out=out, arch=arch)

    def block(x0, x1, deep, z0, z1, color):  # stands out from the front wall
        m.box((x0 + x1) / 2, Y - deep / 2, x1 - x0, deep, z0, z1, color)

    middle = (L + R) / 2
    m.prism([(L, Y), (R, Y), (R, 11.0), (L, 11.0)], -1, 9.6, WHITE, "d4cdcb")
    # parapet, a little higher in the middle
    m.box(middle, Y + .2, R - L, .4, 9.6, 9.9, SHADE)
    m.box(middle, Y + .2, 4.4, .4, 9.9, 10.1, SHADE)

    # tile eave
    low, high, deep = 8.95, 9.65, .65
    m.face([(L, Y - deep, low), (R, Y - deep, low), (R, Y, high), (L, Y, high)], TILE)
    m.face([(L, Y, low), (R, Y, low), (R, Y - deep, low), (L, Y - deep, low)], SHADE)
    m.face([(L, Y - deep, low), (L, Y, high), (L, Y, low)], TILE_DARK)
    m.face([(R, Y - deep, low), (R, Y, low), (R, Y, high)], TILE_DARK)
    paint(L, R, 8.75, 8.95, TRIM, .18)

    # ground floor tiles
    paint(L, R, 0, 4.4, PINK, .15)
    paint(1.3, R, 0, 3.6, ORANGE, .3)
    # arched entry
    paint(1.55, 3.25, 0, 4.0, TRIM, .45, arch=.85)
    paint(1.7, 3.1, 0, 3.85, DOOR, .6, arch=.7)
    paint(1.9, 2.9, .15, 2.2, "33465c", .75)
    # shop front
    paint(-3.6, 1.25, .6, 2.9, FRAME, .3)
    for x0, x1 in ((-3.45, -2.05), (-.35, 1.1)):
        paint(x0, x1, .9, 2.75, "6e5648", .45)
        paint(x0, x1, .6, 1.05, CREAM, .6)
    paint(-1.9, -.5, 0, 2.75, DOOR, .45)
    paint(-1.23, -1.11, 0, 2.75, FRAME, .6)
    paint(-3.7, -1.9, 0, .6, NAVY, .75)
    paint(-.5, 1.4, 0, .6, NAVY, .75)
    paint(3.25, R, 0, .6, NAVY, .45)
    paint(-.05, .95, 1.5, 2.05, "3567d8", .75)  # neon OPEN

    if plain:
        paint(L + .15, 1.5, 2.4, 3.9, GREEN, .9)
        for x0 in (-3.35, .3):
            paint(x0, x0 + 2.4, 5.7, 7.8, FRAME, .15)
            paint(x0 + .15, x0 + 2.25, 5.85, 7.2, GLASS, .3)
        return

    # ridges of the tiles
    x = L + .2
    while x < R - .1:
        m.rod((x, Y - deep - .02, low + .06), (x, Y - .02, high + .05), .075, TILE_DARK, 4)
        x += .38

    # awning, sloping out to a scalloped edge
    a, b, out = L + .15, 1.5, .82
    m.face([(a, Y - out, 2.55), (b, Y - out, 2.55), (b, Y - .15, 3.95), (a, Y - .15, 3.95)], GREEN)
    m.face([(a, Y - .15, 2.55), (b, Y - .15, 2.55), (b, Y - out, 2.55), (a, Y - out, 2.55)], GREEN_DARK)
    m.face([(a, Y - out, 2.55), (a, Y - .15, 3.95), (a, Y - .15, 2.55)], GREEN_DARK)
    m.face([(b, Y - out, 2.55), (b, Y - .15, 2.55), (b, Y - .15, 3.95)], GREEN_DARK)
    m.face([(a, Y - out, 2.35), (b, Y - out, 2.35), (b, Y - out, 2.55), (a, Y - out, 2.55)], GREEN)
    n = 16
    w = (b - a) / n
    for i in range(n):
        m.face([(a + i * w, Y - out, 2.35), (a + (i + .5) * w, Y - out, 2.22), (a + (i + 1) * w, Y - out, 2.35)], GREEN)

    # upper windows: frame, three transoms over three panes
    for x0 in (-3.35, .3):
        x1 = x0 + 2.4
        block(x0 - .12, x1 + .12, .3, 5.55, 5.7, TRIM)
        paint(x0, x1, 5.7, 7.85, FRAME, .15)
        for s0, s1 in ((.12, .55), (.69, 1.71), (1.85, 2.28)):
            paint(x0 + s0, x0 + s1, 7.3, 7.72, CURTAIN, .3)
            paint(x0 + s0, x0 + s1, 5.84, 7.12, GLASS, .3)
        for s0, s1 in ((.12, .36), (2.04, 2.28)):
            paint(x0 + s0, x0 + s1, 5.84, 7.12, CURTAIN, .45)
        paint(x0 + 1.14, x0 + 1.26, 5.84, 7.12, CURTAIN, .45)
        # raised panel above
        paint(x0 + .25, x1 - .25, 8.1, 8.6, SHADE, .15)
        paint(x0 + .37, x1 - .37, 8.2, 8.5, TRIM, .3)

    # pilasters and the ledge over the shop
    for x0 in (L, R - .42):
        paint(x0, x0 + .42, 5.2, 8.2, TRIM, .18)
    block(L, .5, .22, 4.4, 4.55, SHADE)
    block(1.9, R, .22, 4.4, 4.55, SHADE)
    # brackets: one at each end, a pair between the windows
    for x in (L + .22, -.56, -.09, R - .22):
        block(x - .11, x + .11, .45, 8.5, 8.95, TRIM)
        block(x - .09, x + .09, .25, 8.05, 8.5, TRIM)
    paint(-.39, -.25, 6.6, 6.75, SHADE, .15)

    # hanging sign: ISLAND TAQUERIA in yellow with red sides and a picture
    block(.55, 1.85, .5, 4.2, 5.4, "e3c654")
    face = Y - .5
    for x0, x1, z0, z1, color, o in ((.55, .69, 4.2, 5.4, "b8483c", .15), (1.71, 1.85, 4.2, 5.4, "b8483c", .15),
                                      (.8, 1.6, 5.07, 5.23, "3f7a52", .15), (.8, 1.6, 4.55, 4.98, "7fb3c4", .15),
                                      (.8, 1.6, 4.3, 4.45, "b8483c", .15), (.92, 1.28, 4.65, 4.88, "5c8a4c", .3)):
        m.panel((x0, face), (x1, face), z0, z1, color, out=o)

    # small vents on the left side
    for y in (-8.0, -4.0, 0.0):
        m.panel((L, y + .25), (L, y - .25), 8.6, 8.85, "8c8a86", out=.15)
