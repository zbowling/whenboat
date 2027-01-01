"""Cinema Grill block: a cream and ochre stucco building beside the Alameda Theatre. Know it by the round corner with three silver strips, the red
CINEMA GRILL letters on the canopy under it, the paired piers with silver caps, and five pointed silver bay windows with fins on
Central Avenue. The front on Central Avenue is at -y and the side on Oak Street at -x."""
import math
from landmarks.kit import Wall

PLACE = (-122.243707, 37.764861)
TURN = 331.6
SITE = [(-23.4, -17), (-26.2, -14), (-26.2, 11.1), (14.2, 11.1), (14.1, 16.8), (22.8, 16.8), (22.9, 11), (25.6, 11), (25.6, -14.5), (23.5, -17)]
MACHINES = [(19.1, -9.5, 2.3, 2.5, 16.1, 17.8), (15.6, -9.6, 1.6, 2.0, 16.1, 17.8), (12.7, -8.9, 1.1, 2.2, 16.1, 17.4), (20.5, -5.0, 1.4, 1.1, 16.1, 17.3), (10.3, -9.4, 2.1, 2.5, 16.1, 17.8), (18.3, -5.0, 1.4, 0.9, 16.1, 17.2), (7.5, -9.4, 2.2, 2.5, 16.1, 17.8), (18.3, -3.3, 1.1, 1.1, 16.1, 17.3), (5.1, -9.6, 1.1, 2.2, 16.1, 17.1), (20.3, -0.3, 2.0, 2.5, 16.1, 18.1), (3.1, -9.5, 1.6, 2.2, 16.1, 17.8), (5.1, -7.2, 1.2, 1.8, 16.1, 17.2), (-1.9, -9.4, 1.4, 2.2, 16.1, 17.8), (20.9, 2.4, 0.9, 1.1, 16.1, 17.1), (-5.5, -9.8, 2.3, 1.8, 16.1, 17.8), (21.0, 5.0, 1.1, 2.7, 16.1, 17.2), (17.8, 5.9, 1.6, 2.9, 16.1, 16.9), (-6.1, -5.6, 2.3, 4.2, 16.1, 17.5), (11.1, 4.8, 5.1, 5.6, 16.1, 17.4), (19.3, 11.3, 0.7, 2.0, 16.1, 17.2), (-6.7, -0.7, 1.8, 1.6, 16.1, 17.9), (-6.8, 3.2, 2.3, 2.2, 16.1, 17.9)]
OUTLINE = [(-22.7, -15.3), (-24.5, -13.3), (-24.5, 9.4), (15.9, 9.4), (15.8, 15.1), (21.1, 15.1), (21.2, 9.3), (23.9, 9.3), (23.9, -13.9), (22.7, -15.3)]

CREAM, TAN, OCHRE, STONE, ROOF = "e6d6b4", "dcb789", "d3a05e", "989082", "eaeaea"
SILVER, RIBBED, GREEN, TILE, RED, DOOR = "bcc4cb", "a9b0b7", "9fb8a5", "a3b5a2", "c9455a", "d3bb92"
GLASS, SHOP = "19455e", "19394e"

W, E, S, N, R = -24.3, 24.1, -15, 9.6, 3.2  # the walls, and the round corner's radius
CUT = 2.4  # the slanted corner beside the theatre
TOP, FLAT = 17, 16.1
# Strokes between the points of a grid three wide and three tall, numbered from the lower left.
LETTERS = {"C": "06 68 02", "I": "17", "N": "06 28 62", "E": "06 68 34 02", "M": "06 28 64 48", "A": "06 28 68 35", "G": "06 68 02 25 45",
           "R": "06 68 85 35 42", "L": "06 02"}


def arc(r, z, n, a=180, b=270):
    """Points around the round corner, from Oak Street to Central Avenue."""
    t = [math.radians(a + (b - a) * k / n) for k in range(n + 1)]
    return [(W + R + r * math.cos(u), S + R + r * math.sin(u), z) for u in t]


def skin(m, r, low, high, color, n, a=180, b=270, r1=None):
    """A strip of the round corner."""
    p, q = arc(r, low, n, a, b), arc(r1 or r, high, n, a, b)
    for k in range(n):
        m.face([p[k], p[k + 1], q[k + 1], q[k]], color)


