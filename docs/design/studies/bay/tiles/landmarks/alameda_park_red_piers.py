"""Corner building with red piers.

Known by: the taller corner tower with red coping, fluted red piers and a red-framed medallion on both faces; the long cream
wall with its row of triple slits; the maroon band over ochre pillars and arched windows; the teal, black and blue shop fronts.
The back and the south end show in no photo and stay plain.
"""
PLACE = (-122.241830, 37.764979)
TURN = 236.3
SITE = [(19.6, 7.3), (20.0, -16.9), (-19.5, -16.8), (-20.0, 16.8), (-4.0, 16.9), (-4.0, 7.3)]
MACHINES = [(9.8, -5.9, 1.4, 0.8, 6.0, 7.6), (-11.0, 11.7, 1.1, 1.0, 6.0, 7.1), (-8.6, -0.0, 1.4, 3.5, 6.0, 7.4), (-6.4, -13.3, 5.8, 0.8, 6.0, 8.0), (-13.8, -6.1, 5.4, 0.8, 6.0, 8.0), (-13.3, -4.2, 1.5, 0.7, 6.0, 7.1), (-12.8, -12.5, 1.1, 2.5, 7.4, 8.3), (-15.3, -12.8, 2.5, 1.8, 7.4, 9.4)]
OUTLINE = [(18.2, 5.8), (-5.5, 5.8), (-5.5, 15.4), (-18.2, 15.3), (-18.2, -15.35), (18.2, -15.35)]

Y, X = -15.35, -18.2  # the front on Park Street, and the north side
ROOF, TOP = 6.0, 7.4
CREAM, FLUTE, LID = "d9d2c2", "e6e0d2", "dfdfdc"
RED, DEEP, MAROON = "a8574a", "8a4238", "85524f"
OCHRE, SKIRT, GLASS, DARK, SLIT = "bb8552", "cfc2a2", "19394e", "4a4038", "a69a86"
TEAL, BLACK, BLUE, WHITE = "2e9a92", "333436", "3d679c", "eeeae0"

# Letters three blocks wide and five tall, rows from the top.
FONT = {"A": "111 101 111 101 101", "Z": "111 001 010 100 111", "U": "101 101 101 101 111", "L": "100 100 100 100 111",
        "T": "111 010 010 010 010", "E": "111 100 110 100 111", "Q": "111 101 101 111 001", "I": "111 010 010 010 111",
        "B": "111 101 110 101 111", "R": "110 101 110 101 101", "D": "110 101 101 101 110", "V": "101 101 101 101 111",
        "M": "101 111 111 101 101", "Y": "101 101 010 010 010", "S": "111 100 111 001 111", "4": "101 101 111 001 001"}


def front(m, x0, x1, low, high, color, out=.15, arch=0):
    m.panel((x0, Y), (x1, Y), low, high, color, out, arch)


def side(m, y0, y1, low, high, color, out=.15, arch=0):
    """On the north side, from y0 at the back or left to y1 toward the front."""
    m.panel((X, y1), (X, y0), low, high, color, out, arch)


def words(m, text, middle, low, color, out, px=.12, pz=.12):
    """Block letters from long bars: single blocks would be rounded away in the apps."""
    x = middle - (len(text) * 4 - 1) * px / 2
    for ch in text:
        if ch != " ":
            grid = [[c == "1" for c in bits] for bits in FONT[ch].split()[::-1]]
            for lines, upright in ((grid, False), (list(zip(*grid)), True)):
                for k, line in enumerate(lines):
                    for run in re_runs(line):
                        i, j = (0, 3) if k == 2 and not upright else run  # a short middle bar is rounded away
                        if upright:
                            front(m, x + k * px, x + (k + 1) * px, low + i * pz, low + j * pz, color, out)
                        else:
                            front(m, x + i * px, x + j * px, low + k * pz, low + (k + 1) * pz, color, out)
        x += 4 * px


def re_runs(line):
    """The ends of each run of two or more filled blocks."""
    i = 0
    while i < len(line):
        j = i
        while j < len(line) and line[j]:
            j += 1
        if j - i > 1:
            yield i, j
        i = j + 1


