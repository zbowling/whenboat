"""The Sentinel Building, or Columbus Tower: a narrow wedge clad in green copper, with a round tower at its point under a dome
and a gold finial, stacked bay windows, a white top floor and a red awning. The point, at -y, looks north up Columbus Avenue.
Kearny Street is at +x."""
import math

PLACE = (-122.405023, 37.796547)
TURN = 189.4
SITE = [(-11.6, 6.9), (-9.5, 2.8), (1.4, -10.9), (4.3, -11.9), (7.2, -10.9), (8.4, -8.5), (8.4, 6.9)]

COPPER, LIGHT, DARK, WHITE, BRICK = "649f88", "8cbfa6", "467a68", "ece7da", "c9bca8"
ROOF, GLASS, WOOD, RED, GOLD, IRON, BASE = "aeb0a8", "19455e", "c9a384", "b8383a", "d9ae4e", "3f4a4a", "4a5f58"
TIP, R = (4, -7.2), 2.3
KEARNY = (5.2, -6.5), (5.2, 6.8)
COLUMBUS = (-8.8, 6.8), (2.7, -8)
FLOORS = [5.6 + 3.8 * k for k in range(6)]
TOP, ROUND = 28.4, (218, 360)  # the wedge's walls, and the part of the tower that shows


def on(wall, at, out=0):
    """A point along a wall from its left end, seen from outside."""
    (ax, ay), (bx, by) = wall
    long = math.dist(*wall)
    dx, dy = (bx - ax) / long, (by - ay) / long
    return ax + dx * at + dy * out, ay + dy * at - dx * out


def around(t, r):
    return TIP[0] + r * math.cos(math.radians(t)), TIP[1] + r * math.sin(math.radians(t))


def window(m, a, b, low, high, out=.05, arch=0):
    k = .16 / math.dist(a, b)
    d = (b[0] - a[0]) * k, (b[1] - a[1]) * k
    m.panel((a[0] - d[0], a[1] - d[1]), (b[0] + d[0], b[1] + d[1]), low - .16, high + .16, WOOD, out, arch and arch + .16)
    m.panel(a, b, low, high, GLASS, out + .05, arch)
    if not arch:
        middle = (low + high) / 2
        m.panel(a, b, middle - .06, middle + .06, WOOD, out + .1)


