"""Del Monte Warehouse: a brick cannery warehouse a block and a half long, now apartments. Four long white roofs run behind its
old walls, and two four-storey blocks of pale blue stand in the middle on either side of the passage through it.
x runs along Buena Vista Avenue toward the east, and y north to Clement Avenue."""
import math
import shapely as sh

PLACE = (-122.260674, 37.777242)
TURN = -6.8
HALF, DEEP = 156, 35.8
MIDDLE, BEND = 3.4, 3.3  # each half turns back this many degrees from the passage, along the bend of the street
SITE = [(-154, -46.5), (0, -38), (154, -46.5), (159, 34.5), (0, 43.5), (-159, 34.5)]

BRICK, DARK, SILL, WHITE = "ab6553", "96584a", "d9c3a8", "ece9e1"
BLUE, SLATE, PALE, TERRACE = "7e94a6", "667d91", "b9c8cc", "a7a59d"
GLASS, BOX, PAVE, CANOPY = "19455e", "b9bab6", "cfc6b6", "dcdad2"
GAP = 7  # half of the passage
STREET = 21.5  # where the rows along the streets end
CENTER = 74  # where the tall blocks do
ROW, LOFT, TALL = 7.3, 9, 14.6  # heights of the rows, the houses between them and the blocks
WALLS = (GAP, 51, 102, HALF)  # brick walls through the rows, from the passage


def windows(m, a, b, count, low, high, wide, trim=None):
    """Windows evenly along a wall seen from the right of a to b."""
    for k in range(count):
        t = (k + .5) / count
        x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        long = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5
        u, v = (b[0] - a[0]) / long * wide / 2, (b[1] - a[1]) / long * wide / 2
        if trim:
            m.panel((x - u * 1.18, y - v * 1.18), (x + u * 1.18, y + v * 1.18), low - .25, high + .3, trim, .08)
        m.panel((x - u, y - v), (x + u, y + v), low, high, GLASS, .16)


def gable(m, x, y0, y1, plain):
    """A brick wall across a row, rising in steps to its middle above the roof."""
    deep = y1 - y0
    m.box(x, (y0 + y1) / 2, .9, deep, -1, ROW + .8, BRICK, DARK)
    if not plain:
        m.box(x, (y0 + y1) / 2, .9, deep * .62, ROW + .8, ROW + 1.5, BRICK, SILL)
    m.box(x, (y0 + y1) / 2, .9, deep * .34, ROW + .8, ROW + 2.2, BRICK, SILL)


def row(m, end, side, plain):
    """The old warehouse along one street, with its loading dock's roof."""
    y0, y1 = sorted((side * STREET, side * DEEP))
    a, b = sorted((end * GAP, end * HALF))
    m.prism([(a, y0), (b, y0), (b, y1), (a, y1)], -1, ROW, BRICK, WHITE)
    # The wall along the street stands above the roof.
    m.box((a + b) / 2, side * (DEEP - .3), b - a, .6, ROW, ROW + .8, BRICK, SILL)
    dock = sorted((side * DEEP, side * (DEEP + 3.6)))
    m.prism([(a, dock[0]), (b, dock[0]), (b, dock[1]), (a, dock[1])], 4.1, 4.4, CANOPY)
    if plain:
        return
    m.prism([(a, dock[0]), (b, dock[0]), (b, dock[1]), (a, dock[1])], -1, .9, PAVE)
    count = round((b - a) / 5.8)
    ends = ((a, side * DEEP), (b, side * DEEP))
    windows(m, *(ends if side < 0 else ends[::-1]), count, 1.1, 3.8, 3.4, DARK)
    windows(m, *(ends if side < 0 else ends[::-1]), count, 4.9, 6.4, 3.4, SILL)
    inner = ((a, side * STREET), (b, side * STREET))
    windows(m, *(inner[::-1] if side < 0 else inner), count, 1, 6, 2.6)
    for k in range(count + 1):
        x = a + .3 + (b - a - .6) * k / count
        m.rod((x, side * (DEEP + 3.3), .9), (x, side * (DEEP + 3.3), 4.1), .11, SLATE, 3)
    for k in range(round((b - a) / 17)):
        m.box(a + 8.5 + 17 * k, side * (STREET + 7), 2.6, 2, ROW, ROW + 1.1, BOX)


