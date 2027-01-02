"""Webster Street, block 3 north of Central Avenue. Names give the side and distance in metres."""
from math import cos, pi, sin, sqrt


def west_226(front, W, D, H):
    wall = 'B9C9C0'
    trim = 'DADED3'
    shade = '81958C'
    glass = '243B48'
    dark = '203732'
    wood = '896B46'
    gold = 'D7B47A'
    green = '096047'
    front.box(0, W, 0, H, -D, -0.38, wall)
    front.box(0, W, 3.63, H, -0.38, 0, wall)
    front.box(0, W, H - 0.13, H, -0.42, 0.09, shade)
    front.box(0, W, H - 0.09, H, -0.44, 0.15, trim)
    front.box(0, W, H - 0.16, H - 0.13, -D, -0.42, 'A1AAA0')

    def band(a, b, y, h, d, c):
        front.box(a, b, y, y + h, 0, d, c)
    band(0, W, 4.86, 0.09, 0.09, shade)
    band(0, W, 4.95, 0.09, 0.16, trim)
    band(0, W, 3.64, 0.13, 0.19, trim)
    band(0, W, 3.77, 0.08, 0.12, shade)
    band(0, W, 3.85, 0.1, 0.17, trim)
    band(0, W, 3.95, 0.1, 0.07, 'CDD5C8')
    band(0, W, 6.76, 0.06, 0.055, shade)

    def canopy(a, b):
        y = 6.91
        front.poly([(a, y, 0.04), (b, y, 0.04), (b + 0.11, y - 0.39, 1.03), (a - 0.11, y - 0.39, 1.03)], green)
        front.box(a - 0.11, b + 0.11, y - 0.57, y - 0.39, 0.99, 1.05, '064634')
        for x, s in [(a, -1), (b, 1)]:
            front.poly([(x, y, 0.04), (x + s * 0.11, y - 0.39, 1.03), (x + s * 0.11, y - 0.57, 1.03), (x, y - 0.57, 0.04)], '124D3B')
            front.beam((x, 6.26, 0.07), (x + s * 0.1, 6.38, 0.99), 0.035, dark)
        for i in range(1, 4):
            x = a + (b - a) * i / 4
            front.beam((x, y + 0.012, 0.04), (x, y - 0.378, 1.03), 0.019, '20735A')
    for a, b in [(0.16, 2.55), (4.55, 7.36), (9.46, 12.3)]:
        front.panel(a - 0.09, b + 0.09, 5.05, 6.79, 0.012, shade)
        front.window(a, b, 5.12, 6.72, 0.025, '63756B', glass, 3, 1)
        for i in range(3):
            x = a + (b - a) * (i + 0.5) / 3
            front.panel(x - 0.23, x - 0.17, 5.25, 6.31, 0.065, '415562')
        front.box(a - 0.13, b + 0.13, 5.02, 5.13, 0.02, 0.21, 'E0D6B9')
        canopy(a - 0.22, b + 0.22)
    for a, b in [(0, 0.34), (5.9, 6.14), (12.05, 12.32), (W - 0.22, W)]:
        front.box(a, b, 0, 3.63, -0.38, 0.055, wall)
        front.box(a, b, 0, 0.28, 0.055, 0.12, shade)
        front.box(a, b, 3.42, 3.62, 0.055, 0.13, trim)

    def entry(a, b, c):
        front.box(a, b, 0, 0.09, -0.38, 0.14, 'B3A58B')
        front.panel(a, b, 0.09, 2.27, -0.365, dark)
        front.window(a + 0.1, b - 0.1, 0.22, 2.19, -0.34, c, glass, 1, 1)
        front.box(a + 0.13, b - 0.13, 0.19, 0.63, -0.245, -0.2, c)
        front.box(b - 0.28, b - 0.22, 0.87, 1.2, -0.23, -0.16, gold)
        for x in [a, b - 0.078]:
            front.box(x, x + 0.078, 0.09, 2.3, -0.37, 0.07, c)
        front.box(a, b, 2.23, 2.32, -0.37, 0.08, c)

    def display(a, b, c, n):
        front.box(a, b, 0, 0.43, -0.38, 0.05, c)
        front.window(a, b, 0.43, 2.27, -0.08, c, glass, n, 1)
        front.box(a - 0.015, b + 0.015, 0.39, 0.47, 0.02, 0.15, gold)
        front.box(a, b, 2.22, 2.33, -0.1, 0.09, c)
        for i in range(n):
            x = a + (b - a) * (i + 0.18) / n
            front.panel(x, x + 0.055, 0.61, 2.1, -0.045, '405562')
        for i in range(1, 6):
            x = a + (b - a) * i / 6
            front.box(x - 0.025, x + 0.025, 2.12, 2.18, 0.011, 0.055, 'F6C672')
    display(0.34, 2.56, '23513F', 2)
    entry(2.56, 3.68, '275442')
    display(3.68, 5.9, '23513F', 2)
    display(6.14, 7.95, dark, 2)
    entry(7.95, 9.49, dark)
    display(9.49, 12.05, dark, 2)
    for a, b, n in [(0.34, 5.9, 8), (6.14, 9.49, 5), (9.49, 12.05, 4)]:
        front.window(a, b, 2.48, 3.58, -0.13, '62756A', '30434A', n, 1)
        front.box(a, b, 2.29, 2.52, -0.3, 0.11, trim)
        front.box(a, b, 2.28, 2.32, 0.11, 0.15, wood)
    front.box(0.34, 5.9, 2.3, 2.54, 0.11, 0.175, 'CDBB92')
    front.box(0.34, 5.9, 2.49, 2.54, 0.175, 0.2, 'E6D5AC')
    for a, b in [(0.42, 2.48), (3.76, 5.83), (9.56, 11.98)]:
        for i in range(7):
            x = a + (b - a) * (i + 0.5) / 7
            front.panel(x - 0.045, x + 0.045, 0.69, 1.13, 0.016, 'B58A52')
    front.box(7.76, 9.57, 2.36, 2.58, 0.13, 0.21, '344657')
    front.box(9.6, 10.43, 2.37, 2.55, 0.13, 0.2, '395579')
    front.box(12.32, W - 0.22, 0, 3.63, -0.38, -0.32, '182927')
    entry(12.52, W - 0.39, '303B33')
    front.window(12.38, W - 0.28, 2.36, 3.56, -0.29, dark, '182A31', 2, 1)
    front.box(12.32, W - 0.22, 2.27, 2.37, -0.32, 0.03, dark)


def east_227(front, W, D, H):
    stucco = 'B88B68'
    cap = 'D2A77E'
    stone = 'D9BF99'
    cream = 'EAD4AE'
    shadow = '735441'
    frame = '302F2C'
    glass = '203847'
    bronze = '886647'
    front.box(0, W, 0, H - 0.09, -D, -0.52, stucco)
    front.box(0, W, 3.25, H - 0.09, -0.52, 0, stucco)
    front.box(0, W, H - 0.09, H, -D, 0.075, cap)
    front.box(0, W, 3.18, 3.31, -0.52, 0.075, shadow)
    front.box(0, W, 3.27, 3.35, 0.075, 0.14, cap)
    front.box(0, W, 3.12, 3.18, -0.52, 0.115, cream)
    front.box(0, W, 3.02, 3.12, -0.52, 0.055, bronze)
    for a, b in [(0, 0.16), (2.28, 3.43), (7.86, 8.13), (9.17, W)]:
        front.box(a, b, 0, 3.02, -0.52, 0, stone)
        front.box(a, b, 0, 0.14, 0, 0.055, shadow)
        front.box(a, b, 1.15, 1.23, 0, 0.055, cream)
        front.box(a, b, 2.89, 3.02, 0, 0.075, cream)
        for j in range(11):
            y = 1.25 + j * 0.147
            front.panel(a, b, y, y + 0.015, 0.008, 'B69B77')
            x = a + 0.14 + j % 2 * 0.16
            while_x = 0
            for k in range(4):
                u = x + k * 0.33
                if u + 0.012 < b:
                    front.panel(u, u + 0.012, y + 0.015, y + 0.147, 0.009, 'B69B77')
    for a, b, n in [(0.16, 2.28, 2), (3.43, 7.86, 4)]:
        front.box(a, b, 0, 0.68, -0.52, 0, stone)
        front.box(a, b, 0.68, 0.76, -0.52, 0.085, cream)
        front.box(a, b, 0.76, 3.02, -0.52, -0.13, frame)
        front.window(a + 0.045, b - 0.045, 0.82, 2.65, -0.12, frame, '182E38', n, 1)
        front.window(a + 0.045, b - 0.045, 2.66, 2.97, -0.12, frame, '304856', n * 2, 1)
        front.box(a, b, 2.49, 2.57, -0.13, 0.018, bronze)
        front.box(a, b, 0.76, 0.81, -0.13, 0.015, bronze)
        for i in range(n):
            x = a + (b - a) * i / n
            front.panel(x + 0.1, x + 0.16, 0.92, 2.42, -0.018, '364C54')
        for i in range(int((b - a) / 0.38)):
            x = a + 0.19 + i * 0.38
            front.poly([(x - 0.175, 0.37, 0.012), (x, 0.19, 0.012), (x + 0.175, 0.37, 0.012), (x, 0.55, 0.012)], 'C2A47F')
    for x in [2.57, 3.13]:
        for y in [0.34, 0.89]:
            front.extrude([(x - 0.255, y), (x, y - 0.25), (x + 0.255, y), (x, y + 0.25)], 0.003, 0.025, 'B39774')
    for x in [2.85, 8.01, 9.29]:
        front.box(x - 0.04, x + 0.04, 2.13, 2.48, 0.02, 0.18, frame)
        front.box(x - 0.085, x + 0.085, 2.19, 2.41, 0.18, 0.29, 'E4B46C')
        front.box(x - 0.115, x + 0.115, 2.41, 2.47, 0.14, 0.32, frame)
    front.box(8.13, 9.17, 0, 0.085, -0.52, 0.08, cream)
    front.box(8.13, 9.17, 0.085, 3.02, -0.52, -0.39, frame)
    front.window(8.23, 9.07, 0.37, 2.41, -0.38, frame, '192F3A', 1, 1)
    front.window(8.21, 9.09, 2.5, 2.96, -0.38, bronze, glass, 2, 1)
    front.box(8.25, 9.05, 0.12, 0.35, -0.39, -0.31, '45362B')
    front.box(8.89, 8.93, 0.97, 1.34, -0.29, -0.22, 'D5A35B')
    for a, b, n in [(0, 2.4, 24), (3.2, 8.03, 48)]:
        for i in range(n):
            l = a + (b - a) * i / n
            r = a + (b - a) * (i + 1) / n
            c = ['91897B', 'BDB5A4'][i % 2]
            front.poly([(l, 3.86, 0.015), (r, 3.86, 0.015), (r, 2.68, 1.12), (l, 2.68, 1.12)], c)
            front.extrude([(l, 2.69), (r, 2.69), (r, 2.53), ((l + r) / 2, 2.49), (l, 2.53)], 1.105, 1.145, c)
        for x in [a, b]:
            front.poly([(x, 3.86, 0.015), (x, 2.68, 0.015), (x, 2.68, 1.12)], '867D6E')
        front.beam((a, 2.68, 1.1), (b, 2.68, 1.1), 0.04, shadow)
    for y in [3.83, 4.83]:
        front.box(9.18, 9.26, y, y + 0.065, 0, 1.27, frame)
    for x in [9.15, 9.29]:
        front.poly([(x, 3.64, 0.26), (x, 4.93, 0.26), (x, 5.08, 1.03), (x, 4.98, 1.35), (x, 4.64, 1.48), (x, 3.96, 1.16)], frame)
        for i in range(16):
            t = i * pi / 8
            s = (i + 1) * pi / 8
            front.beam((x, 4.59 + 0.34 * cos(t), 0.98 + 0.34 * sin(t)), (x, 4.59 + 0.34 * cos(s), 0.98 + 0.34 * sin(s)), 0.026, cream)
    front.box(9.15, 9.29, 3.7, 4.92, 0.26, 0.32, bronze)
    front.box(9.14, 9.3, 3.72, 4.92, 0.32, 1.04, frame)


