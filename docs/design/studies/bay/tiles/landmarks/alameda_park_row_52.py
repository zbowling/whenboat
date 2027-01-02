"""Red brick Victorian corner block. Known by: the small tower with a flared slate pyramid roof and white triangular dormers, the brick gable with
its post and finial, brick piers with pink caps standing over the roofline, tall arched windows with pale blinds, and a black mansard between the
piers over white bracketed eaves. The front is on Park Street, at -y; the long side on the side street is at +x."""
import math

from landmarks.kit import Wall

PLACE = (-122.243928, 37.763352)
TURN = 61.0
SITE = [(-11.2, -15.1), (-11.3, 16.4), (11.3, 16.5), (11.3, -16.6)]
OUTLINE = [(-9.7, -13.7), (9.8, -15.0), (9.8, 15.0), (-9.8, 14.9)]
SLANT = (-.067, -14.35, 14.95)

BRICK, DARK, ROUGH, CAP, SALMON = "91463e", "6d3834", "a06853", "ad716c", "b2634f"
TAN, TRIM, BROWN, RED, SLATE, FLAT = "aea187", "d9d3c5", "654732", "97483b", "384149", "d4d4ca"
GLASS, SHOP, BLIND, IRON, AWNING, NAVY = "19455e", "19394e", "a59e8a", "4a4a49", "b63240", "2f3d5a"

W, E, S, N = -9.65, 9.8, -14.35, 14.95
BELT, EAVES, TOP = 5.3, 12.1, 14.2
TX, TR = -3.7, 2.15  # the tower's middle and half its width
GX, GR = 5.5, 3.45  # the gable's
FRONT_PIERS = (W + .8, 1.6)
SIDE_PIERS = (-11.2, -6.6, -2.1, 2.6, 7.1, 11.4, N - .75)


def poly(m, w, points, out, color):
    m.face([w.at(x, z, out) for x, z in points], color)


def arc(x, half, spring, rise, n):
    """The head of an arched opening, from right to left."""
    r = (half * half + rise * rise) / (2 * rise)
    t = math.asin(min(1, half / r))
    return [(x + r * math.sin(t - 2 * t * k / n), spring + rise - r + r * math.cos(t - 2 * t * k / n)) for k in range(n + 1)]


def window(m, w, x, half, z0, top, rise, plain, sill=True, vents=True, glass=GLASS):
    """A tall arched sash with a pale blind in its head, a brick hood, a stone sill and two vents under it."""
    spring = top - rise
    if plain:
        return poly(m, w, [(x - half, z0), (x + half, z0), *arc(x, half, spring, rise, 2)], .15, glass)
    n = 6
    inner, outer = arc(x, half + .17, spring, rise + .1, n), arc(x, half + .5, spring, rise + .35, n)
    for k in range(n):
        poly(m, w, [inner[k], outer[k], outer[k + 1], inner[k + 1]], .3, DARK)
    for side in (-1, 1):
        a, b = sorted((x + side * (half + .17), x + side * (half + .5)))
        w.flat(a, b, z0, spring, DARK, 2)
    poly(m, w, [(x - half - .15, z0), (x + half + .15, z0), *arc(x, half + .15, spring, rise + .1, n)], .15, "857a66")
    cut = z0 + (top - z0) * .68
    w.flat(x - half, x + half, z0 + .1, cut, glass, 2)
    poly(m, w, [(x - half, cut + .1), (x + half, cut + .1), *arc(x, half, spring, rise, n)], .3, BLIND)
    w.flat(x - .07, x + .07, z0 + .1, cut, TRIM, 3)
    w.flat(x - half, x + half, (z0 + cut) / 2 - .06, (z0 + cut) / 2 + .06, TRIM, 3)
    if sill:
        w.block(x - half - .5, x + half + .5, z0 - .25, z0, .45, TAN)
    if vents:
        w.flat(x - half - .3, x + half + .3, z0 - .95, z0 - .3, DARK, 1)
        for side in (-.5, .5):
            w.flat(x + side - .22, x + side + .22, z0 - .75, z0 - .45, "3f2f2d", 2)


