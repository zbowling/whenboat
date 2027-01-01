"""Yellow house on Park Street, its front at -y. Known by: yellow clapboard with white trim, a steep gable with an arched window, a square
bay window under its own small roof and pediment, a side porch with brick steps and red doors, and a long low wing behind that is yellow
toward one yard and cream toward the other."""
from landmarks.kit import Wall

PLACE = (-122.244516, 37.761711)
TURN = 236.3
SITE = [(-5.7, -17.9), (-6.6, 18.2), (6.6, 18.2), (6.6, -9.5), (3.5, -9.5), (3.5, -17.9)]
MACHINES = [(-1.4, -11.2, 2.4, 4.6, 5.7, 7.7)]
# What the scan shows there is the gable itself, not a machine.
MACHINES: list = []
OUTLINE = [(-4.2, -15.4), (1.2, -15.4), (1.2, -12.6), (2.6, -12.6), (2.6, -7.5), (4.7, -7.5), (4.7, 17.4), (-5.1, 17.4), (-5.1, 11.6), (-4.45, 11.6),
           (-4.45, -7.5), (-4.2, -7.5)]

YELLOW, CREAM, TRIM = "e6b53c", "e8d9ae", "f2ede1"
SHINGLE, ROOF, AWNING = "74746f", "9f9f95", "45474a"
GLASS, RED, BLUE, BROWN, BRICK, GREY, IRON = "19394e", "9c3f45", "3f7fb5", "93503a", "a5614f", "a8a49a", "55575a"

W, E, MID, S, N = -4.2, 1.2, -1.5, -15.4, -7.5  # the gabled house
EAVES, CREST = 5.7, 8.4
LEFT, RIGHT, TOP, CROSS, BACK = -4.45, 4.7, .4, 11.6, 17.4  # the wing behind it, and the cross gable at its end
END = -5.1


def slab(m, points, thick, top, edge, under=YELLOW):
    """A piece of roof with a thickness, its corners counterclockwise from above."""
    low = [(x, y, z - thick) for x, y, z in points]
    m.face(points, top)
    m.face(low[::-1], under)
    m.loft(low, points, edge)


def window(w, x0, x1, z0, z1, plain, n=1, rail=False, frame=TRIM):
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS, 1)
    w.flat(x0 - .15, x1 + .15, z0 - .15, z1 + .15, frame, 1)
    wide = (x1 - x0 + .12) / n
    for k in range(n):
        w.flat(x0 + k * wide, x0 + (k + 1) * wide - .12, z0, z1, GLASS, 2)
    if rail:
        w.flat(x0, x1, (z0 + z1) / 2 - .05, (z0 + z1) / 2 + .05, frame, 3)


def door(w, x0, x1, z0, z1, color, plain, glass=True):
    if plain:
        return w.flat(x0, x1, z0, z1, color, 1)
    w.flat(x0 - .15, x1 + .15, z0, z1 + .15, TRIM, 1)
    w.flat(x0, x1, z0, z1, color, 2)
    if glass:
        w.flat(x0 + .2, x1 - .2, z0 + .6, z1 - .2, GLASS, 3)


def house(m, plain):
    m.prism([(W, S), (E, S), (E, N), (W, N)], -1, EAVES, YELLOW)
    m.face([(W, S, EAVES), (E, S, EAVES), (MID, S, CREST)], YELLOW)
    m.face([(E, N, EAVES), (W, N, EAVES), (MID, N, CREST)], YELLOW)
    y0, y1, o = S - .45, N + .25, .4
    top, low = CREST + .15, EAVES - o + .15
    slab(m, [(E + o, y0, low), (E + o, y1, low), (MID, y1, top), (MID, y0, top)], .28, SHINGLE, TRIM)
    slab(m, [(W - o, y1, low), (W - o, y0, low), (MID, y0, top), (MID, y1, top)], .28, SHINGLE, TRIM)

    front, left, right = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S)), Wall(m, (E, S), (E, N))
    if plain:
        front.flat(2.3, 3.1, 4.8, 6.5, GLASS, 1)
    else:
        for w, a, b in ((front, 0, .22), (front, 5.18, 5.4), (left, 7.68, 7.9), (right, 0, .22)):
            w.flat(a, b, -.2, EAVES - .3, TRIM, 1)
        for a, b in ((.22, 1.3), (4.1, 5.18)):
            front.flat(a, b, .7, .95, TRIM, 1)
        front.flat(2.15, 3.25, 4.65, 6.7, TRIM, 1, .55)
        front.flat(2.35, 3.05, 4.8, 6.5, GLASS, 2, .35)
        front.flat(2.35, 3.05, 5.65, 5.77, TRIM, 3)
    window(left, 1.5, 2.25, 1.5, 3.4, plain, rail=True)
    window(left, 3.9, 4.5, 4.45, 5.15, plain, rail=True)
    door(right, .95, 1.8, .92, 2.95, RED, plain)
    # The chimney where the house meets the wing.
    m.box(.35, N + .7, .5, .5, 6, 7.9, GREY)
    m.taper(.35, N + .7, .38, .2, 7.9, 8.5, YELLOW, 4, 45)


