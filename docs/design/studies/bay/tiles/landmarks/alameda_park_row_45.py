"""Red storefront on Park Street: a low building with one wide front.

Known by: 1. the plain red wall over the shops; 2. the dark awning across the whole front, with closed ends; 3. the cream coping, one
step higher in the middle; 4. the long empty cream frame under that step; 5. the yellow tiles at the right-hand shop window.
The front is at -y. No photo shows the back."""
from landmarks.kit import Wall

PLACE = (-122.243411, 37.763969)
TURN = 61.9
SITE = [(9.1, -17.5), (-9.1, -16.3), (-9.1, 16.8), (9.1, 16.8)]
MACHINES = [(0.2, -9.2, 1.6, 1.6, 6.7, 7.7), (0.3, 0.1, 1.8, 1.8, 6.7, 7.5), (2.0, 1.8, 0.9, 1.1, 6.7, 7.7), (1.7, 8.6, 4.3, 2.4, 6.7, 8.0)]
OUTLINE = [(7.6, -15.3), (7.6, 15.3), (-7.6, 15.3), (-7.6, -14.3)]
SLANT = (-.066, -14.8, 15.3)

RED, CREAM, AWNING, LIP = "ab4a42", "dcc9aa", "4b3137", "5b3d43"
SIDE, ROOF = "a8655a", "bfbfbf"  # only the first 2 m of the left side can be seen in a photo
YELLOW, DARK, GLASS, LETTERS = "d2a440", "3d3a3b", "19394e", "95807c"

W, E, F, B = -7.6, 7.6, -14.8, 15.3
LONG = E - W
STEP = (3.57, 11.7)  # the higher middle of the parapet, in metres from the left end
ENTRY = (4.85, 13)  # the open entry between the two shop windows
DEEP = 1.6  # how far the entry goes in is a guess


def paint(wall, x0, x1, z0, z1, color, layer=1):
    """A flat part on a wall. The slant takes a little off the distance between layers, so they stand 17 cm apart."""
    wall.flat(x0, x1, z0, z1, color, out=.17 * layer)


def parapet(m, x0, x1, low, high):
    """Red wall with a cream coping, x0 to x1 from the left end."""
    x, wide = W + (x0 + x1) / 2, x1 - x0
    m.box(x, F + .25, wide, .5, low, high - .18, RED)
    m.box(x, F + .2, wide, .7, high - .18, high, CREAM)


def awning(m, front):
    a, b, out, top, edge, low = .05, LONG - .05, 1.5, 4.5, 2.58, 2.32
    p = front.at
    m.face([p(a, edge, out), p(b, edge, out), p(b, top, .02), p(a, top, .02)], AWNING)
    m.face([p(a, low, out), p(b, low, out), p(b, edge, out), p(a, edge, out)], LIP)
    m.face([p(a, low, .02), p(b, low, .02), p(b, low, out), p(a, low, out)], AWNING)
    m.face([p(a, low, .02), p(a, low, out), p(a, edge, out), p(a, top, .02)], AWNING)
    m.face([p(b, low, out), p(b, low, .02), p(b, top, .02), p(b, edge, out)], AWNING)


def shops(m, front, plain):
    # The nail shop's window on the left, over a red foot.
    paint(front, .3, 4.7, .45, 2.5, CREAM)
    paint(front, .45, 4.55, .6, 2.5, GLASS, 2)
    # The small window on the right, set in yellow tiles.
    paint(front, 13.05, LONG - .05, 0, 2.5, YELLOW)
    paint(front, 13.15, 14.7, .5, 2.5, DARK, 2)
    paint(front, 13.3, 14.55, .65, 2.5, GLASS, 3)
    a, b = W + ENTRY[0], W + ENTRY[1]
    back = Wall(m, (a, F + DEEP), (b, F + DEEP))
    paint(back, 0, back.long, 0, 2.85, DARK)
    if plain:
        paint(back, .2, back.long - .2, .3, 2.7, GLASS, 2)
        return
    for x in (1.9, 3.2):
        paint(front, x - .08, x + .08, .6, 2.5, DARK, 3)
    n = 6
    for k in range(n):
        door = k in (1, 4)
        x = back.long * k / n
        paint(back, x + .1, x + back.long / n - .1, .12 if door else .4, 2.7, GLASS, 2)
    for side, left in ((Wall(m, (a, F), (a, F + DEEP)), .2), (Wall(m, (b, F + DEEP), (b, F)), .5)):
        paint(side, left, left + .9, .5, 2.7, GLASS)
    # "The Nail Shop" on the awning's edge: its letters are too small to draw.
    front.flat(1, 2.9, 2.37, 2.53, LETTERS, out=1.68)


def draw(m, plain):
    a, b = W + ENTRY[0], W + ENTRY[1]
    m.prism([(W, F), (a, F), (a, F + DEEP), (W, F + DEEP)], -1, 2.9, RED)
    m.prism([(b, F), (E, F), (E, F + DEEP), (b, F + DEEP)], -1, 2.9, RED)
    m.prism([(W, F + DEEP), (E, F + DEEP), (E, B), (W, B)], -1, 2.9, SIDE)
    m.face([(a, F, 2.9), (a, F + DEEP, 2.9), (b, F + DEEP, 2.9), (b, F, 2.9)], DARK)
    m.prism([(W, F + .5), (E, F + .5), (E, B), (W, B)], 2.9, 6.7, SIDE, ROOF)
    parapet(m, 0, STEP[0], 2.9, 7.03)
    parapet(m, *STEP, 2.9, 7.28)
    parapet(m, STEP[1], LONG, 2.9, 7.03)
    m.box(W + .35, F + .2, .7, .7, 7.03, 7.14, CREAM)

    front = Wall(m, (W, F), (E, F))
    x0, x1, z0, z1, t = 4.05, 11.3, 5.95, 6.76, .16
    for bar in ((x0, x1, z0, z0 + t), (x0, x1, z1 - t, z1), (x0, x0 + t, z0 + t, z1 - t), (x1 - t, x1, z0 + t, z1 - t)):
        paint(front, *bar, CREAM)
    awning(m, front)
    shops(m, front, plain)
