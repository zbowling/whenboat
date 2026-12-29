"""San Francisco Museum of Modern Art: stepped blocks of banded red brick on Third Street, at +x, parted by a round tower in
black and white stripes that is cut at a slant around its skylight. Behind them stands the white, rippled extension of 2016,
which reaches Howard Street at +y."""
import math
import numpy as np

PLACE = (-122.400592, 37.785798)
TURN = 224.9
SITE = [(-43.7, -55.9), (-43.9, -3.7), (-41.5, -3.7), (-41.5, 14.7), (-37.5, 57.2), (-4.9, 57.2), (-5.0, 12.4), (43.9, 12.3), (43.5, -55.8)]

BRICK, COURSE, COPING, DARK = "bb6d57", "9d5644", "544c49", "42464a"
PALE, BLACK, WHITE, ROOF, DECK = "ece8df", "565a5d", "eeece8", "d3d2cd", "c2bfb8"
GLASS, PANE, LIT, RIB, STEEL = "19455e", "7fa6a8", "cfe8e6", "7d9792", "bfc3c3"
FRONT, STEP, REAR = 42.3, 33.7, -7.0
LEFT, RIGHT = -54.4, 10.9
CX, CY, R, SPRING = 10.0, -21.0, 9.7, 16.4  # the round tower


def slant(x):
    """The height of the round tower's cut top."""
    return 39.0 - (x - CX) * .92


def brick(m, x0, x1, y0, y1, low, high, plain):
    """A block with courses across the sides that show and a dark coping."""
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high - .5, BRICK, DECK)
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + .3, y1 - y0 + .3, high - .5, high, COPING, DECK)
    if plain:
        return
    for z in np.arange(max(low, 4.6) + 1.2, high - 1, 1.35):
        for a, b in (((x1, y0), (x1, y1)), ((x0, y0), (x1, y0)), ((x1, y1), (x0, y1))):
            m.panel(a, b, z, z + .3, COURSE, .06)


def botta(m, plain):
    brick(m, REAR, FRONT, LEFT, RIGHT, -1, 16.6, plain)
    # The second tier is parted in front of the round tower.
    for y0, y1 in ((LEFT, -25), (-17, RIGHT)):
        brick(m, -3, STEP, y0, y1, 16.6, 27.2, plain)
    brick(m, -3, 18, -25, -17, 16.6, 27.2, True)
    for y0, y1 in ((-44.5, -32), (-10.5, .7)):
        brick(m, REAR, 7.2, y0, y1, 27, 41.4, plain)
    m.box(-2.5, -21.2, 9, 21.6, 27, 36.5, DARK)
    # The slit down the middle, and the doors.
    m.panel((FRONT, CY - .8), (FRONT, CY + .8), 5.4, 16.6, GLASS, .2)
    m.panel((FRONT, CY - 13), (FRONT, CY + 13), .2, 4.4, GLASS, .2)
    if not plain:
        for y in (-34.2, -27.6, -14.4, -7.8):
            for k in range(5):
                m.box(FRONT + .5, y, .9, .9, .9 * k, .9 * (k + 1), BLACK if k % 2 else PALE)
        m.box(FRONT + .5, CY, 1.4, 27.5, 4.4, 5, COPING)


def drum(m, plain):
    n, band = (20, 5.2) if plain else (56, 1.3)
    turns = [2 * math.pi * i / n for i in range(n)]

    def ring(r, drop=0.0, flat=None):
        out = []
        for t in turns:
            x, y = CX + r * math.cos(t), CY + r * math.sin(t)
            z = slant(x) - drop
            out.append((x, y, z if flat is None else min(z, flat)))
        return out
    collar = 3.4
    z, k = SPRING, 0
    while z < 45:
        m.loft(ring(R, collar, z), ring(R, collar, z + band), (PALE, BLACK)[k % 2])
        z, k = z + band, k + 1
    outer, low, inner, well = ring(R), ring(R, collar), ring(R - 2.1), ring(R - 2.1, .9)
    for i in range(n):
        j, color = (i + 1) % n, (PALE, BLACK)[i % 2]
        m.face([low[i], low[j], outer[j], outer[i]], color)
        m.face([outer[i], outer[j], inner[j], inner[i]], color)
        m.face([inner[i], inner[j], well[j], well[i]], color)
    m.face(well, LIT)
    if plain:
        return
    r = R - 2.1

    def bar(x0, y0, x1, y1, thick):
        m.rod((x0, y0, slant(x0) - .8), (x1, y1, slant(x1) - .8), thick, RIB, 4)
    bar(CX - r, CY, CX + r, CY, .3)
    for side in (-1, 1):
        for k in range(-6, 8):
            # Ribs fan down from the spine like the veins of a leaf.
            x0, d = CX + k * 1.15, 0
            while (x0 + .55 * d - CX) ** 2 + d * d < r * r - .3:
                d += .1
            if d > 1 and abs(x0 - CX) < r:
                bar(x0, CY, x0 + .55 * d, CY + side * d, .11)


# The extension's roof line and its curved east wall, from the laser scan.
def crest(y):
    return float(np.interp(y, (-51.5, -48, -44, -25, 0, 11, 20, 22, 56), (49, 52.5, 57, 60.6, 64, 65.2, 65.2, 61.3, 61.3)))


