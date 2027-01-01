"""Green shop house on Park Street, Alameda: two storeys of pale green boards with cream trim, a stepped false front over a deep cornice, three
paired windows, a shopfront with a long transom and a set-back door, a light well in the right side, and a brown-roofed house behind the front
block whose upper floor overhangs the drive. Park Street is at -y. The gas station is at -x and a drive at +x. No photo shows the back: it is plain."""
from landmarks.kit import Wall

PLACE = (-122.244407, 37.761969)
TURN = 236.3
SITE = [(-7.4, 12.8), (5.0, 12.8), (5.0, -0.3), (7.4, -0.3), (7.4, -12.8), (-7.4, -12.8)]
OUTLINE = [(-5.9, 11.3), (-5.9, -11.3), (5.9, -11.3), (5.9, -1.8), (3.5, -1.8), (3.5, 11.3)]

GREEN, CREAM, NAVY = "a2b99e", "e8e0c8", "3b4d5f"
GLASS, SHOP, FLAT, TILES, SHADE = "19455e", "19394e", "bfbfbf", "8d7566", "7f967e"

W, E, F = -5.77, 5.9, -11.3  # the side walls and the front
BACK, PORCH = -1.5, -.2      # where the front block ends above and below
HOUSE, HIP = 3.9, 7.8        # the right wall and the back of the house behind
MID = .06                    # the middle of the false front
ROOF, TOP = 7.15, 7.55


def sash(w, x0, x1, z0, z1, plain, frame=CREAM):
    """A tall window in a frame."""
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS)
    w.flat(x0 - .17, x1 + .17, z0 - .2, z1 + .2, frame)
    mid = (z0 + z1) / 2
    for a, b in ((z0, mid - .07), (mid + .07, z1)) if z1 - z0 > 1.3 else ((z0, z1),):
        w.flat(x0, x1, a, b, GLASS, 2)


def pair(w, x0, x1, low, plain):
    """Two windows side by side in one cream frame. `low` is the kind with boarded panels over and under it."""
    z0, z1 = 4.15, 6.2
    if plain:
        return w.flat(x0 + .2, x1 - .2, 4.9 if low else z0 + .2, z1 - .25, GLASS)
    w.flat(x0, x1, z0, z1, CREAM)
    w.block(x0 - .08, x1 + .08, z1, z1 + .14, .28, CREAM)
    w.block(x0 - .05, x1 + .05, z0 - .12, z0, .28, CREAM)
    mid = (x0 + x1) / 2
    for a, b in ((x0 + .2, mid - .1), (mid + .1, x1 - .2)):
        bottom, top = (4.88, 5.68) if low else (z0 + .15, z1 - .2)
        w.flat(a, b, bottom, top, NAVY, 2)
        for c, d in ((bottom + .1, top - .1),) if low else ((bottom + .1, 5.08), (5.22, top - .1)):
            w.flat(a + .1, b - .1, c, d, GLASS, 3)
        if low:
            w.flat(a, b, 4.33, 4.73, GREEN, 2)
            w.flat(a, b, 5.82, 6.05, GREEN, 2)


def parapet(m, plain):
    """The false front, stepped down from the middle and up again at the corners."""
    steps = [(W, TOP), (MID - 3.9, 7.2), (MID - 2.75, 7.42), (MID - 1.85, None), (MID + 1.85, 7.42), (MID + 2.75, 7.2), (MID + 3.9, TOP), (E, None)]
    for (a, high), (b, _) in zip(steps, steps[1:]):
        if high is None:  # the middle, with a low peak
            line = [(a, 7.62), (MID, 7.8), (b, 7.62)]
            front = [(x, F, z) for x, z in [(a, ROOF - .2), (b, ROOF - .2), *line[::-1]]]
            back = [(x, F + .3, z) for x, _, z in front]
            m.face(front, GREEN)
            m.face(back[::-1], GREEN)
            for k in (1, 2, 3, 4):
                j = (k + 1) % 5
                m.face([front[k], back[k], back[j], front[j]], CREAM)
        else:
            m.box((a + b) / 2, F + .15, b - a, .3, ROOF - .2, high, GREEN, CREAM)


