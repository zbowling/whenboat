"""Oil Changers on Lincoln Avenue: a small white drive-through garage with two dark arched bays through each long side, a tall gray band
all around under a thin cornice, a yellow stripe below the band, and the name in white between yellow bars. The side street is at -y, the
side with the name at -x. No photo shows the back at +y, so it has only the band and the stripe."""
import math

from landmarks.kit import Wall

PLACE = (-122.239758, 37.766292)
TURN = 327.0
SITE = [(7.4, -9.8), (-5.4, -9.8), (-5.4, 9.8), (7.4, 9.8)]
OUTLINE = [(5.8, -8.2), (5.8, 8.2), (-3.8, 8.2), (-3.8, -8.2)]

WHITE, GRAY, CAP, YELLOW = "e6e2dd", "77746e", "5f5c58", "e9bf2e"
DARK, FLOOR, ROOF, LETTERS, DOOR = "2f3134", "4a4b4c", "d4d4d4", "f4f1ea", "d3cfca"
GLASS, BARS = "19394e", "a9aaa8"

W, E, S, N = -3.8, 5.8, -8.2, 8.2
BAND, STRIPE, TOP = 4.2, 3.87, 5.5
WALL_TOP = 4  # behind the stripe
R, RIM, CROWN = 1.72, .3, 3.42  # the arches inside their gray rims
OUT = .33  # how far the rims stand out


def arch(middle, r, low, n):
    """The line of an arch from its left foot over the top to its right foot, as (x, z)."""
    spring = CROWN - R
    return [(middle - r, low)] + [(middle - r * math.cos(math.pi * k / n), spring + r * math.sin(math.pi * k / n)) for k in range(n + 1)] + [(middle + r, low)]


def rim(m, wall, middle, plain):
    """The gray edge of an arch, standing out from the wall."""
    n = 6 if plain else 10
    inner, outer = arch(middle, R, -1, n), arch(middle, R + RIM, -1, n)
    for k in range(len(inner) - 1):
        a, b, c, d = inner[k], outer[k], outer[k + 1], inner[k + 1]
        m.face([wall.at(*q, OUT) for q in (a, d, c, b)], CAP)
        if not plain:
            m.face([wall.at(*b, 0), wall.at(*b, OUT), wall.at(*c, OUT), wall.at(*c, 0)], CAP)


def bays(m, wall, middles, plain):
    """A long wall with deep arched openings cut in it."""
    if plain:
        m.face([wall.at(0, -1, 0), wall.at(wall.long, -1, 0), wall.at(wall.long, WALL_TOP, 0), wall.at(0, WALL_TOP, 0)], WHITE)
        for c in middles:
            wall.flat(c - R, c + R, 0, CROWN, DARK, 1, R)
        return
    cut = R + .18  # the wall's own edge is a coarse line hidden behind the rim
    edges = [0] + [s for c in middles for s in (c - cut, c + cut)] + [wall.long]
    for a, b in zip(edges[::2], edges[1::2]):
        m.face([wall.at(a, -1, 0), wall.at(b, -1, 0), wall.at(b, WALL_TOP, 0), wall.at(a, WALL_TOP, 0)], WHITE)
    deep = -2.6
    for c in middles:
        rough = arch(c, cut, -1, 4)[1:-1]
        for p, q in zip(rough, rough[1:]):
            m.face([wall.at(*p, 0), wall.at(*q, 0), wall.at(q[0], WALL_TOP, 0), wall.at(p[0], WALL_TOP, 0)], WHITE)
        line = arch(c, R, -1, 10)
        for p, q in zip(line, line[1:]):
            m.face([wall.at(*p, OUT), wall.at(*p, deep), wall.at(*q, deep), wall.at(*q, OUT)], FLOOR)
        m.face([wall.at(*q, deep) for q in reversed(line)], DARK)
        m.face([wall.at(c - R, .1, OUT), wall.at(c + R, .1, OUT), wall.at(c + R, .1, deep), wall.at(c - R, .1, deep)], FLOOR)
        m.face([wall.at(c - R, -1, OUT), wall.at(c + R, -1, OUT), wall.at(c + R, .1, OUT), wall.at(c - R, .1, OUT)], FLOOR)
        rim(m, wall, c, plain)