def east(y, z):
    levels = 0, 12, 33, 41, 49, 57, 65
    rows = [np.interp(z, levels, w) for w in ((-35.5, -36.3, -36.6, -35.6, -33.2, -29.2, -28), (-36.5, -37.4, -39, -36.3, -32.6, -29.6, -27),
                                              (-33, -33.6, -35, -33.4, -31.6, -30.6, -30))]
    return float(np.interp(y, (-51.5, 0, 56), rows))


def west(y):
    """The west wall above the terrace."""
    return float(np.interp(y, (-51.5, -46, -42, -29, -20, -8, 2, 56), (-7.5, -8, -11, -11.3, -9.8, -8.8, REAR, REAR)))


def wave(y, k):
    """How far a fold of the white skin stands out."""
    return .55 * (1 if k % 2 else -1) * (.55 + .45 * math.sin(y * .11 + k * .9))


def extension(m, plain):
    ys = np.linspace(-51.5, 56, 9 if plain else 29)
    ys[np.argmin(abs(ys - 20))], ys[np.argmin(abs(ys - 22.5))] = 20, 22.5
    count = 7 if plain else 30
    fold = 0 if plain else 1

    def skin(i, k):
        y, z = ys[i], -1 + (crest(ys[i]) + 1) * k / count
        return east(y, z) - fold * wave(y, k) * (0 < k < count), y, z
    last = len(ys) - 1
    for i in range(last):
        for k in range(count):
            m.face([skin(i + 1, k), skin(i, k), skin(i, k + 1), skin(i + 1, k + 1)], WHITE)
        a, b = ys[i], ys[i + 1]
        m.face([skin(i, count), (west(a), a, crest(a)), (west(b), b, crest(b)), skin(i + 1, count)], ROOF)
        # West: a flat wall behind the brick, a terrace, and the folds again above it.
        m.face([(REAR, a, 14), (REAR, b, 14), (REAR, b, 48), (REAR, a, 48)], WHITE)
        m.face([(REAR, a, 48), (REAR, b, 48), (west(b), b, 48), (west(a), a, 48)], ROOF)
        rows = 1 if plain or a > 3 else 7

        def fore(y, k):
            z = 48 + (crest(y) - 48) * k / rows
            return west(y) + (rows > 1) * (0 < k < rows) * wave(y, k) * .8, y, z
        for k in range(rows):
            m.face([fore(a, k), fore(b, k), fore(b, k + 1), fore(a, k + 1)], WHITE)
    for i, turned in ((0, False), (last, True)):
        y = ys[i]
        for k in range(count):
            p, q = skin(i, k), skin(i, k + 1)
            fronts = [REAR if v[2] < 48 else west(y) for v in (p, q)]
            quad = [p, (fronts[0], y, p[2]), (fronts[1], y, q[2]), q]
            m.face(quad[::-1] if turned else quad, WHITE)
    m.box(-10.3, 39, 6.6, 34, 61, 65.2, WHITE, ROOF)

    def glass(y0, y1, z0, z1, color=PANE, out=.95):
        cuts = np.linspace(y0, y1, max(2, int(abs(y1 - y0) / 6) + 2))
        for a, b in zip(cuts, cuts[1:]):
            m.face([(east(b, z0) - out, b, z0), (east(a, z0) - out, a, z0), (east(a, z1) - out, a, z1), (east(b, z1) - out, b, z1)], color)
    # Ribbons of glass under the roof, then a few openings, as in photos of the east side.
    bands = ((24, 52, 55.8, 57.6), (-34, 8, 55, 57), (-38, 46, 50.6, 52.4), (6, 52, 46, 47.8), (-40, -6, 45.6, 47.4))
    for w in bands[:3] if plain else bands:
        glass(*w)
    if not plain:
        glass(-12, 26, 38.6, 41, DARK)
        glass(38, 51, 38.6, 41)
        glass(4, 8, 11, 27, GLASS)
        for y, z in ((28, 30), (32, 21), (-22, 30), (-22, 21), (16, 12), (-22, 13)):
            glass(y, y + 4.5, z, z + 3, GLASS)
    for (y0, y1, z) in ((-35, -2, 49.6), (-19, 2, 55)):
        for a, b in zip(np.linspace(y0, y1, 5), np.linspace(y0, y1, 5)[1:]):
            m.face([(west(a) + .75, a, z), (west(b) + .75, b, z), (west(b) + .75, b, z + 2.2), (west(a) + .75, a, z + 2.2)], PANE)
    # Howard Street: the tall gallery window on the ground floor and the ribbons above.
    m.panel((-8, 56), (-31, 56), .3, 7.6, GLASS, .75)
    for a, b, z in ((-9, -28, 56), (-12, -29, 51), (-9, -29, 46.2), (-14, -24, 38)):
        m.panel((a, 56), (b, 56), z, z + 1.8, PANE, .75)
    if not plain:
        m.box(-20, 40, 9, 10, 61.2, 63.4, STEEL, DECK)
        m.box(-20, 6, 5, 12, 65, 66.6, STEEL, DECK)
        m.box(-18, -20, 8, 14, 59.5, 62.4, STEEL, DECK)


def draw(m, plain):
    m.box(-39, -30, 6.2, 47.4, -1, 23.4, "c8bcae", DECK)
    m.box(-22, -53, 31, 2.8, -1, 14.6, "c8bcae", DECK)
    m.box(-5, 6, 4, 9.8, 16, 19.2, WHITE, DECK)
    extension(m, plain)
    botta(m, plain)
    drum(m, plain)
