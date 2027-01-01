"""Park Street block with Books Inc. and Tomatina: a long cream two-storey front.

What people know it by: the deep bracketed cornice along the whole front, square windows in the wings and round-headed ones in the
middle and at both ends, shopfronts in blue, orange and maroon between cream and yellow brick piers, the two shop names, and the side
wall under ivy. Behind the front stands a hall with a pitched roof. The front is on Park Street, at -y."""
import math

from landmarks.kit import GLASS, Wall

PLACE = (-122.243104, 37.763454)
TURN = 236.2
SITE = [(-20.3, 15.5), (7.0, 15.5), (7.0, 12.0), (20.7, 11.6), (20.6, -16.7), (-20.3, -16.7)]
MACHINES = [(16.9, -3.0, 0.8, 1.8, 9.7, 10.3), (12.3, -2.9, 1.2, 2.2, 9.7, 10.6), (-13.4, -3.6, 3.2, 1.2, 9.7, 10.3)]
OUTLINE = [(-19.1, 11.2), (-19.1, -15.1), (19.2, -15.1), (19.2, 5.3), (18, 5.3), (18, 10), (6.2, 10), (6.2, 11.2), (5.3, 11.2), (5.3, 15.1), (-17.1, 15.1), (-17.1, 11.2)]

WALL, TRIM, SILL, SASH = "d9cfab", "ece4cf", "8c967c", "a3a58f"
BLUE, TILE, ORANGE, MAROON, RUST, BRICK, STONE, DARK = "6f93b5", "4a68a8", "dd7650", "7a3a47", "a35c41", "d0a765", "a89c90", "4a4b4c"
SHADE, INK, WHITE, RED = "c9c2a6", "5a4638", "f1ece0", "cf3f3c"
ROOF, HALL, TILES = "cabfbf", "cfc5b0", "b9a59b"
IVY = ("4c6434", "42592d", "566f3b")
PANE, BLIND = "19455e", "a4aaa6"

L, R, F = -19.1, 19.2, -15.1  # the front's two ends and its line
PIERS = (-17.2, -11.1, -5.5, .15, 6, 11.6, 17)
BELT, EAVES, TOP = 5.3, 9.6, 10.35


def shop(w, a, b, color, foot, panes, lights, plain, pale=GLASS):
    """A wooden shopfront from a to b: panes over a low wall, and a row of small lights above. A pane is (from, to, kind)."""
    w.flat(a, b, 0, 4.5, color)
    if plain:
        w.flat(a + .2, b - .2, .6, 3.1, GLASS, 2)
        w.flat(a + .2, b - .2, 3.5, 4.35, pale, 2)
        return
    for u, v, kind in panes:
        low = .1 if kind == "door" else .6
        if kind == "white":
            w.flat(u, v, .1, 2.35, WHITE, 2)
            w.flat(u + .2, v - .2, .5, 2.15, GLASS, 3)
            w.flat(u, v, 2.5, 3.15, GLASS, 2)
            continue
        if kind != "door":
            w.flat(a, b if v > b - .3 else v, 0, .45, foot, 2) if u < a + .3 else w.flat(u, b, 0, .45, foot, 2)
        w.flat(u, v, low, 3.15, GLASS, 2)
        if kind == "door":
            w.flat((u + v) / 2 - .06, (u + v) / 2 + .06, low, 2.4, color, 3)
            w.flat(u, v, 2.4, 2.55, color, 3)
    wide = (b - a - .15) / lights
    for k in range(lights):
        w.flat(a + .15 + k * wide, a + (k + 1) * wide, 3.5, 4.35, pale, 2)


# Letters .48 wide and .8 tall from bars (left, right, low, high), no thinner than .16; each with its width.
SIDE, FAR = (0, .16, 0, .8), (.32, .48, 0, .8)
FOOT, MID, HEAD = (.16, .48, 0, .16), (.16, .32, .32, .48), (.16, .48, .64, .8)
TYPE = {
    "A": (.48, SIDE, FAR, MID, (.16, .32, .64, .8)), "B": (.48, SIDE, (.16, .4, 0, .16), (.16, .36, .32, .48), (.16, .4, .64, .8), (.32, .48, .1, .34), (.32, .48, .46, .7)),
    "C": (.48, SIDE, FOOT, HEAD), "I": (.16, SIDE), "K": (.48, SIDE, MID, (.32, .48, 0, .34), (.32, .48, .46, .8)), "M": (.72, SIDE, (.56, .72, 0, .8), (.28, .44, .24, .8), (.16, .56, .64, .8)),
    "N": (.62, SIDE, (.46, .62, 0, .8), (.16, .31, .42, .68), (.31, .46, .14, .42)), "O": (.48, SIDE, FAR, (.16, .32, 0, .16), (.16, .32, .64, .8)),
    "S": (.48, (0, .48, 0, .16), (0, .48, .32, .48), (0, .48, .64, .8), (0, .16, .48, .64), (.32, .48, .16, .32)), "T": (.48, (.16, .32, 0, .64), (0, .48, .64, .8)),
    " ": (.2,)}


