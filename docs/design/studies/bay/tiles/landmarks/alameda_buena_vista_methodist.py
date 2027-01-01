"""Buena Vista United Methodist Church: a low block hall that comes to a blunt point at the street, under a brown shingled roof that climbs
to a peak just behind the point. Up the front edge runs a skylight of six colored panes, blue, yellow, pink, green, orange and light blue,
with red, blue and green panes in the wall below it. Behind the peak the roof falls to a flat one over the long back part.
The front is at -y."""
import math
from landmarks.kit import Wall

PLACE = (-122.240709, 37.768948)
TURN = 331.5
SITE = [(-0.9, -15.3), (-7.3, -11.4), (-7.3, 13), (-3, 15.9), (0.8, 15.9), (5.4, 13), (5.4, 1.8), (7.3, 0.6), (7.3, -11.7), (1.6, -15.3)]
MACHINES: list = []  # the scan's only one is the low end of the hall's ridge
# The map's outline, .5 m back as in the scan. The scan has it 1.2 m farther right, but on the map the next house starts there.
OUTLINE = [(-0.35, -13.35), (0.85, -13.35), (5.65, -10.25), (5.65, -0.35), (3.95, 0.85), (3.95, 12.25), (0.35, 14.45), (-2.25, 14.45), (-5.65, 12.25), (-5.65, -9.95)]

WALL, FASCIA, TRIM, DARK = "b9a48b", "cfbca3", "e4ddd0", "655a50"
SHINGLE, FLAT = "8f745d", "b5b5b5"
RED, BLUE, GREEN = "b8434a", "3f51a0", "2f7a5c"
PANES = ["4f9ad6", "e0694a", "3f9180", "c17c92", "dcb86c", "5378b4"]  # from the eaves up

X = .25  # the middle of the point, the peak and the ridge
EAVES, PEAK, CREST = 3.45, -10, 7.05
END, LOW = 1.3, 3.95  # where the ridge meets the flat roof


def up(m, points, color):
    """A piece of roof, whichever way round its corners are given."""
    (ax, ay, _), (bx, by, _), (cx, cy, _) = points[:3]
    m.face(points if (bx - ax) * (cy - ay) > (by - ay) * (cx - ax) else points[::-1], color)


def skylight(m, plain):
    half, a, b = .77, (-13.72, 4.1), (-9.95, 7.2)  # y and height of its lower and upper end
    top = [(X - half, *a), (X + half, *a), (X + half, *b), (X - half, *b)]
    m.loft([(x, y, 3.95 if y < -12 else 6.6) for x, y, _ in top], top, TRIM)
    m.face(top, TRIM)
    m.face([(X - half, -13.5, 3.95), (X + half, -13.5, 3.95), (X + half, -13.72, 3.95), (X - half, -13.72, 3.95)], TRIM)
    long = math.hypot(b[0] - a[0], b[1] - a[1])
    dy, dz = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    spot = lambda x, s: (x, a[0] + dy * s - dz * .16, a[1] + dz * s + dy * .16)
    step = long / 6
    for k, color in enumerate(PANES):
        s, e = k * step + (0 if plain else .04), (k + 1) * step - (0 if plain else .04)
        m.face([spot(X - half + .07, s), spot(X + half - .07, s), spot(X + half - .07, e), spot(X - half + .07, e)], color)


def draw(m, plain):
    m.prism(OUTLINE, -1, EAVES, WALL, FLAT)

    # The hall's roof: two steep slopes to the street, and two that flatten toward the back.
    left, right, peak = (-5.9, -10.05, EAVES), (5.9, -10.35, EAVES), (X, PEAK, CREST)
    tip = (-.4, -13.6, EAVES), (.9, -13.6, EAVES)
    up(m, [left, tip[0], peak], SHINGLE)
    up(m, [tip[0], tip[1], peak], SHINGLE)
    up(m, [tip[1], right, peak], SHINGLE)
    n = 2 if plain else 4
    for side, back in ((left, END), (right, -.3)):
        rows = [((X, PEAK + (END - PEAK) * k / n, CREST + (LOW - CREST) * k / n), (side[0], side[1] + (back - side[1]) * k / n, EAVES)) for k in range(n + 1)]
        for (a, b), (c, d) in zip(rows, rows[1:]):
            up(m, [a, b, c], FLAT)
            up(m, [b, d, c], FLAT)
    up(m, [(X, END, LOW), (5.9, -.3, EAVES), (4.1, 1.3, EAVES)], FLAT)
    up(m, [(X, END, LOW), (X, END + .6, EAVES), (-5.65, END, EAVES)], FLAT)
    up(m, [(X, END, LOW), (X, END + .6, EAVES), (4.1, 1.3, EAVES)], FLAT)

    # The wall under the skylight rises through the eaves.
    m.box(X, -13.1, 1.2, .9, -1, 4.05, WALL)
    skylight(m, plain)

    # A pale board under the eaves, all the way round but for the point.
    ring = OUTLINE[1:] + OUTLINE[:1]
    for a, b in zip(ring, ring[1:]):
        w = Wall(m, a, b)
        w.block(0, w.long, 3, EAVES, .2, FASCIA, FLAT)

    a, b = (-.35, -13.55), (.85, -13.55)
    for s, e, low, high, color in ((.1, .48, 2.25, 3.3, RED), (.75, 1.1, 2.25, 3.3, BLUE), (.1, .48, 3.5, 3.9, RED), (.75, 1.1, 3.5, 3.9, GREEN)):
        m.panel((a[0] + s, a[1]), (a[0] + e, b[1]), low, high, color, .17)
    if plain:
        return

    # Dark upright strips between piers on the left side. The tree hides those farther back, so their number is a guess.
    for k in range(9):
        y = .6 - k * 1.1
        m.panel((-5.65, y), (-5.65, y - .45), .1, 3, DARK, .16)
    m.rod((-5.8, -10.15, -.5), (-5.8, -10.15, 3.1), .09, TRIM, 4)  # the downpipe

    # The church's name in small letters on the right of the front: a row of words, too small to write.
    (ax, ay), (bx, by) = OUTLINE[1], OUTLINE[2]
    long = math.hypot(bx - ax, by - ay)
    at = lambda s: (ax + (bx - ax) * s / long, ay + (by - ay) * s / long)
    for s, e in ((1.5, 2.2), (2.4, 3), (3.2, 3.9), (4.1, 5), (5.2, 5.8)):
        m.panel(at(s), at(e), 2.3, 2.5, "8d7a66", .16)
    # The right side and the back show in no photo, so they stay plain.
