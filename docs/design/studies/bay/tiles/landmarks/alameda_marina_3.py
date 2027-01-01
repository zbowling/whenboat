"""Marina townhouses on Clement Avenue: a three-storey row whose front is at -y, with its right end on the side street.

What people know it by: the mustard frame around the brown corner at the right end, the dark brown stair tower beside it, white and brown
frames standing out from a gray wall, a white corner at the left end on a ground floor that stands out, and yellow doors."""
import math

PLACE = (-122.247457, 37.774059)
TURN = 332.2
SITE = [(19.6, 10.2), (19.6, -10.2), (7.1, -10.2), (7.1, -8.0), (-19.6, -8.0), (-19.6, 4.4), (-18.1, 4.4), (-18.1, 10.2)]
OUTLINE = [(18.1, 8.7), (-16.6, 8.7), (-16.6, 2.9), (-18.1, 2.9), (-18.1, -6.5), (8.6, -6.5), (8.6, -8.7), (18.1, -8.7)]

GRAY, WHITE, BROWN, DARK, GOLD = "a5a6a8", "dde1e6", "6f4c45", "4f3a38", "cca250"
TRIM, ROOF, CAP, RAIL, STONE = "eceeee", "d6d4ce", "8f9092", "45464a", "b4b3b0"
GLASS = "19455e"
WALL, FRAME, INSET = -5.7, -6.6, -5.95  # the gray front, the faces of the frames on it, and the walls inside them
TOP, TALL = 10.7, 12.9  # the roof and the stair towers


def span(m, x0, x1, y0, y1, low, high, color, top=None):
    m.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], low, high, color, top)


def front(y):
    return lambda s: (s, y)


def right(x):
    return lambda s: (x, s)


def left(x):
    return lambda s: (x, -s)


def window(m, at, s0, s1, low, high, plain, n=1, sill=.36):
    """`n` tall panes side by side in a white frame, each with a bar over its lower part."""
    if plain:
        return m.panel(at(s0), at(s1), low, high, GLASS, .15)
    m.panel(at(s0), at(s1), low, high, TRIM, .15)
    wide, bar = (s1 - s0 - .1) / n, low + (high - low) * sill
    for k in range(n):
        a, b = s0 + .1 + k * wide, s0 + (k + 1) * wide
        if sill:
            m.panel(at(a), at(b), low + .1, bar - .05, GLASS, .3)
            m.panel(at(a), at(b), bar + .05, high - .1, GLASS, .3)
        else:
            m.panel(at(a), at(b), low + .1, high - .1, GLASS, .3)


def door(m, at, s, low=.35):
    m.panel(at(s), at(s + .95), low, 2.45, GOLD, .15)
    m.panel(at(s + .35), at(s + .6), low + .5, 2.1, GLASS, .3)


def frame(m, x0, x1, a, b, low, sill, head, high, color):
    """A frame standing out from the front, open from a to b."""
    for u, v, z0, z1 in ((x0, a, low, high), (b, x1, low, high), (a, b, low, sill), (a, b, head, high)):
        m.prism([(u, FRAME), (v, FRAME), (v, WALL + .1), (u, WALL + .1)], z0, z1, color)
        m.face([(u, WALL, z0), (v, WALL, z0), (v, FRAME, z0), (u, FRAME, z0)], color)


def white(m, x, plain):
    """A white frame around two storeys of windows, with a ground-floor window and a door under it."""
    if plain:
        span(m, x, x + 3.25, FRAME, WALL, 2.65, 9.2, WHITE)
        m.panel((x + .6, FRAME), (x + 2.7, FRAME), 3.35, 8.3, BROWN, .15)
        for low in (3.45, 6.35):
            window(m, front(FRAME - .15), x + .7, x + 2.6, low, low + 1.85, plain)
        return
    frame(m, x, x + 3.25, x + .6, x + 2.7, 2.65, 3.3, 8.35, 9.2, WHITE)
    m.panel((x + .6, WALL), (x + 2.7, WALL), 3.3, 8.35, BROWN, WALL - INSET)
    for low in (3.4, 6.4):
        window(m, front(INSET), x + .7, x + 2.6, low, low + 1.85, plain, 2)
    window(m, front(WALL), x - .85, x + 1, .85, 2.35, plain, 2)
    m.panel((x + 1.75, WALL), (x + 3.2, WALL), 0, 2.65, WHITE, .15)
    door(m, front(WALL - .15), x + 2)
    span(m, x - 1, x + .6, WALL - .9, WALL + .1, -1, .9, STONE)


