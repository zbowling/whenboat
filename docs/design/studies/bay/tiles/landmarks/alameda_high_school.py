"""Historic Alameda High School: a long pale front on Central Avenue, at -y. In the middle ten Ionic columns stand up a flight of steps
under the school's name, between two wings of tall windows. Arcades join a taller science building, at -x, and another hall."""
import math

PLACE = (-122.245937, 37.764922)
TURN = 151.4
SITE = [(-134.5, -41), (-122.5, -41), (-122.5, -38.8), (-88.5, -38.8), (-88.5, -41), (-76.5, -41), (-76.5, -30), (-65.5, -30), (-65.5, -40),
        (-53.5, -40), (-53.5, -37.6), (-22.5, -37.6), (-22.5, -44.5), (21, -44.5), (21, -37.6), (52, -37.6), (52, -40), (64.5, -40), (64.5, -30),
        (75.5, -30), (75.5, -39), (81, -39), (81, -42), (129, -42), (129, -39), (134, -39), (134, -14), (129, -14), (129, -9), (75.5, -9),
        (75.5, -20.5), (64.5, -20.5), (64.5, -9.7), (52, -9.7), (52, -13.2), (20, -13.2), (20, 15), (52.5, 15), (52.5, 40.7), (-41, 40.7),
        (-41, 7), (-21.5, 7), (-21.5, -13.2), (-53.5, -13.2), (-53.5, -9.7), (-65.5, -9.7), (-65.5, -20.5), (-76.5, -20.5), (-76.5, -7),
        (-118, -7), (-118, -14.3), (-134.5, -14.3)]

WALL, TRIM, ROOF, SHADE = "e9e1d0", "f3ecde", "cfccc6", "b9ae9d"
BACK = "e3dccf"  # plain walls behind, with rows of windows
GLASS, BRONZE, BAR, STEP, NAME = "19455e", "6b5147", "a89c8c", "c9a596", "8f8472"

GROUND, FLOOR = 1, 2.3
X = -.8  # the middle of the front
WINDOW = (2.9, 5.9, 7.4, 10.2)  # lower window, bronze between, upper window

STROKES = {
    "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.22, .32, .78, .32)], "L": [(.08, 0, .08, 1), (0, .07, .9, .07)],
    "M": [(.08, 0, .08, 1), (.08, 1, .5, .3), (.5, .3, .92, 1), (.92, 1, .92, 0)],
    "E": [(.08, 0, .08, 1), (0, .07, .9, .07), (0, .5, .75, .5), (0, .93, .9, .93)],
    "D": [(.08, 0, .08, 1), (0, .93, .6, .93), (.6, .93, .95, .5), (.95, .5, .6, .07), (.6, .07, 0, .07)],
    "H": [(.08, 0, .08, 1), (.92, 0, .92, 1), (0, .5, 1, .5)], "I": [(.5, 0, .5, 1)],
    "G": [(.95, .93, .08, .93), (.08, 1, .08, 0), (0, .07, 1, .07), (.92, 0, .92, .5), (.92, .45, .55, .45)],
    "S": [(.95, .93, .08, .93), (.1, .93, .1, .5), (.05, .5, .95, .5), (.9, .5, .9, .07), (.95, .07, .05, .07)],
    "C": [(.95, .93, .08, .93), (.08, 1, .08, 0), (0, .07, .95, .07)],
    "O": [(.08, 0, .08, 1), (.92, 0, .92, 1), (0, .93, 1, .93), (0, .07, 1, .07)]}


def word(m, x, y, low, letters, wide, high, pitch, thick, color):
    x -= len(letters) * pitch / 2
    for k, letter in enumerate(letters):
        for u0, v0, u1, v1 in STROKES.get(letter, ()):
            dx, dy = (u1 - u0) * wide, (v1 - v0) * high
            n = math.hypot(dx, dy)
            a, b = -dy / n * thick / 2, dx / n * thick / 2
            at = x + k * pitch
            m.face([(at + u0 * wide - a, y, low + v0 * high - b), (at + u1 * wide - a, y, low + v1 * high - b),
                    (at + u1 * wide + a, y, low + v1 * high + b), (at + u0 * wide + a, y, low + v0 * high + b)], color)