def east_237(front, W, D, H):
    plaster = 'D3BDA0'
    edge = 'E6D1B1'
    dark = '35383A'
    black = '20272B'
    tile = '552D39'
    grout = 'AB796C'
    glass = '223A49'
    gold = 'D5A35E'
    front.box(0, W, 0, 3.91, -D, -0.72, plaster)
    front.box(0, W, 2.59, 3.91, -0.72, 0, plaster)

    def step(a, b, y, h, r):
        p = [(a, y), (b, y), (b, h - r)]
        for i in range(1, 7):
            t = i * pi / 12
            p.append((b - r + r * cos(t), h - r + r * sin(t)))
        for i in range(7):
            t = pi / 2 + i * pi / 12
            p.append((a + r + r * cos(t), h - r + r * sin(t)))
        front.extrude(p, -0.46, 0, plaster)
        for i in range(2, len(p) - 1):
            x, u = p[i]
            v, w = p[i + 1]
            front.beam((x, u, 0.022), (v, w, 0.022), 0.055, edge)
    step(0.86, 6.07, 3.91, 4.43, 0.42)
    step(1.22, 5.67, 4.43, 5.13, 0.51)
    front.box(0, W, 3.91, 3.97, -D, -0.46, edge)
    front.box(0, 0.86, 3.91, 4.37, -0.46, 0, plaster)
    front.box(0, 0.86, 4.37, 4.43, -0.46, 0.035, edge)
    front.box(6.07, W, 3.87, 3.94, -0.46, 0.055, edge)
    for a, b in [(1.88, 2.37), (3.03, 3.53)]:
        front.box(a, b, 2.56, 5.38, -0.23, 0.115, dark)
        front.box(a, b, 5.38, 5.43, -0.25, 0.15, '545454')
    front.box(2.37, 3.03, 2.55, H, -0.28, 0.16, plaster)
    front.box(2.37, 3.03, H - 0.07, H, 0.16, 0.21, edge)
    front.box(0, W, 2.12, 2.61, -0.72, 0.095, dark)
    front.box(0, W, 2.08, 2.14, -0.72, 0.15, black)
    for x in [0.94, 4.38]:
        for r, z, c in [(0.27, 0.14, black), (0.208, 0.16, 'A2957E'), (0.17, 0.18, 'E7D6B4')]:
            front.extrude([(x + r * cos(i * pi / 10), 2.65 + r * sin(i * pi / 10)) for i in range(20)], 0.095, z, c)
        for i in range(-2, 3):
            y = 2.65 + i * 0.06
            w = sqrt(0.17 * 0.17 - i * 0.06 * (i * 0.06))
            front.box(x - w, x + w, y - 0.014, y + 0.014, 0.18, 0.21, dark)

    def base(a, b, z):
        front.box(a, b, 0, 0.63, -0.72, z, grout)
        n = max(1, round((b - a) / 0.145))
        for i in range(n):
            for j in range(4):
                l = a + (b - a) * i / n
                r = a + (b - a) * (i + 1) / n
                front.panel(l + 0.008, r - 0.008, 0.015 + j * 0.15, 0.153 + j * 0.15, z + 0.009, tile)
        front.box(a, b, 0.61, 0.68, z, z + 0.065, 'CA947B')
    for a, b, n in [(0, 1.29, 1), (3.71, W, 3)]:
        base(a, b, 0)
        front.box(a, b, 0.68, 2.08, -0.72, -0.13, black)
        front.window(a + 0.035, b - 0.035, 0.7, 1.8, -0.12, '534847', glass, n, 1)
        front.window(a + 0.035, b - 0.035, 1.82, 2.065, -0.12, black, '304956', n * 2, 1)
        front.panel(a + 0.08, b - 0.08, 0.78, 1.69, -0.021, 'B5B7A6')
        for j in range(8):
            y = 0.82 + j * 0.103
            front.panel(a + 0.085, b - 0.085, y, y + 0.009, -0.017, '969C91')
        for i in range(1, n):
            x = a + (b - a) * i / n
            front.box(x - 0.028, x + 0.028, 0.68, 2.08, -0.022, 0.035, dark)
        for i in range(n * 5):
            x = a + 0.095 + i * (b - a) / (n * 5)
            front.box(x - 0.023, x + 0.023, 1.98, 2.035, 0.012, 0.06, 'FFD48B')
    for x in [1.29, 3.55]:
        front.box(x, x + 0.16, 0, 2.08, -0.72, 0, plaster)
        base(x, x + 0.16, 0.015)
    front.box(1.45, 3.55, 0, 0.075, -0.72, 0.065, 'BF9E83')
    front.box(1.45, 3.55, 0.075, 2.08, -0.72, -0.62, black)
    for a, b in [(1.49, 2.39), (2.61, 3.51)]:
        front.window(a, b, 0.42, 1.86, -0.61, '493D35', '182E38', 1, 1)
        front.box(a, b, 0.1, 0.41, -0.62, -0.53, '493832')
        front.box(b - 0.15, b - 0.1, 0.94, 1.22, -0.52, -0.44, gold)
    front.box(2.39, 2.61, 0.075, 2.08, -0.62, -0.28, plaster)
    front.box(2.39, 2.61, 0.075, 0.49, -0.28, -0.25, tile)
    for i in range(12):
        t = i * pi / 12
        s = (i + 1) * pi / 12
        a = (2.5 + 1.54 * cos(t), 2.13, 0.1 + 1.17 * sin(t))
        b = (2.5 + 1.54 * cos(s), 2.13, 0.1 + 1.17 * sin(s))
        front.poly([a, b, (2.5, 2.77, 0.1)], ['20292C', '263134'][i % 2])
        front.poly([a, b, (b[0], 2.01, b[2]), (a[0], 2.01, a[2])], black)
    for r, c, z in [(0.315, black, 0.052), (0.233, 'C4BBA1', 0.065), (0.185, '283337', 0.076), (0.135, 'A3ACA1', 0.087)]:
        front.extrude([(5.03 + r * cos(i * pi / 9), 1.29 + r * sin(i * pi / 9)) for i in range(18)], 0.036, z, c)
    front.box(0.12, 0.96, 1.18, 1.27, 0.018, 0.046, 'D95447')
    front.box(0.28, 0.8, 1.31, 1.38, 0.018, 0.046, 'EE8060')


