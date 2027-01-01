"""Rise Bodyworks: a red brick front with a row of tall arched windows, blue tile diamonds over them, big RISE letters, a deep dark entrance
and a small slot window, on a long beige concrete building with a painted board high on its left side. The front faces Park Street, at -y."""
import math
from landmarks.kit import Wall, GLASS

PLACE = (-122.244739, 37.761468)
TURN = 236.3
SITE = [(-9.6, -17.6), (-9.6, 20.2), (8.3, 20.2), (8.3, -17.6)]
MACHINES = [(5.4, 0.3, 1.0, 2.5, 8.8, 9.9), (-0.1, 7.8, 1.4, 2.5, 8.8, 10.5), (-0.1, -6.8, 1.4, 2.2, 8.8, 10.5), (-5.9, -0.0, 1.2, 3.3, 8.8, 10.0)]
OUTLINE = [(-8.2, -16.6), (7.6, -16.6), (7.6, 19.3), (-8.2, 19.3)]

BRICK, HOOD, SILL, CAP = "a25a47", "8c4a3a", "874839", "b59a8a"
BEIGE, PALE, STAIN, ROOF = "b9aa8c", "cbbfa6", "a08f72", "dfd4d4"
BARS, LETTER, TILE = "6c6f6e", "e2ddd3", "5a5fa6"
L, R, FRONT, STEP, BACK = -8.2, 7.6, -16.6, 13.5, 19.3
TOP, FLAT = 9.3, 8.8  # the parapet and the roof behind it, from the scan
IN = FRONT + .2  # the concrete behind the brick
DOOR = (-.1, 3.1, 3.17)  # the entrance: its sides and its top


def poly(m, w, points, color, layer):
    """A flat shape on a wall, counterclockwise, by metres along it and up."""
    m.face([w.at(u, v, .15 * layer) for u, v in points], color)


def parapet(m, x0, x1, y0, y1, low, high, color):
    for x, y, wide, deep in (((x0 + x1) / 2, y0 + .15, x1 - x0, .3), ((x0 + x1) / 2, y1 - .15, x1 - x0, .3),
                             (x0 + .15, (y0 + y1) / 2, .3, y1 - y0 - .6), (x1 - .15, (y0 + y1) / 2, .3, y1 - y0 - .6)):
        m.box(x, y, wide, deep, low, high, color)


def rainbow(m, w, path, colors, wide, low):
    """Bands side by side along a path of level and upright strokes."""
    def side(k, off):
        u, v = path[k]
        way = []
        for a, b in ((k - 1, k), (k, k + 1)):
            if a >= 0 and b < len(path):
                du, dv = path[b][0] - path[a][0], path[b][1] - path[a][1]
                n = math.hypot(du, dv)
                way.append((-dv / n, du / n))
        if len(way) == 2:
            return u + off * (way[0][0] + way[1][0]), low + v + off * (way[0][1] + way[1][1])
        return u + off * way[0][0], low + v + off * way[0][1]
    for i, color in enumerate(colors):
        for k in range(len(path) - 1):
            poly(m, w, [side(k, i * wide), side(k + 1, i * wide), side(k + 1, (i + 1) * wide), side(k, (i + 1) * wide)], color, 3)


def mural(m, plain):
    """The painted board, in broad shapes: a green bridge, a rainbow road, the water and the name."""
    w, z = Wall(m, (L, -6.9), (L, -16.2)), 6.2
    w.block(0, 9.3, z, z + 2.9, .15, "5f5c94")
    w.flat(0, 9.3, z, z + .55, "8cc3e6", 2)
    w.flat(7.6, 9.1, z + 2.2, z + 2.75, "b3566a", 2)
    if plain:
        w.flat(1.9, 4.4, z + .55, z + 2.1, "5fa35a", 2)
        return
    w.flat(.5, 1.9, z + 2.2, z + 2.7, "8a4a86", 2)
    w.flat(2.9, 4, z + 2.3, z + 2.75, "c59a5c", 2)
    w.flat(4.85, 5.25, z + 1.25, z + 2.25, "eda552", 2)
    w.flat(4.7, 6.2, z + .6, z + 1.05, "93b050", 2)
    poly(m, w, [(0, z), (1, z), (1.9, z + .7), (1.6, z + .9), (0, z + .2)], "3f8a58", 3)
    poly(m, w, [(1.3, z), (2, z), (2.1, z + .5), (1.9, z + .55)], "8a4a86", 3)
    rainbow(m, w, [(.5, 1.65), (1.35, 1.65), (1.35, .95), (3.1, .95), (3.1, 1.4), (4.65, 1.4), (4.65, 2.2), (5.4, 2.2), (5.4, 1.15)],
            ["dd7448", "ecd88e", "62a5ac"], .17, z)
    poly(m, w, [(2, z + .3), (2.5, z + .3), (2.5, z + 2.15), (2.15, z + 2.15)], "5fa35a", 4)
    poly(m, w, [(4, z + .4), (4.5, z + .4), (3.75, z + 2.15), (3.45, z + 2.15)], "4c9655", 4)
    w.flat(2.5, 3.5, z + 1.7, z + 2.05, "4c9655", 4)
    poly(m, w, [(7.3, z + .5), (7.9, z + .5), (8.9, z + 1.5), (8.5, z + 1.5)], "a9d6ef", 3)
    poly(m, w, [(8.5, z + 1.5), (8.9, z + 1.5), (8.7, z + 2.1), (8.35, z + 2.1)], "a9d6ef", 3)
    w.words("RISE", lambda u, v: w.at(5.75 + u, z + 1.15 + v, .3), 1.75, .95, "e6e3a4")