def pier(m, x, y, wide, deep, plain, low=BROWN, tall=15.1):
    """A brick pier from the pavement up past the roof, with a stone block at the belt and a pink cap."""
    m.box(x, y, wide, deep, -1, 4.45, low)
    m.box(x, y, wide, deep, BELT, tall - 1, DARK)
    m.box(x, y, wide - .1, deep - .1, tall - 1, tall, CAP)
    if plain:
        return
    m.box(x, y, wide + .36, deep + .36, -1, 1.1, RED)
    m.box(x, y, wide + .36, deep + .36, 4.45, BELT + .2, TAN)
    m.box(x, y, wide + .35, deep + .35, tall - 1.1, tall - .9, DARK)


def eaves(m, w, a, b, plain):
    """White bracketed eaves under the mansard."""
    w.block(a, b, EAVES - .15, EAVES + .1, .4, TRIM)
    if plain:
        return
    w.flat(a, b, EAVES - 1, EAVES - .15, "8f8a7b")
    w.block(a, b, EAVES - 1.15, EAVES - 1, .3, TAN)
    n = max(2, round((b - a) / .62))
    for k in range(n):
        x = a + (k + .5) * (b - a) / n
        w.block(x - .1, x + .1, EAVES - .85, EAVES - .15, .35, TAN)


def parapet(m, w, a, b, plain):
    """A brick bay that stands up in front of the mansard, pierced in two rows."""
    m.loft(*[[w.at(x, z, o) for x, o in ((a, .05), (b, .05), (b, -.5), (a, -.5))] for z in (EAVES - .2, TOP + .2)], BRICK)
    w.block(a, b, TOP + .2, TOP + .4, .25, DARK)
    if plain:
        return
    w.block(a, b, EAVES - .15, EAVES + .1, .3, DARK)
    n = round((b - a) / .55)
    for z in (EAVES + .55, EAVES + 1.3):
        for k in range(n):
            x = a + (k + .5) * (b - a) / n
            w.flat(x - .15, x + .15, z, z + .42, "4f2c29", out=.2)


def tower(m, plain):
    y = S - .25
    cy = y + TR
    m.box(TX, cy, 2 * TR, 2 * TR, BELT, 15.5, BRICK)
    w = Wall(m, (TX - TR, y), (TX + TR, y))
    square = lambda r, z: [(TX - r, cy - r, z), (TX + r, cy - r, z), (TX + r, cy + r, z), (TX - r, cy + r, z)]
    roof = [square(TR + .6, 15.85), square(TR - .15, 16.75), square(.85, 20.3)]
    for a, b in zip(roof, roof[1:]):
        m.loft(a, b, SLATE)
    m.face(roof[-1], SLATE)
    m.box(TX, cy, 2 * TR + 1.2, 2 * TR + 1.2, 15.6, 15.85, TRIM)
    m.box(TX, cy, 2 * TR + .5, 2 * TR + .5, 15.25, 15.6, TAN)
    # A white triangular dormer on each slope.
    for dx, dy in ((0, -1), (1, 0), (-1, 0), (0, 1)):
        at = lambda u, out, z: (TX + dx * out - dy * u, cy + dy * out + dx * u, z)
        foot, tip = 2.1, 18.5
        m.face([at(-1.15, foot, 16.5), at(1.15, foot, 16.5), at(0, foot, tip)], TRIM)
        m.face([at(1.15, foot, 16.5), at(1.15, 1.6, 16.5), at(0, .9, tip), at(0, foot, tip)], SLATE)
        m.face([at(-1.15, 1.6, 16.5), at(-1.15, foot, 16.5), at(0, foot, tip), at(0, .9, tip)], SLATE)
        if not plain:
            m.face([at(-.6, foot + .15, 16.75), at(.6, foot + .15, 16.75), at(0, foot + .15, 17.85)], "5f6f7c")
    if plain:
        return window(m, w, TR, .75, 12.1, 13.6, .7, True)
    for a, b in ((0, .6), (2 * TR - .6, 2 * TR)):
        w.flat(a, b, BELT + .1, 15.2, DARK, 1)
    w.flat(.6, 2 * TR - .6, 14.6, 15.2, DARK, 1)
    w.flat(.6, 2 * TR - .6, 11.15, 11.75, DARK, 1)
    for k in range(5):
        w.flat(1 + k * .53, 1.25 + k * .53, 11.3, 11.6, CAP, 2)
    w.block(.6, 2 * TR - .6, 10.9, 11.15, .3, DARK)
    w.block(.6, 2 * TR - .6, 11.75, 11.95, .3, DARK)
    poly(m, w, [(TR - .95, 12.05), (TR + .95, 12.05), *arc(TR, .95, 12.75, .94, 8)], .15, DARK)
    poly(m, w, [(TR - .72, 12.15), (TR + .72, 12.15), *arc(TR, .72, 12.7, .71, 8)], .3, BLIND)
    w.flat(TR - .72, TR + .72, 12.75, 12.87, DARK, 3)
    # The niche with its pedestal.
    poly(m, w, [(TR - 1.1, 6.5), (TR + 1.1, 6.5), *arc(TR, 1.1, 9.5, .7, 6)], .15, DARK)
    poly(m, w, [(TR - .8, 9.1), (TR + .8, 9.1), *arc(TR, .8, 9.35, .55, 6)], .3, TAN)
    poly(m, w, [(TR - .48, 6.9), (TR + .48, 6.9), *arc(TR, .48, 9.1, .47, 6)], .45, "cdc4ae")
    w.block(TR - 1.3, TR + 1.3, 6.3, 6.5, .35, TAN)
    w.block(TR - .6, TR + .6, 6.5, 7, .65, TAN)
    w.block(TR - .4, TR + .4, BELT, 6.5, .5, TAN)