def west_240(front, W, D, H):
    wall = 'BACAC1'
    light = 'DCE0D5'
    edge = '81958B'
    glass = '253C4B'
    frame = '354940'
    green = '095B43'
    brass = 'C89C62'
    base = '233832'
    front.box(0, W, 0, H, -D, -0.42, wall)
    front.box(0, W, 3.66, H, -0.42, 0, wall)
    front.box(0, W, H - 0.16, H - 0.08, -0.44, 0.066, edge)
    front.box(0, W, H - 0.08, H, -0.47, 0.13, light)
    for y, h, d, c in [(4.91, 0.085, 0.09, edge), (4.995, 0.09, 0.15, light), (3.66, 0.12, 0.19, light), (3.78, 0.08, 0.1, edge), (3.86, 0.12, 0.16, light), (3.98, 0.07, 0.07, 'CDD7CB'), (6.8, 0.055, 0.045, edge)]:
        front.box(0, W, y, y + h, 0, d, c)

    def upper(a, b, n):
        front.panel(a - 0.08, b + 0.08, 5.085, 6.83, 0.012, edge)
        front.window(a, b, 5.15, 6.77, 0.028, '64776D', glass, n, 1)
        for i in range(n):
            x = a + (i + 0.24) * (b - a) / n
            front.panel(x, x + 0.075, 5.28, 6.43, 0.064, '405868')
        front.box(a - 0.12, b + 0.12, 5.055, 5.16, 0.018, 0.19, 'DED6BC')
        l = a - 0.26
        r = b + 0.26
        front.poly([(l, 7.02, 0.045), (r, 7.02, 0.045), (r + 0.1, 6.63, 0.86), (l - 0.1, 6.63, 0.86)], green)
        front.box(l - 0.1, r + 0.1, 6.45, 6.63, 0.82, 0.88, '064633')
        for x, s in [(l, -1), (r, 1)]:
            front.poly([(x, 7.02, 0.045), (x + s * 0.1, 6.63, 0.86), (x + s * 0.1, 6.45, 0.86), (x, 6.45, 0.045)], '104C39')
            front.beam((x, 6.31, 0.07), (x + s * 0.1, 6.47, 0.81), 0.035, frame)
        for i in range(1, 4):
            x = l + (r - l) * i / 4
            front.beam((x, 7.03, 0.045), (x, 6.64, 0.86), 0.018, '1A7154')
    upper(1.74, 4.48, 3)
    upper(6.26, 8.54, 3)
    upper(10.38, 12.79, 3)
    for a, b in [(0, 0.15), (1.55, 1.78), (6.18, 6.41), (8.48, 8.68), (13.02, W)]:
        front.box(a, b, 0, 3.66, -0.42, 0.055, wall)
        front.box(a, b, 0, 0.24, 0.055, 0.115, edge)
        front.box(a, b, 3.48, 3.65, 0.055, 0.13, light)

    def door(a, b, y, c):
        front.panel(a, b, 0.08, y, -0.403, '172D2B')
        front.box(a, b, 0, 0.085, -0.42, 0.13, 'B5A98E')
        for x in [a, b - 0.09]:
            front.box(x, x + 0.09, 0.085, y, -0.41, 0.055, c)
        front.window(a + 0.13, b - 0.13, 0.19, y - 0.09, -0.38, c, glass, 1, 1)
        front.box(a + 0.17, b - 0.17, 0.16, 0.62, -0.285, -0.24, c)
        front.box(b - 0.33, b - 0.28, 0.86, 1.2, -0.27, -0.2, brass)
        front.box(a, b, y - 0.08, y, -0.4, 0.08, c)

    def shop(a, b, y, c, n):
        front.box(a, b, 0, 0.44, -0.42, 0.045, c)
        front.window(a, b, 0.44, y, -0.1, c, glass, n, 1)
        front.box(a, b, 0.39, 0.47, 0.005, 0.14, brass)
        for i in range(n):
            x = a + (i + 0.18) * (b - a) / n
            front.panel(x, x + 0.06, 0.61, y - 0.16, -0.067, '455D69')
        front.box(a, b, y - 0.07, y, -0.14, 0.075, c)
    door(0.15, 1.55, 2.51, base)
    front.window(0.15, 1.55, 2.51, 3.61, -0.31, base, '182D34', 1, 1)
    shop(1.78, 3.21, 2.44, '514738', 1)
    door(3.21, 4.73, 2.44, '614A37')
    shop(4.73, 6.18, 2.44, '514738', 1)
    for a, b in [(1.8, 3.18), (4.76, 6.15)]:
        front.box(a, b, 0.45, 0.72, 0.015, 0.105, 'A39B82')
        front.box(a, b, 0.72, 0.79, 0.015, 0.14, 'D1C3A1')
    front.box(1.78, 6.18, 2.44, 2.8, -0.4, 0.1, 'C2C5AE')
    front.box(1.75, 6.21, 2.76, 2.85, 0.08, 0.18, light)
    front.window(1.78, 6.18, 2.85, 3.46, -0.1, 'B5BBAA', '34464A', 7, 1)
    front.box(1.78, 6.18, 3.46, 3.66, -0.42, 0.07, light)
    front.box(6.41, 8.48, 0, 3.66, -0.42, -0.35, base)
    door(6.49, 7.46, 2.66, '174A3D')
    door(7.46, 8.4, 2.66, '245144')
    front.box(6.41, 8.48, 2.66, 3.66, -0.35, 0.015, base)
    for a, b in [(6.51, 7.34), (7.53, 8.36)]:
        front.window(a, b, 2.98, 3.53, 0.025, 'C0C6B6', '263538', 1, 1)
    shop(8.68, 10.39, 2.88, '684C32', 2)
    door(10.39, 11.51, 2.88, '725135')
    shop(11.51, 13.02, 2.88, '684C32', 2)
    front.window(8.68, 13.02, 2.88, 3.44, -0.1, frame, '35474B', 6, 1)
    front.box(8.68, 13.02, 3.44, 3.66, -0.42, 0.11, light)
    front.box(9.35, 12.45, 3.53, 3.96, 0.19, 0.33, '166B9F')
    front.box(9.39, 12.41, 3.56, 3.6, 0.33, 0.35, '85BBCC')
    for a, b in [(8.78, 10.3), (11.6, 12.93)]:
        for i in range(5):
            x = a + (b - a) * (i + 0.5) / 5
            front.panel(x - 0.065, x + 0.065, 0.89, 1.35, 0.012, 'A87946')
        front.box(a, b, 2.73, 2.8, 0.01, 0.1, 'B58A56')
    for a, b in [(8.79, 10.28), (11.62, 12.92)]:
        front.panel(a, b, 0.51, 0.78, 0.008, 'D8D3AE')
        for i in range(4):
            x = a + (i + 0.5) * (b - a) / 4
            front.box(x - 0.035, x + 0.035, 2.64, 2.73, 0.012, 0.06, 'FFD18A')


def east_245(front, W, D, H):
    brick = 'DCC197'
    light = 'EBD5AD'
    shade = 'A28461'
    red = 'A92039'
    lip = '791B30'
    navy = '24283A'
    wood = 'C68B59'
    glass = '263E4A'
    trim = 'EDD6A6'
    front.box(0, W, 0, 4.77, -D, -0.64, brick)
    front.box(0, W, 2.64, 4.77, -0.64, 0, brick)
    front.box(0, W, 4.77, 4.81, -D, -0.4, brick)
    front.extrude([(0, 4.77), (W, 4.77), (W, 4.86), (2.83, H - 0.075), (0, 4.91)], -0.4, 0, brick)
    for x, y, u, v in [(0, 4.91, 2.83, H - 0.075), (2.83, H - 0.075, W, 4.86)]:
        front.beam((x, y, 0.04), (u, v, 0.04), 0.13, light)
        front.beam((x, y - 0.115, 0.019), (u, v - 0.115, 0.019), 0.055, shade)
    for y in [3.59, 3.72, 3.85, 3.98, 4.11, 4.24, 4.37, 4.5, 4.63]:
        front.panel(0, W, y, y + 0.012, 0.004, 'D6B481')
    for x in [0.08, W - 0.12]:
        front.box(x - 0.08, x + 0.08, 4.71, 4.91, -0.12, 0.115, light)
        front.box(x - 0.08, x + 0.08, 4.69, 4.73, 0, 0.14, shade)
    for r, z, c in [(0.255, 0.055, shade), (0.231, 0.108, light), (0.168, 0.119, 'D1AE7C'), (0.14, 0.125, brick)]:
        front.extrude([(2.83 + r * cos(i * pi / 12), 4.65 + r * sin(i * pi / 12)) for i in range(24)], 0.006, z, c)
    front.box(2.74, 2.92, 5.01, H, -0.12, 0.16, shade)
    front.box(0, 6.19, 3.39, 3.48, 0, 0.115, light)
    front.box(0, 6.19, 3.35, 3.39, 0, 0.065, shade)
    front.box(0, 6.19, 2.76, 3.35, 0, 0.035, trim)
    for i in range(5):
        a = i * 1.218
        b = a + 1.218
        front.window(a + 0.04, b - 0.055, 2.87, 3.29, 0.038, shade, '34433F', 1, 1)
        front.poly([(a + 0.11, 3.1, 0.052), (a + 0.11, 3.225, 0.052), (b - 0.12, 3.225, 0.052), (b - 0.12, 3.16, 0.052)], '57615A')
        front.box(b - 0.055, b + 0.04, 2.78, 3.36, 0.035, 0.165, light)
    front.box(0, 6.21, 2.74, 2.82, 0.035, 0.18, light)
    front.box(6.14, W, 0, 3.35, -0.64, 0, brick)
    front.box(6.14, W, 0, 0.16, 0, 0.05, shade)
    for j in range(19):
        y = 0.22 + j * 0.16
        front.panel(6.15, W, y, y + 0.012, 0.008, 'D5B280')
    for a, b in [(0, 2.75), (4.45, 6.14)]:
        front.box(a, b, 0, 0.82, -0.64, 0, navy)
        front.box(a, b, 0.82, 0.9, -0.64, 0.068, light)
        front.box(a, b, 0.9, 2.64, -0.64, -0.135, '423733')
        front.window(a + 0.025, b - 0.025, 0.91, 2.51, -0.125, '68513F', glass, 1, 1)
        for x in [a + 0.025, b - 0.065]:
            front.box(x, x + 0.04, 0.89, 2.62, -0.132, 0.028, trim)
        for j in range(1, 5):
            front.panel(a, b, j * 0.16, j * 0.16 + 0.009, 0.005, '3B3C4A')
    for i in range(3):
        a = 0.058 + i * 0.88
        front.box(a, a + 0.872, 0.925, 2.46, -0.035, 0.013, ['C88E5C', 'D19A67', 'C38A59'][i])
        for j in range(4):
            y = 1.01 + j * 0.43
            front.panel(a + 0.04, a + 0.064, y, y + 0.024, 0.016, '77573C')
    front.panel(4.54, 6.04, 0.96, 2.38, -0.024, '82745D')
    front.poly([(4.54, 0.96, 0.001), (5.4, 0.96, 0.001), (4.54, 1.17, 0.001)], '584E40')
    front.box(5.82, 6.015, 2.05, 2.34, -0.018, 0.015, '292925')
    front.box(2.75, 4.45, 0, 0.085, -0.64, 0.09, 'B49A80')
    front.box(2.75, 4.45, 0.085, 2.64, -0.64, -0.56, '392D2A')
    for a, b in [(2.75, 3.07), (4.13, 4.45)]:
        front.box(a, b, 0.085, 0.845, -0.56, -0.025, navy)
        front.box(a, b, 0.845, 0.9, -0.56, 0.016, trim)
        front.window(a, b, 0.92, 2.49, -0.55, '705345', glass, 1, 1)
    front.box(3.07, 4.13, 0.085, 2.49, -0.56, -0.47, lip)
    front.window(3.2, 4, 0.55, 2.29, -0.46, '702330', '172B32', 1, 1)
    front.box(3.21, 3.99, 1.82, 1.865, -0.37, -0.345, '50242B')
    front.box(3.16, 4.04, 0.16, 0.41, -0.47, -0.425, red)
    front.box(3.93, 3.98, 0.93, 1.2, -0.365, -0.29, 'DBAE65')
    front.poly([(0, 2.86, 0.17), (6.15, 2.86, 0.17), (6.29, 2.49, 0.97), (0, 2.49, 0.97)], red)
    front.box(0, 6.29, 2.35, 2.49, 0.94, 0.99, lip)
    front.box(0, 6.29, 2.46, 2.5, 0.99, 1.015, 'CA4050')
    front.poly([(6.15, 2.86, 0.17), (6.29, 2.49, 0.97), (6.29, 2.35, 0.97), (6.15, 2.35, 0.17)], '912437')
    for x in [0.12, 2.74, 4.46, 6.11]:
        front.beam((x, 2.04, 0.025), (x, 2.43, 0.91), 0.035, '604339')


