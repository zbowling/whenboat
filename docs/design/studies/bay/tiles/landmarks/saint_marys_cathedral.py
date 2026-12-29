"""Saint Mary's Cathedral: a white square roof from whose middle eight curved shells sweep up from a square to a cross, with a band of
colored glass between each two of them and a thin gold cross on top. Its walls stand back in the shade under the roof, on a
podium with a paved bridge on three sides."""
import numpy as np

PLACE = (-122.425338, 37.784021)
TURN = 279
SITE = [(-72, -20), (-62, -20), (-62, -39), (-33, -39), (-33, -60), (-14, -60), (-14, -39), (15.5, -39), (15.5, -54), (62.4, -54), (62.4, 54),
        (15.5, 54), (15.5, 39.5), (-14, 39.5), (-14, 62), (-33, 62), (-33, 39.5), (-62, 39.5), (-62, 21), (-72, 21)]
OWN_GROUND = SITE

WHITE, EDGE, SHELL, WALL, BASE, PAVE, BRICK = "f3f0e7", "dcd8cc", "f7f4ec", "8f8b84", "b9b1a3", "dcd3c4", "c98f77"
GLASS, GOLD, DARK = "19455e", "e0b553", "4d5a61"
X, Y = -23.4, .7  # the middle of the roof
PODIUM, EAVES, FOOT, TOP = 10.6, 23.6, 28, 70.5
OUT, IN = 36.3, 19.4  # half as wide: the roof, and the square the shells start from
GAP = .9


def shell(m, turn, side, steps):
    """One of the eight: from a corner and half a side of the square up to half an arm of the cross."""
    c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[turn]
    corner, middle = np.array([IN, side * IN, FOOT]), np.array([IN, side * GAP, FOOT])
    tip, center = np.array([IN + 1, side * GAP, TOP]), np.array([GAP, side * GAP, TOP])

    def at(u, v):
        p = (1 - u) * ((1 - v) * corner + v * center) + u * ((1 - v) * middle + v * tip)
        return X + p[0] * c - p[1] * s, Y + p[0] * s + p[1] * c, p[2]
    t = np.linspace(0, 1, steps + 1)
    for a, b in zip(t, t[1:]):
        for v, w in zip(t, t[1:]):
            q = [at(a, v), at(b, v), at(b, w), at(a, w)]
            m.face(q if side < 0 else q[::-1], SHELL)


def draw(m, plain):
    m.prism([(-62, -39), (15.5, -39), (15.5, -54), (62.4, -54), (62.4, 54), (15.5, 54), (15.5, 39.5), (-62, 39.5)], -4, PODIUM, BASE, PAVE)
    for a, b, c, d in ((-33, -60, -14, -39), (-33, 39.5, -14, 62), (-72, -20, -62, 21)):
        m.box((a + c) / 2, (b + d) / 2, c - a, d - b, -4, PODIUM, BASE, BRICK)
    m.box(X, Y, 62, 62, PODIUM, EAVES - 1.6, DARK if plain else WALL)

    def square(half, z):
        return [(X + a * half, Y + b * half, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    m.loft(square(31, EAVES - 3), square(OUT, EAVES - 1.6), EDGE)
    m.loft(square(OUT, EAVES - 1.6), square(OUT, EAVES), EDGE)
    m.loft(square(OUT, EAVES), square(IN, FOOT), WHITE)
    for turn in range(4):
        for side in (-1, 1):
            shell(m, turn, side, 2 if plain else 8)
        c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[turn]

        def at(x, y, z):
            return X + x * c - y * s, Y + x * s + y * c, z
        # The glass, up the end of the arm and back along its ridge.
        m.face([at(IN - .2, -GAP, FOOT), at(IN - .2, GAP, FOOT), at(IN + .7, GAP, TOP - .4), at(IN + .7, -GAP, TOP - .4)], GLASS)
        m.face([at(IN + .7, -GAP, TOP - .4), at(IN + .7, GAP, TOP - .4), at(0, GAP, TOP - .4), at(0, -GAP, TOP - .4)], GLASS)
        if plain:
            continue
        # Glass walls under the roof between the four piers at the corners.
        for k in range(-4, 5):
            u = k * 5
            m.panel(at(31, u - 2.2, 0)[:2], at(31, u + 2.2, 0)[:2], PODIUM + .3, EAVES - 3.6, GLASS if k % 2 else DARK, .15)
        x, y, _ = at(27.5, 27.5, 0)
        m.loft([(x + a * 5, y + b * 5, PODIUM) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
               [(x + a * 6.5, y + b * 6.5, EAVES - 1.8) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], BASE)
    # The cross reaches 13 m over the roof.
    m.box(X, Y, .8, .8, TOP - 1, TOP + 13, GOLD)
    m.box(X, Y, .8, 6.4, TOP + 8.6, TOP + 9.3, GOLD)
    if not plain:
        for y in (-37, 37):
            m.box(33, y, 13, 11, PODIUM, PODIUM + .25, "8fb573")
        m.box(29, 0, 17, 17, PODIUM, PODIUM + .2, "e6dfd2", turn=45)
