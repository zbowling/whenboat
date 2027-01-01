"""The Wells Fargo bank: one long low storey in tan-brown panels under a wide brown metal roof with raised seams,
which slopes up on all sides to a crest around a sunken white flat roof. Tall narrow windows on the right half of the front, plain
grooved panels on the left half, a red sign over the side door, and an open porch on posts at the right end. The front is at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.249984, 37.758208)
TURN = 146.4
SITE = [(-15.9, 12.3), (16.3, 12.3), (16.3, 9.3), (19.5, 9.3), (19.5, -12.3), (-19.5, -12.3), (-19.5, 9.2), (-15.9, 9.2)]
MACHINES = [(-11.7, 8.5, 1.5, 0.8, 3.4, 4.5), (-10.9, 0.9, 1.8, 1.7, 4.5, 5.5), (-0.9, 1.7, 2.1, 1.8, 4.5, 5.5), (6.7, 3.0, 0.8, 1.1, 4.5, 5.7), (1.1, -2.2, 1.9, 1.9, 4.5, 5.5), (9.2, 0.8, 1.7, 2.1, 4.5, 5.5)]
OUTLINE = [(-14.4, 10.8), (-14.4, 7.7), (-18.0, 7.7), (-18.0, -10.8), (18.0, -10.8), (18.0, 7.8), (14.8, 7.8), (14.8, 10.8)]

WALL, GROOVE, FRAME, DOOR = "b9a68f", "8f7e6b", "75665a", "a79681"
METAL, SEAM, FASCIA, FLAT = "8f7b73", "b3a198", "5f514b", "dfdfdf"
RED, POST, FLOOR = "c8403a", "a08e7a", "c2bbb0"

SOFFIT, EAVES, CREST, DECK = 3.45, 3.75, 5.75, 4.5  # from the scan
RUN = 3.3  # how far the metal slope reaches in from the eaves
W, E, S, N, PORCH = -17.5, 17.5, -10.3, 10.3, 11  # the walls stand back under the eaves; the porch is from PORCH to E


def inset(d, z):
    """The roof's outline moved in by d, for its square corners."""
    ring = []
    for k, p in enumerate(OUTLINE):
        q, r = OUTLINE[k - 1], OUTLINE[(k + 1) % len(OUTLINE)]
        x, y = p
        for a, b in ((q, p), (p, r)):
            n = math.dist(a, b)
            x, y = x - (b[1] - a[1]) / n * d, y + (b[0] - a[0]) / n * d
        ring.append((x, y, z))
    return ring


def seams(m):
    """Raised seams up each slope, and along each hip."""
    low, high = inset(0, EAVES), inset(RUN, CREST)
    up = math.hypot(RUN, CREST - EAVES)
    for k in range(len(low)):
        j = (k + 1) % len(low)
        a, b, c, d = low[k], low[j], high[j], high[k]
        n = math.dist(a, b)
        u = ((b[0] - a[0]) / n, (b[1] - a[1]) / n)
        t0 = (d[0] - a[0]) * u[0] + (d[1] - a[1]) * u[1]  # where the crest starts and ends along this side
        t1 = (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1]
        inward = (-u[1], u[0])
        lift = (-inward[0] * (CREST - EAVES) / up * .16, -inward[1] * (CREST - EAVES) / up * .16, RUN / up * .16)
        count = round(n / .9)
        for i in range(math.floor(min(0, t0) / n * count) + 1, math.ceil(max(n, t1) / n * count)):
            s = n * i / count
            # A seam ends at the hips, and in an inner corner it starts at the valley.
            f0, f1 = 0, .95
            for end, sign in ((t0, s), (n - t1, n - s)):
                if end > 0:
                    f1 = min(f1, sign / end)
                elif sign < 0:
                    f0 = max(f0, sign / end)
            if f1 - f0 < .12:
                continue
            p = lambda w, f: (a[0] + u[0] * (s + w) + inward[0] * RUN * f + lift[0], a[1] + u[1] * (s + w) + inward[1] * RUN * f + lift[1],
                              EAVES + (CREST - EAVES) * f + lift[2])
            m.face([p(-.08, f0), p(.08, f0), p(.08, f1), p(-.08, f1)], SEAM)
        if t0 > 0:
            m.rod(low[k], high[k], .16, SEAM, 4)


