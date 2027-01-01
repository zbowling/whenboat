"""Olive green shop on Park Street, a one-storey storefront between attached neighbors. The front is on Park Street, at -y.

What it is known by:
- a plain olive stucco false front with a flat top, lower than both neighbors
- the blank white sign, about the middle of the front
- two covered shop windows that turn in to a recessed door boarded with plywood
- brown-green tile under the windows, with a brick-colored sill
- behind the false front, a low pitched roof and then a lean-to that falls to the back (from the scan)
The sides are against the neighbors. No photo shows the back, so it stays plain."""
from landmarks.kit import Wall

PLACE = (-122.242852, 37.764579)
TURN = 60.9
SITE = [(-5.1, 12.9), (5.3, 12.9), (5.3, -13.0), (-5.3, -12.3)]
OUTLINE = [(-3.8, 11.4), (-3.8, -10.9), (3.8, -11.4), (3.8, 11.4)]
SLANT = (-.066, -11.15, 11.4)

STUCCO, COPING, TILE, BRICK = "a5a470", "96955f", "7f7a58", "a98069"
COVERED, FRAME, PLY, SIGN, PLASTER = "7a898f", "40433f", "cfbb8c", "e6e6e4", "c8c6be"
SIDE, ROOF = "c9c0b0", "d4bfaa"

W, E, F, N = -3.8, 3.8, -11.15, 11.4
MID = 1.2             # where the pitched roof ends and the lean-to starts
HEAD, TOP = 2.8, 6.5  # the stucco's lower edge and its flat top
LEFT, RIGHT, DEEP = -1.1, 1.05, F + 1  # the recess at the street, and how far in the door is
DOOR = (-.5, .45)


def lean_to(m):
    line = [(MID, 4.5), (2.6, 4.3), (6, 3), (N, 2.4)]
    m.face([(E, MID, -1), (E, N, -1)] + [(E, y, z) for y, z in line[::-1]], SIDE)
    m.face([(W, N, -1), (W, MID, -1)] + [(W, y, z) for y, z in line], SIDE)
    m.face([(E, N, -1), (W, N, -1), (W, N, 2.4), (E, N, 2.4)], SIDE)
    for (a, low), (b, high) in zip(line, line[1:]):
        m.face([(W, a, low), (E, a, low), (E, b, high), (W, b, high)], ROOF)


def draw(m, plain):
    # The shop's lower walls with the recess, the pitched roof over them, and the false front.
    m.prism([(W, F), (LEFT, F), (DOOR[0], DEEP), (DOOR[1], DEEP), (RIGHT, F), (E, F), (E, MID), (W, MID)], -1, HEAD, TILE)
    m.face([(LEFT, F, HEAD), (DOOR[0], DEEP, HEAD), (DOOR[1], DEEP, HEAD), (RIGHT, F, HEAD)], FRAME)
    m.gable(0, (F + .4 + MID) / 2, E - W, MID - F - .4, HEAD, 4.6, 5.75, SIDE, ROOF, over=0)
    m.box(0, F + .2, E - W, .4, HEAD, TOP, STUCCO, COPING)
    lean_to(m)

    front = Wall(m, (W, F), (E, F))
    front.flat(2.08, 5.53, 3.1, 3.9, SIGN)
    door = Wall(m, (DOOR[0], DEEP), (DOOR[1], DEEP))
    door.flat(0, door.long, 0, HEAD - .02, FRAME)
    door.flat(.1, door.long - .1, .25, 2.1, PLY, 2)
    for a, b in ((.4, 2.65), (4.9, 7.2)):
        front.flat(a, b, 1, 2.68, COVERED if plain else FRAME)
        if not plain:
            front.flat(a + .1, b - .1, 1.1, 2.58, COVERED, 2)
    if plain:
        return
    front.block(0, LEFT - W, .74, .96, .15, BRICK)
    front.block(RIGHT - W, E - W, .74, .96, .15, BRICK)
    front.flat(0, .36, 1, 2.75, PLASTER)
    front.block(0, E - W, TOP - .1, TOP + .04, .15, COPING)
    # The windows turn the corner and run in to the door.
    for wall, a, b in ((Wall(m, (LEFT, F), (DOOR[0], DEEP)), 0, .9), (Wall(m, (DOOR[1], DEEP), (RIGHT, F)), .27, 9)):
        wall.flat(a, b, 1, 2.68, COVERED)
        wall.flat(a, b, .74, .96, BRICK)