def brown(m, x, x1, plain):
    """A brown frame around a window over a balcony, and a brown entry under it."""
    if plain:
        span(m, x, x1, FRAME, WALL, 2.45, 9.05, BROWN)
        window(m, front(FRAME), x + .85, x + 2.6, 6.35, 8.2, plain)
        m.panel((x + .8, FRAME), (x + 2.75, FRAME), 2.85, 5.45, DARK, .15)
        m.panel((x, WALL), (x1, WALL), -1, 2.45, BROWN, .15)
        return
    frame(m, x, x1, x + .75, x + 2.75, 2.45, 2.8, 8.35, 9.05, BROWN)
    span(m, x + .75, x + 2.75, INSET, WALL + .1, 5.5, 8.35, BROWN)
    window(m, front(INSET), x + .85, x + 2.65, 6.35, 8.2, plain, 2)
    m.panel((x + .75, WALL), (x + 2.75, WALL), 2.8, 5.5, DARK, .15)
    m.panel((x + 1.35, WALL), (x + 2.5, WALL), 2.85, 4.95, TRIM, .3)
    m.panel((x + 1.5, WALL), (x + 2.35, WALL), 2.95, 4.8, GLASS, .45)
    rail(m, (x + .75, FRAME + .1), (x + 2.75, FRAME + .1), 2.8, 3.95)
    m.panel((x, WALL), (x1, WALL), -1, 2.45, BROWN, .15)
    window(m, front(WALL - .15), x + .5, x + 1.15, .5, 2.3, plain)
    door(m, front(WALL - .15), x + 1.45)


def rail(m, a, b, low, high):
    m.rod((*a, high), (*b, high), .06, RAIL, 4)
    n = round(math.dist(a, b) / .33)
    for k in range(n + 1):
        p = [a[i] + (b[i] - a[i]) * k / n for i in (0, 1)]
        m.rod((*p, low), (*p, high), .04, RAIL, 3)


def white_corner(m, plain):
    """The left end: a white ground floor standing out on two sides, and a white frame around a brown corner over it."""
    x0, x1, z = -18.1, -9.5, 3.15
    span(m, x0, x1, FRAME, 2.9, -1, z, WHITE, ROOF)
    span(m, x0, x1, FRAME, -3.9, 8.5, 9.25, WHITE, ROOF)
    m.face([(x0, -3.9, 8.5), (x1, -3.9, 8.5), (x1, FRAME, 8.5), (x0, FRAME, 8.5)], WHITE)
    span(m, -12.8, x1, FRAME, WALL + .1, z - .1, 8.6, WHITE)
    span(m, x0, -16.5, -4.9, -3.9, z - .1, 8.6, WHITE)
    span(m, x0 + .45, -12.7, FRAME + .45, -4.8, z - .1, 8.6, BROWN)
    for low in (3.35, 6.15):
        window(m, front(FRAME + .45), -16.9, -13.3, low, low + 2, plain, 3)
        window(m, left(x0 + .45), 5.05, 5.85, low, low + 2, plain)
    for x in (-16.9, -14.3):
        window(m, front(FRAME), x, x + 1.75, .85, 2.35, plain, 2)
    window(m, left(x0), 4, 4.65, .75, 2.35, plain)
    for low in (3.8, 6.9):
        window(m, left(-16.6), .8, 1.35, low, low + 1.55, plain)
    window(m, left(-16.6), -5.4, -4.5, 6.9, 8.4, plain)


def gold_corner(m, plain):
    """The right end: a mustard frame around a brown corner, over an open entry with one post."""
    x0, a, x1, y0, y1 = 12.4, 14.2, 18.1, -8.7, -5.4
    span(m, x0, a, y0, y1, -1, 10.35, GOLD)
    span(m, a, x1, y0, y1, 8.7, 10.35, GOLD, ROOF)
    m.face([(a, y1, 8.7), (x1, y1, 8.7), (x1, y0, 8.7), (a, y0, 8.7)], GOLD)
    span(m, a, x1, -6.6, y1, -1, 8.8, GOLD)
    span(m, a - .2, x1 - .5, y0 + .5, -6.35, 3.1, 8.9, BROWN)
    span(m, a - .4, x1 - .2, y0 + .2, -6.1, 2.8, 3.2, DARK)
    m.face([(a, -6.5, 2.8), (x1 - .2, -6.5, 2.8), (x1 - .2, y0 + .2, 2.8), (a, y0 + .2, 2.8)], DARK)
    span(m, a - .6, 16.3, y0 + .5, -5.85, -1, 3, BROWN)
    m.box(17.75, -8.35, .4, .4, -1, 2.85, GOLD)
    for low in (3.55, 6.6):
        window(m, front(y0 + .5), 14.4, 17.25, low, low + 1.95, plain, 3)
        window(m, right(x1 - .5), -7.95, -7, low + .1, low + 1.9, plain)
    window(m, front(y0 + .5), 14.4, 16.1, 1.05, 2.5, plain, 2)
    window(m, front(-6.6), 16.5, 17.3, .4, 2.5, plain, sill=0)
    for low in (1, 4, 7):
        window(m, front(y0), 13.1, 13.6, low, low + 1.5, plain)