def west_251(front, W, D, H):
    brick = '814632'
    brick2 = '98583E'
    cap = 'AD7151'
    shadow = '58362D'
    dark = '242D32'
    black = '19282E'
    glass = '203844'
    gold = 'DA9538'
    sand = 'D9C2A1'
    W2 = W / 2
    front.box(0, W, 0, 4.3, -D, -0.35, brick)
    front.box(0, W, 4.3, 4.63, -D, 0, brick)
    front.box(0.12, W - 0.12, 4.63, 4.68, -D + 0.12, -0.46, '786B60')
    front.box(0, 0.13, 4.63, 4.86, -D, -0.35, brick2)
    front.box(W - 0.13, W, 4.63, 4.86, -D, -0.35, brick2)
    front.extrude([(0, 4.63), (W, 4.63), (W, 4.89), (W2, 5.6), (0, 4.89)], -0.35, 0, brick)
    front.box(3.28, 6.38, 5.26, H, -0.36, 0.025, brick)
    front.box(3.22, 6.44, H - 0.1, H, -0.39, 0.105, cap)
    for x0, x1, y0, y1 in [(0, 3.28, 4.89, 5.37), (6.38, W, 5.37, 4.89)]:
        front.extrude([(x0, y0 - 0.07), (x1, y1 - 0.07), (x1, y1 + 0.035), (x0, y0 + 0.035)], -0.38, 0.09, cap)
        front.extrude([(x0, y0 - 0.14), (x1, y1 - 0.14), (x1, y1 - 0.07), (x0, y0 - 0.07)], 0, 0.045, shadow)
    for a, b in [(0, 0.42), (W - 0.43, W)]:
        front.box(a, b, 0, 4.88, -0.35, 0.065, brick2)
        front.box(a, b, 0, 0.19, 0.065, 0.115, shadow)
        front.box(a, b, 4.76, 4.91, 0.065, 0.14, cap)
        for i in range(1, 36):
            y = i * 0.13
            front.box(a + 0.012, b - 0.012, y, y + 0.012, 0.066, 0.075, 'C48564')
    front.box(0.42, W - 0.43, 0, 4.3, -0.35, -0.13, dark)
    front.box(0.42, W - 0.43, 4.02, 4.3, -0.13, 0.025, brick)
    front.box(0.37, W - 0.38, 4.04, 4.14, 0.025, 0.13, cap)
    front.box(0.42, W - 0.43, 4.14, 4.19, 0.025, 0.07, shadow)
    for i in range(43):
        x = 0.47 + i * 0.204
        front.box(x, x + 0.102, 4.21, 4.36, 0.03, 0.085, brick2)
    front.panel(3.22, 6.43, 4.49, 5.12, 0.035, '74402F')
    for y in [4.43, 5.12]:
        front.box(3.14, 6.51, y, y + 0.065, 0.036, 0.105, cap)
    for x in [3.14, 6.445]:
        front.box(x, x + 0.065, 4.495, 5.12, 0.036, 0.105, cap)
    for x in [3.32, 6.25]:
        front.box(x, x + 0.08, 4.7, 4.86, 0.04, 0.085, brick2)
    front.box(0.42, W - 0.43, 2.82, 4.02, -0.13, 0.15, '30383E')
    front.box(0.41, W - 0.42, 3.97, 4.035, 0.15, 0.22, '42494B')
    front.box(0.42, W - 0.43, 2.79, 2.88, 0.15, 0.32, '141F26')
    front.poly([(0.42, 2.82, 0.15), (W - 0.43, 2.82, 0.15), (W - 0.43, 2.72, 0.34), (0.42, 2.72, 0.34)], black)
    front.box(0.42, W - 0.43, 2.67, 2.73, 0.3, 0.35, '17232B')
    front.box(3.34, 6.36, 2.86, 3.98, 0.15, 0.245, '96918A')
    front.box(3.39, 6.31, 2.91, 3.93, 0.245, 0.26, 'DBD8CF')
    for y in [2.98, 3.84]:
        front.box(3.47, 6.23, y, y + 0.018, 0.26, 0.275, 'ADA79B')
    for x in [3.47, 6.21]:
        front.box(x, x + 0.018, 2.998, 3.84, 0.26, 0.275, 'ADA79B')
    for a, b in [(0.42, 3.88), (5.71, W - 0.43)]:
        front.box(a, b, 0, 2.79, -0.13, 0.015, dark)
        front.box(a, b, 0, 0.13, 0.015, 0.065, black)

    def display(a, b, n):
        front.panel(a - 0.08, b + 0.08, 0.94, 2.33, 0.023, black)
        front.window(a, b, 1.01, 2.26, 0.035, '192A30', glass, n, 1)
        front.box(a - 0.065, b + 0.065, 0.93, 1.01, 0.025, 0.145, '796F5E')
        front.box(a - 0.065, b + 0.065, 2.26, 2.32, 0.025, 0.13, black)
        for i in range(n):
            x = a + (b - a) * (i + 0.16) / n
            front.panel(x, x + 0.055, 1.15, 2.13, 0.073, '364F5B')
    display(1.29, 3.51, 3)
    display(6.04, 8.79, 3)
    front.box(3.88, 5.71, 0, 0.085, -0.13, 0.21, 'C0AA8A')
    front.box(3.88, 5.71, 2.45, 2.79, -0.13, 0.04, black)
    for x in [3.88, 5.6]:
        front.box(x, x + 0.11, 0.085, 2.45, -0.13, 0.085, black)
    for i in range(2):
        a = 3.995 + i * 0.8
        front.box(a, a + 0.79, 0.09, 2.43, -0.125, -0.055, gold)
        front.panel(a + 0.07, a + 0.72, 0.22, 0.88, -0.048, 'C5802E')
        front.window(a + 0.26, a + 0.51, 1.48, 1.79, -0.043, '865823', '273A42', 1, 1)
        x = a + 0.67 if i == 0 else a + 0.12
        front.box(x, x + 0.043, 1.02, 1.26, -0.05, 0.035, '63482D')
    front.box(6.08, 6.52, 0.68, 0.76, 0.02, 0.1, sand)
    front.box(8.32, 8.65, 1.16, 1.32, 0.13, 0.145, 'B4C0BA')


