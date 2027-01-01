"""Building with two bay windows (the Butter Pecan bakeshop on Park Street).

Known by: two angled bay windows under a red tile eave; a stepped parapet with a little gable and diamond tiles;
a tall upright blade sign between the bays; a dark red cornice over a cream shopfront; the maroon bakeshop sign;
a row of small square windows over two doors. The sides touch the neighbors and no photo shows the back: both plain.
"""
PLACE = (-122.241699, 37.765943)
TURN = 61.0
L, R, F, BACK = -3.65, 4.0, -11.45, 11.3
SLANT = (-.11, F, BACK)  # the street isn't square to the lot: the front runs from one neighbor's to the other's
SITE = [(5.4, -12.9), (-5.2, -12.1), (-5.5, 12.8), (5.4, 12.7)]
MACHINES = [(0.2, 4.9, 4.2, 6.6, 9.0, 10.2)]
OUTLINE = [(R, F), (R, BACK), (L, BACK), (L, F)]
MID = .17  # middle of the parapet

WALL, SHOP, TRIM = "d9cdb2", "e5d8ac", "ecebe3"
RED, TILE, TILE2, GREEN = "86363a", "c4744c", "a95f3f", "3d5a4c"
GLASS, SIGN, INK = "19455e", "70303a", "f0ebe0"

# Bars of block letters, as (left, right, low, high) in the letter's box; s and t are the stroke's width and height.
W, H, S, T = .44, .52, .13, .13


def bars(ch):
    l, r, top, bot, mid = (0, S, 0, H), (W - S, W, 0, H), (0, W, H - T, H), (0, W, 0, T), (0, W, (H - T) / 2, (H + T) / 2)
    up, low = (W - S, W, H / 2, H), (W - S, W, 0, H / 2)
    stem = ((W - S) / 2, (W + S) / 2, 0, H)
    return {"B": [l, top, mid, bot, up, low], "U": [l, r, bot], "T": [top, stem], "E": [l, top, (0, W - .14, (H - T) / 2, (H + T) / 2), bot],
            "R": [l, top, mid, up, (W - S - .05, W - .05, 0, H / 2)], "P": [l, top, mid, up], "C": [l, top, bot],
            "A": [l, r, top, mid], "N": [l, r, (S, W / 2, H * .45, H * .8), (W / 2, W - S, H * .2, H * .55)]}[ch]


def front(m, x0, x1, z0, z1, color, out=.15, y=F):
    m.panel((x0, y), (x1, y), z0, z1, color, out=out)


def words(m, text, x, z, gap):
    for i, ch in enumerate(text):
        x0 = x + i * (W + gap)
        for a, b, c, d in bars(ch):
            front(m, x0 + a, x0 + b, z + c, z + d, INK, out=.45)


def parapet(m, plain):
    y0, y1 = F, F + .35
    for a, b, top in ((L, MID - 2.75, 8.55), (MID - 2.75, MID - 1.35, 8.15), (MID - 1.35, MID + 1.35, 8.55),
                      (MID + 1.35, MID + 2.75, 8.15), (MID + 2.75, R, 8.55)):
        m.prism([(a, y0), (b, y0), (b, y1), (a, y1)], 7.9, top, WALL, TRIM)
    g = [(MID - 1.0, 8.55), (MID + 1.0, 8.55), (MID, 9.25)]
    m.face([(x, y0, z) for x, z in g], WALL)
    m.face([(x, y1, z) for x, z in g[::-1]], WALL)
    for i, j in ((1, 2), (2, 0)):
        (a, za), (b, zb) = g[i], g[j]
        m.face([(a, y0, za), (a, y1, za), (b, y1, zb), (b, y0, zb)], TRIM)


def bay(m, c, plain):
    y = F - .55
    ring = [(c - 1.25, F), (c - .75, y), (c + .75, y), (c + 1.25, F)]
    body = [(c - 1.25, F + .2), *ring, (c + 1.25, F + .2)]
    m.prism(body, 4.7, 6.85, WALL)
    if plain:
        front(m, c - .6, c + .6, 5.0, 6.6, GLASS, y=y)
        return
    for z0, z1, col in ((4.62, 4.82, GREEN), (6.72, 6.88, TRIM)):
        m.prism([(c - 1.42, F + .4), (c - 1.42, F), (c - .82, y - .17), (c + .82, y - .17), (c + 1.42, F), (c + 1.42, F + .4)], z0, z1, col)
    faces = [(ring[0], ring[1], .08, .92), (ring[1], ring[2], .07, .93), (ring[2], ring[3], .08, .92)]
    for a, b, s, e in faces:
        def at(t):
            return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        m.panel(at(s), at(e), 4.97, 6.65, TRIM, out=.17)
        k = .07 if b[1] == a[1] else .11
        m.panel(at(s + k), at(e - k), 5.08, 5.9, GLASS, out=.35)
        m.panel(at(s + k), at(e - k), 6.08, 6.54, GLASS, out=.35)


