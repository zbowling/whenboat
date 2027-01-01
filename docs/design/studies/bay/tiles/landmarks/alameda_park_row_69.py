"""Tan brick corner shops on Park Street, which is at -y, with the side street at +x. People know it by:
- one tall storey of tan brick, its parapet higher along Park Street and round the corner, under a white cornice
- the corner cut away below for a diagonal white doorway with brown double doors
- a white band of small-paned windows that wraps the square corner over that doorway
- small-paned windows in white frames over each shopfront, a maroon awning and a blue sign
- the long brick side wall with three barred windows and a white door, and the back painted ocher"""
from landmarks.kit import Wall

PLACE = (-122.245237, 37.761692)
TURN = 60.8
SITE = [(9.1, -10.7), (-9.1, -9.2), (-9.1, 10.5), (9.1, 10.5)]
MACHINES = [(-4.5, 2.2, 2.3, 2.9, 4.8, 5.7), (5.0, 6.7, 1.6, 1.1, 4.8, 6.8)]
MACHINES: list = [(-4.6, 2.2, 2.5, 2.9, 4.8, 5.7)]  # the photos show nothing at the second place
OUTLINE = [(7.6, -9.0), (7.6, 9.0), (-7.6, 9.0), (-7.6, -7.8)]

BRICK, COURSE, OCHER, WHITE, CAP, ROOF = "d2b488", "c09c6c", "cfa56c", "f0eee8", "a8957a", "eaeaea"
GLASS, WOOD, MAROON, BLUE, CANVAS, RAIL = "19394e", "93603c", "6e4040", "3f5fa6", "b59b76", "6a5d50"

W, E, F, B = -7.6, 7.6, -8.4, 9.0
SLANT = (-.079, F, B)  # Park Street isn't square to the side street
K = (B - F) / 18       # metres along the side street, which the slant stretches
CUT, BACK = E - 2.27, F + 2.13 * K  # the two ends of the doorway
STEP = F + 4.54 * K    # the tall parapet ends here
ROOFS, LOW, TALL = 4.85, 5.05, 5.3
HEAD = 2.6             # underside of the corner over the doorway


def bars(w, x0, x1, z0, z1, n, rows=2):
    """White bars over a pane: n panes across."""
    for k in range(1, n):
        x = x0 + (x1 - x0) * k / n
        w.flat(x - .05, x + .05, z0, z1, WHITE, 3)
    for k in range(1, rows):
        z = z0 + (z1 - z0) * k / rows
        w.flat(x0, x1, z - .05, z + .05, WHITE, 3)


def light(w, x0, x1, z0, z1, n, plain, rows=2):
    w.flat(x0, x1, z0, z1, GLASS, 2)
    if not plain:
        bars(w, x0, x1, z0, z1, n, rows)


def ears(m, w, x0, x1, top):
    """The plaster corners at the top of a frame."""
    a = .3
    m.face([w.at(x0, top - a, .45), w.at(x0 + a, top, .45), w.at(x0, top, .45)], WHITE)
    m.face([w.at(x1, top - a, .45), w.at(x1, top, .45), w.at(x1 - a, top, .45)], WHITE)


def round_corner(m, out, low, high, color):
    """A band over the doorway that turns the corner."""
    m.prism([(CUT - out / 2, F - out), (E + out, F - out), (E + out, BACK + out / 2), (E - .1, BACK + out / 2), (E - .1, F + .1), (CUT - out / 2, F + .1)],
            low, high, color)


def front(m, plain):
    w = Wall(m, (W, F), (E, F))
    for x0, x1, lights in ((.55, 6.95, ((.95, 2.45), (5.1, 6.6))), (7.35, 12.3, ((7.6, 8.9), (10.75, 12.05)))):
        w.flat(x0, x1, 2.85, 4, WHITE)
        if plain:
            w.flat(x0 + .3, x1 - .3, 3, 3.85, GLASS, 2)
            continue
        for a, b in lights:
            light(w, a, b, 3, 3.8, 3, plain)
        ears(m, w, lights[0][0], lights[1][1], 3.8)
        if x0 > 1:  # partly hidden by a lamp post in the photo
            light(w, 9.1, 10.55, 3, 3.8, 3, plain)
        else:
            w.flat(2.65, 4.9, 3, 3.8, "f7f5f0", 2)
            w.flat(2.85, 4.7, 3.05, 3.25, "55688f", 3)
    # The left shop: glass over a brick foot, and a door at its right.
    w.flat(.6, 6.85, .1, 2.6, CANVAS if plain else "7d6a55")
    w.flat(.75, 3.5, .6, 2.45, GLASS, 2)
    w.flat(3.65, 5.7, .6, 2.45, GLASS, 2)
    w.flat(5.95, 6.7, .2, 2.45, GLASS, 2)
    w.awning(dict(color=MAROON, out=.9), .1, 6.95, 2.4, 2.9, plain)
    # The right shop: one wide window in a white frame.
    w.flat(7.35, 12.3, .5, 2.6, WHITE)
    for a, b in ((7.5, 12.15),) if plain else ((7.5, 9.9), (10, 11.45), (11.55, 12.15)):
        w.flat(a, b, .6, 2.55, GLASS, 2)
    w.block(7.35, 12.4, 2.6, 2.8, .3, RAIL)
    w.block(7, 11.95, 4.12, 4.55, .2, BLUE)
    if not plain:
        w.block(7, 11.95, 4.04, 4.12, .3, RAIL)
        w.flat(.5, 14.7, 4.72, 4.95, COURSE)