def east_257(front, W, D, H):
    cream = 'D8CBB2'
    light = 'F1E6CE'
    green = '344B40'
    dark = '202F32'
    glass = '294451'
    wood = '754638'
    gold = 'D99A53'
    brick = 'A16149'
    front.box(0, W, 0, H - 0.32, -D, -1.12, cream)
    front.box(0, W, 3.72, H - 0.32, -1.12, 0, cream)
    front.box(0, W, H - 0.32, H - 0.09, -D, 0, green)
    front.box(0, W, H - 0.09, H, -D, 0.09, '53664F')
    front.box(0, W, H - 0.4, H - 0.32, -0.13, 0.105, 'BBAE91')
    front.box(0, W, 7.93, 8.02, 0, 0.105, light)
    front.box(0, W, 5.57, 5.7, 0, 0.14, light)
    front.box(0, W, 5.49, 5.57, 0, 0.08, 'B5A387')
    front.box(0, W, 4.33, 4.43, 0, 0.16, green)
    front.box(0, W, 4.23, 4.33, 0, 0.22, '293D37')
    for a, b in [(0.25, 2.12), (2.65, 4.52), (5.05, 6.92), (7.45, 9.32), (9.85, 11.72), (12.25, 14.12), (14.65, W - 0.12)]:
        front.panel(a, b, 5.61, 7.88, 0.013, '897F6B')
        front.window(a + 0.035, b - 0.035, 5.67, 7.82, 0.027, 'E8DFCC', '44565C', 3 if b - a > 1 else 1, 3)
        front.box(a - 0.025, b + 0.025, 5.57, 5.66, 0.025, 0.17, 'EAD6AE')
        front.box(a, b, 7.82, 7.88, 0.02, 0.115, light)
    for x in [2.12, 4.52, 6.92, 9.32, 11.72, 14.12]:
        front.window(x + 0.025, x + 0.505, 5.68, 7.81, 0.018, 'B8B09B', '77817A', 3, 10)
    for x in [0.63, 3.03, 5.42, 7.81, 10.2, 12.59, 14.83]:
        front.box(x - 0.075, x + 0.075, 5.19, 5.43, 0, 0.115, green)
        front.box(x - 0.105, x + 0.105, 5.42, 5.49, 0, 0.145, '806F56')

    def pier(a, b):
        front.box(a, b, 0, 3.72, -1.12, 0.025, brick)
        for i in range(16):
            y = 0.13 + i * 0.211
            front.box(a, b, y, y + 0.016, 0.025, 0.038, 'C58D6C')
        front.box(a - 0.025, b + 0.025, 0, 0.22, 0.038, 0.105, '805143')
        front.box(a - 0.025, b + 0.025, 3.41, 3.62, 0.025, 0.105, 'BD8561')
    for a, b in [(0, 0.29), (4.82, 5.06), (9.83, 10.13), (14.85, W)]:
        pier(a, b)

    def display(a, b):
        front.box(a, b, 0, 3.72, -1.12, -0.16, wood)
        front.box(a, b, 0.08, 0.53, -0.16, 0.015, '643D34')
        front.window(a + 0.055, b - 0.055, 0.58, 2.68, -0.135, dark, glass, 3, 1)
        front.window(a + 0.055, b - 0.055, 2.72, 3.46, -0.135, wood, '36505A', 4, 2)
        front.box(a, b, 0.49, 0.59, -0.16, 0.105, gold)
        front.box(a, b, 2.65, 2.74, -0.16, 0.045, 'B27A42')
        for i in range(3):
            x = a + (b - a) * (i + 0.5) / 3
            front.box(x - 0.085, x + 0.085, 2.86, 2.98, -0.035, 0.018, 'F6BB65')

    def entry(a, b):
        front.box(a, b, 0, 0.105, -1.12, 0.15, 'C5AD8E')
        front.box(a, a + 0.105, 0.105, 3.72, -1.12, 0.01, wood)
        front.box(b - 0.105, b, 0.105, 3.72, -1.12, 0.01, wood)
        front.box(a + 0.105, b - 0.105, 0.105, 3.72, -1.12, -0.85, '392D2A')
        m = (a + b) / 2
        for l, r in [(a + 0.15, m - 0.02), (m + 0.02, b - 0.15)]:
            front.window(l, r, 0.32, 2.48, -0.815, wood, '203943', 1, 2)
            front.box(l, r, 0.13, 0.34, -0.85, -0.7, '81503A')
        front.window(a + 0.15, b - 0.15, 2.52, 3.39, -0.815, wood, glass, 3, 2)
        for x in [m - 0.125, m + 0.125]:
            front.box(x - 0.02, x + 0.02, 0.98, 1.35, -0.71, -0.645, gold)
    display(0.29, 3.16)
    entry(3.16, 4.82)
    entry(5.06, 6.89)
    display(6.89, 9.83)
    display(10.13, 12.38)
    entry(12.38, 14.85)

    def canopy(a, b, c):
        front.poly([(a, 4.22, 0.13), (b, 4.22, 0.13), (b, 3.43, 1.28), (a, 3.43, 1.28)], c)
        for x in [a, b]:
            front.poly([(x, 4.22, 0.13), (x, 3.43, 1.28), (x, 3.43, 0.13)], '1B2929')
        front.box(a, b, 2.94, 3.43, 1.215, 1.29, c)
        front.box(a, b, 2.92, 2.97, 1.23, 1.315, '172523')
        front.box(a + 0.22, b - 0.22, 3.07, 3.29, 1.29, 1.31, '293532')
    for a, b in [(0.02, 4.94), (4.98, 10.87), (10.91, W - 0.02)]:
        canopy(a, b, '192725')
    front.box(0.48, 1.28, 0.17, 2.56, 0.03, 0.24, 'C48B36')
    front.box(0.55, 1.21, 0.27, 2.45, 0.24, 0.275, '423C32')
    for y in [0.68, 1.34, 2]:
        front.box(0.63, 1.13, y - 0.17, y + 0.17, 0.275, 0.295, '886044')


def west_268(front, W, D, H):
    cream = 'E7CDA1'
    light = 'F8E5BC'
    brick = 'A96C50'
    red = '713F36'
    dark = '493D39'
    wood = '755641'
    glass = '253E50'
    blue = '345366'
    gold = 'D6A65E'
    front.box(0, W, 0, H - 0.19, -D, -0.42, brick)
    front.box(0.13, W - 0.13, H - 0.18, H - 0.13, -D + 0.13, -0.46, '9B9182')
    front.box(0, W, 3.68, H - 0.18, -0.43, 0, cream)
    front.box(0, W, 3.63, 3.77, -0.02, 0.13, wood)
    front.box(0, W, 3.77, 3.86, 0, 0.18, light)
    front.box(0, W, 4.85, 4.96, 0, 0.12, 'BA906B')
    front.box(0, W, 4.96, 5.08, 0, 0.21, light)
    front.box(0, W, 5.08, 5.21, 0, 0.12, brick)
    front.box(0, W, 5.21, H - 0.08, -0.44, 0.14, red)
    front.box(0, W, H - 0.08, H, -0.49, 0.19, 'BD7355')
    for i in range(96):
        x = i * W / 96
        s = W / 96
        front.extrude([(x, 5.24), (x + s, 5.24), (x + s * 0.84, 5.65), (x + s * 0.16, 5.65)], 0.14, 0.215, 'A65D43' if i % 2 else 'B96E50')
        front.box(x + 0.025, x + s - 0.025, 5.23, 5.29, 0.215, 0.24, '814331')
    for x in [0, 5.87, 11.81, 17.77, W - 0.28]:
        front.box(x, x + 0.28, 0, 3.7, -0.42, 0.12, brick)
        front.box(x + 0.035, x + 0.245, 0.2, 3.57, 0.12, 0.16, 'C37D59')
        front.box(x - 0.015, x + 0.295, 0, 0.24, 0.12, 0.2, red)
        front.box(x - 0.025, x + 0.305, 3.46, 3.69, 0.12, 0.22, cream)
        front.box(x, x + 0.28, 3.84, 4.96, 0, 0.09, 'C99D74')
        front.box(x + 0.055, x + 0.225, 4.01, 4.74, 0.09, 0.145, light)
        front.box(x + 0.08, x + 0.2, 4.2, 4.61, 0.145, 0.17, brick)
    bays = [(0.28, 5.87), (6.15, 11.81), (12.09, 17.77), (18.05, W - 0.28)]
    for i, (a, b) in enumerate(bays):
        t = (b - a) / 4
        for j in range(4):
            l = a + j * t
            front.window(l + 0.035, l + t - 0.035, 2.53, 3.59, -0.105, 'C4A67B', blue if (i + j) % 3 else glass, 2, 1)
            if i == 0:
                for y in [2.57, 3.54]:
                    front.box(l + 0.04, l + t - 0.04, y, y + 0.035, 0.015, 0.055, 'FFF1CB')
                for x in [l + 0.04, l + t - 0.075]:
                    front.box(x, x + 0.035, 2.57, 3.57, 0.015, 0.055, 'FFF1CB')
            front.box(l, l + 0.055, 2.49, 3.62, -0.38, 0.04, wood)
        front.box(a, b, 2.39, 2.52, -0.42, 0.12, cream)
        front.box(a, b, 2.32, 2.39, -0.28, 0.075, dark)
        front.box(a, b, 0, 2.32, -0.42, -0.36, dark)
        d = [a + 2.91, a + 2.51, a + 2.43, a + 2.71][i]
        e = d + 1.02
        for l, r in [(a, d), (e, b)]:
            front.box(l, r, 0, 0.43, -0.36, 0.015, red)
            front.box(l, r, 0.43, 0.53, -0.36, 0.1, 'DBB388')
            front.window(l + 0.035, r - 0.035, 0.54, 2.29, -0.11, wood if i != 2 else '476363', glass, 2, 1)
            front.box(l, r, 0.57, 0.61, -0.015, 0.035, gold)
            front.box(l + 0.025, l + 0.09, 0.52, 2.33, -0.12, 0.04, cream)
            front.box(r - 0.09, r - 0.025, 0.52, 2.33, -0.12, 0.04, cream)
        for x in [d, e - 0.075]:
            front.box(x, x + 0.075, 0, 2.33, -0.36, 0.045, wood)
        front.box(d + 0.075, e - 0.075, 0, 0.085, -0.36, 0.06, 'BCA58B')
        front.window(d + 0.09, e - 0.09, 0.12, 2.25, -0.345, wood, glass, 1, 2)
        front.box(d + 0.12, e - 0.12, 0.13, 0.42, -0.25, -0.225, wood)
        front.box(e - 0.24, e - 0.205, 0.88, 1.23, -0.245, -0.185, gold)
        if i == 0:
            for l, r in [(a + 0.08, d - 0.07), (e + 0.07, b - 0.07)]:
                for y in [0.62, 2.22]:
                    front.box(l, r, y, y + 0.035, 0.045, 0.075, 'FFE5C5')
                for x in [l, r - 0.035]:
                    front.box(x, x + 0.035, 0.62, 2.25, 0.045, 0.075, 'FFE5C5')
            front.box(a + 0.43, d - 0.39, 1.76, 2.14, 0.03, 0.075, '796877')
            front.box(e + 0.31, b - 0.25, 1.83, 2.12, 0.03, 0.075, '977882')
        if i == 1:
            front.box(a + 0.31, d - 0.28, 1.7, 2.11, 0.025, 0.085, 'D6A14C')
            front.box(e + 0.24, b - 0.19, 0.69, 1.22, 0.015, 0.045, 'A6B5A1')
            front.box(a + 0.2, d - 0.18, 0.64, 0.91, 0.02, 0.06, 'B7A679')
        if i == 2:
            for j in range(8):
                u = j * pi / 4
                v = (j + 1) * pi / 4
                front.beam((a + 0.99 + 0.3 * cos(u), 1.55 + 0.3 * sin(u), 0.05), (a + 0.99 + 0.3 * cos(v), 1.55 + 0.3 * sin(v), 0.05), 0.035, '88BCB2')
        if i == 3:
            for l, r in [(a + 0.71, d - 0.52), (e + 0.27, b - 0.27)]:
                front.box(l, r, 1.69, 1.93, 0.025, 0.075, 'B94C83')
                front.box(l + 0.08, r - 0.08, 1.73, 1.78, 0.075, 0.09, 'FA94B9')


