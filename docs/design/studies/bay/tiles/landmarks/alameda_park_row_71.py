"""Two-storey corner building on Park Street. What it is known by:
1. four round orange awnings over the upper windows, the middle two over pairs of windows,
2. a row of red roof tiles along the top of the front, with a green-gray belt and small vents under it,
3. a dark tiled skirt over the shops, with a white sign and an oval one,
4. a brick arch around the entry at the corner, and a green sign hanging out beside it,
5. a plain taupe side wall with REDWOOD SQUARE in gold letters, over a long low planter.
The front is on Park Street, at -y, and the side street is at -x. The tan block at +x is another building, though the map has both in one outline."""
import math

from landmarks.kit import Wall

PLACE = (-122.243384, 37.763090)
TURN = 236.4
SITE = [(-22.1, -18.3), (-3.6, -18.3), (-3.6, 14.7), (-22.1, 14.7)]
MACHINES = [(-7.5, 10.5, 1.8, 1.8, 9.1, 10.2), (-7.6, 3.4, 1.9, 3.6, 9.1, 10.4), (-13.5, 11.1, 5.0, 0.7, 9.1, 9.7), (-12.1, 6.6, 2.4, 1.5, 9.1, 10.5), (-14.7, 6.0, 1.1, 1.1, 9.1, 10.3), (-8.0, -5.1, 1.8, 0.7, 9.1, 9.7), (-14.5, 4.1, 1.0, 1.2, 9.1, 10.3), (-12.3, -10.4, 4.0, 4.2, 9.1, 10.4), (-18.4, -1.3, 0.7, 3.6, 9.1, 10.0)]
OUTLINE = [(-20.6, -16.8), (-4.8, -16.8), (-4.8, 13.2), (-20.6, 13.2)]

TAUPE, CREAM, BELT, ROOF = "b0a492", "c3b898", "7c8c82", "d4d4d4"
CORNICE, LEDGE, ENTRY = "5d6561", "727a74", "857f76"
SLATE, SLATE2 = "4a5058", "3e444c"
AWNING, AWNING2, VALANCE, TILE, TILE2 = "c67759", "ba6b4e", "a45a43", "ae5a45", "994a3a"
BRICK, BRICK2, PAVER = "bd7c60", "a8684f", "a0705a"
FRAME, WHITE, DOOR, AMBER = "46564f", "dcd9cf", "3d4643", "d6a24e"
GREEN, GOLD, PLANT, VENT = "2f9560", "dcc27c", "5f7350", "8d9a8c"
PANE, SHOP = "19455e", "19394e"

W, E, S, N = -20.6, -4.8, -16.8, 13.2
HEAD, TOP, EDGE, FRONT = 2.95, 9.1, 9.6, 10.35  # over the shops, the roof, the parapet, the front's parapet
RECESS, DEEP = (-13.3, -10.5), 1.9  # the open way in between the two shops
AWNINGS = ((-18.7, 1.6), (-14.4, 1.72), (-10.95, 1.72), (-6.65, 1.62))
WINDOWS = ((-18.7, 1.45), (-15.25, 1.2), (-13.6, 1.25), (-11.7, 1.2), (-10.2, 1.2), (-6.68, 1.45))

# Strokes between the points of a grid three wide and three tall, numbered from the lower left.
STROKES = {"A": "06 28 68 35", "D": "06 67 75 51 01", "E": "06 68 34 02", "G": "06 68 02 25 45", "L": "06 02", "O": "06 28 68 02", "Q": "06 28 68 02 42",
           "R": "06 68 85 35 42", "S": "68 63 35 52 02", "U": "06 28 02", "W": "06 28 04 24", "Y": "64 84 14"}


def awning(m, x, half, plain):
    """Half a dome on the wall, over an upright rim."""
    n, steps, low, rim, high, out = (4, 2, 7.25, 7.5, 9.2, 1.15) if plain else (10, 4, 7.25, 7.5, 9.2, 1.15)

    def ring(t, z):
        return [(x - half * math.cos(math.pi * k / n) * math.cos(t), S - .02 - out * math.sin(math.pi * k / n) * math.cos(t), z) for k in range(n + 1)]
    rings = [ring(0, low), ring(0, rim)] + [ring(math.pi / 2 * k / steps, rim + (high - rim) * math.sin(math.pi / 2 * k / steps)) for k in range(1, steps + 1)]
    for r, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(n):
            color = VALANCE if r == 0 else AWNING if k % 2 else AWNING2
            if r == len(rings) - 2:
                m.face([a[k], a[k + 1], b[k]], color)
            else:
                m.face([a[k], a[k + 1], b[k + 1], b[k]], color)
    m.face(rings[0][::-1], VALANCE)


