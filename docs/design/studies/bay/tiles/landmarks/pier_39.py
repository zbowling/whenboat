"""Pier 39."""
import math
import shapely as sh

PLACE = (-122.410286, 37.809516)
TURN = 114.4  # x runs out along the pier, y to its west side
SITE = [(-149, -44), (-134, -61), (-124, -66), (-86, -63), (-78, -67), (-69, -54), (-69, -44), (-84, -36), (-46, -36), (74, -36),
        (78, -46), (90, -55), (118, -60), (119, -68), (129, -78), (140, -84), (181, -84), (191, -73), (191, 10), (184, 20),
        (184, 80), (139, 80), (139, 22), (40, 23), (-20, 23), (-32, 28), (-58, 45), (-80, 60), (-90, 60), (-97, 44),
        (-112, 26), (-124, 0), (-110, -14), (-101, -20), (-138, -22)]

LOW = 3.2  # what the scan calls the lowest ground here; roofs below are in its metres
FLOAT = -6.6  # the top of K Dock's floats, just over the ones the map draws
SLATE, ASH, DUST, SHAKE = "7b828d", "a3a5a6", "aba395", "8e8075"
WHITE, GREY, BLUE, TAN, BROWN, YELLOW, STONE = "f0eeea", "bfc4bc", "a3b7bd", "d6c8b2", "b9a694", "e6c56f", "cfc8ba"
CEDAR = "b5835a"
WOOD, PLANK, RAIL, GLASS = "a88d70", "c2ab8d", "8f7760", "3e6074"

