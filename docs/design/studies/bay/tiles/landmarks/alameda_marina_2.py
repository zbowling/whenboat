"""Alameda Marina townhouses, a three-story row. The front is on the street, at -y.

What people know it by: the dark brown stair tower above the roof, the dark blue corner whose frame wraps brick-colored walls, the
framed window boxes in slate and brown that step forward from white and gray walls, and the gray frame on a low wing at the other end."""
from landmarks.kit import Wall

PLACE = (-122.246844, 37.773785)
TURN = 331.8
SITE = [(-19.8, 9.7), (19.8, 9.7), (19.8, -9.7), (-19.8, -9.7)]
OUTLINE = [(-18.3, 8.2), (-18.3, -8.2), (18.3, -8.2), (18.3, 8.2)]

WHITE, GRAY, SLATE, BROWN, BLUE, BRICK = "e3e5e8", "aaa8a3", "858b90", "665b53", "59667a", "a47c61"
TRIM, GLASS, ROOF, IRON, VOID, DOOR, COPING = "f2f1ec", "19455e", "dcdcd6", "45474a", "4b4540", "7d4b3f", "cfd1d3"

FRONT, MAIN, BACK = -8.2, -7.4, 8.2  # the frames' face, the wall behind them, the back
IN = MAIN + .3  # where the frames end, inside that wall
TOP, HEAD = 10.5, 9.1  # the roof's edge, the top of the frames
WEST, EAST = -18, 16.4


def block(m, x0, x1, y0, y1, z0, z1, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, z0, z1, color, top)


def window(w, x0, x1, z0, z1, n, plain, base=0):
    """`n` tall panes side by side in a white frame, each with a bar low down."""
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS, base + 1)
    w.flat(x0, x1, z0, z1, TRIM, base + 1)
    wide = (x1 - x0) / n
    for k in range(n):
        a, b = x0 + k * wide + (.11 if k == 0 else .07), x0 + (k + 1) * wide - (.11 if k == n - 1 else .07)
        bar = z0 + (z1 - z0) * .36
        w.flat(a, b, z0 + .11, bar - .05, GLASS, base + 2)
        w.flat(a, b, bar + .05, z1 - .11, GLASS, base + 2)


def railing(m, points, low, high, plain):
    """A dark rail with bars."""
    for a, b in zip(points, points[1:]):
        w = Wall(m, a, b)
        if plain:
            w.flat(0, w.long, low, high, IRON, 0)
            continue
        m.rod((*a, high), (*b, high), .06, IRON, 4)
        m.rod((*a, low + .1), (*b, low + .1), .05, IRON, 4)
        n = max(1, round(w.long / .35))
        for k in range(n + 1):
            p = [a[i] + (b[i] - a[i]) * k / n for i in (0, 1)]
            m.rod((*p, low), (*p, high), .04, IRON, 3)


def frame(m, x0, x1, u0, u1, color, balcony, brick, plain):
    """A window box: a frame from x0 to x1 standing out from the wall, open from u0 to u1, with two floors of windows in it."""
    low = 2.5
    block(m, x0, u0, FRONT, IN, low, HEAD, color)
    block(m, u1, x1, FRONT, IN, low, HEAD, color)
    block(m, u0, u1, FRONT, IN, 8.25, HEAD, color)
    block(m, u0, u1, FRONT, IN, low, 2.75 if balcony else 3.25, color)
    w = Wall(m, (u0, MAIN), (u1, MAIN))
    long = u1 - u0
    w.flat(0, long, 3.25, 8.25, BRICK if brick else color)
    window(w, .05, long - .05, 6.25, 8.15, 2, plain, 1)
    if not balcony:
        return window(w, .05, long - .05, 3.35, 5.2, 2, plain, 1)
    w.flat(0, long, 2.75, 5.45, VOID, 2)
    w.flat(long * .35, long - .1, 2.85, 4.9, TRIM, 3)
    w.flat(long * .35 + .12, long - .22, 2.95, 4.78, GLASS, 4)
    railing(m, [(u0, FRONT + .05), (u1, FRONT + .05)], 2.75, 3.85, plain)


def entry(w, x0, x1, color, side, plain):
    """A doorway under a window box: a shaded porch, the door, and a narrow window beside it if there is room."""
    w.flat(x0, x1, -.2, 2.5, color)
    w.flat(x0 + side, x0 + side + 1, 0, 2.3, DOOR, 2)
    if x1 - x0 > 2.2 and not plain:
        w.flat(x1 - .8, x1 - .15, .1, 2.3, TRIM, 2)
        w.flat(x1 - .69, x1 - .26, .25, 2.19, GLASS, 3)