def window(front, x, wide, plain):
    a, b = x - W - wide / 2, x - W + wide / 2
    if plain:
        return front.flat(a, b, 6.1, 7.9, PANE)
    front.flat(a, b, 6.05, 8, FRAME)
    front.flat(a + .13, b - .13, 6.18, 7.9, PANE, 2)
    for k in (1, 2):
        s = a + wide * k / 3
        front.flat(s - .05, s + .05, 6.18, 7.9, FRAME, 3)
    front.flat(a + .25, b - .25, 6.72, 6.84, FRAME, 3)


def skirt(m, x0, x1, plain):
    """Courses of dark tiles that lean out over the shops."""
    n, low, high, out = 1 if plain else 7, HEAD, 5.35, .6
    at = lambda k: (S - out + (out - .12) * k / n, low + (high - low) * k / n)
    for k in range(n):
        (y0, z0), (y1, z1) = at(k), at(k + 1)
        m.face([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], SLATE2 if k % 2 else SLATE)
    m.face([(x0, S, low), (x1, S, low), (x1, S - out, low), (x0, S - out, low)], SLATE2)
    m.face([(x0, S - out, low), (x0, S - .12, high), (x0, S, high), (x0, S, low)], SLATE2)
    m.face([(x1, S - out, low), (x1, S, low), (x1, S, high), (x1, S - .12, high)], SLATE2)


