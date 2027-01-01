"""A corner row of three shops behind one stepped parapet: each shop has a raised middle part with a red pitched roof behind it. Dark trim
follows the steps, a dark awning runs the whole front under high transom windows, and the corner on Oak Street is faced in maroon tile.
The front is on Encinal Avenue, at -y. Oak Street is at +x, where the wall is blank and mauve. The left end is not in a photo and stays plain."""
from landmarks.kit import Wall

PLACE = (-122.245289, 37.762823)
TURN = 151.2
SITE = [(9.7, 7.7), (9.7, -9.4), (-21.6, -9.4), (-21.6, 7.7)]
MACHINES = [(3.8, 3.9, 1.8, 1.1, 5.0, 6.6), (4.6, 0.0, 1.8, 1.0, 5.0, 6.2), (4.4, -3.8, 2.7, 1.8, 5.0, 6.6)]
MACHINES: list = []
OUTLINE = [(7.5, 6.25), (-20.4, 6.25), (-20.4, -6.4), (7.5, -6.4)]

W, E, S, N = -20.4, 7.5, -6.4, 6.25
TAN, MAUVE, BACK, TRIM = "bfb19d", "ad9c98", "cdbb98", "615c58"
TILE, AWNING, FRAME, GLASS, ROOF, DUCT = "733a41", "3f4b48", "4f504d", "19394e", "b07c70", "a2604f"
LOW, HIGH, SIDE = 6.35, 6.95, 5.8  # the parapet on the front, its raised parts, and along Oak Street
RAISED = [(-18.1, -11.6), (-7.1, -1.2), (2.7, 5.3)]
ROOFS = [(-20.4, -15, -9.5, 7.75), (-9.5, -4.5, .5, 7.8), (.5, 4.1, 7.2, 6.7)]  # eave, ridge, eave, height
TRANSOMS = [(-19.9, -15.1), (-14.5, -9.8), (-9.2, -4.6), (-4, 1), (1.5, 6.9)]
EAVES = 5.05


def slab(m, x0, x1, y0, y1, z0, z1, right=TAN, inner=None):
    """A piece of wall, its end toward Oak Street in its own color. Its inner side is seen only from `inner` up, above the roof."""
    inner = z0 if inner is None else inner
    m.face([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], TAN)
    m.face([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], right)
    m.face([(x1, y1, inner), (x0, y1, inner), (x0, y1, z1), (x1, y1, z1)], BACK)
    m.face([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], TAN)
    m.face([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], TRIM)


def roof(m, a, c, b, top):
    """A pitched roof that leans back behind the parapet, and its gable at the back."""
    s, r = S + .35, S + 2.1
    m.face([(a, s, EAVES), (b, s, EAVES), (c, r, top)], ROOF)
    m.face([(b, s, EAVES), (b, N, EAVES), (c, N, top), (c, r, top)], ROOF)
    m.face([(a, N, EAVES), (a, s, EAVES), (c, r, top), (c, N, top)], ROOF)
    m.face([(b, N, EAVES), (a, N, EAVES), (c, N, top)], BACK)


def vent(m, x, y, low, high, r, n):
    """A round exhaust fan on its curb."""
    m.box(x, y, r * 2, r * 2, low, high - .75, DUCT)
    m.taper(x, y, r * .7, r * .7, high - .75, high - .5, DUCT, n)
    m.taper(x, y, r, r, high - .5, high - .2, DUCT, n)
    m.taper(x, y, r * .7, r * .6, high - .2, high, DUCT, n)


def shopfront(front, k, a, b, plain):
    """One bay: glass under the awning, over a low tiled or dark wall, and the transom above it."""
    p, q = a - W, b - W
    front.flat(p, q, 3.25, 4.3, FRAME)
    front.flat(p - .3, q + .3, .85, 2.9, FRAME)
    front.flat(p - .3, q + .3, 0, .85, TILE if k > 1 else FRAME)
    if plain:
        front.flat(p + .1, q - .1, 3.35, 4.2, GLASS, 2)
        front.flat(p, q, 1, 2.75, GLASS, 2)
        return
    n = 2 if k == 4 else 3
    wide = (q - p) / n
    for i in range(n):
        front.flat(p + i * wide + .1, p + (i + 1) * wide - .1, 3.37, 4.18, GLASS, 2)
    door = (q - p) * (.52 if k == 4 else .42)  # the doors of the left three bays are a guess
    front.flat(p, p + door - .15, 1, 2.75, GLASS, 2)
    front.flat(p + door, p + door + 1.3, 0, 2.9, FRAME, 2)
    front.flat(p + door + .15, p + door + 1.15, .25, 2.7, GLASS, 3)
    front.flat(p + door + 1.45, q, 1, 2.75, GLASS, 2)


