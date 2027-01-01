"""Alameda Free Library's main branch: a pale stone pavilion with three arched roofs over the front, slanted piers, three square bay windows
and a ground floor set back in shade, between blocks of dark red brick with few windows. Three long curved roofs lie across the rooms behind.
The front is at -y, on the corner with the side street at -x. The names carved in the ledges are too fine to draw."""
import math

from landmarks.kit import Wall

PLACE = (-122.242311, 37.766772)
TURN = 241.3
SITE = [(10.7, -25.6), (10.7, -29.5), (-17.3, -29.5), (-17.3, -24.6), (-19.8, -24.6), (-23.6, 29.4), (2.5, 29.5), (2.5, 22.5), (9.4, 22.5), (9.5, 25.1), (23.5, 25.1), (23.4, -25.6)]
MACHINES = [(18.5, 21.6, 3.4, 0.7, 10.7, 11.5), (14.5, 21.7, 3.4, 0.7, 10.7, 11.9), (13.5, 14.9, 1.2, 3.4, 12.4, 14.4), (15.3, 7.6, 3.0, 2.9, 14.3, 15.3), (15.3, 0.7, 2.8, 3.7, 14.3, 15.3), (18.7, -11.2, 3.2, 1.3, 10.4, 11.2), (-2.1, 22.6, 3.2, 7.3, 10.4, 11.1), (18.3, -19.3, 3.7, 4.2, 10.4, 11.1), (13.5, -11.1, 3.4, 1.1, 10.4, 11.3), (6.1, -2.9, 3.6, 1.4, 10.4, 11.3), (13.7, -19.8, 4.1, 3.2, 10.4, 11.4), (6.1, -9.1, 3.6, 1.6, 10.4, 11.5), (2.8, -2.5, 1.6, 0.7, 10.4, 11.1), (-18.8, 22.8, 2.9, 6.9, 10.5, 11.4), (-7.7, -2.6, 5.6, 0.8, 10.4, 11.2), (-12.8, -2.5, 3.4, 0.7, 10.4, 11.2), (-11.2, -9.5, 6.9, 0.7, 10.4, 11.2)]
MACHINES: list = []  # what the tool found were the edges of parapets and curved roofs
OUTLINE = [(10.8, -24.1), (21.9, -24.1), (22.0, 23.6), (11.0, 23.6), (10.9, 21.0), (1.0, 21.0), (1.0, 28.0), (-22.0, 27.9), (-18.4, -23.1), (-15.8, -23.1), (-15.8, -28.0), (9.2, -28.0), (9.2, -22.7), (10.8, -22.7)]

BRICK, COURSE, FOOT, STONE, LEDGE = "925347", "7a443a", "77423a", "cdbfb2", "d8ccc0"
FRAME, METAL, EDGE, ROOF, GREY = "66756f", "b4b8b3", "858983", "bfbfbf", "a9aca8"
GLASS, SHOP = "19455e", "19394e"

F, MID, BACK = -27, -23.2, -20.4  # the stone pavilion's front, the end of its stone, and its back
W, E = -16, 8.8
BAY = (E - W) / 3
MIDDLES = [W + BAY * (k + .5) for k in range(3)]
LEFT = [(-18.6, -21.8, -14.4), (-19.6, -14.4, -2.6), (-20.6, -2.6, 8.4), (-21.3, 8.4, 18), (-22, 18, 28.2)]  # the brick blocks by the side street: x, and y from and to
SIDE, FRONT = 22.5, -23.2  # the right brick block's walls


def pier(m, x, wide, top, out, lean, deep=.7):
    """A stone pier whose street face slants out toward its foot."""
    ring = lambda z, o: [(x - wide / 2, F - o, z), (x + wide / 2, F - o, z), (x + wide / 2, F + deep, z), (x - wide / 2, F + deep, z)]
    m.loft(ring(-1, out + lean), ring(top, out), STONE)
    m.face(ring(top, out), STONE)


def arc(half, low, rise, n):
    """Points of a flat arch from right to left: across and up."""
    r = (half * half + rise * rise) / 2 / rise
    a = math.asin(half / r)
    return [(r * math.sin(a - 2 * a * k / n), low + rise - r + r * math.cos(a - 2 * a * k / n)) for k in range(n + 1)]


