"""The container cranes on the ports' quays, at their real size: four legs, a girder with the machine house, and a boom over the water or folded up."""
import math
import numpy as np, shapely as sh
import frame as f
from landmarks.kit import Model

WHITE, SHADE, HOUSE, WHEELS, RED = "eef1f1", "d9dfe1", "cfd8db", "46545c", "c8674a"
WIDE, DEEP, DECK, PEAK, OUT, BACK = 18, 30, 39, 67, 54, 16  # metres: between the legs both ways, up to the girder and the top, and the reach
QUAY = 100  # metres: how far off its area's land a crane can be mapped


def stand(spot, solid, sea):
    """Where a crane's front legs stand, beside the water nearest to its mapped place, and the way its boom points."""
    edge = sh.shortest_line(spot, sea.boundary if sea.contains(spot) else sea).coords[-1]
    # The quay's own direction, over the length of a ship's side.
    near = solid.boundary.intersection(sh.Point(edge).buffer(28))
    p = np.concatenate([np.asarray(g.coords) for g in sh.get_parts(sh.segmentize(near, 3)) if g.geom_type == "LineString"] or [np.array([edge, edge])])
    along = np.linalg.svd(p - p.mean(0))[2][0]
    out = np.array([-along[1], along[0]])
    if solid.contains(sh.Point(np.array(edge) + out * 9)):
        out = -out
    return np.array(edge) - out * 4.5, out


def draw(mesh, at, out, foot, up, plain):
    m = Model(mesh, *at, foot, math.degrees(math.atan2(-out[0], out[1])))
    n, x = 3 if plain else 4, WIDE / 2

    def beam(a, b, r=.6, color=WHITE):
        m.rod(a, b, r, color, n)
    for u in (-x, x):
        for v in (0, -DEEP):
            m.box(u, v, 1.7, 1.7, 0, DECK, WHITE)
            if not plain:
                m.box(u, v, 5.5, 2.2, -.4, 1.8, WHEELS)
        beam((u, 0, 15), (u, -DEEP, 15), .8)
        beam((u, 0, DECK), (u, -DEEP, DECK), .8)
        beam((u, 0, DECK), (u * .35, -3, PEAK), .7)
        if not plain:
            beam((u, 0, 16), (u, -DEEP, DECK - 1), .5, SHADE)
            beam((u, -DEEP, DECK), (u * .35, -3, PEAK), .45)
    for v in (0, -DEEP):
        beam((-x, v, 15), (x, v, 15), .8)
        beam((-x, v, DECK), (x, v, DECK), .8)
        if not plain:
            beam((-x, v, 3), (x, v, 3), .7)
    beam((-x * .35, -3, PEAK), (x * .35, -3, PEAK), .7)
    a = math.radians(80 if up else 0)

    def boom(t, u, over=0.):
        return u, 3 + t * math.cos(a) - over * math.sin(a), DECK + 1.4 + t * math.sin(a) + over * math.cos(a)
    for u in (-3.4, 3.4):
        beam((u, -DEEP - BACK, DECK + 1.4), (u, 3, DECK + 1.4), 1.1)
        beam(boom(0, u), boom(OUT, u), 1.0)
        if not plain:
            if up:
                beam((u * .9, -3, PEAK), boom(24, u), .22, SHADE)
            else:
                beam((u * .9, -3, PEAK), boom(OUT * .52, u, 1), .26, SHADE)
                beam((u * .9, -3, PEAK), boom(OUT * .94, u, 1), .26, SHADE)
            beam((u * .9, -3, PEAK), (u, -DEEP - BACK + 3, DECK + 2), .26, SHADE)
    if not plain:
        for t in (1, .72, .44):
            beam(boom(OUT * t, -3.4), boom(OUT * t, 3.4), .5)
        m.box(0, -6, 2.6, 3, DECK - 4.6, DECK - 1.4, RED)
        beam((0, -6, DECK - 1.6), (0, -6, DECK + 1), .3, WHEELS)
    m.box(0, -DEEP - 4, 8.5, 14, DECK + 2.3, DECK + 8, HOUSE, SHADE)


def beside(square, solid, sea):
    """The cranes whose mapped place is in a tile: where they stand, the way they point, and whether the boom is up."""
    for k, spot in enumerate(f.CRANES):
        spot = sh.Point(np.array(spot) * f.SCALE)
        # Where two areas have a tile, one for each shore, the crane is in the one that has its quay.
        if square.contains(spot) and solid.distance(spot) < QUAY:
            yield *stand(spot, solid, sea), k % 3 > 0
