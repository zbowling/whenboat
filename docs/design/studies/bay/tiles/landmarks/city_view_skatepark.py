"""Alameda's City View Skatepark: a deep square bowl beside a half-round one, a long curved wall, a pyramid with two rails, banks and
low walls, and a white shelter. The skating floor is level with the street and the decks are raised around it. The lawn is cut out
under it all. Shapes and heights are from the laser scan. x is east and y is north."""
import math
import numpy as np, shapely as sh
import frame as f

PLACE = (-122.30705, 37.78937)
TURN = 0
SITE = [(-17.8, -9), (-16.5, -14.5), (-13.8, -18.5), (-12.6, -23), (18.5, -23), (23.4, -18.5), (23.4, 22), (19.4, 27.5), (11, 32.5), (-15, 32.5), (-17.8, 28)]

# The lawn is cut out under the park, up to the foot of its banks.
OWN_GROUND = [(-12, -22.3), (19.7, -22.3), (22.9, -18.4), (22.9, 21.6), (19.4, 22.4), (18.5, 26.7), (10.8, 31.8), (-14.8, 31.8), (-17.2, 27.6), (-17.2, -8.9), (-16, -14.1), (-13.2, -17.7)]
FLOOR, BOWL, DECK = .2, .05, 1.6  # the main floor, the square bowl's floor, and the decks
CEMENT, PALE, PATCH, BLUE, SMOOTH = "cdc8b9", "dcd8cb", "eceae3", "a9bccb", "c3beae"
COPING, KERB, EARTH, STRAW, POST, SEAT = "5a6470", "e2dfd6", "c8ab84", "d8d3a4", "f0eeea", "3d6ea3"
WALLS = [  # the tops of the curved walls (x, y, height), the floor to the left
    [(18.2, 20.1, 1.5), (13, 20.2, 1.5), (9, 20.3, 1.5), (6.6, 20.1, 1.5), (4.8, 19.3, 1.6), (3.4, 17.9, 1.5), (2.5, 16.2, 1.2), (1.9, 14.4, 1.05), (1.6, 12.8, 1.05),
     (1.8, 11.3, 1.15), (2.4, 9.9, 1.25), (2.5, 8.7, 1.4), (1.9, 7.7, 1.45), (.9, 7.4, 1.45), (-.2, 7.9, 1.45), (-1.4, 9, 1.45), (-2.8, 10.1, 1.45), (-4.4, 10.8, 1.5),
     (-6.2, 11, 1.5), (-8, 11, 1.5), (-9.4, 10.6, 1.5), (-10.2, 9.7, 1.5), (-10.4, 8.4, 1.5), (-10.3, 7.2, 1.5), (-9.6, 6.1, 1.5), (-8.4, 5.3, 1.45)],
    [(-11.7, -4.6, 1.5), (-11.7, -8, 1.5), (-11.7, -11, 1.3), (-11.7, -13, .95), (-11.4, -14.4, .85), (-10.5, -15.4, .85), (-9.3, -15.9, .8), (-7, -16, .7)],
    [(12.2, -16.5, 1.4), (13.3, -16.1, 1.4), (14.2, -15.3, 1.4), (14.7, -14.2, 1.4), (14.9, -13, 1.4), (14.9, -11.9, 1.3)]]
POOL = [(-9.6, 14.2, 1.6), (-9, 12.9, 1.55), (-7.8, 12.3, 1.5), (-5, 12.2, 1.5), (-2.2, 12.2, 1.4), (-.8, 12.5, 1.2), (.1, 13.4, 1.05), (.6, 15, 1.05), (1, 17, 1.25), (1.3, 19, 1.6),
        (1.1, 20.4, 1.6), (.1, 21.3, 1.6), (-2, 21.5, 1.6), (-5, 21.5, 1.6), (-8, 21.4, 1.6), (-9.3, 20.8, 1.6), (-9.9, 19.4, 1.6), (-9.9, 17, 1.6)]
BACK = [(-8.3, -2.6), (-11.7, -2.6), (-11.6, 0), (-14, 3.5), (-14, 12.5), (-15.8, 14), (-15.8, 23.4), (-7.5, 23.6), (-7.3, 22.3), (18.2, 22.2)]  # the decks' far edge
CREST = [(18.2, 22.2, 1.3), (16, 26, 1.1), (10, 30.5, 1.2), (-14, 30.5, 1.4), (-16.3, 27, 1.4), (-16.3, -8, 1.4), (-15.2, -13, .8), (-12.2, -16.7, .5)]  # the bank of earth
FOOT = [(19.6, 22.6), (18.8, 27), (10.9, 32.2), (-14.9, 32.2), (-17.6, 27.8), (-17.6, -9), (-16.3, -14.3), (-13.4, -18)]


