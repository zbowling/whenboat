"""Webster Street, block 2 north of Central Avenue. Names give the side and distance in metres."""
from math import cos, pi, sin


def east_123(front, W, D, H):
    cream = 'F1DCAE'
    light = 'FFF0CC'
    shade = 'BA986B'
    trim = '344C46'
    glass = '203C49'
    dark = '172C32'
    gold = 'D8B178'
    red = 'A33337'
    front.box(0, W, 0, H - 0.64, -D, -0.42, 'D6C39D')
    front.box(0.12, W - 0.12, H - 0.64, H - 0.57, -D + 0.12, -0.55, '9B998C')
    front.box(0, W, 3.52, 5.35, -0.43, 0, 'E6D2AD')
    front.box(0.25, 11.38, 4.91, 5.08, 0, 0.095, 'CFB995')
    front.box(0.25, 11.38, 5.04, 5.13, 0.095, 0.16, light)
    for x in [0.35, 5.08, 10.83]:
        front.extrude([(x, 4.49), (x + 0.37, 4.49), (x + 0.63, 5.08), (x - 0.12, 5.08)], 0.01, 0.28, cream)
        front.box(x - 0.12, x + 0.63, 5.02, 5.13, 0.16, 0.34, light)
    front.box(0, W, 3.42, 3.55, -0.42, 0.13, shade)
    front.box(0, W, 3.53, 3.64, -0.04, 0.19, light)
    front.box(0, W, 3.36, 3.43, -0.42, 0.16, trim)
    front.box(0, 12.25, 5.24, 5.36, -0.15, 0.12, light)
    front.box(0, 12.25, 5.12, 5.19, -0.08, 0.08, shade)
    front.box(0, 12.25, 5.19, 5.25, -0.08, 0.14, cream)
    front.extrude([(11.4, 5.3), (12.2, 5.3), (12.2, 5.92), (12.02, 5.9), (11.82, 5.76), (11.64, 5.48)], -0.43, 0.01, cream)
    front.box(12.18, W, 5.29, H, -0.45, 0, cream)
    front.box(12.17, W, 5.91, H, -0.48, 0.13, light)
    for x in [12.22, 15.65, 15.85, 16.05, 16.25]:
        front.box(x, x + 0.065, 3.65, 5.91, 0, 0.095, light)
    for y in [3.93, 4.12, 4.31]:
        front.box(13.12, 15.52, y, y + 0.055, 0, 0.075, red)
    front.box(13.81, 14.95, 4.62, 5.68, 0, 0.085, light)
    front.box(13.87, 14.89, 4.68, 5.62, 0.085, 0.12, red)
    front.extrude([(13.77, 5.08), (13.94, 4.91), (14.78, 4.91), (14.99, 5.08), (14.8, 5.29), (13.96, 5.29)], 0.12, 0.19, 'D6A53D')
    front.box(15.88, 16.19, 4.33, 5.89, 0.08, 1.46, red)
    front.box(15.84, 16.23, 5.85, 5.96, 0.04, 1.51, light)
    front.box(15.84, 16.23, 4.28, 4.38, 0.04, 1.51, shade)
    for y in [4.57, 5.59]:
        front.box(15.91, 16.15, y, y + 0.065, 1.46, 1.5, 'F1BE76')
    for a, b in [(0, 0.19), (3.91, 4.08), (8.58, 8.78), (10.04, 10.21), (12.18, 12.31), (13.57, 13.71), (15.92, W)]:
        front.box(a, b, 0, 3.37, -0.43, 0.025, cream)
        front.box(a, b, 0.04, 0.25, 0.025, 0.075, shade)
    for a, b, n in [(0.19, 3.91, 3), (4.08, 8.58, 3), (10.21, 12.18, 2), (13.71, 15.92, 2)]:
        front.box(a, b, 0, 0.42, -0.43, 0.02, dark)
        front.box(a, b, 0.42, 0.52, -0.43, 0.105, light)
        front.window(a, b, 0.52, 2.89, -0.115, trim, glass, n, 1)
        front.window(a, b, 2.89, 3.36, -0.12, trim, '36515A', n, 1)
        front.box(a, b, 2.84, 2.92, -0.04, 0.055, '172C29')
        for j in range(1, n):
            x = a + (b - a) * j / n
            front.box(x - 0.032, x + 0.032, 0.52, 3.35, -0.035, 0.045, '152D2D')
        if a > 10:
            front.panel(a + 0.07, b - 0.07, 0.55, 2.81, -0.018, '755B40')
            front.box(a, b, 0.92, 1.01, 0, 0.065, gold)
        front.box(a, b, 0.08, 0.14, 0.02, 0.055, '68736A')
        for i in range(1, int((b - a) / 0.19)):
            x = a + i * 0.19
            front.panel(x, x + 0.012, 0.15, 0.4, 0.025, '47544C')
    for a, b in [(8.78, 10.04), (12.31, 13.57)]:
        front.box(a, b, 0, 0.09, -0.42, 0.07, gold)
        front.window(a, b, 0.1, 2.84, -0.405, trim, dark, 1, 1)
        front.window(a, b, 2.84, 3.35, -0.405, trim, glass, 1, 1)
        front.box(a + 0.12, b - 0.12, 0.15, 0.38, -0.31, -0.29, trim)
        front.box(b - 0.21, b - 0.17, 1.02, 1.49, -0.31, -0.23, gold)
        front.box(a, b, 3.25, 3.35, -0.33, 0.025, shade)
    for x in [10.45, 11.57, 14.02, 15.38]:
        front.box(x, x + 0.055, 1.03, 2.82, -0.02, 0.015, 'AD9169')
    for a, b in [(10.35, 12.04), (13.86, 15.78)]:
        front.box(a, b, 0.71, 0.85, -0.025, 0.025, 'C99B67')
        front.box(a, b, 2.48, 2.54, -0.025, 0.02, 'E7C38B')
    front.box(15.11, 15.71, 2.55, 2.78, -0.015, 0.035, 'B34D78')