def draw(m, plain):
    m.prism([(E - .35, N), (W, N), (W, S + .35), (E - .35, S + .35)], -1, EAVES, BACK, ROOF)
    for r in ROOFS:
        roof(m, *r)
    # The parapets: the front with its raised parts, the corner, and the wall on Oak Street.
    slab(m, W, E, S, S + .35, -1, LOW, MAUVE, EAVES - .2)
    for a, b in RAISED:
        slab(m, a, b, S, S + .35, LOW, HIGH)
    x, y = E - .35, S + .35
    m.face([(E, y, -1), (E, N, -1), (E, N, SIDE), (E, y, SIDE)], MAUVE)
    m.face([(E, N, -1), (x, N, -1), (x, N, SIDE), (E, N, SIDE)], BACK)
    m.face([(x, N, EAVES - .2), (x, y, EAVES - .2), (x, y, SIDE), (x, N, SIDE)], BACK)
    m.face([(x, y, SIDE), (E, y, SIDE), (E, N, SIDE), (x, N, SIDE)], TRIM)
    slab(m, E - .35, E, S + .35, S + 1.9, SIDE, LOW, MAUVE)

    front, side, back = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N)), Wall(m, (E, N), (W, N))
    for k, (a, b) in enumerate(TRANSOMS):
        shopfront(front, k, a, b, plain)
    front.awning(dict(out=2, color=AWNING), 0, 27.3, 2.75, 3.2, plain)
    front.block(0, 27.3, 2.45, 2.75, 2, AWNING)
    front.flat(0, 27.9, 5.6, 5.82, TRIM)

    # The tiled corner with its window and transom, and the trim stepping down.
    m.box(7.425, S + .825, .45, 1.95, -1, 3.15, TILE)
    side.flat(.3, 1.5, .8, 2.9, GLASS, 2)
    side.flat(.2, 1.65, 3.25, 4.35, FRAME)
    side.flat(.35, 1.5, 3.4, 4.2, GLASS, 2)
    side.flat(0, 1.5, 5.6, 5.82, TRIM)
    side.flat(1.3, 12.4, 5.05, 5.27, TRIM)

    for x, y, wide, deep, top in ((-1.5, -1, 1.2, 3.4, 6.95), (1.6, 1, 1.8, 1.8, 6.05), (-2.1, 4.9, .9, .9, 7.9)):  # from the scan
        m.box(x, y, wide, deep, EAVES, top, DUCT)
    vent(m, 4.9, -1.6, 5.8, 7.9, .5, 5 if plain else 10)
    vent(m, 4.9, 2.2, 5.8, 7.6, .4, 5 if plain else 10)
    # The corner of the back wall, with its door.
    back.block(.15, 1.9, -1, 4.7, .3, BACK)
    back.flat(.3, 1.3, .2, 2.5, FRAME, out=.45)
    if plain:
        return
    at = [0, *(x - W for r in RAISED for x in r), E - W]
    for i, (a, b) in enumerate(zip(at, at[1:])):
        top = HIGH if i % 2 else LOW
        front.flat(a, b, top - .2, top, TRIM)
    for a, b in RAISED:
        front.flat(a - W, a - W + .2, LOW - .2, HIGH, TRIM)
        front.flat(b - W - .2, b - W, LOW - .2, HIGH, TRIM)
    side.flat(0, 1.9, LOW - .2, LOW, TRIM)
    side.flat(1.7, 1.9, SIDE - .2, LOW, TRIM)
    side.flat(1.7, 12.4, SIDE - .2, SIDE, TRIM)
    side.flat(1.3, 1.5, 5.05, 5.82, TRIM)
    m.box(-7, S - 1.6, .9, .16, 3.1, 4.1, "e3e2dc")  # a white hanging sign
