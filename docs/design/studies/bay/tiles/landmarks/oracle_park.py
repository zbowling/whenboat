"""Oracle Park: a green bowl of seats in three decks under a dark steel roof with racks of lights, wrapped in red brick along King Street with a clock
tower at either end. The outfield lies open to the bay: an arcade of cream arches along McCovey Cove, the great scoreboard, and over left field
the tilted bottle and the old baseball glove."""
import math
from landmarks.kit import LETTERS
PLACE = (-122.389094, 37.778447)
TURN = 0
SITE = [(-17.5, 142.5), (-29, 131), (-62, 97), (-117, 47), (-160, 4), (-167, -6), (-157, -16), (-153, -23), (-171, -46), (-185, -69), (-150, -106), (-129, -85),
        (-103, -102), (-84, -117), (-64, -110.5), (101, -31.5), (94.5, -4), (104, 0), (114, 17), (29, 105), (-9, 142)]
OUTLINE = [(-17.5, 141), (-27, 132), (-61, 95), (-116, 45), (-159, 3), (-165, -6), (-156, -15), (-151, -23), (-169, -46), (-183, -69), (-150, -104), (-129, -83),
           (-103, -100), (-84, -115), (-64, -109), (99, -30), (92.5, -3), (103, 1.5), (112, 17), (27.5, 104), (-9, 141)]
# The ground is cut out under the whole park, and `draw` lays a floor.
OWN_GROUND = [(-17.5, 139), (-25, 131), (-60, 94), (-115, 44), (-157, 3), (-163, -6), (-155, -14), (-149, -23), (-167, -46), (-181, -69), (-150, -102), (-129, -81),
              (-103, -98), (-84, -113), (-64, -107.5), (97, -29.5), (90.5, -2), (102, 3), (110, 17), (27, 102.5), (-9, 139)]
# The bowl from left field around home plate to right field: the edge of the roof, the front of the club deck, and the wall at the field. From the scan.
BOWL = [((18.5, 97.3), (1.5, 79.5), (-1, 72)), ((3.8, 112.5), (-10, 91), (-4, 72)), ((-20.8, 120), (-17, 94), (-9, 69)), ((-44.2, 103.8), (-29, 85), (-16, 63)),
        ((-70, 84.5), (-53, 62.5), (-38, 46)), ((-95, 63.3), (-75.5, 43), (-58, 27)), ((-114.5, 44.5), (-94, 25), (-71, 15)), ((-129.5, 27), (-107, 13), (-78, 5)),
        ((-138, 3), (-115, 2), (-81, -3)), ((-139.5, -9.5), (-116.5, -8), (-81, -8)), ((-138.5, -21.5), (-115, -18.5), (-80, -13)), ((-132, -40.5), (-111, -31), (-75, -22)),
        ((-122, -55.5), (-103, -41), (-66, -33)), ((-107, -69), (-91, -50.5), (-56, -41)), ((-80, -88), (-64, -65), (-36, -54)), ((-53, -104), (-36.5, -90), (-8, -70.5))]
BRICK, CREAM, STEEL, SEATS, AISLE, GLASS, ROOF = "a4523f", "dccfb8", "34443f", "2f6651", "8f9f96", "19394e", "56706a"


def mix(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def wall(m, a, b, low, high, color, inside=False):
    a, b = (b, a) if inside else (a, b)
    m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)


def bays(m, a, b, width, draw):
    """Calls draw(left, right) for every bay of a wall from a to b, seen from outside."""
    n = max(1, round(math.dist(a, b) / width))
    for k in range(n):
        draw(mix(a, b, k / n), mix(a, b, (k + 1) / n))