def east_143(front, W, D, H):
    wall = 'E9E1CE'
    edge = 'FFF4DB'
    wine = '77383D'
    deep = '582B30'
    frame = 'A99D85'
    glass = '304956'
    front.box(0, W, 0, H - 0.2, -D, -0.39, 'D2C9B8')
    front.box(0.13, W - 0.13, H - 0.2, H - 0.13, -D + 0.15, -0.5, 'A7A59B')
    front.box(0, W, 5.03, H, -0.41, 0, wine)
    front.box(0, W, H - 0.12, H, -0.43, 0.105, deep)
    front.box(0, W, 4.96, 5.09, -0.4, 0.095, 'B79F87')
    front.box(0, W, 4.91, 4.98, -0.4, 0.13, edge)
    bounds = [0, 7.28, 12.42, 17.61, 22.64, 25.28]
    for i, x in enumerate(bounds):
        a = max(0, x - 0.235)
        b = min(W, x + 0.235)
        front.box(a, b, 0, 6.36, -0.42, 0.18, wall)
        front.box(a, b, 6.29, 6.4, -0.28, 0.22, edge)
        front.box(a, b, 0, 0.16, 0.18, 0.225, 'C5B49D')
        front.box(a, a + 0.045, 0.17, 6.27, 0.18, 0.205, edge)
        if i == 5:
            front.box(a - 0.13, a, 0, 4.91, -0.39, 0.05, deep)
    palette = ['A72739', 'C74743', 'D98773', '008C6B', '27B38B', '123E37', '822637']

    def mural(a, b, k):
        y = 1.05
        t = 2.56
        front.panel(a, b, y, t, -0.045, palette[(k + 1) % 7])
        m = (a + b) * 0.5
        if k % 3 == 0:
            front.poly([(a, y, -0.036), (b, y, -0.036), (a, t, -0.036)], palette[(k + 3) % 7])
            front.poly([(a, t, -0.032), (m, 1.66, -0.032), (b, t, -0.032)], palette[(k + 5) % 7])
            front.poly([(a, 1.13, -0.026), (m, 1.43, -0.026), (m, 1.94, -0.026), (a, 1.65, -0.026)], 'EEC4A1')
        elif k % 3 == 1:
            front.poly([(a, y, -0.035), (m, t, -0.035), (b, y, -0.035)], palette[(k + 2) % 7])
            front.poly([(a, 2.28, -0.029), (m, 1.55, -0.029), (b, 1.86, -0.029), (b, 2.3, -0.029), (m, 2.48, -0.029)], palette[(k + 4) % 7])
            front.beam((a, 1.19, -0.012), (b, 2.36, -0.012), 0.045, '392F32')
        else:
            front.poly([(a, 1.48, -0.036), (b, 2.5, -0.036), (b, 1.05, -0.036), (a, 1.05, -0.036)], palette[(k + 2) % 7])
            front.poly([(a, 2.56, -0.028), (a, 1.83, -0.028), (m, 1.49, -0.028), (m, 2.16, -0.028)], palette[(k + 5) % 7])
            front.poly([(m, 1.06, -0.023), (b, 1.06, -0.023), (b, 1.8, -0.023)], 'E39A76')
    for i in range(5):
        a = bounds[i] + 0.235
        b = bounds[i + 1] - 0.235
        if i == 4:
            b -= 0.13
        n = [6, 4, 4, 4, 2][i]
        front.box(a, b, 0, 0.97, -0.4, -0.025, wine)
        front.box(a, b, 0, 0.13, -0.03, 0.055, wall)
        front.box(a, b, 0.94, 1.05, -0.39, 0.075, edge)
        front.box(a, b, 2.55, 2.63, -0.39, 0.035, frame)
        front.window(a, b, 2.63, 4.91, -0.15, frame, '465354', n, 1)
        front.panel(a, b, 2.65, 4.89, -0.052, '505B59')
        for j in range(n):
            l = a + (b - a) * j / n
            r = a + (b - a) * (j + 1) / n
            mural(l, r, i * 5 + j)
            front.box(l, l + 0.037, 1.04, 2.58, -0.07, 0.034, frame)
            front.box(l, l + 0.044, 2.6, 4.91, -0.055, 0.027, 'C1B8A4')
            front.panel(l + 0.055, r - 0.025, 4.59, 4.87, -0.041, '686D63')
            if (i + j) % 3 != 0:
                front.beam((l + 0.13, 4.01, 0.014), (r - 0.12, 4.55, 0.014), 0.049, 'FFF1C8')
            if i < 2:
                for k in range(3):
                    x = l + 0.19 + k * 0.31
                    y = 4.28 + 0.17 * sin(x * 2)
                    front.panel(x, x + 0.069, y, y + 0.075, 0.022, 'FFEDB2')
            front.panel(l + 0.06, r - 0.04, 2.68, 2.91, -0.035, '394D50')
        front.box(a, b, 3.71, 3.755, -0.045, 0.034, '928D7B')
    front.box(4.14, 5.77, 5.39, 6.07, 0, 0.08, deep)
    front.box(4.19, 5.72, 5.45, 6.02, 0.08, 0.125, 'F3CE38')
    front.box(23.03, 23.27, 0.23, 4.75, 0.01, 0.12, wine)
    front.box(24.79, 24.96, 0.23, 4.75, 0.01, 0.12, wine)


