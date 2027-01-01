"""Corner bar and deli on Park Street: pale mauve stucco over a gray ground floor, a deep white cornice on brackets with maroon panels between
them, three pairs of narrow upper windows, a square bay at the far end of the side street, and white-framed shop windows, the deli's
with red panels at their foot. Park Street is at -y and the side street at -x."""
from landmarks.kit import Wall

PLACE = (-122.244363, 37.762779)
TURN = 61.1
SITE = [(-9.6, 12.7), (2.6, 13.4), (2.6, 7), (9.4, 7), (9.4, -15), (-8.6, -14.2), (-8.6, 4.5), (-9.6, 4.5)]
OUTLINE = [(-8.1, 6.0), (-8.1, 11.3), (1.1, 11.8), (1.1, 5.5), (7.9, 5.5), (7.9, -13.4), (-7.1, -12.8), (-7.1, 6.0)]
SLANT = (-.07, -12.7, 3.4)

MAUVE, GRAY, DARK, MAROON, TRIM = "c9bdc0", "a39ea1", "8a868a", "804f58", "ece8df"
GLASS, SHOP, RED, DOOR, BAR, ROOF = "19455e", "19394e", "c9503f", "6a4a4c", "3a5363", "c6c2c1"

W, E, F, N, WING = -6.4, 8, -12.7, 10.4, 3.4  # the walls, and the back of the half beside the shops
BAY_W, BAY_S = -7.3, 6.2  # the bay over the side street
BELT, EAVES, TOP = 4.85, 9.85, 10.35
TILE = (E - W) / 7  # from one bracket of the cornice to the next
ROOFS = [(W, 10.2), (-5.5, 10.1), (-3.5, 9), (.7, 10.6), (1, 10.5), (4.5, 9), (E, 10.2)]  # two valleys along the building, from the scan


def roof(m):
    for (a, low), (b, high) in zip(ROOFS, ROOFS[1:]):
        y0, y1 = F + .35, N if b <= 1 else WING
        m.face([(a, y0, low), (b, y0, high), (b, y1, high), (a, y1, low)], ROOF)
        m.face([(b, y1, 8.5), (a, y1, 8.5), (a, y1, low), (b, y1, high)], MAUVE)
    m.face([(W, N, 8.5), (W, F, 8.5), (W, F, 10.2), (W, N, 10.2)], MAUVE)
    m.face([(E, F, 8.5), (E, WING, 8.5), (E, WING, 10.2), (E, F, 10.2)], MAUVE)
    m.face([(1, WING, 8.5), (1, N, 8.5), (1, N, 10.5), (1, WING, 10.5)], MAUVE)
    m.prism([(W, F), (E, F), (E, F + .35), (W, F + .35)], 8.5, 10.5, MAUVE, TRIM)


def window(w, middle, panes, plain):
    """Narrow sashes side by side in one white frame with a small cap."""
    half = panes * .62 / 2 + (panes - 1) * .14
    if plain:
        return w.flat(middle - half, middle + half, 5.55, 7.65, GLASS)
    w.flat(middle - half - .2, middle + half + .2, 5.35, 7.85, TRIM)
    w.block(middle - half - .28, middle + half + .28, 7.85, 8, .25, TRIM)
    for k in range(panes):
        x = middle - half + k * .9
        w.flat(x, x + .62, 5.55, 7.65, GLASS, 2)
        w.flat(x, x + .62, 6.52, 6.67, BAR, 3)


def shop(w, x0, x1, panes, plain, low=1.05, red=False):
    """A white frame around panes, given as pairs of their ends."""
    if plain:
        return w.flat(x0, x1, low, 2.95, SHOP)
    w.flat(x0, x1, low, 3.1, TRIM)
    for a, b in panes:
        w.flat(a, b, low + (.6 if red else .18), 2.9, SHOP, 2)
        if red:
            w.flat(a, b, low + .18, low + .6, RED, 2)


def brackets(w, spots):
    """Maroon panels under the cornice, and a bracket between each two."""
    for a, b in zip(spots, spots[1:]):
        w.flat(a + .25, b - .25, 9.3, 9.7, MAROON)
    for s in spots:
        w.block(s - .11, s + .11, 9.45, EAVES, .55, TRIM)
        w.block(s - .11, s + .11, 9.1, 9.45, .28, TRIM)