def front_roof(m, c, plain):
    """One curved roof over the front, with the arched window under its edge."""
    n = 4 if plain else 14
    top, under = arc(BAY / 2 - .1, 10.15, 1.5, n), arc(BAY / 2 - .3, 10, 1.4, n)
    y = F - .7
    for (a, b), (u, v) in zip(zip(top, top[1:]), zip(under, under[1:])):
        m.face([(c + a[0], y, a[1]), (c + a[0], BACK, a[1]), (c + b[0], BACK, b[1]), (c + b[0], y, b[1])], METAL)
        m.face([(c + b[0], y, b[1]), (c + v[0], y, v[1]), (c + u[0], y, u[1]), (c + a[0], y, a[1])], EDGE)
        m.face([(c + u[0], y, u[1]), (c + v[0], y, v[1]), (c + v[0], F + .5, v[1]), (c + u[0], F + .5, u[1])], EDGE)
    m.face([(c - x, BACK, z) for x, z in top], GREY)
    m.face([(c + x, F + .5, z) for x, z in under], EDGE)
    pane = arc(BAY / 2 - .8, 10.05, 1.15, n)
    m.face([(c + x, F + .3, z) for x, z in pane], GLASS)
    if not plain:
        for u in (-1.9, -.65, .65, 1.9):
            high = 11.2 - 1.15 * (u / (BAY / 2 - .8)) ** 2
            m.panel((c + u - .05, F + .3), (c + u + .05, F + .3), 10.05, high, FRAME, .15)


def barrel(m, y, half, plain):
    """One of the three long roofs across the reading rooms."""
    n = 4 if plain else 12
    ring = arc(half, 10.4, 1.95, n)
    a, b = -16.2, 9.3
    for p, q in zip(ring, ring[1:]):
        m.face([(a, y + q[0], q[1]), (a, y + p[0], p[1]), (b, y + p[0], p[1]), (b, y + q[0], q[1])][::-1], METAL)
    m.face([(b, y - u, z) for u, z in ring][::-1], GREY)
    m.face([(a, y + u, z) for u, z in ring][::-1], GREY)


def bars(w, x0, x1, z0, z1, ups, levels, layer):
    for x in ups:
        w.flat(x - .06, x + .06, z0, z1, FRAME, layer)
    for z in levels:
        w.flat(x0, x1, z - .06, z + .06, FRAME, layer)


def courses(w, spans, levels, plain):
    """The brick's darker foot and its level dark courses."""
    w.flat(0, w.long, -1, 1.15, FOOT)
    if not plain:
        for z in levels:
            for a, b in spans(z):
                w.flat(a, b, z - .09, z + .09, COURSE)


def slit(w, x0, x1, top, plain):
    """A tall narrow window over a pale block."""
    w.flat(x0, x1, 2.45, top, SHOP, 1)
    if not plain:
        w.flat(x0 - .1, x1 + .1, 1.2, 2.3, LEDGE, 2)
        bars(w, x0, x1, 2.45, top, (), (4.6, 7.4), 2)