def west_160(front, W, D, H):
    brick = '984B3E'
    dark = '62372F'
    cream = 'E9D4AD'
    green = '214C40'
    glass = '203B49'
    trim = '392F2B'
    e = H - 0.36
    front.box(0, W, 0, e, -D, -0.32, brick)
    front.box(0, W, 2.78, e, -0.32, 0, brick)
    for a, b in [(0, 0.38), (2.94, 3.14), (4.25, 4.45), (7.02, 7.76), (9.16, 9.43), (10.52, W)]:
        front.box(a, b, 0, 2.78, -0.32, 0.025, brick)
        front.box(a, b, 0, 0.17, 0.025, 0.065, dark)
    for i in range(11):
        y = 2.87 + i * 0.13
        front.panel(0.02, W - 0.02, y, y + 0.014, 0.006, 'C47B64')
        for j in range(23):
            x = 0.13 + j * 0.47 + i % 2 * 0.23
            if x < W - 0.03:
                front.panel(x, x + 0.012, y + 0.014, y + 0.13, 0.007, 'BD715A')
    for a, b in [(0.38, 1.68), (3.14, 4.25), (4.45, 7.02), (7.76, 9.16), (9.43, 10.52)]:
        front.box(a, b, 0, 0.61, -0.32, -0.025, brick)
        front.box(a - 0.025, b + 0.025, 0.55, 0.66, -0.05, 0.105, 'C5956C')
        front.window(a, b, 0.68, 2.33, -0.155, '211F1C', glass, 3 if b - a > 2 else 2, 1)
        for i in range(3 if b - a > 2 else 2):
            x = a + (i + 0.5) * (b - a) / (3 if b - a > 2 else 2)
            front.panel(x - 0.115, x + 0.115, 0.85, 1.15, -0.048, 'A89469' if i % 2 else '718986')
            front.panel(x - 0.09, x + 0.09, 1.78, 1.95, -0.047, '956B48')
        front.window(a, b, 2.34, 2.72, -0.15, trim, '34494C', 3 if b - a > 2 else 2, 1)
        front.box(a, b, 2.29, 2.365, -0.15, 0.015, trim)
        for x in [a, b - 0.055]:
            front.box(x, x + 0.055, 0.65, 2.75, -0.16, 0.018, '47372C')
        front.panel(a + 0.12, b - 0.12, 0.76, 0.81, -0.058, '60757A')
    front.box(1.68, 2.94, 0, 2.75, -0.32, -0.24, '4B2828')
    front.box(1.74, 2.88, 0.04, 2.38, -0.24, -0.18, 'A82F32')
    front.window(1.84, 2.78, 0.65, 2.27, -0.17, '77262A', '233D46', 1, 2)
    front.panel(1.85, 2.77, 0.15, 0.54, -0.165, 'CA4540')
    front.window(1.73, 2.9, 2.39, 2.72, -0.2, trim, glass, 2, 1)
    front.box(2.68, 2.72, 0.98, 1.32, -0.08, -0.015, 'D9B36B')
    front.box(1.65, 2.97, 0, 0.08, -0.25, 0.24, 'C8AA89')
    for a, b in [(0, 7.48), (7.53, W)]:
        front.poly([(a, 3.19, 0.02), (b, 3.19, 0.02), (b, 2.88, 0.94), (a, 2.88, 0.94)], '346350')
        front.box(a, b, 2.69, 2.89, 0.88, 0.96, green)
        for i in range(int((b - a) / 0.29)):
            x = a + i * 0.29
            front.poly([(x, 3.2, 0.02), (x + 0.065, 3.2, 0.02), (x + 0.065, 2.89, 0.94), (x, 2.89, 0.94)], '527962')
        for x in [a + 0.05, b - 0.05]:
            front.beam((x, 2.64, 0.02), (x, 2.87, 0.91), 0.045, '263B32')
        for i in range(int((b - a) / 0.86)):
            x = a + 0.32 + i * 0.86
            front.box(x, x + 0.092, 2.55, 2.69, 0.85, 0.942, 'FFD27C')
    for y, h, z, c in [(e - 0.24, 0.09, 0.08, 'BC966F'), (e - 0.15, 0.13, 0.15, cream), (e - 0.02, 0.1, 0.23, 'F2E2C6')]:
        front.box(0, W, y, y + h, -0.05, z, c)
    for i in range(34):
        x = 0.08 + i * 0.313
        front.box(x, x + 0.12, e - 0.22, e - 0.105, 0.08, 0.19, 'D9C19C')
    r = H + 1.34
    front.poly([(0, e + 0.08, 0.21), (W, e + 0.08, 0.21), (W, r, -3.36), (0, r, -3.36)], '525A5C')
    front.poly([(0, r, -3.36), (W, r, -3.36), (W, e, -6.7), (0, e, -6.7)], '646B69')
    for x in [0, W]:
        front.poly([(x, e, 0.21), (x, r, -3.36), (x, e, -6.7)], '70534A')
    for i in range(1, 15):
        t = i / 15
        y = e + 0.08 + (r - e - 0.08) * t
        z = 0.21 - 3.57 * t
        front.beam((0, y + 0.015, z), (W, y + 0.015, z), 0.028, '414B50')
    front.box(0, W, r - 0.035, r + 0.045, -3.45, -3.27, '41494A')
    front.box(0, W, e - 0.02, e + 0.04, -D, -6.7, 'A7A59A')
    x = 2.42
    front.box(x - 0.045, x + 0.045, 3.56, 6.64, 0.12, 0.22, '243A34')
    front.beam((x, 6.52, 0.17), (x, 6.52, 1.48), 0.065, '26382F')
    front.beam((x, 6.52, 0.23), (x, 5.95, 1.42), 0.035, '34483B')
    for y, h, w, c in [(4.98, 1.34, 0.56, '173E30'), (5.32, 0.61, 0.84, '93A576'), (5.39, 0.47, 0.86, '28543D')]:
        p = (x - 0.32 * w, y, 1 + 0.94 * w)
        q = (x + 0.32 * w, y, 1 - 0.94 * w)
        for i in range(8):
            t = y + h * (i + 0.5) / 8
            front.beam((x - 0.32 * w, t, 1 + 0.94 * w), (x + 0.32 * w, t, 1 - 0.94 * w), h / 8 + 0.012, c)
    front.beam((x, 6.58, 0.17), (x - 0.19, 6.24, 1.52), 0.04, '26382F')


