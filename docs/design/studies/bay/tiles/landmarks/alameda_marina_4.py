"""A row of three-story townhouses at the marina: a long white front with gray framed window boxes, brown boxes with balconies cut into
them, gray frames round both front corners with brick-colored panels beside the windows, stair heads on the roof and low garden walls."""
from landmarks.kit import Wall

PLACE = (-122.247924, 37.774263)
TURN = 331.3
SITE = [(22.7, 7.9), (22.7, -7.9), (-22.6, -7.9), (-22.7, 7.9)]
OUTLINE = [(21.2, 6.4), (-21.2, 6.4), (-21.1, -6.4), (21.2, -6.4)]

# The scan is older than the building: the plan is OUTLINE, the heights come from the photos.
MACHINES: list = []

WHITE, WARM, BLUE, BROWN, BRICK = "dfe1e3", "8f8a84", "7b8187", "675c55", "9f7860"
FRAME, GLASS, DARK, DOOR, IRON = "f0f0ee", "19455e", "51483f", "6f483f", "3f3d3c"
ROOF, HOUSE = "cacabf", "96928b"

W, E, S, N = -21.2, 21.2, -6.4, 6.4
IN = 1.3  # how deep the doorways and balconies are
FLAT, TOP, LEFT_TOP, BACK_TOP = 10.1, 10.75, 11.2, 10.45
LOW, HIGH = 2.65, 9.5  # the framed boxes
SILL, HEAD = 3.55, 8.5  # their openings
OUT = .75
UPPER, LOWER = (6.55, 8.35), (3.65, 5.4)

# Framed boxes between the ends: left, right, the opening's left and right, color, balcony, brick, and the doorway under it.
BOXES = [
    (-13.6, -10.0, -12.6, -10.8, BROWN, True, True, (-13.3, -10.5)),
    (-8.0, -4.5, -7.2, -5.3, BLUE, False, True, (-6.3, -4.7)),
    (-3.05, .2, -2.5, -.4, BLUE, False, False, (-1.5, 0)),
    (1.8, 5.2, 2.6, 4.4, BROWN, True, True, (2.0, 4.9)),
    (5.2, 8.6, 5.9, 7.7, BLUE, False, True, (5.4, 6.9)),
    (10.5, 13.9, 11.3, 13.1, BROWN, True, True, (10.9, 13.6)),
]
SLITS = [(-14.9, 3), (-9.5, 2), (-4.15, 2), (.8, 3), (9.4, 2), (14.7, 3)]  # narrow windows: left edge, floors
GROUND = [(-18.8, -16.8), (-9.7, -7.9), (-4.0, -2.2), (8.5, 10.3), (16.8, 18.8)]
GARDENS = [(-15.6, -13.4), (-4.6, -2.5), (.2, 1.8), (13.8, 15.5)]


def slab(m, w, s0, s1, z0, z1, out, back, color, top=None):
    """A block on a wall from `back` metres behind its face to `out` before it."""
    p = lambda z: [w.at(s, z, o) for s, o in ((s0, out), (s1, out), (s1, -back), (s0, -back))]
    m.loft(p(z0), p(z1), color)
    m.face(p(z1), top or color)
    if z0 > 0:
        m.face(p(z0)[::-1], color)


def skin(m, w, s0, s1, out, holes):
    """The outer part of a wall, with openings (left, right, low, high) through it."""
    cuts = sorted({s0, s1, *(h[0] for h in holes), *(h[1] for h in holes)})
    for a, b in zip(cuts, cuts[1:]):
        z = -1
        for h in sorted((h for h in holes if h[0] < (a + b) / 2 < h[1]), key=lambda h: h[2]):
            if h[2] > z:
                slab(m, w, a, b, z, h[2], out, IN, WHITE)
            z = h[3]
        slab(m, w, a, b, z, FLAT, out, IN, WHITE, ROOF)


def window(w, s0, s1, z0, z1, panes, on, plain):
    """A white frame, its glass and its bars, on a wall `on` metres out."""
    if plain:
        return w.flat(s0, s1, z0, z1, GLASS, out=on + .2)
    w.flat(s0 - .1, s1 + .1, z0 - .1, z1 + .1, FRAME, out=on + .15)
    w.flat(s0, s1, z0, z1, GLASS, out=on + .3)
    for k in range(1, panes):
        s = s0 + (s1 - s0) * k / panes
        w.flat(s - .06, s + .06, z0, z1, FRAME, out=on + .45)
    z = z0 + (z1 - z0) * .3
    w.flat(s0, s1, z - .05, z + .05, FRAME, out=on + .45)