STROKES = {  # x and height of each stroke's ends, from 0 to 1
    "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0), (0, 1, 1, 1)], "I": [(.5, 0, .5, 1)], "L": [(0, 0, 0, 1), (0, 0, 1, 0)],
    "C": [(0, 0, 0, 1), (0, 0, 1, 0), (0, 1, 1, 1)], "H": [(0, 0, 0, 1), (1, 0, 1, 1), (0, .5, 1, .5)],
    "A": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, .45, 1, .45)], "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)],
    "G": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .5), (.55, .5, 1, .5)],
    "E": [(0, 0, 0, 1), (0, 0, 1, 0), (0, .5, .8, .5), (0, 1, 1, 1)],
    "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, .5, 1, 1), (0, .5, 1, .5), (.45, .5, 1, 0)],
    "S": [(0, 1, 1, 1), (0, .5, 0, 1), (0, .5, 1, .5), (1, 0, 1, .5), (0, 0, 1, 0)]}


def name(m, wall, text, x, z):
    """Block letters with a clear gap between them, wider apart than the kit's."""
    wide, tall, half = .46, .7, .08
    for c in text:
        if c == " ":
            x += .36
            continue
        x -= .15 if c == "I" else 0
        for a, b, d, e in STROKES[c]:
            a, b, d, e = x + a * wide, z + b * tall, x + d * wide, z + e * tall
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * half, (e - b) / long * half
            m.face([wall.at(*q, .2) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], LETTERS)
        x += .61 if c == "I" else .76


def draw(m, plain):
    street, right, back, left = (Wall(m, a, b) for a, b in (((W, S), (E, S)), ((E, S), (E, N)), ((E, N), (W, N)), ((W, N), (W, S))))
    for wall in (street, back):
        m.face([wall.at(0, -1, 0), wall.at(wall.long, -1, 0), wall.at(wall.long, WALL_TOP, 0), wall.at(0, WALL_TOP, 0)], WHITE)
    bays(m, left, (2.3, 7.3), plain)
    bays(m, right, (9.2, 14.2), plain)

    # The band, the stripe under it and the cornice are rings around the walls.
    ring = lambda d, z: [(W - d, S - d, z), (E + d, S - d, z), (E + d, N + d, z), (W - d, N + d, z)]
    m.loft(ring(0, WALL_TOP), ring(0, TOP - .25), GRAY)
    m.loft(ring(0, STRIPE), ring(.2, STRIPE), YELLOW)
    m.loft(ring(.2, STRIPE), ring(.2, BAND), YELLOW)
    m.loft(ring(.2, BAND), ring(0, BAND), YELLOW)
    m.loft(ring(0, TOP - .25), ring(.3, TOP - .13), CAP)
    m.loft(ring(.3, TOP - .13), ring(.3, TOP), CAP)
    m.face(ring(.3, TOP), ROOF)

    # The name, on the side toward the parking lot.
    if plain:
        left.flat(2, 10.3, 4.45, 5.05, LETTERS, out=.2)
    else:
        name(m, left, "OIL CHANGERS", 2.2, 4.37)
    for x in (.55, 10.6):
        for z in (4.48, 4.81):
            left.flat(x, x + 1.3, z, z + .2, YELLOW, out=.2)

    # The side street's arch is walled up under a half-round window.
    c, sill, spring = 4.95, 2.45, CROWN - R
    r = R + .1  # the glass runs a little under the rim
    start, n = math.asin((sill - spring) / r), 5 if plain else 10
    turns = [start + (math.pi - 2 * start) * k / n for k in range(n + 1)]
    top = [(c + r * math.cos(t), spring + r * math.sin(t)) for t in turns]
    m.face([street.at(*q, .15) for q in top], GLASS)
    rim(m, street, c, plain)
    if plain:
        return
    for x in (-.8, 0, .8):
        street.flat(c + x - .06, c + x + .06, sill, spring + math.sqrt(R * R - x * x) - .06, BARS, 2)
    street.flat(c - 1.25, c + 1.25, 2.9, 3.02, BARS, 2)

    # The doors, and the dark window beside the bays on the right.
    left.flat(9.95, 11.05, .1, 2.3, GLASS)
    right.flat(1, 2.3, .1, 2.3, DOOR)
    right.flat(5.8, 6.8, 1.2, 2.4, GLASS)
