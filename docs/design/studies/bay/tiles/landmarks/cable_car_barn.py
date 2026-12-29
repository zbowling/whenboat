"""The Cable Car Barn and Powerhouse: a red brick block with tall arched windows, a long raised roof, and its round chimney on
a square foot over Washington Street. The front is on Mason Street, at -y, and Washington Street is at -x, up the hill."""
import math

PLACE = (-122.411920, 37.794915)
TURN = 98.8
SITE = [(-43.5, 26.8), (1.8, 26.8), (1.8, 33), (43.4, 33), (43.4, 18.2), (19.3, 18.2), (19.3, 10), (14.8, 10), (14.8, -31), (-0.3, -31),
        (-0.3, -34), (-43.5, -34)]

BRICK, DARK, COPING, ROOF = "b9604c", "99503f", "8b8c86", "bf8a7c"
SEAM, OCHRE, SKY, FRAME, GLASS, DOOR = "a9aba6", "d8c08a", "dfeaec", "d5d9d2", "19455e", "4e6468"
# The map's hill is steeper than the real one, so the parts behind stand higher than the scan has them.
MAIN, BACK, ARM = 16, 19, 20.6
LEFT, RIGHT, FRONT = -41.8, 13.3, -31.5
CHIMNEY = -39.1, 8.5


def along(a, b, at):
    long = math.dist(a, b)
    return a[0] + (b[0] - a[0]) * at / long, a[1] + (b[1] - a[1]) * at / long


def window(m, a, b, at, wide, low, high, arch=0, bars=True):
    """A window with a brick hood, and pale bars across its panes."""
    def part(u, v, z0, z1, color, out, round_=0):
        m.panel(along(a, b, u), along(a, b, v), z0, z1, color, out, round_)
    l, r = at - wide / 2, at + wide / 2
    part(l - .35, r + .35, low - .3, high + .35, DARK, .08, arch and arch + .35)
    part(l, r, low, high, FRAME, .14, arch)
    if not bars:
        part(l + .15, r - .15, low + .15, high - .15, GLASS, .2, arch and arch - .15)
        return
    middle, waist = (l + r) / 2, high - arch - .1 if arch else (low + high) / 2
    for u, v in ((l + .15, middle - .08), (middle + .08, r - .15)):
        part(u, v, low + .15, waist - .08, GLASS, .2)
        if not arch:
            part(u, v, waist + .08, high - .15, GLASS, .2)
    if arch:
        part(l + .15, r - .15, waist + .08, high - .15, GLASS, .2, min(arch - .15, high - .3 - waist))


def parapet(m, a, b, z, rim=.8, wall=BRICK):
    turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    m.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, math.dist(a, b) + .5, .6, z - .2, z + rim, wall, COPING, turn)


