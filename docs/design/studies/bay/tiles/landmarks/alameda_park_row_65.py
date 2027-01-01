"""Orange shop row on Park Street, two storeys: burnt orange stucco over a lighter orange boarded band, a tall plain parapet on a ledge,
four pairs of white-framed windows, and three shopfronts framed in white over a stone foot, with a house door between the first two.
The front is on Park Street, at -y."""
from landmarks.kit import Wall, GLASS

PLACE = (-122.244974, 37.762045)
TURN = 61.2
SITE = [(-10.9, 11.9), (11.5, 11.9), (11.5, -14.8), (-10.9, -12.7)]
MACHINES = [(-5.7, 7.7, 2.6, 1.9, 8.7, 10.7), (0.2, 3.3, 1.6, 3.4, 8.7, 9.6)]
OUTLINE = [(-9.4, 10.4), (10.0, 10.4), (10.0, -13.2), (-9.4, -11.3)]
MACHINES: list = []  # the photos show an empty roof edge where the scan has a box; the other is part of the raised middle

ORANGE, BOARDS, LEDGE, TRIM = "c56a42", "d07a3c", "ad5938", "e9e5dd"
STONE, DOOR, SHOP, ROOF, DARK = "ab8573", "6b4637", "19394e", "dfdfdf", "4d3a34"

A, B = (-9.15, -11.25), (10, -13.15)  # the front's two ends: the street is at a slant to the side walls
TOP, FLAT = 9.8, 8.7
# The rest of the outline from the front's right end, with the height of the rim along each side.
SIDES = [(B, 9.2), ((10, -7.5), 9.2), ((9.5, -7.5), 9.2), ((9.5, 3.6), 9.2), ((10, 3.6), 9.2), ((10, 10.4), 9), ((-9.15, 10.4), 9),
         ((-9.15, 4.4), 9), ((-8.5, 4.4), 9), ((-8.5, -2.5), 9.4), ((-8.5, -4.5), 9.4), ((-9.15, -4.5), 9.4)]
WINDOWS = [(-7.6, -4.9), (-3.05, -.55), (1.6, 4.05), (6.2, 8.7)]


def rim(m, a, b, high):
    """A low wall along the roof's edge, .3 thick."""
    long = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5
    dx, dy = (b[0] - a[0]) / long * .3, (b[1] - a[1]) / long * .3
    m.prism([a, b, (b[0] - dy, b[1] + dx), (a[0] - dy, a[1] + dx)], FLAT, high, ORANGE)


def shopfront(w, x0, x1, panes, doors, plain):
    w.flat(x0, x1, .45, 2.6, TRIM)
    if plain:
        return w.flat(x0 + .2, x1 - .2, .6, 2.4, SHOP, 2)
    w.flat(x0, x1, -.5, .45, STONE)
    for a, b in panes:
        w.flat(a, b, .6, 2.42, SHOP, 2)
    for a, b in doors:
        w.flat(a, b, 0, 2.42, DOOR, 2)
        w.flat(a + .2, b - .2, .35, 2.2, SHOP, 3)


def draw(m, plain):
    m.prism([A] + [p for p, _ in SIDES], -1, FLAT, ORANGE, ROOF)
    m.prism([(-9.15, -4.5), (-8.5, -4.5), (-8.5, 4.4), (-9.15, 4.4)], -1, 5, ORANGE, ROOF)  # the floor of the light well
    m.prism([A, B, (B[0], B[1] + .5), (A[0], A[1] + .5)], FLAT, TOP, ORANGE)
    if not plain:
        # The left, right and back walls are plain: the photos show no openings on the sides, and none shows the back.
        for (a, high), (b, _) in zip(SIDES, SIDES[1:] + [(A, 0)]):
            rim(m, a, b, high)
        # The front's parapet comes down to the right side's in a slope.
        x, y = B[0], B[1] + .5
        side = [(y, 9.2), (y + .8, 9.2), (y, TOP)]
        m.face([(x, *p) for p in side], ORANGE)
        m.face([(x - .3, *p) for p in side[::-1]], ORANGE)
        m.face([(x, *side[1]), (x - .3, *side[1]), (x - .3, *side[2]), (x, *side[2])][::-1], ORANGE)
        m.face([(x, *side[1]), (x, *side[2]), (x - .3, *side[2]), (x - .3, *side[1])][::-1], ORANGE)
        m.gable(-.4, -1.2, 4.2, 12.4, FLAT - .1, 9, 9.7, ROOF, ROOF, over=0)  # the roof's raised middle, in the scan

    w = Wall(m, A, B)
    u = lambda x: (x + 8.9) * w.long / 18.99  # places along the front were measured with its left end at -8.9
    w.flat(.25, w.long - .25, 2.6, 4.05, BOARDS)
    w.block(0, w.long, 7.55, 7.8, .25, LEDGE)
    if not plain:
        w.block(0, w.long, TOP - .15, TOP + .05, .15, LEDGE)
    for a, b in WINDOWS:
        a, b = u(a), u(b)
        w.flat(a, b, 5, 6.8, TRIM)
        if plain:
            w.flat(a + .2, b - .2, 5.2, 6.6, GLASS, 2)
            continue
        w.block(a - .12, b + .12, 4.88, 5.02, .25, TRIM)
        pane = (b - a) * .36
        for p in (a + .16, b - .16 - pane):
            w.flat(p, p + pane, 5.17, 6.64, GLASS, 2)
            w.flat(p, p + pane, 5.86, 5.96, TRIM, 3)

    shopfront(w, u(-8.7), u(-2.75), [(u(-8.5), u(-6.5)), (u(-5.05), u(-2.95))], [(u(-6.3), u(-5.25))], plain)
    shopfront(w, u(-.75), u(2.5), [(u(-.57), u(1.45))], [(u(1.62), u(2.35))], plain)
    shopfront(w, u(3.3), u(8.8), [(u(3.48), u(4.95)), (u(6.75), u(8.6))], [(u(5.12), u(6.58))], plain)
    if plain:
        return
    w.flat(u(-2.6), u(-.9), 0, 2.6, TRIM)  # the door to the upper floor
    w.flat(u(-2.35), u(-1.15), 0, 2.38, DARK, 2)
    for a, b in ((0, .2), (w.long - .2, w.long)):  # the downspouts
        w.flat(a, b, .2, 7.55, TRIM)
    w.sign({"back": "none", "ink": TRIM, "text": "YC", "layer": 2}, u(4.6), u(6.3), 2.85, 3.75, plain)
    w.blade({"back": TRIM, "out": .7}, u(-4.2), u(-4), 4.1, 4.75, plain)
    w.blade({"back": DARK, "out": .7}, u(.4), u(.6), 4.2, 4.85, plain)