def words(w, text, middle, low, color, layer):
    x = middle - sum(TYPE[c][0] + .15 for c in text) / 2 + .07
    for c in text:
        for a, b, z0, z1 in TYPE[c][1:]:
            w.flat(x + a, x + b, low + z0, low + z1, color, layer)
        x += TYPE[c][0] + .15


def shops(w, plain):
    s = lambda x: x - L
    w.flat(.36, s(-17.5), 0, 4.4, DARK)  # the door to the upper floor
    shop(w, s(-16.9), s(-11.4), BLUE, TILE, [(s(-16.7), s(-14.25), ""), (s(-14.05), s(-11.6), "")], 4, plain)
    shop(w, s(-10.8), s(-5.8), BLUE, TILE, [(s(-10.6), s(-8.4), "door"), (s(-8.2), s(-6), "")], 4, plain)
    shop(w, s(-5.2), s(-.1), ORANGE, DARK, [(s(-5), s(-3.95), "white"), (s(-3.75), s(-3.3), ""), (s(-3.1), s(-.3), "")], 4, plain)
    shop(w, s(.4), s(5.7), MAROON, STONE, [(s(.6), s(2.5), ""), (s(2.7), s(5.5), "")], 4, plain, SHADE)
    shop(w, s(6.3), s(11.3), MAROON, STONE, [(s(6.5), s(8.4), ""), (s(8.6), s(9.9), "door"), (s(10.1), s(11.1), "")], 4, plain, SHADE)
    shop(w, s(11.9), s(16.7), MAROON, STONE, [(s(12.1), s(14.2), ""), (s(14.4), s(16.5), "")], 3, plain, SHADE)
    w.flat(s(17.3), s(18.9), 0, 5.2, DARK)
    w.flat(s(17.5), s(18.75), .6, 3.1, GLASS, 2)
    w.flat(s(17.5), s(18.75), 3.5, 4.5, GLASS, 2)
    for a, b in ((.4, 5.7), (6.3, 11.3), (11.9, 16.7)):
        w.flat(s(a), s(b), 4.5, BELT, RUST)
    for x in PIERS:
        w.block(s(x) - .3, s(x) + .3, -1, BELT, .4, TRIM if x < 0 else BRICK)
    w.block(.16, .36, -1, BELT, .4, TRIM)
    for text, a, b, ink, layer in (("BOOKS INC", -16.9, -11.4, INK, 1), ("TOMATINA", 6.3, 11.3, WHITE, 2)):
        if plain:
            w.flat(s(a) + .6, s(b) - .6, 4.75, 5.1, ink, layer)
        else:
            words(w, text, s((a + b) / 2), 4.49, ink, layer)


def upstairs(w, plain):
    s = lambda x: x - L
    for side in (-1, 1):
        for k in range(6):
            x = s(side * (7 + 1.82 * k))
            w.flat(x - .74, x + .74, 6.4, 8.3, PANE if plain else SASH, 1)
            if plain:
                continue
            w.flat(x - .62, x + .62, 6.52, 7.36, PANE, 2)
            w.flat(x - .62, x + .62, 7.36, 8.18, BLIND, 2)
            w.flat(x - .62, x + .62, 7.3, 7.42, SASH, 3)
            if k:
                w.block(x - side * .91 - .15, x - side * .91 + .15, 6.4, 8.35, .2, TRIM)
        if not plain:
            a, b = sorted((s(side * 6.25), s(side * 17.05)))
            w.block(a, b, 6.2, 6.4, .35, SILL)
            w.block(a, b, 8.35, 8.55, .2, TRIM)
    for x in (-18.15, -4.6, -2.15, .1, 2.3, 4.7, 18.1):  # the round-headed ones
        x = s(x)
        if not plain:
            w.flat(x - .82, x + .82, 6.4, 8.45, TRIM, 1, .82)
            w.block(x - .8, x + .8, 6.2, 6.4, .35, SILL)
        if plain:
            w.flat(x - .6, x + .6, 6.4, 8.22, PANE, 1, .6)
        else:
            w.flat(x - .6, x + .6, 6.4, 7.36, PANE, 2)
            w.flat(x - .6, x + .6, 7.36, 8.22, BLIND, 2, .6)
            w.flat(x - .6, x + .6, 7.3, 7.42, SASH, 3)
    for x in (-17.15, -5.95, -3.38, 3.52, 5.95, 17.1):
        w.block(s(x) - .24, s(x) + .24, BELT, 8.9, .3, TRIM)
        if not plain:
            w.block(s(x) - .36, s(x) + .36, 8.5, 8.9, .45, TRIM)
            w.block(s(x) - .36, s(x) + .36, TOP, TOP + .2, .1, TRIM)
    w.block(0, w.long, BELT, BELT + .25, .5, TRIM)
    w.block(0, w.long, 8.9, 9.08, .5, TRIM)
    w.block(0, w.long, EAVES, EAVES + .35, .95, TRIM)
    if not plain:
        n = 44
        for k in range(n):
            x = .3 + (w.long - .6) * k / (n - 1)
            w.block(x - .13, x + .13, 9.25, EAVES, .75, TRIM)