def west_172(front, W, D, H):
    brick = '955044'
    mortar = 'BA7763'
    wood = '392D29'
    glass = '203B49'
    cream = 'E8D6B7'
    e = H - 0.42
    front.box(0, W, 0, e, -D, -0.42, brick)
    front.box(0, W, 2.91, e, -0.42, 0, brick)
    for a, b in [(0, 0.13), (1.99, 2.52), (6.12, 6.32), (8.94, 9.23), (10.39, 10.68), (11.87, W)]:
        front.box(a, b, 0, 2.91, -0.42, 0.035, brick)
        front.box(a, b, 0, 0.18, 0.035, 0.075, '724136')
    for i in range(12):
        y = 2.97 + 0.115 * i
        front.panel(0, W, y, y + 0.013, 0.008, mortar)
        for j in range(28):
            x = 0.05 + j * 0.44 + i % 2 * 0.22
            if x < W - 0.02:
                front.panel(x, x + 0.012, y + 0.013, y + 0.115, 0.009, 'BB7762')
    for x in [2.26, 6.2, 9.12]:
        front.box(x - 0.085, x + 0.085, 2.93, e - 0.25, 0.015, 0.09, '904938')
        front.box(x - 0.13, x + 0.13, e - 0.34, e - 0.23, 0.08, 0.14, 'BB7960')

    def glazing(a, b, n, s):
        front.box(a, b, 0, s, -0.42, -0.02, brick)
        front.box(a - 0.02, b + 0.02, s - 0.065, s + 0.045, -0.06, 0.1, 'D2A47B')
        front.window(a, b, s + 0.06, 2.46, -0.18, wood, glass, n, 1)
        front.window(a, b, 2.47, 2.85, -0.18, wood, '314950', n * 2, 1)
        front.box(a, b, 2.42, 2.5, -0.18, 0.018, '493A32')
        for x in [a, b - 0.065]:
            front.box(x, x + 0.065, s, 2.91, -0.18, 0.03, wood)
        for i in range(n):
            x = a + (b - a) * (i + 0.5) / n
            front.box(x - 0.045, x + 0.045, 2.28, 2.36, -0.085, -0.04, 'F5BB70')
    glazing(0.13, 0.91, 1, 0.55)
    glazing(2.52, 6.12, 3, 0.37)
    front.box(6.32, 8.94, 0, 2.91, -0.42, -0.28, '241F20')
    for i in range(3):
        x = 6.39 + i * 0.82
        front.box(x, x + 0.78, 0.16, 2.51, -0.28, -0.21, 'D1C6B6')
        front.window(x + 0.075, x + 0.705, 0.47, 2.36, -0.2, '493F3B', '22313D', 1, 2)
        front.panel(x + 0.15, x + 0.63, 1.76, 2.24, -0.104, '684663' if i != 1 else '794C43')
        front.panel(x + 0.19, x + 0.59, 0.86, 1.24, -0.103, 'B4ADA1')
    front.box(6.32, 8.94, 0, 0.17, -0.29, 0.055, '493A32')
    glazing(10.68, 11.87, 4, 1.16)
    for i in range(4):
        for j in range(3):
            x = 10.74 + i * 0.275
            y = 1.32 + j * 0.32
            front.panel(x, x + 0.17, y, y + 0.21, -0.076, 'A49580')
    for a, b, c in [(0.91, 1.99, '342E28'), (9.23, 10.39, '462D27')]:
        front.box(a, b, 0, 2.89, -0.42, -0.35, '352825')
        front.box(a + 0.065, b - 0.065, 0.05, 2.46, -0.35, -0.285, c)
        front.window(a + 0.13, b - 0.13, 0.54, 2.34, -0.275, wood, '192F39', 1, 2)
        front.window(a + 0.045, b - 0.045, 2.47, 2.84, -0.31, wood, glass, 2, 1)
        front.box(b - 0.225, b - 0.18, 0.96, 1.29, -0.185, -0.12, 'D6AE72')
        front.box(a - 0.025, b + 0.025, 0, 0.075, -0.36, 0.19, 'C8AB8C')
    for a, b, c, f in [(0, 2.1, '48715D', '2B5144'), (6.16, 9.21, '202423', '151B1B')]:
        front.poly([(a, 3.15, 0.01), (b, 3.15, 0.01), (b, 2.84, 0.78), (a, 2.84, 0.78)], c)
        front.box(a, b, 2.68, 2.85, 0.73, 0.8, f)
        for x in [a, b]:
            front.poly([(x, 3.15, 0.01), (x, 2.7, 0.01), (x, 2.84, 0.78)], f)
        for i in range(int((b - a) / 0.27)):
            x = a + 0.1 + i * 0.27
            front.beam((x, 3.155, 0.01), (x, 2.85, 0.78), 0.022, '617469' if a == 0 else '414944')
    front.box(2.43, 6.22, 2.85, 2.99, -0.02, 0.24, '744839')
    front.box(2.49, 6.16, 2.78, 2.86, 0.02, 0.18, '50372C')
    for i in range(15):
        x = 2.59 + i * 0.245
        front.box(x, x + 0.046, 2.71, 2.78, 0.115, 0.17, 'FFD386')
    front.box(9.18, 10.48, 2.47, 2.61, -0.03, 0.23, '66392F')
    front.box(10.57, W, 2.61, 2.74, -0.02, 0.18, '714035')
    front.box(10.48, 11.55, 3.22, 3.96, 0.03, 0.24, '815444')
    front.box(10.54, 11.49, 3.29, 3.9, 0.24, 0.28, 'C4AA90')
    front.box(10.63, 11.4, 3.37, 3.82, 0.28, 0.3, '8C8980')
    front.box(10.4, 10.49, 3.32, 3.93, 0.09, 0.3, 'DB6445')
    for y, h, z, c in [(e - 0.26, 0.09, 0.09, 'BC977C'), (e - 0.17, 0.13, 0.17, cream), (e - 0.04, 0.11, 0.24, 'F3E4C9')]:
        front.box(0, W, y, y + h, -0.04, z, c)
    for i in range(40):
        x = 0.045 + i * 0.3
        front.box(x, x + 0.125, e - 0.235, e - 0.14, 0.09, 0.2, 'CCB394')
    r = H + 1.29
    front.poly([(0, e + 0.07, 0.23), (W, e + 0.07, 0.23), (W, r, -3.49), (0, r, -3.49)], '555D60')
    front.poly([(0, r, -3.49), (W, r, -3.49), (W, e, -7), (0, e, -7)], '697071')
    for x in [0, W]:
        front.poly([(x, e, 0.23), (x, r, -3.49), (x, e, -7)], '76594D')
    for i in range(1, 16):
        t = i / 16
        y = e + 0.07 + (r - e - 0.07) * t
        z = 0.23 - 3.72 * t
        front.beam((0, y + 0.012, z), (W, y + 0.012, z), 0.026, '444D51')
    front.box(0, W, r - 0.03, r + 0.045, -3.57, -3.41, '42494A')
    front.box(0, W, e - 0.02, e + 0.05, -D, -7, 'A39E91')
    front.box(9.85, 9.98, r - 0.38, r + 0.31, -3.83, -3.7, '474846')
    front.box(9.81, 10.02, r + 0.28, r + 0.36, -3.87, -3.66, '343B3C')