def shopfront(m, plain):
    w = Wall(m, (W, F), (E, F))
    o = -W  # the wall's own x is the drawing's plus this
    f = lambda a, b, z0, z1, color, layer=2: w.flat(a + o, b + o, z0, z1, color, layer)
    if plain:
        f(W, E, 3.25, 3.58, CREAM, 1)
        f(-5.3, -4.15, .1, 3.1, SHOP, 1)
        f(-3.75, 2.25, 2.35, 3.15, SHOP, 1)
        f(-3.75, -2.6, .45, 1.95, SHOP, 1)
        f(1.2, 2.25, .45, 1.95, SHOP, 1)
        return
    # Cream boards all over, and everything else set on them.
    f(W, -2.6, -.3, 2.05, CREAM, 1)
    f(1.2, E, -.3, 2.05, CREAM, 1)
    f(W, E, 2.05, 3.25, CREAM, 1)
    w.block(0, E - W, 3.25, 3.58, .3, CREAM)
    for a, b in ((-5.67, -5.46), (2.43, 2.67), (5.62, 5.82)):  # the piers' green strips
        f(a, b, .5, 2.95, GREEN)
        f(a, b, .05, .36, GREEN)
    # The door to the flat upstairs, and the light over it.
    f(-5.3, -4.15, 0, 2, NAVY)
    f(-5.08, -4.37, .45, 1.85, SHOP, 3)
    f(-5.3, -4.15, 2.3, 3.15, NAVY)
    f(-5.18, -4.27, 2.42, 3.03, SHOP, 3)
    # The long transom.
    f(-3.8, 2.3, 2.3, 3.18, NAVY)
    for k in range(8):
        a = -3.7 + k * .75
        f(a, a + .65, 2.4, 3.08, SHOP, 3)
    # Shop windows left and right of the entry.
    for a, b in ((-3.75, -2.68), (1.28, 2.28)):
        f(a, b, .42, 1.97, SHOP)
        f(a, b, .05, .32, GREEN)
    # The closed bay at the right.
    f(2.85, 5.5, 2.4, 3.15, GREEN)
    for k in range(1, 5):
        x = 2.85 + k * 2.65 / 5
        f(x - .05, x + .05, 2.4, 3.15, CREAM, 3)
    f(2.85, 5.5, .46, 2.05, GREEN)
    f(2.85, 4.12, .05, .34, GREEN)
    f(4.24, 5.5, .05, .34, GREEN)
    # The entry, set back between slanted windows.
    for a, b in (((-2.6, F), (-1.65, F + 1)), ((.2, F + 1), (1.2, F))):
        side = Wall(m, a, b)
        side.flat(0, side.long, -.3, 2.05, CREAM)
        side.flat(.17, side.long - .2, .42, 1.97, SHOP, 2)
        side.flat(.17, side.long - .2, .05, .32, GREEN, 2)
    door = Wall(m, (-1.65, F + 1), (.2, F + 1))
    door.flat(0, door.long, -.3, 2.05, NAVY)
    for a in (.2, 1):
        door.flat(a, a + .65, .4, 1.9, SHOP, 2)


def front_block(m, plain):
    entry = [] if plain else [(-2.6, F), (-1.65, F + 1), (.2, F + 1), (1.2, F)]
    m.prism([(W, F), *entry, (E, F), (E, BACK), (W, BACK)], -1, 2.05, GREEN)
    m.prism([(W, F), (E, F), (E, BACK), (W, BACK)], 2.05, 4.2, GREEN, CREAM)
    if entry:
        m.face([(*p, 2.05) for p in entry[::-1]], CREAM)
    well = [] if plain else [(E, -7.45), (4.5, -7.45), (4.5, -5.5), (E, -5.5)]
    m.prism([(W, F), (E, F), *well, (E, BACK), (W, BACK)], 4.2, ROOF, GREEN, FLAT)
    # Side parapets, lower than the corners of the front.
    m.box(W + .12, (F + .3 + BACK) / 2, .24, BACK - F - .3, ROOF - .1, TOP - .05, GREEN, CREAM)
    for a, b in [(F + .3, BACK)] if plain else [(F + .3, -7.45), (-5.5, BACK)]:
        m.box(E - .12, (a + b) / 2, .24, b - a, ROOF - .1, TOP - .05, GREEN, CREAM)
    parapet(m, plain)

    w = Wall(m, (W, F), (E, F))
    w.block(0, E - W, 6.82, 7.06, .48, CREAM)
    if not plain:
        w.block(0, E - W, 6.52, 6.82, .22, CREAM)
        for a in (0, E - W - .22):
            w.flat(a, a + .22, 3.58, 6.52, CREAM)
    for x, low in ((-4.75, 0), (-.97, 0), (2.65, 1)):
        pair(w, x - W, x - W + 2.28, low, plain)
    shopfront(m, plain)

    side = Wall(m, (E, F), (E, PORCH))
    sash(side, 6.72, 8.72, 4.45, 5.75, plain)
    if not plain:
        side.flat(0, .2, -.3, 6.52, CREAM)
        side.flat(.95, 1.85, -.1, 2.05, CREAM)          # the side door
        side.flat(1.1, 1.7, .1, 1.88, "d9d0b2", 2)
        inner = Wall(m, (4.5, -7.45), (4.5, -5.5))     # the light well
        sash(inner, .5, 1.45, 4.75, 6.1, plain)


