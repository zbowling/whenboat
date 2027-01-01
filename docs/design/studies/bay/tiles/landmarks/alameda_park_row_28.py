"""A two-storey cream shop building on Park Street in Alameda: three groups of three windows, each under a grey and cream striped awning, one
long striped awning over the whole shopfront, dark shop windows on a low brick base with a maroon door beside them, a small stepped
cornice, and a pale brick side wall above the low corner shop. The front is at -y and the corner shop at +x."""
from landmarks.kit import Wall

PLACE = (-122.241698, 37.766042)
TURN = 61.1
SITE = [(7.2, -18.8), (-7.2, -18.0), (-7.2, 18.7), (7.2, 18.8)]
MACHINES = [(0.3, -10.5, 1.4, 0.9, 9.8, 10.9), (0.2, 4.4, 1.4, 1.1, 9.8, 10.9)]
OUTLINE = [(5.7, -16.95), (5.7, 17.25), (-5.7, 17.25), (-5.7, -16.95)]
SLANT = (-.0614, -16.95, 17.25)

CREAM, TRIM, BRICK, ROOF = "d8cdb3", "c4b89f", "b9ac99", "eadfdf"
DARK, PALE, SHADE = "62675f", "bdb4a2", "4a4e49"
GLASS, FRAME, RAIL, SILL = "19394e", "b3aa98", "6d6a62", "80584f"
BASE, MAROON, RED, DOOR, GREEN, CARD = "8f5b4e", "6b3f45", "8d443d", "8f9b9f", "39524a", "d9dedd"

W, E, S, N = -5.7, 5.7, -16.95, 17.25
TOP, ROOFTOP = 10.1, 9.85
SHOP, SHOP_IN = 3, .6  # the shopfront's head, and how far it stands back
LOW, HIGH, IN = 5.72, 7.85, .45  # the upper windows
GROUPS = [(1.15, 3.72), (4.46, 6.9), (7.72, 10.16)]  # metres from the left end of the front
LEFT, RIGHT = .75, 10.75  # the inner edges of the shop's piers


def shell(m, w):
    """The walls with the shopfront and the upper windows set back in them."""
    m.face([(E, S, -1), (E, S + .8, -1), (E, S + .8, TOP), (E, S, TOP)], CREAM)
    m.face([(E, S + .8, -1), (E, N, -1), (E, N, ROOFTOP), (E, S + .8, ROOFTOP)], BRICK)
    m.face([(E, N, -1), (W, N, -1), (W, N, ROOFTOP), (E, N, ROOFTOP)], BRICK)  # no photo shows the back
    m.face([(W, N, -1), (W, S + .8, -1), (W, S + .8, ROOFTOP), (W, N, ROOFTOP)], BRICK)
    m.face([(W, S + .8, -1), (W, S, -1), (W, S, TOP), (W, S + .8, TOP)], CREAM)
    m.face([(W, S + .8, ROOFTOP), (E, S + .8, ROOFTOP), (E, N, ROOFTOP), (W, N, ROOFTOP)], ROOF)
    m.face([(W, S, TOP), (E, S, TOP), (E, S + .8, TOP), (W, S + .8, TOP)], CREAM)
    m.face([(E, S + .8, ROOFTOP), (W, S + .8, ROOFTOP), (W, S + .8, TOP), (E, S + .8, TOP)], CREAM)

    wall = lambda x0, x1, z0, z1: w.flat(x0, x1, z0, z1, CREAM, out=0)
    wall(0, LEFT, -1, SHOP)
    wall(RIGHT, w.long, -1, SHOP)
    edges = [0, *(x for g in GROUPS for x in g), w.long]
    for x0, x1 in zip(edges, edges[1:]):  # cut at the same places as the wall between the windows, so that no crack shows
        wall(x0, x1, SHOP, LOW)
        wall(x0, x1, HIGH, TOP)
    for x0, x1 in zip(edges[::2], edges[1::2]):
        wall(x0, x1, LOW, HIGH)
    for x0, x1, z0, z1, deep, back in [(LEFT, RIGHT, -1, SHOP, SHOP_IN, FRAME)] + [(*g, LOW, HIGH, IN, FRAME) for g in GROUPS]:
        p = lambda x, z, o: w.at(x, z, -o)
        w.flat(x0, x1, z0, z1, back, out=-deep)
        m.face([p(x0, z0, 0), p(x0, z0, deep), p(x0, z1, deep), p(x0, z1, 0)], TRIM)
        m.face([p(x1, z0, deep), p(x1, z0, 0), p(x1, z1, 0), p(x1, z1, deep)], TRIM)
        m.face([p(x0, z1, deep), p(x1, z1, deep), p(x1, z1, 0), p(x0, z1, 0)], TRIM)
        m.face([p(x0, z0, 0), p(x1, z0, 0), p(x1, z0, deep), p(x0, z0, deep)], TRIM)


