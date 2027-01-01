"""Bullseye Glass: a dark blue brick workshop on Park Street. What it is known by: the flat-topped gable between two corner piers, three wide
steel-framed windows upstairs, the lime green entry between shop windows, the white Bullseye sign on the tall side wall, and the lower
workshop with its curved roof behind. The front is at -y, and the parking lot is at +x."""
import math

from landmarks.kit import Wall

PLACE = (-122.238127, 37.770256)
TURN = 61.1
SITE = [(9.1, -17.0), (-9.1, -15.0), (-9.1, 16.8), (9.1, 16.9)]
OUTLINE = [(7.6, -15.4), (7.6, 15.4), (-7.6, 15.3), (-7.6, -13.7)]

W, E, S, MID, N = -7.6, 7.6, -14.55, -5.3, 14.7
SLANT = (-.112, S, MID)  # the front follows Park Street

BLUE, SIDE, COURSE, BAR = "44506d", "4c5162", "56627f", "77839a"
ROOF, CAP, WHITE, LIME, DOOR, CURTAIN, STEEL = "b5b5b5", "c9ccce", "e4e6e6", "93a03a", "2d3342", "a3bdb3", "a3a7ab"
GLASS, SHOP = "19455e", "19394e"

HEAD = 3.05  # top of the openings downstairs
EAVES, LOW = 6.5, 4.25  # side walls, front and back
GABLE = [(W, 7.15), (-6.7, 7.15), (-6.7, 6.8), (-3.1, 7.95), (2.9, 7.95), (6.7, 6.8), (6.7, 7.15), (E, 7.15)]
VAULT = [(W, 6.45), (-6, 6.95), (-4.2, 7.35), (-2, 7.7), (.2, 7.85), (2.2, 7.7), (4.3, 7.35), (6.1, 6.95), (E, 6.45)]
BACK = [(W, LOW), (-5.6, 4.8), (-3.4, 5.2), (.2, 5.4), (3.4, 5.2), (5.6, 4.8), (E, LOW)]
ENTRY = (-1, 2.8, 1.3)  # left, right, how deep


def sheet(m, line, y0, y1, color, line1=None):
    """A roof along y under a line of (x, z), which may end in another line."""
    for (a, za), (b, zb), (_, ya), (_, yb) in zip(line, line[1:], line1 or line, (line1 or line)[1:]):
        m.face([(a, y0, za), (b, y0, zb), (b, y1, yb)], color)
        m.face([(a, y0, za), (b, y1, yb), (a, y1, ya)], color)


def rise(m, line, y, low, color, back=False):
    """An upright wall from `low` up to a line of (x, z)."""
    for (a, za), (b, zb) in zip(line, line[1:]):
        if b - a > .01:
            f = [(a, y, low), (b, y, low), (b, y, zb), (a, y, za)]
            m.face(f[::-1] if back else f, color)


def steel(w, x0, x1, n, plain):
    """One wide upstairs window in steel bars."""
    w.flat(x0, x1, 4.1, 6.25, BAR if not plain else GLASS)
    if plain:
        return
    w.flat(x0 + .1, x1 - .1, 4.2, 6.15, GLASS, 2)
    for k in range(1, n):
        x = x0 + (x1 - x0) * k / n
        w.flat(x - .05, x + .05, 4.2, 6.15, BAR, 3)
    for z in (4.85, 5.5):
        w.flat(x0 + .1, x1 - .1, z - .05, z + .05, BAR, 3)


def disc(m, y, z, r, out, color):
    m.face([(E + out, y + r * math.cos(t), z + r * math.sin(t)) for t in (2 * math.pi * k / 16 for k in range(16))], color)


