"""Mommy's Trading Post: a narrow two-storey shop in an attached row, with its front on Park Street at -y. What it is known by:
the wide teal awning over the whole shop front, with two giraffes and the name; the tall light green top with a rust band along its edge;
the dark green frame around a set-back upper floor of pale siding, with two windows under round black awnings; and slate piers at the street."""
import math
from landmarks.kit import GLASS, Wall

PLACE = (-122.241961, 37.764809)
TURN = 236.5
SITE = [(-5.2, -17.8), (-5.5, 17.7), (5.5, 17.7), (5.5, -17.6)]
MACHINES = [(1.7, -12.9, 1.2, 2.2, 8.8, 10.8)]
MACHINES: list = [(2.1, 4.7, .7, 2.2, 8.7, 9.7)]  # the tall one behind the front isn't in the photo
OUTLINE = [(-3.84, -16.2), (4.05, -16.2), (4.05, 16.3), (-3.84, 16.3)]

W, E, FRONT, BACK = -3.84, 4.05, -16.2, 16.3
DEEP = .6  # how far the shop and the upper floor stand behind the frame
TOP = 9.15
RUST, GREEN, FRAME, LOW, SLATE = "96685a", "84a374", "55796c", "2f5f4d", "525a64"
TEAL, VALANCE, WHITE, NAVY = "43a596", "33897d", "f0efe6", "35506e"
SIDING, SILL, BRICK, BLACK, DARK, DOOR = "c6c0b2", "ddd7c9", "b9967a", "3c4145", "4d4a47", "6b4a3e"
SIDE, ROOF = "c9c5b6", "eadfdf"
A, B, OUT, FOOT, HEAD = .4, 7.3, 1.25, 2.87, 4.8  # the awning's ends, depth, and the foot and head of its slope

LETTERS = {  # strokes, x and height from 0 to 1
    "M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, .5, .45), (.5, .45, 1, 1)], "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
    "Y": [(0, 1, .5, .5), (1, 1, .5, .5), (.5, .5, .5, 0)], "'": [(0, .7, 0, 1)],
    "S": [(1, 1, 0, 1), (0, 1, 0, .5), (0, .5, 1, .5), (1, .5, 1, 0), (1, 0, 0, 0)]}


def rounded(m, w, x0, x1, low, high, out, color):
    """A black awning with a round back."""
    turns = [math.pi / 2 * k / 3 for k in range(4)]
    side = [(.1 + (out - .1) * math.cos(t), low + .22 + (high - low - .22) * math.sin(t)) for t in turns]
    side = [(out, low)] + side
    for (o0, z0), (o1, z1) in zip(side, side[1:]):
        m.face([w.at(x0, z0, o0), w.at(x1, z0, o0), w.at(x1, z1, o1), w.at(x0, z1, o1)], color)
    m.face([w.at(x0, low, .1)] + [w.at(x0, z, o) for o, z in side], color)
    m.face(([w.at(x1, low, .1)] + [w.at(x1, z, o) for o, z in side])[::-1], color)
    m.face([w.at(x0, low, .1), w.at(x1, low, .1), w.at(x1, low, out), w.at(x0, low, out)], color)


def stroke(m, w, a, b, color, thick=.16):
    """A bar painted on the awning's slope, from a to b: metres along the wall and up the slope."""
    long = math.dist((OUT, FOOT), (0, HEAD))
    back, up = OUT / long, (HEAD - FOOT) / long
    n = math.dist(a, b)
    u, v = (b[0] - a[0]) / n * thick / 2, (b[1] - a[1]) / n * thick / 2
    ring = ((a[0] - u + v, a[1] - v - u), (b[0] + u + v, b[1] + v - u), (b[0] + u - v, b[1] + v + u), (a[0] - u - v, a[1] - v + u))
    m.face([w.at(s, FOOT + t * up + .16 * back, OUT - t * back + .16 * up) for s, t in ring], color)