def skylight(m, x0, y0, x1, y1, z, high):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, z - .1, z + .4, COPING)
    m.hip((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, z + .4, z + high, SKY, 0)


def chimney(m, plain):
    x, y = CHIMNEY
    n = 8 if plain else 16
    m.box(x, y, 5.4, 6.4, -1, MAIN + 2, BRICK)
    # The square foot narrows to a round shaft, its corners cut off on the way.
    def ring(a, b, cut, z):
        return [(x + u, y + v, z) for u, v in ((a, -b + cut), (a, b - cut), (a - cut, b), (-a + cut, b), (-a, b - cut), (-a, -b + cut),
                                              (-a + cut, -b), (a - cut, -b))]
    m.loft(ring(2.7, 3.2, .02, MAIN + 2), ring(2.7, 3.2, .5, MAIN + 4.6), BRICK)
    m.loft(ring(2.7, 3.2, .5, MAIN + 4.6), [(x + 2.35 * math.cos(t), y + 2.35 * math.sin(t), MAIN + 7.6) for t in (math.pi / 8 * (2 * k - 1) for k in range(8))], BRICK)
    m.taper(x, y, 2.3, 2.15, MAIN + 7.4, 30.6, BRICK, n)
    m.taper(x, y, 2.45, 2.45, 30.4, 31.6, DARK, n, top="6f4a42")


def draw(m, plain):
    # The two storeys on Mason Street
    m.prism([(LEFT, FRONT), (-1.8, FRONT), (-1.8, -29.4), (RIGHT, -29.4), (RIGHT, 11.5), (LEFT, 11.5)], -1, MAIN, BRICK, ROOF)
    # Where the cars come in, behind, and the arm toward Jackson Street
    m.prism([(LEFT, 11), (17.8, 11), (17.8, 19.7), (3.3, 25.2), (LEFT, 25.2)], -1, BACK, BRICK, ROOF)
    m.prism([(3.3, 19.7), (41.9, 19.7), (41.9, 31.5), (3.3, 31.5)], -1, ARM, BRICK, ROOF)
    # The raised roof, in standing seams over a band of windows
    low, high = MAIN + 1.6, MAIN + 3.6
    m.box(-11.3, 5.4, 49, 10.6, MAIN - .5, low, OCHRE)
    m.gable(-13, 5.4, 46, 11.8, low - .1, low, high, OCHRE, SEAM, "x", .3)
    m.box(9.8, -10, 6.8, 16, MAIN - .5, MAIN + 4.6, OCHRE, SEAM)
    chimney(m, plain)
    skylight(m, -28.2, -19.8, -18.2, -14.2, MAIN, 2.1)
    skylight(m, -10.8, -19.8, -.8, -14.2, MAIN, 2.1)
    skylight(m, -29, 15.2, 0, 20.2, BACK, 1.8)
    if plain:
        for a, b, n in (((LEFT, 4), (LEFT, FRONT), 6), ((LEFT, FRONT), (-1.8, FRONT), 7)):
            for k in range(n):
                at = math.dist(a, b) * (k + .5) / n
                m.panel(along(a, b, at - 1.4), along(a, b, at + 1.4), 9.9, 14.5, GLASS, .1, 1.4)
        return

    for a, b, z in (((LEFT, 5), (LEFT, FRONT), MAIN), ((LEFT, FRONT), (-1.8, FRONT), MAIN), ((-1.8, -29.4), (RIGHT, -29.4), MAIN),
                    ((RIGHT, -29.4), (RIGHT, 11), MAIN), ((LEFT, 25.2), (LEFT, 12), BACK), ((3.3, 25.2), (LEFT, 25.2), BACK),
                    ((17.8, 11), (-11, 11), BACK), ((17.8, 19.7), (41.9, 19.7), ARM), ((41.9, 19.7), (41.9, 31.5), ARM),
                    ((41.9, 31.5), (3.3, 31.5), ARM), ((3.3, 31.5), (3.3, 25.2), ARM)):
        parapet(m, a, b, z)

    # Washington Street, down the hill to the corner: seven arches, the lower windows, and the arched doors for the cars
    side = (LEFT, 5.2), (LEFT, FRONT)
    long = math.dist(*side)
    for k in range(7):
        window(m, *side, 5.2 + 4.55 * k, 2.7, 10, 14.6, 1.35)
    for k in range(3, 7):
        window(m, *side, 5.2 + 4.55 * k, 2, 4.3 if k > 4 else 6.1, 7.9, 0)
    # Mason Street
    front = (LEFT, FRONT), (-1.8, FRONT)
    for k in range(8):
        window(m, *front, 3 + 4.85 * k, 2.8, 10, 14.6, 1.4)
        window(m, *front, 3 + 4.85 * k, 2.5, 2.9, 7.5, 0)
    wing = (-1.8, -29.4), (RIGHT, -29.4)
    for k in range(3):
        window(m, *wing, 2.7 + 4.85 * k, 2.8, 10, 14.6, 1.4)
        window(m, *wing, 2.7 + 4.85 * k, 2.5, 1.9, 7.5, 0)
    for a, b in (side, front, wing):
        for z in (8.6, 9.2, 15.2):
            m.panel(a, b, z, z + .3, DARK, .25)
    # The museum's door and canopy at the corner
    m.box(LEFT + 6.4, FRONT - .7, 7, 1.4, 7.1, 8, DOOR, SEAM)
    # Car doors: the map's street climbs to z = 12 here
    door = (LEFT, 25.2), (LEFT, 11.8)
    for at in (3.4, 9.6):
        m.panel(along(*door, at - 2.6), along(*door, at + 2.6), 10.6, 17.9, DARK, .1, 1.5)
        m.panel(along(*door, at - 2.2), along(*door, at + 2.2), 10.6, 17.5, DOOR, .18, 1.3)
    # The far end's walls, their windows a guess
    for a, b, n in (((RIGHT, -29.4), (RIGHT, 11), 8), ((41.9, 19.7), (41.9, 31.5), 2), ((17.8, 19.7), (41.9, 19.7), 5)):
        for k in range(n):
            head = 14.3 if a[0] == RIGHT else 18.8
            window(m, a, b, math.dist(a, b) * (k + .5) / n, 2.4, head - 3.6, head, 1, False)
    # Panes under the raised roof
    for y, a, b in ((.1, -35, 6), (10.7, 6, -35)):
        for k in range(12):
            u, v = a + (b - a) * (k + .08) / 12, a + (b - a) * (k + .92) / 12
            m.panel((u, y), (v, y), MAIN + .5, low - .15, GLASS, .1)
    for k in range(15):  # seams
        x = -35 + 3.1 * k
        for s in (-1, 1):
            m.rod((x, 5.4 + s * 6, low + .02), (x, 5.4, high + .05), .07, "8f928d", 3)
    # Flags' poles on Mason Street, vents and the arm's skylight
    for x in (-36, -31, -26):
        m.taper(x, FRONT + .5, .13, .07, MAIN, MAIN + 6.5, "e6e4dc", 5)
    for x, y, s, z in ((-32, -7, 1.6, MAIN), (-14, -7, 1.6, MAIN), (-22, -25.5, 1.3, MAIN), (-4, -25.5, 1.3, MAIN), (25, 26, 3, ARM), (6, 15, 2.2, BACK)):
        m.box(x, y, s, s, z - .1, z + 1.1, SEAM)
    skylight(m, 31, 22.5, 36.5, 28.5, ARM, 1.6)