# Roofs: x0, y0, x1, y1, the ridge's direction and place, how far it stops short of each end, the eaves on its low and high
# side, its top, then walls and roof. A ridge on an edge is a shed roof.
ROOFS = [
    # B, where the plaza narrows to the walkway
    (-32, -9, -17.5, 3, "y", -29, 0, 0, 14.2, 11.6, 15.2, WHITE, SLATE),
    (-41.5, -3, -22, 9, "y", -29.5, 0, 0, 11.4, 12.3, 15, TAN, SHAKE),
    (-37, 8, -30, 15, "x", 11.5, 0, 0, 8.2, 8.2, 8.3, GREY, ASH),
    # C to G, the west row
    (-18, 7, 12, 14.3, "x", 9.7, 0, 0, 12.8, 12.4, 14.1, BLUE, SLATE),
    (-17, 14, 2, 20, "x", 14, 0, 0, 12.4, 10.5, 12.5, BLUE, SLATE),
    (-11.5, -6, -4, 4, "x", -6, 0, 0, 15.3, 10.8, 15.4, TAN, ASH),
    (-4.5, -6.3, 11, 6.3, "x", -1, 0, 0, 11.9, 11, 14.3, YELLOW, SHAKE),
    (15, 3, 25, 11.5, "x", 11.5, 0, 0, 11.3, 13, 13.1, STONE, SLATE),
    (20, 11.5, 25, 20.5, "x", 11.5, 0, 0, 14.6, 11.4, 14.7, STONE, SLATE),
    (25, 2, 37, 20.8, "x", 10, 0, 0, 12.5, 14, 14.9, WHITE, "dcdcd8"),
    (39, -2, 53.5, 14, "x", 3, 6, 0, 12.8, 11.6, 16.4, BLUE, SLATE),
    (46, -3, 66, 8, "x", 2.6, 0, 7, 12.9, 13.2, 16.4, BLUE, SLATE),
    (56, 11, 81, 19.4, "x", 11, 0, 0, 14.9, 11.3, 15.1, WHITE, ASH),
    (71, -8, 87.5, 3, "x", -2, 5, 0, 12, 13.6, 16, CEDAR, SHAKE),
    (71, -2, 82, 11, "y", 78, 3, 0, 12.2, 14.2, 16, CEDAR, SHAKE),
    (81, 4, 109, 15, "x", 6, 0, 0, 13, 11.3, 13.8, GREY, SLATE),
    (86, 1.5, 103, 6, "x", 6, 0, 0, 12.8, 13.7, 13.8, GREY, SLATE),
    # H, I and J
    (94.5, -14, 106, -3, "x", -8.6, 0, 0, 12.3, 11.2, 14.7, TAN, DUST),
    (106, -14, 115, -5, "x", -11.5, 0, 0, 12.6, 11, 13.3, TAN, DUST),
    (113, 1.5, 117, 14, "x", 6, 0, 0, 12.2, 11, 13.3, CEDAR, SLATE),
    (117, -1, 125, 14, "x", 6, 0, 0, 11.4, 11.2, 14.8, CEDAR, SLATE),
    (126.5, -11, 139, -.5, "x", -4, 0, 0, 12.2, 13.4, 14.9, BLUE, SLATE),
    (139, -10, 147, -1, "x", -4, 0, 0, 11.2, 12.8, 13.8, BLUE, SLATE),
    (127, 1.5, 135.5, 10, "x", 1.5, 0, 0, 14.4, 11.4, 14.5, WHITE, ASH),
    (135.5, 1.5, 145, 9, "x", 1.5, 0, 0, 13.1, 11, 13.2, WHITE, ASH),
    # K, above the sea lions
    (150.5, 9, 174, 19, "x", 9, 0, 0, 15, 11, 15.1, WHITE, SLATE),
    (148, -7, 162, 8, "x", 1.5, 0, 0, 12, 12.6, 15, BLUE, SLATE),
    (161, -25, 175, -5, "y", 170.5, 0, 0, 11.4, 13, 15, CEDAR, SHAKE),
    (173.5, -5, 184, 6, "y", 173.5, 0, 0, 15.6, 11.6, 15.7, GREY, ASH),
    (174, -21, 188, -13, "x", -17.5, 0, 0, 12.4, 13, 14.3, STONE, SLATE),
    (174, -13, 188.5, -4, "x", -9, 0, 0, 13, 12.1, 14.4, STONE, SLATE),
    # L
    (146, -51, 164, -36, "x", -45.3, 6, 5, 12.2, 11.8, 15.7, YELLOW, SLATE),
    # O and P, the east row
    (47.5, -30, 72, -18.5, "x", -26, 0, 0, 12.3, 11.2, 13.6, WHITE, ASH),
    (-13, -29, 27, -17, "x", -23, 0, 0, 11.7, 12, 14.5, CEDAR, SHAKE),
    (3.5, -23, 13.5, -12.5, "y", 8.5, 0, 0, 12, 12, 13.8, WHITE, SHAKE),
    (10, -31, 20, -23, "y", 14.5, 0, 0, 12, 12, 13.9, WHITE, SHAKE),
    (26, -30, 43, -16, "x", -23.5, 4.5, 4.5, 12.4, 11.2, 15.8, BLUE, SLATE),
    # N's row along the walkway
    (90, -37.5, 120, -27, "x", -37.5, 0, 0, 15.8, 12.4, 15.9, STONE, SLATE),
    (113, -41.5, 120, -37.5, "x", -37.5, 0, 0, 14.2, 15.8, 15.9, STONE, SLATE),
]
# The same for A, at the plaza, whose x runs along the shore's own grid from ANGLE's place.
ANGLE = -53, 25, -33.7
SHORE = [
    (-34, -5, -19.6, 9, "x", 2, 5, 5, 10.8, 11, 13.8, CEDAR, SLATE),
    (-20, -6, -15, 9.5, "x", 2, 0, 0, 11.4, 10.8, 11.6, WHITE, ASH),
    (-15, -10.8, 14.5, 10.5, "x", 0, 9, 9, 11.4, 11.6, 16.6, TAN, SLATE),
]
# Roofs that go round a corner: eaves outside, ridge inside.
WINGS = [
    ([(79, -27), (78, -36), (80.5, -42), (84.5, -46.5), (90, -50.3), (96, -52), (102, -52.5), (113, -53)],
     [(85.5, -27), (85.5, -35), (87, -39), (89.5, -42), (93, -44), (97, -45), (102, -45.2), (113, -45.2)], 13.3, 16, WHITE),
    ([(139, -44.5), (128.5, -44.5), (121.5, -52), (121.5, -65), (131, -65.5)],
     [(139, -53), (133, -53), (130.5, -55), (130.5, -62), (131, -62)], 11.6, 14.6, CEDAR),
    ([(131, -65), (131, -73), (136, -78), (142, -81.5), (179, -81.5), (188, -72), (187.5, -64), (186.5, -47), (176, -36.5), (170, -36.5)],
     [(140, -65), (140, -68), (141, -70.5), (143, -71.5), (173, -71.5), (175.5, -69), (175, -62), (173, -51), (170, -46), (168, -44)],
     11.4, 15, TAN),
]
FLATS = [  # behind those ridges
    ([(85.5, -27), (90, -37.5), (113, -37.5), (113, -45.2), (102, -45.2), (93, -44), (87, -39), (85.5, -35)], 11.9, STONE, DUST),
    ([(106.5, -45.2), (113, -45.2), (113, -37.5), (106.5, -37.5)], 16.6, STONE, SLATE),
    ([(130.5, -65), (130.5, -54), (139, -53), (142, -59), (151, -59), (156, -54.5), (174, -54), (175, -69), (173, -71.5), (143, -71.5), (140, -66)],
     12.5, TAN, DUST),
    ([(150, -76), (159, -76), (159, -70), (150, -70)], 15.3, STONE, DUST),
    ([(161, -7), (174, -7), (174, 9.2), (161, 9.2)], 12.2, GREY, DUST),
    ([(173, 5.5), (182, 5.5), (182, 10), (177, 14.5), (173, 14.5)], 12.2, GREY, DUST),
]
# The upper level's boardwalks, from the scan.
WALKS = [
    [(-100, 10.5), (-99.5, 17.5), (-89, 10.5), (-81.7, 9), (-78.5, 11.5), (-76.3, 5.7), (-67.5, -.7), (-59.5, 9.5), (-71, 18.5),
     (-78.2, 31.3), (-94, 41), (-89, 50.5), (-86.9, 52.7), (-90, 56), (-87, 59), (-78.5, 53), (-86.4, 45.2), (-85.4, 40.3), (-72, 30.5),
     (-63.8, 17.7), (-45.8, 6.8), (-38.5, 18), (-34, 21), (-23.6, 13.6), (-19, 14), (-17.7, 5.6), (-3.5, 5.5), (-10.4, 3), (-17.5, .5),
     (-24.3, 8.9), (-35.4, 14), (-42, 6.5), (-41, -2.5), (-53.9, 6.5), (-62.5, -7), (-76, -1), (-81.3, 4.9), (-93.9, 9.4)],
    [(9, 5.5), (13, 9.5), (14.9, 3.5), (26.5, 3), (33.8, .5), (39, 6.5), (38, -2), (28.7, -4.2), (28.5, -11.5), (31.1, -14), (37.5, -13.5),
     (43.6, -18), (52, -17), (46.6, -21.4), (46.5, -26.5), (44, -27.5), (42.3, -22.7), (35.6, -16), (26.5, -16), (22.8, -14),
     (18.5, -15.5), (17.5, -14.5), (22.4, -14), (24.9, -11.6), (23.9, -1.4), (11.5, .5)],
    [(51.5, 13.5), (56.8, 10.6), (62, 10), (69.5, 1.5), (69.3, -7.5), (71.1, -9.5), (84.6, -9.4), (91, 0), (107.7, 3.5), (110.5, 6.5),
     (113.2, -.3), (120.2, -3), (126.5, -2.5), (122.5, -7), (111.5, -6), (95.4, -3.6), (93, -9.2), (93, -14), (95.5, -16.5), (93.5, -21.8),
     (97, -27), (72.5, -28.5), (70, -18), (70.4, -14.4), (64, -9), (62.5, -5.5), (64.4, .6), (54, 7.5)],
    [(20, -31), (42.5, -30.5), (42.5, -34), (26.5, -35), (20, -34.5)],
    [(-20.5, -18), (-16.5, -14.5), (3, -14.5), (3, -18), (-13, -18.7), (-14, -25.5), (-17, -24.5)],
    [(125.5, 12), (142.8, 12.7), (144.5, 18), (150.5, 17.5), (147, 7), (148.5, -6), (160, -9), (161, -25), (164.2, -27), (181.5, -27.5),
     (181.5, -31), (175.5, -37), (166.6, -39), (168, -54.5), (155.5, -55), (149.5, -60), (142, -60), (139, -46), (123.5, -48), (112.5, -45),
     (113, -41.5), (125.5, -40), (139, -40.5), (145.5, -44), (147, -51), (163, -50.4), (163, -36.5), (158, -27.5), (158.9, -13.3),
     (145.5, -13.5), (144, 7.4), (127.6, 9)],
]
HOLES = {2: [(74.5, -14.5), (74.5, -22.5), (88, -22.5), (88, -13.5)], 5: [(167.5, -29.7), (167.5, -34), (173.1, -33.9), (176, -29.7)]}
# K Dock's floats by their middles.
FLOATS = [(146, 71), (145, 76), (145, 68), (145, 64), (146, 60), (146, 56), (146, 52), (152, 52), (152, 55), (152, 59), (152, 63),
          (152, 66), (152, 70), (152, 74), (160, 75), (158, 69), (158, 66), (159, 62), (159, 58), (159, 54), (160, 51), (167, 50), (167, 54),
          (166, 58), (166, 62), (167, 66), (167, 70), (174, 62), (174, 59), (175, 54), (176, 48), (177, 42), (178, 38), (178, 33), (170, 34),
          (163, 34), (163, 37), (155, 37), (154, 33), (154, 40.5), (146, 40.5), (147, 36.5), (146, 32)]