def recess(m, w, s0, s1, z0, z1, out, color):
    """The lining of an opening."""
    w.flat(s0, s1, z0, z1, color, out=.15 - IN)
    for a, b in ((s0, s0 + .18), (s1 - .18, s1)):
        slab(m, w, a, b, z0, z1, out, IN, color)
    slab(m, w, s0, s1, z1 - .18, z1, out, IN, color)


def framed(m, w, s0, s1, u0, u1, color, balcony, brick, door, plain):
    if plain:
        slab(m, w, s0, s1, LOW, HIGH, OUT, 0, color)
        if brick:
            w.flat(u0, u1, 5.4, 6.55, BRICK, out=OUT + .15)
        w.flat(u0, u1, *UPPER, GLASS, out=OUT + .15)
        w.flat(u0, u1, 3, 5.4, DARK if balcony else GLASS, out=OUT + .15)
        w.flat(*door, 0, 2.5, DARK, out=.15)
        return
    sill = 3 if balcony else SILL
    for a, b, z0, z1 in ((s0, u0, LOW, HIGH), (u1, s1, LOW, HIGH), (u0, u1, LOW, sill), (u0, u1, HEAD, HIGH)):
        slab(m, w, a, b, z0, z1, OUT, 0, color)
    w.flat(u0, u1, 5.65 if balcony else sill, HEAD, BRICK if brick else color, out=.15)
    window(w, u0 + .12, u1 - .12, *UPPER, 2, .15, plain)
    if balcony:
        recess(m, w, u0, u1, sill, 5.65, .05, DARK)
        w.flat(u0 + .35, u1 - .5, sill + .05, 5.3, FRAME, out=.3 - IN)
        w.flat(u0 + .47, u1 - .62, sill + .15, 5.2, GLASS, out=.45 - IN)
        slab(m, w, u0, u1, 3.95, 4.07, OUT - .1, -OUT + .25, IRON)
        for k in range(1, 7):
            s = u0 + (u1 - u0) * k / 7
            slab(m, w, s - .03, s + .03, 3, 3.95, OUT - .15, -OUT + .22, IRON)
    else:
        window(w, u0 + .12, u1 - .12, *LOWER, 2, .15, plain)
    # The doorway under it.
    a, b = door
    recess(m, w, a, b, 0, LOW, .05, color if color == BROWN else "62666a")
    if b - a > 2:
        w.flat(a + .35, a + .85, .2, 2.3, FRAME, out=.3 - IN)
        w.flat(a + .45, a + .75, .3, 2.2, GLASS, out=.45 - IN)
        w.flat(a + 1.1, a + 2.1, 0, 2.3, DOOR, out=.3 - IN)
    else:
        w.flat(a + .3, b - .3, 0, 2.3, DARK, out=.3 - IN)


def corner(m, side, front, flank, plain):
    """The gray framed box round a front corner, open at the corner itself, with brick and windows in it. `side` is -1 or 1."""
    x = lambda v: side * v
    edge, near, back = 21.2, 16.1, -4.2

    def ell(out, a, b, z0, z1, color, into=.2):
        ring = [(x(edge + out), S - out), (x(a), S - out), (x(a), S + into), (x(edge - into), S + into), (x(edge - into), b), (x(edge + out), b)]
        m.prism(ring if side < 0 else ring[::-1], z0, z1, color)

    ell(OUT, near, back, LOW, SILL, WARM)
    ell(OUT, near, back, HEAD, HIGH, WARM)
    ell(.15, near + .3, back - .3, SILL, HEAD, BRICK, .3)
    m.box(x(near + .5), S - OUT / 2 + .3, 1, OUT + .6, SILL, HEAD, WARM)
    m.box(x(edge + OUT / 2 - .05), back - .525, OUT + .1, 1.05, SILL, HEAD, WARM)
    u0, u1 = (1.1, 3.9) if side < 0 else (2 * 21.2 - 3.9, 2 * 21.2 - 1.1)
    for z in (UPPER, LOWER):
        window(front, u0, u1, *z, 3, .15, plain)
        v0, v1 = (N + 5.35, N + 6.1) if side < 0 else (.3, 1.05)
        window(flank, v0, v1, *z, 1, .15, plain)


