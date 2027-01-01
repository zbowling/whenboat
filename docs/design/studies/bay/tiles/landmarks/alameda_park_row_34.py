"""Hong Kong City on Park Street: a narrow one-storey restaurant between two attached shops. The front is on Park Street, at -y.

What people know it by: the plain dusty pink wall, its upper half standing out a little like a ledge; the dark red awning with a rounded
top across the whole front, with the name in white; the pale sign with HK on the wall above; the ochre piers and deep doorways below."""
from landmarks.kit import Wall

PLACE = (-122.242566, 37.765040)
TURN = 61.1
SITE = [(-5.2, 20.6), (5.2, 20.5), (5.2, -20.7), (-5.0, -19.9)]
MACHINES = [(0.8, -1.4, 2.5, 2.9, 5.6, 6.7), (1.3, 11.4, 1.4, 1.5, 5.6, 6.5)]
OUTLINE = [(-3.6, 19), (-3.6, -18.5), (3.7, -19.1), (3.7, 19)]
SLANT = (-.083, -18.8, 19)

PINK, LEDGE, SIDE, ROOF = "c4a19b", "cba9a2", "cdbdb5", "eaeadf"
RED, UNDER, WHITE, INK = "8c2636", "5c2029", "f3efe8", "4a4646"
OCHRE, RECESS, STONE, FRAME, GLASS = "b87a44", "94602f", "7d7c79", "5a4a3e", "19394e"

W, E, F, N = -3.6, 3.7, -18.8, 19
BACK = F + .7  # the back of the doorways
LAYER = .17

# Upright and level bars as (x0, z0, x1, z1), from 0 to 1, by the middle of each stroke.
BARS = {"H": [(0, 0, 0, 1), (1, 0, 1, 1), (0, .5, 1, .5)], "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0), (0, 1, 1, 1)],
        "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)], "G": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .48), (.6, .48, 1, .48)],
        "K": [(0, 0, 0, 1), (.1, .42, 1, 1), (.1, .58, 1, 0)]}


def block(m, x0, x1, y0, y1, low, high, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)


def write(m, wall, text, x, z, wide, high, step, color, out, thick=.15):
    """Block letters, each `wide` by `high`, whose first one starts at x."""
    t = thick / 2
    for c in text:
        if c == " ":
            x += step * .55
            continue
        for a, b, c1, d in BARS[c]:
            x0, x1 = x + t + a * (wide - thick), x + t + c1 * (wide - thick)
            z0, z1 = z + t + b * (high - thick), z + t + d * (high - thick)
            if a == c1 or b == d:
                wall.flat(x0 - t, x1 + t, z0 - t, z1 + t, color, out=out)
            else:  # a slanted stroke, cut level at both ends
                s = .105
                z0, z1 = (z0 - t, z1 + t) if z1 > z0 else (z0 + t, z1 - t)
                p = [(x0 - s, z0), (x0 + s, z0), (x1 + s, z1), (x1 - s, z1)]
                m.face([wall.at(u, v, out) for u, v in (p if z1 > z0 else p[::-1])], color)
        x += step


def awning(m, wall, plain):
    """Rounded at the top, then straight down to the edge that carries the name."""
    a, b = .04, wall.long - .04
    shape = [(1.1, 2.5), (1.1, 3.25), (.35, 3.72), (0, 3.78)] if plain else [(1.1, 2.5), (1.1, 3.25), (1, 3.48), (.75, 3.65), (.4, 3.75), (0, 3.78)]
    for (o0, z0), (o1, z1) in zip(shape, shape[1:]):
        m.face([wall.at(a, z0, o0), wall.at(b, z0, o0), wall.at(b, z1, o1), wall.at(a, z1, o1)], RED)
    m.face([wall.at(a, z, o) for o, z in [(0, 2.5)] + shape], RED)
    m.face([wall.at(b, z, o) for o, z in [(0, 2.5)] + shape][::-1], RED)
    m.face([wall.at(a, 2.5, -.7), wall.at(b, 2.5, -.7), wall.at(b, 2.5, 1.1), wall.at(a, 2.5, 1.1)], UNDER)


def draw(m, plain):
    front, inner = Wall(m, (W, F), (E, F)), Wall(m, (W, BACK), (E, BACK))
    at = lambda x: x - W

    # The long body and its two lower steps at the back, as the scan has them. No photo shows the sides or the back, so they are plain.
    block(m, W, E, BACK, 13.6, -1, 5.6, SIDE, ROOF)
    block(m, W, E, 13.6, 15, -1, 4.7, SIDE, ROOF)
    block(m, W, E, 15, N, -1, 3.6, SIDE, ROOF)
    # The front wall over the shop, and the part that stands out above it.
    block(m, W, E, F, BACK, 2.5, 5.11, PINK)
    block(m, W, E, F - LAYER, F + .35, 5.11, 6.91, LEDGE)
    # Low walls around the roof.
    block(m, E - .3, E, F + .35, -11.5, 5.5, 6.85, SIDE)
    block(m, E - .3, E, -11.5, -1, 5.5, 6.6, SIDE)
    block(m, W, W + .3, F + .35, 13.6, 5.5, 6.15, SIDE)

    # The shop: ochre piers on a grey foot, a doorway at either end, and two windows set back between them.
    inner.flat(0, inner.long, 0, 2.5, RECESS, out=LAYER)
    glass = Wall(m, (W, F + .27), (E, F + .27))
    glass.flat(at(-1.4), at(-.5), 1, 2.4, GLASS, out=LAYER)
    glass.flat(at(.2), at(1.75), 1, 2.4, GLASS, out=LAYER)
    for x0, x1 in ((-3.05, -1.9), (2.35, 3.2)):
        inner.flat(at(x0), at(x1), .05, 2.25, FRAME, out=2 * LAYER)
        inner.flat(at(x0) + .14, at(x1) - .14, .2, 2.1, GLASS, out=3 * LAYER)
    awning(m, front, plain)
    front.block(at(-1.25), at(1.16), 4.15, 5.02, .32, WHITE)
    for x0, x1 in ((W, -3.1), (-1.77, -1.45), (-.45, .1), (1.85, 2.3), (3.25, E)):
        block(m, x0, x1, F, BACK, .55, 2.5, OCHRE)
    for x0, x1 in ((W, -3.1), (-1.77, 2.3), (3.25, E)):
        block(m, x0, x1, F, BACK, -1, .55, STONE)
    for x0, x1 in ((-1.45, -.45), (.1, 1.85)):  # under each window, and the wall it is set in
        block(m, x0, x1, F, BACK, .55, .95, OCHRE)
        block(m, x0, x1, F + .27, BACK, .95, 2.5, RECESS)
    if plain:
        return
    write(m, front, "HONG KONG", at(-2.75), 2.56, .48, .63, .67, WHITE, 1.1 + LAYER)
    write(m, front, "HK", at(-.55), 4.3, .46, .58, .6, INK, .32 + LAYER)
