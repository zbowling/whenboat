"""Chase bank: one tall storey of taupe stucco under a wide flat roof whose deep plain edge reaches 2 m over the walls. Pairs of deep fins stand
between glass corners and a wide middle window, with bright blue bands over the glass, CHASE and the blue octagon in the middle of the edge, and a
blue rail around the front. The front is on the street, at -y; the entrance is on the parking side, at -x."""
from landmarks.kit import Wall

PLACE = (-122.249652, 37.757975)
TURN = 146.4
SITE = [(12.5, 15.9), (12.5, -15.9), (-12.5, -15.9), (-12.5, 15.9)]
MACHINES = [(3.3, -1.7, 0.7, 1.8, 6.9, 7.4)]
OUTLINE = [(11.0, 14.4), (-11.0, 14.4), (-11.0, -14.4), (11.0, -14.4)]

EDGE, WALL, FIN, SOFFIT, JOINT = "bdb5a9", "aea69b", "cbc4b8", "958e85", "8f887f"
FRAME, GLASS, BLUE, RAIL, INK, ROOF = "cdd0cf", "19394e", "3a5fc8", "6a98d8", "55535a", "eaeaea"

X, Y = 9, 12.2  # the walls, under a roof that reaches 11 and 14.4
UNDER, TOP = 5.6, 6.85
SILL, HEAD, BAND, HIGH = .5, 3.65, 4.05, 4.85  # the glass, the strip over it and the blue band


def glass(w, a, b, cuts, blue, plain):
    """Tall panes in a pale frame, and over them a blue band that stands out or a second row of panes."""
    w.flat(a, b, SILL - .1, BAND if blue else HIGH + .1, FRAME)
    edges = [a, *cuts, b]
    if plain:
        edges = [a, b]
    for s, e in zip(edges, edges[1:]):
        w.flat(s + .1, e - .1, SILL, HEAD, GLASS, 2)
        if not blue:
            w.flat(s + .1, e - .1, BAND, HIGH, GLASS, 2)
    if blue:
        w.block(a, b, BAND, HIGH, .5, BLUE)


def fins(w, spots):
    for s in spots:
        w.block(s - .2, s + .2, -1, UNDER, 1.1, FIN)


def rail(m, points):
    """The blue rail on thin posts."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        long = abs(x1 - x0) + abs(y1 - y0)
        wide, deep = abs(x1 - x0) + .15, abs(y1 - y0) + .15
        m.box((x0 + x1) / 2, (y0 + y1) / 2, wide, deep, 1, 1.25, RAIL)
        n = round(long / 1.8)
        for k in range(n):
            t = (k + .5) / n
            m.box(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, .12, .12, -1, 1, FRAME)


def draw(m, plain):
    m.prism([(-X, -Y), (X, -Y), (X, Y), (-X, Y)], -1, UNDER, WALL)
    m.prism([(-11, -14.4), (11, -14.4), (11, 14.4), (-11, 14.4)], UNDER, TOP, EDGE, ROOF)
    m.face([(-11, 14.4, UNDER), (11, 14.4, UNDER), (11, -14.4, UNDER), (-11, -14.4, UNDER)], SOFFIT)

    front = Wall(m, (-X, -Y), (X, -Y))
    drive = Wall(m, (X, -Y), (X, Y))
    park = Wall(m, (-X, Y), (-X, -Y))
    glass(front, 0, 2.8, [], True, plain)
    glass(front, 5.3, 12.7, [6.95, 8.2, 10.1, 11.4], True, plain)
    glass(front, 15.2, 18, [], True, plain)
    fins(front, (3.15, 4.95, 13.05, 14.85))

    # The side by the next lot's driveway: clear glass to the top at the corner, then plain wall. Its far corner is a guess from the front's.
    glass(drive, 0, 3.9, [2], False, plain)
    glass(drive, 20.5, 24.4, [22.4], False, plain)
    fins(drive, (4.3, 6.1, 18.3, 20.1))

    # The parking side, with the entrance. Trees hide part of it: the panes near the front are a guess.
    glass(park, 0, 3.9, [2], True, plain)
    glass(park, 7.6, 17.6, [9.6, 11.4, 13, 15.2], True, plain)
    glass(park, 20.5, 24.4, [22.4], True, plain)
    fins(park, (4.3, 6.1, 18.3, 20.1))
    # No photo shows the back, at +y, so it stays plain.

    sign = Wall(m, (-11, -14.4), (11, -14.4))
    if plain:
        sign.flat(8.8, 12.2, 5.95, 6.5, INK)
    else:
        park.flat(7.7, 9.5, 2.2, 2.4, FRAME, 3)
        park.flat(8.52, 8.68, SILL, 2.2, FRAME, 3)
        for s in (22 / 3, 44 / 3):
            sign.flat(s - .08, s + .08, UNDER, TOP, JOINT)
        for i, letter in enumerate("CHASE"):  # one by one, for wider gaps
            sign.words(letter, lambda u, v: sign.at(8.42 + .75 * i + u, 5.76 + v, .15), .6, .93, INK)
        rail(m, [(-10.7, -5), (-10.7, -14), (10.7, -14), (10.7, -6)])
    c, z, r, k = 12.9, 6.22, .5, .21  # the octagon, around a square
    m.face([sign.at(c + u * r, z + v * r, .15) for u, v in ((-.42, -1), (.42, -1), (1, -.42), (1, .42), (.42, 1), (-.42, 1), (-1, .42), (-1, -.42))], BLUE)
    if not plain:
        sign.flat(c - k, c + k, z - k, z + k, EDGE, 2)