def west_191(front, W, D, H):
    brick = '914B40'
    glass = '213D4A'
    metal = '314A48'
    cream = 'EADDC3'
    e = 3.01
    front.box(0, W, 0, e, -D, -0.38, brick)
    front.box(0, 8.63, 0, e, -0.38, 0, brick)
    front.box(8.63, W, 2.54, e, -0.38, 0, 'B8B2A0')
    for a, b in [(8.63, 8.92), (11.26, 11.52), (14.28, 14.56), (16.27, 16.49), (18.25, W)]:
        front.box(a, b, 0, 2.55, -0.38, 0.025, brick)
        front.box(a, b, 0, 0.21, 0.025, 0.08, '744534')
    for i in range(20):
        y = 0.13 + i * 0.13
        front.panel(0.025, 8.6, y, y + 0.012, 0.006, 'BF7862')
        for j in range(17):
            x = 0.13 + j * 0.51 + i % 2 * 0.255
            if x < 8.58:
                front.panel(x, x + 0.012, y + 0.012, y + 0.13, 0.007, 'B87059')
    front.box(0, 8.63, 0, 0.18, 0, 0.055, '804938')
    for a, b, n in [(8.92, 11.26, 3), (11.52, 14.28, 3), (16.49, 18.25, 2)]:
        front.box(a, b, 0, 0.48, -0.38, -0.045, brick)
        front.box(a - 0.04, b + 0.04, 0.42, 0.53, -0.06, 0.12, 'D3B28B')
        front.window(a, b, 0.54, 2.13, -0.17, metal, glass, n, 1)
        front.window(a, b, 2.14, 2.51, -0.17, metal, '344C53', n, 1)
        front.box(a, b, 2.08, 2.17, -0.15, 0.015, '263D3E')
        for i in range(n):
            l = a + (b - a) * i / n + 0.075
            u = a + (b - a) * (i + 1) / n - 0.075
            front.panel(l, u, 0.58, 1.35, -0.07, '768E92')
            for j in range(6):
                x = l + 0.015 + j * (u - l) / 6
                front.panel(x, x + 0.045, 0.59, 1.34, -0.065, 'C3C9BD')
            front.panel(l, u, 1.36, 1.42, -0.064, 'D7D4C3')
    front.box(14.56, 16.27, 0, 2.54, -0.38, -0.305, '293834')
    for a in [14.61, 15.42]:
        front.window(a, a + 0.79, 0.16, 2.16, -0.29, metal, '18343F', 1, 2)
        front.box(a + 0.33, a + 0.39, 0.93, 1.3, -0.2, -0.12, 'D6BE8F')
    front.window(14.61, 16.22, 2.17, 2.51, -0.28, metal, glass, 2, 1)
    front.box(14.51, 16.32, 0, 0.085, -0.33, 0.3, 'CBBBA2')
    front.box(0, W, 2.55, 2.74, -0.02, 0.31, '8B9697')
    front.box(0, W, 2.74, 3.04, -0.04, 0.4, '87969E')
    front.box(0, W, 3.04, 3.13, -0.08, 0.45, 'E4E1CB')
    front.box(0, W, 2.51, 2.58, 0.04, 0.34, '5C6A6A')
    front.box(15.31, 18.38, 2.65, 3.01, 0.4, 0.445, 'E9DBBE')
    front.box(15.43, 18.26, 2.71, 2.96, 0.445, 0.47, '688695')
    r = H - 0.66
    a = 6.35
    b = 13.74
    front.poly([(0, 3.13, 0.36), (W, 3.13, 0.36), (b, r, -4.12), (a, r, -4.12)], '586968')
    front.poly([(0, 3.13, 0.36), (a, r, -4.12), (a, r, -D + 4), (0, 3.13, -D)], '4F6060')
    front.poly([(W, 3.13, 0.36), (W, 3.13, -D), (b, r, -D + 4), (b, r, -4.12)], '697877')
    front.poly([(0, 3.13, -D), (a, r, -D + 4), (b, r, -D + 4), (W, 3.13, -D)], '5C6967')
    front.box(a, b, e, r, -D + 4, -4.12, '64706D')
    for i in range(1, 10):
        t = i / 10
        y = 3.14 + (r - 3.13) * t
        z = 0.36 - 4.48 * t
        front.beam((a * t, y, z), (W + (b - W) * t, y, z), 0.027, '455758')
    front.extrude([(6.61, r), (13.17, r), (12.94, H + 0.46), (6.84, H + 0.46)], -9.2, -4.24, '28373C')
    front.box(6.79, 12.99, H + 0.45, H + 0.55, -9.29, -4.15, '1F2C31')
    front.box(6.88, 12.9, H - 0.48, H + 0.27, -4.24, -4.17, '1D2D32')
    for i in range(6):
        y = H - 0.45 + i * 0.126
        front.box(6.88, 12.9, y, y + 0.032, -4.17, -4.12, '394A4C')
    for i in range(39):
        t = (i + 1) / 40
        front.beam((W * t, 3.145, 0.36), (a + (b - a) * t, r + 0.015, -4.12), 0.022, '475859')
    for x in [11.44, 15.69]:
        front.box(x - 0.08, x + 0.08, 0, 2.85, 1.22, 1.39, '244838')
        front.box(x - 0.13, x + 0.13, 0, 0.19, 1.17, 1.44, '536856')
        front.beam((x, 2.13, 1.31), (x, 2.73, 0.43), 0.085, '365744')
    front.poly([(11.04, 2.78, 1.61), (16.09, 2.78, 1.61), (15.54, 3.54, 0.41), (11.59, 3.54, 0.41)], '417458')
    for x, u in [(11.04, 11.59), (16.09, 15.54)]:
        front.poly([(x, 2.78, 1.61), (u, 3.54, 0.41), (x, 2.78, 0.41)], '2C5744')
    for i in range(9):
        t = i / 8
        front.beam((11.04 + 5.05 * t, 2.8, 1.61), (11.59 + 3.95 * t, 3.56, 0.41), 0.045, '244D3E')
    front.box(11.01, 16.12, 2.62, 2.79, 1.5, 1.65, '254C3B')
    front.box(11.01, 16.12, 2.58, 2.64, 1.48, 1.67, '73866B')


