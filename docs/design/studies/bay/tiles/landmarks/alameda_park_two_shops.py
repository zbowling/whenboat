"""Two shops by the alley: a gym with a tall black front, and a brown brick arcade and mini market.
Known by: the black upper front with its box sign; cream piers and gold ring in the window; the lower brown brick
front with a tan cap; the gold-framed HIGH SCORES sign and black awning; yellow MARKET letters; colored window lights.
The back and the right end aren't in any photo and stay plain."""
PLACE = (-122.242248, 37.764521)
TURN = 236.3
SITE = [(10.8, 13.6), (10.8, -13.6), (-10.8, -13.6), (-10.8, 13.6)]
MACHINES = [(3.6, 7.3, 6.0, 1.8, 5.1, 6.2), (2.2, 5.1, 1.4, 1.4, 5.1, 6.5), (-4.4, 8.2, 4.2, 4.4, 6.2, 8.1)]
OUTLINE = [(9.3, 12.1), (-9.3, 12.1), (-9.3, -12.1), (9.3, -12.1)]

F, L, R, MID = -12.1, -9.3, 9.3, -.8
BLACK, BRICK, SIDE, CREAM, TAN = "2f2d30", "86584a", "8f6553", "d9cdbb", "cbb9a2"
GLASS, DARK, BASE, METAL = "19455e", "2c333b", "343033", "c4c6c6"
GOLD, YELLOW, GREEN, BLUE, RED = "dda93c", "edd340", "62c46c", "5b6cd6", "c8643c"

# letters as strokes in a box 1 wide and 1 tall
LETTERS = {
    "A": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, .45, 1, .45)],
    "C": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
    "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)],
    "F": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5)],
    "G": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .45), (.5, .45, 1, .45)],
    "H": [(0, 0, 0, 1), (1, 0, 1, 1), (0, .5, 1, .5)],
    "I": [(.5, 0, .5, 1)],
    "K": [(0, 0, 0, 1), (.15, .5, 1, 1), (.15, .5, 1, 0)],
    "M": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, .5, .3), (.5, .3, 1, 1)],
    "N": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 0)],
    "O": [(0, 0, 0, 1), (1, 0, 1, 1), (0, 1, 1, 1), (0, 0, 1, 0)],
    "R": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, 1, .5), (1, .5, 1, 1), (.4, .5, 1, 0)],
    "S": [(0, 1, 1, 1), (0, .5, 1, .5), (0, 0, 1, 0), (0, .5, 0, 1), (1, 0, 1, .5)],
    "T": [(.5, 0, .5, 1), (0, 1, 1, 1)],
}


