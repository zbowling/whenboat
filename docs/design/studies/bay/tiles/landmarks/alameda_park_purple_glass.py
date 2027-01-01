"""Row of shops with purple glass: Rocket Reuse and Lauren's Closet.

Known by: the long purple transom with white glazing bars over Rocket Reuse, its black sign band; Lauren's Closet's two black
awnings; cream walls with black-framed pilasters and stripe; the bracketed cornice and parapet. One low storey.
The sides and back show in no photo beyond the front corner by the alley, so they stay plain.
"""
PLACE = (-122.242068, 37.764696)
TURN = 236.4
SITE = [(-13.2, -17.2), (-13.2, 17.2), (13.0, 17.2), (13.2, -17.1)]
MACHINES = [(7.2, -3.0, 2.1, 2.2, 6.0, 6.6), (-1.6, 3.7, 0.7, 2.6, 6.0, 6.8), (-1.7, -1.1, 0.7, 2.9, 6.0, 6.6), (-6.8, 3.2, 1.7, 1.8, 6.0, 6.6), (-7.0, -5.6, 2.2, 2.5, 6.0, 6.8), (-6.9, -11.6, 1.0, 1.5, 6.0, 6.6)]
OUTLINE = [(-11.6, -14.3), (11.5, -14.3), (11.5, 15.7), (-11.6, 15.7)]

F = -14.3  # the front wall
CREAM, DARK, ROOF = "d9d3b8", "2f3534", "eaeae6"
GLASS, PURPLE, BARS = "19394e", "805870", "ddd5d2"
AWNING, LETTER, TEAL = "2b3134", "eeeae0", "62b4ae"

# letters from level and upright bars: (left, bottom, right, top) in a box one wide and one high; None is a bar's width
BARS_OF = {
    "L": "l b", "T": "t m|", "E": "l t m b", "C": "l t b", "O": "l r t b", "U": "l r b", "A": "l r t m",
    "R": "l t m ru r|", "S": "t m b lu rd", "K": "l k0 k1 k2 k3 k4", "N": "l r n1 n2", "'": "q",
}


def word(m, text, x0, z, w, h, gap, y):
    s = .12
    tx, tz = s / w, s / h
    shapes = {
        "l": (0, 0, tx, 1), "r": (1 - tx, 0, 1, 1), "t": (0, 1 - tz, 1, 1), "b": (0, 0, 1, tz),
        "m": (0, .5 - tz / 2, 1, .5 + tz / 2), "m|": (.5 - tx / 2, 0, .5 + tx / 2, 1), "ru": (1 - tx, .5, 1, 1),
        "r|": (1 - tx * 1.4, 0, 1 - tx * .4, .5), "lu": (0, .5, tx, 1), "rd": (1 - tx, 0, 1, .5),
        "m2": (0, .5 - tz / 2, .75, .5 + tz / 2), "ku": (1 - tx, .55, 1, 1), "kd": (1 - tx, 0, 1, .45),
        "k0": (0, .4, .55, .6), "k1": (.4, .55, .75, .75), "k2": (.65, .7, 1, 1), "k3": (.4, .25, .75, .45), "k4": (.65, 0, 1, .3),
        "n1": (tx, .5, .5 + tx / 2, .8), "n2": (.5 - tx / 2, .2, 1 - tx, .5), "q": (.2, .65, .2 + tx, 1),
    }
    for c in text:
        for k in BARS_OF.get(c, "").split():
            a, b, d, e = shapes[k]
            m.panel((x0 + a * w, y), (x0 + d * w, y), z + b * h, z + e * h, LETTER, out=0)
        x0 += (w * .45 if c in " '" else w) + gap


