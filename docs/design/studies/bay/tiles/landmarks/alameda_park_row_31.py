"""China House and Town Tavern: a dark blue two-storey corner building.

Known by: the curved raised middle of the front's parapet; the deep dark cornice with blocks under it, around the corner; five wide
windows with barred upper sashes on the front and a row of eight on the side; the black shopfront with gold letters.
The front is on Park Street, at -y, and the side street is at +x."""
import math
from landmarks.kit import Wall

PLACE = (-122.242251, 37.765342)
TURN = 61.1
SITE = [(7.2, -17.4), (-6.2, -16.3), (-6.2, 15.2), (7.2, 15.2)]
MACHINES = [(-3.1, -6.1, 0.7, 1.6, 10.1, 11.7), (2.7, 10.8, 1.6, 2.7, 10.1, 11.5)]
OUTLINE = [(5.4, -15.63), (5.4, 13.8), (-5.05, 13.8), (-5.05, -14.8)]

WALL, FACE, DARK, SHOP = "56647c", "65748b", "313948", "2f3644"
ENTRY, FRAME, GOLD, ROOF = "1f242e", "a9b1bb", "d9a040", "cacaca"
PANE, GLASS = "19455e", "19394e"

W, E, N = -5.05, 5.4, 13.8
BELT, EAVES, RIDGE, TOP = 4.7, 9.6, 11.2, 11
CREST = [(W, TOP), (-1.75, TOP), (-1.6, 11.45), (-1, 11.5)] + [
    (.17 - 1.17 * math.cos(math.pi * k / 8), 11.5 + .5 * math.sin(math.pi * k / 8)) for k in range(1, 8)] + [
    (1.34, 11.5), (1.95, 11.45), (2.1, TOP), (E, TOP)]


# Strokes between points of a grid three wide and three tall, numbered from the lower left.
LETTERS = {"A": "06 28 68 35", "C": "06 68 02", "E": "06 68 34 02", "H": "06 28 35", "I": "17", "N": "06 28 62", "R": "06 68 85 35 42", "T": "17 68", "V": "61 81"}


def front(x, out=0):
    """The front's line, which isn't square to the sides."""
    return -15.2 - .08 * x - out


def around(out):
    """The plan, moved out on the two streets only."""
    return [(W, front(W, out)), (E + out, front(E + out, out)), (E + out, N), (W, N)]


def ledge(m, out, low, high):
    """A strip that stands out from both street walls and ends at the building's own corners. Its back is inside the walls."""
    m.prism(around(out)[:3] + [(E, N), (E - .3, N - .3), (E - .3, front(E) + .3), (W + .3, front(W) + .3), (W, front(W))], low, high, DARK)