def inset(p, d):
    """An outline moved inward."""
    out = []
    for i in range(len(p)):
        (ax, ay), (bx, by), (cx, cy) = p[i - 1], p[i], p[(i + 1) % len(p)]
        u, v = math.hypot(bx - ax, by - ay), math.hypot(cx - bx, cy - by)
        n, k = ((ay - by) / u, (bx - ax) / u), ((by - cy) / v, (cx - bx) / v)
        s = d / (1 + n[0] * k[0] + n[1] * k[1])
        out.append((bx + (n[0] + k[0]) * s, by + (n[1] + k[1]) * s))
    return out


def glazing(w, x0, x1, z0, z1, across, bars, plain, glass=GLASS):
    """A silver frame, its glass, and bars: `across` panes wide, and level bars at the heights in `bars`."""
    if plain:
        return w.flat(x0, x1, z0, z1, glass)
    w.flat(x0, x1, z0, z1, SILVER)
    w.flat(x0 + .12, x1 - .12, z0 + .12, z1 - .12, glass, 2)
    for k in range(1, across):
        x = x0 + (x1 - x0) * k / across
        w.flat(x - .05, x + .05, z0, z1, SILVER, 3)
    for z in bars:
        w.flat(x0, x1, z - .05, z + .05, SILVER, 3)


def slab(m, w, x0, x1, z0, z1, out, color):
    """A box standing out from a wall, without the side that nobody sees."""
    ring = lambda z: [w.at(x, z, o) for x, o in ((x0, -.05), (x0, out), (x1, out), (x1, -.05))]
    p, q = ring(z0), ring(z1)
    for k in range(3):
        m.face([p[k], p[k + 1], q[k + 1], q[k]], color)
    m.face(q, color)
    m.face(p[::-1], color)


def pair(m, w, x0, x1, plain):
    """Two piers with silver caps and a silver strip in the slot between them."""
    wide = (x1 - x0 - .35) / 2
    if plain:
        slab(m, w, x0, x1, -1, 15.7, .55, CREAM)
        return slab(m, w, x0, x1, 15.7, TOP + .25, .7, SILVER)
    w.flat(x0 + wide, x1 - wide, 6.3, 15.7, SILVER, 2)
    for a in (x0, x1 - wide):
        pier(m, w, a, a + wide)


def pier(m, w, a, b, cap=15.7):
    slab(m, w, a, b, 1.15, cap, .55, CREAM)
    slab(m, w, a, b, -1, 1.15, .7, STONE)
    slab(m, w, a, b, cap, TOP + .25, .7, SILVER)


def blind(m, w, x0, x1, n, plain):
    """The blind wall over the windows: an ochre band, and tan panels between n pilasters with silver caps."""
    w.flat(x0, x1, 7.1, 8.5, OCHRE)
    w.flat(x0, x1, 8.5, 15.7, TAN)
    if plain:
        return
    slab(m, w, x0, x1, 8.45, 8.7, .32, CREAM)
    slab(m, w, x0, x1, 15.6, 15.85, .32, CREAM)
    for k in range(1, n + 1):
        x = x0 + (x1 - x0) * k / (n + 1)
        slab(m, w, x - .33, x + .33, 8.7, 14.7, .34, CREAM)
        slab(m, w, x - .33, x + .33, 14.7, 16.3, .5, SILVER)


def canopy(m, w, x0, x1):
    slab(m, w, x0, x1, 3.45, 3.72, 1.3, GREEN)


def prow(m, w, x0, x1, plain):
    """A bay window that comes to a point, with a fin down its middle."""
    x, low, high = (x0 + x1) / 2, 8, 15.4
    foot = [(x0, -.05), (x0, .3), (x, 1), (x1, .3), (x1, -.05)]
    # Seen from outside the left end comes first, so the ring runs the right way round from above.
    ring = lambda z, lean=0: [w.at(u, z - (lean if 0 < k < 4 and k != 2 else 0), o) for k, (u, o) in enumerate(foot)]
    m.loft(ring(low), ring(high), SILVER)
    m.face(ring(high), SILVER)
    m.face(ring(low)[::-1], SILVER)
    for (a, p), (b, q) in ((foot[1], foot[2]), (foot[2], foot[3])):
        at = lambda t: w.at(a + (b - a) * t, 0, p + (q - p) * t)[:2]
        m.panel(at(.14), at(.94) if b == x else at(.86), low + .85, high - .5, GLASS, .15)
        if plain:
            continue
        m.panel(at(.47), at(.52), low + .85, high - .5, SILVER, .3)
        for z in (10.9, 11.3, 14.1):
            m.panel(at(.14), at(.86), z - .05, z + .05, SILVER, .3)
    if not plain:
        m.loft(*[[w.at(x - .08, z, 1.2), w.at(x + .08, z, 1.2), w.at(x + .08, z, 0), w.at(x - .08, z, 0)] for z in (7.6, TOP + .3)], SILVER)
        m.face([w.at(x - .08, TOP + .3, 1.2), w.at(x + .08, TOP + .3, 1.2), w.at(x + .08, TOP + .3, 0), w.at(x - .08, TOP + .3, 0)], SILVER)


