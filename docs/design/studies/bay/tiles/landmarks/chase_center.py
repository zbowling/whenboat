"""Chase Center: a round drum of white panels in two sweeping bands over a base of dark brown boards. In the south-east the drum opens into a curved
glass front under a white roof on slim columns, with the arena's name on the glass and five mirrored spheres before it. A video screen hangs over
the plaza in the west, and the name stands again on the low white dome."""
import math
from landmarks.kit import LETTERS
PLACE = (-122.387409, 37.767902)
TURN = 0
# The walls' distance from (0, -3) every five degrees counterclockwise from 40, where the north band ends, to 305, where the glass begins. From the scan.
WALL = [91.5, 91.3, 90.3, 88.7, 87.5, 86.3, 84.9, 83.6, 82, 81.1, 79.5, 78.5, 77.3, 76.4, 75.3, 74.9, 74.2, 73.7, 73.3, 72.8, 72.5, 72.3, 72, 72.3, 72.8, 73.4,
        74.1, 74.8, 75.5, 76.1, 76.7, 77.3, 77.9, 78.5, 79.1, 80.1, 80.7, 81.1, 81.4, 81.7, 81.4, 81.4, 81.1, 80.8, 80, 79.6, 78.7, 78, 77.1, 76.4, 75.7, 74.9,
        74.2, 73.6]
# The same for the roof over the glass, from -47 by five degrees to 33.
ROOF = [91.5, 89.9, 88.5, 87.4, 86, 84.9, 83.7, 82.3, 81.1, 80.4, 79.3, 78.6, 78.2, 78, 77.8, 77.8, 78.2]
WHITE, PALE, BROWN, GROOVE, GLASS, SKY = "eef0ec", "d9dcd8", "6b4c3d", "8d9391", "19455e", "7ba2b2"


def spot(r, degrees, z):
    return (r * math.cos(math.radians(degrees)), -3 + r * math.sin(math.radians(degrees)), z)


SITE = [spot(r + 3.5, t, 0)[:2] for r, t in zip(WALL, range(40, 306, 5))] + [(46, -66), (57, -79), (66, -84), (92, -77), (98, -66), (94, -50), (86, -40)] + [
    spot(r + 2, t, 0)[:2] for r, t in zip(ROOF[5:], range(-22, 34, 5))] + [spot(94, 36, 0)[:2]]
OUTLINE = [spot(r, t, 0)[:2] for r, t in zip(WALL, range(40, 306, 5))] + [spot(r, t, 0)[:2] for r, t in zip(ROOF, range(-47, 34, 5))]


def strip(m, rows, colors, step=1):
    """Bands of a curved wall between lines of points, the lowest first. The wall's points run counterclockwise, so it is seen from outside."""
    for low, high, color in zip(rows, rows[1:], colors):
        if color:
            for i in range(len(low) - 1):
                m.face([low[i], low[i + 1], high[i + 1], high[i]], color)


def write(m, text, tall, put, color, thick):
    """A name in bars. `put` says where a place along and up the writing is."""
    wide, step = tall * .72, tall * 1.02
    for k, letter in enumerate(text):
        for a, b, c, d in LETTERS.get(letter, ()):
            long = math.hypot((c - a) * wide, (d - b) * tall)
            u, v = (c - a) * wide / long * thick / 2, (d - b) * tall / long * thick / 2
            x0, y0, x1, y1 = k * step + a * wide, b * tall, k * step + c * wide, d * tall
            m.face([put(x0 - u + v, y0 - v - u), put(x1 + u + v, y1 + v - u), put(x1 + u - v, y1 + v + u), put(x0 - u - v, y0 - v + u)], color)


def octagon(m, x, y, r, put, color, heart):
    """The blue ring of the sign."""
    for k in range(4):
        a, b = math.pi / 4 + k * math.pi / 2, math.pi / 8 + k * math.pi / 2
        m.face([put(x + r * math.cos(b - math.pi / 4), y + r * math.sin(b - math.pi / 4)), put(x + r * math.cos(b), y + r * math.sin(b)),
                put(x + r * math.cos(b + math.pi / 4), y + r * math.sin(b + math.pi / 4)), put(x + r * .42 * math.cos(a), y + r * .42 * math.sin(a)),
                put(x + r * .42 * math.cos(a - math.pi / 2), y + r * .42 * math.sin(a - math.pi / 2))], color)
    if heart:
        m.face([put(x + r * .42 * math.cos(math.pi / 4 + k * math.pi / 2), y + r * .42 * math.sin(math.pi / 4 + k * math.pi / 2)) for k in range(4)], heart)


