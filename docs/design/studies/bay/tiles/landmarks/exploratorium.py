"""The Exploratorium on Pier 15: the pale bulkhead with its great arch on the Embarcadero, at -y, the long shed behind it under
a roof of solar panels with a raised strip of windows down the middle, the dark metal entrance on the plaza at -x, and the
glass Bay Observatory toward the end of the pier."""
import math
import numpy as np

PLACE = (-122.397577, 37.801506)
TURN = 307.4
SITE = [(-25.7, -126.4), (34, -128.2), (34, -112.6), (28.5, -112.4), (28.5, -94.9), (25.4, -94), (25.4, -80), (34, 126.9), (-7.7, 128.2),
        (-7.7, 125.6), (-46.2, 126.8), (-47, 98.4), (-33, 97.8), (-33, -96.8), (-25.7, -97.4)]

STONE, TRIM, SHED, EDGE, TOP = "e2ddd2", "eeeae1", "bdbab1", "a29f97", "cbccc8"
SOLAR, ZINC, METAL, GLASS, PANE, SHADE = "4d6884", "555c64", "8d969b", "19455e", "7fa6a8", "6c6a66"
NEAR, FAR, PEAK = -114.2, 125.6, 10.25
FRONT = -125.4
ARCH = 5.2  # the middle of the arch


def middle(y):
    """The raised strip's middle: the shed turns a little from the bulkhead."""
    return 7.1 + (y + 110) * .0305


def left(y):
    return float(np.interp(y, (NEAR, -95.6, -95.5, 100.4, 100.5, FAR), (-22, -14, -26.6, -20.2, -6.2, -6.2)))


def right(y):
    return float(np.interp(y, (NEAR, -96.2, -96, -84.5, -75, FAR), (26.4, 26.4, 18.6, 22, 24.6, 31.8)))


HALF, LOW, HIGH = 5.7, 7.4, 8.0  # the raised strip's half width, and the roof beside it


def slope(x, y):
    """The lower roof's height, which rises from the walls to the raised strip."""
    c = middle(y)
    edge = left(y) if x < c else right(y)
    inner = c - HALF if x < c else c + HALF
    return LOW + (HIGH - LOW) * min(1, max(0, (x - edge) / (inner - edge)))


def shed(m, plain):
    stops = [NEAR, -95.6, -95.5, -84.5, -75, 0, 100.4, 100.5, FAR]
    for a, b in zip(stops, stops[1:]):
        if b - a < .5:
            continue
        a, b = a + .06 * (a in (-95.5, 100.5)), b
        ca, cb = middle(a), middle(b)
        la, lb, ra, rb = left(a), left(b), right(a), right(b)
        m.face([(lb, b, -1), (la, a, -1), (la, a, LOW), (lb, b, LOW)], SHED)
        m.face([(ra, a, -1), (rb, b, -1), (rb, b, LOW), (ra, a, LOW)], SHED)
        m.face([(la, a, LOW), (ca - HALF, a, HIGH), (cb - HALF, b, HIGH), (lb, b, LOW)], TOP)
        m.face([(ca + HALF, a, HIGH), (ra, a, LOW), (rb, b, LOW), (cb + HALF, b, HIGH)], TOP)
        # Where the shed is wider than the part before it, its end shows.
        m.face([(la, a, -1), (ra, a, -1), (ra, a, LOW), (ca + HALF, a, HIGH), (ca - HALF, a, HIGH), (la, a, LOW)], SHED)
        m.face([(rb, b, -1), (lb, b, -1), (lb, b, LOW), (cb - HALF, b, HIGH), (cb + HALF, b, HIGH), (rb, b, LOW)], SHED)
    a, b = NEAR - 6, FAR - .1
    ca, cb = middle(a), middle(b)
    strip = [(ca - HALF, a), (ca + HALF, a), (cb + HALF, b), (cb - HALF, b)]
    m.prism(strip, 7, PEAK, SHED, TOP)
    # The windows down both sides of the raised strip.
    count = 6 if plain else 32
    for i in range(count):
        y0, y1 = NEAR + 2 + (FAR - NEAR - 4) * i / count, NEAR + 2 + (FAR - NEAR - 4) * (i + .86) / count
        c0, c1 = middle(y0), middle(y1)
        m.panel((c0 + HALF, y0), (c1 + HALF, y1), 8.5, 9.8, GLASS, .1)
        m.panel((c1 - HALF, y1), (c0 - HALF, y0), 8.5, 9.8, GLASS, .1)
        if plain:
            continue
        # Doors and windows along the water and the plaza.
        if right(y0) - right(y1) < .1 and y0 > -84:
            m.panel((right(y0) - .02, y0 + .6), (right(y1) - .02, y1), 4.9, 6.5, GLASS, .14)
            m.panel((right(y0) - .02, y0 + 1.6), (right(y1) - .02, y1 - 1), .6, 4, EDGE, .14)
        if -92 < y0 < 92:
            m.panel((left(y1), y1), (left(y0), y0 + .6), 6, 7, GLASS, .14)
            m.panel((left(y1), y1 - 1), (left(y0), y0 + 1.4), .6, 4.2, GLASS if i % 3 else SHADE, .14)


