"""Ni Sa Bula: a narrow gift shop in an attached row, with its front on Park Street at -y. What it is known by:
1. a wide awning in dark plum and grey stripes, with a navy edge hanging from it;
2. gray letters with the name on a tall, plain cream wall, beside a pale flower;
3. an open shopfront full of hanging clothes in many colors;
4. a thin cap along the top, in line with the restaurant to the right.
The scan has a low gable roof behind the front and a lower flat part at the back. No photo shows the back, so it stays plain."""
import math

from landmarks.kit import Wall

PLACE = (-122.242704, 37.764826)
TURN = 61.1
SITE = [(4.8, -18.2), (-4.8, -17.8), (-4.8, 17.5), (4.8, 17.5)]
OUTLINE = [(3.3, -16.0), (3.3, 16.0), (-3.3, 16.0), (-3.3, -15.5)]
SLANT = (-.076, -15.75, 16)

CREAM, CAP, JOINT, ROOF, BACK = "dcd6ca", "c6beb1", "c5beb2", "cacabf", "cfc8bb"
INK, PETAL = "77736f", "efece4"
STRIPES, NAVY = ("654c5a", "968890", "52455a", "7d6672"), "2b3247"
FRAME, HEAD, GLASS = "4a4340", "6d655f", "19394e"
CLOTHES = ("a8584e", "5f7f63", "c9a765", "6c5a86", "b9c06a", "b56f86", "4f7f92", "d8cdb8")

W, E, F, N = -3.3, 3.3, -15.75, 16
TOP, MID, RIDGE = 6.6, 6.2, .3  # the top of the front, where the gable roof ends, and the ridge's x

LETTERS = {  # bars: left, right, low, high, in metres
    "N": (.44, [(0, .15, 0, .68), (.29, .44, 0, .53), (.15, .44, .53, .68)]),
    "I": (.15, [(0, .15, 0, .68)]),
    "S": (.46, [(0, .46, 0, .15), (.31, .46, .15, .265), (0, .46, .265, .415), (0, .15, .415, .53), (0, .46, .53, .68)]),
    "A": (.46, [(0, .15, 0, .68), (.31, .46, 0, .68), (.15, .31, .2, .35), (.15, .31, .53, .68)]),
    "B": (.46, [(0, .15, 0, .68), (.15, .46, 0, .15), (.31, .46, .15, .3), (.15, .46, .3, .45)]),
    "U": (.46, [(0, .15, 0, .68), (.31, .46, .15, .68), (.15, .46, 0, .15)]),
    "L": (.42, [(0, .15, 0, .68), (.15, .42, 0, .15)])}


def sign(wall, x, z):
    """The name, a quarter wider than it is, so that its strokes hold."""
    for c in "NI SA BULA":
        if c == " ":
            x += .17
            continue
        wide, bars = LETTERS[c]
        for x0, x1, z0, z1 in bars:
            wall.flat(x + x0, x + x1, z + z0, z + z1, INK, out=.17)
        x += wide + .14


def flower(m, wall, x, z):
    for r, out, color in ((.37, .17, INK), (.27, .34, PETAL)):
        m.face([wall.at(x + r * math.cos(k * math.pi / 4), z + r * math.sin(k * math.pi / 4), out) for k in range(8)], color)


def awning(m, wall, x0, x1, n):
    """A striped cloth rolled out from the wall, open at its ends, with an upright edge."""
    def both(points, color):
        m.face(points, color)
        m.face(points[::-1], color)
    for k in range(n):
        a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        both([wall.at(a, 2.82, 1.4), wall.at(b, 2.82, 1.4), wall.at(b, 3.55, .05), wall.at(a, 3.55, .05)], STRIPES[k % 4])
    both([wall.at(x0, 2.42, 1.4), wall.at(x1, 2.42, 1.4), wall.at(x1, 2.82, 1.4), wall.at(x0, 2.82, 1.4)], NAVY)


def draw(m, plain):
    wall = Wall(m, (W, F), (E, F))
    # The front wall, the gable roof behind it and the low flat part at the back.
    m.prism([(W, F), (E, F), (E, F + .4), (W, F + .4)], -1, TOP, CREAM, CAP)
    section = [(W, 5.4), (RIDGE, 6.35), (E, 5.1)]
    for (a, za), (b, zb) in zip(section, section[1:]):
        m.face([(a, F + .4, za), (b, F + .4, zb), (b, MID, zb), (a, MID, za)], ROOF)
    m.face([(E, F + .4, -1), (E, MID, -1), (E, MID, 5.1), (E, F + .4, 5.1)], BACK)
    m.face([(W, MID, -1), (W, F + .4, -1), (W, F + .4, 5.4), (W, MID, 5.4)], BACK)
    m.face([(E, MID, -1), (W, MID, -1), (W, MID, 5.4), (RIDGE, MID, 6.35), (E, MID, 5.1)], BACK)
    m.prism([(W, MID), (E, MID), (E, N), (W, N)], -1, 3.45, BACK, ROOF)

    wall.block(0, 6.6, TOP - .22, TOP + .03, .25, CAP)
    wall.flat(.35, 6.4, 0, 3.5, HEAD if not plain else GLASS)
    awning(m, wall, .4, 6.4, 10 if plain else 30)
    if plain:
        wall.flat(1.9, 5.9, 3.95, 4.35, INK)
        return

    for z in (4.72, 5.5):
        wall.flat(0, 6.6, z, z + .1, JOINT)
    flower(m, wall, .9, 4.15)
    sign(wall, 1.5, 3.82)

    # The shopfront: glass in three parts, the door in the middle one, and the clothes that hang in it.
    for a, b, low in ((.45, 2.35, .45), (2.5, 4.45, .1), (4.6, 6.3, .45)):
        wall.flat(a, b, low, 2.65, GLASS, 2)
    for a, n, low, high in ((.6, 5, .75, 1.6), (2.6, 2, .7, 1.6), (4.7, 5, .6, 1.5), (.75, 5, 1.85, 2.5), (2.6, 6, 2, 2.5), (4.7, 5, 1.85, 2.5)):
        for k in range(n):
            wall.flat(a + k * .3, a + k * .3 + .22, low + .1 * (k % 2), high, CLOTHES[(k * 3 + int(a * 10)) % 8], 3)
