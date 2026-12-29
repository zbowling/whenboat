"""Salesforce Transit Center: four blocks of rippling white screens on splayed columns over First and Fremont streets, with a
garden for a roof: a path that winds around it, lawns, three glass domes and a striped plaza.
x runs northeast along Natoma and Minna streets toward the bay, and y northwest to Mission Street."""
import math
import numpy as np, shapely as sh
from shapely import affinity

PLACE = (-122.396877, 37.789107)
TURN = 44.9
SITE = [(-220, -29.5), (220, -29.5), (220, 29.5), (-220, 29.5)]

SCREEN, SHADE, STEEL, DECK = "f3f2ec", "dfe2df", "c9cfd1", "c4c1b8"
GLASS, SKY, PATH, PAVE, STRIPE = "19455e", "a9d3da", "eadfc6", "d8d6cd", "8f979a"
LAWN, MEADOW, BED, LEAF, DARK = "a5cf80", "93c274", "7fae68", "5e9a5b", "4a8553"
WOOD, ROOF, CLAY, PLAY = "b5765a", "f0efe8", "dc9a5b", "7f9db0"
PARK, RIM, HEM, FLOOR = 21.3, 24.4, 6.5, 5  # the garden, the top of the screens, their lower edge and the street floor's top
STREETS = [(-1, 17), (110, 125)]  # First and Fremont, which pass underneath

# Half of the outline's waves: where the screens swell out and draw in along each side.
NORTH = [(-209, 25.8), (-168, 24.8), (-160.7, 27), (-147.5, 24.5), (-134.4, 27.3), (-121.5, 25.1), (-108.6, 27.7), (-95.4, 24.8), (-82, 27.5),
         (-70.6, 24.3), (-56.7, 27.3), (-43.8, 24.5), (-30.6, 27.1), (-17, 24.4), (-4.8, 26.9), (7.8, 23.9), (21.4, 27.1), (34.7, 23.5), (50, 27),
         (65.8, 24.3), (77.6, 27.4), (92, 24.1), (103, 27.7), (116.7, 25.2), (130, 26.8), (145, 25.2), (156.6, 27.2), (169, 24.8), (207, 27)]
SOUTH = [(211.8, -24.1), (198, -22.5), (165, -23.4), (157.2, -25.9), (141.2, -23.6), (130.7, -25.3), (116, -23), (103.6, -26.1), (91.2, -22.7), (78, -26.5),
         (63.3, -23.8), (49.7, -26.7), (35.3, -24.3), (21.5, -27.2), (7.6, -24.7), (-4.2, -27.7), (-17.6, -24.9), (-30.6, -27.6), (-43.4, -25.1),
         (-56, -27.7), (-69.4, -25.1), (-82.5, -27.7), (-99.2, -25.4), (-108, -27.7), (-122.7, -24.8), (-136, -27.4), (-147.7, -24.6),
         (-159.8, -27.6), (-176.4, -23.9), (-210, -24.6)]
WEST = [(-215.6, -20.8), (-217, -14), (-215, -7), (-215, 7), (-217, 14), (-215.6, 20.8)]
EAST = [(214.9, 25), (218, 19), (215.2, .8), (218, -18)]