def east_190(front, W, D, H):
    stone = 'E3CEAB'
    bright = 'F8E6C6'
    shadow = 'AB9070'
    mid = 'CDB692'
    trim = '163E32'
    glass = '496567'
    dark = '182F34'
    front.box(0, W, 0, 9.68, -D, -0.52, 'D6C3A5')
    front.box(0.18, W - 0.18, 9.68, 9.77, -D + 0.18, -0.63, 'A59E90')
    centers = [4.53, 9.91]
    r = 1.48
    cy = 5.24
    for a, b in [(0, 3.05), (6.01, 8.43), (11.39, W)]:
        front.box(a, b, 0, 7.58, -0.54, 0, stone)
        for i in range(15):
            y = 0.36 + i * 0.48
            front.box(a, b, y, y + 0.025, 0, 0.016, shadow)
    for c in centers:
        a = c - r
        b = c + r
        front.box(a, b, 0, 0.98, -0.54, 0, stone)
        front.box(a, b, cy + r, 7.58, -0.54, 0, stone)
        front.window(a, b, 0.98, cy, -0.41, trim, glass, 2, 1)
        front.panel(a + 0.13, b - 0.13, 1.1, 4.08, -0.295, '84938A')
        front.panel(a + 0.13, b - 0.13, 4.2, cy - 0.1, -0.295, '627974')
        for x in [a + 0.12, a + 0.57, b - 0.57, b - 0.12]:
            front.box(x - 0.052, x + 0.052, 1.06, cy, -0.29, -0.14, trim)
        front.box(a, b, 4.03, 4.19, -0.3, -0.12, trim)
        front.box(a, b, cy - 0.12, cy + 0.045, -0.3, -0.12, trim)
        for x in [a + 0.16, b - 0.23]:
            front.box(x, x + 0.07, 1.04, 4.09, -0.32, -0.225, '476357')
        for i in range(16):
            t = pi * i / 16
            u = pi * (i + 1) / 16
            x = c + r * cos(t)
            y = cy + r * sin(t)
            X = c + r * cos(u)
            Y = cy + r * sin(u)
            front.poly([(c, cy, -0.399), (x, y, -0.399), (X, Y, -0.399)], '718681')
            front.poly([(x, y, 0), (X, Y, 0), (X, cy + r, 0), (x, cy + r, 0)], stone)
            front.poly([(x, y, -0.4), (X, Y, -0.4), (X, Y, 0), (x, y, 0)], shadow)
            front.beam((x, y, -0.29), (X, Y, -0.29), 0.13, trim)
            p = c + 1.03 * cos(t)
            q = cy + 1.03 * sin(t)
            P = c + 1.03 * cos(u)
            Q = cy + 1.03 * sin(u)
            front.beam((p, q, -0.19), (P, Q, -0.19), 0.115, trim)
            if i % 4 == 0:
                front.beam((p, q, -0.19), (x, y, -0.19), 0.105, trim)
            R = 1.86
            front.extrude([(x, y), (c + R * cos(t), cy + R * sin(t)), (c + R * cos(u), cy + R * sin(u)), (X, Y)], 0.018, 0.19, bright if i % 2 else 'EBD7B7')
            front.beam((c + R * cos(t), cy + R * sin(t), 0.193), (c + R * cos(u), cy + R * sin(u), 0.193), 0.065, mid)
        for x in [a, b]:
            s = -1 if x < c else 1
            l = min(x, x + s * 0.38)
            h = max(x, x + s * 0.38)
            front.box(l, h, 0.91, cy, -0.03, 0.18, bright)
            front.box(l, h, 5.11, 5.29, 0.18, 0.27, mid)
            front.box(l, h, 0.98, 1.19, 0.18, 0.26, mid)
            front.box(x - 0.045, x + 0.045, 1.1, 5.12, -0.36, 0.205, shadow)
        front.extrude([(c - 0.15, 6.59), (c + 0.15, 6.59), (c + 0.31, 7.29), (c - 0.31, 7.29)], 0.19, 0.34, mid)
        front.box(a - 0.19, b + 0.19, 0.76, 1.02, -0.15, 0.39, bright)
        front.box(a - 0.09, b + 0.09, 0.61, 0.77, 0.01, 0.28, mid)
        front.extrude([(a + 0.37, 1.02), (b - 0.37, 1.02), (b - 0.22, 1.39), (a + 0.22, 1.39)], 0.04, 0.38, 'C4A785')
        front.box(a + 0.16, b - 0.16, 1.34, 1.43, 0.02, 0.43, bright)
    for x in [0.16, 1.06, W - 1.68, W - 0.78]:
        front.box(x, x + 0.6, 0.48, 7.59, 0, 0.17, stone)
        for j in range(14):
            y = 0.8 + j * 0.48
            front.box(x, x + 0.6, y, y + 0.028, 0.17, 0.19, shadow)
        front.box(x - 0.07, x + 0.67, 0.42, 0.75, 0.02, 0.29, mid)
        front.box(x - 0.09, x + 0.69, 7.32, 7.58, 0.03, 0.32, bright)
    for y, h, z, col in [(0, 0.24, 0.33, shadow), (0.24, 0.2, 0.4, mid), (0.44, 0.12, 0.32, bright), (7.58, 0.15, 0.26, mid), (7.73, 0.2, 0.36, bright), (7.93, 0.48, 0.12, stone), (8.41, 0.12, 0.27, shadow), (8.53, 0.17, 0.39, bright), (8.7, 0.43, 0.22, mid), (9.13, 0.17, 0.54, bright), (9.3, 0.16, 0.68, mid), (9.46, 0.17, 0.73, bright), (9.63, 0.14, 0.38, stone)]:
        front.box(0, W, y, y + h, -0.55, z, col)
    for i in range(24):
        x = 0.22 + i * (W - 0.7) / 23
        front.box(x, x + 0.25, 8.7, 9.12, 0.22, 0.51, 'D6BD98')
        front.box(x + 0.025, x + 0.225, 8.63, 8.79, 0.24, 0.46, shadow)
        front.box(x - 0.035, x + 0.285, 9.02, 9.12, 0.51, 0.58, stone)
    for x in [0, 2.7, 5.48, 8.26, 11.04, 13.82]:
        front.box(x, x + 0.62, 9.77, H, -0.57, 0.22, stone)
    for i in range(5):
        a = [0, 2.7, 5.48, 8.26, 11.04][i] + 0.62
        b = [2.7, 5.48, 8.26, 11.04, 13.82][i]
        for j in range(7):
            x = a + (j + 0.5) * (b - a) / 7
            front.box(x - 0.055, x + 0.055, 9.77, 10.22, -0.12, 0.065, bright)
            front.box(x - 0.085, x + 0.085, 9.86, 10.02, -0.15, 0.095, mid)
    front.box(0, W, 10.22, H, -0.61, 0.31, bright)
