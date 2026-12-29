"""The entrances of the Posey and Webster Street tubes, for the landmarks that stand on them. Real metres from the middle of a tube's
mouth: x along its front, y into the tube, z up from the street. The road comes from -y. It really lies 5 metres below the street at the
mouth. Here it lies `DEEP` below, just above the water that is under all of the map, and the mouth is as high as it really is."""
import math
import numpy as np, shapely as sh

DEEP = 2.7
ROAD, DARK, BLACK, DASH, RAIL = "7f8b93", "56636c", "1d262d", "f2f2ee", "8f9aa0"
TAN, TRIM, TILE, GRILLE, GLASS = "ddbf9b", "efe2ca", "b5563e", "3d5750", "52727b"
STONE, CAP, SALMON, TEAL, LOUVRE, FLAT = "bfc1ba", "d5d6d0", "d08c78", "5d8f88", "93a3a3", "c9c6bc"


def aside(line):
    """The unit vectors to the right of each point of a line, for someone who walks along it."""
    d = np.gradient(line, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    return np.column_stack([d[:, 1], -d[:, 0]])


def road(points, step=8):
    """The points of a ramp's middle, evenly apart, from the mouth up."""
    line = sh.LineString(points)
    return np.array([line.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, max(2, round(line.length / step) + 1))])


def cut(points, half, inside=6):
    """The ground that a ramp takes away, with `inside` metres of the tube."""
    p = road(points)
    r = aside(p) * half
    return [(half, inside), (-half, inside), *map(tuple, (p + r).round(2)), *map(tuple, (p - r)[::-1].round(2))]


def site(west, south, east, north, ground):
    """The outline of a building and the ramp's ground together."""
    return list(sh.box(west, south, east, north).union(sh.Polygon(ground)).exterior.coords)[:-1]


def ramp(m, points, half, ledge, wall, cap, plain, lamps=False):
    """The road down to the mouth between its walls, `half` metres from the middle to a wall, with a raised path of `ledge` metres
    on each side."""
    p = road(points, 24 if plain else 8)
    r = aside(p)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    low = -DEEP * (1 - run / run[-1])

    def at(i, off, z):
        return (*(p[i] + r[i] * off), z)

    def strip(a, b, za, zb, color):
        """Between two lines beside the middle, a to the left of b for someone who looks up from the mouth."""
        for i in range(len(p) - 1):
            m.face([at(i, a, za[i]), at(i, b, zb[i]), at(i + 1, b, zb[i + 1]), at(i + 1, a, za[i + 1])], color)
    kerb = half - ledge
    path = np.minimum(low + .8, .08)
    top = 1 - np.clip((run - run[-1] + 14) / 14, 0, 1) * .9
    strip(-kerb, kerb, low, low, ROAD)
    for s in (-1, 1):
        lines = [(kerb, low, kerb, path, cap), (kerb, path, half, path, cap), (half, path, half, top, wall),
                 (half, top, half + .5, top, cap), (half + .5, top, half + .5, np.full(len(p), -.05), wall)]
        for a, za, b, zb, color in lines:
            if s > 0:
                strip(a, b, za, zb, color)
            else:
                strip(-b, -a, zb, za, color)
    if plain:
        return
    middle = sh.LineString(np.column_stack([p, low]))
    for t in np.arange(4, run[-1] - 3, 9):
        a, b = (np.array(middle.interpolate(u / run[-1], normalized=True).coords[0]) for u in (t, t + 3))
        d = (b - a)[:2] / np.linalg.norm((b - a)[:2])
        n = np.array([d[1], -d[0]]) * .09
        m.face([(*(a[:2] - n), a[2] + .06), (*(a[:2] + n), a[2] + .06), (*(b[:2] + n), b[2] + .06), (*(b[:2] - n), b[2] + .06)], DASH)
    for s in (-1, 1):
        for i in range(len(p) - 1):
            if ledge > 1 and path[i + 1] < -.3:
                m.rod(at(i, s * (kerb + .15), path[i] + .95), at(i + 1, s * (kerb + .15), path[i + 1] + .95), .05, RAIL, 3)
                m.rod(at(i, s * (kerb + .15), path[i]), at(i, s * (kerb + .15), path[i] + .95), .05, RAIL, 3)
        if lamps:
            for i in (1, 5, 9):
                if i < len(p) - 1:
                    m.rod(at(i, s * (half + .25), top[i]), at(i, s * (half + .25), top[i] + 3.2), .11, "3f6156", 4)
                    m.taper(*at(i, s * (half + .25), 0)[:2], .16, .34, top[i] + 3.2, top[i] + 3.9, "f1ead2", 6)