def brick(m, a, b, plain, top=22):
    """Two tall storeys of windows in pairs between brick piers, with cream bands."""
    if plain:
        return

    def bay(p, q):
        for s, e in ((.14, .45), (.55, .86)):
            m.panel(mix(p, q, s), mix(p, q, e), 1, 9.5, GLASS, .36)
            m.panel(mix(p, q, s), mix(p, q, e), 12.6, 18, GLASS, .36)
            for z in (3.6, 6.4, 15.2):
                m.panel(mix(p, q, s), mix(p, q, e), z, z + .35, "4a6b60", .7)
    bays(m, a, b, 10, bay)
    for z, h in ((0, .9), (10.6, .9), (20.2, 1.2)):
        m.panel(a, b, z, z + h, CREAM, .7)


def tower(m, x, y, plain):
    """A clock tower with a pyramid roof and a flag, a corner toward each street."""
    ring = lambda r, z: m.ring(x, y, r, z, 4)
    m.loft(ring(8.4, 0), ring(8.4, 29), BRICK)
    m.loft(ring(8.8, 27.4), ring(9.3, 29.2), CREAM)
    m.loft(ring(9.9, 29.2), ring(.6, 35), "47665d")
    m.face(ring(9.9, 29.2)[::-1], CREAM)
    if plain:
        return
    m.rod((x, y, 34.5), (x, y, 42), .18, "d5d8d4", 4)
    m.face([(x, y, 39.4), (x + 3, y + 1, 39.4), (x + 3, y + 1, 41.6), (x, y, 41.6)], "e0703a")
    m.face([(x, y, 41.6), (x + 3, y + 1, 41.6), (x + 3, y + 1, 39.4), (x, y, 39.4)], "e0703a")
    c = [p[:2] for p in ring(8.4, 0)]
    for a, b in zip(c, c[1:] + c[:1]):
        m.panel(a, b, 20.2, 21.4, CREAM, .3)
        m.panel(mix(a, b, .32), mix(a, b, .68), 8, 18.6, "3a4b46", .3)
        m.panel(mix(a, b, .36), mix(a, b, .64), 1, 6.6, GLASS, .36)
        mid, n = mix(a, b, .5), ((b[1] - a[1]) / math.dist(a, b), (a[0] - b[0]) / math.dist(a, b))
        d = ((b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b))
        disk = lambda r, out: [(mid[0] + n[0] * out + d[0] * r * math.cos(t * math.pi / 6), mid[1] + n[1] * out + d[1] * r * math.cos(t * math.pi / 6), 24.4 + r * math.sin(t * math.pi / 6)) for t in range(12)]
        m.face(disk(2, .3), "3a4b46")
        m.face(disk(1.6, .5), "f0ead9")
        m.face([disk(.25, .7)[6], disk(.25, .7)[0], disk(1.3, .7)[3]], "3a4b46")


def lights(m, a, b, low, high, plain):
    """A rack of floodlights on two lattice legs, lit toward the left of the way from a to b."""
    d = (b[0] - a[0], b[1] - a[1])
    n = (-d[1] / math.hypot(*d) * .5, d[0] / math.hypot(*d) * .5)
    if plain:
        m.blade([(*a, high - 5), (*b, high - 5), (*b, high), (*a, high)], .8, STEEL)
        return
    for s in (.18, .5, .82):
        for w in (-.05, .05):
            m.rod((*mix(a, b, s + w), low), (*mix(a, b, s + w), high - 4.4), .3, STEEL, 3)
        for k in range(4):
            z = low + (high - 4.6 - low) * k / 4
            e = low + (high - 4.6 - low) * (k + 1) / 4
            w = .05 if k % 2 else -.05
            m.rod((*mix(a, b, s + w), z), (*mix(a, b, s - w), e), .18, STEEL, 3)
    for z in (high - 4.4, high - 2.2, high):
        m.rod((*a, z), (*b, z), .28, STEEL, 4)
    count = max(4, round(math.hypot(*d) / 4.4))
    for k in range(count):
        p, q = mix(a, b, (k + .12) / count), mix(a, b, (k + .88) / count)
        for z in (high - 4, high - 1.8):
            p3, q3 = (p[0] + n[0], p[1] + n[1]), (q[0] + n[0], q[1] + n[1])
            wall(m, p3, q3, z, z + 1.4, "fffcf0", True)
            wall(m, p, q, z, z + 1.4, STEEL)