def roof(m, plain):
    for part in ((2, 3, 4, 5), (0, 1, 6, 7)):  # the outline has inner corners, so its flats are two rectangles
        soffit, deck = inset(0, SOFFIT), inset(RUN + .3, DECK)
        m.face([soffit[k] for k in part[::-1]], FASCIA)
        m.face([deck[k] for k in part], FLAT)
    m.loft(inset(0, SOFFIT), inset(0, EAVES), FASCIA)
    m.loft(inset(0, EAVES), inset(RUN, CREST), METAL)
    m.loft(inset(RUN, CREST), inset(RUN + .25, CREST), FASCIA)
    m.loft(inset(RUN + .25, CREST), inset(RUN + .3, DECK), FLAT)
    if not plain:
        seams(m)


def front(m, plain):
    w = Wall(m, (W, S), (PORCH, S))
    at = lambda x: x - W
    glass = {"frame": FRAME}
    for x in (-4.1, -1, 2.35, 5.7, 9.05):
        w.windows(glass, at(x - .65), at(x + .65), 1, 3.15, plain)
    w.flat(at(-6.4), at(-4.95), .4, 2.95, DOOR if plain else FRAME)
    if not plain:
        w.flat(at(-6.22), at(-5.13), .5, 2.8, DOOR, 2)
        w.block(at(-6.8), at(-3.2), -1, .4, 1.4, FLOOR)  # the landing at the side door
        for x in [-17.1 + 1.33 * k for k in range(8)]:
            w.flat(at(x - .08), at(x + .08), .3, 3.4, GROOVE)
        for x in (.68, 4.03, 7.38, 10.5):  # narrow slots between the windows
            for d in (-.25, .25) if x < 10 else (0,):
                w.flat(at(x + d - .08), at(x + d + .08), .3, 3.4, GROOVE)
    # The sign's letters are too small for the map, so it is a red band.
    w.block(at(-6.7), at(-3.1), 2.98 if plain else 3, 3.42, .62, RED)


def left(m, plain):
    w = Wall(m, (W, 7.2), (W, S))
    at = lambda y: 7.2 - y
    w.flat(at(-4.1), at(-5.3), .1, 2.6, FRAME)
    w.windows({"frame": FRAME}, at(-1.5), at(-2.7), 1, 3.15, plain)
    if not plain:
        for y in (6, 4.7, 3.4, 2.1, .8, -.5, -3.4, -6.4, -7.7, -9):
            w.flat(at(y) - .08, at(y) + .08, .3, 3.4, GROOVE)


def porch(m, plain):
    """Open on three sides. Its depth and posts are from photos at a slant, and its inner wall is mostly a guess."""
    m.box((PORCH + E) / 2, (S + 7.3) / 2, E - PORCH, 7.3 - S, -1, .4, FLOOR)
    w = Wall(m, (PORCH, S), (PORCH, 7.3))
    w.shop({"frame": FRAME, "n": 4, "base": .2, "door": [1, 2]}, 5.5, 11.5, .4, 3.1, plain)
    if not plain:
        for s in [.8 + .75 * k for k in range(6)] + [12.3 + .75 * k for k in range(6)]:
            w.block(s - .1, s + .1, .4, SOFFIT, .35, POST)
    for x, y in [(14.2, S + .25)] + [(E - .25, S + .25 + 4.28 * k) for k in range(5)] + [(14.1, N - .2)]:
        m.box(x, y, .4, .4, .4 if x > 15 or y < 0 else -1, SOFFIT, POST)


def draw(m, plain):
    # No photo shows the back, so it stays plain.
    m.prism([(PORCH, S), (PORCH, N), (-13.9, N), (-13.9, 7.2), (W, 7.2), (W, S)], -1, SOFFIT, WALL)
    roof(m, plain)
    front(m, plain)
    left(m, plain)
    porch(m, plain)
