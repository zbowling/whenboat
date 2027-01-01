"""Leña on Central Avenue, a tan clapboard house behind a one-storey dining room.

What people know it by: the low front with its brick foot and six gridded windows in a brown frame, the dark wooden sign, the house
rising behind it with a clipped gable, a wide brown band under the eaves and small hoods over its windows, and the long low kitchen
at the back. The front is on Central Avenue, at -y. The back and most of the right side show in no photo and stay plain."""
import math

from landmarks.kit import Wall

PLACE = (-122.241397, 37.763895)
TURN = 326.4
SITE = [(-6.8, -12.2), (-7.4, 18.4), (3.4, 18.4), (3.4, 11.4), (5, 11.4), (5, 9.4), (7.9, 9.4), (7.9, -17.2), (-2.4, -18.7), (-3.4, -18.7), (-3.4, -15.1), (-6.0, -15.1)]
MACHINES = [(2.0, -12.9, 2.6, 1.4, 4.6, 5.6), (1.1, 4.0, 6.2, 2.8, 8.7, 9.8)]
MACHINES: list = [(2.0, -12.9, 2.6, 1.4, 4.6, 5.6)]  # the scan's other one is the rear roof's ridge
OUTLINE = [(1.5, 6.3), (1.5, 16.9), (-5.9, 16.9), (-5.9, -3.2), (-5.3, -3.2), (-5.3, -10.7), (-4.5, -10.7), (-4.5, -13.6), (-1.9, -13.6), (-1.9, -16.9), (5.9, -15.7), (5.9, 6.3)]

SIDING, KITCHEN, TRIM, GABLE = "c8b594", "ccb49a", "604a3c", "4d3d33"
BRICK, SHINGLE, FLAT = "a8604d", "85898c", "d4d4d4"
BLIND, BAR, SASH, GLASS = "e9e2d2", "948873", "e8e3d8", "19455e"
BOARD, PLANK, LETTER = "4b3a30", "a88259", "ece6da"

W, E, S, N = -3.8, 3.8, -10.1, 1.2  # the house's walls
EAVES, CREST = 9.5, 11.2
FRONT = (-1.5, -17.5), (7.2, -16.6)  # the dining room's front follows the street
LOW = 4.6  # its roof, behind a parapet


def window(w, a, b, low, high, plain, panes=1):
    """A brown frame, a white sash and dark glass, with a bar halfway up."""
    if plain:
        return w.flat(a, b, low, high, GLASS)
    w.flat(a - .15, b + .15, low - .15, high + .15, TRIM, 1)
    wide = (b - a) / panes
    for k in range(panes):
        p, q = a + k * wide + (.08 if k else 0), a + (k + 1) * wide - (.08 if k < panes - 1 else 0)
        w.flat(p, q, low, high, GLASS, 2)
        w.flat(p, q, (low + high) / 2 - .07, (low + high) / 2 + .07, SASH, 3)


def hood(w, a, b, low):
    w.tiles({"color": TRIM, "out": .55}, a, b, low, low + .28, False)


def band(w, a, b, low, n):
    """The brown boards under the eaves, with brackets."""
    w.flat(a, b, low, 9.25, TRIM)
    for k in range(n):
        s = a + .15 + (b - a - .5) * k / max(1, n - 1)
        w.block(s, s + .2, low + .1, 9.25, .5, GABLE)


def sign(m, w):
    """Dark boards with a lighter plank at each end and the name in pale letters."""
    a, b, low, high = 2.1, 6.15, .95, 2.0
    w.block(a, b, low, high, .2, BOARD)
    for p, q in ((a, a + .75), (b - .75, b)):
        w.flat(p, q, 1.5, high, PLANK, out=.36)
    t, foot, tall = .16, 1.04, .7

    def bar(x0, x1, z0, z1):
        w.flat(x0, x1, z0, z1, LETTER, out=.38)

    def slant(x0, z0, x1, z1):
        """A stroke from a lower to an upper end, `t` wide across."""
        m.face([w.at(x0, z0, .38), w.at(x0 + 1.15 * t, z0, .38), w.at(x1 + 1.15 * t, z1, .38), w.at(x1, z1, .38)], LETTER)

    x, wide, top = 3.02, .48, foot + tall
    bar(x, x + t, foot, top)  # L
    bar(x + t, x + wide, foot, foot + t)
    x += .62
    bar(x, x + t, foot, top)  # E
    for z in (foot, foot + .27, top - t):
        bar(x + t, x + wide, z, z + t)
    x += .62
    bar(x, x + t, foot, top)  # Ñ
    bar(x + .44, x + .44 + t, foot, top)
    m.face([w.at(x + t, top - .24, .38), w.at(x + .44, foot, .38), w.at(x + .44, foot + .24, .38), w.at(x + t, top, .38)], LETTER)
    bar(x + .1, x + .5, top + .07, top + .07 + t)
    x += .74
    slant(x, foot, x + .2, top)  # A
    slant(x + .42, foot, x + .2, top)
    bar(x + .2, x + .42, foot + .15, foot + .31)


