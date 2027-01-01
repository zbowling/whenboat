"""Park Street corner with a rounded front: a Streamline Moderne block of shops with offices over them. The long front is on Park
Street, at -y. The end with the florist is at -x, and the corner between them is round.

Known by:
1. The round corner with its curved window and two thick columns at the door.
2. Dark horizontal lines that run right around the olive-green walls and the corner.
3. A stepped top: an upper storey of parapet set back over a lower ledge, and a lower block at the far end of the -x side.
4. Wide steel windows of many panes, in pairs with a fluted panel between and a louvred vent beside.
5. Tall dark shopfronts between plain piers, one red and one pink on Park Street.

The +x end and the back have no photo, or show none of their openings, and stay plain."""
import math

PLACE = (-122.242767, 37.763826)
TURN = 236.2
SITE = [(25.1, -18.3), (-20.9, -18.3), (-25.4, 14.9), (-15.2, 14.9), (-15.1, 18.2), (25.2, 18.3)]
MACHINES = [(19.3, 14.4, 1.1, 1.1, 5.3, 6.3), (21.1, 7.3, 1.7, 1.0, 12.3, 13.6), (13.2, 13.9, 3.2, 1.5, 5.3, 6.4), (21.2, -0.9, 1.5, 2.1, 12.3, 13.0), (6.8, 14.1, 2.1, 1.4, 5.3, 6.2), (14.2, -3.4, 1.4, 1.2, 12.3, 13.1), (2.3, 13.0, 4.2, 4.2, 5.3, 6.2), (4.1, -2.3, 0.8, 2.9, 12.3, 14.1), (-6.9, 11.5, 2.1, 1.2, 5.3, 6.0), (-10.2, 13.9, 2.5, 2.2, 5.3, 7.3), (-9.6, 11.6, 1.5, 1.2, 5.3, 6.1), (-8.6, -0.6, 4.6, 3.0, 12.3, 13.8), (-5.6, -4.9, 0.8, 1.1, 12.3, 13.0), (-5.7, -6.9, 1.1, 0.8, 12.3, 13.0), (-10.3, -3.4, 3.0, 1.1, 12.3, 13.0), (-16.5, 1.6, 1.8, 2.5, 12.3, 14.3)]
OUTLINE = [(23.6, -16.8), (23.7, 16.8), (-13.6, 16.7), (-13.7, 13.4), (-23.7, 13.4), (-19.5, -16.8)]

WALL, BACK, LINE, GROOVE, ROOF = "989a7c", "b3ab8a", "4c5046", "787b63", "eaeae6"
GLASS, SHOP, FRAME, BAR, RED, PINK, PLUM = "19455e", "19394e", "363a34", "454942", "b04a42", "e6bac6", "8c6c98"

SOUTH, EAST, REAR = -16.8, 23.7, 9.5  # the Park Street wall, the far end, the back of the two storeys
END, JOG = -13.7, 7.4  # where the lower block at the back of the -x end begins
LEDGE, TOP, LOWER, SHED = 10.3, 12.3, 8.5, 5.3
BACKSET = .8  # the upper parapet behind the ledge
R = 4  # the round corner


def xl(v):
    """The slanted -x wall."""
    return -19.5 - 4.2 * (v - SOUTH) / 30.2


# The round corner: the middle of its circle, and its two ends.
_n = (-30.2 / 30.49, -4.2 / 30.49)  # out of the -x wall
_a0, _a1 = math.atan2(_n[1], _n[0]) + 2 * math.pi, 1.5 * math.pi
_cy = SOUTH + R
_cx = xl(_cy + R * _n[1]) - R * _n[0]


def arc(k=10, inset=0):
    r = R - inset
    return [(_cx + r * math.cos(_a0 + (_a1 - _a0) * i / k), _cy + r * math.sin(_a0 + (_a1 - _a0) * i / k)) for i in range(k + 1)]


def along(a, b, s, out=0):
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def band(m, path, low, high, color, out=.15):
    """A stripe on the walls along a path that runs left to right as seen from outside, closed at its corners."""
    normals = []
    for a, b in zip(path, path[1:]):
        n = math.dist(a, b)
        normals.append(((b[1] - a[1]) / n, -(b[0] - a[0]) / n))
    moved = []
    for i, p in enumerate(path):
        u, v = normals[max(i - 1, 0)], normals[min(i, len(normals) - 1)]
        d = 1 + u[0] * v[0] + u[1] * v[1]
        moved.append((p[0] + out * (u[0] + v[0]) / d, p[1] + out * (u[1] + v[1]) / d))
    for a, b in zip(moved, moved[1:]):
        m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)