LETTERS = {  # strokes in a box 3 wide and 5 high: left, right, bottom, top
    "P": [(0, .8, 0, 5), (.8, 3, 4.2, 5), (.8, 3, 1.9, 2.7), (2.2, 3, 2.7, 4.2)], "I": [(1.1, 1.9, 0, 5)],
    "E": [(0, .8, 0, 5), (.8, 3, 4.2, 5), (.8, 2.6, 2.1, 2.9), (.8, 3, 0, .8)],
    "R": [(0, .8, 0, 5), (.8, 3, 4.2, 5), (.8, 3, 1.9, 2.7), (2.2, 3, 2.7, 4.2), (1.8, 2.6, 0, 1.9)],
    "3": [(2.2, 3, 0, 5), (0, 2.2, 4.2, 5), (.5, 2.2, 2.1, 2.9), (0, 2.2, 0, .8)],
    "9": [(2.2, 3, 0, 5), (0, 2.2, 4.2, 5), (0, 2.2, 2.1, 2.9), (0, .8, 2.9, 4.2), (0, 2.2, 0, .8)]}


def face(m, points, wall, roof):
    """A face in the wall's color where it is upright and in the roof's where it isn't."""
    a, b, c = points[:3]
    u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
    n = u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]
    size = math.hypot(*n)
    if size > 1e-6:
        m.face(points, roof if n[2] > .05 * size else wall)


