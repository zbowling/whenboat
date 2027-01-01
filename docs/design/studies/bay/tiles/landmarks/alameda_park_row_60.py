"""Alameda Fire Department headquarters: a long, low brick building with a brown metal mansard all around it, bronze-framed windows right
under the eaves, a recessed entrance, and a brick upper floor set back behind a grey metal screen. The front is on Park Street, at -y, and
Encinal Avenue is at +x. The engine house behind it is another building."""
import math

from landmarks.kit import Wall

PLACE = (-122.243809, 37.762723)
TURN = 236.4
SITE = [(-23.2, 5.6), (-2.7, 5.6), (-2.7, 9.5), (23.2, 9.5), (23.2, -9.5), (-23.2, -9.5)]
MACHINES = [(0.3, -0.1, 1.5, 1.7, 6.7, 8.7)]
MACHINES: list = []  # the photos show no box on the upper roof; the two small ones they show are in draw
OUTLINE = [(-21.7, 4.1), (-21.7, -8.0), (21.7, -8.0), (21.7, 8.0), (-1.2, 8.0), (-1.2, 4.1)]

BRICK, MANSARD, SEAM, FASCIA = "94877b", "887e77", "6c635c", "62584f"
SCREEN, RIB, BRONZE, GLASS, FLAT, PALE = "81786f", "a0978d", "75634f", "19394e", "dfdfdf", "d5cec2"

W, E, S, N, BACK = -22, 20.7, -7.1, 4.9, 8  # the low walls; the wing at -x is less deep
EAVES, CREST, LOW_ROOF = 2.6, 3.95, 3.5
UW, UE, US = -1.7, 14.9, -2.1  # the upper floor's walls
TOP, HIGH_ROOF = 7.2, 6.7
DOOR, SIDE = (-11.2, -9), (3.3, 6.4)  # the recesses on the front and at the right end
DEEP = 1.5

EDGE = [(UW, 5.5), (-22.6, 5.5), (-22.6, -7.7), (21.3, -7.7), (21.3, BACK)]  # the mansard's foot, counterclockwise
RIDGE = [(UW, 4.2), (-21.2, 4.2), (-21.2, -6.2), (19.9, -6.2), (19.9, BACK)]


def mansard(m, plain):
    for a, b, c, d in zip(EDGE, EDGE[1:], RIDGE, RIDGE[1:]):
        long = math.dist(a, b)
        u = ((b[0] - a[0]) / long, (b[1] - a[1]) / long)
        out = (u[1], -u[0])
        m.face([(*a, EAVES - .15), (*b, EAVES - .15), (*b, EAVES + .1), (*a, EAVES + .1)], FASCIA)
        m.face([(*a, EAVES + .1), (*b, EAVES + .1), (*d, CREST), (*c, CREST)], MANSARD)
        m.face([(*d, LOW_ROOF), (*c, LOW_ROOF), (*c, CREST), (*d, CREST)], MANSARD)  # its inner side
        foot = [(p[0] - out[0] * .9, p[1] - out[1] * .9) for p in (a, b)]
        m.face([(*foot[0], EAVES - .15), (*foot[1], EAVES - .15), (*b, EAVES - .15), (*a, EAVES - .15)], FASCIA)
        if plain:
            continue
        # Standing seams, straight up the slope, in the part between the hips.
        run = lambda p: (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]
        first, last = max(0, run(c)), min(long, run(d))
        n = round((last - first) / 1.35)
        wide, rise = 1.4 if abs(u[0]) < .5 or a[1] > 0 else 1.5, CREST - EAVES - .1
        lift = math.hypot(wide, rise)
        ox, oz = rise / lift * .15, wide / lift * .15
        for k in range(n + 1):
            s = min(max(first + (last - first) * k / n, .1), long - .1)
            spot = lambda t, o, z: (a[0] + u[0] * t + out[0] * o, a[1] + u[1] * t + out[1] * o, z)
            low, high = (ox, EAVES + .1 + oz), (ox - wide * .93, CREST - rise * .07 + oz)
            m.face([spot(s - .05, *low), spot(s + .05, *low), spot(s + .05, *high), spot(s - .05, *high)], SEAM)


def rim(m, x0, x1, y0, y1, low, high, floor, wide, color):
    """A roof's edge that stands out over the walls and up around the roof."""
    ring = lambda d, z: [(x0 + d, y0 + d, z), (x1 - d, y0 + d, z), (x1 - d, y1 - d, z), (x0 + d, y1 - d, z)]
    m.loft(ring(.6, low), ring(0, low), color)  # its underside
    m.loft(ring(0, low), ring(0, high), color)
    m.loft(ring(0, high), ring(wide, high), color)
    m.loft(ring(wide, high), ring(wide, floor), color)
    m.face(ring(wide, floor), FLAT)


