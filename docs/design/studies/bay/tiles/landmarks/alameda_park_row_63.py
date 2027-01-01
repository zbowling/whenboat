"""Gray two-storey sushi restaurant on Park Street in Alameda. The front is on Park Street, at -y; a parking lot is at +x.
Known by: the brown shingled roof edge over the front, its cut end standing above the side wall; two shallow bays upstairs; the black
band with orange letters and two cream discs; the dark shopfront; the long plain gray side; the hipped roof and brick chimney behind."""
import math
from landmarks.kit import Wall

PLACE = (-122.244898, 37.762158)
TURN = 61.6
SITE = [(-4.6, -15.1), (-4.6, 7.7), (-1.1, 7.7), (-1.1, 14.9), (5.7, 14.9), (5.7, -15.1)]
OUTLINE = [(-3.5, -13.9), (4.4, -13.9), (4.4, -4.5), (3.5, -4.5), (3.5, .4), (4.6, .4), (4.6, 11.7), (.2, 11.7), (.2, 6.6), (-3.5, 6.6)]

STUCCO, SIDING, PALE = "85868a", "989ba1", "a6a8ac"
SHINGLE, ROOF, BRICK = "8d7863", "b5b5aa", "8f5f4f"
BLACK, ORANGE, CREAM, DOOR = "333337", "f0803a", "eadcae", "655c57"
GLASS, SHOP = "19455e", "19394e"

W, E, S, N = -3.5, 4.4, -13.9, 6.6  # the two-storey walls
STEP, EAST = -4.5, 3.5  # where the side wall steps in, and to where
SIGN_LOW, SIGN_TOP = 2.5, 3.35
T = .16  # the sign's strokes


def roofs(m):
    a, b = (-1, -11.9, 8.5), (-1, -3, 8.5)
    m.face([(E, -11.9, 7), (E, STEP, 7), (EAST, STEP, 7.25), b, a], ROOF)
    m.face([a, b, (W, STEP, 7.35), (W, -11.9, 7.35)], ROOF)
    # The hipped roof behind, which runs lower to the back.
    p, q = (-.3, -1.8, 9.6), (-.3, -.4, 9.6)
    se, sw, ne, nw = (EAST, STEP, 7.25), (W, STEP, 7.35), (EAST, 2.9, 7.25), (W, 2.9, 7.35)
    m.face([sw, se, p], ROOF)
    m.face([se, ne, q, p], ROOF)
    m.face([ne, nw, q], ROOF)
    m.face([nw, sw, p, q], ROOF)
    m.face([ne, (EAST, N, 5.75), (W, N, 5.75), nw], ROOF)


def front_roof(m):
    """The shingled slope along the front, with an upright back."""
    w, e = W - .15, E + .15
    shape = [(-14.55, 6.8), (-14.55, 7), (-12, 8.6), (-12, 6.8)]
    left, right = ([(x, y, z) for y, z in shape] for x in (w, e))
    for k, color in enumerate((SHINGLE, SHINGLE, SIDING, STUCCO)):
        j = (k + 1) % 4
        m.face([left[k], right[k], right[j], left[j]], color)
    m.face([right[0], right[3], right[2], right[1]], SIDING)
    m.face(left, SIDING)


def bay(m, x0, x1, plain):
    """A shallow bay with slanted ends, a window on each of its three sides."""
    foot = [(x0, S), (x0 + .85, S - .5), (x1 - .85, S - .5), (x1, S)]
    m.loft([(x, y, 4) for x, y in foot], [(x, y, 6.85) for x, y in foot], STUCCO)
    m.face([(x, y, 4) for x, y in foot][::-1], STUCCO)
    for k, (a, b) in enumerate(zip(foot, foot[1:])):
        w = Wall(m, a, b)
        half = .5 if k == 1 else .32
        u, v = w.long / 2 - half, w.long / 2 + half
        if plain:
            w.flat(u, v, 4.2, 6.1, GLASS)
            continue
        w.flat(u - .1, v + .1, 4.1, 6.2, PALE)
        w.flat(u, v, 4.2, 6.1, GLASS, 2)
        w.flat(u, v, 5.08, 5.2, PALE, 3)