def span(path, s0, s1):
    """The part of a path from s0 to s1 metres along it."""
    out, done = [], 0
    for a, b in zip(path, path[1:]):
        n = math.dist(a, b)
        if done + n > s0 and done < s1:
            if not out:
                out.append(along(a, b, max(s0 - done, 0)))
            out.append(along(a, b, min(s1 - done, n)))
        done += n
    return out


def window(m, a, b, s, wide, plain, low=5.95, high=7.7):
    """Steel sash of many small panes."""
    p, q = s - wide / 2, s + wide / 2
    if plain:
        m.panel(along(a, b, p), along(a, b, q), low, high, GLASS, .15)
        return
    m.panel(along(a, b, p), along(a, b, q), low, high, GLASS, .15)
    cols = max(2, round(wide / .52))
    for k in range(cols + 1):  # the frame's sides and the upright bars
        x = p + wide * k / cols
        w = .08 if k in (0, cols) else .035
        m.panel(along(a, b, x - w), along(a, b, x + w), low, high, BAR, .3)
    for z, w in ((low, .09), (low + (high - low) / 3, .035), (low + 2 * (high - low) / 3, .035), (high, .09)):
        m.panel(along(a, b, p), along(a, b, q), z - w, z + w, BAR, .3)


def vent(m, a, b, s):
    m.panel(along(a, b, s - .6), along(a, b, s + .6), 6.65, 7.25, FRAME, .15)
    for z in (6.8, 7.05):
        m.panel(along(a, b, s - .55), along(a, b, s + .55), z, z + .07, GROOVE, .3)


def flute(m, a, b, s):
    for k in (-.3, 0, .3):
        m.panel(along(a, b, s + k - .06), along(a, b, s + k + .06), 5.9, 7.8, LINE, .15)


def shop(m, a, b, p, q, plain, frame=FRAME):
    """A shopfront from p to q metres along the wall: dark frames, wide glass and a row of lights over it."""
    if plain:
        m.panel(along(a, b, p), along(a, b, q), .4, 4.2, SHOP if frame == FRAME else frame, .15)
        return
    m.panel(along(a, b, p), along(a, b, q), .05, 4.25, frame, .15)
    n = max(1, round((q - p) / 1.7))
    for k in range(n):
        u, v = p + (q - p) * k / n + .09, p + (q - p) * (k + 1) / n - .09
        door = k == n // 2
        m.panel(along(a, b, u), along(a, b, v), .1 if door else .6, 3.05, SHOP, .3)
        m.panel(along(a, b, u), along(a, b, v), 3.25, 4.1, SHOP, .3)
        m.panel(along(a, b, (u + v) / 2 - .03), along(a, b, (u + v) / 2 + .03), 3.25, 4.1, frame, .45)