def letters(m, wall, text, x, z, step, broad, high, out, color):
    """Block letters with strokes 16 cm thick, from x along the wall."""
    for c in text:
        for p, q in STROKES.get(c, "").split():
            p, q = int(p), int(q)
            a, b, d, e = x + p % 3 / 2 * broad, z + p // 3 / 2 * high, x + q % 3 / 2 * broad, z + q // 3 / 2 * high
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * .08, (e - b) / long * .08
            m.face([wall.at(*q, out) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        x += step


def oval(wall, m, x, z, wide, high, out, color):
    m.face([wall.at(x + wide * math.cos(math.tau * k / 16), z + high * math.sin(math.tau * k / 16), out) for k in range(16)], color)


def shopfront(m, wall, panes, high, plain):
    """White frames around the panes, which are (from, to) along the wall."""
    a, b = panes[0][0] - .12, panes[-1][1] + .12
    if plain:
        return wall.flat(a, b, .4, high, SHOP)
    wall.flat(a, b, .05, high, WHITE)
    for s, e in panes:
        wall.flat(s, e, .4, high - .12, SHOP, 2)


def draw(m, plain):
    r0, r1 = RECESS
    back = S + DEEP
    m.prism([(W, S), (r0, S), (r0, back), (r1, back), (r1, S), (E, S), (E, N), (W, N)], -1, HEAD, TAUPE)
    m.prism(OUTLINE, HEAD, TOP, TAUPE, ROOF)
    m.face([(r0, back, HEAD), (r1, back, HEAD), (r1, S, HEAD), (r0, S, HEAD)], TAUPE)  # the way in has a ceiling
    m.box((r0 + r1) / 2, (S + back) / 2, r1 - r0, DEEP, -1, .08, PAVER)
    # The parapets. No photo shows the back, so it stays plain.
    for x0, x1, y0, y1, low, high, color in ((W, E, S, S + .35, TOP, 9.45, TAUPE), (W, E, S, S + .35, 9.45, FRONT, CREAM), (W, W + .3, S + .35, -5, TOP, 10.1, TAUPE),
                                             (W, W + .3, -5, N, TOP, EDGE, TAUPE), (W + .3, E, N - .3, N, TOP, EDGE, TAUPE), (E - .3, E, S + .35, N - .3, TOP, EDGE, TAUPE)):
        m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color)
    front, side, rear = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S)), Wall(m, (r0, back), (r1, back))
    wide = E - W
    # Roof tiles along the front.
    m.face([(W, S - .35, FRONT), (E, S - .35, FRONT), (E, S + .4, FRONT + .28), (W, S + .4, FRONT + .28)], TILE)
    m.face([(W, S + .4, FRONT), (E, S + .4, FRONT), (E, S - .35, FRONT), (W, S - .35, FRONT)], TILE2)
    m.face([(E, S + .4, FRONT), (W, S + .4, FRONT), (W, S + .4, FRONT + .28), (E, S + .4, FRONT + .28)], TILE2)
    m.face([(W, S + .4, FRONT), (W, S - .35, FRONT), (W, S + .4, FRONT + .28)], TILE2)
    m.face([(E, S - .35, FRONT), (E, S + .4, FRONT), (E, S + .4, FRONT + .28)], TILE2)
    front.block(0, wide, 9.3, 9.6, .18, BELT)
    front.block(0, wide, 5.38, 5.72, .2, CORNICE)
    front.block(0, wide, 5.72, 6, .38, LEDGE)
    for x, w in WINDOWS:
        window(front, x, w, plain)
    for x, half in AWNINGS:
        awning(m, x, half, plain)
    skirt(m, -17, -5.45, plain)
    # The entry.
    front.flat(0, 3.5, 0, 5.38, ENTRY)
    door = -18.7 - W
    front.flat(door - 1.5, door + 1.5, 0, 4.8, BRICK, 2, .75)
    front.flat(door - 1.1, door + 1.1, 0, 4.42, ENTRY, 3, .6)
    front.flat(door - .8, door + .8, 0, 3.2, DOOR, 4, .4)
    if not plain:
        front.flat(door - .8, door + .8, 3.45, 4.25, AMBER, 4, .6)
        for s in (-.62, .12):
            front.flat(door + s, door + s + .5, .7, 2.6, AMBER, 5)
    # The shops, and the way in between them.
    at = lambda *edges: [(a - W, b - W) for a, b in edges]
    shopfront(m, front, at((-16.85, -15.1), (-15, r0 - .12)), 2.9, plain)
    shopfront(m, front, at((r1 + .12, -9.3), (-9.18, -8.05), (-7.93, -6.95), (-6.83, -5.85)), 2.9, plain)
    shopfront(m, rear, ((.15, 1.25), (1.37, 2.65)), 2.8, plain)
    # The planter along the side street, and its plants.
    m.box(W - .5, -6.8, 1, 19, -1, .75, TAUPE, PLANT)
    # The green sign at the corner.
    m.box(W + .15, S - .78, .2, 1.3, 4.35, 5.8, GREEN)
    if plain:
        return
    for k in range(8):
        y = -15.5 + k * 2.4
        m.box(W - .5, y, .6, 1.5, .75, .95 + .12 * (k % 3), PLANT)
    for x0 in (W + .25, W + .05):  # a plain band for each of its words
        way = 1 if x0 > W + .15 else -1
        for z, a, b in ((5.15, .5, 1.2), (4.75, .35, 1.2)):
            p, q = (x0 + .15 * way, S - b), (x0 + .15 * way, S - a)
            p, q = (p, q) if way > 0 else (q, p)
            m.panel(p, q, z, z + .2, WHITE, 0)
    m.box(W + .15, S - .7, .16, 1, 3.4, 3.95, WHITE)
    n = 44
    for k in range(n):  # the ends of the roof tiles
        x = (k + .5) * wide / n
        front.block(x - .1, x + .1, FRONT - .06, FRONT + .2, .52, TILE)
    for x in (-18.75, -15.7, -12.7, -9.7, -6.65):
        front.flat(x - W - .2, x - W + .2, 9.82, 10.17, VENT)
    for k in range(13):  # bricks around the arch
        for s in (-1.5, 1.14):
            if k % 2:
                front.flat(door + s, door + s + .36, .1 + k * .31, .41 + k * .31, BRICK2, 3)
    # Signs on the skirt.
    front.block(3.7, 6.5, 3.45, 4.8, .72, SLATE2)
    front.flat(3.82, 6.38, 3.55, 4.7, WHITE, out=.87)
    letters(m, front, "GLORY", 3.94, 3.79, .5, .32, .67, 1.02, SLATE2)
    x = -7.98 - W
    front.block(x - .5, x + .5, 3.7, 4.4, .6, SLATE2)
    oval(front, m, x, 4.07, 1.15, .78, .74, SLATE2)
    oval(front, m, x, 4.07, 1.03, .66, .89, WHITE)
    m.face([front.at(x - .32, 4.25, 1.04), front.at(x + .32, 4.25, 1.04), front.at(x, 4.62, 1.04)], AWNING)
    front.flat(x - .75, x + .75, 3.9, 4.12, SLATE2, out=1.04)
    front.flat(x - .45, x + .45, 3.57, 3.74, SLATE2, out=1.04)
    # The side wall: a pipe and the name.
    side.block(N - S - 1.75, N - S - 1.6, .95, 10.1, .16, CREAM)
    letters(m, side, "REDWOOD SQUARE", N + 4.1, 4.75, .78, .46, .9, .2, GOLD)