def gable(m, plain):
    y, apex, foot = S - .2, 15.7, 11.95
    low, back = [(GX - GR, foot), (GX + GR, foot), (GX, apex)], S + 3.5
    m.face([(x, y, z) for x, z in low], BRICK)
    for (x0, z0), (x1, z1) in ((low[1], low[2]), (low[2], low[0])):
        m.face([(x0, y, z0), (x0, back, z0), (x1, back, z1), (x1, y, z1)], SLATE)
    m.face([(x, back, z) for x, z in low][::-1], SLATE)
    m.box(GX, y + .2, 2 * GR, .4, 11.1, foot, BRICK)
    w = Wall(m, (GX - GR, y), (GX + GR, y))
    # The raking edges, paler than the brick.
    thick = .36
    for side in (-1, 1):
        q = [(GR + side * GR, foot), (GR, apex), (GR, apex + thick), (GR + side * (GR + .1), foot + thick * .5)]
        q = q if side < 0 else q[::-1]
        front = [w.at(x, z, .3) for x, z in q[::-1]]
        behind = [w.at(x, z, -.05) for x, z in q[::-1]]
        m.loft(front[::-1], behind[::-1], "b98a72")
        m.face(front, "b98a72")
    m.box(GX, y + .15, .65, 1.2, 10.95, 16.1, DARK)
    # The finial.
    m.taper(GX, y, .28, .5, 16.1, 16.5, TAN, 4 if plain else 8)
    m.taper(GX, y, .5, .12, 16.5, 17.3, "8a5148", 4 if plain else 8)
    if plain:
        return
    m.taper(GX, y, .2, .2, 17.3, 17.6, "8a5148", 6)
    m.taper(GX, y - .15, .12, .42, 10.3, 10.95, TAN, 8)
    w.block(0, 2 * GR, 10.95, 11.15, .3, DARK)
    w.block(0, 2 * GR, 11.85, 12.05, .3, DARK)
    for side in (-1, 1):
        x = lambda u: GR + side * u
        span = lambda a, b: sorted((x(a), x(b)))
        w.flat(*span(.45, 3.4), 11.25, 11.8, DARK, 1)
        for k in range(5):
            w.flat(*span(.7 + k * .55, .98 + k * .55), 11.38, 11.66, CAP, 2)
        for a in (.5, 1.12):
            w.flat(*span(a, a + .46), 12.3, 13.3, GLASS, 1)
        for points, color in (([(.45, 13.55), (1.75, 13.55), (.45, 14.85)], "8f4338"), ([(1.75, 12.25), (2.85, 12.25), (1.75, 13.35)], TAN)):
            p = [(x(u), z) for u, z in points]
            poly(m, w, p if side > 0 else p[::-1], .15, color)


