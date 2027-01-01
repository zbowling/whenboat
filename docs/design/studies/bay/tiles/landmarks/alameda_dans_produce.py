"""Dan's Produce: an open-fronted fruit market on a parking lot. What people know it by:
- the long, low canopy of corrugated sheets in green and faded stripes, sloping down to the lot
- the red band above it with DAN'S in yellow at its left end
- the row of red bins heaped with fruit under the canopy's edge, and blue crates at the right
- the white lattice end wall with a green arch, and the mint-green cold store beside it
- yellow boards at the left end, by the cafe
The front faces the lot, at -y. The buildings behind and to both sides are others."""
from landmarks.kit import Wall

PLACE = (-122.244126, 37.764498)
TURN = 241.8
SITE = [(-8.8, 5.3), (8.9, 5.3), (8.8, -1.4), (6.4, -1.4), (6.4, -5.3), (-8.8, -5.3)]
MACHINES: list = []  # the photos show nothing on the canopy
OUTLINE = [(-7.3, 3.8), (-7.3, -3.8), (4.9, -3.8), (4.9, 0.1), (7.3, 0.1), (7.3, 3.8)]

W, E, FRONT, BACK = -7.3, 4.9, -3.8, 3.8
INNER, CREST = .6, 1.5  # the market's back wall, and where the canopy meets the flat roof
ROOF, PALE, MINT, MINT_DARK, GREEN = "d4cabf", "e6e3d8", "a8c6b4", "7fa592", "3f6650"
LATTICE = "d2d5cc"
RED, YELLOW, BOARDS, WOOD, INSIDE, LIT = "a83a40", "f0cf3c", "c99c4c", "a08462", "6e5442", "19394e"
SHEETS = ("7f8f7e", "a3aa96", "899783", "aaa67e", "7f8f7e", "9da693")
FRUIT = ("e9a24a", "dccb9a", "e8c648", "e58a3c", "b9bf62", "ead06a")


def slope(y):
    """The canopy's height: 2.2 m at its edge, 3.25 m at the flat roof, as in the scan."""
    return 2.2 + (y - FRONT) * 1.05 / (CREST - FRONT)


def canopy(m, plain):
    n = 1 if plain else 13
    for k in range(n):
        a, b = W + (E - W) * k / n, W + (E - W) * (k + 1) / n
        m.face([(a, FRONT, 2.2), (b, FRONT, 2.2), (b, CREST, 3.25), (a, CREST, 3.25)], "93a189" if plain else SHEETS[k % len(SHEETS)])
    low = .2
    m.face([(W, CREST, 3.25 - low), (E, CREST, 3.25 - low), (E, FRONT, 2.2 - low), (W, FRONT, 2.2 - low)], "66705f")
    m.face([(W, FRONT, 2.2 - low), (E, FRONT, 2.2 - low), (E, FRONT, 2.2), (W, FRONT, 2.2)], GREEN)
    m.face([(E, FRONT, 2.2 - low), (E, CREST, 3.25 - low), (E, CREST, 3.25), (E, FRONT, 2.2)], GREEN)
    m.face([(W, CREST, 3.25 - low), (W, FRONT, 2.2 - low), (W, FRONT, 2.2), (W, CREST, 3.25)], GREEN)


def end(m, x0, x1, y0, y1, color):
    """An end wall whose top follows the canopy."""
    ring = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    m.loft([(*p, -1) for p in ring], [(*p, slope(p[1]) - .2) for p in ring], color)


def name(m, y, x, low, high):
    """DAN'S in bars 15 cm thick."""
    t, mid = .15, (low + high) / 2
    bar = lambda a, b, z0, z1: m.face([(a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1)], YELLOW)
    wide = .62
    bar(x, x + t, low, high)  # D, its right corners cut
    bar(x + t, x + wide - .12, low, low + t)
    bar(x + t, x + wide - .12, high - t, high)
    bar(x + wide - t, x + wide, low + .1, high - .1)
    x += wide + .2
    bar(x, x + t, low, high)  # A
    bar(x + wide - t, x + wide, low, high)
    bar(x + t, x + wide - t, high - t, high)
    bar(x + t, x + wide - t, mid - .13, mid + .02)
    x += wide + .2
    bar(x, x + t, low, high)  # N
    bar(x + .55, x + .7, low, high)
    m.face([(x + t, y, high - .24), (x + .55, y, low), (x + .55, y, low + .24), (x + t, y, high)], YELLOW)
    x += .7 + .18
    bar(x, x + t, high - .26, high)  # '
    x += t + .18
    for z in (low, mid - t / 2, high - t):  # S
        bar(x, x + wide, z, z + t)
    bar(x, x + t, mid + t / 2, high - t)
    bar(x + wide - t, x + wide, low + t, mid - t / 2)