def smooth(line, ring=False, k=3):
    """The same line with `k` points for each, on a curve through them all."""
    p = np.array(line, "f8")
    q = np.vstack([p[-1:], p, p[:2]]) if ring else np.vstack([p[:1], p, p[-1:]])
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for t in np.arange(k) / k:
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out if ring else [*out, tuple(p[-1])]


def tread(m, area, height, color):
    """The top of any area, `height` a number or a function of x and y."""
    import mapbox_earcut
    for q in sh.get_parts(area):
        rings = [np.asarray(r.coords)[:-1, :2] for r in (q.exterior, *q.interiors)]
        v = np.concatenate(rings)
        for t in v[mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))].reshape(-1, 3, 2):
            a, b = t[1] - t[0], t[2] - t[0]
            t = t if a[0] * b[1] - a[1] * b[0] > 0 else t[::-1]
            m.face([(x, y, height(x, y) if callable(height) else height) for x, y in t], color)


def inward(top, run, ring):
    """The wall's foot, `run` metres to the left of its top."""
    p = np.array([q[:2] for q in top], "f8")
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if ring else np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    return p + np.column_stack([-d[:, 1], d[:, 0]]) * run


def curved(m, top, run, low, plain, ring=False, colors=None):
    """A wall that is steep at the top and runs out into the floor. Gives the line where it does."""
    cuts = (0, .4, 1) if plain else (0, .06, .22, .48, .75, 1)
    rows = []
    for s in cuts:
        at = inward(top, run * s, ring)
        rows.append([(*q, low + (t[2] - low) * (1 - math.sqrt(1 - (1 - s) ** 2))) for q, t in zip(at, top)])
    n = len(top)
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(n if ring else n - 1):
            j = (i + 1) % n
            color = (colors or {}).get(i if plain else i // 3, PALE) if k < 3 else CEMENT
            m.face([a[i], a[j], b[j]], color)
            m.face([a[i], b[j], b[i]], color)
    if not plain:
        for i in range(n if ring else n - 1):
            a, b = top[i], top[(i + 1) % n]
            m.rod((a[0], a[1], a[2] + .02), (b[0], b[1], b[2] + .02), .07, COPING, 4)
    return [q[:2] for q in rows[-1]]


def bank(m, top, foot, low, color):
    """Slopes from a flat top (x, y, height) down to as many points around it."""
    m.loft([(*p, low) for p in foot], top, color)
    m.face(top, PALE)


def ledge(m, line, wide, low, high, color=KERB):
    m.prism(sh.LineString(line).buffer(wide / 2, cap_style="flat", join_style="mitre"), low, high, color)


def shelter(m, plain):
    x0, x1, y0, y1 = -7.2, 3.6, 23, 28.8
    a, b = 4.7, 4.3  # the roof leans to the south
    top = [(x0, y0, b), (x1, y0, b), (x1, y1, a), (x0, y1, a)]
    m.loft([(x, y, z - .25) for x, y, z in top], top, POST)
    m.face(top, "fbfaf5")
    m.face([(x, y, z - .25) for x, y, z in reversed(top)], "d5d5cf")
    for x in ((x0 + .8, x1 - .8) if plain else (x0 + .8, (x0 + x1) / 2, x1 - .8)):
        for y in (y0 + .9, y1 - .9):
            m.box(x, y, .3, .3, DECK - .2, 4.35, POST)
    if plain:
        return
    for k in range(14):
        x = x0 + .4 + (x1 - x0 - .8) * k / 13
        m.box(x, y0 - .15, .12, .5, b - .25, b - .05, POST)
    for x in (-4.4, .8):
        m.box(x, 26, 1.9, .8, DECK + .65, DECK + .75, SEAT)
        m.box(x, 26, .3, .3, DECK - .2, DECK + .65, COPING)
        for y in (25.2, 26.8):
            m.box(x, y, 1.9, .3, DECK + .3, DECK + .4, SEAT)


def level(lines):
    """The height of a deck: that of the wall it ends at, or its own."""
    tops = [q for line in lines for q in line]
    return lambda x, y: next((h for a, b, h in tops if math.hypot(a - x, b - y) < .02), DECK if y > -3 else 1.5)


def grounds(m, plain):
    """The concrete, the bank of earth behind it, and the planted beds along its edges."""
    crest = [q[:2] for q in CREST]
    earth = [*crest, (-11.7, -16.7), (-11.7, -13), (-11.7, -11), (-11.7, -4.6), *BACK[1:]]
    tread(m, sh.Polygon(earth).buffer(0), level((*WALLS, CREST)), EARTH)
    for i in range(len(CREST) - 1):
        m.face([(*FOOT[i], -1.6), (*FOOT[i + 1], -1.6), CREST[i + 1], CREST[i]], STRAW)
    for bed, high, color in (([(-4.8, -21.4), (4.8, -21.7), (3, -18.4), (-2.3, -18.2)], .5, STRAW), ([(20.3, -2), (22.8, -2), (22.8, 21), (20.3, 21)], .55, EARTH),
                             ([(16.7, -9.3), (19.4, -9.3), (19.4, -19.6), (16.6, -22.2), (13, -22.2), (13, -18.6), (16.7, -16.4)], .6, EARTH)):
        q = sh.Polygon(bed)
        inner = q.buffer(-.3, join_style="mitre")
        m.prism(q.difference(inner), -.4, high, KERB)
        tread(m, inner, high - .08, color)
    if not plain:
        for y in (6, 13):
            m.box(21.5, y, .9, 2, .4, .95, SEAT)
    m.taper(16, -20.9, .22, .16, .4, 3, "7a5c44", 5)
    m.dome(16, -20.9, 1.9, 3.6, 6.8, "5d8f58", 7, 3)
    m.taper(16, -20.9, .7, 1.9, 2.7, 3.6, "4c7d4d", 7)


def thicket(m, plain):
    """The dark evergreens along the west bank, and the shrubs behind the shelter."""
    rows = [(-15.6, -9.5, 2.6, 4.6), (-16.2, -5, 3, 5.4), (-15.8, -.4, 2.7, 4.8), (-15.2, 7.8, 1.7, 3.2), (-15, 12.6, 2, 3.6), (-12.5, 26.5, 2, 3.4), (-9.6, 29.2, 1.7, 3)]
    for i, (x, y, r, high) in enumerate(rows):
        color = ("4c7d4d", "45734a", "548557")[i % 3]
        if plain:
            m.taper(x, y, r, r * .3, -1.6, high, color, 5)
            continue
        m.taper(x, y, r * .75, r, -1.6, high * .35, color, 7)
        m.dome(x, y, r, high * .35, high, color, 7, 2)


def draw(m, plain):
    walls, rim = (WALLS, POOL) if plain else ([smooth(q) for q in WALLS], smooth(POOL, True))
    pool = curved(m, rim, 1.6, BOWL, plain, True, {2: PATCH, 3: PATCH, 8: BLUE, 9: BLUE, 12: BLUE, 13: "8fbf9f", 14: PATCH})
    tread(m, sh.Polygon(pool), BOWL, CEMENT)
    paved = sh.Polygon([(-12, -17.6), (-12, -22.6), (19.9, -22.6), (23.2, -18.5), (23.2, 21.8), (18.2, 22.2), (18.2, 20), (4, 20), (1.8, 14), (-1, 11), (-10.4, 11), (-10.4, 5), (-8, 4), (-8, -5), (-12, -5)])
    under = sh.Polygon([q[:2] for q in rim])
    tread(m, sh.Polygon(OWN_GROUND).buffer(.2, join_style="mitre").difference(sh.Polygon(pool)), 0, CEMENT)  # nothing shows through below
    m.prism(paved.difference(under), -1.6, FLOOR, CEMENT)
    for line, colors in zip(walls, ({4: PATCH, 5: BLUE, 11: PATCH, 12: PATCH, 17: PATCH, 18: PATCH, 21: BLUE, 22: BLUE}, {}, {1: PATCH, 2: PATCH, 3: PATCH})):
        curved(m, line, 1.7 if line is not walls[1] else 1.2, FLOOR, plain, colors=colors)
    decks = sh.Polygon([*(q[:2] for q in walls[0]), *BACK], [[q[:2] for q in rim]])
    tread(m, decks, level((*walls, rim)), SMOOTH)
    m.face([(18.2, 20.1, FLOOR), (18.2, 22.2, FLOOR), (18.2, 22.2, DECK), (18.2, 20.1, 1.5)], KERB)
    # The bank below the west deck, and where it ends.
    m.face([(-8.3, -2.6, DECK), (-6.4, -2.6, FLOOR), (-6.4, 5.4, FLOOR), (-8.4, 5.3, 1.45)], PALE)
    m.face([(-11.7, -2.6, DECK), (-11.7, -5.8, FLOOR), (-6.4, -5.8, FLOOR), (-8.3, -2.6, DECK)], PALE)
    m.face([(-8.3, -2.6, DECK), (-6.4, -5.8, FLOOR), (-6.4, -2.6, FLOOR)], BLUE)
    m.loft([(-11.7, -16.7, -.2), (-7, -16.7, -.2), (-7, -16, -.2), (-11.7, -16, -.2)], [(-11.7, -16.7, .85), (-7, -16.7, .7), (-7, -16, .7), (-11.7, -16, .85)], KERB)
    m.face([(-11.7, -16.7, .85), (-7, -16.7, .7), (-7, -16, .7), (-9.3, -15.9, .8), (-10.5, -15.4, .85), (-11.4, -14.4, .85), (-11.7, -13, .95)], SMOOTH)
    # The corner wall in the south-east, its deck, and the banks that lead to it.
    corner = [*(q[:2] for q in walls[2]), (16.3, -11.9), (16.3, -16.2), (13.6, -18), (12.2, -18)]
    outer = [(12.2, -16.5), (12.2, -18), (13.6, -18), (16.3, -16.2), (16.3, -11.9), (14.9, -11.9)]
    for a, b in zip(outer, outer[1:]):
        m.face([(*a, FLOOR), (*b, FLOOR), (*b, 1.4), (*a, 1.4)], KERB)
    tread(m, sh.Polygon(corner), 1.4, SMOOTH)
    bank(m, [(9.5, -17.8, .8), (12.2, -17.8, .8), (12.2, -16.9, .8), (9.8, -16.9, .8)], [(8.8, -18), (12.2, -18), (12.2, -15.4), (8.8, -15.4)], FLOOR, PALE)
    bank(m, [(15, -11.9, .85), (16.2, -11.9, .85), (16.2, -8, .75), (15, -8, .75)], [(13.6, -11.9), (16.4, -11.9), (16.4, -7.2), (13.8, -7.2)], FLOOR, PATCH)
    # The pyramid and its rails.
    top = [(-.1, -6.9, 1.2), (2.1, -8.2, 1.2), (4.3, -5, 1.2), (2, -3.6, 1.2)]
    bank(m, top, [(-2.3, -8.2), (2.2, -11.3), (7, -4.2), (2.6, -1.2)], FLOOR, CEMENT)
    m.face([(.4, -6.9, 1.22), (2, -7.8, 1.22), (3.8, -5.1, 1.22), (2.1, -4.1, 1.22)], PATCH)
    if not plain:
        for path in ([(.6, -2.6, .6), (1.6, -3.2, 1.2), (3, -4.1, 1.55), (4.6, -5.1, 1.5), (5.6, -5.8, .9)], [(-1.7, -5.8, .6), (-.6, -6.4, 1.2), (.6, -7.1, 1.55), (2.3, -8.1, 1.5), (3.3, -8.8, .9)]):
            for a, b in zip(path, path[1:]):
                m.rod(a, b, .08, COPING, 5)
            for p in path[1:4]:
                m.rod((p[0], p[1], FLOOR), p, .06, COPING, 4)
    # The hump, the low wall and the pad to the east.
    bank(m, [(11.6, .9, 1.4), (17, .9, 1.4), (17, 1.7, 1.4), (11.6, 1.7, 1.4)], [(10, -1.2), (17.2, -1.2), (17.2, 2.5), (10, 2.5)], FLOOR, BLUE)
    bank(m, [(15.3, 9.8, .85), (17.1, 9.8, .85), (17.1, 12.6, .85), (15.3, 12.6, .85)], [(14, 9.3), (17.2, 9.3), (17.2, 13.1), (14, 13.1)], FLOOR, PATCH)
    ledge(m, [(17.35, -1.8), (17.35, 12.9)], .35, -.2, .8)
    m.box(4.2, -14.6, 2.6, .5, FLOOR, .6, "8fc0c8", PATCH)
    # The low wall along the west deck, and the slanted one across its corner.
    ledge(m, [(-11.75, -.3), (-14.1, 3.4), (-14.1, 12.2)], .3, 1.2, 2)
    ledge(m, [(-14.1, 12.5), (-10.8, 15.2)], .3, 1.2, 2.1)
    ledge(m, [(-11.7, 19.8), (-11.7, 23.4), (-7.4, 23.4)], .4, 1.2, 2, SEAT)
    grounds(m, plain)
    thicket(m, plain)
    shelter(m, plain)
