"""Pale gray wooden corner building on Park Street: shops below, one storey above.

What people know it by: the brown hipped roof with deep eaves on dark brackets, the small red awnings over the upper windows (four on Park
Street, three on the side street), the long striped red awning around the ground floor, the cream hot dog sign at the corner and the dark
blade sign. Park Street is at -y and the side street at -x. The back is a clapboard gable over the neighbor's roof."""
import math
from landmarks.kit import Wall

PLACE = (-122.242941, 37.764397)
TURN = 62.4
SITE = [(-6.6, -9.4), (5.4, -10), (5.4, 7.5), (-6.6, 7.5)]
SLANT = (-.1, -7.7, 6)  # Park Street isn't square to the side street

W, E, S, N = -4.2, 4.05, -7.7, 6
OUTLINE = [(W, S), (E, S), (E, 6.8), (W, 6.9)]
EAVES, CREST, HIP = 8.3, 10.45, -4.7
OVER, RAKE = .6, .35

GRAY, LAP, FRIEZE, TRIM, BRACKET = "c5cad0", "b2b8bf", "8d949b", "e6e4e0", "4b5255"
ROOF, GUTTER, BRICK, FLAT = "a08f80", "5f5751", "c08f74", "bfb59f"
RED, CANOPY, RIB, UNDER = "8e323c", "7c313c", "6a2b35", "55303a"
GLASS, BASE, BLOCKS, DARK = "19394e", "666b6f", "97a5a6", "3d4145"
CREAM, INK, ORANGE = "efe4c2", "4a3f38", "d2603f"


def roof(m):
    mid = (W + E) / 2
    x0, x1, y0, y1 = W - OVER, E + OVER, S - OVER, N + RAKE
    a, b = (mid, HIP, CREST), (mid, y1, CREST)
    fl, fr, br, bl = ((*p, EAVES) for p in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)))
    m.face([bl, fl, a, b], ROOF)
    m.face([fl, fr, a], ROOF)
    m.face([fr, br, b, a], ROOF)
    # The gutter and the white board below it, along three sides.
    for d, low, high, color in ((0, 8.12, EAVES, GUTTER), (.16, 7.92, 8.12, TRIM)):
        p, q, r = x0 + d, x1 - d, y0 + d
        u, v, w, t = W + .1, E - .1, S + .1, N - .05
        m.prism([(p, r), (q, r), (q, t), (v, t), (v, w), (u, w), (u, t), (p, t)], low, high, color)
        for under in ([(p, r), (q, r), (q, w), (p, w)], [(p, w), (u, w), (u, t), (p, t)], [(v, w), (q, w), (q, t), (v, t)]):
            m.face([(*c, low) for c in under[::-1]], color)
    # The gable at the back, with its white edge boards.
    m.face([(E, N, 8), (W, N, 8), (W, N, 8.55), (mid, N, CREST - .03), (E, N, 8.55)], GRAY)
    for p, q in ((br, b), (b, bl)):
        low = [(x, y, z - .3) for x, y, z in (p, q)]
        m.face([low[0], low[1], q, p], TRIM)
        back = [(x, N, z) for x, y, z in low]
        m.face([back[0], back[1], low[1], low[0]], TRIM)
    low = EAVES - .3
    m.face([(x1, N, low), (x1, y1, low), (x1, y1, EAVES), (x1, N, EAVES)], TRIM)
    m.face([(x0, y1, low), (x0, N, low), (x0, N, EAVES), (x0, y1, EAVES)], TRIM)
    m.box(-3.05, 1, .7, .7, 8.5, 9.9, BRICK)


def window(w, x, plain, awning=True, low=5.2, high=7.15, layer=1):
    """A sash window in a white frame, under a cap and a small red awning."""
    if plain:
        w.flat(x - .45, x + .45, low, high, GLASS)
    else:
        w.flat(x - .63, x + .63, low - .1, high + .05, TRIM, layer)
        w.flat(x - .43, x + .43, low + .05, high - .05, GLASS, layer + 1)
        w.flat(x - .43, x + .43, 6.08, 6.18, BRACKET, layer + 2)
        w.block(x - .72, x + .72, low - .2, low - .08, .3, TRIM)
        w.block(x - .74, x + .74, 7.2, 7.32, .3, TRIM)
    if awning:
        w.tiles(dict(out=.85, color=RED), x - .64, x + .64, 6.55, 7.2, plain)


def frieze(w, between, plain):
    w.flat(0, w.long, 7.55, 7.95, FRIEZE)
    if plain:
        return
    w.block(0, w.long, 7.42, 7.57, .3, TRIM)
    gap = (w.long - .8) / (between + 1)
    for x in [.14, .52, w.long - .52, w.long - .14] + [.4 + gap * k for k in range(1, between + 1)]:
        w.block(x - .09, x + .09, 7.3, 7.95, .48, BRACKET)


def siding(w, x0, x1, gap=None):
    """The shadow lines of wide boards, left out at a window."""
    for k in range(6):
        z = 5.05 + .42 * k
        for a, b in ((x0, gap[0]), (gap[1], x1)):
            w.flat(a, b, z, z + .1, LAP)


