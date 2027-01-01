"""Mission style shop block on Park Street. What it is known by:
1. a long tan front with a stepped gable in the middle and a small curved gable on each side of it,
2. gold terracotta ornaments: round medallions, cartouches, and a frieze over the shops, silver over the two left ones,
3. fifteen tall white windows with dark red sills, three of them grouped under the stepped gable,
4. five shopfronts between tan piers, three with white frames and two with dark ones,
5. a blank white side wall, then a light court and a weathered wall.
The front is on Park Street, at -y. The corner building at -x is another one, though the map has both in one outline."""
import math

from landmarks.kit import Wall

PLACE = (-122.243384, 37.763090)
TURN = 236.4
SITE = [(-6, -18.3), (21.2, -18.3), (21.2, 18.3), (11.7, 18.3), (11.7, 11.3), (2.4, 11.3), (2.4, 17.2), (-6, 17.2)]
MACHINES = [(16.4, 14.6, 2.9, 1.1, 3.0, 4.8), (12.9, -4.4, 1.8, 2.5, 9.0, 9.7), (-1.6, 11.4, 1.8, 1.8, 3.1, 3.9), (5.0, 1.0, 1.1, 3.6, 9.0, 10.2), (5.9, -1.8, 2.1, 0.7, 9.0, 9.7), (5.0, -3.3, 2.5, 1.1, 9.0, 10.8), (6.6, -8.1, 2.5, 3.7, 9.0, 9.6), (1.7, -3.3, 0.7, 1.5, 9.0, 9.8), (0.2, -4.4, 1.5, 2.1, 9.0, 9.7)]
OUTLINE = [(-4.8, -16.8), (19.7, -16.8), (19.7, 16.8), (13.2, 16.8), (13.2, 9.8), (.9, 9.8), (.9, 15.7), (-4.8, 15.7)]

TAN, CAP, RED = "b9a583", "cdb68c", "8c4a46"
GOLD, DEEP, SILVER, GRAY = "dcb978", "b98f52", "dad8d0", "b3b1aa"
WHITE, SIDE, WORN, ROOF = "ece8de", "ebe8e0", "c6c2b5", "d4d4d4"
DARK, BROWN, OLIVE = "454847", "66554b", "74725f"
PANE, SHOP = "19455e", "19394e"

W, E, S, N = -4.8, 19.7, -16.8, 8.2
MID = (W + E) / 2 - W  # the middle of the front, from its left end
BAY = (E - W) / 5
BACK = S + .6  # the shopfronts stand back between the piers
FLOOR, TOP, EDGE = 5.4, 9, 9.6  # over the shops, the roof, the parapet
COURT = (17.3, -7.7, -2.6)  # the light court: its inner wall, front and back


def cut(m, wall, points, out, back, color):
    """A flat convex shape on the front, from `back` to `out` metres before it. Its points run counterclockwise."""
    front, rear = ([wall.at(x, z, o) for x, z in points] for o in (out, back))
    m.face(front, color)
    if back < 0:
        m.face(rear[::-1], color)
    for k in range(len(points)):
        j = (k + 1) % len(points)
        m.face([front[k], rear[k], rear[j], front[j]], color)


def medallion(m, wall, x):
    cut(m, wall, [(x + .45 * math.cos(math.tau * k / 10), 9.6 + .45 * math.sin(math.tau * k / 10)) for k in range(10)], .2, -.15, GOLD)
    wall.flat(x - .2, x + .2, 9.42, 9.78, DEEP, out=.36)
    cut(m, wall, [(x, 8.55), (x + .16, 8.8), (x + .16, 9.1), (x - .16, 9.1), (x - .16, 8.8)], .18, 0, GOLD)