def bay(m, plain):
    a, b, y = -2.85, -.2, S - .8
    m.prism([(a, y), (b, y), (b, S + .1), (a, S + .1)], -1, 3.75, YELLOW)
    ring = lambda d, z: [(a - d, y - d, z), (b + d, y - d, z), (b + d, S + .05, z), (a - d, S + .05, z)]
    m.prism([p[:2] for p in ring(.25, 0)], 3.72, 3.95, YELLOW)
    m.loft(ring(.42, 3.95), ring(-.1, 4.5), SHINGLE)
    m.face(ring(.42, 3.95)[::-1], YELLOW)
    m.prism([p[:2] for p in ring(-.1, 0)], 4.5, 4.62, TRIM)
    # The small pediment over the middle.
    c, f, back = (a + b) / 2, y - .5, S - .2
    for s in (-1, 1):
        q = [(c + s * .85, f, 3.95), (c + s * .85, back, 3.95), (c, back, 4.6), (c, f, 4.6)]
        slab(m, q if s > 0 else q[::-1], .15, SHINGLE, TRIM)
    m.face([(c - .7, f + .05, 3.9), (c + .7, f + .05, 3.9), (c, f + .05, 4.45)], YELLOW)

    front = Wall(m, (a, y), (b, y))
    sides = Wall(m, (b, y), (b, S)), Wall(m, (a, S), (a, y))
    if plain:
        front.flat(.3, 2.35, 1.35, 3.2, GLASS, 1)
        return
    front.flat(0, 2.65, .45, 3.3, TRIM, 1)
    for x in (.3, 1.4):
        front.flat(x, x + .95, 1.35, 3.18, GLASS, 2)
        front.flat(x, x + .95, 2.22, 2.32, TRIM, 3)
        front.flat(x, x + .95, .75, 1.03, YELLOW, 2)
    front.flat(.15, 2.5, 3.4, 3.62, "f0d689", 1)  # the lettering is too small for the map, so it is a pale band
    for w in sides:
        w.flat(0, .8, .45, 3.3, TRIM, 1)
        w.flat(.2, .62, 1.35, 3.18, GLASS, 2)
        w.flat(.2, .62, 2.22, 2.32, TRIM, 3)
        w.flat(.2, .62, .75, 1.03, YELLOW, 2)
    for w, long in ((front, 2.65), (sides[0], .8), (sides[1], .8)):
        w.block(0, long, 1.1, 1.26, .32, TRIM)
        w.block(0, long, .45, .66, .32, TRIM)


def porch(m, plain):
    x1, y0 = 2.6, -12.6
    m.prism([(E - .1, y0), (x1, y0), (x1, N + .1), (E - .1, N + .1)], -1, 4, YELLOW)
    m.prism([(E - .1, y0 - .15), (x1 + .15, y0 - .15), (x1 + .15, N), (E - .1, N)], 4, 4.22, TRIM, ROOF)
    slab(m, [(E, -15.2, 3.95), (2.95, -15.2, 3.5), (2.95, y0 + .25, 3.5), (E, y0 + .25, 3.95)], .2, SHINGLE, TRIM)
    door(Wall(m, (E, y0), (x1, y0)), .3, 1.15, .92, 2.95, RED, plain)
    side = Wall(m, (x1, y0), (x1, N))
    window(side, .6, 1.1, 2.05, 2.6, plain)
    window(side, 3, 3.65, 1.25, 3.25, plain, rail=True)
    # The porch's floor and the steps down to the sidewalk.
    m.face([(E, -14.9, .9), (2.44, -14.9, .9), (2.44, y0, .9), (E, y0, .9)], BRICK)
    m.face([(2.44, -14.9, -1), (2.44, y0, -1), (2.44, y0, .9), (2.44, -14.9, .9)], BRICK)
    for k in range(5):
        y, z = -14.9 - .5 * k, .9 - .18 * k
        m.face([(1.5, y, -1), (2.56, y, -1), (2.56, y, z), (1.5, y, z)], BRICK)
        if k < 4:
            m.face([(1.5, y - .5, z - .18), (2.56, y - .5, z - .18), (2.56, y, z - .18), (1.5, y, z - .18)], BRICK)
    for x, end, high in ((1.4, -15.6, .8), (2.7, -14.6, 1.1)):  # the plastered sides of the steps
        foot = [(x - .12, -17.1), (x + .12, -17.1), (x + .12, end), (x - .12, end)]
        rim = [(*p, z) for p, z in zip(foot, (.3, .3, high, high))]
        m.loft([(*p, -1) for p in foot], rim, CREAM)
        m.face(rim, CREAM)
        if not plain:
            m.rod((x, -16.9, 1.2), (x, end, high + .85), .04, IRON, 3)
            for k in range(4):
                y, z = -16.9 + (end + 16.9) * k / 3, 1.2 + (high - .35) * k / 3
                m.rod((x, y, z - .9), (x, y, z), .035, IRON, 3)


