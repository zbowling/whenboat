"""Long low row of shop windows on Park Street. What it is known by: a pale fascia with a thin brown cap over a deep brown eave, a striped teal
awning band the whole width under it, tall glass in even bays, a double door under a small golden arch, and a pale vaulted roof that
shows over the front. The front is at -y. No photo shows the sides and the back, so they are plain."""
import math
from landmarks.kit import Wall

PLACE = (-122.238940, 37.768283)
TURN = 236.1
SITE = [(13, -24.1), (-8.9, -24.2), (-8.9, -11.2), (-12.6, -11.2), (-12.6, 25), (13, 25)]
MACHINES = [(-0.4, 12.4, 0.8, 1.1, 7.7, 8.9), (0.6, -14.1, 0.7, 1.8, 7.4, 8.8)]
OUTLINE = [(-7.5, -22.2), (11.5, -22.2), (11.5, 23.5), (-11.1, 23.5), (-11.1, -9.5), (-7.5, -9.5)]

CREAM, BROWN, FRAME, FOOT = "e0d9c2", "8d5b4d", "77534a", "665049"
TEAL, STRIPE, GOLD, DISK, LIT = "5d9f9e", "e2dcb6", "dfb640", "f0cf62", "efe9d6"
GLASS, DOOR, ROOF, VAULT = "19394e", "4c4243", "b5b5b5", "c3c6c8"

DECK, TOP = 5.2, 5.7
STEP = -4  # where the vault widens over the back

# The vault's height across the building, from the scan.
NEAR = [(-7.1, 5.2), (-6, 5.8), (-4.5, 6.4), (-3, 6.85), (-1.5, 7.2), (0, 7.4), (3, 7.4), (4.5, 7.2), (6, 7), (7.5, 6.5), (9, 6), (11.1, 5.2)]
FAR = [(-10.7, 5.2), (-9, 6.2), (-7.4, 6.8), (-5.4, 7.4), (-3, 7.7), (0, 7.8), (3, 7.6), (4.5, 7.4), (6, 7), (7.5, 6.5), (9, 6), (11.1, 5.2)]


def vault(m, across, ends):
    """A curved roof whose ends come down to the deck: `ends` has y and the share of the full height there."""
    rows = [[(x, y, DECK + (z - DECK) * share) for x, z in across] for y, share in ends]
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            m.face([a[k], a[k + 1], b[k + 1], b[k]], VAULT)


def arch(m, wall, x, plain):
    """The golden sign over the door, with a round badge at its top."""
    r, thick, middle, n = 1.69, .32, 3.12 - 1.69, 4 if plain else 10
    turns = [math.radians(134 - 88 * k / n) for k in range(n + 1)]
    spot = lambda t, q, out: wall.at(x + q * math.cos(t), middle + q * math.sin(t), out)
    for a, b in zip(turns, turns[1:]):
        m.face([spot(a, r - thick, .8), spot(b, r - thick, .8), spot(b, r, .8), spot(a, r, .8)], GOLD)
        if not plain:
            m.face([spot(a, r, .8), spot(b, r, .8), spot(b, r, .35), spot(a, r, .35)], GOLD)
            m.face([spot(a, r - thick, .35), spot(b, r - thick, .35), spot(b, r - thick, .8), spot(a, r - thick, .8)], GOLD)
    if not plain:
        m.face([wall.at(x + .26 * math.cos(math.pi * k / 6), 3.05 + .26 * math.sin(math.pi * k / 6), .97) for k in range(12)], DISK)


def draw(m, plain):
    m.prism(OUTLINE, -1, DECK, CREAM, ROOF)
    # The parapet.
    for x, y, wide, deep in ((2, -22, 19, .4), (11.3, .65, .4, 45.7), (.2, 23.3, 22.6, .4), (-10.9, 7, .4, 33), (-9.3, -9.3, 3.6, .4), (-7.3, -15.85, .4, 12.7)):
        m.box(x, y, wide, deep, DECK, TOP, CREAM, BROWN)
    vault(m, NEAR, [(-21.7, 0), (-19.8, .45), (-18, .85), (-16.5, 1), (STEP, 1)])
    vault(m, FAR, [(STEP, 1), (18, 1), (20.5, .55), (23, 0)])
    m.face([(-10.7, STEP, DECK), (11.1, STEP, DECK), *((x, STEP, z) for x, z in FAR[-2:0:-1])], VAULT)
    m.machine(3.2, -14, 1.4, 2, 7.3, 8.7)  # the second of the two that show over the front
    # The flat roof over the passage on the right, which carries the eave on.
    m.box(12.2, -18.15, 1.4, 9.7, 4.2, 4.6, BROWN, ROOF)

    front = Wall(m, (-7.5, -22.2), (11.5, -22.2))
    long = front.long
    front.block(0, long, 4.2, 4.65, .85, BROWN)
    front.block(0, long, 5.55, 5.77, .2, BROWN)
    front.flat(0, long, -.5, 4.2, FRAME)
    door = (2.1, 4.25)
    if plain:
        front.flat(.2, long - .2, .7, 3.25, GLASS, 2)
        front.flat(.1, long - .1, 3.32, 4.18, TEAL, 2)
        arch(m, front, sum(door) / 2, plain)
        return
    # Glass in even bays over a low wall, and a narrow one left of the door.
    edges = [4.4 + (long - .2 - 4.4) * k / 9 for k in range(10)]
    for a, b in [(.2, 1.95)] + list(zip(edges, edges[1:])):
        front.flat(a + .06, b - .06, .7, 3.25, GLASS, 2)
        front.flat(a + .06, b - .06, .1, .58, FOOT, 2)
    # The double door and the glass over it.
    a, b = door
    front.flat(a, b, .05, 2.4, DOOR, 2)
    front.flat(a, b, 2.5, 3.25, GLASS, 2)
    for k in (0, 1):
        s = a + .14 + k * (b - a) / 2
        front.flat(s, s + (b - a) / 2 - .28, .5, 2.22, GLASS, 3)
    for s in (a - .15, b):
        front.block(s, s + .15, -.5, 4.2, .6, BROWN)
    arch(m, front, (a + b) / 2, plain)
    # The awning band, in three lengths parted by the door's posts.
    for a, b in ((.2, door[0] - .2), (door[0] + .05, door[1] - .05), (door[1] + .2, long - .2)):
        front.flat(a, b, 3.32, 4.18, TEAL, 2)
        n = round((b - a) / .42)
        for k in range(n):
            s = a + (k + .3) * (b - a) / n
            front.flat(s, s + .15, 3.32, 4.18, STRIPE, 3)
    for k in (2, 3):  # two lit white boards behind the glass, left without their pictures
        middle = (edges[k] + edges[k + 1]) / 2
        front.flat(middle - .5, middle + .5, 2.1, 3.15, LIT, 3)
