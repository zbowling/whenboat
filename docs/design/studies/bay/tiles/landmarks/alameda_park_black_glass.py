"""Dark shopfront beside the waffle shop (Pho Nation). Known by:
1. a flat, all-black glass front with a plain straight parapet
2. a black sign band across the middle, its top edged by a thin light line
3. white "PHO NATION" on the band, over a small red strip
4. dark shop windows and a door below, on a low brick base
5. a short red brick pier at the right end of the windows
The sides and back are hidden by the neighbors or not photographed, so they are plain."""
PLACE = (-122.241821, 37.765799)
TURN = 61.0
# the usual margin, which takes in part of the taller neighbor to the right
SITE = [(9.0, -13.4), (-9.2, -11.9), (-9.2, 13.0), (9.1, 13.2)]
MACHINES = [(-2.9, 6.8, 1.1, 0.9, 6.7, 7.4)]
OUTLINE = [(7.5, -11.7), (7.6, 11.7), (-7.7, 11.6), (-7.7, -10.5)]
SLANT = (-.07, -11.8, 11.7)

L, R, F = -7.65, 7.55, -11.8     # the front's ends and its line


def bar(m, x0, x1, low, high, color, out):
    m.panel((x0, F), (x1, F), low, high, color, out)


def word(m, text, x, low, high, color, wide=.36, gap=.1, thick=.11, out=.3):
    """Block letters from upright and level bars."""
    mid = (low + high) / 2
    for c in text:
        if c == " ":
            x += .26
            continue
        a, b = x, x + wide
        left = lambda lo=low, hi=high: bar(m, a, a + thick, lo, hi, color, out)
        right = lambda lo=low, hi=high: bar(m, b - thick, b, lo, hi, color, out)
        level = lambda z: bar(m, a + thick, b - thick, z, z + thick, color, out)
        if c == "P":
            left(); level(high - thick); level(mid - thick / 2); right(mid - thick / 2, high)
        elif c == "H":
            left(); right(); level(mid - thick / 2)
        elif c == "O":
            left(); right(); level(high - thick); level(low)
        elif c == "A":
            left(); right(); level(high - thick); level(mid - thick / 2)
        elif c == "T":
            bar(m, a, b, high - thick, high, color, out)
            bar(m, a + (wide - thick) / 2, a + (wide + thick) / 2, low, high - thick, color, out)
        elif c == "I":
            bar(m, a + (wide - thick) / 2, a + (wide + thick) / 2, low, high, color, out)
        elif c == "N":
            left(); right()
            y = F - out
            m.face([(a + thick, y, high - .18), (b - thick, y, low), (b - thick, y, low + .18), (a + thick, y, high)], color)
        x += wide + gap


def draw(m, plain):
    wall, roof = "8d8a86", "d4d4d2"
    black, band, glass = "2c2f34", "222427", "19394e"
    # the shop: 6.8 m, with a low back room behind
    m.prism([(L, F), (R, F), (R, 10.4), (L, 10.4)], -1, 6.75, wall, roof)
    m.prism([(L, 10.4), (R, 10.4), (R, 11.7), (L, 11.7)], -1, 3.5, wall, roof)
    bar(m, L, R, -1, 6.75, black, .15)
    bar(m, L, R, 2.6, 3.6, band, .3)
    if plain:
        bar(m, -2.4, 1.5, 2.75, 3.45, "d9d6d2", .45)
        return
    bar(m, L, R, 6.63, 6.75, "5d6168", .3)       # the parapet's metal edge
    bar(m, L, R, 3.6, 3.72, "6a6e75", .3)        # the light line over the band
    bar(m, -1.05, -.93, 3.72, 6.63, "6a6e75", .3)  # the pipe down the upper glass
    for x in (-4.9, 2.4):                        # faint joints between the glass sheets
        bar(m, x, x + .08, 3.72, 6.63, "45494f", .3)
    bar(m, L + .1, R - .1, .45, 2.5, glass, .3)
    bar(m, L, R, -1, .45, "8a5548", .3)          # brick base
    for x in (-6.2, -4.3, -2.4, -.9, .25, 1.4, 2.6, 4.4, 6.0):
        bar(m, x - .05, x + .05, .45, 2.5, "50565e", .45)
    bar(m, -.9, 1.4, 2.12, 2.24, "50565e", .45)    # the door's head
    # end boards, and the brick pier at the right; the left end has only a low stub
    for a, b, top in ((L, -6.35, .6), (6.05, R, 1.05)):
        bar(m, a, b, -1, top, "96594a", .6)
        bar(m, a + .1, b - .1, top + .1, 2.35, "33373c", .6)
        bar(m, a, b, top - .1, top + .02, "ab7563", .75)
    # the sign
    word(m, "PHO NATION", -2.5, 2.96, 3.48, "f1eee9", out=.45)
    o = -2.5 + 2 * .46                           # the hook over the O
    bar(m, o + .12, o + .28, 3.53, 3.65, "f1eee9", .45)
    bar(m, -1.9, 1.1, 2.64, 2.88, "b5403c", .45)
    for a, b in ((-1.65, -1.25), (-.75, -.05), (.45, .85)):
        bar(m, a, b, 2.7, 2.82, "f1eee9", .6)
