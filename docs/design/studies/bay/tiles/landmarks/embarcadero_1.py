"""One Embarcadero Center: a pale concrete slab tower of six upright layers that step down and in at their ends, on Sacramento
Street between Battery and Front Streets. The three towers east of it are drawn with the same `tower`."""
import shapely as sh

PLACE = (-122.399622, 37.794484)
TURN = 8.8
SITE = [(39.0, -3.0), (38.9, -12.6), (19.4, -12.4), (19.3, -18.0), (-20.5, -17.6), (-20.4, -12.1), (-32.7, -12.0), (-32.6, -5.5), (-34.7, -5.5), (-34.6, -1.0), (-39.0, -1.0), (-39.0, 12.6), (-26.8, 12.8), (-26.8, 18.0), (17.7, 18.0), (17.7, 12.8), (28.2, 13.0), (28.2, 6.9), (30.8, 6.9), (30.8, 2.0), (36.6, 2.0), (36.6, -2.9)]
# From the laser scan: left, right, front, back, top.
SLABS = [(-19.5, 19.5, -17, -11.3, 132.8),
         (-29.7, 37, -11.3, -5.6, 158.5),
         (-30.7, 35.8, -5.6, -0.3, 173.5),
         (-35.5, 31.2, -0.3, 5.6, 173.5),
         (-37, 30, 5.6, 11.6, 158.5),
         (-25.5, 19, 11.6, 17, 111.2)]

WALL, ROOF, PLANT, LIGHT = "e3dccf", "cbc7bd", "b9b5ab", "fffcf0"


def tower(m, plain, slabs, plants=()):
    """Upright slabs side by side, each (left, right, front, back, top), with a parapet and the lines of light along their
    corners and tops that outline the four towers after dark."""
    wide, up = (1.1, 1.6) if plain else (.55, .8)
    for left, right, front, back, top in slabs:
        ring = [(left, front), (right, front), (right, back), (left, back)]
        m.prism(ring, -1, top - 1.4, WALL, ROOF)
        area = sh.Polygon(ring)
        rim = area.difference(area.buffer(-wide, join_style="mitre"))
        m.prism(rim, top - 1.5, top - up, WALL)
        m.prism(rim, top - up, top, LIGHT)
        for x, y in ring:
            # Only the corners that stand clear of the slabs beside them.
            nearest = min((abs(x - (a if abs(x - a) < abs(x - b) else b)) for a, b, c, d, t in slabs
                           if (c, d) != (front, back) and t >= top and c - .1 <= y <= d + .1), default=9)
            if nearest > .8 and not any(a < x < b and c - .1 <= y <= d + .1 for a, b, c, d, t in slabs if t >= top):
                m.box(x, y, wide, wide, 8, top - .1, LIGHT)
    if not plain:
        for x, y, w, d, low, high in plants:
            m.box(x, y, w, d, low, high, PLANT, ROOF)



def draw(m, plain):
    tower(m, plain, SLABS, [(-22, 1, 7, 6, 172, 177), (8, -3, 22, 4, 172, 174.4)])