def block(m, outline, high, cornice, plain, wall=WALL):
    """A mass with a parapet, a cornice below it and a plinth."""
    m.prism(outline, -1, high, wall, ROOF)
    if plain:
        return
    import shapely as sh
    q = sh.Polygon(outline)
    out = lambda d: q.buffer(d, join_style="mitre")
    m.prism(out(.25).difference(out(-.55)), high - .35, high + .45, TRIM)
    if cornice:
        m.prism(out(.75), cornice, cornice + .45, TRIM)
        m.prism(out(.4), cornice - .45, cornice, SHADE)
    m.prism(out(.2), -1, FLOOR - .1, TRIM)


def bays(m, a, b, count, plain, wide=2.35, rows=WINDOW, piers=True):
    """Tall windows in two storeys with bronze between them, along a wall from a to b, and flat piers between."""
    long = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    at = lambda s: (a[0] + dx * s, a[1] + dy * s)
    step = long / count
    for k in range(count):
        s = (k + .5) * step
        if plain:
            m.panel(at(s - wide / 2), at(s + wide / 2), rows[0], rows[3], GLASS, .1)
            continue
        m.panel(at(s - wide / 2), at(s + wide / 2), rows[0], rows[1], GLASS, .06)
        m.panel(at(s - wide / 2), at(s + wide / 2), rows[2], rows[3], GLASS, .06)
        m.panel(at(s - wide / 2), at(s + wide / 2), rows[1], rows[2], BRONZE, .1)
        for u in (-wide / 6, wide / 6):
            m.panel(at(s + u - .06), at(s + u + .06), rows[0], rows[3], BAR, .12)
    if piers and not plain:
        turn = math.degrees(math.atan2(dy, dx))
        for k in range(count + 1):
            m.box(*at(k * step), step - wide - .35, .6, FLOOR - .2, rows[3] + .45, TRIM, turn=turn)


def row(m, a, b, count, low, high, wide):
    """Small windows, evenly spaced."""
    long = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    for k in range(count):
        s = (k + .5) * long / count
        m.panel((a[0] + dx * (s - wide / 2), a[1] + dy * (s - wide / 2)), (a[0] + dx * (s + wide / 2), a[1] + dy * (s + wide / 2)), low, high, GLASS, .1)


def door(m, x, y, plain):
    """The end pavilions' doorways: two columns and a lintel, a carved screen above."""
    m.panel((x - 1.1, y), (x + 1.1, y), GROUND, 5, GLASS, .08)
    m.panel((x - .9, y), (x + .9, y), 7.6, 9.8, SHADE, .08)
    if plain:
        return
    m.box(x, y - .5, 4, 1.4, 5, 6, TRIM)
    for s in (-1.55, 1.55):
        m.taper(x + s, y - .6, .36, .3, GROUND - .5, 5, TRIM, 6)


def arcade(m, a, b, plain):
    """Three arches between buildings."""
    y0, y1 = -28.4, -21.8
    m.box((a + b) / 2, (y0 + y1) / 2, b - a, y1 - y0, -1, 9.3, WALL, ROOF)
    if not plain:
        m.box((a + b) / 2, (y0 + y1) / 2, b - a, y1 - y0 + 1, 8, 8.4, TRIM)
    step = (b - a) / 3
    for k in range(3):
        x = a + (k + .5) * step
        for p, q in (((x - 1.35, y0), (x + 1.35, y0)), ((x + 1.35, y1), (x - 1.35, y1))):
            m.panel(p, q, GROUND + .3, 7.2, "7d8a8c", .08, 0 if plain else 1.35)


