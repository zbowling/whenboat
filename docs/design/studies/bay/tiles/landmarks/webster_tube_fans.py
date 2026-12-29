"""The Webster Street Tube's ventilation building in Oakland, across the street from the tube's mouth. From the laser scan and photos."""
import portals

PLACE = (-122.2734455, 37.7964056)
TURN = -22.8
SITE = [(-12, -12.3), (12, -12.3), (12, 12.3), (-12, 12.3)]


def draw(m, plain):
    portals.fans(m, 0, 0, 0, plain)
