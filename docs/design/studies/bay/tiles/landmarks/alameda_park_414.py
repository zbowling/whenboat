"""The corner building with Peet's Coffee and Alameda Wigs. What it is known by: a tall plain olive-tan parapet all around, a pale band with
the upper windows under it, the cut corner, the black awning and dark red PEETS boards that wrap that corner, and the white letters ALAMEDA
WIGS over dark shopfronts. Park Street is at -y and the side street at +x, where the wall is plain and ends in a one-storey part."""
import math
from landmarks.kit import Wall

PLACE = (-122.243257, 37.764120)
TURN = 61.3
SITE = [(-15.0, -14.3), (12.8, -16.3), (16.5, -12.6), (16.5, 14.7), (-15.3, 14.7)]
MACHINES = [(-7.4, -8.8, 1.8, 1.6, 9.1, 10.5), (-6.5, -1.6, 6.7, 2.2, 9.1, 10.3), (-5.4, 0.9, 2.5, 1.6, 9.1, 10.4), (3.8, -1.5, 5.4, 2.2, 9.1, 10.3), (-0.6, 7.2, 1.8, 1.1, 9.1, 10.7)]
OUTLINE = [(-13.2, -12.6), (12.25, -14.5), (14.7, -12.1), (14.7, 13.1), (7.8, 13.1), (7.8, 9.4), (-5.5, 9.4), (-5.5, 11.4), (-13.45, 11.4)]

TAN, PALE, STRIPE, CREAM, BRICK, ROOF = "a89c80", "dddbd4", "6c6252", "d9d2c3", "a8705c", "b5b5aa"
GLASS, FRAME, BLACK, AWNING, BOARD, LETTER, TILE = "19394e", "85827a", "35312f", "303236", "553537", "eceae3", "b87a58"

A, B, C, D, E = (-13.2, -12.6), (12.25, -14.5), (14.7, -12.1), (14.7, 9.4), (-13.45, 9.4)
DECK, TOP, LOW = 9.1, 10.2, 4.65  # the scan's roof falls from 9.8 m in front to 8.5 at the back
SILL, HEAD = 5.15, 7.35  # the pale band

FONT = {"A": "010 101 111 101 101", "L": "100 100 100 100 111", "M": "10001 11011 10101 10001 10001", "E": "111 100 110 100 111",
        "D": "110 101 101 101 110", "W": "10001 10001 10101 11011 10001", "I": "1 1 1 1 1", "G": "111 100 101 101 111", "S": "111 100 111 001 111",
        "P": "111 101 111 100 100", "T": "111 010 010 010 010", " ": "0 0 0 0 0"}
DOT = .15


def letters(w, text, middle, low, color, out):
    """Block letters of upright and level bars, as thick as the space between them."""
    told = [FONT[c].split() for c in text]
    x = middle - DOT * (sum(len(t[0]) + 1 for t in told) - 1) / 2
    for t in told:
        for k in range(len(t[0])):
            r = 0
            while r < 5:
                n = r
                while n < 5 and t[n][k] == "1":
                    n += 1
                if n > r:
                    w.flat(x + k * DOT, x + (k + 1) * DOT, low + (5 - n) * DOT, low + (5 - r) * DOT, color, out=out)
                r = n + 1
        x += (len(t[0]) + 1) * DOT


def along(a, b, s, out=0):
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def wrap(out, start=0., end=0.):
    """A line `out` metres before the front, the cut corner and the side wall, from `start` on the front to `end` on the side."""
    def corner(p, q, r):
        a, b = math.atan2(q[1] - p[1], q[0] - p[0]), math.atan2(r[1] - q[1], r[0] - q[0])
        t, k = (a + b) / 2, out / math.cos((b - a) / 2)
        return q[0] + math.sin(t) * k, q[1] - math.cos(t) * k
    return [along(A, B, start, out), corner(A, B, C), corner(B, C, D), along(C, D, end, out)]


def strip(m, out, low, high, color, end, start=0.):
    p = wrap(out, start, end)
    for a, b in zip(p, p[1:]):
        m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)


def ledge(m, out, low, high, color, end, start=0.):
    """A strip that stands out as a shelf, with its top, underside and ends."""
    strip(m, out, low, high, color, end, start)
    p, q = wrap(out, start, end), wrap(0, start, end)
    for a, b, c, d in zip(p, p[1:], q[1:], q):
        m.face([(*a, high), (*b, high), (*c, high), (*d, high)], color)
        m.face([(*d, low), (*c, low), (*b, low), (*a, low)], color)
    m.face([(*q[0], low), (*p[0], low), (*p[0], high), (*q[0], high)], color)
    m.face([(*p[-1], low), (*q[-1], low), (*q[-1], high), (*p[-1], high)], color)


def upper(m, a, b, windows, left, right, plain):
    """The pale band between its windows, which lie behind it. `left` and `right` say whether the band goes around a corner there."""
    w, long, low, high, bend = Wall(m, a, b), math.dist(a, b), SILL + .15, HEAD - .2, .125
    edges = [-bend if left else 0] + [s for x0, x1, _ in windows for s in (x0, x1)] + [long + (bend if right else 0)]
    put = lambda x0, x1, z0, z1: m.panel(along(a, b, x0), along(a, b, x1), z0, z1, PALE, .3)
    put(edges[0], edges[-1], SILL, low)
    put(edges[0], edges[-1], high, HEAD)
    for x0, x1 in zip(edges[::2], edges[1::2]):
        put(x0, x1, low, high)
    for x0, x1, panes in windows:
        w.flat(x0 - .1, x1 + .1, low - .1, high + .1, GLASS, 1)
        if plain:
            continue
        for k in range(1, panes):
            s = x0 + (x1 - x0) * k / panes
            w.flat(s - .075, s + .075, low, high, FRAME, 2)