def street(m, plain):
    w = Wall(m, (-10, MAIN), (EAST, MAIN))
    at = lambda x: x + 10
    frame(m, -9.8, -6.1, -8.95, -7.1, BROWN, True, True, plain)
    frame(m, -4.35, -1.05, -3.6, -1.75, SLATE, False, False, plain)
    frame(m, .36, 3.75, 1.2, 3, SLATE, False, True, plain)
    frame(m, 5.8, 9.2, 6.55, 8.4, BROWN, True, True, plain)
    for x in (-5.95, -.6, 4.5, 9.65):  # narrow windows between the boxes
        for z in (6.65, 3.75):
            window(w, at(x), at(x + .6), z, z + 1.45, 1, plain)
    for x in (-5.95, 9.65):
        window(w, at(x), at(x + .6), .75, 2.2, 1, plain)
    window(w, at(-2.1), at(-.3), .8, 2.25, 2, plain)
    window(w, at(3.35), at(5.1), .8, 2.25, 2, plain)
    entry(w, at(-9.7), at(-6.6), BRICK, 1.2, plain)
    entry(w, at(-4.2), at(-2.6), VOID, .45, plain)
    entry(w, at(.44), at(1.95), BRICK, .4, plain)
    entry(w, at(6.2), at(9), BRICK, .95, plain)
    for x in (-1.75, 9.05):  # slatted garden walls
        block(m, x, x + 1.75, -9.1, -8.9, -.5, .95, WHITE)
        if not plain:
            for z in (.2, .5, .8):
                Wall(m, (x, -9.1), (x + 1.75, -9.1)).flat(0, 1.75, z - .04, z + .04, GRAY)


def tower(m, plain):
    x0, x1, y1 = -12.7, -10, -1.3
    block(m, x0, x1, FRONT - .2, y1, -1, 13.7, BROWN, ROOF)
    w, side = Wall(m, (x0, FRONT - .2), (x1, FRONT - .2)), Wall(m, (x0, y1), (x0, FRONT))
    for z in (11.5, 9.25, 6.35, 3.6):
        window(w, 1.2, 1.75, z, z + .7, 1, True) if plain else pane(w, 1.2, z)
    if not plain:
        for y in (-5.8, -7.2):
            pane(side, y1 - y - .3, 12)


def pane(w, x, z, tall=.75):
    w.flat(x, x + .62, z, z + tall, TRIM)
    w.flat(x + .12, x + .5, z + .12, z + tall - .12, GLASS, 2)


def blue_corner(m, plain):
    """The corner block: a blue frame around two floors of brick-colored wall, over an open porch."""
    x0, x1, u, top, back, v = -18.3, -12.7, -14.5, 10.7, -4.9, -6.2
    bx, by = -17.75, -7.6  # the brick walls' corner
    block(m, x0, x1 + .2, FRONT, back, 8.8, top, BLUE, ROOF)
    block(m, u, x1 + .2, FRONT, back, -1, 8.8, BLUE)
    block(m, x0, u, v, back, -1, 8.8, BLUE)
    block(m, bx, u + .5, by, v + .5, 3.2, 8.8, BRICK)
    block(m, bx - .2, u + .2, by - .3, v + .2, 2.75, 3.25, IRON)
    block(m, -16.9, u + .5, by, v + .5, -1, 2.75, BRICK)
    block(m, bx, bx + .35, by, by + .35, -1, 2.75, BLUE)
    south, west = Wall(m, (bx, by), (u, by)), Wall(m, (bx, v), (bx, by))
    for low in (6.75, 3.6):
        window(south, .25, 3.15, low, low + 1.95, 3, plain)
        window(west, .5, 1.3, low, low + 1.95, 1, plain)
    window(Wall(m, (-16.9, by), (u, by)), .3, 2.2, .75, 2.4, 2, plain)
    Wall(m, (-16.9, v), (-16.9, by)).flat(.15, 1, 0, 2.3, DOOR)
    w = Wall(m, (u, FRONT), (x1, FRONT))
    for z in (7.1, 4, .9):
        window(w, .7, 1.25, z, z + 1.55, 1, plain)


def west_end(m, plain):
    w = Wall(m, (WEST, BACK), (WEST, -4.9))
    at = lambda y: BACK - y
    window(w, at(-1.6), at(-3.6), 7.3, 8.9, 2, plain)
    for z in (7.3, 4.2):
        window(w, at(2.8), at(2.25), z, z + 1.4, 1, plain)
    window(w, at(7.2), at(6.6), 7.5, 8.7, 1, plain)
    # The balcony.
    w.flat(at(-.9), at(-4), 3.1, 6.1, VOID)
    w.flat(at(-1.7), at(-3.7), 3.1, 5.6, TRIM, 2)
    w.flat(at(-1.85), at(-3.55), 3.2, 5.45, GLASS, 3)
    block(m, WEST - 1, WEST, -4.2, -.6, 2.85, 3.1, COPING)
    railing(m, [(WEST, -.65), (WEST - .95, -.65), (WEST - .95, -4.15), (WEST, -4.15)], 3.1, 4.25, plain)
    # A smaller blue frame around the rear home's window and door.
    x = -19.1
    block(m, x, WEST, 3.4, 4.6, -1, 7.25, BLUE)
    block(m, x, WEST, 4.6, BACK, 6.25, 7.25, BLUE)
    block(m, x, WEST, 4.6, BACK, 2.75, 3.35, BLUE)
    w.flat(0, at(4.6), -.5, 6.25, BRICK)
    window(w, at(7.4), at(4.9), 4.1, 5.9, 3, plain, 1)
    w.flat(at(6.2), at(5.2), 0, 2.3, DOOR, 2)


