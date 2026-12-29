"""Alcatraz's lighthouse of 1909: an eight-sided concrete tower 26 m tall, with a black lantern on a wider gallery."""
PLACE = (-122.422296, 37.826254)
SITE = [(-4, -4), (4, -4), (4, 4), (-4, 4)]

PALE, TRIM, IRON, GLASS = "e9e5d8", "d3cdbd", "3b4248", "9fc3d0"


def draw(m, plain):
    m.taper(0, 0, 3.3, 2.9, -2, 1.6, TRIM, 8)
    m.taper(0, 0, 2.7, 1.95, 1.6, 20, PALE, 8)
    m.taper(0, 0, 2.1, 2.9, 20, 20.8, TRIM, 8, top=IRON)
    if not plain:
        for z in (4.5, 9.5, 14.5):
            r = 2.7 - .75 * (z - 1.6) / 18.4
            for x, y in ((0, -r), (0, r)):
                m.box(x, y * .93, .8, .25, z, z + 1.7, IRON)
        for n in range(8):
            a, b = m.ring(0, 0, 2.7, 21.9, 8)[n], m.ring(0, 0, 2.7, 21.9, 8)[(n + 1) % 8]
            m.rod(a, b, .08, IRON, 3)
            m.rod((a[0], a[1], 20.8), a, .08, IRON, 3)
    m.taper(0, 0, 1.45, 1.45, 20.8, 23.6, GLASS, 8)
    m.taper(0, 0, 1.75, .2, 23.6, 25.2, IRON, 8)
    m.taper(0, 0, .25, .1, 25.2, 26, IRON, 6)
