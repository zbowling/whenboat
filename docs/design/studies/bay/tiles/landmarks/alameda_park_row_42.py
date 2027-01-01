"""Low stucco shop on Park Street with a red tile roof edge.

What people know it by: the steep strip of red tiles across the whole front, two half-round windows with pale surrounds under it, the slanted
gold sign between them, the wide shop windows, and the doorway set back on the left. Park Street is at -y. The sides stand against the
neighbors, and no photo shows the back, so those walls are plain."""
from landmarks.kit import Wall

PLACE = (-122.242939, 37.764476)
TURN = 60.8
SITE = [(-4.9, -13.6), (5.1, -13.6), (5.1, 11.4), (.6, 11.4), (.6, 4.2), (-5.3, 4.2)]
MACHINES = [(-1.0, -6.4, 1.8, 2.7, 4.5, 5.9)]
SLANT = (-.05, -12.1, 2.7)  # Park Street isn't square to the side walls

# The side walls lean a little, as the neighbors' do.
W, E, S, N = -3.42, 3.62, -12.1, 2.7
WB, MID = -3.78, -2.5
OUTLINE = [(W, S), (E, S), (3.68, 9.9), (2.05, 9.9), (2.05, N), (WB, N)]
EAVE, CREST, ROOF, REAR, LOW = 3.78, 4.9, 4.5, 4.25, 3.5

WALL, FLAT, TRIM = "b0a391", "cacabf", "e2d8c6"
TILE, RIB, GUTTER, UNDER = "96402f", "ad4f3c", "d8ccb8", "8b7f70"
GLASS, DOOR, GOLD, DARK, PALE = "19394e", "5c4a3d", "c9a354", "4a4642", "e4e4de"

HEAD = 2.55  # top of the shop windows and the doorway
DOORWAY = (1.2, 2.22, .9)  # from, to, and how far back


def side(y):
    """The west wall's x."""
    return W + (WB - W) * (y - S) / (N - S)


def body(m, plain):
    full = [(W, S), (E, S), (E, MID), (side(MID), MID)]
    m.prism([(W, S + .7), (E, S + .7), *full[2:]], EAVE - .1, ROOF, WALL, FLAT)  # behind the tiles
    if plain:
        m.prism(full, -1, EAVE, WALL)
    else:
        a, b, deep = W + DOORWAY[0], W + DOORWAY[1], S + DOORWAY[2]
        m.prism([(W, S), (a, S), (a, deep), (b, deep), (b, S), *full[1:]], -1, HEAD, WALL)
        m.prism(full, HEAD, EAVE, WALL)
        m.face([(a, deep, HEAD), (b, deep, HEAD), (b, S, HEAD), (a, S, HEAD)], UNDER)
        m.prism([(a, S), (b, S), (b, deep), (a, deep)], -1, .08, "a39c92")
        Wall(m, (a, deep), (b, deep)).door(dict(color=DOOR), .06, b - a - .06, .1, HEAD - .1, False)
    # The scan has the back part a little lower, and a lower strip on its west side.
    m.prism([(-.8, MID), (E, MID), (E, N), (-.8, N)], -1, REAR, WALL, FLAT)
    m.prism([(side(MID), MID), (-.8, MID), (-.8, N), (WB, N)], -1, LOW, WALL, FLAT)
    m.prism([(2.05, N), (E, N), (3.68, 9.9), (2.05, 9.9)], -1, 4, WALL, FLAT)


def tiles(m, plain):
    """The tiled slope over the front, its back and its ends."""
    y0, y1, y2 = S - .5, S + .55, S + .8
    low = EAVE
    m.face([(W, y0, low), (E, y0, low), (E, y1, CREST), (W, y1, CREST)], TILE)
    m.face([(W, y1, CREST), (E, y1, CREST), (E, y2, CREST), (W, y2, CREST)], RIB)
    m.face([(E, y2, ROOF - .05), (W, y2, ROOF - .05), (W, y2, CREST), (E, y2, CREST)], WALL)
    m.face([(W, S, low), (E, S, low), (E, y0, low), (W, y0, low)], UNDER)
    m.face([(E, y0, low), (E, y2, low), (E, y2, CREST), (E, y1, CREST)], WALL)
    m.face([(W, y2, low), (W, y0, low), (W, y1, CREST), (W, y2, CREST)], WALL)
    if plain:
        return
    m.box((W + E) / 2, y0 - .02, E - W, .2, low - .14, low + .04, GUTTER)
    n = 18
    step, up = (E - W) / n, .17
    for k in range(n):
        a, c, b = (W + step * (k + s) for s in (.14, .5, .86))
        foot, top = (y0 - up * .7, low + up * .7), (y1 - up * .7, CREST + up * .7)
        m.face([(a, y0, low), (c, foot[0], foot[1]), (c, top[0], top[1]), (a, y1, CREST)], RIB)
        m.face([(c, foot[0], foot[1]), (b, y0, low), (b, y1, CREST), (c, top[0], top[1])], RIB)
        m.face([(a, y0, low), (b, y0, low), (c, foot[0], foot[1])], RIB)
        m.face([(a, y1, CREST), (c, top[0], top[1]), (b, y1, CREST)], RIB)


def front(m, plain):
    w = Wall(m, (W, S), (E, S))
    panes = ((.35, DOORWAY[0] - .05), (DOORWAY[1] + .05, 3.27), (3.63, 6.68))
    if plain:
        w.flat(.35, 3.27, .5, HEAD, GLASS)
        w.flat(3.63, 6.68, .6, HEAD, GLASS)
    else:
        for a, b in panes:
            w.flat(a, b, .5, HEAD, TRIM)
            w.flat(a + .09, b - .09, .6, HEAD - .09, GLASS, 2)
    for c in (1.82, 5.16):  # the half-round windows
        if plain:
            w.flat(c - .6, c + .6, 3.02, 3.62, GLASS, 1, .6)
            continue
        w.flat(c - .74, c + .74, 2.94, 3.66, TRIM, 1, .7)
        w.block(c - .84, c + .84, 2.86, 2.98, .22, TRIM)
        w.flat(c - .55, c + .55, 3.05, 3.56, GLASS, 2, .51)
        w.flat(c - .05, c + .05, 3.05, 3.54, TRIM, 3)
    if plain:
        return
    # The name is thin slanted script, too fine for the map: its long top stroke, the T's stem and the word's line in gold.
    slope = lambda a, b, z, rise, tall: m.face([w.at(a, z, .15), w.at(b, z + rise, .15), w.at(b, z + rise + tall, .15), w.at(a, z + tall, .15)], GOLD)
    slope(2.72, 4.22, 3.2, .26, .15)
    slope(3.3, 4.1, 2.92, .14, .2)
    m.face([w.at(2.92, 2.72, .15), w.at(3.08, 2.72, .15), w.at(3.24, 3.27, .15), w.at(3.08, 3.25, .15)], GOLD)
    for c in (.16, 3.48, 6.86):  # corbels under the eave
        w.block(c - .13, c + .13, 3.42, EAVE - .1, .3, TRIM)
    w.block(.42, .8, 2.82, 3.14, .2, PALE)
    w.block(6.25, 6.55, 2.85, 3.42, .25, DARK)


def draw(m, plain):
    body(m, plain)
    tiles(m, plain)
    front(m, plain)