def solar(m, plain):
    """Rows of panels over almost all of the roof, with walkways between."""
    count = 5 if plain else 40
    rows = [(-111 + (FAR + 109.5) * i / count, -111 + (FAR + 109.5) * (i + 1) / count - .7) for i in range(count)]
    for low, high in ((-95.6, -95.5), (100.4, 100.5)):  # where the roof's width changes
        split = [((a, low), (high, b)) if plain else () for a, b in rows if a < high < b]
        rows = [r for r in rows if not r[0] < high < r[1]] + [piece for pair in split for piece in pair]
    for a, b in rows:
        ca, cb = middle(a), middle(b)
        across = [(lambda y: middle(y) - 5, lambda y: middle(y) - .4, True), (lambda y: middle(y) + .4, lambda y: middle(y) + 5, True),
                  (lambda y: middle(y) + HALF + 1.6, lambda y: right(y) - 1, False)]
        if a > -95 and b < 100:
            across += [(lambda y: left(y) + 1, lambda y: middle(y) - 21, False), (lambda y: middle(y) - 19, lambda y: middle(y) - 7.2, False)]
        elif a > 100:
            across += [(lambda y: left(y) + 1, lambda y: middle(y) - 7.2, False)]
        else:
            across += [(lambda y: left(y) + 1.4, lambda y: middle(y) - 7.2, False)]
        for u, v, raised in across:
            if min(v(a) - u(a), v(b) - u(b)) < 1.5:
                continue
            corners = (u(a), a), (v(a), a), (v(b), b), (u(b), b)
            m.face([(x, y, (PEAK if raised else slope(x, y)) + (.3 if plain else .22)) for x, y in corners], SOLAR)


def bulkhead(m, plain):
    x0, x1, back = -23.6, 32.7, NEAR + .3
    m.box((x0 + x1) / 2, (FRONT + back) / 2, x1 - x0, back - FRONT, -1, 8.0, STONE, TOP)
    m.box((x0 + x1) / 2, (FRONT + back) / 2, x1 - x0 + .7, back - FRONT + .7, 8.0, 8.5, TRIM, TOP)
    m.box((x0 + x1) / 2, (FRONT + back) / 2, x1 - x0 - 5, back - FRONT - 4, 8.4, 8.8, SOLAR)
    # The gabled front that stands above it.
    a, b, deep = ARCH - 9.2, ARCH + 9.2, 2.4
    front = [(a, 0), (b, 0), (b, 10.7), (ARCH + 5.6, 11.4), (ARCH + 1.5, 13.4), (ARCH - 1.5, 13.4), (ARCH - 5.6, 11.4), (a, 10.7)]
    y, z = FRONT - .7, FRONT + deep
    m.face([(u, y, w) for u, w in front], STONE)
    m.face([(u, z, w) for u, w in front[::-1]], STONE)
    for (u0, w0), (u1, w1) in zip(front[1:], front[2:] + front[:1]):
        m.face([(u0, y - .25, w0), (u0, z, w0), (u1, z, w1), (u1, y - .25, w1)], TRIM if w0 and w1 else STONE)
        if w0 and w1:
            m.face([(u0, y - .25, w0 - .5), (u0, y - .25, w0), (u1, y - .25, w1), (u1, y - .25, w1 - .5)], TRIM)
    m.panel((ARCH - 5, y), (ARCH + 5, y), 0, 10, TRIM, .1, 5)
    m.panel((ARCH - 4.1, y), (ARCH + 4.1, y), 0, 9.1, EDGE, .2, 4.1)
    m.panel((ARCH - 3.6, y), (ARCH + 3.6, y), .2, 8.6, GLASS, .3, 3.6)
    if plain:
        return
    m.box(ARCH, y - .35, 7.2, .3, 3.5, 3.9, SHADE)
    for k in (-1.8, 0, 1.8):
        m.box(ARCH + k, y - .35, .16, .2, 0, 8.4 - abs(k) * .35, SHADE)
    for k in (-1, 1):
        m.box(ARCH + k * 5.4, y - .4, 1.6, 1.4, -1, 2.4, TRIM)
    m.rod((ARCH, FRONT + 1.2, 13), (ARCH, FRONT + 1.2, 19.5), .13, TRIM)
    # Two storeys of windows on either side, and round the corner to the south.
    places = [-21.6 + 3.3 * k for k in range(6)] + [16.6 + 3.3 * k for k in range(5)]
    walls = [((x - 1, FRONT), (x + 1, FRONT)) for x in places] + [((x1, v - 1), (x1, v + 1)) for v in (-123, -119.6, -116.2)]
    walls += [((x0, v + 1), (x0, v - 1)) for v in (-123, -119.6, -116.2)]
    for p, q in walls:
        for low, high in ((1, 4), (5.4, 7.2)):
            m.panel(p, q, low - .2, high + .2, EDGE, .08)
            m.panel(p, q, low, high, GLASS, .15)