def portico(m, plain):
    a, b, y, wall = -16.6, 15.1, -39.7, -34.2
    base, top = 10.6, 13.4
    # The wall behind the columns, set back under the attic.
    m.box(X, (wall + -14.6) / 2, 38.4, -14.6 - wall, -1, 16.4, WALL, ROOF)
    for u, v in ((-20, a), (b, 18.4)):
        m.box((u + v) / 2, (-36.6 + wall) / 2, v - u, wall + 36.6, -1, base, WALL)
    m.box(X, (-36.6 + wall) / 2, 38.4, wall + 36.6, base, 16.4, WALL, ROOF)
    m.box(X, (y + wall) / 2, b - a, wall - y, -1, FLOOR, STEP, "ddc8bb")
    # Steps on three sides.
    for k in range(3 if plain else 6):
        n = 3 if plain else 6
        out, high = .3 + 3.3 * (n - 1 - k) / (n - 1), GROUND + (FLOOR - GROUND) * (k + 1) / n - .02
        m.box(X, (y - out - 36.6) / 2, b - a + 2 * out * .8, -36.6 - y + out, -1, high, STEP)
    # The lintel.
    m.box(X, (y + -36.6) / 2, b - a, -36.6 - y, base, top - .5, TRIM)
    m.box(X, (y + -36.6) / 2 - .2, b - a + 1.2, -36.6 - y + 1, top - .5, top, TRIM, ROOF)
    m.face([(a, y, base), (a, wall, base), (b, wall, base), (b, y, base)], SHADE)
    pitch = (b - a - 1.5) / 9
    for k in range(10):
        x = a + .75 + k * pitch
        m.taper(x, y + .85, .66, .54, FLOOR - .1, base - .5, TRIM, 4 if plain else 10, start=45 if plain else 0)
        if not plain:
            m.box(x, y + .85, 1.7, 1.2, base - .55, base + .02, TRIM)
            m.box(x, y + .85, 1.6, 1.6, FLOOR - .1, FLOOR + .3, TRIM)
    bays(m, (a + .75, wall), (b - .75, wall), 9, plain, 2, piers=False)
    for u, v in ((-20, a), (b, 18.4)):
        bays(m, (u, -36.6), (v, -36.6), 1, plain, 1.9, piers=False)
    row(m, (a + .75, -36.6), (b - .75, -36.6), 9, 13.8, 15.3, 1.3)
    if plain:
        return
    m.box(X, (-36.6 - 14.6) / 2, 39.2, 22.8, 16.2, 16.9, TRIM, ROOF)
    for u, v in ((-20, a - .6), (b + .6, 18.4)):
        m.box((u + v) / 2, -36.6, v - u, 1.3, 12.3, 12.8, TRIM)
    word(m, X, y - .06, 11.25, "ALAMEDA HIGH SCHOOL", .62, .95, .92, .17, NAME)