def dining(m, plain):
    (x0, y0), (x1, y1) = FRONT
    m.prism([(x0, y0), (x1, y1), (x1, -3.6), (x0, -3.6)], -1, LOW, SIDING, FLAT)
    m.prism([(-4.2, -13.4), (x0, -13.4), (x0, S), (-4.2, S)], -1, LOW, SIDING, FLAT)
    top = 4.95
    m.prism([(x0, y0), (x1, y1), (x1, y1 + .3), (x0, y0 + .3)], LOW - .1, top, SIDING)
    for a, b, back in ((x0, x0 + .3, -10.6), (x1 - .3, x1, -3.6)):
        at = lambda x: y0 + (x - x0) * (y1 - y0) / (x1 - x0) + .3
        m.prism([(a, at(a)), (b, at(b)), (b, back), (a, back)], LOW - .1, top if a < 0 else 4.8, SIDING)

    front, side = Wall(m, *FRONT), Wall(m, (x0, -13.4), (x0, y0))
    front.block(0, front.long, -.9, .88, .15, BRICK)
    side.block(0, side.long, -.9, .88, .15, BRICK)
    front.flat(.42, 8.22, 2.1, 4.1, TRIM)
    side.flat(1.0, 3.5, 2.1, 3.95, TRIM)
    if plain:
        front.flat(.6, 8.05, 2.25, 3.95, BLIND, 2)
        side.flat(1.15, 3.35, 2.25, 3.8, BLIND, 2)
        front.block(2.1, 6.15, .95, 2.0, .2, BOARD)
        return
    panes = [(front, .56 + k * 1.22 + k // 2 * .2, 1.02, 2.24, 3.96) for k in range(6)]
    panes += [(side, 1.14 + k * 1.2, 1.02, 2.24, 3.81) for k in range(2)]
    for w, a, wide, low, high in panes:
        w.flat(a, a + wide, low, high, BAR, 2)
        for k in range(10):  # two panes across and five up, with the bars showing between them
            x, z, tall = a + k % 2 * (wide / 2 + .04), low + k // 2 * (high - low + .08) / 5, (high - low + .08) / 5 - .08
            w.flat(x, x + wide / 2 - .04, z, z + tall, BLIND, 3)
    sign(m, front)
    Wall(m, (-4.2, -13.4), (x0, -13.4)).flat(1.3, 2.3, -.2, 2.3, GABLE)  # the side door, mostly behind a tree


def gable(m, plain):
    """The clipped gable over the front, with a truss in its point."""
    x, f, half, foot, peak = .15, -10.8, 1.95, 9.3, 11.05
    cut, c = 10.55, .56  # where the point is cut off, and half the width there
    m.face([(x - half, f, foot), (x - c, f, cut), (x, f + .9, peak), (x, -7, peak), (x - half, -7, foot)][::-1], SHINGLE)
    m.face([(x + half, f, foot), (x + c, f, cut), (x, f + .9, peak), (x, -7, peak), (x + half, -7, foot)], SHINGLE)
    m.face([(x - c, f, cut), (x + c, f, cut), (x, f + .9, peak)], SHINGLE)
    back = f + .35
    m.face([(x - half, back, 8.95), (x + half, back, 8.95), (x + half, back, foot), (x + c, back, cut), (x - c, back, cut), (x - half, back, foot)], GABLE)
    # The boards along the edge.
    edge = [(x - half - .1, foot - .1), (x - c, cut), (x + c, cut), (x + half + .1, foot - .1)]
    for (u0, z0), (u1, z1) in zip(edge, edge[1:]):
        m.face([(u0, f - .02, z0 - .3), (u1, f - .02, z1 - .3), (u1, f - .02, z1), (u0, f - .02, z0)], TRIM)
        m.face([(u0, f - .02, z0 - .3), (u0, back, z0 - .3), (u1, back, z1 - .3), (u1, f - .02, z1 - .3)], TRIM)
    if plain:
        return
    p = f + .17
    m.face([(x - 1.15, p, 9.68), (x + 1.15, p, 9.68), (x + 1.15, p, 9.86), (x - 1.15, p, 9.86)], "7d6250")
    for k in (-1, 1):
        q = [(x + k * .02, p, 9.86), (x + k * .24, p, 9.86), (x + k * .62, p, 10.3), (x + k * .4, p, 10.3)]
        m.face(q if k > 0 else q[::-1], "7d6250")


def house(m, plain):
    m.prism([(W, S), (E, S), (E, .9), (W, .9)], -1, EAVES - .2, SIDING)
    eave = [(-4.5, -10.7), (4.5, -10.7), (4.5, N), (-4.5, N)]
    m.face([(*p, EAVES - .25) for p in eave[::-1]], GABLE)
    m.prism(eave, EAVES - .25, EAVES, TRIM)
    deck = [(-1, -7.2), (1, -7.2), (1, -2.3), (-1, -2.3)]
    m.loft([(*p, EAVES) for p in eave], [(*p, CREST) for p in deck], SHINGLE)
    m.face([(*p, CREST) for p in deck], SHINGLE)
    gable(m, plain)

    # The square bay on the left, under a lower edge of the same roof, and the lower part behind it.
    for y0, y1, x1, low, high in ((-2.4, 1.3, -3.9, 9.0, 9.56), (1, 4.7, -2.9, 7.4, 8.65)):
        m.prism([(-5.05, y0), (x1, y0), (x1, y1), (-5.05, y1)], -1, low, SIDING)
        a, b = y0 - .25, y1 + .2
        m.face([(-5.3, a, low - .05), (x1, a, high), (x1, b, high), (-5.3, b, low - .05)][::1], SHINGLE)
        m.face([(-5.3, a, low - .25), (x1, a, low - .25), (x1, a, high), (-5.3, a, low - .05)], TRIM)
        m.face([(x1, b, low - .25), (-5.3, b, low - .25), (-5.3, b, low - .05), (x1, b, high)], TRIM)
        m.face([(-5.3, b, low - .25), (-5.3, a, low - .25), (-5.3, a, low - .05), (-5.3, b, low - .05)], TRIM)

    # The rear wing with its own hipped roof, the part beside it and the lean-to at the back, all from the scan.
    m.prism([(-3.1, .5), (6.9, .5), (6.9, 6.5), (-3.1, 6.5)], -1, 8.7, SIDING)
    m.box(1.9, 3.5, 10.6, 6.6, 8.5, 8.72, TRIM)
    m.hip(1.9, 3.5, 10, 6, 8.72, 10.2, SHINGLE, .3)
    m.prism([(E, -3.6), (6.9, -3.6), (6.9, .5), (E, .5)], -1, 8.4, SIDING, SHINGLE)
    m.prism([(1.9, 5.9), (5.7, 5.9), (5.7, 8.5), (1.9, 8.5)], -1, 7.5, SIDING, SHINGLE)

    front, left, right = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S)), Wall(m, (E, S), (E, -3.6))
    window(front, .95, 1.75, 6.6, 7.95, plain)
    window(front, 4.15, 5.95, 6.6, 7.95, plain, 2)
    window(left, 4.95, 5.5, 6.55, 7.4, plain)
    window(left, 8.55, 9.5, 6.75, 7.8, plain)
    window(right, 2.45, 3.6, 6.3, 7.7, plain)
    window(right, 4.85, 5.75, 6.6, 8.0, plain)
    bay = Wall(m, (-5.05, -2.4), (W, -2.4))
    window(bay, .3, .95, 6.1, 8.1, plain)
    window(bay, .3, .95, 2.65, 3.55, plain)
    window(Wall(m, (-5.05, 4.7), (-5.05, 1.3)), 1.8, 2.25, 6.6, 7.05, plain)
    if plain:
        return
    hood(front, .7, 2.0, 8.12)
    hood(front, 3.85, 6.25, 8.12)
    hood(right, 4.6, 6.0, 8.18)
    band(front, 0, front.long, 8.7, 2)
    band(left, 4.1, left.long, 8.7, 4)
    band(right, 0, right.long, 8.7, 4)


def draw(m, plain):
    dining(m, plain)
    house(m, plain)
    # The kitchen at the back: plain walls, as in the photos from the parking lot.
    m.prism([(-5.1, 4.7), (2.7, 4.7), (2.7, 17.4), (-5.1, 17.4)], -1, 4.85, KITCHEN, FLAT)
    m.prism([(2.7, 6.2), (4.2, 6.2), (4.2, 10.5), (2.7, 10.5)], -1, 4.35, KITCHEN, FLAT)