def turned(x, y):
    a, b, t = ANGLE
    c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
    return a + x * c - y * s, b + x * s + y * c


def corners(r, put):
    x0, y0, x1, y1 = r[:4]
    return [put(*p) for p in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]


def small(r):
    return (r[2] - r[0]) * (r[3] - r[1]) < 95


def pitched(m, r, put):
    """A building under a pitched, hipped or shed roof, one of ROOFS."""
    x0, y0, x1, y1, way, at, short0, short1, low, high, top, wall, roof = r
    ring = corners(r, put)
    if way == "x":
        eaves, p, q = [low, low, high, high], (x0 + short0, at), (x1 - short1, at)
    else:
        ring, eaves = ring[1:] + ring[:1], [high, high, low, low]
        p, q = (at, y0 + short0), (at, y1 - short1)
    p, q = (*put(*p), top - LOW), (*put(*q), top - LOW)
    c = [(*a, e - LOW) for a, e in zip(ring, eaves)]
    m.loft([(*a, -1) for a in ring], c, wall)
    for points in ((c[0], c[1], q, p), (c[1], c[2], q), (c[2], c[3], p, q), (c[3], c[0], p)):
        # A ridge on an edge leaves no slope there.
        points = [a for i, a in enumerate(points) if math.dist(a, points[i - 1]) > .01]
        if len(points) > 2:
            face(m, points, wall, roof)


def windows(m, a, b, top, taken):
    """Two floors of windows along a wall that shows."""
    long = math.dist(a, b)
    n = int(long / 3.3)
    u = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    for i in range(n):
        s = (i + .5) * long / n
        x, y = a[0] + u[0] * s, a[1] + u[1] * s
        if taken.contains(sh.Point(x + u[1] * .6, y - u[0] * .6)):
            continue
        p, q = (x - u[0] * 1.05, y - u[1] * 1.05), (x + u[0] * 1.05, y + u[1] * 1.05)
        m.panel(p, q, top - 2.7, top - .9, GLASS)
        m.panel(p, q, 1, 3.6, GLASS)