def draw(m, plain):
    # The closed part behind the stalls, its flat roof, and the raised front with the sign.
    m.box((W + E) / 2, (INNER + BACK) / 2, E - W - .4, BACK - INNER, -1, 3.05, INSIDE)
    m.box((W + E) / 2, (CREST + BACK) / 2, E - W, BACK - CREST, 3.05, 3.25, PALE, ROOF)
    m.box((W + E) / 2, 3.65, E - W, .3, 3.25, 4.2, PALE)
    sign = Wall(m, (W, 3.5), (E, 3.5))
    sign.flat(.1, sign.long - .1, 3.36, 4.17, RED)
    canopy(m, plain)

    # The cold store.
    m.box(6.1, 1.95, 2.4, 3.7, -1, 2.55, MINT)
    m.box(6.1, 1.95, 2.4, 3.7, 2.55, 2.75, PALE, ROOF)

    # The ends: lattice with an arch on the right, yellow boards on the left.
    end(m, E - .2, E, -3, .1, LATTICE)
    end(m, W, W + .2, -1.35, INNER, BOARDS)
    back = Wall(m, (W, INNER), (E, INNER))
    if plain:
        back.flat(1.5, 10.5, .6, 2.6, LIT)
        m.box(-2.6, -3.1, 8.8, .9, -.4, .95, RED, FRUIT[0])
        return
    name(m, 3.2, -6.5, 3.44, 4.09)
    side = Wall(m, (E, -3), (E, .1))
    side.flat(.75, 2.35, -.4, 1.95, GREEN, 1, .8)
    side.flat(.95, 2.15, -.4, 1.75, BOARDS, 2, .6)
    store = Wall(m, (E, .1), (7.3, .1))
    store.flat(.35, 1.75, 0, 2.2, MINT_DARK)
    store.flat(.5, 1.6, .15, 2.05, MINT, 2)

    # Inside: lit shelves between boards, and a long stand of fruit.
    back.flat(.2, 2, 0, 2.8, BOARDS)
    back.flat(9.6, 12, 0, 2.8, BOARDS)
    for k in range(4):
        back.flat(2.5 + k * 1.8, 3.7 + k * 1.8, 1.7, 2.6, LIT)
    for k in range(7):
        m.box(-5.9 + k * 1.3, -1, 1.3, 1.1, -.4, 1.05, WOOD, FRUIT[(k * 2 + 1) % 6])
        m.box(-5.9 + k * 1.3, .1, 1.3, .7, -.4, 1.5, WOOD, FRUIT[(k * 2 + 4) % 6])

    # The bins at the canopy's edge, the crates, and the posts.
    for k, x in enumerate((-6.3, -5, -3.7, -2.1, -.8, 1)):
        m.box(x, -3.1, 1.15, .95, -.4, .85, RED)
        m.box(x, -3.1, .95, .75, .85, 1.05, FRUIT[k])
    m.box(3.4, -2.9, 1.3, 1, -.4, .95, "46699a")
    m.box(3.4, -2.9, 1.1, .8, .95, 1.2, FRUIT[3])
    for x in (-7.1, -2.9, .15, 4.6):
        m.box(x, -3.5 if x in (-7.1, 4.6) else -2.4, .18, .18, -1, slope(-3.5 if x in (-7.1, 4.6) else -2.4) - .2, PALE if x in (-7.1, 4.6) else WOOD)
    m.box(W + .1, -2.2, .2, 1.7, -1, 1.1, WOOD)  # the low fence beyond the boards