def field(m, plain):
    dirt = [(-82, -8), (-80, 1), (-72, 14), (-58, 28), (-38, 47), (-16, 64), (-2, 73), (3, 70), (17, 56.5), (33, 41.5), (43, 25), (46.5, 5), (49, -20), (51, -38), (46, -43),
            (-4, -69), (-9, -69), (-35, -53), (-56, -40), (-75, -22)]
    m.prism(dirt, .2, .45, "bd7f5c")
    grass = [(-76, -8), (-69.5, 9), (-3, 66.5), (2, 65), (13.5, 54), (29, 39.5), (39, 23.5), (42.5, 4.5), (45, -20), (46, -36.5), (-4, -63.5), (-10, -63), (-69.5, -23)]
    m.prism(grass, .45, .65, "6aa956")
    if not plain:
        # Mowed stripes, toward center field.
        for k in range(6):
            y = -36 + k * 13
            right = (44, 44, 43, 41, 34, 21)[k]
            m.face([(-22 + 3 * abs(k - 2.5), y, .85), (right, y, .85), (right - .5, y + 6.5, .85), (-22 + 3 * abs(k - 2.5), y + 6.5, .85)], "78b764")
    arc = [(-53 + 29 * math.cos(math.radians(t)), -6.8 + 29 * math.sin(math.radians(t))) for t in range(-72, 73, 12)]
    m.face([(-75.5, -7, 1.05)] + [(x, y, 1.05) for x, y in arc], "c98f68")
    m.face([(-68.5, -7, 1.25), (-52, -23.3, 1.25), (-35.8, -7, 1.25), (-52, 9.3, 1.25)], "6aa956")
    m.face([(x, y, 1.45) for x, y, _ in m.ring(-53.4, -7, 2.8, 0, 10)], "c98f68")
    if plain:
        return
    m.face([(x, y, 1.45) for x, y, _ in m.ring(-71.6, -7, 4, 0, 12)], "c98f68")
    for x, y in ((-52, -26.3), (-32.7, -7), (-52, 12.3), (-71.4, -7)):
        m.box(x, y, 1.2, 1.2, 1, 1.75, "f5f2e8", turn=45)
    for s in (-1, 1):
        a, b = (-70, -7 + s * 1.6), ((-1.5, 62.5) if s > 0 else (-8, -69))
        d = math.dist(a, b)
        u, v = (b[1] - a[1]) / d * .28, -(b[0] - a[0]) / d * .28
        m.face([(a[0] + u, a[1] + v, 1.3), (b[0] + u, b[1] + v, 1.3), (b[0] - u, b[1] - v, 1.3), (a[0] - u, a[1] - v, 1.3)], "f5f2e8")