def east_end(m, plain):
    """The gray frame around a corner of brick-colored wall, on a low gray wing, and the white end wall with a balcony."""
    a, u, out, wing = 10.8, 12.8, 16.95, 18.3
    block(m, a, wing, FRONT, 0, -1, 3.25, GRAY, ROOF)
    block(m, a, u, FRONT, IN, 3.2, HEAD, GRAY)
    block(m, u, out, FRONT, IN, 8.15, HEAD, GRAY)
    block(m, EAST - .5, out, MAIN - .3, -3.5, 8.15, HEAD, GRAY)
    block(m, EAST - .5, out, -5.15, -3.5, 3.2, 8.15, GRAY)
    south, east = Wall(m, (u, MAIN), (EAST, MAIN)), Wall(m, (EAST, MAIN), (EAST, BACK))
    south.flat(0, EAST - u, 3.25, 8.15, BRICK)
    east.flat(0, 2.4, 3.25, 8.15, BRICK)
    for low in (6.2, 3.35):
        window(south, .15, 3.1, low, low + 1.9, 3, plain, 1)
        window(east, 1.1, 1.95, low, low + 1.9, 1, plain, 1)
    low = Wall(m, (a, FRONT), (wing, FRONT))
    for x in (12.8, 15.3):
        window(low, x - a, x - a + 1.85, .7, 2.25, 2, plain)
    window(Wall(m, (wing, FRONT), (wing, 0)), 5.4, 6.05, .6, 2.25, 1, plain)

    at = lambda y: y - MAIN
    for z in (6.5, 3.5):
        window(east, at(-2.8), at(-2.2), z, z + 1.5, 1, plain)
        window(east, at(4.5), at(6.4), z - .2, z + 1.4, 2, plain)
    x = EAST + .4
    w = Wall(m, (x, -.4), (x, 3.8))
    window(w, 2.1, 2.7, 6.6, 8.1, 1, plain)
    w.flat(.8, 3.3, 2.4, 5.3, VOID)
    w.flat(1, 2.2, 2.5, 4.8, GLASS, 2)
    w.flat(.8, 3.3, -.3, 2.1, BRICK)
    w.flat(1.3, 2.3, 0, 2.05, DOOR, 2)
    block(m, x, x + 1, .3, 3.1, 2.15, 2.4, COPING)
    railing(m, [(x, .35), (x + .95, .35), (x + .95, 3.05), (x, 3.05)], 2.4, 3.5, plain)


def roof(m, plain):
    """The stairs to the roof, and the walls' caps."""
    for x0, x1, y0, y1, top in ((-17.4, -14.7, -.8, 5.4, 13.7), (0, 2.7, -4, 3, 13.1), (10.9, 13.6, -3.2, 4.9, 13.2)):
        block(m, x0, x1, y0, y1, 9, top, WHITE, ROOF)
        if not plain:
            block(m, x0 - .2, x1 + .2, y0 - .2, y1 + .2, top - .2, top, COPING, ROOF)
    if plain:
        return
    w, e = Wall(m, (-17.4, 5.4), (-17.4, -.8)), Wall(m, (13.6, -3.2), (13.6, 4.9))
    for wall, spots in ((w, (.9, 4.5)), (e, (1.2, 2.9))):
        for x in spots:
            pane(wall, x, 11.5, 1.1)
    block(m, -10, EAST + .2, MAIN - .2, MAIN + .15, TOP - .12, TOP + .2, COPING)
    block(m, WEST - .2, WEST + .3, -4.9, BACK, TOP - .12, TOP + .2, COPING)
    block(m, EAST - .3, EAST + .2, MAIN, BACK, TOP - .12, TOP + .2, COPING)


def draw(m, plain):
    # The back, toward the lane, is in no photo and stays plain.
    block(m, WEST, EAST, -4.9, BACK, -1, TOP, WHITE, ROOF)
    for x0, x1, color in ((-11, -4.75, WHITE), (-4.75, .1, GRAY), (.1, EAST, WHITE)):
        block(m, x0, x1, MAIN, -4.9, -1, TOP, color, ROOF)
    block(m, EAST - .9, EAST + .4, -.4, 3.8, -1, TOP + .2, WHITE, ROOF)
    street(m, plain)
    tower(m, plain)
    blue_corner(m, plain)
    west_end(m, plain)
    east_end(m, plain)
    roof(m, plain)
