"""Alameda Grocery: a low tan stucco corner shop with a long dark red awning that carries its name, shop windows right up to the corner, a
parapet with two low peaks and a strip of red tiles between them, white arched niches along the side street, and a two-story part with white
garage doors behind. The front is on Lincoln Avenue, at -y, and the side street is at -x."""
from landmarks.kit import Wall

PLACE = (-122.250823, 37.771044)
TURN = 331.4
SITE = [(-6.4, -15), (7.9, -15), (7.9, 14.8), (-6.4, 14.8)]
MACHINES = [(-2.7, 3.7, 1.6, 2.2, 6.2, 8.0)]
MACHINES: list = []  # the scan has one thing here, and the photos show a thin pipe, which is drawn below
OUTLINE = [(5.8, 12.9), (-5.8, 12.9), (-5.8, -12.9), (5.8, -12.9)]

WALL, ROOF, TRIM = "dcc6a4", "d4d4ca", "8a4a42"
AWNING, TILE, SIDE_TILE, WHITE, DARK = "86303e", "bf6748", "8c5044", "efebe2", "5d5048"
GLASS, SHOP = "19455e", "19394e"

W, E, S, N = -5.3, 6.6, -13, 13.8
STEP, BACK_STEP, TURNED = .95, -2.3, 1.9  # where the upper part starts on the street, on the yard, and the x where it steps
LOW, HIGH = 4.4, 6.25


def peak(a, mid, b, foot=4.75, top=5.25):
    """One low peak of the parapet from a to b, with a small step at each end."""
    return [(a, foot), (a + .5, foot), (a + .6, foot + .14), (mid - .2, top), (mid + .2, top), (b - .6, foot + .14), (b - .5, foot), (b, foot)]


def parapet(m, wall, points, low, plain):
    """A thin wall on the roof's edge that follows `points`, with a dark red edge on it."""
    if plain:
        points = [p for k, p in enumerate(points) if k in (0, len(points) - 1) or p[1] > 5.1] if len(points) > 4 else points
    for (s, z), (t, y) in zip(points, points[1:]):
        if t - s < .01:
            continue
        at = wall.at
        m.face([at(s, low, 0), at(t, low, 0), at(t, y, 0), at(s, z, 0)], WALL)
        m.face([at(t, low, -.3), at(s, low, -.3), at(s, z, -.3), at(t, y, -.3)], WALL)
        m.face([at(s, z, .16), at(t, y, .16), at(t, y, -.3), at(s, z, -.3)], TRIM)
        m.face([at(s, z - .24, .16), at(t, y - .24, .16), at(t, y, .16), at(s, z, .16)], TRIM)


def awning(m, front, plain):
    """The long awning: an upright face with the name, and a round top."""
    edge = [(1.1, 2.5), (1.1, 3.5), (.02, 4.1)] if plain else [(1.1, 2.5), (1.1, 3.5), (.95, 3.75), (.55, 3.98), (.02, 4.1)]
    a, b = 0, front.long
    for (o, z), (p, y) in zip(edge, edge[1:]):
        m.face([front.at(a, z, o), front.at(b, z, o), front.at(b, y, p), front.at(a, y, p)], AWNING)
    m.face([front.at(a, 2.5, .02), front.at(b, 2.5, .02), front.at(b, 2.5, 1.1), front.at(a, 2.5, 1.1)], AWNING)
    m.face([front.at(a, 2.5, .02)] + [front.at(a, z, o) for o, z in edge], AWNING)
    m.face([front.at(b, z, o) for o, z in edge[::-1]] + [front.at(b, 2.5, .02)], AWNING)
    if plain:
        front.flat(1.2, 10.9, 2.8, 3.2, WHITE, out=1.25)
    else:
        x = .85
        for letter in "ALAMEDA GROCERY":  # one by one, for a gap of 15 cm or more between them
            wide = {"M": .8, " ": .3}.get(letter, .5)
            if letter != " ":
                front.words(letter, lambda u, v: front.at(x + u, 2.52 + v, 1.25), wide, .95, WHITE)
            x += wide + .18


