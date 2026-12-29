"""The promenade of Alameda Landing, west of Bohol Circle: planted beds with a low wall along the homes, two lawns shaped like lenses,
lamps, benches and a railing at the water. Drawn from aerial photos. x is east and y is north."""
import numpy as np, shapely as sh

PLACE = (-122.2813525, 37.7919687)
TURN = 0
SITE = [(-157, -13.5), (-157, 14.5), (68, 16.5), (68, -13.5)]

PAVING, WALL, EARTH, LAWN = "e6dfce", "f3efe4", "a9a670", "5f9a4f"
GREENS = "7f9a5a", "94a565", "6a8a55", "b0a060"
# The south edge of every bed is the straight walk in front of the homes.
BEDS = [
    [(-145, -9), (-136.5, -.8), (-125, -3.4), (-111, -4.7), (-107.5, -4), (-107.5, -8)],
    [(-104.5, -8), (-104.5, -2.4), (-96, -3.7), (-85, -4.7), (-74, -3.6), (-60.5, -.8), (-60.5, -7.5)],
    [(-56.5, -7.4), (-56, -.2), (-46.5, 1.3), (-41, -1.4), (-31, .2), (-19, -4.4), (-8, -2.6), (4.2, .6), (4.2, -6.8)],
    [(6.5, -6.8), (6.5, .8), (23, -3), (35, -1.6), (45.5, 1.5), (56.5, -4), (56.5, -6.4)],
    [(-151, 5.4), (-147, 9.6), (-139.8, 9.6), (-139.8, 5.4)],
]
LAWNS = [[(-100.6, -2.8), (-92, 1.4), (-83, 2.6), (-75, 1.2), (-68.5, -2.2), (-76, -4), (-85, -5), (-96, -4)],
         [(6.8, 1), (16, 3.3), (24, 4), (31, 3.2), (36, .8), (29, -1.8), (23, -2.8), (14, -1)]]


def draw(m, plain):
    m.prism(sh.Polygon([(-157, -13), (-157, 14), (-43, 15.4), (-43, -13)]), -1, .32, PAVING)
    for q in BEDS:
        q = sh.Polygon(q)
        m.prism(q, -.2, .62, EARTH if plain else WALL)
        if not plain:
            m.prism(q.buffer(-.45, join_style="mitre"), .5, .8, EARTH)
    for q in LAWNS:
        m.prism(sh.Polygon(q), -.2, .66, LAWN)
    if plain:
        return
    spots = np.random.default_rng(5)
    for q in BEDS:
        inner = sh.Polygon(q).buffer(-1.3)
        west, south, east, north = inner.bounds
        for _ in range(int(inner.area / 2.2)):
            x, y = spots.uniform(west, east), spots.uniform(south, north)
            r = spots.uniform(.45, .95)
            if inner.contains(sh.Point(x, y)):
                m.dome(x, y, r, .7, .8 + r * 1.1, GREENS[spots.integers(4)], 5, 1)
    for i, x in enumerate(range(-146, -62, 18)):
        y = 8.6 + (x + 157) * .013
        m.rod((x, y, .3), (x, y, 5.2), .09, "3d4a52", 5)
        m.box(x + .4, y, 1., .35, 5.1, 5.25, "3d4a52")
        m.box(x + 7, y + .4, 2.2, .7, .3, .8, "4a4f55")
    y0, y1 = 13.4, 14.8
    for x in range(-156, -50, 3):
        y = y0 + (y1 - y0) * (x + 156) / 106
        m.rod((x, y, .3), (x, y, 1.45), .05, "f1f1ec", 4)
    for z in (.85, 1.45):
        m.rod((-156, y0, z), (-50, y1, z), .05, "f1f1ec", 4)