def bowl(m, plain):
    """The decks, drawn from the field's side: every quad's corners run so that it faces up or inward."""
    some = BOWL[::3] if plain else BOWL
    # Each deck as (how far from the roof's edge to the club deck's front, height) at its back and its front.
    decks = [(.28, 30.4, .8, 21.3), (.82, 12, 1, 10)]

    def deck(at, back, z1, front, z0, a, b):
        p, q, r, s = at(a, back), at(b, back), at(b, front), at(a, front)
        if plain:
            m.face([(*p, z1), (*q, z1), (*r, z0), (*s, z0)], SEATS)
            return
        for k in range(2):
            lo, hi = k / 2, (k + 1) / 2
            m.face([(*mix(p, q, lo + .03), z1), (*mix(p, q, hi), z1), (*mix(s, r, hi), z0), (*mix(s, r, lo + .03), z0)], SEATS)
            m.face([(*mix(p, q, lo), z1), (*mix(p, q, lo + .03), z1), (*mix(s, r, lo + .03), z0), (*mix(s, r, lo), z0)], AISLE)
    high = lambda s, t: mix(s[0], s[1], t)
    down = lambda s, t: mix(s[1], s[2], t)
    for a, b in zip(some, some[1:]):
        edge = lambda at, t, low, top, color: m.face([(*at(a, t), low), (*at(a, t), top), (*at(b, t), top), (*at(b, t), low)][::-1], color)
        for back, z1, front, z0 in decks:
            deck(high, back, z1, front, z0, a, b)
        deck(down, .02, 5.3, 1, 1.5, a, b)
        edge(high, .8, 18.8, 21.3, "c9cfc8")
        edge(high, .82, 12, 18.8, GLASS)
        edge(high, 1, 7.6, 10, "c9cfc8")
        edge(high, 1, 5.3, 7.6, GLASS)
        edge(lambda s, t: s[2], 0, .3, 1.5, "3c6b58")
        # The roof: a slab over the last rows, open above them, with the steel behind.
        o, p, q, r = a[0], b[0], high(b, .3), high(a, .3)
        m.face([(*o, 37.8), (*p, 37.8), (*q, 37), (*r, 37)], ROOF)
        m.face([(*r, 36), (*q, 36), (*p, 36.4), (*o, 36.4)], STEEL)
        m.face([(*r, 36), (*r, 37), (*q, 37), (*q, 36)][::-1], "c9cfc8")
        wall(m, p, o, 36.4, 37.8, ROOF)
        wall(m, p, o, .2, 21.8, BRICK)
        wall(m, p, o, 22 if plain else 29.6, 36.4 if plain else 30.4, STEEL)
        e, d = high(a, .28), high(b, .28)
        wall(m, d, e, 20, 36, "41544e")
        if plain:
            continue
        n = max(1, round(math.dist(o, p) / 9))
        for k in range(n):
            u, v = mix(o, p, k / n), mix(e, d, k / n)
            m.rod((*u, 20), (*u, 36.6), .4, STEEL, 4)
            m.rod((*u, 21), (*v, 35.8), .25, STEEL, 3)
            m.rod((*mix(p, o, 1 - k / n), 36), (*mix(p, o, 1 - (k + 1) / n), 30), .2, STEEL, 3)
        wall(m, p, o, 22.2, 24, STEEL)
    for s, side in ((some[0], 1), (some[-1], -1)):
        parts = [[(*high(s, 0), 0), (*high(s, .8), 0), (*high(s, .8), 21.3), (*high(s, .28), 30.4), (*high(s, 0), 30.4)],
                 [(*high(s, .8), 0), (*high(s, 1), 0), (*high(s, 1), 10), (*high(s, .8), 12)], [(*down(s, 0), 0), (*down(s, 1), 0), (*down(s, 1), 1.5), (*down(s, 0), 5.3)]]
        for p in parts:
            m.face(p[::side], "4b5a54")


