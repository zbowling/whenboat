"""A long tan corner building with cream and maroon trim. What it is known by: a bracketed cornice under a low parapet, a belt with shallow
window boxes standing on it, a slanted bay around the corner, and a long shopfront with small lights over the glass.
The front on Central Avenue is at -y and the side street at -x."""
import math

from landmarks.kit import Wall

PLACE = (-122.242070, 37.763646)
TURN = 146.4
SITE = [(13.8, 14.9), (13.8, -11.4), (-13.8, -15.1), (-13.8, 14.9)]
MACHINES = [(-9.8, 5.6, 1.0, 1.7, 9.6, 10.7), (-0.6, 10.7, 2.5, 1.1, 9.6, 10.8), (4.2, 10.2, 3.1, 2.5, 9.6, 10.7), (-5.3, 2.9, 4.3, 2.6, 9.6, 10.4), (-9.7, 0.6, 1.2, 2.4, 9.6, 11.3), (1.2, 6.5, 2.1, 1.0, 9.6, 10.6), (-7.9, -0.2, 1.0, 1.1, 9.6, 10.3), (1.9, 3.3, 1.8, 2.6, 9.6, 10.5), (7.7, 3.6, 3.6, 2.9, 9.6, 10.4), (6.6, -0.8, 1.5, 1.7, 9.6, 10.3), (7.0, -4.9, 1.7, 1.5, 9.6, 10.9)]
OUTLINE = [(12.3, 13.2), (-12.3, 13.1), (-12.3, -13.4), (12.3, -10.1)]

WALL, TRIM, MAROON = "c5b087", "ebe1ca", "834a49"
PIER, BOARDS, SOFFIT, ROOF, PLANTS = "e2d4b4", "cdbd93", "8a5a52", "d4d4d4", "5f5043"
GLASS, SHOP = "19455e", "19394e"

W, E, N = -12.3, 12.3, 13.1
N_EAST = 13.2  # the back touches the low building behind, whose wall is a little askew
SLOPE = 3.3 / 24.6  # the front follows the street, which isn't square to the sides
BELT, SILL, EAVES, TOP = 4.4, 5.5, 9.2, 10


def front_y(x, out=0):
    return -13.4 + SLOPE * (x - W) - out * math.hypot(1, SLOPE)


def street(out, z, end=0):
    """The line of the two street walls, moved out: the side street's far end, the corner, the neighbor's end. It stops `end` short at both."""
    return [(W - out, N - end, z), (W - out, front_y(W - out, out), z), (E - end, front_y(E - end, out), z)]


def course(m, out, low, high, color, under=None, end=0):
    """A band around both street sides, closed on top, below and at its ends."""
    a, b, c, d = (street(o, z, end) for o, z in ((out, low), (out, high), (0, low), (0, high)))
    for k in (0, 1):
        m.face([a[k], a[k + 1], b[k + 1], b[k]], color)
        m.face([b[k], b[k + 1], d[k + 1], d[k]], color)
        m.face([a[k + 1], a[k], c[k], c[k + 1]], under or color)
    m.face([c[0], a[0], b[0], d[0]], color)
    m.face([a[2], c[2], d[2], b[2]], color)


def slab(m, w, x0, x1, low, high, out, color, top=None):
    """A box standing out from a wall, without the back that nobody sees."""
    a, b, c, d = ([w.at(x, z, o) for z in (low, high)] for x, o in ((x0, 0), (x0, out), (x1, out), (x1, 0)))
    for p, q in ((a, b), (b, c), (c, d)):
        m.face([p[0], q[0], q[1], p[1]], color)
    m.face([a[1], b[1], c[1], d[1]], top or color)
    m.face([d[0], c[0], b[0], a[0]], color)


def window(w, x0, x1, low, high, plain, out=0):
    """A white frame and its glass."""
    if not plain:
        w.flat(x0 - .18, x1 + .18, low - .15, high + .18, TRIM, out=out + .15)
    w.flat(x0, x1, low, high, GLASS, out=out + .3)


