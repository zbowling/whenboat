"""Two Embarcadero Center: a pale concrete slab tower of stepped layers, between Front and Davis Streets."""
from landmarks.embarcadero_1 import tower

PLACE = (-122.398514, 37.794990)
TURN = 189.3
SITE = [(-41.0, -18.5), (-41.0, -4.9), (-37.1, -4.9), (-37.1, 5.1), (-40.7, 5.1), (-40.7, 18.5), (28.3, 18.4), (28.3, 11.5), (32.9, 11.5), (32.9, 7.4), (35.4, 7.4), (35.4, 2.0), (41.0, 2.0), (41.0, -12.9), (34.7, -12.9), (34.7, -18.5)]
# From the laser scan: left, right, front, back, top.
SLABS = [(-40, 31, -17.2, -11, 115.2),
         (-40, 37, -11, -5, 115.2),
         (-37.2, 36, -5, 0.2, 127.2),
         (-37.2, 31.2, 0.2, 6, 127.2),
         (-40, 29.5, 6, 12, 115.2),
         (-40, 25.6, 12, 17.3, 115.2)]


def draw(m, plain):
    tower(m, plain, SLABS, [(-9, .5, 26, 6, 126, 128.4), (18, 2, 7, 5, 126, 129)])