def mouth(m, half, spring, crown, top, side, wall, plain, inside=6):
    """A wall `side` metres to each side of the middle, up to `top`, with an opening that has a round head from `spring` to `crown`,
    and the tube behind it."""
    n = 6 if plain else 14
    arch = [(half * math.cos(t), spring + (crown - spring) * math.sin(t)) for t in np.linspace(math.pi, 0, n + 1)]
    if crown - spring < .1:
        arch = [(-half, crown), (half, crown)]
    for s in (-1, 1):
        a, b = sorted((s * side, s * half))
        m.face([(a, 0, -DEEP), (b, 0, -DEEP), (b, 0, top), (a, 0, top)], wall)
    for (a, h), (b, g) in zip(arch, arch[1:]):
        m.face([(a, 0, h), (b, 0, g), (b, 0, top), (a, 0, top)], wall)
        m.face([(a, 0, h), (a, inside, h), (b, inside, g), (b, 0, g)], DARK)
    for s in (-1, 1):
        q = [(s * half, 0, -DEEP), (s * half, inside, -DEEP), (s * half, inside, arch[0][1]), (s * half, 0, arch[0][1])]
        m.face(q if s < 0 else q[::-1], DARK)
    m.face([(-half, 0, -DEEP), (half, 0, -DEEP), (half, inside, -DEEP), (-half, inside, -DEEP)], DARK)
    m.face([(-half, inside, -DEEP), (half, inside, -DEEP), *((x, inside, h) for x, h in arch[::-1])], BLACK)


def posey(m, plain):
    """The building over either end of the Posey Tube: two towers with long tiled roofs, and between them a tall arched window
    with an open court behind it."""
    mouth(m, 4.3, -.2, 2.1, 6.4, 8.5, TAN, plain)
    # The front part, which the road runs under.
    m.prism([(-8.5, .02), (8.5, .02), (8.5, 4.4), (-8.5, 4.4)], 3, 6.4, TAN, FLAT)
    for s in (-1, 1):
        a, b = sorted((s * 8.5, s * 4.4))
        m.prism([(a, .02), (b, .02), (b, 4.4), (a, 4.4)], -.1, 3, TAN)
        m.box(s * 5.8, 12.2, 5.3, 16.2, 0, 20, TAN)
        m.hip(s * 5.8, 12.2, 5.3, 16.2, 20, 22.2, TILE, .25)
        m.box(s * 9.95, 12.2, 3.1, 15.6, 0, 10.4, TAN, FLAT)
        m.box(s * 9.85, 12.2, 3.4, 8.6, 0, 12.4, TAN, FLAT)
    m.box(0, 12.2, 6.4, 16, 0, 8, TAN, FLAT)
    # The two screens, front and back, with the sky through their windows.
    for y in (4.6, 19.8):
        m.box(0, y, 6.4, .8, 8, 9, TAN)
        m.box(0, y, 6.4, .8, 16.6, 18.6, TAN)
        for s in (-1, 1):
            m.box(s * 2.95, y, .5, .8, 9, 16.6, TAN)
    m.box(0, 12.2, 6.4, 1.6, 8, 12.4, TAN, FLAT)
    if plain:
        return
    glass = [(-2.7, 9), (2.7, 9), *((2.7 * math.cos(t), 14.6 + 2 * math.sin(t)) for t in np.linspace(0, math.pi, 9))]
    for y, turn in ((4.35, 1), (20.05, -1)):
        m.face([(x * turn, y, h) for x, h in glass], GLASS)
        for x in (-1.6, -.55, .55, 1.6):
            m.box(x, y - .06 * turn, .14, .1, 9, 16.2, TRIM)
        for h in (11, 13):
            m.box(0, y - .06 * turn, 5.4, .1, h, h + .14, TRIM)
        # The corners over the round head.
        for s in (-1, 1):
            arc = [(s * 2.7 * math.cos(t), 14.6 + 2 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 5)]
            for q in zip(arc, arc[1:]):
                p = [(q[0][0], q[0][1]), (s * 2.7, 16.6), (q[1][0], q[1][1])]
                a = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0])
                p = p if a * turn > 0 else p[::-1]
                if abs(a) > 1e-6:
                    m.face([(x, y - .12 * turn, h) for x, h in p], TAN)
    # Bands of pale tile along the parapets.
    m.box(0, 4.3, 17.4, .3, 6.4, 7.1, TRIM)
    m.box(0, .1, 17.3, .5, 6.2, 7, TRIM)
    m.box(0, .02, 17.2, .3, 2.7, 2.95, TRIM)
    for x in (-4.1, 0, 4.1):
        m.panel((x - .95, 0), (x + .95, 0), 3.2, 5.8, GLASS, .1, .5)
        m.panel((x - .06, 0), (x + .06, 0), 3.2, 5.7, TRIM, .16)
    for s in (-1, 1):
        m.panel((s * 7.2 - .45, 0), (s * 7.2 + .45, 0), 3.5, 5.5, GLASS, .1)
        for x in (4.4, 5.8, 7.2):
            m.panel((s * x - .4, 4.1), (s * x + .4, 4.1), 15.8, 19, TRIM, .12)
        m.panel((s * 5.8 - .22, 4.1), (s * 5.8 + .22, 4.1), 10.6, 13, GRILLE, .12)
        out = s * 11.55
        ends = (lambda y: ((out, y - .75), (out, y + .75))) if s > 0 else (lambda y: ((out, y + .75), (out, y - .75)))
        for y in (9.4, 12.2, 15):
            m.panel(*ends(y), 1.6, 10.6, GRILLE, .12, .5)
        for y in (6.3, 18.1):
            m.panel(*ends(y), 1.6, 8.8, GRILLE, .12, .5)
        m.box(s * 9.95, 4.4, 3.2, .3, 9.7, 10.5, TRIM)
        m.box(s * 9.95, 20, 3.2, .3, 9.7, 10.5, TRIM)
        m.box(s * 11.5, 12.2, .3, 8.8, 11.6, 12.5, TRIM)
        b, a = (s * 5.8 + .22, 20.3), (s * 5.8 - .22, 20.3)
        for x in (4.4, 5.8, 7.2):
            m.panel((s * x + .4, 20.3), (s * x - .4, 20.3), 15.8, 19, TRIM, .12)
        m.panel(b, a, 10.6, 13, GRILLE, .12)