def outfield(m, plain):
    # Bleachers over left field, and the floor behind them on which everything stands.
    low, high = [(3, 72), (17, 57), (33.5, 42), (43.5, 25.5)], [(24, 93), (39, 78), (56, 62), (71, 34)]
    for k in range(3):
        a, b, c, d = low[k], low[k + 1], high[k + 1], high[k]
        m.face([(*a, 1.9), (*b, 1.9), (*c, 7.5), (*d, 7.5)], SEATS)
        wall(m, a, b, .3, 2.3, "3c6b58")
        if not plain:
            for t in (0, .33, .66):
                p, q, r, s = mix(a, b, t), mix(a, b, t + .05), mix(d, c, t + .05), mix(d, c, t)
                m.face([(*p, 2.1), (*q, 2.1), (*r, 7.7), (*s, 7.7)], AISLE)
    floor = [(1.28, 79.71), (18.28, 97.51), (27.5, 104), (112, 17), (103, 1.5), (92.5, -3), (99, -30), (88, -36), (53, -40), (51, -18), (64, -9), (64, 12), (52, 22), (43.5, 25.5),
             (71, 34), (56, 62), (39, 78), (24, 93), (3, 72)]
    m.prism(floor, 0, 7.4, CREAM, "cdbfa9")
    m.face([(51.3, -37, 1.6), (51.3, -15, 1.6), (73, -15, 7.6), (73, -37, 7.6)][::-1], SEATS)
    # The arcade along the cove: its deck, the brick wall of right field inside, and the arches outside.
    m.prism([(-64, -109), (99, -30), (88, -28), (52, -43), (47, -44), (-2, -71), (-7, -73), (-36, -90), (-53, -102.5)], 0, 7.4, CREAM, "cdbfa9")
    m.panel((47, -44), (-2, -71), .5, 7.3, "3c6b58" if plain else BRICK, .4)
    if plain:
        return

    def arch(p, q):
        m.panel(mix(p, q, .1), mix(p, q, .9), 0, 5.7, "b9ab93", .2, arch=1.9)
        m.panel(mix(p, q, .15), mix(p, q, .85), 0, 5.3, GLASS, .4, arch=1.7)
    bays(m, (-64, -109), (99, -30), 7.6, arch)
    bays(m, (99, -30), (92.5, -3), 9, arch)
    m.panel((-64, -109), (99, -30), 7.4, 8.6, "6f858c", .2)
    m.panel((-64, -109), (99, -30), 6.5, 6.85, "efe5d2", .25)
    for k in range(7):
        x, y = mix((-50, -101), (82, -37), k / 6)
        m.box(x, y, 2, 2, 7.4, 11, BRICK, turn=26)
        m.box(x, y, 2.5, 2.5, 11, 11.6, CREAM, turn=26)
    for p, q in zip([(112, 17), (80, 50), (44, 87)], [(80, 50), (44, 87), (29, 102.4)]):
        bays(m, p, q, 8, arch)
    # Brick posts along the promenade over left field.
    for k in range(6):
        x, y = mix((34, 94), (105, 21), k / 5)
        m.box(x, y, 2.2, 2.2, 7.4, 11.6, BRICK, turn=45)
        m.box(x, y, 2.8, 2.8, 11.6, 12.2, CREAM, turn=45)
    m.prism([(88, 27), (97, 18), (101, 22), (80, 46), (75.5, 42)], 7.4, 11.4, BRICK, "7d8f86")