def flag(m, x, y, top, color):
    m.rod((x, y, 0), (x, y, top), .16, "e8e6e0", 3)
    for side in (1, -1):
        m.face([(x, y, top - 1.9), (x + 2.6, y - 1.2, top - 2.5), (x + 2.6, y - 1.2, top - .4), (x, y, top - .2)][::side], color)


def hall(m, plain):
    """Q, the round hall at the entrance with its white roof, and the wings behind it."""
    m.prism([(-84, 4), (-78, 2), (-67, -7), (-62, -8), (-59, -14), (-47, -14), (-42.5, -17), (-41, -28), (-45, -30), (-71, -30), (-72, -33),
             (-77, -33), (-81, -28), (-88, -27), (-92, -23), (-88, -10)], -1, 13, GREY, SLATE)
    if not plain:
        m.box(-65, -11, 5, 5, 13, 14.8, WHITE, ASH)
        m.box(-75, -8, 11, 7, 12, 13.6, GREY, DUST)
    x, y, r, start = -97, -4, 13.8, 146.3 - 15
    n = 12
    m.loft(m.ring(x, y, r, -1, n, start), m.ring(x, y, r, 10.7, n, start), "75645a")
    m.loft(m.ring(x, y, r + .5, 10.5, n, start), m.ring(x, y, 3.4, 13.8, n, start), "f1f0ec")
    if not plain:
        m.taper(x, y, 2.8, 2.8, 13.4, 15.2, GLASS, 8)
    m.taper(x, y, 3.5, 0, 13.7 if plain else 15.2, 16.6, "d3d5d3", 6 if plain else 8)
    # The restaurant's low front, with its red windows.
    m.prism([(-119, -1), (-108, -12), (-100, 8), (-90, 9), (-101, 22), (-107, 21)], -1, 5.2, "8a4a42", "8a8683")
    if plain:
        return
    m.rod((x, y, 16), (x, y, 18.4), .16, "e8e6e0", 3)
    ring = m.ring(x, y, r, 0, n, start)
    for k in (-1, 0, 1, 2):  # the sides that face the plaza and the Embarcadero
        a, b = ring[k][:2], ring[k + 1][:2]
        at = lambda s: (a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)
        if k != 2:
            m.panel(at(.06), at(.94), 7.6, 10.2, "2f66a8", .2)
            for i, letter in enumerate("PIER 39"):
                for x0, x1, z0, z1 in LETTERS.get(letter, ()):
                    s = .13 + i * .108
                    m.panel(at(s + x0 * .026), at(s + x1 * .026), 8 + z0 * .36, 8 + z1 * .36, "f4f2ea", .35)
        if k in (1, 2):  # the painted sea
            m.panel(at(0), at(1), .5, 7.2 if k == 1 else 10, "6fa9c4", .15)
            m.panel(at(.15), at(.85), 2, 4.4, "4b7f9f", .25, 1.6)
    for a, b in (((-107, 21), (-119, -1)), ((-119, -1), (-108, -12)), ((-101, 22), (-107, 21))):
        long = math.dist(a, b)
        for i in range(int(long / 3)):
            s, t = (i + .15) * 3 / long, (i + .85) * 3 / long
            m.panel(*[(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v) for v in (s, t)], .8, 3.8, GLASS)