def shops(m, w, plain):
    """Three shops, each with a door between two windows and small panes over them."""
    edges = ((1.2, 5.55), (6.35, 10.75), (11.9, 18.65))
    for i, (a, b) in enumerate(edges):
        w.flat(a, b, 0, 4.45, BROWN)
        third = (b - a - 1.3) / 2
        if plain:
            w.flat(a + .2, b - .2, .6, 2.9, SHOP, 2)
            w.flat(a + .2, b - .2, 3.3, 4.25, SHOP, 2)
        else:
            for p, q in ((a, a + third), (b - third, b)):
                w.flat(p, q, 0, .45, RED, 2)
            for p, q in ((a + .15, a + third - .15), (b - third + .15, b - .15)):
                w.flat(p, q, .6, 2.85, SHOP, 2)
                if i == 2:
                    for u, v in ((p, (p + q) / 2 - .08), ((p + q) / 2 + .08, q)):
                        w.flat(u, v, 3.35, 4.3, "4f5650", 2)
                else:
                    w.flat(p, q, 3.25, 4.3, "4f5650", 2)
            w.flat(a + third + .1, b - third - .1, .1, 2.85, "3e4434", 2)
            w.flat(a + third + .35, b - third - .35, 1.1, 2.6, SHOP, 3)
            w.flat(a + third + .1, b - third - .1, 3.25, 4.3, "4f5650" if i else TRIM, 2)
        if i == 2:
            for p, q in ((a, a + third), (b - third, b)):
                w.awning(dict(color=AWNING, out=1.2), p, q, 2.65, 3.3, plain)
            if not plain:
                w.block(a + third + .03, b - third - .03, 2.7, 3.3, 1, "3b3b3b")
                x = (a + b) / 2
                poly(m, w, [(x + .45 * math.cos(t * math.pi / 5), 3.1 + .45 * math.sin(t * math.pi / 5)) for t in range(10)], 1.2, TRIM)
        if i == 1:
            w.block(9.1, 9.25, 2.95, 4.35, 1.3, NAVY)


def side(m, w, plain):
    """The wall on the side street: seven bays, brick at both ends and in the middle, mansards between."""
    at = lambda y: y - S
    edges = [.45, *(at(y) for y in SIDE_PIERS)]
    for k, (p, q) in enumerate(zip(edges, edges[1:])):
        a, b, x = p + .45, q - .45, (p + q) / 2
        (parapet if k in (0, 3, 6) else eaves)(m, w, a, b, plain)
        if k == 4:  # doors on the fire escape
            w.flat(x - .6, x + .6, 5.7, 8.2, SHOP)
            w.flat(x - .6, x + .6, 9.3, 10.85, SHOP)
        else:
            window(m, w, x, .5 if k in (0, 6) else .75, 6.5, 10.1, .6, plain)
        if k == 0:
            w.flat(a, b, 0, 4.45, BROWN)
            w.flat(a + .2, b - .2, .5, 2.85, SHOP, 2)
            w.flat(a + .2, b - .2, 3.3, 4.3, "4f5650", 2)
            w.awning(dict(color=AWNING, out=1.2), a, b + .3, 2.65, 3.3, plain)
            if not plain:
                poly(m, w, [(x + .5 * math.cos(t * math.pi / 5), 11.1 + .5 * math.sin(t * math.pi / 5)) for t in range(10)], .15, DARK)
        elif k < 4:
            w.flat(a, b, -1, 2.2, SALMON)
            if not plain:
                w.flat(x - 1, x + 1, 2.95, 4.2, TAN)
                for u in (x - .78, x + .08):
                    w.flat(u, u + .7, 3.2, 3.95, "4a3230", 2)
        elif k == 4:
            w.flat(a, a + 1.5, -1, 2.2, SALMON)
            w.flat(a + 1.6, b, -.5, 4, "6e2f2c")
        elif k == 5:
            w.shop(dict(frame=TRIM, n=3, base=.5), a + .2, b - .2, 0, 4.2, plain)
        else:
            w.flat(a, b, -.5, 4.45, TAN)
            poly(m, w, [(x - .7, 0), (x + .7, 0), *arc(x, .7, 2.4, .69, 6)], .3, SHOP)
    if plain:
        return
    a, b = edges[4] + .1, edges[5] + 2.2
    for z in (5.55, 9.1):
        w.block(a, b, z - .15, z, 1.5, IRON)
        for o in (.55, 1):
            m.rod(w.at(a, z + o, 1.45), w.at(b, z + o, 1.45), .06, IRON, 3)
        for k in range(6):
            x = a + .05 + k * (b - a - .1) / 5
            m.rod(w.at(x, z, 1.45), w.at(x, z + 1, 1.45), .06, IRON, 3)
    for o in (.75, 1.25):
        m.rod(w.at(a + 1.6, 9.1, o), w.at(b - .8, 5.55, o), .08, IRON, 3)
        m.rod(w.at(a + .8, 5.5, o), w.at(b - .6, 2.7, o), .1, IRON, 3)