def sights(m, plain):
    # The scoreboard faces home, on steel legs, with a light tower at either end and the name on top.
    a, b = (75.6, 31), (79.4, -23)
    at = lambda s, out, z: (75.6 + 3.8 * s - out, 31 - 54 * s, z)
    m.loft([at(0, 0, 9), at(1, 0, 9), (83.5, -23, 9), (80, 31, 9)][::-1], [at(0, 0, 32), at(1, 0, 32), (81.5, -23, 32), (78, 31, 32)][::-1], "3b4f49")
    m.face([at(0, 0, 32), at(1, 0, 32), (81.5, -23, 32), (78, 31, 32)][::-1], "56706a")
    m.face([at(.03, .6, 13), at(.03, .6, 31), at(.97, .6, 31), at(.97, .6, 13)], "1f2b33")
    for (x, y) in ((76.5, 32), (80.5, -23)):
        if plain:
            m.box(x, y, 4.5, 6, 7, 55, STEEL)
            continue
        for u in (-1.8, 1.8):
            for v in (-2.6, 2.6):
                m.rod((x + u, y + v, 7), (x + u, y + v, 55), .28, STEEL, 3)
        for k in range(6):
            z = 7 + k * 8
            for v in (-2.6, 2.6):
                m.rod((x - 1.8, y + v, z), (x + 1.8, y + v, z + 8), .16, STEEL, 3)
            for u in (-1.8, 1.8):
                m.rod((x + u, y - 2.6, z + 8), (x + u, y + 2.6, z), .16, STEEL, 3)
        for z in (41, 44, 47, 50, 53):
            m.box(x, y, 3.8, 6.4, z, z + .5, STEEL)
            m.face([(x - 2.3, y + 3.2, z + .6), (x - 2.3, y - 3.2, z + .6), (x - 2.3, y - 3.2, z + 2.2), (x - 2.3, y + 3.2, z + 2.2)], "fffcf0")
    # The bottle lies tilted over its slides, and the glove stands beside it.
    lean = lambda t: (43 + 23 * t, 76 - 18 * t, 9.5 + 9.5 * t)
    u, v = (.6, .78, 0), (.25, -.2, .95)
    rows = [(0, 2.3), (.06, 2.7), (.3, 2.6), (.5, 2.4), (.62, 2.7), (.78, 1.7), (.9, 1), (1, 1)]
    ring = lambda t, r: [tuple(lean(t)[i] + r * (u[i] * math.cos(k * math.pi / 5) + v[i] * math.sin(k * math.pi / 5)) for i in range(3)) for k in range(10)]
    rings = [ring(*q) for q in (rows[::3] + rows[-1:] if plain else rows)]
    for k, (p, q) in enumerate(zip(rings, rings[1:])):
        m.loft(p[::-1], q[::-1], "8fb3a0" if plain or k not in (2, 3) else "c8452f")
        m.loft(p, q, "8fb3a0" if plain or k not in (2, 3) else "c8452f")
    for end in (rings[0], rings[-1]):
        m.face(end, "c8452f")
        m.face(end[::-1], "c8452f")
    # The glove: a palm, three fingers and a thumb in brown leather, open toward home.
    g = lambda s, z, out=0: (69 - .25 * s - .97 * out, 50 - .97 * s + .25 * out, 7.4 + z)
    parts = [[(-4.2, 0), (4.2, 0), (4.8, 5), (-4.6, 5)], [(-4.6, 4.8), (-2, 4.8), (-2.2, 10), (-4.6, 9)], [(-1.8, 4.8), (.9, 4.8), (.9, 10.8), (-2, 10.8)],
             [(1.1, 4.8), (3.6, 4.8), (4.2, 10), (1.3, 10.6)], [(4, 1.6), (7, 4.4), (7.4, 8), (5.4, 7.6), (4.2, 5)]]
    for p in parts[:1] if plain else parts:
        m.blade([g(s, z) for s, z in p], 2, "8a5a3c")
    m.taper(*g(.3, 0, 1.6)[:2], 3, .2, 9.5, 13, "6f452d", 8)
    for x, y in ((-1, 71.5), (-7.5, -73)):
        m.rod((x, y, .5), (x, y, 22), .35, "e9b92f", 5)
    if plain:
        return
    write(m, "ORACLE PARK", 3.6, lambda x, y: at(.13 + x / 54, .4, 33 + y), "c9492f", .8)
    for z in (33, 36.8):
        m.rod(at(.1, 0, z), at(.9, 0, z), .15, STEEL, 3)


def write(m, text, tall, put, color, thick):
    """A name in bars, seen from both sides."""
    wide, step = tall * .72, tall * 1.02
    for k, letter in enumerate(text):
        for a, b, c, d in LETTERS.get(letter, ()):
            long = math.hypot((c - a) * wide, (d - b) * tall)
            u, v = (c - a) * wide / long * thick / 2, (d - b) * tall / long * thick / 2
            x0, y0, x1, y1 = k * step + a * wide, b * tall, k * step + c * wide, d * tall
            q = [put(x0 - u + v, y0 - v - u), put(x1 + u + v, y1 + v - u), put(x1 + u - v, y1 + v + u), put(x0 - u - v, y0 - v + u)]
            m.face(q, color)
            m.face(q[::-1], color)