def draw(m, plain):
    def wall(x0, x1, z0, z1, color, out):
        m.panel((x0, F), (x1, F), z0, z1, color, out=out)

    m.prism(OUTLINE, -1, 6.0, CREAM, ROOF)
    m.box(0, F + .25, 23.0, .5, 6.0, 6.45, CREAM)  # parapet
    m.box(0, F - .1, 23.1, .5, 5.5, 5.95, CREAM, "c9c3aa")  # cornice
    wall(-11.6, 11.5, 4.6, 4.8, DARK, .15)

    awnings = ((-.85, 4.2), (4.35, 11.2))
    for x0, x1 in awnings:
        low, high = F - .95, F - .15
        m.face([(x0, low, 3.0), (x1, low, 3.0), (x1, high, 3.6), (x0, high, 3.6)], AWNING)
        m.face([(x0, low, 2.3), (x1, low, 2.3), (x1, low, 3.0), (x0, low, 3.0)], AWNING)
        for x, order in ((x0, -1), (x1, 1)):
            side = [(x, low, 2.3), (x, high, 2.3), (x, high, 3.6), (x, low, 3.0)]
            m.face(side if order > 0 else side[::-1], AWNING)
    # the purple transom and the sign band under it
    wall(-10.55, -1.6, 3.15, 4.4, PURPLE, .15)
    wall(-11.0, -.9, 2.45, 3.15, AWNING, .3)
    if plain:
        return

    # cornice: brackets below it and small crests on it
    for i in range(34):
        x = -11.2 + i * .68
        wall(x, x + .28, 5.3, 5.5, CREAM, .3)
    wall(-11.6, 11.5, 5.35, 5.5, "77796a", .15)
    for i in range(24):
        m.box(-11.0 + i * .96, F - .2, .22, .15, 5.95, 6.15, CREAM)
    m.box(0, F + .1, 23.1, .5, 6.45, 6.55, "c9c3aa")

    # pilasters
    for x0, x1 in ((-11.45, -10.6), (-1.6, -.85), (10.55, 11.45)):
        wall(x0, x1, 0, 4.6, DARK, .15)
        wall(x0 + .15, x1 - .15, 3.25 if x0 < 10 else 2.4, 4.15, CREAM, .3)
        if x0 < 10:
            wall(x0 + .15, x1 - .15, .75, 2.25, "454c4a", .3)
        wall(x0, x1, 4.8, 5.15, DARK, .15)
        wall(x0 + .22, x1 - .22, 4.9, 5.05, CREAM, .3)
        wall(x0 + .12, x1 - .12, 4.3, 4.55, CREAM, .3)

    # white glazing bars, with crosses along the top
    n = 18
    step = 8.95 / n
    for i in range(n + 1):
        x = -10.55 + i * step
        wall(x - .04, x + .04, 3.15, 4.4, BARS, .3)
    for z in (3.94, 4.34):
        wall(-10.55, -1.6, z, z + .08, BARS, .45)
    for i in range(n):
        x = -10.55 + i * step
        for a, b in ((4.0, 4.34), (4.34, 4.0)):
            m.face([(x, F - .45, a - .04), (x + step, F - .45, b - .04), (x + step, F - .45, b + .04), (x, F - .45, a + .04)], BARS)

    # shop fronts: black bulkhead, windows, doors
    wall(-10.6, -1.6, 0, .6, DARK, .15)
    wall(-.85, 10.55, 0, .6, DARK, .15)
    wall(-10.6, -1.6, 2.3, 2.45, DARK, .15)
    for x0, x1, k in ((-10.4, -8.85, 2), (-6.95, -1.75, 4), (-.6, 2.7, 2), (4.4, 6.9, 2), (8.15, 10.35, 2)):
        wall(x0, x1, .62, 2.35, GLASS, .3)
        for i in range(k + 1):
            x = x0 + i * (x1 - x0) / k
            wall(x - .05, x + .05, .62, 2.35, "c4c0b0", .45)
        wall(x0, x1, .58, .68, "c4c0b0", .45)
    wall(-8.8, -7.0, 0, 2.35, "6a4e3a", .3)  # Rocket's open doorway
    m.box(-8.05, F - .55, .15, .15, 0, 2.45, TEAL)
    for x0, x1 in ((2.85, 4.0), (6.95, 8.05)):
        wall(x0, x1, 0, 2.35, "d8d2bc", .3)
        wall(x0 + .16, x1 - .16, .3, 2.15, GLASS, .45)

    word(m, "ROCKET REUSE", -9.3, 2.52, .45, .55, .14, F - .55)
    for x0, x1 in ((-10.8, -9.7), (-2.4, -1.1)):  # the smaller words either side
        for i in range(int((x1 - x0) / .28)):
            wall(x0 + i * .28, x0 + i * .28 + .16, 2.65, 2.9, LETTER, .5)
    # both awnings read "Lauren's Closet"; one word on each keeps the letters big enough to read
    for (x0, x1), text, n, marks in zip(awnings, ("LAUREN'S", "CLOSET"), (7, 6), (1, 0)):
        width = n * (.46 + .14) + marks * (.46 * .45 + .14) - .14
        word(m, text, (x0 + x1 - width) / 2, 2.38, .46, .55, .14, F - 1.2)
    for x0, x1 in awnings:
        for x in (x0, x1 - .12):  # the white stripes at the ends
            m.face([(x, F - 1.15, 3.0), (x + .12, F - 1.15, 3.0), (x + .12, F - .3, 3.6), (x, F - .3, 3.6)], LETTER)

    # the corner by the alley: the cornice and stripes turn it
    m.box(11.6, F + .8, .3, 2.0, 5.5, 5.95, CREAM)
    a, b = (11.5, F), (11.5, F + 1.6)
    m.panel(a, b, 0, 4.6, DARK, out=.15)
    m.panel((11.5, F + .35), (11.5, F + 1.25), 2.4, 4.15, CREAM, out=.3)
    m.panel(a, b, 4.8, 5.4, DARK, out=.15)
