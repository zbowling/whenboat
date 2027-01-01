"""Scooter showroom on the corner of Park Street and Clement Avenue. What it is known by: a tall white fascia with a red stripe that
runs on around the building and its wing, the deep canopy under it, glass from corner to corner, cut corners with a dark winged sign on
the one at the crossing, a taller block at the back, and a wing over a drive-through. The front is on Park Street, at -y.
No photo shows the back, which stays plain."""
import math
from landmarks.kit import Wall

PLACE = (-122.238572, 37.769672)
TURN = 61.0
SITE = [(-15.3, 0.6), (-0.7, 0.6), (-0.7, -13.5), (2.2, -16.7), (18, -16.7), (21.7, -13.9), (21.7, 2.4), (19.6, 2.4), (19.6, 8.3), (-3.6, 8.3), (-3.6, 11), (-15.3, 11)]
MACHINES = [(-10.6, 4.8, 2.7, 1.8, 3.8, 4.9), (-5.7, 4.4, 5.8, 1.2, 3.8, 4.6)]
MACHINES: list = []  # the scan's are the wing's own roof over the ground beside it
OUTLINE = [(-10.6, 9.1), (-13.8, 9.1), (-13.8, 2.1), (0.8, 2.1), (0.8, -12.7), (3, -15.2), (17.2, -15.2), (20.3, -12.9), (20.3, 1), (18.2, 1), (18.2, 6.8), (-10.6, 6.8)]

WHITE, RED, EDGE, SOFFIT = "e6e4e0", "b0393d", "5f6468", "50585a"
ROOF, FRAME, SILL, BOARD = "b5b5b5", "4b5156", "646a6e", "d9d6cf"
SHOP, GLASS, NAVY, WING, BLUE = "19394e", "19455e", "33475b", "e3e6e8", "8fb0c2"

# The edge of the canopy and of the wing's roof, counterclockwise from behind the main block to Clement Avenue.
RIM = [(2.4, 6.7), (-10.6, 6.7), (-10.6, 9.1), (-13.8, 9.1), (-13.8, 2.1), (.8, 2.1), (.8, -12.7), (3, -15.2), (17.2, -15.2), (20.3, -12.9), (20.3, 1)]
CANOPY = [(.8, 2.1), *RIM[6:]]
WALLS = [(2.6, .6), (2.6, -10.3), (5.7, -13), (16, -13), (17.9, -11.2), (17.9, .6)]  # the showroom under it
UNDER, TOP = 3.3, 5.6


def inside(path, by):
    """An open path moved to its left."""
    lines = []
    for (x0, y0), (x1, y1) in zip(path, path[1:]):
        n = math.hypot(x1 - x0, y1 - y0)
        dx, dy = (x1 - x0) / n, (y1 - y0) / n
        lines.append((x0 - dy * by, y0 + dx * by, dx, dy))
    found = [lines[0][:2]]
    for (ax, ay, adx, ady), (bx, by_, bdx, bdy) in zip(lines, lines[1:]):
        t = ((bx - ax) * bdy - (by_ - ay) * bdx) / (adx * bdy - ady * bdx)
        found.append((ax + adx * t, ay + ady * t))
    x, y, dx, dy = lines[-1]
    n = math.dist(path[-2], path[-1])
    return found + [(x + dx * n, y + dy * n)]


def rim(m, path, low, high, color, thick=.3):
    m.prism(path + inside(path, thick)[::-1], low, high, color)


def level(m, points, z, color, down=False):
    m.face([(x, y, z) for x, y in (points[::-1] if down else points)], color)


def glazing(wall, parts, plain):
    """Panes and white boards (from, to, 1 for a board or 2 for a door) in a dark frame, from wall end to wall end."""
    a, b = parts[0][0], parts[-1][1]
    wall.flat(a, b, .55, 3.25, FRAME)
    wall.flat(a, b, 0, .5, SILL)
    for x0, x1, board in parts:
        if board == 2 and not plain:  # a door: a taller frame and a pane over it
            wall.flat(x0 + .2, x1 - .2, .75, 2.3, SHOP, 2)
            wall.flat(x0 + .07, x1 - .07, 2.55, 3.15, SHOP, 2)
            continue
        wall.flat(x0 + .07, x1 - .07, .6, 3.15, BOARD if board == 1 else SHOP, 2)


def window(wall, x0, x1, z0, z1, plain):
    if not plain:
        wall.flat(x0 - .12, x1 + .12, z0 - .15, z1 + .1, SILL)
    wall.flat(x0, x1, z0, z1, GLASS, 1 if plain else 2)