def outline(plain):
    """The garden's edge, counterclockwise, with three points to a wave from close by."""
    ring = SOUTH[::-1] + EAST[::-1] + NORTH[::-1] + WEST[::-1]
    if plain:
        return np.array(ring[::3])
    q, out = np.array(ring), []
    for a, b, c, d in zip(np.roll(q, 1, 0), q, np.roll(q, -1, 0), np.roll(q, -2, 0)):
        for t in ((0, 1 / 3, 2 / 3) if np.hypot(*(c - b)) > 7 else (0,)):
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def screens(m, plain):
    """The perforated white skin, which swells and folds as it goes down, in front of the bus deck."""
    top = outline(plain)
    side = np.roll(top, -1, 0) - np.roll(top, 1, 0)
    out = np.column_stack([side[:, 1], -side[:, 0]]) / np.hypot(*side.T)[:, None]
    along = np.cumsum(np.hypot(*(top - np.roll(top, 1, 0)).T))
    wave = np.sin(along / 26 * 2 * math.pi)[:, None]
    middle = top + out * (.4 - 1.1 * wave)
    foot = top - out * (1.6 - .7 * wave)
    def at(p, z):
        return [(*q, z) for q in p]
    m.loft(at(foot, HEM), at(middle, 15), SCREEN)
    m.loft(at(middle, 15), at(top, RIM), SCREEN)
    inner = top - out * .5
    if plain:
        return top
    m.loft(at(inner, RIM)[::-1], at(inner, PARK)[::-1], SHADE)
    m.loft(at(top, RIM), at(inner, RIM), SCREEN)
    # Ribs where the panels meet.
    for k in range(0, len(top), 6):
        m.rod((*(middle[k] + out[k] * .1), 15), (*(top[k] + out[k] * .1), RIM), .16, STEEL, 3)
    return top