def panes(wall, edges, low, high, plain):
    """Shop windows side by side in dark red frames."""
    wall.flat(edges[0] - .08, edges[-1] + .08, low - .12, high, TRIM)
    if plain:
        return wall.flat(edges[0], edges[-1], low, high, SHOP, 2)
    for a, b in zip(edges, edges[1:]):
        wall.flat(a + .07, b - .07, low + .03, high - .05, SHOP, 2)


def draw(m, plain):
    m.prism([(W, S), (E, S), (E, BACK_STEP), (TURNED, BACK_STEP), (TURNED, STEP), (W, STEP)], -1, LOW, WALL, ROOF)
    m.prism([(W, STEP), (TURNED, STEP), (TURNED, BACK_STEP), (E, BACK_STEP), (E, N), (W, N)], -1, HIGH, WALL, ROOF)

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (W, STEP), (W, S))
    upper, yard = Wall(m, (W, N), (W, STEP)), Wall(m, (E, S), (E, BACK_STEP))
    parapet(m, front, peak(0, 2.1, 4.1) + peak(7.4, 9.6, front.long), LOW, plain)
    parapet(m, side, peak(0, 2, 4) + peak(10.2, 12, side.long), LOW, plain)
    parapet(m, yard, [(0, 4.75), (yard.long, 4.75)], LOW, plain)
    for a, b in (((W, N), (W, STEP)), ((W, STEP), (TURNED, STEP)), ((TURNED, STEP), (TURNED, BACK_STEP)), ((TURNED, BACK_STEP), (E, BACK_STEP)),
                 ((E, BACK_STEP), (E, N)), ((E, N), (W, N))):
        wall = Wall(m, a, b)
        parapet(m, wall, [(0, 6.6), (wall.long, 6.6)], HIGH, plain)
    front.tiles({"color": TILE, "out": .6}, 3.95, 7.6, 4.3, 4.72, plain)
    side.tiles({"color": SIDE_TILE, "out": .45}, 3.9, 10.3, 4.25, 4.72, plain)
    awning(m, front, plain)

    # The shop windows run up to the corner, with the door on the right.
    panes(front, [.2 + k * 1.12 for k in range(7)], 1.25, 2.95, plain)
    front.flat(7.25, 8.45, .05, 2.95, DARK)
    panes(front, [8.9, 10.2, 11.5], 1.25, 2.95, plain)
    panes(side, [11.65, 12.65, 13.7], 1.3, 2.85, plain)

    # The side street: white niches, garage doors and the rooms over them.
    for s in (4.15, 6.65, 9.05):
        side.flat(s, s + .6, 1.5, 3.4, WHITE, 1, .3)
        if not plain:
            side.block(s - .08, s + .68, 1.28, 1.5, .18, TRIM)
    for a, b in ((2.1, 4.2), (7.75, 9.7), (10.05, 12.3)):
        upper.flat(a, b, .05, 2.25, WHITE)
        if not plain:
            for z in (.6, 1.15, 1.7):
                upper.flat(a, b, z - .04, z + .04, "cfc8ba", 2)
    upper.flat(4.6, 7.4, .05, 2.3, DARK)
    for a, b in ((2, 3), (3.25, 4.25), (5.3, 6.35), (7.9, 8.9), (10.05, 11.05), (11.3, 12.3)):
        if not plain:
            upper.flat(a - .05, b + .05, 3.5, 5.15, TRIM)
        upper.flat(a + .06, b - .06, 3.62, 5.05, GLASS, 1 if plain else 2)
        if not plain:
            upper.flat(a + .06, b - .06, 4.28, 4.4, WHITE, 3)
    # The back and the yard side aren't in any photo, so they stay plain.

    if not plain:
        side.flat(11.6, 13.5, 3.2, 3.6, DARK)  # a vent under a small hood
        side.tiles({"color": "b9a98d", "out": .4}, 11.5, 13.6, 3.55, 3.75, plain)
    m.rod((-2.7, 3.7, HIGH - .1), (-2.7, 3.7, 7.7), .12, "a59c90", 4)
    # The white sign that stands out over the awning at the corner. Its small print is left out.
    m.box(W + .2, S - .85, .3, 1.5, 4.9, 6.1, WHITE)
    m.box(W + .2, S - .4, .2, 1, 4.65, 4.9, TRIM)
