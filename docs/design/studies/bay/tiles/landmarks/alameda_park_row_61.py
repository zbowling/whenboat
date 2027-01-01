"""Jack in the Box on Park Street, Alameda. What people know it by: the tall blank pale box set back on a low wide base, the red band of
the flat canopy all around it, the red edge on top, the glassed-in dining corner with a sloped ribbed roof over a low white wall, and the
yellow wall on the drive-through side. The front is on Park Street, at -y, and the parking lot is at +x."""
from landmarks.kit import Wall

PLACE = (-122.244701, 37.762424)
TURN = 56.7
SITE = [(-8.8, -12), (9.2, -12), (9.2, 10.8), (-8.8, 10.8)]
MACHINES = [(-2.8, -1.0, 2.5, 1.7, 5.4, 6.6), (-0.5, 2.8, 7.2, 2.5, 5.4, 6.3), (1.2, -2.2, 3.6, 3.2, 5.4, 6.8), (2.0, -5.4, 2.4, 1.4, 5.4, 7.2)]
# The same without the scan's tallest point, which none of the photos shows above the edge.
MACHINES: list = [(-2.8, -1.0, 2.5, 1.7, 5.4, 6.4), (-0.5, 2.8, 7.2, 2.5, 5.4, 6.3), (1.2, -2.2, 3.6, 3.2, 5.4, 6.6), (2.0, -5.4, 2.4, 1.4, 5.4, 6.4)]

PALE, LOW, RED, EDGE = "d8d2c6", "e3ddd1", "a4483d", "b98a7c"
YELLOW, SOFFIT, FRAME, GLASS = "d3b061", "8f877d", "6d655e", "19394e"
SLOPE, RIB, ROOF, BOARD, LIT, LOGO = "8a8583", "b3aeaa", "d0cac2", "4b4f50", "f1ece0", "d0392f"

CANOPY = (-7.5, -9.5, 6.8, 8.7)  # west, south, east, north, from the scan
TOWER = (-5.8, -7.8, 4.8, 5.7)
CORE = (-6.3, -8.5, 5, 8.4)
GLAZED = (-1.8, -11, 7.9, -5.2)  # the dining corner
FLOOR, CREST = 5.4, 6.5


def ring(r, z, out=0):
    w, s, e, n = r
    return [(w - out, s - out, z), (e + out, s - out, z), (e + out, n + out, z), (w - out, n + out, z)]


def area(r, low, high, color, m, top=None):
    m.prism([p[:2] for p in ring(r, 0)], low, high, color, top)


def tower(m, plain):
    """The blank box: a groove around it, a flared pale cornice, the red edge, and the roof sunk behind it."""
    m.loft(ring(TOWER, 3.3), ring(TOWER, 6), PALE)
    m.loft(ring(TOWER, 6), ring(TOWER, 6.25, .35), LOW)
    m.loft(ring(TOWER, 6.25, .35), ring(TOWER, CREST, .35), RED)
    m.loft(ring(TOWER, CREST, .35), ring(TOWER, CREST, -.25), EDGE)
    m.loft(ring(TOWER, FLOOR, -.25)[::-1], ring(TOWER, CREST, -.25)[::-1], PALE)
    m.face(ring(TOWER, FLOOR, -.25), ROOF)
    w, s, e, n = TOWER
    front, right = Wall(m, (w, s), (e, s)), Wall(m, (e, s), (e, n))
    if not plain:
        for wall in (front, right, Wall(m, (e, n), (w, n)), Wall(m, (w, n), (w, s))):
            wall.flat(0, wall.long, 5.28, 5.42, "aaa398")
    for wall, a, b in ((front, 4.2, 7), (right, 4.9, 7.7)):
        # The name's letters are too small to draw: the red tile, and a light bar for each word.
        wall.block(a, b, 5.5, 5.98, .3, BOARD)
        wall.flat(a + .05, a + .8, 5.5, 5.98, LOGO, out=.45)
        if not plain:
            for u, v in ((.95, 1.2), (1.35, 1.9), (2.05, 2.65)):
                wall.flat(a + u, a + v, 5.64, 5.84, LIT, out=.45)