def entrance(m, plain):
    p, q = (-15, -95.7), (-22.8, -113)
    m.prism([q, (-8, -113), (-8, -95.7), p], -1, 9, ZINC, METAL)
    dx, dy = q[0] - p[0], q[1] - p[1]

    def part(u, v, low, high, color, out):
        m.panel((p[0] + dx * u, p[1] + dy * u), (p[0] + dx * v, p[1] + dy * v), low, high, color, out)
    part(.18, .82, .3, 6.8, GLASS, .12)
    if not plain:
        part(.18, .82, 3.1, 3.5, "9a7a5c", .2)
        for u in (.34, .5, .66):
            part(u - .008, u + .008, .3, 6.8, METAL, .22)


def canopy(m, plain):
    a, b = -95, 88
    for y0, y1 in ((a, b),):
        ring = [(left(y0) - 4.6, y0), (left(y0) + .1, y0), (left(y1) + .1, y1), (left(y1) - 4.6, y1)]
        m.prism(ring, 5.15, 5.6, EDGE, TOP)
    if not plain:
        for y in np.linspace(a + 2, b - 2, 17):
            m.box(left(y) - 4.1, y, .3, .3, -1, 5.2, SHADE)


def observatory(m, plain):
    ring = [(-45.2, 100.2), (-25.6, 99.4), (-24.6, 123.9), (-44.2, 124.8)]
    m.prism(ring, -1, 4.4, METAL)
    m.prism(ring, 4.4, 10.1, PANE, TOP)
    x, y = np.mean(ring, 0)
    for (a, b), bays in zip(zip(ring, ring[1:] + ring[:1]), (8, 10, 8, 10)):
        a, b = np.array(a), np.array(b)
        if plain:
            m.panel(a, b, 5.2, 8, GLASS, .1)
            continue
        m.panel(a, b, 4.1, 4.6, ZINC, .3)
        m.panel(a, b, 9.7, 10.15, ZINC, .2)
        for k in range(bays):
            p, q = a + (b - a) * (k + .06) / bays, a + (b - a) * (k + .94) / bays
            m.panel(p, q, 5.1, 7.9, GLASS, .12)
            if k % 2:
                m.panel(p, q, .5, 3.6, GLASS, .12)
    if not plain:
        m.box(x, y, 9, 11, 10, 10.8, METAL, SOLAR, 2.5)
    # The low roof between it and the shed.
    m.box(-15.4, 113.8, 18.4, 18.6, -1, 4.7, SHED, TOP)
    m.box(-15.2, 104.4, 8.6, 1.4, 4, 7.4, SHED, TOP)


def draw(m, plain):
    shed(m, plain)
    solar(m, plain)
    bulkhead(m, plain)
    entrance(m, plain)
    canopy(m, plain)
    observatory(m, plain)