def awning(m, start, end):
    """The black awning around the corner."""
    p, q, high, mid, low = wrap(1.2, start, end), wrap(.02, start, end), 3.7, 2.95, 2.65
    for a, b, c, d in zip(p, p[1:], q[1:], q):
        m.face([(*a, mid), (*b, mid), (*c, high), (*d, high)], AWNING)
        m.face([(*a, low), (*b, low), (*b, mid), (*a, mid)], AWNING)
        m.face([(*d, low), (*c, low), (*b, low), (*a, low)], AWNING)
    m.face([(*q[0], low), (*p[0], low), (*p[0], mid), (*q[0], high)], AWNING)
    m.face([(*p[-1], low), (*q[-1], low), (*q[-1], high), (*p[-1], mid)], AWNING)


def draw(m, plain):
    # The two-storey block. The wall on the red shop's side is brick and the back is cream.
    for a, b, color in ((A, B, TAN), (B, C, TAN), (C, D, TAN), (D, E, CREAM), (E, A, BRICK)):
        m.face([(*a, -1), (*b, -1), (*b, DECK), (*a, DECK)], color)
    m.face([(*p, DECK) for p in (A, B, C, D, E)], ROOF)
    inner = wrap(-.35, 0, math.dist(C, D))
    for a, b, c, d in zip(wrap(0, 0, math.dist(C, D)), wrap(0, 0, math.dist(C, D))[1:], inner[1:], inner):
        m.prism([a, b, c, d], DECK, TOP, TAN)
    m.prism([(-13.22, -12.24), (-12.87, -12.27), (-13.1, 9.4), (-13.45, 9.4)], DECK, 9.7, BRICK)
    m.prism([(13.9, 9.05), (14.35, 9.05), (14.35, 9.4), (13.9, 9.4)], DECK, TOP, CREAM)  # the back's parapet steps down from the street
    m.prism([(9.5, 9.05), (13.9, 9.05), (13.9, 9.4), (9.5, 9.4)], DECK, 9.7, CREAM)
    # One storey behind it, on both sides of a small yard.
    m.prism([(7.8, 9.2), (14.7, 9.2), (14.7, 13.1), (7.8, 13.1)], -1, LOW, TAN, ROOF)
    m.prism([(-13.45, 9.4), (-5.5, 9.4), (-5.5, 11.4), (-13.45, 11.4)], -1, 4.4, CREAM, ROOF)

    front, cut, side, back = Wall(m, A, B), Wall(m, B, C), Wall(m, C, (14.7, 13.1)), Wall(m, D, E)
    deep = math.dist(C, D)
    upper(m, A, B, [(2, 4.2, 3), (8.2, 11, 4), (13.2, 14.4, 2), (17.1, 19.3, 3), (21.9, 23.1, 2)], False, True, plain)
    upper(m, B, C, [(.5, 2.9, 3)], True, True, plain)
    upper(m, C, D, [(2.2, 3.1, 1), (5.3, 7.7, 3), (9.5, 10.5, 2), (12.3, 14.7, 3), (17.2, 20.1, 4)], True, False, plain)
    strip(m, .3, HEAD, HEAD + .2, STRIPE, deep)
    ledge(m, .4, SILL - .2, SILL, TAN, deep)
    strip(m, .15, 4.15, 4.5, STRIPE, side.long)
    awning(m, 19.9, 2.9)

    # Park Street: the wig shop, the shop with the white script, and Peet's.
    front.flat(.3, 13.8, .1, 3.05, BLACK, 1)
    for x0, x1 in ((.5, 5.5), (6.3, 10.8), (12, 13)):
        front.flat(x0, x1, .2 if x0 == 12 else .6, 2.9, GLASS, 2)
    for x0, x1, low in ((14.2, 15.6, .6), (16.2, 17.5, .1), (18, 19.5, .6), (20.3, 21.6, .4), (22.1, 23.3, .4), (23.8, 25, .4)):
        front.flat(x0, x1, low, 2.9, GLASS, 1)
    cut.flat(.7, 2.75, .1, 2.9, GLASS, 1)
    side.flat(.45, 2.5, .4, 2.9, GLASS, 1)
    side.flat(15.5, 16.5, .1, 2.35, BLACK, 1)
    side.flat(22.1, 23.1, .1, 2.35, PALE, 1)
    front.flat(21.4, 24.6, 3.8, 4.85, BOARD, out=.3)
    cut.flat(1.15, 2.25, 3.8, 4.85, BOARD, out=.3)
    side.flat(.15, 3.35, 3.8, 4.85, BOARD, out=.3)
    if plain:
        front.flat(5.2, 12.2, 3.5, 3.9, LETTER, 1)
        return
    for x0, x1 in ((.5, 5.5), (6.3, 10.8)):
        front.flat(x0, x1, .15, .5, PALE, 2)
    for x0, x1 in ((10.95, 11.85), (13.1, 13.75)):
        front.flat(x0, x1, .15, .4, TILE, 2)
    for s in (1.7, 4.4, 9.4):
        front.flat(s - .075, s + .075, .6, 2.9, BLACK, 3)
    cut.flat(1.65, 1.8, .1, 2.9, BLACK, 2)
    letters(front, "ALAMEDA WIGS", 8.7, 3.3, LETTER, .3)
    letters(front, "PEETS", 23, 3.95, LETTER, .45)
    letters(cut, "P", 1.7, 3.95, LETTER, .45)
    letters(side, "PEETS", 1.75, 3.95, LETTER, .45)
    for s in (5.9, 7.4, 10):  # arched windows over the yard; the ones farther along can't be seen in any photo
        back.flat(s - .5, s + .5, 5.3, 7, GLASS, 1, .4)