def draw(m, plain):
    # The showroom with its bowed roof.
    m.prism(WALLS, -1, UNDER, FRAME)
    m.prism(WALLS, UNDER, 5.35, WHITE, ROOF)
    bow = [(3, 5.3), (6, 5.8), (8, 6.25), (10.3, 6.5), (12.5, 6.42), (14, 6.2), (16, 5.6), (17.5, 5.3)]
    for (x0, z0), (x1, z1) in zip(bow, bow[1:]):
        m.face([(x0, -10.6, z0), (x1, -10.6, z1), (x1, .7, z1), (x0, .7, z0)], ROOF)
    m.face([(x, -10.6, z) for x, z in (bow[0], bow[-1], *bow[-2:0:-1])], WHITE)

    # The taller block behind it, with a parapet that slopes down to the showroom at both ends.
    block = [(18.2, .6), (18.2, 6.8), (2.4, 6.8), (2.4, .6)]
    m.prism(block, -1, 6.3, WHITE, ROOF)
    rim(m, block, 6.3, 7.2, WHITE)
    for x in (2.6, 18):
        m.blade([(x, -3.5, 5.2), (x, .6, 5.2), (x, .6, 7.2), (x, -3.5, 5.6)], .35, WHITE)

    # The fascia, its stripe, and the canopy and the wing's roof behind it.
    rim(m, RIM, UNDER, UNDER + .15, EDGE)
    rim(m, RIM, UNDER + .15, UNDER + .6, RED)
    rim(m, RIM, UNDER + .6, TOP, WHITE)
    for part in (CANOPY, [(-13.8, 2.1), (2.4, 2.1), (2.4, 6.7), (-13.8, 6.7)], [(-13.8, 6.7), (-10.6, 6.7), (-10.6, 9.1), (-13.8, 9.1)]):
        level(m, part, UNDER, SOFFIT, True)
        level(m, part, 3.8, ROOF)

    # The wing's office. East of it the drive-through is open under the roof.
    m.prism([(-13.7, 3.5), (-5, 3.5), (-5, 6.6), (-10.7, 6.6), (-10.7, 9), (-13.7, 9)], -1, UNDER, WHITE)
    m.box(-7.8, 8.25, 5.4, 3.1, -1, 2.9, WHITE, ROOF)  # a low shed behind, from the scan

    # Park Street, the cut corners and the two sides.
    front, left, right = Wall(m, WALLS[2], WALLS[3]), Wall(m, WALLS[0], WALLS[1]), Wall(m, WALLS[4], WALLS[5])
    west, east = Wall(m, WALLS[1], WALLS[2]), Wall(m, WALLS[3], WALLS[4])
    glazing(front, [(0, .8, 1), (.8, 1.7, 0), (1.7, 2.9, 1), (2.9, 3.8, 0), (3.8, 4.8, 2), (4.8, 5.8, 2), (5.8, 7.3, 0), (7.3, 8.9, 0), (8.9, 10.3, 1)], plain)
    glazing(west, [(0, 1.55, 0), (1.55, 1.95, 1), (1.95, 4.05, 0)], plain)
    glazing(east, [(0, 1.3, 0), (1.3, 2.6, 0)], plain)
    glazing(left, [(0, .6, 1), (.6, 2.5, 0), (2.5, 4.3, 0), (4.3, 6.2, 0), (6.2, 7.3, 1), (7.3, 9.4, 0), (9.4, 10.4, 1), (10.4, 10.9, 0)], plain)
    glazing(right, [(0, .9, 1), (.9, 2.3, 0), (2.3, 3.9, 0), (3.9, 5.5, 0), (5.5, 7.1, 0), (7.1, 8.7, 0), (8.7, 9.2, 1), (9.2, 10.7, 0), (10.7, 11.8, 1)], plain)

    clement, lot = Wall(m, (18.2, .6), (18.2, 6.8)), Wall(m, (2.4, 6.8), (2.4, .6))
    for x in (1.3, 2.8, 4.4):
        window(clement, x, x + .8, 1.3, 3, plain)
    window(clement, 4.2, 5, 4.6, 6.1, plain)
    for x in (1.1, 4.6):
        window(lot, x, x + .9, 1.4, 2.9, plain)

    office, end = Wall(m, (-13.7, 3.5), (-5, 3.5)), Wall(m, (-13.7, 9), (-13.7, 3.5))
    window(end, .7, 2.3, 1.6, 2.95, plain)
    window(end, 3.2, 5.1, 1.6, 2.95, plain)
    office.flat(.25, 1.85, 1.7, 3, "c9cac8")  # a boarded window
    office.flat(.25, 1.85, 1.5, 1.7, SILL)
    office.flat(2.05, 3, .35, 1.4, "b98450")
    office.flat(2.05, 3, 1.4, 2.6, "77726a")
    office.flat(5.3, 7.3, .9, 2.7, SHOP)  # dark behind what stands there, its size is a guess

    # The sign over the crossing.
    sign = Wall(m, RIM[8], RIM[9])
    sign.flat(.35, 3.05, 4.15, 5.45, NAVY)
    if plain:
        return
    for s in (-1, 1):
        wing = [(.5, .4), (.5, .85), (1.2, 1.15), (.95, .65)]
        m.face([sign.at(1.7 + s * u, 4.15 + v, .3) for u, v in (wing if s < 0 else wing[::-1])], WING)
        sign.flat(1.7 + s * .85 - .4, 1.7 + s * .85 + .4, 4.27, 4.43, BLUE, 2)
    sign.words("SI", lambda u, v: sign.at(1.23 + u, 4.35 + v, .3), .94, .95, WING)
    left.flat(10.72, 10.88, .55, 3.2, RED, 3)
    m.box(.2, -5.8, .3, 8.5, -1, .65, WHITE)  # the low wall along the lot