def flank(m, w, side, plain):
    """An end wall. Its middle stands out, with a balcony over an entry. Only the left end's back part shows in a photo."""
    s = (lambda a, b: (N - b, N - a)) if side < 0 else (lambda a, b: (a - S, b - S))  # y to metres along the wall
    porch = s(-1.1, 1.5)
    for a, b, out, holes in ((S + IN, -1.5, 0, []), (-1.5, 2.3, .4, [] if plain else [(*porch, 0, 2.6), (*porch, 3, 5.7)]), (2.3, N, 0, [])):
        skin(m, w, *s(a, b), out, holes)
    for z in ((4, 5.5), (7, 8.6)):
        window(w, *s(-3.2, -2.7), *z, 1, 0, plain)
    window(w, *s(.1, .6), 7, 8.6, 1, .4, plain)
    if plain:
        w.flat(*porch, 0, 5.7, DARK, out=.6)
    else:
        recess(m, w, *porch, 0, 2.6, .45, DARK)
        recess(m, w, *porch, 3, 5.7, .45, DARK)
        w.flat(porch[0] + .5, porch[1] - .9, 3.05, 5.35, FRAME, out=.3 - IN)
        w.flat(porch[0] + .62, porch[1] - 1.02, 3.15, 5.25, GLASS, out=.45 - IN)
        slab(m, w, *porch, 2.75, 3, .65, -.4, IRON)
        slab(m, w, *porch, 3, 4.05, .6, -.45, IRON)
    if side < 0:
        for z in ((4, 5.5), (7, 8.6)):
            window(w, *s(3.5, 5.1), *z, 2, 0, plain)
        w.flat(*s(2.5, 5.9), 0, 2.7, WARM, out=.15)
    top = LEFT_TOP if side < 0 else TOP
    for a, b, out, z in ((S, -1.5, 0, top), (-1.5, 2.3, .4, top), (2.3, N, 0, BACK_TOP)):
        slab(m, w, *s(a, b), FLAT, z, out, .3, WHITE)


def draw(m, plain):
    front = Wall(m, (W, S), (E, S))
    left, right = Wall(m, (W, N), (W, S)), Wall(m, (E, S), (E, N))
    m.box(0, (S + IN + N) / 2, E - W - 2 * IN, N - S - IN, -1, FLAT, WHITE, ROOF)
    along = lambda *x: [v - W for v in x]
    holes = []
    if not plain:
        for s0, s1, u0, u1, _, balcony, _, door in BOXES:
            holes.append((*along(*door), 0, LOW))
            if balcony:
                holes.append((*along(u0, u1), 3, 5.65))
    skin(m, front, 0, E - W, 0, holes)
    slab(m, front, *along(W, -15.3), FLAT, LEFT_TOP, 0, .3, WHITE)
    slab(m, front, *along(-15.3, E), FLAT, TOP, 0, .3, WHITE)
    m.box(0, N - .15, E - W, .3, FLAT, BACK_TOP, WHITE)  # the back isn't in any photo, so it stays plain
    flank(m, left, -1, plain)
    flank(m, right, 1, plain)
    corner(m, -1, front, left, plain)
    corner(m, 1, front, right, plain)
    for s0, s1, u0, u1, color, balcony, brick, door in BOXES:
        framed(m, front, *along(s0, s1, u0, u1), color, balcony, brick, along(*door), plain)
    for x, floors in SLITS:
        for z in ((7, 8.6), (4, 5.5), (1, 2.35))[:floors]:
            window(front, *along(x, x + .5), *z, 1, 0, plain)
    for a, b in GROUND:
        window(front, *along(a, b), .9, 2.4, 2, 0, plain)
    # Stair heads on the roof. How far back they reach is a guess.
    for a, b in ((-19, -14.4), (-6.9, -4.3), (5, 7.6), (15, 19)):
        m.box((a + b) / 2, .8, b - a, 7, FLAT, 12.5, HOUSE)
    for a, b in GARDENS:  # low garden walls of level boards
        if plain:
            m.box((a + b) / 2, S - 1, b - a, .2, -1, 1.1, FRAME)
            continue
        m.box((a + b) / 2, S - .83, b - a - .4, .2, -1, 1, "b9bbbc")
        for z in (.05, .42, .79):
            m.box((a + b) / 2, S - 1.05, b - a, .3, z, z + .27, FRAME)
        for x in (a + .08, b - .08):
            m.box(x, S - .5, .16, 1, -1, 1.06, FRAME)
