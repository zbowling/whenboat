"""Lola's: a narrow shop in an attached row, with its front on Park Street at -y. What it is known by:
1. a black sign band right across the front with the name in green;
2. a strip of glass blocks under it, between black end strips;
3. a black awning over the shop windows;
4. an orange base and piers, with the door set back between slanted panes;
5. a plain cream parapet with a thin cap above it all.
The scan has a low gable roof behind the parapet and a lower flat part at the back. No photo shows the back, so it stays plain."""
from landmarks.kit import Wall

PLACE = (-122.242665, 37.764876)
TURN = 61.1
SITE = [(-4.7, 17.8), (4.7, 17.8), (4.7, -17.9), (-4.7, -17.0)]
MACHINES = [(-0.2, 6.0, 1.3, 2.9, 4.2, 4.9), (1.0, 3.6, 1.0, 2.0, 4.2, 5.0)]
OUTLINE = [(-3.2, 16.3), (-3.2, -15.6), (3.2, -16.3), (3.2, 16.3)]
SLANT = (-.109, -15.95, 16.3)

CREAM, CAP, ROOF, BACK = "ddd6c8", "c9c2b4", "d4caca", "cfc8bb"
BLACK, CLOTH, GREEN, WHITE = "2c322f", "26332e", "3cab66", "ece9e0"
ORANGE, BLOCKS, JOINT, GLASS = "dcab7d", "8ea5a3", "c3cfcb", "19394e"

W, E, F, N = -3.2, 3.2, -15.95, 16.3
TOP, SPLIT, MID = 6.7, 2.6, 0  # the parapet, the head of the door's recess, and where the gable roof ends
RECESS = [(2.1, 0), (2.5, 1.3), (3.75, 1.3), (4.3, 0)]  # metres along the front, and back from it

LETTERS = {  # bars: left, right, low, high, in metres
    "L": (.44, [(0, .15, 0, .68), (.15, .44, 0, .15)]),
    "O": (.46, [(0, .15, 0, .68), (.31, .46, 0, .68), (.15, .31, 0, .15), (.15, .31, .53, .68)]),
    "A": (.46, [(0, .15, 0, .68), (.31, .46, 0, .68), (.15, .31, .2, .35), (.15, .31, .53, .68)]),
    "'": (.15, [(0, .15, .44, .68)]),
    "S": (.46, [(0, .46, 0, .15), (.31, .46, .15, .265), (0, .46, .265, .415), (0, .15, .415, .53), (0, .46, .53, .68)])}


def awning(m, wall, x0, x1):
    """A sloped cloth with an upright edge, closed at its ends."""
    edge = [(.02, 2.12), (1, 2.12), (1, 2.4), (.02, 2.95)]
    a, b = ([wall.at(x, z, out) for out, z in edge] for x in (x0, x1))
    for i, j in ((1, 2), (2, 3), (0, 1)):
        m.face([a[i], b[i], b[j], a[j]], CLOTH)
    m.face(a[::-1], CLOTH)
    m.face(b, CLOTH)


def sign(wall, x, z):
    for c in "LOLA'S":
        wide, bars = LETTERS[c]
        for x0, x1, z0, z1 in bars:
            wall.flat(x + x0, x + x1, z + z0, z + z1, GREEN, out=.47)
        x += wide + .14


def panes(wall, x0, x1):
    """A shop window over its orange base and black sill."""
    for z0, z1, color in ((-.3, .74, ORANGE), (.74, .88, BLACK), (.88, 2.55, GLASS)):
        wall.flat(x0, x1, z0, z1, color, 1.2)


def draw(m, plain):
    wall = Wall(m, (W, F), (E, F))
    # The walls below the awning, with the door's recess, then the parapet, the gable roof and the back.
    notch = [] if plain else [(W + x, F + y) for x, y in RECESS]
    m.prism([(W, F), *notch, (E, F), (E, MID), (W, MID)], -1, SPLIT, CREAM)
    m.box(0, F + .25, E - W, .5, SPLIT, TOP, CREAM, CAP)
    m.gable(0, (F + .5 + MID) / 2, E - W, MID - F - .5, SPLIT, 5.25, 6.4, CREAM, ROOF, over=0)
    m.box(0, (MID + N) / 2, E - W, N - MID, -1, 4.2, BACK, ROOF)
    m.box(0, 11.4, E - W, 3.2, 4.2, 5.3, BACK, ROOF)
    wall.block(0, 6.4, 6.48, TOP + .05, .16, CAP)

    wall.block(0, 6.4, 4.24, 5.08, .3, BLACK)
    wall.flat(.5, 5.9, 3.24, 4.1, BLOCKS)
    awning(m, wall, .45, 5.95)
    if plain:
        wall.flat(0, 6.4, 0, .8, ORANGE)
        wall.flat(.46, 5.94, .8, 2.5, GLASS)
        wall.flat(1.8, 4.6, 4.4, 4.9, GREEN, out=.47)
        return
    sign(wall, 1.8, 4.32)
    wall.block(0, 6.4, 4.12, 4.24, .42, WHITE)
    for x0, x1 in ((0, .5), (5.9, 6.4)):
        wall.flat(x0, x1, 2.45, 4.12, BLACK, 1.2)
        wall.flat(x0, x1, -.3, 2.45, ORANGE, 1.2)
    wall.flat(.5, 5.9, 2.6, 3.24, ORANGE)
    # Fewer and larger glass blocks than there are, so that the joints hold together from afar.
    for k in range(1, 10):
        x = .5 + 5.4 * k / 10
        wall.flat(x - .06, x + .06, 3.24, 4.1, JOINT, 2)
    for k in (1, 2):
        z = 3.24 + .86 * k / 3
        wall.flat(.5, 5.9, z - .05, z + .05, JOINT, 2)

    for x0, x1 in ((.5, 2.3), (4.1, 5.9)):  # on past the recess's corners, to meet the panes there
        panes(wall, x0, x1)
    left, back, right = (Wall(m, a, b) for a, b in zip(notch, notch[1:]))
    for side in (left, right):
        panes(side, 0, side.long)
    back.flat(0, back.long, -.3, 2.55, BLACK)
    back.flat(.3, .95, .3, 2.2, GLASS, 2)