def aquarium(m, plain):
    """R, the aquarium: blue roofs that rise one behind another over a terrace."""
    pale, blue, tar = "e3dccf", "5f9ed0", "b9b2a4"
    m.prism([(-146, -44), (-134, -53), (-135, -56), (-130, -58), (-123, -58), (-123, -63), (-116, -63), (-116, -60), (-86, -60), (-78, -65),
             (-76, -61), (-73, -53), (-72, -45), (-85, -36), (-94, -31), (-90, -25), (-93, -23), (-97, -29), (-106, -23), (-114, -23),
             (-114, -26), (-133, -26), (-137, -24), (-147, -39)], -1, 10.4 - LOW, pale, "c9c4ba")

    def shed(ring, a, za, b, zb, roof):
        z = [za + (.832 * x - .555 * y - a) * (zb - za) / (b - a) - LOW for x, y in ring]
        m.loft([(*p, 6) for p in ring], [(*p, h) for p, h in zip(ring, z)], pale)
        m.face([(*p, h) for p, h in zip(ring, z)], roof)
    shed([(-140.5, -36), (-118.5, -47), (-112, -36.5), (-117, -28.5), (-136.5, -29)], -96.9, 14, -72.5, 18.7, blue)
    shed([(-144, -42), (-124, -54.5), (-118.5, -46), (-140.5, -36)], -96.6, 13.9, -73, 16.9, blue)
    shed([(-124, -54.5), (-118, -58.5), (-92, -58.5), (-82.5, -42.5), (-108, -31), (-118.5, -47)], -73, 16.8, -45, 14.9, tar)
    shed([(-92, -58.5), (-87.5, -58.5), (-78.5, -45.5), (-82.5, -42.5)], -44.8, 14.9, -40, 17.2, blue)
    if plain:
        return
    m.prism([(-117, -28.5), (-108, -31), (-82.5, -42.5), (-86, -38.5), (-106, -28)], 6, 14.3 - LOW, pale, "c9c4ba")
    for x, y in ((-123, -33), (-119, -39)):
        m.taper(x, y, 1.1, 1.1, 13, 17, "4a78b8", 8)
    low, high = (-147, -39), (-137, -24)
    for i in range(5):
        a, b = [tuple(low[k] + (high[k] - low[k]) * (i + s) / 5 for k in (0, 1)) for s in (.12, .88)]
        m.panel(b, a, .6, 3.6, "2f66a8")


def carousel(m, plain):
    """Two decks of horses under a blue and white tent."""
    x, y, n = 133.5, -24.5, 8 if plain else 16
    white, blue, red, gold = "f4f1e8", "3f93cc", "c94a3c", "d9b25f"
    if plain:
        m.taper(x, y, 4.6, 4.6, 0, 5.6, "ead9ae", 6)
    else:
        m.taper(x, y, 5.6, 5.6, -1, .9, "b5604c", n)
        m.taper(x, y, 2.3, 2.3, .9, 5.6, "ead9ae", n)
    rings = [m.ring(x, y, r, z, n) for r, z in ((6.1, 6.2), (3.2, 7.6), (1.7, 9), (.12, 12.2)) if not plain or r not in (3.2, 1.7)]
    if not plain:
        m.loft(m.ring(x, y, 6.1, 5, n), rings[0], gold)
    for low, high in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            m.face([low[i], low[j], high[j], high[i]], blue if i % 2 else white)
    if not plain:
        m.taper(x, y, 1.95, 1.8, 8.8, 9.25, red, n)
        m.dome(x, y, .6, 12, 12.7, red, 6, 2)
        m.taper(x, y, 5.4, 5.4, 3, 3.4, gold, n, top=WOOD)
        for a in m.ring(x, y, 5.2, .9, 8):
            m.rod(a, (*a[:2], 5.5), .14, white, 4)


def sea_lions(m, plain):
    """K Dock: floats, their piles, and the sea lions asleep on them."""
    if plain:
        for x, y in ((146, 64), (152, 64), (159, 63), (167, 60), (175, 58), (160, 36)):
            m.face([(*p, FLOAT + .4) for p in m.corners(x, y, 5, 14 if y > 40 else 5)], "94705a")
        return
    for i, (x, y) in enumerate(FLOATS):
        m.box(x, y, 6.4, 3.2, FLOAT - .8, FLOAT, "8a7058", "a58a6d")
        if i % 3 == 0:
            m.rod((x + 3.5, y + 1.9, FLOAT - 2), (x + 3.5, y + 1.9, FLOAT + 4), .3, "6b5a4c", 5)
        if i % 7 == 5:
            continue
        for k in range(4 if i % 2 else 3):
            a = 65 + (i * 37 + k * 53) % 50
            c, s = 1.25 * math.cos(math.radians(a)), 1.25 * math.sin(math.radians(a))
            u, v = x - 2.3 + k * 1.5, y + ((i + k) % 3 - 1) * .2
            z, color = FLOAT, ("70472f", "845a3c", "5c3b29")[(i + k) % 3]
            nose, tail = (u + 1.3 * c, v + 1.3 * s, z + 1.1), (u - 1.4 * c, v - 1.4 * s, z + .1)
            left, right, back = (u - .55 * s, v + .55 * c, z), (u + .55 * s, v - .55 * c, z), (u + .2 * c, v + .2 * s, z + 1.1)
            for t in ((right, nose, back), (nose, left, back), (left, tail, back), (tail, right, back)):
                m.face(t, color)