def draw(m, plain):
    m.prism(OUTLINE, -1, 8.1, WALL, "a69d98")
    m.prism([(R, -9), (R, BACK), (L, BACK), (L, -9)], 8.1, 9.0, WALL, "a69d98")  # the scan's roof behind
    parapet(m, plain)
    for c in (-1.8, 2.12):
        bay(m, c, plain)

    # Tile eave over the bays, with its white board.
    a, b = L + .1, R - .1
    m.prism([(a, F - .78), (b, F - .78), (b, F), (a, F)], 6.86, 7.06, TRIM)
    m.face([(a, F - .85, 7.06), (b, F - .85, 7.06), (b, F, 7.65), (a, F, 7.65)], TILE)
    m.face([(a, F, 7.06), (a, F - .85, 7.06), (a, F, 7.65)], TILE2)
    m.face([(b, F - .85, 7.06), (b, F, 7.06), (b, F, 7.65)], TILE2)

    # Red cornice over the shop.
    m.prism([(L, F - .3), (R, F - .3), (R, F), (L, F)], 3.7, 4.05, RED)
    m.prism([(L, F - .42), (R, F - .42), (R, F), (L, F)], 4.05, 4.2, RED)

    front(m, L, R, -1, 3.7, SHOP)
    front(m, -.9, 3.45, 2.56, 3.68, SIGN, out=.3)
    if plain:
        front(m, -3.45, -.95, 2.7, 3.25, GLASS, out=.3)
        for x in (-.15, 1.2, 2.6):
            front(m, x - .4, x + .4, .4, 2.3, "3a3230", out=.3)
        front(m, -3.5, -1.0, 0, 2.2, "7a6650", out=.3)
    else:
        words_at(m)
        for i in range(5):  # small square windows
            x = -3.45 + i * .53
            front(m, x, x + .38, 2.7, 3.26, GLASS, out=.3)
        # Entry: the teal door, then the red one in its recess.
        front(m, -3.5, -2.65, .25, 2.25, "6b5a48", out=.3)
        front(m, -3.4, -2.75, .25, 2.05, "2f666c", out=.45)
        front(m, -3.28, -2.87, 1.15, 1.75, GLASS, out=.6)
        front(m, -2.5, -1.0, .25, 2.25, "c9ba8e", out=.3)
        front(m, -2.4, -1.65, .25, 2.1, "85333a", out=.45)
        front(m, -2.24, -1.81, .55, 1.6, "d9a066", out=.6)
        for x in (-.15, 1.2, 2.6):
            front(m, x - .44, x + .44, .28, 2.36, TRIM, out=.3)
            front(m, x - .36, x + .36, 1.95, 2.28, GLASS, out=.45)
            front(m, x - .36, x + .36, .36, 1.8, "d2894a", out=.45)  # poster
            for z in (.65, 1.05, 1.45):  # its words
                front(m, x - .27, x + .27, z, z + .18, "33292a", out=.6)
        front(m, L, R, 0, .25, "7d6e60", out=.3)
        for x in (-2.35, -1.25, 1.55, 2.6):  # diamond tiles
            m.face([(x, F - .15, 7.76), (x + .19, F - .15, 7.95), (x, F - .15, 8.14), (x - .19, F - .15, 7.95)], "7f8f80")
        front(m, MID - .35, MID + .35, 7.7, 8.8, "b8ae98")  # vent
        for z in (7.85, 8.15, 8.45):
            front(m, MID - .28, MID + .28, z, z + .12, "857c6c", out=.3)

    # The upright blade sign between the bays: pink faces, a dark outer edge.
    x = .15
    m.box(x, F - .75, .3, .8, 4.75, 8.6, "c4a69c", "3a302e")
    m.box(x, F - 1.23, .3, .16, 4.6, 8.75, "332a2a")
    m.box(x, F - .8, .3, .9, 4.55, 4.75, "332a2a")
    if not plain:
        for z in (7.2, 6.6, 6.0, 5.4):  # its lettering, as bars on both faces
            m.panel((x - .15, F - .55), (x - .15, F - .95), z, z + .36, "8d5f60", out=.15)
            m.panel((x + .15, F - .95), (x + .15, F - .55), z, z + .36, "8d5f60", out=.15)


def words_at(m):
    words(m, "BUTTER", -.6, 3.135, .23)
    words(m, "PECAN", -.25, 2.565, .25)
