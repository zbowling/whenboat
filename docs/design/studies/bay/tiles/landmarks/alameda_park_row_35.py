"""Park Street Plaza: a low, pale blue shop row known by its long awning in black and white stripes, the iron rail of spikes and
zigzags along the edge of its roof, the gray sign with red letters over green ribs, and the open passage at its right end. Behind
the front is a low vaulted roof. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.242626, 37.764961)
TURN = 61.1
SITE = [(-8.2, 20.4), (8.0, 20.2), (8.2, -20.5), (-8.2, -19.2)]
W, E, S, N = -6.7, 6.55, -18.3, 16.2  # the walls; the back is where the scan has it
OUTLINE = [(W, S), (E, S), (E, N), (W, N)]
SLANT = (-.086, S, N)

WALL, CAP, ROOF = "b5c0ce", "e3e7ea", "dfdfdf"
BAND, RIB, GROOVE = "748884", "56736a", "3f574f"
BOARD, RED, IRON = "8b9291", "9c3340", "5d5657"
BLACK, WHITE, BASE, GLASS, LAMP = "4b4c52", "e6e6e4", "3b3e44", "19394e", "f3c77e"
DEEP = "565b62"

HEAD, TOP, EAVES, CREST = 2.8, 5.75, 5.95, 7.42
DOORS, PASSAGE = (3.55, 6.15), (10.15, 12.5)  # the two openings, in metres from the front's left end
IN, FAR = 1.5, 6  # how deep they go; the passage's depth is a guess
OUT, FOLD, HEM = 1.3, 2.45, 2.1  # the awning

LETTERS = {  # bars in a box .64 wide and .64 high: x0, z0, x1, z1
    "P": [(0, 0, .17, .64), (.17, .47, .64, .64), (.47, .32, .64, .47), (.17, .15, .64, .32)],
    "L": [(0, 0, .17, .64), (.17, 0, .64, .17)],
    "A": [(0, 0, .17, .64), (.47, 0, .64, .64), (.17, .47, .47, .64), (.17, .12, .47, .29)]}


def sign(m, front, plain):
    front.block(3.16, 9.7, 3.76, 4.55, .3, BOARD)
    front.block(4.6, 8.3, 4.55, 4.72, .3, BOARD)
    if plain:
        return front.flat(4.1, 8.8, 3.9, 4.4, RED, out=.46)
    for k, c in enumerate("PLAZA"):  # the whole name doesn't fit in strokes of 15 cm
        x = 4.1 + k * 1.01
        for x0, z0, x1, z1 in LETTERS.get(c, ()):
            front.flat(x + x0, x + x1, 3.84 + z0, 3.84 + z1, RED, out=.47)
        if c == "Z":
            front.flat(x, x + .64, 4.32, 4.48, RED, out=.47)
            front.flat(x, x + .64, 3.84, 4, RED, out=.47)
            m.face([front.at(x + u, 3.84 + v, .47) for u, v in ((0, .16), (.24, .16), (.64, .48), (.4, .48))], RED)


def awning(m, front, plain):
    n = 1 if plain else 49
    wide = front.long / n
    for k in range(n):
        a, b = k * wide, (k + 1) * wide
        color = "9a9a9c" if plain else WHITE if k % 2 else BLACK
        m.face([front.at(a, FOLD, OUT), front.at(b, FOLD, OUT), front.at(b, 3.28, .05), front.at(a, 3.28, .05)], color)
        m.face([front.at(a, HEM, OUT), front.at(b, HEM, OUT), front.at(b, FOLD, OUT), front.at(a, FOLD, OUT)], color)
    a, b = 0, front.long
    m.face([front.at(a, 2.9, .05), front.at(b, 2.9, .05), front.at(b, HEM, OUT), front.at(a, HEM, OUT)], BLACK)
    m.face([front.at(a, 2.9, .05), front.at(a, HEM, OUT), front.at(a, FOLD, OUT), front.at(a, 3.28, .05)], BLACK)
    m.face([front.at(b, HEM, OUT), front.at(b, 2.9, .05), front.at(b, 3.28, .05), front.at(b, FOLD, OUT)], BLACK)
    if not plain:
        front.flat(10.2, 12.1, HEM, FOLD, "f1eef0", out=OUT + .16)


def rail(m, plain):
    y, low, high = S + .25, 5.95, 6.58
    for z in (low, high):
        m.rod((W, y, z), (E, y, z), .05, IRON, 3)
    n = 15
    wide = (E - W) / n
    for k in range(n + 1):
        x = min(max(W + k * wide, W + .06), E - .06)
        m.rod((x, y, TOP), (x, y, high + .25), .045, IRON, 3)
    if plain:
        return
    for k in range(n):
        x = W + (k + .5) * wide
        m.rod((x, y, TOP), (x, y, high + .25), .04, IRON, 3)
        for way in (-1, 1):
            m.rod((x, y, low), (x + way * wide * .48, y, high), .035, IRON, 3)
        half = [(-.17, TOP), (.17, TOP), (.1, TOP + .25), (-.1, TOP + .25)]  # the red half rounds at its foot
        m.face([(x + u, y - .18, z) for u, z in half], RED)
        m.face([(x - u, y + .18, z) for u, z in half], RED)
        for (u, z), (v, q) in zip(half[1:], half[2:] + half[:1]):
            m.face([(x + u, y - .18, z), (x + u, y + .18, z), (x + v, y + .18, q), (x + v, y - .18, q)], RED)


def vault(m):
    """The low vault behind the front, its ends sloped."""
    xs = (W + .3, -4.1, -2.1, 0, 2, 4, E - .3)
    zs = (EAVES, 6.6, 7.25, CREST, 7.25, 6.6, EAVES)
    south = [(x, -15.6 + (z - EAVES) * 3.1, z) for x, z in zip(xs, zs)]
    north = [(x, 14.6 - (z - EAVES) * 2.7, z) for x, z in zip(xs, zs)]
    for a, b, c, d in zip(south, south[1:], north[1:], north):
        m.face([a, b, c, d], ROOF)
    m.face([south[0], *south[:0:-1]], ROOF)
    m.face([north[-1], *north[:-1]], ROOF)


def shop(front, a, b, plain):
    front.flat(a, b, .5, HEAD, BASE)
    for k in range(1 if plain else 2):
        half = (b - a) / (1 if plain else 2)
        front.flat(a + k * half + .1, a + (k + 1) * half - .1, .62, HEAD - .1, GLASS, 2)


def draw(m, plain):
    front = Wall(m, (W, S), (E, S))
    d0, d1, p0, p1 = (W + s for s in (*DOORS, *PASSAGE))
    # The street floor with its two openings, and the plain wall over it. The sides touch the neighbors, and no photo shows the back.
    m.prism([(W, S), (d0, S), (d0, S + IN), (d1, S + IN), (d1, S), (p0, S), (p0, S + FAR), (p1, S + FAR), (p1, S), (E, S), (E, N), (W, N)], -1, HEAD, WALL)
    m.prism([(W, S), (E, S), (E, -15.8), (W, -15.8)], HEAD, 5.5, WALL, ROOF)
    m.prism([(W, -15.8), (E, -15.8), (E, N), (W, N)], HEAD, EAVES, WALL, ROOF)
    m.box((W + E) / 2, S + .2, E - W, .4, 5.4, TOP, WALL, CAP)
    for a, b, deep in ((d0, d1, IN), (p0, p1, FAR)):
        m.face([(a, S, HEAD), (a, S + deep, HEAD), (b, S + deep, HEAD), (b, S, HEAD)], DEEP)
    vault(m)

    shop(front, .38, 2.87, plain)
    shop(front, 6.8, 9.4, plain)
    doors = Wall(m, (d0, S + IN), (d1, S + IN))
    doors.flat(0, 9, 0, HEAD, BASE)
    for k in range(1 if plain else 3):
        wide = doors.long / (1 if plain else 3)
        doors.flat(k * wide + .1, (k + 1) * wide - .1, .2, 2.5, GLASS, 2)
    end = Wall(m, (p0, S + FAR), (p1, S + FAR))
    end.flat(0, 9, 0, HEAD, GLASS)

    front.flat(.5, 12.5, 5.2, 5.5, BAND)
    for low, out, color in ((3.28, .45, RIB), (3.44, .3, GROOVE), (3.6, .45, RIB)):
        if not plain or out > .4:
            front.block(.24, 12.85, low, low + .16, out, color)
    sign(m, front, plain)
    awning(m, front, plain)
    rail(m, plain)
    if plain:
        return
    for a, b in ((0, DOORS[0]), (DOORS[1], PASSAGE[0]), (PASSAGE[1], front.long)):
        front.flat(a, b, -.3, .5, BASE)
    for s in (.19, 3.2, 6.47, 9.77, 12.87):
        front.block(s - .11, s + .11, 1.98, 2.2, .2, LAMP)
    for x, deep in ((p0, FAR), (d0, IN)):  # glass along the left side of each opening, and the right
        side = Wall(m, (x, S), (x, S + deep))
        side.flat(.2, deep - .2, .5, 2.6, GLASS)
        side.flat(.2, deep - .2, -.3, .5, BASE)
    Wall(m, (d1, S + IN), (d1, S)).flat(.2, IN - .2, .5, 2.6, GLASS)
    Wall(m, (p1, S + FAR), (p1, S)).flat(.2, FAR, 0, 2.6, DEEP)