def giraffe(m, w, x, foot, size, color):
    for a, b, thick in (((0, 0), (.06, .62), .16), ((.5, 0), (.48, .62), .16), ((0, .62), (.5, .66), .24), ((.44, .68), (.66, 1.45), .18),
                        ((.62, 1.46), (.92, 1.36), .17)):
        stroke(m, w, (x + a[0] * size, foot + a[1] * size), (x + b[0] * size, foot + b[1] * size), color, thick)


def name(m, w, x, foot):
    """The first word of the sign, larger than it is so that it holds together."""
    for c in "MOMMY'S":
        wide = .1 if c == "'" else .44
        for a, b, d, e in LETTERS[c]:
            stroke(m, w, (x + a * wide, foot + b * .66), (x + d * wide, foot + e * .66), WHITE)
        x += wide + .22


def draw(m, plain):
    # The two-storey part under a low ridge, then the two lower steps at the back. No photo shows the sides or the back, so they stay plain.
    x, wide, face = (W + E) / 2, E - W, FRONT + DEEP
    m.gable(x, (face + 7.4) / 2, wide, 7.4 - face, -1, 8.55, 8.95, SIDE, ROOF, over=0)
    m.box(x, 8.5, wide, 2.6, -1, 7.5, SIDE, ROOF)
    m.box(x, (9.6 + BACK) / 2, wide, BACK - 9.6, -1, 5.4, SIDE, ROOF)

    # The frame: piers and a beam, with the light green top a little behind them.
    left, right, beam = .52, 7.27, 6.9
    w, deep = Wall(m, (W, face), (E, face)), DEEP - .06
    frame = Wall(m, (W, face - .06), (E, face - .06))
    for a, b in ((0, left), (right, w.long)):
        for low, high, color in ((-1, 2.4, SLATE), (2.4, 3.7, LOW), (3.7, beam, FRAME)):
            frame.block(a, b, low, high, deep, color)
    frame.block(0, w.long, beam, 7.55, deep, FRAME, SILL)
    frame.block(0, w.long, 7.55, 8.68, deep - .15, GREEN)
    frame.block(0, w.long, 8.68, TOP, deep - .15, RUST, SILL)

    # The upper floor.
    w.flat(left, right, 4.6, beam, SIDING)
    w.block(left, right, 4.55, 4.86, DEEP - .1, SILL)
    for a, b in ((1.2, 2.9), (4.95, 6.65)):
        if not plain:
            w.flat(a - .1, b + .1, 4.9, 6.2, DARK, 2)
        w.flat(a, b, 5, 6.1, GLASS, 3)
        rounded(m, w, a - .2, b + .2, 5.72, 6.75, 1.05, BLACK)

    # The shop: a brick wall with the stairs' door, the wide window, the shop's door and a narrow window.
    w.flat(left, right, -1, 2.9, BRICK)
    if plain:
        w.flat(2.7, 7.15, .3, 2.25, GLASS, 2)
    else:
        w.flat(left, right, 2.28, 2.5, SILL, 2)
        w.flat(.76, 1.58, -.2, 2.05, DOOR, 2)
        w.flat(2.6, 5.76, .22, 2.28, SILL, 2)
        w.flat(2.72, 5.64, .34, 2.2, GLASS, 3)
        w.flat(5.84, 6.68, -.2, 2.2, SILL, 2)
        w.flat(5.98, 6.54, .1, 2.02, GLASS, 3)
        w.flat(6.7, 7.25, .7, 2.28, SILL, 2)
        w.flat(6.84, 7.16, .82, 2.2, GLASS, 3)

    # The teal awning.
    f = Wall(m, (W, FRONT), (E, FRONT))
    f.block(A, B, 2.55, FOOT, OUT, VALANCE)
    f.awning({"color": TEAL, "out": OUT}, A, B, FOOT, HEAD, plain)
    if not plain:
        giraffe(m, f, .95, .32, .8, WHITE)
        giraffe(m, f, 1.6, .32, 1.08, NAVY)
        name(m, f, 2.8, .75)