def street(m, plain):
    """The brick buildings around the bowl."""
    flat = "b9aa98"
    west = [(-116, 45), (-159, 3), (-151, -5), (-149, -21), (-152, -25), (-147, -31), (-158, -47), (-122, -76), (-112, -66), (-124, -52), (-131, -40), (-138, -21), (-138, 3), (-129, 27)]
    m.prism(west, 0, 22, BRICK, flat)
    brick(m, (-116, 45), (-159, 3), plain)
    north = [(-20, 120), (4, 112.5), (18.5, 97.3), (27.5, 104), (-9, 141), (-23, 127)]
    m.prism(north, 0, 22, BRICK, flat)
    brick(m, (27.5, 104), (-9, 141), plain)
    m.prism([(-61, 95), (-60, 86), (-44, 104), (-21, 120), (-31, 128)], 0, 13.8, BRICK, flat)
    # King Street's wall goes straight where the bowl comes to it.
    m.prism([(-61, 94.5), (-116, 45), (-114, 44), (-70, 84)], 0, 22, BRICK, CREAM)
    brick(m, (-61, 94.5), (-116, 45), plain)
    if not plain:
        bays(m, (-31, 128), (-61, 95), 8, lambda p, q: m.panel(mix(p, q, .15), mix(p, q, .85), 1, 9.5, GLASS, .36))
        m.panel((-31, 128), (-61, 95), 10.6, 11.5, CREAM, .7)
        m.panel((-31, 128), (-61, 95), 12.8, 13.8, CREAM, .7)
    tower(m, -17.5, 132, plain)
    tower(m, -156, -6, plain)
    # The gate behind home plate, with the park's name in red.
    if not plain:
        m.panel((-158.5, -45), (-149.5, -29), 3, 15, "3a4b46", .5)
    # The shop and the restaurant at Third Street: tall windows between brick piers under a dark roof.
    shop = [(-169, -46), (-183, -69), (-150, -104), (-129, -81), (-158, -48)]
    m.prism(shop, 0, 14.4, BRICK, "5f6b68")
    m.prism([(-129, -81), (-116, -68), (-101, -78), (-103, -99)], 0, 13.4, BRICK, flat)
    m.prism([(-103, -100), (-84, -115), (-64, -109), (-53, -103), (-80, -88), (-101, -76)], 0, 7.4, CREAM, "cdbfa9")
    m.prism([(-76, -99), (-67, -106), (-58.2, -101.35), (-68.2, -95.35)], 7.4, 20.5, "56706a", "b9aa98")
    if plain:
        return
    for a, b in ((shop[0], shop[1]), (shop[1], shop[2]), (shop[2], shop[3])):
        def bay(p, q):
            m.panel(mix(p, q, .12), mix(p, q, .88), .8, 5.6, GLASS, .36)
            m.panel(mix(p, q, .12), mix(p, q, .88), 7, 13, GLASS, .36)
            for s in (.35, .6):
                m.panel(mix(p, q, s), mix(p, q, s + .04), 7, 13, "4a6b60", .7)
        bays(m, a, b, 8.5, bay)
        m.panel(a, b, 13.4, 14.4, "3a4b46", .45)
        m.panel(a, b, 5.9, 6.6, CREAM, .7)
    # Panels with the old players' names on the cream wall by the gate, then brick posts.
    bays(m, (-103, -100), (-84, -115), 6, lambda p, q: m.panel(mix(p, q, .15), mix(p, q, .85), 2.6, 5.6, "c98f68", .2))


def draw(m, plain):
    m.prism(OWN_GROUND, 0, .2, CREAM, "b9b3a6")
    field(m, plain)
    bowl(m, plain)
    outfield(m, plain)
    street(m, plain)
    sights(m, plain)
    for a, b in (((-117, 42.5), (-91, 66.5)), ((-70, 82.5), (-42, 103)), ((-65, -97.5), (-104, -69.5))):
        lights(m, *((a, b) if a[1] < 0 else (b, a)), 37.5, 55.5, plain)
