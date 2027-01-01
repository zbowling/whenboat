"""Brick building with arched windows (Toy Safari, Park Street).

Known by: five arched windows between pairs of pilasters; tan brick over cream terracotta; a deep cream cornice;
a long dark band of narrow panes with TOY SAFARI in colored letters; black awnings; a narrow right-hand bay
with a small window and a grey-green door. The back and the side walls are plain."""
PLACE = (-122.242380, 37.764364)
TURN = 236.4
SITE = [(10.6, 13.6), (13.4, -13.6), (-13.2, -13.6), (-13.2, 13.6)]
MACHINES = [(6.5, 4.6, 2.5, 0.8, 11.4, 12.1), (5.2, -2.2, 2.6, 1.5, 11.4, 12.2), (2.4, -0.0, 2.1, 3.2, 11.4, 12.8), (9.1, -9.6, 1.4, 1.5, 11.4, 12.4), (-2.9, 0.9, 1.8, 1.7, 11.4, 12.2)]
OUTLINE = [(9.3, 12.1), (-11.7, 12.1), (-11.7, -12.1), (11.7, -12.1)]

Y = -12.1
SIDE, ROOF = "c2bbab", "d4d4d2"
BRICK, CREAM, GREEN, FRAME = "bea77f", "ddd3ba", "8fa39d", "d5cfba"
GLASS, DARK, AWNING, WHITE = "19455e", "3a4448", "30353a", "ecebe4"
WINDOWS = (-6.45, -3.25, -.05, 3.1, 6.3)
BAY = 9.4  # where the narrow right-hand bay starts

# strokes of block letters: (left, bottom, wide, tall) in the letter's box, as fractions; None is the stroke's thickness
TOP, MID, LOW = (0, None, 1, 0), (0, .5, 1, 0), (0, 0, 1, 0)
LEFT, RIGHT, CENTER = (0, 0, 0, 1), (None, 0, 0, 1), (.5, 0, 0, 1)
UL, LL, UR, LR = (0, .5, 0, .5), (0, 0, 0, .5), (None, .5, 0, .5), (None, 0, 0, .5)
LETTERS = {"T": (TOP, CENTER), "O": (TOP, LOW, LEFT, RIGHT), "Y": (UL, UR, MID, (.5, 0, 0, .5)), "S": (TOP, UL, MID, LR, LOW),
           "A": (TOP, MID, LEFT, RIGHT), "F": (TOP, MID, LEFT), "R": (TOP, MID, LEFT, UR, (.6, 0, 0, .5)),
           "I": (CENTER,), "W": (LEFT, RIGHT, LOW, (.5, 0, 0, .6)), "C": (TOP, LEFT, LOW), "H": (LEFT, RIGHT, MID),
           "P": (TOP, MID, LEFT, UR), "L": (LEFT, LOW)}


def paint(m, x0, x1, low, high, color, out=.16, arch=0, y=Y):
    m.panel((x0, y), (x1, y), low, high, color, out, arch)


def write(m, text, middle, low, wide, tall, gap, colors, out, y=Y, t=.11):
    x = middle - (len(text) * (wide + gap) - gap) / 2
    n = 0
    for c in text:
        if c != " ":
            color = colors[n % len(colors)]
            for left, bottom, w, h in LETTERS[c]:
                bw, bh = max(w * wide, t), max(h * tall, t)
                bx = wide - t if left is None else (left * wide - t / 2 if left == .5 else left * wide)
                bx = min(bx, wide - bw) if c != "I" else (wide - t) / 2
                bz = tall - t if bottom is None else min(max(bottom * tall - (t / 2 if bottom == .5 and not h else 0), 0), tall - bh)
                paint(m, x + bx, x + bx + bw, low + bz, low + bz + bh, color, out, y=y)
            n += 1
        x += wide + gap