def canopy(m, plain):
    """The red awning around the corner, in ribs of two reds."""
    out, low, high = 1.2, 2.65, 3.35
    x, y = W - out, S - out
    runs = [((x, y), (E, y), (W, S), (E, S), 20), ((x, N), (x, y), (W, N), (W, S), 30)]
    for a, b, c, d, n in runs:
        n = 1 if plain else n
        on = lambda p, q, k: [p[i] + (q[i] - p[i]) * k / n for i in (0, 1)]
        for k in range(n):
            color = RIB if k % 2 else CANOPY
            p, q, r, s = on(a, b, k), on(a, b, k + 1), on(c, d, k + 1), on(c, d, k)
            m.face([(*p, low), (*q, low), (*r, high), (*s, high)], color)
            m.face([(*p, low - .22), (*q, low - .22), (*q, low), (*p, low)], color)
        m.face([(*c, low), (*d, low), (*b, low), (*a, low)], UNDER)
    m.face([(E, y, low - .22), (E, S, low - .22), (E, S, high), (E, y, low)], CANOPY)
    m.face([(W, N, low - .22), (x, N, low - .22), (x, N, low), (W, N, high)], CANOPY)


def board(m, x, y, way, start, long, z0, z1, color, thick=.3):
    """A box sign standing out from (x, y) toward `way` in degrees, and the walls that are its two faces."""
    c, s = math.cos(math.radians(way)), math.sin(math.radians(way))
    a, b = (x + c * start, y + s * start), (x + c * (start + long), y + s * (start + long))
    m.prism(m.corners((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, long, thick, way), z0, z1, color)
    m.face([(*p, z0) for p in m.corners((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, long, thick, way)[::-1]], color)
    k = thick / 2
    return (Wall(m, (a[0] + s * k, a[1] - c * k), (b[0] + s * k, b[1] - c * k)),
            Wall(m, (b[0] - s * k, b[1] + c * k), (a[0] - s * k, a[1] + c * k)))


def signs(m, plain):
    # The hot dog stand's sign. Its whole name is too small for the map, so it has the last word.
    for w in board(m, W, S, 202, .2, 1.85, 4, 5.4, CREAM):
        if not plain:
            for x, letter in ((.1, "P"), (.69, "U"), (1.28, "P")):  # wider gaps than the kit's letters have at this size
                bars = [(0, .15, 0, .76), (.32, .47, 0, .76), (0, .47, 0, .15)] if letter == "U" else \
                    [(0, .15, 0, .76), (.32, .47, .3, .76), (0, .47, .61, .76), (0, .47, .3, .45)]
                for a, b, low, high in bars:
                    w.flat(x + a, x + b, 4.54 + low, 4.54 + high, INK)
            w.flat(.15, .95, 4.12, 4.42, INK)
            w.flat(1.05, 1.7, 4.12, 4.42, ORANGE)
    # The dark blade on Park Street, its script drawn as a cream band.
    for w in board(m, 1.3, S, 270, .15, 1.2, 3.7, 4.7, DARK, .25):
        if not plain:
            m.face([w.at(.12, 4.2, .15), w.at(.6, 3.84, .15), w.at(1.08, 4.2, .15), w.at(.6, 4.56, .15)], CREAM)


def draw(m, plain):
    m.prism([(W, S), (E, S), (E, N), (W, N)], -1, 8.2, GRAY)
    m.prism([(W, N - .1), (E, N - .1), (E, 6.8), (W, 6.9)], -1, 4.8, GRAY, FLAT)  # closes the strip to the next building
    roof(m)
    canopy(m, plain)
    signs(m, plain)

    park, side = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    east, back = Wall(m, (E, S), (E, N)), Wall(m, (E, N), (W, N))
    for x in (1.35, 3.25, 5.15, 7.05):
        window(park, x, plain)
    for x in (2.6, 6.7, 10.9):
        window(side, x, plain)
    window(east, 7.9, plain, False)
    window(back, 2, plain, False)
    frieze(park, 3, plain)
    frieze(side, 5, plain)
    frieze(east, 5, plain)

    if plain:
        park.flat(.3, 8, .8, 2.6, GLASS)
        side.flat(2.2, 13.2, .8, 2.6, GLASS)
        return
    siding(east, .1, east.long - .1, (7.1, 8.7))
    siding(back, .1, back.long - .1, (1.2, 2.8))
    park.flat(2.4, 2.95, 3.7, 4.05, DARK)  # a vent
    side.flat(5.1, 5.4, 3.7, 4.05, DARK)
    # Under the awning: the hot dog counter at the corner, then the bar, with its door set in dark glass.
    park.shop(dict(frame=BASE, n=1, door=[0]), .2, 1.3, 0, 2.7, plain)
    park.shop(dict(frame=BASE, n=1, base=1.05), 1.3, 2.9, 0, 2.7, plain)
    park.shop(dict(frame=DARK, n=4, base=.9, door=[2]), 3.5, 8.1, 0, 2.7, plain)
    side.shop(dict(frame=BASE, n=1, door=[0]), .5, 1.6, 0, 2.7, plain)
    side.flat(2, 6.4, 0, 2.7, BASE)
    for x in (2.15, 4.3):  # glass blocks
        side.flat(x, x + 1.95, 1, 2.6, BLOCKS, 2)
    side.shop(dict(frame=BASE, n=4, base=.8), 6.8, 13.4, 0, 2.7, plain)