def cartouche(m, wall, x, low, wide):
    """A shield between two scrolls."""
    cut(m, wall, [(x - wide / 2, low), (x + wide / 2, low), (x + wide / 2, low + .18), (x + .3, low + .5), (x - .3, low + .5), (x - wide / 2, low + .18)], .16, 0, GOLD)
    cut(m, wall, [(x - .24, low + .1), (x + .24, low + .1), (x + .28, low + .6), (x, low + .9), (x - .28, low + .6)], .34, 0, CAP)


def window(m, wall, x, plain, sill=True):
    a, b = x - .46, x + .46
    if plain:
        return wall.flat(a, b, 6.4, 8.35, PANE)
    wall.flat(a, b, 6.4, 8.35, WHITE)
    wall.flat(a + .1, b - .1, 6.5, 7.3, PANE, 2)
    wall.flat(a + .1, b - .1, 7.42, 8.25, PANE, 2)
    wall.flat(a - .08, b + .08, 8.37, 8.5, RED)
    if sill:
        wall.block(a - .1, b + .1, 6.18, 6.36, .25, RED)


def shopfront(wall, k, plain):
    """One of the five shops, from the left: `parts` are its windows and doors, in shares of its width."""
    a, b = k * BAY + (.6 if k == 0 else .33), (k + 1) * BAY - (.6 if k == 4 else .33)
    if plain:
        return wall.flat(a, b, .5, 4.8, SHOP)
    frame, over = (WHITE, BROWN) if k < 3 else (DARK, OLIVE)
    parts = ([("door", 0, .22), ("glass", .25, .62), ("door", .7, 1)], [("glass", 0, .49), ("glass", .51, 1)], [("glass", 0, .62), ("door", .68, 1)],
             [("glass", 0, .64), ("door", .69, 1)], [("glass", 0, .6), ("door", .66, 1)])[k]
    wall.flat(a, b, .4, 4.88, frame)
    wall.flat(a, b, 4.9, FLOOR, over)
    at = lambda s: a + .1 + (b - a - .2) * s
    for kind, s, e in parts:
        if kind == "glass":
            wall.flat(at(s), at(e), .55, 3.75, SHOP, 2)
        else:
            wall.flat(at(s), at(e), .05, .4, frame)
            wall.flat(at(s) + .16, at(e) - .16, .45, 2.5, SHOP, 2)
            wall.flat(at(s) + .1, at(e) - .1, 2.75, 3.7, SHOP, 2)
    for s in (0, .51):
        wall.flat(at(s), at(s + .49), 4.1, 4.75, SHOP, 2)