def ivy(m, plain):
    """The side wall's ivy, a lumpy sheet that hangs over the top and round the corner."""
    end, top = 5.6, 10.6
    if plain:
        m.box(19.3, (F + end) / 2, .5, end - F, -1, top, IVY[0])
    else:
        n, r = 16, 8
        lump = lambda i, k: .32 + .13 * math.sin(i * 2.3 + k * 1.1) + .1 * math.sin(i * 1.1 - k * 2.9)
        high = lambda i, k: -1 + (top + 1 + .25 * math.sin(i * 2.1)) * k / r
        y = lambda i: F - .3 + (end - F + .3) * i / n
        p = lambda i, k: (R + lump(i, k), y(i), high(i, k))
        for i in range(n):
            for k in range(r):
                color = IVY[(i * 5 + k * 3 + i * k) % 3]
                m.face([p(i, k), p(i + 1, k), p(i + 1, k + 1)], color)
                m.face([p(i, k), p(i + 1, k + 1), p(i, k + 1)], color)
            m.face([p(i, r), p(i + 1, r), (R - .6, y(i + 1), 10.1), (R - .6, y(i), 10.1)], IVY[i % 3])
        for k in range(r):  # round the corner and at the far end
            m.face([(R - .3, y(0), high(0, k)), p(0, k), p(0, k + 1), (R - .3, y(0), high(0, k + 1))], IVY[k % 3])
            m.face([p(n, k), (R - .1, end, high(n, k)), (R - .1, end, high(n, k + 1)), p(n, k + 1)], IVY[k % 3])
    for x, y, wide, low, mid, high in ((18.9, -15.4, 1, 8.9, 10.1, 11.4), (17.7, -15.7, .65, 9.4, 10.1, 10.8), (19.1, -13.6, .7, 9.6, 10.5, 11)):
        m.taper(x, y, wide * .45, wide, low, mid, IVY[1], 7)
        m.taper(x, y, wide, wide * .3, mid, high, IVY[2], 7, top=IVY[0])


def disc(m):
    """The restaurant's round sign, out from the brick pier."""
    def ring(x, r):
        return [(x, F - 1 + r * math.cos(math.pi * k / 6), 3.5 + r * math.sin(math.pi * k / 6)) for k in range(12)]
    m.loft(ring(5.85, .6), ring(6.15, .6), DARK)
    m.face(ring(6.15, .6), DARK)
    m.face(ring(5.85, .6)[::-1], DARK)
    m.face(ring(6.32, .36), RED)
    m.face(ring(5.68, .36)[::-1], RED)


def draw(m, plain):
    # The front range, with light wells between it and the hall behind, and the wing at the right.
    m.prism([(L, F), (R, F), (R, 5.3), (6.2, 5.3), (6.2, -.6), (4, -.6), (4, -3.3), (-11, -3.3), (-11, -.6), (L, -.6)], -1, 9.7, WALL, ROOF)
    m.box(-3.5, -1.95, 15, 2.7, -1, 5.7, WALL, ROOF)
    m.box((L + R) / 2, F + .2, R - L, .4, 9.5, TOP, WALL, TRIM)
    m.box(R - .2, (F + 5.3) / 2, .4, 5.3 - F, 9.5, 10.25, WALL, TRIM)
    m.box(5.7, -9, .35, 11.4, 9.5, 10.25, WALL, TRIM)
    # The hall and the low parts at the back. No photo shows their walls, so they are plain.
    m.gable((L + 6.4) / 2, 5.3, 6.4 - L, 11.8, -1, 11.3, 14.9, HALL, TILES, along="x", over=0)
    m.box(-5.9, 13.1, 22.4, 4, -1, 5.3, HALL, ROOF)
    m.box(11.95, 7.5, 12.1, 5, -1, 3.9, HALL, ROOF)

    w = Wall(m, (L, F), (R, F))
    shops(w, plain)
    upstairs(w, plain)
    ivy(m, plain)
    disc(m)
