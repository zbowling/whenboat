"""Blue garage on Park Street, built like an old filling station. What it is known by:
1. a low sloped edge of red-brown tiles around a flat roof, 2. the canopy that reaches toward the street over the office, on one post,
3. two blue garage doors between blue piers, the corner one of rough stone, 4. the dark glass office under a cream band,
5. the white side with a blue foot and a strip of high windows. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.238535, 37.769002)
TURN = 236.7
SITE = [(7.6, 7.7), (7.6, -2.1), (-0.2, -2.1), (-0.2, -7.7), (-7.6, -7.7), (-7.6, 7.7)]
MACHINES = [(-3.9, -3.0, 1.1, 0.8, 3.2, 4.9)]
MACHINES: list = []  # the scan's canopy is flat and no photo shows a machine
OUTLINE = [(6.1, 6.2), (-6.1, 6.2), (-6.1, -6.2), (-1.7, -6.2), (-1.7, -0.7), (6.1, -0.6)]

TILE, GROOVE, SOFFIT = "c48d76", "9a6554", "d9cfba"
BLUE, DOOR, RIB, STONE = "4876b6", "3c66a4", "33598f", "5f8bc6"
CREAM, WHITE, FRAME, GLASS = "e3d6b4", "e8e5dc", "56677f", "19394e"
ROOF, PAVING, CURB, LAMP, RED = "b5b5b5", "b79c86", "93655a", "f7e6b4", "d9654f"

W, E, S, N = -6.9, 5.3, .7, 7  # the walls
LOW, HIGH = 2.85, 4  # the tiles' lower and upper edge
MAIN, CANOPY = 3.7, 3.2  # the two flat roofs


def ring(d, z):
    """The tiles' line, d metres in from the eaves. The back has none, so it stays at the wall."""
    return [(-7.05 + d, -5.6 + d, z), (-1.1 - d, -5.6 + d, z), (-1.1 - d, -.5 + d, z), (6 - d, -.5 + d, z), (6 - d, N, z), (-7.05 + d, N, z)]


def tiles(m, plain):
    edges = [(LOW, HIGH, TILE)] if plain else [
        (LOW, 3.15, TILE), (3.15, 3.25, GROOVE), (3.25, 3.55, TILE), (3.55, 3.65, GROOVE), (3.65, HIGH, TILE)]
    lean = lambda z: .55 * (z - LOW) / (HIGH - LOW)
    for low, high, color in edges:
        a, b = ring(lean(low), low), ring(lean(high), high)
        for i in range(6):
            j = (i + 1) % 6
            m.face([a[i], a[j], b[j], b[i]], CREAM if i == 4 else color)
    # The rim, its inner side and the two roofs.
    out, top, foot = ring(.55, HIGH), ring(.8, HIGH), ring(.8, CANOPY)
    top, foot = ([(x, min(y, N - .25), z) for x, y, z in r] for r in (top, foot))
    m.loft(out, top, TILE)
    m.loft(top, foot, ROOF)
    x0, x1, x2, y0, y1, y2 = -6.25, -1.9, 5.2, -4.8, .3, N - .25
    m.face([(x0, y0, CANOPY), (x1, y0, CANOPY), (x1, y1, CANOPY), (x0, y1, CANOPY)], ROOF)
    m.face([(x0, y1, CANOPY), (x1, y1, CANOPY), (x1, y1, MAIN), (x0, y1, MAIN)], CREAM)
    m.face([(x0, y1, MAIN), (x2, y1, MAIN), (x2, y2, MAIN), (x0, y2, MAIN)], ROOF)
    # The underside, seen from the street.
    for a, b, c, d in ((-7.05, -1.1, -5.6, -.5), (-7.05, 6, -.5, N)):
        m.face([(a, d, LOW), (b, d, LOW), (b, c, LOW), (a, c, LOW)], SOFFIT)


def draw(m, plain):
    m.box((W + E) / 2, (S + N) / 2, E - W, N - S, -1, LOW, CREAM)
    tiles(m, plain)
    m.box(-4.5, -2.4, 4.6, 6.2, -1, .25, CURB, PAVING)
    m.box(-4.2, -4.9, .3, .3, -1, 2, BLUE)
    m.box(-4.2, -4.9, .3, .3, 2, LOW, WHITE)

    front = Wall(m, (W, S), (E, S))
    at = lambda x: x - W
    # The office: dark frames and glass over blue panels, and the door.
    front.flat(at(-6.6), at(-2), .3, 2.15, FRAME)
    for a, b, low in ((-6.4, -5.05, .95), (-4.8, -3.65, .4), (-3.4, -2.15, .95)):
        front.flat(at(a), at(b), low, 2.05, GLASS, 2)
        if low > .5 and not plain:
            front.flat(at(a), at(b), .35, .85, BLUE, 2)
    # The garage doors between their piers.
    for a, b in ((-1, 1.5), (1.8, 4.4)):
        front.flat(at(a), at(b), -.5, LOW, DOOR)
        if not plain:
            for k in range(6):
                front.flat(at(a), at(b), .4 + k * .42, .5 + k * .42, RIB, 2)
    for a, b in ((-2, -1), (1.5, 1.8)):
        front.block(at(a), at(b), -1, LOW, .5, BLUE)
    m.box(5, .65, 1.2, .9, -1, LOW, BLUE)

    # The side toward the parking: white over a blue foot, with high windows. The back and the other side are in no photo and stay plain.
    side = Wall(m, (E, S), (E, N))
    side.flat(.4, 6.3, -.5, .9, BLUE)
    side.flat(.4, 6.3, .9, LOW, WHITE)
    for a, b in ((.65, 1.9), (2.15, 4.8), (5.05, 6.1)):
        side.flat(a, b, 2.05, 2.7, GLASS, 2)
    if plain:
        return
    side.flat(3.4, 3.55, 2.05, 2.7, WHITE, 3)
    for a in (.7, 1.4):  # meter boxes
        side.flat(a, a + .45, 1.15, 1.65, "a9aaa6", 2)
    for row in range(6):  # the corner pier's rough stone
        for k in range(2):
            a = at(4.6) + k * .42 + (row % 2) * .1
            front.flat(a, a + .32, .2 + row * .42, .45 + row * .42, STONE, out=.65)
    front.block(at(4.75), at(5.05), 2.45, 2.7, .8, LAMP)
    front.block(at(-6.1), at(-5.8), 2.45, 2.7, .35, LAMP)
    for x in (1.45, 1.85):
        m.rod((x, -.2, -.5), (x, -.2, 1.15), .08, RED, 6)