def slits(face, a, b, low, high):
    n = int((b - a) / .74)
    for k in range(n):
        c = a + (b - a) * (k + .5) / n
        for d in (-.18, 0, .18):
            face(c + d - .045, c + d + .045, low, high, SLIT)


def pier(face, a, plain):
    face(a, a + 1.0, 3.3, 6.25, RED)
    if not plain:
        for d in (.17, .45, .73):
            face(a + d, a + d + .1, 3.3, 6.1, DEEP, .3)


def medallion(m, face, c):
    """An eight-sided red frame round a cream panel."""
    for half, low, high, color, out in ((.6, 5.35, 6.85, RED, .3), (.36, 5.6, 6.6, FLUTE, .45)):
        face(c, half, low, high, color, out)


def awning(m, x0, x1, low, high, deep, color):
    m.face([(x0, Y - deep, low + .25), (x1, Y - deep, low + .25), (x1, Y - .15, high), (x0, Y - .15, high)], color)
    m.face([(x0, Y - deep, low), (x1, Y - deep, low), (x1, Y - deep, low + .25), (x0, Y - deep, low + .25)], color)
    for x, turn in ((x0, 1), (x1, -1)):
        end = [(x, Y - .15, high), (x, Y - deep, low + .25), (x, Y - deep, low), (x, Y - .15, low)]
        m.face(end[::turn], color)