def window(m, w, u, plain):
    """One arched window, 1.7 wide, with its brick hood, keystone and bars."""
    low, spring, top = 5.3, 7.1, 7.95
    if not plain:
        w.flat(u - .15, u + 1.85, 6.95, top + .25, HOOD, 1, 1)
    w.flat(u, u + 1.7, low, top, GLASS, 2, .85)
    if plain:
        return
    w.flat(u + .72, u + .98, top + .1, top + .4, CAP, 2)
    for k in range(1, 5):
        w.flat(u + .34 * k - .05, u + .34 * k + .05, low, spring - .06, BARS, 3)
    w.flat(u, u + 1.7, spring - .06, spring + .06, BARS, 3)
    w.flat(u, u + 1.7, 6.0, 6.1, BARS, 3)
    for angle in (35, 65, 90, 115, 145):  # the fan in the arch
        c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        poly(m, w, [(u + .85 + r * c + e * s * .045, spring + r * s - e * c * .045) for r, e in ((.15, 1), (.8, 1), (.8, -1), (.15, -1))], BARS, 3)


def draw(m, plain):
    a, b, lintel = DOOR
    deep = FRONT + .9
    m.prism([(L, IN), (a, IN), (a, deep), (b, deep), (b, IN), (R, IN), (R, STEP), (L, STEP)], -1, lintel, BEIGE)
    m.prism([(L, IN), (R, IN), (R, STEP), (L, STEP)], lintel, FLAT, BEIGE, ROOF)
    m.face([(a, IN, lintel), (a, deep, lintel), (b, deep, lintel), (b, IN, lintel)], HOOD)
    parapet(m, L, R, IN, STEP, FLAT, TOP, BEIGE)
    m.box((L + R) / 2, (STEP + BACK) / 2, R - L, BACK - STEP, -1, 7.3, BEIGE, ROOF)  # the lower part at the back
    parapet(m, L, R, STEP, BACK, 7.3, 7.85, BEIGE)

    # The brick front.
    skin = Wall(m, (L, IN - .05), (R, IN - .05))
    skin.block(0, a - L, -1, TOP, .15, BRICK)
    skin.block(b - L, R - L, -1, TOP, .15, BRICK)
    skin.block(a - L, b - L, lintel, TOP, .15, BRICK)
    w = Wall(m, (L, FRONT), (R, FRONT))
    for u0, u1 in ((0, .7), (15.1, 15.8)):  # the piers at the ends
        w.block(u0, u1, -1, TOP, .15, BRICK)
    w.block(0, 15.8, TOP, TOP + .14, .22, CAP)
    w.block(.7, 15.1, 5.02, 5.24, .18, SILL)
    for k in range(6):  # a tree hides the sixth, which the even spacing leaves room for
        window(m, w, .85 + 2.48 * k, plain)
    for u in (2.95, 7.9, 12.85):  # the third diamond is behind the tree too
        poly(m, w, [(u, 8.35), (u + .33, 8.68), (u, 9.01), (u - .33, 8.68)], TILE, 1)

    # The entrance, set back in the wall.
    door = Wall(m, (a, deep), (b, deep))
    door.flat(0, b - a, 0, lintel - .05, GLASS)
    if not plain:
        for u in (.06, 1.05, 2.1, 3.14):
            door.flat(u - .06, u + .06, 0, lintel - .05, "4a4745", 2)
        door.flat(0, b - a, 2.2, 2.34, "4a4745", 3)
        Wall(m, (a, IN), (a, deep)).flat(0, deep - IN, 0, lintel, BRICK)
        Wall(m, (b, deep), (b, IN)).flat(0, deep - IN, 0, lintel, BRICK)
    w.flat(12.5, 14.25, 2.65, 3.2, GLASS, 1)
    w.block(12.35, 14.4, 2.45, 2.65, .15, SILL)

    # The name. The small second word's strokes are too thin for the map, so only its line is drawn.
    if plain:
        w.flat(2.8, 5.9, 3.55, 4.4, "c49a8c", 1)
    else:
        w.words("RISE", lambda u, v: w.at(2.65 + u, 3.45 + v, .15), 3.4, 1.05, LETTER)
        w.flat(2.8, 5.9, 3.18, 3.33, LETTER, 1)

    # The left side: the painted board, paler concrete low down and the rain's streaks. No photo shows the right side or the back: they stay plain.
    mural(m, plain)
    if not plain:
        side = Wall(m, (L, STEP), (L, IN))
        side.flat(24.5, 29.9, 0, 4.6, PALE)
        side.flat(0, 20.1, 8.5, 8.62, STAIN)
        for u, low, wide in ((1.2, 4, .35), (7.8, 4.5, .7), (11.6, 4.8, .35), (22.9, 4.7, .9), (26.9, 4.7, .8)):
            side.flat(u, u + wide, low, 8.5 if u < 21 else 6.1, STAIN)