def bay(m, wall, at, wide, curved, plain):
    """A stack of bay windows on five floors."""
    h = wide / 2
    if curved:
        shape = [(-h * math.cos(t), .15 + .95 * math.sin(t)) for t in (math.pi * k / 6 for k in range(7))]
    else:
        shape = [(-h, 0), (-h + .45, .95), (h - .45, .95), (h, 0)]
    low, high = FLOORS[0] - .6, FLOORS[5] - .5

    def ring(grow):
        k = 1 + grow / h
        return [on(wall, at + u * k, v + (grow if v > .3 else -.1)) for u, v in shape]
    m.prism(ring(0), low, high, COPPER, LIGHT)
    if plain:
        return
    m.prism(ring(.22), high - .35, high + .15, LIGHT)
    for k in range(5):
        z = FLOORS[k]
        m.prism(ring(.1), z - .55, z - .2, LIGHT)
        m.prism(ring(.06), z - .2, z + .45, DARK)
        p = ring(0)
        for a, b in zip(p, p[1:]):
            long = math.dist(a, b)
            if long > 2:
                cut = [(.06, .47), (.53, .94)]
            elif long > .6:
                cut = [(.2, .8)]
            else:
                continue
            for u, v in cut:
                window(m, *[(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (u, v)], z + .7, z + 2.8)


def cornice(m, wall, plain):
    long = math.dist(*wall)

    def strip(a, b, out, low, high, color):
        m.prism([on(wall, a, -.4), on(wall, a, out), on(wall, b, out), on(wall, b, -.4)], low, high, color)
    strip(0, long, .5, TOP - .7, TOP, COPPER)
    strip(0, long, 1, TOP, TOP + .5, LIGHT)
    strip(0, long, .3, TOP + .5, TOP + 1.1, COPPER)
    if not plain:
        for t in (.2, .5, .8):
            strip(long * t - .9, long * t + .9, .5, TOP + 1.1, TOP + 1.6, COPPER)
            strip(long * t - .5, long * t + .5, .5, TOP + 1.6, TOP + 2, LIGHT)


def tower(m, plain):
    n = 10 if plain else 24

    def turn(r0, r1, low, high, color, top=None):
        m.taper(*TIP, r0, r1, low, high, color, n, top=top)
    turn(R, R, -1, TOP, COPPER)
    turn(R + .1, 3.1, TOP - .6, TOP + .6, COPPER)
    turn(3.2, 3.2, TOP + .6, TOP + 1, LIGHT, COPPER)
    turn(2.45, 2.45, TOP + 1, TOP + 2.2, COPPER)
    turn(2.7, 2.7, TOP + 2.1, TOP + 2.4, LIGHT, COPPER)
    z = TOP + 2.4
    m.dome(*TIP, 2.35, z, z + 2.9, LIGHT, n, 3 if plain else 5)
    turn(.95, .8, z + 2.5, z + 3.6, COPPER)
    turn(1.35, 1.35, z + 3.5, z + 3.8, LIGHT, COPPER)
    turn(1.05, .35, z + 3.8, z + 4.9, COPPER)
    turn(.4, .85, z + 4.8, z + 5.3, GOLD)
    turn(.85, .15, z + 5.3, z + 6.3, GOLD)
    m.rod((*TIP, z + 6.2), (*TIP, z + 7.6), .09, GOLD, 4)
    if plain:
        return
    for k in range(12):
        t = 30 * k
        m.panel(around(t - 6, 2.45), around(t + 6, 2.45), TOP + 1.25, TOP + 1.9, GLASS, .06)
        for a, b in ((0, .45), (.45, .85), (.85, 1.2)):  # the dome's ribs
            p, q = [(2.35 * math.cos(v) + .05, z + 2.9 * math.sin(v) + .05) for v in (a, b)]
            m.face([(*around(t + s * 2.4, r), h) for (r, h), s in ((p, -1), (p, 1), (q, 1.6), (q, -1.6))], COPPER)
    for k, low in enumerate(FLOORS):
        turn(R + .16, R + .16, low - .55, low - .2, LIGHT, LIGHT)
        turn(R + .08, R + .08, low - .2, low + .45, DARK, LIGHT)
        turn(R + .1, R + .1, low + 3, low + 3.2, LIGHT, LIGHT)
        for t in (231, 256, 281, 306, 331, 354):
            window(m, around(t - 8.5, R), around(t + 8.5, R), low + .7, low + 2.7, .06)


def awning(m, plain):
    arc = [around(t, R) for t in range(ROUND[0], ROUND[1] + 1, 36 if plain else 18)]
    arc2 = [around(t, R + 1.2) for t in range(ROUND[0], ROUND[1] + 1, 36 if plain else 18)]
    high = [COLUMBUS[0], on(COLUMBUS, 17), *arc, on(KEARNY, 2), KEARNY[1]]
    low = [on(COLUMBUS, 0, 1.4), on(COLUMBUS, 17, 1.4), *arc2, on(KEARNY, 2, 1.7), on(KEARNY, math.dist(*KEARNY), 1.7)]
    for a, b, c, d in zip(low, low[1:], high[1:], high):
        m.face([(*a, 3.9), (*b, 3.9), (*c, 5.1), (*d, 5.1)], RED)
        m.face([(*a, 3.4), (*b, 3.4), (*b, 3.9), (*a, 3.9)], RED)
        m.face([(*b, 3.4), (*a, 3.4), (*d, 5), (*c, 5)], IRON)


def draw(m, plain):
    wedge = [COLUMBUS[0], COLUMBUS[1], TIP, KEARNY[0], KEARNY[1]]
    m.prism(wedge, -1, 5, BASE)
    m.prism(wedge, 5, FLOORS[5] - .4, COPPER)
    m.prism(wedge, FLOORS[5] - .4, TOP + .5, WHITE, ROOF)
    m.prism([(-8.8, 6.6), (5.2, 6.6), (5.2, 6.88), (-8.8, 6.88)], -1, TOP + 1.1, BRICK)
    for wall in (KEARNY, COLUMBUS):
        cornice(m, wall, plain)
    m.box(-1.5, 4.4, 4.6, 3.6, TOP, TOP + 3.2, BRICK, ROOF)  # its walls are a guess
    tower(m, plain)
    awning(m, plain)
    bay(m, KEARNY, 4.4, 3.2, False, plain)
    bay(m, KEARNY, 8.1, 2.6, True, plain)
    bay(m, KEARNY, 11.6, 3, False, plain)
    bay(m, COLUMBUS, 3, 3.2, False, plain)  # where the bays stand on this side is a guess
    bay(m, COLUMBUS, 12.6, 3.2, False, plain)
    if plain:
        return
    top = FLOORS[5]
    for wall, places in ((KEARNY, (4.4, 8.1, 11.6)), (COLUMBUS, (3, 7.8, 12.6))):
        for at in places:
            m.panel(on(wall, at - 1.25), on(wall, at + 1.25), top, top + 3.1, COPPER, .05, 1.25)
            window(m, on(wall, at - .85), on(wall, at + .85), top + .3, top + 2.7, .1, .85)
    for z in FLOORS[:5]:  # the fire escape on Columbus Avenue, its rails as one low screen
        for at in (6.4, 9.2):
            window(m, on(COLUMBUS, at - .5), on(COLUMBUS, at + .5), z + .7, z + 2.8)
        a, b, c, d = (on(COLUMBUS, u, v) for u, v in ((5.4, 0), (5.4, 1.1), (10.2, 1.1), (10.2, 0)))
        m.prism([a, b, c, d], z, z + .12, IRON)
        for p, q in ((a, b), (b, c), (c, d)):
            m.rod((*p, z + 1), (*q, z + 1), .05, IRON, 4)
        for t in range(5):
            p = on(COLUMBUS, 5.4 + 1.2 * t, 1.1)
            m.rod((*p, z), (*p, z + 1), .05, IRON, 3)
        if z > FLOORS[0]:
            m.rod((*on(COLUMBUS, 6, .7), z), (*on(COLUMBUS, 9.6, .7), z - 3.7), .14, IRON, 4)
    for wall, places in ((KEARNY, (3.6, 6.6, 9.6, 12)), (COLUMBUS, (2, 5, 8, 11, 14))):
        for at in places:
            m.panel(on(wall, at - 1.05), on(wall, at + 1.05), 1.4, 3.8, GLASS, .1)