def draw(m, plain):
    left, right, deep = ENTRY
    # The front block: the ground floor with its open entry, then the walls above it.
    for a, b in (((W, S), (left, S)), ((left, S), (left, S + deep)), ((left, S + deep), (right, S + deep)), ((right, S + deep), (right, S)), ((right, S), (E, S))):
        m.face([(*a, -1), (*b, -1), (*b, HEAD), (*a, HEAD)], LIME if a == (left, S) else BLUE)
    m.face([(left, S, HEAD), (left, S + deep, HEAD), (right, S + deep, HEAD), (right, S, HEAD)], LIME)
    rise(m, GABLE, S, HEAD, BLUE)
    m.face([(E, S, -1), (E, MID, -1), (E, MID, EAVES), (E, S, EAVES)], SIDE)
    m.face([(W, MID, -1), (W, S, -1), (W, S, EAVES), (W, MID, EAVES)], SIDE)
    # The parapet's back, top and ends, and the curved roof behind it.
    back = S + .4
    rise(m, GABLE, back, 6.3, SIDE, True)
    for (a, za), (b, zb) in zip(GABLE, GABLE[1:]):
        if b - a > .01:
            m.face([(a, S, za), (b, S, zb), (b, back, zb), (a, back, za)], COURSE)
    for x, low, out in ((E, EAVES, 1), (-6.7, 6.8, 1), (W, EAVES, -1), (6.7, 6.8, -1)):
        f = [(x, S, low), (x, back, low), (x, back, 7.15), (x, S, 7.15)]
        m.face(f[::out], BLUE)
    sheet(m, VAULT, back, MID, ROOF)
    rise(m, VAULT, MID, LOW - .2, SIDE, True)
    # The workshop behind, its roof sloping down at the back.
    m.loft([(W, MID, -1), (E, MID, -1), (E, N, -1), (W, N, -1)], [(W, MID, LOW), (E, MID, LOW), (E, N, LOW), (W, N, LOW)], SIDE)
    sheet(m, BACK, MID, 9.5, ROOF)
    sheet(m, BACK, 9.5, N, ROOF, [(x, LOW + (z - LOW) * .15) for x, z in BACK])
    rise(m, [(x, LOW + (z - LOW) * .15) for x, z in BACK], N, LOW, SIDE, True)
    if not plain:
        for x in (W, E):  # pale caps on the side walls
            m.box(x, (back + MID) / 2, .4, MID - back, EAVES, EAVES + .12, CAP)
            m.box(x, (MID + N) / 2, .4, N - MID, LOW, LOW + .12, CAP)

    front = Wall(m, (W, S), (E, S))
    at = lambda x: x - W
    for x0, x1, n in ((-6.7, -3.9, 4), (-2.3, 1.5, 5), (2.8, 6.7, 5)):
        steel(front, at(x0), at(x1), n, plain)
    # Downstairs, left to right: the wide shop window, the entry, a curtained window and the door to the stairs.
    front.shop({"frame": WHITE, "n": 3, "base": .1}, at(-7), at(-1.5), .35, 2.95, plain)
    front.flat(at(3.45), at(5.1), .42, HEAD, WHITE)
    front.flat(at(3.57), at(4.98), .54, 2.3, CURTAIN, 2)
    front.flat(at(3.57), at(4.98), 2.42, 2.93, SHOP, 2)
    front.flat(at(5.75), at(6.85), 0, HEAD + .05, DOOR)
    inner = Wall(m, (left, S + deep), (right, S + deep))
    inner.shop({"frame": WHITE, "n": 3, "base": .1, "door": [1]}, .15, right - left, 0, HEAD - .05, plain)
    if not plain:
        front.block(0, E - W, 3.68, 3.86, .18, COURSE)
        front.block(at(-6.7), at(6.7), 6.42, 6.58, .18, COURSE)
        front.block(at(-1.6), at(1.4), 7.1, 7.25, .18, COURSE)  # the raised brick panel in the gable

    # The side wall on the parking lot.
    lot = Wall(m, (E, S), (E, MID))
    if plain:
        lot.flat(1, 5.6, 4.9, 5.6, WHITE)
    else:
        for r, out, color in ((.65, .17, WHITE), (.45, .34, SIDE), (.24, .51, WHITE)):
            disc(m, S + 1.15, 5.25, r, out, color)
        # Larger than painted, so that the strokes are wide enough; the small lines under it are left out.
        for k, letter in enumerate("BULLSEYE"):  # one by one, to keep them apart
            lot.sign({"back": "none", "ink": WHITE, "text": letter}, 1.95 + .7 * k if k else 1.8, 2.52 + .7 * k, 4.86, 5.74, plain)
        for y in (-12.4, -6.7):  # lamps
            m.box(E + .3, y, .6, .5, 3.35, 3.55, DOOR)
    m.box(E + .4, -11.85, .8, 2.3, -1, 2.2, STEEL)  # the electrical cabinets
    if not plain:
        m.panel((E + .8, -12), (E + .8, -11.88), .1, 2.1, DOOR, .15)
    yard = Wall(m, (E, MID), (E, N))
    yard.shop({"frame": WHITE, "n": 2, "base": .1, "door": [1]}, 5.1, 7.7, 0, 3.1, plain)
    # The left side stands against its neighbor; no photo shows the back, so it stays plain.