def corner(m, plain):
    """The round corner over the restaurant's door."""
    n = 4 if plain else 8
    skin(m, R + .15, 7.1, 8.5, OCHRE, n)
    skin(m, R + .15, 8.5, 15.9, TAN, n)
    skin(m, R + .15, 4.4, 7, GLASS if plain else SILVER, n)
    skin(m, R + .15, .1, 3.45, SHOP if plain else SILVER, n)
    a, b = R, R + 1.25  # the canopy
    skin(m, b, 3.45, 3.72, GREEN, n)
    skin(m, b, 3.72, 3.73, GREEN, n, r1=a)
    p, q = arc(a, 3.45, n), arc(b, 3.45, n)
    for k in range(n):
        m.face([p[k], p[k + 1], q[k + 1], q[k]], GREEN)
    if plain:
        return skin(m, R + 1.1, 4, 4.7, RED, n)
    skin(m, R + .3, 4.5, 6.9, GLASS, n)
    skin(m, R + .3, .25, 3.35, SHOP, n)
    skin(m, R + .32, 8.45, 8.7, CREAM, n)
    skin(m, R + .32, 15.75, 16, CREAM, n)
    for z in (5.1, 5.7, 6.3):
        skin(m, R + .45, z - .05, z + .05, SILVER, n)
    skin(m, R + .45, 2.45, 2.57, SILVER, n)
    for t in (210, 240):
        skin(m, R + .45, 4.4, 7, SILVER, 1, t - 1, t + 1)
    for t in (214, 236):  # the door's posts
        skin(m, R + .45, .1, 3.45, SILVER, 1, t - 1.4, t + 1.4)
    for t in (202.5, 225, 247.5):  # silver strips, folded to an edge
        a, b = arc(R + .1, 8.5, 2, t - 5, t + 5), arc(R + .1, 16.4, 2, t - 5, t + 5)
        out = lambda p: (W + R + (p[0] - W - R) * 1.14, S + R + (p[1] - S - R) * 1.14, p[2])
        a[1], b[1] = out(a[1]), out(b[1])
        m.loft(a, b, SILVER)
        m.face(b, SILVER)
    r, wide, thick, high = R + 1.1, 6.9, .16, .9  # CINEMA GRILL stands on the canopy's edge

    def spot(u, v):
        t = math.radians(225) + (u - wide / 2) / r
        return W + R + r * math.cos(t), S + R + r * math.sin(t), 3.8 + v
    room = {"M": 1.35, "I": .5, " ": .5}
    text = "CINEMA GRILL"
    unit, x = wide / sum(room.get(c, 1) for c in text), 0
    for c in text:
        broad = max(0, unit * room.get(c, 1) - thick - .13)
        left = x + (unit * room.get(c, 1) - broad) / 2
        for stroke in LETTERS.get(c, "").split():
            (a, b), (d, e) = ((int(s) % 3 / 2, int(s) // 3 / 2) for s in stroke)
            a, b, d, e = left + a * broad, b * high, left + d * broad, e * high
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * thick / 2, (e - b) / long * thick / 2
            m.face([spot(*q) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], RED)
        x += unit * room.get(c, 1)


def draw(m, plain):
    n = 4 if plain else 8
    plan = [p[:2] for p in arc(R, 0, n)] + [(E - CUT, S), (E, S + CUT), (E, 9.5), (21.3, 9.5), (21.3, 15.2), (15.7, 15.2), (15.7, 9.5), (W, N)]
    if plain:
        m.prism(plan, -1, TOP, CREAM, ROOF)
    else:
        m.prism(plan, -1, FLAT, CREAM, ROOF)
        rim = inset(plan, .35)
        at = lambda p, z: [(*q, z) for q in p]
        m.loft(at(plan, FLAT), at(plan, TOP), CREAM)
        m.loft(at(plan, TOP), at(rim, TOP), CREAM)
        m.loft(at(rim, TOP), at(rim, FLAT), CREAM)
    # The narrow glass link behind the slanted corner lies inside the theatre's lot on the map, so it is left out.
    oak, central = Wall(m, (W, N), (W, S + R)), Wall(m, (W + R, S), (E - CUT, S))
    corner(m, plain)

    # Oak Street: the delivery door, then the side entrance and a shop window.
    for a, b in ((.2, 2.25), (6.9, 9.15), (19.45, 21.5)):
        pair(m, oak, a, b, plain)
    for a, b, k, across in ((2.25, 6.9, 1, 3), (9.15, 19.45, 3, 8)):
        blind(m, oak, a, b, k, plain)
        glazing(oak, a, b, 4.6, 7.1, across, [5.25, 5.85, 6.45], plain)
        oak.flat(a, b, 3.45, 4.6, RIBBED)
    oak.flat(2.4, 5.1, 0, 3.3, DOOR)
    if not plain:
        for k in range(1, 6):
            oak.flat(2.4, 5.1, k * .55 - .05, k * .55 + .05, CREAM, 2)
        canopy(m, oak, 8.5, 20)
        oak.flat(14.6, 19.4, 0, .75, TILE)
    glazing(oak, 9.3, 14.3, .05, 3.4, 6, [2.45], plain, SHOP)
    glazing(oak, 14.6, 19.4, .75, 3.4, 3, [2.5], plain, SHOP)

    # Central Avenue: a blind bay, then five bays with pointed windows.
    first, step, pillar = 15.1, 5.56, 1.1
    pair(m, central, .2, 2.15, plain)
    pair(m, central, 13, first, plain)
    blind(m, central, 2.15, 13, 3, plain)
    glazing(central, 2.15, 13, 4.6, 7.1, 8, [5.25, 5.85, 6.45], plain)
    central.flat(2.15, 13, 3.45, 4.6, RIBBED)
    glazing(central, 2.15, 13, .2, 3.4, 9, [1.9, 2.75], plain, SHOP)
    if not plain:
        canopy(m, central, 1.2, 13.6)
    for k in range(5):
        a, b = first + step * k, first + step * (k + 1) - pillar
        middle = (a + b) / 2
        central.flat(a, b, 7.1, 7.9, OCHRE)
        central.flat(a, b, 7.9, 16.2, TAN)
        prow(m, central, middle - 2, middle + 2, plain)
        glazing(central, a, b, 4.6, 7.1, 4, [5.25, 5.85, 6.45], plain)
        central.flat(a, b, 3.45, 4.6, RIBBED)
        last = k == 4
        end = b + pillar - (.2 if last else 0)
        glazing(central, a, b, .7 if last else .05, 3.4, 4, [2.5], plain, SHOP)
        if plain:
            slab(m, central, b, b + pillar, -1, 16.3, .55, CREAM)
            continue
        central.flat(middle - .06, middle + .06, 4.1, 7.6, SILVER, 4)
        if last:
            central.flat(a, b, 0, .7, TILE)
        canopy(m, central, a - .25, b + .3)
        slab(m, central, b, end, 1.15, 15.6, .55, CREAM)
        slab(m, central, b, end, -1, 1.15, .7, STONE)
        slab(m, central, b, end, 15.6, 16.6, .7, SILVER)
    if not plain:  # the small sign over the second door
        x = first + step * 3 + 2.9
        slab(m, central, x - .15, x + .15, 2.5, 3.3, 1.9, "efe6dc")

    # The slanted corner: one tall window over a silver cap.
    cut = Wall(m, (E - CUT, S), (E, S + CUT))
    cut.flat(.35, cut.long - .3, 7.6, 8.7, OCHRE)
    cut.flat(.7, cut.long - .6, 8.7, 15.6, SILVER)
    cut.flat(1.1, cut.long - 1, 9.2, 15.2, GLASS, 2)
    if not plain:
        for z in (11.2, 13.2):
            cut.flat(1.1, cut.long - 1, z - .05, z + .05, SILVER, 3)
        slab(m, cut, .35, cut.long - .05, 1.15, 6.6, .35, CREAM)
        slab(m, cut, .35, cut.long - .05, 6.6, 7.6, .5, SILVER)
        slab(m, cut, .35, cut.long - .05, -1, 1.15, .5, STONE)
    # No photo shows the back or the side against the theatre, and both are built against, so they stay plain.