def draw(m, plain):
    inner, near, far = COURT
    # The shops' floor, and the floor above it with the light court cut out.
    m.prism([(W, BACK), (E - .15, BACK), (E - .15, N), (W, N)], -1, 5.6, TAN, ROOF)
    m.prism([(W, S), (E, S), (E, S + .35), (E - .15, S + .35), (E - .15, near), (inner, near), (inner, far), (E - .15, far), (E - .15, N), (W, N)], FLOOR, TOP, TAN, ROOF)
    m.face([(W, S, FLOOR), (W, BACK, FLOOR), (E - .15, BACK, FLOOR), (E - .15, S, FLOOR)], TAN)
    # One storey at the back. No photo shows it, so it stays plain.
    m.box((W + .9) / 2, (N + 15.7) / 2, .9 - W, 15.7 - N, -1, 3.1, TAN, ROOF)
    m.box(16.3, (N + 16.8) / 2, 6.2, 16.8 - N, -1, 3, TAN, ROOF)
    m.box(7.05, (N + 9.8) / 2, 12.3, 9.8 - N, -1, 3.2, TAN, ROOF)
    # The parapet.
    for x0, x1, y0, y1 in ((W, E, S, S + .35), (W, W + .3, S, N), (W, E - .15, N - .3, N), (E - .45, E - .15, S, near), (E - .45, E - .15, far, N),
                           (inner - .3, E - .15, near - .3, near), (inner - .3, E - .15, far, far + .3), (inner - .3, inner, near, far)):
        m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, TOP, EDGE, TAN)
    # The right side: white paint, the court's low wall, and the weathered wall.
    for y0, y1, low, high, color in ((S, S + .35, -1, FLOOR, SIDE), (S + .35, near, -1, EDGE, SIDE), (near, far, -1, 6.2, WORN), (far, N, -1, EDGE, WORN)):
        m.box(E - .075, (y0 + y1) / 2, .15, y1 - y0, low, high, color)
    if not plain:
        for wall, x in ((Wall(m, (inner, far), (E, far)), 1.1), (Wall(m, (inner, near), (inner, far)), 2.4)):
            wall.flat(x - .5, x + .5, 6.7, 8.2, WHITE)
            wall.flat(x - .38, x + .38, 6.82, 8.08, PANE, 2)

    front, shops = Wall(m, (W, S), (E, S)), Wall(m, (W, BACK), (E, BACK))
    # The gables.
    front_box = lambda x0, x1, z0, z1, out, color: cut(m, front, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], out, -.15 if out else -.35, color)
    front_box(MID - 2.8, MID + 2.8, EDGE, 10, 0, TAN)
    front_box(MID - 1.9, MID + 1.9, 10, 10.6, 0, TAN)
    front_box(MID - 2.95, MID + 2.95, 9.95, 10.15, .2, CAP)
    front_box(MID - 2.05, MID + 2.05, 10.55, 10.78, .25, CAP)
    cut(m, front, [(MID - .95, 10.78), (MID + .95, 10.78), (MID + .35, 11.15), (MID + .18, 11.35), (MID - .18, 11.35), (MID - .35, 11.15)], .1, -.15, GOLD)
    for side in (-1, 1):
        x = MID + side * 1.5 * BAY
        cut(m, front, [(x - 1.1, EDGE), (x + 1.1, EDGE), (x + .72, 9.85), (x + .5, 10.15), (x + .2, 10.32), (x - .2, 10.32), (x - .5, 10.15), (x - .72, 9.85)], 0, -.35, TAN)
    # Upstairs: three windows in the middle and six on each side.
    for x in (-1.25, 0, 1.25):
        window(m, front, MID + x, plain, False)
    for side in (-1, 1):
        for k in range(6):
            window(m, front, MID + side * (3.5 + 1.54 * k), plain)
    # The frieze and the piers.
    joint = 2 * BAY
    front.block(0, joint, FLOOR, 5.85, .15, SILVER)
    front.block(joint, E - W, FLOOR, 5.85, .15, GOLD)
    for k in range(6):
        x = W + min(max(k * BAY, .33), E - W - .48)
        m.box(x, S + .32, .66, .64, -1, FLOOR, TAN)
    for k in range(5):
        shopfront(shops, k, plain)
    if plain:
        return
    front.block(MID - 2.1, MID + 2.1, 6.18, 6.36, .25, RED)
    for side in (-1, 1):
        medallion(m, front, MID + side * 3.6)
        medallion(m, front, MID + side * 11.1)
        cartouche(m, front, MID + side * 1.5 * BAY, 9.2, 1.5)
        x = MID + side * 2.25  # a slim column beside the middle windows
        front.block(x - .12, x + .12, 6.3, 8.8, .18, CAP)
        front.block(x - .2, x + .2, 8.8, 8.98, .26, CAP)
        front.block(x - .2, x + .2, 6.12, 6.3, .3, CAP)
    cartouche(m, front, MID, 8.85, 1.75)
    n = 42
    for k in range(n):  # the frieze's shells
        x = (k + .5) * (E - W) / n
        front.flat(x - .14, x + .14, 5.5, 5.75, GRAY if x < joint else DEEP, 2)
    for x in (.16, E - W - .65):  # terracotta up both ends of the shops
        front.block(x, x + .34, 0, FLOOR, .15, GOLD)
        for k in range(8):
            front.flat(x + .07, x + .27, .3 + k * .63, .62 + k * .63, DEEP, 2)