def pavilion(m, plain):
    low, high = 3.85, 10.05
    c = [(W, F), (E, F), (E, MID), (W, MID)]
    m.prism(c, low, high, STONE, ROOF)
    m.prism([(W + .3, MID), (E - .3, MID), (E - .3, BACK), (W + .3, BACK)], low, 9.6, FRAME, ROOF)
    m.panel((W + .3, BACK - 1), (W + .3, MID), 5.1, 8.6, GLASS, .15)
    m.face([(*p, low) for p in c][::-1], "a99d93")
    # The ground floor stands back under it.
    glass = -23.15
    m.prism([(W + .6, glass), (E - .6, glass), (E - .6, BACK), (W + .6, BACK)], -1, low, FRAME)
    w = Wall(m, (W + .6, glass), (E - .6, glass))
    if plain:
        w.flat(.1, w.long - .1, 1.1, 3.7, SHOP)
    else:
        n = 15
        for k in range(n):
            a, b = w.long * k / n + .07, w.long * (k + 1) / n - .07
            w.flat(a, b, .25 if k in (11, 12) else 1.1, 2.75, SHOP)
            w.flat(a, b, 2.9, 3.75, SHOP)
    for x in (W + .45, E - .45):  # the back posts of the open ends
        m.box(x, -23.55, .9, .7, -1, low, STONE)
    w = Wall(m, (W, F), (E, F))
    for k in range(4):
        x = W + BAY * k + (.45 if k == 0 else -.45 if k == 3 else 0)
        pier(m, x, .9, 10.35, .4, .45)
        if not plain and k in (1, 2):
            for s in (-1, 1):
                pier(m, x + s * .66, .42, 9.1, .15, .25)
    for c in MIDDLES:
        u = c - W
        for s in (-1, 1):
            a, b = sorted((u + s * 2.46, u + s * 3.18))
            w.flat(a, b, 5.1, 8.9, GLASS)
            if not plain:
                bars(w, a, b, 5.1, 8.9, (), (6, 7.9), 2)
            pier(m, c + s * 2.15, .5, 9.1, .2, .3)
        # The bay window, its ledge and the hood over it.
        w.block(u - 1.9, u + 1.9, 5.25, 9.2, .95, FRAME)
        w.block(u - 2.15, u + 2.15, 4.55, 5.25, 1.25, LEDGE)
        w.block(u - 2.3, u + 2.3, 9.2, 9.6, 1.25, LEDGE)
        y = F - .95
        v = Wall(m, (c - 1.9, y), (c + 1.9, y))
        sides = [Wall(m, (c - 1.9, F), (c - 1.9, y)), Wall(m, (c + 1.9, y), (c + 1.9, F))]
        for side in () if plain else sides:
            side.flat(.12, .83, 5.4, 9.1, GLASS)
        if plain:
            v.flat(.12, 3.68, 5.4, 9.1, GLASS)
        else:
            for a, b in ((.12, .62), (.76, 3.04), (3.18, 3.68)):
                for z0, z1 in ((5.4, 6.05), (6.17, 8.15), (8.27, 9.1)):
                    v.flat(a, b, z0, z1, GLASS)
        front_roof(m, c, plain)
    # The two open ends: a wide window over the opening.
    for a, b in (((W, MID), (W, F)), ((E, F), (E, MID))):
        w = Wall(m, a, b)
        x0, x1 = (.5, 3.05) if a[1] == MID else (.75, 3.3)
        w.flat(x0 - .1, x1 + .1, 5.05, 9, FRAME)
        w.flat(x0, x1, 5.15, 8.9, GLASS, 2)
        if not plain:
            bars(w, x0, x1, 5.15, 8.9, ((x0 + x1) / 2,), (6.1, 7.8), 3)