def write(m, wall, text, x, z):
    """Letters .6 high with strokes 15 cm wide."""
    for c in text:
        for u0, v0, u1, v1 in [(int(a) % 3 / 2, int(a) // 3 / 2, int(b) % 3 / 2, int(b) // 3 / 2) for a, b in LETTERS[c].split()]:
            ax, az, bx, bz = x + u0 * .38, z + v0 * .46, x + u1 * .38, z + v1 * .46
            n = math.hypot(bx - ax, bz - az)
            dx, dz = (bx - ax) / n * .075, (bz - az) / n * .075
            e = 0 if u0 != u1 and v0 != v1 else 1  # level and upright strokes reach into the corners
            m.face([wall.at(ax - e * dx + dz, az - e * dz - dx, .15), wall.at(bx + e * dx + dz, bz + e * dz - dx, .15),
                    wall.at(bx + e * dx - dz, bz + e * dz + dx, .15), wall.at(ax - e * dx - dz, az - e * dz + dx, .15)], GOLD)
        x += .68


def window(wall, a, b, bars, plain):
    if plain:
        return wall.flat(a, b, 5.45, 7.3, PANE)
    wall.flat(a - .08, b + .08, 5.35, 7.4, FRAME)
    wall.flat(a + .04, b - .04, 5.47, 7.28, PANE, 2)
    wall.flat(a + .04, b - .04, 6.3, 6.4, FRAME, 3)
    for k in range(1, bars + 1):
        s = a + (b - a) * k / (bars + 1)
        wall.flat(s - .04, s + .04, 6.4, 7.28, FRAME, 3)


def parapet(m, plain):
    """The front's parapet with its raised middle, and the lower one along the side street."""
    back = .4
    for (a, za), (b, zb) in zip(CREST, CREST[1:]):
        p, q = (a, front(a)), (b, front(b))
        r, s = (a, front(a) + back), (b, front(b) + back)
        m.face([(*p, EAVES), (*q, EAVES), (*q, zb), (*p, za)], FACE)
        m.face([(*s, EAVES), (*r, EAVES), (*r, za), (*s, zb)], WALL)
        if plain:
            m.face([(*p, za), (*q, zb), (*s, zb), (*r, za)], DARK)
            continue
        c = b + .18 if b == E else b
        o, i = [(a, front(a, .18)), (c, front(c, .18))], [(a, front(a) + back + .16), (c, front(c) + back + .16)]
        m.face([(*o[0], za - .16), (*o[1], zb - .16), (*o[1], zb + .04), (*o[0], za + .04)], DARK)
        m.face([(*o[0], za + .04), (*o[1], zb + .04), (*i[1], zb + .04), (*i[0], za + .04)], DARK)
        m.face([(*p, za - .16), (*q, zb - .16), (*o[1], zb - .16), (*o[0], za - .16)], DARK)
        m.face([(*i[1], zb - .16), (*i[0], za - .16), (*i[0], za + .04), (*i[1], zb + .04)], DARK)
    m.prism([(E - .35, front(E) + .3), (E, front(E) + .02), (E, N), (E - .35, N)], EAVES, TOP - .05, FACE, DARK)
    m.prism([(W, front(W) + .02), (W + .35, front(W) + .3), (W + .35, -12), (W, -12)], EAVES, TOP - .16, DARK)
    if not plain:
        Wall(m, (E, front(E, .18)), (E, N)).block(0, 99, TOP - .16, TOP + .04, .18, DARK)
        m.face([(W, front(W, .18), TOP - .16), (W, front(W, .18), TOP + .04), (W, front(W) + .5, TOP + .04), (W, front(W) + .5, TOP - .16)], DARK)


def draw(m, plain):
    m.prism(around(0), BELT - .1, EAVES, WALL)
    # A low ridge runs from the front to the back.
    y, x = front(0) + .3, .2
    m.face([(W, N, EAVES), (W, y, EAVES), (x, y, RIDGE), (x, N, RIDGE)], ROOF)
    m.face([(E, y, EAVES), (E, N, EAVES), (x, N, RIDGE), (x, y, RIDGE)], ROOF)
    m.face([(E, N, EAVES), (W, N, EAVES), (x, N, RIDGE)], WALL)
    parapet(m, plain)

    ledge(m, .9, 9.3, EAVES)
    m.prism(around(.15), -1, BELT - .1, SHOP)
    ledge(m, .45, BELT - .15, BELT + .05)
    ledge(m, .4, 3, 3.2)
    park, side = Wall(m, (W, front(W)), (E, front(E))), Wall(m, (E, front(E)), (E, N))
    if not plain:
        ledge(m, .55, 9.08, 9.3)
        ledge(m, .3, 8.25, 8.5)
        for wall in (park, side):
            wall.flat(0, 99, 8.4, 9.15, DARK)
            n = round(wall.long / .95)
            for k in range(n):
                s = (k + .5) * wall.long / n
                wall.block(s - .13, s + .13, 9.1, 9.28, .8, "4a5568")

    for a, b in ((-4.4, -2.85), (-2.5, -.96), (-.62, .95), (1.32, 2.9), (3.25, 4.75)):
        window(park, a - W, b - W, 4, plain)
    window(side, .5, 2.2, 0, plain)
    for k in range(7):
        window(side, 2.7 + k * 1.65, 3.9 + k * 1.65, 0, plain)
    window(side, 24.3, 24.9, 0, plain)

    park, side = Wall(m, (W, front(W, .15)), (E + .15, front(E + .15, .15))), Wall(m, (E + .15, front(E + .15, .15)), (E + .15, N))
    # The front's bays: an entrance, a window, an entrance, a window.
    for a, b, door in ((.55, 3.45, True), (4.5, 5.6, False), (6.25, 7.95, True), (8.5, 9.75, False)):
        park.flat(a, b, 3.3, 3.8, GLASS)
        if door:
            park.flat(a, b, .1, 2.9, ENTRY)
            if not plain:
                c = (a + b) / 2
                park.flat(c - .5, c + .5, .4, 2.4, GLASS, 2)
        else:
            park.flat(a, b, .9, 2.9, GLASS)
    # Six bays of glass on the side. Trees and a bus shelter hide the rest, which stays plain.
    posts = [0, 2.6, 5, 7.3, 9.6, 11.9, 14.2]
    for a, b in zip(posts, posts[1:]):
        side.flat(a + (.6 if a == 0 else .3), b - .3, .9, 2.9, GLASS)
        side.flat(a + (.6 if a == 0 else .3), b - .3, 3.3, 3.8, GLASS)
    if plain:
        park.flat(.7, 3.6, 4.1, 4.4, GOLD)
        park.flat(6.1, 9.7, 4.1, 4.4, GOLD)
        side.flat(3.2, 6.8, 4.1, 4.4, GOLD)
        return
    for a, b in ((0, .5), (3.5, 4.4), (5.7, 6.2), (8, 8.4), (9.85, 99)):
        park.block(a, b, -1, 3, .2, SHOP)
        park.block(a, b, -1, .5, .3, SHOP)
    for s in posts + [16.6, 19, 21.4, 23.8, 26.2, 99]:
        a, b = (0, .5) if s == 0 else (min(s, side.long - .2) - .2, s + .2)
        side.block(a, b, -1, 3, .2, SHOP)
        side.block(a, b, -1, .5, .3, SHOP)
    write(m, park, "CHINA", .7, 3.98)
    write(m, park, "TAVERN", 6, 3.98)
    write(m, side, "TAVERN", 3.2, 3.98)