def draw(m, plain):
    m.prism([(W, F), (E, F), (E, WING), (1, WING), (1, N), (W, N)], -1, BELT, GRAY)
    m.prism([(W, F), (E, F), (E, WING), (1, WING), (1, N), (W, N)], BELT, 8.5, MAUVE)
    roof(m)
    # The ducts over the shops' side, from the scan. Photo 01 shows their end.
    m.box(3.5, -5.9, 1, 3.4, 8.8, 11.1, "aaa6a4", ROOF)
    m.box(5.3, -8.2, 4.6, 1.2, 8.8, 11.6, "aaa6a4", ROOF)
    # The back is plain: no photo shows it. Its lower parts are from the scan.
    m.prism([(1, WING), (E, WING), (E, 5.4), (1, 5.4)], -1, 8, MAUVE, ROOF)
    m.prism([(1, 5.4), (2, 5.4), (2, 9.6), (1, 9.6)], -1, 7.7, MAUVE, ROOF)
    # The bay, then the belt and the cornice around both streets.
    m.prism([(BAY_W, BAY_S), (W, BAY_S), (W + .5, BAY_S + .2), (W + .5, N - .2), (W, N), (BAY_W, N)], 4.55, 10.2, MAUVE)
    m.prism([(W - .35, F - .35), (E, F - .35), (E, F), (E - .2, F + .2), (W + .2, F + .2), (W + .2, BAY_S), (W - .35, BAY_S)], BELT, 5.1, TRIM)
    m.prism([(W - .7, F - .7), (E, F - .7), (E, F), (E - .2, F + .2), (W + .2, F + .2), (W + .2, N + .2), (BAY_W - .6, N + .2), (BAY_W - .6, BAY_S - .6), (W - .7, BAY_S - .6)], EAVES, TOP, TRIM)

    front, side = Wall(m, (W, F), (E, F)), Wall(m, (W, N), (W, F))
    bay, cheek = Wall(m, (BAY_W, N), (BAY_W, BAY_S)), Wall(m, (BAY_W, BAY_S), (W, BAY_S))
    at = lambda y: N - y  # along the side wall
    for k in (1.5, 3.5, 5.5):
        window(front, k * TILE, 2, plain)
    for y in (4.3, .4, -3.2, -6.8):
        window(side, at(y), 1, plain)
    window(bay, 2.1, 2, plain)
    window(cheek, .45, 1, True)

    # Park Street: the bar, the door to the stairs, and the deli.
    shop(front, 0, 2.75, [(.2, 2.6)], plain)
    shop(front, 3.65, 6.5, [(3.8, 6.3)], plain)
    shop(front, 7.95, 10.1, [(8.15, 9.95)], plain, .9, True)
    shop(front, 11.5, E - W, [(11.65, 14.1)], plain, .9, True)
    for a, b in ((2.75, 3.65), (6.75, 7.7), (10.1, 11.5)):
        front.flat(a, b, .15, 2.95, SHOP if plain else DOOR)
        if not plain:
            front.flat(a + .2, b - .2, .5, 2.75, SHOP, 2)
    # The side street: the bar's windows, a door, and a window under the bay.
    shop(side, at(-1.3), at(-5.2), [(at(-1.5), at(-5))], plain)
    shop(side, at(-5.7), at(-9.6), [(at(-5.9), at(-9.4))], plain)
    shop(side, at(-9.7), at(F), [(at(-9.9), at(F + .2))], plain)
    shop(side, at(9.1), at(7.3), [(at(8.9), at(7.5))], plain, .9)
    side.flat(at(5.5), at(3.5), .1, 3.5, SHOP if plain else TRIM)
    for w, a, b in ((front, 0, 6.5), (front, 7.95, E - W), (side, at(-9.6), at(F))):
        w.flat(a, b, 3.9, 4.45, MAROON)
    if plain:
        return
    side.flat(at(5.25), at(3.75), .1, 3.25, DOOR, 2)
    side.flat(at(5), at(4), .4, 3, SHOP, 3)
    front.flat(2.75, 3.65, 2.95, 3.1, TRIM)
    front.flat(10.1, 11.5, 2.95, 3.1, TRIM)
    front.flat(6.5, 7.95, 3.1, BELT, DARK)  # the recess over the stairs' door, with its round plaque
    x = 7.22
    m.face([front.at(x + .36 * c, 3.9 + .36 * s, .3) for c, s in ((1, .4), (.4, 1), (-.4, 1), (-1, .4), (-1, -.4), (-.4, -1), (.4, -1), (1, -.4))], DOOR)

    brackets(front, [.15, *(k * TILE for k in range(1, 7)), E - W - .15])
    brackets(side, [at(y) for y in (5, 2.9, .8, -1.3, -3.4, -5.5, -7.6, -9.8, F + .15)])
    brackets(bay, [.15, 1.5, 2.8, N - BAY_S - .15])
    for k in range(8):  # the small brackets under the belt
        front.block(min(max(0, k * TILE - .1), E - W - .2), k * TILE + .2, 4.55, BELT, .25, TRIM)
    side.block(at(-9.6) - .1, at(-9.6) + .2, 4.55, BELT, .25, TRIM)
