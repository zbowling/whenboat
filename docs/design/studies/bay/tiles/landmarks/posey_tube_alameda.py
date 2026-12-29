"""The Posey Tube's Alameda entrance, on Webster Street: two towers with tiled roofs over the mouth, and the walled road down to it.
The heights and the middle of the ramp are from the laser scan, and the walls and windows are from photos."""
import portals

PLACE = (-122.2766258, 37.7874324)
TURN = 0.7
RAMP = [(0, 0), (0, -23), (0, -47), (.5, -71), (.6, -95), (.3, -127)]
OWN_GROUND = portals.cut(RAMP, 6.1)
SITE = portals.site(-12, -.2, 12, 20.6, OWN_GROUND)


def draw(m, plain):
    portals.posey(m, plain)
    portals.ramp(m, RAMP, 5.6, 2, portals.TAN, portals.TRIM, plain, True)