def wing(m, plain):
    low, high, side, r = 5.7, 7.2, 6.05, 14.6
    # Yellow on the left, cream in front and on the right. No photo shows the back, so it is plain.
    m.face([(LEFT, N, -1), (MID, N, -1), (MID, N, high - .6), (LEFT, N, low)], YELLOW)
    m.face([(MID, N, -1), (RIGHT, N, -1), (RIGHT, N, side + .1), (TOP, N, high + .1), (MID, N, high - .6)], CREAM)
    m.face([(LEFT, CROSS, -1), (LEFT, N, -1), (LEFT, N, low), (LEFT, CROSS, low)], YELLOW)
    m.face([(RIGHT, N, -1), (RIGHT, BACK, -1), (RIGHT, BACK, 5.8), (RIGHT, N, 5.8)], CREAM)
    m.box(RIGHT - .12, (N + BACK) / 2, .24, BACK - N, 5.8, 6.45, CREAM)
    slab(m, [(LEFT - .35, CROSS, low - .05), (LEFT - .35, N + .26, low - .05), (TOP, N + .26, high), (TOP, CROSS, high)], .2, ROOF, TRIM)
    m.face([(TOP, N, high), (RIGHT - .2, N, side), (RIGHT - .2, r + .3, side), (TOP, r + .3, high)], ROOF)
    m.face([(LEFT, r + .3, low), (LEFT, CROSS - .01, low), (TOP, CROSS - .01, high), (TOP, r + .3, high)], ROOF)
    m.face([(RIGHT - .2, r + .3, side), (LEFT, r + .3, low), (TOP, r + .3, high)], CREAM)

    # The cross gable at the far end.
    eaves, crest = 5.85, 6.65
    m.face([(END, BACK, -1), (END, CROSS, -1), (END, CROSS, eaves), (END, r, crest), (END, BACK, eaves)], YELLOW)
    m.face([(END, CROSS, -1), (LEFT, CROSS, -1), (LEFT, CROSS, eaves), (END, CROSS, eaves)], YELLOW)
    m.face([(RIGHT, BACK, -1), (END, BACK, -1), (END, BACK, eaves), (RIGHT, BACK, eaves)], CREAM)
    x0, x1 = END - .15, RIGHT - .2
    slab(m, [(x0, CROSS - .2, eaves), (x1, CROSS - .2, eaves), (x1, r, crest + .05), (x0, r, crest + .05)], .2, ROOF, TRIM)
    slab(m, [(x0, r, crest + .05), (x1, r, crest + .05), (x1, BACK + .17, eaves), (x0, BACK + .17, eaves)], .2, ROOF, TRIM)

    left, right, front = Wall(m, (LEFT, CROSS), (LEFT, N)), Wall(m, (RIGHT, N), (RIGHT, BACK)), Wall(m, (E, N), (RIGHT, N))
    for a, b, n in ((12, 17, 5), (5, 10, 4)):
        window(left, a, b, 4.15, 5.05, plain, n)
    for a, b, n in ((12, 16.7, 5), (5, 10, 4)):
        window(left, a, b, 1, 2.4, plain, n)
    window(left, .8, 1.9, 4.6, 5.1, plain, 2)
    door(left, .9, 1.8, .1, 2.2, BLUE, plain, False)
    door(left, 17.3, 18.15, .1, 2.3, BROWN, plain)
    left.awning(dict(color=AWNING, out=.95), 16.6, 18.7, 2.6, 3.4, plain)

    window(front, 1.75, 3.25, 4.25, 5.1, plain, 2)
    door(front, 2.45, 3.3, .15, 2.1, BLUE, plain, False)
    if not plain:
        window(front, 1.68, 1.95, 1.4, 1.95, plain)
    front.awning(dict(color=AWNING, out=.9), 1.6, 3.5, 2.3, 3.1, plain)
    for a, b, z0, z1 in ((10.5, 11.3, 4.35, 5.3), (13.2, 14.3, 4.35, 5.3), (17, 18, 4.35, 5.3), (12.2, 12.8, 1.5, 2.5), (14.9, 15.5, 1.5, 2.5),
                         (19.9, 20.5, 1.5, 2.5)):
        window(right, a, b, z0, z1, plain, frame="d8ccab")


def draw(m, plain):
    house(m, plain)
    bay(m, plain)
    porch(m, plain)
    wing(m, plain)