def side(m, plain):
    w = Wall(m, (E, F), (E, B))
    # The corner shop's side window and its rolled awning.
    w.flat(2.5 * K, 3.88 * K, 2.9, 4.03, WHITE)
    light(w, 2.72 * K, 3.66 * K, 3.05, 3.85, 3, plain)
    w.flat(2.5 * K, 3.88 * K, .3, 2.5, WHITE)
    w.flat(2.68 * K, 3.74 * K, .4, 2.45, GLASS, 2)
    w.block(2.2 * K, 4.1 * K, 2.42, 2.86, .4, CANVAS, RAIL)
    # Barred windows and the white door.
    for a, b, n in ((7.86, 10.24, 2), (15.72, 16.9, 1)):
        a, b = a * K, b * K
        w.flat(a, b, 2.55, 4, WHITE)
        gap = .25  # the post between two panes
        wide = (b - a - .24 - gap * (n - 1)) / n
        for k in range(n):
            x = a + .12 + k * (wide + gap)
            light(w, x, x + wide, 2.67, 3.88, 2, plain, 1)
        if not plain:
            w.block(a - .08, b + .08, 2.43, 2.55, .2, COURSE)
    a, b = 14.05 * K, 14.97 * K
    w.flat(a, b, -.2, 4, WHITE)
    light(w, a + .12, b - .12, 2.6, 3.88, 2, plain, 1)
    if not plain:
        w.flat(a + .2, b - .2, 1.5, 1.95, GLASS, 2)
        w.flat(.4, 4.4 * K, 4.6, 4.8, COURSE)


def back(m, plain):
    """The half by the neighbor's house is hidden in the photos, and stays plain."""
    w = Wall(m, (E, B), (W, B))
    w.flat(3.75, 4.85, -.2, 2.6, WHITE)
    w.flat(3.9, 4.7, -.2, 2.05, "4b4a4c", 2)
    if plain:
        return
    w.flat(.95, 1.85, 3.05, 4.2, "b98950")
    w.flat(.35, .55, -.5, 4.6, "b98950")  # a pipe


def doorway(m, plain):
    w = Wall(m, (CUT, F), (E, BACK))
    c = w.long / 2
    w.flat(0, w.long, -.5, HEAD, WHITE)
    w.flat(c - .8, c + .8, -.5, 2.08, WOOD, 2)
    if plain:
        return
    w.flat(c - .8, c + .8, 2.2, 2.45, GLASS, 2)
    for s in (-1, 1):
        x = c + s * 1.1
        w.flat(x - .11, x + .11, .5, 2.45, GLASS, 2)
        x = c + s * .41
        w.flat(x - .24, x + .24, .35, 1.9, GLASS, 3)


def draw(m, plain):
    C = B - .15  # the painted back
    m.prism([(W, F), (CUT, F), (E, BACK), (E, C), (W, C)], -1, 3.85, BRICK)
    m.prism([(W, F), (E, F), (E, C), (W, C)], 3.85, ROOFS, BRICK, ROOF)
    m.prism([(CUT, F), (E, F), (E, BACK)], HEAD, 3.85, WHITE)
    m.box(0, B - .075, E - W, .15, -1, LOW, OCHER, CAP)
    m.face([(CUT, F, HEAD), (E, BACK, HEAD), (E, F, HEAD)], WHITE)
    t = .35
    # The low parapet on three sides, then the tall one on Park Street and round the corner.
    m.prism([(E, STEP), (E, C), (W, C), (W, STEP), (W + t, STEP), (W + t, B - t), (E - t, B - t), (E - t, STEP)], ROOFS, LOW, BRICK, CAP)
    u = [(W, STEP), (W, F), (E, F), (E, STEP), (E - t, STEP), (E - t, F + t), (W + t, F + t), (W + t, STEP)]
    m.prism(u, ROOFS, TALL, BRICK, WHITE)
    o = .2
    m.prism([(W, STEP), (W, F - o), (E + o, F - o), (E + o, STEP), (E - t, STEP), (E - t, F + t), (W + t, F + t), (W + t, STEP)], TALL, TALL + .15, WHITE)
    m.prism(u, TALL + .15, TALL + .3, WHITE)
    # The windows that turn the corner over the doorway.
    round_corner(m, .2, 3.8, 4.03, WHITE)
    park, street = Wall(m, (W, F), (E, F)), Wall(m, (E, F), (E, B))
    for w, a, b in ((park, CUT - W + .2, E - W - .12), (street, .12, 2.13 * K - .2)):
        w.flat(a, b, 2.95, 3.7, GLASS)
        if not plain:
            for k in range(1, 4):
                x = a + (b - a) * k / 4
                w.flat(x - .05, x + .05, 2.95, 3.7, WHITE, 2)
            w.flat(a, b, 3.28, 3.38, WHITE, 2)
    if not plain:
        round_corner(m, .15, HEAD, HEAD + .2, WHITE)
    front(m, plain)
    side(m, plain)
    back(m, plain)
    doorway(m, plain)