def draw(m, plain):
    # The science building, a storey taller.
    front, back = -37.4, -15.6
    science = [(-132.8, -39.4), (-123.2, -39.4), (-123.2, front), (-87.4, front), (-87.4, -39.4), (-77.9, -39.4), (-77.9, back), (-132.8, back)]
    block(m, science, 16.7, 12.3, plain)
    bays(m, (-122.6, front), (-88, front), 11, plain, 2.1)
    row(m, (-122.6, front), (-88, front), 11, 13.4, 15.3, 1.7)
    bays(m, (-132.8, back), (-132.8, -39.4), 6, plain, 2.3)
    row(m, (-132.8, back), (-132.8, -39.4), 6, 13.4, 15.3, 1.8)
    bays(m, (-77.9, -20), (-77.9, back), 1, plain, 2.3, piers=False)
    row(m, (-77.9, -39.4), (-77.9, back), 6, 13.4, 15.3, 1.8)
    row(m, (-77.9, back), (-132.8, back), 15, 13.4, 15.3, 1.7)
    row(m, (-77.9, back), (-132.8, back), 15, 8, 10.2, 1.7)
    for x in (-128, -82.6):
        door(m, x, -39.4, plain)
        row(m, (x - 2, -39.4), (x + 2, -39.4), 2, 13.4, 15.3, 1.2)
    m.box(-105.3, front - .5, 4.6, 1.2, -1, 11, TRIM)
    m.panel((-106.4, front - 1.1), (-104.2, front - 1.1), GROUND, 9.8, BRONZE, .1)
    m.box(-97.5, -11.9, 38.2, 8, -1, 6.8, BACK, ROOF)

    # The central building.
    f, r = -36.2, -14.6
    central = [(-64.2, -38.6), (-54.7, -38.6), (-54.7, f), (-16.6, f), (-16.6, -34.1), (15.1, -34.1), (15.1, f), (53.3, f), (53.3, -38.6), (63.2, -38.6), (63.2, -11), (53.3, -11), (53.3, r),
               (-54.7, r), (-54.7, -11), (-64.2, -11)]
    block(m, central, 12.9, 11.2, plain)
    bays(m, (-54.2, f), (-20.6, f), 9, plain)
    bays(m, (19, f), (52.8, f), 9, plain)
    for x in (-59.5, 58.3):
        door(m, x, -38.6, plain)
    for a, b in ((53.3, 20), (-22, -54.7)):
        row(m, (a, r), (b, r), 9, 7.4, 10, 2.1)
        row(m, (a, r), (b, r), 9, 3, 5.6, 2.1)
    for side in ((63.2, -38.6), (63.2, -29)), ((63.2, -21), (63.2, -11)), ((-64.2, -29), (-64.2, -38.6)), ((-64.2, -11), (-64.2, -21)):
        bays(m, *side, 2, plain, piers=False)
    m.box(X + .2, (-27 + r) / 2, 60.8, r + 27, 12, 16.4, WALL, ROOF)
    for u in (-31, 18.8):
        row(m, (u + .8, -27), (u + 10.2, -27), 4, 14.3, 15.4, 1.4)
        if not plain:
            m.box(u + 5.6 if u > 0 else u + 5.5, (-27 + r) / 2, 11.6, r + 27.8, 16.1, 16.8, TRIM, ROOF)
    portico(m, plain)

    # The auditorium behind, its stage house, and the low buildings at the back.
    m.gable(X, -6.2, 31.7, 33, -1, 16.3, 17.6, BACK, ROOF, over=0)
    m.box(X, -1, 38.4, 26, -1, 6.8, BACK, ROOF)
    m.box(-.8, 15.4, 25.1, 10.8, -1, 20.3, WALL, ROOF)
    if not plain:
        m.box(-.8, 15.4, 25.6, 11.3, 19.7, 20.6, TRIM, ROOF)
    m.box(-11.7, 19.4, 1.6, 1.6, 20, 22.6, SHADE)
    m.box(-14.6, 9, 2.6, 3, 10, 18, WALL, ROOF)
    m.box(-4.2, 15.6, 38.4, 10, -1, 11, WALL, ROOF)
    m.box(9, 29.4, 50, 20, -1, 11.2, BACK, ROOF)
    m.box(42.3, 28, 17.4, 23.2, -1, 8.4, BACK, ROOF)
    m.box(26, 18.5, 18, 4, -1, 8.4, BACK, ROOF)
    m.box(-27.5, 29.6, 23.6, 19.6, -1, 8.2, BACK, ROOF)
    m.box(-32.5, 14.2, 13, 11.6, -1, 8, BACK, ROOF)

    # The hall at the far end. Its windows are a guess to match.
    hall = [(76.8, -38), (82, -38), (82, -40.7), (128, -40.7), (128, -37.6), (132.7, -37.6), (132.7, -15.6), (128, -15.6), (128, -10.5), (76.8, -10.5)]
    block(m, hall, 12.9, 11.2, plain)
    bays(m, (82.5, -40.7), (127.5, -40.7), 12, plain)
    bays(m, (132.7, -37), (132.7, -16), 5, plain)
    row(m, (127, -10.5), (78, -10.5), 11, 7.4, 10, 2.1)

    arcade(m, -78, -64.1, plain)
    arcade(m, 63.1, 76.9, plain)
