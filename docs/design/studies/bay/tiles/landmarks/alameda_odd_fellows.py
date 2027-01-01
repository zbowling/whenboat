"""I.O.O.F. Building, on a street corner. The front is the narrow side with the balcony, at -y; the long side with the
windows is at -x. The back (+y) and the side over the neighbor (+x) show no openings in the photos and stay plain.

Known by: the tall blank pale-pink block with a flat top; the round-headed windows in gray-green frames over a belt;
the pairs of small slits under the roof; the upright neon IOOF sign out from the corner; the iron balcony on the
front; and shops with blue high windows and maroon awnings between columns with carved capitals."""
import math

PLACE = (-122.242020, 37.765588)
TURN = 61.1
SITE = [(6.2, -14.9), (-7.9, -14.9), (-7.9, 13.2), (6.2, 13.2)]
MACHINES = [(-2.7, -8.9, 3.2, 1.9, 15.1, 17.1), (-1.9, -5.8, 2.6, 2.1, 15.1, 17.0), (-2.3, -1.6, 3.2, 1.8, 15.1, 17.1), (1.8, -9.2, 1.8, 1.2, 15.1, 17.1), (-1.6, 6.5, 2.5, 0.9, 15.1, 15.7), (0.9, 3.2, 3.2, 1.3, 15.1, 17.0)]
SLANT = (-.1, -13, 13)  # the street isn't square to the lot
OUTLINE = [(6.1, -13), (6.1, 13), (-6.4, 13), (-6.4, -13)]

WALL, TRIM, ROOF, PIER = "d9ced0", "93a1a6", "cacaca", "e0d8d8"
GLASS, SHOP, FRAME, BLIND = "19455e", "19394e", "466296", "e6e0de"
PALE, AWNING, TILE, CAPITAL, IRON = "8fa3b4", "a4545c", "484678", "d6c9b4", "5f5c64"
SIGN, NEON, GOLD, WHITE, GEAR = "3f62b0", "cf4a30", "e4bc86", "f4f0ea", "adb1b4"

W, E, F, B = -6.4, 6.1, -13, 13  # the neighbor at +x begins at 6.05
TOP, DECK = 15.6, 15.1
FRONT = ((W, F), (E, F))  # each wall from left to right, seen from outside
LONG = ((W, B), (W, F))
ARCHES = (-10.9, -7.72, -5.78, -3.32, -1.38, 1.38, 3.32, 5.78, 7.72, 10.9)  # y along the long side
SLITS = (-10.9, -6.55, -2.18, 2.18, 6.55, 10.9)
COLUMNS = (-13, -9, -4.5, 0, 4.4, 8.7, 13)


def along(wall, s, out=0):
    """A point s metres along a wall, moved out from it."""
    a, b = wall
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def fx(x):
    """A place across the front as measured on a front 12.8 m wide, fitted between the neighbor and the corner."""
    return W + (x - W) * (E - W) / 12.8


def paint(m, wall, s, wide, low, high, color, out=.15, arch=0):
    """A panel whose middle is s metres along the wall."""
    m.panel(along(wall, s - wide / 2), along(wall, s + wide / 2), low, high, color, out, arch)


def arched(m, wall, s, wide, plain, blank=False):
    """A round-headed window in its frame. A blank one has a light board in the arch."""
    paint(m, wall, s, wide, 4.9, 8.35, TRIM, .15, wide / 2)
    inner = wide - .62
    if plain:
        paint(m, wall, s, inner, 5.45, 8, GLASS, .35, inner / 2)
        return
    paint(m, wall, s, inner, 5.45, 8, BLIND if blank else GLASS, .3, inner / 2)
    if not blank:
        paint(m, wall, s, inner, 7.02, 7.14, BLIND, .45)
        paint(m, wall, s, .09, 5.45, 7.02, BLIND, .45)
        paint(m, wall, s, inner, 5.45, 5.57, BLIND, .6)
        paint(m, wall, s, inner - .16, 7.14, 7.92, PALE, .45, inner / 2 - .08)