def draw(m, plain):
    m.prism(OUTLINE, -1, ROOF, CREAM, LID)

    # The corner tower, seven metres each way, and its coping.
    tx, ty = X + 3.6, Y + 3.6
    m.box(tx, ty, 7.2, 7.2, ROOF, 6.95, CREAM, LID)
    m.box(tx, ty, 7.5, 7.5, 6.95, TOP, RED, LID)

    def f(a, b, low, high, color, out=.15):
        front(m, a, b, low, high, color, out)

    def s(a, b, low, high, color, out=.15):
        # Along the north side, a and b are distances from the front corner.
        side(m, Y + a, Y + b, low, high, color, out)

    for a in (X, X + 6.2):
        pier(f, a, plain)
    for a in (0, 6.2):
        pier(s, a, plain)

    # The maroon band, round the corner.
    m.prism([(X - .35, Y - .35), (.4, Y - .35), (.4, Y), (X, Y), (X, 6.0), (X - .35, 6.0)], 2.25, 3.35, MAROON)
    awning(m, .6, 2.9, 2.3, 3.2, .7, MAROON)
    awning(m, 3.1, 7.6, 2.2, 3.45, .8, TEAL)
    awning(m, 13.2, 18.15, 2.2, 3.45, .9, BLUE)
    m.box(10.4, Y - .15, 5.1, .3, 2.95, 4.25, BLACK)
    m.box(10.4, Y - .35, 5.1, .7, 2.65, 2.85, WHITE)
    if plain:
        return

    def eight(point):
        def face(c, half, low, high, color, out):
            m.face([(*point(c + u, out), z) for u, z in ((-half + .18, low), (half - .18, low), (half, low + .22),
                    (half, high - .22), (half - .18, high), (-half + .18, high), (-half, high - .22), (-half, low + .22))], color)
        return face

    medallion(m, eight(lambda u, out: (u, Y - out)), X + 3.6)
    # On the north side u runs toward the front corner.
    medallion(m, eight(lambda u, out: (X - out, -u)), -(Y + 3.6))
    slits(f, X + .1, X + 2.9, 6.3, 6.85)
    slits(f, X + 4.3, X + 7.1, 6.3, 6.85)
    slits(s, .1, 2.9, 6.3, 6.85)
    slits(s, 4.3, 7.1, 6.3, 6.85)
    slits(f, X + 7.5, 18.1, 5.15, 5.65)
    f(X + 7.25, 18.2, 5.85, 6.0, LID)

    # Fluted cream pilasters, the barred window and two green strips.
    for x, low in ((-5.2, 3.35), (-1.0, 3.35), (8.4, 4.4), (17.6, 3.65)):
        f(x - .33, x + .33, low, 5.0, FLUTE)
        for d in (-.11, .11):
            f(x + d - .04, x + d + .04, low, 4.95, LID, .3)
    f(-7.2, -6.2, 3.5, 4.2, DARK)
    for d in (.2, .45, .7):
        f(-7.2 + d, -7.14 + d, 3.5, 4.2, LID, .3)
    for x in (.2, 1.2):
        f(x, x + .12, 3.4, 4.6, "7d9a80")

    # Ochre pillars, arched windows with paper flags, the door and the bay window.
    for a, b in ((X, -17.2), (-16.0, -15.1), (-12.1, -11.2), (-8.2, -7.3), (-5.0, -4.4), (-.8, .4)):
        f(a, b, 0, 2.25, OCHRE, .3)
    f(-17.2, -16.0, 0, 2.2, DARK)
    for a, b in ((-15.1, -12.1), (-11.2, -8.2), (-7.3, -5.0), (-3.2, -.8)):
        f(a, b, 0, .75, SKIRT)
        front(m, a + .05, b - .05, .8, 2.18, GLASS, .15, .55 if b < -8 else 0)
        for k in range(1, 3):
            x = a + (b - a) * k / 3
            f(x - .04, x + .04, .8, 1.9, SKIRT, .3)
    flags = ("d8b640", "3f78a8", "5c9458", "b8473c")
    for a in (-14.9, -11.0):
        for k in range(8):
            f(a + k * .33, a + k * .33 + .24, 1.25, 1.55, flags[k % 4], .45)
    f(-4.4, -3.2, 0, 2.2, OCHRE)
    f(-4.2, -3.4, 0, 2.05, WHITE, .3)
    f(-4.08, -3.52, .25, 1.9, GLASS, .45)

    # The shop under the small awning.
    f(.6, 2.9, 0, .8, OCHRE)
    f(.7, 2.8, .85, 2.15, GLASS)
    # Tea shop: white posts, tan base, lit window and door.
    for x in (3.1, 7.1):
        f(x, x + .5, 0, 2.3, WHITE, .3)
    f(3.6, 6.1, 0, .8, SKIRT)
    f(3.6, 6.1, .85, 2.15, GLASS)
    f(6.2, 7.1, 0, 2.15, DARK)
    # Eye shop: dark glass in black frames.
    f(7.9, 13.1, 0, 2.6, BLACK)
    for a, b in ((8.1, 10.0), (10.15, 11.5), (11.75, 12.9)):
        f(a, b, .15, 2.35, GLASS, .3)
    # Nail shop: pale wall, windows and a patterned screen.
    f(13.25, 18.2, 0, 2.3, FLUTE)
    f(13.4, 14.9, .95, 2.15, GLASS, .3)
    f(13.4, 14.9, .1, .85, "8296a8", .3)
    f(15.3, 16.4, .1, 2.15, GLASS, .3)
    f(16.7, 17.9, .8, 2.15, GLASS, .3)

    # The north side under the band. Trees hide its far part: the openings there are a guess.
    for a, b in ((0, .9), (2.2, 3.0), (5.9, 6.7), (9.6, 10.4), (13.3, 14.1), (17.0, 17.8), (20.4, 21.2)):
        s(a, b, 0, 2.25, OCHRE, .3)
    s(.9, 2.2, 0, 2.2, DARK)
    for a, b in ((3.0, 5.9), (6.7, 9.6), (10.4, 13.3), (14.1, 17.0), (17.8, 20.4)):
        s(a, b, 0, .75, SKIRT)
        s(a + .05, b - .05, .8, 2.15, GLASS)

    # Signs.
    words(m, "AZUL", -15.6, 2.5, "6fb4d8", .5, .17, .14)
    words(m, "TEQUILA BAR", -9.6, 2.5, "ddd0a0", .5, .15, .14)
    words(m, "AZUL", -3.0, 2.5, "6fb4d8", .5, .17, .14)
    words(m, "T4", 5.35, 2.65, WHITE, .95)
    words(m, "ALAMEDA", 10.4, 3.2, WHITE, .45, .16, .13)  # ALAMEDA EYES would be too narrow to read
    m.box(15.7, Y - 1.1, 2.4, .1, 2.2, 3.0, WHITE)
    words(m, "DIVA", 15.7, 2.3, "39406a", 1.3, .13, .12)