def draw(m, plain):
    here = lambda x, y: (x, y)
    # The walkway's planks, just over the deck, which is higher near the shore, and the entrance plaza's bricks.
    for ring, z in (([(-58, -4), (-47, -12), (-42, -20), (-14, -20), (10, -18), (10, 0), (-12, 2), (-40, 4)], 2.1),
                    ([(10, -18), (46, -22), (95, -28), (124, -30), (124, -44), (147, -42), (160, -30), (160, -8), (147, -8), (120, 0),
                      (10, 2)], 1.45)):
        m.prism(ring, z, z, PLANK)
    m.face([(-104, 23, .5), (-88, 9, .5), (-66, -8, .5), (-46, -14, .5), (-42, 6, .5), (-72, 27, .5), (-93, 41, .5)], "cfb094")
    taken = sh.union_all([sh.Polygon(corners(r, p)) for rows, p in ((ROOFS, here), (SHORE, turned)) for r in rows]
                         + [sh.Polygon(a + b[::-1]).buffer(0) for a, b, *_ in WINGS] + [sh.Polygon(r[0]) for r in FLATS])
    for rows, put in ((ROOFS, here), (SHORE, turned)):
        for r in rows:
            if plain and small(r):
                continue
            pitched(m, r, put)
            if not plain:
                ring = corners(r, put)
                for i in range(4):
                    low = min(r[8:10]) if (r[4] == "x") == (i in (1, 3)) else r[8] if i in (0, 3) else r[9]
                    if low > 9:
                        windows(m, ring[i], ring[(i + 1) % 4], low - LOW, taken)
    for out, back, eaves, top, wall in WINGS:
        for i in range(len(out) - 1):
            a, b, c, d = out[i], out[i + 1], back[i + 1], back[i]
            m.face([(*a, -1), (*b, -1), (*b, eaves - LOW), (*a, eaves - LOW)], wall)
            m.face([(*a, eaves - LOW), (*b, eaves - LOW), (*c, top - LOW), (*d, top - LOW)], SLATE)
            if not plain:
                m.face([(*c, 0), (*d, 0), (*d, top - LOW), (*c, top - LOW)], wall)
                windows(m, a, b, eaves - LOW, taken)
        for a, b, back_first in ((out[0], back[0], True), (out[-1], back[-1], False)):
            points = [(*b, -1), (*a, -1), (*a, eaves - LOW), (*b, top - LOW)]
            m.face(points if back_first else points[::-1], wall)
    for ring, top, wall, roof in FLATS:
        m.prism(ring, top - LOW if plain else 0, top - LOW, wall, roof)
    for i, walk in enumerate(WALKS):
        area = sh.Polygon(walk, [HOLES[i]] if i in HOLES else []).buffer(0)
        if plain:
            m.prism(area.simplify(4), 5.2, 5.2, RAIL, WOOD)
            continue
        m.prism(area, 4.5, 5.2, RAIL, WOOD)
        for q in sh.get_parts(area):
            for line in (q.exterior, *q.interiors):
                p = list(line.coords)
                for a, b in zip(p, p[1:]):
                    middle = sh.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                    if taken.buffer(.3).contains(middle):
                        continue
                    for s, t in ((a, b), (b, a)):
                        m.face([(*s, 5.9), (*t, 5.9), (*t, 6.3), (*s, 6.3)], RAIL)
                    for k in range(int(math.dist(a, b) / 4) + 1):
                        s = k * 4 / math.dist(a, b)
                        m.rod((a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, 0), (a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, 6.3), .16, RAIL, 3)
    hall(m, plain)
    aquarium(m, plain)
    carousel(m, plain)
    sea_lions(m, plain)
    if plain:
        return
    # The drop ride beside the carousel.
    m.box(113.8, -15.3, 1.7, 1.7, 0, 12.6, "d8704a", "e6c56f")
    for i in range(7):
        flag(m, -99 + i * 4.6, 28.5 - i * 3, 11, ("3f73b5", "f1f0ec", "e0b84f")[i % 3])
    for x, y in ((190, -62), (190, -48), (190, -34), (189.5, 0)):
        flag(m, x, y, 12.5, "3f73b5")