def draw(m, plain):
    k = 5 if plain else 12
    west = (xl(13.4), 13.4), (xl(SOUTH + R), SOUTH + R)  # the whole -x wall, left to right
    front = (_cx, SOUTH), (EAST, SOUTH)
    corner = arc(k)
    # The two storeys under the ledge, the parapet set back over them, the lower block and the one storey at the back.
    m.prism([(xl(JOG), JOG), *corner, (EAST, SOUTH), (EAST, REAR), (END, REAR), (END, JOG)], -1, LEDGE, WALL, ROOF)
    inner = [(xl(7) + BACKSET, 7), *arc(k, BACKSET), (EAST, SOUTH + BACKSET), (EAST, REAR), (END, REAR), (END, 7)]
    m.prism(inner, LEDGE, TOP, WALL, ROOF)
    m.prism([(xl(13.4), 13.4), (xl(JOG), JOG), (END, JOG), (END, 13.4)], -1, LOWER, WALL, ROOF)
    m.box((END + EAST) / 2, (REAR + 16.75) / 2, EAST - END, 16.75 - REAR, -1, SHED, BACK, ROOF)
    # The back wall is painted lighter.
    m.panel((EAST, REAR), (END, REAR), SHED, LEDGE, BACK, .15)
    m.panel((EAST, REAR), (END, REAR), LEDGE, TOP, BACK, .15)

    street = [(xl(JOG), JOG), *corner, (EAST, SOUTH)]
    upper = [(xl(7) + BACKSET, 7), *arc(k, BACKSET), (EAST, SOUTH + BACKSET)]
    low_end = [(END, 13.4), (xl(13.4), 13.4), (xl(JOG), JOG)]
    band(m, street, LEDGE - .22, LEDGE + .05, LINE)
    band(m, street, 7.9, 8.12, LINE)
    band(m, upper, TOP - .22, TOP + .05, LINE)
    for z in (5.62, 4.38):
        band(m, street, z, z + .2, LINE)
        band(m, low_end, z, z + .2, LINE)
    band(m, low_end, LOWER - .22, LOWER + .05, LINE)
    if not plain:
        for z in (8.85, 9.5):
            band(m, street, z, z + .1, GROOVE)
        band(m, street, 5.05, 5.15, GROOVE)
        band(m, upper, 11.55, 11.67, GROOVE)
        band(m, upper, 10.9, 11, GROOVE)
        band(m, low_end, 7.95, 8.07, GROOVE)

    # Upper windows on the -x side, by their place along y.
    a, b = west
    long = math.dist(a, b)
    s = lambda v: (13.4 - v) * long / (13.4 - b[1])
    for v, wide in ((4.95, 1.4), (.1, 3.1), (-4.3, 3.1), (-9.15, 1.4)):
        window(m, a, b, s(v), wide, plain)
    if not plain:
        vent(m, a, b, s(3.1))
        vent(m, a, b, s(-7.25))
        flute(m, a, b, s(-2.1))

    # Upper windows on Park Street, by their place along x. By the corner a tree hides the wall: only the vent is drawn there.
    a, b = front
    s = lambda u: u - _cx
    for u in (-9.65, -5.4, 1, 5.25, 11.65, 15.9, 22):
        window(m, a, b, s(u), 3.1 if u < 21 else 2.8, plain)
    if not plain:
        for u in (-7.5, 3.1, 13.75):
            flute(m, a, b, s(u))
        for u in (-12.8, -2.2, 8.4, 18.9):
            vent(m, a, b, s(u))

    # The curved window.
    curve = arc(24)
    total = sum(math.dist(p, q) for p, q in zip(curve, curve[1:]))
    s0, s1 = total / 2 - 1.75, total / 2 + 1.75
    if plain:
        band(m, span(arc(5), s0, s1), 5.95, 7.7, GLASS, .15)
    else:
        band(m, span(curve, s0, s1), 5.95, 7.7, GLASS, .15)
        for i in range(8):
            x = s0 + (s1 - s0) * i / 7
            w = .08 if i in (0, 7) else .035
            band(m, span(curve, x - w, x + w), 5.95, 7.7, BAR, .3)
        for z, w in ((5.95, .09), (6.53, .035), (7.12, .035), (7.7, .09)):
            band(m, span(curve, s0, s1), z - w, z + w, BAR, .3)

    # Shops on Park Street.
    a, b = front
    for u, v, paint in ((-16.2, -11.6, FRAME), (-10.8, -5.4, FRAME), (-2.8, 3, RED), (3.7, 10, FRAME), (10.7, 16.7, PINK), (18.7, 23.4, FRAME)):
        shop(m, a, b, u - _cx, v - _cx, plain, paint)
    if not plain:  # the narrow doors to the offices, in two of the piers
        for u in (-4.2, 17.7):
            m.panel(along(a, b, u - _cx - .6), along(a, b, u - _cx + .6), .05, 2.9, FRAME, .15)
            m.panel(along(a, b, u - _cx - .4), along(a, b, u - _cx + .4), .1, 2.7, GLASS, .3)
    a, b = west
    s = lambda v: (13.4 - v) * long / (13.4 - b[1])
    for v, w in ((11.7, .55), (-.1, -5), (-5.7, -10.2), (-10.9, -13.2)):
        shop(m, a, b, s(v), s(w), plain)
    # The corner door and its two thick columns.
    mid = total / 2
    band(m, span(curve, mid - 1.3, mid + 1.3), .05, 4.2, SHOP, .15)
    if not plain:
        band(m, span(curve, mid - .06, mid + .06), .05, 3.1, FRAME, .3)
        band(m, span(curve, mid - 1.3, mid + 1.3), 3.1, 3.25, FRAME, .3)
    for x in (mid - 1.85, mid + 1.85):
        p = span(curve, x, x + .01)[0]
        m.taper(p[0], p[1], .55, .55, -1, 4.36, WALL, 6 if plain else 10)

    # The door and windows of the lower block, which face the parking lot.
    a, b = (END, 13.4), (xl(13.4), 13.4)
    for u in (-18.6, -22.1):
        window(m, a, b, END - u, 1.1, plain)
    shop(m, a, b, 4.2, 8.6, plain)
    f = [(*along(a, b, 4.2, 1.1), 2.9), (*along(a, b, 7.4, 1.1), 2.9), (*along(a, b, 7.4, .1), 3.65), (*along(a, b, 4.2, .1), 3.65)]
    m.face(f, PLUM)
    m.face(f[::-1], PLUM)

    # On the roof: the wall between the two halves and the skylights the scan shows.
    if not plain:
        m.box(2, -3.5, .5, 24, TOP - .1, TOP + .25, ROOF)
        for x in (-9, 2, 12.5):
            m.box(x, -5.5, 3, 1.6, TOP - .1, TOP + .45, "a9a8a2", "7f8a90")