def dining(m, plain):
    """The glazed corner: a low wall, panes between posts, and a sloped roof that runs up under the canopy."""
    w, s, e, n = GLAZED
    area(GLAZED, -1, .75, LOW, m)
    inner = (w + .15, s + .2, e - .2, n - .15)
    area(inner, .7, 2.32, GLASS, m)
    area((w + .35, -9.15, 6.45, n - .35), 2.2, 3.1, FRAME, m)
    hi, lo, top, east = 2.88, 2.32, -9.35, 6.65
    m.face([(w, s, lo), (e, s, lo), (east, top, hi), (w, top, hi)], SLOPE)
    m.face([(e, s, lo), (e, n, lo), (east, n, hi), (east, top, hi)], SLOPE)
    m.face([(w, top, lo), (w, s, lo), (w, top, hi)], FRAME)
    m.face([(e, n, lo), (east, n, lo), (east, n, hi)], FRAME)
    if plain:
        return
    for x0, y0, x1, y1 in ((w, s, e, s), (e, s, e, n)):  # the gutter
        m.rod((x0, y0, lo), (x1, y1, lo), .1, FRAME, 4)
    a, b = Wall(m, (inner[0], inner[1]), (inner[2], inner[1])), Wall(m, (inner[2], inner[1]), (inner[2], inner[3]))
    for wall, count in ((a, 8), (b, 5)):
        for k in range(count + 1):
            x = .07 + (wall.long - .14) * k / count
            wall.flat(x - .07, x + .07, .75, 2.25, FRAME)
    for k in range(9):
        x = w + .1 + (east - w - .1) * k / 8
        m.rod((x, s, lo + .05), (x, top, hi + .05), .07, RIB, 4)
    for k in range(1, 6):
        y = top + (n - .1 - top) * k / 5
        m.rod((e, y, lo + .05), (east, y, hi + .05), .07, RIB, 4)
    m.rod((e, s, lo + .05), (east, top, hi + .05), .08, RIB, 4)


def draw(m, plain):
    w, s, e, n = CORE
    area(CORE, -1, 3.2, PALE, m)
    area((4.9, 2.4, 6.4, n), -1, 3.2, PALE, m)  # the closed part at the back of the parking side
    m.loft(ring(CANOPY, 3), ring(CANOPY, 3.5), RED)
    m.face(ring(CANOPY, 3.5), ROOF)
    m.face(ring(CANOPY, 3)[::-1], SOFFIT)
    tower(m, plain)
    dining(m, plain)

    front = Wall(m, (w, s), (GLAZED[0], s))
    front.flat(0, 3.3, .8, 2.9, GLASS)
    area((w - .3, s - .3, w + 3.3, s + .5), -1, .85, LOW, m)  # the white wall wraps the corner
    front.flat(3.4, 4.3, .1, 2.9, GLASS)
    if not plain:
        for x in (.08, 1.7, 3.3):
            front.flat(x - .08, x + .08, .85, 2.9, FRAME, 2)
        front.flat(3.38, 4.35, 2.15, 2.31, FRAME, 2)
        front.flat(3.4, 4.3, .1, .3, FRAME, 2)
    front.block(4.3, 4.5, -1, 2.95, .35, RED)

    left = Wall(m, (w, n), (w, s))  # the drive-through side, measured from the back
    left.flat(.3, 1.6, .9, 2.7, GLASS)  # the order window, seen only from the side
    left.block(1.8, 4.8, -1, 2.98, .25, PALE)
    left.flat(4.8, 13.1, -.3, 2.95, YELLOW)
    left.flat(13.1, left.long, .85, 2.95, GLASS)
    left.block(13.1, left.long - .3, -1, .8, .45, RED)
    if not plain:
        for x in (13.2, 15, 16.8):
            left.flat(x - .08, x + .08, .85, 2.95, FRAME, 2)

    Wall(m, (e, GLAZED[3]), (e, 2.4)).door({"color": FRAME}, .5, 1.7, 0, 2.3, plain)  # the side door, dark in the photo
    # No photo shows the back, so it stays plain.