def box_bay(m, w, x0, x1, panes, plain, planters=False):
    """A shallow box of windows standing on the belt. `panes` are shares of its width."""
    slab(m, w, x0, x1, BELT - .2, SILL, .8, TRIM)
    slab(m, w, x0, x1, SILL, 7.1, .65, WALL)
    slab(m, w, x0 - .15, x1 + .15, 7.1, 7.4, 1.1, TRIM)
    if not plain:
        slab(m, w, x0 - .15, x1 + .15, BELT + .22, BELT + .46, .95, MAROON)
        slab(m, w, x0 - .15, x1 + .15, SILL - .15, SILL + .15, .95, TRIM)
        w.flat(x0, x1, SILL, 7.1, TRIM, out=.8)
    long = x1 - x0 - .3
    for a, b in panes:
        p, q = x0 + .15 + long * a, x0 + .15 + long * b
        w.flat(p, q, 5.8, 6.95, GLASS, out=.95)
        if planters and not plain:
            slab(m, w, p, q, 5.3, 5.8, 1.1, PLANTS)


def corner_bay(m, front, side, plain):
    """The bay that wraps the corner: a face along each street, one across the corner and a slanted return at each end."""
    def foot(out, more=0):
        near = .45 - .5 * (out - .6)  # keeps the faces across the corner as far apart as the others
        f = lambda s, o: front.at(s, 0, o)[:2]
        g = lambda s, o: side.at(side.long - s, 0, o)[:2]
        return [g(2.4 + more, 0), g(2 + more, out), g(near, out), f(near, out), f(2 + more, out), f(2.4 + more, 0)]

    def part(out, low, high, color, more=0):
        p = foot(out, more)
        for a, b in zip(p, p[1:]):
            m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)
        m.face([(*q, high) for q in p], color)
        m.face([(*q, low) for q in p][::-1], color)
    part(.8, BELT - .2, SILL, TRIM)
    part(.6, SILL, 7.1, TRIM)
    part(.95, 7.1, 7.4, TRIM, .3)
    if not plain:
        part(.95, BELT + .22, BELT + .46, MAROON, .3)
        part(.95, SILL - .15, SILL + .15, TRIM, .3)
    p = foot(.6)
    for a, b in zip(p, p[1:]):
        long = math.dist(a, b)
        edge = .1 if long < 1 else .2
        q, r = ([a[i] + (b[i] - a[i]) * t for i in (0, 1)] for t in (edge / long, 1 - edge / long))
        m.panel(q, r, 5.8, 6.95, GLASS, .15)


def shop(w, x0, x1, panes, plain, foot=TRIM, door=None, boarded=False, lights=6):
    """One shopfront between two piers: a low wall, tall glass, a beam, and a row of small lights or boards over it."""
    w.flat(x0, x1, -.5, 4.05, TRIM)
    if plain:
        w.flat(x0 + .1, x1 - .1, .7, 2.65, SHOP, 2)
        if not boarded:
            w.flat(x0 + .1, x1 - .1, 3.15, 3.9, SHOP, 2)
        return
    for a, b in panes:
        w.flat(a, b, -.5, .55, foot, 2)
        w.flat(a, b, .72, 2.65, SHOP, 2)
        if foot == TRIM:
            w.flat(a, b, .05, .2, MAROON, 3)
            w.flat(a, b, .5, .65, MAROON, 3)
    w.flat(x0, x1, 2.78, 3.02, BOARDS, 2)
    if door:
        a, b = door
        w.flat(a, b, -.5, 2.1, MAROON, 2)
        w.flat(a + .22, b - .22, .4, 1.95, SHOP, 3)
        w.flat(a, b, 2.25, 2.65, SHOP, 2)
    if boarded:
        w.flat(x0 + .1, x1 - .1, 3.15, 3.95, BOARDS, 2)
        return
    wide = (x1 - x0 - .1) / lights
    for k in range(lights):
        w.flat(x0 + .1 + wide * k, x0 + wide * (k + 1), 3.15, 3.9, SHOP, 2)


def pier(m, w, x0, x1, plain):
    slab(m, w, x0, x1, -1, 3.9, .45, PIER)
    if not plain:
        slab(m, w, x0, x1, 3.9, 4.06, .6, MAROON)


