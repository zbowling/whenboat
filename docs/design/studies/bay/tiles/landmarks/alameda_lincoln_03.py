"""Gim's Chinese Kitchen: a small shop on Lincoln Avenue. Known by its flat pale front, taller than the roofs behind it; the dark green
shopfront set into that front; the red sign that stands out over the sidewalk; the dark flue beside it; and two low gables side by side
behind, with a lower part and a lean-to at the back. The front is at -y."""
from landmarks.kit import Wall

PLACE = (-122.241621, 37.766644)
TURN = 151.5
SITE = [(-5.6, -11.3), (-5.6, 7.8), (-4.2, 7.8), (-4.3, 9.4), (-0.7, 9.4), (-0.7, 10.4), (5.6, 10.4), (5.6, -11.3)]
MACHINES = [(-2.2, -0.0, 0.7, 2.9, 4.4, 5.4)]
MACHINES: list = []  # what the scan has there is the ridge of the roof, and the flue is drawn
OUTLINE = [(-4.1, -8.8), (4.1, -8.8), (4.1, 8.9), (0.8, 8.9), (0.8, 7.9), (-2.7, 7.9), (-2.7, 6.3), (-4.1, 6.3)]

FRONT, CAP, GREEN, SIDE, ROOF = "d5dad9", "bcc3c3", "4c7059", "d3c9b4", "95958a"
RED, CREAM, FRAME, DOOR, GLASS, FLUE = "cf3f35", "f1e6d0", "d9ddd6", "39463f", "19394e", "62676a"

W, E = -4.1, 4.1
S, SHOP = -8.8, -8.45  # the front, and the shopfront set back in it
MID, BACK = 3, 6.3     # where the roof steps down, and where the last low parts begin
TOP = 5.6


def gables(m, y0, y1, edge, valley, ridge):
    """Two pitched roofs side by side, their ridges front to back, on walls."""
    m.prism([(W, y0), (E, y0), (E, y1), (W, y1)], -1, edge, SIDE, ROOF)
    for x0, z0, x1, z1 in ((W, edge, 0, valley), (0, valley, E, edge)):
        x = (x0 + x1) / 2
        m.face([(x0, y0, z0), (x, y0, ridge), (x, y1, ridge), (x0, y1, z0)], ROOF)
        m.face([(x, y0, ridge), (x1, y0, z1), (x1, y1, z1), (x, y1, ridge)], ROOF)
        for low, y in ((1, y0), (0, y1)):  # the ends under the roof
            ends = [(x0, y, edge), (x1, y, edge), (x1, y, z1 + .001), (x, y, ridge), (x0, y, z0 + .001)]
            m.face(ends if low else ends[::-1], SIDE)


def draw(m, plain):
    # The heights of the roofs are the scan's. No photo shows the east side or the back, so they stay plain.
    gables(m, -8.2, MID, 4.4, 4.45, 5.45)
    gables(m, MID - .1, BACK, 2.95, 3.5, 4.1)
    m.box(-.95, (BACK + 7.9) / 2 - .05, 3.5, 1.7, -1, 2.2, SIDE, ROOF)
    a, b = (.8, BACK - .1), (E, 8.9)  # the lean-to
    ring = lambda near, far: [(a[0], a[1], near), (b[0], a[1], near), (b[0], b[1], far), (a[0], b[1], far)]
    m.loft(ring(-1, -1), ring(3.2, 2.7), SIDE)
    m.face(ring(3.2, 2.7), ROOF)

    # The front: a wall set back, and the pale face around it.
    m.panel((W + .2, SHOP), (E - .1, SHOP), -1, 3.8, GREEN, 0)
    m.box(0, (S - 8.2) / 2, E - W, -8.2 - S, 3.7, TOP, FRONT, CAP)
    m.box(W + .16, (S - 8.2) / 2, .32, -8.2 - S, -1, 3.7, FRONT)
    m.box(E - .08, (S - 8.2) / 2, .16, -8.2 - S, -1, 3.7, FRONT)

    shop = Wall(m, (W, SHOP), (E, SHOP))
    shop.flat(3.4, 4.45, 0, 2, DOOR)
    shop.flat(3.4, 4.45, 2, 2.5, FRAME)
    shop.flat(4.8, 7.45, .6, 2.5, FRAME)
    shop.flat(7.55, 8.02, 0, 2.5, FRAME)
    if plain:
        shop.flat(4.9, 7.35, .7, 2.4, GLASS, 2)
    else:
        shop.flat(3.5, 4.35, 2.1, 2.4, GLASS, 2)
        shop.flat(4.9, 6.06, .7, 2.4, GLASS, 2)
        shop.flat(6.19, 7.35, .7, 2.4, GLASS, 2)
        shop.flat(7.64, 7.93, .15, 2, GLASS, 2)
        shop.flat(7.64, 7.93, 2.12, 2.4, GLASS, 2)
        Wall(m, (W, S), (E, S)).block(0, E - W, TOP - .18, TOP + .02, .16, CAP)

    # The sign, read from both sides. Its words are too fine for the map, so its two large lines are bands.
    y0, y1, x0, x1 = -11, -8.7, -.06, .24
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, 3.8, 5.27, RED)
    for side in (Wall(m, (x1, y0), (x1, S)), Wall(m, (x0, S), (x0, y0))):
        side.flat(.25, 1.95, 4.67, 4.93, CREAM)
        side.flat(.25, 1.95, 4.24, 4.5, CREAM)
    if not plain:
        m.box((x0 + x1) / 2, -9.6, .2, 1.5, 5.27, 5.45, CREAM)  # the row of bulbs on top

    m.box(-3.25, -5.5, .8, .6, 4.4, 7, FLUE)
