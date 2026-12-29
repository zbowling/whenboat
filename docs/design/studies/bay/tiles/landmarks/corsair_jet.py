"""Corsair jet: a gray and white Navy A-7 on a slanted blue pylon, over a planted bed at Alameda Point. Its nose, over the wide
intake, points along x."""
import math

PLACE = (-122.294395, 37.779940)
TURN = 351
SITE = [(-7.5, -7), (9, -7), (9, 7), (-7.5, 7)]

GRAY, PALE, DARK, GLASS = "b9c1c6", "f2f1ec", "3b444c", "33505f"
BLUE, RED, NAVY, GREEN = "3f63ae", "c9503f", "33466f", "5f7350"
LEAVES, FLOWERS = "5f9458", "dfc255"


def draw(m, plain):
    m.loft([(-3, -.45, -.5), (-.7, -.45, -.5), (-.7, .45, -.5), (-3, .45, -.5)],
           [(-.7, -.35, 3.8), (1., -.35, 3.8), (1., .35, 3.8), (-.7, .35, 3.8)], BLUE)
    n = 6 if plain else 14
    m.hull([(6.75, 4.1, .6, .5), (5, 4.25, .68, .72), (2, 4.45, .78, 1), (-1.5, 4.5, .75, 1), (-4, 4.6, .66, .8), (-6, 4.7, .45, .45)],
           GRAY, PALE, n)
    m.hull([(8.05, 4.95, .03, .03), (7.75, 4.95, .26, .26), (7, 4.95, .44, .44), (5.6, 5, .56, .55), (2.5, 4.95, .6, .55)], PALE if plain else GRAY, PALE, n)
    m.hull([(6.3, 5.35, .05, .04), (5.6, 5.45, .32, .34), (4.5, 5.52, .36, .4), (3.2, 5.45, .28, .1)], GLASS, n=n)
    for s in (-1, 1):
        def side(points):
            """The same outline on both sides, its top up."""
            p = [(x, s * y, z) for x, y, z in points]
            return p if s < 0 else p[::-1]
        m.blade(side([(-1.9, .5, 5.45), (-3.2, 5.95, 5.2), (-2., 5.95, 5.2), (3, .5, 5.45)]), .16, GRAY, PALE)
        m.blade(side([(-5.7, .4, 4.75), (-6.5, 2.8, 4.7), (-5.8, 2.8, 4.7), (-3.9, .4, 4.75)]), .1, GRAY, PALE)
        if plain:
            continue
        for y, z, r, color, front, back in ((2.6, 4.35, .3, PALE, 2.4, -2.2), (3.9, 4.45, .16, GREEN, .5, -2.1)):
            m.box(-1, s * y, 1.8, .1, z, 5.4, PALE)
            hull = [(front, z, .02, .02), (front - .6, z, r * .8, r * .8), (front - 1.6, z, r, r), (back + 1, z, r, r), (back, z, r * .3, r * .3)]
            Shift(m, s * y).hull(hull, color, n=8)
        # The star in its circle, the red mark by the intake.
        for r, color, out in ((.5, NAVY, .8), (.28, PALE, .84)):
            disc = [(3.6 + r * math.cos(t * math.pi / 6), s * out, 4.65 + r * math.sin(t * math.pi / 6)) for t in range(12)]
            m.face(disc if s < 0 else disc[::-1], color)
        mark = [(5.2, s * .74, 4.2), (6.6, s * .67, 3.95), (6.6, s * .67, 4.5)]
        m.face(mark if s < 0 else mark[::-1], RED)
    m.blade([(-5.3, 0, 5), (-2.4, 0, 5.3), (-5.2, 0, 7.9), (-6.2, 0, 7.9)], .14, PALE)
    if plain:
        return
    m.face([(6.77, .5 * math.sin(k * math.pi / 6), 4.1 + .4 * math.cos(k * math.pi / 6)) for k in range(12)][::-1], DARK)
    m.blade([(-5.38, 0, 5.2), (-4.95, 0, 5.2), (-5.85, 0, 7.4), (-6.12, 0, 7.4)], .18, RED)
    for k in range(9):
        a = k * 2 * math.pi / 9
        x, y = -1.8 + 2.6 * math.cos(a), 2 * math.sin(a)
        m.dome(x, y, .95, -.3, 1.05 + .2 * (k % 3), LEAVES, 7, 2)
        if k % 3 == 0:
            m.dome(x * 1.35 + .6, y * 1.6, .4, -.3, .5, FLOWERS, 6, 2)


class Shift:
    """The model, moved sideways."""

    def __init__(self, m, y):
        self.m, self.y = m, y

    def face(self, points, color):
        self.m.face([(x, y + self.y, z) for x, y, z in points], color)

    def hull(self, *a, **k):
        type(self.m).hull(self, *a, **k)
