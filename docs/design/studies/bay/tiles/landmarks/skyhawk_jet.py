"""Skyhawk jet: a gray A-4 with a blue tail and a long probe at its nose, climbing from a slim column in front of Encinal High
School. Its nose points along x."""
import math

PLACE = (-122.289274, 37.772971)
TURN = 87
SITE = [(-6.5, -5), (8.5, -5), (8.5, 5), (-6.5, 5)]

GRAY, PALE, GLASS, TIP = "aeb8bf", "dfe3e3", "5b7f92", "3b444c"
BLUE, RED, NAVY, COLUMN, LEAVES = "3b62b5", "c9503f", "33466f", "cdd2d4", "6b8a57"
AXIS, CLIMB = 6.6, math.tan(math.radians(7))


def up(x, z):
    """A height on the plane, from its axis, on the climb it is mounted at."""
    return AXIS + z + x * CLIMB


def draw(m, plain):
    n = 6 if plain else 14

    def body(sections, color, under=None):
        m.hull([(x, up(x, z), a, b) for x, z, a, b in sections], color, under, n)
    m.taper(0, 0, .42, .3, -.5, up(0, -.5), COLUMN, 6 if plain else 10)
    body([(6.4, 0, .03, .03), (6, 0, .18, .18), (4.8, .05, .42, .44), (3.2, .1, .56, .66), (1.5, .1, .62, .76), (-1, 0, .6, .7),
          (-3.5, .05, .5, .56), (-5.1, .12, .33, .34)], GRAY, PALE)
    body([(4.7, .4, .05, .04), (4.1, .55, .3, .32), (3.2, .65, .33, .34), (2.2, .65, .28, .18)], GLASS)
    for s in (-1, 1):
        def wing(points, thick, color, under):
            p = [(x, s * y, up(x, z)) for x, y, z in points]
            m.blade(p if s < 0 else p[::-1], thick, color, under)
        wing([(-2.2, .3, -.55), (-2.5, 4.15, -.45), (-1.4, 4.15, -.45), (2.3, .3, -.55)], .16, GRAY, PALE)
        wing([(-4.9, .3, .4), (-5.5, 1.75, .4), (-4.8, 1.75, .4), (-3.5, .3, .4)], .09, GRAY, PALE)
        if plain:
            continue
        # The intakes, the star in its circle and the stripe behind the cockpit.
        m.box(.9, s * .66, 1.7, .5, up(.9, -.1), up(.9, .62), GRAY)
        m.panel(*(((1.75, -.9), (1.75, -.45)) if s < 0 else ((1.75, .45), (1.75, .9))), up(1.7, -.05), up(1.7, .55), TIP, .03)
        for r, color, out in ((.36, NAVY, .62), (.2, PALE, .65)):
            disc = [(2.9 + r * math.cos(t * math.pi / 6), s * out, up(2.9, .1) + r * math.sin(t * math.pi / 6)) for t in range(12)]
            m.face(disc if s < 0 else disc[::-1], color)
    m.blade([(-4.7, 0, up(-4.7, .3)), (-1.9, 0, up(-1.9, .5)), (-4.4, 0, up(-4.4, 2.75)), (-5.3, 0, up(-5.3, 2.75))], .14, BLUE)
    if plain:
        return
    m.blade([(-4.75, 0, up(-4.75, .5)), (-4.35, 0, up(-4.35, .5)), (-4.95, 0, up(-4.95, 2.6)), (-5.3, 0, up(-5.3, 2.6))], .18, PALE)
    m.rod((2.2, -.64, up(2.2, -.15)), (7.55, -.6, up(7.55, .1)), .07, PALE)
    m.taper(0, 0, 1.5, 1.35, -.3, .7, LEAVES, 12)
