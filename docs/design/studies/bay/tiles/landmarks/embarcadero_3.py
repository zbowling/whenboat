"""Three Embarcadero Center: a pale concrete slab tower of stepped layers, between Davis and Drumm Streets."""
from landmarks.embarcadero_1 import tower

PLACE = (-122.397353, 37.795124)
TURN = 188.7
SITE = [(-32.6, -18.9), (-32.6, -15.6), (-40.9, -15.6), (-40.9, 2.6), (-34.5, 2.6), (-34.5, 12.1), (-29.9, 12.1), (-29.9, 18.9), (40.9, 18.9), (40.9, 2.2), (37.9, 2.2), (37.9, -6.3), (40.5, -6.4), (40.5, -18.9)]
# From the laser scan: left, right, front, back, top.
SLABS = [(-31.6, 39.3, -17.6, -12.6, 115.2),
         (-37.6, 39.3, -12.6, -6.5, 115.2),
         (-36.5, 36, -6.5, -0.8, 127.2),
         (-34.3, 36, -0.8, 4.6, 127.2),
         (-31.3, 39, 4.6, 10.6, 115.2),
         (-26.4, 39, 10.6, 17, 115.2)]


def draw(m, plain):
    tower(m, plain, SLABS, [(-8, -1, 24, 7, 126, 128.3), (18, -2, 6, 5, 126, 128.8)])