def east_269(front, W, D, H):
    brick = '925F50'
    mortar = 'AD7965'
    red = '842C37'
    wine = '59242C'
    trim = '382F30'
    glass = '243F4B'
    copper = 'CB8050'
    cream = 'F2D6A7'
    front.box(0, W, 0, 4.43, -D, -1.04, brick)
    front.box(0, W, 3.12, 4.43, -1.04, 0, brick)
    front.box(0, W, 4.43, 4.49, -D, 0.045, '8A5545')
    front.box(2.28, 3.97, 4.49, H - 0.055, -0.42, 0.015, brick)
    front.box(2.25, 4, H - 0.055, H, -0.46, 0.065, '805044')
    for a, b in [(0, 0.49), (W - 0.69, W)]:
        front.box(a, b, 0, 3.12, -1.04, 0.025, brick)
        front.box(a, b, 0, 0.17, 0.025, 0.075, '86564A')
        for i in range(1, 23):
            y = i * 0.134
            front.box(a, b, y, y + 0.012, 0.025, 0.034, mortar)
            x = a + 0.14 + i % 2 * 0.16
            front.box(x, x + 0.012, y + 0.012, y + 0.134, 0.025, 0.035, mortar)
    for i in range(9):
        y = 3.2 + i * 0.136
        front.box(0, W, y, y + 0.012, 0, 0.012, mortar)
        for j in range(17):
            x = 0.12 + 0.429 * j + i % 2 * 0.2
            if x < W - 0.02:
                front.panel(x, x + 0.012, y + 0.012, y + 0.13, 0.013, 'B67A62')
    for i in range(2):
        front.box(2.29, 3.96, 4.515 + i * 0.09, 4.526 + i * 0.09, 0.015, 0.024, mortar)
    front.box(0.35, W - 0.48, 3.13, 3.22, 0, 0.19, '704637')
    front.box(0.32, W - 0.45, 3.21, 3.28, 0.035, 0.235, cream)
    front.box(0.45, W - 0.59, 3.08, 3.13, 0.02, 0.18, 'B67448')
    front.box(1.77, 5.22, 3.59, 4.18, 0.015, 0.125, '53372C')
    front.box(1.83, 5.16, 3.65, 4.12, 0.125, 0.155, '89512E')
    front.box(2.39, 4.69, 3.4, 3.59, 0.02, 0.115, '62402C')
    front.box(2.44, 4.64, 3.44, 3.54, 0.115, 0.145, 'AE713D')
    front.extrude([(1.46, 3.52), (1.84, 3.52), (1.79, 3.73), (1.72, 3.85), (1.67, 4.17), (1.58, 4.05), (1.55, 3.73)], 0.025, 0.17, 'EAD2AE')
    front.box(1.36, 1.9, 3.46, 3.54, 0.035, 0.19, cream)
    a = 0.49
    b = W - 0.69
    l = 2.31
    r = 4.48
    front.box(a, b, 0, 0.085, -1.04, 0.1, 'CCB69C')
    front.box(l, r, 0.085, 3.12, -1.04, -0.78, wine)
    m = (l + r) / 2
    for u, v in [(l + 0.12, m - 0.025), (m + 0.025, r - 0.12)]:
        front.box(u, v, 0.12, 2.38, -0.78, -0.69, trim)
        front.window(u + 0.055, v - 0.055, 0.34, 2.29, -0.684, '453A33', glass, 1, 2)
        front.box(u, v, 0.13, 0.34, -0.68, -0.58, '493932')
    for x in [m - 0.115, m + 0.115]:
        front.box(x - 0.024, x + 0.024, 1.02, 1.33, -0.58, -0.53, 'E1B06C')
    front.window(l + 0.1, r - 0.1, 2.41, 2.94, -0.755, trim, '35505B', 3, 2)

    def bay(u, v, s, t):
        front.box(u, v, 0.085, 3.12, -1.04, -0.12, red)
        front.box(u, v, 0.085, 0.48, -0.12, 0.075, red)
        front.box(u, v, 0.46, 0.55, -0.12, 0.105, 'AF6350')
        front.window(u + 0.055, v - 0.055, 0.56, 2.45, -0.102, '492B2C', glass, 1, 1)
        front.window(u + 0.055, v - 0.055, 2.49, 2.96, -0.102, trim, '34505C', 3, 1)
        front.box(u, v, 2.43, 2.5, -0.12, 0.035, '98503F')
        for x in [u, v]:
            front.box(x - 0.045, x + 0.045, 0.1, 3.08, -0.12, 0.07, red)
        p = s
        q = t
        for y, Y, c in [(0.085, 0.48, red), (0.48, 0.55, copper), (0.55, 2.44, glass), (2.44, 2.51, red), (2.51, 2.96, '304754'), (2.96, 3.12, wine)]:
            front.poly([(p, y, 0.025), (q, y, -0.76), (q, Y, -0.76), (p, Y, 0.025)], c)
        for y in [0.52, 2.47, 2.98]:
            front.beam((p, y, 0.04), (q, y, -0.74), 0.065, red)
        front.beam((q, 0.1, -0.73), (q, 3.1, -0.73), 0.105, wine)
        front.beam(((p + q) / 2, 0.53, -0.35), ((p + q) / 2, 2.97, -0.35), 0.045, trim)
    bay(a, 1.98, 1.98, l)
    bay(4.91, b, 4.91, r)
    front.box(a, b, 2.97, 3.11, -0.78, 0.045, '332D2B')
    front.poly([(0.43, 3.17, 0.18), (W - 0.54, 3.17, 0.18), (W - 0.54, 2.94, 0.95), (0.43, 2.94, 0.95)], 'B86D41')
    for x in [0.43, W - 0.54]:
        front.poly([(x, 3.17, 0.18), (x, 2.94, 0.95), (x, 2.94, 0.18)], '79442E')
    front.box(0.43, W - 0.54, 2.82, 2.95, 0.88, 0.97, '945338')
    front.box(0.42, W - 0.53, 2.94, 2.98, 0.92, 0.99, 'DEAD79')
    front.box(0.43, W - 0.54, 2.71, 2.82, 0.91, 0.985, '302825')


def east_276(front, W, D, H):
    brick = '91483B'
    darkbrick = '633B32'
    mortar = 'AC6651'
    black = '192826'
    glass = '243B44'
    gold = 'DEA65D'
    ivory = 'F2DCAC'
    tile = 'B4AA7C'
    front.box(0, W, 0, 5.71, -D, -1.18, brick)
    front.box(0, W, 3.64, 5.71, -1.18, 0, brick)
    front.box(0, W, 5.71, 5.81, -D, 0.055, darkbrick)
    front.box(0, W, 5.81, 5.855, -D, 0.09, '71463A')
    front.extrude([(2.11, 5.855), (5.83, 5.855), (5.46, H), (2.52, H)], -0.47, 0.025, brick)
    front.extrude([(2.11, 5.855), (5.83, 5.855), (5.62, 5.925), (2.31, 5.925)], 0.025, 0.07, darkbrick)
    front.box(2.5, 5.49, H - 0.045, H, -0.49, 0.09, '693E33')
    for a, b in [(0, 0.39), (W - 0.43, W)]:
        front.box(a, b, 0, 3.64, -1.18, 0.025, brick)
        front.box(a, b, 0, 0.24, 0.025, 0.085, '795344')
        for i in range(2, 27):
            y = i * 0.133
            front.panel(a, b, y, y + 0.013, 0.031, mortar)
            x = a + 0.09 + 0.16 * (i % 2)
            front.panel(x, x + 0.014, y + 0.013, y + 0.132, 0.032, 'BE7257')
    for i in range(15):
        y = 3.67 + i * 0.134
        front.box(0, W, y, y + 0.012, 0, 0.012, mortar)
        for j in range(20):
            x = 0.055 + j * 0.4 + 0.2 * (i % 2)
            if x < W - 0.018:
                front.panel(x, x + 0.012, y + 0.012, y + 0.131, 0.014, 'BB7054')
    front.box(1.12, 6.45, 4.52, 5.4, 0.02, 0.145, '694432')
    front.box(1.18, 6.39, 4.57, 5.35, 0.145, 0.185, '38372C')
    front.box(1.23, 6.34, 4.62, 5.3, 0.185, 0.2, '484635')
    for x in [1.22, 6.35]:
        front.beam((x, 4.32, 0.035), (x, 4.61, 0.47), 0.055, black)
        front.box(x - 0.105, x + 0.105, 4.56, 4.68, 0.4, 0.55, '9F7847')
        front.box(x - 0.075, x + 0.075, 4.54, 4.6, 0.415, 0.565, 'FFE3A1')
    front.box(0.17, W - 0.17, 4.02, 4.12, 0.015, 0.16, ivory)
    front.box(0.21, W - 0.21, 3.93, 4.02, 0, 0.195, '523B31')
    a = 0.39
    b = W - 0.43
    l = 2.79
    r = 4.44
    front.box(a, b, 0, 0.09, -1.18, 0.08, 'BAA88B')
    front.box(l, r, 0.09, 3.64, -1.18, -0.92, '45362C')
    front.window(l + 0.1, r - 0.1, 0.38, 2.62, -0.89, '493A2C', '203745', 2, 2)
    front.box(l + 0.1, r - 0.1, 0.1, 0.38, -0.92, -0.78, '664532')
    front.box(l + 0.07, r - 0.07, 2.6, 2.71, -0.92, -0.765, gold)
    front.window(l + 0.1, r - 0.1, 2.73, 3.44, -0.89, black, glass, 4, 2)
    front.box(r - 0.32, r - 0.265, 1.02, 1.43, -0.78, -0.7, gold)

    def shop(u, v, p, q, n):
        front.box(u, v, 0.09, 3.64, -1.18, -0.125, black)
        front.box(u, v, 0.09, 0.59, -0.125, 0.025, '6F7056')
        for i in range(n):
            x = u + (v - u) * i / n
            w = (v - u) / n
            for j in range(2):
                c = tile
                if (i + j) % 3 == 0:
                    c = 'CDC393'
                front.box(x + 0.012, x + w - 0.012, 0.115 + j * 0.218, 0.311 + j * 0.218, 0.025, 0.055, c)
        front.box(u, v, 0.55, 0.64, -0.125, 0.115, 'C7A76A')
        front.window(u + 0.04, v - 0.04, 0.65, 2.7, -0.105, black, glass, 2, 1)
        front.window(u + 0.04, v - 0.04, 2.74, 3.46, -0.105, black, '304849', 5, 2)
        front.box(u + 0.04, v - 0.04, 1.03, 1.075, -0.015, 0.035, '665039')
        for x in [u, v]:
            front.box(x - 0.05, x + 0.05, 0.58, 3.61, -0.125, 0.07, '332F26')
        front.box(u, v, 2.67, 2.76, -0.125, 0.07, '815C37')
        for y, Y, c in [(0.09, 0.55, tile), (0.55, 0.64, gold), (0.64, 2.7, glass), (2.7, 2.77, black), (2.77, 3.48, '304957'), (3.48, 3.64, black)]:
            front.poly([(p, y, 0.025), (q, y, -0.9), (q, Y, -0.9), (p, Y, 0.025)], c)
        for y in [0.12, 0.33, 0.58, 2.72, 3.46]:
            front.beam((p, y, 0.04), (q, y, -0.88), 0.05, black)
        for i in range(1, 5):
            t = i / 5
            x = p + (q - p) * t
            z = 0.035 - 0.92 * t
            front.beam((x, 0.1, z), (x, 0.55, z), 0.025, '77785D')
        front.beam((q, 0.09, -0.87), (q, 3.62, -0.87), 0.1, '55422C')
        front.beam(((p + q) / 2, 0.6, -0.42), ((p + q) / 2, 3.48, -0.42), 0.055, black)
    shop(a, 2.37, 2.37, l, 9)
    shop(4.91, b, 4.91, r, 12)
    front.box(a, b, 3.48, 3.64, -0.92, 0.01, '262C28')
    front.poly([(0.12, 4.01, 0.18), (W - 0.12, 4.01, 0.18), (W - 0.12, 3.22, 1.33), (0.12, 3.22, 1.33)], '263634')
    for x in [0.12, W - 0.12]:
        front.poly([(x, 4.01, 0.18), (x, 3.22, 1.33), (x, 3.22, 0.18)], '1B2929')
    front.box(0.12, W - 0.12, 2.83, 3.23, 1.26, 1.35, '172321')
    front.box(0.1, W - 0.1, 3.2, 3.25, 1.3, 1.375, 'B5A580')
    front.box(0.12, W - 0.12, 2.81, 2.855, 1.3, 1.37, '75694E')


