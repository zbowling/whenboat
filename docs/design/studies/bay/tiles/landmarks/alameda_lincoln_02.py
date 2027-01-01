"""Goodwill on Lincoln Avenue: a low store of gray blocks behind a parking lot, known by the bright blue band along its whole front, the part of
the band that stands out over the doors with the name in white, the blue wall under it, the sign box on the gray wall above, and the wide shop
windows with pale blinds on both sides. The front is on Lincoln Avenue, at -y."""
from landmarks.kit import Wall

PLACE = (-122.241459, 37.767142)
TURN = 331.6
SITE = [(-13.5, -14.5), (-13.5, 14.5), (13.8, 14.5), (13.8, -14.5)]
MACHINES = [(-8.9, 6.6, 2.2, 2.9, 4.5, 5.3)]
MACHINES: list = []
OUTLINE = [(-11.6, -11.4), (12.3, -11.4), (12.3, 13.1), (-11.6, 13.1)]

BLOCK, CAP, ROOF = "bab9b3", "8b8d88", "b5b5b5"
BAND, PAINT, LOGO, WHITE = "2b7bd4", "3f72c2", "7fabd8", "eef1f0"
FRAME, GLASS, BLIND = "d3d8d6", "19394e", "c3d8d2"

W, E, S, N = -11.6, 12.3, -11.4, 13.1  # the store's walls
RIDGE, LOW, HIGH, PARAPET = .5, 4.3, 4.8, 5.45  # the roof falls a little to both sides, behind a level front
LEFT, RIGHT = -4.45, 4.95  # the part of the band over the doors
UNDER = 3

LETTERS = {  # bars in metres: left, right, low, high
    "G": (.5, [(0, .15, 0, .75), (.15, .5, .6, .75), (.15, .5, 0, .15), (.35, .5, .15, .4)]),
    "O": (.5, [(0, .15, 0, .75), (.35, .5, 0, .75), (.15, .35, .6, .75), (.15, .35, 0, .15)]),
    "D": (.5, [(0, .15, 0, .75), (.35, .5, .1, .65), (.15, .4, .6, .75), (.15, .4, 0, .15)]),
    "W": (.77, [(0, .15, 0, .75), (.31, .46, .15, .55), (.62, .77, 0, .75), (.15, .62, 0, .15)]),
    "I": (.15, [(0, .15, 0, .75)]),
    "L": (.42, [(0, .15, 0, .75), (.15, .42, 0, .15)])}


def shed(m, x0, x1, y0, y1, z0, z1):
    """Walls under a roof that rises from x0 to x1."""
    low = [(x0, y0, -1), (x1, y0, -1), (x1, y1, -1), (x0, y1, -1)]
    top = [(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)]
    m.loft(low, top, BLOCK)
    m.face(top, ROOF)


def window(w, x0, x1, panes, plain):
    """Wide panes with pale blinds that leave clear glass at the top."""
    a, b = x0 - W, x1 - W
    w.flat(a, b, .7, 2.7, GLASS, 1)
    wide = (b - a) / panes
    for k in range(panes):
        w.flat(a + k * wide + .15, a + (k + 1) * wide - .15, .8, 2.25, BLIND, 2)


def name(w, x, z):
    for c in "GOODWILL":
        wide, bars = LETTERS[c]
        for a, b, low, high in bars:
            w.flat(x + a, x + b, z + low, z + high, WHITE, 1)
        x += wide + .22


def draw(m, plain):
    shed(m, W, RIDGE, S, 9.4, LOW, HIGH)
    shed(m, -2.5, RIDGE, 9.4, N, 4.68, HIGH)
    shed(m, RIDGE, E, S, N, HIGH, LOW)
    # The lower roof at the back corner, from the scan. Its lower strip along the left side is where the map has the next building.
    shed(m, W, -2.5, 9.4, N, 3.4, 4.1)

    # The front wall stands above the roof. The sides and the back are in no photo, so they stay plain.
    m.box((W + E) / 2, S + .2, E - W, .4, -1, PARAPET - .15, BLOCK)
    m.box((W + E) / 2, S + .2, E - W + .2, .6, PARAPET - .15, PARAPET, CAP)

    front = Wall(m, (W, S), (E, S))
    window(front, -10.1, -5.05, 2, plain)
    window(front, 5.5, 11.45, 2, plain)
    front.flat(LEFT - W, RIGHT - W, -.5, UNDER + .1, PAINT, 1)
    front.flat(-1.9 - W, 2.1 - W, .2, 2.65, FRAME, 2)
    for a, b in ((-1.75, -.7), (-.5, 1), (1.2, 1.95)):
        front.flat(a - W, b - W, .3, 2.5, GLASS, 3)

    # The blue band, and its part over the doors.
    front.block(.2, LEFT - W + .3, UNDER, 4.1, .9, BAND)
    front.block(RIGHT - W - .3, E - W - .2, UNDER, 4.1, .9, BAND)
    front.block(LEFT - W, RIGHT - W, UNDER - .05, 4.3, 1.7, BAND)
    sign = Wall(m, (LEFT, S - 1.7), (RIGHT, S - 1.7))
    if plain:
        sign.flat(2.5, 7.2, 3.35, 3.95, WHITE, 1)
    else:
        # The letters are larger than the real ones, so that they can be read from afar.
        name(sign, 2.35, 3.26)
        sign.flat(1.55, 2.05, 3.26, 4.01, LOGO, 1)

    # The sign box over the band.
    front.block(-.4 - W, .5 - W, 4.35, 5.25, .6, LOGO)
    front.flat(-.3 - W, .1 - W, 4.5, 5.15, WHITE, out=.75)