def draw(m, plain):
    # The body behind, in brick. No photo shows its back or the far part of its right side, so they stay plain.
    m.prism([(-18, -21), (10.3, -21), (10.3, -9), (SIDE - .4, -9), (SIDE - .4, 20), (10.8, 20), (10.8, 22.3), (2, 22.3), (2, 20), (-18, 20)], -1, 9.7, BRICK, ROOF)
    m.box(-3.4, .3, 25.6, 35.4, 9.6, 10.4, GREY, ROOF)
    for y in (-12.9, .8, 13.9):
        barrel(m, y, 4.3, plain)
    m.prism([(-20, 18), (1.6, 18), (1.6, 28.2), (-20, 28.2)], -1, 10.4, BRICK, ROOF)
    m.prism([(10.8, 20), (SIDE, 20), (SIDE, 24.7), (10.8, 24.7)], -1, 10.7, BRICK, ROOF)
    # The machine room on the roof, as the scan has it.
    m.box(15.6, 4, 9.6, 15.2, 9.6, 13.3, GREY, ROOF)
    m.box(15.3, 4, 5.8, 13, 13.2, 14.3, GREY, ROOF)
    m.box(13.5, 15, 4, 7, 9.6, 12.4, GREY, ROOF)
    m.box(20, 15, .5, 7, 9.6, 13.3, GREY, ROOF)
    m.box(15.6, 18.3, 9.3, .5, 9.6, 13.3, GREY, ROOF)

    # The links of dark glass between the pavilion and the brick.
    for a, b in ((E - .2, 10.5), (-17, W + .2)):
        y = -21.9 if a > 0 else -21.5
        m.prism([(a, y), (b, y), (b, -20), (a, -20)], -1, 9.2, FRAME, ROOF)
        w = Wall(m, (a, y), (b, y))
        for z0, z1 in ((.4, 3.9), (5.1, 8.4)):
            w.flat(.25, w.long - .25, z0, z1, SHOP)

    # The right block.
    m.prism([(10.3, FRONT), (SIDE, FRONT), (SIDE, -9.2), (10.3, -9.2)], -1, 10.4, BRICK, ROOF)
    m.box((10.3 + SIDE) / 2, FRONT + .1, SIDE - 10.3 + .2, .6, 10.3, 10.55, LEDGE)
    m.box(SIDE - .1, (FRONT - 9.2) / 2, .6, -9.2 - FRONT + .2, 10.3, 10.55, LEDGE)
    w = Wall(m, (10.3, FRONT), (SIDE, FRONT))
    courses(w, lambda z: [(0, 5.9), (9.4, w.long)] if z > 4.9 else [(0, w.long)] if z > 3 else [(0, .9), (5, w.long)], (2.3, 4.1, 5.3, 6.5, 7.8, 9.1), plain)
    w.flat(6, 9.3, 8.95, 10.3, LEDGE)
    w.flat(6, 9.3, 5, 8.95, FRAME)
    w.flat(6.15, 9.15, 5.15, 8.85, GLASS, 2)
    w.block(1, 4.9, .95, 2.6, .3, FRAME)  # the book return
    w.block(5.9, 9.4, 4.75, 5, .3, LEDGE)
    if not plain:
        bars(w, 6.15, 9.15, 5.15, 8.85, (6.75, 8.55), (5.9, 7.8), 3)
        w.block(.9, 5, 2.6, 2.75, .6, LEDGE)
        for k in range(3):
            w.flat(1.15 + k * 1.25, 2.25 + k * 1.25, 1.3, 2.45, "b9bdb4", out=.45)
    w = Wall(m, (SIDE, FRONT), (SIDE, -9.2))
    courses(w, lambda z: [(0, 4.2), (5.3, w.long)], (2.3, 4.1, 5.3, 6.5, 7.8, 9.1), plain)
    w.flat(4.3, 5.2, 9, 10.3, GREY)
    slit(w, 4.3, 5.2, 9, plain)

    # The blocks along the side street, each standing a little farther out than the one before.
    for k, (x, y0, y1) in enumerate(LEFT):
        top = 10.1 if k < 4 else 10.45
        m.prism([(x, y0), (-16.6, y0), (-16.6, y1), (x, y1)], -1, top, BRICK, ROOF)
        m.box(x + .1, (y0 + y1) / 2, .6, y1 - y0 + .1, top - .1, top + .15, LEDGE)
        w = Wall(m, (x, y1), (x, y0))
        long = w.long
        gap = [] if k == 0 else [(.9, 4.9)]  # the bay window's place, from the far end
        ends = (1.1 if k < 4 else 0)
        courses(w, lambda z: [(ends if not gap else 5, long)] if gap or z > 2 else [(0, long)], (2.3, 4.1, 5.3, 6.5, 7.8, 9.1), plain)
        if k == 0:
            m.box((x - 16.6) / 2, y0 + .1, -16.6 - x + .2, .6, top - .1, top + .15, LEDGE)
            f = Wall(m, (x, y0), (-16.6, y0))
            courses(f, lambda z: [(0, f.long)], (2.3, 4.1, 5.3, 6.5, 7.8, 9.1), plain)
            slit(w, .15, .95, 9.1, plain)
            continue
        if k < 4:
            slit(w, .1, .75, 9.1, plain)
        a, b = 1.2, 4.7
        w.flat(a, b, 9.05, top - .1, LEDGE)
        w.flat(a + .2, b - .2, 1.35, 4.2, SHOP)
        w.block(a + .1, b - .1, 5, 9, .7, FRAME)
        w.block(a, b, 4.55, 5, .85, GREY)
        v = Wall(m, w.at(a + .1, 0, .7)[:2], w.at(b - .1, 0, .7)[:2])
        if plain:
            v.flat(.1, v.long - .1, 5.2, 8.85, GLASS)
        else:
            w.flat(a, b, 1.1, 1.35, LEDGE, 2)
            for i in range(3):
                p, q = v.long * i / 3 + .08, v.long * (i + 1) / 3 - .08
                for z0, z1 in ((5.2, 6), (6.12, 7.9), (8.02, 8.85)):
                    v.flat(p, q, z0, z1, GLASS)
        for side in () if plain else (Wall(m, w.at(a + .1, 0, 0)[:2], w.at(a + .1, 0, .7)[:2]), Wall(m, w.at(b - .1, 0, .7)[:2], w.at(b - .1, 0, 0)[:2])):
            side.flat(.08, .62, 5.2, 8.85, GLASS)
    pavilion(m, plain)