def houses(m, end, side, plain):
    """One of the four rows of houses between the streets' own."""
    a, b = sorted((end * CENTER, end * (HALF - 3)))
    y0, y1 = sorted((side * 3.4, side * 16))
    m.prism([(a, y0), (b, y0), (b, y1), (a, y1)], -1, LOFT, BLUE, WHITE)
    if plain:
        return
    for y, ends in ((y0, (a, b)), (y1, (b, a))):
        for low, high in ((.4, 2.5), (3.4, 5.4), (6.3, 8.2)):
            windows(m, (ends[0], y), (ends[1], y), 17, low, high, 1.7)
        # Pale bays between the windows of the side that has the porches.
        if abs(y) > 10:
            for k in range(9):
                x = a + (b - a) * (k + .5) / 9
                m.box(x, y + (.5 if y > 0 else -.5), 2.2, 1, 0, 3, PALE)
    m.box((a + b) / 2 - 12, (y0 + y1) / 2, 9, 3, LOFT, LOFT + .9, BOX)
    m.box((a + b) / 2 + 17, (y0 + y1) / 2, 9, 3, LOFT, LOFT + .9, BOX)


def block(m, end, plain):
    """A four-storey block with courts open to both sides."""
    a, b = sorted((end * GAP, end * CENTER))
    shape = [sh.box(a, -8, b, 8)]
    wings = [(a, a + 17), ((a + b) / 2 - 9, (a + b) / 2 + 9), (b - 17, b)]
    shape += [sh.box(p, -19, q, 19) for p, q in wings]
    m.prism(sh.union_all(shape), -1, TALL, PALE, WHITE)
    # The wing beside the passage has its terrace on top, and the stairs stand above the roof.
    x = end * (GAP + 8.5)
    m.box(x, 0, 14, 34, TALL, TALL + .25, TERRACE)
    m.box(end * (GAP + 5), 6, 5, 9, TALL, TALL + 3.6, SLATE, WHITE)
    m.box(end * (GAP + 30), -3, 9, 6, TALL, TALL + 3.2, SLATE, WHITE)
    m.box(end * (CENTER - 6), 3, 5, 6, TALL, TALL + 3.2, SLATE, WHITE)
    if plain:
        return
    floors = [(3.5 * n + .9, 3.5 * n + 2.9) for n in range(4)]
    for low, high in floors:
        for side in (-1, 1):
            y = side * 19
            for p, q in wings:
                windows(m, *((p, y), (q, y))[::-side], 5, low, high, 1.5)
                # The courts' sides.
                if p > a:
                    windows(m, *((p, side * 19), (p, side * 8))[::-side], 3, low, high, 1.4)
                if q < b:
                    windows(m, *((q, side * 8), (q, side * 19))[::-side], 3, low, high, 1.4)
            for (_, p), (q, _) in zip(wings, wings[1:]):
                windows(m, *((p, side * 8), (q, side * 8))[::-side], 2, low, high, 1.6)
        for x, flip in ((a, 1), (b, -1)):
            windows(m, *((x, 19), (x, -19))[::flip], 9, low, high, 1.5)
    # Darker bands between the floors' windows, as wide as a wing.
    for side in (-1, 1):
        for p, q in wings:
            ends = ((p + .1, side * 19), (q - .1, side * 19))[::-side]
            m.panel(*ends, TALL - .5, TALL, WHITE, .1)


def draw(m, plain):
    x, y, cos, sin = m.x, m.y, m.cos, m.sin
    for end in (-1, 1):
        t = math.radians(-end * BEND)
        m.x, m.y = x - MIDDLE * sin, y + MIDDLE * cos
        m.cos, m.sin = cos * math.cos(t) - sin * math.sin(t), sin * math.cos(t) + cos * math.sin(t)
        if not plain:
            a, b = sorted((0, end * HALF))
            m.prism([(a, -STREET), (b, -STREET), (b, STREET), (a, STREET)], -1, .15, PAVE)
        for side in (-1, 1):
            for wall in (GAP, HALF) if plain else WALLS:
                gable(m, end * (wall - .45), *sorted((side * STREET, side * DEEP)), plain)
            row(m, end, side, plain)
            houses(m, end, side, plain)
            # The old end walls go on past the houses, with a gable for each.
            gable(m, end * (HALF - .45), *sorted((side * .5, side * 18)), plain)
        block(m, end, plain)
        if not plain:
            for at in (-28.5, -9.5, 9.5, 28.5):
                windows(m, *((end * HALF, at - 6), (end * HALF, at + 6))[::end], 3, 1.2, 5.2, 2.6, SILL)
