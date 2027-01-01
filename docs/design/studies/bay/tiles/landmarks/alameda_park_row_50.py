"""CrepeHaven building: a narrow slate-blue two-storey front with a cafe below.

What people know it by: the smooth gray-blue wall with a thin white cap, one long band of white-framed windows upstairs, the dark sign
with bright blue letters, and pale blue panels under the cafe's windows. The front is on Park Street, at -y."""
from landmarks.kit import GLASS, Wall

PLACE = (-122.242958, 37.763627)
TURN = 236.2
SITE = [(-5.5, 17.4), (5.5, 17.4), (5.5, -16.5), (-5.5, -16.6)]
MACHINES = [(-1.7, 12.7, 1.2, 1.5, 3.3, 4.6), (1.6, -9.5, 1.5, 0.8, 10.8, 11.6)]
OUTLINE = [(-4.0, 15.0), (-4.0, -15.1), (4.0, -15.0), (4.0, 15.1)]

WALL, CAP, ROOF = "77818d", "e9e9e4", "dfdfdf"
DARK, BOARD, LETTER, PANEL, SHADE, PANE = "34383f", "4c525e", "35b2f2", "8cc6e6", "a9bfc0", "19455e"

L, R, F = -4.05, 4.0, -15.0
IN = .6  # how far the openings lie behind the front
TOP = 10.6
SHOP_L, SHOP_R, SHOP_TOP = 2.3, 7.5, 4.5  # along the front, from its left end
BAND_L, BAND_R, BAND_LOW, BAND_TOP = .72, 7.4, 6.35, 8.05


def draw(m, plain):
    # The body: a low roof behind the front, then a higher one that falls to the back, and a one-storey part. No photo shows the
    # sides or the back, so they are plain.
    m.box((L + R) / 2, -12.9, R - L, 3, -1, 9.75, WALL, ROOF)
    a, b = -11.4, 10.4
    low = [(L, a, -1), (R, a, -1), (R, b, -1), (L, b, -1)]
    high = [(L, a, 11.25), (R, a, 11.25), (R, b, 9.8), (L, b, 9.8)]
    m.loft(low, high, WALL)
    m.face(high, ROOF)
    m.box((L + R) / 2, b - .15, R - L, .3, 9.6, 10.5, WALL, CAP)
    m.box((L + R) / 2, (b + 16.6) / 2, R - L, 16.6 - b, -1, 3.3, WALL, ROOF)

    w, long = Wall(m, (L, F + IN), (R, F + IN)), R - L
    front = Wall(m, (L, F), (R, F))
    # The front wall, left open where the windows and the cafe are.
    for x0, x1, z0, z1 in ((0, SHOP_L, -1, SHOP_TOP), (SHOP_R, long, -1, SHOP_TOP), (0, long, SHOP_TOP, BAND_LOW),
                           (0, BAND_L, BAND_LOW, BAND_TOP), (BAND_R, long, BAND_LOW, BAND_TOP), (0, long, BAND_TOP, TOP)):
        w.block(x0, x1, z0, z1, IN, WALL)
    m.box((L + R) / 2, F + IN / 2, long, IN + .1, TOP, TOP + .15, CAP)
    m.box((L + R) / 2, F + IN + .1, long, .3, 9.5, TOP, WALL)

    upstairs(w, plain)
    cafe(w, plain)
    # The door to the stairs.
    front.flat(.58, 1.65, .05, 2.35, DARK)
    if not plain:
        for z0, z1 in ((.3, 1.05), (1.25, 2.1)):
            front.flat(.8, 1.43, z0, z1, BOARD, 2)
        front.block(0, .65, 9.6, 9.78, .18, DARK)


def upstairs(w, plain):
    """One band of windows: a narrow one at each end and five pairs, with a low pane under each."""
    w.flat(BAND_L, BAND_R, BAND_LOW, BAND_TOP, CAP)
    if plain:
        return w.flat(BAND_L + .1, BAND_R - .1, BAND_LOW + .1, BAND_TOP - .1, PANE, 2)
    unit = (BAND_R - BAND_L) / 12
    for k in range(7):
        x0, x1 = BAND_L + unit * max(0, 2 * k - 1), BAND_L + unit * min(12, 2 * k + 1)
        w.flat(x0 + .08, x1 - .08, BAND_LOW + .1, BAND_LOW + .4, PANE, 2)
        w.flat(x0 + .08, x1 - .08, BAND_LOW + .52, BAND_TOP - .08, PANE, 2)
        if 0 < k < 6:
            mid = (x0 + x1) / 2
            w.flat(mid - .05, mid + .05, BAND_LOW + .52, BAND_TOP - .08, CAP, 3)


def cafe(w, plain):
    """The sign in five bays over the cafe's two windows and the entry between them."""
    sign = 2.92
    w.flat(SHOP_L, SHOP_R, 0, sign, DARK)
    w.flat(SHOP_L, SHOP_R, sign, SHOP_TOP, BOARD, 2)
    window_l, window_r = (SHOP_L + .1, 4.02), (5.35, SHOP_R - .1)
    for x0, x1 in (window_l, window_r):
        w.flat(x0, x1, 1.15, sign - .2, GLASS, 2)
        w.block(x0, x1, -.5, 1.1, .42, PANEL)
    bay = (SHOP_R - SHOP_L) / 5
    if plain:
        return w.flat(SHOP_L + .3, SHOP_R - .3, 3.45, 4, LETTER, 3)
    for x0, x1 in (window_l, window_r):
        w.flat(x0 + .05, x1 - .05, 2.25, sign - .2, SHADE, 3)
    w.flat(4.2, 5.17, .15, 2.2, GLASS, 2)
    w.flat(4.2, 5.17, 2.35, sign - .2, GLASS, 2)
    w.block(SHOP_L, SHOP_R, sign - .16, sign, .45, CAP)
    for k in range(1, 5):
        w.flat(SHOP_L + bay * k - .05, SHOP_L + bay * k + .05, sign, SHOP_TOP, CAP, 3)
    # The sign says CrepeHaven. Ten letters don't fit with strokes of 15 cm, so it has the first word, a letter to a bay.
    for k, letter in enumerate("CREPE"):
        w.words(letter, lambda u, v, k=k: w.at(SHOP_L + bay * k + u, 3.22 + v, .45), bay, .98, LETTER)
