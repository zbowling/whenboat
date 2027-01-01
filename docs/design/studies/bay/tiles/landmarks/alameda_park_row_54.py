"""Yellow two-storey shops on Park Street. The front is at -y. People know it by:
1. the plain yellow front under a deep cream cornice, with a boxed vent in the middle of it,
2. four paired upper windows in cream frames, with a cream ornament over the middle,
3. one long awning over the shops, red for two thirds and pink and white at the right end,
4. a small balcony under the left window,
5. the tall yellow side wall with two notches over the low neighbor on the left."""
from landmarks.kit import Wall

PLACE = (-122.244087, 37.763132)
TURN = 60.7
SITE = [(-9.0, -14.9), (-9.2, 13.3), (-1.6, 13.4), (-1.6, 10.2), (1.1, 10.2), (1.1, 14.9), (9.2, 14.8), (9.2, -16.2)]
MACHINES = [(-4.6, 3.2, 1.1, 1.6, 4.0, 5.7), (4.6, 3.4, 1.1, 1.2, 4.0, 5.8)]
MACHINES: list = []  # those were the valleys of the folded roof, not machines
OUTLINE = [(-7.5, -13.3), (7.5, -13.3), (7.5, 13.3), (2.7, 13.3), (2.7, 8.7), (-3.1, 8.7), (-3.1, 11.8), (-7.5, 11.8)]
SLANT = (-.07, -13.3, 5.5)  # the street runs at an angle to the side walls

WALL, CREAM, ROOF = "dcb45f", "ebe1c9", "aaaa9f"
RED, LINE, PINK, WHITE = "b64a5b", "cd7883", "e08db3", "f5e8ed"
GLASS, SHOP, BLUE, ROSE, IRON, VENT = "19455e", "19394e", "8296a3", "e3a49c", "5f5a55", "4d4f52"

W, E, S, N = -7.5, 7.5, -13.3, 5.5
LOW = -7.63  # the neighbor on the left bends away toward the back
WELL = -6.5  # how far in the notches on the left reach
FOLD = [(WELL, 10.1), (-3.2, 8.75), (.3, 10.3), (4, 8.8), (E, 10.2)]  # the roof's two valleys, from the scan
TOP, BAND = 10.2, 9.15
OUT, HIGH, LIP, HEM = 1.2, 3.95, 3.1, 2.78  # the awning


def body(m, plain):
    m.prism([(W, S), (E, S), (E, N), (LOW, N)], -1, 4, WALL, ROOF)
    m.box(0, S + .25, E - W, .5, 4, TOP, WALL, CREAM)
    y = S + .5
    for (x0, z0), (x1, z1) in zip(FOLD, FOLD[1:]):
        m.face([(x0, y, z0), (x1, y, z1), (x1, N, z1), (x0, N, z0)], ROOF)
        m.face([(x1, N, 4), (x0, N, 4), (x0, N, z0), (x1, N, z1)], WALL)
    m.face([(E, y, 4), (E, N, 4), (E, N, 10.2), (E, y, 10.2)], WALL)
    if plain:
        m.prism([(W, y), (WELL, y), (WELL, N), (W, N)], 4, 10.1, WALL, ROOF)
    else:
        m.face([(WELL, N, 4), (WELL, y, 4), (WELL, y, 10.1), (WELL, N, 10.1)], WALL)
        m.prism([(W, y), (WELL, y), (WELL, -5.7), (W, -5.7)], 4, 10.1, WALL, ROOF)
        m.prism([(W, -3.3), (WELL, -4.4), (WELL, .2), (W, .2)], 4, 10.1, WALL, ROOF)
        m.prism([(W, 2.5), (WELL, 1.4), (WELL, N), (W, N)], 4, 10.1, WALL, ROOF)
        for low in (-3.3, 2.5):  # a window in each slanted wall
            w = Wall(m, (W, low), (WELL, low - 1.1))
            w.flat(.25, 1.2, 4.4, 6.5, IRON)
            w.flat(.4, 1.05, 4.55, 6.35, GLASS, 2)
    # The low parts at the back, from the scan. No photo shows them.
    m.prism([(W, N), (E, N), (E, 8.7), (LOW, 8.7), (LOW, N)], -1, 7.3, WALL, ROOF)
    m.prism([(LOW, 8.7), (-3.1, 8.7), (-3.1, 11.8), (LOW, 11.8)], -1, 3.4, WALL, ROOF)
    m.prism([(2.7, 8.7), (E, 8.7), (E, 13.3), (2.7, 13.3)], -1, 2.7, WALL, ROOF)


def window(w, x, plain):
    """Two tall panes in a cream frame with a ledge over and under it."""
    if plain:
        return w.flat(x + .15, x + 1.75, 5.1, 7.05, GLASS)
    w.flat(x, x + 1.9, 5, 7.15, CREAM)
    for a in (x + .2, x + 1.04):
        w.flat(a, a + .66, 5.15, 7, GLASS, 2)
        w.flat(a, a + .66, 5.95, 6.1, IRON, 3)
    w.block(x - .1, x + 2, 7.15, 7.35, .35, CREAM)
    w.block(x - .1, x + 2, 4.82, 5, .35, CREAM)