def slits(m, wall, s, plain):
    for d in (-.43, .43):
        paint(m, wall, s + d, .42, 13.5, 14.65, TRIM, .15, .21)
        if not plain:
            paint(m, wall, s + d, .2, 13.6, 14.5, "707d86", .3, .1)


def awning(m, wall, p, q):
    face = [(*along(wall, p, .95), 2.05), (*along(wall, q, .95), 2.05), (*along(wall, q, .12), 2.6), (*along(wall, p, .12), 2.6)]
    m.face(face, AWNING)
    m.face(face[::-1], AWNING)


def shops(m, wall, columns, plain, shared=None):
    """Bays between columns: tiles at the foot, shop glass, an awning, and a row of blue high windows."""
    for u, v in zip(columns, columns[1:]):
        end = math.dist(*wall)
        p, q = u + (.42 if u > .1 else .9), v - (.42 if v < end - .1 else .9)  # the end columns stand in from the corners
        s, wide = (p + q) / 2, q - p
        paint(m, wall, s, wide, -1, .5, TILE)
        paint(m, wall, s, wide, .55, 2.3, SHOP)
        paint(m, wall, s, wide, 2.65, 3.7, FRAME)
        awning(m, wall, p - .1, q + .1)
        if plain:
            continue
        n = 5
        for k in range(n):
            paint(m, wall, p + wide * (k + .5) / n, wide / n - .14, 2.75, 3.58, GLASS, .3)
        for k in (1, 2):
            paint(m, wall, p + wide * k / 3, .09, .55, 2.05, BLIND, .3)
    if plain:
        return
    for s in columns:
        if s == shared:
            continue
        s = min(max(s, .6), math.dist(*wall) - .6)
        turn = 0 if wall[0][1] == wall[1][1] else 90
        column(m, along(wall, s, .075), .55, .45, turn)


def column(m, at, wide, deep, turn=0):
    """A column between shops: tiles at its foot and a carved capital, stacked so that no two parts overlap."""
    m.box(*at, wide + .07, deep + .15, -1, .5, TILE, turn=turn)
    m.box(*at, wide, deep, .5, 2.55, PIER, turn=turn)
    m.box(*at, wide + .25, deep + .3, 2.55, 3.1, CAPITAL, turn=turn)


def stroke(m, a, b, side):
    """A white stroke of a letter on one face of the sign. a and b are (distance out from the corner, height)."""
    du, dz = b[0] - a[0], b[1] - a[1]
    n = math.hypot(du, dz)
    cu, cz = -dz / n * .055, du / n * .055
    a = a[0] - du / n * .055, a[1] - dz / n * .055  # square ends, so that corners close
    b = b[0] + du / n * .055, b[1] + dz / n * .055
    k = math.sqrt(.5)
    across = lambda u: u if side > 0 else 1.8 - u  # so that both faces read from left to right
    pts = [(W - k * across(u) - k * .3 * side, F - k * across(u) + k * .3 * side, z)
           for u, z in ((a[0] - cu, a[1] - cz), (b[0] - cu, b[1] - cz), (b[0] + cu, b[1] + cz), (a[0] + cu, a[1] + cz))]
    m.face(pts, WHITE)
    m.face(pts[::-1], WHITE)


def sign(m, plain):
    """The upright sign, out from the corner over the crossing: blue with red below, and I O O F down it."""
    k = math.sqrt(.5)
    at = lambda u: (W - k * u, F - k * u)
    m.box(*at(.9), .85, .26, 7, 8.7, SIGN, turn=45)
    m.box(*at(.9), 1.15, .28, 5.7, 7, NEON, turn=45)
    m.box(*at(.9), .95, .3, 8.7, 8.95, GOLD, turn=45)
    for z in (6.1, 8.4):
        m.rod((W, F, z), (*at(.5), z), .06, IRON, 3)
    for u in (.43, 1.37):
        m.rod((*at(u), 7), (*at(u), 8.7), .06, NEON, 3)
    if plain:
        return
    for side in (-1, 1):
        stroke(m, (.9, 8.18), (.9, 8.58), side)
        for z in (7.62, 7.06):
            ring = [(.72, z), (1.08, z), (1.08, z + .4), (.72, z + .4), (.72, z)]
            for a, b in zip(ring, ring[1:]):
                stroke(m, a, b, side)
        stroke(m, (.76, 6.5), (.76, 6.94), side)
        stroke(m, (.76, 6.9), (1.1, 6.9), side)
        stroke(m, (.76, 6.72), (1.0, 6.72), side)
        stroke(m, (.5, 6.15), (1.3, 6.15), side)  # the word HALL, too small to spell


