"""The Oakland California Temple of 1964, 52 m to the tip of its middle spire: white granite in steps on a garden terrace, with four lower
spires at the corners of the middle block. Sizes and the way it faces are from the laser scan. Its front looks north."""

PLACE = (-122.199093, 37.807819)
TURN = -4.5
SITE = [(-32, -28), (32, -28), (32, 22), (22, 22), (22, 29), (-22, 29), (-22, 22), (-32, 22)]

STONE, EDGE, TERRACE, GARDEN = "f0ede4", "dcd8cc", "d9d4c7", "a9b98a"
GOLD, BLUE, SHADE = "d9b45a", "6f9db3", "c3c2ba"
CORNER = 13.2


def spire(m, x, y, foot, wide, top, plain):
    """A square shaft with open sides that leans in to a gold tip."""
    low = foot + (top - foot) * .3
    half = wide / 2
    m.taper(x, y, half * 1.41, half * 1.2, foot, low, STONE, 4, 45)
    m.taper(x, y, half * 1.15, half * .55, low, foot + (top - foot) * .68, BLUE, 4, 45)
    m.taper(x, y, half * .5, .08, foot + (top - foot) * .68, top, GOLD, 4, 45)
    if plain:
        return
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        m.rod((x + a * half * .86, y + b * half * .86, low), (x + a * half * .4, y + b * half * .4, foot + (top - foot) * .7), wide * .05, GOLD, 4)


def draw(m, plain):
    m.prism(SITE, -3, 5.8, TERRACE, GARDEN)
    # The roof terrace's paving around the walls.
    m.box(0, 0, 60, 19, 5.8, 6.1, EDGE)
    m.box(0, 0, 34, 38, 5.8, 6.2, EDGE)
    m.box(0, 0, 58, 16.4, 5.8, 15.2, STONE, EDGE)
    m.box(0, 0, 30, 28.6, 5.8, 15.9, STONE, EDGE)
    m.box(0, 0, 20.6, 34, 5.8, 16.3, STONE, EDGE)
    m.taper(0, 0, 9.2, 9.2, 16, 19.2, STONE, 8, 22.5)
    m.box(0, 0, 12, 12, 19, 24.5, STONE)
    m.box(0, 0, 9, 9, 24, 28.5, STONE)
    spire(m, 0, 0, 28, 7.4, 52, plain)
    for a in (-1, 1):
        for b in (-1, 1):
            m.box(a * CORNER, b * CORNER, 4, 4, 5.8, 17.5, STONE)
            spire(m, a * CORNER, b * CORNER, 17.5, 3.2, 29, plain)
    if plain:
        return
    # Narrow piers stand out from every wall, and a carved frieze runs over the doors.
    for side in (-1, 1):
        y = side * 17
        for n in range(7):
            m.box(-9 + n * 3, y + side * .1, .7, .8, 6, 15.6, EDGE)
        m.box(0, y + side * .15, 19, .7, 12.4, 15.4, SHADE)
        for a in (-1, 1):
            for n in range(5):
                m.box(a * (16.6 + n * 2.8), side * 8.3, .7, .8, 6, 14.6, EDGE)
    for a in (-1, 1):
        for n in range(6):
            m.box(a * 29.1, -6.9 + n * 2.76, .8, .7, 6, 14.6, EDGE)
    m.box(0, 17.3, 5, 1, 6, 10.4, GOLD)
    m.box(0, 29.1, 12, .6, 0, 4.4, BLUE)