def ellipse(x, y, a, b, n=24):
    return affinity.scale(sh.Point(x, y).buffer(1, quad_segs=n // 4), a, b)


def lie(m, area, z, color):
    """A flat patch of the garden."""
    m.prism(area, z, z, color)  # no height, so no sides


def skylight(m, x, y, a, b, high, plain):
    n = 8 if plain else 16
    rings = [[(x + a * math.cos(t) * math.cos(2 * math.pi * k / n), y + b * math.cos(t) * math.sin(2 * math.pi * k / n), PARK + .3 + high * math.sin(t))
              for k in range(n)] for t in ((0, .75) if plain else (0, .4, .85, 1.25))]
    for p, q in zip(rings, rings[1:]):
        m.loft(p, q, SKY)
    m.face(rings[-1], SKY)
    if not plain:
        for k in range(0, n, 2):
            for p, q in zip(rings, rings[1:]):
                m.rod(p[k], q[k], .12, ROOF, 3)


def tree(m, x, y, high, wide, color):
    m.rod((x, y, PARK), (x, y, PARK + high * .4), .14, "8a7058", 3)
    m.taper(x, y, wide * .62, wide, PARK + high * .28, PARK + high * .58, color, 5)
    m.taper(x, y, wide, wide * .35, PARK + high * .58, PARK + high, color, 5)


def palm(m, x, y, high):
    m.rod((x, y, PARK), (x, y, PARK + high), .16, "a08a6c", 3)
    for k in range(5):
        a = 2 * math.pi * k / 5
        c, s = math.cos(a), math.sin(a)
        tip, top = (x + 2.3 * c, y + 2.3 * s, PARK + high - .5), (x, y, PARK + high + .4)
        side = (x + 1.2 * c - .6 * s, y + 1.2 * s + .6 * c, PARK + high + .3), (x + 1.2 * c + .6 * s, y + 1.2 * s - .6 * c, PARK + high + .3)
        m.face([top, side[1], tip, side[0]], LEAF)


def garden(m, top, plain):
    edge = sh.Polygon(top).buffer(0).simplify(.2)
    lie(m, edge.buffer(-.4), PARK, BED)
    # The path is a loop that winds between the beds.
    t = np.linspace(0, 1, 40 if plain else 110)
    x = -196 + t * 398
    swing = 3 * np.sin(x / 26.5 * math.pi + .8) * np.clip((x + 185) / 30, 0, 1) * np.clip((190 - x) / 30, 0, 1)
    loop = sh.Polygon([*zip(x, -17 + swing), *zip(x[::-1], (17 + swing)[::-1])]).buffer(4).buffer(-4)
    lie(m, loop, PARK + .1, MEADOW)
    if plain:
        lie(m, loop.exterior.buffer(1.9, quad_segs=1).simplify(1.2), PARK + .2, PATH)
        lie(m, sh.box(35, -15, 64, 15), PARK + .25, PAVE)
    else:
        lie(m, loop.exterior.buffer(1.9).simplify(.2), PARK + .25, PATH)
    inside = loop.buffer(-1.9)
    if plain:
        return
    lie(m, inside.intersection(sh.box(-207, -20, -173, 20)), PARK + .15, LAWN)  # the amphitheater's
    lie(m, inside.intersection(ellipse(-133, 0, 11, 13)), PARK + .15, LAWN)
    lie(m, inside.intersection(ellipse(-46, 0, 22, 12)), PARK + .15, LAWN)
    lie(m, inside.intersection(ellipse(178, -2, 17, 12)), PARK + .15, LAWN)
    for x in (-121, -28, 97, -173):
        lie(m, inside.intersection(sh.box(x - 1.3, -20, x + 1.3, 20)), PARK + .2, PATH)
    # Steps around the stage.
    for r, color in ((11, WOOD), (9.6, PATH), (8.2, WOOD), (6.8, PATH)):
        lie(m, ellipse(-172, 1, r, r).intersection(sh.box(-190, -20, -172, 20)), PARK + .45 - r * .02, color)
    # The plaza's stripes, and the way from the lobby to the great dome.
    plaza = inside.intersection(sh.box(35, -20, 64, 20))
    lie(m, plaza, PARK + .2, PAVE)
    for k in range(14):
        lie(m, plaza.intersection(sh.box(35.6 + 2.05 * k, -20, 36.6 + 2.05 * k, 20)), PARK + .26, STRIPE)
    lie(m, sh.box(20, -4.6, 68, 4.6), PARK + .32, PATH)
    # The children's play area: two sets of rings in the ground.
    eye = ellipse(-6, -13.4, 15, 5.6)
    lie(m, eye, PARK + .28, PAVE)
    for x in (-11.5, -.5):
        for n, r in enumerate((5, 4, 3, 2, 1)):
            lie(m, eye.intersection(ellipse(x, -13.4, r, r)), PARK + .32 + .03 * n, PLAY if n % 2 == 0 else PAVE)
    rng = np.random.default_rng(7)
    taken = sh.union_all([sh.box(35, -20, 64, 20), sh.box(-30, -5, 70, 5), ellipse(80, 0, 14, 10), ellipse(-81, 0, 15, 9), ellipse(144, 0, 12, 9), eye.buffer(1),
                          sh.box(-172, -16, -146, 17), sh.box(92, -8, 111, 8), ellipse(-46, 0, 20, 11), ellipse(-133, 0, 10, 12), sh.box(-206, -14, -173, 14),
                          ellipse(178, -2, 15, 11), loop.exterior.buffer(2.6)])
    room = edge.buffer(-2.4).difference(taken)
    sh.prepare(room)
    placed = []
    for _ in range(900):
        x, y = rng.uniform(-212, 212), rng.uniform(-25, 25)
        if len(placed) < 74 and room.contains(sh.Point(x, y)) and all(math.hypot(x - a, y - b) > 6.5 for a, b in placed):
            placed.append((x, y))
            if -72 < x < -24 and y > 0 or 15 < x < 34 and y > 0:
                palm(m, x, y, rng.uniform(5.5, 8))
            else:
                wide = rng.uniform(1.8, 2.9)
                tree(m, x, y, rng.uniform(3.6, 6.5), wide, (LEAF, DARK, MEADOW)[int(rng.integers(3))])


def houses(m, plain):
    """What stands in the garden."""
    # The restaurant: two floors of dark wood under a curling white roof.
    m.box(-159, 1, 17, 19, PARK, PARK + 8, WOOD, ROOF)
    m.prism(ellipse(-157, 1, 14, 14, 12 if plain else 24), PARK + 4, PARK + 4.5, ROOF)
    m.box(-164, 3, 7, 9, PARK + 8, PARK + 9.6, ROOF)
    # The lobby's glass roof and its lift, and the other lifts.
    m.box(4, 0, 37, 7, PARK, PARK + 3.2, SKY)
    m.box(-17, 0, 9, 9, PARK, PARK + 6, ROOF)
    m.box(102, 0, 13, 12, PARK, PARK + 6.5, ROOF)
    m.box(-119, 0, 6, 6, PARK, PARK + 4, ROOF)
    m.box(196, 0, 6, 9, PARK, PARK + 4.5, ROOF)
    m.taper(49, -12.6, 5.6, 5.6, PARK, PARK + 4, CLAY, 7 if plain else 18, top=ROOF)
    skylight(m, 80, 0, 12.6, 9, 4.4, plain)
    skylight(m, -81, 0, 13, 7.4, 1.8, plain)
    skylight(m, 144, 0, 10.4, 7.2, 1.8, plain)
    if plain:
        return
    for low, high in ((PARK + .5, PARK + 3.4), (PARK + 4.9, PARK + 7.3)):
        for k in range(5):
            y = -6.6 + 3.8 * k
            m.panel((-167.5, y + 1.5), (-167.5, y - 1.5), low, high, GLASS)
            m.panel((-150.5, y - 1.5), (-150.5, y + 1.5), low, high, GLASS)
        for k in range(4):
            x = -165.3 + 4.2 * k
            m.panel((x - 1.6, -8.5), (x + 1.6, -8.5), low, high, GLASS)
            m.panel((x + 1.6, 10.5), (x - 1.6, 10.5), low, high, GLASS)
    for k in range(9):
        x = -13.5 + 37 * k / 8.2
        m.rod((x, -3.6, PARK), (x, -3.6, PARK + 3.3), .12, ROOF, 3)
        m.rod((x, 3.6, PARK), (x, 3.6, PARK + 3.3), .12, ROOF, 3)
        m.rod((x, -3.6, PARK + 3.25), (x, 3.6, PARK + 3.25), .12, ROOF, 3)
    for k in range(9):
        a = 2 * math.pi * k / 9
        c, s = math.cos(a), math.sin(a)
        m.panel((49 + 5.5 * c + 1.4 * s, -12.6 + 5.5 * s - 1.4 * c), (49 + 5.5 * c - 1.4 * s, -12.6 + 5.5 * s + 1.4 * c), PARK + .4, PARK + 3, GLASS, .2)
    for y in (-13.5, 13.5):
        m.taper(209, y, 5.2, 4.4, PARK, PARK + 1.1, PATH, 14, top=BED)
        tree(m, 209, y, 6.5, 2.6, DARK)


def under(m, plain):
    """The street floor between the streets, and the bus deck behind the screens."""
    core = sh.Polygon(outline(True)).buffer(-4).buffer(0)
    m.prism(core, HEM - 1, PARK - .1, STEEL)
    street = core.buffer(-1.5)
    for a, b in STREETS:
        street = street.difference(sh.box(a, -40, b, 40))
    m.prism(street, -1, FLOOR + .6, DECK if plain else SHADE)
    if plain:
        return
    for q in sh.get_parts(street):
        x0, y0, x1, y1 = q.bounds
        n = int((x1 - x0) / 6)
        for k in range(n):
            x = x0 + (k + .5) * (x1 - x0) / n
            line = q.intersection(sh.LineString([(x, -40), (x, 40)])).bounds
            for y, s in ((line[1], 1), (line[3], -1)):
                m.panel((x - s * 2.5, y), (x + s * 2.5, y), .3, 4.4, GLASS, .5)
    # Splayed columns stand along both sides, and hold up the deck over the streets.
    for x in range(-204, 206, 24):
        if any(a - 1 < x < b + 1 for a, b in STREETS):
            continue
        for y in (-23, 23):
            for lean in (-3.4, 3.4):
                m.rod((x, y, -1), (x + lean, y, HEM + .4), .34, SCREEN, 4)


def draw(m, plain):
    under(m, plain)
    top = screens(m, plain)
    garden(m, top, plain)
    houses(m, plain)
    # The bridges to the towers beside it.
    m.box(48, 27, 24, 5, PARK - .8, PARK + .3, PATH)
    m.box(151, -27, 9, 5, PARK - .8, PARK + .3, PATH)