def screen(m, wall, x0, x1, plain):
    """The metal mesh that hangs in front of the upper floor."""
    wall.block(x0, x1, 4.9, 6.5, .5, SCREEN)
    if plain:
        return
    n = round((x1 - x0) / 1.35)
    for k in range(n + 1):
        s = x0 + .06 + (x1 - x0 - .12) * k / n
        wall.flat(s - .06, s + .06, 4.9, 6.5, RIB, out=.65)
    wall.flat(x0, x1, 4.9, 5.02, RIB, out=.65)


def bar(wall, x0, x1, z, plain):
    """The level bar across a group of windows."""
    if not plain:
        wall.flat(x0 + .15, x1 - .15, z - .05, z + .05, BRONZE, 3)


def draw(m, plain):
    # The low building, with its two recesses.
    m.prism([(W, S), (DOOR[0], S), (DOOR[0], S + DEEP), (DOOR[1], S + DEEP), (DOOR[1], S), (E, S), (E, SIDE[0]), (E - DEEP, SIDE[0]),
             (E - DEEP, SIDE[1]), (E, SIDE[1]), (E, BACK), (UW, BACK), (UW, N), (W, N)], -1, EAVES, BRICK, FASCIA)
    m.face([(-21.2, -6.2, LOW_ROOF), (UW, -6.2, LOW_ROOF), (UW, 4.2, LOW_ROOF), (-21.2, 4.2, LOW_ROOF)], FLAT)
    m.face([(UW, -6.2, LOW_ROOF), (19.9, -6.2, LOW_ROOF), (19.9, BACK, LOW_ROOF), (UW, BACK, LOW_ROOF)], FLAT)
    mansard(m, plain)

    # The upper floor.
    m.box((UW + UE) / 2, (US + BACK - .2) / 2, UE - UW, BACK - .2 - US, LOW_ROOF - .1, 6.6, BRICK)
    rim(m, UW - .45, UE + .45, US - .6, BACK, TOP - .32, TOP, HIGH_ROOF, .3, FASCIA)
    screen(m, Wall(m, (UW, US), (UE, US)), .4, UE - UW - .3, plain)
    screen(m, Wall(m, (UE, US), (UE, BACK)), .4, BACK - US - .5, plain)

    front, right, left = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, BACK)), Wall(m, (W, N), (W, S))
    pane = dict(frame=BRONZE, gap=0)
    for x0, x1, n in ((-17, -12.6, 4), (-7.4, -3, 4), (3.5, 5.9, 2), (9.7, 12.1, 2), (16, 18.5, 2)):
        front.windows(dict(pane, n=n), x0 - W, x1 - W, 1, 2.45, plain)
        bar(front, x0 - W, x1 - W, 1.75, plain)
    for y0, y1 in ((-4.2, -1.6), (-.2, 2.2)):
        right.windows(dict(pane, n=2), y0 - S, y1 - S, .35, 2.45, plain)
        bar(right, y0 - S, y1 - S, 1.5, plain)
    left.windows(dict(pane, n=2), N + 2.6, N + 4.8, .45, 2.45, plain)  # the rest of this end is behind hedges
    Wall(m, (DOOR[0], S + DEEP), (DOOR[1], S + DEEP)).shop(dict(frame=BRONZE, n=2, door=[0, 1]), .1, 2.1, .1, 2.45, plain)
    Wall(m, (E - DEEP, SIDE[0]), (E - DEEP, SIDE[1])).door(dict(color=PALE), .9, 2.1, .1, 2.3, plain)
    # The brick planters along both streets.
    for a, b in ((0, DOOR[0] - W), (DOOR[1] - W, E - W)):
        front.block(a, b, -1, .45, .9, BRICK, "707b59")
    right.block(0, SIDE[0] - S - .3, -1, .45, .6, BRICK, "707b59")
    if plain:
        return
    m.machine(-4.3, 1.2, 1.2, 1.4, LOW_ROOF, 4.7)
    m.machine(11, -4, 1.3, 1, LOW_ROOF, 4.4)
    front.flat(-8.8 - W, -7.75 - W, 1.95, 2.3, BRONZE)  # the address plate, left blank
    upper = Wall(m, (UW, BACK), (UW, US))
    upper.flat(BACK - .6, BACK + .2, 4.6, 5.4, GLASS)
    # The back of the wing is in no photo, so it stays plain.