def draw(m, plain):
    # The block, with a parapet around a roof that lies a little lower.
    ring = lambda d, z: [(W + d, F + d, z), (E - d, F + d, z), (E - d, B - d, z), (W + d, B - d, z)]
    m.loft(ring(0, -1), ring(0, TOP), WALL)
    m.loft(ring(0, TOP), ring(.35, TOP), PIER)
    m.loft(ring(.35, TOP), ring(.35, DECK), WALL)
    m.face(ring(.35, DECK), ROOF)
    # Antennas on the roof.
    for x, y, high in ((-4.6, -8.9, 17), (-4.5, -7.6, 17.6), (-4.6, -6, 17.2), (-4.4, 1.4, 17), (-4.5, 2.7, 17.5)):
        m.box(x, y, .45, .45, DECK, high, GEAR)

    # The belt over the shops.
    m.box((W + E) / 2 - .275, F - .1, E - W + .15, .5, 4.5, 4.9, TRIM)
    m.box(W - .1, 0, .5, B - F - .4, 4.5, 4.9, TRIM)

    for s, wide in ((-4.35, 2.25), (4.17, 2.22)):
        arched(m, FRONT, fx(s) - W, wide, plain)
    arched(m, FRONT, fx(-1.01) - W, 1.98, plain, blank=True)
    arched(m, FRONT, fx(.93) - W, 1.9, plain, blank=True)
    if not plain:
        paint(m, FRONT, fx(-1.01) - W, 1.15, 5.3, 6.9, BLIND, .45)
        paint(m, FRONT, fx(.93) - W, 1.25, 5.3, 6.9, GLASS, .45)
        paint(m, FRONT, fx(.93) - W, .09, 5.3, 6.9, BLIND, .6)
    for y in ARCHES:
        arched(m, LONG, B - y, 1.9, plain)
    for x in (-4.3, -.1, 4.12):
        slits(m, FRONT, fx(x) - W, plain)
    for y in SLITS:
        slits(m, LONG, B - y, plain)

    # Gray strips up the corners.
    for x, y in ((W, F), (E, F)):
        m.box(x, y, .32, .32, 4.9, TOP, TRIM)

    # The balcony.
    m.box(-.25, F - .425, 4.2, 1.15, 4.9, 5.22, TRIM)
    rail = [(-2.3, F), (-2.3, F - .96), (1.78, F - .96), (1.78, F)]
    for a, b in zip(rail, rail[1:]):
        m.rod((*a, 6.2), (*b, 6.2), .06, IRON, 3)
        n = 1 if plain else max(1, round(math.dist(a, b) / .42))
        for k in range(n + 1):
            p = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
            m.rod((*p, 5.2), (*p, 6.2), .035, IRON, 3)

    shops(m, FRONT, (0, 4.0, 8.47, E - W), plain, shared=0)
    shops(m, LONG, [B - y for y in reversed(COLUMNS)], plain, shared=B - F)
    if not plain:
        column(m, (W + .1, F + .1), .62, .62)  # the one at the corner, shared by both streets
    if not plain:  # the door in the front's bay by the corner
        paint(m, FRONT, 2.24, .8, -1, 2.2, BLIND, .3)
        paint(m, FRONT, 2.24, .52, -1, 2.05, SHOP, .45)
    # The drainpipe on the long side, and the blue awning over the far door.
    paint(m, LONG, B - .3, .16, 4.9, DECK, "817a7e", .3)
    m.box(W - .42, 11, 1.14, 1.7, 2.45, 3.2, "466fb0")
    sign(m, plain)