def west_291(front, W, D, H):
    sage = '829D88'
    pale = 'B5C3A9'
    shadow = '536F60'
    trim = '355949'
    deep = '243F38'
    glass = '243C4C'
    blue = '345364'
    warm = 'E0BD83'
    cream = 'ECD7AA'
    front.box(0, W, 0, H - 0.17, -D, -0.45, sage)
    front.box(0.14, W - 0.14, H - 0.16, H - 0.11, -D + 0.14, -0.49, '969C93')
    front.box(0, W, 3.9, H - 0.17, -0.46, 0, sage)
    for j in range(22):
        y = 4.04 + j * 0.188
        front.box(0.1, W - 0.1, y, y + 0.018, 0, 0.017, '73917D')
    front.box(0, W, 3.81, 3.95, -0.45, 0.16, deep)
    front.box(0, W, 3.95, 4.05, 0, 0.21, trim)
    front.box(0, W, 4.05, 4.11, 0, 0.11, pale)
    front.box(0, W, 8.24, 8.35, 0, 0.12, shadow)
    front.box(0, W, 8.35, 8.43, 0, 0.2, pale)
    front.box(0, W, 8.43, 9.12, 0, 0.055, 'A2B49D')
    front.box(0, W, 9.12, 9.24, 0, 0.17, shadow)
    front.box(0, W, 9.24, 9.4, 0, 0.29, 'C1CAB0')
    front.box(0, W, 9.4, H, -0.51, 0.34, 'D8D3B7')
    for i in range(13):
        x = 0.12 + i * (W - 0.34) / 12
        front.box(x, x + 0.1, 8.44, 9.14, 0.055, 0.13, shadow)
        front.box(x - 0.045, x + 0.145, 8.97, 9.14, 0.13, 0.19, pale)
    for x in [0, W - 0.24]:
        front.box(x, x + 0.24, 4.1, 8.33, 0.02, 0.09, shadow)
        front.box(x + 0.04, x + 0.2, 4.16, 8.25, 0.09, 0.125, sage)
    for i, c in enumerate([3.49, 7.13, 11.55, 15.12, 19.83]):
        a = c - 1.12
        b = c + 1.12
        front.box(a - 0.12, b + 0.12, 5.05, 7.74, 0.02, 0.075, shadow)
        front.window(a, b, 5.15, 7.18, 0.077, trim, '203746' if i % 2 else '294655', 2, 1)
        front.box(a, b, 7.09, 7.2, 0.17, 0.215, '43594B')
        for l in [a, a + 1.12]:
            front.panel(l + 0.055, l + 1.065, 7.22, 7.61, 0.09, '743F3A')
            front.extrude([(l + 0.08, 7.23), (l + 1.04, 7.23), (l + 0.91, 7.44), (l + 0.56, 7.52), (l + 0.21, 7.44)], 0.095, 0.115, '984F43')
            front.box(l, l + 0.07, 7.15, 7.65, 0.08, 0.165, trim)
        front.box(c - 0.045, c + 0.045, 5.15, 7.65, 0.16, 0.2, shadow)
        front.box(a - 0.12, b + 0.12, 7.65, 7.78, 0.075, 0.215, pale)
        front.box(a - 0.14, b + 0.14, 5.04, 5.15, 0.075, 0.255, 'C3BE96')
        front.box(a, b, 4.96, 5.04, 0.02, 0.13, shadow)
    for x in [0, 6.66, 12.84, 19.39, W - 0.25]:
        front.box(x, x + 0.25, 0, 3.85, -0.45, 0.13, trim)
        front.box(x + 0.045, x + 0.205, 0.22, 2.86, 0.13, 0.17, shadow)
        front.box(x - 0.03, x + 0.28, 0, 0.24, 0.13, 0.2, deep)
        front.box(x - 0.035, x + 0.285, 3.54, 3.82, 0.13, 0.21, pale)
    for i, (a, b, d) in enumerate([(0.25, 6.66, 1.65), (6.91, 12.84, 11.53), (13.09, 19.39, 17.56), (19.64, W - 0.25, 19.82)]):
        front.box(a, b, 0, 3.82, -0.45, -0.39, deep)
        front.window(a, b, 2.81, 3.76, -0.105, trim, '967956' if i == 0 else blue, max(2, round((b - a) / 0.83)), 1)
        front.box(a, b, 2.69, 2.82, -0.39, 0.105, deep)
        e = d + 1.04
        for l, r in [(a, d), (e, b)]:
            if r - l > 0.12:
                front.box(l, r, 0, 0.46, -0.39, 0.025, trim)
                front.box(l, r, 0.42, 0.52, 0.025, 0.13, warm)
                front.window(l, r, 0.53, 2.68, -0.105, '506958', blue if i == 1 else glass, max(1, round((r - l) / 1.36)), 1)
                if r - l > 1.5:
                    for j in range(3):
                        x = l + 0.13 + j * (r - l - 0.2) / 3
                        front.panel(x, x + (r - l - 0.3) / 3, 0.65, 1.23 + 0.19 * ((i + j) % 3), 0.005, ['9D8864', '718D82', 'A09B7D'][(i + j) % 3])
                if r - l > 0.8:
                    front.panel(l + 0.12, r - 0.12, 0.09, 0.34, 0.035, shadow)
        for x in [d, e - 0.075]:
            front.box(x, x + 0.075, 0, 2.7, -0.39, 0.06, trim)
        front.window(d + 0.08, e - 0.08, 0.09, 2.62, -0.375, trim, glass, 1, 2)
        front.box(d + 0.08, e - 0.08, 0, 0.09, -0.39, 0.07, 'C6B195')
        front.box(e - 0.22, e - 0.18, 0.89, 1.25, -0.28, -0.22, warm)
        if i < 3:
            l = a + 0.47
            r = b - 0.4
            if i == 1:
                l = a + 1.05
                r = b - 2.3
            front.box(l, r, 2.45, 2.92, 0.11, 0.21, ['A74231', '233A38', '527C43'][i])
            front.box(l, r, 2.45, 2.51, 0.21, 0.24, warm)
            if i == 1:
                c = (l + r) / 2
                front.extrude([(c - 0.28, 2.72), (c, 2.52), (c + 0.28, 2.72), (c, 3.04)], 0.22, 0.28, cream)
                for x in [c - 0.39, c + 0.39]:
                    front.beam((x, 2.69, 0.25), (c, 2.83, 0.25), 0.065, warm)