def lid(m, plain):
    """The mouth of either end of the Webster Street Tube: a flat concrete beam over the road."""
    mouth(m, 4.6, 1, 1, 2, 6.6, STONE, plain)
    m.prism([(-6.6, .02), (6.6, .02), (6.6, 1), (-6.6, 1)], .9, 2, STONE, CAP)
    m.prism([(-6.6, 1), (6.6, 1), (6.6, 6.2), (-6.6, 6.2)], -.05, .25, STONE, CAP)
    if not plain:
        m.box(0, -.12, 3.2, .16, 1.15, 1.75, "e3b93c")


def fans(m, x, y, turn, plain):
    """The tube's ventilation building, by its middle: wide louvres along both sides and a taller part from front to back."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))

    def p(u, v):
        return x + u * c - v * s, y + u * s + v * c

    def box(u, v, wide, deep, low, high, color, top=None):
        m.box(*p(u, v), wide, deep, low, high, color, top, turn)
    box(0, 0, 23, 23.2, 0, 8.5, SALMON, FLAT)
    box(0, 0, 10, 24.2, 0, 11.6, TEAL, FLAT)
    if plain:
        return
    for k in (-1, 1):
        front = (p(-4.5 * k, 12.1 * k), p(4.5 * k, 12.1 * k))[::1 if k < 0 else 1]
        front = (p(-4.5, -12.1), p(4.5, -12.1)) if k < 0 else (p(4.5, 12.1), p(-4.5, 12.1))
        m.panel(*front, .8, 11, LOUVRE, .1)
        for h in np.arange(1.6, 11, 1):
            m.panel(*front, h, h + .22, "5f7074", .16)
        side = (p(11.5, -10), p(11.5, 10)) if k > 0 else (p(-11.5, 10), p(-11.5, -10))
        m.panel(*side, 3.2, 7.6, TEAL, .08)
        wide = (p(11.5, -9.6), p(11.5, 9.6)) if k > 0 else (p(-11.5, 9.6), p(-11.5, -9.6))
        m.panel(*wide, 3.6, 7.2, LOUVRE, .14)
        for h in np.arange(4.1, 7.2, .7):
            m.panel(*wide, h, h + .18, "5f7074", .2)
        box(k * 8.25, 0, 6.6, 23.4, 8.3, 8.8, TEAL, FLAT)
    for u in (-2, 2):
        for v in (-2.2, 2.2):
            m.taper(*p(u, v), 1.2, 1.2, 11.6, 12.4, LOUVRE, 10, 0, GRILLE)