def letters(m, x):
    """SUSHI from upright and level bars."""
    y, low, high, wide = S - .62, SIGN_LOW + .07, SIGN_TOP - .07, .46
    mid = (low + high) / 2
    bars = {"S": [(0, wide, low, low + T), (0, wide, mid - T / 2, mid + T / 2), (0, wide, high - T, high),
                  (0, T, mid + T / 2, high - T), (wide - T, wide, low + T, mid - T / 2)],
            "U": [(0, T, low, high), (wide - T, wide, low, high), (T, wide - T, low, low + T)],
            "H": [(0, T, low, high), (wide - T, wide, low, high), (T, wide - T, mid - T / 2, mid + T / 2)],
            "I": [(0, T, low, high)]}
    for c in "SUSHI":
        for a, b, z0, z1 in bars[c]:
            m.face([(x + a, y, z0), (x + b, y, z0), (x + b, y, z1), (x + a, y, z1)], ORANGE)
        x += wide + .17


def disc(m, x, z, r, n):
    m.face([(x + r * math.cos(2 * math.pi * k / n), S - .62, z + r * math.sin(2 * math.pi * k / n)) for k in range(n)], CREAM)


def draw(m, plain):
    ring = [(W, S, 7.1), (E, S, 6.95), (E, STEP, 7), (EAST, STEP, 7.25), (EAST, 2.9, 7.25), (EAST, N, 5.75), (W, N, 5.75), (W, 2.9, 7.35), (W, STEP, 7.35)]
    m.loft([(x, y, -1) for x, y, _ in ring], ring, SIDING)
    roofs(m)
    front_roof(m)
    m.box(1, 0, .7, .7, 7.5, 10.1, BRICK)
    # The one-storey rooms at the back and beside it.
    for low in ([(EAST - .1, .4, 3.4), (4.6, .4, 2.9), (4.6, N, 2.9), (EAST - .1, N, 3.4)], [(.2, N - .1, 3.4), (4.6, N - .1, 2.65), (4.6, 11.7, 2.65), (.2, 11.7, 3.4)]):
        m.loft([(x, y, -1) for x, y, _ in low], low, SIDING)
        m.face(low, ROOF)

    front = Wall(m, (W, S), (E, S))
    front.flat(0, 7.9, -.5, 6.8, STUCCO)
    bay(m, W + .25, W + 3.5, plain)
    bay(m, W + 4.35, W + 7.6, plain)
    m.box((W + E) / 2, S - .24, E - W, .44, SIGN_LOW, SIGN_TOP, BLACK)
    disc(m, W + .55, 2.93, .36, 8)
    disc(m, W + 6.75, 2.93, .36, 8)
    if plain:
        front.flat(.35, 6.4, .5, 2.45, SHOP, 2)
        front.flat(6.85, 7.75, 0, 2.35, DOOR, 2)
    else:
        letters(m, W + 1.85)
        front.flat(.3, 6.5, 0, 2.5, BLACK, 2)
        for a, b, low in ((.45, 2.1, .6), (2.45, 3.2, .2), (3.4, 4.15, .2), (4.45, 5.35, .6), (5.5, 6.35, .6)):
            front.flat(a, b, low, 2.4, SHOP, 3)
        for a, b in ((.3, 2.2), (4.35, 6.5)):
            front.flat(a, b, -.3, .42, BRICK, 3)
        front.flat(6.85, 7.75, 0, 2.35, DOOR, 2)

    # The parking lot's side. The other side is a metre from its neighbor and no photo shows the back, so both stay plain.
    side = Wall(m, (EAST, STEP), (EAST, N))
    for a, b, low, high in ((1.25, 1.95, 4, 5.9), (4.5, 5.25, 4.6, 5.9), (5.45, 6.2, 4.6, 5.9), (7.3, 8.1, 4.6, 5.8)):
        if plain:
            side.flat(a, b, low, high, GLASS)
        else:
            side.flat(a - .12, b + .12, low - .12, high + .12, PALE)
            side.flat(a, b, low, high, GLASS, 2)
    if not plain:
        for x, y, top in ((E + .12, S + .35, 6.9), (E + .12, STEP - .2, 6.9), (EAST + .12, .1, 7.1)):  # downpipes
            m.rod((x, y, -.5), (x, y, top), .09, "85878c", 4)