def house(m, plain):
    """The house behind: a plain ground floor, the floor over it standing out to the right, and a low brown hipped roof with a small gable to the front."""
    m.box((W + 3) / 2, (BACK + HIP) / 2, 3 - W, HIP - BACK, -1, 3.3, GREEN)
    m.box((HOUSE + E) / 2 - .5, (BACK + PORCH) / 2, E - HOUSE + 1, PORCH - BACK, -1, 3.5, GREEN, FLAT)
    m.box((W + HOUSE) / 2, (BACK + HIP) / 2, HOUSE - W, HIP - BACK, 3.3, 7.25, GREEN, FLAT)
    m.face([(3, HIP, 3.3), (HOUSE, HIP, 3.3), (HOUSE, BACK, 3.3), (3, BACK, 3.3)], SHADE)
    left, eaves, over = W + .45, 8.5, .4
    for low, high, color in ((7.25, 7.8, GREEN), (7.8, eaves - .2, CREAM)):
        m.box((left + HOUSE) / 2, (BACK + HIP) / 2, HOUSE - left, HIP - BACK, low, high, color)
    a, b, s, n = left - over, HOUSE + over, BACK - .3, HIP + over
    ring = lambda x0, y0, x1, y1, z: [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    m.face(ring(a, s, b, n, eaves - .2)[::-1], CREAM)
    m.loft(ring(a, s, b, n, eaves - .2), ring(a, s, b, n, eaves), CREAM)
    low, high = ring(a, s, b, n, eaves), ring(-2.5, 1.2, 1.3, 5, 9.9)
    m.loft(low, high, TILES)
    m.face(high, TILES)
    # The small gable at its front, in the scan and in the view from the gas station.
    mid = -.6
    m.face([(mid - 2, s, eaves), (mid + 2, s, eaves), (mid, s, 9.8)], CREAM)
    m.face([(mid + 2, s, eaves), (mid, 1.3, 9.8), (mid, s, 9.8)], TILES)
    m.face([(mid, 1.3, 9.8), (mid - 2, s, eaves), (mid, s, 9.8)], TILES)

    # The flat-roofed end at the back, from the scan.
    m.prism([(W, HIP), (2.6, HIP), (2.6, 11.3), (-1.2, 11.3), (-1.2, 10.1), (W, 10.1)], -1, 7, GREEN, FLAT)
    m.box((2.6 + HOUSE) / 2, HIP + .45, HOUSE - 2.6, .9, 3.3, 6.5, GREEN, FLAT)
    # The deck at its side.
    m.box((2.6 + HOUSE) / 2, 10.1, HOUSE - 2.6, 2.8, 3.1, 3.35, CREAM)
    m.box(HOUSE - .1, 10.1, .2, 2.8, 3.35, 4.5, CREAM)
    m.box((2.6 + HOUSE) / 2 - .1, 11.4, HOUSE - 2.8, .2, 3.35, 4.5, CREAM)

    east = Wall(m, (HOUSE, BACK), (HOUSE, HIP))
    for y in (4.05, 5.95):
        sash(east, y - BACK, y - BACK + .85, 4.3, 6.3, plain)
    sash(east, 3.5, 4.35, 3.55, 6.3, plain)            # the porch door
    west = Wall(m, (W, 10.1), (W, F))
    for y, wide, z0, z1 in ((9.2, .5, 4.75, 5.6), (7.4, .5, 4.5, 5.6), (4.4, .8, 4.1, 5.95), (-3.5, .95, 5.35, 6.25)):
        sash(west, 10.1 - y, 10.1 - y + wide, z0, z1, plain)
    if plain:
        return
    # The porch on the ground floor's end, with its railing.
    m.box(E - .1, (BACK + PORCH) / 2, .2, PORCH - BACK, 3.5, 4.55, CREAM)
    m.box((HOUSE + E) / 2, PORCH - .1, E - HOUSE - .4, .2, 3.5, 4.55, CREAM)


def draw(m, plain):
    front_block(m, plain)
    house(m, plain)