def draw(m, plain):
    # bodies: the gym is taller, with a black front wall standing above its brick side walls
    m.prism([(L, F + .5), (MID, F + .5), (MID, 12.1), (L, 12.1)], -1, 6.2, SIDE, "b5adab")
    m.prism([(L, F), (MID, F), (MID, F + .5), (L, F + .5)], -1, 6.7, BLACK)
    m.prism([(MID, F), (R, F), (R, 12.1), (MID, 12.1)], -1, 5.15, BRICK, "b5adab")

    def front(x0, x1, z0, z1, color, out):
        m.panel((x0, F), (x1, F), z0, z1, color, out)

    front(MID, R, 4.85, 5.15, TAN, .15)
    front(L, L + .45, 0, 2.9, BRICK, .15)
    for x0, x1 in ((-8.85, -7.9), (-6.4, -6.0), (-3.95, -2.95), (-1.35, MID)):
        front(x0, x1, 0, 3.7, CREAM, .15)
        front(x0, x1, 0, .45, BASE, .3)
    if plain:
        front(-7.9, -1.35, .3, 3.6, GLASS, .15)
        front(.8, 3.2, 3.2, 4.6, GOLD, .15)
        front(5.4, 8.6, 3.3, 4.5, YELLOW, .15)
        front(-.4, 8.6, .2, 2.5, GLASS, .15)
        return

    def stroke(origin, along, out, p, q, t, color):
        """A stroke on an upright plane: `along` runs left to right as seen, `out` toward the viewer."""
        du, dz = q[0] - p[0], q[1] - p[1]
        n = (du * du + dz * dz) ** .5
        du, dz = du / n, dz / n
        a, b = (p[0] - du * t / 2, p[1] - dz * t / 2), (q[0] + du * t / 2, q[1] + dz * t / 2)
        h = (-dz * t / 2, du * t / 2)
        pts = [(a[0] - h[0], a[1] - h[1]), (b[0] - h[0], b[1] - h[1]), (b[0] + h[0], b[1] + h[1]), (a[0] + h[0], a[1] + h[1])]
        m.face([(origin[0] + along[0] * u + out[0], origin[1] + along[1] * u + out[1], z) for u, z in pts], color)

    def word(text, origin, along, out, z, wide, tall, gap, t, color):
        u = 0
        for c in text:
            for a, b, d, e in LETTERS[c]:
                slanted = a != d and b != e
                stroke(origin, along, out, (u + a * wide, z + b * tall), (u + d * wide, z + e * tall), max(t, .15) if slanted else t, color)
            u += wide + gap

    def on_front(text, middle, z, wide, tall, gap, t, color, out):
        width = len(text) * (wide + gap) - gap
        word(text, (middle - width / 2, F), (1, 0), (0, -out), z, wide, tall, gap, t, color)

    def ring(x, z, r, t, color, out):
        import math
        p = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(20, 341, 40)]
        for a, b in zip(p, p[1:]):
            stroke((x, F), (1, 0), (0, -out), (a[0], z + a[1]), (b[0], z + b[1]), t, color)
        stroke((x, F), (1, 0), (0, -out), (0, z), (r, z), t, color)

    # gym: transoms, glass doors and two windows
    for x0, x1 in ((-7.9, -6.4), (-6.0, -3.95), (-2.95, -1.35)):
        front(x0, x1, 2.65, 3.65, DARK, .15)
    front(-7.9, -6.4, 0, 2.55, METAL, .15)
    for x0, x1 in ((-7.75, -7.22), (-7.08, -6.55)):
        front(x0, x1, .35, 2.4, GLASS, .3)
    for x0, x1, z in ((-6.0, -3.95, .55), (-2.95, -1.35, .7)):
        front(x0, x1, 0, 2.55, METAL, .15)
        front(x0 + .1, x1 - .1, z, 2.42, GLASS, .3)
    ring(-4.97, 1.5, .62, .15, GOLD, .45)
    ring(-7.48, 1.6, .2, .09, GOLD, .45)

    # box sign standing out from the black front, read from both sides
    m.box(-5.2, F - .6, .3, 1.15, 5.8, 7.05, "e4e4e0")
    word("NFC", (-5.35, F - .15), (0, -1), (-.15, 0), 6.2, .24, .45, .09, .09, "33343a")
    word("NFC", (-5.05, F - 1.05), (0, 1), (.15, 0), 6.2, .24, .45, .09, .09, "33343a")

    # arcade sign
    front(.45, 3.55, 3.15, 4.75, GOLD, .15)
    front(.57, 3.43, 3.27, 4.63, "33483c", .3)
    on_front("HIGH", 2.0, 4.05, .34, .46, .22, .11, YELLOW, .45)
    on_front("SCORES", 2.0, 3.37, .28, .46, .19, .1, "e98b3e", .45)

    # market letters, its main words
    on_front("MINI", 7.0, 4.16, .42, .5, .22, .12, YELLOW, .15)
    on_front("MARKET", 7.0, 3.36, .42, .52, .18, .11, YELLOW, .15)

    # black awning over the arcade
    x0, x1 = -.6, 4.9
    m.face([(x0, F - 1, 2.6), (x1, F - 1, 2.6), (x1, F, 3.05), (x0, F, 3.05)], BASE)
    m.face([(x0, F - 1, 2.38), (x1, F - 1, 2.38), (x1, F - 1, 2.6), (x0, F - 1, 2.6)], BASE)
    m.face([(x0, F, 2.38), (x0, F - 1, 2.38), (x0, F - 1, 2.6), (x0, F, 3.05)], BASE)
    m.face([(x1, F - 1, 2.38), (x1, F, 2.38), (x1, F, 3.05), (x1, F - 1, 2.6)], BASE)
    m.face([(x0, F, 2.38), (x1, F, 2.38), (x1, F - 1, 2.38), (x0, F - 1, 2.38)], BASE)

    # arcade door and window with its blue lights
    front(-.4, .65, 0, 2.4, DARK, .15)
    front(.75, 4.1, 0, 2.25, BASE, .15)
    front(.8, 4.05, .25, 2.15, BLUE, .3)
    front(.95, 3.9, .4, 2.0, "243440", .45)
    front(1.85, 3.0, 1.15, 1.8, GOLD, .6)
    front(1.97, 2.88, 1.25, 1.7, "33483c", .75)
    for z in (.62, .88):
        front(1.75, 3.1, z, z + .13, GREEN, .6)

    # market door and windows with green lights
    front(4.9, 8.7, 0, 2.75, BASE, .15)
    for x0, x1, z in ((5.05, 6.0, .1), (6.15, 8.55, .55)):
        front(x0, x1, z, 2.2, GREEN, .3)
        front(x0 + .12, x1 - .12, z + .12, 2.08, GLASS, .45)
    front(5.05, 8.55, 2.3, 2.7, GLASS, .3)
    front(MID, -.45, 0, .45, BASE, .15)
    front(4.15, 4.85, 0, .4, BASE, .3)
    front(8.7, R, 0, .4, BASE, .15)

    # alley side: tan cap, a cream lintel and windows behind the vines
    def side(y0, y1, z0, z1, color, out):
        m.panel((L, y1), (L, y0), z0, z1, color, out)

    side(F + .5, 12.1, 5.95, 6.2, TAN, .15)
    side(F + .2, -3, 3.2, 3.6, CREAM, .15)
    for y in (-11, -8.4, -5.8):
        side(y, y + 1.9, .9, 3.0, DARK, .15)
    # the gym's right side above the arcade
    m.panel((MID, F + .5), (MID, 12.1), 5.95, 6.2, TAN, .15)