def east_284(front, W, D, H):
    sand = 'C9B393'
    cream = 'F4E4C3'
    edge = 'A18B70'
    blue = '345C8A'
    navy = '203D61'
    glass = '294457'
    light = '496173'
    red = 'B44139'
    gold = 'DDB479'
    front.box(0, W, 0, H - 0.13, -D, -0.52, sand)
    front.box(0.12, W - 0.12, H - 0.12, H - 0.07, -D + 0.12, -0.55, 'A79F90')
    front.box(0, W, 3.75, H - 0.13, -0.53, 0, sand)
    front.box(0, W, 3.61, 3.78, -0.52, 0.09, '6C5947')
    front.box(0, W, 3.78, 3.88, 0, 0.115, 'E3CDA5')
    front.box(0, W, 7.91, 8.01, 0, 0.11, edge)
    front.box(0, W, 8.01, 8.12, 0, 0.21, '665644')
    front.box(0, W, 8.12, 8.17, 0, 0.25, 'AD9576')
    front.box(0, W, 8.17, 8.24, 0, 0.1, 'D6BD98')
    front.box(0, W, 8.78, 8.9, 0, 0.085, 'C3AB85')
    front.box(0, W, 8.9, H, -0.55, 0.15, cream)
    for i, (a, b) in enumerate([(1.12, 3.19), (4.97, 7.02)]):
        front.box(a - 0.1, b + 0.1, 4.96, 6.69, 0, 0.055, edge)
        front.box(a - 0.07, b + 0.07, 5.01, 6.65, 0.055, 0.105, cream)
        front.window(a, b, 5.09, 6.58, 0.106, 'E8DFC9', '617078', 5, 3)
        for x in [a + 0.52, b - 0.56]:
            front.box(x, x + 0.045, 5.09, 6.58, 0.196, 0.215, cream)
        front.box(a - 0.12, b + 0.12, 4.97, 5.06, 0.105, 0.25, 'F1D8A8')
        front.box(a - 0.09, b + 0.09, 6.65, 6.71, 0.055, 0.16, 'E8CCA4')
    front.box(0, W, 0, 3.62, -0.52, -0.46, navy)
    for a, b in [(0, 0.22), (6.19, 6.42), (7.55, W)]:
        front.box(a, b, 0, 3.63, -0.46, 0.06, blue)
        front.box(a, b, 0, 0.19, 0.06, 0.11, navy)
        front.box(a, b, 2.36, 2.49, 0.06, 0.105, '547497')
    front.box(0.22, 4.74, 0, 0.47, -0.46, 0.04, blue)
    front.box(0.22, 4.74, 0.47, 0.57, -0.46, 0.135, cream)
    front.box(0.22, 4.74, 0.08, 0.15, 0.04, 0.07, '507BA3')
    front.window(0.22, 4.74, 0.58, 2.56, -0.1, 'B7AD91', glass, 2, 1)
    front.box(0.22, 4.74, 2.3, 2.37, 0, 0.055, gold)
    for j in range(7):
        x = 0.32 + j * 0.62
        front.panel(x, x + 0.55, 0.67, 1.01 + 0.14 * (j % 3), 0.005, ['8F7459', 'AB9B7C', '77695C'][j % 3])
    front.box(0.28, 4.68, 1.38, 1.43, 0.01, 0.038, 'A58D6D')
    for x in [0.73, 2.16, 3.82]:
        front.box(x, x + 0.18, 2.08, 2.16, 0.01, 0.05, 'FAD48B')
    front.poly([(4.74, 0.56, 0), (5.13, 0.56, -0.39), (5.13, 2.5, -0.39), (4.74, 2.5, 0)], light)
    front.poly([(4.74, 0, 0), (5.13, 0, -0.39), (5.13, 0.56, -0.39), (4.74, 0.56, 0)], blue)
    for y in [0.54, 2.41]:
        front.beam((4.74, y, 0.01), (5.13, y, -0.38), 0.075, cream)
    front.box(4.71, 4.78, 0, 2.52, -0.05, 0.055, 'C7B69B')
    front.box(4.77, 6.19, 0, 0.08, -0.46, 0.11, 'CFBFA6')
    front.window(5.13, 6.18, 0.09, 2.49, -0.445, 'E1CAA2', glass, 1, 2)
    front.box(5.2, 6.11, 0.12, 0.39, -0.35, -0.32, '987759')
    front.box(5.91, 5.95, 0.84, 1.21, -0.34, -0.28, gold)
    front.box(6.42, 7.55, 0, 2.43, -0.46, -0.13, 'D7D6C9')
    front.panel(6.52, 7.45, 0.21, 2.31, -0.12, 'E6E3D7')
    front.box(6.54, 6.77, 1.05, 1.11, -0.12, -0.06, '706453')
    front.window(6.42, 7.55, 2.5, 3.54, -0.1, cream, '605D50', 2, 1)
    front.box(6.38, 7.59, 2.39, 2.54, -0.13, 0.12, cream)
    front.box(0.15, 6.28, 2.5, 3.59, -0.46, 0.04, navy)
    for j in range(8):
        a = 0.12 + j * 0.77
        b = a + 0.77
        front.poly([(a, 3.54, 0.055), (b, 3.54, 0.055), (b, 2.86, 0.76), (a, 2.86, 0.76)], '355B8A' if j % 2 else '3C6596')
    for x in [0.12, 6.28]:
        front.poly([(x, 3.54, 0.055), (x, 2.86, 0.76), (x, 2.86, 0.055)], navy)
    front.box(0.12, 6.28, 2.51, 2.86, 0.69, 0.78, '294B79')
    front.box(0.12, 6.28, 2.43, 2.56, 0.7, 0.795, 'A63632')
    front.box(0.12, 6.28, 2.83, 2.88, 0.73, 0.8, '43628B')


def east_296(front, W, D, H):
    cedar = ['99543F', 'AD6550', '874536', 'B67358', '9C5947']
    dark = '493C36'
    cream = 'E6DDC7'
    trim = '514E47'
    glass = '293F4B'
    paper = 'B9C5BC'
    shade = '99ACA7'
    front.box(0, W, 0, H - 0.15, -D, -0.71, 'C4B9A2')
    front.box(0.12, W - 0.12, H - 0.14, H - 0.09, -D + 0.12, -0.74, 'AAA89D')
    front.box(0, W, 2.91, H - 0.15, -0.72, 0, dark)
    front.box(0, W, 2.83, 2.98, -0.71, 0.16, '302C29')
    front.box(5.83, W, 2.98, 3.06, 0, 0.25, '674336')
    front.box(0, 5.52, 2.97, H, -0.03, 0.19, 'C49458')
    for j in range(17):
        x = 0.08 + j * 0.32
        front.box(x, x + 0.018, 3.01, H - 0.04, 0.19, 0.205, 'AF804A')
    for x in [1.76, 3.62]:
        front.box(x, x + 0.035, 2.99, H, 0.19, 0.22, '90693F')
    front.box(0, W, 4.59, H, -0.73, 0.105, '89513A')
    for j in range(7):
        y = 3.04 + j * 0.227
        z = 0.29 - j * 0.035
        n = 24
        s = (W - 5.83) / n
        for k in range(n + 1):
            a = max(5.83, 5.83 + (k - 0.5 * (j % 2)) * s)
            b = min(W, 5.83 + (k + 1 - 0.5 * (j % 2)) * s)
            if b - a > 0.02:
                c = cedar[(k * 7 + j * 3 + k * j) % 5]
                front.poly([(a + 0.006, y, z), (b - 0.006, y, z), (b - 0.006, y + 0.221, z - 0.06), (a + 0.006, y + 0.221, z - 0.06)], c)
                front.poly([(a + 0.006, y, z), (a + 0.006, y, z - 0.065), (b - 0.006, y, z - 0.065), (b - 0.006, y, z)], '80442F')
    front.box(5.83, W, 4.62, 4.7, 0.1, 0.16, '754638')
    front.box(0, W, 0, 2.84, -0.71, -0.66, glass)
    for x, w in [(0, 0.2), (5.52, 0.31), (12.76, 0.17), (W - 0.2, 0.2)]:
        front.box(x, x + w, 0, 2.93, -0.66, 0.095, cream)
        front.box(x, x + w, 0, 0.15, 0.095, 0.12, '9A978A')

    def sheet(a, b, z):
        front.box(a, b, 0, 0.15, -0.66, z, trim)
        front.window(a, b, 0.15, 2.8, z - 0.1, trim, glass, 1, 1)
        l = a + 0.055
        r = b - 0.055
        t = 2.31 + 0.075 * sin(a * 4)
        front.poly([(l, 0.23, z + 0.006), (r, 0.23, z + 0.006), (r, t + 0.035, z + 0.006), (l, t, z + 0.006)], paper)
        front.poly([(l, 0.23, z + 0.012), (r, 0.23, z + 0.012), (r, 0.44 + 0.12 * sin(b), z + 0.012)], shade)
        front.poly([(l, 1.62, z + 0.013), (r, 1.5, z + 0.013), (r, 1.54, z + 0.013)], 'A9B9B1')
        front.box(a, a + 0.046, 0.12, 2.82, z, z + 0.043, trim)
        front.box(a, b, 2.74, 2.81, z, z + 0.045, dark)
    for a, b in [(0.2, 1.36), (1.36, 2.51), (4.33, 5.52), (5.83, 7.01), (7.01, 8.19), (8.19, 9.36), (9.36, 10.5), (10.5, 11.63), (11.63, 12.76)]:
        sheet(a, b, -0.015)
    for a, b, z, v in [(2.51, 2.98, -0.015, -0.56), (3.87, 4.33, -0.56, -0.015)]:
        front.poly([(a, 0.15, z), (b, 0.15, v), (b, 2.8, v), (a, 2.8, z)], glass)
        front.poly([(a, 0.23, z + 0.015), (b, 0.23, v + 0.015), (b, 2.23, v + 0.015), (a, 2.23, z + 0.015)], shade)
        for y in [0.15, 2.77]:
            front.beam((a, y, z), (b, y, v), 0.075, trim)
        for x, f in [(a, z), (b, v)]:
            front.beam((x, 0.05, f), (x, 2.82, f), 0.065, trim)
    front.window(2.98, 3.87, 0.08, 2.77, -0.65, trim, glass, 1, 2)
    front.box(2.98, 3.87, 0, 0.08, -0.66, -0.44, 'B9AE98')
    front.panel(3.06, 3.79, 0.19, 1.95, -0.545, paper)
    front.box(3.61, 3.66, 0.89, 1.24, -0.54, -0.48, dark)
    front.box(12.93, W - 0.2, 0, 2.82, -0.66, -0.04, 'C5BDAE')
    for x in [13.03, 14.06, 15.03]:
        front.box(x, x + 0.035, 0.07, 2.78, -0.04, -0.012, 'A89E8F')
    front.box(12.93, W - 0.2, 0, 0.11, -0.04, 0.055, trim)
    for a, y, z in [(3.09, 1.25, -0.52), (9.49, 1.17, 0.025)]:
        front.box(a, a + 0.66, y, y + 0.92, z, z + 0.03, 'E8E3CF')
        front.box(a, a + 0.66, y + 0.61, y + 0.92, z + 0.03, z + 0.045, 'BC943A' if a > 5 else '744A59')
        front.box(a, a + 0.66, y + 0.08, y + 0.14, z + 0.03, z + 0.045, '737B77')
    front.box(5.46, 5.86, 0, H, -0.05, 0.32, cream)
    front.box(5.51, 5.81, 0.14, H, 0.32, 0.36, 'F2EBD9')
    front.box(5.48, 5.73, 3.36, 4.59, 0.36, 1.65, dark)
    front.box(5.44, 5.77, 3.42, 4.53, 0.42, 1.6, 'F2E7CF')
    for x in [5.43, 5.78]:
        front.poly([(x, 3.89, 0.57), (x, 3.89, 1.26), (x, 4.28, 1.26), (x, 4.28, 0.57)], 'AC3930')