def side_street(m, plain):
    """The gray wall on the side street, with a balcony, and a mustard box over the entry at its back."""
    x = 17.5
    window(m, right(x), -4, -2, 7, 8.5, plain, 2)
    m.panel((x, -4.4), (x, -1.6), 2.9, 5.65, DARK, .15)
    m.panel((x, -3.9), (x, -2.4), 2.95, 5.1, TRIM, .3)
    m.panel((x, -3.75), (x, -2.55), 3.05, 4.95, GLASS, .45)
    span(m, x - .1, x + 1.05, -4.5, -1.1, 2.6, 2.85, RAIL)
    if plain:
        m.panel((x + .9, -4.5), (x + .9, -1.1), 2.85, 3.95, RAIL, .1)
    else:
        for a, b in (((x, -4.45), (x + 1, -4.45)), ((x + 1, -4.45), (x + 1, -1.15)), ((x + 1, -1.15), (x, -1.15))):
            rail(m, a, b, 2.8, 3.95)
    window(m, right(x), 1.9, 2.5, 7.5, 8.2, plain, sill=0)
    window(m, right(x), 6.1, 6.9, 6.7, 8.3, plain)
    span(m, x - .5, 18.2, 2.9, 8.3, 3.1, 5.6, BROWN)
    for low, high in ((2.7, 3.3), (5.4, 6.5)):
        span(m, x - .25, 18.6, 2.7, 8.5, low, high, GOLD)
        m.face([(x, 8.5, low), (18.6, 8.5, low), (18.6, 2.7, low), (x, 2.7, low)], GOLD)
    span(m, x - .7, 18.5, 2.8, 3.5, -1, 2.8, GOLD)
    window(m, right(18.2), 4, 5.6, 3.6, 5.2, plain, 2)
    window(m, right(18.2), 6.2, 7.8, 3.6, 5.2, plain, 2)


def draw(m, plain):
    # The back is in no photo, so it stays plain.
    m.prism([(-16.6, WALL), (10.2, WALL), (10.2, -5.5), (17.5, -5.5), (17.5, 8.7), (-16.6, 8.7)], -1, TOP, GRAY, ROOF)
    if not plain:
        m.panel((-16.6, WALL), (10, WALL), TOP - .25, TOP, CAP, .15)
        m.panel((17.5, -5.4), (17.5, 8.7), TOP - .25, TOP, CAP, .15)
        m.panel((-16.6, 8.7), (-16.6, WALL), TOP - .25, TOP, CAP, .15)
    # Stairs to the roof: the brown tower at the front, and gray ones set back. How deep the gray ones are is a guess.
    span(m, 10, 12.5, -8.5, -.9, -1, TALL, BROWN, ROOF)
    for x, y, high in ((-12.6, -1.8, TALL), (-1.9, -2.5, TALL), (14.6, -.8, 13.2)):
        span(m, x, x + 2.6, y, y + 7, TOP - .1, high, GRAY, ROOF)
    for low in (3.25, 6.25, 9, 11.2):
        window(m, front(-8.5), 11, 11.55, low, low + .65, plain, sill=0)
    for y in (-7.9, -6.1):
        window(m, right(12.5), y, y + .5, 11.4, 12.05, plain, sill=0)
    for y in (0, 4.6):
        window(m, right(17.2), y, y + .6, 11.5, 12.5, plain, sill=0)

    white_corner(m, plain)
    brown(m, -8.2, -4.7, plain)
    white(m, -2.7, plain)
    white(m, 2.05, plain)
    brown(m, 6.75, 10.05, plain)
    gold_corner(m, plain)
    side_street(m, plain)
    for x in (-9.3, -4.15, 1.1, 6):  # narrow windows between the frames
        for low in (.8, 3.85, 6.9):
            if low > 1 or x in (-9.3, 6):
                window(m, front(WALL), x, x + .5, low, low + 1.5, plain)