def awning(m, w, x0, x1, low, edge, high, out, stripes, plain):
    """A striped awning: it slopes from the wall at `high` to `edge`, and hangs straight from there to `low`."""
    if plain:
        stripes = 1
    wide = (x1 - x0) / stripes
    for k in range(stripes):
        a, b, color = x0 + k * wide, x0 + (k + 1) * wide, "8d8d82" if plain else PALE if k % 2 else DARK
        m.face([w.at(a, edge, out), w.at(b, edge, out), w.at(b, high, 0), w.at(a, high, 0)], color)
        m.face([w.at(a, low, out), w.at(b, low, out), w.at(b, edge, out), w.at(a, edge, out)], color)
    under = high - .3  # the cloth's lower side, so that the windows show below it
    m.face([w.at(x0, under, 0), w.at(x1, under, 0), w.at(x1, low, out), w.at(x0, low, out)], SHADE)
    m.face([w.at(x0, under, 0), w.at(x0, low, out), w.at(x0, edge, out), w.at(x0, high, 0)], SHADE)
    m.face([w.at(x1, low, out), w.at(x1, under, 0), w.at(x1, high, 0), w.at(x1, edge, out)], SHADE)


def upstairs(m, w, plain):
    for x0, x1 in GROUPS:
        if plain:
            w.flat(x0 + .1, x1 - .1, LOW + .1, HIGH, GLASS, out=-.3)
            continue
        wide = (x1 - x0 + .06) / 3
        for k in range(3):
            a = x0 + .06 + k * wide
            w.flat(a, a + wide - .18, LOW + .1, HIGH, GLASS, out=-.3)
            w.flat(a, a + wide - .18, 6.46, 6.58, RAIL, out=-.14)
        w.flat(x0, x1, 7.3, 7.44, FRAME, out=-.14)
        w.block(x0 - .08, x1 + .08, LOW - .17, LOW, .2, SILL)


def shopfront(m, w, plain):
    layer = lambda k: .165 * k - SHOP_IN
    pane = lambda x0, x1, z0, z1, color, k=1: w.flat(x0, x1, z0, z1, color, out=layer(k))
    pane(LEFT, 9.68, -.5, .3, BASE)
    for x0, x1 in ((.85, 4.33), (5.57, 9.2)):
        pane(x0, x1, .38, SHOP, GLASS)
    pane(9.68, RIGHT, -.5, SHOP, MAROON)
    pane(9.85, 10.6, 0, 1.95, DOOR, 2)
    pane(4.33, 5.57, -.5, SHOP, FRAME, 2)
    pane(4.5, 5.4, .05, 2.05, GLASS, 3)
    if plain:
        return
    pane(4.5, 5.4, 2.2, SHOP, GLASS, 3)
    for x in (2.5, 7.3, 8.22):
        pane(x - .06, x + .06, .38, SHOP, FRAME, 2)
    pane(9.28, 9.64, .1, 2, RED, 2)  # an upright sign, its letters too small to draw
    pane(9.85, 10.6, 2.1, 2.3, CARD, 2)


def draw(m, plain):
    w = Wall(m, (W, S), (E, S))
    shell(m, w)
    upstairs(m, w, plain)
    shopfront(m, w, plain)
    awning(m, w, .2, 11.2, 2.72, 2.95, 4.45, 1.05, 41, plain)
    for x0, x1 in ((.95, 3.97), (4.1, 7.2), (7.32, 10.35)):
        awning(m, w, x0, x1, 7.35, 7.55, 8.55, .7, 11, plain)
    w.block(0, w.long, 9.72, 9.93, .16, CREAM)
    w.block(0, w.long, 9.93, TOP + .05, .32, TRIM)
    if plain:
        return
    # The green strip and the pale shop sign that hang at the awning's edge. Their words are too small to draw.
    for x0, x1, z0, z1, out, color in ((3.65, 5.9, 2.68, 2.93, 1.22, GREEN), (3.72, 5.25, 1.98, 2.62, 1.05, CARD)):
        x, y = w.at((x0 + x1) / 2, 0, out)[:2]
        m.box(x, y, x1 - x0, .16 if color == CARD else .3, z0, z1, color)
    w.block(RIGHT, w.long, 2.9, 3.1, .25, TRIM)
    x, y = w.at(11.05, 0, .1)[:2]
    m.rod((x, y, 4.4), (x, y, 9.7), .07, TRIM, 4)
    w.block(.08, .33, 8.75, 9.05, .22, TRIM)
    m.box(5.3, -14.2, .4, .4, ROOFTOP - .1, 10.6, SILL)  # a short chimney by the side wall