def draw(m, plain):
    # The plain brick wall over the low neighbor is at -x. The back, which no photo shows, stays plain too.
    ring = [(W, S), (E, S), (E, N), (W, N)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        m.face([(*a, -1), (*b, -1), (*b, EAVES), (*a, EAVES)], ROUGH if a[0] == b[0] == W else BRICK)
    m.box(W + .2, (S + N) / 2 + .1, .4, N - S - 1, EAVES, TOP + .4, ROUGH)
    m.box((W + E) / 2 + .2, N - .25, E - W - .4, .5, EAVES, TOP + .2, BRICK)
    # The black mansard, and the roof that rises a little behind it.
    low = [(W + .2, S + .05), (E - .05, S + .05), (E - .05, N - .15), (W + .2, N - .15)]
    high = [(W + .2, S + .85), (E - .85, S + .85), (E - .85, N - .15), (W + .2, N - .15)]
    crown = [(W + 3, S + 5), (E - 4, S + 5), (E - 4, N - 3), (W + 3, N - 3)]
    m.loft([(*p, EAVES) for p in low], [(*p, TOP) for p in high], SLATE)
    m.loft([(*p, TOP) for p in high], [(*p, TOP + .7) for p in crown], FLAT)
    m.face([(*p, TOP + .7) for p in crown], FLAT)
    m.box((W + E) / 2 - .35, S + .9, E - W - 1, .3, TOP - .05, TOP + .2, TRIM)
    m.box(E - .9, (S + N) / 2 + .1, .3, N - S - 1.3, TOP - .05, TOP + .2, TRIM)
    if not plain:
        for y in (-8.5, -3, 3.5, 9.5):
            m.box(W + .6, y, .8, .7, TOP + .1, TOP + 1, DARK, TAN)

    front, right = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N))
    front.block(0, E - W, 5, BELT, .3, DARK)
    right.block(0, N - S, 5, BELT, .3, DARK)
    shops(m, front, plain)
    eaves(m, front, 1.2, TX - TR - W, plain)
    eaves(m, front, TX + TR - W, 1.15 - W, plain)
    for x, half in ((-7.15, .7), (0, .8), (3.55, .8), (7.3, .8)):
        window(m, front, x - W, half, 6.5, 10, .5, plain)
    tower(m, plain)
    gable(m, plain)
    side(m, right, plain)
    for x in FRONT_PIERS:
        pier(m, x, S + .15, .9, .95, plain)
    m.box(TX, S + .1, .8, 1.1, -1, 4.45, BROWN)
    pier(m, E - .2, S + .2, 1.05, 1.05, plain)
    for k, y in enumerate(SIDE_PIERS):
        pier(m, E - .05, y, .8, .8, plain, BROWN if k == 0 else BRICK)