def draw(m, plain):
    outline = [(W, N), (W, front_y(W)), (E, front_y(E)), (E, N_EAST)]
    m.prism(outline, -1, 9.6, WALL, ROOF)
    front, side = Wall(m, (W, front_y(W)), (E, front_y(E))), Wall(m, (W, N), (W, front_y(W)))
    back = side.long  # the side wall's places below are metres from the corner

    # The belt, the frieze, the cornice and the low parapet.
    course(m, .35, BELT, SILL, TRIM)
    course(m, .15, 8.25, EAVES, TRIM)
    course(m, .9, EAVES, 9.45, TRIM, SOFFIT)
    course(m, 1.05, 9.45, 9.62, TRIM)
    if not plain:
        course(m, .5, BELT + .22, BELT + .46, MAROON, end=.2)
        course(m, .5, SILL - .15, SILL + .15, TRIM, end=.2)
        course(m, .3, 8.2, 8.34, MAROON, end=.2)
        course(m, .3, 8.68, 8.82, MAROON, end=.2)
        for w in (front, side):
            n = round(w.long / 1)
            for k in range(n):
                s = .3 + (w.long - 1.1) * k / (n - 1)
                slab(m, w, s - .09, s + .09, 8.95, EAVES + .1, .75, TRIM)
        slab(m, front, 24.1, 24.6, 8, EAVES + .1, .6, TRIM)  # the scroll at the neighbor's wall
    outer, inner = (outline, [(W + .35, N - .35), (W + .35, front_y(W + .35, -.35)), (E - .35, front_y(E - .35, -.35)), (E - .35, N_EAST - .35)])
    lift = lambda p, z: [(*q, z) for q in p]
    m.loft(lift(outer, 9.6), lift(outer, TOP), TRIM)
    m.loft(lift(inner[::-1], 9.6), lift(inner[::-1], TOP), TRIM)
    for k in range(4):
        j = (k + 1) % 4
        m.face(lift([outer[k], outer[j], inner[j], inner[k]], TOP), MAROON)
    if not plain:
        front.flat(0, front.long, TOP - .14, TOP, MAROON)
        side.flat(0, back, TOP - .14, TOP, MAROON)
        for w, spots in ((front, (6.7, 17.3)), (side, (9, 18))):
            for s in spots:
                slab(m, w, s, s + .6, 9.6, TOP + .15, .3, TRIM, MAROON)

    # Upstairs.
    corner_bay(m, front, side, plain)
    three = ((.02, .24), (.3, .7), (.76, .98))
    box_bay(m, front, 4.1, 7, three, plain)
    box_bay(m, front, 7.9, 10.7, three, plain, True)
    box_bay(m, front, 13, 17.4, ((.02, .13), (.25, .46), (.51, .73), (.86, .98)), plain, True)
    box_bay(m, front, 18, 20.9, three, plain)
    box_bay(m, front, 21.6, 24.5, three, plain)
    pair = ((.06, .46), (.54, .94))
    for near, far, panes in ((6.1, 9, three), (13, 15.1, pair), (19, 21.6, pair), (23.6, 25.9, pair)):
        box_bay(m, side, back - far, back - near, panes, plain)
    for near, far in ((2.75, 3.6), (11.3, 12.1), (15.8, 16.6)):
        window(side, back - far, back - near, 5.72, 7, plain)

    # The shopfronts, which turn the corner for two bays.
    shop(front, .6, 6.65, ((.6, 2.5), (4.5, 6.65)), plain, door=(3, 4.2), lights=7)
    shop(front, 7.25, 13.5, ((7.25, 9.3), (9.4, 11.4), (11.5, 13.5)), plain)
    shop(front, 14.1, 16.15, (), plain, door=(14.5, 15.75), lights=3)
    shop(front, 16.8, 20.4, ((16.8, 18.9),), plain, MAROON, (19.1, 20.2), True)
    shop(front, 21, 24.3, ((21, 24.3),), plain, MAROON, None, True)
    for a, b in ((6.65, 7.25), (13.5, 14.1), (16.15, 16.8), (20.4, 21), (24.3, 24.62)):
        pier(m, front, a, b, plain)
    for near, far in ((.6, 2.6), (3.2, 5.4)):
        shop(side, back - far, back - near, ((back - far, back - near),), plain, lights=2)
    for near, far in ((2.6, 3.2), (5.4, 6)):
        pier(m, side, back - far, back - near, plain)
    for out, low, high, color in ((.45, -1, 3.9, PIER), (.6, 3.9, 4.06, MAROON)):  # the pier at the corner
        p, q = side.at(back - .6, 0, out), front.at(.6, 0, out)
        foot = [side.at(back - .6, 0, -.05)[:2], p[:2], street(out, 0)[1][:2], q[:2], front.at(.6, 0, -.05)[:2]]
        m.prism(foot, low, high, color)

    # The plain end of the side street's wall. The back is in no photo and stays plain.
    for near, far in ((19.6, 20.5), (22.1, 23)):
        window(side, back - far, back - near, .9, 2.4, plain)
    side.flat(back - 25.8, back - 24.7, -.5, 2.1, MAROON)
    if not plain:
        side.tiles({"color": MAROON, "out": .8}, back - 26.1, back - 24.4, 2.3, 2.9, plain)