def draw(m, plain):
    every = 3 if plain else 1
    walls = [*zip(WALL, range(40, 306, 5)), (73.2, 309), (72, 313)]
    walls = walls[:-1][::every] + walls[-1:]
    top = lambda t: 39.7 if t < 95 else 36.5 + max(0, 110 - t) / 15 * 3.2
    # The drum: a brown base, then panels that lean out, with a groove where the upper band begins.
    line = lambda k, z=None: [spot(r * k, t, top(t) if z is None else z) for r, t in walls]
    if plain:
        strip(m, [line(.965, 0), line(.965, 8.5), line(1, 8.5), line(1)], [BROWN, PALE, WHITE])
    else:
        strip(m, [line(.955, 0), line(.955, 8.5), line(.972, 8.5), line(1, 21), line(1, 29),
                  line(.99, 29), line(.99, 29.8), line(1, 29.8), line(.995)], [BROWN, PALE, PALE, WHITE, GROOVE, GROOVE, WHITE, WHITE])
        # A white ledge over the doors beside the glass.
        doors = [w for w in walls if w[1] >= 285]
        strip(m, [[spot(r * .962, t, z) for r, t in doors] for z in (5, 6.2)], [WHITE])
        strip(m, [[spot(r * .96, t, z) for r, t in doors[1:-1]] for z in (1, 4.6)], [GLASS])
        # Short dark slots between the panels, in uneven rows.
        for row in range(7):
            for k in range(53):
                if (k * 7 + row * 5) % 11 < 5:
                    t = 41 + k * 5 + (row * 37 + k * 23) % 3
                    i = (t - 40) / 5
                    r = WALL[int(i)] + (WALL[min(53, int(i) + 1)] - WALL[int(i)]) * (i - int(i))
                    z = (11.1, 13.6, 16.2, 18.8, 23.5, 26.3, 32.6)[row]
                    r *= .972 + .00224 * (z - 8.5) if z < 21 else 1
                    m.face([spot(r + .25, t, z), spot(r + .25, t + 1.9, z), spot(r + .25, t + 1.9, z + .35), spot(r + .25, t, z + .35)], "b3b8b5")
    # Both cut ends of the drum's skin.
    for (r, t), side in ((walls[0], 1), (walls[-1], -1)):
        end = [spot(r * .972, t, 8.5), spot(r, t, 21), spot(r, t, top(t)), spot(68, t, top(t)), spot(68, t, 8.5)]
        m.face(end[::side], WHITE)
    # The roof: a flat rim, a dark gutter and the low dome.
    n = 24 if plain else 64
    ring = lambda r, z: [(-1 + r * math.cos(2 * math.pi * k / n), -5 + r * math.sin(2 * math.pi * k / n), z) for k in range(n)]
    for (r, t), (s, u) in zip(walls, walls[1:]):
        m.face([spot(r * .995, t, top(t)), spot(s * .995, u, top(u)), spot(62, u, top(u)), spot(62, t, top(t))], WHITE)
    swell = lambda r: 43.9 - 3.6 * (r / 65) ** 2
    m.loft(ring(66.5, 35.8), ring(66.5, 37.2), GROOVE)
    m.loft(ring(66.5, 37.2), ring(65, swell(65)), GROOVE)
    for a, b in ((65, 45), (45, 22), (22, 0)) if not plain else ((65, 30), (30, 0)):
        m.loft(ring(a, swell(a)), ring(max(b, .01), swell(b)), "f1f2ee")
    # The name on the dome, read from the south-west corner's side: it climbs to the right by 20 degrees.
    c, s = math.cos(math.radians(19)), math.sin(math.radians(19))

    def up(x, y):
        a, b = x * c - y * s, x * s + y * c
        return a, b, swell(math.hypot(a + 1, b + 5)) + .45
    write(m, "CHASE", 10, lambda x, y: up(x - 23, y - 4), "4c5459", 2.2)
    if not plain:
        write(m, "CENTER", 8, lambda x, y: up(x - 22.5, y - 18), "b9bebd", 1.7)
    octagon(m, 6, 22, 10, up, "2f78b7", None if plain else "f1f2ee")
    # The glass front under its roof.
    roofs = list(zip(ROOF, range(-47, 34, 5)))
    roofs = roofs[::4 if plain else 1]
    far = lambda inset, z: [spot(r - inset, t, z) for r, t in roofs]
    strip(m, [far(1.2, 35.4), far(0, 38.9)], [WHITE])
    for (r, t), (q, u) in zip(roofs, roofs[1:]):
        m.face([spot(r, t, 38.9), spot(q, u, 38.9), spot(60, u, 38.9), spot(60, t, 38.9)], WHITE)
        m.face([spot(60, t, 35.4), spot(60, u, 35.4), spot(q - 1.2, u, 35.4), spot(r - 1.2, t, 35.4)], "6f5a4b")
    for (r, t), side in ((roofs[0], 1), (roofs[-1], -1)):
        m.face([spot(60, t, 35.4), spot(r - 1.2, t, 35.4), spot(r, t, 38.9), spot(60, t, 38.9)][::side], WHITE)
    # The glass rises to 31 m at its south corner and hangs over the doors, which stand back.
    high, low = 31, 10.5
    glass = [(r - 3.5, t) for r, t in roofs]
    wall = lambda inset, z: [spot(r - inset, t, z) for r, t in glass]
    strip(m, [wall(1.6, low), wall(.9, 20), wall(0, high)], [GLASS, SKY])
    strip(m, [wall(9, 0), wall(9, low)], [GLASS])
    for (r, t), (q, u) in zip(glass, glass[1:]):
        m.face([spot(r, t, high), spot(q, u, high), spot(62, u, high), spot(62, t, high)], PALE)
        m.face([spot(r - 9, t, low), spot(q - 9, u, low), spot(q - 1.6, u, low), spot(r - 1.6, t, low)][::-1], PALE)
        m.face([spot(64, t, high), spot(64, u, high), spot(64, u, 35.4), spot(64, t, 35.4)], "574a42")
    r, t = glass[0]
    m.face([spot(r - 9, t, 0), spot(66, t, 0), spot(66, t, low), spot(r - 9, t, low)][::-1], GLASS)
    for a, b, color in ((low, 20, GLASS), (20, high, SKY)):
        m.face([spot(66, t, a), spot(r - (1.6 if a == low else .9), t, a), spot(r - (.9 if a == low else 0), t, b), spot(66, t, b)], color)
    r, t = glass[-1]
    m.face([spot(66, t, 0), spot(r - 1.6, t, low), spot(r, t, high), spot(66, t, high)][::-1], BROWN)
    if plain:
        return
    m.face([spot(66, 33, 0), spot(69, 33, 0), spot(69, 33, 10), spot(66, 33, 10)], BROWN)
    for k in range(len(glass) - 1):
        (r, t), (q, u) = glass[k], glass[k + 1]
        for w in (0, .5):
            e, d = t + w * (u - t), r + w * (q - r)
            m.rod(spot(d - 1.35, e, low), spot(d + .25, e, high), .11, "b9ccd3", 3)
        for z, inset in ((13.6, 1.4), (16.8, 1.15), (20, .9), (23.6, .6), (27.2, .3)):
            m.rod(spot(r - inset + .12, t, z), spot(q - inset + .12, u, z), .09, "b9ccd3", 3)
        # The band of news under the glass, and the columns below it and under the roof.
        m.face([spot(r - .8, t, low - .3), spot(q - .8, u, low - .3), spot(q - .8, u, low + .9), spot(r - .8, t, low + .9)], "2d3336")
        if k % 2 == 0 and k < 11:
            m.rod(spot(r - 3.4, t + 1, 1.5), spot(r - 3.4, t + 1, low), .75, "cfd5d6", 8)
        if k % 2 == 1:
            m.rod(spot(r - 2, t, high), spot(r - 2, t, 35.4), .45, "cfd5d6", 6)
    # The name on the glass.
    at = lambda x, y: spot(next((a + (b - a) * (e - t) / 5 for (a, t), (b, u) in zip(glass, glass[1:]) for e in [-40 + x * .68] if t <= e <= u), 80) + .55, -40 + x * .68, 22.6 + y)
    write(m, "CHASE", 2.9, at, "20282c", .75)
    octagon(m, 17.4, 1.45, 2, at, "2f8fd0", None)
    write(m, "CENTER", 2.9, lambda x, y: at(x + 20.2, y), "20282c", .75)
    # The screen over the western plaza, with glass beside and above it, and the name over that.
    west = lambda x, z, out: spot(77.2 + out - abs(x) * .03, 177 + x * .74, z)
    m.face([west(-20, 8, 0), west(13, 8, 0), west(13, 28.5, .3), west(-20, 25, .3)], "3c6f8f")
    m.face([west(-10, 5, 1.2), west(13, 5, 1.2), west(13, 20.5, 1.8), west(-10, 20.5, 1.8)], WHITE)
    m.face([west(-9, 6, 1.8), west(12, 6, 1.8), west(12, 19.5, 2.4), west(-9, 19.5, 2.4)], "24384a")
    sign = lambda x, y: west(x - 20, 31 + y, .6)
    write(m, "CHASE", 2.6, sign, "39434a", .7)
    octagon(m, 15.4, 1.3, 1.7, sign, "2f78b7", None)
    write(m, "CENTER", 2.6, lambda x, y: sign(x + 17.8, y), "39434a", .7)
    # Five mirrored spheres, 4.6 m across.
    for x, y in ((82.1, -57), (91.5, -59.6), (76.7, -65.3), (91.9, -69.5), (82.6, -73)):
        for a, b, color in ((-85, -60, "747c7f"), (-60, -38, "858d90"), (-38, -14, "9aa2a5"), (-14, 12, "afb7ba"), (12, 38, "c3cacd"), (38, 64, "d6dcde"), (64, 90, "e8eced")):
            m.loft(*(m.ring(x, y, max(2.35 * math.cos(math.radians(e)), .01), 5.05 + 2.35 * math.sin(math.radians(e)), 20) for e in (a, b)), color)