def draw(m, plain):
    m.prism(OUTLINE, -1, 11.4, SIDE, ROOF)
    m.box((-11.7 + BAY) / 2, Y + .3, BAY + 11.7, .6, 11.4, 11.95, SIDE, CREAM)  # the front's parapet
    # front: brick above, cream below
    paint(m, -11.7, 11.7, 0, 5.1, CREAM)
    paint(m, -11.7, 11.7, 5.1, 11.4, BRICK)
    paint(m, -11.7, BAY, 11.4, 11.95, BRICK)
    # belt and entablature
    m.box(-.05, Y - .25, 23.3, .5, 5.15, 5.65, CREAM)
    m.box((-9.6 + BAY) / 2, Y - .22, BAY + 9.6, .44, 9.75, 10.2, CREAM)
    m.box((-9.8 + BAY) / 2, Y - .4, BAY + 9.8, .8, 10.65, 11.1, CREAM)
    m.box((-9.8 + BAY) / 2, Y - .18, BAY + 9.8, .36, 11.85, 12.05, CREAM)
    # the corner pier, stepped
    m.box(-10.65, Y - .18, 2.1, .36, 5.65, 8.0, CREAM)
    m.box(-10.7, Y - .18, 2.0, .36, 8.0, 10.65, CREAM)
    m.box(-10.7, Y - .18, 2.0, .36, 10.65, 12.2, CREAM)
    if plain:
        for x in WINDOWS:
            paint(m, x - .75, x + .75, 6.15, 8.9, GLASS, .32, arch=.75)
        paint(m, -9.0, 8.4, 3.2, 4.4, DARK, .32)
        paint(m, -9.4, 8.4, 0, 2.3, GLASS, .32)
        m.box(-.9, Y - .55, 20.2, 1.1, 2.3, 3.05, AWNING)
        return
    paint(m, -9.4, BAY, 10.2, 10.65, CREAM, .32)
    for i in range(46):  # dentils
        paint(m, -9.3 + i * .405, -9.1 + i * .405, 10.42, 10.65, FRAME, .5)
    # pilasters in pairs, beside and between the windows
    for x in (-8.5, -4.85, -1.65, 1.5, 4.7, 8.3):
        for dx in (-.36, .36):
            m.box(x + dx, Y - .115, .52, .63, 5.65, 9.45, "c6b089")
            m.box(x + dx, Y - .26, .86, .52, 9.4, 9.75, CREAM)
            m.box(x + dx, Y - .32, .86, .64, 5.65, 5.95, CREAM)
    for x in WINDOWS:
        paint(m, x - .87, x + .87, 6.0, 9.05, FRAME, .32, arch=.87)
        paint(m, x - .72, x + .72, 6.15, 8.9, GLASS, .48, arch=.72)
        for dx in (-.37, .37):
            paint(m, x + dx - .05, x + dx + .05, 6.15, 8.1, FRAME, .64)
        paint(m, x - .72, x + .72, 8.05, 8.17, FRAME, .64)
        paint(m, x - .05, x + .05, 8.17, 8.9, FRAME, .64)
        paint(m, x - .16, x + .16, 9.05, 9.5, CREAM, .32)
        paint(m, x - .95, x + .95, 5.75, 6.0, CREAM, .48)
    # the band of narrow panes, and the store's name across it
    paint(m, -9.15, 8.55, 3.05, 4.55, "6c7676", .32)
    for i in range(34):
        x = -9.0 + i * .51
        paint(m, x, x + .4, 3.15, 4.42, DARK if x > -1.8 else "8d8a86", .48)
    write(m, "TOY SAFARI", -4.2, 3.3, .36, .95, .14, ("b8463c", "4c7fb0", "d9b43c", "8a6aa0", "5f9a66"), .64)
    # shop windows, their black tile base and the doorway
    paint(m, -9.3, 8.4, 0, 2.4, DARK, .32)
    for x0, x1 in ((-9.1, -4.6), (-4.4, -1.9), (-.1, 2.2), (2.5, 5.0), (5.4, 7.2)):
        paint(m, x0, x1, .6, 2.3, GLASS, .48)
        paint(m, (x0 + x1) / 2 - .06, (x0 + x1) / 2 + .06, .6, 2.3, "7d8486", .64)
        paint(m, x0, x1, 0, .5, "22282b", .48)
    paint(m, 7.4, 8.3, 0, 2.3, "56625f", .48)
    # the green panels under the corner pier
    paint(m, -11.0, -9.65, 0, 5.1, GREEN, .32)
    for k in range(6):
        paint(m, -10.85, -9.8, .25 + .54 * k, .65 + .54 * k, "5f7470", .48)
    for k in range(4):
        paint(m, -10.85, -9.8, 3.75 + .24 * k, 3.88 + .24 * k, "5f7470", .48)
    # awnings in four lengths, each with its valance
    for x0, x1, name, middle in ((-11.2, -4.95, None, 0), (-4.85, -.45, "TOY SAFARI", -2.65), (-.35, 5.15, "TOY SAFARI", 2.5),
                                 (5.25, 9.3, "WATCH", 7.27)):
        a, b, c, d = (x0, Y - .2, 3.15), (x1, Y - .2, 3.15), (x1, Y - 1.15, 2.75), (x0, Y - 1.15, 2.75)
        m.face([a, d, c, b], AWNING)
        m.face([a, b, c, d], AWNING)  # underneath
        paint(m, x0, x1, 2.15, 2.78, AWNING, 0, y=Y - 1.15)
        m.face([(x0, Y - .2, 2.15), (x0, Y - 1.15, 2.15), (x0, Y - 1.15, 2.75), (x0, Y - .2, 3.15)], AWNING)
        m.face([(x1, Y - 1.15, 2.15), (x1, Y - .2, 2.15), (x1, Y - .2, 3.15), (x1, Y - 1.15, 2.75)], AWNING)
        if name:
            # WATCH stands for WATCH HOSPITAL, whose letters would be too narrow to read
            write(m, name, middle, 2.22, .34, .5, .09, (WHITE,), .16, y=Y - 1.15)
    # the narrow right-hand bay
    m.box((BAY + 11.7) / 2, Y - .2, 11.7 - BAY, .4, 10.2, 10.65, CREAM)
    m.box((BAY + 11.7) / 2, Y - .2, 11.7 - BAY, .4, 11.2, 11.45, CREAM)
    paint(m, 9.6, 11.0, 8.45, 9.35, CREAM, .32)
    paint(m, 9.95, 10.65, 8.7, 9.1, FRAME, .48)
    paint(m, 9.65, 10.85, 5.95, 8.05, CREAM, .32)
    paint(m, 9.8, 10.7, 6.15, 7.9, GLASS, .48)
    paint(m, 9.65, 11.35, 0, 4.8, GREEN, .32)
    paint(m, 9.85, 11.15, 3.85, 4.6, "708884", .48)
    paint(m, 10.15, 10.85, 3.4, 3.85, "a9bab5", .48)
    paint(m, 9.8, 11.2, 2.55, 3.25, WHITE, .48)
    paint(m, 9.85, 11.15, .1, 2.3, GLASS, .48)
    paint(m, 10.44, 10.56, .1, 2.3, GREEN, .64)