def awning(m, w, plain):
    """Stripes side by side, each down the slope and over the hem."""
    split, long = 10.2, E - W
    stripes = [(0, split, RED), (split, long, PINK)] if plain else []
    if not plain:
        n = 17
        for k in range(n):
            a, b = split * k / n, split * (k + 1) / n
            stripes += [(a, b - .15, RED), (b - .15, b, LINE)]
        n = 15
        for k in range(n):
            stripes.append((split + (long - split) * k / n, split + (long - split) * (k + 1) / n, WHITE if k % 2 else PINK))
    for a, b, color in stripes:
        slope = [w.at(a, LIP, OUT), w.at(b, LIP, OUT), w.at(b, HIGH, 0), w.at(a, HIGH, 0)]
        m.face(slope, color)
        m.face([w.at(a, HEM, OUT), w.at(b, HEM, OUT), w.at(b, LIP, OUT), w.at(a, LIP, OUT)], color)
    for a, b, color in ((0, split, RED), (split, long, PINK)):  # from below
        m.face([w.at(a, HEM, 0), w.at(b, HEM, 0), w.at(b, HEM, OUT), w.at(a, HEM, OUT)], color)
    for x, color in ((0, RED), (long, PINK)):
        end = [w.at(x, HEM, 0), w.at(x, HEM, OUT), w.at(x, LIP, OUT), w.at(x, HIGH, 0)]
        m.face(end if x else end[::-1], color)
    if not plain:  # the shops' names are too small for letters
        for a, b, color in ((1.2, 3.3, CREAM), (6, 7.9, "d9a3a8"), (11.4, 14, WHITE)):
            w.flat(a, b, HEM + .02, LIP - .02, color, out=OUT + .15)


def draw(m, plain):
    body(m, plain)
    w = Wall(m, (W, S), (E, S))
    if plain:
        w.block(0, 15, BAND, TOP, .5, CREAM)
    else:
        w.block(0, 15, BAND, 9.38, .3, CREAM)
        w.block(0, 15, 9.38, 9.9, .46, CREAM)
        w.block(0, 15, 9.9, TOP, .62, CREAM)
        # The boxed vent, wider at the top, with a dark face.
        ring = lambda half, z: [w.at(7.3 + x, z, o) for x, o in ((-half, .95), (half, .95), (half, .3), (-half, .3))]
        m.loft(ring(.35, 9.3), ring(.6, 10.45), WALL)
        m.face(ring(.6, 10.45), WALL)
        m.face(ring(.35, 9.3)[::-1], WALL)
        m.face([w.at(7.3 + x, z, 1.12) for x, z in ((-.28, 9.5), (.28, 9.5), (.45, 10.25), (-.45, 10.25))], VENT)
        # The ornament, a low cream crest.
        m.face([w.at(7.3 + x, z, .15) for x, z in ((-.95, 7.75), (.95, 7.75), (.45, 8.05), (0, 8.35), (-.45, 8.05))], CREAM)
    for x in (.8, 4.6, 7.8, 11.95):
        window(w, x, plain)
    awning(m, w, plain)

    if plain:
        for a, b in ((.3, 4.1), (5.4, 8.2), (10.3, 13.2)):
            w.flat(a, b, .6, 2.7, SHOP)
        return
    # The balcony under the left window.
    w.block(.45, 2.85, 4.12, 4.28, .75, IRON)
    w.block(.5, 2.8, 4.28, 4.55, .7, "cfa552")
    spots = [(.5, .05), (.5, .7), (1.27, .7), (2.03, .7), (2.8, .7), (2.8, .05)]
    for (a, c), (b, d) in zip(spots, spots[1:]):
        m.rod(w.at(a, 4.98, c), w.at(b, 4.98, d), .05, IRON, 3)
    for a, c in spots[1:5]:
        m.rod(w.at(a, 4.5, c), w.at(a, 4.98, c), .05, IRON, 3)

    # The shops, from left to right.
    w.shop(dict(n=1, frame="c79d4c"), .25, 2.1, .1, 2.7, False)
    w.door(dict(color=CREAM), 2.15, 3, .1, 2.6, False)
    w.shop(dict(n=1, frame="c79d4c"), 3.05, 4.2, .1, 2.7, False)
    w.door(dict(color=BLUE), 4.55, 5.3, .1, 2.6, False)
    w.shop(dict(n=3, frame=BLUE, base=.2), 5.5, 8.3, .5, 2.7, False)
    w.door(dict(color="a98a4c"), 8.7, 9.55, .1, 2.6, False)
    w.shop(dict(n=3, frame=ROSE, base=.3, door=[2]), 10.3, 13.5, .1, 2.7, False)
