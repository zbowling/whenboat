"""The mast of the bus ramp's bridge over Howard Street: one white pylon between the two roads, and a fan of cables down to either
side. highways.py draws the roads. x runs along the ramp, away from the Transit Center."""
PLACE = (-122.397694, 37.787462)
TURN = -23.1
SITE = [(-39, -1.6), (36, -1.6), (36, 1.6), (-39, 1.6)]
WHITE, CABLE, FOOT = "f3f2ec", "e4e6e4", "d8d6cd"
DECK, TOP = 10.4, 38.2


def draw(m, plain):
    n = 5 if plain else 10
    m.taper(0, 0, 1.5, .8, -1, TOP, WHITE, n)
    if not plain:
        m.box(0, 0, 5, 3.1, DECK, DECK + 1, FOOT)
    many = 3 if plain else 9
    for k in range(many):
        t = k / (many - 1)
        for end in (-37, 34):
            m.rod((end * (.3 + .7 * t), 0, DECK + .2), (0, 0, TOP - 9 + 8 * t), .3 if plain else .17, CABLE, 3)
